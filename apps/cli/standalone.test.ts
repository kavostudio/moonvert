import { ConversionManager } from '@moonvert/engine/manager';
import { createEngines } from '@moonvert/engine/runtime';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { z } from 'zod';

test('the relocated helper runs bundled engines without checkout dependencies', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert standalone '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const root = join(cwd, 'Moonvert Helper');
    if (process.env.BUILD_TYPE === 'modular') execFileSync('bash', ['../../scripts/build-cli-darwin.sh'], { env: { ...process.env, BUILD_TYPE: 'standard' } });
    execFileSync('cp', ['-cR', '../../dist/standalone', root]);
    const options = { cwd, env: { HOME: cwd, PATH: '/usr/bin:/bin' }, timeout: 120000 };
    const ffmpeg = join(root, 'ffmpeg/darwin-arm64/ffmpeg');
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=size=16x16', '-frames:v', '1', 'input.png'], options);
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=0.2', 'input.wav'], options);
    await writeFile(join(cwd, 'input.md'), '# Moonvert');
    await writeFile(join(cwd, 'input.json'), '{"name":"Moonvert"}');
    await writeFile(join(cwd, 'input.geojson'), '{"type":"Feature","properties":{},"geometry":{"type":"Point","coordinates":[10,20]}}');

    execFileSync(join(root, 'pandoc/darwin-arm64/pandoc'), ['input.md', '-o', 'input.pptx'], options);
    const formats = { pptx: 'pdf', png: 'jpg', wav: 'mp3', md: 'html', json: 'yaml', geojson: 'gpkg' };
    const conversions = Object.entries(formats).map(([sourceFormat, targetFormat]) => ({
        fileId: sourceFormat,
        sourcePath: `input.${sourceFormat}`,
        sourceFormat,
        targetFormat,
    }));
    const output = execFileSync(join(root, 'moonvert'), ['convert'], {
        ...options,
        input: JSON.stringify({ outputDirectory: 'converted files', conversions }),
        encoding: 'utf8',
    });
    const events = output
        .trim()
        .split('\n')
        .map((line): unknown => JSON.parse(line));
    z.object({ type: z.literal('progress'), completed: z.literal(conversions.length), failed: z.literal(0) }).parse(events.at(-2));
    const file = z.object({ fileId: z.string(), success: z.literal(true), tempPath: z.string() });
    const { results } = z.object({ type: z.literal('result'), results: z.array(file) }).parse(events.at(-1));
    assert.deepEqual(
        results.map((result) => result.fileId),
        Object.keys(formats),
    );
    for (const { fileId, tempPath } of results) {
        assert.ok((await stat(tempPath)).size > 0);
        if (fileId === 'pptx') assert.equal((await readFile(tempPath)).subarray(0, 5).toString(), '%PDF-');
        if (fileId === 'json') assert.equal((await readFile(tempPath, 'utf8')).trim(), 'name: Moonvert');
    }
});

test('modular builds isolate missing engines and verify installed copies offline', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert modular '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    if (process.env.BUILD_TYPE !== 'modular') execFileSync('bash', ['../../scripts/build-cli-darwin.sh'], { env: { ...process.env, BUILD_TYPE: 'modular' } });
    const root = join(cwd, 'Moonvert Helper');
    execFileSync('cp', ['-cR', '../../dist/standalone-modular', root]);
    for (const folder of ['pandoc', 'python', 'office2pdf']) await assert.rejects(stat(join(root, folder)), { code: 'ENOENT' });
    await stat(join(root, 'ffmpeg/darwin-arm64/ffmpeg'));
    await writeFile(join(cwd, 'input.md'), '# Moonvert');
    await writeFile(join(cwd, 'input.json'), '{"name":"Moonvert"}');
    await writeFile(join(cwd, 'input.geojson'), '{"type":"Feature","properties":{},"geometry":{"type":"Point","coordinates":[10,20]}}');
    execFileSync(resolve('../../dist/pandoc/darwin-arm64/pandoc'), ['input.md', '-o', 'input.docx'], { cwd });
    const conversions = Object.entries({ md: 'html', geojson: 'gpkg', json: 'yaml', docx: 'pdf' }).map(([sourceFormat, targetFormat]) => ({
        fileId: sourceFormat,
        sourcePath: `input.${sourceFormat}`,
        sourceFormat,
        targetFormat,
    }));

    function convert(status: number) {
        const child = spawnSync(join(root, 'moonvert'), ['convert'], {
            cwd,
            env: { HOME: cwd, PATH: '/usr/bin:/bin' },
            timeout: 120000,
            encoding: 'utf8',
            input: JSON.stringify({ outputDirectory: 'out', conversions }),
        });
        if (child.error) throw child.error;
        assert.equal(child.status, status, child.stderr);
        const result = z.discriminatedUnion('success', [z.object({ success: z.literal(false), error: z.string() }), z.object({ success: z.literal(true), tempPath: z.string() })]);
        return z.object({ type: z.literal('result'), results: z.array(result).length(conversions.length) }).parse(JSON.parse(child.stdout.trim().split('\n').pop() ?? '')).results;
    }

    const [doc, geo, json, office] = convert(1);
    assert.ok(!doc.success && doc.error.includes('Pandoc engine is missing'));
    assert.ok(!geo.success && geo.error.includes('Geospatial engine is missing'));
    assert.ok(!office.success && office.error.includes('Office engine is missing'));
    assert.ok(json.success);
    assert.equal((await readFile(json.tempPath, 'utf8')).trim(), 'name: Moonvert');

    const manifest = z.object({ engines: z.record(z.string(), z.object({ digest: z.string() })) }).parse(JSON.parse(await readFile(join(root, 'engines.json'), 'utf8')));
    for (const [name, entry] of [
        ['pandoc', 'pandoc/darwin-arm64/pandoc'],
        ['geospatial', 'python/darwin/convert_geo'],
        ['office2pdf', 'office2pdf/darwin-arm64/office2pdf'],
    ]) {
        const hash = manifest.engines[name].digest;
        const folder = join(cwd, 'Library/Application Support/Moonvert/engines', name, hash);
        await mkdir(folder, { recursive: true });
        if (name === 'pandoc') {
            const fake = join(folder, 'pandoc');
            await writeFile(fake, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
            const [invalid] = convert(1);
            assert.ok(!invalid.success && invalid.error.includes('failed verification'));
            await rm(fake);
        }
        execFileSync('cp', ['-c', join('../../dist', entry), folder]);
    }
    const results = convert(0);
    for (const result of results) assert.ok(result.success && (await stat(result.tempPath)).size > 0);
});

test('software video encoding preserves duration, respects portrait bounds and removes audio on request', async (t) => {
    const outputDirectory = await mkdtemp(join(tmpdir(), 'moonvert-video-'));
    t.after(() => rm(outputDirectory, { recursive: true, force: true }));
    const ffmpegPath = resolve('../../dist/standalone/ffmpeg/darwin-arm64/ffmpeg');
    const sourcePath = join(outputDirectory, 'clip.mov');
    execFileSync(ffmpegPath, [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=540x960:rate=30',
        '-f',
        'lavfi',
        '-i',
        'sine=duration=1',
        '-t',
        '1',
        '-c:v',
        'libx264',
        '-c:a',
        'aac',
        sourcePath,
    ]);
    const original = await readFile(sourcePath);
    const job = { sourcePath, sourceFormat: 'mov', targetFormat: 'mov' } as const;
    const results = await new ConversionManager().convertBatch(
        [
            { ...job, fileId: 'copy', videoOptions: { removeAudio: true } },
            { ...job, fileId: 'muted', videoOptions: { quality: 'smallest', frameRate: 24, resolution: 480, removeAudio: true } },
            { ...job, fileId: 'kept', targetFormat: 'mp4', videoOptions: { quality: 'maximum', resolution: 2160, frameRate: 60 } },
            { ...job, fileId: 'default', targetFormat: 'mp4' },
        ],
        {
            runtime: {
                outputDirectory,
                workerDirectory: outputDirectory,
                ffmpegPath,
                videoEncoder: 'software',
                scriptPath: null,
                engines: createEngines({
                    office2pdf: { kind: 'system', command: 'office2pdf' },
                    pandoc: { kind: 'system', command: 'pandoc' },
                    geospatial: { kind: 'system', command: 'python3' },
                }),
                logDebug: () => {},
            },
            onProgress: () => {},
        },
    );
    for (const result of results) {
        assert.ok(result.success && result.tempPath);
        const info = spawnSync(ffmpegPath, ['-hide_banner', '-i', result.tempPath, '-f', 'null', '-'], { encoding: 'utf8' });
        assert.equal(info.status, 0, info.stderr);
        const input = info.stderr.split('Stream mapping:')[0];
        if (result.fileId === 'copy') {
            assert.doesNotMatch(input, /Audio:/);
            const videoHash = (path: string) => execFileSync(ffmpegPath, ['-v', 'error', '-i', path, '-map', '0:v:0', '-c:v', 'copy', '-f', 'hash', '-'], { encoding: 'utf8' });
            assert.equal(videoHash(result.tempPath), videoHash(sourcePath));
        } else if (result.fileId === 'muted') {
            assert.match(input, /480x\d+.*24 fps/);
            assert.match(input, /Duration: 00:00:01\.00/);
            assert.doesNotMatch(input, /Audio:/);
        } else {
            assert.match(input, /540x960.*30 fps/);
            assert.match(input, /Audio: aac/);
        }
    }
    assert.deepEqual(await readFile(sourcePath), original);
});

test('video size limits apply per file, preserve full clips and discard oversized attempts', async (t) => {
    const outputDirectory = await mkdtemp(join(tmpdir(), 'moonvert-size-'));
    t.after(() => rm(outputDirectory, { recursive: true, force: true }));
    const ffmpegPath = resolve('../../dist/standalone/ffmpeg/darwin-arm64/ffmpeg');
    const sourcePath = join(outputDirectory, 'input.mp4');
    execFileSync(ffmpegPath, [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=640x360:rate=30:duration=2',
        '-f',
        'lavfi',
        '-i',
        'sine=duration=2',
        '-c:v',
        'libx264',
        sourcePath,
    ]);
    const original = await readFile(sourcePath);
    const job = { sourcePath, sourceFormat: 'mp4', targetFormat: 'mp4' } as const;
    const maxBytes = 100_000;
    assert.ok(original.length > maxBytes);
    const [mov, muted, copy, impossible] = await new ConversionManager().convertBatch(
        [
            { ...job, fileId: 'mov', targetFormat: 'mov', videoOptions: { maxBytes, frameRate: 24 } },
            { ...job, fileId: 'muted', videoOptions: { maxBytes, removeAudio: true } },
            { ...job, fileId: 'copy', videoOptions: { maxBytes: original.length } },
            { ...job, fileId: 'impossible', videoOptions: { maxBytes: 5000, removeAudio: true } },
        ],
        {
            runtime: {
                outputDirectory,
                workerDirectory: outputDirectory,
                ffmpegPath,
                videoEncoder: 'software',
                scriptPath: null,
                engines: createEngines({
                    office2pdf: { kind: 'system', command: 'office2pdf' },
                    pandoc: { kind: 'system', command: 'pandoc' },
                    geospatial: { kind: 'system', command: 'python3' },
                }),
                logDebug: () => {},
            },
            onProgress: () => {},
        },
    );
    for (const result of [mov, muted]) {
        assert.ok(result.success && result.tempPath, JSON.stringify(result));
        assert.ok((await stat(result.tempPath)).size <= maxBytes);
        const info = spawnSync(ffmpegPath, ['-hide_banner', '-i', result.tempPath, '-f', 'null', '-'], { encoding: 'utf8' });
        assert.equal(info.status, 0, info.stderr);
        const input = info.stderr.split('Stream mapping:')[0];
        assert.match(info.stderr, result === muted ? /frame=\s*60\b/ : /frame=\s*48\b/);
        if (result === muted) assert.doesNotMatch(input, /Audio:/);
        else {
            assert.match(input, /24 fps/);
            assert.match(input, /Audio: aac/);
        }
    }
    assert.ok(copy.success && copy.tempPath);
    assert.deepEqual(await readFile(copy.tempPath), original);
    assert.ok(!impossible.success && impossible.error?.includes('target size'));
    assert.equal((await readdir(outputDirectory)).length, 4);
    assert.deepEqual(await readFile(sourcePath), original);
});

test('muting preserves non-audio tracks and a frame rate cap preserves gaps', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert-tracks-'));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const root = resolve('../../dist/standalone');
    const ffmpeg = (...args: string[]) => execFileSync(join(root, 'ffmpeg/darwin-arm64/ffmpeg'), ['-v', 'error', ...args], { cwd, encoding: 'utf8' });
    await writeFile(join(cwd, 'captions.srt'), '1\n00:00:00,000 --> 00:00:00,900\nTest caption\n');
    const source = ['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=2'];
    ffmpeg(
        ...source,
        '-f',
        'lavfi',
        '-i',
        'sine=duration=2',
        '-i',
        'captions.srt',
        '-map',
        '0:v',
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-map',
        '2:s',
        '-c:v',
        'libx264',
        '-c:a',
        'aac',
        '-c:s',
        'mov_text',
        'tracks.mp4',
    );
    // 30 fps followed by sparse frames. Keep the final frame to make the clip exactly two seconds.
    ffmpeg(...source, '-vf', "select='lt(t,1)+not(mod(n,6))+eq(n,59)'", '-fps_mode', 'vfr', '-c:v', 'libx264', '-bf', '0', 'screen.mp4');
    const jobs = [
        { fileId: 'mute', sourcePath: 'tracks.mp4', videoOptions: { removeAudio: true } },
        { fileId: 'sparse', sourcePath: 'screen.mp4', videoOptions: { frameRate: 60 } },
        { fileId: 'capped', sourcePath: 'screen.mp4', videoOptions: { frameRate: 24 } },
    ];
    const conversions = jobs.map((job) => ({ ...job, sourceFormat: 'mp4', targetFormat: 'mp4' }));
    const output = execFileSync(join(root, 'moonvert'), ['convert'], { cwd, encoding: 'utf8', input: JSON.stringify({ outputDirectory: 'out', conversions }) });
    const result = z.object({ success: z.literal(true), tempPath: z.string() });
    const {
        results: [mute, sparse, capped],
    } = z.object({ results: z.tuple([result, result, result]) }).parse(JSON.parse(output.trim().split('\n').at(-1) ?? ''));
    const hash = (path: string, stream: string) => ffmpeg('-i', path, '-map', stream, '-c', 'copy', '-f', 'hash', '-');
    for (const stream of ['0:v:0', '0:v:1', '0:s:0']) assert.equal(hash(mute.tempPath, stream), hash('tracks.mp4', stream));
    const frameCount = (path: string) =>
        ffmpeg('-i', path, '-map', '0:v', '-c', 'copy', '-f', 'framehash', '-')
            .split('\n')
            .filter((line) => line.startsWith('0,')).length;
    assert.equal(frameCount(sparse.tempPath), 36);
    assert.equal(frameCount(capped.tempPath), 30);
});

test('audio settings preserve full tracks, enforce byte limits and clean up oversize files', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert-audio-'));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const root = resolve('../../dist/standalone');
    const ffmpeg = join(root, 'ffmpeg/darwin-arm64/ffmpeg');
    const sourcePath = join(cwd, 'track.mp3');
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=5', '-ac', '2', '-b:a', '320k', sourcePath]);
    const original = await readFile(sourcePath);
    const job = { sourcePath, sourceFormat: 'mp3', targetFormat: 'mp3' };
    const conversions = [
        { ...job, fileId: 'limit', audioOptions: { maxBytes: 100000, channels: 1, sampleRate: 48000 } },
        { ...job, fileId: 'preset', audioOptions: { bitrate: 96, channels: 2, sampleRate: 44100 } },
        { ...job, fileId: 'copy', audioOptions: { maxBytes: original.length } },
        { ...job, fileId: 'impossible', audioOptions: { maxBytes: 40000 } },
    ];
    const child = spawnSync(join(root, 'moonvert'), ['convert'], { cwd, input: JSON.stringify({ outputDirectory: cwd, conversions }), encoding: 'utf8' });
    assert.equal(child.status, 1, child.stderr);
    const success = z.object({ success: z.literal(true), tempPath: z.string() });
    const {
        results: [limit, preset, copy],
    } = z
        .object({ results: z.tuple([success, success, success, z.object({ success: z.literal(false), error: z.string().regex(/target size/) })]) })
        .parse(JSON.parse(child.stdout.trim().split('\n').at(-1) ?? ''));
    assert.ok((await stat(limit.tempPath)).size <= 100000);
    for (const result of [limit, preset]) {
        const decoded = spawnSync(ffmpeg, ['-hide_banner', '-i', result.tempPath, '-f', 'null', '-'], { encoding: 'utf8' });
        assert.equal(decoded.status, 0, decoded.stderr);
        const info = decoded.stderr.split('Stream mapping:')[0];
        assert.match(info, /Duration: 00:00:05\./);
        assert.match(info, result === limit ? /48000 Hz, mono/ : /44100 Hz, stereo, .*96 kb\/s/);
    }
    assert.deepEqual(await readFile(copy.tempPath), original);
    assert.deepEqual(await readFile(sourcePath), original);
    assert.equal((await readdir(cwd)).length, 4);
});

// An uncompressed grayscale image keeps this fixture independent of other PDF tools.
function samplePdf(catalog = '', text = '') {
    const pixels = 'abcd'.repeat(16384);
    const content = text ? `BT /F1 10 Tf 5 20 Td (${text}) Tj ET` : 'q 60 0 0 60 0 0 cm /Scan Do Q';
    const objects = [
        `<< /Type /Catalog /Pages 2 0 R ${catalog} >>`,
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 60 60] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> /XObject << /Scan 4 0 R >> >> /Contents 5 0 R >>',
        `<< /Type /XObject /Subtype /Image /Width 256 /Height 256 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${pixels.length} >>\nstream\n${pixels}\nendstream`,
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    ];
    return pdfFromObjects(objects);
}

function pdfFromObjects(objects: string[]) {
    const size = objects.length + 1;
    let pdf = '%PDF-1.4\n';
    const offsets = objects.map((object, index) => {
        const offset = pdf.length;
        pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
        return `${String(offset).padStart(10, '0')} 00000 n \n`;
    });
    return `${pdf}xref\n0 ${size}\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
}

test('PDF compression preserves originals and rejects protected documents and impossible limits', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert pdf '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const original = samplePdf();
    await writeFile(join(cwd, 'scan.pdf'), original);
    await writeFile(join(cwd, 'form.pdf'), samplePdf('/AcroForm << /Fields [] >>'));
    await writeFile(join(cwd, 'signed.pdf'), samplePdf('/Perms << >>'));
    const job = { sourceFormat: 'pdf', targetFormat: 'pdf', sourcePath: 'scan.pdf' };
    const conversions = [
        { ...job, fileId: 'default' },
        { ...job, fileId: 'limit', pdfOptions: { maxBytes: 32000 } },
        { ...job, fileId: 'copy', pdfOptions: { maxBytes: original.length } },
        { ...job, fileId: 'small', pdfOptions: { maxBytes: 1 } },
        { ...job, fileId: 'form', sourcePath: 'form.pdf' },
        { ...job, fileId: 'signed', sourcePath: 'signed.pdf', pdfOptions: { maxBytes: 100000 } },
    ];
    const child = spawnSync(resolve('../../dist/standalone/moonvert'), ['convert'], { cwd, encoding: 'utf8', input: JSON.stringify({ outputDirectory: 'out', conversions }) });
    assert.equal(child.status, 1, child.stderr);
    const success = z.object({ success: z.literal(true), tempPath: z.string() });
    const protectedPdf = z.object({ success: z.literal(false), error: z.string().regex(/Signed PDFs/) });
    const {
        results: [balanced, limited, copy],
    } = z
        .object({ results: z.tuple([success, success, success, z.object({ success: z.literal(false), error: z.string().regex(/target size/) }), protectedPdf, protectedPdf]) })
        .parse(JSON.parse(child.stdout.trim().split('\n').at(-1) ?? ''));
    for (const result of [balanced, limited]) {
        const data = await readFile(result.tempPath);
        assert.equal(data.subarray(0, 5).toString(), '%PDF-');
        assert.ok(data.length <= 32000);
    }
    assert.equal(await readFile(copy.tempPath, 'utf8'), original);
    assert.equal(await readFile(join(cwd, 'scan.pdf'), 'utf8'), original);
    assert.equal((await readdir(join(cwd, 'out'))).length, 3);
});

test('mergePdf creates one ordered PDF per job and never exports a partial merge', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert merge '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const root = resolve('../../dist/standalone');
    execFileSync(join(root, 'ffmpeg/darwin-arm64/ffmpeg'), ['-v', 'error', '-f', 'lavfi', '-i', 'color=size=80x40', '-frames:v', '1', 'cover art.png'], { cwd });
    const source = samplePdf();
    await writeFile(join(cwd, 'scan.pdf'), source);
    await writeFile(join(cwd, 'form.pdf'), samplePdf('/AcroForm << /Fields [] >>'));
    const conversions = [
        { fileId: 'mixed', operation: 'mergePdf', sourcePaths: ['scan.pdf', 'cover art.png', 'scan.pdf'] },
        { fileId: 'image', operation: 'mergePdf', sourcePaths: ['cover art.png'] },
        { fileId: 'blocked', operation: 'mergePdf', sourcePaths: ['scan.pdf', 'form.pdf'] },
    ];
    const child = spawnSync(join(root, 'moonvert'), ['convert'], { cwd, encoding: 'utf8', input: JSON.stringify({ outputDirectory: 'out', conversions }) });
    assert.equal(child.status, 1, child.stderr);
    const success = z.object({ success: z.literal(true), tempPath: z.string(), suggestedFileName: z.string() });
    const {
        results: [mixed, image],
    } = z
        .object({ results: z.tuple([success, success, z.object({ success: z.literal(false), error: z.string().regex(/forms/) })]) })
        .parse(JSON.parse(child.stdout.trim().split('\n').at(-1) ?? ''));
    assert.equal(mixed.suggestedFileName, 'Combined.pdf');
    assert.equal(image.suggestedFileName, 'cover art.pdf');
    const inspect = `import PDFKit
    for path in CommandLine.arguments.dropFirst() {
        let pdf = PDFDocument(url:URL(fileURLWithPath:path))!
        print((0..<pdf.pageCount).map { Int(pdf.page(at:$0)!.bounds(for:.mediaBox).width) })
    }`;
    const pages = execFileSync('swift', ['-', mixed.tempPath, image.tempPath], { input: inspect, encoding: 'utf8' });
    assert.equal(pages.trim(), '[60, 80, 60]\n[80]');
    const helper = join(root, 'moonvert-native/darwin-arm64/moonvert-native');
    const preview = execFileSync(helper, ['pdf', 'preview', mixed.tempPath, '1'], { encoding: 'utf8' });
    z.object({ pages: z.literal(3), jpeg: z.base64().startsWith('/9j/') }).parse(JSON.parse(preview));
    assert.equal(spawnSync(helper, ['pdf', 'preview', mixed.tempPath, '3']).status, 2);
    assert.equal(await readFile(join(cwd, 'scan.pdf'), 'utf8'), source);
    assert.equal((await readdir(join(cwd, 'out'))).length, 2);
});

test('PDF export renders each page and extracts selectable text without OCR', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert export '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const root = resolve('../../dist/standalone');
    await writeFile(join(cwd, 'scan.pdf'), samplePdf());
    await writeFile(join(cwd, 'notes.pdf'), samplePdf('', 'Moonvert'));
    execFileSync(join(root, 'moonvert-native/darwin-arm64/moonvert-native'), ['pdf', 'merge', 'two pages.pdf', 'notes.pdf', 'scan.pdf'], { cwd });
    const conversions = ['png', 'jpg', 'tiff', 'txt', 'png', 'txt'].map((targetFormat, index) => ({
        fileId: String(index),
        sourceFormat: 'pdf',
        targetFormat,
        sourcePath: index === 3 ? 'notes.pdf' : index === 4 ? 'two pages.pdf' : 'scan.pdf',
    }));
    const selected = [
        { targetFormat: 'webp', pdfExportOptions: { dpi: 300, pages: '2' } },
        { targetFormat: 'heic', pdfExportOptions: { dpi: 72, pages: '1' } },
        { targetFormat: 'png', pdfExportOptions: { pages: '1, 1-2' } },
        { targetFormat: 'txt', pdfExportOptions: { pages: '3' } },
    ].map((job, index) => ({ ...job, fileId: 'selected-' + index, sourceFormat: 'pdf', sourcePath: 'two pages.pdf' }));
    const child = spawnSync(join(root, 'moonvert'), ['convert'], {
        cwd,
        encoding: 'utf8',
        input: JSON.stringify({ outputDirectory: 'out', conversions: [...conversions, ...selected] }),
    });
    assert.equal(child.status, 1, child.stderr);
    const ok = z.object({ success: z.literal(true), tempPath: z.string(), suggestedFileName: z.string() });
    const {
        results: [png, jpg, tiff, txt, zip, , webp, heic, range],
    } = z
        .object({
            results: z.tuple([
                ok,
                ok,
                ok,
                ok,
                ok,
                z.object({ success: z.literal(false), error: z.string().regex(/selectable text/) }),
                ok,
                ok,
                ok,
                z.object({ success: z.literal(false), error: z.string().regex(/outside/) }),
            ]),
        })
        .parse(JSON.parse(child.stdout.trim().split('\n').at(-1) ?? ''));
    for (const [result, format] of [
        [png, 'png'],
        [jpg, 'jpeg'],
        [tiff, 'tiff'],
    ] as const) {
        const info = execFileSync('sips', ['-g', 'format', '-g', 'pixelWidth', result.tempPath], { encoding: 'utf8' });
        assert.ok(info.includes('format: ' + format));
        assert.match(info, /pixelWidth: 120/);
    }
    // The scan fills the page. A correct canvas size alone does not guarantee the content was scaled.
    const checkEdges = `import AppKit
    let image = NSBitmapImageRep(data: try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))!
    for x in [5, image.pixelsWide - 6] {
        let color = image.colorAt(x: x, y: 5)!.usingColorSpace(.deviceRGB)!
        if color.redComponent > 0.8 { exit(1) }
    }`;
    execFileSync('swift', ['-', png.tempPath], { input: checkEdges });
    assert.equal((await readFile(txt.tempPath, 'utf8')).trim(), 'Moonvert');
    assert.equal(zip.suggestedFileName, 'two pages.zip');
    assert.deepEqual(execFileSync('unzip', ['-Z1', zip.tempPath], { encoding: 'utf8' }).trim().split('\n').sort(), ['Page-0001.png', 'Page-0002.png']);
    for (const [result, format, width] of [
        [webp, 'webp', 250],
        [heic, 'heic', 60],
    ] as const) {
        const info = execFileSync('sips', ['-g', 'format', '-g', 'pixelWidth', result.tempPath], { encoding: 'utf8' });
        assert.ok(info.includes('format: ' + format), info);
        assert.ok(info.includes('pixelWidth: ' + width), info);
    }
    assert.deepEqual(execFileSync('unzip', ['-Z1', range.tempPath], { encoding: 'utf8' }).trim().split('\n').sort(), ['Page-0001.png', 'Page-0002.png']);
    assert.equal((await readdir(join(cwd, 'out'))).length, 8);
});

test('PDF page edits preserve text and order, split files and reject partial output', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert pages '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const root = resolve('../../dist/standalone');
    const sourcePath = 'two pages.pdf';
    await writeFile(join(cwd, 'one.pdf'), samplePdf('', 'First'));
    await writeFile(join(cwd, 'two.pdf'), samplePdf('', 'Second'));
    execFileSync(join(root, 'moonvert-native/darwin-arm64/moonvert-native'), ['pdf', 'merge', sourcePath, 'one.pdf', 'two.pdf'], { cwd });
    const original = await readFile(join(cwd, sourcePath));
    const first = { index: 0, rotation: 0, splitBefore: false };
    const second = { index: 1, rotation: 90, splitBefore: false };
    const conversions = [
        [second, first],
        [first, { ...second, splitBefore: true }],
        [first, { ...second, index: 2, splitBefore: true }],
    ].map((pages, i) => ({ fileId: String(i), sourcePath, sourceFormat: 'pdf', targetFormat: 'pdf', pdfOptions: { pages } }));
    const child = spawnSync(join(root, 'moonvert'), ['convert'], { cwd, encoding: 'utf8', input: JSON.stringify({ outputDirectory: 'out', conversions }) });
    assert.equal(child.status, 1, child.stderr);
    const success = z.object({ success: z.literal(true), tempPath: z.string() });
    const {
        results: [edited, split],
    } = z
        .object({ results: z.tuple([success, success, z.object({ success: z.literal(false), error: z.string().regex(/outside/) })]) })
        .parse(JSON.parse(child.stdout.trim().split('\n').at(-1) ?? ''));
    execFileSync('/usr/bin/unzip', ['-q', split.tempPath], { cwd });
    const inspect = `import PDFKit
for path in CommandLine.arguments.dropFirst() {
let pdf=PDFDocument(url:URL(fileURLWithPath:path))!
for i in 0..<pdf.pageCount {
let page=pdf.page(at:i)!
print(page.string!.trimmingCharacters(in:.whitespacesAndNewlines),page.rotation)
}
}`;
    assert.equal(
        execFileSync('swift', ['-', edited.tempPath, 'Part-0001.pdf', 'Part-0002.pdf'], { cwd, input: inspect, encoding: 'utf8' }).trim(),
        'Second 90\nFirst 0\nFirst 0\nSecond 90',
    );
    assert.deepEqual(await readFile(join(cwd, sourcePath)), original);
    assert.equal((await readdir(join(cwd, 'out'))).length, 2);
});

test('PDF navigation follows reordered pages and excludes destinations in another part', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert navigation '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const helper = resolve('../../dist/standalone/moonvert-native/darwin-arm64/moonvert-native');
    const input = pdfFromObjects([
        '<< /Type /Catalog /Pages 2 0 R /Outlines 5 0 R >>',
        '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 60 60] /Resources <<>> /Contents [] /Annots [7 0 R 8 0 R] >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 60 60] /Resources <<>> /Contents [] >>',
        '<< /Type /Outlines /First 6 0 R /Last 6 0 R /Count 1 >>',
        '<< /Title (Next) /Parent 5 0 R /Dest [4 0 R /XYZ 0 60 null] >>',
        '<< /Type /Annot /Subtype /Link /Rect [0 0 20 10] /Dest [4 0 R /XYZ 0 60 null] >>',
        '<< /Type /Annot /Subtype /Link /Rect [0 15 20 25] /A << /S /URI /URI (https://example.com/) >> >>',
    ]);
    await writeFile(join(cwd, 'input.pdf'), input);
    const first = { index: 0, rotation: 90, splitBefore: false };
    const second = { index: 1, rotation: 0, splitBefore: false };
    for (const [folder, pages] of Object.entries({ reordered: [second, first], split: [first, { ...second, splitBefore: true }] })) {
        await mkdir(join(cwd, folder));
        await writeFile(join(cwd, folder, 'pages.json'), JSON.stringify(pages));
        execFileSync(helper, ['pdf', 'pages', folder, 'input.pdf'], { cwd });
    }
    const inspect = `import PDFKit
for (file,index) in [("reordered",1),("split",0)] {
let pdf = PDFDocument(url:URL(fileURLWithPath:file+"/Part-0001.pdf"))!
let links = pdf.page(at:index)!.annotations
let bookmark = pdf.outlineRoot?.child(at:0)?.destination?.page
let target = links.compactMap { $0.destination?.page }.first
print(bookmark.map { pdf.index(for:$0) } ?? -1, target.map { pdf.index(for:$0) } ?? -1, links.count)
}`;
    assert.equal(execFileSync('swift', ['-'], { cwd, input: inspect, encoding: 'utf8' }).trim(), '0 0 2\n-1 -1 1');
});

import { ConversionManager } from '@moonvert/engine/manager';
import { createEngines } from '@moonvert/engine/runtime';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { z } from 'zod';

test('the relocated helper runs all five engines without checkout dependencies', async (t) => {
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

    const formats = { png: 'jpg', wav: 'mp3', md: 'html', json: 'yaml', geojson: 'gpkg' };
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
        if (fileId === 'json') assert.equal((await readFile(tempPath, 'utf8')).trim(), 'name: Moonvert');
    }
});

test('modular builds isolate missing engines and verify installed copies offline', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert modular '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    if (process.env.BUILD_TYPE !== 'modular') execFileSync('bash', ['../../scripts/build-cli-darwin.sh'], { env: { ...process.env, BUILD_TYPE: 'modular' } });
    const root = join(cwd, 'Moonvert Helper');
    execFileSync('cp', ['-cR', '../../dist/standalone-modular', root]);
    for (const folder of ['pandoc', 'python']) await assert.rejects(stat(join(root, folder)), { code: 'ENOENT' });
    await stat(join(root, 'ffmpeg/darwin-arm64/ffmpeg'));
    await writeFile(join(cwd, 'input.md'), '# Moonvert');
    await writeFile(join(cwd, 'input.json'), '{"name":"Moonvert"}');
    await writeFile(join(cwd, 'input.geojson'), '{"type":"Feature","properties":{},"geometry":{"type":"Point","coordinates":[10,20]}}');
    const conversions = Object.entries({ md: 'html', geojson: 'gpkg', json: 'yaml' }).map(([sourceFormat, targetFormat]) => ({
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
        return z.object({ type: z.literal('result'), results: z.array(result).length(3) }).parse(JSON.parse(child.stdout.trim().split('\n').pop() ?? '')).results;
    }

    const [doc, geo, json] = convert(1);
    assert.ok(!doc.success && doc.error.includes('Pandoc engine is missing'));
    assert.ok(!geo.success && geo.error.includes('Geospatial engine is missing'));
    assert.ok(json.success);
    assert.equal((await readFile(json.tempPath, 'utf8')).trim(), 'name: Moonvert');

    const manifest = z.object({ engines: z.record(z.string(), z.object({ digest: z.string() })) }).parse(JSON.parse(await readFile(join(root, 'engines.json'), 'utf8')));
    for (const [name, entry] of [
        ['pandoc', 'pandoc/darwin-arm64/pandoc'],
        ['geospatial', 'python/darwin/convert_geo'],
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
                engines: createEngines({ pandoc: { kind: 'system', command: 'pandoc' }, geospatial: { kind: 'system', command: 'python3' } }),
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

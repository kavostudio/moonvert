import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { z } from 'zod';
import { AllowedConversionOptions } from '@moonvert/engine/formats';
import { ConversionManager } from '@moonvert/engine/manager';
import { createEngines, type ConversionRuntime } from '@moonvert/engine/runtime';

function cli(input: string) {
    const child = spawnSync(process.execPath, ['../../dist/cli/moonvert.mjs', 'convert'], { input, encoding: 'utf8', timeout: 10000 });
    if (child.error) throw child.error;
    const events = child.stdout
        .trim()
        .split('\n')
        .map((line): unknown => JSON.parse(line));
    return { status: child.status, events };
}

test('Office export adds PDF without exposing presentation or spreadsheet output', () => {
    assert.deepEqual(AllowedConversionOptions.xlsx, ['pdf']);
    assert.deepEqual(AllowedConversionOptions.pptx, ['pdf']);
    assert.ok(AllowedConversionOptions.docx.includes('pdf'));
    assert.ok(AllowedConversionOptions.docx.includes('html'));
    for (const targets of Object.values(AllowedConversionOptions)) {
        assert.ok(!targets.some((format: string) => format === 'pptx' || format === 'xlsx'));
    }
});

test('rejects malformed batches before starting work', () => {
    for (const input of ['{', '{}', '{"outputDirectory":".","conversions":[]}']) {
        const { status, events } = cli(input);
        assert.equal(status, 1);
        assert.equal(events.length, 1);
        z.object({ type: z.literal('error'), error: z.string() }).parse(events[0]);
    }
});

test('a failed file leaves the successful output and original intact', async (t) => {
    const outputDirectory = await mkdtemp(join(tmpdir(), 'moonvert files '));
    t.after(() => rm(outputDirectory, { recursive: true, force: true }));
    const sourcePath = join(outputDirectory, 'input file.json');
    const original = '{"name":"Moonvert"}';
    await writeFile(sourcePath, original);
    const job = { fileId: 'valid', sourcePath, sourceFormat: 'json', targetFormat: 'yaml' };
    const { status, events } = cli(JSON.stringify({ outputDirectory, conversions: [job, { ...job, fileId: 'missing', sourcePath: join(outputDirectory, 'missing.json') }] }));
    assert.equal(status, 1);
    const exportedName = z.literal('input file.yaml');
    const completed = z.object({ current: z.object({ status: z.literal('completed'), suggestedFileName: exportedName }) });
    assert.ok(events.some((event) => completed.safeParse(event).success));
    const result = z
        .object({
            type: z.literal('result'),
            results: z.tuple([
                z.object({ fileId: z.literal('valid'), success: z.literal(true), tempPath: z.string(), suggestedFileName: exportedName }),
                z.object({ fileId: z.literal('missing'), success: z.literal(false) }),
            ]),
        })
        .parse(events.at(-1));
    z.object({ type: z.literal('progress'), completed: z.literal(1), failed: z.literal(1) }).parse(events.at(-2));
    assert.equal((await readFile(result.results[0].tempPath, 'utf8')).trim(), 'name: Moonvert');
    assert.equal(await readFile(sourcePath, 'utf8'), original);
});

test('canceling a batch does not prevent the next batch from running', async (t) => {
    const outputDirectory = await mkdtemp(join(tmpdir(), 'moonvert-cancel-'));
    t.after(() => rm(outputDirectory, { recursive: true, force: true }));
    const runtime: ConversionRuntime = {
        outputDirectory,
        workerDirectory: resolve('../../dist/cli/workers'),
        ffmpegPath: 'ffmpeg',
        engines: createEngines({
            office2pdf: { kind: 'system', command: 'office2pdf' },
            pandoc: { kind: 'system', command: 'pandoc' },
            geospatial: { kind: 'system', command: 'python3' },
        }),
        scriptPath: null,
        videoEncoder: 'software',
        logDebug: () => {},
    };
    const manager = new ConversionManager();
    const sourcePath = join(outputDirectory, 'input.json');
    await writeFile(sourcePath, '{"count":1}');
    const job = { fileId: 'a', sourcePath, sourceFormat: 'json', targetFormat: 'yaml' } as const;
    const canceled = await manager.convertBatch([job, { ...job, fileId: 'b' }], {
        runtime,
        onProgress: ({ current }) => {
            if (current?.status === 'processing') manager.abortAll();
        },
    });
    assert.ok(canceled.every((result) => !result.success && result.error === 'Conversion canceled'));
    const [retry] = await manager.convertBatch([job], { runtime, onProgress: () => {} });
    assert.ok(retry.success);
});

test('image settings resize the same format, preserve the original and isolate unsupported options', async (t) => {
    const outputDirectory = await mkdtemp(join(tmpdir(), 'moonvert images '));
    t.after(() => rm(outputDirectory, { recursive: true, force: true }));
    const sourcePath = join(outputDirectory, 'photo.png');
    const original = await readFile(resolve('../../assets/icon.png'));
    await writeFile(sourcePath, original);
    const input = { sourcePath, sourceFormat: 'png', targetFormat: 'png' };
    const conversions = [
        { ...input, fileId: 'resized', imageOptions: { resize: { mode: 'percentage', value: 25 }, encoding: { mode: 'lossless' }, stripMetadata: true } },
        { ...input, fileId: 'baseline', imageOptions: { resize: { mode: 'percentage', value: 25 }, stripMetadata: true } },
        { ...input, fileId: 'unsupported', imageOptions: { encoding: { mode: 'quality', quality: 72 } } },
        { ...input, fileId: 'jpeg', targetFormat: 'jpg', imageOptions: { resize: { mode: 'fit', width: 320, height: 200 }, progressive: true, quality: 78 } },
        { ...input, fileId: 'webp', targetFormat: 'webp', imageOptions: { resize: { mode: 'width', pixels: 50 }, encoding: { mode: 'lossless' } } },
    ];
    const { status, events } = cli(JSON.stringify({ outputDirectory, conversions }));
    assert.equal(status, 1);
    const file = z.object({ success: z.literal(true), tempPath: z.string() });
    const {
        results: [png, baseline, error, jpg, webp],
    } = z.object({ results: z.tuple([file, file, z.object({ success: z.literal(false), error: z.string() }), file, file]) }).parse(events.at(-1));
    assert.match(error.error, /PNG does not support/);
    const resized = await readFile(png.tempPath);
    assert.ok(resized.length <= (await readFile(baseline.tempPath)).length);
    assert.equal(resized.readUInt32BE(16), 256);
    assert.equal(resized.readUInt32BE(20), 256);
    assert.deepEqual(await readFile(sourcePath), original);
    const jpeg = await readFile(jpg.tempPath);
    const frame = jpeg.indexOf(Buffer.from([0xff, 0xc2]));
    assert.ok(frame > 0, 'Expected progressive JPEG');
    assert.equal(jpeg.readUInt16BE(frame + 5), 200);
    assert.equal(jpeg.readUInt16BE(frame + 7), 200);
    assert.ok((await readFile(webp.tempPath)).includes('VP8L'));
});

test('image edits rotate before cropping and proportional resize', async (t) => {
    const outputDirectory = await mkdtemp(join(tmpdir(), 'moonvert edits '));
    t.after(() => rm(outputDirectory, { recursive: true, force: true }));
    const sourcePath = resolve('../../assets/icon.png');
    const edit = { turns: 1, mirrored: true, left: 25, right: 25, top: 0, bottom: 25 };
    const imageOptions = { edit, resize: { mode: 'percentage', value: 50 } };
    const conversions = [{ sourcePath, sourceFormat: 'png', targetFormat: 'png', fileId: 'edit', imageOptions }];
    const { status, events } = cli(JSON.stringify({ outputDirectory, conversions }));
    assert.equal(status, 0);
    const {
        results: [file],
    } = z.object({ results: z.tuple([z.object({ tempPath: z.string() })]) }).parse(events.at(-1));
    const data = await readFile(file.tempPath);
    assert.deepEqual([data.readUInt32BE(16), data.readUInt32BE(20)], [256, 384]);
});

test('rejects invalid image options before conversion', () => {
    for (const imageOptions of [
        { edit: { turns: 0, mirrored: false, left: 55, right: 45, top: 0, bottom: 0 } },
        { encoding: { mode: 'targetSize', maxBytes: 0 } },
        { resize: { mode: 'percentage', value: 110 } },
        { encoding: { mode: 'quality', quality: 0 } },
        { encoding: { mode: 'lossless' }, quality: 80 },
    ]) {
        const { status, events } = cli(
            JSON.stringify({ outputDirectory: '.', conversions: [{ fileId: 'image', sourcePath: 'photo.png', sourceFormat: 'png', targetFormat: 'webp', imageOptions }] }),
        );
        assert.equal(status, 1);
        z.object({ type: z.literal('error') }).parse(events[0]);
    }
});

test('removing image metadata is opt-in and a larger height never upscales', async (t) => {
    const outputDirectory = await mkdtemp(join(tmpdir(), 'moonvert-metadata-'));
    t.after(() => rm(outputDirectory, { recursive: true, force: true }));
    const sourcePath = join(outputDirectory, 'photo.jpg');
    const file = z.object({ success: z.literal(true), tempPath: z.string() });
    const source = cli(
        JSON.stringify({
            outputDirectory,
            conversions: [
                {
                    fileId: 'source',
                    sourcePath: resolve('../../assets/icon.png'),
                    sourceFormat: 'png',
                    targetFormat: 'jpg',
                    imageOptions: { resize: { mode: 'width', pixels: 64 } },
                },
            ],
        }),
    );
    const jpeg = await readFile(z.object({ results: z.tuple([file]) }).parse(source.events.at(-1)).results[0].tempPath);
    const comment = Buffer.from('Private location');
    const marker = Buffer.from([0xff, 0xfe, 0, comment.length + 2]);
    await writeFile(sourcePath, Buffer.concat([jpeg.subarray(0, 2), marker, comment, jpeg.subarray(2)]));
    const input = { sourcePath, sourceFormat: 'jpg', targetFormat: 'jpg' };
    const { events } = cli(
        JSON.stringify({
            outputDirectory,
            conversions: [
                { ...input, fileId: 'original' },
                { ...input, fileId: 'stripped', imageOptions: { stripMetadata: true, resize: { mode: 'height', pixels: 128 } } },
            ],
        }),
    );
    const {
        results: [original, stripped],
    } = z.object({ results: z.tuple([file, file]) }).parse(events.at(-1));
    assert.ok((await readFile(original.tempPath)).includes(comment));
    const output = await readFile(stripped.tempPath);
    assert.ok(!output.includes(comment));
    const frame = output.indexOf(Buffer.from([0xff, 0xc0]));
    assert.ok(frame > 0);
    assert.equal(output.readUInt16BE(frame + 5), 64);
});

test('target size caps each JPEG and WebP and reports impossible or unsupported limits', async (t) => {
    const outputDirectory = await mkdtemp(join(tmpdir(), 'moonvert-target-'));
    t.after(() => rm(outputDirectory, { recursive: true, force: true }));
    const sourcePath = resolve('../../assets/icon.png');
    function job(targetFormat: string, maxBytes: number) {
        return {
            fileId: targetFormat + maxBytes,
            sourcePath,
            sourceFormat: 'png',
            targetFormat,
            imageOptions: { encoding: { mode: 'targetSize', maxBytes }, resize: { mode: 'width', pixels: 320 } },
        };
    }
    const { events, status } = cli(JSON.stringify({ outputDirectory, conversions: [job('jpg', 6000), job('webp', 6000), job('jpg', 1), job('png', 5000)] }));
    assert.equal(status, 1);
    const success = z.object({ success: z.literal(true), tempPath: z.string() });
    const failure = z.object({ success: z.literal(false), error: z.string() });
    const {
        results: [jpg, webp, tooSmall, unsupported],
    } = z.object({ results: z.tuple([success, success, failure, failure]) }).parse(events.at(-1));
    const jpeg = await readFile(jpg.tempPath);
    const frame = jpeg.indexOf(Buffer.from([0xff, 0xc0]));
    assert.ok(frame > 0 && jpeg.length <= 6000);
    assert.equal(jpeg.readUInt16BE(frame + 7), 320);
    const bytes = await readFile(webp.tempPath);
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    assert.ok(bytes.length <= 6000);
    assert.match(tooSmall.error, /target size/);
    assert.match(unsupported.error, /PNG does not support/);
});

test('same-format compression keeps a smaller original unless a transformation is requested', async (t) => {
    const outputDirectory = await mkdtemp(join(tmpdir(), 'moonvert-original-'));
    t.after(() => rm(outputDirectory, { recursive: true, force: true }));
    const source = {
        sourcePath: resolve('../../assets/icon.png'),
        sourceFormat: 'png',
        targetFormat: 'jpg',
        fileId: 'source',
        imageOptions: { quality: 30, resize: { mode: 'width', pixels: 200 } },
    };
    const success = z.object({ success: z.literal(true), tempPath: z.string() });
    const first = cli(JSON.stringify({ outputDirectory, conversions: [source] }));
    const {
        results: [{ tempPath: sourcePath }],
    } = z.object({ results: z.tuple([success]) }).parse(first.events.at(-1));
    const original = await readFile(sourcePath);
    const encoding = { mode: 'targetSize', maxBytes: 100000 };
    const conversions = [{ encoding }, { encoding: { mode: 'quality', quality: 100 }, progressive: false }, { encoding, resize: { mode: 'width', pixels: 100 } }].map(
        (imageOptions, index) => ({ fileId: String(index), sourcePath, sourceFormat: 'jpg', targetFormat: 'jpeg', imageOptions }),
    );
    const { events } = cli(JSON.stringify({ outputDirectory, conversions }));
    const {
        results: [limited, optimized, resized],
    } = z.object({ results: z.tuple([success, success, success]) }).parse(events.at(-1));
    assert.deepEqual(await readFile(limited.tempPath), original);
    assert.deepEqual(await readFile(optimized.tempPath), original);
    const output = await readFile(resized.tempPath);
    assert.equal(output.readUInt16BE(output.indexOf(Buffer.from([0xff, 0xc0])) + 7), 100);
    assert.deepEqual(await readFile(sourcePath), original);
});

test('video settings reject unrecognized values and unsupported targets', () => {
    const job = { fileId: 'clip', sourcePath: 'clip.mp4', sourceFormat: 'mp4', targetFormat: 'mp4' };
    for (const videoOptions of [
        { quality: 'ultra' },
        { resolution: 900 },
        { frameRate: 0 },
        { removeAudio: 'yes' },
        { maxBytes: 0 },
        { maxBytes: 1.5 },
        { maxBytes: 500000, quality: 'balanced' },
    ]) {
        const { status, events } = cli(JSON.stringify({ outputDirectory: '.', conversions: [{ ...job, videoOptions }] }));
        assert.equal(status, 1);
        z.object({ type: z.literal('error') }).parse(events[0]);
    }
    const { events } = cli(JSON.stringify({ outputDirectory: '.', conversions: [{ ...job, targetFormat: 'gif', videoOptions: { frameRate: 24 } }] }));
    const { results } = z.object({ results: z.tuple([z.object({ success: z.literal(false), error: z.string() })]) }).parse(events.at(-1));
    assert.match(results[0].error, /MP4 or MOV/);
});

test('audio settings reject invalid values and incompatible formats', () => {
    const job = { fileId: 'audio', sourcePath: 'input.wav', sourceFormat: 'wav', targetFormat: 'mp3' };
    for (const audioOptions of [{ bitrate: 128, maxBytes: 500000 }, { maxBytes: -1 }, { channels: 3 }, { sampleRate: '44100' }]) {
        const { status, events } = cli(JSON.stringify({ outputDirectory: '.', conversions: [{ ...job, audioOptions }] }));
        assert.equal(status, 1);
        z.object({ type: z.literal('error') }).parse(events[0]);
    }
    const conversions = [
        { ...job, fileId: 'lossless', targetFormat: 'flac', audioOptions: { maxBytes: 500000 } },
        { ...job, fileId: 'rate', targetFormat: 'opus', audioOptions: { sampleRate: 44100 } },
        { ...job, fileId: 'bitrate', targetFormat: 'ogg', audioOptions: { bitrate: 320 } },
    ];
    const { events } = cli(JSON.stringify({ outputDirectory: '.', conversions }));
    z.object({ results: z.array(z.object({ success: z.literal(false), error: z.string().regex(/Invalid audio settings/) })).length(3) }).parse(events.at(-1));
});

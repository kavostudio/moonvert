import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { z } from 'zod';
import { ConversionManager } from '@moonvert/engine/manager';
import { createEngineResolver, type ConversionRuntime } from '@moonvert/engine/runtime';

function cli(input: string) {
    const child = spawnSync(process.execPath, ['../../dist/cli/moonvert.mjs', 'convert'], { input, encoding: 'utf8', timeout: 10000 });
    if (child.error) throw child.error;
    const events = child.stdout
        .trim()
        .split('\n')
        .map((line): unknown => JSON.parse(line));
    return { status: child.status, events };
}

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
        resolveEngine: createEngineResolver({ pandoc: { kind: 'system', command: 'pandoc' }, geospatial: { kind: 'system', command: 'python3' } }),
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

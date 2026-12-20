import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { z } from 'zod';

test('the relocated helper runs all five engines without checkout dependencies', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert standalone '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const root = join(cwd, 'Moonvert Helper');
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

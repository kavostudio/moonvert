import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { installedEngineResolver } from '@moonvert/engine/runtime';

test('a modular build installs only approved, verified engines and works offline', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert engines '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const directory = join(cwd, 'Application Support/engines');
    const manifest = join(cwd, 'dist/engines.json');
    const script = resolve('../../scripts/package-engines.cjs');
    const bytes = Buffer.from('fake executable');
    const digest = createHash('sha256').update(bytes).digest('hex');
    const entries = ['pandoc/darwin-arm64/pandoc', 'python/darwin/convert_geo'];
    for (const entry of entries) {
        const path = join(cwd, 'dist', entry);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, bytes);
    }
    await writeFile(join(cwd, 'dist/native.sha256'), entries.map((entry) => `${digest}  ${entry}`).join('\n'));
    const tag = execFileSync(process.execPath, [script], { cwd, encoding: 'utf8' }).trim();
    assert.match(tag, /^engines-[a-f0-9]{64}$/);
    execFileSync(process.execPath, [script, manifest], { cwd });
    await writeFile(join(cwd, 'dist', entries[0]), 'modified executable');
    assert.throws(() => execFileSync(process.execPath, [script, manifest], { cwd, stdio: 'pipe' }), /Invalid pandoc binary/);

    const archive = 'pandoc-darwin-arm64.gz';
    const gzip = await readFile(join(cwd, 'dist/distribution', archive));
    let payload = gzip;
    const asset = 'https://release-assets.githubusercontent.com/asset?signature=test';
    let location = 'https://example.org/asset';
    const fetchMock = t.mock.method(globalThis, 'fetch', async (request: string, options: RequestInit) => {
        if (request === `https://github.com/kavostudio/moonvert/releases/download/${tag}/${archive}`) {
            assert.equal(options.redirect, 'manual');
            return Response.redirect(location, 302);
        }
        assert.equal(request, asset);
        assert.equal(options.redirect, 'error');
        return new Response(new Uint8Array(payload));
    });
    const controller = new AbortController();
    const resolveEngine = installedEngineResolver({
        manifest,
        directory,
        consent: async (name, size) => {
            assert.equal(name, 'Pandoc');
            assert.equal(size, gzip.length);
            return true;
        },
    });
    const declined = installedEngineResolver({ manifest, directory, consent: async () => false });
    await assert.rejects(declined('pandoc', new AbortController().signal), /declined/);
    assert.equal(fetchMock.mock.callCount(), 0);

    const folder = join(directory, 'pandoc', digest);
    await assert.rejects(resolveEngine('pandoc', new AbortController().signal), /Unexpected GitHub release redirect/);
    assert.equal(fetchMock.mock.callCount(), 1);
    location = asset;
    payload = Buffer.concat([gzip, Buffer.from('extra')]);
    await assert.rejects(resolveEngine('pandoc', new AbortController().signal), /download size/);
    assert.deepEqual(await readdir(folder), []);
    payload = Buffer.from(gzip);
    payload[4] ^= 1; // Changing gzip metadata leaves the executable intact.
    await assert.rejects(resolveEngine('pandoc', new AbortController().signal), /failed verification/);
    assert.deepEqual(await readdir(folder), []);
    payload = gzip;
    await assert.rejects(
        resolveEngine('pandoc', controller.signal, () => controller.abort()),
        /abort/i,
    );
    assert.deepEqual(await readdir(folder), []);
    const signal = new AbortController().signal;
    const [path, same] = await Promise.all([resolveEngine('pandoc', signal), resolveEngine('pandoc', signal)]);
    assert.equal(path, same);
    assert.deepEqual(await readFile(path), bytes);
    assert.equal((await stat(path)).mode & 0o777, 0o700);
    assert.equal(await declined('pandoc', new AbortController().signal), path);
    assert.equal(fetchMock.mock.callCount(), 9);
});

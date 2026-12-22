import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { installedEngineResolver, resolveEngineStorage, manageEngines, runEngine, type EngineAction } from '@moonvert/engine/runtime';

test('a modular build installs only approved, verified engines and works offline', async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert engines '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const { directory, manifest } = resolveEngineStorage(join(cwd, 'dist'), join(cwd, 'Application Support'));
    assert.equal(directory, join(cwd, 'Application Support/Moonvert/engines'));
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

    const manage = (request: EngineAction) => manageEngines({ manifest, directory }, 'desktop', request, signal);
    const remove = { action: 'remove', engine: 'pandoc' } as const;
    assert.equal((await manage(remove))[0].installedSize, null);
    const [installed] = await manage({ action: 'install', engine: 'pandoc' });
    assert.equal(installed.installedSize, bytes.length);
    assert.equal(installed.downloadSize, gzip.length);

    const previous = join(directory, 'pandoc', 'a'.repeat(64));
    await mkdir(join(previous, '.desktop'), { recursive: true });
    await writeFile(join(previous, 'pandoc'), 'old');
    const shared = join(directory, 'pandoc', 'b'.repeat(64));
    for (const client of ['.desktop', '.cli']) await mkdir(join(shared, client), { recursive: true });
    await writeFile(join(shared, 'pandoc'), 'shared');
    const runtime = { engineClient: 'desktop', logDebug: (message: string) => assert.fail(message) } as const;
    await runEngine(runtime, path, async (executable) => {
        await assert.rejects(manage(remove), /in use/);
        assert.deepEqual(await readFile(executable), bytes);
        return { success: false };
    });
    assert.equal((await manage({ action: 'list' }))[0].storedSize, bytes.length + 9);
    await runEngine(runtime, path, async () => ({ success: true }));
    await assert.rejects(stat(previous), { code: 'ENOENT' });
    assert.equal((await manage(remove))[0].storedSize, 6);
    assert.equal(await readFile(join(shared, 'pandoc'), 'utf8'), 'shared');

    await symlink(shared, folder);
    await assert.rejects(manage(remove), /Invalid engine directory/);
    assert.equal(await readFile(join(shared, 'pandoc'), 'utf8'), 'shared');
});

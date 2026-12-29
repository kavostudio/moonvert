import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { link, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';
import { ConversionManager } from '@moonvert/engine/manager';
import { createEngines, resolveEngineStorage, manageEngines, type EngineAction } from '@moonvert/engine/runtime';

const bytes = Buffer.from('fake executable');
const digest = createHash('sha256').update(bytes).digest('hex');
const script = resolve('../../scripts/package-engines.cjs');
const entries = ['pandoc/darwin-arm64/pandoc', 'python/darwin/convert_geo', 'office2pdf/darwin-arm64/office2pdf'];
const remove = { action: 'remove', engine: 'pandoc' } as const;
const install = { action: 'install', engine: 'pandoc' } as const;
const success = async () => ({ success: true });

async function fixture(t: TestContext) {
    const cwd = await mkdtemp(join(tmpdir(), 'moonvert engines '));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const storage = resolveEngineStorage(join(cwd, 'dist'), join(cwd, 'Application Support'));
    assert.equal(storage.directory, join(cwd, 'Application Support/Moonvert/engines'));
    for (const entry of entries) {
        const path = join(cwd, 'dist', entry);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, bytes);
    }
    await writeFile(join(cwd, 'dist/native.sha256'), entries.map((entry) => `${digest}  ${entry}`).join('\n'));
    const tag = execFileSync(process.execPath, [script], { cwd, encoding: 'utf8' }).trim();
    assert.match(tag, /^engines-[a-f0-9]{64}$/);
    execFileSync(process.execPath, [script, storage.manifest], { cwd });
    const archive = 'pandoc-darwin-arm64.gz';
    const gzip = await readFile(join(cwd, 'dist/distribution', archive));
    const asset = 'https://release-assets.githubusercontent.com/asset?signature=test';
    const server = { location: asset, payload: gzip, offline: false, unavailable: false };
    t.mock.method(globalThis, 'fetch', async (request: string, options: RequestInit) => {
        if (server.unavailable) throw new TypeError('fetch failed');
        assert.ok(!server.offline, 'Unexpected network request');
        if (request === `https://github.com/kavostudio/moonvert/releases/download/${tag}/${archive}`) {
            assert.equal(options.redirect, 'manual');
            return Response.redirect(server.location, 302);
        }
        assert.equal(request, asset);
        assert.equal(options.redirect, 'error');
        return new Response(new Uint8Array(server.payload));
    });
    const folder = join(storage.directory, 'pandoc', digest);
    const manage = (action: EngineAction, signal = new AbortController().signal, report?: (percent: number) => void) => manageEngines(storage, 'desktop', action, signal, report);
    const client = (consent?: () => Promise<boolean>) => createEngines({ ...storage, client: 'desktop', consent, logDebug: (message) => assert.fail(message) });
    return { cwd, storage, manage, client, folder, path: join(folder, 'pandoc'), server, gzip };
}

test('rejects changed native inputs even with a cached manifest', async (t) => {
    const { cwd, storage } = await fixture(t);
    await writeFile(join(cwd, 'dist', entries[0]), 'modified executable');
    assert.throws(() => execFileSync(process.execPath, [script, storage.manifest], { cwd, stdio: 'pipe' }), /Invalid pandoc binary/);
});

test('one prompt per batch and offline reuse', async (t) => {
    const { client, server, path } = await fixture(t);
    const signal = new AbortController().signal;
    server.offline = true;
    await assert.rejects(
        client(async () => false).use('pandoc', signal, () => {}, success),
        /declined/,
    );
    server.offline = false;
    const consent = t.mock.fn(async () => true);
    const engines = client(consent);
    await Promise.all([1, 2].map(() => engines.use('pandoc', signal, () => {}, success)));
    assert.equal(consent.mock.callCount(), 1);
    assert.deepEqual(await readFile(path), bytes);
    assert.equal((await stat(path)).mode & 0o777, 0o700);
    server.offline = true;
    await client().use('pandoc', new AbortController().signal, () => {}, success);
});

test('conversion reports engine bytes once per batch and skips download progress offline', async (t) => {
    const { client, gzip, server } = await fixture(t);
    const signal = new AbortController().signal;
    const engines = client(async () => true);
    const report = t.mock.fn();
    await Promise.all([1, 2].map(() => engines.use('pandoc', signal, report, success)));
    const total = gzip.length;
    assert.deepEqual(
        report.mock.calls.map((call) => call.arguments[0]),
        [
            { label: 'Pandoc', received: 0, total, percent: 0 },
            { label: 'Pandoc', received: total, total, percent: 100 },
        ],
    );
    server.offline = true;
    await client().use('pandoc', new AbortController().signal, () => assert.fail('Unexpected download'), success);
});

test('rejects redirects, extra bytes and altered gzip metadata', async (t) => {
    const { manage, server, folder, gzip } = await fixture(t);
    const asset = server.location;
    server.location = 'https://example.org/asset';
    await assert.rejects(manage(install), /Unexpected GitHub release redirect/);
    server.location = asset;
    server.payload = Buffer.concat([gzip, Buffer.from('extra')]);
    await assert.rejects(manage(install), /download size/);
    server.payload = Buffer.from(gzip);
    server.payload[4] ^= 1;
    await assert.rejects(manage(install), /failed verification/);
    assert.deepEqual(await readdir(folder), []);
});

test('cancel leaves no partial engine, repair replaces only after verification', async (t) => {
    const { manage, folder, path, gzip, server } = await fixture(t);
    const controller = new AbortController();
    await assert.rejects(
        manage(install, controller.signal, () => controller.abort()),
        /abort/i,
    );
    assert.deepEqual(await readdir(folder), []);
    const [installed] = await manage(install);
    assert.equal(installed.installedSize, bytes.length);
    assert.equal(installed.downloadSize, gzip.length);
    await writeFile(path, Buffer.alloc(bytes.length));
    assert.equal((await manage({ action: 'list' }))[0].status, 'corrupted');
    const repair = { action: 'repair', engine: 'pandoc' } as const;
    server.payload = Buffer.concat([gzip, Buffer.from('extra')]);
    await assert.rejects(manage(repair), /download size/);
    assert.deepEqual(await readFile(path), Buffer.alloc(bytes.length));
    server.payload = gzip;
    assert.equal((await manage(repair))[0].status, 'installed');
    assert.deepEqual(await readFile(path), bytes);
});

test('active links prevent removal and abandoned work is recovered', async (t) => {
    const { manage, client, folder, path } = await fixture(t);
    await manage(install);
    await client().use(
        'pandoc',
        new AbortController().signal,
        () => {},
        async (executable) => {
            await assert.rejects(manage(remove), /in use/);
            assert.deepEqual(await readFile(executable), bytes);
            return { success: false };
        },
    );
    for (const kind of ['use', 'install']) {
        const temp = join(folder, `.${kind}-2147483647-abcdef`);
        await mkdir(temp);
        await link(path, join(temp, 'pandoc'));
    }
    assert.equal((await manage(remove))[0].installedSize, null);
    await assert.rejects(stat(folder), { code: 'ENOENT' });
});

test('only successful replacement retires older, unshared versions', async (t) => {
    const { manage, client, folder } = await fixture(t);
    const previous = join(dirname(folder), 'a'.repeat(64));
    await mkdir(join(previous, '.desktop'), { recursive: true });
    await writeFile(join(previous, 'pandoc'), 'old');
    const shared = join(dirname(folder), 'b'.repeat(64));
    for (const name of ['.desktop', '.cli']) await mkdir(join(shared, name), { recursive: true });
    await writeFile(join(shared, 'pandoc'), 'shared');
    await manage(install);
    const use = (ok: boolean) =>
        client().use(
            'pandoc',
            new AbortController().signal,
            () => {},
            async () => ({ success: ok }),
        );
    await use(false);
    assert.equal((await manage({ action: 'list' }))[0].storedSize, bytes.length + 9);
    await use(true);
    await assert.rejects(stat(previous), { code: 'ENOENT' });
    assert.equal((await manage(remove))[0].storedSize, 6);
    await symlink(shared, folder);
    await assert.rejects(manage(remove), /Invalid engine directory/);
    assert.equal(await readFile(join(shared, 'pandoc'), 'utf8'), 'shared');
});

test('publishing reuses matching releases and only treats HTTP 404 as absent', async (t) => {
    const { cwd, storage } = await fixture(t);
    const manifest = await readFile(storage.manifest, 'utf8');
    assert.equal(await readFile(join(cwd, 'dist/distribution/engines.json'), 'utf8'), manifest);
    const mock = join(cwd, 'github.cjs');
    await writeFile(
        mock,
        `
        const { tag, engines } = ${manifest};
        const assets = Object.entries(engines).map(([name, pin]) => ({
            name: name + '-darwin-arm64.gz', state: 'uploaded', size: pin.downloadSize, digest: 'sha256:' + pin.archiveDigest
        }));
        if (process.env.MISMATCH) assets[1].digest = 'wrong';
        require('node:timers/promises').setTimeout = async () => {};
        const statuses = process.env.STATUS.split(',').map(Number);
        global.fetch = async () => {
            if (!statuses.length) throw new Error('Unexpected request');
            return Response.json({ tag_name: tag, assets }, { status: statuses.shift() });
        };
    `,
    );
    const verify = (statuses: number[], flag?: '--allow-missing' | '--wait-for-release', { mismatch = false } = {}) =>
        execFileSync(process.execPath, ['--require', mock, resolve('../../scripts/verify-engine-release.cjs'), storage.manifest, ...(flag ? [flag] : [])], {
            cwd,
            encoding: 'utf8',
            stdio: 'pipe',
            env: { STATUS: statuses.join(','), MISMATCH: mismatch ? 'yes' : '' },
        });
    assert.match(verify([200], '--allow-missing'), /Verified/);
    assert.equal(verify([404], '--allow-missing').trim(), 'missing');
    assert.throws(() => verify([404]), /HTTP 404/);
    assert.throws(() => verify([403], '--allow-missing'), /HTTP 403/);
    assert.throws(() => verify([200], '--allow-missing', { mismatch: true }), /mismatched geospatial/);
    assert.match(verify([404, 404, 200], '--wait-for-release'), /Verified/);
    assert.throws(() => verify([404, 403], '--wait-for-release'), /HTTP 403/);
    assert.throws(() => verify([404, 200], '--wait-for-release', { mismatch: true }), /mismatched geospatial/);
    assert.throws(() => verify([404, 404, 404, 404, 404, 404], '--wait-for-release'), /HTTP 404/);
});

test('mixed engines queue consent and skip canceled work', async (t) => {
    const { client } = await fixture(t);
    const controller = new AbortController();
    const consent = t.mock.fn(async () => {
        await new Promise<void>((resolve) => setImmediate(resolve));
        controller.abort();
        return false;
    });
    const engines = client(consent);
    const first = engines.use('pandoc', controller.signal, () => {}, success);
    const second = engines.use('geospatial', controller.signal, () => {}, success);
    await Promise.all([assert.rejects(first, /declined/), assert.rejects(second, /abort/i)]);
    assert.equal(consent.mock.callCount(), 1);
});

test('manual cleanup leaves active, shared and unknown versions untouched when the current engine is missing', async (t) => {
    const { manage, folder } = await fixture(t);
    const [unused, active, shared, unknown] = ['a', 'b', 'c', 'd'].map((name) => join(dirname(folder), name.repeat(64)));
    for (const dir of [unused, active, shared, unknown]) {
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, 'pandoc'), bytes);
        if (dir !== unknown) await mkdir(join(dir, '.desktop-ready'));
    }
    await mkdir(join(shared, '.cli'));
    await link(join(active, 'pandoc'), join(active, 'in-use'));
    const [before] = await manage({ action: 'list' });
    assert.equal(before.unusedSize, bytes.length);
    const [after] = await manage({ action: 'cleanup', engine: 'pandoc' });
    assert.equal(after.status, 'missing');
    assert.equal(after.storedSize, 3 * bytes.length);
    assert.equal(after.unusedSize, 0);
    await assert.rejects(stat(unused), { code: 'ENOENT' });
    for (const dir of [active, shared, unknown]) assert.deepEqual(await readFile(join(dir, 'pandoc')), bytes);
});

test('mixed batches distinguish declined downloads from network failures and share Settings errors', async (t) => {
    const { cwd, storage, manage, server } = await fixture(t);
    server.unavailable = true;
    const engines = createEngines({ ...storage, client: 'desktop', consent: async (label) => label === 'Pandoc', logDebug: () => {} });
    const results = await new ConversionManager().convertBatch(
        [
            { fileId: 'map', sourcePath: join(cwd, 'map.geojson'), sourceFormat: 'geojson', targetFormat: 'gpkg' },
            { fileId: 'doc', sourcePath: join(cwd, 'doc.md'), sourceFormat: 'md', targetFormat: 'html' },
        ],
        {
            runtime: { engines, outputDirectory: cwd, workerDirectory: cwd, scriptPath: null, ffmpegPath: 'ffmpeg', videoEncoder: 'software', logDebug: () => {} },
            onProgress: () => {},
        },
    );
    const [map, doc] = results;
    assert.ok(!map.success && map.reason === 'download-declined');
    assert.ok(!doc.success && !doc.reason && doc.error?.includes('connection'));
    await assert.rejects(manage(install), { message: doc.error });
});

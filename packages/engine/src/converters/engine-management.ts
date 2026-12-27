import { link, lstat, mkdir, mkdtemp, readdir, rm, rmdir, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import { EngineError, engineId, verifyInstalledEngine, engines, engineFolder, readManifest, resolveInstalledEngine, type InstalledEngines } from './installed-engine';

export const engineAction = z.discriminatedUnion('action', [
    z.object({ action: z.literal('list') }),
    z.object({ action: z.enum(['install', 'repair']), engine: engineId }),
    z.object({ action: z.enum(['remove', 'cleanup']), engine: engineId }),
]);
export type EngineAction = z.infer<typeof engineAction>;
export type EngineClient = 'desktop' | 'cli';

function missing(error: unknown) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
}

async function versions(root: string) {
    const entries = await readdir(root, { withFileTypes: true }).catch(missing);
    return (entries ?? []).filter((entry) => entry.isDirectory() && /^[a-f0-9]{64}$/.test(entry.name)).map((entry) => join(root, entry.name));
}

async function engineFile(folder: string, file: string) {
    const info = await lstat(join(folder, file)).catch(missing);
    if (info && !info.isFile()) throw new Error('Invalid engine file.');
    return info;
}

export async function listEngines(source: InstalledEngines, client: EngineClient) {
    const { engines: pins } = await readManifest(source);
    return Promise.all(
        engineId.options.map(async (engine) => {
            const { digest, downloadSize } = pins[engine];
            const { binary, label } = engines[engine];
            const file = basename(binary);
            let installedSize: number | null = null;
            let storedSize = 0;
            let unusedSize = 0;
            const current = await engineFolder(source, engine, digest);
            for (const folder of await versions(dirname(current))) {
                await recoverInterruptedWork(folder, file);
                const info = await engineFile(folder, file);
                const size = info?.size ?? null;
                if (folder !== current && info?.nlink === 1 && (await ownership(folder, client)) === 'exclusive') unusedSize += info.size;
                storedSize += size ?? 0;
                if (folder === current) installedSize = size;
            }
            const status = await verifyInstalledEngine(join(current, file), pins[engine]);
            return { engine, label, downloadSize, installedSize, storedSize, unusedSize, status };
        }),
    );
}
export type EngineInfo = Awaited<ReturnType<typeof listEngines>>[number];

// A forced quit bypasses finally. Only remove our own known files after the owning process exits.
async function recoverInterruptedWork(folder: string, file: string) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
        const match = /^\.(?:use|install)-(\d+)-[a-zA-Z0-9]{6}$/.exec(entry.name);
        if (!entry.isDirectory() || !match) continue;
        try {
            process.kill(Number(match[1]), 0);
        } catch (error) {
            if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) continue;
            const dir = join(folder, entry.name);
            await unlink(join(dir, file)).catch(missing);
            if (!(await readdir(dir).catch(missing))?.length) await rmdir(dir).catch(missing);
        }
    }
}

async function removeVersion(folder: string, file: string) {
    await recoverInterruptedWork(folder, file);
    const info = await engineFile(folder, file);
    if (!info) return;
    if (info.nlink > 1) throw new EngineError('This engine is in use. Try again after conversion.');
    await unlink(join(folder, file));
    for (const entry of await readdir(folder, { withFileTypes: true })) {
        if (entry.isDirectory() && /^\.(desktop|cli)(-ready)?$/.test(entry.name)) await rmdir(join(folder, entry.name)).catch(missing);
    }
    await rmdir(folder).catch((error) => {
        if (error instanceof Error && 'code' in error && error.code === 'ENOTEMPTY') return;
        return missing(error);
    });
}

export async function manageEngines(source: InstalledEngines, client: EngineClient, request: EngineAction, signal: AbortSignal, report?: (percent: number) => void) {
    const action = engineAction.parse(request);
    if (action.action === 'install' || action.action === 'repair') {
        const path = await resolveInstalledEngine(action.engine, source, signal, (download) => report?.(download.percent), action.action);
        await mkdir(join(dirname(path), '.' + client), { recursive: true });
    } else if (action.action === 'remove' || action.action === 'cleanup') {
        const { digest } = (await readManifest(source)).engines[action.engine];
        const folder = await engineFolder(source, action.engine, digest);
        if (action.action === 'cleanup') await cleanVersions(join(folder, basename(engines[action.engine].binary)), client);
        else if ((await lstat(folder).catch(missing))?.isDirectory()) await removeVersion(folder, basename(engines[action.engine].binary));
    }
    return listEngines(source, client);
}

async function ownership(folder: string, client: EngineClient) {
    const names = await readdir(folder);
    const claims = (owner: EngineClient) => names.includes('.' + owner) || names.includes('.' + owner + '-ready');
    if (!claims(client)) return 'unowned';
    return claims(client === 'desktop' ? 'cli' : 'desktop') ? 'shared' : 'exclusive';
}

// The host manifest pins the active digest, even after a rollback.
async function cleanVersions(current: string, client: EngineClient) {
    const parent = dirname(current);
    const file = basename(current);
    for (const folder of await versions(dirname(parent))) {
        if (folder === parent) continue;
        await recoverInterruptedWork(folder, file);
        const info = await engineFile(folder, file);
        if (!info || info.nlink > 1) continue;
        const owner = await ownership(folder, client);
        if (owner === 'exclusive') await removeVersion(folder, file);
        if (owner === 'shared') {
            await rmdir(join(folder, '.' + client + '-ready')).catch(missing);
            await rmdir(join(folder, '.' + client)).catch(missing);
        }
    }
}

async function retireOlderVersions(current: string, client: EngineClient) {
    const ready = join(dirname(current), `.${client}-ready`);
    if (await mkdir(ready, { recursive: true })) await cleanVersions(current, client);
}

export async function useInstalledEngine<T extends { success: boolean }>(
    path: string,
    client: EngineClient,
    run: (executable: string) => Promise<T>,
    warn: (message: string) => void,
): Promise<T> {
    const folder = dirname(path);
    // Keep an installed engine reclaimable even if its first conversion fails.
    await mkdir(join(folder, '.' + client), { recursive: true });
    // The running process keeps its own link even if another client removes the cached path.
    const active = await mkdtemp(join(folder, `.use-${process.pid}-`));
    try {
        const executable = join(active, basename(path));
        await link(path, executable);
        const result = await run(executable);
        if (result.success) await retireOlderVersions(path, client).catch((error: unknown) => warn(`Engine cleanup failed: ${String(error)}`));
        return result;
    } finally {
        await rm(active, { recursive: true, force: true }).catch((error: unknown) => warn(`Engine link cleanup failed: ${String(error)}`));
    }
}

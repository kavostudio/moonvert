import { link, lstat, mkdir, mkdtemp, readdir, rm, rmdir, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import { engines, engineFolder, readManifest, resolveInstalledEngine, type InstalledEngines } from './installed-engine';

const names = ['pandoc', 'geospatial'] as const;
export const engineAction = z.discriminatedUnion('action', [
    z.object({ action: z.literal('list') }),
    z.object({ action: z.literal('install'), engine: z.enum(names) }),
    z.object({ action: z.literal('remove'), engine: z.enum(names) }),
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

export async function listEngines(source: InstalledEngines) {
    const { engines: pins } = await readManifest(source);
    return Promise.all(
        names.map(async (engine) => {
            const { digest, downloadSize } = pins[engine];
            const { file, label } = engines[engine];
            let installedSize: number | null = null;
            let storedSize = 0;
            const current = await engineFolder(source, engine, digest);
            for (const folder of await versions(dirname(current))) {
                const size = (await engineFile(folder, file))?.size ?? null;
                storedSize += size ?? 0;
                if (folder === current) installedSize = size;
            }
            return { engine, label, downloadSize, installedSize, storedSize };
        }),
    );
}
export type EngineInfo = Awaited<ReturnType<typeof listEngines>>[number];

async function removeVersion(folder: string, file: string) {
    const info = await engineFile(folder, file);
    if (!info) return;
    if (info.nlink > 1) throw new Error('This engine is in use. Try again after conversion.');
    await unlink(join(folder, file));
    for (const client of ['desktop', 'cli']) await rmdir(join(folder, '.' + client)).catch(missing);
    await rmdir(folder).catch((error) => {
        if (error instanceof Error && 'code' in error && error.code === 'ENOTEMPTY') return;
        return missing(error);
    });
}

export async function manageEngines(source: InstalledEngines, client: EngineClient, request: EngineAction, signal: AbortSignal) {
    const action = engineAction.parse(request);
    if (action.action === 'install') {
        const path = await resolveInstalledEngine(action.engine, { ...source, consent: async () => true }, signal);
        await mkdir(join(dirname(path), '.' + client), { recursive: true });
    } else if (action.action === 'remove') {
        const { digest } = (await readManifest(source)).engines[action.engine];
        const folder = await engineFolder(source, action.engine, digest);
        if ((await lstat(folder).catch(missing))?.isDirectory()) await removeVersion(folder, engines[action.engine].file);
    }
    return listEngines(source);
}

// Each client claims versions it has used. Only retire its own previous claims after a successful conversion.
async function retireOlderVersions(current: string, client: EngineClient) {
    const parent = dirname(current);
    for (const folder of await versions(dirname(parent))) {
        if (folder === parent) continue;
        const claim = join(folder, '.' + client);
        if (!(await lstat(claim).catch(missing))?.isDirectory()) continue;
        const info = await engineFile(folder, basename(current));
        if (!info || info.nlink > 1) continue;
        const other = client === 'cli' ? '.desktop' : '.cli';
        if (await lstat(join(folder, other)).catch(missing)) await rmdir(claim);
        else await removeVersion(folder, basename(current));
    }
}

export async function useInstalledEngine<T extends { success: boolean }>(
    path: string,
    client: EngineClient,
    run: (executable: string) => Promise<T>,
    warn: (message: string) => void,
): Promise<T> {
    const folder = dirname(path);
    // The running process keeps its own link even if another client removes the cached path.
    const active = await mkdtemp(join(folder, '.use-'));
    try {
        const executable = join(active, basename(path));
        await link(path, executable);
        await mkdir(join(folder, '.' + client), { recursive: true });
        const result = await run(executable);
        if (result.success) await retireOlderVersions(path, client).catch((error: unknown) => warn(`Engine cleanup failed: ${String(error)}`));
        return result;
    } finally {
        await rm(active, { recursive: true, force: true }).catch((error: unknown) => warn(`Engine link cleanup failed: ${String(error)}`));
    }
}

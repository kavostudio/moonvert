import pLimit from 'p-limit';
import { createHash } from 'node:crypto';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import { access, chmod, link, lstat, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { z } from 'zod';

import type { EngineDownload } from '../conversion.types';
import engines from './engines.json';
export { engines };
export const engineId = z.enum(Object.keys(engines).filter((key): key is keyof typeof engines => Object.hasOwn(engines, key)));
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const binary = z.object({
    digest: sha256,
    archiveDigest: sha256,
    size: z.number().int().positive(),
    downloadSize: z.number().int().positive(),
});
const manifest = z.object({
    tag: z.string().regex(/^engines-[a-f0-9]{64}$/),
    engines: z.record(engineId, binary),
});
export type Engine = keyof typeof engines;
export type InstalledEngines = {
    manifest: string;
    directory: string;
    consent?: (label: string, bytes: number) => Promise<boolean>;
};

export async function readManifest(source: InstalledEngines) {
    return manifest.parse(JSON.parse(await readFile(source.manifest, 'utf8')));
}

// Never follow directory symlinks when managing executable files.
export async function engineFolder(source: InstalledEngines, engine: Engine, digest: string) {
    const root = join(source.directory, engine);
    const folder = join(root, digest);
    for (const path of [source.directory, root, folder]) {
        try {
            if (!(await lstat(path)).isDirectory()) throw new Error('Invalid engine directory.');
        } catch (error) {
            if (error instanceof Error && 'code' in error && error.code === 'ENOENT') break;
            throw error;
        }
    }
    return folder;
}

export class EngineError extends Error {}
export class DownloadDeclined extends EngineError {}

export function engineErrorMessage(error: unknown) {
    if (error instanceof EngineError) return error.message;
    if (error instanceof Error && 'code' in error) {
        if (error.code === 'ENOSPC') return 'Free up disk space and try again.';
        if (error.code === 'Z_DATA_ERROR' || error.code === 'Z_BUF_ERROR') return 'The downloaded archive is damaged. Retry the download.';
    }
    if (error instanceof TypeError || (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)))
        return 'Download failed. Check your connection and try again.';
    return 'Could not access engine files. Check folder permissions and try again.';
}

// Settings and conversions share the same installer and native consent UI.
const queueInstall = pLimit(1);

export async function verifyInstalledEngine(path: string, pin: z.infer<typeof binary>, signal?: AbortSignal) {
    try {
        const info = await lstat(path);
        if (!info.isFile()) throw new EngineError('Invalid engine file.');
        if (info.size !== pin.size) return 'corrupted';
        await access(path, constants.X_OK);
        const hash = createHash('sha256');
        for await (const chunk of createReadStream(path, { signal })) hash.update(chunk);
        return hash.digest('hex') === pin.digest ? 'installed' : 'corrupted';
    } catch (error) {
        if (error instanceof Error && 'code' in error) {
            if (error.code === 'ENOENT') return 'missing';
            if (error.code === 'EACCES') return 'corrupted';
        }
        throw error;
    }
}

export function resolveInstalledEngine(...args: Parameters<typeof ensureInstalled>) {
    return queueInstall(ensureInstalled, ...args).catch((error: unknown) => {
        if (error instanceof EngineError || (error instanceof Error && error.name === 'AbortError')) throw error;
        throw new EngineError(engineErrorMessage(error), { cause: error });
    });
}

async function ensureInstalled(
    engine: Engine,
    source: InstalledEngines,
    signal: AbortSignal,
    report?: (download: EngineDownload) => void,
    mode: 'convert' | 'install' | 'repair' = 'convert',
) {
    signal.throwIfAborted();
    const { label, binary } = engines[engine];
    const { engines: entries, tag } = await readManifest(source);
    const pin = entries[engine];
    const folder = await engineFolder(source, engine, pin.digest);
    const path = join(folder, basename(binary));
    const status = await verifyInstalledEngine(path, pin, signal);
    if (status === 'installed') return path;
    if (status === 'corrupted' && mode !== 'repair') throw new EngineError(`${label} engine failed verification. Repair it in Settings or run moonvert engines repair ${engine}.`);
    signal.throwIfAborted();
    if (mode === 'convert') {
        if (!source.consent) throw new EngineError(`${label} engine is missing.`);
        if (!(await source.consent(label, pin.downloadSize))) throw new DownloadDeclined(`${label} download declined.`);
    }
    signal.throwIfAborted();
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const staging = await mkdtemp(join(folder, `.install-${process.pid}-`));
    const temp = join(staging, basename(path));
    try {
        const url = `https://github.com/kavostudio/moonvert/releases/download/${tag}/${engine}-darwin-arm64.gz`;
        await downloadEngine(url, temp, pin, signal, label, report);
        await chmod(temp, 0o700);
        signal.throwIfAborted();
        if (status === 'corrupted') {
            await rename(temp, path);
        } else {
            try {
                await link(temp, path);
            } catch (error) {
                if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
                if ((await verifyInstalledEngine(path, pin, signal)) !== 'installed') throw new EngineError('Installed engine failed verification.');
            }
        }
        return path;
    } finally {
        await rm(staging, { recursive: true, force: true });
    }
}

async function downloadEngine(
    url: string,
    temp: string,
    { size, downloadSize, archiveDigest, digest }: z.infer<typeof binary>,
    signal: AbortSignal,
    label: string,
    report?: (download: EngineDownload) => void,
) {
    report?.({ label, received: 0, total: downloadSize, percent: 0 });
    signal.throwIfAborted();
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(300000)]);
    const options = { signal: timeout, headers: { 'Accept-Encoding': 'identity' } };
    let response = await fetch(url, { ...options, redirect: 'manual' });
    if (response.status === 302) {
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location || new URL(location).origin !== 'https://release-assets.githubusercontent.com') throw new EngineError('Unexpected GitHub release redirect.');
        response = await fetch(location, { ...options, redirect: 'error' });
    }
    if (response.status !== 200 || !response.body) {
        await response.body?.cancel();
        throw new EngineError(`Engine release unavailable (HTTP ${response.status}).`);
    }

    const compressed = createHash('sha256');
    let received = 0;
    let written = 0;
    let percent = 0;
    const hash = createHash('sha256');
    await pipeline(
        response.body,
        async function* (chunks: AsyncIterable<Uint8Array>) {
            for await (const chunk of chunks) {
                received += chunk.length;
                compressed.update(chunk);
                if (received > downloadSize) throw new EngineError('Unexpected engine download size.');
                const next = Math.floor((received * 100) / downloadSize);
                if (next !== percent) report?.({ label, received, total: downloadSize, percent: next });
                percent = next;
                yield chunk;
            }
        },
        createGunzip(),
        async function* (chunks: AsyncIterable<Uint8Array>) {
            for await (const chunk of chunks) {
                written += chunk.length;
                if (written > size) throw new EngineError('Unexpected engine size.');
                hash.update(chunk);
                yield chunk;
            }
        },
        createWriteStream(temp, { flags: 'wx', mode: 0o600 }),
        { signal: timeout },
    ).catch((error: unknown) => {
        timeout.throwIfAborted();
        throw error;
    });
    if (received !== downloadSize || written !== size || compressed.digest('hex') !== archiveDigest || hash.digest('hex') !== digest)
        throw new EngineError('Engine download failed verification.');
}

import { createHash } from 'node:crypto';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import { access, chmod, link, lstat, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { z } from 'zod';

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const binary = z.object({
    digest: sha256,
    archiveDigest: sha256,
    size: z.number().int().positive(),
    downloadSize: z.number().int().positive(),
});
const manifest = z.object({
    tag: z.string().regex(/^engines-[a-f0-9]{64}$/),
    engines: z.object({ pandoc: binary, geospatial: binary }),
});
export const engines = {
    pandoc: { label: 'Pandoc', file: 'pandoc' },
    geospatial: { label: 'Geospatial', file: 'convert_geo' },
};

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

export async function resolveInstalledEngine(engine: Engine, source: InstalledEngines, signal: AbortSignal, report?: (message: string) => void): Promise<string> {
    const { label, file } = engines[engine];
    const { engines: entries, tag } = await readManifest(source);
    const { digest, size, downloadSize, archiveDigest } = entries[engine];
    const folder = await engineFolder(source, engine, digest);
    const path = join(folder, file);
    const existing = await lstat(path).catch((error: unknown) => {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
        throw error;
    });
    if (existing) {
        if (!existing.isFile()) throw new Error(`Invalid ${label} engine file.`);
        await access(path, constants.X_OK);
        const hash = createHash('sha256');
        for await (const chunk of createReadStream(path, { signal })) hash.update(chunk);
        if (hash.digest('hex') !== digest) throw new Error(`${label} engine failed verification.`);
        return path;
    }

    signal.throwIfAborted();
    if (!source.consent) throw new Error(`${label} engine is missing.`);
    if (!(await source.consent(label, downloadSize))) throw new Error(`${label} download declined.`);
    signal.throwIfAborted();

    await mkdir(folder, { recursive: true, mode: 0o700 });
    const staging = await mkdtemp(join(folder, '.install-'));
    const temp = join(staging, file);
    try {
        const timeout = AbortSignal.any([signal, AbortSignal.timeout(300000)]);
        const url = `https://github.com/kavostudio/moonvert/releases/download/${tag}/${engine}-darwin-arm64.gz`;
        const options = { signal: timeout, headers: { 'Accept-Encoding': 'identity' } };
        let response = await fetch(url, { ...options, redirect: 'manual' });
        if (response.status === 302) {
            const location = response.headers.get('location');
            await response.body?.cancel();
            if (!location || new URL(location).origin !== 'https://release-assets.githubusercontent.com') throw new Error('Unexpected GitHub release redirect.');
            response = await fetch(location, { ...options, redirect: 'error' });
        }
        if (response.status !== 200 || !response.body) {
            await response.body?.cancel();
            throw new Error(`${label} download failed (HTTP ${response.status}).`);
        }

        const compressed = createHash('sha256');
        let received = 0;
        let written = 0;
        let percent = -1;
        const hash = createHash('sha256');
        await pipeline(
            response.body,
            async function* (chunks: AsyncIterable<Uint8Array>) {
                for await (const chunk of chunks) {
                    received += chunk.length;
                    compressed.update(chunk);
                    if (received > downloadSize) throw new Error(`Unexpected ${label} download size.`);
                    const next = Math.floor((received * 100) / downloadSize);
                    if (next !== percent) report?.(`Downloading ${label} (${next}%)`);
                    percent = next;
                    yield chunk;
                }
            },
            createGunzip(),
            async function* (chunks: AsyncIterable<Uint8Array>) {
                for await (const chunk of chunks) {
                    written += chunk.length;
                    if (written > size) throw new Error(`Unexpected ${label} engine size.`);
                    hash.update(chunk);
                    yield chunk;
                }
            },
            createWriteStream(temp, { flags: 'wx', mode: 0o600 }),
            { signal: timeout },
        );
        if (received !== downloadSize || written !== size || compressed.digest('hex') !== archiveDigest || hash.digest('hex') !== digest)
            throw new Error(`${label} engine failed verification.`);
        await chmod(temp, 0o700);
        signal.throwIfAborted();
        // Another process may have installed the same version while this one downloaded.
        try {
            await link(temp, path);
        } catch (error) {
            if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
            return await resolveInstalledEngine(engine, { ...source, consent: undefined }, signal);
        }
        return path;
    } finally {
        await rm(staging, { recursive: true, force: true });
    }
}

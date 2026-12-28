import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import type { EngineDownload } from '../conversion.types';
import { type Engine, type InstalledEngines, resolveInstalledEngine } from './installed-engine';
import { useInstalledEngine, type EngineClient } from './engine-management';
export { engineAction, manageEngines, type EngineInfo, type EngineAction } from './engine-management';
export { engineErrorMessage } from './installed-engine';

type LocalEngine = { kind: 'system'; command: string } | { kind: 'bundled'; path: string };
type EngineSources = Record<Engine, LocalEngine> | (InstalledEngines & { client: EngineClient; logDebug: (message: string) => void });

export type ConversionRuntime = {
    outputDirectory: string;
    workerDirectory: string;
    nativeHelperPath?: string;
    ffmpegPath: string;
    engines: ReturnType<typeof createEngines>;
    scriptPath: string | null;
    videoEncoder: 'videotoolbox' | 'software';
    logDebug: (message: string, meta?: Record<string, unknown>) => void;
};

export function resolveEngineStorage(resourcesPath: string, appData: string) {
    return { manifest: join(resourcesPath, 'engines.json'), directory: join(appData, 'Moonvert', 'engines') };
}

export function createEngines(sources: EngineSources) {
    // All files in a batch share one prompt and verification per engine.
    const batches = new WeakMap<AbortSignal, Partial<Record<Engine, Promise<string>>>>();
    async function resolve(engine: Engine, signal: AbortSignal, report: (download: EngineDownload) => void) {
        if ('client' in sources) return resolveInstalledEngine(engine, sources, signal, report);
        const source = sources[engine];
        if (source.kind === 'system') return source.command;
        await access(source.path, constants.X_OK);
        return source.path;
    }
    return {
        async use<T extends { success: boolean }>(engine: Engine, signal: AbortSignal, report: (download: EngineDownload) => void, run: (path: string) => Promise<T>) {
            let batch = batches.get(signal);
            if (!batch) {
                batch = {};
                batches.set(signal, batch);
            }
            batch[engine] ??= resolve(engine, signal, report);
            const path = await batch[engine];
            signal.throwIfAborted();
            return 'client' in sources ? useInstalledEngine(path, sources.client, run, sources.logDebug) : run(path);
        },
    };
}

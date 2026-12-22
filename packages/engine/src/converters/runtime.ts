import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { type Engine, type InstalledEngines, resolveInstalledEngine } from './installed-engine';

import { useInstalledEngine, type EngineClient } from './engine-management';
export { engineAction, manageEngines, type EngineInfo, type EngineAction } from './engine-management';

type EngineSource = { kind: 'system'; command: string } | { kind: 'bundled'; path: string } | ({ kind: 'installed' } & InstalledEngines);

export type ConversionRuntime = {
    engineClient?: EngineClient;
    outputDirectory: string;
    workerDirectory: string;
    ffmpegPath: string;
    resolveEngine: (engine: Engine, signal: AbortSignal, report?: (message: string) => void) => Promise<string>;
    scriptPath: string | null;
    videoEncoder: 'videotoolbox' | 'software';
    logDebug: (message: string, meta?: Record<string, unknown>) => void;
};

async function resolveExecutable(engine: Engine, source: EngineSource, signal: AbortSignal, report?: (message: string) => void): Promise<string> {
    if (source.kind === 'system') return source.command;
    if (source.kind === 'installed') return resolveInstalledEngine(engine, source, signal, report);
    await access(source.path, constants.X_OK);
    return source.path;
}

export function resolveEngineStorage(resourcesPath: string, appData: string) {
    return { manifest: join(resourcesPath, 'engines.json'), directory: join(appData, 'Moonvert', 'engines') };
}

export function installedEngineResolver(options: InstalledEngines): ConversionRuntime['resolveEngine'] {
    const installed = { kind: 'installed', ...options } as const;
    return createEngineResolver({ pandoc: installed, geospatial: installed });
}

// A batch shares one abort signal. A retry must recheck the files even if the caller reuses the runtime.
export function createEngineResolver(sources: Record<Engine, EngineSource>): ConversionRuntime['resolveEngine'] {
    const batches = new WeakMap<AbortSignal, Partial<Record<Engine, Promise<string>>>>();
    return (engine, signal, report) => {
        let batch = batches.get(signal);
        if (!batch) {
            batch = {};
            batches.set(signal, batch);
        }
        batch[engine] ??= resolveExecutable(engine, sources[engine], signal, report);
        return batch[engine];
    };
}

export function runEngine<T extends { success: boolean }>(runtime: Pick<ConversionRuntime, 'engineClient' | 'logDebug'>, path: string, run: (executable: string) => Promise<T>) {
    return runtime.engineClient ? useInstalledEngine(path, runtime.engineClient, run, runtime.logDebug) : run(path);
}

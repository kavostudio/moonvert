import { createEffect, createEvent, createStore, sample } from 'effector';
import type { EngineAction, EngineInfo } from '@moonvert/engine/runtime';

const requested = createEvent<EngineAction>();
const downloadProgress = createEvent<number>();
const cancelFx = createEffect(() => window.App.engines.cancel());
const manageFx = createEffect(async (request: EngineAction) => {
    const result = await window.App.engines.manage(request, downloadProgress);
    if ('error' in result) throw new Error(result.error);
    return result.engines;
});
const $percent = createStore(0)
    .on(downloadProgress, (_, percent) => percent)
    .reset(manageFx);
const $active = createStore<EngineAction | null>(null)
    .on(manageFx, (_, request) => request)
    .reset(manageFx.finally);
const $engines = createStore<EngineInfo[] | null>(null).on(manageFx.doneData, (_, data) => data);
const $error = createStore<string | null>(null)
    .reset(manageFx)
    .on(manageFx.failData, (_, error) => error.message);

sample({ clock: requested, filter: manageFx.pending.map((pending) => !pending), target: manageFx });

export const $$engines = { requested, cancelFx, $percent, $active, $engines, $error };

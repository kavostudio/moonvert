import { createEffect, createEvent, createStore, sample } from 'effector';
import type { EngineAction, EngineInfo } from '@moonvert/engine/runtime';

const requested = createEvent<EngineAction>();
const manageFx = createEffect((request: EngineAction) => window.App.engines(request));
const $active = createStore<EngineAction | null>(null)
    .on(manageFx, (_, request) => request)
    .reset(manageFx.finally);
const $engines = createStore<EngineInfo[] | null>(null).on(manageFx.doneData, (_, data) => data);
const $error = createStore<string | null>(null)
    .reset(manageFx)
    .on(manageFx.fail, (_, { params }) => {
        if (params.action === 'install') return 'Installation failed. Check your connection and available space, then try again.';
        if (params.action === 'remove') return 'Could not remove the engine. Finish any active conversions and try again.';
        return 'Could not read installed engines.';
    });

sample({ clock: requested, filter: manageFx.pending.map((pending) => !pending), target: manageFx });

export const $$engines = { requested, $active, $engines, $error };

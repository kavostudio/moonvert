import { IPCChannels, IPCEvents, type IPCRequest, type IPCResponse } from 'shared/ipc/ipc-config';
import { contextBridge, ipcRenderer } from 'electron';
import { conversionAPI } from './conversion';
import type { ConversionAPI } from './conversion';
import { fileAPI } from './file';
import type { FileAPI } from './file';
import { licenseAPI } from './license';
import type { LicenseAPI } from './license';
import { themeAPI } from './theme';
import { windowAPI } from './window';

declare global {
    interface Window {
        App: typeof API;
    }
}

const API = {
    username: process.env.USER,
    conversion: conversionAPI,
    engines: {
        available: (): Promise<boolean> => ipcRenderer.invoke(IPCChannels.engines.available),
        async manage(request: IPCRequest<'engines:manage'>, progress: (percent: number) => void): Promise<IPCResponse<'engines:manage'>> {
            const listener = (_: unknown, percent: number) => progress(percent);
            ipcRenderer.on(IPCEvents.engines.progress, listener);
            try {
                return await ipcRenderer.invoke(IPCChannels.engines.manage, request);
            } finally {
                ipcRenderer.removeListener(IPCEvents.engines.progress, listener);
            }
        },
        cancel: (): Promise<void> => ipcRenderer.invoke(IPCChannels.engines.cancel),
    },
    file: fileAPI,
    license: licenseAPI,
    theme: themeAPI,
    window: windowAPI,
};

contextBridge.exposeInMainWorld('App', API);

export type ThemeAPI = typeof themeAPI;
export type WindowAPI = typeof windowAPI;
export type { ConversionAPI, FileAPI, LicenseAPI };

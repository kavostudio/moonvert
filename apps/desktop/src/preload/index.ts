import { IPCChannels, type IPCRequest, type IPCResponse } from 'shared/ipc/ipc-config';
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
    engines: (request: IPCRequest<'engines:manage'>): Promise<IPCResponse<'engines:manage'>> => ipcRenderer.invoke(IPCChannels.engines.manage, request),
    file: fileAPI,
    license: licenseAPI,
    theme: themeAPI,
    window: windowAPI,
};

contextBridge.exposeInMainWorld('App', API);

export type ThemeAPI = typeof themeAPI;
export type WindowAPI = typeof windowAPI;
export type { ConversionAPI, FileAPI, LicenseAPI };

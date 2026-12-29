import { ipcRenderer, webUtils } from 'electron';
import { IPCChannels, IPCEvents, type IPCEventData, type IPCRequest, type IPCResponse } from 'shared/ipc/ipc-config';

export const fileAPI = {
    previewPage: (request: IPCRequest<'file:preview-page'>): Promise<IPCResponse<'file:preview-page'>> => ipcRenderer.invoke(IPCChannels.files.previewPage, request),
    selectFiles: (filter?: IPCRequest<'file:select-files'>): Promise<IPCResponse<'file:select-files'>> => {
        return ipcRenderer.invoke(IPCChannels.files.selectFiles, filter);
    },

    saveDroppedFile: (fileName: string, fileData: ArrayBuffer, companions?: IPCRequest<'file:save-dropped-file'>['companions']): Promise<IPCResponse<'file:save-dropped-file'>> => {
        const request: IPCRequest<'file:save-dropped-file'> = {
            fileName,
            fileData,
            companions,
        };
        return ipcRenderer.invoke(IPCChannels.files.saveDroppedFile, request);
    },

    pathForFile: (file: File) => webUtils.getPathForFile(file),
    destination: (kind?: IPCRequest<'file:destination'>): Promise<IPCResponse<'file:destination'>> => ipcRenderer.invoke(IPCChannels.files.destination, kind),
    reveal: (paths: string[]): Promise<void> => ipcRenderer.invoke(IPCChannels.files.reveal, paths),
    reuseOutputs: (files: IPCRequest<'file:reuse-outputs'>): Promise<IPCResponse<'file:reuse-outputs'>> => ipcRenderer.invoke(IPCChannels.files.reuseOutputs, files),
    saveAllToFolder: (request: IPCRequest<'file:save-all-to-folder'>): Promise<IPCResponse<'file:save-all-to-folder'>> =>
        ipcRenderer.invoke(IPCChannels.files.saveAllToFolder, request),
    copyToClipboard: (files: IPCRequest<'file:copy-to-clipboard'>['files']): Promise<IPCResponse<'file:copy-to-clipboard'>> =>
        ipcRenderer.invoke(IPCChannels.files.copyToClipboard, { files }),

    onFileOpenedWith: (callback: (data: IPCEventData<'file:opened-with'>) => void) => {
        const listener = (_: unknown, data: IPCEventData<'file:opened-with'>) => callback(data);
        ipcRenderer.on(IPCEvents.files.openedWith, listener);

        return () => {
            ipcRenderer.removeListener(IPCEvents.files.openedWith, listener);
        };
    },
};

export type FileAPI = typeof fileAPI;

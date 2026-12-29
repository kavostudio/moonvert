import Store from 'electron-store';
import { reuseOutputs, copyOutput, destination, fileName as validName, outputFolder } from './output';
import { BrowserWindow, app, clipboard, dialog, ipcMain, shell } from 'electron';
import { mkdir, mkdtemp, writeFile } from 'fs/promises';
import { dirname, extname, isAbsolute, join, resolve } from 'path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { canCombinePdf, pdfInputs } from '@moonvert/engine/pdf-settings';
import { z } from 'zod';
import { electronConversionRuntime } from './conversion-runtime';
import { config } from 'shared/config/app-config';
import {
    AllowedConversionOptions,
    AudioConversionOptions,
    DocumentConversionOptions,
    EbookConversionOptions,
    GeoConversionOptions,
    ImageConversionOptions,
    VideoConversionOptions,
} from '@moonvert/engine/formats';
import { IPCChannels, type IPCRequest, type IPCResponse } from 'shared/ipc/ipc-config';
import { processShapefileBundle } from './utils';
import { logDebug } from 'main/utils/debug-logger';

const previewRequest = z.strictObject({
    path: z.string().refine((path) => isAbsolute(path) && canCombinePdf(extname(path).slice(1).toLowerCase())),
    index: z.int().nonnegative(),
});
const previewResult = z.object({ pages: z.int().positive(), jpeg: z.base64(), pixels: z.object({ width: z.int().positive(), height: z.int().positive() }).optional() });

export function registerFileHandlers(): void {
    const staging = join(app.getPath('temp'), config.tempFolders.fileDropsTempFolder);
    const outputs = z
        .array(
            z.object({
                fileId: z.string().min(1),
                tempPath: z.string().refine((path) => isAbsolute(path) && path === resolve(path) && dirname(path) === staging),
                suggestedFileName: validName,
                sourcePath: z.string().refine(isAbsolute).optional(),
            }),
        )
        .min(1);
    const settings = new Store<{ destination: IPCResponse<'file:destination'> }>({ name: 'output' });
    const getDestination = () => destination.catch({ kind: 'ask' }).parse(settings.get('destination'));
    ipcMain.handle(IPCChannels.files.destination, async (event, kind: unknown) => {
        if (kind === undefined) return getDestination();
        if (kind === 'custom') {
            const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, {
                properties: ['openDirectory', 'createDirectory'],
                title: 'Choose output folder',
            });
            if (result.canceled || !result.filePaths.length) return getDestination();
            settings.set('destination', { kind, folder: result.filePaths[0] });
        } else {
            settings.set('destination', destination.parse({ kind }));
        }
        return getDestination();
    });
    ipcMain.handle(IPCChannels.files.reveal, (_, paths: unknown) => {
        const folders = new Set<string>();
        for (const path of z.array(z.string().refine(isAbsolute)).parse(paths)) {
            const folder = dirname(path);
            if (!folders.has(folder)) shell.showItemInFolder(path);
            folders.add(folder);
        }
    });
    ipcMain.handle(IPCChannels.files.previewPage, async (_, request: unknown): Promise<IPCResponse<'file:preview-page'>> => {
        const input = previewRequest.safeParse(request);
        const helper = electronConversionRuntime().nativeHelperPath;
        if (!input.success || !helper) return null;
        try {
            const { stdout } = await promisify(execFile)(helper, ['pdf', 'preview', input.data.path, String(input.data.index)], { timeout: 10000, maxBuffer: 4 * 1024 * 1024 });
            return previewResult.parse(JSON.parse(stdout));
        } catch {
            return null;
        }
    });

    ipcMain.handle(IPCChannels.files.selectFiles, async (event, filter: IPCRequest<'file:select-files'>): Promise<IPCResponse<'file:select-files'>> => {
        // Get the window that made the request
        const window = BrowserWindow.fromWebContents(event.sender);

        const result = await dialog.showOpenDialog(window!, {
            properties: ['openFile', 'multiSelections'],
            filters:
                filter === 'pdf'
                    ? [{ name: 'PDFs and images', extensions: [...pdfInputs] }]
                    : [
                          {
                              name: 'All Supported Files',
                              extensions: Object.keys(AllowedConversionOptions),
                          },
                          {
                              name: 'Geo Files',
                              extensions: Object.keys(GeoConversionOptions),
                          },
                          {
                              name: 'Image Files',
                              extensions: Object.keys(ImageConversionOptions),
                          },
                          {
                              name: 'Documents and Ebooks',
                              extensions: [...Object.keys(DocumentConversionOptions), ...Object.keys(EbookConversionOptions)],
                          },
                          {
                              name: 'Videos',
                              extensions: Object.keys(VideoConversionOptions),
                          },
                          {
                              name: 'Audio Files',
                              extensions: Object.keys(AudioConversionOptions),
                          },
                      ],
        });

        if (result.canceled || result.filePaths.length === 0) {
            return { canceled: true, files: [] };
        }

        const fs = await import('fs/promises');
        const path = await import('path');

        const files = await Promise.all(
            result.filePaths.map(async (filePath) => {
                const stats = await fs.stat(filePath);
                const fileName = path.basename(filePath);

                // Check if this is a shapefile - auto-discover companions
                if (filePath.toLowerCase().endsWith('.shp')) {
                    return await processShapefileBundle(filePath, fileName, stats.size);
                }

                return {
                    path: filePath,
                    name: fileName,
                    size: stats.size,
                };
            }),
        );

        return { canceled: false, files };
    });

    ipcMain.handle(
        IPCChannels.files.saveDroppedFile,
        async (_, { fileName, fileData, companions }: IPCRequest<'file:save-dropped-file'>): Promise<IPCResponse<'file:save-dropped-file'>> => {
            try {
                await mkdir(staging, { recursive: true });

                validName.parse(fileName);
                const directory = await mkdtemp(join(staging, 'drop-'));
                const filePath = join(directory, fileName);
                for (const companion of companions ?? []) {
                    const name = validName.parse(companion.fileName);
                    await writeFile(join(directory, name), Buffer.from(companion.fileData), { flag: 'wx' });
                }
                await writeFile(filePath, Buffer.from(fileData), { flag: 'wx' });

                return {
                    success: true,
                    file: {
                        path: filePath,
                        name: fileName,
                        size: fileData.byteLength,
                    },
                };
            } catch (error) {
                void logDebug('Failed to save dropped file', { fileName, error });
                return {
                    success: false,
                    error: error instanceof Error ? error.message : 'Unknown error',
                };
            }
        },
    );

    ipcMain.handle(IPCChannels.files.reuseOutputs, (_, request: unknown): Promise<IPCResponse<'file:reuse-outputs'>> => reuseOutputs(staging, outputs.parse(request)));

    ipcMain.handle(IPCChannels.files.saveAllToFolder, async (event, request: unknown): Promise<IPCResponse<'file:save-all-to-folder'>> => {
        const { files, automatic } = z.object({ files: outputs, automatic: z.boolean() }).parse(request);
        const savedPaths: Record<string, string> = Object.create(null);
        let setting = getDestination();
        if (automatic && setting.kind === 'ask') return { savedPaths };
        if (!automatic) {
            const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, {
                properties: ['openDirectory', 'createDirectory'],
                title: 'Select destination folder',
            });
            if (result.canceled || !result.filePaths.length) return { savedPaths };
            setting = { kind: 'custom', folder: result.filePaths[0] };
        }

        for (const file of files) {
            const folder = outputFolder(setting, file.sourcePath, app.getPath('downloads'), staging);
            if (!folder) continue;
            try {
                savedPaths[file.fileId] = await copyOutput(file.tempPath, folder, file.suggestedFileName);
            } catch (error) {
                void logDebug('Failed to save output', { error });
            }
        }
        if (Object.keys(savedPaths).length < files.length) return { savedPaths, error: 'Some files could not be saved. Choose a folder with Save As.' };
        if (!automatic && setting.kind === 'custom') void shell.openPath(setting.folder);
        return { savedPaths };
    });

    ipcMain.handle(IPCChannels.files.copyToClipboard, async (_, request: unknown): Promise<IPCResponse<'file:copy-to-clipboard'>> => {
        try {
            const { files } = z.object({ files: outputs }).parse(request);
            const tempDir = join(app.getPath('temp'), config.tempFolders.clipboardTempFolder);
            await mkdir(tempDir, { recursive: true });

            const directory = await mkdtemp(join(tempDir, 'copy-'));
            const filePaths: string[] = [];
            for (const file of files) {
                filePaths.push(await copyOutput(file.tempPath, directory, file.suggestedFileName));
            }

            // On macOS, we need to use NSFilenamesPboardType with proper plist format
            if (process.platform === 'darwin') {
                const plist = require('plist');
                const fileList = filePaths;
                const plistData = plist.build(fileList);
                clipboard.writeBuffer('NSFilenamesPboardType', Buffer.from(plistData));
            } else {
                throw new Error('Copying files to clipboard is only implemented for macOS at this time.');
            }

            return {
                success: true,
                copiedCount: filePaths.length,
            };
        } catch (error) {
            void logDebug('Failed to copy files to clipboard', { error });
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    });
}

export function unregisterFileHandlers(): void {
    ipcMain.removeHandler(IPCChannels.files.destination);
    ipcMain.removeHandler(IPCChannels.files.reveal);
    ipcMain.removeHandler(IPCChannels.files.selectFiles);
    ipcMain.removeHandler(IPCChannels.files.saveDroppedFile);
    ipcMain.removeHandler(IPCChannels.files.reuseOutputs);
    ipcMain.removeHandler(IPCChannels.files.saveAllToFolder);
    ipcMain.removeHandler(IPCChannels.files.copyToClipboard);
}

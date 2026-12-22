import { type BrowserWindow, ipcMain } from 'electron';
import type { BatchConversionProgress } from '@moonvert/engine/types';
import { EngineError, manageEngines } from '@moonvert/engine/runtime';
import { engineStorage, electronConversionRuntime } from './conversion-runtime';
import { type IPCRequest, type IPCResponse, IPCChannels, IPCEvents } from 'shared/ipc/ipc-config';
import { conversionManager } from '@moonvert/engine/manager';
import { createConversionProgress } from '@moonvert/engine/progress';
import { licenseService } from 'main/services/license-service';

function sendBatchProgress(window: BrowserWindow | undefined, progress: BatchConversionProgress) {
    if (window && !window.isDestroyed()) {
        window.webContents.send(IPCEvents.conversion.batchProgress, progress);
    }
}

export function registerConversionHandlers(window?: BrowserWindow): void {
    let active: AbortController | undefined;
    ipcMain.handle(IPCChannels.engines.cancel, () => active?.abort());
    ipcMain.handle(IPCChannels.engines.manage, async ({ sender }, request: IPCRequest<'engines:manage'>): Promise<IPCResponse<'engines:manage'>> => {
        const storage = engineStorage();
        if (!storage) return { engines: null };
        if (active) return { error: 'An engine operation is already in progress.' };
        active = new AbortController();
        const { signal } = active;
        try {
            const engines = await manageEngines(storage, 'desktop', request, signal, (percent) => {
                if (!sender.isDestroyed()) sender.send(IPCEvents.engines.progress, percent);
            });
            return { engines };
        } catch (error) {
            if (signal.aborted) return { error: 'Download canceled.' };
            if (error instanceof EngineError) return { error: error.message };
            if (error instanceof Error && 'code' in error) {
                if (error.code === 'ENOSPC') return { error: 'Free up disk space and try again.' };
                if (error.code === 'Z_DATA_ERROR' || error.code === 'Z_BUF_ERROR') return { error: 'The downloaded archive is damaged. Retry the download.' };
            }
            if (error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError')) return { error: 'Download failed. Check your connection and try again.' };
            return { error: 'Could not access engine files. Check folder permissions and try again.' };
        } finally {
            active = undefined;
        }
    });

    ipcMain.handle(IPCChannels.conversion.convertBatch, async (_, request: IPCRequest<'conversion:convert-batch'>): Promise<IPCResponse<'conversion:convert-batch'>> => {
        const { conversions } = request;

        const licenseCheck = await licenseService.canConvert();

        if (!licenseCheck.allowed) {
            conversions.forEach((conv, index) => {
                sendBatchProgress(window, {
                    total: conversions.length,
                    completed: 0,
                    failed: index + 1,
                    current: createConversionProgress.failed({
                        fileId: conv.fileId,
                        error: licenseCheck.reason || 'License required',
                    }),
                });
            });
            return conversions.map((conv) => ({
                fileId: conv.fileId,
                success: false,
                error: licenseCheck.reason || 'License required',
            }));
        }

        const results = await conversionManager.convertBatch(conversions, {
            runtime: electronConversionRuntime(),
            onProgress: (progress) => sendBatchProgress(window, progress),
        });

        if (results.some((result) => result.success)) {
            licenseService.incrementConversion();
        }

        return results;
    });

    ipcMain.handle(IPCChannels.conversion.cancelAll, async (): Promise<IPCResponse<'conversion:cancel-all'>> => {
        conversionManager.abortAll('Conversion canceled');
        return { success: true };
    });
}

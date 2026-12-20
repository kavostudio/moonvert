import { type BrowserWindow, ipcMain } from 'electron';
import type { BatchConversionProgress } from 'shared/types/conversion.types';
import { electronConversionRuntime } from './conversion-runtime';
import { type IPCRequest, type IPCResponse, IPCChannels, IPCEvents } from 'shared/ipc/ipc-config';
import { conversionManager } from 'main/converters/conversion-manager';
import { createConversionProgress } from 'main/converters/base/base-converter';
import { licenseService } from 'main/services/license-service';

function sendBatchProgress(window: BrowserWindow | undefined, progress: BatchConversionProgress) {
    if (window && !window.isDestroyed()) {
        window.webContents.send(IPCEvents.conversion.batchProgress, progress);
    }
}

export function registerConversionHandlers(window?: BrowserWindow): void {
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

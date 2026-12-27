import type { ImageSettings } from '../../../settings/image';
import { abortable } from '../../../utils/abortable';
import { type MagickWorkerConversionRequest, MagickWorkerMessageZod } from '../../../workers/magick-worker/magick-worker.types';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { ImageFileFormat } from '../../../conversion.types';
import { createProgressReporter } from '../../base/base-converter';
import type { BridgeConversionOptions, BridgeConversionResult } from '../bridge.types';

type ConversionOptions = BridgeConversionOptions<ImageFileFormat, ImageFileFormat, { settings?: ImageSettings }>;
type ConversionResult = BridgeConversionResult<{}, {}>;

type WorkerConversionParams = {
    worker: Worker;
    logDebug: ConversionOptions['runtime']['logDebug'];
    request: MagickWorkerConversionRequest;
};

function runWorkerConversion({ worker, request, logDebug }: WorkerConversionParams): Promise<string> {
    return new Promise((resolve, reject) => {
        worker.on('message', (response) => {
            const parsed = MagickWorkerMessageZod.safeParse(response);

            if (!parsed.success) {
                void logDebug('Magick worker sent invalid message', { error: parsed.error, response });
                reject(new Error('Magick worker sent invalid response'));
                return;
            }

            const data = parsed.data;
            if (data.id !== request.id) return;

            if (data.success) {
                resolve(data.outputPath);
            } else {
                reject(new Error(data.error || 'Conversion failed'));
            }
        });

        worker.on('error', (error) => {
            void logDebug('Magick worker error', { error });
            reject(error);
        });

        worker.postMessage(request);
    });
}

async function convert(options: ConversionOptions): Promise<ConversionResult> {
    const { sourcePath, targetPath, sourceFormat, targetFormat, settings, onProgress, fileId, abortSignal } = options;
    const progress = createProgressReporter(onProgress, fileId);

    const inputBuffer = await readFile(sourcePath);
    const worker = new Worker(join(options.runtime.workerDirectory, 'magick-worker.mjs'));

    const request: MagickWorkerConversionRequest = {
        id: `${Date.now()}-${Math.random()}`,
        inputBuffer: new Uint8Array(inputBuffer),
        sourceFormat,
        targetFormat,
        settings,
        outputPath: targetPath,
    };

    const outcome = await abortable({
        signal: abortSignal,
        operation: () => runWorkerConversion({ worker, request, logDebug: options.runtime.logDebug }),
        onAbort: () => {
            void worker.terminate();
        },
    });

    await worker.terminate();

    if (!outcome.success) {
        const error = outcome.aborted ? outcome.reason : outcome.error.message;
        progress.failed(error);
        return { success: false, error };
    }

    const fileStat = await stat(targetPath);

    if (!fileStat.isFile()) {
        const errorMessage = 'Conversion failed: output file not found';
        progress.failed(errorMessage);
        return { success: false, error: errorMessage };
    }

    return { success: true, outputPath: targetPath, fileSize: fileStat.size };
}

export const $$magickBridge = {
    convert,
};

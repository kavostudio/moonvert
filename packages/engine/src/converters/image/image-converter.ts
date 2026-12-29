import { parseImageOptions } from '../../settings/image';
import type { ImageConversionRequest } from '../../conversion.types';
import { type ConverterFunction, createProgressReporter, generateSuggestedFileName, prepareOutputPath } from '../base/base-converter';
import { $$magickBridge } from '../bridges/worker-based/magick-bridge';

const convert: ConverterFunction<ImageConversionRequest> = async (request, onProgress, abortSignal, runtime) => {
    const { fileId, sourcePath, sourceFormat, targetFormat, imageOptions } = request;
    const progress = createProgressReporter(onProgress, fileId);

    if (abortSignal.aborted) {
        const errorMsg = abortSignal.reason?.message ?? 'Conversion aborted';
        progress.failed(errorMsg);
        return { fileId, success: false, error: errorMsg };
    }

    void runtime.logDebug('Image conversion starting', { fileId, sourcePath, sourceFormat, targetFormat });

    progress.processing(0, 'Starting image conversion...');

    const settings = imageOptions === undefined ? undefined : parseImageOptions(targetFormat, imageOptions);
    const outputPath = await prepareOutputPath(sourcePath, targetFormat, runtime.outputDirectory);

    progress.processing(25, 'Processing with ImageMagick...');

    try {
        const result = await $$magickBridge.convert({
            sourcePath,
            targetPath: outputPath,
            sourceFormat,
            targetFormat,
            settings,
            onProgress,
            fileId,
            abortSignal,
            runtime,
        });

        if (!result.success) return { fileId, success: false, error: result.error };
        progress.processing(75, 'Finalizing conversion...');

        const name = generateSuggestedFileName(sourcePath, targetFormat);
        const suggestedFileName = settings?.edit ? name.replace(/(\.[^.]+)$/, ' - Edited$1') : name;

        progress.complete({
            tempPath: outputPath,
            suggestedFileName,
            fileSize: result.fileSize,
        });

        return {
            fileId,
            success: true,
            suggestedFileName,
            fileSize: result.fileSize,
            tempPath: outputPath,
            message: `Converted to ${targetFormat.toUpperCase()}`,
        };
    } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        void runtime.logDebug('Image conversion failed', { fileId, error: errorMsg });
        progress.failed(errorMsg);
        return { fileId, success: false, error: `Image conversion failed: ${errorMsg}` };
    }
};

export const $$imageConverter = {
    convert,
};

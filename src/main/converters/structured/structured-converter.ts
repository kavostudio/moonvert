import type { StructuredConversionRequest } from 'shared/types/conversion.types';
import { type ConverterFunction, createProgressReporter, generateSuggestedFileName, prepareOutputPath } from '../base/base-converter';
import { $$structuredBridge } from '../bridges/worker-based/structured-bridge';

const convert: ConverterFunction<StructuredConversionRequest> = async (request, onProgress, abortSignal, runtime) => {
    const { fileId, sourcePath, sourceFormat, targetFormat } = request;
    const progress = createProgressReporter(onProgress, fileId);

    if (abortSignal.aborted) {
        const errorMsg = abortSignal.reason?.message ?? 'Conversion aborted';
        progress.failed(errorMsg);
        return { fileId, success: false, error: errorMsg };
    }

    void runtime.logDebug('Structured conversion starting', { fileId, sourcePath, sourceFormat, targetFormat });

    progress.processing(0, 'Starting structured conversion...');

    const outputPath = await prepareOutputPath(sourcePath, targetFormat, runtime.outputDirectory);

    const result = await $$structuredBridge.convert({
        sourcePath,
        targetPath: outputPath,
        sourceFormat,
        targetFormat,
        onProgress,
        fileId,
        abortSignal,
        runtime,
    });

    if (!result.success) {
        const errorMsg = result.error || 'Conversion failed';
        void runtime.logDebug('Structured conversion failed', { fileId, error: errorMsg });
        progress.failed(errorMsg);
        return { fileId, success: false, error: errorMsg };
    }

    const suggestedFileName = generateSuggestedFileName(sourcePath, targetFormat);
    progress.complete({
        tempPath: result.outputPath,
        suggestedFileName,
        fileSize: result.fileSize,
    });

    return {
        fileId,
        success: true,
        suggestedFileName,
        fileSize: result.fileSize,
        tempPath: result.outputPath,
    };
};

export const $$structuredConverter = {
    convert,
};

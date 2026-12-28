import { convertPdf } from './pdf-converter';
import type { DocumentConversionRequest } from '../../conversion.types';
import { type ConverterFunction, createProgressReporter, generateSuggestedFileName, prepareOutputPath } from '../base/base-converter';
import { convertOffice } from '../bridges/process-based/office-bridge';
import { $$pandocBridge } from '../bridges/process-based/pandoc-bridge';

const convert: ConverterFunction<DocumentConversionRequest> = async (request, onProgress, abortSignal, runtime) => {
    const { fileId, sourcePath, sourceFormat, targetFormat } = request;
    if (sourceFormat === 'pdf' && targetFormat === 'pdf') return convertPdf(request, onProgress, abortSignal, runtime);
    if (request.pdfOptions !== undefined) return { fileId, success: false, error: 'PDF settings require PDF input and output.' };
    const progress = createProgressReporter(onProgress, fileId);

    if (abortSignal.aborted) {
        const errorMsg = abortSignal.reason?.message ?? 'Conversion aborted';
        progress.failed(errorMsg);
        return { fileId, success: false, error: errorMsg };
    }

    void runtime.logDebug('Document conversion starting', { fileId, sourcePath, sourceFormat, targetFormat });

    progress.processing(0, 'Starting document conversion...');

    const outputPath = await prepareOutputPath(sourcePath, targetFormat, runtime.outputDirectory);

    const options = {
        sourcePath,
        targetPath: outputPath,
        sourceFormat,
        onProgress,
        fileId,
        abortSignal,
        runtime,
    };
    const result = targetFormat === 'pdf' ? await convertOffice({ ...options, targetFormat }) : await $$pandocBridge.convert({ ...options, targetFormat });

    if (!result.success) {
        const errorMsg = result.error || 'Conversion failed';
        void runtime.logDebug('Document conversion failed', { fileId, error: errorMsg });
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

export const $$documentConverter = {
    convert,
};

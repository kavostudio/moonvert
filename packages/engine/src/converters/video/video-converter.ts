import { supportsVideoSettings, videoOptions } from '../../settings/video';
import type { VideoConversionRequest } from '../../conversion.types';
import { type ConverterFunction, createProgressReporter, generateSuggestedFileName, prepareOutputPath } from '../base/base-converter';
import { $$ffmpegBridge } from '../bridges/process-based/ffmpeg/ffmpeg-bridge';

const convert: ConverterFunction<VideoConversionRequest> = async (request, onProgress, abortSignal, runtime) => {
    const { fileId, sourcePath, sourceFormat, targetFormat } = request;
    const progress = createProgressReporter(onProgress, fileId);

    if (abortSignal.aborted) {
        const errorMsg = abortSignal.reason?.message ?? 'Conversion aborted';
        progress.failed(errorMsg);
        return { fileId, success: false, error: errorMsg };
    }

    void runtime.logDebug('Video conversion starting', { fileId, sourcePath, sourceFormat, targetFormat });

    progress.processing(0, 'Starting video conversion...');

    const settings = videoOptions.optional().safeParse(request.videoOptions);
    if (!settings.success || (settings.data && !supportsVideoSettings(targetFormat))) {
        const error = !settings.success ? 'Invalid video settings.' : 'Video settings require MP4 or MOV output.';
        progress.failed(error);
        return { fileId, success: false, error };
    }

    const outputPath = await prepareOutputPath(sourcePath, targetFormat, runtime.outputDirectory);

    const result = await $$ffmpegBridge.convert({
        sourcePath,
        targetPath: outputPath,
        videoOptions: settings.data,
        sourceFormat,
        targetFormat,
        onProgress,
        fileId,
        abortSignal,
        runtime,
    });

    if (!result.success) {
        const errorMsg = result.error || 'Conversion failed';
        void runtime.logDebug('Video conversion failed', { fileId, error: errorMsg });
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
        message: `Converted to ${targetFormat.toUpperCase()}`,
    };
};

export const $$videoConverter = {
    convert,
};

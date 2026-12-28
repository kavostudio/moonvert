import { audioSettingsFor, supportsAudioSettings } from '../../settings/audio';
import type { AudioConversionRequest } from '../../conversion.types';
import { type ConverterFunction, createProgressReporter, generateSuggestedFileName, prepareOutputPath } from '../base/base-converter';
import { $$ffmpegBridge } from '../bridges/process-based/ffmpeg/ffmpeg-bridge';

const convert: ConverterFunction<AudioConversionRequest> = async (request, onProgress, abortSignal, runtime) => {
    const { fileId, sourcePath, sourceFormat, targetFormat, audioOptions } = request;
    const progress = createProgressReporter(onProgress, fileId);

    if (abortSignal.aborted) {
        const errorMsg = abortSignal.reason?.message ?? 'Conversion aborted';
        progress.failed(errorMsg);
        return { fileId, success: false, error: errorMsg };
    }

    void runtime.logDebug('Audio conversion starting', { fileId, sourcePath, sourceFormat, targetFormat });

    progress.processing(0, 'Starting audio conversion...');

    const settings = supportsAudioSettings(targetFormat) ? audioSettingsFor(targetFormat).optional().safeParse(audioOptions) : null;
    if (audioOptions !== undefined && !settings?.success) {
        const error = 'Invalid audio settings for this output format.';
        progress.failed(error);
        return { fileId, success: false, error };
    }

    const outputPath = await prepareOutputPath(sourcePath, targetFormat, runtime.outputDirectory);

    const result = await $$ffmpegBridge.convertAudio({
        sourcePath,
        targetPath: outputPath,
        sourceFormat,
        targetFormat,
        onProgress,
        fileId,
        abortSignal,
        runtime,
        audioOptions: settings?.data,
    });

    if (!result.success) {
        const errorMsg = result.error || 'Conversion failed';
        void runtime.logDebug('Audio conversion failed', { fileId, error: errorMsg });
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

export const $$audioConverter = {
    convert,
};

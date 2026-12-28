import { audioCapabilities, supportsAudioSettings } from '../../../../settings/audio';
import type { VideoOptions } from '../../../../settings/video';
import { abortable } from '../../../../utils/abortable';
import { spawn } from 'node:child_process';
import { copyFile, rm, stat } from 'node:fs/promises';
import type { AudioFileFormat, AudioConversionOptions as AudioOptions, VideoFileFormat } from '../../../../conversion.types';
import { createProgressReporter } from '../../../base/base-converter';
import type { BridgeConversionOptions, BridgeConversionResult } from '../../bridge.types';
import { buildAudioArgs, buildVideoArgs } from './ffmpeg-args';

type ConversionOptions = BridgeConversionOptions<VideoFileFormat, VideoFileFormat, { videoOptions?: VideoOptions }>;
type ConversionResult = BridgeConversionResult<{}, {}>;

type AudioConversionOptions = BridgeConversionOptions<AudioFileFormat, AudioFileFormat, { audioOptions?: AudioOptions }>;
type AudioConversionResult = BridgeConversionResult<{}, {}>;

type MediaInfo = { durationMs: number; audioTracks: number; nominalRate?: number };

function probeMedia(ffmpegPath: string, sourcePath: string, signal: AbortSignal): Promise<MediaInfo> {
    return new Promise((resolve) => {
        // With no output FFmpeg prints input metadata to stderr and exits before transcoding.
        const ffmpeg = spawn(ffmpegPath, ['-hide_banner', '-i', sourcePath], { signal, timeout: 2000 });
        let stderrOutput = '';

        ffmpeg.stderr?.on('data', (chunk) => {
            stderrOutput += chunk.toString();
        });

        ffmpeg.on('close', () => {
            const audioTracks = stderrOutput.match(/^\s*Stream #.*: Audio:/gm)?.length ?? 0;
            const video = stderrOutput.split('\n').find((line) => line.includes('Video:'));
            const nominalRate = Number(video?.match(/([\d.]+) tbr/)?.[1]) || undefined;
            const match = stderrOutput.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2})\.(\d{2,3})/);
            if (match) {
                const hours = Number.parseInt(match[1], 10);
                const minutes = Number.parseInt(match[2], 10);
                const seconds = Number.parseInt(match[3], 10);
                const centiseconds = Number.parseInt(match[4].padEnd(3, '0'), 10);
                resolve({ durationMs: hours * 3600000 + minutes * 60000 + seconds * 1000 + centiseconds, audioTracks, nominalRate });
                return;
            }
            resolve({ durationMs: 0, audioTracks, nominalRate });
        });

        ffmpeg.on('error', () => resolve({ durationMs: 0, audioTracks: 0 }));
    });
}

type RunFfmpegParams = {
    logDebug: ConversionOptions['runtime']['logDebug'];
    ffmpegPath: string;
    args: string[];
    fileId: string;
    durationMs: number;
    mediaType: 'video' | 'audio';
    onProgress: (progress: number) => void;
};

function runFfmpegProcess(params: RunFfmpegParams): { process: ReturnType<typeof spawn>; promise: Promise<void> } {
    const { logDebug, ffmpegPath, args, fileId, durationMs, mediaType, onProgress } = params;
    const ffmpegProcess = spawn(ffmpegPath, args);
    let errorOutput = '';
    let lastProgress = 5;

    void logDebug(`FFmpeg ${mediaType} conversion starting`, { fileId, durationMs, args });

    const promise = new Promise<void>((resolve, reject) => {
        ffmpegProcess.stdout?.on('data', (chunk) => {
            const lines = chunk
                .toString()
                .split('\n')
                .map((line: string) => line.trim())
                .filter(Boolean);

            for (const line of lines) {
                if (line.startsWith('out_time_ms=')) {
                    const outTimeMs = Number.parseInt(line.replace('out_time_ms=', ''), 10);
                    if (!Number.isFinite(outTimeMs) || durationMs <= 0) continue;

                    const percent = Math.min(99, Math.max(0, Math.floor((outTimeMs / (durationMs * 1000)) * 100)));
                    if (percent > lastProgress) {
                        lastProgress = percent;
                        onProgress(percent);
                    }
                }
            }
        });

        ffmpegProcess.stderr?.on('data', (chunk) => {
            errorOutput += chunk.toString();
        });

        ffmpegProcess.on('close', (code) => {
            if (code === 0) {
                resolve();
            } else {
                const errorMessage = errorOutput.trim() || `FFmpeg exited with code ${code}`;
                void logDebug(`FFmpeg ${mediaType} conversion failed`, { fileId, code, error: errorMessage });
                reject(new Error(errorMessage));
            }
        });

        ffmpegProcess.on('error', (error) => {
            const errorMsg = error.message.includes('ENOENT')
                ? 'FFmpeg binary not found. Please re-install the application or run the ffmpeg download script.'
                : `FFmpeg process error: ${error.message}`;
            void logDebug('FFmpeg process error', { fileId, error: errorMsg });
            reject(new Error(errorMsg));
        });
    });

    return { process: ffmpegProcess, promise };
}

type RunFfmpegOptions = {
    runtime: ConversionOptions['runtime'];
    args: string[];
    progressRange?: [number, number];
    durationMs: number;
    targetPath: string;
    fileId: string;
    onProgress: ConversionOptions['onProgress'];
    abortSignal: AbortSignal;
    mediaType: 'video' | 'audio';
};

async function runFfmpeg(options: RunFfmpegOptions): Promise<ConversionResult> {
    const { args, durationMs, targetPath, fileId, onProgress, abortSignal, mediaType } = options;
    const progress = createProgressReporter(onProgress, fileId);

    const { ffmpegPath, logDebug } = options.runtime;

    const [start, end] = options.progressRange ?? [0, 100];
    progress.processing(Math.max(5, start), `Starting ${mediaType} conversion...`);

    abortSignal.throwIfAborted();
    const { process: ffmpegProcess, promise } = runFfmpegProcess({
        logDebug,
        ffmpegPath,
        args,
        fileId,
        durationMs,
        mediaType,
        onProgress: (percent) => progress.processing(Math.max(5, start + Math.floor((percent * (end - start)) / 100)), `Converting ${mediaType}...`),
    });

    const outcome = await abortable({
        signal: abortSignal,
        operation: () => promise,
        onAbort: () => {
            if (!ffmpegProcess.killed) {
                ffmpegProcess.kill('SIGTERM');
            }
        },
    });

    if (!outcome.success) {
        // Wait for FFmpeg to close the output before removing a canceled size-limited attempt.
        if (outcome.aborted && options.progressRange) await Promise.allSettled([promise]);
        const error = outcome.aborted ? outcome.reason : outcome.error.message;
        progress.failed(error);
        return { success: false, error };
    }

    try {
        const stats = await stat(targetPath);
        return { success: true, outputPath: targetPath, fileSize: stats.size };
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        const errorMsg = `Failed to read output file: ${message}`;
        progress.failed(errorMsg);
        return { success: false, error: errorMsg };
    }
}

async function convert(options: ConversionOptions): Promise<ConversionResult> {
    const { sourcePath, targetPath, targetFormat, sourceFormat, runtime, abortSignal, videoOptions } = options;
    const maxBytes = videoOptions?.maxBytes;
    if (maxBytes && !videoOptions.removeAudio && !videoOptions.resolution && !videoOptions.frameRate) {
        const copy = await copyIfFits(options, maxBytes);
        if (copy) return copy;
    }

    const { durationMs, nominalRate, audioTracks } = await probeMedia(runtime.ffmpegPath, sourcePath, abortSignal);
    abortSignal.throwIfAborted();
    const input = { nominalRate, sourcePath, targetPath, sourceFormat, targetFormat, encoder: runtime.videoEncoder, videoOptions };
    const run = { ...options, durationMs, mediaType: 'video' as const };
    if (!maxBytes) return runFfmpeg({ ...run, args: buildVideoArgs(input) });
    if (!durationMs) return { success: false, error: 'Cannot determine video duration. Choose a quality preset instead.' };

    // Leave room for container overhead and budget AAC separately for every retained track.
    const total = Math.floor(((maxBytes * 8000) / durationMs) * 0.95);
    const tracks = videoOptions.removeAudio ? 0 : audioTracks;
    const audio = tracks ? Math.min(128_000, Math.max(32_000, Math.floor((total * 0.15) / tracks))) : 0;
    return encodeToSize(
        run,
        maxBytes,
        total - tracks * audio,
        (rate) => (rate < 16_000 ? undefined : Math.min(50_000_000, rate)),
        (video) => buildVideoArgs({ ...input, bitrates: { video, audio } }),
    );
}

async function copyIfFits(options: ConversionOptions | AudioConversionOptions, maxBytes: number): Promise<ConversionResult | undefined> {
    const { sourcePath, targetPath, abortSignal } = options;
    if (options.sourceFormat !== options.targetFormat || (await stat(sourcePath)).size > maxBytes) return;
    abortSignal.throwIfAborted();
    await copyFile(sourcePath, targetPath);
    const output = await stat(targetPath);
    if (!abortSignal.aborted && output.size <= maxBytes) return { success: true, outputPath: targetPath, fileSize: output.size };
    await rm(targetPath, { force: true });
    abortSignal.throwIfAborted();
}

async function encodeToSize<Rate extends number>(
    run: Omit<RunFfmpegOptions, 'args'>,
    maxBytes: number,
    budget: number,
    chooseRate: (budget: number) => Rate | undefined,
    buildArgs: (rate: Rate) => string[],
): Promise<ConversionResult> {
    const { targetPath, abortSignal } = run;
    let bitrate = chooseRate(budget);
    const attempts: [number, number][] = [
        [0, 70],
        [70, 90],
        [90, 100],
    ];
    for (const progressRange of attempts) {
        if (bitrate === undefined) break;
        const args = buildArgs(bitrate);
        const result = await runFfmpeg({ ...run, args, progressRange });
        if (!abortSignal.aborted && result.success && result.fileSize <= maxBytes) return result;
        await rm(targetPath, { force: true });
        abortSignal.throwIfAborted();
        if (!result.success) return result;
        bitrate = chooseRate(Math.floor(((bitrate * maxBytes) / result.fileSize) * 0.85));
    }
    return {
        success: false,
        error: run.mediaType === 'audio' ? 'Could not fit the audio. Increase the target size.' : 'Could not fit the video. Increase the target size or lower the resolution.',
    };
}

async function convertAudio(options: AudioConversionOptions): Promise<AudioConversionResult> {
    const { sourcePath, targetPath, targetFormat, abortSignal, audioOptions } = options;
    const maxBytes = audioOptions?.maxBytes;
    if (maxBytes && !audioOptions.channels && !audioOptions.sampleRate) {
        const copy = await copyIfFits(options, maxBytes);
        if (copy) return copy;
    }
    const { durationMs } = await probeMedia(options.runtime.ffmpegPath, sourcePath, abortSignal);
    abortSignal.throwIfAborted();
    const run = { ...options, durationMs, mediaType: 'audio' as const };
    if (!maxBytes || !supportsAudioSettings(targetFormat)) return runFfmpeg({ ...run, args: buildAudioArgs(sourcePath, targetPath, targetFormat, audioOptions) });
    if (!durationMs) return { success: false, error: 'Cannot determine audio duration. Choose a bitrate instead.' };

    const rates = audioCapabilities[targetFormat].bitrates;
    return encodeToSize(
        run,
        maxBytes,
        (maxBytes * 8) / durationMs,
        (budget) => rates.findLast((rate) => rate <= budget),
        (bitrate) => buildAudioArgs(sourcePath, targetPath, targetFormat, { ...audioOptions, bitrate }),
    );
}

export const $$ffmpegBridge = {
    convert,
    convertAudio,
};

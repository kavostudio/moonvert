import type { VideoOptions } from '../../../../settings/video';
import type { ConversionRuntime } from '../../../runtime';
import type { AudioFileFormat, AudioConversionOptions as AudioOptions, VideoFileFormat } from '../../../../conversion.types';

type VideoPreset = {
    hwAccel?: { videoCodec: string; bitrate: string };
    software: { videoCodec: string; qualityArgs: string[] };
    audioCodec: string;
    extraArgs?: string[];
    format?: string;
};

export const VIDEO_PRESETS: Record<VideoFileFormat, VideoPreset> = {
    // H.264 compatible formats (support hardware acceleration)
    mp4: {
        hwAccel: { videoCodec: 'h264_videotoolbox', bitrate: '8M' },
        software: { videoCodec: 'libx264', qualityArgs: ['-preset', 'fast', '-crf', '23'] },
        audioCodec: 'aac',
        extraArgs: ['-movflags', '+faststart'],
    },
    m4v: {
        hwAccel: { videoCodec: 'h264_videotoolbox', bitrate: '8M' },
        software: { videoCodec: 'libx264', qualityArgs: ['-preset', 'fast', '-crf', '23'] },
        audioCodec: 'aac',
        extraArgs: ['-movflags', '+faststart'],
    },
    mov: {
        hwAccel: { videoCodec: 'h264_videotoolbox', bitrate: '8M' },
        software: { videoCodec: 'libx264', qualityArgs: ['-preset', 'fast', '-crf', '23'] },
        audioCodec: 'aac',
    },
    mkv: {
        hwAccel: { videoCodec: 'h264_videotoolbox', bitrate: '8M' },
        software: { videoCodec: 'libx264', qualityArgs: ['-preset', 'fast', '-crf', '23'] },
        audioCodec: 'aac',
    },
    avi: {
        hwAccel: { videoCodec: 'h264_videotoolbox', bitrate: '8M' },
        software: { videoCodec: 'libx264', qualityArgs: ['-preset', 'fast', '-crf', '23'] },
        audioCodec: 'aac',
    },
    '3gp': {
        hwAccel: { videoCodec: 'h264_videotoolbox', bitrate: '2M' },
        software: { videoCodec: 'libx264', qualityArgs: ['-preset', 'fast', '-crf', '26'] },
        audioCodec: 'aac',
        format: '3gp',
    },
    flv: {
        hwAccel: { videoCodec: 'h264_videotoolbox', bitrate: '8M' },
        software: { videoCodec: 'libx264', qualityArgs: ['-preset', 'fast', '-crf', '23'] },
        audioCodec: 'aac',
        format: 'flv',
    },
    ts: {
        hwAccel: { videoCodec: 'h264_videotoolbox', bitrate: '8M' },
        software: { videoCodec: 'libx264', qualityArgs: ['-preset', 'fast', '-crf', '23'] },
        audioCodec: 'aac',
        format: 'mpegts',
    },
    mts: {
        hwAccel: { videoCodec: 'h264_videotoolbox', bitrate: '8M' },
        software: { videoCodec: 'libx264', qualityArgs: ['-preset', 'fast', '-crf', '23'] },
        audioCodec: 'aac',
        format: 'mpegts',
    },
    m2ts: {
        hwAccel: { videoCodec: 'h264_videotoolbox', bitrate: '8M' },
        software: { videoCodec: 'libx264', qualityArgs: ['-preset', 'fast', '-crf', '23'] },
        audioCodec: 'aac',
        format: 'mpegts',
    },
    // Software-only formats (no hardware encoder available)
    webm: {
        software: { videoCodec: 'libvpx-vp9', qualityArgs: ['-crf', '32', '-b:v', '0'] },
        audioCodec: 'libopus',
    },
    wmv: {
        software: { videoCodec: 'libx264', qualityArgs: ['-preset', 'fast', '-crf', '23'] },
        audioCodec: 'aac',
        format: 'asf',
    },
    ogv: {
        software: { videoCodec: 'libtheora', qualityArgs: ['-q:v', '7'] },
        audioCodec: 'libvorbis',
        format: 'ogg',
    },
    mpg: {
        software: { videoCodec: 'mpeg2video', qualityArgs: ['-q:v', '3'] },
        audioCodec: 'mp2',
        format: 'mpeg',
    },
    mpeg: {
        software: { videoCodec: 'mpeg2video', qualityArgs: ['-q:v', '3'] },
        audioCodec: 'mp2',
        format: 'mpeg',
    },
    mxf: {
        software: { videoCodec: 'mpeg2video', qualityArgs: ['-q:v', '3'] },
        audioCodec: 'pcm_s16le',
        format: 'mxf',
    },
    vob: {
        software: { videoCodec: 'mpeg2video', qualityArgs: ['-q:v', '3'] },
        audioCodec: 'mp2',
        format: 'vob',
    },
    gif: {
        software: { videoCodec: 'gif', qualityArgs: [] },
        audioCodec: 'none',
    },
};

type AudioPreset = {
    codec: string;
    bitrateFlag?: string;
    defaultBitrate?: number;
    extraArgs?: string[];
    format?: string;
};

const AUDIO_PRESETS: Record<AudioFileFormat, AudioPreset> = {
    mp3: { codec: 'libmp3lame', bitrateFlag: '-b:a', defaultBitrate: 192 },
    flac: { codec: 'flac', extraArgs: ['-compression_level', '8'] },
    aac: { codec: 'aac', bitrateFlag: '-b:a', defaultBitrate: 192 },
    m4a: { codec: 'aac', bitrateFlag: '-b:a', defaultBitrate: 192, format: 'ipod' },
    ogg: { codec: 'libvorbis', bitrateFlag: '-b:a', defaultBitrate: 192 },
    opus: { codec: 'libopus', bitrateFlag: '-b:a', defaultBitrate: 128 },
    wav: { codec: 'pcm_s16le' },
    aiff: { codec: 'pcm_s16be', format: 'aiff' },
    wma: { codec: 'wmav2', bitrateFlag: '-b:a', defaultBitrate: 192 },
    alac: { codec: 'alac' },
    ape: { codec: 'ape' },
    wv: { codec: 'wavpack' },
};

const videoQuality = {
    maximum: { videoToolbox: 80, crf: 18 },
    balanced: { videoToolbox: 60, crf: 23 },
    smallest: { videoToolbox: 35, crf: 30 },
};

function resolutionFilter(height: NonNullable<VideoOptions['resolution']>) {
    const width = { 2160: 3840, 1080: 1920, 720: 1280, 480: 854 }[height];
    // Rotate the bounding box for portrait clips and keep H.264 dimensions even.
    return `scale=w='min(iw,if(gte(iw,ih),${width},${height}))':h='min(ih,if(gte(iw,ih),${height},${width}))':force_original_aspect_ratio=decrease:force_divisible_by=2`;
}

type VideoArgs = {
    nominalRate?: number;
    bitrates?: { video: number; audio: number };
    sourcePath: string;
    targetPath: string;
    sourceFormat: VideoFileFormat;
    targetFormat: VideoFileFormat;
    encoder: ConversionRuntime['videoEncoder'];
    videoOptions?: VideoOptions;
};

function frameRateFilter(rate: number) {
    // Round down to the output time grid and keep just the first frame in each occupied interval.
    // Unlike the fps filter, this leaves gaps in variable-rate recordings intact.
    return `setpts='STARTPTS+round(floor((PTS-STARTPTS)*TB*${rate}+0.000001)/(${rate}*TB))',select='isnan(prev_selected_pts)+gt(pts,prev_selected_pts)'`;
}

export function buildVideoArgs({ bitrates, nominalRate, sourcePath, targetPath, sourceFormat, targetFormat, encoder, videoOptions: options }: VideoArgs): string[] {
    const args = ['-y', '-i', sourcePath];

    // GIF uses complex filter instead of codecs
    if (targetFormat === 'gif') {
        args.push('-map', '0:v:0', '-an', '-vf', 'fps=15,scale=iw:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse', '-loop', '0');
        args.push('-progress', 'pipe:1', '-nostats', targetPath);
        return args;
    }

    const preset = VIDEO_PRESETS[targetFormat];
    const useHardwareAccel = encoder === 'videotoolbox';

    const quality = options?.quality && videoQuality[options.quality];
    const muteOnly = options?.removeAudio && sourceFormat === targetFormat && !bitrates && !quality && !options.resolution && !options.frameRate;
    if (muteOnly) {
        return [...args, '-map', '0', '-map', '-0:a?', '-c', 'copy', ...(preset.extraArgs ?? []), '-progress', 'pipe:1', '-nostats', targetPath];
    }

    args.push('-map', '0:v:0');
    if (options?.removeAudio) args.push('-an');
    else args.push('-map', '0:a?');
    const filters = [];
    if (options?.frameRate) {
        // B-frame reordering can shorten the last sparse interval in MP4 and MOV.
        args.push('-fps_mode', 'passthrough', '-enc_time_base', 'filter', '-bf', '0');
        if (!nominalRate || nominalRate > options.frameRate) {
            filters.push(frameRateFilter(options.frameRate));
            args.push('-bsf:v', `setts=duration='max(DURATION,round(1/TB/${options.frameRate}))'`);
        }
    }
    if (options?.resolution) filters.push(resolutionFilter(options.resolution));
    if (filters.length) args.push('-vf', filters.join(','));

    if (bitrates) {
        args.push('-c:v', preset.software.videoCodec, '-preset', 'fast', '-b:v', String(bitrates.video));
        if (bitrates.audio) args.push('-b:a', String(bitrates.audio));
    } else if (useHardwareAccel && preset.hwAccel) {
        args.push('-c:v', preset.hwAccel.videoCodec);
        if (quality) args.push('-q:v', String(quality.videoToolbox));
        else args.push('-b:v', preset.hwAccel.bitrate);
    } else {
        args.push('-c:v', preset.software.videoCodec);
        if (quality) args.push('-preset', 'fast', '-crf', String(quality.crf));
        else args.push(...preset.software.qualityArgs);
    }

    if (!options?.removeAudio) args.push('-c:a', preset.audioCodec);

    if (preset.extraArgs) {
        args.push(...preset.extraArgs);
    }
    if (preset.format) {
        args.push('-f', preset.format);
    }

    args.push('-progress', 'pipe:1', '-nostats', targetPath);
    return args;
}

export function buildAudioArgs(sourcePath: string, targetPath: string, targetFormat: AudioFileFormat, options?: AudioOptions): string[] {
    const args = ['-y', '-i', sourcePath];
    const preset = AUDIO_PRESETS[targetFormat];

    if (!preset) {
        args.push('-c:a', 'copy', '-progress', 'pipe:1', '-nostats', targetPath);
        return args;
    }

    if (options) args.push('-vn');
    args.push('-c:a', preset.codec);

    if (preset.bitrateFlag && preset.defaultBitrate) {
        const bitrate = options?.bitrate || preset.defaultBitrate;
        args.push(preset.bitrateFlag, `${bitrate}k`);
    }

    if (preset.extraArgs) {
        args.push(...preset.extraArgs);
    }
    if (options?.sampleRate) {
        args.push('-ar', String(options.sampleRate));
    }
    if (options?.channels) {
        args.push('-ac', String(options.channels));
    }
    if (preset.format) {
        args.push('-f', preset.format);
    }

    args.push('-progress', 'pipe:1', '-nostats', targetPath);
    return args;
}

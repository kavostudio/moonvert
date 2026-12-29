import { audioCapabilities, supportsAudioSettings } from '@moonvert/engine/audio-settings';
import { imageCapabilities, supportsImageSettings } from '@moonvert/engine/image-settings';
import { supportsVideoSettings } from '@moonvert/engine/video-settings';
import type { PdfOptions } from '@moonvert/engine/pdf-settings';
import type { FileFormat } from '@moonvert/engine/types';
import type { FileGroup } from './helpers';

export type SizeLimit = { amount: string; unit: 'KB' | 'MB' };
export type Compression = SizeLimit | Extract<PdfOptions, { quality: string }>;

export function supportsCompression(format: FileFormat) {
    if (supportsImageSettings(format)) return imageCapabilities[format].targetSize;
    if (supportsAudioSettings(format)) return audioCapabilities[format].targetSize;
    return supportsVideoSettings(format) || format === 'pdf';
}

export function defaultLimit(group: FileGroup): SizeLimit {
    if (group === 'images') return { amount: '500', unit: 'KB' };
    return { amount: group === 'videos' ? '10' : '5', unit: 'MB' };
}

export function limitBytes(limit: SizeLimit) {
    const bytes = Math.round(Number(limit.amount) * (limit.unit === 'MB' ? 1_000_000 : 1000));
    return Number.isSafeInteger(bytes) && bytes > 0 ? bytes : null;
}

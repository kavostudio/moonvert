import { z } from 'zod';

const settings = {
    quality: ['maximum', 'balanced', 'smallest'],
    resolution: [2160, 1080, 720, 480],
    frameRate: [60, 30, 24],
    removeAudio: true,
} as const;

export const videoCapabilities = { mp4: settings, mov: settings };
export type VideoTarget = keyof typeof videoCapabilities;

export function supportsVideoSettings(format: string): format is VideoTarget {
    return Object.hasOwn(videoCapabilities, format);
}

export const videoOptions = z.strictObject({
    quality: z.enum(settings.quality).optional(),
    resolution: z.literal(settings.resolution).optional(),
    frameRate: z.literal(settings.frameRate).optional(),
    removeAudio: z.boolean().optional(),
});
export type VideoOptions = z.infer<typeof videoOptions>;

import { z } from 'zod';

const settings = {
    quality: ['maximum', 'balanced', 'smallest'],
    resolution: [2160, 1080, 720, 480],
    frameRate: [60, 30, 24],
    removeAudio: true,
    targetSize: true,
} as const;

export const videoCapabilities = { mp4: settings, mov: settings };
export type VideoTarget = keyof typeof videoCapabilities;

export function supportsVideoSettings(format: string): format is VideoTarget {
    return Object.hasOwn(videoCapabilities, format);
}

export const videoOptions = z
    .strictObject({
        maxBytes: z.number().int().positive().optional(),
        quality: z.enum(settings.quality).optional(),
        resolution: z.literal(settings.resolution).optional(),
        frameRate: z.literal(settings.frameRate).optional(),
        removeAudio: z.boolean().optional(),
    })
    .refine(({ quality, maxBytes }) => quality === undefined || maxBytes === undefined, 'Choose either quality or a target size.');
export type VideoOptions = z.infer<typeof videoOptions>;

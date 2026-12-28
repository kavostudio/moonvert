import { z } from 'zod';

const sampleRates = [44100, 48000] as const;
const bitrates = [64, 96, 128, 160, 192, 256, 320] as const;
const compressed = { sampleRates, bitrates, targetSize: true };
const lossless = { sampleRates, bitrates: [], targetSize: false };
const limited = { ...compressed, bitrates: bitrates.filter((rate) => rate <= 192) };

export const audioCapabilities = {
    mp3: compressed,
    aac: compressed,
    m4a: compressed,
    ogg: limited,
    wma: limited,
    opus: { ...limited, sampleRates: [48000] as const },
    wav: lossless,
    flac: lossless,
    aiff: lossless,
};
export type AudioTarget = keyof typeof audioCapabilities;

export function supportsAudioSettings(format: string): format is AudioTarget {
    return Object.hasOwn(audioCapabilities, format);
}

export const audioOptions = z
    .strictObject({
        bitrate: z.literal(bitrates).optional(),
        sampleRate: z.literal(sampleRates).optional(),
        channels: z.literal([1, 2]).optional(),
        maxBytes: z.number().int().positive().optional(),
    })
    .refine(({ bitrate, maxBytes }) => bitrate === undefined || maxBytes === undefined, 'Choose either bitrate or a target size.');

export type AudioOptions = z.infer<typeof audioOptions>;

export function audioSettingsFor(format: AudioTarget) {
    const capabilities = audioCapabilities[format];
    return audioOptions.refine(
        ({ bitrate, sampleRate, maxBytes }) =>
            (!bitrate || capabilities.bitrates.some((rate) => rate === bitrate)) &&
            (!sampleRate || capabilities.sampleRates.some((rate) => rate === sampleRate)) &&
            (!maxBytes || capabilities.targetSize),
    );
}

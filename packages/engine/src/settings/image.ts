import { z } from 'zod';

const pixels = z.number().int().positive().max(65535);
export const imageResize = z.discriminatedUnion('mode', [
    z.strictObject({ mode: z.literal('width'), pixels }),
    z.strictObject({ mode: z.literal('height'), pixels }),
    z.strictObject({ mode: z.literal('percentage'), value: z.number().int().min(1).max(100) }),
    z.strictObject({ mode: z.literal('fit'), width: pixels, height: pixels }),
]);

const inset = z.number().min(0).lt(100);
export const imageEdit = z
    .strictObject({
        turns: z.int().min(0).max(3),
        mirrored: z.boolean(),
        left: inset,
        right: inset,
        top: inset,
        bottom: inset,
    })
    .refine(({ left, right, top, bottom }) => left + right < 100 && top + bottom < 100, 'Crop must leave a visible area.');
export type ImageEdit = z.infer<typeof imageEdit>;

// Round the extent once so moving a crop by a fraction of a pixel cannot resize it.
export function cropSize(edit: ImageEdit, size: { width: number; height: number }) {
    return {
        width: Math.max(1, Math.round((size.width * (100 - (edit.left + edit.right))) / 100)),
        height: Math.max(1, Math.round((size.height * (100 - (edit.top + edit.bottom))) / 100)),
    };
}

const quality = z.number().int().min(1).max(100);
export const imageOptions = z
    .strictObject({
        encoding: z
            .discriminatedUnion('mode', [
                z.strictObject({ mode: z.literal('quality'), quality }),
                z.strictObject({ mode: z.literal('lossless') }),
                z.strictObject({ mode: z.literal('targetSize'), maxBytes: z.number().int().positive() }),
            ])
            .optional(),
        resize: imageResize.optional(),
        edit: imageEdit.optional(),
        stripMetadata: z.boolean().optional(),
        progressive: z.boolean().optional(),
        // Original requests supplied these fields directly.
        quality: quality.optional(),
        lossless: z.boolean().optional(),
    })
    .refine((value) => !value.encoding || (value.quality === undefined && value.lossless === undefined), 'Use either encoding or legacy image options.');

export type ImageConversionOptions = z.infer<typeof imageOptions>;
export type ImageResize = z.infer<typeof imageResize>;

const transforms = { resize: ['width', 'height', 'percentage', 'fit'], stripMetadata: true };
const jpeg = { ...transforms, quality: true, targetSize: true, lossless: false, progressive: true };
export const imageCapabilities = {
    jpg: jpeg,
    jpeg,
    png: { ...transforms, quality: false, targetSize: false, lossless: true, progressive: false },
    webp: { ...transforms, quality: true, targetSize: true, lossless: true, progressive: false },
};
export type ImageTarget = keyof typeof imageCapabilities;

export function supportsImageSettings(format: string): format is ImageTarget {
    return Object.hasOwn(imageCapabilities, format);
}

export function parseImageOptions(format: string, input: unknown) {
    const parsed = imageOptions.safeParse(input);
    if (!parsed.success) throw new Error(`Invalid image settings: ${parsed.error.issues[0].message}`);
    const { edit, encoding, resize, stripMetadata, progressive, quality, lossless } = parsed.data;
    let mode = encoding;
    if (lossless) mode = { mode: 'lossless' };
    else if (quality !== undefined) mode = { mode: 'quality', quality };
    if (!supportsImageSettings(format)) throw new Error(`Image settings are unavailable for ${format}.`);
    const capabilities = imageCapabilities[format];
    if (mode && !capabilities[mode.mode]) throw new Error(`${format.toUpperCase()} does not support ${mode.mode} encoding.`);
    if (progressive && !capabilities.progressive) throw new Error('Progressive encoding requires JPEG.');
    return { edit, encoding: mode, resize, stripMetadata, progressive };
}
export type ImageSettings = ReturnType<typeof parseImageOptions>;

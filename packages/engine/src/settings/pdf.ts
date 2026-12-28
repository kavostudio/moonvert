import { z } from 'zod';

export const pdfInputs = ['pdf', 'jpg', 'jpeg', 'png', 'heic', 'tiff', 'webp', 'bmp', 'avif'] as const;
export function canCombinePdf(format: string) {
    return pdfInputs.some((input) => input === format);
}

export const pdfMergeRequest = z
    .strictObject({
        fileId: z.string().min(1),
        operation: z.literal('mergePdf'),
        sourcePaths: z
            .array(
                z
                    .string()
                    .min(1)
                    .refine((path) => !path.includes('\0') && canCombinePdf(path.slice(path.lastIndexOf('.') + 1).toLowerCase())),
            )
            .min(1),
    })
    .refine(({ sourcePaths }) => sourcePaths.length > 1 || !sourcePaths[0]?.toLowerCase().endsWith('.pdf'), 'Choose at least two PDFs or one image.');

export type PdfMergeRequest = z.infer<typeof pdfMergeRequest>;

export const pdfCapabilities = { mergeInputs: pdfInputs, quality: ['high', 'balanced', 'smallest'], targetSize: true } as const;

export const pdfOptions = z.union([z.strictObject({ quality: z.enum(pdfCapabilities.quality) }), z.strictObject({ maxBytes: z.number().int().positive() })]);
export type PdfOptions = z.infer<typeof pdfOptions>;

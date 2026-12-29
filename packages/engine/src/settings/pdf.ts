import { z } from 'zod';

export const pdfExportFormat = z.enum(['png', 'jpg', 'tiff', 'webp', 'heic', 'txt']);
export type PdfExportFormat = z.infer<typeof pdfExportFormat>;

export const pdfResolutions = [72, 144, 300] as const;
export const pdfPageSelection = z
    .string()
    .max(512)
    .refine(
        (value) =>
            !value ||
            value.split(',').every((part) => {
                if (!/^\s*[1-9]\d{0,8}\s*(-\s*[1-9]\d{0,8}\s*)?$/.test(part)) return false;
                const [start, end] = part.split('-').map(Number);
                return end === undefined || start <= end;
            }),
        'Use page numbers or ranges, like 1, 3-5.',
    );
export const pdfExportOptions = z.strictObject({ dpi: z.literal(pdfResolutions).optional(), pages: pdfPageSelection.optional() });
export type PdfExportOptions = z.infer<typeof pdfExportOptions>;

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

export const pdfCapabilities = {
    mergeInputs: pdfInputs,
    exportFormats: pdfExportFormat.options,
    resolutions: pdfResolutions,
    quality: ['high', 'balanced', 'smallest'],
    targetSize: true,
} as const;

export const pdfPageEdits = z
    .array(
        z.strictObject({
            index: z.int().nonnegative(),
            rotation: z.literal([0, 90, 180, 270]),
            splitBefore: z.boolean(),
        }),
    )
    .min(1)
    .refine((pages) => !pages[0]?.splitBefore && new Set(pages.map((page) => page.index)).size === pages.length);
export type PdfPageEdits = z.infer<typeof pdfPageEdits>;

export const pdfOptions = z.union([
    z.strictObject({ pages: pdfPageEdits }),
    z.strictObject({ quality: z.enum(pdfCapabilities.quality) }),
    z.strictObject({ maxBytes: z.number().int().positive() }),
]);
export type PdfOptions = z.infer<typeof pdfOptions>;

import { z } from 'zod';

export const pdfCapabilities = { quality: ['high', 'balanced', 'smallest'], targetSize: true } as const;

export const pdfOptions = z.union([z.strictObject({ quality: z.enum(pdfCapabilities.quality) }), z.strictObject({ maxBytes: z.number().int().positive() })]);
export type PdfOptions = z.infer<typeof pdfOptions>;

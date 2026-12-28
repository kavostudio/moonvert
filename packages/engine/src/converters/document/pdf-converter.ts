import { spawn } from 'node:child_process';
import { rm, stat } from 'node:fs/promises';
import type { DocumentConversionRequest } from '../../conversion.types';
import { pdfOptions } from '../../settings/pdf';
import { type ConverterFunction, createProgressReporter, generateSuggestedFileName, prepareOutputPath } from '../base/base-converter';

// Exit codes are shared with compress-pdf.swift. Never surface native diagnostics to the user.
const errors = new Map([
    [2, 'This PDF is damaged or unreadable.'],
    [3, 'Encrypted PDFs cannot be compressed.'],
    [4, 'Signed PDFs and PDFs with forms cannot be compressed safely.'],
    [5, 'Could not fit the PDF. Increase the target size.'],
]);

function compress(helper: string, args: string[], signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        signal.throwIfAborted();
        const child = spawn(helper, args, { stdio: 'ignore' });
        const stop = () => child.kill();
        signal.addEventListener('abort', stop, { once: true });
        child.on('error', () => reject(new Error('Could not start the PDF compressor.')));
        child.on('close', (code) => {
            signal.removeEventListener('abort', stop);
            if (signal.aborted) reject(signal.reason);
            else if (code === 0) resolve();
            else reject(new Error(errors.get(code ?? 1) ?? 'PDF compression failed.'));
        });
    });
}

export const convertPdf: ConverterFunction<DocumentConversionRequest> = async (request, onProgress, signal, runtime) => {
    const { fileId, sourcePath } = request;
    if (!runtime.pdfPath) return { fileId, success: false, error: 'PDF compression is unavailable on this platform.' };
    const settings = pdfOptions.optional().safeParse(request.pdfOptions);
    if (!settings.success) return { fileId, success: false, error: 'Invalid PDF settings.' };
    const options = settings.data ?? { quality: 'balanced' };
    const argument = 'maxBytes' in options ? String(options.maxBytes) : options.quality;
    const progress = createProgressReporter(onProgress, fileId);
    progress.processing(5, 'Compressing PDF…');
    const tempPath = await prepareOutputPath(sourcePath, 'pdf', runtime.outputDirectory);
    try {
        await compress(runtime.pdfPath, [sourcePath, tempPath, argument], signal);
        const { size } = await stat(tempPath);
        signal.throwIfAborted();
        if (!size || ('maxBytes' in options && size > options.maxBytes)) throw new Error('Invalid PDF output.');
        const result = { tempPath, fileSize: size, suggestedFileName: generateSuggestedFileName(sourcePath, 'pdf') };
        progress.complete(result);
        return { fileId, success: true, ...result };
    } catch (error) {
        await rm(tempPath, { force: true });
        throw error;
    }
};

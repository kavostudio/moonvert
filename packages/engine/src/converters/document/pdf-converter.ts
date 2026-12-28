import { spawn } from 'node:child_process';
import { rm, stat } from 'node:fs/promises';
import type { DocumentConversionRequest } from '../../conversion.types';
import { pdfMergeRequest, pdfOptions, type PdfMergeRequest } from '../../settings/pdf';
import { type ConverterFunction, createProgressReporter, generateSuggestedFileName, prepareOutputPath } from '../base/base-converter';

// Exit codes are shared with swift/pdf/document.swift. Never surface native diagnostics to the user.
const errors = new Map([
    [2, 'This PDF is damaged or unreadable.'],
    [3, 'Encrypted PDFs cannot be processed.'],
    [4, 'Signed PDFs and PDFs with forms cannot be processed safely.'],
    [6, 'Use a supported, single-frame image.'],
    [5, 'Could not fit the PDF. Increase the target size.'],
]);

function runNative(helper: string, args: string[], signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        signal.throwIfAborted();
        const child = spawn(helper, args, { stdio: 'ignore' });
        const stop = () => child.kill();
        signal.addEventListener('abort', stop, { once: true });
        child.on('error', () => reject(new Error('Could not start the PDF helper.')));
        child.on('close', (code) => {
            signal.removeEventListener('abort', stop);
            if (signal.aborted) reject(signal.reason);
            else if (code === 0) resolve();
            else reject(new Error(errors.get(code ?? 1) ?? 'PDF operation failed.'));
        });
    });
}

function pdfJob(request: DocumentConversionRequest | PdfMergeRequest) {
    if ('operation' in request) {
        const merge = pdfMergeRequest.safeParse(request);
        if (!merge.success) return null;
        const paths = merge.data.sourcePaths;
        return {
            name: paths.length === 1 ? generateSuggestedFileName(paths[0], 'pdf') : 'Combined.pdf',
            message: 'Creating PDF…',
            args: (output: string) => ['pdf', 'merge', output, ...paths],
        };
    }

    const settings = pdfOptions.optional().safeParse(request.pdfOptions);
    if (!settings.success) return null;
    const options = settings.data ?? { quality: 'balanced' };
    return {
        name: generateSuggestedFileName(request.sourcePath, 'pdf'),
        message: 'Compressing PDF…',
        maxBytes: 'maxBytes' in options ? options.maxBytes : undefined,
        args: (output: string) => ['pdf', 'compress', output, request.sourcePath, 'maxBytes' in options ? String(options.maxBytes) : options.quality],
    };
}

export const convertPdf: ConverterFunction<DocumentConversionRequest | PdfMergeRequest> = async (request, onProgress, signal, runtime) => {
    const { fileId } = request;
    if (!runtime.nativeHelperPath) return { fileId, success: false, error: 'PDF tools are unavailable on this platform.' };
    const job = pdfJob(request);
    if (!job) return { fileId, success: false, error: 'Invalid PDF settings or input files.' };
    const progress = createProgressReporter(onProgress, fileId);
    progress.processing(5, job.message);
    const tempPath = await prepareOutputPath(job.name, 'pdf', runtime.outputDirectory);
    try {
        await runNative(runtime.nativeHelperPath, job.args(tempPath), signal);
        const { size } = await stat(tempPath);
        signal.throwIfAborted();
        if (!size || (job.maxBytes !== undefined && size > job.maxBytes)) throw new Error('Invalid PDF output.');
        const result = { tempPath, fileSize: size, suggestedFileName: job.name };
        progress.complete(result);
        return { fileId, success: true, ...result };
    } catch (error) {
        await rm(tempPath, { force: true });
        throw error;
    }
};

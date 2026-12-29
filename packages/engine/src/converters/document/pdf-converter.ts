import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import type { ConversionRequest, DocumentConversionRequest } from '../../conversion.types';
import { $$magickBridge } from '../bridges/worker-based/magick-bridge';
import { pdfExportOptions, pdfExportFormat, pdfMergeRequest, pdfOptions, type PdfExportFormat, type PdfMergeRequest } from '../../settings/pdf';
import { type ConverterFunction, createProgressReporter, generateSuggestedFileName, prepareOutputPath } from '../base/base-converter';

// Exit codes are shared with swift/pdf/document.swift. Never surface native diagnostics to the user.
const errors = new Map([
    [2, 'This PDF is damaged or unreadable.'],
    [3, 'Encrypted PDFs cannot be processed.'],
    [4, 'Signed PDFs and PDFs with forms cannot be processed safely.'],
    [6, 'Use a supported, single-frame image.'],
    [7, 'No selectable text found. Scanned pages require OCR.'],
    [8, 'This page is too large. Try a lower resolution.'],
    [9, 'The selected pages are outside this PDF. Check the page range.'],
    [10, 'Could not encode the PDF page in this image format.'],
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
    if ('pages' in options) return { pages: options.pages, sourcePath: request.sourcePath };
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
    if ('pages' in job && job.pages) {
        const { pages, sourcePath } = job;
        progress.processing(5, 'Editing PDF…');
        const directory = await exportDirectory(runtime.outputDirectory);
        try {
            const plan = join(directory, 'pages.json');
            await writeFile(plan, JSON.stringify(pages), { flag: 'wx' });
            await runNative(runtime.nativeHelperPath, ['pdf', 'pages', directory, sourcePath], signal);
            await rm(plan);
            const files = await readdir(directory);
            if (files.length !== 1 + pages.filter((page) => page.splitBefore).length || !files.every((name) => /^Part-\d+\.pdf$/.test(name)))
                throw new Error('Invalid PDF output.');
            return await finishExport({ directory, files, request: { fileId, sourcePath }, format: 'pdf', progress, signal });
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    }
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

export const exportPdf: ConverterFunction<ConversionRequest> = async (request, onProgress, signal, runtime) => {
    const { fileId } = request;
    if ('operation' in request || request.sourceFormat !== 'pdf' || request.pdfOptions !== undefined) throw new Error('Invalid PDF export request.');
    const format = pdfExportFormat.parse(request.targetFormat);
    const options = pdfExportOptions.parse('pdfExportOptions' in request ? (request.pdfExportOptions ?? {}) : {});
    const renderFormat = format === 'webp' ? 'png' : format;
    if (!runtime.nativeHelperPath) throw new Error('PDF tools are unavailable on this platform.');
    const progress = createProgressReporter(onProgress, fileId);
    progress.processing(5, format === 'txt' ? 'Extracting text…' : 'Rendering pages…');
    const directory = await exportDirectory(runtime.outputDirectory);
    try {
        await runNative(
            runtime.nativeHelperPath,
            ['pdf', 'export', directory, request.sourcePath, renderFormat, String(options.dpi ?? 144), options.pages?.replace(/\s/g, '') ?? ''],
            signal,
        );
        const files = await readdir(directory);
        const expected = renderFormat === 'txt' ? /^document\.txt$/ : new RegExp(`^Page-\\d+\\.${renderFormat}$`);
        if (!files.length || !files.every((name) => expected.test(name))) throw new Error('Invalid PDF export.');

        // ImageIO can read WebP but cannot encode it. Convert one page at a time to bound memory.
        if (format === 'webp') {
            for (const [index, name] of files.entries()) {
                signal.throwIfAborted();
                progress.processing(10 + Math.floor((75 * index) / files.length), `Encoding image ${index + 1} of ${files.length}…`);
                const sourcePath = join(directory, name);
                const target = name.replace(/\.png$/, '.webp');
                const result = await $$magickBridge.convert({
                    fileId,
                    sourcePath,
                    targetPath: join(directory, target),
                    sourceFormat: 'png',
                    targetFormat: 'webp',
                    runtime,
                    abortSignal: signal,
                    onProgress,
                });
                if (!result.success) throw new Error(result.error);
                await rm(sourcePath);
                files[index] = target;
            }
        }
        return await finishExport({ directory, files, request, format, progress, signal });
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
};

async function exportDirectory(parent: string) {
    await mkdir(parent, { recursive: true });
    return mkdtemp(join(parent, 'pdf-'));
}

async function finishExport({
    directory,
    files,
    request,
    format,
    progress,
    signal,
}: {
    directory: string;
    files: string[];
    request: Pick<DocumentConversionRequest, 'sourcePath' | 'fileId'>;
    format: PdfExportFormat | 'pdf';
    progress: ReturnType<typeof createProgressReporter>;
    signal: AbortSignal;
}) {
    const { fileId, sourcePath } = request;
    const extension = files.length > 1 ? 'zip' : format;
    const baseName = generateSuggestedFileName(sourcePath, extension);
    const suffix = files.length > 1 ? ' - Split.zip' : ' - Edited.pdf';
    const name = format === 'pdf' ? baseName.replace(/\.[^.]+$/, suffix) : baseName;
    const tempPath = await prepareOutputPath(sourcePath, extension, dirname(directory));
    try {
        signal.throwIfAborted();
        if (files.length > 1) {
            progress.processing(90, 'Packaging pages…');

            try {
                await promisify(execFile)('/usr/bin/zip', ['-q', '-0', '-r', tempPath, '.'], { cwd: directory, signal });
            } catch (cause) {
                signal.throwIfAborted();
                throw new Error('Could not package PDF pages.', { cause });
            }
        } else {
            await rename(join(directory, files[0]), tempPath);
        }
        const { size } = await stat(tempPath);
        signal.throwIfAborted();
        if (!size) throw new Error('Empty PDF export.');
        const result = { tempPath, fileSize: size, suggestedFileName: name };
        progress.complete(result);
        return { fileId, success: true, ...result };
    } catch (error) {
        await rm(tempPath, { force: true });
        throw error;
    }
}

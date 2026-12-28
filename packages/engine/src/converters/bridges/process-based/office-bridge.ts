import { execFile } from 'node:child_process';
import { rm, stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import type { DocumentFileFormat, EbookFileFormat } from '../../../conversion.types';
import { createProgressReporter } from '../../base/base-converter';
import type { BridgeConversionOptions, BridgeConversionResult } from '../bridge.types';

type OfficeResult = BridgeConversionResult<object, object>;

const run = promisify(execFile);

export async function convertOffice(options: BridgeConversionOptions<DocumentFileFormat | EbookFileFormat, 'pdf'>): Promise<OfficeResult> {
    const { runtime, fileId, onProgress, abortSignal, sourcePath, targetPath } = options;
    const progress = createProgressReporter(onProgress, fileId);
    return runtime.engines.use<OfficeResult>(
        'office2pdf',
        abortSignal,
        (download) => progress.downloading(5, download),
        async (path) => {
            progress.processing(10, 'Converting Office document to PDF...');
            try {
                await run(path, ['-o', targetPath, '--', sourcePath], { signal: abortSignal });
                const { size } = await stat(targetPath);
                abortSignal.throwIfAborted();
                if (!size) throw new Error('Empty PDF');
                return { success: true, outputPath: targetPath, fileSize: size };
            } catch (error) {
                await rm(targetPath, { force: true });
                abortSignal.throwIfAborted();
                if (error instanceof Error && 'code' in error && typeof error.code === 'string') throw error;
                return { success: false, error: 'Could not create a PDF. Check that the Office file opens and is not password-protected.' };
            }
        },
    );
}

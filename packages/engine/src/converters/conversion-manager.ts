import { convertPdf } from './document/pdf-converter';
import { DownloadDeclined } from './installed-engine';
import { availableParallelism } from 'node:os';
import pLimit from 'p-limit';
import type { BatchConversionProgress, ConversionProgress, ConversionRequest, ConversionResult } from '../conversion.types';
import { getAbortErrorMessage } from '../utils/abort-utils';
import { getConverter } from './index';
import { createConversionProgress } from './base/base-converter';
import type { ConversionRuntime } from './runtime';

type BatchOptions = {
    runtime: ConversionRuntime;
    onProgress: (progress: BatchConversionProgress) => void;
};

export class ConversionManager {
    private readonly batches = new Set<AbortController>();

    abortAll(reason: string | Error = 'Conversion canceled'): void {
        for (const controller of this.batches) controller.abort(reason);
    }

    async convertBatch(conversions: ConversionRequest[], { runtime, onProgress }: BatchOptions): Promise<ConversionResult[]> {
        const controller = new AbortController();
        const { signal } = controller;
        const limit = pLimit(Math.max(1, availableParallelism() - 2));
        const counts = { total: conversions.length, completed: 0, failed: 0 };
        const report = (current: ConversionProgress) => onProgress({ ...counts, current });

        async function run(request: ConversionRequest): Promise<ConversionResult> {
            const { fileId } = request;
            function fail(error: string, reason?: 'download-declined'): ConversionResult {
                counts.failed++;
                report({ ...createConversionProgress.failed({ fileId, error }), reason });
                return { fileId, success: false, error, reason };
            }

            if (signal.aborted) return fail(getAbortErrorMessage(signal));
            const reportProgress = (progress: ConversionProgress) => {
                if (progress.status === 'processing' && !signal.aborted) report(progress);
            };
            let result: ConversionResult;
            try {
                if ('operation' in request) {
                    result = await convertPdf(request, reportProgress, signal, runtime);
                } else {
                    const { sourceFormat, targetFormat } = request;
                    const converter = getConverter(sourceFormat, targetFormat);
                    if (!converter) return fail(`No converter available for ${sourceFormat} to ${targetFormat}`);
                    result = await converter(request, reportProgress, signal, runtime);
                }
            } catch (error) {
                if (signal.aborted) return fail(getAbortErrorMessage(signal));
                if (error instanceof DownloadDeclined) return fail(error.message, 'download-declined');
                return fail(error instanceof Error ? error.message : 'Conversion error');
            }
            if (signal.aborted) return fail(getAbortErrorMessage(signal));

            if (result.success) {
                counts.completed++;
                report(createConversionProgress.completed(result));
            } else {
                counts.failed++;
                report(createConversionProgress.failed(result));
            }
            return result;
        }

        this.batches.add(controller);
        try {
            onProgress({ ...counts });
            return await Promise.all(conversions.map((request) => limit(run, request)));
        } finally {
            this.batches.delete(controller);
        }
    }
}

export const conversionManager = new ConversionManager();

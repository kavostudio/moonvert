import { pdfExportOptions, pdfExportFormat, pdfCapabilities, pdfMergeRequest, pdfOptions } from '@moonvert/engine/pdf-settings';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { ConversionManager } from '@moonvert/engine/manager';
import { engineAction, manageEngines, createEngines, resolveEngineStorage, type ConversionRuntime } from '@moonvert/engine/runtime';
import { audioCapabilities, audioOptions } from '@moonvert/engine/audio-settings';
import { videoCapabilities, videoOptions } from '@moonvert/engine/video-settings';
import { imageCapabilities, imageOptions } from '@moonvert/engine/image-settings';
import { AllowedConversionOptions } from '@moonvert/engine/formats';
import {
    AudioFileFormatZod,
    DocumentFileFormatZod,
    EbookFileFormatZod,
    GeoFileFormatZod,
    ImageFileFormatZod,
    StructuredFileFormatZod,
    VideoFileFormatZod,
} from '@moonvert/engine/types';

const file = z.object({
    fileId: z.string().min(1),
    sourcePath: z
        .string()
        .min(1)
        .transform((path) => resolve(path)),
});
const documentFormat = z.union([DocumentFileFormatZod, EbookFileFormatZod]);
const conversion = z.union([
    pdfMergeRequest.transform((request) => ({ ...request, sourcePaths: request.sourcePaths.map((path) => resolve(path)) })),
    file.extend({ sourceFormat: ImageFileFormatZod, targetFormat: ImageFileFormatZod, imageOptions: imageOptions.optional() }),
    file.extend({ sourceFormat: StructuredFileFormatZod, targetFormat: StructuredFileFormatZod }),
    file.extend({ sourceFormat: AudioFileFormatZod, targetFormat: AudioFileFormatZod, audioOptions: audioOptions.optional() }),
    file.extend({ sourceFormat: VideoFileFormatZod, targetFormat: VideoFileFormatZod, videoOptions: videoOptions.optional() }),
    file.extend({ sourceFormat: GeoFileFormatZod, targetFormat: GeoFileFormatZod }),
    file.extend({ sourceFormat: z.literal('pdf'), targetFormat: pdfExportFormat, pdfExportOptions: pdfExportOptions.optional(), pdfOptions: z.never().optional() }),
    file.extend({ sourceFormat: documentFormat, targetFormat: documentFormat, pdfExportOptions: z.never().optional(), pdfOptions: pdfOptions.optional() }),
]);

const batch = z.object({
    outputDirectory: z.string().min(1),
    conversions: z
        .array(conversion)
        .min(1)
        .refine((items) => new Set(items.map((item) => item.fileId)).size === items.length),
});

const dist = resolve(import.meta.dirname, '..');
const storage = resolveEngineStorage(dist, join(homedir(), 'Library', 'Application Support'));
const development = !existsSync(join(dist, 'bin/node'));
const modular = !development && existsSync(storage.manifest);

function runtime(outputDirectory: string): ConversionRuntime {
    const platform = `${process.platform}-${process.arch}`;
    const ffmpeg = join(dist, 'ffmpeg', platform, 'ffmpeg');
    const pandoc = join(dist, 'pandoc', platform, 'pandoc');
    const helper = join(dist, 'python', process.platform, 'convert_geo');
    const useScript = development && !existsSync(helper);
    return {
        outputDirectory: resolve(outputDirectory),
        workerDirectory: join(import.meta.dirname, 'workers'),
        nativeHelperPath: process.platform === 'darwin' ? join(dist, 'moonvert-native', platform, 'moonvert-native') : undefined,
        ffmpegPath: development && !existsSync(ffmpeg) ? 'ffmpeg' : ffmpeg,
        engines: modular
            ? createEngines({
                  ...storage,
                  client: 'cli',
                  logDebug: console.error,
                  consent: process.argv[3] === '--download-engines' ? async () => true : undefined,
              })
            : createEngines({
                  office2pdf: { kind: 'bundled', path: join(dist, 'office2pdf', platform, 'office2pdf') },
                  pandoc: development && !existsSync(pandoc) ? { kind: 'system', command: 'pandoc' } : { kind: 'bundled', path: pandoc },
                  geospatial: useScript ? { kind: 'system', command: 'python3' } : { kind: 'bundled', path: helper },
              }),
        scriptPath: useScript ? resolve(dist, '../packages/engine/python/convert_geo.py') : null,
        videoEncoder: process.platform === 'darwin' ? 'videotoolbox' : 'software',
        logDebug: (message) => console.error(message),
    };
}

function send(event: object) {
    process.stdout.write(`${JSON.stringify(event)}\n`);
}

async function convert() {
    const manager = new ConversionManager();
    const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
    const cancel = () => {
        manager.abortAll();
        lines.close();
    };
    process.once('SIGINT', cancel);

    try {
        const input = lines[Symbol.asyncIterator]();
        const first = await input.next();
        if (first.done) throw new Error('Expected a batch on stdin');

        let request: unknown;
        try {
            request = JSON.parse(first.value);
        } catch {
            throw new Error('Invalid JSON');
        }
        const parsed = batch.safeParse(request);
        if (!parsed.success) throw new Error('Expected an outputDirectory and conversions with unique file IDs and valid formats');

        const { conversions, outputDirectory } = parsed.data;
        const results = await manager.convertBatch(conversions, {
            runtime: runtime(outputDirectory),
            onProgress: (progress) => send({ type: 'progress', ...progress }),
        });
        if (results.some((result) => !result.success)) process.exitCode = 1;
        send({ type: 'result', results });
    } finally {
        lines.close();
        process.off('SIGINT', cancel);
    }
}

if (process.argv[2] === 'engines') {
    try {
        const request = engineAction.safeParse({ action: process.argv[3] ?? 'list', engine: process.argv[4] });
        if (!request.success) throw new Error('Use engines list, install, repair, remove or cleanup with pandoc, geospatial or office2pdf.');
        if (!modular && request.data.action !== 'list') throw new Error('Only modular builds support engine changes.');
        send({ type: 'engines', engines: modular ? await manageEngines(storage, 'cli', request.data, new AbortController().signal) : null });
    } catch (error) {
        console.error(error instanceof Error ? error.message : 'Engine management failed');
        process.exitCode = 1;
    }
} else if (process.argv[2] === 'formats') {
    if (process.argv[3] === '--pdf-settings') send({ pdf: pdfCapabilities });
    else if (process.argv[3] === '--audio-settings') send(audioCapabilities);
    else if (process.argv[3] === '--video-settings') send(videoCapabilities);
    else if (process.argv[3] === '--image-settings') send(imageCapabilities);
    else send(AllowedConversionOptions);
} else if (process.argv[2] === 'convert') {
    try {
        await convert();
    } catch (error) {
        send({ type: 'error', error: error instanceof Error ? error.message : 'Conversion failed' });
        process.exitCode = 1;
    }
} else {
    console.error(
        'Usage: moonvert formats [--image-settings | --video-settings | --audio-settings | --pdf-settings] | convert [--download-engines] < batch.json | engines [list|install|repair|remove|cleanup] [pandoc|geospatial|office2pdf]',
    );
    process.exitCode = 1;
}

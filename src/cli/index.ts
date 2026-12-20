import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { ConversionManager } from 'main/converters/conversion-manager';
import type { ConversionRuntime } from 'main/converters/runtime';
import { AllowedConversionOptions } from 'shared/config/converter-config';
import {
    AudioFileFormatZod,
    DocumentFileFormatZod,
    EbookFileFormatZod,
    GeoFileFormatZod,
    ImageFileFormatZod,
    StructuredFileFormatZod,
    VideoFileFormatZod,
} from 'shared/types/conversion.types';

const file = z.object({
    fileId: z.string().min(1),
    sourcePath: z
        .string()
        .min(1)
        .transform((path) => resolve(path)),
});
const documentFormat = z.union([DocumentFileFormatZod, EbookFileFormatZod]);
const conversion = z.union([
    file.extend({ sourceFormat: ImageFileFormatZod, targetFormat: ImageFileFormatZod }),
    file.extend({ sourceFormat: StructuredFileFormatZod, targetFormat: StructuredFileFormatZod }),
    file.extend({ sourceFormat: AudioFileFormatZod, targetFormat: AudioFileFormatZod }),
    file.extend({ sourceFormat: VideoFileFormatZod, targetFormat: VideoFileFormatZod }),
    file.extend({ sourceFormat: GeoFileFormatZod, targetFormat: GeoFileFormatZod }),
    file.extend({ sourceFormat: documentFormat, targetFormat: documentFormat }),
]);

const batch = z.object({
    outputDirectory: z.string().min(1),
    conversions: z
        .array(conversion)
        .min(1)
        .refine((items) => new Set(items.map((item) => item.fileId)).size === items.length),
});

const dist = resolve(import.meta.dirname, '..');
function executable(name: string) {
    const path = join(dist, name, `${process.platform}-${process.arch}`, name);
    return existsSync(path) ? path : name;
}

function runtime(outputDirectory: string): ConversionRuntime {
    const helper = join(dist, 'python', process.platform, 'convert_geo');
    const bundled = existsSync(helper);
    return {
        outputDirectory: resolve(outputDirectory),
        workerDirectory: join(import.meta.dirname, 'workers'),
        ffmpegPath: executable('ffmpeg'),
        pandocPath: executable('pandoc'),
        pythonPath: bundled ? helper : 'python3',
        scriptPath: bundled ? null : resolve(dist, '../src/python/convert_geo.py'),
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

if (process.argv[2] === 'formats') {
    send(AllowedConversionOptions);
} else if (process.argv[2] === 'convert') {
    try {
        await convert();
    } catch (error) {
        send({ type: 'error', error: error instanceof Error ? error.message : 'Conversion failed' });
        process.exitCode = 1;
    }
} else {
    console.error('Usage: moonvert formats | convert < batch.json');
    process.exitCode = 1;
}

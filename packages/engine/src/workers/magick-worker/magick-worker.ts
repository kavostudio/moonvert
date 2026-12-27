import { createRequire } from 'node:module';
import { parentPort } from 'node:worker_threads';
import { ImageMagick, initializeImageMagick, MagickFormat, Interlace } from '@imagemagick/magick-wasm';
import { readFileSync } from 'node:fs';
import type { MagickWorkerConversionRequest, MagickWorkerConversionResponse } from './magick-worker.types';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

let initialized = false;

async function ensureInitialized(): Promise<void> {
    if (!initialized) {
        const wasmPath = createRequire(import.meta.url).resolve('@imagemagick/magick-wasm/magick.wasm');
        const wasmBytes = readFileSync(wasmPath);
        await initializeImageMagick(wasmBytes);
        initialized = true;
    }
}

function getFormatEnum(format: string): MagickFormat {
    const formatMap: Record<string, MagickFormat> = {
        heic: MagickFormat.Heic,
        png: MagickFormat.Png,
        jpg: MagickFormat.Jpeg,
        jpeg: MagickFormat.Jpeg,
        webp: MagickFormat.WebP,
    };
    return formatMap[format.toLowerCase()] || MagickFormat.Png;
}

async function convertImage(request: MagickWorkerConversionRequest): Promise<MagickWorkerConversionResponse> {
    try {
        await ensureInitialized();

        const { id, inputBuffer, targetFormat, settings, outputPath } = request;

        let outputBuffer: Uint8Array | undefined;

        ImageMagick.read(inputBuffer, (image) => {
            const { encoding, resize, stripMetadata, progressive } = settings ?? {};
            if (resize || stripMetadata) image.autoOrient();
            if (resize) {
                const { width, height } = image;
                const ratio =
                    resize.mode === 'fit'
                        ? Math.min(resize.width / width, resize.height / height)
                        : resize.mode === 'percentage'
                          ? resize.value / 100
                          : resize.pixels / image[resize.mode];
                if (ratio < 1) image.resize(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)));
            }
            if (stripMetadata) image.strip();
            image.quality = encoding?.mode === 'quality' ? encoding.quality : 100;
            if (progressive !== undefined) image.settings.interlace = progressive ? Interlace.Plane : Interlace.NoInterlace;
            if (targetFormat === 'webp' && encoding) image.settings.setDefine(MagickFormat.WebP, 'lossless', encoding.mode === 'lossless');
            function keepSmallest(data: Uint8Array) {
                if (!outputBuffer || data.length < outputBuffer.length) outputBuffer = new Uint8Array(data);
            }

            image.write(getFormatEnum(targetFormat), keepSmallest);
            if (targetFormat === 'png' && encoding?.mode === 'lossless') {
                // Try zlib's default strategy alongside ImageMagick's filtered strategy.
                image.settings.setDefine(MagickFormat.Png, 'compression-level', 9);
                image.settings.setDefine(MagickFormat.Png, 'compression-strategy', 0);
                image.write(MagickFormat.Png, keepSmallest);
            }
        });

        if (!outputBuffer) {
            throw new Error('Conversion produced no output');
        }

        await mkdir(dirname(outputPath), { recursive: true });
        await writeFile(outputPath, outputBuffer);

        return {
            id,
            success: true,
            outputPath,
        };
    } catch (error) {
        return {
            id: request.id,
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
        };
    }
}

parentPort?.on('message', async (request: MagickWorkerConversionRequest) => {
    const response = await convertImage(request);
    parentPort?.postMessage(response);
});

import { createRequire } from 'node:module';
import { parentPort } from 'node:worker_threads';
import { ImageMagick, MagickGeometry, initializeImageMagick, MagickFormat, Interlace, type IMagickImage } from '@imagemagick/magick-wasm';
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

function encodeToSize(image: IMagickImage, format: MagickFormat, maxBytes: number) {
    let best: Uint8Array | undefined;
    let low = 1;
    let high = 100;
    // Search quality without resizing. Copy only successful candidates out of WASM memory.
    while (low <= high) {
        const quality = Math.floor((low + high) / 2);
        image.quality = quality;
        image.write(format, (bytes) => {
            if (bytes.length <= maxBytes) {
                best = new Uint8Array(bytes);
                low = quality + 1;
            } else {
                high = quality - 1;
            }
        });
    }
    if (!best) throw new Error('Could not reach the target size. Try a larger limit or smaller dimensions.');
    return best;
}

async function convertImage(request: MagickWorkerConversionRequest): Promise<MagickWorkerConversionResponse> {
    try {
        await ensureInitialized();

        const { id, inputBuffer, targetFormat, settings, outputPath } = request;

        let outputBuffer: Uint8Array | undefined;

        ImageMagick.read(inputBuffer, (image) => {
            const { edit, encoding, resize, stripMetadata, progressive } = settings ?? {};
            const format = getFormatEnum(targetFormat);
            const canReuseOriginal =
                encoding &&
                !edit &&
                !resize &&
                !stripMetadata &&
                image.format === format &&
                (progressive === undefined || (progressive ? image.interlace === Interlace.Plane : image.interlace === Interlace.NoInterlace)) &&
                !(targetFormat === 'webp' && encoding.mode === 'lossless');
            if (canReuseOriginal && encoding.mode === 'targetSize' && inputBuffer.length <= encoding.maxBytes) {
                outputBuffer = inputBuffer;
                return;
            }
            if (edit || resize || stripMetadata) image.autoOrient();
            if (edit) {
                if (edit.turns) image.rotate(edit.turns * 90);
                if (edit.mirrored) image.flop();
                const { width, height } = image;
                const x = Math.min(width - 1, Math.round((width * edit.left) / 100));
                const y = Math.min(height - 1, Math.round((height * edit.top) / 100));
                const w = Math.max(1, width - x - Math.round((width * edit.right) / 100));
                const h = Math.max(1, height - y - Math.round((height * edit.bottom) / 100));
                if (w !== width || h !== height) {
                    image.resetPage();
                    image.crop(new MagickGeometry(x, y, w, h));
                    image.resetPage();
                }
            }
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
            if (encoding?.mode === 'targetSize') {
                outputBuffer = encodeToSize(image, format, encoding.maxBytes);
                return;
            }
            if (canReuseOriginal) outputBuffer = inputBuffer;

            function keepSmallest(data: Uint8Array) {
                if (!outputBuffer || data.length < outputBuffer.length) outputBuffer = new Uint8Array(data);
            }

            image.write(format, keepSmallest);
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

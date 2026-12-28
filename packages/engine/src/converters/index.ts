import { exportPdf } from './document/pdf-converter';
import {
    AllowedConversionOptions,
    isAudioTargetFormat,
    isStructuredTargetFormat,
    isConvertableAudioFormat,
    isConvertableStructuredFormat,
    isConvertableDocumentFormat,
    isConvertableEbookFormat,
    isConvertableGeoFormat,
    isConvertableImageFormat,
    isConvertableVideoFormat,
    isDocumentTargetFormat,
    isEbookTargetFormat,
    isVideoTargetFormat,
} from '../converter-config';
import type {
    AudioConversionRequest,
    StructuredConversionRequest,
    ConversionRequest,
    DocumentConversionRequest,
    FileFormat,
    GeoConversionRequest,
    ImageConversionRequest,
    VideoConversionRequest,
} from '../conversion.types';
import type { ConverterFunction } from './base/base-converter';
import { $$audioConverter } from './audio/audio-converter';
import { $$structuredConverter } from './structured/structured-converter';
import { $$documentConverter } from './document/document-converter';
import { $$geoConverter } from './geo/geo-converter';
import { $$imageConverter } from './image/image-converter';
import { $$videoConverter } from './video/video-converter';

export function getConverter(sourceFormat: FileFormat, targetFormat: FileFormat): ConverterFunction<ConversionRequest> | null {
    if (!isConversionSupported(sourceFormat, targetFormat)) {
        return null;
    }

    if (sourceFormat === 'pdf' && targetFormat !== 'pdf') return exportPdf;

    if (isConvertableImageFormat(sourceFormat)) {
        return async (request, onProgress, abortSignal, runtime) => {
            const result = await $$imageConverter.convert(request as ImageConversionRequest, onProgress, abortSignal, runtime);
            return result;
        };
    }

    if (isConvertableGeoFormat(sourceFormat)) {
        return async (request, onProgress, abortSignal, runtime) => {
            const result = await $$geoConverter.convert(request as GeoConversionRequest, onProgress, abortSignal, runtime);
            return result;
        };
    }

    if ((isConvertableDocumentFormat(sourceFormat) || isConvertableEbookFormat(sourceFormat)) && (isDocumentTargetFormat(targetFormat) || isEbookTargetFormat(targetFormat))) {
        return async (request, onProgress, abortSignal, runtime) => {
            const result = await $$documentConverter.convert(request as DocumentConversionRequest, onProgress, abortSignal, runtime);
            return result;
        };
    }

    if (isConvertableVideoFormat(sourceFormat) && isVideoTargetFormat(targetFormat)) {
        return async (request, onProgress, abortSignal, runtime) => {
            const result = await $$videoConverter.convert(request as VideoConversionRequest, onProgress, abortSignal, runtime);
            return result;
        };
    }

    if (isConvertableAudioFormat(sourceFormat) && isAudioTargetFormat(targetFormat)) {
        return async (request, onProgress, abortSignal, runtime) => {
            const result = await $$audioConverter.convert(request as AudioConversionRequest, onProgress, abortSignal, runtime);
            return result;
        };
    }

    if (isConvertableStructuredFormat(sourceFormat) && isStructuredTargetFormat(targetFormat)) {
        return async (request, onProgress, abortSignal, runtime) => {
            const result = await $$structuredConverter.convert(request as StructuredConversionRequest, onProgress, abortSignal, runtime);
            return result;
        };
    }

    return null;
}

export function isConversionSupported(sourceFormat: FileFormat, targetFormat: FileFormat): boolean {
    const allowedTargets = AllowedConversionOptions[sourceFormat as keyof typeof AllowedConversionOptions];
    const conversionSupported = allowedTargets ? (allowedTargets as readonly FileFormat[]).includes(targetFormat) : false;
    return conversionSupported;
}

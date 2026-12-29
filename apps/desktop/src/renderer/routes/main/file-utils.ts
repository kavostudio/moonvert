import type { DocumentFileFormat, FileFormat } from '@moonvert/engine/types';
import { AUDIO_FORMATS, STRUCTURED_FORMATS, DOCUMENT_FORMATS, EBOOK_FORMATS, GEO_FORMATS, IMAGE_FORMATS, VIDEO_FORMATS } from '@moonvert/engine/formats';
import type { FileWithMetadata } from './model';

export type FileInput = {
    path: string;
    name: string;
    size: number;
    originalPath?: string;
    isBundle?: boolean;
    bundleFiles?: string[];
};

export function detectFormatAndCheckAcceptance(fileName: string): FileFormat | null {
    const ext = fileName.split('.').pop()?.toLowerCase();
    if (!ext) return null;

    if (IMAGE_FORMATS.includes(ext as (typeof IMAGE_FORMATS)[number])) {
        return ext as FileFormat;
    }

    if (GEO_FORMATS.includes(ext as (typeof GEO_FORMATS)[number])) {
        return ext as FileFormat;
    }

    if (DOCUMENT_FORMATS.includes(ext as (typeof DOCUMENT_FORMATS)[number])) {
        return ext as DocumentFileFormat;
    }

    if (EBOOK_FORMATS.includes(ext as (typeof EBOOK_FORMATS)[number])) {
        return ext as FileFormat;
    }

    if (VIDEO_FORMATS.includes(ext as (typeof VIDEO_FORMATS)[number])) {
        return ext as FileFormat;
    }

    if (AUDIO_FORMATS.includes(ext as (typeof AUDIO_FORMATS)[number])) {
        return ext as FileFormat;
    }

    if (STRUCTURED_FORMATS.includes(ext as (typeof STRUCTURED_FORMATS)[number])) {
        return ext as FileFormat;
    }

    return null;
}

function generateFileId(): string {
    return `file_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function toFileWithMetadata(file: FileInput): FileWithMetadata | null {
    const fileFormat = detectFormatAndCheckAcceptance(file.name);

    if (!fileFormat) {
        return null;
    }

    return {
        id: generateFileId(),
        name: file.name,
        size: file.size,
        path: file.path,
        originalPath: file.originalPath,
        isBundle: file.isBundle,
        bundleFiles: file.bundleFiles,
        state: 'idle',
        format: fileFormat,
    } as FileWithMetadata;
}

export function formatBytes(bytes: number): string {
    const base = 1000;
    if (bytes === 0) return '0 Bytes';
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(base));
    return `${parseFloat((bytes / base ** i).toFixed(2))} ${sizes[i]}`;
}

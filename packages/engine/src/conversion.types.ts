import type { PdfExportOptions, PdfExportFormat, PdfMergeRequest, PdfOptions } from './settings/pdf';
import type { AudioOptions } from './settings/audio';
import type { VideoOptions } from './settings/video';
import type { ImageConversionOptions } from './settings/image';
export type { ImageConversionOptions } from './settings/image';
import z from 'zod';

export const ImageFileFormatZod = z.enum(['png', 'jpg', 'jpeg', 'heic', 'webp', 'tiff', 'bmp', 'ico', 'icns', 'avif']);

export type ImageFileFormat = z.infer<typeof ImageFileFormatZod>;

export const DocumentFileFormatZod = z.enum(['docx', 'pptx', 'xlsx', 'odt', 'rtf', 'txt', 'md', 'html', 'tex', 'pdf']);

export type DocumentFileFormat = z.infer<typeof DocumentFileFormatZod>;

export const EbookFileFormatZod = z.enum(['epub', 'mobi', 'azw3']);

export type EbookFileFormat = z.infer<typeof EbookFileFormatZod>;

export const VideoFileFormatZod = z.enum(['mp4', 'mov', 'webm', 'mkv', 'avi', 'gif', 'm4v', '3gp', 'flv', 'ts', 'mts', 'm2ts', 'wmv', 'ogv', 'mpg', 'mpeg', 'mxf', 'vob']);

export type VideoFileFormat = z.infer<typeof VideoFileFormatZod>;

export const GeoFileFormatZod = z.enum(['geojson', 'gpkg', 'shp', 'kml', 'kmz', 'gpx', 'gml', 'wkt']);

export type GeoFileFormat = z.infer<typeof GeoFileFormatZod>;

export const AudioFileFormatZod = z.enum(['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'wma', 'aiff', 'alac', 'opus', 'ape', 'wv']);

export type AudioFileFormat = z.infer<typeof AudioFileFormatZod>;

export const StructuredFileFormatZod = z.enum(['json', 'yaml', 'yml', 'plist', 'toml']);

export type StructuredFileFormat = z.infer<typeof StructuredFileFormatZod>;

export type FileFormat = GeoFileFormat | ImageFileFormat | DocumentFileFormat | EbookFileFormat | VideoFileFormat | AudioFileFormat | StructuredFileFormat;

export type FileInfo = {
    id: string;
    name: string;
    path: string;
    size: number;
    format: FileFormat;
    targetFormat?: FileFormat;
};

export type GenericConversionRequest<T extends object, F extends FileFormat> = {
    fileId: string;
    sourcePath: string;
    sourceFormat: F;
    targetFormat: F;
} & T;

export type ImageConversionRequest = GenericConversionRequest<
    {
        imageOptions?: ImageConversionOptions;
    },
    ImageFileFormat
>;

export type GeoConversionRequest = GenericConversionRequest<{}, GeoFileFormat>;

export type DocumentConversionOptions = {
    standalone?: boolean;
    toc?: boolean;
    // mathEngine?: "mathjax" | "katex" | "webtex";
    // pdfEngine?: "pdflatex" | "xelatex" | "wkhtmltopdf";
};

export type DocumentConversionRequest = GenericConversionRequest<
    {
        pdfOptions?: PdfOptions;
        documentOptions?: Partial<DocumentConversionOptions>;
    },
    DocumentFileFormat | EbookFileFormat
>;

export type VideoConversionRequest = GenericConversionRequest<{ videoOptions?: VideoOptions }, VideoFileFormat>;

export type AudioConversionOptions = AudioOptions;
export type AudioConversionRequest = GenericConversionRequest<{ audioOptions?: AudioOptions }, AudioFileFormat>;

export type StructuredConversionRequest = GenericConversionRequest<{}, StructuredFileFormat>;

export type PdfExportRequest = {
    fileId: string;
    sourcePath: string;
    sourceFormat: 'pdf';
    targetFormat: PdfExportFormat;
    pdfOptions?: never;
    pdfExportOptions?: PdfExportOptions;
};

export type ConversionRequest =
    | PdfExportRequest
    | PdfMergeRequest
    | ImageConversionRequest
    | GeoConversionRequest
    | DocumentConversionRequest
    | VideoConversionRequest
    | AudioConversionRequest
    | StructuredConversionRequest;

type BaseConversionProgress = {
    fileId: string;
    status: 'pending' | 'processing' | 'completed' | 'failed';
    message?: string;
};

export type EngineDownload = {
    label: string;
    received: number;
    total: number;
    percent: number;
};

export type ProcessingConversionProgress = BaseConversionProgress & {
    status: 'processing';
    download?: EngineDownload;
    progress: number;
};

export type CompletedConversionProgress = BaseConversionProgress & {
    status: 'completed';
    progress: 100;
    tempPath: string;
    suggestedFileName: string;
    fileSize: number;
};

export type FailedConversionProgress = BaseConversionProgress & {
    status: 'failed';
    reason?: 'download-declined';
    progress: number;
    error: string;
};

export type ConversionProgress = ProcessingConversionProgress | CompletedConversionProgress | FailedConversionProgress;

export type ConversionResult = {
    fileId: string;
    success: boolean;
    message?: string;
} & (
    | {
          success: true;
          tempPath: string;
          suggestedFileName: string;
          fileSize: number;
      }
    | {
          success: false;
          reason?: 'download-declined';
          error?: string;
      }
);

export type BatchConversionRequest = {
    conversions: ConversionRequest[];
};

export type BatchConversionProgress = {
    total: number;
    completed: number;
    failed: number;
    current?: ConversionProgress;
};

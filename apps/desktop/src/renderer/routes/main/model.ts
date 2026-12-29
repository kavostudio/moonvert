import { supportsImageSettings } from '@moonvert/engine/image-settings';
import type { ImageDraft } from './configuration/image-edits';
import { pdfExportFormat, type PdfExportFormat, type PdfExportOptions, type PdfPageEdits } from '@moonvert/engine/pdf-settings';
import type { AudioOptions } from '@moonvert/engine/audio-settings';
import type { VideoOptions } from '@moonvert/engine/video-settings';
import { createEffect, createEvent, createStore, sample } from 'effector';
import {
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
    isGeoTargetFormat,
    isImageTargetFormat,
    isVideoTargetFormat,
} from '@moonvert/engine/formats';
import type {
    AudioFileFormat,
    ConversionProgress,
    ConversionRequest,
    DocumentFileFormat,
    EbookFileFormat,
    EngineDownload,
    FileFormat,
    GeoFileFormat,
    ImageFileFormat,
    ImageConversionOptions,
    VideoFileFormat,
} from '@moonvert/engine/types';
import { toast } from 'sonner';
import { limitBytes, type Compression } from './configuration/compression';
import { canConvertFileToFormat } from './configuration/helpers';
import type { OutputFile, SaveAllToFolderRequest } from 'shared/ipc/ipc-config';
import { detectFormatAndCheckAcceptance, toFileWithMetadata } from './file-utils';
import { getScreenDimensions, Screens, type ScreenType } from './utils';

export type FileState = 'idle' | 'ready' | 'converting' | 'completed' | 'failed';

type Formats =
    | { format: 'pdf'; targetFormat?: PdfExportFormat | 'pdf' }
    | {
          format: ImageFileFormat;
          targetFormat?: ImageFileFormat;
      }
    | {
          format: GeoFileFormat;
          targetFormat?: GeoFileFormat;
      }
    | {
          format: DocumentFileFormat | EbookFileFormat;
          targetFormat?: DocumentFileFormat | EbookFileFormat;
      }
    | {
          format: VideoFileFormat;
          targetFormat?: VideoFileFormat;
      }
    | {
          format: AudioFileFormat;
          targetFormat?: AudioFileFormat;
      };

export type FileWithMetadata = {
    id: string;
    name: string;
    size: number;
    path?: string;

    originalPath?: string;
    imageEdit?: ImageDraft;
    isBundle?: boolean; // True for shapefiles
    bundleFiles?: string[]; // List of component extensions

    format: FileFormat;

    state: FileState;
} & ({ compression?: Compression; pageEdits?: never } | { compression?: never; pageEdits: PdfPageEdits }) &
    (
        | {
              state: 'idle';
          }
        | ({
              state: 'ready';
              convertible: boolean;
          } & Formats)
        | ({
              state: 'converting';
              progress: number;
          } & Formats)
        | ({
              state: 'completed';
              resultPath: string;
              suggestedFileName: string;
              convertedSize: number;
              progress: 100;
          } & Formats)
        | ({
              state: 'failed';
              declined?: boolean;
              message: string;
          } & Formats)
    );

export type FailedFile = FileWithMetadata & { state: 'failed' };

export type PdfInput = FileWithMetadata & { path: string };

type AppState = {
    currentScreen: ScreenType;
    mergeInputs?: PdfInput[];
    files: FileWithMetadata[];
};

const mounted = createEvent<boolean>();

const navigateTo = createEvent<ScreenType>();
const resetWizard = createEvent();

const addFiles = createEvent<FileWithMetadata[]>();
const filesOpenedWith = createEvent<FileWithMetadata[]>();
const reorderPdfFiles = createEvent<PdfInput[]>();
const removeFile = createEvent<string>(); // fileId
const clearFiles = createEvent();
const continueRequested = createEvent();
const returnToResults = createEvent();
type Results = { state: AppState; paths: Record<string, string> };
const continued = createEvent<{ previous: Results; files: FileWithMetadata[] }>();
const restored = createEvent<Results>();
const $previousResults = createStore<Results[]>([])
    .on(continued, (history, { previous }) => [...history, previous])
    .on(restored, (history) => history.slice(0, -1))
    .reset(resetWizard, clearFiles, filesOpenedWith, navigateTo.filter({ fn: (screen) => screen === Screens.Home }));
const $canReturn = $previousResults.map((history) => history.length > 0);
sample({ clock: returnToResults, source: $previousResults, filter: (history) => history.length > 0, fn: (history) => history[history.length - 1], target: restored });

const updateFileTargetFormat = createEvent<{ fileId: string; targetFormat: FileFormat | null; compression?: Compression }[]>();

const imageOptionsChanged = createEvent<ImageConversionOptions | null>();
const $imageOptions = createStore<ImageConversionOptions | null>(null)
    .on(imageOptionsChanged, (_, options) => options)
    .reset(resetWizard, clearFiles, continued);

const videoOptionsChanged = createEvent<VideoOptions | null>();
const $videoOptions = createStore<VideoOptions | null>(null)
    .on(videoOptionsChanged, (_, options) => options)
    .reset(resetWizard, clearFiles, continued);

const pdfExportOptionsChanged = createEvent<PdfExportOptions | null>();
const $pdfExportOptions = createStore<PdfExportOptions | null>(null)
    .on(pdfExportOptionsChanged, (_, options) => options)
    .reset(resetWizard, clearFiles, continued);

const audioOptionsChanged = createEvent<AudioOptions | null>();
const $audioOptions = createStore<AudioOptions | null>(null)
    .on(audioOptionsChanged, (_, options) => options)
    .reset(resetWizard, clearFiles, continued);

const startConversion = createEvent();
const editImage = createEvent<{ fileId: string; draft: ImageDraft }>();
const imageEditStarted = createEvent<ImageDraft>();
const editPdf = createEvent<{ fileId: string; pages: PdfPageEdits }>();
const pageEditStarted = createEvent<PdfPageEdits>();
const mergePdf = createEvent<{ files: PdfInput[]; fileId: string }>();

const cancelAllConversions = createEvent();
const downloadsDeclined = createEvent();

const updateFileProgress = createEvent<{
    fileId: string;
    progress: ConversionProgress;
}>();

const saveAs = createEvent();

const cancelAllConversionsFx = createEffect(async () => {
    await window.App.conversion.cancelAllConversions();
});

function getPdfOptions(file: FileWithMetadata, maxBytes: number | undefined) {
    if (file.pageEdits) return { pages: file.pageEdits };
    if (file.compression && 'quality' in file.compression) return file.compression;
    if (maxBytes) return { maxBytes };
}

function imageSettings(file: FileWithMetadata, maxBytes?: number): ImageConversionOptions | undefined {
    if (file.imageEdit) {
        const { resize, ratio: _ratio, ...edit } = file.imageEdit;
        return { edit, resize };
    }
    return maxBytes ? { encoding: { mode: 'targetSize', maxBytes } } : ($imageOptions.getState() ?? undefined);
}

const convertFx = createEffect(async () => {
    const state = $appState.getState();

    if (state.mergeInputs) {
        const sourcePaths = state.mergeInputs.map((file) => file.path);
        return window.App.conversion.convertBatch({ conversions: [{ fileId: state.files[0].id, operation: 'mergePdf', sourcePaths }] });
    }

    const filesToConvert = state.files.filter((f) => f.state !== 'idle' && f.path);

    if (filesToConvert.length === 0) {
        throw new Error('No files ready for conversion');
    }

    const conversions = filesToConvert
        .map((file): ConversionRequest | null => {
            if (file.state === 'idle' || !file.targetFormat || !file.path) {
                return null;
            }

            const { compression } = file;
            const maxBytes = compression && 'amount' in compression ? limitBytes(compression) : undefined;
            if (maxBytes === null) throw new Error('Invalid compression size.');

            const baseRequest = {
                fileId: file.id,
                sourcePath: file.path,
            };

            if (file.format === 'pdf' && file.targetFormat !== 'pdf') {
                const options = $pdfExportOptions.getState();
                return {
                    ...baseRequest,
                    sourceFormat: 'pdf',
                    targetFormat: pdfExportFormat.parse(file.targetFormat),
                    pdfExportOptions: file.targetFormat === 'txt' ? { pages: options?.pages } : (options ?? undefined),
                };
            }
            if (file.format === 'pdf' && file.targetFormat === 'pdf') {
                return {
                    ...baseRequest,
                    sourceFormat: file.format,
                    targetFormat: file.targetFormat,
                    pdfOptions: getPdfOptions(file, maxBytes),
                };
            }
            if (isConvertableImageFormat(file.format) && isImageTargetFormat(file.targetFormat)) {
                return {
                    ...baseRequest,
                    sourceFormat: file.format,
                    targetFormat: file.targetFormat,
                    imageOptions: imageSettings(file, maxBytes),
                };
            }
            if (isConvertableVideoFormat(file.format) && isVideoTargetFormat(file.targetFormat)) {
                return {
                    ...baseRequest,
                    sourceFormat: file.format,
                    targetFormat: file.targetFormat,
                    videoOptions: maxBytes ? { maxBytes } : ($videoOptions.getState() ?? undefined),
                };
            }
            if (isConvertableAudioFormat(file.format) && isAudioTargetFormat(file.targetFormat)) {
                return {
                    ...baseRequest,
                    sourceFormat: file.format,
                    targetFormat: file.targetFormat,
                    audioOptions: maxBytes ? { maxBytes } : ($audioOptions.getState() ?? undefined),
                };
            }
            if (
                (isConvertableGeoFormat(file.format) && isGeoTargetFormat(file.targetFormat)) ||
                (isConvertableStructuredFormat(file.format) && isStructuredTargetFormat(file.targetFormat)) ||
                ((isConvertableDocumentFormat(file.format) || isConvertableEbookFormat(file.format)) &&
                    (isDocumentTargetFormat(file.targetFormat) || isEbookTargetFormat(file.targetFormat)))
            ) {
                return {
                    ...baseRequest,
                    sourceFormat: file.format,
                    targetFormat: file.targetFormat,
                } as ConversionRequest;
            }

            return null;
        })
        .filter((conversion): conversion is ConversionRequest => conversion !== null);

    return await window.App.conversion.convertBatch({ conversions });
});

const $appState = createStore<AppState>({
    currentScreen: Screens.Home,
    files: [],
})
    .on(imageEditStarted, ({ files: [file] }, imageEdit): AppState => {
        if (!supportsImageSettings(file.format)) throw new Error('Unsupported image edit.');
        return {
            currentScreen: Screens.Processing,
            files: [{ ...file, format: file.format, targetFormat: file.format, compression: undefined, pageEdits: undefined, imageEdit, state: 'converting', progress: 0 }],
        };
    })
    .on(
        pageEditStarted,
        ({ files: [file] }, pageEdits): AppState => ({
            currentScreen: Screens.Processing,
            files: [{ ...file, format: 'pdf', pageEdits, compression: undefined, targetFormat: 'pdf', state: 'converting', progress: 0 }],
        }),
    )
    .on(
        mergePdf,
        (_, { files, fileId }): AppState => ({
            currentScreen: Screens.Processing,
            mergeInputs: files,
            files: [
                {
                    id: fileId,
                    name: files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '.pdf') : 'Combined.pdf',
                    format: 'pdf',
                    targetFormat: 'pdf',
                    size: files.reduce((total, file) => total + file.size, 0),
                    state: 'converting',
                    progress: 0,
                },
            ],
        }),
    )
    .on(continued, (_, { files }) => ({ currentScreen: Screens.Configuration, files }))
    .on(restored, (_, { state }) => state)
    .on(clearFiles, (state) => ({
        ...state,
        files: [],
        mergeInputs: undefined,
    }))
    .on(addFiles, (state, newFiles) => ({
        ...state,
        files: [...state.files, ...newFiles],
    }))
    .on(filesOpenedWith, (state, newFiles) => ({
        ...state,
        mergeInputs: undefined,
        files: [...(state.mergeInputs ?? state.files), ...newFiles],
        currentScreen: Screens.Configuration,
    }))
    .on(reorderPdfFiles, (state, files) => ({ ...state, files }))
    .on(removeFile, (state, fileId) => ({
        ...state,
        files: state.files.filter((file) => file.id !== fileId),
    }))
    .on(resetWizard, (state) => ({
        ...state,
        currentScreen: Screens.Home,
        files: [],
        mergeInputs: undefined,
    }));

sample({
    clock: navigateTo,
    source: $appState,
    fn: (state, screen) => {
        if (screen === Screens.Home) {
            return {
                ...state,
                files: [],
                mergeInputs: undefined,
                currentScreen: screen,
            };
        }
        return {
            ...state,
            currentScreen: screen,
        };
    },
    target: $appState,
});

sample({
    clock: updateFileTargetFormat,
    source: $appState,
    fn: (state, updates): AppState => {
        const updateMap = new Map(updates.map((update) => [update.fileId, update]));

        return {
            ...state,
            files: state.files.map((file): FileWithMetadata => {
                const update = updateMap.get(file.id);
                if (!update) return file;
                const { targetFormat, compression } = update;
                if (!targetFormat) return { ...file, state: 'idle', compression: undefined, imageEdit: undefined, pageEdits: undefined };

                if (
                    (file.format === 'pdf' && pdfExportFormat.safeParse(targetFormat).success) ||
                    (isConvertableImageFormat(file.format) && isImageTargetFormat(targetFormat)) ||
                    (isConvertableGeoFormat(file.format) && isGeoTargetFormat(targetFormat)) ||
                    ((isConvertableDocumentFormat(file.format) || isConvertableEbookFormat(file.format)) &&
                        (isDocumentTargetFormat(targetFormat) || isEbookTargetFormat(targetFormat))) ||
                    (isConvertableVideoFormat(file.format) && isVideoTargetFormat(targetFormat)) ||
                    (isConvertableAudioFormat(file.format) && isAudioTargetFormat(targetFormat)) ||
                    (isConvertableStructuredFormat(file.format) && isStructuredTargetFormat(targetFormat))
                ) {
                    return {
                        ...file,
                        format: file.format,
                        targetFormat,
                        imageEdit: undefined,
                        pageEdits: undefined,
                        compression,
                        state: 'ready',
                        convertible: canConvertFileToFormat(file, targetFormat),
                    } as FileWithMetadata;
                }

                return file;
            }),
        };
    },
    target: $appState,
});

sample({
    source: $appState,
    clock: startConversion,
    fn: (state) =>
        ({
            ...state,
            files: state.files.map((file) => {
                if (file.state === 'idle') return file;

                return file.state === 'ready' ? { ...file, state: 'converting', progress: 0 } : file;
            }),
        }) satisfies AppState,
    target: $appState,
});

sample({
    source: $appState,
    clock: [cancelAllConversions, downloadsDeclined],
    fn: (state) => ({
        ...state,
        currentScreen: Screens.Configuration,
        mergeInputs: undefined,
        files: (state.mergeInputs ?? state.files).map((file) => {
            return {
                ...file,
                state: 'idle',
            } satisfies FileWithMetadata;
        }),
    }),
    target: $appState,
});

// Update file progress during conversion
sample({
    clock: updateFileProgress,
    source: $appState,
    fn: (state, { fileId, progress }) => {
        return {
            ...state,
            files: state.files.map((file) => {
                if (file.state !== 'converting' || file.id !== fileId) return file;

                if (progress.status === 'processing') {
                    return {
                        ...file,
                        state: 'converting',
                        progress: progress.progress,
                    } satisfies FileWithMetadata;
                }

                if (progress.status === 'completed') {
                    return {
                        ...file,
                        state: 'completed',
                        suggestedFileName: file.compression ? progress.suggestedFileName.replace(/(\.[^.]+)$/, ' compressed$1') : progress.suggestedFileName,
                        progress: progress.progress,
                        resultPath: progress.tempPath,
                        convertedSize: progress.fileSize,
                    } satisfies FileWithMetadata;
                }

                if (progress.status === 'failed') {
                    return {
                        ...file,
                        state: 'failed',
                        declined: progress.reason === 'download-declined',
                        message: progress.error ?? 'Conversion failed',
                    } satisfies FileWithMetadata;
                }

                return file;
            }),
        };
    },
    target: $appState,
});

const updateScreenDimensions = createEffect(async (screen: ScreenType) => {
    const { width, height } = getScreenDimensions(screen);
    await window.App.window.setSize(width, height);
});

sample({
    source: $appState,
    clock: [$appState.map((state) => state.currentScreen).updates, mounted],
    fn: (state) => state.currentScreen,
    target: updateScreenDimensions,
});

sample({
    clock: editImage,
    source: $appState,
    filter: ({ files, currentScreen }, { fileId }) =>
        currentScreen === Screens.Configuration && files.length === 1 && files[0].id === fileId && !!files[0].path && supportsImageSettings(files[0].format),
    fn: (_, { draft }) => draft,
    target: imageEditStarted,
});

sample({
    clock: editPdf,
    source: $appState,
    filter: ({ files, currentScreen }, { fileId }) =>
        currentScreen === Screens.Configuration && files.length === 1 && files[0].format === 'pdf' && files[0].id === fileId && !!files[0].path,
    fn: (_, { pages }) => pages,
    target: pageEditStarted,
});

sample({
    clock: [startConversion, mergePdf, imageEditStarted, pageEditStarted],
    target: convertFx,
});

sample({
    clock: cancelAllConversions,
    target: cancelAllConversionsFx,
});

if (typeof window !== 'undefined' && window.App?.conversion) {
    window.App.conversion.onBatchProgress((progress) => {
        if (progress.current) {
            updateFileProgress({
                fileId: progress.current.fileId,
                progress: progress.current,
            });
        }
    });
}

if (typeof window !== 'undefined' && window.App?.file?.onFileOpenedWith) {
    window.App.file.onFileOpenedWith(({ files }) => {
        const converted = files.map((file) => toFileWithMetadata(file)).filter((file): file is FileWithMetadata => Boolean(file));

        if (converted.length > 0) {
            filesOpenedWith(converted);
        }
    });
}

const $download = createStore<(EngineDownload & { fileId: string }) | null>(null)
    .on(updateFileProgress, (active, { fileId, progress }) => {
        if (progress.status === 'processing' && progress.download) return { ...progress.download, fileId };
        return active?.fileId === fileId ? null : active;
    })
    .reset(startConversion, cancelAllConversions, resetWizard, downloadsDeclined, convertFx.finally);

function allDeclined(files: FileWithMetadata[]) {
    return files.length > 0 && files.every((file) => file.state === 'failed' && file.declined);
}

sample({
    clock: $appState.updates,
    filter: (state) => state.currentScreen === Screens.Processing && allDeclined(state.files),
    fn: () => undefined,
    target: downloadsDeclined,
});

const $allFilesProcessed = createStore<boolean>(false).on([$appState.map((state) => state.files).updates], (_, files) => {
    if (files.length === 0 || allDeclined(files)) return false;

    return files.every((file) => file.state === 'completed' || file.state === 'failed');
});

sample({
    source: $appState,
    clock: $allFilesProcessed,
    filter: (state, isProcessed) => state.currentScreen === Screens.Processing && isProcessed,
    fn: (state) => {
        const failed = state.files.filter((f) => f.state === 'failed').length;

        const operation = state.files.some((file) => file.imageEdit) ? 'Image Edit' : state.files.every((file) => file.compression) ? 'Compression' : 'Conversion';
        const title = failed > 0 ? `${operation} Finished` : `${operation} Complete`;

        if (failed > 0) {
            toast.error(title, {});
        } else {
            toast.success(title, {});
        }
    },
});

const $outputs = $appState.map(({ files, mergeInputs }): OutputFile[] =>
    files
        .filter((file) => file.state === 'completed')
        .map((file) => ({
            fileId: file.id,
            tempPath: file.resultPath,
            suggestedFileName: file.suggestedFileName,
            sourcePath: file.originalPath ?? file.path ?? mergeInputs?.[0]?.originalPath ?? mergeInputs?.[0]?.path,
        })),
);

const saveFx = createEffect((request: SaveAllToFolderRequest) => window.App.file.saveAllToFolder(request));
// A previous batch may still be saving when the same inputs are converted again.
const currentSave = sample({
    clock: saveFx.done,
    source: $outputs,
    filter: (outputs, { params }) => {
        const paths = new Set(outputs.map((file) => file.tempPath));
        return params.files.every((file) => paths.has(file.tempPath));
    },
    fn: (_, { result }) => result,
});
const $savedPaths = createStore<Record<string, string>>({})
    .reset(startConversion, mergePdf, imageEditStarted, pageEditStarted, resetWizard, clearFiles, continued)
    .on(restored, (_, { paths }) => paths)
    .on(currentSave, (paths, result) => ({ ...paths, ...result.savedPaths }));

sample({
    clock: $allFilesProcessed,
    source: { state: $appState, files: $outputs },
    filter: ({ state, files }, done) => done && state.currentScreen === Screens.Processing && files.length > 0,
    fn: ({ files }) => ({ files, automatic: true }),
    target: saveFx,
});

sample({
    clock: saveAs,
    source: { files: $outputs, paths: $savedPaths, saving: saveFx.pending },
    filter: ({ saving }) => !saving,
    fn: ({ files, paths }) => {
        const unsaved = files.filter((file) => !paths[file.fileId]);
        return { files: unsaved.length ? unsaved : files, automatic: false };
    },
    target: saveFx,
});

// The actual result can be a ZIP even when the requested target was an image or PDF.
const $reusable = $outputs.map((files) => files.filter((file) => detectFormatAndCheckAcceptance(file.suggestedFileName)));
const $continueCount = $reusable.map((files) => files.length);
const reuseFx = createEffect(async ({ files }: { files: OutputFile[]; state: AppState }) => {
    const inputs = await window.App.file.reuseOutputs(files);
    return inputs.map((input) => {
        const file = toFileWithMetadata(input);
        if (!file) throw new Error('Unsupported result.');
        return file;
    });
});
sample({
    clock: continueRequested,
    source: { state: $appState, files: $reusable, saving: saveFx.pending, pending: reuseFx.pending },
    filter: ({ state, files, saving, pending }) => state.currentScreen === Screens.Complete && files.length > 0 && !saving && !pending,
    fn: ({ state, files }) => ({ state, files }),
    target: reuseFx,
});
sample({
    clock: reuseFx.done,
    source: { state: $appState, paths: $savedPaths },
    filter: ({ state }, { params }) => state === params.state,
    fn: (previous, { result }) => ({ previous, files: result }),
    target: continued,
});
reuseFx.fail.watch(() => toast.error('Could not reopen the results. Try Save As…'));

currentSave.watch(({ error }) => {
    if (error) toast.error(error);
});
saveFx.fail.watch(() => toast.error('Could not save files. Try Save As.'));

export const $$main = {
    $appState,
    $pdfExportOptions,
    pdfExportOptionsChanged,
    $audioOptions,
    audioOptionsChanged,
    $videoOptions,
    videoOptionsChanged,
    $imageOptions,
    imageOptionsChanged,
    $download,
    $allFilesProcessed,

    mounted,

    Screens,

    navigateTo,

    resetWizard,

    addFiles,
    filesOpenedWith,
    reorderPdfFiles,
    removeFile,
    clearFiles,

    updateFileTargetFormat,

    startConversion,
    editImage,
    editPdf,
    mergePdf,
    cancelAllConversions,
    updateFileProgress,
    $outputs,
    $continueCount,
    $continuing: reuseFx.pending,
    continueRequested,
    continued,
    $canReturn,
    returnToResults,
    $savedPaths,
    $saving: saveFx.pending,
    saveAs,

    updateScreenDimensions,
};

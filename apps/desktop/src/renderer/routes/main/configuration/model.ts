import { originalImage, type ImageDraft } from './image-edits';
import { combine, createEvent, createStore, sample } from 'effector';
import type { FileFormat } from '@moonvert/engine/types';
import { canCombinePdf } from '@moonvert/engine/pdf-settings';
import { $$main, type PdfInput } from '../model';
import { editPages, initialDraft, type PageDraft, type PageAction } from './page-edits';
import { limitBytes, type Compression } from './compression';
import type { FileGroup } from './helpers';
import { groupFilesByType } from './helpers';

type ConfigurationState = {
    steps: FileGroup[];
    currentStepIndex: number;
    selectedTargetFormats: Record<FileGroup, FileFormat | null>;
};

const initialize = createEvent();
const nextStep = createEvent();
const previousStep = createEvent();
const setTargetFormat = createEvent<{ group: FileGroup; format: FileFormat }>();
const reset = createEvent();

const compressionChanged = createEvent<{ group: FileGroup; compression: Compression | null }>();
const $compression = createStore<Partial<Record<FileGroup, Compression | null>>>({})
    .on(compressionChanged, (state, { group, compression }) => ({ ...state, [group]: compression }))
    .reset(initialize, reset);

const undoLimit = 20;
type EditorSession = { fileId: string; count: number; draft: PageDraft; history: PageDraft[] };
const editingChanged = createEvent<string | null>();
const pagesLoaded = createEvent<{ fileId: string; count: number }>();
const pageAction = createEvent<PageAction | { type: 'undo' }>();
// Keep the draft across processing, cancellation and Back. A different input starts a new session.
const inputChanged = $$main.$appState.map(({ files }) => (files.length === 1 ? files[0].id : null)).updates;
const $editingId = createStore<string | null>(null)
    .on(editingChanged, (_, id) => id)
    .reset(inputChanged);
const imageChanged = createEvent<ImageDraft>();
const undoImage = createEvent();
const redoImage = createEvent();
const $imageHistory = createStore<{ past: ImageDraft[]; future: ImageDraft[] }>({ past: [originalImage], future: [] })
    .reset(inputChanged)
    .on(imageChanged, ({ past }, draft) => ({ past: [...past.slice(-undoLimit), draft], future: [] }))
    .on(undoImage, ({ past, future }) => (past.length > 1 ? { past: past.slice(0, -1), future: [past[past.length - 1], ...future] } : undefined))
    .on(redoImage, ({ past, future }) => (future.length ? { past: [...past, future[0]], future: future.slice(1) } : undefined));
const $pageSession = createStore<EditorSession | null>(null)
    .reset(inputChanged)
    .on(pagesLoaded, (session, { fileId, count }) => {
        if (session?.fileId === fileId && session.count === count) return session;
        return { fileId, count, draft: initialDraft(count), history: [] };
    })
    .on(pageAction, (session, action) => {
        if (!session) return session;
        const { draft, history } = session;
        if (action.type === 'undo') return { ...session, draft: history.at(-1) ?? draft, history: history.slice(0, -1) };
        const next = editPages(draft, action);
        return { ...session, draft: next, history: next.pages === draft.pages ? history : [...history, draft].slice(-undoLimit) };
    });

type FileAction = 'individual' | 'combine';
const actionChanged = createEvent<FileAction>();
const $action = createStore<FileAction | null>(null)
    .on(actionChanged, (_, action) => action)
    .reset(reset, $$main.resetWizard, $$main.clearFiles, $$main.continued);
const $pdfActions = combine($$main.$appState, $action, ({ files }, action) => {
    if (!files.length || !files.every((file): file is PdfInput => !!file.path && canCombinePdf(file.format))) return null;
    const pdfCount = files.filter((file) => file.format === 'pdf').length;
    if (files.length === 1 && pdfCount) return null;
    const mixed = pdfCount > 0 && pdfCount < files.length;
    const pdfOnly = pdfCount === files.length;
    return {
        files,
        pdfOnly,
        combining: action ? action === 'combine' : mixed,
        individualLabel: mixed ? 'Convert separately' : 'Convert',
        combineLabel: pdfOnly ? 'Merge' : 'Create PDF',
    };
});

sample({
    clock: initialize,
    source: $pdfActions,
    filter: (actions) => !!actions?.combining,
    fn: (): FileAction => 'combine',
    target: actionChanged,
});

const $initialized = createStore(false)
    .reset(reset)
    .on(initialize, () => true);

const $configState = createStore<ConfigurationState>({
    steps: [],
    currentStepIndex: 0,
    selectedTargetFormats: {
        images: null,
        pdf: null,
        documents: null,
        geospatial: null,
        books: null,
        videos: null,
        audio: null,
        structured: null,
    },
}).reset(reset);

function resetOptionsOnFormatChange(group: FileGroup) {
    return sample({
        clock: [initialize, setTargetFormat],
        source: $configState,
        filter: (state, selection) => !selection || (selection.group === group && selection.format !== state.selectedTargetFormats[group]),
        fn: () => null,
    });
}

sample({ clock: initialize, fn: () => null, target: $$main.pdfExportOptionsChanged });
sample({ clock: resetOptionsOnFormatChange('images'), target: $$main.imageOptionsChanged });
sample({ clock: resetOptionsOnFormatChange('audio'), target: $$main.audioOptionsChanged });
sample({ clock: resetOptionsOnFormatChange('videos'), target: $$main.videoOptionsChanged });

const $groupedFiles = $$main.$appState.map((state) => groupFilesByType(state.files));

const $canProceedToNextStep = combine($configState, $groupedFiles, $compression, (configState, groupedFiles, compression) => {
    const currentGroup = configState.steps[configState.currentStepIndex];
    if (!currentGroup) {
        return false;
    }
    const currentFiles = groupedFiles[currentGroup];
    if (currentFiles.length === 0) {
        return false;
    }
    const limit = compression[currentGroup];
    if (limit) return 'quality' in limit || limitBytes(limit) !== null;
    const targetFormat = configState.selectedTargetFormats[currentGroup];
    if (!targetFormat) {
        return false;
    }

    if (currentFiles.some((f) => f.state === 'ready' && f.convertible === false)) {
        return false;
    }

    return true;
});

sample({
    clock: initialize,
    source: $groupedFiles,
    fn: (grouped): ConfigurationState => {
        const steps = (Object.entries(grouped) as [FileGroup, unknown[]][]).filter(([_, files]) => files.length > 0).map(([group]) => group);

        return {
            steps,
            currentStepIndex: 0,
            selectedTargetFormats: {
                images: null,
                pdf: null,
                documents: null,
                geospatial: null,
                books: null,
                videos: null,
                audio: null,
                structured: null,
            },
        };
    },
    target: $configState,
});

sample({
    clock: initialize,
    source: $groupedFiles,
    filter: ({ documents }) => documents.length > 0 && documents.every((file) => file.format === 'pptx' || file.format === 'xlsx'),
    fn: (): { group: FileGroup; format: FileFormat } => ({ group: 'documents', format: 'pdf' }),
    target: setTargetFormat,
});

sample({
    clock: initialize,
    source: $groupedFiles,
    filter: (groups) => groups.pdf.length > 0,
    fn: (): { group: FileGroup; format: FileFormat } => ({ group: 'pdf', format: 'png' }),
    target: setTargetFormat,
});

sample({
    clock: nextStep,
    source: $configState,
    fn: (state) => {
        const isOnSummary = state.currentStepIndex === state.steps.length;

        if (isOnSummary) {
            return state;
        }

        return {
            ...state,
            currentStepIndex: state.currentStepIndex + 1,
        };
    },
    target: $configState,
});

sample({
    clock: previousStep,
    source: $configState,
    fn: (state) => {
        if (state.currentStepIndex === 0) {
            return state;
        }

        return {
            ...state,
            currentStepIndex: state.currentStepIndex - 1,
        };
    },
    target: $configState,
});

sample({
    clock: setTargetFormat,
    source: $configState,
    fn: (state, { group, format }) => ({
        ...state,
        selectedTargetFormats: {
            ...state.selectedTargetFormats,
            [group]: format,
        },
    }),
    target: $configState,
});

sample({
    clock: [setTargetFormat, compressionChanged],
    source: { grouped: $groupedFiles, config: $configState },
    fn: ({ grouped, config }, selection) => {
        const { group } = selection;
        const compression = 'compression' in selection ? selection.compression : null;
        const format = 'format' in selection ? selection.format : config.selectedTargetFormats[group];
        return grouped[group].map((file) => ({
            fileId: file.id,
            targetFormat: compression ? file.format : format,
            compression: compression ?? undefined,
        }));
    },
    target: $$main.updateFileTargetFormat,
});

// When a file is removed, check if we need to re-initialize steps
sample({
    clock: $$main.removeFile,
    source: combine($configState, $groupedFiles),
    filter: ([_, grouped]) => {
        // Re-initialize if any group becomes empty
        const steps = (Object.entries(grouped) as [FileGroup, unknown[]][]).filter(([_, files]) => files.length > 0).map(([group]) => group);
        return steps.length > 0;
    },
    fn: ([configState, grouped]) => {
        const newSteps = (Object.entries(grouped) as [FileGroup, unknown[]][]).filter(([_, files]) => files.length > 0).map(([group]) => group);

        // Keep the same group if it still has files, otherwise go to first step
        const currentGroup = configState.steps[configState.currentStepIndex];
        const currentGroupStillExists = newSteps.includes(currentGroup);

        return {
            steps: newSteps,
            currentStepIndex: currentGroupStillExists ? newSteps.indexOf(currentGroup) : 0,
            selectedTargetFormats: configState.selectedTargetFormats,
        };
    },
    target: $configState,
});

// If all files are removed, navigate back to home
sample({
    clock: $$main.removeFile,
    source: $groupedFiles,
    filter: (grouped) => {
        const hasAnyFiles = Object.values(grouped).some((files) => files.length > 0);
        return !hasAnyFiles;
    },
    fn: () => $$main.Screens.Home,
    target: $$main.navigateTo,
});

sample({
    clock: $$main.navigateTo,
    filter: (screen) => screen !== $$main.Screens.Configuration,
    target: reset,
});

export const $$configuration = {
    $editingId,
    $imageHistory,
    imageChanged,
    undoImage,
    redoImage,
    editingChanged,
    $pageSession,
    pagesLoaded,
    pageAction,
    $compression,
    compressionChanged,
    $pdfActions,
    actionChanged,
    $configState,
    $groupedFiles,

    initialize,
    reset,
    $initialized,

    nextStep,
    previousStep,
    setTargetFormat,

    $canProceedToNextStep,
};

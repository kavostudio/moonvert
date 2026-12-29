import { lazy, Suspense, useEffect, useState } from 'react';
import { RotateCw, Trash2, Undo2 } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from 'renderer/components/ui/dialog';
import { useUnit } from 'effector-react';
import { Button } from 'renderer/components/ui/button';
import { $$configuration } from './model';
import { createPreviews, Thumbnail } from './pdf-thumbnail';
import { initialDraft, outputPages } from './page-edits';

const PdfPageGrid = lazy(() => import('./pdf-page-grid'));

export function usePdfEditor(file?: { id: string; path?: string }) {
    const session = useUnit($$configuration.$pageSession);
    const fileId = file?.id;
    const path = file?.path;
    const [resources, setResources] = useState<{ fileId: string; previews: ReturnType<typeof createPreviews> | null }>();
    useEffect(() => {
        if (!path || !fileId) {
            if (resources?.previews === null) setResources(undefined);
            return;
        }
        if (resources?.fileId === fileId) return;
        let active = true;
        window.App.file
            .previewPage({ path, index: 0 })
            .catch(() => null)
            .then((result) => {
                if (!active) return;
                if (result) $$configuration.pagesLoaded({ fileId, count: result.pages });
                setResources({ fileId, previews: result ? createPreviews(path, result.jpeg) : null });
            });
        return () => {
            active = false;
        };
    }, [path, fileId, resources]);
    const current = resources && resources.fileId === fileId ? resources.previews : undefined;
    const draft = session && session.fileId === fileId ? session.draft : initialDraft(0);
    const { pages, selected } = draft;
    const parts = 1 + pages.filter((page) => page.splitBefore).length;
    const extract = selected.length > 0;
    const changed = session && (pages.length !== session.count || pages.some((page, i) => page.index !== i || page.rotation !== 0 || page.splitBefore));
    return {
        pages,
        selected,
        parts,
        dispatch: $$configuration.pageAction,
        canUndo: !!session?.history.length,
        current,
        error: current === null,
        output: current && (extract || changed) ? outputPages(draft) : null,
        label: extract ? 'Extract PDF' : parts > 1 ? 'Split PDF' : 'Save PDF',
    };
}

type Editor = ReturnType<typeof usePdfEditor>;

export function PageTools({ editor }: { editor: Editor }) {
    const { pages, selected, parts, dispatch } = editor;
    return (
        <div className="no-drag mt-[24px] flex h-8 items-center gap-3 text-sm text-white">
            {selected.length ? (
                <>
                    <span>{selected.length} selected</span>
                    <Button tabIndex={0} variant="terciary" type="button" className="h-8 px-3 text-sm text-white" onClick={() => dispatch({ type: 'rotate' })}>
                        <RotateCw size={14} />
                        Rotate
                    </Button>
                    <Button
                        tabIndex={0}
                        variant="terciary"
                        type="button"
                        disabled={selected.length === pages.length}
                        className="h-8 px-3 text-sm text-white"
                        onClick={() => dispatch({ type: 'remove' })}
                    >
                        <Trash2 size={14} />
                        Remove
                    </Button>
                </>
            ) : (
                <span className="text-white/75">{parts > 1 ? `${parts} PDFs · Saved as a ZIP` : 'Reorder, rotate, extract or split pages.'}</span>
            )}
        </div>
    );
}

export function PdfEditor({ editor, name }: { editor: Editor; name: string }) {
    const { pages, selected, current, dispatch, canUndo, error } = editor;
    const [preview, setPreview] = useState<number>();
    const page = pages.find((p) => p.index === preview);
    if (!current)
        return (
            <p className="text-muted flex flex-1 items-center justify-center">{error ? 'Unable to preview this PDF. Check that it opens without a password.' : 'Loading pages…'}</p>
        );

    return (
        <div className="no-drag text-popover flex min-h-0 flex-1 flex-col gap-3 px-5">
            <div className="flex items-center gap-3 text-sm">
                <strong className="truncate text-base">{name}</strong>
                <span className="text-muted shrink-0">
                    {pages.length} {pages.length === 1 ? 'page' : 'pages'}
                </span>
                <button type="button" className="ml-auto flex cursor-pointer items-center gap-1 disabled:opacity-40" disabled={!canUndo} onClick={() => dispatch({ type: 'undo' })}>
                    <Undo2 size={14} />
                    Undo
                </button>
                <button type="button" className="shrink-0 cursor-pointer" onClick={() => dispatch({ type: selected.length ? 'clear' : 'all' })}>
                    {selected.length ? 'Deselect' : 'Select all'}
                </button>
            </div>
            <Suspense fallback={<p className="text-muted text-center">Loading pages…</p>}>
                <PdfPageGrid pages={pages} selected={selected} current={current} onPreview={setPreview} />
            </Suspense>
            <Dialog
                open={!!page}
                onOpenChange={(open) => {
                    if (!open) setPreview(undefined);
                }}
            >
                {page && (
                    <DialogContent
                        aria-describedby={undefined}
                        onKeyDown={(e) => {
                            if (e.code === 'Space') {
                                e.preventDefault();
                                setPreview(undefined);
                            }
                        }}
                    >
                        <DialogTitle>Page {page.index + 1}</DialogTitle>
                        <Thumbnail document={current} index={page.index} rotation={page.rotation} large />
                    </DialogContent>
                )}
            </Dialog>
        </div>
    );
}

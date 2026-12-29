import { useEffect, useRef, useState } from 'react';
import { RotateCw, Scissors, Trash2, Undo2 } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from 'renderer/components/ui/dialog';
import { cn } from 'renderer/lib/utils';
import { useUnit } from 'effector-react';
import { Button } from 'renderer/components/ui/button';
import { $$configuration } from './model';
import { createPreviews, Thumbnail } from './pdf-thumbnail';
import { initialDraft, outputPages } from './page-edits';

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
    const [target, setTarget] = useState<number>();
    const drag = useRef<number | null>(null);
    const chosen = new Set(selected);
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
            <div className="grid min-h-0 grid-cols-4 gap-y-4 overflow-y-auto px-3 py-2">
                {pages.map(({ index, rotation, splitBefore }, position) => (
                    <div key={index} className="relative flex justify-center">
                        <button
                            type="button"
                            aria-label={`Page ${index + 1}`}
                            aria-pressed={chosen.has(index)}
                            draggable
                            title="Space to preview · Option + arrows to move"
                            className={cn(
                                target === index && 'ring-primary bg-primary/10 ring-2',
                                'aria-pressed:bg-primary/15 aria-pressed:ring-primary flex cursor-grab flex-col items-center gap-1 rounded-md p-1 text-sm hover:bg-white/5 active:cursor-grabbing aria-pressed:ring-2',
                            )}
                            onClick={(e) => dispatch({ type: 'select', index, range: e.shiftKey })}
                            onKeyDown={(e) => {
                                if (e.code === 'Space') {
                                    e.preventDefault();
                                    setPreview(index);
                                }
                                if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                                    e.preventDefault();
                                    dispatch({ type: 'move', index, to: position + (e.key === 'ArrowLeft' ? -1 : 1) });
                                }
                            }}
                            onDragStart={(e) => {
                                drag.current = index;
                                e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragEnd={() => {
                                setTarget(undefined);
                                drag.current = null;
                            }}
                            onDragOver={(e) => {
                                e.preventDefault();
                                if (drag.current !== null) setTarget(index);
                            }}
                            onDragLeave={() => setTarget(undefined)}
                            onDrop={(e) => {
                                e.preventDefault();
                                if (drag.current !== null) dispatch({ type: 'move', index: drag.current, to: position });
                                setTarget(undefined);
                                drag.current = null;
                            }}
                        >
                            <Thumbnail document={current} index={index} rotation={rotation} />
                            {index + 1}
                        </button>
                        {position > 0 && (
                            <button
                                type="button"
                                aria-label={`Split before page ${index + 1}`}
                                aria-pressed={splitBefore}
                                className="text-primary absolute top-0 left-0 flex h-32 w-8 -translate-x-1/2 cursor-pointer flex-col items-center gap-1 opacity-0 hover:opacity-100 focus-visible:opacity-100 aria-pressed:opacity-100 motion-safe:transition-opacity"
                                onClick={() => dispatch({ type: 'split', index })}
                            >
                                <span className="flex-1 border-l border-dashed border-current" />
                                <Scissors size={15} />
                                <span className="flex-1 border-l border-dashed border-current" />
                            </button>
                        )}
                    </div>
                ))}
            </div>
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

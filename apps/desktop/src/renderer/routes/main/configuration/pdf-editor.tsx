import { useEffect, useRef, useState } from 'react';
import { RotateCw, Scissors, Trash2, Undo2 } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from 'renderer/components/ui/dialog';
import { cn } from 'renderer/lib/utils';
import { editPages, initialDraft, outputPages, type PageDraft, type PageAction } from './page-edits';

type DocumentDraft = { path: string; previews: Map<number, string>; count: number; draft: PageDraft; history: PageDraft[] };

export function usePdfEditor(path: string | undefined) {
    const [document, setDocument] = useState<DocumentDraft>();
    const [error, setError] = useState(false);
    useEffect(() => {
        if (!path || document?.path === path) return;
        let active = true;
        setError(false);
        window.App.file.previewPage({ path, index: 0 }).then(
            (result) => {
                if (!active) return;
                if (!result) {
                    setError(true);
                    return;
                }
                setDocument({ path, previews: new Map([[0, result.jpeg]]), count: result.pages, draft: initialDraft(result.pages), history: [] });
            },
            () => {
                if (active) setError(true);
            },
        );
        return () => {
            active = false;
        };
    }, [path, document?.path]);
    const current = document?.path === path ? document : undefined;
    const { pages, selected } = current?.draft ?? initialDraft(0);
    const parts = 1 + pages.filter((p) => p.splitBefore).length;
    const extract = selected.length > 0;

    function dispatch(action: PageAction | { type: 'undo' }) {
        setDocument((prev) => {
            if (!prev) return prev;
            const { history, draft } = prev;
            if (action.type === 'undo') return { ...prev, draft: history.at(-1) ?? draft, history: history.slice(0, -1) };
            const next = editPages(draft, action);
            return { ...prev, draft: next, history: next.pages === draft.pages ? history : [...history.slice(-19), draft] };
        });
    }
    const canUndo = !!current?.history.length;
    const changed = current && (pages.length !== current.count || pages.some((page, i) => page.index !== i || page.rotation !== 0 || page.splitBefore));
    return {
        pages,
        selected,
        parts,
        dispatch,
        canUndo,
        current,
        error,
        output: current && (extract || changed) ? outputPages(current.draft) : null,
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
                    <button type="button" className="bg-terciary flex cursor-pointer items-center gap-2 rounded-md px-3 py-2" onClick={() => dispatch({ type: 'rotate' })}>
                        <RotateCw size={14} />
                        Rotate
                    </button>
                    <button
                        type="button"
                        disabled={selected.length === pages.length}
                        className="bg-terciary flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 disabled:opacity-40"
                        onClick={() => dispatch({ type: 'remove' })}
                    >
                        <Trash2 size={14} />
                        Remove
                    </button>
                </>
            ) : (
                <span className="text-white/75">{parts > 1 ? `${parts} PDFs · Saved as a ZIP` : 'Reorder, rotate, extract or split pages.'}</span>
            )}
        </div>
    );
}

// Each preview launches the native helper. Queue visible thumbnails instead of spawning one process per page.
let queue = Promise.resolve();
function Thumbnail({ document, index, rotation, large = false }: { document: DocumentDraft; index: number; rotation: number; large?: boolean }) {
    const { path, previews } = document;
    const ref = useRef<HTMLSpanElement>(null);
    const [src, setImage] = useState<string | null | undefined>(() => previews.get(index));
    useEffect(() => {
        if (!ref.current) return;
        let visible = false;
        let release: ReturnType<typeof setTimeout>;
        const observer = new IntersectionObserver(
            ([entry]) => {
                visible = entry.isIntersecting;
                clearTimeout(release);
                if (!visible) {
                    // Moving a keyed tile can briefly interrupt its intersection with the grid.
                    release = setTimeout(() => setImage(undefined), 500);
                    return;
                }
                const cached = previews.get(index);
                if (cached) {
                    setImage(cached);
                    return;
                }
                queue = queue.then(async () => {
                    if (!visible) return;
                    const jpeg = previews.get(index) ?? (await window.App.file.previewPage({ path, index }).catch(() => null))?.jpeg;
                    if (!visible) return;
                    if (jpeg) {
                        previews.set(index, jpeg);
                        // Bound retained previews when scrolling through long documents.
                        if (previews.size > 32) previews.delete(previews.keys().next().value ?? index);
                    }
                    setImage(jpeg ?? null);
                });
            },
            { rootMargin: '180px' },
        );
        observer.observe(ref.current);
        return () => {
            visible = false;
            clearTimeout(release);
            observer.disconnect();
        };
    }, [path, previews, index]);
    return (
        <span ref={ref} className={cn('flex items-center justify-center', large ? 'h-[70vh] w-full' : 'h-32 w-26')}>
            {src ? (
                <img
                    draggable={false}
                    alt={`Page ${index + 1}`}
                    src={`data:image/jpeg;base64,${src}`}
                    className={cn('rounded-sm object-contain shadow-md motion-safe:transition-transform', rotation % 180 ? 'max-h-[76%] max-w-full' : 'max-h-full max-w-full')}
                    style={{ transform: `rotate(${rotation}deg)` }}
                />
            ) : (
                <span className="text-muted text-sm">{src === null ? 'Unavailable' : '…'}</span>
            )}
        </span>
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

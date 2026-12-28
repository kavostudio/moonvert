import { canCombinePdf } from '@moonvert/engine/pdf-settings';
import { useUnit } from 'effector-react';
import { ChevronLeft, ChevronRight, FileImage, FileText, GripVertical, Plus, X } from 'lucide-react';
import { Reorder, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { cn } from 'renderer/lib/utils';
import type { IPCResponse } from 'shared/ipc/ipc-config';
import { toFileWithMetadata } from '../file-utils';
import { $$main, type PdfInput } from '../model';
import { $$configuration } from './model';

function PagePreview({ file }: { file: PdfInput }) {
    const [index, setIndex] = useState(0);
    const [page, setPage] = useState<{ index: number; preview: IPCResponse<'file:preview-page'>; pages: number }>();
    const loading = page?.index !== index;
    const preview = page?.preview;
    const pages = page?.pages ?? 1;
    useEffect(() => {
        let active = true;
        function display(preview: IPCResponse<'file:preview-page'>) {
            if (active) setPage((previous) => ({ index, preview, pages: preview?.pages ?? previous?.pages ?? 1 }));
        }
        window.App.file.previewPage({ path: file.path, index }).then(display, () => display(null));
        return () => {
            active = false;
        };
    }, [file.path, index]);
    return (
        <div className="bg-secondary-foreground border-border-muted flex min-h-0 min-w-0 flex-col items-center gap-3 rounded-xl border p-4">
            <div className="flex min-h-0 w-full flex-1 items-center justify-center">
                {preview ? (
                    <img
                        aria-busy={loading}
                        className={cn(
                            'max-h-full max-w-full rounded-sm object-contain shadow-md motion-safe:transition-opacity motion-safe:duration-150 motion-safe:starting:opacity-0',
                            loading && 'opacity-60',
                        )}
                        alt={file.name}
                        src={'data:image/jpeg;base64,' + preview.jpeg}
                    />
                ) : (
                    <span className="text-muted text-sm">{preview === null ? 'Preview unavailable' : 'Loading…'}</span>
                )}
            </div>
            <div className="text-muted flex h-7 max-w-full items-center gap-3 text-sm tabular-nums">
                {pages > 1 ? (
                    <>
                        <button
                            type="button"
                            aria-label="Previous page"
                            disabled={index === 0}
                            className="enabled:hover:bg-primary/15 cursor-pointer rounded-lg p-2 disabled:cursor-default disabled:opacity-30"
                            onClick={() => setIndex(index - 1)}
                        >
                            <ChevronLeft className="size-4" />
                        </button>
                        <span className="min-w-20 text-center">
                            {index + 1} of {pages}
                        </span>
                        <button
                            type="button"
                            aria-label="Next page"
                            disabled={index + 1 === pages}
                            className="enabled:hover:bg-primary/15 cursor-pointer rounded-lg p-2 disabled:cursor-default disabled:opacity-30"
                            onClick={() => setIndex(index + 1)}
                        >
                            <ChevronRight className="size-4" />
                        </button>
                    </>
                ) : (
                    <span className="truncate">{file.name}</span>
                )}
            </div>
        </div>
    );
}

export function PdfWorkspace({ files }: { files: PdfInput[] }) {
    const reducedMotion = useReducedMotion();
    const [selection, select] = useState(files[0].id);
    const selected = files.find((file) => file.id === selection) ?? files[0];
    const { reorder, remove, add, initialize, changeAction } = useUnit({
        reorder: $$main.reorderPdfFiles,
        remove: $$main.removeFile,
        add: $$main.addFiles,
        initialize: $$configuration.initialize,
        changeAction: $$configuration.actionChanged,
    });
    async function addFiles() {
        const result = await window.App.file.selectFiles('pdf');
        const inputs = result.files
            .map(toFileWithMetadata)
            .filter((file) => file !== null)
            .filter((file) => canCombinePdf(file.format));
        if (!inputs.length) return;
        add(inputs);
        initialize();
        changeAction('combine');
    }
    function move(index: number, to: number) {
        if (to < 0 || to >= files.length) return;
        const next = files.slice();
        next.splice(to, 0, ...next.splice(index, 1));
        reorder(next);
    }
    return (
        <div className="no-drag text-popover grid min-h-0 flex-1 grid-cols-[1fr_44%] grid-rows-1 gap-5 px-5 pb-5">
            <div className="flex min-w-0 flex-col gap-3">
                <div className="flex h-8 items-center justify-between">
                    <h2 className="text-lg font-bold">File order</h2>
                    <button
                        type="button"
                        className="bg-secondary hover:bg-primary/25 flex h-8 cursor-pointer items-center gap-1 rounded-lg px-3 text-sm font-medium"
                        onClick={addFiles}
                    >
                        <Plus className="size-4" />
                        Add files
                    </button>
                </div>
                <Reorder.Group axis="y" values={files} onReorder={reorder} layoutScroll className="min-h-0 flex-1 overflow-y-auto">
                    {files.map((file, index) => (
                        <Reorder.Item
                            key={file.id}
                            value={file}
                            dragListener={files.length > 1}
                            layout="position"
                            whileDrag={{ scale: reducedMotion ? 1 : 1.02 }}
                            dragMomentum={false}
                            transition={{ duration: reducedMotion ? 0 : 0.16, ease: [0.2, 0.8, 0.2, 1] }}
                            className={cn(
                                'relative flex h-14 items-center gap-2 rounded-xl px-2 text-base active:cursor-grabbing',
                                selected.id === file.id ? 'bg-secondary ring-primary/40 ring-1 ring-inset' : 'bg-background hover:bg-secondary',
                            )}
                            style={{ cursor: files.length > 1 ? 'grab' : 'default' }}
                            onPointerDown={() => select(file.id)}
                            onKeyDown={(event) => {
                                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                                event.preventDefault();
                                select(file.id);
                                move(index, index + (event.key === 'ArrowUp' ? -1 : 1));
                            }}
                        >
                            <GripVertical className={cn('text-muted size-4 shrink-0', files.length === 1 && 'invisible')} />
                            <span className="text-muted w-5 shrink-0 text-center text-sm tabular-nums">{index + 1}</span>
                            {file.format === 'pdf' ? <FileText className="size-5 shrink-0 text-rose-400" /> : <FileImage className="size-5 shrink-0 text-sky-400" />}
                            <button
                                type="button"
                                className="cursor-inherit flex-1 truncate text-left"
                                title={file.name}
                                aria-pressed={selected.id === file.id}
                                onClick={() => select(file.id)}
                            >
                                {file.name}
                            </button>
                            <button
                                type="button"
                                className="text-muted hover:text-popover hover:bg-primary/15 cursor-pointer rounded-lg p-2"
                                aria-label={'Remove ' + file.name}
                                onPointerDown={(event) => event.stopPropagation()}
                                onClick={() => remove(file.id)}
                            >
                                <X className="size-4" />
                            </button>
                        </Reorder.Item>
                    ))}
                </Reorder.Group>
                {files.length > 1 && <p className="text-muted border-border border-t pt-3 text-sm">Drag files or use ↑ and ↓ to reorder.</p>}
            </div>
            <PagePreview key={selected.id} file={selected} />
        </div>
    );
}

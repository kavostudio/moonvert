import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { OctagonX, X } from 'lucide-react';
import { cn } from 'renderer/lib/utils';
import { FileGroup, getGroupDisplayName } from 'renderer/routes/main/configuration/helpers';
import type { FileWithMetadata } from 'renderer/routes/main/model';
import type { FileFormat } from '@moonvert/engine/types';

type FileListTableProps = {
    files: FileWithMetadata[];
    onSort?: (column: string) => void;
    targetFormat?: FileFormat | null;
    onRemoveFile: (fileId: string) => void;
    group: FileGroup;
};

export function FileListTable({ files, targetFormat, onRemoveFile, group }: FileListTableProps) {
    const reducedMotion = useReducedMotion();
    const anyWarning = files.some((f) => f.state === 'ready' && f.convertible === false);

    return (
        <div className="flex min-h-0 w-full flex-1 flex-col gap-3">
            <div className="flex items-center justify-between gap-1.5 px-5 py-0">
                <div className="flex h-8 items-center gap-2">
                    <p className="text-popover text-lg leading-none font-bold">{getGroupDisplayName(group)}</p>
                    <p className="text-muted text-sm leading-none">
                        {files.length} {files.length === 1 ? 'file' : 'files'}
                    </p>
                </div>
                {anyWarning && targetFormat && (
                    <div className="text-popover-destructive flex items-center gap-1.5">
                        <OctagonX className="size-3.5" />
                        <p className="text-sm leading-none">Selected format is not supported for some files</p>
                    </div>
                )}
            </div>

            <div className="border-border-muted flex h-7 items-center gap-1 border-b px-5 py-1.25">
                <div className="flex flex-1 items-center gap-0.5">
                    <p className="text-muted text-sm">Name</p>
                </div>
                <div className="flex h-full w-20 shrink-0 items-center">
                    <p className="text-muted text-sm">Format</p>
                </div>
                <div className="flex h-full w-20 shrink-0 items-center">
                    <p className="text-muted text-sm">Size</p>
                </div>
                <div className="flex h-full w-8 shrink-0 items-center" />
            </div>

            <div className="relative min-h-0 flex-1 overflow-hidden">
                <div className="no-drag relative flex h-full w-full flex-col overflow-y-auto">
                    <AnimatePresence initial={false} mode="popLayout">
                        {files.map((file) => {
                            const hasWarning = Boolean(targetFormat && file.state === 'ready' && file.convertible === false);

                            return (
                                <motion.div
                                    className={cn(`flex min-h-11 items-center gap-1 px-5`, {
                                        'bg-destructive': hasWarning,
                                    })}
                                    exit={{ opacity: 0 }}
                                    key={file.id}
                                    layout={reducedMotion ? false : 'position'}
                                    transition={{ duration: 0.1, layout: { duration: 0.16, ease: [0.2, 0.8, 0.2, 1] } }}
                                >
                                    <div className="flex min-h-0 min-w-0 flex-1 items-center gap-1.5">
                                        <p className="text-popover flex-1 overflow-hidden text-base overflow-ellipsis whitespace-nowrap">{file.name}</p>
                                    </div>
                                    <p className="text-muted w-20 shrink-0 overflow-hidden text-sm overflow-ellipsis whitespace-nowrap uppercase">{file.format}</p>
                                    <p className="text-muted w-20 shrink-0 overflow-hidden text-base overflow-ellipsis whitespace-nowrap">{formatFileSize(file.size)}</p>

                                    <button
                                        className={cn(
                                            'hover:bg-secondary flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg',
                                            hasWarning ? 'bg-popover-destructive text-popover-foreground rounded-md' : 'text-muted',
                                        )}
                                        onClick={() => onRemoveFile(file.id)}
                                        type="button"
                                        aria-label={'Remove ' + file.name}
                                    >
                                        <X className={cn('size-4')} />
                                    </button>
                                </motion.div>
                            );
                        })}
                    </AnimatePresence>
                </div>
            </div>
        </div>
    );
}

function formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / k ** i).toFixed(1)} ${sizes[i]}`;
}

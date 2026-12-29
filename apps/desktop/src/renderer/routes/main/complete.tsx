import { isConvertableAudioFormat, isConvertableImageFormat, isConvertableVideoFormat } from '@moonvert/engine/formats';
import { useState } from 'react';
import { useUnit } from 'effector-react';
import { FolderCheck, ArrowLeft, ArrowRight, Plus } from 'lucide-react';
import { formatBytes } from './file-utils';
import { $$main, type FailedFile } from './model';
import { ScreenWrapper } from 'renderer/components/screen-wrapper';
import { DecorativeBackground } from 'renderer/components/decorative-background';
import { Button } from 'renderer/components/ui/button';
import { ConversionErrorsDialog } from 'renderer/components/conversion-errors-dialog';
import { toast } from 'sonner';

function describeMediaSizes(original: number, converted: number) {
    // Match the decimal KB limit used for uploads.
    const sizes = `${formatBytes(original)} → ${formatBytes(converted)}`;
    if (original === converted) return `${sizes} · Unchanged`;
    const percent = Math.floor((Math.abs(converted - original) * 100) / original);
    return `${sizes} · ${percent || '<1'}% ${converted < original ? 'smaller' : 'larger'}`;
}

export function CompleteScreen() {
    const { files } = useUnit($$main.$appState);
    const [errorDialogOpen, setErrorDialogOpen] = useState(false);

    const completedFiles = files.filter((f) => f.state === 'completed');
    const failedFiles = files.filter((f): f is FailedFile => f.state === 'failed');
    const totalProcessed = completedFiles.length + failedFiles.length;

    const totalSizeBytes = completedFiles.reduce((sum, file) => sum + file.convertedSize, 0);
    const originalSize = completedFiles.reduce((sum, file) => sum + file.size, 0);
    const edited = completedFiles.find((file) => file.pageEdits || file.imageEdit);
    const compareSizes =
        !edited &&
        originalSize > 0 &&
        completedFiles.every(
            (file) =>
                (file.format === 'pdf' && file.targetFormat === 'pdf') ||
                isConvertableImageFormat(file.format) ||
                isConvertableVideoFormat(file.format) ||
                isConvertableAudioFormat(file.format),
        );

    const { outputs, paths, saving, saveAs, count, continuing } = useUnit({
        outputs: $$main.$outputs,
        count: $$main.$continueCount,
        continuing: $$main.$continuing,
        paths: $$main.$savedPaths,
        saving: $$main.$saving,
        saveAs: $$main.saveAs,
    });
    const saved = outputs.flatMap((file) => (paths[file.fileId] ? [paths[file.fileId]] : []));
    const folders = Array.from(new Set(saved.map((path) => path.slice(0, path.lastIndexOf('/')) || '/')));
    const partial = saved.length > 0 && saved.length < outputs.length;
    const location = folders.length === 1 ? folders[0] : `${folders.length} folders`;
    const savedLabel = partial ? `Saved ${saved.length} of ${outputs.length} files to ${location}` : `Saved to ${location}`;
    const handleCopy = async () => {
        const result = await window.App.file.copyToClipboard(outputs);
        if (result.success) toast.success('Copied to clipboard');
        else toast.error(result.error ?? 'Could not copy files');
    };

    const handleNewConversion = () => {
        $$main.resetWizard();
    };

    const handleBack = () => {
        $$main.navigateTo($$main.Screens.Configuration);
    };

    return (
        <ScreenWrapper
            headerChildren={
                <>
                    <Button onClick={handleBack} variant="icon" size="icon">
                        <ArrowLeft className="size-4 stroke-[2.8px]" />
                    </Button>
                    <Button onClick={handleNewConversion} variant="icon" size="icon">
                        <Plus className="size-4 stroke-[2.8px]" />
                    </Button>
                </>
            }
        >
            <div className="gradient-bg relative flex h-full w-full flex-col items-center justify-center">
                <div className="absolute top-0 left-0 size-full">
                    <DecorativeBackground topCloudOffset={-25} />
                </div>

                <div className="relative z-10 flex flex-col items-center justify-center">
                    <div className="mb-2">
                        <FolderCheck className="text-popover-foreground size-20" strokeWidth={1.5} />
                    </div>

                    <h2 className="text-popover-foreground mb-0.5 max-w-[85vw] truncate text-lg font-medium">
                        {edited?.suggestedFileName ?? (files.every((file) => file.compression) ? 'Compression results' : 'Converted files')}
                    </h2>
                    <p className="text-muted-foreground-softer mb-2 text-base">{compareSizes ? describeMediaSizes(originalSize, totalSizeBytes) : formatBytes(totalSizeBytes)}</p>

                    {completedFiles.length > 0 && (
                        <>
                            <p aria-live="polite" className="text-muted-foreground-softer mb-4 max-w-[80vw] truncate text-sm" title={folders.join('\n')}>
                                {saving ? 'Saving…' : saved.length > 0 ? savedLabel : null}
                            </p>
                            <div className="flex items-center gap-3">
                                <Button onClick={handleCopy} variant="secondary">
                                    Copy
                                </Button>
                                <Button disabled={saving || continuing} onClick={() => saveAs()} variant={saved.length && !partial ? 'secondary' : 'default'}>
                                    {partial ? 'Save Remaining…' : 'Save As…'}
                                </Button>
                                {saved.length > 0 && (
                                    <Button onClick={() => window.App.file.reveal(saved)} variant={partial ? 'secondary' : 'default'}>
                                        Show in Finder
                                    </Button>
                                )}
                                {count > 0 && (
                                    <Button
                                        tabIndex={0}
                                        disabled={saving || continuing}
                                        variant="secondary"
                                        onClick={() => $$main.continueRequested()}
                                        title="Use these results as input for another operation"
                                    >
                                        {continuing ? 'Preparing…' : count === files.length ? 'Continue' : `Continue with ${count} of ${files.length}`}
                                        <ArrowRight className="size-4" />
                                    </Button>
                                )}
                            </div>
                        </>
                    )}

                    {failedFiles.length > 0 && (
                        <div className="mt-3 flex items-center gap-1">
                            <p className="text-popover-destructive text-base">
                                {failedFiles.length} file{failedFiles.length > 1 ? 's' : ''} failed to convert.
                            </p>
                            <button
                                type="button"
                                onClick={() => setErrorDialogOpen(true)}
                                className="text-popover-destructive text-base underline underline-offset-2 transition-colors hover:brightness-125"
                                tabIndex={-1}
                            >
                                See details
                            </button>
                        </div>
                    )}
                </div>
            </div>

            <ConversionErrorsDialog open={errorDialogOpen} onOpenChange={setErrorDialogOpen} failedFiles={failedFiles} totalProcessed={totalProcessed} />
        </ScreenWrapper>
    );
}

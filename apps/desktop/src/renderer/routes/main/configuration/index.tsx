import { ImageEditor, useImageEditor } from './image-editor';
import { PageTools, PdfEditor, usePdfEditor } from './pdf-editor';
import { PdfWorkspace } from './pdf-workspace';
import { CompressionControl } from './compression-control';
import { defaultLimit, supportsCompression } from './compression';
import { PdfExportSettingsDialog } from './pdf-settings';
import { useUnit } from 'effector-react';
import { supportsImageSettings } from '@moonvert/engine/image-settings';
import { supportsAudioSettings } from '@moonvert/engine/audio-settings';
import { AudioSettingsDialog } from './audio-settings';
import { supportsVideoSettings } from '@moonvert/engine/video-settings';
import { VideoSettingsDialog } from './video-settings';
import { ImageSettingsDialog } from './image-settings';
import { Plus } from 'lucide-react';
import { useCallback, useEffect } from 'react';
import { DecorativeBackground } from 'renderer/components/decorative-background';
import { FileListTable } from 'renderer/components/file-list-table';
import { GroupIcon } from 'renderer/components/group-icon';
import { ProgressIndicator } from 'renderer/components/progress-indicator';
import { ScreenWrapper } from 'renderer/components/screen-wrapper';
import { Button } from 'renderer/components/ui/button';
import { Kbd, KbdGroup } from 'renderer/components/ui/kbd';
import { cn } from 'renderer/lib/utils';
import { FormatCommandSelector } from 'renderer/routes/main/configuration/format-command-selector';
import { $$main } from '../model';
import { getScreenDimensions, Screens } from '../utils';
import { canConvertFileToFormat, getAvailableTargetFormats, getGroupDisplayName } from './helpers';
import { $$configuration } from './model';
import { SummaryScreenContent, SummaryScreenFooter } from './summary';
import { $$license } from 'renderer/entities/license/model';

export function ConfigurationScreen() {
    const { steps, currentStepIndex, selectedTargetFormats } = useUnit($$configuration.$configState);
    const groupedFiles = useUnit($$configuration.$groupedFiles);
    const canReturn = useUnit($$main.$canReturn);
    const initialized = useUnit($$configuration.$initialized);
    const canProceed = useUnit($$configuration.$canProceedToNextStep);

    const compression = useUnit($$configuration.$compression);
    const pdfActions = useUnit($$configuration.$pdfActions);
    const actions = currentStepIndex === 0 ? pdfActions : null;
    const combining = actions?.combining;

    const licenseState = useUnit($$license.$licenseState);

    useEffect(() => {
        $$configuration.initialize();
    }, []);

    const currentGroup = steps[currentStepIndex] ?? null;
    const currentGroupFiles = currentGroup ? groupedFiles[currentGroup] : [];
    const totalSteps = steps.length + 1;
    const currentStepNumber = currentStepIndex + 1;
    const isOnSummary = initialized && currentStepIndex === steps.length;
    const isSingleStep = steps.length === 1;
    const canCompress = currentGroupFiles.length > 0 && currentGroupFiles.every((file) => supportsCompression(file.format));
    const limit = compression[currentGroup];
    const compact = !!actions || canCompress;

    const pdf = isSingleStep && currentGroup === 'pdf' && currentGroupFiles.length === 1 ? currentGroupFiles[0] : undefined;
    const image =
        isSingleStep && currentGroup === 'images' && currentGroupFiles.length === 1 && supportsImageSettings(currentGroupFiles[0].format) ? currentGroupFiles[0] : undefined;
    const editingId = useUnit($$configuration.$editingId);
    const editing = !!pdf?.path && pdf.id === editingId;
    const editingImage = !!image?.path && image.id === editingId;
    const imageEditor = useImageEditor(editingImage ? image.path : undefined);
    const editor = usePdfEditor(editing ? pdf : undefined);
    const plan = editing ? editor.output : null;
    const disabled = editingImage ? !imageEditor.canSave : editing ? !plan : !combining && !canProceed;
    const checkLicense = useCallback(() => {
        if (!licenseState) return false;
        if (licenseState.status === 'trial' && (licenseState.conversionsRemaining ?? 0) <= 0) {
            $$license.setLicenseDialogOpen(true);
            return false;
        }
        return true;
    }, [licenseState]);

    const handleProceed = useCallback(() => {
        if (document.querySelector('[role="dialog"]')) return;
        if (disabled && !isOnSummary) return;

        if (!checkLicense()) return;

        if (editingImage && image) {
            $$main.editImage({ fileId: image.id, draft: imageEditor.draft });
        } else if (plan && pdf) {
            $$main.editPdf({ fileId: pdf.id, pages: plan });
        } else if (actions?.combining) {
            $$main.mergePdf({ files: actions.files, fileId: crypto.randomUUID() });
        } else if (isOnSummary || (currentStepIndex === 0 && isSingleStep)) {
            $$main.startConversion();
            $$main.navigateTo($$main.Screens.Processing);
        } else {
            $$configuration.nextStep();
        }
    }, [actions, editingImage, image, imageEditor.draft, pdf, plan, disabled, isOnSummary, currentStepIndex, isSingleStep, checkLicense]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.metaKey && e.key === 'Enter') {
                e.preventDefault();
                handleProceed();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleProceed]);

    useEffect(() => {
        (async () => {
            const { height: defaultHeight, width: defaultWidth } = getScreenDimensions(Screens.Configuration);
            const windowSize = await window.App.window.getSize();
            if (isOnSummary) {
                window.App.window.setSize(defaultWidth, 600);
            } else if (windowSize.width !== defaultWidth || windowSize.height !== defaultHeight) {
                $$main.updateScreenDimensions(Screens.Configuration);
            }
        })();
    }, [currentStepIndex]);

    if (!currentGroup && !isOnSummary) {
        return null;
    }

    if (editingImage && image) return <ImageEditor key={image.id} editor={imageEditor} name={image.name} onSave={handleProceed} />;
    const selectedFormat = selectedTargetFormats[currentGroup];
    const isPdf = currentGroup === 'pdf';
    const exporting = isPdf && !limit;
    const availableTargets = getAvailableTargetFormats(currentGroup).filter((format) => {
        if (isPdf) return format !== 'pdf';
        return currentGroup !== 'documents' || currentGroupFiles.some((file) => canConvertFileToFormat(file, format));
    });
    const modes = [
        {
            label: isPdf ? 'Convert' : (actions?.individualLabel ?? 'Convert'),
            active: !editing && !combining && !limit,
            select: () => {
                $$configuration.editingChanged(null);
                $$configuration.actionChanged('individual');
                if (limit) $$configuration.compressionChanged({ group: currentGroup, compression: null });
            },
        },
    ];
    if (canCompress)
        modes.push({
            label: 'Compress',
            active: !editing && !combining && !!limit,
            select: () => {
                $$configuration.editingChanged(null);
                $$configuration.actionChanged('individual');
                if (!limit) $$configuration.compressionChanged({ group: currentGroup, compression: defaultLimit(currentGroup) });
            },
        });
    if (actions)
        modes.push({
            label: actions.combineLabel,
            active: actions.combining,
            select: () => {
                $$configuration.editingChanged(null);
                $$configuration.actionChanged('combine');
            },
        });
    if (pdf?.path) modes.push({ label: 'Edit', active: editing, select: () => $$configuration.editingChanged(pdf.id) });
    if (image?.path)
        modes.push({
            label: 'Edit',
            active: editingImage,
            select: () => {
                $$configuration.actionChanged('individual');
                $$configuration.editingChanged(image.id);
            },
        });
    const activeMode = modes.findIndex((mode) => mode.active);

    function getSubmitLabel() {
        if (editing) return editor.label;
        if (actions?.combining) return actions.pdfOnly ? 'Merge PDFs' : 'Create PDF';
        if (isSingleStep && limit) return 'Compress';
        return isSingleStep ? 'Convert' : 'Continue';
    }

    const conversionAdjustedFiles = currentGroupFiles.map((file) => {
        return {
            ...file,
            convertible: !limit && selectedFormat ? canConvertFileToFormat(file, selectedFormat) : true,
        };
    });

    return (
        <ScreenWrapper className="justify-between">
            <div className={cn('flex min-h-0 flex-1 flex-col gap-6', isOnSummary ? 'relative h-full w-full' : '')}>
                <div
                    className={cn(
                        'gradient-bg relative flex w-full flex-col items-center px-0 pt-6.25',
                        isOnSummary ? 'h-full' : 'h-[320px] gap-6 rounded-b-[20px] pb-6',
                        compact && 'h-[220px] shrink-0 rounded-b-3xl',
                    )}
                >
                    <div className="absolute top-0 left-0 size-full">
                        <DecorativeBackground className={cn(isOnSummary ? '' : 'rounded-b-3xl shadow')} topCloudOffset={20} />
                    </div>
                    <div className="z-10 flex flex-col items-center">
                        {compact ? (
                            <fieldset
                                aria-label="File action"
                                className="no-drag relative mt-[53px] grid min-w-[218px] auto-cols-fr grid-flow-col rounded-[8px] bg-white/10 p-[2px] text-[13px] text-white shadow-[inset_0_1px_2px_#0002] has-focus-visible:[&>span]:transition-none"
                            >
                                <span
                                    aria-hidden
                                    style={{ width: `calc((100% - 4px) / ${modes.length})`, transform: `translateX(${100 * activeMode}%)` }}
                                    className="pointer-events-none absolute inset-y-[2px] left-[2px] rounded-[6px] bg-white/[0.21] shadow-[0_1px_3px_#0005,inset_0_1px_#ffffff20] motion-safe:transition-transform motion-safe:duration-180 motion-safe:ease-[cubic-bezier(.2,.8,.2,1)]"
                                />
                                {modes.map(({ label, active, select }) => (
                                    <button
                                        key={label}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={select}
                                        className="relative h-[26px] cursor-pointer rounded-[6px] px-3 font-medium whitespace-nowrap text-white/85 hover:text-white aria-pressed:text-white"
                                    >
                                        {label}
                                    </button>
                                ))}
                            </fieldset>
                        ) : (
                            <ProgressIndicator currentStep={currentStepNumber} totalSteps={totalSteps} />
                        )}

                        {isOnSummary ? (
                            <SummaryScreenContent />
                        ) : editing ? (
                            <PageTools editor={editor} />
                        ) : combining ? (
                            <p className="mt-[24px] text-[12px] leading-4 text-white/[0.72]">
                                {actions.files.length === 1 ? 'One image, one PDF page' : `${actions.files.length} files into one PDF`}
                            </p>
                        ) : (
                            <>
                                {!compact && (
                                    <div className="mt-8 flex flex-col items-center gap-4">
                                        <GroupIcon group={currentGroup} />
                                        <p className="text-popover-foreground text-2xl font-bold">{getGroupDisplayName(currentGroup)}</p>
                                    </div>
                                )}
                                <div className={cn('flex items-center gap-2', compact ? 'mt-[24px]' : 'mt-8')}>
                                    {limit ? (
                                        <CompressionControl group={currentGroup} value={limit} />
                                    ) : (
                                        <FormatCommandSelector
                                            availableTargets={availableTargets}
                                            onTargetChange={(format) =>
                                                $$configuration.setTargetFormat({
                                                    group: currentGroup,
                                                    format,
                                                })
                                            }
                                            targetFormat={selectedFormat || ''}
                                        />
                                    )}
                                    {exporting && selectedFormat && <PdfExportSettingsDialog key={selectedFormat} format={selectedFormat} />}
                                    {!limit && currentGroup === 'audio' && selectedFormat && supportsAudioSettings(selectedFormat) && (
                                        <AudioSettingsDialog key={selectedFormat} format={selectedFormat} />
                                    )}
                                    {!limit && currentGroup === 'videos' && selectedFormat && supportsVideoSettings(selectedFormat) && (
                                        <VideoSettingsDialog key={selectedFormat} format={selectedFormat} />
                                    )}
                                    {!limit && currentGroup === 'images' && selectedFormat && supportsImageSettings(selectedFormat) && (
                                        <ImageSettingsDialog key={selectedFormat} format={selectedFormat} />
                                    )}
                                </div>
                                {currentGroup === 'documents' && selectedFormat === 'pdf' && (
                                    <p className="mt-2 text-[12px] text-white/75">Office to PDF · Beta. Check the layout before sharing.</p>
                                )}
                                {exporting && (
                                    <p className="mt-2 text-[12px] text-white/75">
                                        {selectedFormat === 'txt' ? 'Selectable text only. Scanned pages need OCR.' : 'Multiple pages save as a ZIP with one image per page.'}
                                    </p>
                                )}
                            </>
                        )}
                    </div>
                    {!compact && !isOnSummary && (
                        <div className="absolute right-0 bottom-6 left-0 z-10 flex items-center justify-center">
                            <div className="dark:text-muted-foreground-softer flex items-center gap-1.5 text-sm text-[#C16783]">
                                <span>Press</span>
                                <KbdGroup>
                                    <Kbd className="bg-secondary dark:text-muted-foreground text-[#C16783]">⌘</Kbd>
                                    <Plus className="dark:text-muted-foreground text-[#C16 size-2.5" />
                                    <Kbd className="bg-secondary dark:text-muted-foreground text-[#C16">K</Kbd>
                                </KbdGroup>
                                <span>to change format</span>
                            </div>
                        </div>
                    )}
                </div>

                {editing && pdf ? (
                    <PdfEditor key={pdf.id} editor={editor} name={pdf.name} />
                ) : actions?.combining ? (
                    <PdfWorkspace files={actions.files} />
                ) : (
                    !isOnSummary && (
                        <FileListTable files={conversionAdjustedFiles} onRemoveFile={(fileId) => $$main.removeFile(fileId)} targetFormat={selectedFormat} group={currentGroup} />
                    )
                )}
            </div>

            {isOnSummary ? (
                <SummaryScreenFooter />
            ) : (
                <div className="bg-secondary-foreground border-border-muted flex items-center justify-between border-t px-4.25 pt-4.25 pb-5">
                    {currentStepIndex === 0 ? (
                        <Button
                            tabIndex={0}
                            className="h-8 px-4 transition-none focus-visible:ring-2"
                            onClick={() => (canReturn ? $$main.returnToResults() : $$main.navigateTo('home'))}
                            variant="secondary"
                        >
                            {canReturn ? 'Back to Results' : 'Cancel'}
                        </Button>
                    ) : (
                        <Button onClick={() => $$configuration.previousStep()} variant="accent-secondary-foreground">
                            Back
                        </Button>
                    )}
                    <Button
                        tabIndex={0}
                        className="h-8 min-w-32 px-4 font-medium transition-transform duration-150 ease-out focus-visible:ring-2 motion-safe:active:scale-[.97]"
                        disabled={disabled}
                        onClick={handleProceed}
                        variant="default"
                    >
                        {getSubmitLabel()}
                    </Button>
                </div>
            )}
        </ScreenWrapper>
    );
}

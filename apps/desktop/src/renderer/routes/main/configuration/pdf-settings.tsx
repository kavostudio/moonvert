import { z } from 'zod';
import { pdfPageSelection, pdfResolutions, type PdfExportOptions, pdfCapabilities, pdfOptions, type PdfOptions } from '@moonvert/engine/pdf-settings';
import { useForm, useStore } from '@tanstack/react-form';
import { useUnit } from 'effector-react';
import { Input } from 'renderer/components/ui/input';
import { Button } from 'renderer/components/ui/button';
import { $$main } from '../model';
import { SettingsDialog, SettingsChoice, TargetSizeInput } from './settings-dialog';

const draftSchema = z.object({ options: pdfOptions });
const labels = { high: 'High quality', balanced: 'Balanced', smallest: 'Smallest file', targetSize: 'Target size' };

export function PdfSettingsDialog() {
    const options = useUnit($$main.$pdfOptions) ?? { quality: 'balanced' };
    const label = 'maxBytes' in options ? `Up to ${options.maxBytes / 1_000_000} MB` : labels[options.quality];
    return (
        <SettingsDialog group="pdf" format="pdf" configured={false} triggerText={label}>
            {(close) => <PdfForm options={options} close={close} />}
        </SettingsDialog>
    );
}

function PdfForm({ options, close }: { options: PdfOptions; close: () => void }) {
    const save = useUnit($$main.pdfOptionsChanged);
    const form = useForm({
        defaultValues: { options } satisfies z.infer<typeof draftSchema>,
        validators: { onSubmit: draftSchema },
        onSubmit: ({ value }) => {
            save(value.options);
            close();
        },
    });
    const draft = useStore(form.store, (state) => state.values.options);
    return (
        <form
            className="no-drag flex flex-col gap-4 text-base"
            onSubmit={(event) => {
                event.preventDefault();
                void form.handleSubmit();
            }}
        >
            <SettingsChoice
                label="Compression"
                choices={[...pdfCapabilities.quality, 'targetSize'] as const}
                value={'maxBytes' in draft ? 'targetSize' : draft.quality}
                describe={(quality) => labels[quality]}
                onChange={(quality) => form.setFieldValue('options', quality === 'targetSize' ? { maxBytes: 5_000_000 } : { quality: quality ?? 'balanced' })}
            />
            {'maxBytes' in draft && <TargetSizeInput unit="PDF" maxBytes={draft.maxBytes} onChange={(maxBytes) => form.setFieldValue('options', { maxBytes })} />}
            <p className="text-muted text-sm">Signed or encrypted PDFs and PDFs with forms can’t be compressed.</p>
            <div className="flex items-center justify-between">
                <Button
                    tabIndex={0}
                    type="button"
                    variant="secondary"
                    onClick={() => {
                        save(null);
                        close();
                    }}
                >
                    Reset
                </Button>
                <Button tabIndex={0} type="submit">
                    Apply to PDFs
                </Button>
            </div>
        </form>
    );
}

export function PdfExportSettingsDialog({ format }: { format: string }) {
    const options = useUnit($$main.$pdfExportOptions);
    const text = format === 'txt';
    const configured = !!options?.pages || (!text && !!options?.dpi && options.dpi !== 144);
    return (
        <SettingsDialog group="pdf" format={format} configured={configured}>
            {(close) => <PdfExportForm options={options} text={text} close={close} />}
        </SettingsDialog>
    );
}

function PdfExportForm({ options, text, close }: { options: PdfExportOptions | null; text: boolean; close: () => void }) {
    const save = useUnit($$main.pdfExportOptionsChanged);
    const form = useForm({
        defaultValues: { dpi: options?.dpi ?? 144, pages: options?.pages ?? '' } satisfies PdfExportOptions,
        onSubmit: ({ value }) => {
            save({ dpi: value.dpi, pages: value.pages.trim() || undefined });
            close();
        },
    });
    const draft = useStore(form.store, (state) => state.values);
    const selection = pdfPageSelection.safeParse(draft.pages.trim());
    return (
        <form
            className="no-drag flex flex-col gap-4 text-base"
            onSubmit={(event) => {
                event.preventDefault();
                if (selection.success) void form.handleSubmit();
            }}
        >
            {!text && (
                <SettingsChoice
                    label="Resolution"
                    choices={pdfResolutions}
                    value={draft.dpi}
                    describe={(dpi) => dpi + ' DPI'}
                    onChange={(dpi) => form.setFieldValue('dpi', dpi ?? 144)}
                />
            )}
            <label htmlFor="pdf-export-pages" className="flex items-center justify-between gap-4">
                Pages
                <Input
                    id="pdf-export-pages"
                    className="w-24"
                    placeholder="All pages"
                    maxLength={512}
                    value={draft.pages}
                    aria-invalid={!selection.success}
                    onChange={(event) => form.setFieldValue('pages', event.target.value)}
                />
            </label>
            <p className={selection.success ? 'text-muted text-sm' : 'text-popover-destructive text-sm'}>
                {selection.success ? 'Leave blank for all pages or enter a range like 1, 3-5.' : selection.error.issues[0].message}
            </p>
            <div className="flex items-center justify-between">
                <Button
                    tabIndex={0}
                    type="button"
                    variant="secondary"
                    onClick={() => {
                        save(text && options?.dpi ? { dpi: options.dpi } : null);
                        close();
                    }}
                >
                    Reset
                </Button>
                <Button tabIndex={0} type="submit" disabled={!selection.success}>
                    Apply to PDFs
                </Button>
            </div>
        </form>
    );
}

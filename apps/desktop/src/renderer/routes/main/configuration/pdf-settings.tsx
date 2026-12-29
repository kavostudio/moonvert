import { pdfPageSelection, pdfResolutions, type PdfExportOptions } from '@moonvert/engine/pdf-settings';
import { useForm, useStore } from '@tanstack/react-form';
import { useUnit } from 'effector-react';
import { Input } from 'renderer/components/ui/input';
import { Button } from 'renderer/components/ui/button';
import { $$main } from '../model';
import { SettingsDialog, SettingsChoice } from './settings-dialog';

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
                    describe={(dpi) => `${dpi} DPI`}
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

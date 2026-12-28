import { z } from 'zod';
import { pdfCapabilities, pdfOptions, type PdfOptions } from '@moonvert/engine/pdf-settings';
import { useForm, useStore } from '@tanstack/react-form';
import { useUnit } from 'effector-react';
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

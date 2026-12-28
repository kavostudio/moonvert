import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { Input } from 'renderer/components/ui/input';
import { useId, useState, type ReactNode, type ComponentProps } from 'react';
import { Button } from 'renderer/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from 'renderer/components/ui/dialog';

const selectClass = 'bg-terciary focus-visible:bg-primary/40 field-sizing-content h-[26px] appearance-none rounded-md pr-8 pl-2.5 outline-none';

export function SettingsSelect(props: ComponentProps<'select'>) {
    return (
        <div className="relative">
            <select className={selectClass} {...props} />
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2" />
        </div>
    );
}

type SettingsDialogProps = {
    format: string;
    group: 'images' | 'videos' | 'audio' | 'pdf';
    triggerText?: string;
    configured: boolean;
    children: (close: () => void) => ReactNode;
};

export function SettingsDialog({ format, group, configured, triggerText, children }: SettingsDialogProps) {
    const label = { images: 'Image settings', videos: 'Video settings', audio: 'Audio settings', pdf: 'PDF settings' }[group];
    const [open, setOpen] = useState(false);
    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button
                    tabIndex={0}
                    variant="secondary"
                    size="lg"
                    className={group === 'pdf' ? 'relative h-[26px] gap-1.5 bg-white/10 px-3 text-[13px] text-white/85 hover:bg-white/15' : 'relative px-3'}
                    aria-label={label}
                    title={label}
                >
                    {triggerText}
                    <SlidersHorizontal className="size-4" />
                    {configured && <span className="bg-primary absolute top-1 right-1 size-1.5 rounded-full" />}
                </Button>
            </DialogTrigger>
            <DialogContent className="text-popover max-h-[calc(100%-2rem)] overflow-y-auto sm:max-w-[400px]">
                <DialogTitle>{format.toUpperCase()} settings</DialogTitle>
                <DialogDescription className="text-muted -mt-2">
                    Applies to all {group === 'audio' ? 'audio files' : group === 'pdf' ? 'PDFs' : group} in this batch.
                </DialogDescription>
                {children(() => setOpen(false))}
            </DialogContent>
        </Dialog>
    );
}

type SettingsChoiceProps<T extends number | string> = {
    label: string;
    fallback?: string;
    choices: readonly T[];
    value: T | undefined;
    describe: (value: T) => string;
    onChange: (value: T | undefined) => void;
};

export function SettingsChoice<T extends number | string>({ label, fallback, choices, value, describe, onChange }: SettingsChoiceProps<T>) {
    const id = useId();
    return (
        <div className="flex items-center justify-between">
            <label htmlFor={id}>{label}</label>
            <SettingsSelect id={id} value={value ?? ''} onChange={(event) => onChange(choices.find((choice) => String(choice) === event.target.value))}>
                {fallback && <option value="">{fallback}</option>}
                {choices.map((choice) => (
                    <option key={choice} value={choice}>
                        {describe(choice)}
                    </option>
                ))}
            </SettingsSelect>
        </div>
    );
}

export function TargetSizeInput({ unit, maxBytes, onChange }: { unit: 'video' | 'audio file' | 'PDF'; maxBytes: number; onChange: (size: number) => void }) {
    const id = useId();
    return (
        <label htmlFor={id} className="flex items-center gap-2">
            <span className="mr-auto">Maximum per {unit}</span>
            <Input
                id={id}
                className="w-24 text-right tabular-nums"
                type="number"
                min={0.01}
                max={1000000}
                step={0.01}
                required
                value={Number.isNaN(maxBytes) ? '' : maxBytes / 1_000_000}
                onChange={(event) => onChange(Math.round(event.target.valueAsNumber * 1_000_000))}
            />
            MB
        </label>
    );
}

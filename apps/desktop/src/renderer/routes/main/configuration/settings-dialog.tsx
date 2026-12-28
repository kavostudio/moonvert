import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useState, type ReactNode, type ComponentProps } from 'react';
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
    group: 'images' | 'videos';
    configured: boolean;
    children: (close: () => void) => ReactNode;
};

export function SettingsDialog({ format, group, configured, children }: SettingsDialogProps) {
    const label = group === 'images' ? 'Image settings' : 'Video settings';
    const [open, setOpen] = useState(false);
    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button tabIndex={0} variant="secondary" size="lg" className="relative px-3" aria-label={label} title={label}>
                    <SlidersHorizontal className="size-4" />
                    {configured && <span className="bg-primary absolute top-1 right-1 size-1.5 rounded-full" />}
                </Button>
            </DialogTrigger>
            <DialogContent className="text-popover max-h-[calc(100%-2rem)] overflow-y-auto sm:max-w-[400px]">
                <DialogTitle>{format.toUpperCase()} settings</DialogTitle>
                <DialogDescription className="text-muted -mt-2">Applies to all {group} in this batch.</DialogDescription>
                {children(() => setOpen(false))}
            </DialogContent>
        </Dialog>
    );
}

import { useUnit } from 'effector-react';
import { useEffect, useState } from 'react';
import { Tabs } from 'radix-ui';
import { $$engines } from 'renderer/entities/engines/model';
import { Blocks, SlidersHorizontal, Settings } from 'lucide-react';
import logoPng from 'renderer/assets/logo.png';
import { Button } from 'renderer/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from 'renderer/components/ui/dialog';
import { config } from 'shared/config/app-config';
import { GeneralPanel } from './general-panel';
import { EnginesPanel } from './engines-panel';

type SettingsDialogProps = {
    className?: string;
};

export function SettingsDialog({ className }: SettingsDialogProps) {
    const request = useUnit($$engines.requested);
    const [available, setAvailable] = useState(false);
    useEffect(() => {
        window.App.engines.available().then(setAvailable).catch(console.error);
    }, []);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        return window.App.window.onOpenSettings(() => {
            setOpen(true);
        });
    }, []);

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button aria-label="Open settings" className={className} size="icon" variant="icon">
                    <Settings className="size-5 stroke-[1.8px]" />
                </Button>
            </DialogTrigger>
            <DialogContent className="text-popover h-[354px] max-h-[calc(100%-2rem)] overflow-hidden p-0 sm:max-w-[620px]">
                <DialogDescription className="sr-only">Manage Moonvert settings.</DialogDescription>
                <Tabs.Root
                    defaultValue="general"
                    orientation="vertical"
                    className="flex h-full min-h-0"
                    onValueChange={(tab) => {
                        if (tab === 'engines') request({ action: 'list' });
                    }}
                >
                    <div className="border-border-muted flex w-[164px] shrink-0 flex-col border-r bg-black/[0.035] px-3 py-5 dark:bg-black/15">
                        <DialogTitle className="px-3 text-xl font-medium">Settings</DialogTitle>
                        <Tabs.List aria-label="Settings" className="mt-5 flex flex-col gap-1">
                            {(
                                [
                                    { value: 'general', label: 'General', icon: SlidersHorizontal },
                                    { value: 'engines', label: 'Engines', icon: Blocks },
                                ] as const
                            )
                                .filter(({ value }) => value === 'general' || available)
                                .map(({ value, label, icon: Icon }) => (
                                    <Tabs.Trigger
                                        key={value}
                                        value={value}
                                        className="no-drag data-[state=active]:bg-terciary data-[state=active]:text-primary hover:bg-muted/10 focus-visible:outline-primary flex items-center gap-2.5 rounded-lg px-3 py-2 text-base"
                                    >
                                        <Icon className="size-4" />
                                        {label}
                                    </Tabs.Trigger>
                                ))}
                        </Tabs.List>
                        <div className="mt-auto flex items-center gap-2 px-2">
                            <img alt="" className="size-8" src={logoPng} />
                            <div>
                                <p className="text-sm font-medium">Moonvert</p>
                                <p className="text-muted text-xs">
                                    {config.version.codename} {config.version.number}
                                </p>
                            </div>
                        </div>
                    </div>
                    <Tabs.Content value="engines" className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-6 py-5 outline-none data-[state=inactive]:hidden">
                        <EnginesPanel />
                    </Tabs.Content>
                    <Tabs.Content value="general" className="flex min-w-0 flex-1 flex-col overflow-y-auto outline-none data-[state=inactive]:hidden">
                        <GeneralPanel />
                    </Tabs.Content>
                </Tabs.Root>
            </DialogContent>
        </Dialog>
    );
}

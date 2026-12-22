import { useUnit } from 'effector-react';
import { useEffect, useState } from 'react';
import { Tabs } from 'radix-ui';
import { $$engines } from 'renderer/entities/engines/model';
import { Blocks, SlidersHorizontal, Copy, Globe, Headset, Scale, Settings } from 'lucide-react';
import logoPng from 'renderer/assets/logo.png';
import { Badge } from 'renderer/components/ui/badge';
import { Button } from 'renderer/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from 'renderer/components/ui/dialog';
import { $$license } from 'renderer/entities/license/model';
import { cn } from 'renderer/lib/utils';
import { config } from 'shared/config/app-config';
import { TRIAL_CONVERSION_LIMIT, type LicenseState } from 'shared/types/license.types';
import { GithubIcon } from './icons/icons';
import { EnginesPanel } from './engines-panel';

const infoLinks = [
    {
        key: 'website',
        label: 'Website',
        href: config.links.website,
        icon: Globe,
    },
    {
        key: 'support',
        label: 'Support',
        href: config.links.contact,
        icon: Headset,
    },
    {
        key: 'github',
        label: 'GitHub',
        href: config.links.github.repository,
        icon: GithubIcon,
    },
    {
        key: 'credits',
        label: 'Credits',
        href: config.links.credits,
        icon: Scale,
    },
] as const;

function openExternalLink(url: string) {
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
}

type LicenseSectionProps = {
    licenseState: LicenseState | null;
    licenseKey?: string;
};

function LicenseSection({ licenseState, licenseKey }: LicenseSectionProps) {
    if (!licenseState) {
        return null;
    }

    const handleCopyKey = async () => {
        if (!licenseKey) return;
        await navigator.clipboard.writeText(licenseKey);
    };

    if (licenseState.status === 'active') {
        return (
            <div className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2.5">
                    <p className="text-popover text-base font-medium">License</p>
                    <Badge variant={'success'}>Active</Badge>
                </div>
                {licenseKey && (
                    <div className="flex items-center gap-2.5">
                        <div className="bg-muted-softer/30 flex items-center gap-2 rounded-md px-3 py-2">
                            <code className="text-popover font-mono text-sm break-all">{licenseKey}</code>
                            <Button variant="icon-ghost" size="icon" className="size-6 shrink-0" onClick={handleCopyKey}>
                                <Copy className="size-3.5" />
                            </Button>
                        </div>
                    </div>
                )}
            </div>
        );
    }

    if (licenseState.status === 'trial') {
        return (
            <div className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2.5">
                    <p className="text-popover text-base font-medium">License</p>
                    <Badge variant="default">{TRIAL_CONVERSION_LIMIT}-convert Trial</Badge>
                </div>
                <p className="text-muted text-base">
                    You have {licenseState.conversionsRemaining} conversion{licenseState.conversionsRemaining !== 1 ? 's' : ''} left in your trial
                </p>
            </div>
        );
    }

    if (licenseState.status === 'revoked') {
        return (
            <div className="flex flex-col gap-2.5">
                <div className="flex items-center gap-2.5">
                    <p className="text-popover text-base font-medium">License</p>
                    <Badge variant="destructive">Revoked</Badge>
                </div>
                {licenseKey && (
                    <div className="flex items-center gap-2.5">
                        <div className="bg-muted/20 flex items-center gap-2.5 rounded-md px-3 py-2">
                            <code className="text-muted font-mono text-sm break-all line-through">{licenseKey}</code>
                            <Button variant="icon-ghost" size="icon" className="size-6 shrink-0" onClick={handleCopyKey}>
                                <Copy className="size-3.5" />
                            </Button>
                        </div>
                    </div>
                )}
                <a
                    className="text-popover text-base underline underline-offset-2"
                    href={config.links.contact}
                    onClick={(event) => {
                        event.preventDefault();
                        openExternalLink(config.links.contact);
                    }}
                    rel="noopener noreferrer"
                    target="_blank"
                >
                    Contact support for more information
                </a>
            </div>
        );
    }

    return null;
}

type InformationDialogProps = {
    className?: string;
};

export function InformationDialog({ className }: InformationDialogProps) {
    const licenseState = useUnit($$license.$licenseState);
    const request = useUnit($$engines.requested);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        return window.App.window.onOpenSettings(() => {
            setOpen(true);
        });
    }, []);

    const licenseKey = licenseState?.status === 'active' || licenseState?.status === 'revoked' ? licenseState.licenseKey : undefined;

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button aria-label="Open settings" className={cn('', className)} size="icon" variant="icon">
                    <Settings className="size-5 stroke-[1.8px]" />
                </Button>
            </DialogTrigger>
            <DialogContent className="text-popover h-[354px] max-h-[calc(100%-2rem)] overflow-hidden p-0 sm:max-w-[620px]">
                <DialogDescription className="sr-only">Manage your license and conversion engines.</DialogDescription>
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
                            ).map(({ value, label, icon: Icon }) => (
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
                        <div className="flex flex-1 flex-col gap-5 px-6 py-5">
                            <h2 className="text-xl font-medium">General</h2>
                            <LicenseSection licenseState={licenseState} licenseKey={licenseKey} />
                            <div className="mt-auto flex flex-col gap-2">
                                <Button onClick={() => window.App.window.openDebugLog()} tabIndex={0} variant="terciary" className="w-fit">
                                    Open debug log
                                </Button>
                                <p className="text-muted text-sm">Share the debug log with support to help diagnose issues.</p>
                            </div>
                        </div>
                        <DialogFooter className="gap-2.5 px-6 py-4">
                            <div className="flex w-full items-center justify-between gap-2">
                                {infoLinks.map((link) => {
                                    const Icon = link.icon;
                                    const isDisabled = !link.href;

                                    return (
                                        <a
                                            className={cn('text-popover hover:text-primary flex items-center gap-1 text-sm transition')}
                                            href={link.href}
                                            key={link.key}
                                            onClick={(event) => {
                                                if (isDisabled) return;
                                                event.preventDefault();
                                                openExternalLink(link.href);
                                            }}
                                            rel="noopener noreferrer"
                                            target="_blank"
                                        >
                                            <Icon className="size-3" />
                                            {link.label}
                                        </a>
                                    );
                                })}
                            </div>

                            <a
                                href={config.links.kavoStudio}
                                rel="noopener noreferrer"
                                target="_blank"
                                onClick={(event) => {
                                    event.preventDefault();
                                    openExternalLink(config.links.kavoStudio);
                                }}
                                className={cn('text-decorative hover:text-primary text-sm font-medium transition')}
                            >
                                <p>Powered by Kavo Studio</p>
                            </a>
                        </DialogFooter>
                    </Tabs.Content>
                </Tabs.Root>
            </DialogContent>
        </Dialog>
    );
}

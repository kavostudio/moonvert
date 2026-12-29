import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { OutputDestination } from 'shared/ipc/ipc-config';
import { useUnit } from 'effector-react';
import { Copy, Globe, Headset, Scale } from 'lucide-react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { DialogFooter } from '../ui/dialog';
import { $$license } from 'renderer/entities/license/model';
import { config } from 'shared/config/app-config';
import { TRIAL_CONVERSION_LIMIT, type LicenseState } from 'shared/types/license.types';
import { GithubIcon } from '../icons/icons';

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

function OutputSetting() {
    const [destination, setDestination] = useState<OutputDestination>();
    async function change(kind?: OutputDestination['kind']) {
        try {
            setDestination(await window.App.file.destination(kind));
        } catch {
            toast.error('Could not access output settings.');
        }
    }
    useEffect(() => {
        void change();
    }, []);
    return (
        <div className="flex flex-col gap-1">
            <label className="flex items-center justify-between gap-2 text-base font-medium">
                Save files to
                <select
                    className="no-drag bg-secondary rounded-md px-2 py-1 text-sm font-normal"
                    disabled={!destination}
                    value={destination?.kind ?? 'ask'}
                    onChange={(event) => {
                        const kind = event.target.value;
                        if (kind === 'ask' || kind === 'downloads' || kind === 'original' || kind === 'custom') void change(kind);
                    }}
                >
                    <option value="ask">Ask every time</option>
                    <option value="original">Same folder as original</option>
                    <option value="downloads">Downloads</option>
                    <option value="custom">Custom folder…</option>
                </select>
            </label>
            {destination?.kind === 'custom' && (
                <button type="button" className="no-drag text-primary truncate text-right text-sm" title={destination.folder} onClick={() => change('custom')}>
                    {destination.folder} · Change…
                </button>
            )}
        </div>
    );
}

export function GeneralPanel() {
    const licenseState = useUnit($$license.$licenseState);
    const licenseKey = licenseState?.status === 'active' || licenseState?.status === 'revoked' ? licenseState.licenseKey : undefined;
    return (
        <>
            <div className="flex flex-1 flex-col gap-5 px-6 py-5">
                <h2 className="text-xl font-medium">General</h2>
                <OutputSetting />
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
                                className="text-popover hover:text-primary flex items-center gap-1 text-sm transition"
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
                    className="text-decorative hover:text-primary text-sm font-medium transition"
                >
                    <p>Powered by Kavo Studio</p>
                </a>
            </DialogFooter>
        </>
    );
}

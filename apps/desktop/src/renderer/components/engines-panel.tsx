import { useUnit } from 'effector-react';
import { Download, FileText, MapPin, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { $$engines } from 'renderer/entities/engines/model';
import { Button } from './ui/button';

function size(bytes: number) {
    return bytes ? `${(bytes / 1e6).toFixed(1)} MB` : '0 MB';
}

export function EnginesPanel() {
    const { engines, active, error, request } = useUnit({ engines: $$engines.$engines, active: $$engines.$active, error: $$engines.$error, request: $$engines.requested });
    const [confirm, setConfirm] = useState<string | null>(null);
    const total = engines?.reduce((sum, item) => sum + item.storedSize, 0) ?? 0;
    return (
        <>
            <div className="space-y-1">
                <h2 className="text-xl font-medium">Engines</h2>
                <p className="text-muted text-base">Install once to convert files offline.</p>
            </div>
            {active?.action === 'list' ? (
                <output>Checking storage…</output>
            ) : engines ? (
                <>
                    <div className="divide-border-muted divide-y">
                        {engines.map(({ engine, label, downloadSize, installedSize }) => {
                            const Icon = engine === 'pandoc' ? FileText : MapPin;
                            const busy = active && active.engine === engine;
                            const removing = confirm === engine;
                            return (
                                <div key={engine} className="flex items-center gap-3 py-4">
                                    <div className="bg-terciary text-primary rounded-xl p-2">
                                        <Icon className="size-5" />
                                    </div>
                                    <div className="flex-1">
                                        <p className="text-base font-medium">{label}</p>
                                        <p className="text-muted text-sm">{engine === 'pandoc' ? 'Documents and ebooks' : 'Maps and geographic data'}</p>
                                        <p className="text-decorative text-sm">{installedSize !== null ? `${size(installedSize)} installed` : `${size(downloadSize)} download`}</p>
                                    </div>
                                    {busy ? (
                                        <output className="flex items-center gap-2 text-sm">
                                            <LoaderCircle className="size-4 animate-spin" />
                                            {active.action === 'install' ? 'Installing…' : 'Removing…'}
                                        </output>
                                    ) : removing ? (
                                        <div className="flex gap-2">
                                            <Button tabIndex={0} variant="terciary" onClick={() => setConfirm(null)}>
                                                Cancel
                                            </Button>
                                            <Button
                                                tabIndex={0}
                                                variant="destructive"
                                                onClick={() => {
                                                    setConfirm(null);
                                                    request({ action: 'remove', engine });
                                                }}
                                            >
                                                Remove
                                            </Button>
                                        </div>
                                    ) : (
                                        <Button
                                            tabIndex={0}
                                            aria-label={`${installedSize !== null ? 'Remove' : 'Install'} ${label}`}
                                            disabled={!!active || !!confirm}
                                            variant={installedSize !== null ? 'terciary' : 'default'}
                                            onClick={() => (installedSize !== null ? setConfirm(engine) : request({ action: 'install', engine }))}
                                        >
                                            {installedSize !== null ? (
                                                'Remove'
                                            ) : (
                                                <>
                                                    <Download className="size-4" />
                                                    Install
                                                </>
                                            )}
                                        </Button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                    <div className="border-border-muted mt-auto border-t pt-4 text-sm">
                        <p className="flex justify-between font-medium">
                            Storage used <span>{size(total)}</span>
                        </p>
                        <p className="text-muted mt-1">
                            {confirm ? 'Removal also affects the CLI. You can reinstall at any time.' : 'FFmpeg and ImageMagick are included with Moonvert.'}
                        </p>
                    </div>
                </>
            ) : (
                !error && <p>This build uses local tools. Installing and removing engines is available in modular builds.</p>
            )}
            {error && (
                <div role="alert" className="flex items-center gap-3 text-sm">
                    {error}
                    <Button tabIndex={0} variant="terciary" onClick={() => request({ action: 'list' })}>
                        Refresh
                    </Button>
                </div>
            )}
        </>
    );
}

import type { EngineInfo } from '@moonvert/engine/runtime';
import { useUnit } from 'effector-react';
import { Download, FileText, MapPin } from 'lucide-react';
import { useState } from 'react';
import { $$engines } from 'renderer/entities/engines/model';
import { Button } from '../ui/button';

function size(bytes: number) {
    return bytes ? `${(bytes / 1e6).toFixed(1)} MB` : '0 MB';
}

const details = {
    office2pdf: { icon: FileText, description: 'Word, PowerPoint and Excel to PDF (Beta)' },
    pandoc: { icon: FileText, description: 'Documents and ebooks' },
    geospatial: { icon: MapPin, description: 'Maps and geographic data' },
};

function EngineActions({ item, confirm, setConfirm }: { item: EngineInfo; confirm: boolean; setConfirm: (value: boolean) => void }) {
    const { engine, label, status } = item;
    const { active, percent, request, cancel } = useUnit({ active: $$engines.$active, percent: $$engines.$percent, request: $$engines.requested, cancel: $$engines.cancelFx });
    const busy = active && active.action !== 'list' && active.engine === engine;
    const action = status === 'corrupted' ? 'repair' : 'install';
    const actionLabel = action === 'repair' ? 'Repair' : 'Install';
    const removing = busy && (active.action === 'remove' || active.action === 'cleanup');

    if (removing) return <output>Removing…</output>;
    if (busy)
        return (
            <>
                <output className="text-sm tabular-nums">{percent === 100 ? 'Verifying…' : `${percent}%`}</output>
                <Button tabIndex={0} variant="terciary" onClick={() => cancel()}>
                    Cancel
                </Button>
            </>
        );
    if (confirm)
        return (
            <>
                <Button tabIndex={0} variant="terciary" onClick={() => setConfirm(false)}>
                    Cancel
                </Button>
                <Button
                    tabIndex={0}
                    disabled={!!active}
                    variant="destructive"
                    onClick={() => {
                        setConfirm(false);
                        request({ action: 'remove', engine });
                    }}
                >
                    Remove
                </Button>
            </>
        );
    return (
        <>
            {status !== 'missing' && (
                <Button tabIndex={0} aria-label={`Remove ${label}`} disabled={!!active} variant="terciary" onClick={() => setConfirm(true)}>
                    Remove
                </Button>
            )}
            {status !== 'installed' && (
                <Button tabIndex={0} aria-label={`${actionLabel} ${label}`} disabled={!!active} onClick={() => request({ action, engine })}>
                    <Download className="size-4" />
                    {actionLabel}
                </Button>
            )}
        </>
    );
}

function EngineRow({ item }: { item: EngineInfo }) {
    const { engine, label, downloadSize, installedSize, status } = item;
    const { icon: Icon, description } = details[engine];
    const { active, request } = useUnit({ active: $$engines.$active, request: $$engines.requested });
    const [confirm, setConfirm] = useState(false);
    return (
        <div className="flex items-center gap-3 py-4">
            <div className="bg-terciary text-primary rounded-xl p-2">
                <Icon className="size-5" />
            </div>
            <div className="flex-1">
                <p className="text-base font-medium">{label}</p>
                <p className="text-muted text-sm">{confirm ? 'This engine will need to be downloaded again.' : description}</p>
                <p className="text-decorative text-sm">
                    {status === 'corrupted' && 'Damaged · '}
                    {installedSize !== null ? `${size(installedSize)} installed` : `${size(downloadSize)} download`}
                </p>
                {item.unusedSize > 0 && !confirm && (
                    <button type="button" className="text-primary text-sm underline" disabled={!!active} onClick={() => request({ action: 'cleanup', engine })}>
                        Remove unused versions ({size(item.unusedSize)})
                    </button>
                )}
            </div>
            <div className="flex items-center gap-2">
                <EngineActions item={item} confirm={confirm} setConfirm={setConfirm} />
            </div>
        </div>
    );
}

export function EnginesPanel() {
    const { engines, active, error, request } = useUnit({ engines: $$engines.$engines, active: $$engines.$active, error: $$engines.$error, request: $$engines.requested });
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
                        {engines.map((item) => (
                            <EngineRow key={item.engine} item={item} />
                        ))}
                    </div>
                    <div className="border-border-muted mt-auto border-t pt-4 text-sm">
                        <p className="flex justify-between font-medium">
                            Storage used <span>{size(total)}</span>
                        </p>
                        {!error && <p className="text-muted mt-1">FFmpeg and ImageMagick are included with Moonvert.</p>}
                    </div>
                </>
            ) : null}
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

import { imageCapabilities, type ImageTarget, type ImageResize } from '@moonvert/engine/image-settings';
import type { ImageConversionOptions } from '@moonvert/engine/types';
import { useUnit } from 'effector-react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from 'renderer/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from 'renderer/components/ui/dialog';
import { Input } from 'renderer/components/ui/input';
import { $$main } from '../model';

const dimensionClass = 'w-[64px] px-1 text-center tabular-nums [&::-webkit-inner-spin-button]:appearance-none';

export function ImageSettingsDialog({ format }: { format: ImageTarget }) {
    const [open, setOpen] = useState(false);
    const options = useUnit($$main.$imageOptions);
    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button tabIndex={0} variant="secondary" size="lg" className="relative px-3" aria-label="Image settings" title="Image settings">
                    <SlidersHorizontal className="size-4" />
                    {options && <span className="bg-primary absolute top-1 right-1 size-1.5 rounded-full" />}
                </Button>
            </DialogTrigger>
            <DialogContent className="text-popover max-h-[calc(100%-2rem)] overflow-y-auto sm:max-w-[400px]">
                <DialogTitle>{format.toUpperCase()} settings</DialogTitle>
                <DialogDescription className="text-muted -mt-2">Applies to all images in this batch.</DialogDescription>
                <ImageForm format={format} options={options} close={() => setOpen(false)} />
            </DialogContent>
        </Dialog>
    );
}

function ImageForm({ format, options, close }: { format: ImageTarget; options: ImageConversionOptions | null; close: () => void }) {
    const save = useUnit($$main.imageOptionsChanged);
    const capabilities = imageCapabilities[format];
    const [quality, setQuality] = useState(options?.encoding?.mode === 'quality' ? options.encoding.quality : 100);
    const [lossless, setLossless] = useState(options?.encoding?.mode === 'lossless');
    const [mode, setMode] = useState<string>(options?.resize?.mode ?? 'original');
    const previous = options?.resize;

    function apply(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const value = Number(data.get('size'));
        let resize: ImageResize | undefined;
        if (mode === 'percentage') resize = { mode, value };
        if (mode === 'width' || mode === 'height') resize = { mode, pixels: value };
        if (mode === 'fit') resize = { mode, width: value, height: Number(data.get('height')) };
        save({
            resize,
            encoding: lossless ? { mode: 'lossless' } : capabilities.quality ? { mode: 'quality', quality } : undefined,
            stripMetadata: data.has('strip'),
            progressive: capabilities.progressive ? data.has('progressive') : undefined,
        });
        close();
    }

    return (
        <form onSubmit={apply} className="no-drag accent-primary flex flex-col gap-4 text-base">
            {capabilities.quality && !lossless && (
                <label className="flex items-center gap-4">
                    Quality
                    <input
                        className="peer m-0 min-w-0 flex-1 outline-none"
                        aria-label="Quality"
                        type="range"
                        min="1"
                        max="100"
                        value={quality}
                        onChange={(event) => setQuality(event.target.valueAsNumber)}
                    />
                    <span className="peer-focus-visible:text-primary w-10 text-right tabular-nums peer-focus-visible:font-semibold">{quality}%</span>
                </label>
            )}
            {capabilities.lossless && (
                <label className="flex items-center gap-2">
                    <input type="checkbox" checked={lossless} onChange={(e) => setLossless(e.target.checked)} />
                    {format === 'png' ? 'Maximize lossless compression' : 'Lossless encoding'}
                </label>
            )}
            <div className="border-border-muted flex items-center gap-2 border-y py-4" title="Keeps proportions and never enlarges images.">
                <label className="mr-auto" htmlFor="resize-mode">
                    Resize
                </label>
                <div className="relative">
                    <select
                        id="resize-mode"
                        aria-description="Keeps proportions and never enlarges images."
                        className="bg-terciary focus-visible:ring-primary/60 field-sizing-content h-[26px] appearance-none rounded-md pr-8 pl-2.5 outline-none focus-visible:ring-2"
                        value={mode}
                        onChange={(e) => setMode(e.target.value)}
                    >
                        <option value="original">Original</option>
                        <option value="width">Width</option>
                        <option value="height">Height</option>
                        <option value="fit">Fit within</option>
                        <option value="percentage">Scale</option>
                    </select>
                    <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2" />
                </div>
                {mode !== 'original' && (
                    <div key={mode} className="flex items-center gap-1.5">
                        <Input
                            aria-label={mode === 'percentage' ? 'Percentage' : mode === 'height' ? 'Height' : 'Width'}
                            className={dimensionClass}
                            type="number"
                            required
                            name="size"
                            min={1}
                            max={mode === 'percentage' ? 100 : 65535}
                            defaultValue={
                                previous?.mode === mode ? ('pixels' in previous ? previous.pixels : previous.mode === 'fit' ? previous.width : previous.value) : undefined
                            }
                        />
                        {mode === 'fit' && (
                            <>
                                ×
                                <Input
                                    aria-label="Height"
                                    className={dimensionClass}
                                    type="number"
                                    required
                                    name="height"
                                    min={1}
                                    max={65535}
                                    defaultValue={previous?.mode === 'fit' ? previous.height : undefined}
                                />
                            </>
                        )}
                        <span className="text-muted text-sm">{mode === 'percentage' ? '%' : 'px'}</span>
                    </div>
                )}
            </div>
            {capabilities.progressive && (
                <label className="flex items-center gap-2">
                    <input type="checkbox" name="progressive" defaultChecked={options?.progressive} />
                    Progressive JPEG
                </label>
            )}
            <label className="flex items-center gap-2">
                <input type="checkbox" name="strip" defaultChecked={options?.stripMetadata} />
                Remove metadata, including location
            </label>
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
                    Apply to images
                </Button>
            </div>
        </form>
    );
}

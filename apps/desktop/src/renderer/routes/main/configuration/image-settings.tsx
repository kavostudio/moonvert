import { imageCapabilities, imageOptions, type ImageTarget, type ImageResize } from '@moonvert/engine/image-settings';
import type { ImageConversionOptions } from '@moonvert/engine/types';
import { useForm, useStore } from '@tanstack/react-form';
import { useUnit } from 'effector-react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Button } from 'renderer/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from 'renderer/components/ui/dialog';
import { Input } from 'renderer/components/ui/input';
import { z } from 'zod';
import { $$main } from '../model';

const selectClass = 'bg-terciary focus-visible:ring-primary/60 field-sizing-content h-[26px] appearance-none rounded-md pr-8 pl-2.5 outline-none focus-visible:ring-2';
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

const presets = [
    { label: 'Maximum quality', quality: 100 },
    { label: 'Balanced', quality: 82 },
    { label: 'Smallest file', quality: 50 },
];

const imageDraft = z.object({
    targetKB: z.number().int().positive().max(1000000).nullable(),
    quality: imageOptions.shape.quality.unwrap(),
    lossless: z.boolean(),
    resize: imageOptions.shape.resize,
    stripMetadata: z.boolean(),
    progressive: z.boolean(),
});

function ImageForm({ format, options, close }: { format: ImageTarget; options: ImageConversionOptions | null; close: () => void }) {
    const save = useUnit($$main.imageOptionsChanged);
    const capabilities = imageCapabilities[format];
    const form = useForm({
        defaultValues: {
            targetKB: options?.encoding?.mode === 'targetSize' ? options.encoding.maxBytes / 1000 : null,
            quality: options?.encoding?.mode === 'quality' ? options.encoding.quality : 100,
            lossless: options?.encoding?.mode === 'lossless',
            ...(options?.resize && { resize: options.resize }),
            stripMetadata: options?.stripMetadata ?? false,
            progressive: options?.progressive ?? false,
        } satisfies z.infer<typeof imageDraft>,
        validators: { onSubmit: imageDraft },
        onSubmit: ({ value }) => {
            let encoding: ImageConversionOptions['encoding'];
            if (value.lossless) encoding = { mode: 'lossless' };
            else if (value.targetKB !== null) encoding = { mode: 'targetSize', maxBytes: value.targetKB * 1000 };
            else if (capabilities.quality) encoding = { mode: 'quality', quality: value.quality };
            save({
                resize: value.resize,
                encoding,
                stripMetadata: value.stripMetadata,
                progressive: capabilities.progressive ? value.progressive : undefined,
            });
            close();
        },
    });
    const { targetKB, quality, lossless, resize, progressive, stripMetadata } = useStore(form.store, (state) => state.values);

    const preset = presets.find((item) => item.quality === quality);

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                void form.handleSubmit();
            }}
            className="no-drag accent-primary flex flex-col gap-4 text-base"
        >
            {capabilities.quality && !lossless && (
                <div className="flex items-center gap-2">
                    <label className="mr-auto" htmlFor="compression">
                        Compression
                    </label>
                    <div className="relative">
                        <select
                            id="compression"
                            className={selectClass}
                            value={targetKB !== null ? 'target' : (preset?.label ?? 'Custom')}
                            onChange={(event) => {
                                const selected = event.target.value;
                                form.setFieldValue('targetKB', selected === 'target' ? 500 : null);
                                const match = presets.find((item) => item.label === selected);
                                if (match) form.setFieldValue('quality', match.quality);
                            }}
                        >
                            {presets.map((item) => (
                                <option key={item.label}>{item.label}</option>
                            ))}
                            {!preset && <option>Custom</option>}
                            {capabilities.targetSize && <option value="target">Target size</option>}
                        </select>
                        <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2" />
                    </div>
                </div>
            )}
            {targetKB !== null && (
                <label htmlFor="target-size" className="flex items-center gap-2">
                    <span className="mr-auto">Maximum per image</span>
                    <Input
                        id="target-size"
                        className="w-24 text-right tabular-nums"
                        type="number"
                        min={1}
                        max={1000000}
                        required
                        value={targetKB || ''}
                        onChange={(event) => form.setFieldValue('targetKB', Number(event.target.value))}
                    />
                    KB
                </label>
            )}
            {capabilities.quality && !lossless && targetKB === null && (
                <label className="flex items-center gap-4">
                    Quality
                    <input
                        className="peer m-0 min-w-0 flex-1 outline-none"
                        aria-label="Quality"
                        type="range"
                        min="1"
                        max="100"
                        value={quality}
                        onChange={(event) => form.setFieldValue('quality', event.target.valueAsNumber)}
                    />
                    <span className="peer-focus-visible:text-primary w-10 text-right tabular-nums peer-focus-visible:font-semibold">{quality}%</span>
                </label>
            )}
            {capabilities.lossless && targetKB === null && (
                <label className="flex items-center gap-2">
                    <input type="checkbox" checked={lossless} onChange={(e) => form.setFieldValue('lossless', e.target.checked)} />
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
                        className={selectClass}
                        value={resize?.mode ?? 'original'}
                        onChange={(e) => form.setFieldValue('resize', initialResize(e.target.value))}
                    >
                        <option value="original">Original</option>
                        <option value="width">Width</option>
                        <option value="height">Height</option>
                        <option value="fit">Fit within</option>
                        <option value="percentage">Scale</option>
                    </select>
                    <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2" />
                </div>
                {resize && <Dimensions resize={resize} onChange={(value) => form.setFieldValue('resize', value)} />}
            </div>
            {capabilities.progressive && (
                <label className="flex items-center gap-2">
                    <input type="checkbox" checked={progressive} onChange={(e) => form.setFieldValue('progressive', e.target.checked)} />
                    Progressive JPEG
                </label>
            )}
            <label className="flex items-center gap-2">
                <input type="checkbox" checked={stripMetadata} onChange={(e) => form.setFieldValue('stripMetadata', e.target.checked)} />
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

function initialResize(mode: string): ImageResize | undefined {
    switch (mode) {
        case 'width':
        case 'height':
            return { mode, pixels: 0 };
        case 'fit':
            return { mode, width: 0, height: 0 };
        case 'percentage':
            return { mode, value: 0 };
    }
}

function Dimensions({ resize, onChange }: { resize: ImageResize; onChange: (value: ImageResize) => void }) {
    function dimension(label: string, value: number, update: (pixels: number) => void) {
        return (
            <Input
                aria-label={label}
                className={dimensionClass}
                type="number"
                required
                min={1}
                max={resize.mode === 'percentage' ? 100 : 65535}
                value={value || ''}
                onChange={(event) => update(Number(event.target.value))}
            />
        );
    }

    return (
        <div className="flex items-center gap-1.5">
            {resize.mode === 'fit' ? (
                <>
                    {dimension('Width', resize.width, (width) => onChange({ ...resize, width }))}×{dimension('Height', resize.height, (height) => onChange({ ...resize, height }))}
                </>
            ) : resize.mode === 'percentage' ? (
                dimension('Percentage', resize.value, (value) => onChange({ mode: 'percentage', value }))
            ) : (
                dimension(resize.mode === 'width' ? 'Width' : 'Height', resize.pixels, (pixels) => onChange({ ...resize, pixels }))
            )}
            <span className="text-muted text-sm">{resize.mode === 'percentage' ? '%' : 'px'}</span>
        </div>
    );
}

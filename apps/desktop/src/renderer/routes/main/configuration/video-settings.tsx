import { useId } from 'react';
import { videoCapabilities, videoOptions, type VideoOptions, type VideoTarget } from '@moonvert/engine/video-settings';
import { useForm, useStore } from '@tanstack/react-form';
import { useUnit } from 'effector-react';
import { Input } from 'renderer/components/ui/input';
import { Button } from 'renderer/components/ui/button';
import { $$main } from '../model';
import { SettingsDialog, SettingsSelect } from './settings-dialog';

export function VideoSettingsDialog({ format }: { format: VideoTarget }) {
    const options = useUnit($$main.$videoOptions);
    return (
        <SettingsDialog group="videos" format={format} configured={!!options}>
            {(close) => <VideoForm format={format} options={options} close={close} />}
        </SettingsDialog>
    );
}

const qualityLabels = { maximum: 'Maximum quality', balanced: 'Balanced', smallest: 'Smallest file', targetSize: 'Target size' };

function VideoForm({ format, options, close }: { format: VideoTarget; options: VideoOptions | null; close: () => void }) {
    const save = useUnit($$main.videoOptionsChanged);
    const capabilities = videoCapabilities[format];
    const form = useForm({
        defaultValues: (options ?? {}) satisfies VideoOptions,
        validators: { onSubmit: videoOptions },
        onSubmit: ({ value }) => {
            save(Object.values(value).some(Boolean) ? value : null);
            close();
        },
    });
    const { quality, maxBytes, resolution, frameRate, removeAudio } = useStore(form.store, (state) => state.values);
    return (
        <form
            className="no-drag accent-primary flex flex-col gap-4 text-base"
            onSubmit={(event) => {
                event.preventDefault();
                void form.handleSubmit();
            }}
        >
            <VideoChoice
                label="Quality"
                fallback="Default"
                choices={[...capabilities.quality, 'targetSize'] as const}
                value={maxBytes === undefined ? quality : 'targetSize'}
                describe={(preset) => qualityLabels[preset]}
                onChange={(value) => {
                    form.setFieldValue('quality', value === 'targetSize' ? undefined : value);
                    form.setFieldValue('maxBytes', value === 'targetSize' ? 25_000_000 : undefined);
                }}
            />
            {maxBytes !== undefined && (
                <label htmlFor="video-target-size" className="flex items-center gap-2">
                    <span className="mr-auto">Maximum per video</span>
                    <Input
                        id="video-target-size"
                        className="w-24 text-right tabular-nums"
                        type="number"
                        min={0.01}
                        max={1000000}
                        step={0.01}
                        required
                        value={Number.isNaN(maxBytes) ? '' : maxBytes / 1_000_000}
                        onChange={(event) => form.setFieldValue('maxBytes', Math.round(event.target.valueAsNumber * 1_000_000))}
                    />
                    MB
                </label>
            )}
            <VideoChoice
                label="Resolution"
                fallback="Original"
                choices={capabilities.resolution}
                value={resolution}
                describe={(height) => (height === 2160 ? 'Up to 4K' : `Up to ${height}p`)}
                onChange={(value) => form.setFieldValue('resolution', value)}
            />
            <VideoChoice
                label="Frame rate"
                fallback="Original"
                choices={capabilities.frameRate}
                value={frameRate}
                describe={(rate) => `Up to ${rate} fps`}
                onChange={(value) => form.setFieldValue('frameRate', value)}
            />
            <label className="border-border-muted flex items-center gap-2 border-y py-4">
                <input type="checkbox" checked={removeAudio ?? false} onChange={(e) => form.setFieldValue('removeAudio', e.target.checked)} /> Remove audio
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
                    Apply to videos
                </Button>
            </div>
        </form>
    );
}

type VideoChoiceProps<T extends number | string> = {
    label: string;
    fallback: string;
    choices: readonly T[];
    value: T | undefined;
    describe: (value: T) => string;
    onChange: (value: T | undefined) => void;
};

function VideoChoice<T extends number | string>({ label, fallback, choices, value, describe, onChange }: VideoChoiceProps<T>) {
    const id = useId();
    return (
        <div className="flex items-center justify-between">
            <label htmlFor={id}>{label}</label>
            <SettingsSelect id={id} value={value ?? ''} onChange={(event) => onChange(choices.find((choice) => String(choice) === event.target.value))}>
                <option value="">{fallback}</option>
                {choices.map((choice) => (
                    <option key={choice} value={choice}>
                        {describe(choice)}
                    </option>
                ))}
            </SettingsSelect>
        </div>
    );
}

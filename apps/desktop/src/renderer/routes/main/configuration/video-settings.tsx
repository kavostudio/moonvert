import { videoCapabilities, videoOptions, type VideoOptions, type VideoTarget } from '@moonvert/engine/video-settings';
import { useForm, useStore } from '@tanstack/react-form';
import { useUnit } from 'effector-react';
import { Button } from 'renderer/components/ui/button';
import { $$main } from '../model';
import { SettingsDialog, SettingsChoice, TargetSizeInput } from './settings-dialog';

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
            <SettingsChoice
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
            {maxBytes !== undefined && <TargetSizeInput unit="video" maxBytes={maxBytes} onChange={(size) => form.setFieldValue('maxBytes', size)} />}
            <SettingsChoice
                label="Resolution"
                fallback="Original"
                choices={capabilities.resolution}
                value={resolution}
                describe={(height) => (height === 2160 ? 'Up to 4K' : `Up to ${height}p`)}
                onChange={(value) => form.setFieldValue('resolution', value)}
            />
            <SettingsChoice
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

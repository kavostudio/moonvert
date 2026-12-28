import { audioCapabilities, audioSettingsFor, type AudioOptions, type AudioTarget } from '@moonvert/engine/audio-settings';
import { useForm, useStore } from '@tanstack/react-form';
import { useUnit } from 'effector-react';
import { Button } from 'renderer/components/ui/button';
import { $$main } from '../model';
import { SettingsDialog, SettingsChoice, TargetSizeInput } from './settings-dialog';

export function AudioSettingsDialog({ format }: { format: AudioTarget }) {
    const options = useUnit($$main.$audioOptions);
    return (
        <SettingsDialog group="audio" format={format} configured={!!options}>
            {(close) => <AudioForm format={format} options={options} close={close} />}
        </SettingsDialog>
    );
}

function AudioForm({ format, options, close }: { format: AudioTarget; options: AudioOptions | null; close: () => void }) {
    const save = useUnit($$main.audioOptionsChanged);
    const capabilities = audioCapabilities[format];
    const form = useForm({
        defaultValues: (options ?? {}) satisfies AudioOptions,
        validators: { onSubmit: audioSettingsFor(format) },
        onSubmit: ({ value }) => {
            save(Object.values(value).some(Boolean) ? value : null);
            close();
        },
    });
    const { bitrate, maxBytes, sampleRate, channels } = useStore(form.store, (state) => state.values);
    return (
        <form
            className="no-drag accent-primary flex flex-col gap-4 text-base"
            onSubmit={(event) => {
                event.preventDefault();
                void form.handleSubmit();
            }}
        >
            {capabilities.targetSize && (
                <SettingsChoice
                    label="Quality"
                    fallback="Default"
                    choices={[...capabilities.bitrates, 'targetSize'] as const}
                    value={maxBytes === undefined ? bitrate : 'targetSize'}
                    describe={(rate) => {
                        if (rate === 'targetSize') return 'Target size';
                        if (rate === capabilities.bitrates.at(-1)) return `High · ${rate} kbps`;
                        if (rate === 128) return 'Balanced · 128 kbps';
                        if (rate === 64) return 'Small · 64 kbps';
                        return `${rate} kbps`;
                    }}
                    onChange={(value) => {
                        form.setFieldValue('bitrate', value === 'targetSize' ? undefined : value);
                        form.setFieldValue('maxBytes', value === 'targetSize' ? 5_000_000 : undefined);
                    }}
                />
            )}
            {maxBytes !== undefined && <TargetSizeInput unit="audio file" maxBytes={maxBytes} onChange={(size) => form.setFieldValue('maxBytes', size)} />}
            {capabilities.sampleRates.length > 1 && (
                <SettingsChoice
                    label="Sample rate"
                    fallback="Default"
                    choices={capabilities.sampleRates}
                    value={sampleRate}
                    describe={(rate) => `${rate / 1000} kHz`}
                    onChange={(value) => form.setFieldValue('sampleRate', value)}
                />
            )}
            <SettingsChoice
                label="Channels"
                fallback="Default"
                choices={[1, 2] as const}
                value={channels}
                describe={(count) => (count === 1 ? 'Mono' : 'Stereo')}
                onChange={(value) => form.setFieldValue('channels', value)}
            />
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
                    Apply to audio
                </Button>
            </div>
        </form>
    );
}

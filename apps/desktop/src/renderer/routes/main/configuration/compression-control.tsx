import { pdfCapabilities } from '@moonvert/engine/pdf-settings';
import { defaultLimit, limitBytes, type Compression } from './compression';
import type { FileGroup } from './helpers';
import { SettingsSelect } from './settings-dialog';
import { $$configuration } from './model';

const labels = { high: 'High quality', balanced: 'Balanced', smallest: 'Smallest file' };

export function CompressionControl({ group, value }: { group: FileGroup; value: Compression }) {
    const change = (compression: Compression) => $$configuration.compressionChanged({ group, compression });
    const invalid = 'amount' in value && !limitBytes(value);
    return (
        <div className="no-drag flex flex-col items-center gap-[12px] text-sm text-white">
            <div className="flex h-8 items-center gap-2">
                {group === 'pdf' ? (
                    <SettingsSelect
                        aria-label="PDF compression"
                        value={'quality' in value ? value.quality : 'target'}
                        onChange={(event) => {
                            const quality = pdfCapabilities.quality.find((item) => item === event.target.value);
                            change(quality ? { quality } : defaultLimit(group));
                        }}
                    >
                        <option value="target">Maximum per PDF</option>
                        {pdfCapabilities.quality.map((quality) => (
                            <option key={quality} value={quality}>
                                {labels[quality]}
                            </option>
                        ))}
                    </SettingsSelect>
                ) : (
                    <label htmlFor="compression-size">Maximum size</label>
                )}
                {'amount' in value && (
                    <div className="bg-terciary focus-within:bg-primary/40 flex h-8 items-center rounded-md">
                        <input
                            id="compression-size"
                            type="number"
                            step="any"
                            min="0"
                            required
                            aria-label="Maximum size per file"
                            aria-invalid={invalid}
                            value={value.amount}
                            onChange={(event) => change({ ...value, amount: event.target.value })}
                            className="w-16 bg-transparent pl-2 text-right tabular-nums outline-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <SettingsSelect
                            aria-label="Size unit"
                            className="h-8 appearance-none bg-transparent pr-7 pl-2 outline-none"
                            value={value.unit}
                            onChange={(event) => change({ ...value, unit: event.target.value === 'KB' ? 'KB' : 'MB' })}
                        >
                            <option>KB</option>
                            <option>MB</option>
                        </SettingsSelect>
                    </div>
                )}
            </div>
            <p className="text-[12px] leading-4 text-white/75" aria-live="polite">
                {invalid ? 'Enter a positive file size.' : group === 'pdf' ? 'Signed, encrypted and fillable PDFs are unsupported.' : 'Per file · Keeps the original format'}
            </p>
        </div>
    );
}

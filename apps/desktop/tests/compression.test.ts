import assert from 'node:assert/strict';
import test from 'node:test';
import { $$main } from '../src/renderer/routes/main/model';
import { $$configuration } from '../src/renderer/routes/main/configuration/model';
import { limitBytes, supportsCompression } from '../src/renderer/routes/main/configuration/compression';

test('size limits use decimal units and reject invalid byte counts', () => {
    assert.equal(limitBytes({ amount: '1.25', unit: 'MB' }), 1250000);
    assert.equal(limitBytes({ amount: '500', unit: 'KB' }), 500000);
    for (const amount of ['', '0', '-1', 'Infinity', '1e100', '0.0000001']) {
        assert.equal(limitBytes({ amount, unit: 'MB' }), null);
    }
});

test('Compress requires a same-format encoder with target size support', () => {
    for (const format of ['jpg', 'jpeg', 'webp', 'mov', 'mp4', 'mp3', 'pdf'] as const) assert.ok(supportsCompression(format));
    for (const format of ['png', 'heic', 'wav', 'flac', 'mkv', 'docx'] as const) assert.ok(!supportsCompression(format));
});

test('compression keeps each format and switching back restores the conversion settings', (t) => {
    t.after(() => $$main.resetWizard());
    $$main.addFiles((['jpg', 'webp'] as const).map((format) => ({ id: format, name: format, size: 900000, path: `input.${format}`, state: 'idle', format })));
    $$configuration.initialize();
    $$configuration.setTargetFormat({ group: 'images', format: 'png' });
    $$main.imageOptionsChanged({ stripMetadata: true });
    const formats = () => $$main.$appState.getState().files.map((file) => file.state === 'ready' && file.targetFormat);
    const setLimit = (amount: string) => $$configuration.compressionChanged({ group: 'images', compression: { amount, unit: 'KB' } });
    setLimit('');
    assert.equal($$configuration.$canProceedToNextStep.getState(), false);
    setLimit('250');
    assert.equal($$configuration.$canProceedToNextStep.getState(), true);
    assert.deepEqual(formats(), ['jpg', 'webp']);
    $$configuration.compressionChanged({ group: 'images', compression: null });
    assert.deepEqual(formats(), ['png', 'png']);
    assert.ok($$main.$appState.getState().files.every((file) => !file.compression));
    assert.deepEqual($$main.$imageOptions.getState(), { stripMetadata: true });
});

test('PDF export and video compression remain independent across wizard steps', (t) => {
    t.after(() => $$main.resetWizard());
    $$main.addFiles((['pdf', 'mp4'] as const).map((format) => ({ id: format, name: format, size: 900000, path: `input.${format}`, state: 'idle', format })));
    $$configuration.initialize();
    $$configuration.setTargetFormat({ group: 'pdf', format: 'webp' });
    $$configuration.compressionChanged({ group: 'pdf', compression: { quality: 'balanced' } });
    $$configuration.nextStep();
    $$configuration.compressionChanged({ group: 'videos', compression: { amount: '10', unit: 'MB' } });
    $$configuration.previousStep();
    $$configuration.compressionChanged({ group: 'pdf', compression: null });
    const [pdf, video] = $$main.$appState.getState().files;
    assert.ok(pdf.state === 'ready' && pdf.targetFormat === 'webp' && !pdf.compression);
    assert.ok(video.state === 'ready' && video.targetFormat === 'mp4');
    assert.deepEqual(video.compression, { amount: '10', unit: 'MB' });
    $$configuration.nextStep();
    $$configuration.compressionChanged({ group: 'videos', compression: null });
    assert.equal($$configuration.$canProceedToNextStep.getState(), false);
    assert.equal($$main.$appState.getState().files[1].state, 'idle');
});

import { cropSize } from '@moonvert/engine/image-settings';
import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustCrop, outputSize, preset, flipImage, originalImage, rotateImage } from '../src/renderer/routes/main/configuration/image-edits';
import { $$configuration } from '../src/renderer/routes/main/configuration/model';
import { $$main } from '../src/renderer/routes/main/model';

test('rotating or flipping a cropped image keeps the selected region', () => {
    const crop = { ...originalImage, left: 10, top: 15, bottom: 20, resize: { mode: 'width' as const, pixels: 50 } };
    const rotated = rotateImage(crop);
    assert.deepEqual(rotated, { ...crop, resize: { mode: 'height', pixels: 50 }, turns: 1, left: 20, top: 10, right: 15, bottom: 0 });
    assert.deepEqual(rotateImage(rotateImage(rotateImage(rotated))), crop);
    const mirrored = flipImage(crop, 'horizontal');
    assert.equal(mirrored.right, 10);
    assert.equal(rotateImage(mirrored).turns, 3);
    assert.deepEqual(flipImage(mirrored, 'horizontal'), crop);
    assert.deepEqual(flipImage(crop, 'vertical'), flipImage(rotateImage(rotated), 'horizontal'));
});

test('undo restores the prior image and a new input clears the edit history', () => {
    const draft = rotateImage(originalImage);
    $$configuration.imageChanged(draft);
    $$configuration.imageChanged(originalImage);
    $$configuration.undoImage();
    assert.deepEqual($$configuration.$imageHistory.getState().past.at(-1), draft);
    $$configuration.redoImage();
    assert.deepEqual($$configuration.$imageHistory.getState().past.at(-1), originalImage);
    $$main.addFiles([{ id: 'other', path: '/other.png', name: 'other.png', size: 10, format: 'png', state: 'idle' }]);
    assert.deepEqual($$configuration.$imageHistory.getState(), { past: [originalImage], future: [] });
});

test('locked crop fits the image, moves within bounds and resizes proportionally', () => {
    const size = { width: 1200, height: 1200 };
    const crop = preset(originalImage, size, '4:3');
    assert.deepEqual(cropSize(crop, size), { width: 1200, height: 900 });
    const smaller = adjustCrop(crop, size, 'se', -20, -5);
    const moved = adjustCrop(smaller, size, 'move', 90, -100);
    assert.equal(moved.top, 0);
    assert.equal(moved.right, 0);
    assert.deepEqual(cropSize(moved, size), { width: 960, height: 720 });
    assert.deepEqual(outputSize(cropSize(moved, size), { mode: 'width', pixels: 320 }), { width: 320, height: 240 });
    assert.equal(rotateImage(moved).ratio, '3:4');
});

test('moving a selection across fractional pixel boundaries preserves its size', () => {
    const size = { width: 356, height: 356 };
    const draft = preset(originalImage, size, '4:3');
    assert.deepEqual(cropSize(draft, size), { width: 356, height: 267 });
    assert.deepEqual(cropSize(adjustCrop(draft, size, 'move', 0, 1.3), size), cropSize(draft, size));
});

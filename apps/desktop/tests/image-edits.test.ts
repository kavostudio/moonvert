import assert from 'node:assert/strict';
import test from 'node:test';
import { flipImage, originalImage, rotateImage } from '../src/renderer/routes/main/configuration/image-edits';
import { $$configuration } from '../src/renderer/routes/main/configuration/model';
import { $$main } from '../src/renderer/routes/main/model';

test('rotating or flipping a cropped image keeps the selected region', () => {
    const crop = { ...originalImage, left: 10, top: 15, bottom: 20, scale: 50 };
    const rotated = rotateImage(crop);
    assert.deepEqual(rotated, { ...crop, turns: 1, left: 20, top: 10, right: 15, bottom: 0 });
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
    assert.deepEqual($$configuration.$imageHistory.getState().at(-1), draft);
    $$main.addFiles([{ id: 'other', path: '/other.png', name: 'other.png', size: 10, format: 'png', state: 'idle' }]);
    assert.deepEqual($$configuration.$imageHistory.getState(), [originalImage]);
});

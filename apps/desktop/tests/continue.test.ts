import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, readdir, rm, writeFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { reuseOutputs } from '../src/main/ipc/output';
import { $$main } from '../src/renderer/routes/main/model';
import type { OutputFile } from '../src/shared/ipc/ipc-config';

test('reuse keeps duplicate names separate without copying data or removing previous outputs', async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'moonvert continue '));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const files = ['one', 'two'].map((fileId) => ({ fileId, tempPath: join(dir, fileId + '.png'), suggestedFileName: 'a photo.png', sourcePath: '/Pictures/a photo.jpg' }));
    await writeFile(files[0].tempPath, 'first');
    await assert.rejects(reuseOutputs(dir, files));
    assert.deepEqual(await readdir(dir), ['one.png']);
    await writeFile(files[1].tempPath, 'second');
    const inputs = await reuseOutputs(dir, files);
    assert.notEqual(inputs[0].path, inputs[1].path);
    for (const [i, input] of inputs.entries()) {
        assert.equal(basename(input.path), 'a photo.png');
        assert.equal(input.originalPath, files[i].sourcePath);
        assert.equal((await stat(input.path)).ino, (await stat(files[i].tempPath)).ino);
        assert.equal(await readFile(input.path, 'utf8'), i ? 'second' : 'first');
    }
});

test('continue starts fresh with supported results only and Back restores saved results without auto-saving twice', async (t) => {
    let saves = 0;
    const reused: OutputFile[][] = [];
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: {
            App: {
                window: { setSize: async () => {} },
                file: {
                    saveAllToFolder: async () => {
                        saves++;
                        return { savedPaths: { a: '/out/a.png' } };
                    },
                    reuseOutputs: async (files: OutputFile[]) => {
                        reused.push(files);
                        return files.map((f) => ({ name: f.suggestedFileName, path: '/temp/' + f.suggestedFileName, originalPath: f.sourcePath, size: 72 }));
                    },
                },
            },
        },
    });
    t.after(() => {
        $$main.resetWizard();
        Reflect.deleteProperty(globalThis, 'window');
    });
    $$main.addFiles(
        ['a', 'b', 'c'].map((id) => ({ id, name: id + '.pdf', path: '/in/' + id + '.pdf', size: 200, format: 'pdf', targetFormat: 'png', state: 'converting', progress: 0 })),
    );
    $$main.navigateTo('processing');
    $$main.pdfExportOptionsChanged({ pages: '1' });
    for (const fileId of ['a', 'b', 'c']) {
        const name = fileId === 'b' ? 'b.zip' : fileId + '.png';
        $$main.updateFileProgress({ fileId, progress: { fileId, status: 'completed', progress: 100, tempPath: '/temp/id-' + name, suggestedFileName: name, fileSize: 72 } });
    }
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    await settle();
    $$main.navigateTo('complete');
    assert.equal($$main.$continueCount.getState(), 2);
    $$main.continueRequested();
    $$main.continueRequested();
    await settle();
    assert.equal(reused.length, 1);
    const { files, currentScreen } = $$main.$appState.getState();
    assert.equal(currentScreen, 'configuration');
    assert.deepEqual(
        files.map((f) => [f.name, f.format, f.size, f.originalPath, f.state]),
        [
            ['a.png', 'png', 72, '/in/a.pdf', 'idle'],
            ['c.png', 'png', 72, '/in/c.pdf', 'idle'],
        ],
    );
    assert.notEqual(files[0].id, 'a');
    assert.equal($$main.$pdfExportOptions.getState(), null);
    assert.deepEqual($$main.$savedPaths.getState(), {});
    $$main.returnToResults();
    assert.equal($$main.$appState.getState().currentScreen, 'complete');
    assert.equal($$main.$outputs.getState().length, 3);
    assert.deepEqual($$main.$savedPaths.getState(), { a: '/out/a.png' });
    assert.equal(saves, 1);
    $$main.continueRequested();
    $$main.resetWizard();
    await settle();
    assert.equal($$main.$appState.getState().currentScreen, 'home');
    assert.equal($$main.$canReturn.getState(), false);
});

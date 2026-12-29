import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { copyOutput, destination, outputFolder } from '../src/main/ipc/output';
import { $$main } from '../src/renderer/routes/main/model';
import type { SaveAllToFolderRequest } from '../src/shared/ipc/ipc-config';

test('preserve names and never replace an existing file, even for concurrent exports', async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'moonvert save '));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const name = '4 - Röll With It 🎵.mp3';
    const source = join(folder, 'temporary-id');
    await writeFile(source, 'converted');
    assert.equal(await copyOutput(source, folder, name), join(folder, name));
    await writeFile(join(folder, name), 'original');
    await Promise.all([copyOutput(source, folder, name), copyOutput(source, folder, name)]);
    assert.equal(await readFile(join(folder, name), 'utf8'), 'original');
    assert.deepEqual((await readdir(folder)).map((n) => n.normalize()).sort(), [name, '4 - Röll With It 🎵 (1).mp3', '4 - Röll With It 🎵 (2).mp3', 'temporary-id'].sort());
    for (const invalid of ['..', '../file', '/file', '']) await assert.rejects(copyOutput(source, folder, invalid));
});

test('same-folder output respects each source and skips temporary drops', () => {
    const folder = (source?: string) => outputFolder({ kind: 'original' }, source, '/Downloads', '/tmp/drops');
    assert.equal(folder('/Albums/file.wav'), '/Albums');
    assert.equal(folder('/Other/file.wav'), '/Other');
    assert.equal(folder('/tmp/drops/file.wav'), null);
    assert.equal(folder(), null);
    assert.equal(outputFolder({ kind: 'downloads' }, undefined, '/Downloads', '/tmp/drops'), '/Downloads');
    assert.equal(outputFolder({ kind: 'custom', folder: '/Export' }, undefined, '/Downloads', '/tmp/drops'), '/Export');
    assert.equal(outputFolder({ kind: 'ask' }, undefined, '/Downloads', '/tmp/drops'), null);
    assert.equal(destination.safeParse({ kind: 'custom', folder: 'relative' }).success, false);
});

test('auto-save runs once per finished batch and Save Remaining only retries unsaved files', async (t) => {
    const requests: SaveAllToFolderRequest[] = [];
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: {
            App: {
                window: { setSize: async () => {} },
                file: {
                    saveAllToFolder: async (request: SaveAllToFolderRequest) => {
                        requests.push(request);
                        return { savedPaths: { a: '/out/a compressed.jpg' } };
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
        ['a', 'b'].map((id) => ({
            id,
            name: `${id}.jpg`,
            size: 150,
            path: `/in/${id}.jpg`,
            state: 'converting',
            progress: 0,
            format: 'jpg',
            targetFormat: 'jpg',
            compression: { amount: '10', unit: 'KB' },
        })),
    );
    $$main.navigateTo($$main.Screens.Processing);
    const finish = (id: string) =>
        $$main.updateFileProgress({
            fileId: id,
            progress: { status: 'completed', fileId: id, progress: 100, tempPath: `/tmp/${id}`, suggestedFileName: `${id}.jpg`, fileSize: 110 },
        });
    finish('a');
    assert.equal(requests.length, 0);
    finish('b');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(requests.length, 1);
    assert.equal(requests[0].automatic, true);
    assert.deepEqual(
        requests[0].files.map((f) => f.suggestedFileName),
        ['a compressed.jpg', 'b compressed.jpg'],
    );
    $$main.saveAs();
    assert.deepEqual(
        requests[1].files.map((f) => f.fileId),
        ['b'],
    );
    assert.equal(requests[1].automatic, false);
    $$main.resetWizard();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual($$main.$savedPaths.getState(), {});
});

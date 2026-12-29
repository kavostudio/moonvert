import assert from 'node:assert/strict';
import test from 'node:test';
import { pdfPageEdits } from '@moonvert/engine/pdf-settings';
import { editPages, initialDraft, outputPages } from '../src/renderer/routes/main/configuration/page-edits';

test('range extraction follows the edited order and produces one PDF', () => {
    let draft = editPages(initialDraft(4), { type: 'split', index: 2 });
    draft = editPages(draft, { type: 'move', index: 3, to: 1 });
    assert.deepEqual(
        draft.pages.map((p) => p.splitBefore),
        [false, false, true, false],
    );
    draft = editPages(draft, { type: 'select', index: 1, range: false });
    draft = editPages(draft, { type: 'select', index: 3, range: true });
    assert.deepEqual(outputPages(draft), [
        { index: 3, rotation: 0, splitBefore: false },
        { index: 1, rotation: 0, splitBefore: false },
    ]);
});
test('removing the first page of a part keeps the split and prevents an empty document', () => {
    let draft = editPages(initialDraft(4), { type: 'split', index: 1 });
    draft = editPages(draft, { type: 'select', index: 1, range: false });
    draft = editPages(draft, { type: 'remove' });
    assert.deepEqual(
        draft.pages.map((p) => p.splitBefore),
        [false, true, false],
    );
    const all = editPages(draft, { type: 'all' });
    assert.equal(editPages(all, { type: 'remove' }), all);
});
test('rotation applies to the selection and wraps after four turns', () => {
    let draft = initialDraft(2);
    for (const expected of [90, 180, 270, 0]) {
        draft = editPages(draft, { type: 'select', index: 1, range: false });
        draft = editPages(draft, { type: 'rotate' });
        assert.deepEqual(
            draft.pages.map((p) => p.rotation),
            [0, expected],
        );
    }
});
test('page plans reject invalid indices, rotations, duplicates and empty parts', () => {
    const [page] = initialDraft(1).pages;
    for (const pages of [[], [page, page], [{ ...page, index: -1 }], [{ ...page, rotation: 45 }], [{ ...page, splitBefore: true }]])
        assert.equal(pdfPageEdits.safeParse(pages).success, false);
});

test('a stale page edit cannot replace the current file list', async (t) => {
    const { $$main } = await import('../src/renderer/routes/main/model');
    t.after(() => $$main.resetWizard());
    $$main.addFiles(['one', 'two'].map((id) => ({ id, name: id, format: 'pdf', state: 'idle', size: 10, path: `${id}.pdf` })));
    $$main.navigateTo($$main.Screens.Configuration);
    $$main.editPdf({ fileId: 'one', pages: initialDraft(1).pages });
    assert.equal($$main.$appState.getState().currentScreen, $$main.Screens.Configuration);
    assert.equal($$main.$appState.getState().files.length, 2);
});

test('PDF edits and undo survive Back and cancellation but reset for a new file', async (t) => {
    const { $$main } = await import('../src/renderer/routes/main/model');
    const { $$configuration: config } = await import('../src/renderer/routes/main/configuration/model');
    t.after(() => $$main.resetWizard());
    const file = { id: 'a', name: 'a.pdf', path: '/a.pdf', format: 'pdf', size: 10, state: 'idle' } as const;
    $$main.addFiles([file]);
    $$main.navigateTo($$main.Screens.Configuration);
    config.initialize();
    config.editingChanged(file.id);
    config.pagesLoaded({ fileId: file.id, count: 3 });
    config.pageAction({ type: 'select', index: 1, range: false });
    config.pageAction({ type: 'rotate' });
    config.pageAction({ type: 'split', index: 2 });
    const before = config.$pageSession.getState();
    for (const cancel of [true, false]) {
        $$main.navigateTo($$main.Screens.Processing);
        if (cancel) $$main.cancelAllConversions();
        else {
            $$main.navigateTo($$main.Screens.Complete);
            $$main.navigateTo($$main.Screens.Configuration);
        }
        config.initialize();
        config.pagesLoaded({ fileId: file.id, count: 3 });
        assert.equal(config.$editingId.getState(), file.id);
        assert.deepEqual(config.$pageSession.getState(), before);
    }
    config.pageAction({ type: 'undo' });
    assert.equal(config.$pageSession.getState()?.draft.pages[2].splitBefore, false);
    assert.equal(config.$pageSession.getState()?.draft.pages[1].rotation, 90);
    $$main.resetWizard();
    $$main.addFiles([{ ...file, id: 'b' }]);
    assert.equal(config.$pageSession.getState(), null);
    assert.equal(config.$editingId.getState(), null);
});

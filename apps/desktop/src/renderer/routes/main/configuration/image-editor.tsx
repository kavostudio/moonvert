import { cropSize } from '@moonvert/engine/image-settings';
import { useEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react';
import { useUnit } from 'effector-react';
import { useForm } from '@tanstack/react-form';
import { FlipHorizontal2, FlipVertical2, RotateCw, RotateCcw, Undo2, Redo2, Crop, Scaling, ChevronDown, LockKeyhole } from 'lucide-react';
import { Popover, PopoverTrigger, PopoverContent } from 'renderer/components/ui/popover';
import { ScreenWrapper } from 'renderer/components/screen-wrapper';
import { Input } from 'renderer/components/ui/input';
import { adjustCrop, corners, outputSize, flipImage, originalImage, rotateImage, preset, ratios, type ImageDraft, type Handle, type Size } from './image-edits';
import { $$configuration } from './model';
import './image-editor.css';

export function useImageEditor(path?: string) {
    const { past, future } = useUnit($$configuration.$imageHistory);
    const draft = past.at(-1) ?? originalImage;
    const [preview, setPreview] = useState<{ path: string; image: { src: string; pixels: Size } | null }>();
    useEffect(() => {
        if (!path) return;
        let active = true;
        window.App.file
            .previewPage({ path, index: 0 })
            .catch(() => null)
            .then((result) => {
                if (active) setPreview({ path, image: result?.pixels ? { src: `data:image/jpeg;base64,${result.jpeg}`, pixels: result.pixels } : null });
            });
        return () => {
            active = false;
        };
    }, [path]);
    const image = preview?.path === path ? preview?.image : undefined;
    const changed = !!(draft.turns || draft.mirrored || draft.left || draft.right || draft.top || draft.bottom || draft.resize);
    return { image, draft, canSave: !!image && changed, canUndo: past.length > 1, canRedo: future.length > 0 };
}

type Editor = ReturnType<typeof useImageEditor>;
const change = $$configuration.imageChanged;
function ResizeForm({ draft, size, close }: { draft: ImageDraft; size: Size; close: () => void }) {
    const lastEdited = useRef<'width' | 'height'>(draft.resize?.mode ?? 'width');
    const form = useForm({
        defaultValues: outputSize(size, draft.resize) satisfies Size,
        onSubmit: ({ value }) => {
            const mode = lastEdited.current;
            change({ ...draft, resize: value[mode] === size[mode] ? undefined : { mode, pixels: value[mode] } });
            close();
        },
    });
    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                void form.handleSubmit();
            }}
        >
            <strong>Output size</strong>
            <div className="my-3 flex items-end gap-2">
                {(['width', 'height'] as const).map((mode) => {
                    const other = mode === 'width' ? 'height' : 'width';
                    return (
                        <form.Field key={mode} name={mode}>
                            {(field) => (
                                <label htmlFor={`image-${mode}`} className="min-w-0 flex-1 capitalize">
                                    {mode} (px)
                                    <Input
                                        id={`image-${mode}`}
                                        type="number"
                                        required
                                        min={1}
                                        max={Math.min(65535, size[mode])}
                                        className="mt-1 h-8 text-sm"
                                        value={field.state.value || ''}
                                        onChange={(event) => {
                                            const pixels = Number(event.target.value);
                                            lastEdited.current = mode;
                                            field.handleChange(pixels);
                                            form.setFieldValue(other, Math.max(1, Math.round((pixels * size[other]) / size[mode])));
                                        }}
                                    />
                                </label>
                            )}
                        </form.Field>
                    );
                })}
            </div>
            <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-xs opacity-80">
                    <LockKeyhole />
                    Proportional
                </span>
                <button className="primary" type="submit">
                    Apply
                </button>
            </div>
        </form>
    );
}

function Tools({ draft, size }: { draft: ImageDraft; size: Size }) {
    const [panel, setPanel] = useState<'crop' | 'size' | null>(null);
    return (
        <div className="image-tools">
            <Popover open={panel === 'crop'} onOpenChange={(open) => setPanel(open ? 'crop' : null)}>
                <PopoverTrigger aria-label="Crop" className="crop-trigger">
                    <Crop />
                    Crop {draft.ratio}
                    <ChevronDown />
                </PopoverTrigger>
                <PopoverContent className="image-popover" side="top" sideOffset={14}>
                    <strong>Aspect ratio</strong>
                    <div className="mt-3 grid grid-cols-3 gap-1.5">
                        {ratios.map((r) => (
                            <button
                                key={r}
                                aria-pressed={draft.ratio === r}
                                onClick={() => {
                                    change(preset(draft, size, r));
                                    setPanel(null);
                                }}
                            >
                                {r}
                            </button>
                        ))}
                    </div>
                </PopoverContent>
            </Popover>
            <Popover open={panel === 'size'} onOpenChange={(open) => setPanel(open ? 'size' : null)}>
                <PopoverTrigger>
                    <Scaling />
                    Resize
                </PopoverTrigger>
                <PopoverContent side="top" className="image-popover" sideOffset={14}>
                    <ResizeForm draft={draft} size={cropSize(draft, size)} close={() => setPanel(null)} />
                </PopoverContent>
            </Popover>
            <span className="divider" />
            <button aria-label="Rotate left" title="Rotate left" onClick={() => change(rotateImage(rotateImage(rotateImage(draft))))}>
                <RotateCcw />
            </button>
            <button aria-label="Rotate right" title="Rotate right" onClick={() => change(rotateImage(draft))}>
                <RotateCw />
            </button>
            <button aria-label="Flip horizontally" title="Flip horizontally" onClick={() => change(flipImage(draft, 'horizontal'))}>
                <FlipHorizontal2 />
            </button>
            <button aria-label="Flip vertically" title="Flip vertically" onClick={() => change(flipImage(draft, 'vertical'))}>
                <FlipVertical2 />
            </button>
        </div>
    );
}

type Gesture = { x: number; y: number; handle: Handle; bounds: DOMRect };
export function ImageEditor({ editor, name, onSave }: { editor: Editor; name: string; onSave: () => void }) {
    const { image, draft, canSave, canUndo, canRedo } = editor;
    const gesture = useRef<Gesture | null>(null);
    const [drag, setDrag] = useState<ImageDraft>();
    const current = drag ?? draft;
    const { turns, mirrored, left, top, right, bottom } = current;
    const pixels = image?.pixels;
    const size = pixels && turns % 2 ? { width: pixels.height, height: pixels.width } : pixels;
    const output = size && outputSize(cropSize(current, size), current.resize);
    function start(e: PointerEvent<HTMLButtonElement>, handle: Handle) {
        const parent = e.currentTarget.parentElement;
        if (!parent || e.button !== 0 || gesture.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        gesture.current = { x: e.clientX, y: e.clientY, handle, bounds: parent.getBoundingClientRect() };
    }
    function adjust(e: PointerEvent) {
        const g = gesture.current;
        if (!g || !size) return;
        const dx = e.clientX - g.x,
            dy = e.clientY - g.y;
        if (!dx && !dy) return;
        return adjustCrop(draft, size, g.handle, (100 * dx) / g.bounds.width, (100 * dy) / g.bounds.height);
    }
    function end() {
        gesture.current = null;
        setDrag(undefined);
    }
    function key(e: KeyboardEvent, handle: Handle) {
        if (!size || !e.key.startsWith('Arrow')) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        change(adjustCrop(draft, size, handle, (100 * dx) / size.width, (100 * dy) / size.height));
    }
    const cancel = () => $$configuration.editingChanged(null);
    return (
        <ScreenWrapper headerClassName="hidden" className="image-workspace">
            <header>
                <strong>{name}</strong>
                <div className="no-drag flex items-center">
                    <button aria-label="Undo" title="Undo" disabled={!canUndo} onClick={() => $$configuration.undoImage()}>
                        <Undo2 />
                    </button>
                    <button aria-label="Redo" title="Redo" disabled={!canRedo} onClick={() => $$configuration.redoImage()}>
                        <Redo2 />
                    </button>
                    <span className="divider" />
                    <button disabled={!canUndo && !canSave} onClick={() => change(originalImage)}>
                        Reset
                    </button>
                </div>
            </header>
            <main className="no-drag">
                {image && size ? (
                    <>
                        <div className="image-stage">
                            <div
                                className="image-photo"
                                style={{ aspectRatio: size.width / size.height, width: `min(100cqw, ${(100 * size.width) / size.height}cqh)` }}
                                onPointerMove={(e) => setDrag(adjust(e))}
                                onPointerCancel={end}
                                onLostPointerCapture={end}
                                onPointerUp={(e) => {
                                    const next = adjust(e);
                                    if (next) change(next);
                                    end();
                                }}
                            >
                                <img
                                    src={image.src}
                                    alt={name}
                                    draggable={false}
                                    style={{
                                        width: turns % 2 ? `${(100 * size.height) / size.width}%` : '100%',
                                        height: turns % 2 ? `${(100 * size.width) / size.height}%` : '100%',
                                        transform: `translate(-50%,-50%) scaleX(${mirrored ? -1 : 1}) rotate(${turns * 90}deg)`,
                                    }}
                                />
                                <button
                                    className="crop-frame"
                                    aria-label="Move crop"
                                    style={{ left: left + '%', top: top + '%', right: right + '%', bottom: bottom + '%' }}
                                    onPointerDown={(e) => start(e, 'move')}
                                    onKeyDown={(e) => key(e, 'move')}
                                />
                                {corners.map((c) => (
                                    <button
                                        key={c}
                                        className={'corner ' + c}
                                        aria-label={'Resize crop ' + c}
                                        style={{ left: (c.endsWith('w') ? left : 100 - right) + '%', top: (c.startsWith('n') ? top : 100 - bottom) + '%' }}
                                        onPointerDown={(e) => start(e, c)}
                                        onKeyDown={(e) => key(e, c)}
                                    />
                                ))}
                            </div>
                        </div>
                        <Tools draft={draft} size={size} />
                    </>
                ) : (
                    <p>{image === null ? 'Unable to preview this image. Try converting to PNG first.' : 'Loading preview…'}</p>
                )}
            </main>
            <footer className="no-drag">
                <button onClick={cancel}>Cancel</button>
                {output && (
                    <output>
                        {name.split('.').at(-1)?.toUpperCase()} · {output.width} × {output.height} px
                    </output>
                )}
                <button className="primary" disabled={!canSave || !!drag} onClick={onSave}>
                    Save Copy
                </button>
            </footer>
        </ScreenWrapper>
    );
}

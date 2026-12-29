import { useEffect, useState } from 'react';
import { useUnit } from 'effector-react';
import { FlipHorizontal2, FlipVertical2, RotateCw, Undo2 } from 'lucide-react';
import { Button } from 'renderer/components/ui/button';
import { flipImage, originalImage, rotateImage, type ImageDraft } from './image-edits';
import { $$configuration } from './model';

export function useImageEditor(path?: string) {
    const history = useUnit($$configuration.$imageHistory);
    const draft = history.at(-1) ?? originalImage;
    const [preview, setPreview] = useState<{ path: string; image: HTMLImageElement | null }>();
    useEffect(() => {
        if (!path) return;
        let active = true;
        async function load(source: string) {
            const result = await window.App.file.previewPage({ path: source, index: 0 });
            if (!result) return null;
            const image = new Image();
            image.src = `data:image/jpeg;base64,${result.jpeg}`;
            await image.decode();
            return image;
        }
        load(path)
            .catch(() => null)
            .then((image) => {
                if (active) setPreview({ path, image });
            });
        return () => {
            active = false;
        };
    }, [path]);
    const image = preview?.path === path ? preview?.image : undefined;
    const changed = !!(draft.turns || draft.mirrored || draft.left || draft.right || draft.top || draft.bottom || draft.scale !== 100);
    return { image, draft, canSave: !!image && changed, canUndo: history.length > 1 };
}
type Editor = ReturnType<typeof useImageEditor>;

export function ImageTools({ editor }: { editor: Editor }) {
    const { draft, canUndo, canSave } = editor;
    const change = $$configuration.imageChanged;
    return (
        <div className="no-drag mt-5 flex items-center gap-2">
            <Button variant="secondary" aria-label="Rotate clockwise" title="Rotate clockwise" onClick={() => change(rotateImage(draft))}>
                <RotateCw className="size-4" />
            </Button>
            <Button variant="secondary" aria-label="Flip horizontally" title="Flip horizontally" onClick={() => change(flipImage(draft, 'horizontal'))}>
                <FlipHorizontal2 className="size-4" />
            </Button>
            <Button variant="secondary" aria-label="Flip vertically" title="Flip vertically" onClick={() => change(flipImage(draft, 'vertical'))}>
                <FlipVertical2 className="size-4" />
            </Button>
            <Button variant="secondary" disabled={!canUndo} aria-label="Undo" title="Undo" onClick={() => $$configuration.undoImage()}>
                <Undo2 className="size-4" />
            </Button>
            <Button variant="secondary" disabled={!canSave} onClick={() => change(originalImage)}>
                Reset
            </Button>
        </div>
    );
}

export function ImageEditor({ editor, name }: { editor: Editor; name: string }) {
    const { image, draft } = editor;
    const [drag, setDrag] = useState<ImageDraft>();
    const current = drag ?? draft;
    if (!image) return <p className="text-muted m-auto text-sm">{image === null ? 'Unable to preview this image. Try converting it to PNG first.' : 'Loading preview…'}</p>;
    const { width, height } = image;
    const { turns, mirrored, left, right, top, bottom } = current;
    const [w, h] = turns % 2 ? [height, width] : [width, height];
    const cropWidth = (w * (100 - left - right)) / 100;
    const cropHeight = (h * (100 - top - bottom)) / 100;
    function slider(label: string, key: 'left' | 'right' | 'top' | 'bottom' | 'scale', max: number) {
        return (
            <label className="flex items-center gap-2 text-xs">
                <span className="w-10">{label}</span>
                <input
                    className="peer accent-primary min-w-0 flex-1 outline-none"
                    type="range"
                    min={key === 'scale' ? 1 : 0}
                    max={max}
                    value={current[key]}
                    onPointerDown={() => setDrag(draft)}
                    onChange={(event) => {
                        const next = { ...current, [key]: event.target.valueAsNumber };
                        if (drag) setDrag(next);
                        else $$configuration.imageChanged(next);
                    }}
                    onPointerUp={() => {
                        if (drag && drag[key] !== draft[key]) $$configuration.imageChanged(drag);
                        setDrag(undefined);
                    }}
                    onPointerCancel={() => setDrag(undefined)}
                    onBlur={() => setDrag(undefined)}
                />
                <span className="peer-focus-visible:text-primary w-9 text-right tabular-nums peer-focus-visible:font-bold">{current[key]}%</span>
            </label>
        );
    }
    return (
        <div className="no-drag text-popover flex min-h-0 flex-1 items-center gap-7 px-6 pb-6">
            <div className="flex h-full min-w-0 flex-1 flex-col items-center gap-3">
                <svg role="img" aria-label={name} className="min-h-0 w-full flex-1" style={{ transform: `scale(${current.scale / 100})` }} viewBox={`0 0 ${w} ${h}`}>
                    <title>{name}</title>
                    <svg x={(w * left) / 100} y={(h * top) / 100} width={cropWidth} height={cropHeight} overflow="hidden">
                        <image
                            href={image.src}
                            width={width}
                            height={height}
                            transform={`translate(${w * (0.5 - left / 100)} ${h * (0.5 - top / 100)}) scale(${mirrored ? -1 : 1} 1) rotate(${turns * 90}) translate(${-width / 2} ${-height / 2})`}
                        />
                    </svg>
                </svg>
                <span className="text-muted-foreground max-w-full truncate text-xs">{name}</span>
            </div>
            <div className="flex w-52 flex-col gap-3">
                <h3 className="text-sm font-medium">Crop</h3>
                {slider('Left', 'left', 99 - right)}
                {slider('Right', 'right', 99 - left)}
                {slider('Top', 'top', 99 - bottom)}
                {slider('Bottom', 'bottom', 99 - top)}
                <h3 className="border-border-muted mt-1 border-t pt-4 text-sm font-medium">Resize</h3>
                {slider('Scale', 'scale', 100)}
                <p className="text-muted-foreground text-xs">Keeps proportions. Saves a copy.</p>
            </div>
        </div>
    );
}

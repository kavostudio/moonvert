import type { ImageEdit } from '@moonvert/engine/image-settings';

export type Size = { width: number; height: number };
export const ratios = ['Free', 'Original', '1:1', '4:3', '3:2', '16:9', '3:4', '2:3', '9:16'] as const;
type Ratio = (typeof ratios)[number];
export type ImageDraft = ImageEdit & { ratio: Ratio; resize?: { mode: 'width' | 'height'; pixels: number } };
export const originalImage: ImageDraft = { turns: 0, mirrored: false, left: 0, right: 0, top: 0, bottom: 0, ratio: 'Free' };

export function rotateImage(draft: ImageDraft): ImageDraft {
    const { turns, mirrored, top, bottom, left, right } = draft;
    // Keep the cropped region attached to the image when rotating a mirrored preview.
    const ratio = ratios.find((r) => r === draft.ratio.split(':').reverse().join(':')) ?? 'Free';
    const resize = draft.resize ? { pixels: draft.resize.pixels, mode: draft.resize.mode === 'width' ? ('height' as const) : ('width' as const) } : undefined;
    return { ...draft, ratio, resize, turns: (turns + (mirrored ? 3 : 1)) % 4, top: left, right: top, bottom: right, left: bottom };
}

export function flipImage(draft: ImageDraft, axis: 'horizontal' | 'vertical'): ImageDraft {
    if (axis === 'vertical') return { ...draft, mirrored: !draft.mirrored, turns: (draft.turns + 2) % 4, top: draft.bottom, bottom: draft.top };
    return { ...draft, mirrored: !draft.mirrored, left: draft.right, right: draft.left };
}

export function outputSize(size: Size, resize: ImageDraft['resize']) {
    const factor = resize ? Math.min(1, resize.pixels / size[resize.mode]) : 1;
    return { width: Math.max(1, Math.round(size.width * factor)), height: Math.max(1, Math.round(size.height * factor)) };
}
function aspect(ratio: Ratio, size: Size) {
    if (ratio === 'Free') return null;
    if (ratio === 'Original') return size.width / size.height;
    const [w, h] = ratio.split(':').map(Number);
    return w / h;
}
export function preset(d: ImageDraft, size: Size, ratio: Ratio): ImageDraft {
    const factor = aspect(ratio, size);
    if (!factor) return { ...d, ratio };
    const left = Math.max(0, 50 * (1 - (size.height * factor) / size.width));
    const top = Math.max(0, 50 * (1 - size.width / factor / size.height));
    return { ...d, ratio, left, right: left, top, bottom: top };
}

export const corners = ['nw', 'ne', 'sw', 'se'] as const;
export type Handle = (typeof corners)[number] | 'move';
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
// Deltas and insets are percentages of the oriented image, independent of preview zoom.
export function adjustCrop(d: ImageDraft, size: Size, handle: Handle, dx: number, dy: number): ImageDraft {
    if (handle === 'move') {
        const left = clamp(d.left + dx, 0, d.left + d.right);
        const top = clamp(d.top + dy, 0, d.top + d.bottom);
        return { ...d, left, top, right: d.left + d.right - left, bottom: d.top + d.bottom - top };
    }
    const west = handle.endsWith('w'),
        north = handle.startsWith('n');
    const maxW = 100 - (west ? d.right : d.left),
        maxH = 100 - (north ? d.bottom : d.top);
    let w = clamp(100 - d.left - d.right + (west ? -dx : dx), Math.max(3, 100 / size.width), maxW);
    let h = clamp(100 - d.top - d.bottom + (north ? -dy : dy), Math.max(3, 100 / size.height), maxH);
    const ratio = aspect(d.ratio, size);
    if (ratio) {
        const k = (ratio * size.height) / size.width;
        w = Math.min(maxW, maxH * k, Math.abs(dx) > Math.abs(dy) ? w : h * k);
        h = w / k;
    }
    return { ...d, [west ? 'left' : 'right']: Math.max(0, maxW - w), [north ? 'top' : 'bottom']: Math.max(0, maxH - h) };
}

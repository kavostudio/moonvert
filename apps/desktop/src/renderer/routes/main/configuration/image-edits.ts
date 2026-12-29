import type { ImageEdit } from '@moonvert/engine/image-settings';

export type ImageDraft = ImageEdit & { scale: number };
export const originalImage: ImageDraft = { turns: 0, mirrored: false, left: 0, right: 0, top: 0, bottom: 0, scale: 100 };

export function rotateImage(draft: ImageDraft): ImageDraft {
    const { turns, mirrored, top, bottom, left, right } = draft;
    // Keep the cropped region attached to the image when rotating a mirrored preview.
    return { ...draft, turns: (turns + (mirrored ? 3 : 1)) % 4, top: left, right: top, bottom: right, left: bottom };
}

export function flipImage(draft: ImageDraft, axis: 'horizontal' | 'vertical'): ImageDraft {
    if (axis === 'vertical') return { ...draft, mirrored: !draft.mirrored, turns: (draft.turns + 2) % 4, top: draft.bottom, bottom: draft.top };
    return { ...draft, mirrored: !draft.mirrored, left: draft.right, right: draft.left };
}

import type { PdfPageEdits } from '@moonvert/engine/pdf-settings';

export type PageDraft = { pages: PdfPageEdits; selected: number[]; anchor?: number };
export type PageAction =
    | { type: 'select'; index: number; range: boolean }
    | { type: 'move'; index: number; to: number }
    | { type: 'split'; index: number }
    | { type: 'rotate' | 'remove' | 'clear' | 'all' };

export function initialDraft(count: number): PageDraft {
    return { pages: Array.from({ length: count }, (_, index) => ({ index, rotation: 0, splitBefore: false })), selected: [] };
}

const clockwise = { 0: 90, 90: 180, 180: 270, 270: 0 } as const;

export function editPages(draft: PageDraft, action: PageAction): PageDraft {
    const { pages, selected, anchor } = draft;
    const chosen = new Set(selected);
    switch (action.type) {
        case 'clear':
            return { pages, selected: [] };
        case 'all':
            return { pages, selected: pages.map((p) => p.index) };
        case 'select': {
            const start = pages.findIndex((p) => p.index === anchor);
            const end = pages.findIndex((p) => p.index === action.index);
            if (action.range && start >= 0) return { pages, anchor, selected: pages.slice(Math.min(start, end), Math.max(start, end) + 1).map((p) => p.index) };
            if (chosen.has(action.index)) chosen.delete(action.index);
            else chosen.add(action.index);
            return { pages, anchor: action.index, selected: [...chosen] };
        }
        case 'rotate':
            return {
                pages: pages.map((p) => (chosen.has(p.index) ? { ...p, rotation: clockwise[p.rotation] } : p)),
                selected: [],
            };
        case 'remove': {
            if (chosen.size === pages.length) return draft;
            const remaining: PdfPageEdits = [];
            let split = false;
            for (const page of pages) {
                split ||= page.splitBefore;
                if (chosen.has(page.index)) continue;
                remaining.push({ ...page, splitBefore: remaining.length > 0 && split });
                split = false;
            }
            return { pages: remaining, selected: [] };
        }
        case 'split':
            return { pages: pages.map((p, i) => (i > 0 && p.index === action.index ? { ...p, splitBefore: !p.splitBefore } : p)), selected: [] };
        case 'move': {
            const from = pages.findIndex((p) => p.index === action.index);
            if (from < 0 || action.to < 0 || action.to >= pages.length || from === action.to) return draft;
            const next = pages.slice();
            next.splice(action.to, 0, ...next.splice(from, 1));
            // Split points stay between positions when a page moves.
            return { pages: next.map((p, i) => ({ ...p, splitBefore: pages[i].splitBefore })), selected: [] };
        }
    }
}

export function outputPages({ pages, selected }: PageDraft) {
    if (!selected.length) return pages;
    const chosen = new Set(selected);
    return pages.filter((page) => chosen.has(page.index)).map((page) => ({ ...page, splitBefore: false }));
}

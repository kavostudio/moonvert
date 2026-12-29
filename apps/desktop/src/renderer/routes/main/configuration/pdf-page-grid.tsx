import { DragDropProvider, PointerSensor } from '@dnd-kit/react';
import { isSortable, useSortable } from '@dnd-kit/react/sortable';
import { useReducedMotion } from 'motion/react';
import { Scissors } from 'lucide-react';
import type { PdfPageEdits } from '@moonvert/engine/pdf-settings';
import { Thumbnail, type Previews } from './pdf-thumbnail';
import { $$configuration } from './model';

export default function PdfPageGrid({ pages, selected, current, onPreview }: { pages: PdfPageEdits; selected: number[]; current: Previews; onPreview: (index: number) => void }) {
    const chosen = new Set(selected);
    const dispatch = $$configuration.pageAction;
    return (
        <DragDropProvider
            sensors={pageSensors}
            onDragEnd={({ operation, canceled }) => {
                const { source } = operation;
                if (canceled || !isSortable(source) || typeof source.id !== 'number' || source.index === source.initialIndex) return;
                dispatch({ type: 'move', index: source.id, to: source.index });
            }}
        >
            <div className="grid min-h-0 grid-cols-4 gap-y-4 overflow-y-auto px-3 py-2">
                {pages.map((item, position) => (
                    <SortablePage key={item.index} page={item} position={position} current={current} selected={chosen.has(item.index)} onPreview={onPreview} />
                ))}
            </div>
        </DragDropProvider>
    );
}

// Keep Space for preview and Option + arrows for moving pages. Split controls are separate click targets.
const pageSensors = [
    PointerSensor.configure({
        preventActivation: (event) => !(event.target instanceof Element && event.target.closest('[data-page-tile]')),
    }),
];

function SortablePage({
    page,
    position,
    current,
    selected,
    onPreview,
}: {
    page: PdfPageEdits[number];
    position: number;
    current: Previews;
    selected: boolean;
    onPreview: (index: number) => void;
}) {
    const { index, rotation, splitBefore } = page;
    const reducedMotion = useReducedMotion();
    const { ref } = useSortable({ id: index, index: position, transition: reducedMotion ? null : { duration: 160 } });
    const dispatch = $$configuration.pageAction;
    return (
        <div ref={ref} className="relative flex justify-center">
            <button
                type="button"
                aria-label={`Page ${index + 1}`}
                aria-pressed={selected}
                data-page-tile=""
                title="Space to preview · Option + arrows to move"
                className="aria-pressed:bg-primary/15 aria-pressed:ring-primary flex cursor-grab flex-col items-center gap-1 rounded-md p-1 text-sm hover:bg-white/5 active:cursor-grabbing aria-pressed:ring-2"
                onClick={(e) => dispatch({ type: 'select', index, range: e.shiftKey })}
                onKeyDown={(e) => {
                    if (e.code === 'Space') {
                        e.preventDefault();
                        onPreview(index);
                    }
                    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                        e.preventDefault();
                        dispatch({ type: 'move', index, to: position + (e.key === 'ArrowLeft' ? -1 : 1) });
                    }
                }}
            >
                <Thumbnail document={current} index={index} rotation={rotation} />
                {index + 1}
            </button>
            {position > 0 && (
                <button
                    type="button"
                    aria-label={`Split before page ${index + 1}`}
                    aria-pressed={splitBefore}
                    className="text-primary absolute top-0 left-0 flex h-32 w-8 -translate-x-1/2 cursor-pointer flex-col items-center gap-1 opacity-0 hover:opacity-100 focus-visible:opacity-100 aria-pressed:opacity-100 motion-safe:transition-opacity"
                    onClick={() => dispatch({ type: 'split', index })}
                >
                    <span className="flex-1 border-l border-dashed border-current" />
                    <Scissors size={15} />
                    <span className="flex-1 border-l border-dashed border-current" />
                </button>
            )}
        </div>
    );
}

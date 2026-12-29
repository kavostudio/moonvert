import { useEffect, useRef, useState } from 'react';
import { cn } from 'renderer/lib/utils';

const cacheLimit = 32;
const releaseDelayMs = 500;

// Each preview launches the native helper. Queue visible thumbnails instead of spawning one process per page.

export function createPreviews(path: string, first: string) {
    const previews = new Map([[0, first]]);
    let queue = Promise.resolve();
    function load(index: number, visible: () => boolean) {
        const request = queue.then(async () => {
            if (!visible()) return;
            const jpeg = previews.get(index) ?? (await window.App.file.previewPage({ path, index }).catch(() => null))?.jpeg;
            if (jpeg) {
                previews.set(index, jpeg);
                if (previews.size > cacheLimit) previews.delete(previews.keys().next().value ?? index);
            }
            return jpeg ?? null;
        });
        queue = request.then(() => undefined);
        return request;
    }
    return { cached: (index: number) => previews.get(index), load };
}

type Previews = ReturnType<typeof createPreviews>;
function useThumbnail({ cached, load }: Previews, index: number) {
    const ref = useRef<HTMLSpanElement>(null);
    const [src, setImage] = useState<string | null | undefined>(() => cached(index));
    useEffect(() => {
        if (!ref.current) return;
        let visible = false;
        let release: ReturnType<typeof setTimeout>;
        const observer = new IntersectionObserver(
            ([entry]) => {
                visible = entry.isIntersecting;
                clearTimeout(release);
                if (!visible) {
                    // Moving a keyed tile can briefly interrupt its intersection with the grid.
                    release = setTimeout(() => setImage(undefined), releaseDelayMs);
                    return;
                }
                const image = cached(index);
                if (image) {
                    setImage(image);
                    return;
                }
                load(index, () => visible).then((image) => {
                    if (visible) setImage(image);
                });
            },
            { rootMargin: '180px' },
        );
        observer.observe(ref.current);
        return () => {
            visible = false;
            clearTimeout(release);
            observer.disconnect();
        };
    }, [load, cached, index]);
    return { ref, src };
}

export function Thumbnail({ document, index, rotation, large = false }: { document: Previews; index: number; rotation: number; large?: boolean }) {
    const { ref, src } = useThumbnail(document, index);
    return (
        <span ref={ref} className={cn('flex items-center justify-center', large ? 'h-[70vh] w-full' : 'h-32 w-26')}>
            {src ? (
                <img
                    draggable={false}
                    alt={`Page ${index + 1}`}
                    src={`data:image/jpeg;base64,${src}`}
                    className={cn('rounded-sm object-contain shadow-md motion-safe:transition-transform', rotation % 180 ? 'max-h-[76%] max-w-full' : 'max-h-full max-w-full')}
                    style={{ transform: `rotate(${rotation}deg)` }}
                />
            ) : (
                <span className="text-muted text-sm">{src === null ? 'Unavailable' : '…'}</span>
            )}
        </span>
    );
}

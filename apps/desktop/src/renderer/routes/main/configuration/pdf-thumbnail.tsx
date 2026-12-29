import { useEffect, useRef, useState } from 'react';
import { cn } from 'renderer/lib/utils';

const cacheLimit = 32;

// Each preview launches the native helper. Queue visible thumbnails instead of spawning one process per page.
export function createPreviews(path: string, first: string) {
    const previews = new Map([[0, first]]);
    const offscreen = new Map<number, () => void>();
    let queue = Promise.resolve();
    function load(index: number, visible: () => boolean) {
        const request = queue.then(async () => {
            if (!visible()) return;
            const jpeg = previews.get(index) ?? (await window.App.file.previewPage({ path, index }).catch(() => null))?.jpeg;
            if (jpeg) {
                previews.set(index, jpeg);
                if (previews.size > cacheLimit) {
                    const oldest = previews.keys().next().value;
                    if (oldest !== undefined) {
                        previews.delete(oldest);
                        offscreen.get(oldest)?.();
                        offscreen.delete(oldest);
                    }
                }
            }
            return jpeg ?? null;
        });
        queue = request.then(() => undefined);
        return request;
    }
    return { offscreen, cached: (index: number) => previews.get(index), load };
}

export type Previews = ReturnType<typeof createPreviews>;
function useThumbnail({ offscreen, cached, load }: Previews, index: number) {
    const ref = useRef<HTMLSpanElement>(null);
    const [src, setImage] = useState<string | null | undefined>(() => cached(index));
    useEffect(() => {
        if (!ref.current) return;
        let visible = false;

        const observer = new IntersectionObserver(
            ([entry]) => {
                visible = entry.isIntersecting;
                if (!visible) {
                    // A drag can transiently hide a tile. Release it only when its cache entry leaves.
                    if (cached(index)) offscreen.set(index, () => setImage(undefined));
                    else setImage(undefined);
                    return;
                }
                offscreen.delete(index);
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
            offscreen.delete(index);
            observer.disconnect();
        };
    }, [offscreen, load, cached, index]);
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

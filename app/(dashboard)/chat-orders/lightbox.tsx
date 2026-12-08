'use client';

import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';

const MAX_ZOOM = 4;
const clamp = (z: number) => Math.min(MAX_ZOOM, Math.max(1, z));

/**
 * A photo (or a PDF) over the page instead of a new tab. Zoom with the buttons, a double click,
 * the + / − keys or ctrl + wheel (a trackpad pinch); scroll to move around when zoomed in.
 * Close with ✕, Esc or a click outside the picture.
 */
export default function Lightbox({ src, alt, pdf = false, onClose }: { src: string; alt: string; pdf?: boolean; onClose: () => void }) {
  const [zoom, setZoom] = useState(1);
  const area = useRef<HTMLDivElement>(null);
  const step = (delta: number) => setZoom((z) => clamp(z + delta));

  // ctrl + wheel (and a trackpad pinch) zooms the picture, not the page: needs a non-passive listener
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom((z) => clamp(z + (e.deltaY < 0 ? 0.25 : -0.25)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [pdf]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') setZoom((z) => clamp(z + 0.5));
      if (e.key === '-') setZoom((z) => clamp(z - 0.5));
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; // the page behind does not scroll
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const button = 'rounded-full bg-white/10 p-2 hover:bg-white/20 disabled:opacity-40';
  return (
    <div role="dialog" aria-modal="true" aria-label={alt} className="fixed inset-0 z-50 flex flex-col bg-black/80" onClick={onClose}>
      <div className="flex items-center gap-2 px-3 py-2 text-white" onClick={(e) => e.stopPropagation()}>
        <span className="mr-auto truncate text-sm">{alt}</span>
        {!pdf && (
          <>
            <button type="button" aria-label="Zoom out" className={button} disabled={zoom <= 1} onClick={() => step(-0.5)}><Minus className="h-4 w-4" /></button>
            <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
            <button type="button" aria-label="Zoom in" className={button} disabled={zoom >= MAX_ZOOM} onClick={() => step(0.5)}><Plus className="h-4 w-4" /></button>
          </>
        )}
        <button type="button" aria-label="Close" className={button} onClick={onClose}><X className="h-4 w-4" /></button>
      </div>
      {pdf ? (
        <iframe src={src} title={alt} className="mx-auto mb-3 h-full w-full max-w-4xl flex-1 rounded bg-white" onClick={(e) => e.stopPropagation()} />
      ) : (
        <div ref={area} className="min-h-0 flex-1 overflow-auto">
          <div className="flex min-h-full min-w-full items-center justify-center p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={alt}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
              style={zoom > 1 ? { width: `${zoom * 100}%` } : undefined}
              className={zoom > 1 ? 'max-w-none cursor-zoom-out rounded bg-white' : 'max-h-[calc(100vh-4.5rem)] max-w-full cursor-zoom-in rounded bg-white'}
            />
          </div>
        </div>
      )}
    </div>
  );
}

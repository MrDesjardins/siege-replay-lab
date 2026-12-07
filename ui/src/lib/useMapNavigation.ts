import { useEffect, useRef, useState, type RefObject } from 'react';

const initial = { zoom: 1, x: 0, y: 0 };

/** Wheel and drag for read-only SVG/image viewers. The page scrolls outside the viewer. */
export function useMapNavigation<T extends HTMLElement | SVGElement>(root: RefObject<T>, enabled = true, contentKey?: unknown) {
  const [view, setView] = useState(initial);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(() => { setView(initial); }, [contentKey]);
  useEffect(() => {
    const el = root.current;
    if (!el || !enabled) return;
    const wheel = (ev: WheelEvent) => {
      if (ev.ctrlKey || ev.metaKey || !ev.deltaY) return;
      ev.preventDefault();
      const delta = ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 100 : 1);
      setView(v => ({ ...v, zoom: Math.max(0.45, Math.min(6, v.zoom * Math.exp(-Math.max(-200, Math.min(200, delta)) * 0.003))) }));
    };
    el.addEventListener('wheel', wheel as EventListener, { passive: false });
    return () => el.removeEventListener('wheel', wheel as EventListener);
  }, [root, enabled, contentKey]);
  return { view, reset: () => setView(initial), zoom: (factor: number) => setView(v => ({ ...v, zoom: Math.max(0.45, Math.min(6, v.zoom * factor)) })),
    handlers: {
      onPointerDown: (ev: React.PointerEvent<T>) => {
        if (ev.button !== 0 || !ev.isPrimary || (ev.target as Element).closest('button,a,input')) return;
        drag.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
        ev.currentTarget.setPointerCapture(ev.pointerId);
      },
      onPointerMove: (ev: React.PointerEvent<T>) => {
        const prev = drag.current;
        if (prev?.id !== ev.pointerId) return;
        const dx = ev.clientX - prev.x, dy = ev.clientY - prev.y;
        drag.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
        setView(v => ({ ...v, x: v.x + dx, y: v.y + dy }));
      },
      onLostPointerCapture: (ev: React.PointerEvent<T>) => { if (drag.current?.id === ev.pointerId) drag.current = null; },
      onKeyDown: (ev: React.KeyboardEvent<T>) => {
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const delta = { ArrowLeft: [-32, 0], ArrowRight: [32, 0], ArrowUp: [0, -32], ArrowDown: [0, 32] }[ev.key];
        if (delta) { ev.preventDefault(); ev.stopPropagation(); setView(v => ({ ...v, x: v.x + delta[0], y: v.y + delta[1] })); }
        if (ev.key === '0') { ev.preventDefault(); setView(initial); }
      },
    },
  };
}

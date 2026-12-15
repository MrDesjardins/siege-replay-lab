import { useEffect, useState } from 'react';

export type PlanArt = 'vector' | 'sheet';

/** Which floor art a 2D view draws; a per-viewer choice remembered per map. */
export function usePlanArt(slug: string | null | undefined): [PlanArt, (art: PlanArt) => void] {
  const [picked, setPicked] = useState<Record<string, PlanArt>>({});
  const key = slug ?? '';
  let art: PlanArt = key ? 'vector' : 'sheet';
  if (picked[key]) art = picked[key];
  else {
    try {
      const saved = localStorage.getItem(`plan-art:${key}`);
      if (saved === 'vector' || saved === 'sheet') art = saved;
    } catch { /* Storage can be blocked; the default still renders. */ }
  }
  return [art, next => {
    setPicked(previous => ({ ...previous, [key]: next }));
    try { localStorage.setItem(`plan-art:${key}`, next); } catch { /* Not persisted. */ }
  }];
}

export function useLightScheme(): boolean {
  const [light, setLight] = useState(() => window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: light)');
    if (!query) return;
    const change = () => setLight(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return light;
}

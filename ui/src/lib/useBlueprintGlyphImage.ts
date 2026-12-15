import { useEffect, useState } from 'react';
import { blueprintGlyphPlan } from './blueprintGlyphs.ts';
import { blueprintGlyphImageUrl } from './blueprintGlyphImage.ts';

/**
 * Resolve a blueprint image URL, gating Nighthaven objective glyphs for the
 * active round site. Null while a gated sheet is being prepared or when it
 * cannot be gated, so an unmasked sheet with every printed glyph never flashes
 * or appears as a fallback.
 */
export function useBlueprintGlyphImage(
  url: string | null | undefined,
  mapSlug: string | null | undefined,
  sheet: number | null | undefined,
  site: string | null | undefined,
): string | null {
  const plan = url && mapSlug && typeof sheet === 'number' ? blueprintGlyphPlan(mapSlug, sheet, site) : null;
  const key = plan ? `${url}\n${mapSlug}\n${sheet}\n${plan.signature}` : null;
  const [resolved, setResolved] = useState<{ key: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!url || !key) return undefined;
    let live = true;
    void blueprintGlyphImageUrl(url, mapSlug, sheet, site).then((gated) => {
      if (live) setResolved({ key, url: gated });
    });
    return () => { live = false; };
  }, [url, mapSlug, sheet, site, key]);
  if (!url) return null;
  if (!key) return url;
  return resolved?.key === key ? resolved.url : null;
}

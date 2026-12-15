import { applyGlyphGate, blueprintGlyphPlan, BLUEPRINT_GLYPH_HEIGHT, BLUEPRINT_GLYPH_WIDTH } from './blueprintGlyphs.ts';

const cache = new Map<string, Promise<string | null>>();

/**
 * Produce a cached runtime canvas URL for a Nighthaven sheet. The original
 * 1600x900 JPEG is loaded, printed objective glyphs are masked, and only the
 * active round site's glyphs are stamped back from the untouched source pixels.
 * Other maps and sheets return their original URL unchanged. A matching sheet
 * that cannot be gated resolves to null so the raw print (with inactive sites)
 * is never shown as a fallback.
 */
export function blueprintGlyphImageUrl(
  url: string,
  mapSlug: string | null | undefined,
  sheet: number | null | undefined,
  site: string | null | undefined,
): Promise<string | null> {
  const plan = blueprintGlyphPlan(mapSlug, sheet, site);
  if (!plan) return Promise.resolve(url);
  const key = `${url}\n${mapSlug}\n${sheet}\n${plan.signature}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const pending = new Promise<string | null>((resolve) => {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const image = new Image();
    image.onload = () => {
      try {
        if (image.naturalWidth !== BLUEPRINT_GLYPH_WIDTH || image.naturalHeight !== BLUEPRINT_GLYPH_HEIGHT) {
          resolve(null);
          return;
        }
        const originalCanvas = document.createElement('canvas');
        originalCanvas.width = BLUEPRINT_GLYPH_WIDTH;
        originalCanvas.height = BLUEPRINT_GLYPH_HEIGHT;
        const originalContext = originalCanvas.getContext('2d', { willReadFrequently: true });
        if (!originalContext) { resolve(null); return; }
        originalContext.drawImage(image, 0, 0, BLUEPRINT_GLYPH_WIDTH, BLUEPRINT_GLYPH_HEIGHT);
        const original = originalContext.getImageData(0, 0, BLUEPRINT_GLYPH_WIDTH, BLUEPRINT_GLYPH_HEIGHT);
        const gated = new Uint8ClampedArray(original.data);
        applyGlyphGate(gated, original.data, BLUEPRINT_GLYPH_WIDTH, BLUEPRINT_GLYPH_HEIGHT, mapSlug, sheet, site);
        const outputCanvas = document.createElement('canvas');
        outputCanvas.width = BLUEPRINT_GLYPH_WIDTH;
        outputCanvas.height = BLUEPRINT_GLYPH_HEIGHT;
        const outputContext = outputCanvas.getContext('2d');
        if (!outputContext) { resolve(null); return; }
        outputContext.putImageData(new ImageData(gated, BLUEPRINT_GLYPH_WIDTH, BLUEPRINT_GLYPH_HEIGHT), 0, 0);
        resolve(outputCanvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = url;
  });
  cache.set(key, pending);
  void pending.then(result => {
    if (result === null && cache.get(key) === pending) cache.delete(key);
  });
  return pending;
}

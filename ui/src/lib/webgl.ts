/** Probe one canvas for WebGL 2 and release the probe context again. */
export function probeWebGL2(createCanvas: () => HTMLCanvasElement): boolean {
  try {
    const canvas = createCanvas();
    const context = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
    if (!context) return false;
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

let cached: boolean | null = null;

/** The 3D stage needs WebGL 2; cache the probe result once per page. */
export function hasWebGL(): boolean {
  if (cached !== null) return cached;
  cached = probeWebGL2(() => document.createElement('canvas'));
  return cached;
}

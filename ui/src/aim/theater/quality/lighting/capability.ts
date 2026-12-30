/** Software or small GPUs keep the materials and baked pools but skip the costly passes. */
export interface Capability {
  renderer: string;
  low: boolean;
  shadowSize: number;
  ambientOcclusion: boolean;
}

export function capability(renderer: string, maxTexture: number): Capability {
  const low = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer) || maxTexture < 8192;
  return { renderer, low, shadowSize: low ? 1024 : 4096, ambientOcclusion: !low };
}

export function capabilityOf(context: WebGLRenderingContext | WebGL2RenderingContext) {
  const debug = context.getExtension('WEBGL_debug_renderer_info');
  const name = context.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : context.RENDERER);
  return capability(String(name ?? ''), context.getParameter(context.MAX_TEXTURE_SIZE) as number);
}

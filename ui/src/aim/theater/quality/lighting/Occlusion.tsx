import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useThree } from '@react-three/fiber';
import { EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';

type AoPass = { autoDetectTransparency: boolean; configuration: { transparencyAware: boolean } };
type ComposerPass = { dispose(): void; setEffects?(effects: unknown[]): void };

/**
 * Screen-space ambient occlusion for the isolated basement. Mounted only there, on
 * capable GPUs; the composer takes over tone mapping while mounted and restores the
 * renderer when it unmounts.
 *
 * The wrapper rebuilds its whole pass chain whenever its children change identity, so
 * this component takes no props, is memoized and keeps its children stable. Without
 * that, every playback commit re-created framebuffers and leaked effect listeners.
 */
export const Occlusion = memo(function Occlusion() {
  const gl = useThree(s => s.gl);
  // A camera change makes the wrapper rebuild its passes; re-render to release the old ones.
  useThree(s => s.camera);
  // Read during render: the composer switches this off while it is being constructed.
  const [autoClear] = useState(() => gl.autoClear);
  const pass = useRef<AoPass>(null);
  const composer = useRef<ComponentRef<typeof EffectComposer>>(null);
  const owned = useRef(new Set<ComposerPass>());
  const effects = useMemo(() => [
    <N8AO key="ao" ref={pass as never} quality="medium" aoRadius={.7} distanceFalloff={.8} intensity={2.4} />,
    <ToneMapping key="tone" mode={ToneMappingMode.ACES_FILMIC} />,
  ], []);
  useLayoutEffect(() => {
    const current = (composer.current as unknown as { passes: ComposerPass[] } | null)?.passes ?? [];
    for (const old of owned.current) {
      if (current.includes(old)) continue;
      // Detach the shared effects first, so only the replaced pass itself is released.
      old.setEffects?.([]);
      old.dispose();
      owned.current.delete(old);
    }
    current.forEach(item => owned.current.add(item));
  });
  // The wrapper never disposes, so every mount would leave its render targets on the GPU.
  useEffect(() => {
    const target = composer.current;
    return () => {
      owned.current.forEach(item => item.dispose());
      owned.current.clear();
      target?.dispose();
    };
  }, []);
  useLayoutEffect(() => () => { gl.autoClear = autoClear; }, [gl, autoClear]);
  useLayoutEffect(() => {
    // Breakable panels and guide lines are flagged transparent but need no second depth pass.
    if (!pass.current) return;
    pass.current.autoDetectTransparency = false;
    pass.current.configuration.transparencyAware = false;
  }, []);
  return <EffectComposer ref={composer} multisampling={4}>{effects}</EffectComposer>;
});

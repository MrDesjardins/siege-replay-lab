import * as THREE from 'three';

export function projectedFigureDetail(previous: boolean, pixels: number) {
  return pixels >= (previous ? 80 : 100);
}

export function figureArmor(source: THREE.MeshStandardMaterial) {
  const material = source.clone();
  material.name = 'Detailed figure armor';
  material.color.lerp(new THREE.Color('#414951'), .42);
  // Keeps the team colour readable against lit floors and timber.
  material.emissiveIntensity = Math.max(material.emissiveIntensity * .8, .22);
  material.roughness = .63;
  material.metalness = .11;
  material.onBeforeCompile = shader => {
    shader.vertexShader = `varying vec3 vArmor;
      ${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvArmor = position;')}`;
    shader.fragmentShader = `varying vec3 vArmor;
      ${shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float width = max(fwidth(vArmor.z), .002);
        float phase = fract(vArmor.z * 14.0);
        float inset = smoothstep(.02, .07 + width * 14.0, phase);
        float panel = mix(.73, 1.12, inset);
        float side = smoothstep(.025, .16, abs(vArmor.y));
        diffuseColor.rgb *= panel * mix(1.13, .81, side);
      `)}`;
  };
  material.customProgramCacheKey = () => 'detailed-figure-armor';
  return material;
}

/**
 * GPU side of one floor's finish. Everything is a shader patch on the published
 * slab and wall meshes (and on the prop materials), so picking, sightlines and
 * floor voids keep their published geometry.
 */
import * as THREE from 'three';
import type { Map3DFloor, Vec2 } from '../../../types';
import { sheetProjector } from '../../details/projection.ts';
import type { FloorPack } from '../pack.ts';
import { createLightBake, LIGHT_RANGE } from '../lighting/bake.ts';
import { packLights } from '../lighting/lights.ts';
import { floorMask, wallMask } from './regions.ts';
import { FLOOR_FINISHES, surface, TEXTURE_SIZE, WALL_FINISHES, wallSurface, type SurfaceName } from './textures.ts';

export type Patch = THREE.Material['onBeforeCompile'];

/** A pack tint is the finish's average colour, not a multiplier; very dark ones are lifted to stay readable. */
const TINT = `
  vec3 detailTint(vec3 base, vec3 tint, float mean) {
    vec3 weights = vec3(0.2126, 0.7152, 0.0722);
    tint *= max(1.0, 0.07 / max(dot(tint, weights), 0.004));
    return mix(base, tint * (dot(base, weights) / max(mean, 0.01)), 0.85);
  }
`;
/** Room for every finish of the contract, so one shader serves every floor. */
const FLOOR_SLOTS = FLOOR_FINISHES.length, WALL_SLOTS = WALL_FINISHES.length;
const padded = (values: number[], length: number) => [...values, ...Array<number>(length - values.length).fill(1)];

function maskTexture(data: Uint8Array, width: number, height: number, colour = false) {
  const texture = new THREE.DataTexture(data, width, height);
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function layers(names: readonly SurfaceName[], channel: 'albedo' | 'normal', anisotropy: number) {
  const bytes = TEXTURE_SIZE * TEXTURE_SIZE * 4;
  const data = new Uint8Array(bytes * names.length);
  names.forEach((name, i) => data.set(surface(name)[channel], i * bytes));
  const texture = new THREE.DataArrayTexture(data, TEXTURE_SIZE, TEXTURE_SIZE, names.length);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  if (channel === 'albedo') texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Where a fragment is, and which way its face points, in world metres. */
const WORLD_VERTEX = `
  vec4 detailPoint = vec4(transformed, 1.0);
  vec3 detailFace = objectNormal;
  #ifdef USE_INSTANCING
    detailPoint = instanceMatrix * detailPoint;
    detailFace = mat3(instanceMatrix) * detailFace;
  #endif
  vWorld = (modelMatrix * detailPoint).xyz;
  vFace = normalize(mat3(modelMatrix) * detailFace);
`;

const LIGHT_PARS = `
  uniform sampler2D detailLightMap;
  uniform vec4 detailLightBounds;
  uniform float detailLightStrength, detailFloorZ;
  vec3 detailPool(vec2 at, float z) {
    vec2 uv = (at - detailLightBounds.xy) / detailLightBounds.zw;
    float fade = mix(1.0, 0.42, smoothstep(0.5, 2.4, z - detailFloorZ));
    return texture2D(detailLightMap, uv).rgb * ${LIGHT_RANGE.toFixed(1)} * detailLightStrength * fade;
  }
`;

function withWorld(shader: Parameters<Patch>[0]) {
  shader.vertexShader = `varying vec3 vWorld; varying vec3 vFace;\n${shader.vertexShader.replace('#include <fog_vertex>',
    `#include <fog_vertex>\n${WORLD_VERTEX}`)}`;
}

const usedFloors = (data: Pick<FloorPack, 'regions'>) =>
  FLOOR_FINISHES.filter((f, i) => i === 0 || data.regions.some(region => region.finish === f));
const usedWalls = (data: Pick<FloorPack, 'walls'>) =>
  WALL_FINISHES.filter((f, i) => i === 0 || f === 'plank' || data.walls.some(wall => wall.finish === f));
/** Every surface a floor's finishes and stair flights sample. */
export const shadingSurfaces = (data: Pick<FloorPack, 'regions' | 'walls'>): SurfaceName[] =>
  [...new Set<SurfaceName>([...usedFloors(data), ...usedWalls(data).map(wallSurface), 'plank', 'concrete'])];

export function createShading(floor: Map3DFloor, data: FloorPack, anisotropy: number, size: [number, number] = data.source.size) {
  const steps = createShadingSteps(floor, data, anisotropy, size);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/** `createShading`, pausing between its expensive parts. */
export function* createShadingSteps(floor: Map3DFloor, data: FloorPack, anisotropy: number, size: [number, number] = data.source.size) {
  const project = sheetProjector(floor.imageCorners, { width: size[0], height: size[1] });
  if (!project || floor.footprint.length < 3) return null;
  // Only the finishes this floor uses are generated and uploaded; the first of each is the default.
  const floors = usedFloors(data);
  const walls = usedWalls(data);
  const floorNames: SurfaceName[] = [...floors], wallNames = walls.map(wallSurface);
  for (const name of shadingSurfaces(data)) { surface(name); yield undefined; }
  const mask = floorMask(floor.footprint, project, data, floors);
  const region = maskTexture(mask.data, mask.width, mask.height);
  // Linear so grime has soft edges; the finish and inside flags are fetched unfiltered.
  region.minFilter = region.magFilter = THREE.LinearFilter;
  const tint = mask.tint ? maskTexture(mask.tint, mask.width, mask.height, true) : maskTexture(new Uint8Array(4), 1, 1, true);
  yield undefined;
  const faces = wallMask(mask.bounds, project, data, walls);
  const sides = maskTexture(faces.data, faces.width, faces.height, true);
  yield undefined;
  const bake = createLightBake(packLights(data.lights, project), mask.bounds);
  const light = new THREE.DataTexture(bake.data, bake.width, bake.height);
  light.magFilter = light.minFilter = THREE.LinearFilter;
  yield undefined;
  const floorAlbedo = layers(floorNames, 'albedo', anisotropy), floorNormal = layers(floorNames, 'normal', anisotropy);
  const wallAlbedo = layers(wallNames, 'albedo', anisotropy), wallNormal = layers(wallNames, 'normal', anisotropy);

  // Shared by every patched material, so partial and isolated views switch without a recompile.
  const uniforms = {
    detailLightMap: { value: light as THREE.Texture },
    detailLightBounds: { value: new THREE.Vector4(...mask.bounds) },
    detailLightStrength: { value: 0 },
    detailFloorZ: { value: floor.zBase },
    detailVoid: { value: 0 },
  };
  const metres = (names: SurfaceName[], slots: number) => padded(names.map(name => surface(name).metres), slots);
  const means = (names: SurfaceName[], slots: number) => padded(names.map(name => surface(name).mean), slots);

  const slab = (contact: THREE.Texture | null, bounds: THREE.Vector4 | null): Patch => shader => {
    Object.assign(shader.uniforms, uniforms, {
      regionMap: { value: region }, regionBounds: { value: new THREE.Vector4(...mask.bounds) },
      floorAlbedo: { value: floorAlbedo }, floorNormal: { value: floorNormal }, floorMetres: { value: metres(floorNames, FLOOR_SLOTS) },
      floorMean: { value: means(floorNames, FLOOR_SLOTS) }, tintMap: { value: tint },
    });
    if (contact && bounds) Object.assign(shader.uniforms, { contactMap: { value: contact }, contactBounds: { value: bounds } });
    withWorld(shader);
    shader.fragmentShader = `
      precision highp sampler2DArray;
      varying vec3 vWorld; varying vec3 vFace;
      uniform sampler2D regionMap; uniform vec4 regionBounds;
      uniform sampler2DArray floorAlbedo, floorNormal; uniform float detailVoid;
      uniform float floorMetres[${FLOOR_SLOTS}], floorMean[${FLOOR_SLOTS}]; uniform sampler2D tintMap;
      ${TINT}
      ${contact && bounds ? 'uniform sampler2D contactMap; uniform vec4 contactBounds;' : ''}
      ${LIGHT_PARS}
      ${shader.fragmentShader
        .replace('#include <map_fragment>', `
          vec2 regionUV = (vWorld.xy - regionBounds.xy) / regionBounds.zw;
          ivec2 regionSize = textureSize(regionMap, 0);
          vec4 room = texelFetch(regionMap, clamp(ivec2(regionUV * vec2(regionSize)), ivec2(0), regionSize - 1), 0);
          bool indoors = room.b > 0.5 && all(greaterThanEqual(regionUV, vec2(0.0))) && all(lessThanEqual(regionUV, vec2(1.0)));
          // A void in the pack: open floor, whatever is below shows.
          if (room.a < 0.5 && room.b > 0.5 && all(greaterThanEqual(regionUV, vec2(0.0))) && all(lessThanEqual(regionUV, vec2(1.0)))) discard;
          float surfaceRough = 1.0;
          vec3 surfaceNormal = vec3(0.0, 0.0, 1.0);
          vec2 stepX = dFdx(vWorld.xy), stepY = dFdy(vWorld.xy);
          if (indoors) {
            float layer = floor(room.r * 255.0 + 0.5);
            float scale = floorMetres[int(layer)];
            vec3 uv = vec3(vWorld.xy / scale, layer);
            vec4 base = textureGrad(floorAlbedo, uv, stepX / scale, stepY / scale);
            // A second, much larger sample breaks the repeat.
            float broad = textureGrad(floorAlbedo, vec3(vWorld.yx / 17.3 + 0.37, 0.0), stepX.yx / 17.3, stepY.yx / 17.3).g;
            float grime = texture2D(regionMap, regionUV).g;
            ivec2 tintSize = textureSize(tintMap, 0);
            vec4 tint = texelFetch(tintMap, clamp(ivec2(regionUV * vec2(tintSize)), ivec2(0), tintSize - 1), 0);
            vec3 own = tint.a > 0.5 ? detailTint(base.rgb, tint.rgb, floorMean[int(layer)]) : base.rgb;
            vec3 colour = own * mix(1.0, clamp(broad * 4.4, 0.6, 1.45), 0.6);
            colour = mix(colour, colour * vec3(0.4, 0.34, 0.27), grime * 0.85);
            ${contact && bounds ? `colour *= 1.0 - 0.72 * texture2D(contactMap, (vWorld.xy - contactBounds.xy) / contactBounds.zw).a;` : ''}
            diffuseColor.rgb = colour;
            surfaceRough = clamp(base.a + grime * 0.1, 0.3, 1.0);
            surfaceNormal = textureGrad(floorNormal, uv, stepX / scale, stepY / scale).xyz * 2.0 - 1.0;
          } else {
            if (detailVoid > 0.5) discard;
            vec4 sheet = texture2D(map, vMapUv);
            float lum = dot(sheet.rgb, vec3(0.299, 0.587, 0.114));
            vec3 holo = mix(vec3(lum), vec3(lum * 0.78, lum * 0.92, lum * 1.12), 0.6);
            diffuseColor.rgb = mix(sheet.rgb, holo, 0.28) * vec3(0.644, 0.716, 0.791);
          }
        `)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = surfaceRough;')
        .replace('#include <normal_fragment_maps>', `
          if (indoors) normal = normalize((viewMatrix * vec4(normalize(surfaceNormal * vec3(1.0, 1.0, 0.8)), 0.0)).xyz);
        `)
        .replace('#include <aomap_fragment>', `
          #include <aomap_fragment>
          if (indoors) reflectedLight.indirectDiffuse += diffuseColor.rgb * detailPool(vWorld.xy, vWorld.z);
        `)}`;
  };

  const wall = (breakable: boolean, cutaway: boolean): Patch => shader => {
    Object.assign(shader.uniforms, uniforms, {
      wallAlbedo: { value: wallAlbedo }, wallNormal: { value: wallNormal }, wallMetres: { value: metres(wallNames, WALL_SLOTS) },
      wallMean: { value: means(wallNames, WALL_SLOTS) }, sideMap: { value: sides },
      sideBounds: { value: new THREE.Vector4(...faces.bounds) }, plankLayer: { value: walls.indexOf('plank') },
    });
    shader.vertexShader = `varying vec3 vPanel; varying float vCameraGap;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vPanel = position;
      mat4 panel = modelMatrix * instanceMatrix;
      vec3 cameraOffset = cameraPosition - panel[3].xyz;
      vec3 gap = vec3(0.0);
      for (int axis = 0; axis < 3; axis++) {
        vec3 basis = panel[axis].xyz;
        float extent = length(basis);
        gap[axis] = max(0.0, abs(dot(cameraOffset, basis / max(0.001, extent))) - extent * 0.5);
      }
      vCameraGap = length(gap);
    `);
    withWorld(shader);
    shader.fragmentShader = `
      precision highp sampler2DArray;
      varying vec3 vPanel; varying float vCameraGap; varying vec3 vWorld; varying vec3 vFace;
      uniform sampler2DArray wallAlbedo, wallNormal; uniform sampler2D sideMap; uniform vec4 sideBounds;
      uniform float wallMetres[${WALL_SLOTS}], wallMean[${WALL_SLOTS}]; uniform int plankLayer;
      ${TINT}
      ${LIGHT_PARS}
      ${shader.fragmentShader
        .replace('#include <color_fragment>', `
          ${cutaway ? `float coverage = smoothstep(0.6, 1.5, vCameraGap);
          float stipple = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
          if (stipple >= coverage) discard;` : ''}
          vec3 face = normalize(vFace);
          bool top = face.z > 0.5;
          vec2 tangent = top ? vec2(1.0, 0.0) : normalize(vec2(-face.y, face.x));
          float height = vWorld.z - detailFloorZ;
          vec2 metresUV = top ? vWorld.xy : vec2(dot(vWorld.xy, tangent), height);
          // Which room a face looks into decides its finish.
          vec2 probe = vWorld.xy + face.xy * 0.12;
          ivec2 sideSize = textureSize(sideMap, 0);
          vec4 side = top ? vec4(0.0) : texelFetch(sideMap,
            clamp(ivec2((probe - sideBounds.xy) / sideBounds.zw * vec2(sideSize)), ivec2(0), sideSize - 1), 0);
          int code = int(side.a * 255.0 + 0.5);
          int finish = ${breakable ? 'plankLayer' : 'code % 128'};
          float layer = float(finish);
          float scale = wallMetres[finish];
          vec2 stepX = dFdx(metresUV), stepY = dFdy(metresUV);
          vec3 uv = vec3(metresUV / scale, layer);
          vec4 base = textureGrad(wallAlbedo, uv, stepX / scale, stepY / scale);
          vec3 colour = ${breakable ? 'base.rgb' : 'code >= 128 ? detailTint(base.rgb, side.rgb, wallMean[finish]) : base.rgb'};
          float surfaceRough = base.a;
          vec3 bump = textureGrad(wallNormal, uv, stepX / scale, stepY / scale).xyz * 2.0 - 1.0;
          if (top) {
            // A clean dark cut through the wall, lit at its edges.
            float edge = smoothstep(0.34, 0.49, abs(vPanel.y));
            colour = vec3(0.026, 0.029, 0.033) * (0.8 + base.g) + vec3(0.085, 0.082, 0.074) * edge;
            surfaceRough = 0.9;
            bump = vec3(0.0, 0.0, 1.0);
            ${breakable ? `float phase = (vWorld.x + vWorld.y) / 0.36;
            float band = max(0.02, fwidth(phase));
            float stripe = smoothstep(-band, band, abs(fract(phase) - 0.5) - 0.25);
            colour = mix(vec3(0.03, 0.026, 0.022), vec3(0.83, 0.5, 0.045), stripe);` : ''}
          } else {
            ${breakable ? `
            // Boarded and battened: a reinforcement panel, with the hazard cue kept to the cap.
            float batten = max(1.0 - smoothstep(0.065, 0.075, abs(height - 0.42)), 1.0 - smoothstep(0.065, 0.075, abs(height - 1.55)));
            colour = mix(colour * vec3(1.06, 0.98, 0.86), vec3(0.075, 0.068, 0.058) * (0.7 + base.g), batten);
            float nail = 1.0 - smoothstep(0.014, 0.022, length(vec2(fract(metresUV.x / 0.16) - 0.5, 0.0) * 0.16
              + vec2(0.0, min(abs(height - 0.42), abs(height - 1.55)))));
            colour = mix(colour, vec3(0.3, 0.29, 0.27), nail);
            float trim = smoothstep(2.0, 2.03, height);
            colour = mix(colour, vec3(0.62, 0.37, 0.03), trim);
            ` : `
            float skirt = 1.0 - smoothstep(0.13, 0.145, height);
            float ledge = (1.0 - smoothstep(0.145, 0.17, height)) * (1.0 - skirt);
            colour = mix(colour, colour * vec3(0.34, 0.32, 0.3), skirt) * (1.0 + 0.35 * ledge);
            // Damp and scuffing gather low on the wall.
            colour *= mix(0.72, 1.0, smoothstep(0.1, 0.75, height + (base.g - 0.2) * 0.5));
            `}
          }
          diffuseColor.rgb = colour;
        `)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = surfaceRough;')
        .replace('#include <normal_fragment_maps>', `
          if (!top) {
            vec3 bumped = normalize(face + vec3(tangent * bump.x, bump.y) * 0.8);
            normal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz) * (dot(normal, vec3(viewMatrix * vec4(face, 0.0))) < 0.0 ? -1.0 : 1.0);
          }
        `)
        .replace('#include <aomap_fragment>', `
          #include <aomap_fragment>
          reflectedLight.indirectDiffuse += diffuseColor.rgb * detailPool(vWorld.xy + face.xy * 0.24, vWorld.z) * (top ? 0.0 : 1.0);
        `)}`;
  };

  /** Adds the baked pools to a standard material (props, textiles, figures are left alone). */
  const lit: Patch = shader => {
    Object.assign(shader.uniforms, uniforms);
    withWorld(shader);
    shader.fragmentShader = `
      varying vec3 vWorld; varying vec3 vFace;
      ${LIGHT_PARS}
      ${shader.fragmentShader.replace('#include <aomap_fragment>', `
        #include <aomap_fragment>
        reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * detailPool(vWorld.xy, vWorld.z);
      `)}`;
  };

  const textures: THREE.Texture[] = [region, tint, sides, light, floorAlbedo, floorNormal, wallAlbedo, wallNormal];
  return {
    mask, bake, uniforms, slab, wall, lit,
    /** For uploading ahead of the first draw. */
    textures,
    /** Re-bake for the walls now standing. */
    relight(spans: { a: Vec2; b: Vec2 }[]) {
      if (bake.update(spans)) light.needsUpdate = true;
    },
    /** `surroundings` keeps the sheet painted around the floor. */
    setIsolated(on: boolean, surroundings = false) {
      uniforms.detailLightStrength.value = on ? 1 : 0;
      uniforms.detailVoid.value = on && !surroundings ? 1 : 0;
    },
    dispose() {
      for (const texture of textures) texture.dispose();
    },
  };
}

export type Shading = NonNullable<ReturnType<typeof createShading>>;

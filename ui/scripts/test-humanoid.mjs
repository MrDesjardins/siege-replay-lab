import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  createHumanoidFigure, groundLift, humanoidBounds, humanoidHitBounds, humanoidPose, renderStance,
} from '../src/three/humanoid.ts';
import { renderOverlayScene } from '../src/three/layers.ts';

const materials = () => ({
  suit: new THREE.MeshBasicMaterial(),
  armor: new THREE.MeshBasicMaterial(),
  trim: new THREE.MeshBasicMaterial(),
});

const bounds = (stance) => {
  const rig = createHumanoidFigure(materials());
  const pose = rig.setPose(stance);
  rig.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rig.root, true);
  return { pose, box, size: box.getSize(new THREE.Vector3()) };
};

test('the shared humanoid rests every stance on the floor at the same grounded origin', () => {
  for (const stance of ['standing', 'crouched', 'prone']) {
    const { box, pose } = bounds(stance);
    assert.ok(box.min.z >= -1e-6, `${stance} passes through the floor: ${box.min.z}`);
    assert.ok(box.min.z < 1e-4, `${stance} should touch the floor, got ${box.min.z}`);
    assert.equal(pose.stance, stance);
  }
});

test('crouched bends hips and knees and lowers the torso instead of compressing the rig', () => {
  const standing = humanoidPose('standing');
  const crouched = humanoidPose('crouched');
  assert.notEqual(crouched.hip, 0);
  assert.ok(crouched.knee > 0);
  assert.ok(Math.abs(crouched.ankle + (crouched.hip + crouched.knee)) < 1e-9);
  assert.ok(crouched.torsoPitch > 0);
  assert.ok(crouched.rootLift < 0);
  // The measured floor contact stays close to the shared leg-length model.
  assert.ok(Math.abs(crouched.rootLift - groundLift(crouched.hip, crouched.knee)) < 0.05);
  assert.ok(crouched.rootLift < standing.rootLift);
});

test('crouched is shorter than standing and prone lies horizontally toward the heading', () => {
  const standing = bounds('standing');
  const crouched = bounds('crouched');
  const prone = bounds('prone');
  assert.ok(Math.abs(standing.size.z - 1.78) < 0.08);
  assert.ok(crouched.size.z < standing.size.z - 0.2);
  assert.ok(crouched.size.z > 1.0);
  assert.ok(Math.abs(prone.pose.rootYaw - Math.PI / 2) < 1e-9);
  assert.ok(prone.size.z < 0.8);
  assert.ok(prone.size.x > 1.5);
  assert.ok(prone.box.min.x >= -0.1);
  assert.ok(prone.box.max.x > standing.size.x);
});

test('prone is articulated rather than a rotated standing plank', () => {
  const prone = humanoidPose('prone');
  const standing = humanoidPose('standing');
  assert.ok(Math.abs(prone.shoulder) > 1, 'arms reach forward instead of hanging at the sides');
  assert.notEqual(prone.headPitch, standing.headPitch);
  // Torso and head rotations compose so the face ends along the heading.
  assert.ok(Math.abs(prone.torsoPitch + prone.headPitch + Math.PI / 2) < 1e-9);
  assert.notEqual(prone.hip, 0);
  assert.notEqual(prone.knee, 0);
  assert.ok(Math.abs(prone.ankle + (prone.hip + prone.knee)) < 1e-9);
});

test('unknown stance renders the neutral standing body', () => {
  assert.deepEqual(humanoidPose(null), humanoidPose('standing'));
  assert.deepEqual(humanoidPose(undefined), humanoidPose('standing'));
});

test('a prone candidate without a recorded heading keeps the neutral body', () => {
  assert.equal(renderStance('prone', false), null);
  assert.equal(renderStance('prone', true), 'prone');
  assert.equal(renderStance('crouched', false), 'crouched');
  assert.equal(renderStance('standing', false), 'standing');
  assert.equal(renderStance(null, true), null);
});

test('the invisible hit target follows the pose instead of towering over prone', () => {
  const standing = humanoidHitBounds('standing');
  const prone = humanoidHitBounds('prone');
  const crouched = humanoidHitBounds('crouched');
  assert.ok(prone.max.z < 1.1, `prone hit target ends too high: ${prone.max.z}`);
  assert.ok(prone.max.z - prone.min.z < (standing.max.z - standing.min.z) * 0.65);
  assert.ok(crouched.max.z < standing.max.z);
  // A ray from above the figure still selects it at the posed body.
  const center = prone.getCenter(new THREE.Vector3());
  const size = prone.getSize(new THREE.Vector3());
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  mesh.position.copy(center);
  mesh.scale.copy(size);
  mesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(center.x, center.y, 5), new THREE.Vector3(0, 0, -1));
  const hit = ray.intersectObject(mesh)[0];
  assert.ok(hit, 'the forgiving hit target must remain selectable');
  assert.ok(hit.point.z <= prone.max.z + 1e-6);
});

test('the posed bounds helper matches the rendered rig bounds', () => {
  for (const stance of ['standing', 'crouched', 'prone']) {
    const rendered = bounds(stance).box;
    const shared = humanoidBounds(stance);
    assert.ok(shared.min.distanceTo(rendered.min) < 1e-6);
    assert.ok(shared.max.distanceTo(rendered.max) < 1e-6);
  }
});

test('every created figure shares the same geometry objects', () => {
  const a = createHumanoidFigure(materials());
  const b = createHumanoidFigure(materials());
  const geometries = (rig) => {
    const out = [];
    rig.root.traverse(object => { if (object.isMesh) out.push(object.geometry); });
    return out;
  };
  const first = geometries(a);
  const second = geometries(b);
  assert.equal(first.length, second.length);
  first.forEach((geometry, index) => assert.equal(geometry, second[index]));
});

test('the interactive overlay pass clears only depth and restores scene, camera and renderer state', () => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#123456');
  const camera = new THREE.OrthographicCamera();
  const masks = [];
  const clears = [];
  const clearColor = new THREE.Color('#000000');
  let clearAlpha = 1;
  let autoClear = true;
  const renderer = {
    get autoClear() { return autoClear; },
    set autoClear(value) { autoClear = value; },
    getClearColor(target) { return target.copy(clearColor); },
    getClearAlpha() { return clearAlpha; },
    setClearColor(color, alpha) { clearColor.set(color); clearAlpha = alpha; },
    clear(color, depth, stencil) { clears.push({ autoClear, background: scene.background, color, depth, stencil }); },
    clearDepth() { clears.push({ depthOnly: true, autoClear }); },
    render(_scene, cam) { masks.push(cam.layers.mask); },
  };
  renderOverlayScene(renderer, scene, camera);
  assert.deepEqual(masks, [1, 2], 'map pass then overlay pass');
  assert.deepEqual(clears, [
    { autoClear: false, background: null, color: true, depth: true, stencil: true },
    { depthOnly: true, autoClear: false },
  ]);
  assert.ok(scene.background instanceof THREE.Color && scene.background.getHexString() === '123456');
  assert.equal(autoClear, true);
  assert.equal(camera.layers.mask, 1);
  assert.equal(clearAlpha, 1);
});

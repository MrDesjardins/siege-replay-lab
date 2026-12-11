/**
 * One shared humanoid for every 3D player body.
 *
 * The segmented geometry is the Aim figure's existing armour/suit/trim design,
 * split only at the joints it already implied so the same mesh can stand,
 * crouch, or lie prone. Standing reproduces the original Aim placement exactly;
 * crouched bends the hips and knees and lowers the waist instead of compressing
 * the whole rig; prone lies the body flat, reaches the arms forward and pitches
 * the head to face along the recorded heading instead of rotating a standing
 * plank. Root lift is measured from the posed vertices so every stance keeps
 * its feet origin at the same recorded point and touches the floor without
 * clipping through it.
 *
 * Poses are pure functions of the recorded stance, so seeking and recording are
 * deterministic. Recorded XYZ, heading, floor, death precedence and the 1.6 m
 * eye model stay outside this module. A prone pose needs a heading to lie
 * along; callers should use renderStance() so an unknown heading keeps the
 * neutral standing body instead of guessing +X.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type HumanoidStance = 'standing' | 'crouched' | 'prone';

const HIP_Z = 0.86;
const THIGH_L = 0.36;
const SHIN_L = 0.43;
const FOOT_HALF = 0.065;
const NECK_Z = 1.47;
const SHOULDER_Z = 1.28;
const SHOULDER_Y = 0.29;
const HIP_Y = 0.133;
const KNEE_Y = 0.136;

export const HUMANOID_HEIGHT = 1.78;

/** Each horizontal/upward side of the forgiving invisible hit target. */
export const HUMANOID_HIT_PADDING = 0.18;

export interface HumanoidPose {
  stance: HumanoidStance;
  /** Radians about local Y. Prone lies the body along +X without changing heading. */
  rootYaw: number;
  /** Metres added to the grounded root so no part of the pose passes through the floor. */
  rootLift: number;
  torsoPitch: number;
  headPitch: number;
  hip: number;
  knee: number;
  ankle: number;
  shoulder: number;
}

const box = (w: number, d: number, h: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, d, h).translate(x, y, z);
const chamfer = (r1: number, r2: number, h: number, x: number, y: number, z: number) =>
  new THREE.CylinderGeometry(r1, r2, h, 8).rotateX(Math.PI / 2).translate(x, y, z);

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

/* Geometry offsets are local to the joint group that rotates the segment. */
const TORSO = {
  suit: mergeParts([box(0.30, 0.41, 0.19, 0, 0, 0.02), box(0.18, 0.32, 0.40, -0.22, 0, 0.32)]),
  armor: mergeParts([chamfer(0.29, 0.22, 0.51, 0, 0, 0.31).scale(0.83, 1, 1)]),
  trim: mergeParts([box(0.024, 0.29, 0.043, 0.215, 0, 0.40)]),
};
const HEAD = {
  armor: mergeParts([chamfer(0.15, 0.14, 0.24, 0.02, 0, 0.15)]),
  trim: mergeParts([box(0.027, 0.215, 0.047, 0.152, 0, 0.164)]),
};
const armParts = (side: number) => ({
  suit: mergeParts([box(0.15, 0.14, 0.36, 0.04, side * 0.01, -0.22)]),
  armor: mergeParts([box(0.19, 0.17, 0.21, 0.01, 0, 0.03)]),
  trim: mergeParts([box(0.06, 0.025, 0.1, 0.075, side * 0.092, 0.03)]),
});
const thighParts = (side: number) => ({
  suit: mergeParts([box(0.19, 0.19, 0.33, 0, 0, -0.18)]),
  armor: mergeParts([box(0.20, 0.19, 0.16, 0.03, side * 0.002, -0.37)]),
  trim: undefined,
});
const shinParts = () => ({
  suit: mergeParts([box(0.16, 0.17, 0.34, -0.015, 0, -0.24)]),
});
const footParts = () => ({
  suit: mergeParts([box(0.27, 0.19, 0.13, 0.025, 0, 0)]),
});
const ARMS = [armParts(-1), armParts(1)];
const THIGHS = [thighParts(-1), thighParts(1)];
const SHINS = [shinParts(), shinParts()];
const FEET = [footParts(), footParts()];

/** Vertical drop of the ankle below the hip for a bent leg, using the shared segment lengths. */
export function ankleZ(hip: number, knee: number): number {
  return HIP_Z - THIGH_L * Math.cos(hip) - SHIN_L * Math.cos(hip + knee);
}

/** Analytic root lift for a bent leg; measured bounds below remain authoritative. */
export function groundLift(hip: number, knee: number): number {
  return FOOT_HALF - ankleZ(hip, knee);
}

/** The joint angles for one stance. Root lift is filled from the posed vertices. */
function basePose(stance: HumanoidStance): HumanoidPose {
  if (stance === 'prone') {
    // The frame lays the body along +X. Torso arches up slightly, the head pitches
    // back to look along the heading instead of at the floor, the arms reach
    // forward and the knees bend modestly with the heels raised.
    const torsoPitch = -0.08;
    const hip = 0.09;
    const knee = 0.16;
    return { stance, rootYaw: Math.PI / 2, rootLift: 0, torsoPitch,
      headPitch: -Math.PI / 2 - torsoPitch, shoulder: Math.PI,
      hip, knee, ankle: -(hip + knee) };
  }
  if (stance === 'crouched') {
    const hip = -0.95;
    const knee = 1.9;
    return { stance: 'crouched', rootYaw: 0, rootLift: 0, torsoPitch: 0.22,
      headPitch: -0.12, hip, knee, ankle: -(hip + knee), shoulder: -0.38 };
  }
  return { stance: 'standing', rootYaw: 0, rootLift: 0, torsoPitch: 0, headPitch: 0,
    hip: 0, knee: 0, ankle: 0, shoulder: 0 };
}

function normalizeStance(stance: HumanoidStance | null | undefined): HumanoidStance {
  return stance === 'crouched' || stance === 'prone' ? stance : 'standing';
}

/**
 * A stance that can be drawn for the available heading. Prone without a recorded
 * heading would have to lie along a guessed +X, so it keeps the neutral standing
 * body; the caller still labels the actual candidate stance.
 */
export function renderStance(
  stance: HumanoidStance | null | undefined,
  headingKnown: boolean,
): HumanoidStance | null {
  const value = stance === 'crouched' || stance === 'prone' || stance === 'standing' ? stance : null;
  return value === 'prone' && !headingKnown ? null : value;
}

export interface HumanoidMaterials {
  suit: THREE.Material;
  armor: THREE.Material;
  trim: THREE.Material;
}

const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry | undefined, material: THREE.Material) => {
  if (!geometry) return;
  const part = new THREE.Mesh(geometry, material);
  part.frustumCulled = false;
  parent.add(part);
};

/**
 * Shared segmented figure. All instances reuse one geometry set and own no
 * geometry; callers own and dispose their materials.
 */
export class HumanoidFigure {
  readonly root = new THREE.Group();
  private readonly frame = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly arms = [new THREE.Group(), new THREE.Group()];
  private readonly hips = [new THREE.Group(), new THREE.Group()];
  private readonly knees = [new THREE.Group(), new THREE.Group()];
  private readonly ankles = [new THREE.Group(), new THREE.Group()];

  constructor(materials: HumanoidMaterials) {
    this.root.name = 'humanoid';
    this.root.add(this.frame);
    const pelvis = new THREE.Group();
    pelvis.position.z = HIP_Z;
    this.frame.add(pelvis);

    add(this.torso, TORSO.suit, materials.suit);
    add(this.torso, TORSO.armor, materials.armor);
    add(this.torso, TORSO.trim, materials.trim);
    pelvis.add(this.torso);

    add(this.head, HEAD.armor, materials.armor);
    add(this.head, HEAD.trim, materials.trim);
    this.head.position.z = NECK_Z - HIP_Z;
    this.torso.add(this.head);

    for (const [index, side] of [-1, 1].entries()) {
      const arm = this.arms[index];
      add(arm, ARMS[index].suit, materials.suit);
      add(arm, ARMS[index].armor, materials.armor);
      add(arm, ARMS[index].trim, materials.trim);
      arm.position.set(0, side * SHOULDER_Y, SHOULDER_Z - HIP_Z);
      this.torso.add(arm);
    }

    for (const [index, side] of [-1, 1].entries()) {
      const hip = this.hips[index];
      add(hip, THIGHS[index].suit, materials.suit);
      add(hip, THIGHS[index].armor, materials.armor);
      hip.position.set(0, side * HIP_Y, 0);
      pelvis.add(hip);

      const knee = this.knees[index];
      add(knee, SHINS[index].suit, materials.suit);
      knee.position.set(0, side * (KNEE_Y - HIP_Y), -THIGH_L);
      hip.add(knee);

      const ankle = this.ankles[index];
      add(ankle, FEET[index].suit, materials.suit);
      ankle.position.set(0, 0, -SHIN_L);
      knee.add(ankle);
    }
  }

  /** Apply a fully measured pose, including its root lift. */
  setJointPose(pose: HumanoidPose): void {
    this.frame.rotation.set(0, pose.rootYaw, 0);
    this.frame.position.set(0, 0, pose.rootLift);
    this.torso.rotation.set(0, pose.torsoPitch, 0);
    this.head.rotation.set(0, pose.headPitch, 0);
    for (const arm of this.arms) arm.rotation.set(0, pose.shoulder, 0);
    for (const hip of this.hips) hip.rotation.set(0, pose.hip, 0);
    for (const knee of this.knees) knee.rotation.set(0, pose.knee, 0);
    for (const ankle of this.ankles) ankle.rotation.set(0, pose.ankle, 0);
  }

  setPose(stance: HumanoidStance | null | undefined): HumanoidPose {
    const pose = humanoidPose(stance);
    this.setJointPose(pose);
    return pose;
  }

  /** Put the whole figure on one camera layer, e.g. an interactive overlay pass. */
  setLayer(layer: number): void {
    this.root.traverse((object) => object.layers.set(layer));
  }

  /** Draw order for the whole figure; the hit/heading overlays sort separately. */
  setRenderOrder(order: number): void {
    this.root.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) (object as THREE.Mesh).renderOrder = order;
    });
  }
}

interface PoseData {
  pose: HumanoidPose;
  bounds: THREE.Box3;
}

const POSE_DATA = new Map<HumanoidStance, PoseData>();
let probe: HumanoidFigure | undefined;

function probeRig(): HumanoidFigure {
  if (!probe) {
    probe = new HumanoidFigure({
      suit: new THREE.MeshBasicMaterial(),
      armor: new THREE.MeshBasicMaterial(),
      trim: new THREE.MeshBasicMaterial(),
    });
  }
  return probe;
}

function measurePose(stance: HumanoidStance): PoseData {
  const cached = POSE_DATA.get(stance);
  if (cached) return cached;
  // Measure on a detached rig so a scene parent's scale or rotation cannot skew
  // the floor contact. The lift is the exact vertex penetration of the pose.
  const rig = probeRig();
  const pose = basePose(stance);
  rig.setJointPose(pose);
  rig.root.updateMatrixWorld(true);
  // Precise vertex bounds, not rotated local AABBs, decide floor contact.
  const raw = new THREE.Box3().setFromObject(rig.root, true);
  pose.rootLift = -raw.min.z;
  rig.setJointPose(pose);
  rig.root.updateMatrixWorld(true);
  const data = { pose, bounds: new THREE.Box3().setFromObject(rig.root, true) };
  POSE_DATA.set(stance, data);
  return data;
}

/** A deterministic, blend-free pose for one recorded stance, with measured floor contact. */
export function humanoidPose(stance: HumanoidStance | null | undefined): HumanoidPose {
  return { ...measurePose(normalizeStance(stance)).pose };
}

/** The posed local bounds after floor contact; shared by hit targets and label anchors. */
export function humanoidBounds(stance: HumanoidStance | null | undefined): THREE.Box3 {
  return measurePose(normalizeStance(stance)).bounds.clone();
}

/**
 * Forgiving invisible hit target for hover/selection. It follows the posed body,
 * so a prone figure no longer carries a two-metre cylinder high above it.
 */
export function humanoidHitBounds(stance: HumanoidStance | null | undefined): THREE.Box3 {
  const bounds = humanoidBounds(stance);
  bounds.min.x -= HUMANOID_HIT_PADDING;
  bounds.max.x += HUMANOID_HIT_PADDING;
  bounds.min.y -= HUMANOID_HIT_PADDING;
  bounds.max.y += HUMANOID_HIT_PADDING;
  bounds.min.z = Math.max(-0.04, bounds.min.z - HUMANOID_HIT_PADDING);
  bounds.max.z += HUMANOID_HIT_PADDING;
  return bounds;
}

export function createHumanoidFigure(materials: HumanoidMaterials): HumanoidFigure {
  return new HumanoidFigure(materials);
}

// Shared camera-navigation math for the 3D stages.
//
// Every 3D view uses the same mouse/keyboard convention. The viewer helpers
// here are pure so the angle, clamping and step rules can be unit tested and
// stay identical where a view wires them to a different camera implementation.
//
// The world is Z-up and world +y is map north (the top of the blueprint sheets).

export type Vec2 = readonly [number, number];

/** Degrees of yaw applied by the Rotate left / Rotate right buttons. */
export const ROTATE_STEP_DEG = 45;
/** Degrees of elevation applied by the Tilt up / Tilt down buttons. */
export const TILT_STEP_DEG = 15;
/** Lowest elevation above the floor plane a nav action may reach. */
export const MIN_ELEVATION_DEG = 10;
/** Highest elevation a nav action may reach; straight down is 90. */
export const MAX_ELEVATION_DEG = 89;
/** Multiplier for one Zoom in / Zoom out step. */
export const ZOOM_STEP = 1.25;

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Wrap a degree angle into (-180, 180]. */
export function wrapDegrees(deg: number): number {
  const wrapped = ((deg + 180) % 360 + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/** Wrap a radian angle into (-PI, PI]. */
export function wrapRadians(rad: number): number {
  const wrapped = ((rad + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return wrapped === -Math.PI ? Math.PI : wrapped;
}

/**
 * Where map north appears on screen, in degrees clockwise from "up".
 *
 * `forward` is the camera's horizontal look direction in world XY. When the
 * camera looks due north (+y) north is straight up and the angle is 0; looking
 * east (+x) puts north 90 degrees to the left, reported as 270.
 */
export function compassAngleDeg(forward: Vec2): number {
  const [x, y] = forward;
  const angle = Math.atan2(-x, y) * RAD2DEG;
  return ((angle % 360) + 360) % 360;
}

/** World azimuth of a horizontal vector, in degrees counter-clockwise from +x. */
export function azimuthDeg(vector: Vec2): number {
  return Math.atan2(vector[1], vector[0]) * RAD2DEG;
}

/**
 * Signed rotation, in radians, that turns the given horizontal look direction
 * to due north (+y) so map north sits at the top of the view.
 */
export function northUpAzimuth(forward: Vec2): number {
  return wrapRadians(Math.PI / 2 - Math.atan2(forward[1], forward[0]));
}

/** Clamp an elevation angle (degrees above the floor) to the shared range. */
export function clampElevation(deg: number, min = MIN_ELEVATION_DEG, max = MAX_ELEVATION_DEG): number {
  return clamp(deg, min, max);
}

/** camera-controls polar angle (radians from world +z, straight down at 0). */
export function elevationToPolar(elevationDeg: number): number {
  return (90 - elevationDeg) * DEG2RAD;
}

/** Inverse of {@link elevationToPolar}. */
export function polarToElevation(polarRad: number): number {
  return 90 - polarRad * RAD2DEG;
}

/** Match Aim's CameraControls orbit convention for an explicit Z-up camera.
 * CameraControls uses previous-minus-current pointer deltas and scales both
 * axes by canvas height. World elevation runs opposite to its polar angle.
 */
export function orbitDragDelta(dx: number, dy: number, canvasHeight: number): Vec2 {
  const radiansPerPixel = 2 * Math.PI / Math.max(1, canvasHeight);
  return [-dx * radiansPerPixel, dy * radiansPerPixel];
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface IKResult {
  mid: Vec2;
  end: Vec2;
  clamped: boolean;
}

export function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(v: Vec2, s: number): Vec2 {
  return { x: v.x * s, y: v.y * s };
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec2(a: Vec2, b: Vec2, t: number): Vec2 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function easeOutQuart(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - Math.pow(1 - u, 4);
}

export function easeOutCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - Math.pow(1 - u, 3);
}

export function easeInOutCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

/**
 * Analytical 2-bone Inverse Kinematics solver in 2D canvas coordinates (+X right, +Y down).
 * Never detaches, stretches, or returns NaN regardless of target distance.
 *
 * @param root Origin joint (hip or shoulder)
 * @param target Desired effector position (foot or hand)
 * @param len1 Upper limb length (thigh or upperArm)
 * @param len2 Lower limb length (shin or forearm)
 * @param bendSign +1 or -1 controlling elbow/knee bend side
 */
export function solveTwoBoneIK(
  root: Vec2,
  target: Vec2,
  len1: number,
  len2: number,
  bendSign: 1 | -1,
): IKResult {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);

  const minReach = Math.abs(len1 - len2) + 0.001;
  const maxReach = (len1 + len2) * 0.997;

  let clamped = false;
  let d = rawDist;
  if (d < minReach) {
    d = minReach;
    clamped = true;
  } else if (d > maxReach) {
    d = maxReach;
    clamped = true;
  }

  const baseAngle = rawDist > 0.0001 ? Math.atan2(dy, dx) : 0;

  // Law of cosines for angle at root joint
  const cosAngle = clamp(
    (len1 * len1 + d * d - len2 * len2) / (2 * len1 * d),
    -1,
    1,
  );
  const offsetAngle = Math.acos(cosAngle);
  const jointAngle = baseAngle + bendSign * offsetAngle;

  const mid: Vec2 = {
    x: root.x + Math.cos(jointAngle) * len1,
    y: root.y + Math.sin(jointAngle) * len1,
  };

  const end: Vec2 = clamped
    ? {
        x: root.x + Math.cos(baseAngle) * d,
        y: root.y + Math.sin(baseAngle) * d,
      }
    : { x: target.x, y: target.y };

  return { mid, end, clamped };
}

/**
 * Solves 2-bone IK by evaluating both bend polarities and picking the solution whose
 * mid-joint (elbow/knee) lies closest to an anatomical pole target.
 * Guarantees continuous, flip-free elbow placement even when the hand rests across the chest.
 */
export function solveTwoBoneIKWithPole(
  root: Vec2,
  target: Vec2,
  len1: number,
  len2: number,
  pole: Vec2,
): IKResult {
  const solPos = solveTwoBoneIK(root, target, len1, len2, 1);
  const solNeg = solveTwoBoneIK(root, target, len1, len2, -1);
  const dPos = Math.hypot(solPos.mid.x - pole.x, solPos.mid.y - pole.y);
  const dNeg = Math.hypot(solNeg.mid.x - pole.x, solNeg.mid.y - pole.y);
  return dPos <= dNeg ? solPos : solNeg;
}

export interface FighterMetrics {
  scale: number;
  groundY: number;
  torsoLen: number;
  neckLen: number;
  headRadius: number;
  shoulderHalfWidth: number;
  hipHalfWidth: number;
  thighLen: number;
  shinLen: number;
  upperArmLen: number;
  forearmLen: number;
}

/**
 * Computes fighter proportions calibrated to the Personal Space Circle radius (R)
 * so every strike archetype can cleanly reach the exact perimeter without stretching.
 */
export function getFighterMetrics(cy: number, circleRadius: number): FighterMetrics {
  const s = circleRadius;
  return {
    scale: s,
    groundY: cy + 0.84 * s,
    torsoLen: 0.46 * s,
    neckLen: 0.075 * s,
    headRadius: 0.115 * s,
    shoulderHalfWidth: 0.125 * s,
    hipHalfWidth: 0.08 * s,
    thighLen: 0.44 * s,
    shinLen: 0.44 * s,
    upperArmLen: 0.315 * s,
    forearmLen: 0.305 * s,
  };
}

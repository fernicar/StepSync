import {
  FighterRole,
  HitstopPoseLibrary,
  LimbId,
  NormalizedBand,
  PerformerPoseLibrary,
  PoseBendSigns,
  PoseKeyframe,
  PoseVec2,
  StrikePoseDefinition,
  StrikeStyle,
  StrikeTrailConfig,
  TauntId,
  TauntPoseDefinition,
  TuningConfig,
} from './types';
import {
  clamp,
  getFighterMetrics,
  lerp,
  lerpVec2,
  solveTwoBoneIK,
  Vec2,
} from './ikSolver';
import type { StickmanSkeleton } from './stickmanAnimator';
import bundledPoseLibraryRaw from './defaultHitstopPoseLibrary.json';

export const POSE_STORAGE_KEY = 'psf2_hitstop_pose_library_v1';
export const POSE_PUBLIC_SIG_KEY = 'psf2_public_pose_sig_v1';

let publicDefaultPoseLibrary: HitstopPoseLibrary | null = null;
let bundledDefaultPoseLibraryCache: HitstopPoseLibrary | null = null;

export interface PoseStyleMeta {
  style: StrikeStyle;
  band: NormalizedBand;
  label: string;
  limb: LimbId;
  defaultAngleDeg: number; // Facing-right canonical target angle in degrees
  primaryRoles: FighterRole[];
  defaultWindupHoldScale?: number;
}

export const POSE_STYLE_LIST: PoseStyleMeta[] = [
  // Kicks (White primary)
  { style: 'sideKick', band: 'kick', label: 'Side Kick', limb: 'rightLeg', defaultAngleDeg: 6, primaryRoles: ['white'] },
  { style: 'risingKick', band: 'kick', label: 'Rising Kick', limb: 'rightLeg', defaultAngleDeg: -6, primaryRoles: ['white'] },
  { style: 'axeDropKick', band: 'kick', label: 'Axe Drop Kick', limb: 'rightLeg', defaultAngleDeg: 10, primaryRoles: ['white'], defaultWindupHoldScale: 1.35 },
  { style: 'roundhouseKick', band: 'kick', label: 'Roundhouse Kick', limb: 'rightLeg', defaultAngleDeg: 2, primaryRoles: ['white'] },
  { style: 'spinningKick', band: 'kick', label: 'Spinning Kick', limb: 'rightLeg', defaultAngleDeg: -5, primaryRoles: ['white'] },
  { style: 'scissorsKick', band: 'kick', label: 'Scissors Open Kick', limb: 'bothLegs', defaultAngleDeg: -3, primaryRoles: ['white'] },
  { style: 'lowSweepKick', band: 'kick', label: 'Low Sweep Kick', limb: 'rightLeg', defaultAngleDeg: 16, primaryRoles: ['white'] },
  { style: 'backKick', band: 'kick', label: 'Back Kick', limb: 'rightLeg', defaultAngleDeg: 6, primaryRoles: ['white'] },
  { style: 'flyingKick', band: 'kick', label: 'Flying Side Kick', limb: 'rightLeg', defaultAngleDeg: -4, primaryRoles: ['white'] },

  // Snares — Clone signature momentum forms + White classic punches
  { style: 'supermanPunch', band: 'snare', label: 'Superman Punch', limb: 'rightArm', defaultAngleDeg: -6, primaryRoles: ['paleBlue', 'deepBlue'] },
  { style: 'dragonLunge', band: 'snare', label: 'Dragon Lunge', limb: 'rightArm', defaultAngleDeg: -2, primaryRoles: ['paleBlue', 'deepBlue'] },
  { style: 'doublePalm', band: 'snare', label: 'Double Palm', limb: 'bothArms', defaultAngleDeg: -4, primaryRoles: ['paleBlue', 'deepBlue'] },
  { style: 'overheadSnap', band: 'snare', label: 'Overhead Snap', limb: 'rightArm', defaultAngleDeg: -8, primaryRoles: ['paleBlue', 'deepBlue'] },
  { style: 'straightCross', band: 'snare', label: 'Straight Cross', limb: 'rightArm', defaultAngleDeg: -6, primaryRoles: ['white'] },
  { style: 'hookPunch', band: 'snare', label: 'Power Hook', limb: 'rightArm', defaultAngleDeg: -5, primaryRoles: ['white', 'paleBlue', 'deepBlue'] },
  { style: 'spinningBackfist', band: 'snare', label: 'Spinning Backfist', limb: 'rightArm', defaultAngleDeg: -6, primaryRoles: ['white', 'paleBlue', 'deepBlue'] },
  { style: 'palmThrust', band: 'snare', label: 'Palm Thrust', limb: 'rightArm', defaultAngleDeg: -4, primaryRoles: ['white'] },
  { style: 'leadJab', band: 'snare', label: 'Lead Jab', limb: 'rightArm', defaultAngleDeg: -6, primaryRoles: ['white'] },

  // Hi-Hats
  { style: 'knifeHand', band: 'hat', label: 'Knife Hand', limb: 'rightArm', defaultAngleDeg: -25, primaryRoles: ['white', 'paleBlue', 'deepBlue'] },
  { style: 'diagParry', band: 'hat', label: 'Diagonal Parry', limb: 'rightArm', defaultAngleDeg: -25, primaryRoles: ['white', 'paleBlue', 'deepBlue'] },
  { style: 'diagJab', band: 'hat', label: 'Diagonal Jab', limb: 'rightArm', defaultAngleDeg: -25, primaryRoles: ['white', 'paleBlue', 'deepBlue'] },
  { style: 'elbowSlash', band: 'hat', label: 'Elbow Slash', limb: 'rightArm', defaultAngleDeg: -25, primaryRoles: ['white', 'paleBlue', 'deepBlue'] },

  // Toms
  { style: 'shoryukenUppercut', band: 'tom', label: 'Rising Uppercut', limb: 'rightArm', defaultAngleDeg: -85, primaryRoles: ['white', 'paleBlue', 'deepBlue'] },
  { style: 'skySlam', band: 'tom', label: 'Double Sky Slam', limb: 'bothArms', defaultAngleDeg: -90, primaryRoles: ['white', 'paleBlue', 'deepBlue'] },
  { style: 'risingSkyKick', band: 'tom', label: 'Rising Sky Kick', limb: 'rightLeg', defaultAngleDeg: -85, primaryRoles: ['white', 'paleBlue', 'deepBlue'] },
  { style: 'hammerFist', band: 'tom', label: 'Hammer Fist', limb: 'rightArm', defaultAngleDeg: -85, primaryRoles: ['white', 'paleBlue', 'deepBlue'] },
];

export const TAUNT_META: Array<{ id: TauntId; label: string }> = [
  { id: 'taunt0', label: 'Crossed Arms Watch' },
  { id: 'taunt1', label: 'Beckoning Taunt' },
  { id: 'taunt2', label: 'Focused Charge Stance' },
];

function cloneVec(v: PoseVec2): PoseVec2 {
  return { x: Number(v.x.toFixed(4)), y: Number(v.y.toFixed(4)) };
}

export function clonePoseKeyframe(kf: PoseKeyframe): PoseKeyframe {
  return {
    hipShiftX: Number(kf.hipShiftX.toFixed(4)),
    hipShiftY: Number(kf.hipShiftY.toFixed(4)),
    torsoAngle: Number(kf.torsoAngle.toFixed(4)),
    twist: Number(kf.twist.toFixed(4)),
    leftFoot: cloneVec(kf.leftFoot),
    rightFoot: cloneVec(kf.rightFoot),
    leftHand: cloneVec(kf.leftHand),
    rightHand: cloneVec(kf.rightHand),
    bendSigns: { ...kf.bendSigns },
  };
}

export function lerpPoseKeyframe(a: PoseKeyframe, b: PoseKeyframe, t: number): PoseKeyframe {
  const u = clamp(t, 0, 1);
  return {
    hipShiftX: lerp(a.hipShiftX, b.hipShiftX, u),
    hipShiftY: lerp(a.hipShiftY, b.hipShiftY, u),
    torsoAngle: lerp(a.torsoAngle, b.torsoAngle, u),
    twist: lerp(a.twist, b.twist, u),
    leftFoot: lerpVec2(a.leftFoot, b.leftFoot, u),
    rightFoot: lerpVec2(a.rightFoot, b.rightFoot, u),
    leftHand: lerpVec2(a.leftHand, b.leftHand, u),
    rightHand: lerpVec2(a.rightHand, b.rightHand, u),
    bendSigns: u >= 0.35 ? { ...b.bendSigns } : { ...a.bendSigns },
  };
}

/**
 * Mirrors a Right-facing canonical PoseKeyframe to Left-facing (-1) or leaves as-is (+1).
 * Swaps left/right limb targets and flips X, torsoAngle, twist, and IK bendSigns cleanly.
 */
export function mirrorPoseKeyframe(kf: PoseKeyframe, facing: number): PoseKeyframe {
  if (facing >= 0) return kf;
  return {
    hipShiftX: -kf.hipShiftX,
    hipShiftY: kf.hipShiftY,
    torsoAngle: -kf.torsoAngle,
    twist: -kf.twist,
    leftFoot: { x: -kf.rightFoot.x, y: kf.rightFoot.y },
    rightFoot: { x: -kf.leftFoot.x, y: kf.leftFoot.y },
    leftHand: { x: -kf.rightHand.x, y: kf.rightHand.y },
    rightHand: { x: -kf.leftHand.x, y: kf.leftHand.y },
    bendSigns: {
      leftLeg: (kf.bendSigns.rightLeg === 1 ? -1 : 1) as 1 | -1,
      rightLeg: (kf.bendSigns.leftLeg === 1 ? -1 : 1) as 1 | -1,
      leftArm: (kf.bendSigns.rightArm === 1 ? -1 : 1) as 1 | -1,
      rightArm: (kf.bendSigns.leftArm === 1 ? -1 : 1) as 1 | -1,
    },
  };
}

export function cloneTrailConfig(trail: StrikeTrailConfig): StrikeTrailConfig {
  return {
    enabled: Boolean(trail.enabled),
    from: cloneVec(trail.from),
    midControl: cloneVec(trail.midControl),
    thickness: Number(clamp(trail.thickness, 3, 28).toFixed(2)),
    intensity: Number(clamp(trail.intensity, 0.1, 1.8).toFixed(3)),
  };
}

export function mirrorTrailConfig(trail: StrikeTrailConfig, facing: number): StrikeTrailConfig {
  if (facing >= 0) return trail;
  return {
    ...trail,
    from: { x: -trail.from.x, y: trail.from.y },
    midControl: { x: -trail.midControl.x, y: trail.midControl.y },
  };
}

export function getStrikeMetaForDef(def: StrikePoseDefinition): PoseStyleMeta {
  const builtin = POSE_STYLE_LIST.find((m) => m.style === def.style);
  if (builtin) {
    return {
      ...builtin,
      label: def.label || builtin.label,
      band: def.band || builtin.band,
      limb: def.limb ?? builtin.limb,
      defaultAngleDeg: def.defaultAngleDeg ?? builtin.defaultAngleDeg,
    };
  }
  const fallbackAngle =
    def.band === 'kick' ? 4 : def.band === 'hat' ? -25 : def.band === 'tom' ? -85 : -5;
  return {
    style: def.style,
    band: def.band,
    label: def.label || 'Custom Move',
    limb: def.limb ?? (def.band === 'kick' ? 'rightLeg' : 'rightArm'),
    defaultAngleDeg: def.defaultAngleDeg ?? fallbackAngle,
    primaryRoles: ['white', 'paleBlue', 'deepBlue'],
    defaultWindupHoldScale: 1.0,
  };
}

/**
 * Computes the exact interior angle (in degrees, 0..180) between upper (root->mid)
 * and lower (mid->end) segments of a 2-bone limb. 180° = straight, 15° = tight bend.
 */
export function computeJointInteriorDeg(root: Vec2, mid: Vec2, end: Vec2): number {
  const ax = root.x - mid.x;
  const ay = root.y - mid.y;
  const bx = end.x - mid.x;
  const by = end.y - mid.y;
  const la = Math.hypot(ax, ay);
  const lb = Math.hypot(bx, by);
  if (la < 1e-4 || lb < 1e-4) return 180;
  const cos = clamp((ax * bx + ay * by) / (la * lb), -1, 1);
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Enforces a maximum bend angle helper (180° - minInteriorDeg) while always saving at least
 * 15° between joint parts so limbs never collapse to 0°.
 */
export function clampTargetByMaxBend(
  root: Vec2,
  target: Vec2,
  len1: number,
  len2: number,
  maxBendDeg: number,
): Vec2 {
  const clampedBend = clamp(maxBendDeg, 20, 165);
  const minInteriorRad = ((180 - clampedBend) * Math.PI) / 180;
  const dMinAngle = Math.sqrt(
    Math.max(0.0001, len1 * len1 + len2 * len2 - 2 * len1 * len2 * Math.cos(minInteriorRad)),
  );
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  if (rawDist >= dMinAngle) return target;
  if (rawDist < 1e-5) {
    return { x: root.x, y: root.y + dMinAngle };
  }
  const s = dMinAngle / rawDist;
  return {
    x: root.x + dx * s,
    y: root.y + dy * s,
  };
}

export function computeAutoTrailFromKeyframes(params: {
  windup: PoseKeyframe;
  hitstop: PoseKeyframe;
  limb: LimbId;
  angleDeg: number;
  band: NormalizedBand;
}): StrikeTrailConfig {
  const { windup, hitstop, limb, angleDeg, band } = params;
  const isLeg = limb === 'leftLeg' || limb === 'rightLeg' || limb === 'bothLegs';
  const key =
    limb === 'leftLeg'
      ? 'leftFoot'
      : limb === 'rightLeg' || limb === 'bothLegs'
        ? 'rightFoot'
        : limb === 'leftArm'
          ? 'leftHand'
          : 'rightHand';
  const wPt = windup[key];
  const hPt = hitstop[key];
  const from = lerpVec2(wPt, hPt, 0.18);
  const rad = (angleDeg * Math.PI) / 180;
  const to = { x: Math.cos(rad), y: Math.sin(rad) };
  const midX = (from.x + to.x) * 0.5;
  const midY = (from.y + to.y) * 0.5;
  const pivotY = isLeg ? 0.065 : -0.39;
  const outX = midX - 0.03;
  const outY = midY - pivotY;
  const outLen = Math.hypot(outX, outY) || 1;
  const bulge = band === 'hat' ? 0.16 : 0.24;
  return {
    enabled: true,
    from: cloneVec(from),
    midControl: cloneVec({
      x: midX + (outX / outLen) * bulge,
      y: midY + (outY / outLen) * bulge,
    }),
    thickness: band === 'hat' ? 7.5 : band === 'tom' ? 13 : 11,
    intensity: band === 'hat' ? 0.72 : 1.0,
  };
}

function getDefaultHitPoint(meta: PoseStyleMeta): PoseVec2 {
  let deg = meta.defaultAngleDeg;
  if (meta.style === 'risingKick') deg -= 9;
  else if (meta.style === 'flyingKick' || meta.style === 'scissorsKick') deg -= 6;
  else if (meta.style === 'spinningKick') deg -= 8;
  else if (meta.style === 'axeDropKick') deg += 6;
  else if (meta.style === 'lowSweepKick') deg += 9;
  const rad = (deg * Math.PI) / 180;
  return {
    x: Number(Math.cos(rad).toFixed(4)),
    y: Number(Math.sin(rad).toFixed(4)),
  };
}

function getDefaultTrailForStyle(
  meta: PoseStyleMeta,
  windup: PoseKeyframe,
  hitPt: PoseVec2,
): StrikeTrailConfig {
  const rad = (meta.defaultAngleDeg * Math.PI) / 180;
  const isLeg = meta.limb === 'leftLeg' || meta.limb === 'rightLeg' || meta.limb === 'bothLegs';
  const pivot: PoseVec2 = isLeg ? { x: 0.03, y: 0.065 } : { x: 0.05, y: -0.39 };

  let from: PoseVec2;
  if (meta.style === 'axeDropKick') {
    from = { x: Math.cos(rad - 0.85) * 0.96, y: Math.sin(rad - 0.85) * 0.96 };
  } else if (meta.style === 'risingKick' || meta.style === 'roundhouseKick') {
    from = { x: Math.cos(rad + 0.78) * 0.94, y: Math.sin(rad + 0.78) * 0.94 };
  } else if (meta.style === 'spinningBackfist' || meta.style === 'hookPunch') {
    from = { x: Math.cos(rad - 0.72) * 0.86, y: Math.sin(rad - 0.72) * 0.86 };
  } else if (meta.style === 'shoryukenUppercut' || meta.style === 'risingSkyKick') {
    from = { x: hitPt.x - 0.28, y: 0.25 };
  } else if (meta.style === 'flyingKick' || meta.style === 'scissorsKick') {
    from = { x: -0.24, y: 0.18 };
  } else if (meta.style === 'spinningKick') {
    from = { x: Math.cos(rad + 1.15) * 0.92, y: Math.sin(rad + 1.15) * 0.92 };
  } else if (meta.style === 'hammerFist' || meta.style === 'overheadSnap') {
    from = { x: Math.cos(rad - 0.78) * 0.94, y: Math.sin(rad - 0.78) * 0.94 };
  } else if (meta.style === 'supermanPunch') {
    from = { x: -0.26, y: -0.14 };
  } else {
    const chPt = isLeg ? windup.rightFoot : windup.rightHand;
    from = lerpVec2(chPt, hitPt, isLeg ? 0.2 : 0.18);
  }

  const midX = (from.x + hitPt.x) * 0.5;
  const midY = (from.y + hitPt.y) * 0.5;
  const outX = midX - pivot.x;
  const outY = midY - pivot.y;
  const len = Math.hypot(outX, outY) || 1;
  const isArcStrike =
    meta.style === 'axeDropKick' ||
    meta.style === 'risingKick' ||
    meta.style === 'roundhouseKick' ||
    meta.style === 'flyingKick' ||
    meta.style === 'spinningKick' ||
    meta.style === 'scissorsKick' ||
    meta.style === 'spinningBackfist' ||
    meta.style === 'hookPunch' ||
    meta.style === 'hammerFist' ||
    meta.style === 'overheadSnap' ||
    meta.style === 'knifeHand';

  const midControl: PoseVec2 = isArcStrike
    ? {
        x:
          midX +
          (outX / len) *
            (meta.style === 'axeDropKick' ||
            meta.style === 'roundhouseKick' ||
            meta.style === 'overheadSnap' ||
            meta.style === 'spinningKick'
              ? 0.36
              : meta.style === 'flyingKick' || meta.style === 'scissorsKick'
                ? 0.26
                : 0.24),
        y:
          midY +
          (outY / len) *
            (meta.style === 'axeDropKick' ||
            meta.style === 'roundhouseKick' ||
            meta.style === 'overheadSnap' ||
            meta.style === 'spinningKick'
              ? 0.36
              : meta.style === 'flyingKick' || meta.style === 'scissorsKick'
                ? 0.26
                : 0.24),
      }
    : { x: midX + 0.05, y: midY - 0.07 };

  const thickness =
    meta.style === 'axeDropKick' || meta.style === 'roundhouseKick' || meta.style === 'spinningKick'
      ? 14
      : meta.band === 'hat'
        ? 7.5
        : meta.band === 'tom'
          ? 13
          : 11;

  return {
    enabled: true,
    from: cloneVec(from),
    midControl: cloneVec(midControl),
    thickness,
    intensity: meta.band === 'hat' ? 0.72 : 1.0,
  };
}

function buildDefaultStrikePose(meta: PoseStyleMeta): StrikePoseDefinition {
  const hitPt = getDefaultHitPoint(meta);
  const groundY = 0.84;

  // Canonical Right-facing standing guard baselines
  const standLeftFoot: PoseVec2 = { x: -0.34, y: groundY };
  const standRightFoot: PoseVec2 = { x: 0.34, y: groundY };
  const tuckedSupportFoot: PoseVec2 = { x: -0.05, y: groundY };
  const guardLeftHand: PoseVec2 = { x: 0.213, y: -0.2644 };
  const guardRightHand: PoseVec2 = { x: 0.273, y: -0.4544 };
  const hikiteLeftHand: PoseVec2 = { x: -0.14, y: -0.18 };

  const defaultBends: PoseBendSigns = {
    leftLeg: -1,
    rightLeg: -1,
    leftArm: 1,
    rightArm: 1,
  };

  let windup: PoseKeyframe;
  let hitstop: PoseKeyframe;

  switch (meta.style) {
    case 'risingKick':
      windup = {
        hipShiftX: -0.05,
        hipShiftY: 0.06,
        torsoAngle: -0.14,
        twist: 0.15,
        leftFoot: tuckedSupportFoot,
        rightFoot: { x: 0.24, y: groundY - 0.06 },
        leftHand: { x: -0.12, y: -0.24 },
        rightHand: { x: 0.22, y: -0.44 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.11,
        hipShiftY: -0.06,
        torsoAngle: -0.44,
        twist: 0.52,
        leftFoot: { x: -0.04, y: groundY },
        rightFoot: hitPt,
        leftHand: { x: -0.18, y: -0.22 },
        rightHand: { x: 0.18, y: -0.44 },
        bendSigns: { ...defaultBends },
      };
      break;

    case 'axeDropKick':
      windup = {
        hipShiftX: 0.03,
        hipShiftY: -0.11,
        torsoAngle: -0.32,
        twist: 0.2,
        leftFoot: { x: -0.05, y: groundY - 0.04 },
        rightFoot: { x: 0.50, y: -0.72 },
        leftHand: { x: -0.14, y: -0.26 },
        rightHand: { x: 0.20, y: -0.46 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.19,
        hipShiftY: 0.10,
        torsoAngle: 0.20,
        twist: 0.35,
        leftFoot: { x: -0.04, y: groundY },
        rightFoot: hitPt,
        leftHand: { x: -0.18, y: -0.16 },
        rightHand: { x: 0.22, y: -0.34 },
        bendSigns: { ...defaultBends },
      };
      break;

    case 'roundhouseKick':
      windup = {
        hipShiftX: -0.05,
        hipShiftY: 0.04,
        torsoAngle: -0.12,
        twist: -0.45,
        leftFoot: tuckedSupportFoot,
        rightFoot: { x: 0.14, y: -0.04 },
        leftHand: guardLeftHand,
        rightHand: guardRightHand,
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.16,
        hipShiftY: -0.03,
        torsoAngle: -0.39,
        twist: 0.85,
        leftFoot: { x: -0.04, y: groundY },
        rightFoot: hitPt,
        leftHand: { x: -0.16, y: -0.22 },
        rightHand: { x: 0.22, y: -0.40 },
        bendSigns: { ...defaultBends },
      };
      break;

    case 'spinningKick':
      windup = {
        hipShiftX: -0.06,
        hipShiftY: 0.06,
        torsoAngle: -0.16,
        twist: -0.95,
        leftFoot: tuckedSupportFoot,
        rightFoot: { x: -0.28, y: 0.22 },
        leftHand: { x: -0.10, y: -0.24 },
        rightHand: { x: 0.18, y: -0.38 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.14,
        hipShiftY: -0.08,
        torsoAngle: -0.50,
        twist: 1.06,
        leftFoot: { x: -0.04, y: groundY },
        rightFoot: hitPt,
        leftHand: { x: -0.18, y: -0.24 },
        rightHand: { x: 0.16, y: -0.42 },
        bendSigns: { ...defaultBends },
      };
      break;

    case 'scissorsKick':
      windup = {
        hipShiftX: 0.02,
        hipShiftY: 0.10,
        torsoAngle: -0.10,
        twist: 0.15,
        leftFoot: { x: 0.14, y: 0.42 },
        rightFoot: { x: -0.10, y: 0.44 },
        leftHand: { x: -0.24, y: -0.18 },
        rightHand: { x: 0.24, y: -0.18 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.12,
        hipShiftY: -0.23,
        torsoAngle: -0.36,
        twist: 0.65,
        leftFoot: { x: -0.60, y: -0.18 },
        rightFoot: hitPt,
        leftHand: { x: -0.40, y: -0.62 },
        rightHand: { x: 0.22, y: -0.62 },
        bendSigns: { ...defaultBends },
      };
      break;

    case 'lowSweepKick':
      windup = {
        hipShiftX: 0.0,
        hipShiftY: 0.12,
        torsoAngle: -0.10,
        twist: 0.2,
        leftFoot: { x: -0.10, y: groundY },
        rightFoot: { x: -0.10, y: groundY - 0.04 },
        leftHand: { x: -0.16, y: -0.14 },
        rightHand: { x: 0.22, y: -0.32 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.12,
        hipShiftY: 0.19,
        torsoAngle: -0.32,
        twist: 0.62,
        leftFoot: { x: -0.12, y: groundY },
        rightFoot: { x: hitPt.x, y: Math.min(groundY - 0.03, hitPt.y) },
        leftHand: { x: -0.18, y: -0.12 },
        rightHand: { x: 0.22, y: -0.28 },
        bendSigns: { ...defaultBends },
      };
      break;

    case 'backKick':
      windup = {
        hipShiftX: -0.06,
        hipShiftY: 0.04,
        torsoAngle: -0.18,
        twist: -0.5,
        leftFoot: tuckedSupportFoot,
        rightFoot: { x: 0.12, y: 0.18 },
        leftHand: guardLeftHand,
        rightHand: guardRightHand,
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.15,
        hipShiftY: 0.05,
        torsoAngle: -0.50,
        twist: -0.95,
        leftFoot: { x: -0.04, y: groundY },
        rightFoot: hitPt,
        leftHand: { x: -0.20, y: -0.20 },
        rightHand: { x: 0.18, y: -0.34 },
        bendSigns: { ...defaultBends },
      };
      break;

    case 'flyingKick':
      windup = {
        hipShiftX: -0.08,
        hipShiftY: 0.05,
        torsoAngle: -0.14,
        twist: 0.2,
        leftFoot: tuckedSupportFoot,
        rightFoot: { x: 0.14, y: 0.02 },
        leftHand: { x: -0.24, y: -0.22 },
        rightHand: { x: 0.22, y: -0.38 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.21,
        hipShiftY: -0.21,
        torsoAngle: -0.66,
        twist: 0.72,
        leftFoot: { x: 0.10, y: 0.08 },
        rightFoot: hitPt,
        leftHand: { x: -0.30, y: -0.44 },
        rightHand: { x: 0.14, y: -0.52 },
        bendSigns: { ...defaultBends },
      };
      break;

    case 'sideKick':
      windup = {
        hipShiftX: -0.04,
        hipShiftY: 0.05,
        torsoAngle: -0.14,
        twist: 0.15,
        leftFoot: tuckedSupportFoot,
        rightFoot: { x: 0.20, y: 0.18 },
        leftHand: guardLeftHand,
        rightHand: guardRightHand,
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.16,
        hipShiftY: -0.03,
        torsoAngle: -0.45,
        twist: 0.55,
        leftFoot: { x: -0.04, y: groundY },
        rightFoot: hitPt,
        leftHand: { x: -0.18, y: -0.24 },
        rightHand: { x: 0.18, y: -0.42 },
        bendSigns: { ...defaultBends },
      };
      break;

    case 'supermanPunch':
      windup = {
        hipShiftX: -0.10,
        hipShiftY: 0.07,
        torsoAngle: -0.18,
        twist: -0.50,
        leftFoot: standLeftFoot,
        rightFoot: { x: 0.18, y: groundY - 0.06 },
        leftHand: guardLeftHand,
        rightHand: { x: -0.14, y: -0.36 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.28,
        hipShiftY: -0.17,
        torsoAngle: 0.58,
        twist: 0.95,
        leftFoot: { x: -0.13, y: 0.01 },
        rightFoot: { x: 0.45, y: 0.13 },
        leftHand: { x: 0.18, y: -0.42 },
        rightHand: hitPt,
        bendSigns: { ...defaultBends },
      };
      break;

    case 'dragonLunge':
      windup = {
        hipShiftX: -0.08,
        hipShiftY: 0.09,
        torsoAngle: -0.15,
        twist: -0.65,
        leftFoot: { x: -0.48, y: groundY },
        rightFoot: { x: 0.48, y: groundY },
        leftHand: guardLeftHand,
        rightHand: { x: -0.18, y: 0.12 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.30,
        hipShiftY: 0.21,
        torsoAngle: 0.48,
        twist: 1.04,
        leftFoot: { x: -0.15, y: groundY },
        rightFoot: { x: 0.81, y: groundY },
        leftHand: { x: 0.36, y: 0.08 },
        rightHand: hitPt,
        bendSigns: { ...defaultBends },
      };
      break;

    case 'doublePalm':
      windup = {
        hipShiftX: -0.10,
        hipShiftY: 0.09,
        torsoAngle: -0.18,
        twist: 0,
        leftFoot: { x: -0.44, y: groundY },
        rightFoot: { x: 0.44, y: groundY },
        leftHand: { x: -0.22, y: -0.18 },
        rightHand: { x: -0.12, y: -0.18 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.25,
        hipShiftY: 0.14,
        torsoAngle: 0.36,
        twist: 0.28,
        leftFoot: { x: -0.16, y: groundY },
        rightFoot: { x: 0.72, y: groundY },
        leftHand: { x: hitPt.x - 0.075, y: hitPt.y - 0.045 },
        rightHand: { x: hitPt.x + 0.075, y: hitPt.y + 0.045 },
        bendSigns: { ...defaultBends },
      };
      break;

    case 'overheadSnap':
      windup = {
        hipShiftX: -0.04,
        hipShiftY: -0.17,
        torsoAngle: -0.24,
        twist: -0.55,
        leftFoot: standLeftFoot,
        rightFoot: standRightFoot,
        leftHand: guardLeftHand,
        rightHand: { x: -0.24, y: -0.82 },
        bendSigns: { ...defaultBends, rightArm: -1 },
      };
      hitstop = {
        hipShiftX: 0.22,
        hipShiftY: 0.12,
        torsoAngle: 0.44,
        twist: 0.88,
        leftFoot: { x: -0.26, y: groundY },
        rightFoot: { x: 0.42, y: groundY },
        leftHand: { x: 0.16, y: -0.06 },
        rightHand: hitPt,
        bendSigns: { ...defaultBends, rightArm: -1 },
      };
      break;

    case 'hookPunch':
      windup = {
        hipShiftX: -0.07,
        hipShiftY: 0.05,
        torsoAngle: -0.15,
        twist: -0.6,
        leftFoot: standLeftFoot,
        rightFoot: standRightFoot,
        leftHand: guardLeftHand,
        rightHand: { x: 0.05, y: -0.66 },
        bendSigns: { ...defaultBends, rightArm: -1 },
      };
      hitstop = {
        hipShiftX: 0.22,
        hipShiftY: 0.06,
        torsoAngle: 0.28,
        twist: 1.0,
        leftFoot: { x: -0.26, y: groundY },
        rightFoot: { x: 0.42, y: groundY },
        leftHand: hikiteLeftHand,
        rightHand: hitPt,
        bendSigns: { ...defaultBends, rightArm: -1 },
      };
      break;

    case 'spinningBackfist':
      windup = {
        hipShiftX: -0.09,
        hipShiftY: 0.05,
        torsoAngle: -0.22,
        twist: 0.7,
        leftFoot: standLeftFoot,
        rightFoot: standRightFoot,
        leftHand: guardLeftHand,
        rightHand: { x: -0.24, y: -0.52 },
        bendSigns: { ...defaultBends, rightArm: -1 },
      };
      hitstop = {
        hipShiftX: 0.21,
        hipShiftY: -0.03,
        torsoAngle: 0.24,
        twist: -0.92,
        leftFoot: { x: -0.26, y: groundY },
        rightFoot: { x: 0.42, y: groundY },
        leftHand: hikiteLeftHand,
        rightHand: hitPt,
        bendSigns: { ...defaultBends, rightArm: -1 },
      };
      break;

    case 'palmThrust':
      windup = {
        hipShiftX: -0.06,
        hipShiftY: 0.08,
        torsoAngle: -0.08,
        twist: -0.4,
        leftFoot: { x: -0.44, y: groundY },
        rightFoot: { x: 0.44, y: groundY },
        leftHand: guardLeftHand,
        rightHand: { x: -0.10, y: -0.20 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.21,
        hipShiftY: 0.11,
        torsoAngle: 0.20,
        twist: 0.72,
        leftFoot: { x: -0.20, y: groundY },
        rightFoot: { x: 0.68, y: groundY },
        leftHand: { x: 0.02, y: -0.12 },
        rightHand: hitPt,
        bendSigns: { ...defaultBends },
      };
      break;

    case 'straightCross':
    case 'leadJab': {
      const heavy = meta.style === 'straightCross';
      windup = {
        hipShiftX: heavy ? -0.08 : -0.04,
        hipShiftY: heavy ? 0.05 : 0.03,
        torsoAngle: heavy ? -0.14 : -0.08,
        twist: heavy ? -0.65 : -0.35,
        leftFoot: standLeftFoot,
        rightFoot: standRightFoot,
        leftHand: guardLeftHand,
        rightHand: { x: 0.05, y: -0.42 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: heavy ? 0.24 : 0.20,
        hipShiftY: heavy ? 0.04 : 0.01,
        torsoAngle: heavy ? 0.30 : 0.22,
        twist: heavy ? 0.98 : 0.65,
        leftFoot: { x: -0.26, y: groundY },
        rightFoot: { x: 0.42, y: groundY },
        leftHand: heavy ? hikiteLeftHand : guardLeftHand,
        rightHand: hitPt,
        bendSigns: { ...defaultBends },
      };
      break;
    }

    case 'shoryukenUppercut':
      windup = {
        hipShiftX: 0.0,
        hipShiftY: 0.16,
        torsoAngle: 0.0,
        twist: -0.55,
        leftFoot: standLeftFoot,
        rightFoot: standRightFoot,
        leftHand: guardLeftHand,
        rightHand: { x: 0.12, y: 0.24 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0.06,
        hipShiftY: -0.19,
        torsoAngle: -0.18,
        twist: 0.85,
        leftFoot: { x: -0.24, y: groundY - 0.08 },
        rightFoot: { x: 0.25, y: 0.0 },
        leftHand: { x: 0.0, y: -0.08 },
        rightHand: hitPt,
        bendSigns: { ...defaultBends },
      };
      break;

    case 'skySlam':
      windup = {
        hipShiftX: 0,
        hipShiftY: 0.14,
        torsoAngle: 0,
        twist: 0,
        leftFoot: standLeftFoot,
        rightFoot: standRightFoot,
        leftHand: { x: -0.22, y: -0.18 },
        rightHand: { x: 0.22, y: -0.18 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: 0,
        hipShiftY: -0.14,
        torsoAngle: 0,
        twist: 0,
        leftFoot: { x: -0.34, y: groundY - 0.06 },
        rightFoot: { x: 0.34, y: groundY - 0.06 },
        leftHand: { x: hitPt.x - 0.075, y: hitPt.y + 0.01 },
        rightHand: { x: hitPt.x + 0.075, y: hitPt.y + 0.01 },
        bendSigns: { ...defaultBends },
      };
      break;

    case 'risingSkyKick':
      windup = {
        hipShiftX: 0,
        hipShiftY: 0.12,
        torsoAngle: 0,
        twist: 0,
        leftFoot: tuckedSupportFoot,
        rightFoot: { x: 0.22, y: 0.36 },
        leftHand: { x: -0.28, y: 0.16 },
        rightHand: { x: 0.28, y: 0.16 },
        bendSigns: { ...defaultBends },
      };
      hitstop = {
        hipShiftX: -0.08,
        hipShiftY: -0.14,
        torsoAngle: -0.38,
        twist: 0.5,
        leftFoot: { x: -0.10, y: groundY - 0.05 },
        rightFoot: hitPt,
        leftHand: { x: -0.45, y: -0.02 },
        rightHand: { x: 0.12, y: -0.02 },
        bendSigns: { ...defaultBends, rightLeg: 1 },
      };
      break;

    case 'hammerFist':
      windup = {
        hipShiftX: 0,
        hipShiftY: 0.09,
        torsoAngle: -0.16,
        twist: -0.6,
        leftFoot: standLeftFoot,
        rightFoot: standRightFoot,
        leftHand: guardLeftHand,
        rightHand: { x: -0.22, y: -0.70 },
        bendSigns: { ...defaultBends, rightArm: -1 },
      };
      hitstop = {
        hipShiftX: 0.08,
        hipShiftY: -0.15,
        torsoAngle: 0.20,
        twist: 0.78,
        leftFoot: { x: -0.28, y: groundY - 0.06 },
        rightFoot: { x: 0.36, y: groundY - 0.06 },
        leftHand: guardLeftHand,
        rightHand: hitPt,
        bendSigns: { ...defaultBends, rightArm: -1 },
      };
      break;

    case 'knifeHand':
    case 'diagParry':
    case 'diagJab':
    case 'elbowSlash':
    default: {
      const isSlash = meta.style === 'elbowSlash' || meta.style === 'knifeHand';
      windup = {
        hipShiftX: 0.02,
        hipShiftY: 0.01,
        torsoAngle: 0.04,
        twist: 0.15,
        leftFoot: standLeftFoot,
        rightFoot: standRightFoot,
        leftHand: guardLeftHand,
        rightHand:
          meta.style === 'knifeHand'
            ? { x: -0.05, y: -0.74 }
            : { x: 0.14, y: -0.42 },
        bendSigns: { ...defaultBends, rightArm: isSlash ? -1 : 1 },
      };
      hitstop = {
        hipShiftX: 0.15,
        hipShiftY: -0.05,
        torsoAngle: 0.17,
        twist: meta.style === 'elbowSlash' ? 0.68 : 0.52,
        leftFoot: { x: -0.32, y: groundY },
        rightFoot: { x: 0.36, y: groundY },
        leftHand: guardLeftHand,
        rightHand: hitPt,
        bendSigns: { ...defaultBends, rightArm: isSlash ? -1 : 1 },
      };
      break;
    }
  }

  return {
    style: meta.style,
    band: meta.band,
    label: meta.label,
    limb: meta.limb,
    defaultAngleDeg: meta.defaultAngleDeg,
    ringAngleBiasDeg: 0,
    windupHoldScale: meta.defaultWindupHoldScale ?? 1.0,
    hitstopHoldScale: 1.0,
    windup,
    hitstop,
    trail: getDefaultTrailForStyle(meta, windup, hitPt),
    customized: false,
    isCustom: false,
  };
}

export function createDefaultRestPose(): TauntPoseDefinition {
  return {
    id: 'restPose',
    label: 'Resting Guard Pose',
    pose: {
      hipShiftX: 0,
      hipShiftY: 0,
      torsoAngle: 0.05,
      twist: 0.35,
      leftFoot: { x: -0.375, y: 0.84 },
      rightFoot: { x: 0.375, y: 0.84 },
      leftHand: { x: 0.213, y: -0.2644 },
      rightHand: { x: 0.273, y: -0.4544 },
      bendSigns: { leftLeg: -1, rightLeg: -1, leftArm: 1, rightArm: 1 },
    },
    customized: false,
    isCustom: false,
  };
}

function buildDefaultTaunts(): Record<string, TauntPoseDefinition> {
  const groundY = 0.84;
  return {
    taunt0: {
      id: 'taunt0',
      label: 'Crossed Arms Watch',
      pose: {
        hipShiftX: 0,
        hipShiftY: -0.02,
        torsoAngle: -0.06,
        twist: 0.18,
        leftFoot: { x: -0.36, y: groundY },
        rightFoot: { x: 0.36, y: groundY },
        leftHand: { x: 0.11, y: -0.36 },
        rightHand: { x: -0.07, y: -0.33 },
        bendSigns: { leftLeg: -1, rightLeg: -1, leftArm: 1, rightArm: 1 },
      },
      customized: false,
      isCustom: false,
    },
    taunt1: {
      id: 'taunt1',
      label: 'Beckoning Taunt',
      pose: {
        hipShiftX: -0.055,
        hipShiftY: 0,
        torsoAngle: -0.10,
        twist: 0.18,
        leftFoot: { x: -0.36, y: groundY },
        rightFoot: { x: 0.36, y: groundY },
        leftHand: { x: -0.18, y: 0.04 },
        rightHand: { x: 0.35, y: -0.58 },
        bendSigns: { leftLeg: -1, rightLeg: -1, leftArm: -1, rightArm: 1 },
      },
      customized: false,
      isCustom: false,
    },
    taunt2: {
      id: 'taunt2',
      label: 'Focused Charge Stance',
      pose: {
        hipShiftX: 0,
        hipShiftY: 0.095,
        torsoAngle: 0.14,
        twist: 0.42,
        leftFoot: { x: -0.44, y: groundY },
        rightFoot: { x: 0.44, y: groundY },
        leftHand: { x: -0.16, y: -0.12 },
        rightHand: { x: 0.21, y: -0.12 },
        bendSigns: { leftLeg: -1, rightLeg: -1, leftArm: 1, rightArm: 1 },
      },
      customized: false,
      isCustom: false,
    },
  };
}

export function createCustomStrikePose(params: {
  id: string;
  band: NormalizedBand;
  label: string;
  template?: StrikePoseDefinition;
}): StrikePoseDefinition {
  const { id, band, label, template } = params;
  if (template && template.band === band) {
    const cloned = cloneStrikePoseDef(template);
    return {
      ...cloned,
      style: id,
      label,
      customized: true,
      isCustom: true,
    };
  }
  const meta: PoseStyleMeta = {
    style: id,
    band,
    label,
    limb: band === 'kick' ? 'rightLeg' : 'rightArm',
    defaultAngleDeg: band === 'kick' ? 4 : band === 'hat' ? -25 : band === 'tom' ? -85 : -5,
    primaryRoles: ['white', 'paleBlue', 'deepBlue'],
  };
  const fallbackTemplate = buildDefaultStrikePose({
    ...meta,
    style:
      band === 'kick'
        ? 'sideKick'
        : band === 'snare'
          ? 'straightCross'
          : band === 'hat'
            ? 'diagJab'
            : 'shoryukenUppercut',
  });
  return {
    ...fallbackTemplate,
    style: id,
    band,
    label,
    limb: meta.limb,
    defaultAngleDeg: meta.defaultAngleDeg,
    customized: true,
    isCustom: true,
  };
}

export function createCustomTauntPose(params: {
  id: string;
  label: string;
  template?: TauntPoseDefinition;
}): TauntPoseDefinition {
  const base = params.template ?? createDefaultRestPose();
  return {
    id: params.id,
    label: params.label,
    pose: clonePoseKeyframe(base.pose),
    customized: true,
    isCustom: true,
  };
}

export function createPerformerPoseLibrary(role: FighterRole): PerformerPoseLibrary {
  const strikes: Record<string, StrikePoseDefinition> = {};
  for (const meta of POSE_STYLE_LIST) {
    strikes[meta.style] = buildDefaultStrikePose(meta);
  }
  return {
    role,
    restPose: createDefaultRestPose(),
    strikes,
    taunts: buildDefaultTaunts(),
  };
}

export function createDefaultHitstopPoseLibrary(): HitstopPoseLibrary {
  return {
    version: 1,
    performers: {
      white: createPerformerPoseLibrary('white'),
      paleBlue: createPerformerPoseLibrary('paleBlue'),
      deepBlue: createPerformerPoseLibrary('deepBlue'),
    },
  };
}

export function cloneStrikePoseDef(def: StrikePoseDefinition): StrikePoseDefinition {
  const meta = getStrikeMetaForDef(def);
  return {
    ...def,
    limb: def.limb ?? meta.limb,
    defaultAngleDeg: def.defaultAngleDeg ?? meta.defaultAngleDeg,
    windup: clonePoseKeyframe(def.windup),
    hitstop: clonePoseKeyframe(def.hitstop),
    trail: def.trail
      ? cloneTrailConfig(def.trail)
      : getDefaultTrailForStyle(meta, def.windup, getDefaultHitPoint(meta)),
  };
}

export function cloneHitstopPoseLibrary(lib: HitstopPoseLibrary): HitstopPoseLibrary {
  const roles: FighterRole[] = ['white', 'paleBlue', 'deepBlue'];
  const performers = {} as Record<FighterRole, PerformerPoseLibrary>;
  for (const role of roles) {
    const src = lib.performers[role];
    const strikes: Record<string, StrikePoseDefinition> = {};
    for (const [key, sDef] of Object.entries(src.strikes)) {
      strikes[key] = cloneStrikePoseDef(sDef);
    }
    const taunts: Record<string, TauntPoseDefinition> = {};
    for (const [key, tSrc] of Object.entries(src.taunts)) {
      taunts[key] = {
        ...tSrc,
        pose: clonePoseKeyframe(tSrc.pose),
      };
    }
    const restSrc = src.restPose ?? createDefaultRestPose();
    performers[role] = {
      role,
      restPose: {
        ...restSrc,
        id: 'restPose',
        pose: clonePoseKeyframe(restSrc.pose),
      },
      strikes,
      taunts,
    };
  }
  return { version: 1, performers };
}

function isValidVec2(v: unknown): v is PoseVec2 {
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof (v as PoseVec2).x === 'number' &&
    Number.isFinite((v as PoseVec2).x) &&
    typeof (v as PoseVec2).y === 'number' &&
    Number.isFinite((v as PoseVec2).y)
  );
}

function sanitizeBend(v: unknown, fallback: 1 | -1): 1 | -1 {
  return v === 1 || v === -1 ? v : fallback;
}

function sanitizeKeyframe(raw: unknown, fallback: PoseKeyframe): PoseKeyframe {
  if (typeof raw !== 'object' || raw === null) return clonePoseKeyframe(fallback);
  const r = raw as Partial<PoseKeyframe>;
  return {
    hipShiftX: typeof r.hipShiftX === 'number' && Number.isFinite(r.hipShiftX) ? clamp(r.hipShiftX, -0.5, 0.5) : fallback.hipShiftX,
    hipShiftY: typeof r.hipShiftY === 'number' && Number.isFinite(r.hipShiftY) ? clamp(r.hipShiftY, -0.4, 0.4) : fallback.hipShiftY,
    torsoAngle: typeof r.torsoAngle === 'number' && Number.isFinite(r.torsoAngle) ? clamp(r.torsoAngle, -1.2, 1.2) : fallback.torsoAngle,
    twist: typeof r.twist === 'number' && Number.isFinite(r.twist) ? clamp(r.twist, -1.2, 1.2) : fallback.twist,
    leftFoot: isValidVec2(r.leftFoot) ? cloneVec(r.leftFoot) : cloneVec(fallback.leftFoot),
    rightFoot: isValidVec2(r.rightFoot) ? cloneVec(r.rightFoot) : cloneVec(fallback.rightFoot),
    leftHand: isValidVec2(r.leftHand) ? cloneVec(r.leftHand) : cloneVec(fallback.leftHand),
    rightHand: isValidVec2(r.rightHand) ? cloneVec(r.rightHand) : cloneVec(fallback.rightHand),
    bendSigns: {
      leftLeg: sanitizeBend(r.bendSigns?.leftLeg, fallback.bendSigns.leftLeg),
      rightLeg: sanitizeBend(r.bendSigns?.rightLeg, fallback.bendSigns.rightLeg),
      leftArm: sanitizeBend(r.bendSigns?.leftArm, fallback.bendSigns.leftArm),
      rightArm: sanitizeBend(r.bendSigns?.rightArm, fallback.bendSigns.rightArm),
    },
  };
}

function keyframesEqual(a: PoseKeyframe, b: PoseKeyframe): boolean {
  const eps = 0.0005;
  return (
    Math.abs(a.hipShiftX - b.hipShiftX) < eps &&
    Math.abs(a.hipShiftY - b.hipShiftY) < eps &&
    Math.abs(a.torsoAngle - b.torsoAngle) < eps &&
    Math.abs(a.twist - b.twist) < eps &&
    Math.abs(a.leftFoot.x - b.leftFoot.x) < eps &&
    Math.abs(a.leftFoot.y - b.leftFoot.y) < eps &&
    Math.abs(a.rightFoot.x - b.rightFoot.x) < eps &&
    Math.abs(a.rightFoot.y - b.rightFoot.y) < eps &&
    Math.abs(a.leftHand.x - b.leftHand.x) < eps &&
    Math.abs(a.leftHand.y - b.leftHand.y) < eps &&
    Math.abs(a.rightHand.x - b.rightHand.x) < eps &&
    Math.abs(a.rightHand.y - b.rightHand.y) < eps &&
    a.bendSigns.leftLeg === b.bendSigns.leftLeg &&
    a.bendSigns.rightLeg === b.bendSigns.rightLeg &&
    a.bendSigns.leftArm === b.bendSigns.leftArm &&
    a.bendSigns.rightArm === b.bendSigns.rightArm
  );
}

function sanitizeTrail(raw: unknown, fallback: StrikeTrailConfig): StrikeTrailConfig {
  if (!raw || typeof raw !== 'object') return cloneTrailConfig(fallback);
  const t = raw as Partial<StrikeTrailConfig>;
  return {
    enabled: typeof t.enabled === 'boolean' ? t.enabled : fallback.enabled,
    from: isValidVec2(t.from) ? cloneVec(t.from) : cloneVec(fallback.from),
    midControl: isValidVec2(t.midControl) ? cloneVec(t.midControl) : cloneVec(fallback.midControl),
    thickness:
      typeof t.thickness === 'number' && Number.isFinite(t.thickness)
        ? clamp(t.thickness, 3, 28)
        : fallback.thickness,
    intensity:
      typeof t.intensity === 'number' && Number.isFinite(t.intensity)
        ? clamp(t.intensity, 0.1, 1.8)
        : fallback.intensity,
  };
}

function trailsEqual(a: StrikeTrailConfig, b: StrikeTrailConfig): boolean {
  const eps = 0.001;
  return (
    a.enabled === b.enabled &&
    Math.abs(a.from.x - b.from.x) < eps &&
    Math.abs(a.from.y - b.from.y) < eps &&
    Math.abs(a.midControl.x - b.midControl.x) < eps &&
    Math.abs(a.midControl.y - b.midControl.y) < eps &&
    Math.abs(a.thickness - b.thickness) < 0.05 &&
    Math.abs(a.intensity - b.intensity) < 0.01
  );
}

export function parseImportedPoseLibrary(rawJson: string): HitstopPoseLibrary | null {
  try {
    const parsed = JSON.parse(rawJson) as Partial<HitstopPoseLibrary>;
    return parseImportedPoseLibraryObject(parsed);
  } catch {
    return null;
  }
}

export function parseImportedPoseLibraryObject(
  parsed: Partial<HitstopPoseLibrary> | null | undefined,
): HitstopPoseLibrary | null {
  try {
    if (!parsed || typeof parsed !== 'object' || !parsed.performers) return null;
    const base = createDefaultHitstopPoseLibrary();
    const roles: FighterRole[] = ['white', 'paleBlue', 'deepBlue'];

    for (const role of roles) {
      const inPerf = parsed.performers[role];
      if (!inPerf || typeof inPerf !== 'object') continue;
      const defaultPerf = base.performers[role];

      // Rest pose
      if (inPerf.restPose && typeof inPerf.restPose === 'object') {
        const defRest = createDefaultRestPose();
        const rPose = sanitizeKeyframe(inPerf.restPose.pose, defRest.pose);
        const rLabel =
          typeof inPerf.restPose.label === 'string' && inPerf.restPose.label.trim()
            ? inPerf.restPose.label.trim()
            : defRest.label;
        const rChanged = !keyframesEqual(rPose, defRest.pose) || rLabel !== defRest.label;
        defaultPerf.restPose = {
          id: 'restPose',
          label: rLabel,
          pose: rPose,
          customized:
            typeof inPerf.restPose.customized === 'boolean' ? inPerf.restPose.customized : rChanged,
        };
      }

      // Strikes (supports added custom moves, removed moves, and renamed labels)
      if (inPerf.strikes && typeof inPerf.strikes === 'object') {
        const nextStrikes: Record<string, StrikePoseDefinition> = {};
        for (const [key, inStrike] of Object.entries(inPerf.strikes)) {
          if (!inStrike || typeof inStrike !== 'object') continue;
          const builtinFallback = defaultPerf.strikes[key];
          const band: NormalizedBand =
            inStrike.band === 'kick' ||
            inStrike.band === 'snare' ||
            inStrike.band === 'hat' ||
            inStrike.band === 'tom'
              ? inStrike.band
              : builtinFallback?.band ?? 'snare';
          const defFallback =
            builtinFallback ??
            createCustomStrikePose({
              id: key,
              band,
              label:
                typeof inStrike.label === 'string' && inStrike.label.trim()
                  ? inStrike.label.trim()
                  : key,
            });
          const windup = sanitizeKeyframe(inStrike.windup, defFallback.windup);
          const hitstop = sanitizeKeyframe(inStrike.hitstop, defFallback.hitstop);
          const fallbackTrail =
            defFallback.trail ??
            computeAutoTrailFromKeyframes({
              windup,
              hitstop,
              limb: defFallback.limb ?? (band === 'kick' ? 'rightLeg' : 'rightArm'),
              angleDeg: defFallback.defaultAngleDeg ?? (band === 'kick' ? 4 : -5),
              band,
            });
          const trail = sanitizeTrail(inStrike.trail, fallbackTrail);
          const ringAngleBiasDeg =
            typeof inStrike.ringAngleBiasDeg === 'number' && Number.isFinite(inStrike.ringAngleBiasDeg)
              ? clamp(inStrike.ringAngleBiasDeg, -30, 30)
              : defFallback.ringAngleBiasDeg;
          const windupHoldScale =
            typeof inStrike.windupHoldScale === 'number' && Number.isFinite(inStrike.windupHoldScale)
              ? clamp(inStrike.windupHoldScale, 0.35, 2.5)
              : defFallback.windupHoldScale;
          const hitstopHoldScale =
            typeof inStrike.hitstopHoldScale === 'number' && Number.isFinite(inStrike.hitstopHoldScale)
              ? clamp(inStrike.hitstopHoldScale, 0.35, 2.5)
              : defFallback.hitstopHoldScale;
          const label =
            typeof inStrike.label === 'string' && inStrike.label.trim()
              ? inStrike.label.trim()
              : defFallback.label;
          const isCustom = typeof inStrike.isCustom === 'boolean' ? inStrike.isCustom : !builtinFallback;
          const changed =
            isCustom ||
            label !== defFallback.label ||
            !keyframesEqual(windup, defFallback.windup) ||
            !keyframesEqual(hitstop, defFallback.hitstop) ||
            !trailsEqual(trail, fallbackTrail) ||
            Math.abs(ringAngleBiasDeg - defFallback.ringAngleBiasDeg) > 0.05 ||
            Math.abs(windupHoldScale - defFallback.windupHoldScale) > 0.01 ||
            Math.abs(hitstopHoldScale - defFallback.hitstopHoldScale) > 0.01;
          nextStrikes[key] = {
            ...defFallback,
            style: key,
            band,
            label,
            limb: inStrike.limb ?? defFallback.limb,
            defaultAngleDeg:
              typeof inStrike.defaultAngleDeg === 'number' && Number.isFinite(inStrike.defaultAngleDeg)
                ? inStrike.defaultAngleDeg
                : defFallback.defaultAngleDeg,
            ringAngleBiasDeg,
            windupHoldScale,
            hitstopHoldScale,
            windup,
            hitstop,
            trail,
            isCustom,
            customized: typeof inStrike.customized === 'boolean' ? inStrike.customized : changed,
          };
        }
        if (Object.keys(nextStrikes).length > 0) {
          defaultPerf.strikes = nextStrikes;
        }
      }

      // Taunts (supports added custom taunts, removed taunts, and renamed labels)
      if (inPerf.taunts && typeof inPerf.taunts === 'object') {
        const nextTaunts: Record<string, TauntPoseDefinition> = {};
        for (const [key, inTaunt] of Object.entries(inPerf.taunts)) {
          if (!inTaunt || typeof inTaunt !== 'object') continue;
          const builtinFallback = defaultPerf.taunts[key];
          const defFallback =
            builtinFallback ??
            createCustomTauntPose({
              id: key,
              label:
                typeof inTaunt.label === 'string' && inTaunt.label.trim()
                  ? inTaunt.label.trim()
                  : key,
            });
          const pose = sanitizeKeyframe(inTaunt.pose, defFallback.pose);
          const label =
            typeof inTaunt.label === 'string' && inTaunt.label.trim()
              ? inTaunt.label.trim()
              : defFallback.label;
          const isCustom = typeof inTaunt.isCustom === 'boolean' ? inTaunt.isCustom : !builtinFallback;
          const changed = isCustom || label !== defFallback.label || !keyframesEqual(pose, defFallback.pose);
          nextTaunts[key] = {
            ...defFallback,
            id: key,
            label,
            pose,
            isCustom,
            customized: typeof inTaunt.customized === 'boolean' ? inTaunt.customized : changed,
          };
        }
        if (Object.keys(nextTaunts).length > 0) {
          defaultPerf.taunts = nextTaunts;
        }
      }
    }

    return base;
  } catch {
    return null;
  }
}

export function setPublicDefaultPoseLibrary(lib: HitstopPoseLibrary | null) {
  publicDefaultPoseLibrary = lib ? cloneHitstopPoseLibrary(lib) : null;
}

function getBundledDefaultPoseLibrary(): HitstopPoseLibrary {
  if (!bundledDefaultPoseLibraryCache) {
    bundledDefaultPoseLibraryCache =
      parseImportedPoseLibraryObject(bundledPoseLibraryRaw as unknown as Partial<HitstopPoseLibrary>) ??
      createDefaultHitstopPoseLibrary();
  }
  return cloneHitstopPoseLibrary(bundledDefaultPoseLibraryCache);
}

export function getDefaultHitstopPoseLibrary(): HitstopPoseLibrary {
  return publicDefaultPoseLibrary
    ? cloneHitstopPoseLibrary(publicDefaultPoseLibrary)
    : getBundledDefaultPoseLibrary();
}

export function computePoseJsonSignature(raw: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${raw.length}:${(hash >>> 0).toString(16)}`;
}

export function hasStoredPoseLibrary(): boolean {
  try {
    return Boolean(window.localStorage.getItem(POSE_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function loadPublicPoseSig(): string | null {
  try {
    return window.localStorage.getItem(POSE_PUBLIC_SIG_KEY);
  } catch {
    return null;
  }
}

export function savePublicPoseSig(sig: string) {
  try {
    window.localStorage.setItem(POSE_PUBLIC_SIG_KEY, sig);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPoseLibraryFromStorage(): HitstopPoseLibrary {
  try {
    const raw = window.localStorage.getItem(POSE_STORAGE_KEY);
    if (raw) {
      const parsed = parseImportedPoseLibrary(raw);
      if (parsed) return parsed;
    }
  } catch {
    // Ignore storage access errors
  }
  return getDefaultHitstopPoseLibrary();
}

export function savePoseLibraryToStorage(lib: HitstopPoseLibrary) {
  try {
    window.localStorage.setItem(POSE_STORAGE_KEY, JSON.stringify(lib));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Evaluates a canonical PoseKeyframe into a full 2D StickmanSkeleton for WYSIWYG Pose Studio rendering.
 */
export function solvePoseKeyframeToSkeleton(params: {
  keyframe: PoseKeyframe;
  cx: number;
  cy: number;
  tuning: TuningConfig;
  facing: 1 | -1;
  ringMeta?: {
    band: NormalizedBand;
    style: StrikeStyle;
    limb: LimbId;
    angleDeg: number;
    phase: 'chamber' | 'smear' | 'hitstop';
    strikeT: number;
  };
}): StickmanSkeleton {
  const { keyframe, cx, cy, tuning, facing, ringMeta } = params;
  const m = getFighterMetrics(cy, tuning.circleRadius);
  const S = m.scale;
  const kf = mirrorPoseKeyframe(keyframe, facing);

  const restHipY = m.groundY - 0.775 * S;
  const pelvis: Vec2 = {
    x: cx + facing * 0.03 * S + kf.hipShiftX * S,
    y: restHipY + kf.hipShiftY * S,
  };

  const sinT = Math.sin(kf.torsoAngle);
  const cosT = Math.cos(kf.torsoAngle);

  const chest: Vec2 = {
    x: pelvis.x + sinT * m.torsoLen,
    y: pelvis.y - cosT * m.torsoLen,
  };
  const neck: Vec2 = {
    x: chest.x + sinT * m.neckLen,
    y: chest.y - cosT * m.neckLen,
  };
  const head: Vec2 = {
    x: neck.x + sinT * m.headRadius * 0.92 + facing * 0.06 * S,
    y: neck.y - cosT * m.headRadius * 0.95,
  };

  const spreadRatio = clamp((tuning.jointSpreadPct ?? 0) / 100, 0, 1);
  const twistSpread = Math.cos(kf.twist * 0.58) * m.shoulderHalfWidth * spreadRatio;
  const twistDepth = Math.sin(kf.twist * 0.72) * 0.065 * S * spreadRatio;
  const rightVec: Vec2 = { x: cosT, y: sinT };

  const leftShoulder: Vec2 = {
    x: chest.x - rightVec.x * twistSpread - twistDepth * 0.5,
    y: chest.y - rightVec.y * twistSpread,
  };
  const rightShoulder: Vec2 = {
    x: chest.x + rightVec.x * twistSpread + twistDepth * 0.5,
    y: chest.y + rightVec.y * twistSpread,
  };

  const leftHip: Vec2 = {
    x: pelvis.x - m.hipHalfWidth * 0.85 * spreadRatio,
    y: pelvis.y + 0.01 * S * spreadRatio,
  };
  const rightHip: Vec2 = {
    x: pelvis.x + m.hipHalfWidth * 0.85 * spreadRatio,
    y: pelvis.y + 0.01 * S * spreadRatio,
  };

  const centeredExtra = 1 - spreadRatio;
  const effThighLen = m.thighLen + centeredExtra * 0.022 * S;
  const effShinLen = m.shinLen + centeredExtra * 0.022 * S;
  const effUpperArmLen = m.upperArmLen + centeredExtra * 0.025 * S;
  const effForearmLen = m.forearmLen + centeredExtra * 0.025 * S;

  const toWorld = (v: PoseVec2): Vec2 => ({ x: cx + v.x * S, y: cy + v.y * S });

  const leftFootTarget = toWorld(kf.leftFoot);
  const rightFootTarget = toWorld(kf.rightFoot);
  const leftHandTarget = toWorld(kf.leftHand);
  const rightHandTarget = toWorld(kf.rightHand);

  const leftLegIK = solveTwoBoneIK(leftHip, leftFootTarget, effThighLen, effShinLen, kf.bendSigns.leftLeg);
  const rightLegIK = solveTwoBoneIK(rightHip, rightFootTarget, effThighLen, effShinLen, kf.bendSigns.rightLeg);
  const leftArmIK = solveTwoBoneIK(leftShoulder, leftHandTarget, effUpperArmLen, effForearmLen, kf.bendSigns.leftArm);
  const rightArmIK = solveTwoBoneIK(rightShoulder, rightHandTarget, effUpperArmLen, effForearmLen, kf.bendSigns.rightArm);

  const activeStrikes: StickmanSkeleton['activeStrikes'] = [];
  if (ringMeta && ringMeta.phase !== 'chamber') {
    const rad =
      facing >= 0
        ? (ringMeta.angleDeg * Math.PI) / 180
        : Math.PI - (ringMeta.angleDeg * Math.PI) / 180;
    const limbs: Array<Exclude<LimbId, 'bothArms' | 'bothLegs'>> =
      ringMeta.limb === 'bothArms'
        ? ['leftArm', 'rightArm']
        : ringMeta.limb === 'bothLegs'
          ? ['leftLeg', 'rightLeg']
          : [
              facing >= 0
                ? ringMeta.limb
                : ringMeta.limb === 'rightLeg'
                  ? 'leftLeg'
                  : ringMeta.limb === 'leftLeg'
                    ? 'rightLeg'
                    : ringMeta.limb === 'rightArm'
                      ? 'leftArm'
                      : 'rightArm',
            ];
    for (const l of limbs) {
      const tip =
        l === 'leftLeg'
          ? leftLegIK.end
          : l === 'rightLeg'
            ? rightLegIK.end
            : l === 'leftArm'
              ? leftArmIK.end
              : rightArmIK.end;
      const isScissorsRear =
        ringMeta.style === 'scissorsKick' &&
        l !== (facing >= 0 ? 'rightLeg' : 'leftLeg');
      activeStrikes.push({
        limb: l,
        cueId: 'studio-preview',
        band: ringMeta.band,
        strikeStyle: ringMeta.style,
        phase: ringMeta.phase === 'smear' ? 'smear' : 'hitstop',
        intensity: ringMeta.strikeT,
        hitstopProgress: 0.15,
        isCombo: false,
        isSyncopated: false,
        isRingContact: !isScissorsRear,
        targetOnRing: tip,
        angleRad: rad,
      });
    }
  }

  return {
    pelvis,
    chest,
    neck,
    head,
    headRadius: m.headRadius,
    leftShoulder,
    rightShoulder,
    leftElbow: leftArmIK.mid,
    rightElbow: rightArmIK.mid,
    leftHand: leftArmIK.end,
    rightHand: rightArmIK.end,
    leftHip,
    rightHip,
    leftKnee: leftLegIK.mid,
    rightKnee: rightLegIK.mid,
    leftFoot: leftLegIK.end,
    rightFoot: rightLegIK.end,
    leftFootDir: (-kf.bendSigns.leftLeg) as 1 | -1,
    rightFootDir: (-kf.bendSigns.rightLeg) as 1 | -1,
    facing,
    torsoAngle: kf.torsoAngle,
    groundY: m.groundY,
    inHitstop: ringMeta?.phase === 'hitstop',
    hitstopBand: ringMeta?.phase === 'hitstop' ? ringMeta.band : null,
    activeStrikes,
    scarfNodes: [],
    smearArcs: [],
    poseGhosts: [],
    smearTrails: { leftLeg: [], rightLeg: [], leftArm: [], rightArm: [] },
  };
}

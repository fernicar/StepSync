import {
  FighterRole,
  HitstopPoseLibrary,
  LimbId,
  MappedCue,
  MusicalTime,
  NormalizedBand,
  PlayMode,
  PoseKeyframe,
  StageViewMode,
  StrikePoseDefinition,
  StrikeStyle,
  TauntId,
  TuningConfig,
} from './types';
import {
  clamp,
  easeInOutCubic,
  easeOutCubic,
  easeOutQuart,
  getFighterMetrics,
  lerp,
  lerpVec2,
  solveTwoBoneIK,
  solveTwoBoneIKWithPole,
  Vec2,
} from './ikSolver';
import { getFlankAngles } from './chartProcessor';
import {
  lerpPoseKeyframe,
  mirrorPoseKeyframe,
  mirrorTrailConfig,
} from './poseLibrary';

function resolveStrikePoseKeyframe(
  kf: PoseKeyframe,
  defLimb: LimbId | undefined,
  actualLimb: LimbId,
  dir: 1 | -1,
): PoseKeyframe {
  const m = mirrorPoseKeyframe(kf, dir);
  if (!defLimb) return m;
  if (
    (defLimb === 'leftArm' || defLimb === 'rightArm') &&
    (actualLimb === 'leftArm' || actualLimb === 'rightArm')
  ) {
    const expectedLimb =
      dir >= 0 ? defLimb : defLimb === 'leftArm' ? 'rightArm' : 'leftArm';
    if (actualLimb !== expectedLimb) {
      return {
        ...m,
        leftHand: { ...m.rightHand },
        rightHand: { ...m.leftHand },
        bendSigns: {
          ...m.bendSigns,
          leftArm: m.bendSigns.rightArm,
          rightArm: m.bendSigns.leftArm,
        },
      };
    }
  }
  if (
    (defLimb === 'leftLeg' || defLimb === 'rightLeg') &&
    (actualLimb === 'leftLeg' || actualLimb === 'rightLeg')
  ) {
    const expectedLimb =
      dir >= 0 ? defLimb : defLimb === 'leftLeg' ? 'rightLeg' : 'leftLeg';
    if (actualLimb !== expectedLimb) {
      return {
        ...m,
        leftFoot: { ...m.rightFoot },
        rightFoot: { ...m.leftFoot },
        bendSigns: {
          ...m.bendSigns,
          leftLeg: m.bendSigns.rightLeg,
          rightLeg: m.bendSigns.leftLeg,
        },
      };
    }
  }
  return m;
}

export type StrikePhase = 'chamber' | 'smear' | 'snap' | 'hitstop' | 'impact' | 'recover';

export interface ActiveLimbStrike {
  limb: Exclude<LimbId, 'bothArms' | 'bothLegs'>;
  cueId: string;
  band: NormalizedBand;
  strikeStyle: StrikeStyle;
  phase: StrikePhase;
  intensity: number; // 0..1 peak during hitstop/impact
  hitstopProgress: number; // 0..1 elapsed through hitstop hold
  isCombo: boolean;
  isSyncopated: boolean;
  isRingContact?: boolean;
  targetOnRing: Vec2;
  angleRad: number;
}

export interface SmearArc {
  pivot: Vec2;
  from: Vec2;
  to: Vec2;
  midControl: Vec2;
  band: NormalizedBand;
  alpha: number; // 0..1
  thickness: number;
  isSyncopated: boolean;
  isArmStrike?: boolean;
}

export interface PoseGhost {
  pelvis: Vec2;
  chest: Vec2;
  neck: Vec2;
  head: Vec2;
  headRadius: number;
  leftShoulder: Vec2;
  rightShoulder: Vec2;
  leftElbow: Vec2;
  rightElbow: Vec2;
  leftHand: Vec2;
  rightHand: Vec2;
  leftHip: Vec2;
  rightHip: Vec2;
  leftKnee: Vec2;
  rightKnee: Vec2;
  leftFoot: Vec2;
  rightFoot: Vec2;
  band: NormalizedBand;
  alpha: number;
  age: number;
  maxAge: number;
}

export interface StickmanSkeleton {
  pelvis: Vec2;
  chest: Vec2;
  neck: Vec2;
  head: Vec2;
  headRadius: number;
  leftShoulder: Vec2;
  rightShoulder: Vec2;
  leftElbow: Vec2;
  rightElbow: Vec2;
  leftHand: Vec2;
  rightHand: Vec2;
  leftHip: Vec2;
  rightHip: Vec2;
  leftKnee: Vec2;
  rightKnee: Vec2;
  leftFoot: Vec2;
  rightFoot: Vec2;
  leftFootDir?: 1 | -1;
  rightFootDir?: 1 | -1;
  facing: number; // -1 left, +1 right
  torsoAngle: number;
  groundY: number;
  inHitstop: boolean;
  hitstopBand: NormalizedBand | null;
  activeStrikes: ActiveLimbStrike[];
  scarfNodes: Vec2[];
  smearArcs: SmearArc[];
  poseGhosts: PoseGhost[];
  smearTrails: Record<
    Exclude<LimbId, 'bothArms' | 'bothLegs'>,
    Array<{ pos: Vec2; alpha: number; band: NormalizedBand }>
  >;
}

export interface ManualStrikeTrigger {
  id: string;
  time: number;
  band: NormalizedBand;
  angleRad: number;
  assignedLimb: LimbId;
  strikeStyle: StrikeStyle;
  side: 'left' | 'right' | 'top';
  isSyncopated?: boolean;
}

interface StrikeSource {
  id: string;
  time: number;
  band: NormalizedBand;
  angleRad: number;
  assignedLimb: LimbId;
  strikeStyle: StrikeStyle;
  side: 'left' | 'right' | 'top';
  allowLookahead: boolean;
  isSyncopated: boolean;
  comboIndex: number;
  prevLimbTime: number | null;
  nextLimbTime: number | null;
  nextLimbStyle: StrikeStyle | null;
  prevChordTime: number | null;
  nextChordTime: number | null;
  prevLimbAngleRad: number | null;
}

interface BrawlerEnvelope {
  phase: StrikePhase;
  chamberT: number; // 0..1 stepped/held chamber weight
  strikeT: number; // 0..1 limb extension (1.0 locked in hitstop)
  hitstopProgress: number; // 0..1 inside hitstop
  smearAlpha: number; // 0..1 intensity of fighting-game crescent smear
  bodySnapWeight: number; // 0..1 (1 = hard pose-to-pose lock, 0 = smooth idle)
  isCombo: boolean;
  priority: number;
}

interface PoseProfile {
  hipShiftX: number;
  hipShiftY: number;
  torsoAngle: number;
  twist: number;
  headTrackX: number;
  /** Optional support knee lift (e.g., Shoryuken airborne lead knee!) */
  kneeLift?: number;
  /** Optional custom off-hand hikite / guard bias */
  hikiteTuck?: boolean;
  /** Optional limb target offset during impact (keeps contact on ring while altering stance) */
  elbowPoleBias?: 'high' | 'wide' | 'low' | 'hook';
  /** Crescent smear curvature direction relative to strike vector */
  smearCurveSign?: 1 | -1;
  smearCurveAmt?: number;
}

const SCARF_COUNT = 7;

const BAND_BODY_WEIGHT: Record<NormalizedBand, number> = {
  tom: 1.35,
  snare: 1.25,
  kick: 1.2,
  hat: 0.45,
};

export class StickmanAnimator {
  private scarfNodes: Vec2[] = [];
  private scarfPrev: Vec2[] = [];
  private initialized = false;

  // Smooth stateful fields (used for idle/guard breathing & smooth mode)
  private smoothFacing = -1;
  private smoothHipOffset: Vec2 = { x: 0, y: 0 };
  private smoothTorsoAngle = 0;
  private smoothTwist = 0;
  private recoilOffset: Vec2 = { x: 0, y: 0 };
  private stumbleEnergy = 0;
  private stumbleDir = 1;

  // Afterimage pose ghost tracking for fighting-game combo pose swaps
  private poseGhosts: PoseGhost[] = [];
  private lastDominantCueId: string | null = null;
  private lastDominantBand: NormalizedBand | null = null;
  private lastSkeletonSnapshot: Omit<PoseGhost, 'band' | 'alpha' | 'age' | 'maxAge'> | null = null;

  // Legacy smooth-mode limb smear trails
  private smearTrails: Record<
    Exclude<LimbId, 'bothArms' | 'bothLegs'>,
    Array<{ pos: Vec2; alpha: number; band: NormalizedBand }>
  > = {
    leftLeg: [],
    rightLeg: [],
    leftArm: [],
    rightArm: [],
  };

  public reset(cx: number, cy: number, circleRadius: number, initialFacing?: number) {
    const m = getFighterMetrics(cy, circleRadius);
    const headY = m.groundY - 0.72 * m.scale - m.torsoLen - m.neckLen - m.headRadius;
    this.scarfNodes = [];
    this.scarfPrev = [];
    const segLen = 0.085 * m.scale;
    for (let i = 0; i < SCARF_COUNT; i++) {
      const p = { x: cx + i * segLen, y: headY + i * 2 };
      this.scarfNodes.push({ ...p });
      this.scarfPrev.push({ ...p });
    }
    if (initialFacing !== undefined) {
      this.smoothFacing = initialFacing;
    }
    this.smoothHipOffset = { x: 0, y: 0 };
    this.smoothTorsoAngle = 0;
    this.smoothTwist = 0;
    this.recoilOffset = { x: 0, y: 0 };
    this.stumbleEnergy = 0;
    this.poseGhosts = [];
    this.lastDominantCueId = null;
    this.lastDominantBand = null;
    this.lastSkeletonSnapshot = null;
    this.smearTrails = {
      leftLeg: [],
      rightLeg: [],
      leftArm: [],
      rightArm: [],
    };
    this.initialized = true;
  }

  public triggerStumble(dir: number) {
    this.stumbleEnergy = 1;
    this.stumbleDir = dir >= 0 ? 1 : -1;
  }

  public triggerImpactRecoil(angleRad: number, strength = 1) {
    this.recoilOffset.x -= Math.cos(angleRad) * 6.5 * strength;
    this.recoilOffset.y -= Math.sin(angleRad) * 4.5 * strength;
  }

  public evaluate(params: {
    cx: number;
    cy: number;
    audioTime: number;
    dt: number;
    playbackRate: number;
    bpm: number;
    musicalTime: MusicalTime;
    cues: MappedCue[];
    manualStrikes: ManualStrikeTrigger[];
    mode: PlayMode;
    stageView?: StageViewMode;
    crossingDir?: 1 | -1;
    crossingDash?: number; // -1..+1 signed dash velocity intensity
    wideDashActive?: boolean;
    freezeToVanish?: boolean;
    minCueTime?: number;
    ringCx?: number;
    fighterRole?: FighterRole;
    poseLibrary?: HitstopPoseLibrary;
    tuning: TuningConfig;
    isPlaying: boolean;
  }): StickmanSkeleton {
    const {
      cx,
      cy,
      audioTime,
      dt,
      playbackRate,
      bpm,
      musicalTime,
      cues,
      manualStrikes,
      mode,
      stageView = 'centered',
      crossingDir = 1,
      crossingDash = 0,
      wideDashActive = false,
      freezeToVanish = false,
      minCueTime,
      ringCx,
      fighterRole = 'white',
      poseLibrary,
      tuning,
      isPlaying,
    } = params;
    const strikeRingCx = ringCx ?? cx;
    const getCustomStrike = (style: StrikeStyle): StrikePoseDefinition | undefined => {
      const def = poseLibrary?.performers?.[fighterRole]?.strikes?.[style];
      return def && (def.customized || def.isCustom) ? def : undefined;
    };

    const m = getFighterMetrics(cy, tuning.circleRadius);
    const S = m.scale;
    if (!this.initialized || this.scarfNodes.length !== SCARF_COUNT) {
      this.reset(cx, cy, tuning.circleRadius);
    }

    const simDt = clamp(dt, 0.001, 0.05) * (isPlaying ? playbackRate : 0.6);
    const beatSec = 60 / Math.max(40, bpm || 120);
    const flanks = getFlankAngles(musicalTime.barParity, tuning);
    const isBrawler = tuning.animationStyle !== 'smooth';
    const isCrossing = stageView === 'crossing';
    const isSidescroll = stageView === 'sidescroll';

    // Update fading pose ghosts
    for (let i = this.poseGhosts.length - 1; i >= 0; i--) {
      const g = this.poseGhosts[i];
      g.age += simDt;
      if (g.age >= g.maxAge) {
        this.poseGhosts.splice(i, 1);
      } else {
        g.alpha = Math.pow(1 - g.age / g.maxAge, 1.55) * 0.42;
      }
    }

    // Target facing: in Crossing face travel dir; in Sidescroll face right (+1); in Centered follow active Kick flank
    const desiredFacing = isCrossing
      ? crossingDir
      : isSidescroll
        ? 1
        : flanks.kickOnLeft
          ? -1
          : 1;
    const facingLerp = 1 - Math.exp(-simDt * 12);
    this.smoothFacing = lerp(this.smoothFacing, desiredFacing, facingLerp);

    // Decay impact recoil & stumble
    const recoilDecay = Math.exp(-simDt * (isBrawler ? 28 : 24));
    this.recoilOffset.x *= recoilDecay;
    this.recoilOffset.y *= recoilDecay;
    this.stumbleEnergy *= Math.exp(-simDt * 9);

    // Collect strike sources within generous lookback (to support long hitstop holds)
    const anticipationSec = clamp(tuning.anticipationMs / 1000, 0.035, 0.2);
    const activeSources: StrikeSource[] = [];

    const activeMinCueTime = minCueTime ?? -Infinity;

    if (mode === 'demo') {
      const winStart = Math.max(
        activeMinCueTime,
        audioTime - Math.max(freezeToVanish ? 0.85 : 0.62, beatSec * 1.05),
      );
      const winEnd = audioTime + Math.max(anticipationSec * 2.5 + 0.04, 0.52);
      let lo = 0;
      let hi = cues.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cues[mid].time < winStart) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < cues.length && cues[i].time <= winEnd; i++) {
        const c = cues[i];
        if (c.time < activeMinCueTime) continue;
        const preVanishLimb =
          c.prevLimbTime !== null && c.prevLimbTime < activeMinCueTime;
        const preVanishChord =
          c.prevChordTime !== null && c.prevChordTime < activeMinCueTime;
        const canFlyKick =
          wideDashActive &&
          c.band === 'kick' &&
          (c.strikeStyle === 'sideKick' ||
            c.strikeStyle === 'risingKick' ||
            c.strikeStyle === 'roundhouseKick');
        activeSources.push({
          id: c.id,
          time: c.time,
          band: c.band,
          angleRad: c.angleRad,
          assignedLimb: c.assignedLimb,
          strikeStyle: canFlyKick ? 'flyingKick' : c.strikeStyle,
          side: c.side,
          allowLookahead: true,
          isSyncopated: c.isSyncopated,
          comboIndex: preVanishLimb ? 0 : c.comboIndex,
          prevLimbTime: preVanishLimb ? null : c.prevLimbTime,
          nextLimbTime: c.nextLimbTime,
          nextLimbStyle: c.nextLimbStyle,
          prevChordTime: preVanishChord ? null : c.prevChordTime,
          nextChordTime: c.nextChordTime,
          prevLimbAngleRad: preVanishLimb ? null : c.prevLimbAngleRad,
        });
      }
    } else {
      const manualWindow = freezeToVanish ? 0.78 : 0.55;
      for (const ms of manualStrikes) {
        if (
          ms.time >= activeMinCueTime &&
          audioTime - ms.time >= -0.02 &&
          audioTime - ms.time <= manualWindow
        ) {
          const canFlyKick =
            wideDashActive &&
            ms.band === 'kick' &&
            (ms.strikeStyle === 'sideKick' ||
              ms.strikeStyle === 'risingKick' ||
              ms.strikeStyle === 'roundhouseKick');
          activeSources.push({
            id: ms.id,
            time: ms.time,
            band: ms.band,
            angleRad: ms.angleRad,
            assignedLimb: ms.assignedLimb,
            strikeStyle: canFlyKick ? 'flyingKick' : ms.strikeStyle,
            side: ms.side,
            allowLookahead: false,
            isSyncopated: Boolean(ms.isSyncopated),
            comboIndex: 0,
            prevLimbTime: null,
            nextLimbTime: null,
            nextLimbStyle: null,
            prevChordTime: null,
            nextChordTime: null,
            prevLimbAngleRad: null,
          });
        }
      }
      if (mode === 'sync') {
        const winStart = Math.max(activeMinCueTime, audioTime);
        const winEnd = audioTime + anticipationSec * 0.7;
        let lo = 0;
        let hi = cues.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (cues[mid].time < winStart) lo = mid + 1;
          else hi = mid;
        }
        for (let i = lo; i < cues.length && cues[i].time <= winEnd; i++) {
          const c = cues[i];
          if (c.time < activeMinCueTime) continue;
          const preVanishLimb =
            c.prevLimbTime !== null && c.prevLimbTime < activeMinCueTime;
          const preVanishChord =
            c.prevChordTime !== null && c.prevChordTime < activeMinCueTime;
          const canFlyKick =
            wideDashActive &&
            c.band === 'kick' &&
            (c.strikeStyle === 'sideKick' ||
              c.strikeStyle === 'risingKick' ||
              c.strikeStyle === 'roundhouseKick');
          activeSources.push({
            id: `${c.id}-pre`,
            time: c.time,
            band: c.band,
            angleRad: c.angleRad,
            assignedLimb: c.assignedLimb,
            strikeStyle: canFlyKick ? 'flyingKick' : c.strikeStyle,
            side: c.side,
            allowLookahead: true,
            isSyncopated: c.isSyncopated,
            comboIndex: preVanishLimb ? 0 : c.comboIndex,
            prevLimbTime: preVanishLimb ? null : c.prevLimbTime,
            nextLimbTime: c.nextLimbTime,
            nextLimbStyle: c.nextLimbStyle,
            prevChordTime: preVanishChord ? null : c.prevChordTime,
            nextChordTime: c.nextChordTime,
            prevLimbAngleRad: preVanishLimb ? null : c.prevLimbAngleRad,
          });
        }
      }
    }

    const limbList: Array<Exclude<LimbId, 'bothArms' | 'bothLegs'>> = [
      'leftLeg',
      'rightLeg',
      'leftArm',
      'rightArm',
    ];

    // Pick winning strike per limb using Brawler or Smooth envelope
    const bestForLimb = new Map<
      Exclude<LimbId, 'bothArms' | 'bothLegs'>,
      { source: StrikeSource; env: BrawlerEnvelope; dtFromHit: number }
    >();

    for (const src of activeSources) {
      const targetLimbs: Array<Exclude<LimbId, 'bothArms' | 'bothLegs'>> =
        src.assignedLimb === 'bothArms'
          ? ['leftArm', 'rightArm']
          : src.assignedLimb === 'bothLegs'
            ? ['leftLeg', 'rightLeg']
            : [src.assignedLimb];
      const dtFromHit = audioTime - src.time;
      if (dtFromHit < 0 && !src.allowLookahead) continue;

      const env = isBrawler
        ? this.computeBrawlerEnvelope(
            dtFromHit,
            src,
            anticipationSec,
            beatSec,
            tuning,
            freezeToVanish,
            getCustomStrike(src.strikeStyle),
          )
        : this.computeSmoothEnvelope(dtFromHit, src, anticipationSec);

      if (!env) continue;

      for (const limb of targetLimbs) {
        const prev = bestForLimb.get(limb);
        if (!prev || env.priority > prev.env.priority) {
          bestForLimb.set(limb, { source: src, env, dtFromHit });
        }
      }
    }

    // Determine dominant strike (for body posture snap, hitstop vibration, and afterimage ghosts)
    let dominantLimb: Exclude<LimbId, 'bothArms' | 'bothLegs'> | null = null;
    let dominantScore = -1;
    let inHitstop = false;
    let hitstopBand: NormalizedBand | null = null;
    let maxBodySnapWeight = 0;

    for (const limb of limbList) {
      const entry = bestForLimb.get(limb);
      if (!entry) continue;
      const { source, env } = entry;
      maxBodySnapWeight = Math.max(maxBodySnapWeight, env.bodySnapWeight);

      if (env.phase === 'hitstop' || env.phase === 'impact') {
        inHitstop = true;
      }

      const phaseBonus =
        env.phase === 'hitstop' || env.phase === 'impact'
          ? 2.2
          : env.phase === 'smear' || env.phase === 'snap'
            ? 1.7
            : env.phase === 'chamber'
              ? 0.9
              : 0.45;
      const score = BAND_BODY_WEIGHT[source.band] * phaseBonus * (0.4 + 0.6 * Math.max(env.strikeT, env.chamberT));
      if (score > dominantScore) {
        dominantScore = score;
        dominantLimb = limb;
      }
    }

    const dominantEntry = dominantLimb ? bestForLimb.get(dominantLimb) ?? null : null;
    if (dominantEntry && (dominantEntry.env.phase === 'hitstop' || dominantEntry.env.phase === 'impact')) {
      hitstopBand = dominantEntry.source.band;
    }

    // Emit fighting-game Pose Ghost when snapping cleanly from one hitstop pose into another!
    if (
      isBrawler &&
      tuning.comboSmearFrames &&
      dominantEntry &&
      (dominantEntry.env.phase === 'hitstop' || dominantEntry.env.phase === 'smear') &&
      dominantEntry.source.id !== this.lastDominantCueId
    ) {
      if (this.lastDominantCueId !== null && this.lastSkeletonSnapshot && this.lastDominantBand) {
        this.poseGhosts.push({
          ...this.lastSkeletonSnapshot,
          band: this.lastDominantBand,
          alpha: 0.42,
          age: 0,
          maxAge: 0.115,
        });
        if (this.poseGhosts.length > 3) {
          this.poseGhosts.shift();
        }
      }
      this.lastDominantCueId = dominantEntry.source.id;
      this.lastDominantBand = dominantEntry.source.band;
    } else if (!dominantEntry || dominantEntry.env.phase === 'recover') {
      if (!dominantEntry) {
        this.lastDominantCueId = null;
        this.lastDominantBand = null;
      }
    }

    // Smooth 60fps martial guard idle bounce (blends out when snapped into a brawler hitstop pose)
    const idleBlend = isBrawler ? 1 - clamp(maxBodySnapWeight, 0, 1) : 1;
    const beatBounce = Math.pow(Math.abs(Math.sin(musicalTime.beatPhase * Math.PI)), 1.7) * idleBlend;
    const barSway = Math.sin(musicalTime.beatFloat * Math.PI * 0.5) * 0.035 * S * idleBlend;

    // Facing snaps immediately toward dominant power strike in brawler mode
    let activeFacing = this.smoothFacing;
    if (isBrawler && dominantEntry && dominantEntry.env.bodySnapWeight > 0.65) {
      const dirX = Math.cos(dominantEntry.source.angleRad);
      if (Math.abs(dirX) > 0.25) {
        const strikeFacing = dirX < 0 ? -1 : 1;
        // Back-kick intentionally faces AWAY from the striking foot!
        const desiredPoseFacing =
          dominantEntry.source.strikeStyle === 'backKick' ? -strikeFacing : strikeFacing;
        activeFacing = lerp(this.smoothFacing, desiredPoseFacing, dominantEntry.env.bodySnapWeight);
      }
    }

    const customRestDef = poseLibrary?.performers?.[fighterRole]?.restPose;
    const mirroredRestPose = customRestDef?.customized
      ? mirrorPoseKeyframe(customRestDef.pose, activeFacing >= 0 ? 1 : -1)
      : null;

    // White Idle Taunts / Watch Stances during long breathers (e.g., while shadow clones carry dense fills)
    const dashMag = isCrossing ? clamp(Math.abs(crossingDash), 0, 1) : 0;
    const dashSign = crossingDash >= 0 ? 1 : -1;
    let tauntWeight = 0;
    let tauntKind: 0 | 1 | 2 = 0;
    const performerTaunts = Object.values(poseLibrary?.performers?.[fighterRole]?.taunts ?? {});
    let selectedTauntDef: (typeof performerTaunts)[number] | undefined;

    if (
      !freezeToVanish &&
      isPlaying &&
      bestForLimb.size === 0 &&
      activeSources.length === 0 &&
      dashMag < 0.08 &&
      this.stumbleEnergy < 0.05 &&
      cues.length > 0
    ) {
      let lo = 0;
      let hi = cues.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cues[mid].time <= audioTime) lo = mid + 1;
        else hi = mid;
      }
      const prevWhiteTime = lo > 0 ? cues[lo - 1].time : -999;
      const nextWhiteTime = lo < cues.length ? cues[lo].time : 9999;
      if (audioTime - prevWhiteTime > 0.42 && nextWhiteTime - audioTime > 0.65) {
        const enterBlend = clamp((audioTime - prevWhiteTime - 0.42) / 0.18, 0, 1);
        const exitBlend = clamp((nextWhiteTime - audioTime - 0.24) / 0.18, 0, 1);
        tauntWeight = idleBlend * Math.min(enterBlend, exitBlend);
        const cycleIdx = Math.floor(musicalTime.barIndex / 2);
        if (performerTaunts.length > 0) {
          const idx = ((cycleIdx % performerTaunts.length) + performerTaunts.length) % performerTaunts.length;
          selectedTauntDef = performerTaunts[idx];
          if (selectedTauntDef.id === 'taunt1') tauntKind = 1;
          else if (selectedTauntDef.id === 'taunt2') tauntKind = 2;
          else tauntKind = 0;
        } else {
          tauntKind = (((cycleIdx % 3) + 3) % 3) as 0 | 1 | 2;
        }
      }
    }

    // Base rest pelvis & feet coordinates (+50% wider stance, raised body to stretch knees higher off ground)
    const restHipY =
      m.groundY -
      0.775 * S +
      (mirroredRestPose ? mirroredRestPose.hipShiftY * S * idleBlend : 0) +
      beatBounce * 0.03 * S +
      dashMag * 0.045 * S;
    const restPelvis: Vec2 = {
      x:
        cx +
        barSway +
        activeFacing * 0.03 * S * idleBlend +
        (mirroredRestPose ? mirroredRestPose.hipShiftX * S * idleBlend : 0),
      y: restHipY,
    };

    // During a Crossing dash, sweep the trailing foot back slightly into a crisp low ground-skim dash;
    // between hits (stationary), stay planted in a clean guard stance without continuous walking.
    const dashTrailShift = -dashSign * dashMag * 0.24 * S;
    const leftTrailLift = dashMag > 0.04 && dashSign > 0 ? dashMag * 0.075 * S : 0;
    const rightTrailLift = dashMag > 0.04 && dashSign < 0 ? dashMag * 0.075 * S : 0;
    const chargeStanceExtra = tauntWeight > 0.01 && tauntKind === 2 ? tauntWeight * 0.065 * S : 0;

    const restLeftFoot: Vec2 = mirroredRestPose
      ? {
          x:
            cx +
            mirroredRestPose.leftFoot.x * S -
            chargeStanceExtra +
            barSway * 0.2 * (1 - tauntWeight * 0.7) +
            (dashSign > 0 ? dashTrailShift : dashMag * 0.06 * S),
          y: cy + mirroredRestPose.leftFoot.y * S - leftTrailLift,
        }
      : {
          x:
            cx -
            0.375 * S -
            chargeStanceExtra +
            barSway * 0.2 * (1 - tauntWeight * 0.7) +
            (dashSign > 0 ? dashTrailShift : dashMag * 0.06 * S),
          y: m.groundY - leftTrailLift,
        };
    const restRightFoot: Vec2 = mirroredRestPose
      ? {
          x:
            cx +
            mirroredRestPose.rightFoot.x * S +
            chargeStanceExtra +
            barSway * 0.2 * (1 - tauntWeight * 0.7) +
            (dashSign < 0 ? dashTrailShift : -dashMag * 0.06 * S),
          y: cy + mirroredRestPose.rightFoot.y * S - rightTrailLift,
        }
      : {
          x:
            cx +
            0.375 * S +
            chargeStanceExtra +
            barSway * 0.2 * (1 - tauntWeight * 0.7) +
            (dashSign < 0 ? dashTrailShift : -dashMag * 0.06 * S),
          y: m.groundY - rightTrailLift,
        };

    const activeCustomTaunt =
      tauntWeight > 0.01 && selectedTauntDef && (selectedTauntDef.customized || selectedTauntDef.isCustom)
        ? selectedTauntDef
        : undefined;
    const mirroredTauntPose = activeCustomTaunt
      ? mirrorPoseKeyframe(activeCustomTaunt.pose, activeFacing >= 0 ? 1 : -1)
      : null;

    // Aggregate body posture from active strikes using authored martial PoseProfiles
    let targetHipShiftX = mirroredTauntPose
      ? mirroredTauntPose.hipShiftX * S * tauntWeight
      : tauntWeight > 0.01 && tauntKind === 1
        ? -activeFacing * 0.055 * S * tauntWeight
        : 0;
    let targetHipShiftY = mirroredTauntPose
      ? mirroredTauntPose.hipShiftY * S * tauntWeight
      : tauntWeight > 0.01 && tauntKind === 2
        ? 0.095 * S * tauntWeight
        : tauntWeight > 0.01 && tauntKind === 0
          ? -0.02 * S * tauntWeight
          : 0;
    const baseIdleTorso = isCrossing
      ? crossingDir * 0.06 * idleBlend + dashSign * dashMag * 0.24
      : (mirroredRestPose ? mirroredRestPose.torsoAngle : activeFacing * 0.05) * idleBlend;
    let targetTorsoAngle =
      baseIdleTorso * (1 - tauntWeight) +
      tauntWeight *
        (mirroredTauntPose
          ? mirroredTauntPose.torsoAngle
          : tauntKind === 0
            ? -activeFacing * 0.06
            : tauntKind === 1
              ? -activeFacing * 0.1
              : activeFacing * 0.14);
    const baseIdleTwist = (mirroredRestPose ? mirroredRestPose.twist : activeFacing * 0.35) * idleBlend;
    let targetTwist = mirroredTauntPose
      ? lerp(baseIdleTwist, mirroredTauntPose.twist, tauntWeight)
      : baseIdleTwist * (1 - tauntWeight * 0.5) +
        (tauntKind === 2 ? activeFacing * 0.25 * tauntWeight : 0);
    let headTrackX = activeFacing * 0.05 * S;
    let shoryukenKneeLift = 0;
    let shoryukenLiftLeg: 'leftLeg' | 'rightLeg' | null = null;
    let hikiteActive = false;

    const activeStrikes: ActiveLimbStrike[] = [];
    const poseProfiles = new Map<Exclude<LimbId, 'bothArms' | 'bothLegs'>, PoseProfile>();

    // Check if a primary power band (kick/snare/tom) is active so Hi-Hat doesn't muddle its torso silhouette
    const hasPowerBandActive = limbList.some((l) => {
      const e = bestForLimb.get(l);
      return e && e.source.band !== 'hat' && (e.env.strikeT > 0.2 || e.env.chamberT > 0.3);
    });

    for (const limb of limbList) {
      const entry = bestForLimb.get(limb);
      if (!entry) continue;
      const { source, env } = entry;
      const customDef = isBrawler ? getCustomStrike(source.strikeStyle) : undefined;
      let profile: PoseProfile;
      if (customDef) {
        const dStrike = Math.cos(source.angleRad) < 0 ? -1 : 1;
        const kfW = resolveStrikePoseKeyframe(customDef.windup, customDef.limb, source.assignedLimb, dStrike);
        const kfH = resolveStrikePoseKeyframe(customDef.hitstop, customDef.limb, source.assignedLimb, dStrike);
        const kfBlend =
          env.strikeT > 0.001
            ? lerpPoseKeyframe(kfW, kfH, env.strikeT)
            : {
                ...kfW,
                hipShiftX: kfW.hipShiftX * env.chamberT,
                hipShiftY: kfW.hipShiftY * env.chamberT,
                torsoAngle: kfW.torsoAngle * env.chamberT,
                twist: kfW.twist * env.chamberT,
              };
        profile = {
          hipShiftX: kfBlend.hipShiftX * S,
          hipShiftY: kfBlend.hipShiftY * S,
          torsoAngle: kfBlend.torsoAngle,
          twist: kfBlend.twist,
          headTrackX: dStrike * 0.12 * S * Math.max(env.strikeT, env.chamberT),
        };
      } else {
        profile = this.getMartialPoseProfile(limb, source, env, S);
      }
      poseProfiles.set(limb, profile);

      // Weight hat torso influence down when paired with a power chord, and split twin-limb poses cleanly in half
      const twinFactor =
        source.assignedLimb === 'bothArms' || source.assignedLimb === 'bothLegs' ? 0.5 : 1.0;
      const chordBodyScale =
        (source.band === 'hat' && hasPowerBandActive ? 0.22 : 1.0) * twinFactor;

      targetHipShiftX += profile.hipShiftX * chordBodyScale;
      targetHipShiftY += profile.hipShiftY * chordBodyScale;
      targetTorsoAngle += profile.torsoAngle * chordBodyScale;
      targetTwist += profile.twist * chordBodyScale;
      if (Math.abs(profile.headTrackX) > Math.abs(headTrackX) || source.band !== 'hat') {
        headTrackX = profile.headTrackX;
      }

      if (profile.kneeLift && profile.kneeLift > shoryukenKneeLift) {
        shoryukenKneeLift = profile.kneeLift;
        // Lift the knee on the same side as the punching uppercut arm!
        shoryukenLiftLeg = limb === 'rightArm' ? 'rightLeg' : 'leftLeg';
      }
      if (profile.hikiteTuck) {
        hikiteActive = true;
      }

      const kickDir = Math.cos(source.angleRad) < 0 ? -1 : 1;
      const isScissorsRearLeg =
        source.strikeStyle === 'scissorsKick' &&
        limb !== (kickDir >= 0 ? 'rightLeg' : 'leftLeg');

      const biasRad = customDef ? (kickDir * customDef.ringAngleBiasDeg * Math.PI) / 180 : 0;
      const effAngle = source.angleRad + biasRad;
      const hitX = strikeRingCx + Math.cos(effAngle) * S;
      const hitY = cy + Math.sin(effAngle) * S;
      activeStrikes.push({
        limb,
        cueId: source.id,
        band: source.band,
        strikeStyle: source.strikeStyle,
        phase: env.phase,
        intensity: env.strikeT,
        hitstopProgress: env.hitstopProgress,
        isCombo: env.isCombo,
        isSyncopated: source.isSyncopated,
        isRingContact: !isScissorsRearLeg,
        targetOnRing: { x: hitX, y: hitY },
        angleRad: effAngle,
      });
    }

    // Clamp combined posture shifts so exaggerated flying/lunging poses stay crisp & readable
    targetHipShiftX = clamp(targetHipShiftX, -0.32 * S, 0.32 * S);
    targetHipShiftY = clamp(targetHipShiftY, -0.24 * S, 0.24 * S);
    targetTorsoAngle = clamp(targetTorsoAngle, -0.74, 0.74);
    targetTwist = clamp(targetTwist, -1.08, 1.08);

    // Apply miss stumble recoil in Input/Sync mode
    if (this.stumbleEnergy > 0.01) {
      targetHipShiftX -= this.stumbleDir * 0.13 * S * this.stumbleEnergy;
      targetHipShiftY += 0.06 * S * this.stumbleEnergy;
      targetTorsoAngle -= this.stumbleDir * 0.36 * this.stumbleEnergy;
    }

    // POSE-TO-POSE SNAP (Brawler) vs SMOOTH SPRING (Legacy Smooth)
    if (isBrawler && maxBodySnapWeight > 0.02) {
      // Snap directly to authored martial silhouette with ZERO sluggish lag during hitstop/smear/chamber!
      const snapAlpha = clamp(maxBodySnapWeight, 0, 1);
      const recoverAlpha = 1 - Math.exp(-simDt * 24);
      const blend = Math.max(snapAlpha, recoverAlpha);
      this.smoothHipOffset.x = lerp(this.smoothHipOffset.x, targetHipShiftX, blend);
      this.smoothHipOffset.y = lerp(this.smoothHipOffset.y, targetHipShiftY, blend);
      this.smoothTorsoAngle = lerp(this.smoothTorsoAngle, targetTorsoAngle, blend);
      this.smoothTwist = lerp(this.smoothTwist, targetTwist, blend);
    } else {
      // Smooth idle breathing or Smooth mode
      const bodyRate = activeSources.length > 0 ? 34 : 16;
      const bodyAlpha = 1 - Math.exp(-simDt * bodyRate);
      this.smoothHipOffset.x = lerp(this.smoothHipOffset.x, targetHipShiftX, bodyAlpha);
      this.smoothHipOffset.y = lerp(this.smoothHipOffset.y, targetHipShiftY, bodyAlpha);
      this.smoothTorsoAngle = lerp(this.smoothTorsoAngle, targetTorsoAngle, bodyAlpha);
      this.smoothTwist = lerp(this.smoothTwist, targetTwist, bodyAlpha);
    }

    // Tactile Hitstop Vibration ("encountering mass" micro-shudder during locked hitstop)
    let hitstopVibeX = 0;
    let hitstopVibeY = 0;
    if (isBrawler && dominantEntry && dominantEntry.env.phase === 'hitstop' && tuning.hitstopVibe > 0) {
      const hp = freezeToVanish
        ? clamp(dominantEntry.dtFromHit / Math.max(0.12, beatSec * 0.42), 0, 1)
        : dominantEntry.env.hitstopProgress;
      // Intense in the first 70% of hitstop, settling sharply before exit or vanish fade
      const decay = Math.pow(1 - clamp(hp, 0, 1), 1.35);
      const bandAmp =
        dominantEntry.source.band === 'kick'
          ? 2.8
          : dominantEntry.source.band === 'snare'
            ? dominantEntry.source.isSyncopated
              ? 3.0
              : 2.5
            : dominantEntry.source.band === 'tom'
              ? 3.2
              : 1.1;
      // Deterministic crisp alternating square/tri shutter synced to audioTime (looks awesome at 0.5x too!)
      const waveA = Math.sin(audioTime * 215);
      const waveB = Math.cos(audioTime * 168);
      const amp = bandAmp * decay * tuning.hitstopVibe * (S / 120);
      hitstopVibeX = waveA * amp;
      hitstopVibeY = waveB * amp * 0.72;
    }

    // Compute core spine chain
    const pelvis: Vec2 = {
      x: restPelvis.x + this.smoothHipOffset.x + this.recoilOffset.x * 0.35 + hitstopVibeX * 0.55,
      y: restPelvis.y + this.smoothHipOffset.y + this.recoilOffset.y * 0.25 + hitstopVibeY * 0.55,
    };

    const sinT = Math.sin(this.smoothTorsoAngle);
    const cosT = Math.cos(this.smoothTorsoAngle);

    const chest: Vec2 = {
      x: pelvis.x + sinT * m.torsoLen,
      y: pelvis.y - cosT * m.torsoLen,
    };

    const neck: Vec2 = {
      x: chest.x + sinT * m.neckLen,
      y: chest.y - cosT * m.neckLen,
    };

    const head: Vec2 = {
      x: neck.x + sinT * m.headRadius * 0.92 + headTrackX * 0.2,
      y: neck.y - cosT * m.headRadius * 0.95,
    };

    // Shoulders & hips: 0% jointSpreadPct centers limbs right on the spine (classic Xiao Xiao),
    // 100% spreads them anatomically with 2.5D martial torso twist foreshortening.
    const spreadRatio = clamp((tuning.jointSpreadPct ?? 0) / 100, 0, 1);
    const twistSpread = Math.cos(this.smoothTwist * 0.58) * m.shoulderHalfWidth * spreadRatio;
    const twistDepth = Math.sin(this.smoothTwist * 0.72) * 0.065 * S * spreadRatio;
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

    // Guard hand rest positions (proportioned for shorter arms; covering hand shifted forward to relax elbow)
    const guardBob = beatBounce * 0.024 * S;
    const leadIsLeft = activeFacing < 0;
    const restLeftHand: Vec2 = mirroredRestPose
      ? {
          x: cx + mirroredRestPose.leftHand.x * S + barSway * 0.15,
          y: cy + mirroredRestPose.leftHand.y * S + guardBob,
        }
      : leadIsLeft
        ? {
            x: leftShoulder.x - 0.22 * S,
            y: leftShoulder.y - 0.06 * S + guardBob,
          }
        : {
            x: chest.x + 0.16 * S,
            y: chest.y + 0.13 * S + guardBob,
          };
    const restRightHand: Vec2 = mirroredRestPose
      ? {
          x: cx + mirroredRestPose.rightHand.x * S + barSway * 0.15,
          y: cy + mirroredRestPose.rightHand.y * S + guardBob,
        }
      : leadIsLeft
        ? {
            x: chest.x - 0.16 * S,
            y: chest.y + 0.13 * S + guardBob,
          }
        : {
            x: rightShoulder.x + 0.22 * S,
            y: rightShoulder.y - 0.06 * S + guardBob,
          };

    const leftKickEntry = bestForLimb.get('leftLeg');
    const rightKickEntry = bestForLimb.get('rightLeg');

    const smearArcs: SmearArc[] = [];

    const computeFootTarget = (
      limb: 'leftLeg' | 'rightLeg',
      hip: Vec2,
      baseFoot: Vec2,
      otherKickActive: boolean,
    ): { target: Vec2; bendSign: 1 | -1 } => {
      const entry = bestForLimb.get(limb);

      // Support foot placement (grounded, or knee-lifted during Shoryuken uppercut!)
      let standFoot: Vec2 = otherKickActive
        ? {
            x: lerp(baseFoot.x, pelvis.x + (limb === 'leftLeg' ? -0.06 * S : 0.06 * S), 0.78),
            y: m.groundY,
          }
        : {
            x: baseFoot.x + this.smoothHipOffset.x * 0.35,
            y: m.groundY,
          };

      // Slight heel-raise on airborne/upward attacks
      const tomLift = Math.max(0, -this.smoothHipOffset.y - 0.03 * S);
      standFoot.y -= tomLift * 0.42;

      // Custom non-hitting leg pose when dominant strike has a Hitstop Pose Manager override
      const domCustomDef =
        isBrawler && dominantEntry ? getCustomStrike(dominantEntry.source.strikeStyle) : undefined;
      if (!entry && domCustomDef && dominantEntry) {
        const dDom = Math.cos(dominantEntry.source.angleRad) < 0 ? -1 : 1;
        const kfW = resolveStrikePoseKeyframe(
          domCustomDef.windup,
          domCustomDef.limb,
          dominantEntry.source.assignedLimb,
          dDom,
        );
        const kfH = resolveStrikePoseKeyframe(
          domCustomDef.hitstop,
          domCustomDef.limb,
          dominantEntry.source.assignedLimb,
          dDom,
        );
        const envDom = dominantEntry.env;
        const footKey = limb === 'leftLeg' ? 'leftFoot' : 'rightFoot';
        const rawPt =
          envDom.strikeT > 0.001
            ? lerpVec2(kfW[footKey], kfH[footKey], envDom.strikeT)
            : lerpVec2(
                { x: (standFoot.x - strikeRingCx) / S, y: (standFoot.y - cy) / S },
                kfW[footKey],
                envDom.chamberT,
              );
        const bs = envDom.strikeT > 0.001 ? kfH.bendSigns[limb] : kfW.bendSigns[limb];
        return {
          target: { x: strikeRingCx + rawPt.x * S, y: cy + rawPt.y * S },
          bendSign: bs,
        };
      }

      // Wide grounded horse stance on palmThrust / doublePalm / dragonLunge / lowSweepKick
      const domStyle = dominantEntry?.source.strikeStyle;
      if (domStyle === 'palmThrust' || domStyle === 'doublePalm') {
        standFoot.x = pelvis.x + (limb === 'leftLeg' ? -0.44 * S : 0.44 * S);
      } else if (domStyle === 'dragonLunge') {
        standFoot.x = pelvis.x + (limb === 'leftLeg' ? -0.48 * S : 0.48 * S);
      }

      // Airborne trailing/tucked leg during Flying Side Kick!
      if (!entry && domStyle === 'flyingKick') {
        const rearX = pelvis.x - activeFacing * 0.14 * S;
        const tuckY = Math.min(m.groundY - 0.17 * S, pelvis.y + 0.22 * S);
        return {
          target: { x: rearX, y: tuckY },
          bendSign: activeFacing >= 0 ? -1 : 1,
        };
      }

      // Airborne diving legs during Superman Punch!
      if (!entry && domStyle === 'supermanPunch') {
        const isRearLeg = (activeFacing >= 0 && limb === 'leftLeg') || (activeFacing < 0 && limb === 'rightLeg');
        if (isRearLeg) {
          return {
            target: {
              x: pelvis.x - activeFacing * 0.44 * S,
              y: Math.min(m.groundY - 0.16 * S, pelvis.y + 0.11 * S),
            },
            bendSign: activeFacing >= 0 ? -1 : 1,
          };
        }
        return {
          target: {
            x: pelvis.x + activeFacing * 0.14 * S,
            y: Math.min(m.groundY - 0.15 * S, pelvis.y + 0.23 * S),
          },
          bendSign: activeFacing >= 0 ? -1 : 1,
        };
      }

      // Iconic fighting-game Shoryuken lead-knee lift!
      if (!entry && shoryukenKneeLift > 0.05 && shoryukenLiftLeg === limb) {
        const liftSide = limb === 'leftLeg' ? -1 : 1;
        standFoot = {
          x: pelvis.x + liftSide * 0.16 * S,
          y: pelvis.y + 0.36 * S - shoryukenKneeLift * 0.24 * S,
        };
        return {
          target: standFoot,
          bendSign: liftSide > 0 ? -1 : 1, // Knee snaps forward & UP!
        };
      }

      if (!entry && mirroredTauntPose && tauntWeight > 0.01 && bestForLimb.size === 0) {
        const tf = mirroredTauntPose[limb === 'leftLeg' ? 'leftFoot' : 'rightFoot'];
        return {
          target: lerpVec2(standFoot, { x: strikeRingCx + tf.x * S, y: cy + tf.y * S }, tauntWeight),
          bendSign: mirroredTauntPose.bendSigns[limb],
        };
      }

      if (!entry) {
        return {
          target: standFoot,
          bendSign: mirroredRestPose
            ? mirroredRestPose.bendSigns[limb]
            : activeFacing >= 0
              ? -1
              : 1,
        };
      }

      const { source, env } = entry;
      const profile = poseProfiles.get(limb);
      const kickDir = Math.cos(source.angleRad) < 0 ? -1 : 1;
      const isSkyKick = source.strikeStyle === 'risingSkyKick';
      const isScissorsRearLeg =
        source.strikeStyle === 'scissorsKick' &&
        limb !== (kickDir >= 0 ? 'rightLeg' : 'leftLeg');
      const customFootDef = isBrawler ? getCustomStrike(source.strikeStyle) : undefined;
      const kfFootW = customFootDef
        ? resolveStrikePoseKeyframe(customFootDef.windup, customFootDef.limb, source.assignedLimb, kickDir)
        : null;
      const kfFootH = customFootDef
        ? resolveStrikePoseKeyframe(customFootDef.hitstop, customFootDef.limb, source.assignedLimb, kickDir)
        : null;
      const biasRad = customFootDef ? (kickDir * customFootDef.ringAngleBiasDeg * Math.PI) / 180 : 0;
      const effAngle = source.angleRad + biasRad;

      // Exact ring contact point (preserving custom Pose Manager target offsets & Scissors rear split)
      let hitPos: Vec2;
      if (kfFootH && isScissorsRearLeg) {
        const footKey = limb === 'leftLeg' ? 'leftFoot' : 'rightFoot';
        hitPos = {
          x: strikeRingCx + kfFootH[footKey].x * S,
          y: cy + kfFootH[footKey].y * S,
        };
      } else if (isScissorsRearLeg) {
        hitPos = {
          x: pelvis.x - kickDir * 0.72 * S,
          y: Math.min(m.groundY - 0.14 * S, pelvis.y - 0.04 * S),
        };
      } else if (customFootDef && kfFootH && source.assignedLimb !== 'bothLegs') {
        const footKey = limb === 'leftLeg' ? 'leftFoot' : 'rightFoot';
        const fallbackDeg = source.band === 'kick' ? 4 : -85;
        const baseDefDeg = (customFootDef.defaultAngleDeg ?? fallbackDeg) + customFootDef.ringAngleBiasDeg;
        const authoredAngleRad =
          kickDir >= 0 ? (baseDefDeg * Math.PI) / 180 : Math.PI - (baseDefDeg * Math.PI) / 180;
        const rotDelta = effAngle - authoredAngleRad;
        const cosD = Math.cos(rotDelta);
        const sinD = Math.sin(rotDelta);
        const pt = kfFootH[footKey];
        hitPos = {
          x: strikeRingCx + (pt.x * cosD - pt.y * sinD) * S,
          y: cy + (pt.x * sinD + pt.y * cosD) * S,
        };
      } else {
        hitPos = {
          x: strikeRingCx + Math.cos(effAngle) * S,
          y: cy + Math.sin(effAngle) * S,
        };
      }

      // Slight height nuance inside the kick flank so each kick style reads unmistakably
      if (!isScissorsRearLeg && !customFootDef) {
        if (source.strikeStyle === 'risingKick') {
          hitPos = {
            x: strikeRingCx + Math.cos(source.angleRad + kickDir * -0.16) * S,
            y: cy + Math.sin(source.angleRad + kickDir * -0.16) * S,
          };
        } else if (source.strikeStyle === 'flyingKick' || source.strikeStyle === 'scissorsKick') {
          hitPos = {
            x: strikeRingCx + Math.cos(source.angleRad + kickDir * -0.10) * S,
            y: cy + Math.sin(source.angleRad + kickDir * -0.10) * S,
          };
        } else if (source.strikeStyle === 'spinningKick') {
          hitPos = {
            x: strikeRingCx + Math.cos(source.angleRad + kickDir * -0.14) * S,
            y: cy + Math.sin(source.angleRad + kickDir * -0.14) * S,
          };
        } else if (source.strikeStyle === 'axeDropKick') {
          hitPos = {
            x: strikeRingCx + Math.cos(source.angleRad + kickDir * 0.1) * S,
            y: cy + Math.sin(source.angleRad + kickDir * 0.1) * S,
          };
        } else if (source.strikeStyle === 'lowSweepKick') {
          hitPos = {
            x: strikeRingCx + Math.cos(source.angleRad + kickDir * 0.16) * S,
            y: Math.min(m.groundY - 0.03 * S, cy + Math.sin(source.angleRad + kickDir * 0.16) * S),
          };
        }
      }

      if (isBrawler && env.phase === 'hitstop') {
        const push = Math.min(1, env.hitstopProgress * 3.5) * 0.025 * S;
        const hitSign = isScissorsRearLeg ? -1 : 1;
        hitPos = {
          x: hitPos.x + Math.cos(effAngle) * push * hitSign + hitstopVibeX * 0.9,
          y: hitPos.y + Math.sin(effAngle) * push * hitSign + hitstopVibeY * 0.9,
        };
      }

      // Martial-form-specific chamber origin (controls the attack trajectory & crescent smear direction!)
      let chamberPos: Vec2;
      if (kfFootW) {
        const footKey = limb === 'leftLeg' ? 'leftFoot' : 'rightFoot';
        chamberPos = {
          x: strikeRingCx + kfFootW[footKey].x * S,
          y: cy + kfFootW[footKey].y * S,
        };
      } else if (isSkyKick) {
        chamberPos = { x: pelvis.x + kickDir * 0.22 * S, y: pelvis.y + 0.18 * S };
      } else if (source.strikeStyle === 'scissorsKick') {
        chamberPos = isScissorsRearLeg
          ? { x: pelvis.x + kickDir * 0.14 * S, y: pelvis.y + 0.28 * S }
          : { x: pelvis.x - kickDir * 0.12 * S, y: pelvis.y + 0.30 * S };
      } else if (source.strikeStyle === 'spinningKick') {
        chamberPos = { x: pelvis.x - kickDir * 0.30 * S, y: pelvis.y + 0.12 * S };
      } else if (source.strikeStyle === 'flyingKick') {
        chamberPos = { x: pelvis.x + kickDir * 0.18 * S, y: pelvis.y - 0.10 * S };
      } else if (source.strikeStyle === 'axeDropKick') {
        chamberPos = {
          x: cx + kickDir * 0.50 * S,
          y: cy - 0.72 * S,
        };
      } else if (source.strikeStyle === 'risingKick') {
        chamberPos = {
          x: pelvis.x + kickDir * 0.22 * S,
          y: m.groundY - 0.06 * S,
        };
      } else if (source.strikeStyle === 'lowSweepKick') {
        chamberPos = {
          x: pelvis.x - kickDir * 0.12 * S,
          y: m.groundY - 0.04 * S,
        };
      } else if (source.strikeStyle === 'roundhouseKick') {
        chamberPos = {
          x: pelvis.x + kickDir * 0.1 * S,
          y: pelvis.y - 0.14 * S,
        };
      } else {
        chamberPos = {
          x: pelvis.x + kickDir * 0.16 * S,
          y: pelvis.y + 0.07 * S,
        };
      }

      // Emit fighting-game smear crescent arc on smear frame & opening hitstop frames
      if (isBrawler && tuning.comboSmearFrames && env.smearAlpha > 0.05 && !isScissorsRearLeg) {
        if (customFootDef?.trail) {
          if (customFootDef.trail.enabled) {
            const mTrail = mirrorTrailConfig(customFootDef.trail, kickDir);
            smearArcs.push({
              pivot: hip,
              from: { x: strikeRingCx + mTrail.from.x * S, y: cy + mTrail.from.y * S },
              to: hitPos,
              midControl: {
                x: strikeRingCx + mTrail.midControl.x * S,
                y: cy + mTrail.midControl.y * S,
              },
              band: source.band,
              alpha: env.smearAlpha * mTrail.intensity,
              thickness: mTrail.thickness,
              isSyncopated: source.isSyncopated,
              isArmStrike: false,
            });
          }
        } else {
          const smearFrom = this.computeSmearOrigin(
            cx,
            cy,
            S,
            chamberPos,
            hitPos,
            source,
            profile,
            true,
          );
          const midControl = this.computeSmearControl(
            hip,
            smearFrom,
            hitPos,
            source.strikeStyle,
            kickDir,
            S,
          );
          smearArcs.push({
            pivot: hip,
            from: smearFrom,
            to: hitPos,
            midControl,
            band: source.band,
            alpha: env.smearAlpha,
            thickness:
              source.strikeStyle === 'axeDropKick' ||
              source.strikeStyle === 'roundhouseKick' ||
              source.strikeStyle === 'spinningKick'
                ? 14
                : 11,
            isSyncopated: source.isSyncopated,
            isArmStrike: false,
          });
        }
      }

      const target =
        env.strikeT > 0.001
          ? lerpVec2(chamberPos, hitPos, env.strikeT)
          : lerpVec2(standFoot, chamberPos, env.chamberT);

      // Knee bend polarity: human knees bend forward toward the kicking flank (or custom override)
      const bendSign: 1 | -1 =
        kfFootW && kfFootH
          ? env.strikeT > 0.001
            ? kfFootH.bendSigns[limb]
            : kfFootW.bendSigns[limb]
          : isSkyKick
            ? activeFacing < 0
              ? 1
              : -1
            : kickDir < 0
              ? 1
              : -1;

      return { target, bendSign };
    };

    const computeHandTarget = (
      limb: 'leftArm' | 'rightArm',
      shoulder: Vec2,
      restHand: Vec2,
    ): { target: Vec2; pole: Vec2; customBendSign?: 1 | -1 } => {
      const sideSign = limb === 'rightArm' ? 1 : -1;
      const isRearArm = (limb === 'rightArm' && leadIsLeft) || (limb === 'leftArm' && !leadIsLeft);
      const defaultPole: Vec2 = {
        x: shoulder.x + sideSign * 0.25 * S,
        y: shoulder.y + 0.34 * S,
      };
      const handKey = limb === 'leftArm' ? 'leftHand' : 'rightHand';

      const entry = bestForLimb.get(limb);
      if (!entry) {
        // Idle taunts / watch stances during long White breather gaps
        if (tauntWeight > 0.01 && bestForLimb.size === 0) {
          if (mirroredTauntPose) {
            const th = mirroredTauntPose[handKey];
            return {
              target: lerpVec2(restHand, { x: strikeRingCx + th.x * S, y: cy + th.y * S }, tauntWeight),
              pole: defaultPole,
              customBendSign: mirroredTauntPose.bendSigns[limb],
            };
          }
          let tauntHand = restHand;
          let tauntPole = defaultPole;
          if (tauntKind === 0) {
            // Arms crossed watch stance
            tauntHand = {
              x: chest.x - sideSign * 0.07 * S,
              y: chest.y + (limb === 'leftArm' ? 0.05 : 0.08) * S,
            };
            tauntPole = {
              x: chest.x + sideSign * 0.26 * S,
              y: chest.y + 0.25 * S,
            };
          } else if (tauntKind === 1) {
            // Beckoning "come get some" taunt wave on lead hand, rear hand on hip
            const isLeadArm = (leadIsLeft && limb === 'leftArm') || (!leadIsLeft && limb === 'rightArm');
            if (isLeadArm) {
              const wave = Math.sin(musicalTime.beatFloat * Math.PI * 2);
              tauntHand = {
                x: chest.x + activeFacing * (0.31 + wave * 0.03) * S,
                y: head.y + 0.08 * S + wave * 0.05 * S,
              };
              tauntPole = {
                x: shoulder.x + activeFacing * 0.15 * S,
                y: chest.y + 0.22 * S,
              };
            } else {
              tauntHand = {
                x: pelvis.x - activeFacing * 0.16 * S,
                y: pelvis.y - 0.02 * S,
              };
              tauntPole = {
                x: shoulder.x - activeFacing * 0.28 * S,
                y: chest.y + 0.08 * S,
              };
            }
          } else {
            // Focused horse-stance charge coil
            tauntHand = {
              x: pelvis.x + sideSign * 0.18 * S,
              y: chest.y + 0.16 * S + beatBounce * 0.015 * S,
            };
            tauntPole = {
              x: chest.x + sideSign * 0.28 * S,
              y: chest.y + 0.12 * S,
            };
          }
          return {
            target: lerpVec2(restHand, tauntHand, tauntWeight),
            pole: lerpVec2(defaultPole, tauntPole, tauntWeight),
          };
        }

        // Custom off-hand pose when dominant strike has a Hitstop Pose Manager override
        const domCustomDef =
          isBrawler && dominantEntry ? getCustomStrike(dominantEntry.source.strikeStyle) : undefined;
        if (domCustomDef && dominantEntry) {
          const dDom = Math.cos(dominantEntry.source.angleRad) < 0 ? -1 : 1;
          const kfW = resolveStrikePoseKeyframe(
            domCustomDef.windup,
            domCustomDef.limb,
            dominantEntry.source.assignedLimb,
            dDom,
          );
          const kfH = resolveStrikePoseKeyframe(
            domCustomDef.hitstop,
            domCustomDef.limb,
            dominantEntry.source.assignedLimb,
            dDom,
          );
          const envDom = dominantEntry.env;
          const rawPt =
            envDom.strikeT > 0.001
              ? lerpVec2(kfW[handKey], kfH[handKey], envDom.strikeT)
              : lerpVec2(
                  { x: (restHand.x - strikeRingCx) / S, y: (restHand.y - cy) / S },
                  kfW[handKey],
                  envDom.chamberT,
                );
          return {
            target: { x: strikeRingCx + rawPt.x * S, y: cy + rawPt.y * S },
            pole: defaultPole,
            customBendSign: envDom.strikeT > 0.001 ? kfH.bendSigns[limb] : kfW.bendSigns[limb],
          };
        }

        // Off-hand martial counter-balance poses during attacks!
        const domStyle = dominantEntry?.source.strikeStyle;
        if (isBrawler && domStyle === 'flyingKick') {
          const isLeadArm = (leadIsLeft && limb === 'leftArm') || (!leadIsLeft && limb === 'rightArm');
          return isLeadArm
            ? {
                target: { x: chest.x + activeFacing * 0.18 * S, y: chest.y - 0.04 * S },
                pole: { x: shoulder.x + activeFacing * 0.05 * S, y: chest.y + 0.24 * S },
              }
            : {
                target: { x: shoulder.x - activeFacing * 0.26 * S, y: shoulder.y + 0.06 * S },
                pole: { x: shoulder.x - activeFacing * 0.16 * S, y: shoulder.y - 0.2 * S },
              };
        }
        if (isBrawler && domStyle === 'scissorsKick') {
          // Open airborne balance arms wide & slightly raised during Scissors Open Kick
          return {
            target: {
              x: shoulder.x + sideSign * 0.30 * S,
              y: chest.y - 0.08 * S,
            },
            pole: { x: shoulder.x + sideSign * 0.22 * S, y: chest.y + 0.20 * S },
          };
        }
        if (isBrawler && domStyle === 'supermanPunch') {
          return {
            target: {
              x: shoulder.x - activeFacing * 0.30 * S,
              y: chest.y + 0.11 * S,
            },
            pole: { x: shoulder.x - activeFacing * 0.18 * S, y: shoulder.y - 0.22 * S },
          };
        }
        if (isBrawler && domStyle === 'risingSkyKick') {
          // Brace arms low & wide for acrobatic flash-kick balance
          return {
            target: {
              x: shoulder.x + sideSign * 0.28 * S,
              y: pelvis.y + 0.06 * S,
            },
            pole: { x: shoulder.x + sideSign * 0.32 * S, y: shoulder.y + 0.24 * S },
          };
        }
        if (isBrawler && hikiteActive) {
          // Classic karate/boxing hikite: off-hand snaps tight to ribcage/hip!
          return {
            target: {
              x: pelvis.x + sideSign * 0.14 * S,
              y: chest.y + 0.22 * S,
            },
            pole: { x: shoulder.x + sideSign * 0.34 * S, y: shoulder.y + 0.14 * S },
          };
        }
        if (isBrawler && domStyle === 'shoryukenUppercut') {
          // Off-hand tucked low across ribs during rising dragon uppercut
          return {
            target: {
              x: chest.x + sideSign * 0.12 * S,
              y: pelvis.y + 0.04 * S,
            },
            pole: { x: shoulder.x + sideSign * 0.34 * S, y: shoulder.y + 0.28 * S },
          };
        }
        const kickActive = leftKickEntry || rightKickEntry;
        const guardTarget = kickActive
          ? isRearArm
            ? {
                x: lerp(restHand.x, chest.x - sideSign * 0.14 * S, 0.6),
                y: lerp(restHand.y, chest.y + 0.12 * S, 0.6),
              }
            : {
                x: lerp(restHand.x, shoulder.x + sideSign * 0.22 * S, 0.6),
                y: lerp(restHand.y, shoulder.y - 0.07 * S, 0.6),
              }
          : restHand;
        return {
          target: guardTarget,
          pole: defaultPole,
          customBendSign: mirroredRestPose ? mirroredRestPose.bendSigns[limb] : undefined,
        };
      }

      const { source, env } = entry;
      const profile = poseProfiles.get(limb);
      const dirX = Math.cos(source.angleRad);
      const punchDir = dirX < 0 ? -1 : 1;
      const customHandDef = isBrawler ? getCustomStrike(source.strikeStyle) : undefined;
      const kfHandW = customHandDef
        ? resolveStrikePoseKeyframe(customHandDef.windup, customHandDef.limb, source.assignedLimb, punchDir)
        : null;
      const kfHandH = customHandDef
        ? resolveStrikePoseKeyframe(customHandDef.hitstop, customHandDef.limb, source.assignedLimb, punchDir)
        : null;
      const biasRad = customHandDef ? (punchDir * customHandDef.ringAngleBiasDeg * Math.PI) / 180 : 0;
      const effAngle = source.angleRad + biasRad;

      let hitPos: Vec2;
      if (customHandDef && kfHandH && source.assignedLimb !== 'bothArms') {
        const fallbackDeg = source.band === 'hat' ? -25 : source.band === 'tom' ? -85 : -5;
        const baseDefDeg = (customHandDef.defaultAngleDeg ?? fallbackDeg) + customHandDef.ringAngleBiasDeg;
        const authoredAngleRad =
          punchDir >= 0 ? (baseDefDeg * Math.PI) / 180 : Math.PI - (baseDefDeg * Math.PI) / 180;
        const rotDelta = effAngle - authoredAngleRad;
        const cosD = Math.cos(rotDelta);
        const sinD = Math.sin(rotDelta);
        const pt = kfHandH[handKey];
        hitPos = {
          x: strikeRingCx + (pt.x * cosD - pt.y * sinD) * S,
          y: cy + (pt.x * sinD + pt.y * cosD) * S,
        };
      } else {
        hitPos = {
          x: strikeRingCx + Math.cos(effAngle) * S,
          y: cy + Math.sin(effAngle) * S,
        };
      }

      if (source.assignedLimb === 'bothArms') {
        hitPos = {
          x: hitPos.x + (limb === 'leftArm' ? -0.075 * S : 0.075 * S),
          y:
            hitPos.y +
            (source.strikeStyle === 'doublePalm'
              ? limb === 'leftArm'
                ? -0.045 * S
                : 0.045 * S
              : 0.01 * S),
        };
      }

      if (isBrawler && env.phase === 'hitstop') {
        const push = Math.min(1, env.hitstopProgress * 4.0) * (source.band === 'hat' ? 0.014 : 0.026) * S;
        const vibeScale = source.band === 'hat' ? 0.45 : 1.0;
        hitPos = {
          x: hitPos.x + Math.cos(effAngle) * push + hitstopVibeX * vibeScale,
          y: hitPos.y + Math.sin(effAngle) * push + hitstopVibeY * vibeScale,
        };
      }

      // Martial-form-specific chamber origin
      let chamberPos: Vec2;
      if (kfHandW) {
        chamberPos = {
          x: strikeRingCx + kfHandW[handKey].x * S,
          y: cy + kfHandW[handKey].y * S,
        };
      } else if (source.strikeStyle === 'shoryukenUppercut') {
        chamberPos = {
          x: shoulder.x + sideSign * 0.08 * S,
          y: pelvis.y + 0.08 * S,
        };
      } else if (source.strikeStyle === 'hammerFist') {
        chamberPos = {
          x: shoulder.x - sideSign * 0.26 * S,
          y: head.y - 0.14 * S,
        };
      } else if (source.strikeStyle === 'overheadSnap') {
        chamberPos = {
          x: head.x - punchDir * 0.22 * S,
          y: head.y - 0.26 * S,
        };
      } else if (source.strikeStyle === 'supermanPunch') {
        chamberPos = {
          x: shoulder.x - punchDir * 0.18 * S,
          y: shoulder.y - 0.04 * S,
        };
      } else if (source.strikeStyle === 'dragonLunge') {
        chamberPos = {
          x: pelvis.x - punchDir * 0.16 * S,
          y: pelvis.y - 0.02 * S,
        };
      } else if (source.strikeStyle === 'doublePalm') {
        chamberPos = {
          x: shoulder.x - punchDir * 0.16 * S,
          y: chest.y + 0.16 * S,
        };
      } else if (source.strikeStyle === 'skySlam') {
        chamberPos = {
          x: shoulder.x + sideSign * 0.22 * S,
          y: chest.y + 0.1 * S,
        };
      } else if (source.strikeStyle === 'spinningBackfist') {
        // Crossed across chest high so the whip sweeps outward dramatically!
        chamberPos = {
          x: chest.x - punchDir * 0.22 * S,
          y: shoulder.y - 0.16 * S,
        };
      } else if (source.strikeStyle === 'hookPunch') {
        // Wide outside wind-up wrapping horizontally onto the ring!
        chamberPos = {
          x: shoulder.x + punchDir * 0.12 * S,
          y: shoulder.y - 0.26 * S,
        };
      } else if (source.strikeStyle === 'palmThrust') {
        chamberPos = {
          x: shoulder.x - punchDir * 0.08 * S,
          y: chest.y + 0.14 * S,
        };
      } else if (source.band === 'snare') {
        chamberPos = {
          x: shoulder.x + punchDir * 0.09 * S,
          y: shoulder.y - 0.06 * S,
        };
      } else if (source.strikeStyle === 'knifeHand') {
        chamberPos = {
          x: chest.x - punchDir * 0.1 * S,
          y: head.y - 0.12 * S,
        };
      } else if (source.strikeStyle === 'elbowSlash') {
        chamberPos = {
          x: shoulder.x + punchDir * 0.14 * S,
          y: chest.y + 0.08 * S,
        };
      } else {
        const sameSide = (dirX >= 0 && sideSign > 0) || (dirX < 0 && sideSign < 0);
        chamberPos = {
          x: shoulder.x + (sameSide ? sideSign * 0.16 : dirX * 0.16) * S,
          y: shoulder.y - 0.1 * S,
        };
      }

      // Emit fighting-game crescent smear arc
      if (isBrawler && tuning.comboSmearFrames && env.smearAlpha > 0.05) {
        if (customHandDef?.trail) {
          if (customHandDef.trail.enabled) {
            const mTrail = mirrorTrailConfig(customHandDef.trail, punchDir);
            smearArcs.push({
              pivot: shoulder,
              from: { x: strikeRingCx + mTrail.from.x * S, y: cy + mTrail.from.y * S },
              to: hitPos,
              midControl: {
                x: strikeRingCx + mTrail.midControl.x * S,
                y: cy + mTrail.midControl.y * S,
              },
              band: source.band,
              alpha: env.smearAlpha * mTrail.intensity,
              thickness: mTrail.thickness,
              isSyncopated: source.isSyncopated,
              isArmStrike: true,
            });
          }
        } else {
          const smearFrom = this.computeSmearOrigin(
            strikeRingCx,
            cy,
            S,
            chamberPos,
            hitPos,
            source,
            profile,
            false,
          );
          const midControl = this.computeSmearControl(
            shoulder,
            smearFrom,
            hitPos,
            source.strikeStyle,
            punchDir,
            S,
          );
          smearArcs.push({
            pivot: shoulder,
            from: smearFrom,
            to: hitPos,
            midControl,
            band: source.band,
            alpha: env.smearAlpha * (source.band === 'hat' ? 0.72 : 1.0),
            thickness:
              source.band === 'snare'
                ? source.isSyncopated
                  ? 13
                  : 11
                : source.band === 'tom'
                  ? 13
                  : 7.5,
            isSyncopated: source.isSyncopated,
            isArmStrike: true,
          });
        }
      }

      const target =
        env.strikeT > 0.001
          ? lerpVec2(chamberPos, hitPos, env.strikeT)
          : lerpVec2(restHand, chamberPos, env.chamberT);

      // Elbow pole steering for authentic martial form silhouettes (hookPunch, elbowSlash, etc.)
      const isCrossBody =
        (limb === 'rightArm' && target.x < chest.x - 0.18 * S) ||
        (limb === 'leftArm' && target.x > chest.x + 0.18 * S);

      let pole = defaultPole;
      if (profile?.elbowPoleBias === 'hook') {
        // Power hook: drive elbow HIGH & outward so forearm wraps cleanly into target!
        pole = {
          x: shoulder.x + punchDir * 0.24 * S,
          y: shoulder.y - 0.34 * S,
        };
      } else if (profile?.elbowPoleBias === 'high') {
        pole = {
          x: shoulder.x + punchDir * 0.18 * S,
          y: shoulder.y - 0.28 * S,
        };
      } else if (isCrossBody) {
        pole = { x: (shoulder.x + target.x) * 0.5, y: shoulder.y + 0.42 * S };
      }

      return {
        target,
        pole,
        customBendSign:
          kfHandW && kfHandH
            ? env.strikeT > 0.001
              ? kfHandH.bendSigns[limb]
              : kfHandW.bendSigns[limb]
            : undefined,
      };
    };

    const leftFootPlan = computeFootTarget('leftLeg', leftHip, restLeftFoot, Boolean(rightKickEntry));
    const rightFootPlan = computeFootTarget('rightLeg', rightHip, restRightFoot, Boolean(leftKickEntry));
    const leftHandPlan = computeHandTarget('leftArm', leftShoulder, restLeftHand);
    const rightHandPlan = computeHandTarget('rightArm', rightShoulder, restRightHand);

    // Solve all 4 limbs via analytical 2-bone IK.
    // Slightly lengthen centered Xiao Xiao limbs so centered spine vertices still strike
    // the exact Personal Space Circle perimeter without falling short on diagonals.
    const centeredExtra = 1 - spreadRatio;
    const effThighLen = m.thighLen + centeredExtra * 0.022 * S;
    const effShinLen = m.shinLen + centeredExtra * 0.022 * S;
    const effUpperArmLen = m.upperArmLen + centeredExtra * 0.025 * S;
    const effForearmLen = m.forearmLen + centeredExtra * 0.025 * S;

    const leftLegIK = solveTwoBoneIK(
      leftHip,
      leftFootPlan.target,
      effThighLen,
      effShinLen,
      leftFootPlan.bendSign,
    );
    const rightLegIK = solveTwoBoneIK(
      rightHip,
      rightFootPlan.target,
      effThighLen,
      effShinLen,
      rightFootPlan.bendSign,
    );
    const leftArmIK = leftHandPlan.customBendSign
      ? solveTwoBoneIK(
          leftShoulder,
          leftHandPlan.target,
          effUpperArmLen,
          effForearmLen,
          leftHandPlan.customBendSign,
        )
      : solveTwoBoneIKWithPole(
          leftShoulder,
          leftHandPlan.target,
          effUpperArmLen,
          effForearmLen,
          leftHandPlan.pole,
        );
    const rightArmIK = rightHandPlan.customBendSign
      ? solveTwoBoneIK(
          rightShoulder,
          rightHandPlan.target,
          effUpperArmLen,
          effForearmLen,
          rightHandPlan.customBendSign,
        )
      : solveTwoBoneIKWithPole(
          rightShoulder,
          rightHandPlan.target,
          effUpperArmLen,
          effForearmLen,
          rightHandPlan.pole,
        );

    // Flowing 7-node Verlet scarf stays fluid & alive (classic 3D brawler polish!)
    this.updateScarf(head, m.headRadius, S, activeFacing, simDt, musicalTime.beatFloat);

    // Update smooth-mode limb smear trails (still used in Smooth mode or lightly in Brawler)
    const limbTips: Record<Exclude<LimbId, 'bothArms' | 'bothLegs'>, Vec2> = {
      leftLeg: leftLegIK.end,
      rightLeg: rightLegIK.end,
      leftArm: leftArmIK.end,
      rightArm: rightArmIK.end,
    };

    for (const limb of limbList) {
      const trail = this.smearTrails[limb];
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].alpha -= simDt * (isBrawler ? 16 : 9.5);
        if (trail[i].alpha <= 0.02) {
          trail.splice(i, 1);
        }
      }
      const st = activeStrikes.find((s) => s.limb === limb);
      if (!isBrawler && st && (st.phase === 'snap' || st.phase === 'impact') && st.intensity > 0.32) {
        trail.push({
          pos: { ...limbTips[limb] },
          alpha: 0.92,
          band: st.band,
        });
        if (trail.length > 7) trail.shift();
      }
    }

    // Save snapshot for next combo pose-swap ghost
    this.lastSkeletonSnapshot = {
      pelvis: { ...pelvis },
      chest: { ...chest },
      neck: { ...neck },
      head: { ...head },
      headRadius: m.headRadius,
      leftShoulder: { ...leftShoulder },
      rightShoulder: { ...rightShoulder },
      leftElbow: { ...leftArmIK.mid },
      rightElbow: { ...rightArmIK.mid },
      leftHand: { ...leftArmIK.end },
      rightHand: { ...rightArmIK.end },
      leftHip: { ...leftHip },
      rightHip: { ...rightHip },
      leftKnee: { ...leftLegIK.mid },
      rightKnee: { ...rightLegIK.mid },
      leftFoot: { ...leftLegIK.end },
      rightFoot: { ...rightLegIK.end },
    };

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
      leftFootDir: (-leftFootPlan.bendSign) as 1 | -1,
      rightFootDir: (-rightFootPlan.bendSign) as 1 | -1,
      facing: activeFacing,
      torsoAngle: this.smoothTorsoAngle,
      groundY: m.groundY,
      inHitstop,
      hitstopBand,
      activeStrikes,
      scarfNodes: this.scarfNodes.map((n) => ({ ...n })),
      smearArcs,
      poseGhosts: this.poseGhosts,
      smearTrails: this.smearTrails,
    };
  }

  /**
   * ArcSys / Fighting-Game Brawler Timeline (`--·====-·====-`):
   * - Spends the vast majority of the move's lifetime locked in the HITSTOP silhouette (`====`).
   * - Dynamically compensates for combo density (`gapToPrev` / `gapToNext` tied to `beatSec`):
   *   * Tight combo: 0 chamber, 1-frame smear bridge -> instant cut to next hitstop (`====·====`).
   *   * Medium combo: holds previous hitstop across ~82% of gap -> crisp 1-step transition -> hitstop.
   *   * Isolated hit: stepped anticipation keyframe -> 1-frame smear -> heavy hitstop -> crisp recovery.
   */
  private computeBrawlerEnvelope(
    dtFromHit: number,
    src: StrikeSource,
    anticipationSec: number,
    beatSec: number,
    tuning: TuningConfig,
    freezeToVanish = false,
    customDef?: StrikePoseDefinition,
  ): BrawlerEnvelope | null {
    const fillRatio = clamp(tuning.hitstopFillPct / 100, 0.45, 0.94);
    const fillScale = fillRatio / 0.8;
    const windupMult = customDef ? clamp(customDef.windupHoldScale, 0.35, 2.5) : 1.0;
    const hitstopMult = customDef ? clamp(customDef.hitstopHoldScale, 0.35, 2.5) : 1.0;

    const gapToPrev = src.prevLimbTime !== null ? src.time - src.prevLimbTime : 9.9;
    const gapToNext = src.nextLimbTime !== null ? src.nextLimbTime - src.time : 9.9;
    const nextCloneGap =
      freezeToVanish && src.nextChordTime !== null
        ? Math.min(gapToNext, src.nextChordTime - src.time)
        : gapToNext;
    const isComboIn = gapToPrev <= Math.max(0.38, beatSec * 0.65);
    const isComboOut = nextCloneGap <= Math.max(0.45, beatSec * 0.78);

    // Double-kick special rhythm ("hit -> up (gather strength) -> hitstop"):
    // Kick 1 (risingKick) hits crisply then releases into Kick 2's (axeDropKick) elevated UP hold
    // so the leg visibly stays above to gather power before slamming down into hitstop!
    const doubleKickMaxGap = Math.max(0.58, beatSec * 0.95);
    const isDoubleKickSetup =
      src.strikeStyle === 'risingKick' &&
      src.nextLimbStyle === 'axeDropKick' &&
      gapToNext <= doubleKickMaxGap;
    const isAxeDropCombo =
      src.strikeStyle === 'axeDropKick' && gapToPrev <= doubleKickMaxGap;

    // 1. Pre-hit startup budget (gap-aware!)
    let chamberDur = 0;
    let smearDur = tuning.comboSmearFrames ? 0.02 : 0.008;

    if (isAxeDropCombo) {
      // Hold the leg HIGH UP above the flank across ~64% of the gap to gather strength before dropping!
      smearDur = tuning.comboSmearFrames ? 0.022 : 0.008;
      chamberDur = clamp((gapToPrev * 0.64 - smearDur) * windupMult, 0.04, 0.32);
    } else if (gapToPrev <= 0.165) {
      // Lightning flurry / 1/16th combo: NO chamber — pure flash-swap between hitstops!
      chamberDur = 0;
      smearDur = tuning.comboSmearFrames ? 0.017 : 0;
    } else if (isComboIn) {
      // Medium combo (e.g. 1/8th notes): tiny crisp wind-up only at the very tail of the gap
      const budget = Math.min(0.08, gapToPrev * (1 - fillRatio) * 0.9 * windupMult);
      smearDur = tuning.comboSmearFrames ? Math.min(0.02, budget * 0.55) : 0.008;
      chamberDur = Math.max(0, budget - smearDur);
    } else {
      // Fresh strike out of idle: bold stepped anticipation pose
      const hatAntic = freezeToVanish
        ? Math.max(0.075, Math.min(anticipationSec * 0.82, 0.15))
        : Math.min(anticipationSec, 0.062);
      const baseAntic =
        (src.band === 'hat'
          ? hatAntic
          : src.strikeStyle === 'axeDropKick'
            ? Math.max(anticipationSec * 1.25, 0.12)
            : anticipationSec) * windupMult;
      smearDur = tuning.comboSmearFrames ? 0.022 : 0.008;
      chamberDur = Math.max(0.022, baseAntic - smearDur);
    }

    const totalPre = chamberDur + smearDur;

    // 2. Post-hit HITSTOP duration (`====`) tied to musical beat & band role
    let baseHitstop: number;
    if (src.band === 'tom') {
      baseHitstop = clamp(beatSec * 0.52 * fillScale * hitstopMult, 0.14, 0.62);
    } else if (src.band === 'snare') {
      const syncBoost = src.isSyncopated ? 1.12 : 1.0;
      baseHitstop = clamp(beatSec * 0.45 * fillScale * syncBoost * hitstopMult, 0.12, 0.56);
    } else if (src.band === 'kick') {
      baseHitstop = clamp(beatSec * 0.43 * fillScale * hitstopMult, 0.11, 0.54);
    } else {
      baseHitstop = clamp(beatSec * 0.27 * fillScale * hitstopMult, 0.075, 0.34);
    }

    // Combo compensation: fill the beat interval up to the next hit's smear/chamber!
    let hitstopDur = baseHitstop;
    let recoverDur = src.band === 'hat' ? 0.075 : 0.105;
    if (isDoubleKickSetup) {
      // Crisp hit on Kick 1 (36% of gap), then immediately hand off to Kick 2's elevated UP gather-strength pose!
      hitstopDur = clamp(gapToNext * 0.36 * hitstopMult, 0.04, 0.19);
      recoverDur = 0.02;
    } else if (isComboOut) {
      const nextPreReserve =
        nextCloneGap <= 0.165 ? 0.017 : Math.min(0.048, nextCloneGap * (1 - fillRatio) * 0.9);
      hitstopDur = Math.max(0.055, nextCloneGap - nextPreReserve);
      recoverDur = 0.03; // Near-instant handoff directly into next combo pose!
    } else if (freezeToVanish) {
      // Single-hit shadow clones stay frozen in impact hitstop while fading away,
      // but never overlap an approaching clone hit's rest/wind-up window.
      const maxBeforeNext =
        src.nextChordTime !== null
          ? Math.max(0.06, nextCloneGap - Math.max(anticipationSec * windupMult, 0.14))
          : 9.9;
      hitstopDur = Math.min(Math.max(baseHitstop + 0.42, 0.74), maxBeforeNext);
      recoverDur = 0;
    }

    const totalPost = hitstopDur + recoverDur;

    if (dtFromHit < -totalPre || dtFromHit > totalPost) {
      return null;
    }

    // Phase A: Stepped Anticipation / Chamber pose (locked crisp keyframe — NO soft sliding!)
    if (dtFromHit < -smearDur) {
      return {
        phase: 'chamber',
        chamberT: 1.0, // Stepped directly to coiled chamber silhouette!
        strikeT: 0,
        hitstopProgress: 0,
        smearAlpha: 0,
        bodySnapWeight: 1.0,
        isCombo: isComboIn,
        priority: src.strikeStyle === 'axeDropKick' ? 0.78 : 0.45,
      };
    }

    // Phase B: 1-Frame Smear / Overshoot Bridge right before exact beat contact (`·`)
    if (dtFromHit < 0) {
      const u = smearDur > 0.001 ? clamp((dtFromHit + smearDur) / smearDur, 0, 1) : 1;
      return {
        phase: 'smear',
        chamberT: 0,
        strikeT: 0.78 + u * 0.22, // Jumped almost straight to ring with sweeping crescent smear!
        hitstopProgress: 0,
        smearAlpha: 1.0,
        bodySnapWeight: 1.0,
        isCombo: isComboIn,
        priority: 0.96, // Preempts previous hit's hitstop right at the 1-frame snap!
      };
    }

    // Phase C: HEAVY HITSTOP LOCK (`====`) — fighter encounters mass at exact t === 0!
    if (dtFromHit <= hitstopDur) {
      const hp = clamp(dtFromHit / Math.max(0.02, hitstopDur), 0, 1);
      // Keep the bold smear crescent visible for the opening ~42ms of impact for anime/brawler punch!
      const smearTail = dtFromHit < 0.044 ? Math.pow(1 - dtFromHit / 0.044, 1.3) * 0.9 : 0;
      return {
        phase: 'hitstop',
        chamberT: 0,
        strikeT: 1.0, // LOCKED at full extension!
        hitstopProgress: hp,
        smearAlpha: smearTail,
        bodySnapWeight: 1.0,
        isCombo: isComboIn || isComboOut,
        priority: 1.0 - hp * 0.06, // Newest hitstop always wins; stays above next chamber!
      };
    }

    // Phase D: Snappy Recovery back to smooth 60fps martial guard (only when combo ends)
    const recU = clamp((dtFromHit - hitstopDur) / Math.max(0.025, recoverDur), 0, 1);
    const remaining = 1 - easeOutQuart(recU);
    return {
      phase: 'recover',
      chamberT: 0,
      strikeT: remaining,
      hitstopProgress: 1,
      smearAlpha: 0,
      bodySnapWeight: remaining * 0.65,
      isCombo: false,
      priority: 0.2 * remaining,
    };
  }

  /**
   * Legacy smooth 60fps spring/ease envelope (kept selectable in Tuning Drawer for A/B comparison).
   */
  private computeSmoothEnvelope(
    dtFromHit: number,
    src: StrikeSource,
    anticipationSec: number,
  ): BrawlerEnvelope | null {
    const limbAntic = src.band === 'hat' ? Math.min(anticipationSec, 0.068) : anticipationSec;
    const recoverDur = src.band === 'hat' ? 0.13 : src.band === 'snare' ? 0.19 : 0.25;
    if (dtFromHit < -limbAntic || dtFromHit > recoverDur) return null;

    const snapWindow = src.band === 'hat' ? 0.026 : 0.036;
    const impactHold = src.band === 'hat' ? 0.028 : 0.045;

    if (dtFromHit < -snapWindow) {
      const chamberDur = Math.max(0.015, limbAntic - snapWindow);
      const u = clamp((dtFromHit + limbAntic) / chamberDur, 0, 1);
      return {
        phase: 'chamber',
        chamberT: easeInOutCubic(u),
        strikeT: 0,
        hitstopProgress: 0,
        smearAlpha: 0,
        bodySnapWeight: 0,
        isCombo: false,
        priority: 0.55 * (1 - Math.abs(dtFromHit) / limbAntic),
      };
    }
    if (dtFromHit < 0) {
      const u = clamp((dtFromHit + snapWindow) / snapWindow, 0, 1);
      return {
        phase: 'snap',
        chamberT: 1 - u,
        strikeT: easeOutQuart(u),
        hitstopProgress: 0,
        smearAlpha: 0,
        bodySnapWeight: 0,
        isCombo: false,
        priority: 0.9,
      };
    }
    if (dtFromHit <= impactHold) {
      return {
        phase: 'impact',
        chamberT: 0,
        strikeT: 1,
        hitstopProgress: dtFromHit / impactHold,
        smearAlpha: 0,
        bodySnapWeight: 0,
        isCombo: false,
        priority: 1.0,
      };
    }
    const recU = clamp((dtFromHit - impactHold) / Math.max(0.05, recoverDur - impactHold), 0, 1);
    const rem = 1 - easeOutCubic(recU);
    return {
      phase: 'recover',
      chamberT: 0,
      strikeT: rem,
      hitstopProgress: 1,
      smearAlpha: 0,
      bodySnapWeight: 0,
      isCombo: false,
      priority: rem * 0.75,
    };
  }

  /**
   * Authored Martial Arts Pose Library:
   * Maps each StrikeStyle to a bold, instantly readable fighting-game body silhouette.
   */
  private getMartialPoseProfile(
    limb: Exclude<LimbId, 'bothArms' | 'bothLegs'>,
    source: StrikeSource,
    env: BrawlerEnvelope,
    S: number,
  ): PoseProfile {
    const dirX = Math.cos(source.angleRad);
    const d = dirX < 0 ? -1 : 1;
    const s = env.strikeT;
    const c = env.chamberT;

    switch (source.strikeStyle) {
      // === KICK FORMS ===
      case 'risingKick':
        return {
          hipShiftX: d * (0.11 * s - 0.05 * c) * S,
          hipShiftY: (-0.06 * s + 0.06 * c) * S,
          torsoAngle: -d * (0.44 * s + 0.14 * c),
          twist: d * 0.52 * s,
          headTrackX: d * 0.12 * S * s,
          smearCurveSign: -d as 1 | -1, // Sweeps UPWARD from low!
        };

      case 'axeDropKick':
        // Double-kick follow-up: rises tall & leans back while leg gathers strength UP high,
        // then chops DOWNWARD with torso leaning forward into the heavy hitstop!
        return {
          hipShiftX: d * (0.19 * s + 0.03 * c) * S,
          hipShiftY: (0.10 * s - 0.11 * c) * S,
          torsoAngle: d * (0.20 * s - 0.32 * c),
          twist: d * 0.35 * s,
          headTrackX: d * 0.15 * S * s,
          smearCurveSign: d as 1 | -1, // Sweeps DOWNWARD from high!
        };

      case 'roundhouseKick':
        return {
          hipShiftX: d * (0.16 * s - 0.05 * c) * S,
          hipShiftY: (-0.03 * s + 0.04 * c) * S,
          torsoAngle: -d * (0.39 * s + 0.12 * c),
          twist: d * (0.85 * s - 0.45 * c),
          headTrackX: d * 0.14 * S * s,
          smearCurveSign: -d as 1 | -1,
        };

      case 'lowSweepKick':
        // Deep crouching martial sweep!
        return {
          hipShiftX: d * (0.12 * s) * S,
          hipShiftY: (0.19 * s + 0.12 * c) * S,
          torsoAngle: -d * (0.32 * s + 0.1 * c),
          twist: d * 0.62 * s,
          headTrackX: d * 0.11 * S * s,
        };

      case 'backKick':
        // Dramatic rear thrust kick — torso twisted AWAY looking over shoulder!
        return {
          hipShiftX: d * (0.15 * s - 0.06 * c) * S,
          hipShiftY: (0.05 * s + 0.04 * c) * S,
          torsoAngle: -d * (0.50 * s + 0.18 * c),
          twist: -d * (0.95 * s),
          headTrackX: d * 0.14 * S * s,
        };

      case 'sideKick':
        return {
          hipShiftX: d * (0.16 * s - 0.04 * c) * S,
          hipShiftY: (-0.03 * s + 0.05 * c) * S,
          torsoAngle: -d * (0.45 * s + 0.14 * c),
          twist: d * 0.55 * s,
          headTrackX: d * 0.13 * S * s,
        };

      case 'flyingKick':
        // Iconic Xiao Xiao horizontal airborne flying side kick!
        return {
          hipShiftX: d * (0.21 * s - 0.08 * c) * S,
          hipShiftY: (-0.21 * s + 0.05 * c) * S,
          torsoAngle: -d * (0.66 * s + 0.14 * c),
          twist: d * 0.72 * s,
          headTrackX: d * 0.16 * S * s,
          smearCurveSign: -d as 1 | -1,
        };

      case 'spinningKick':
        // High-momentum spinning hook/wheel kick with full torso whip!
        return {
          hipShiftX: d * (0.14 * s - 0.06 * c) * S,
          hipShiftY: (-0.08 * s + 0.06 * c) * S,
          torsoAngle: -d * (0.50 * s + 0.16 * c),
          twist: d * (1.06 * s - 0.95 * c),
          headTrackX: d * 0.14 * S * s,
          smearCurveSign: -d as 1 | -1,
        };

      case 'scissorsKick':
        // Vaulted airborne open-split scissors kick (front leg hits ring, rear leg splits high behind)!
        return {
          hipShiftX: d * (0.12 * s) * S,
          hipShiftY: (-0.23 * s + 0.10 * c) * S,
          torsoAngle: -d * (0.36 * s + 0.10 * c),
          twist: d * 0.65 * s,
          headTrackX: d * 0.10 * S * s,
        };

      // === SNARE & CLONE MOMENTUM FORMS ===
      case 'straightCross':
        return {
          hipShiftX: d * (0.24 * s - 0.08 * c) * S,
          hipShiftY: (0.04 * s + 0.05 * c) * S,
          torsoAngle: d * (0.30 * s - 0.14 * c),
          twist: d * (0.98 * s - 0.65 * c),
          headTrackX: d * 0.11 * S * s,
          hikiteTuck: s > 0.45,
        };

      case 'spinningBackfist':
        return {
          hipShiftX: d * (0.21 * s - 0.09 * c) * S,
          hipShiftY: (-0.03 * s + 0.05 * c) * S,
          torsoAngle: d * (0.24 * s - 0.22 * c),
          twist: -d * (0.92 * s - 0.7 * c),
          headTrackX: d * 0.12 * S * s,
          elbowPoleBias: 'high',
          hikiteTuck: s > 0.45,
        };

      case 'hookPunch':
        return {
          hipShiftX: d * (0.22 * s - 0.07 * c) * S,
          hipShiftY: (0.06 * s + 0.05 * c) * S,
          torsoAngle: d * (0.28 * s - 0.15 * c),
          twist: d * (1.0 * s - 0.6 * c),
          headTrackX: d * 0.1 * S * s,
          elbowPoleBias: 'hook',
          hikiteTuck: s > 0.45,
        };

      case 'palmThrust':
        return {
          hipShiftX: d * (0.21 * s - 0.06 * c) * S,
          hipShiftY: (0.11 * s + 0.08 * c) * S,
          torsoAngle: d * (0.20 * s - 0.08 * c),
          twist: d * (0.72 * s - 0.4 * c),
          headTrackX: d * 0.09 * S * s,
          hikiteTuck: s > 0.45,
        };

      case 'supermanPunch':
        return {
          hipShiftX: d * (0.28 * s - 0.10 * c) * S,
          hipShiftY: (-0.17 * s + 0.07 * c) * S,
          torsoAngle: d * (0.58 * s - 0.18 * c),
          twist: d * (0.95 * s - 0.5 * c),
          headTrackX: d * 0.14 * S * s,
        };

      case 'dragonLunge':
        return {
          hipShiftX: d * (0.30 * s - 0.08 * c) * S,
          hipShiftY: (0.21 * s + 0.09 * c) * S,
          torsoAngle: d * (0.48 * s - 0.15 * c),
          twist: d * (1.04 * s - 0.65 * c),
          headTrackX: d * 0.14 * S * s,
          hikiteTuck: s > 0.35,
        };

      case 'doublePalm':
        return {
          hipShiftX: d * (0.25 * s - 0.10 * c) * S,
          hipShiftY: (0.14 * s + 0.09 * c) * S,
          torsoAngle: d * (0.36 * s - 0.18 * c),
          twist: d * 0.28 * s,
          headTrackX: d * 0.11 * S * s,
        };

      case 'overheadSnap':
        return {
          hipShiftX: d * (0.22 * s - 0.04 * c) * S,
          hipShiftY: (0.12 * s - 0.17 * c) * S,
          torsoAngle: d * (0.44 * s - 0.24 * c),
          twist: d * (0.88 * s - 0.55 * c),
          headTrackX: d * 0.12 * S * s,
          elbowPoleBias: 'high',
          hikiteTuck: s > 0.45,
        };

      case 'leadJab':
        return {
          hipShiftX: d * (0.20 * s - 0.04 * c) * S,
          hipShiftY: (0.01 * s + 0.03 * c) * S,
          torsoAngle: d * (0.22 * s - 0.08 * c),
          twist: d * (0.65 * s - 0.35 * c),
          headTrackX: d * 0.08 * S * s,
        };

      // === TOM FORMS (cinematic crown / fills) ===
      case 'shoryukenUppercut': {
        const armSide = limb === 'rightArm' ? 1 : -1;
        return {
          hipShiftX: armSide * 0.06 * S * s,
          hipShiftY: (0.16 * c - 0.19 * s) * S, // Deep coil -> airborne dragon punch!
          torsoAngle: -armSide * 0.18 * s,
          twist: armSide * (0.85 * s - 0.55 * c),
          headTrackX: armSide * 0.06 * S * s,
          kneeLift: s, // Iconic Shoryuken lifted knee!
        };
      }

      case 'skySlam':
        return {
          hipShiftX: 0,
          hipShiftY: (0.14 * c - 0.14 * s) * S,
          torsoAngle: 0,
          twist: 0,
          headTrackX: 0,
        };

      case 'risingSkyKick': {
        const legSide = limb === 'rightLeg' ? 1 : -1;
        return {
          hipShiftX: -legSide * 0.08 * S * s,
          hipShiftY: (0.12 * c - 0.14 * s) * S,
          torsoAngle: -legSide * 0.38 * s,
          twist: legSide * 0.5 * s,
          headTrackX: 0,
        };
      }

      case 'hammerFist': {
        const armSide = limb === 'rightArm' ? 1 : -1;
        return {
          hipShiftX: armSide * 0.08 * S * s,
          hipShiftY: (0.09 * c - 0.15 * s) * S,
          torsoAngle: armSide * (0.2 * s - 0.16 * c),
          twist: armSide * (0.78 * s - 0.6 * c),
          headTrackX: armSide * 0.06 * S * s,
          elbowPoleBias: 'high',
        };
      }

      // === HI-HAT FORMS (crisp fast upper diagonals with lean for shorter arms) ===
      case 'knifeHand':
        return {
          hipShiftX: d * 0.15 * s * S,
          hipShiftY: -0.05 * s * S,
          torsoAngle: d * 0.17 * s,
          twist: d * 0.52 * s,
          headTrackX: d * 0.06 * S * s,
          elbowPoleBias: 'high',
        };

      case 'elbowSlash':
        return {
          hipShiftX: d * 0.15 * s * S,
          hipShiftY: -0.03 * s * S,
          torsoAngle: d * 0.18 * s,
          twist: d * 0.68 * s,
          headTrackX: d * 0.06 * S * s,
          elbowPoleBias: 'hook',
        };

      case 'diagJab':
        return {
          hipShiftX: d * 0.14 * s * S,
          hipShiftY: -0.045 * s * S,
          torsoAngle: d * 0.16 * s,
          twist: d * 0.44 * s,
          headTrackX: d * 0.05 * S * s,
        };

      case 'diagParry':
      default:
        return {
          hipShiftX: d * 0.13 * s * S,
          hipShiftY: -0.05 * s * S,
          torsoAngle: d * 0.14 * s,
          twist: d * 0.36 * s,
          headTrackX: d * 0.05 * S * s,
        };
    }
  }

  private computeSmearOrigin(
    cx: number,
    cy: number,
    S: number,
    chamberPos: Vec2,
    hitPos: Vec2,
    source: StrikeSource,
    _profile: PoseProfile | undefined,
    isLeg: boolean,
  ): Vec2 {
    const dirX = Math.cos(source.angleRad) < 0 ? -1 : 1;

    // For bold arcing martial strikes, synthesize a dramatic sweeping arc start on the ring perimeter
    if (source.strikeStyle === 'axeDropKick') {
      // Sweeps straight DOWNWARD from high flank into the kick impact!
      return {
        x: cx + Math.cos(source.angleRad - dirX * 0.85) * S * 0.96,
        y: cy + Math.sin(source.angleRad - dirX * 0.85) * S * 0.96,
      };
    }
    if (source.strikeStyle === 'risingKick' || source.strikeStyle === 'roundhouseKick') {
      // Sweeps UPWARD from low flank into the high/mid kick impact!
      return {
        x: cx + Math.cos(source.angleRad + dirX * 0.78) * S * 0.94,
        y: cy + Math.sin(source.angleRad + dirX * 0.78) * S * 0.94,
      };
    }
    if (source.strikeStyle === 'spinningBackfist' || source.strikeStyle === 'hookPunch') {
      return {
        x: cx + Math.cos(source.angleRad - dirX * 0.72) * S * 0.86,
        y: cy + Math.sin(source.angleRad - dirX * 0.72) * S * 0.86,
      };
    }
    if (source.strikeStyle === 'shoryukenUppercut' || source.strikeStyle === 'risingSkyKick') {
      return {
        x: hitPos.x - dirX * 0.28 * S,
        y: cy + 0.25 * S,
      };
    }
    if (source.strikeStyle === 'flyingKick' || source.strikeStyle === 'scissorsKick') {
      return {
        x: cx - dirX * 0.24 * S,
        y: cy + 0.18 * S,
      };
    }
    if (source.strikeStyle === 'spinningKick') {
      return {
        x: cx + Math.cos(source.angleRad + dirX * 1.15) * S * 0.92,
        y: cy + Math.sin(source.angleRad + dirX * 1.15) * S * 0.92,
      };
    }
    if (source.strikeStyle === 'hammerFist' || source.strikeStyle === 'overheadSnap') {
      return {
        x: cx + Math.cos(source.angleRad - dirX * 0.78) * S * 0.94,
        y: cy + Math.sin(source.angleRad - dirX * 0.78) * S * 0.94,
      };
    }
    if (source.strikeStyle === 'supermanPunch') {
      return {
        x: cx - dirX * 0.26 * S,
        y: cy - 0.14 * S,
      };
    }
    // If chaining quickly from a different limb angle, bridge visually from the previous angle!
    if (
      source.prevLimbAngleRad !== null &&
      source.prevLimbTime !== null &&
      source.time - source.prevLimbTime <= 0.32 &&
      Math.abs(source.prevLimbAngleRad - source.angleRad) > 0.14
    ) {
      return {
        x: cx + Math.cos(source.prevLimbAngleRad) * S * 0.92,
        y: cy + Math.sin(source.prevLimbAngleRad) * S * 0.92,
      };
    }
    // Straight thrusts (sideKick, straightCross, palmThrust, jabs): pull back sharply along vector
    return isLeg
      ? lerpVec2(chamberPos, hitPos, 0.2)
      : lerpVec2(chamberPos, hitPos, 0.18);
  }

  private computeSmearControl(
    pivot: Vec2,
    from: Vec2,
    to: Vec2,
    style: StrikeStyle,
    dir: number,
    S: number,
  ): Vec2 {
    const midX = (from.x + to.x) * 0.5;
    const midY = (from.y + to.y) * 0.5;

    // Push curve control outward from pivot so sweeping kicks/backfists form true curved fighting-game crescents!
    const outX = midX - pivot.x;
    const outY = midY - pivot.y;
    const len = Math.hypot(outX, outY) || 1;

    const isArcStrike =
      style === 'axeDropKick' ||
      style === 'risingKick' ||
      style === 'roundhouseKick' ||
      style === 'flyingKick' ||
      style === 'spinningKick' ||
      style === 'scissorsKick' ||
      style === 'spinningBackfist' ||
      style === 'hookPunch' ||
      style === 'hammerFist' ||
      style === 'overheadSnap' ||
      style === 'knifeHand';

    if (isArcStrike) {
      const bulge =
        style === 'axeDropKick' ||
        style === 'roundhouseKick' ||
        style === 'overheadSnap' ||
        style === 'spinningKick'
          ? 0.36 * S
          : style === 'flyingKick' || style === 'scissorsKick'
            ? 0.26 * S
            : 0.24 * S;
      return {
        x: midX + (outX / len) * bulge,
        y: midY + (outY / len) * bulge,
      };
    }

    // Slight energetic bow on straight punches/thrusts
    return {
      x: midX + dir * 0.05 * S,
      y: midY - 0.07 * S,
    };
  }

  private updateScarf(
    head: Vec2,
    headRadius: number,
    S: number,
    facing: number,
    simDt: number,
    beatFloat: number,
  ) {
    const anchor: Vec2 = {
      x: head.x - facing * headRadius * 0.85,
      y: head.y + headRadius * 0.15,
    };
    const segLen = 0.088 * S;
    const dtSq = simDt * simDt;

    this.scarfNodes[0].x = anchor.x;
    this.scarfNodes[0].y = anchor.y;
    this.scarfPrev[0].x = anchor.x;
    this.scarfPrev[0].y = anchor.y;

    const windX = -facing * S * 1.4 + Math.sin(beatFloat * Math.PI * 1.5) * S * 0.45;
    const gravityY = S * 1.65;
    const damping = Math.pow(0.91, clamp(simDt * 60, 0.25, 2));

    for (let i = 1; i < SCARF_COUNT; i++) {
      const cur = this.scarfNodes[i];
      const prev = this.scarfPrev[i];
      const vx = (cur.x - prev.x) * damping;
      const vy = (cur.y - prev.y) * damping;
      prev.x = cur.x;
      prev.y = cur.y;

      const flutter = Math.cos(beatFloat * Math.PI * 2 + i * 0.8) * S * 0.55;
      cur.x += vx + windX * dtSq;
      cur.y += vy + (gravityY + flutter) * dtSq;
    }

    for (let iter = 0; iter < 4; iter++) {
      this.scarfNodes[0].x = anchor.x;
      this.scarfNodes[0].y = anchor.y;
      for (let i = 1; i < SCARF_COUNT; i++) {
        const a = this.scarfNodes[i - 1];
        const b = this.scarfNodes[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        const diff = (d - segLen) / d;
        if (i === 1) {
          b.x -= dx * diff;
          b.y -= dy * diff;
        } else {
          a.x += dx * diff * 0.35;
          a.y += dy * diff * 0.35;
          b.x -= dx * diff * 0.65;
          b.y -= dy * diff * 0.65;
        }
      }
    }
  }
}

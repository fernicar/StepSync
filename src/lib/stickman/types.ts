export type NormalizedBand = 'kick' | 'snare' | 'hat' | 'tom';

export type BandColor = 'amber' | 'emerald' | 'sky' | 'pink' | 'violet';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type PlayMode = 'demo' | 'sync' | 'input';

export type StageViewMode = 'centered' | 'sidescroll' | 'crossing';

export type TomTrajectoryMode = 'top' | 'side';

export type BarParity = 'A' | 'B';

export type LimbId =
  | 'leftLeg'
  | 'rightLeg'
  | 'leftArm'
  | 'rightArm'
  | 'bothArms'
  | 'bothLegs';

export type FighterRole = 'white' | 'paleBlue' | 'deepBlue';

export type AnimationStyle = 'brawler' | 'smooth';

export type BuiltinStrikeStyle =
  // Kick martial forms
  | 'risingKick'
  | 'axeDropKick'
  | 'sideKick'
  | 'roundhouseKick'
  | 'lowSweepKick'
  | 'backKick'
  | 'flyingKick'
  | 'spinningKick'
  | 'scissorsKick'
  // Snare & shadow-clone momentum martial forms
  | 'straightCross'
  | 'leadJab'
  | 'spinningBackfist'
  | 'hookPunch'
  | 'palmThrust'
  | 'supermanPunch'
  | 'dragonLunge'
  | 'doublePalm'
  | 'overheadSnap'
  // Hi-Hat martial forms (crisp fast upper-diagonal forms)
  | 'knifeHand'
  | 'diagParry'
  | 'diagJab'
  | 'elbowSlash'
  // Tom martial forms (cinematic crown / fill forms)
  | 'shoryukenUppercut'
  | 'skySlam'
  | 'risingSkyKick'
  | 'hammerFist';

export type StrikeStyle = BuiltinStrikeStyle | (string & {});

export type Judgment = 'Marvelous' | 'Perfect' | 'Great' | 'Good' | 'Boo' | 'Miss';

export interface DrumEvent {
  time: number;
  beat?: number;
  band: string;
  color?: BandColor;
  badge?: string;
  energy: number;
  lane: 0 | 1 | 2 | 3;
  source: 'drum' | 'user';
}

export interface Section {
  id: string;
  beat: number;
  label: string;
  density: 'Sparse' | 'Medium' | 'Dense';
  preset?: string;
}

export interface DifficultyCell {
  subdivision: 0 | 1 | 2 | 4 | 8 | 16 | 'all';
  maxChords: 1 | 2 | 3 | null;
}

export interface LaneRule {
  id: string;
  name: string;
  enabled: boolean;
  lane: 0 | 1 | 2 | 3;
  altLane?: 0 | 1 | 2 | 3 | null;
  color: string;
  badge: string;
}

export interface ManualAddition {
  id?: string;
  time: number;
  beat?: number;
  band: string;
  lane?: 0 | 1 | 2 | 3;
  color?: BandColor;
  badge?: string;
  energy?: number;
}

export interface ManualSuppression {
  time?: number;
  beat?: number;
  band?: string;
  lane?: number;
}

export interface StepSyncProject {
  version: 1;
  exportedAt: string;
  audioMeta: { fileName: string; sampleRate: number; duration: number } | null;
  sync: {
    bpm: number;
    offset: number;
    metronomeActive: boolean;
    volume: number;
  };
  sections: Section[];
  difficultyMatrix: Record<
    'Sparse' | 'Medium' | 'Dense',
    Record<Difficulty, DifficultyCell>
  >;
  laneRules: LaneRule[];
  simulatorDifficulty: Difficulty;
  simSoundMode?: PlayMode;
  simSoundEnabled: {
    kick: boolean;
    snare: boolean;
    hat: boolean;
    tom?: boolean;
  };
  simVolume: number;
  manualEdits: {
    suppressions: ManualSuppression[];
    additions: ManualAddition[];
  };
  drumEvents?: DrumEvent[];
}

export interface MappedCue {
  id: string;
  index: number;
  time: number;
  beat: number;
  barIndex: number;
  barParity: BarParity;
  band: NormalizedBand;
  rawBand: string;
  color: BandColor;
  badge: string;
  energy: number;
  lane: 0 | 1 | 2 | 3;
  source: 'drum' | 'user';
  angleRad: number;
  side: 'left' | 'right' | 'top';
  chordId: number;
  chordSize: number;
  chordBands: NormalizedBand[];
  assignedLimb: LimbId;
  strikeStyle: StrikeStyle;
  isSyncopated: boolean;
  comboIndex: number;
  prevChordTime: number | null;
  nextChordTime: number | null;
  prevLimbTime: number | null;
  nextLimbTime: number | null;
  nextLimbStyle: StrikeStyle | null;
  prevLimbAngleRad: number | null;
  crossingBarProgress?: number;
  fighterRole?: FighterRole;
  isKiExplosion?: boolean;
}

export type ExtremityStyle = 'flush' | 'ball' | 'stick';

export type StickmanLayerId =
  | 'frontUpperArm'
  | 'frontForearm'
  | 'frontHand'
  | 'frontThigh'
  | 'frontShin'
  | 'frontFoot'
  | 'head'
  | 'body'
  | 'neck'
  | 'backThigh'
  | 'backShin'
  | 'backFoot'
  | 'backForearm'
  | 'backUpperArm'
  | 'backHand';

export const DEFAULT_LAYER_ORDER: StickmanLayerId[] = [
  'backForearm',
  'backHand',
  'backUpperArm',
  'backShin',
  'backFoot',
  'backThigh',
  'head',
  'body',
  'neck',
  'frontShin',
  'frontFoot',
  'frontThigh',
  'frontUpperArm',
  'frontHand',
  'frontForearm',
];

export interface TuningConfig {
  animationStyle: AnimationStyle;
  hitstopFillPct: number; // 45 - 94% of beat/combo gap spent locked in hitstop
  hitstopVibe: number; // 0 - 2.0 tactile micro-vibration during hitstop
  comboSmearFrames: boolean; // 1-frame fighting-game smear crescent + pose afterimage
  // Stickman Body / Xiao Xiao sliders
  jointSpreadPct: number; // 0% = centered on spine (Xiao Xiao), 100% = anatomical shoulders/hips
  limbTaperPct: number; // 0% = constant uniform stick width, 100% = tapered limbs & torso
  stickThickness: number; // 3.0 - 9.0 base stick radius in reference units
  extremityStyle: ExtremityStyle; // 'flush' | 'ball' | 'stick' (mini-stick hands & feet)
  extremityOffset: number; // 0 - 12px little offset for hand/foot ball or mini-stick
  layerOrder: StickmanLayerId[]; // Top (frontmost) -> Bottom (backmost), relative to facing
  approachLeadTime: number; // 0.45 - 1.2s
  cueRevealPct: number; // 10 - 100% of stage runway revealed
  circleRadius: number; // 100 - 220px
  anticipationMs: number; // 40 - 180ms
  hatAngleDeg: number; // 15 - 55 deg above horizontal
  barSwapEnabled: boolean;
  flipStartingSides: boolean;
  tomMode: TomTrajectoryMode;
  showKeyHints: boolean;
  showDebugIK: boolean;
}

export const XIAO_XIAO_BODY_PRESET: Pick<
  TuningConfig,
  'jointSpreadPct' | 'limbTaperPct' | 'stickThickness' | 'extremityStyle' | 'extremityOffset'
> = {
  jointSpreadPct: 0,
  limbTaperPct: 0,
  stickThickness: 10.0,
  extremityStyle: 'stick',
  extremityOffset: 1.0,
};

export const MARTIAL_BODY_PRESET: Pick<
  TuningConfig,
  'jointSpreadPct' | 'limbTaperPct' | 'stickThickness' | 'extremityStyle' | 'extremityOffset'
> = {
  jointSpreadPct: 100,
  limbTaperPct: 100,
  stickThickness: 5.0,
  extremityStyle: 'flush',
  extremityOffset: 0,
};

export const DEFAULT_TUNING: TuningConfig = {
  animationStyle: 'brawler',
  hitstopFillPct: 80,
  hitstopVibe: 2.0,
  comboSmearFrames: true,
  ...XIAO_XIAO_BODY_PRESET,
  layerOrder: [...DEFAULT_LAYER_ORDER],
  approachLeadTime: 0.45,
  cueRevealPct: 100,
  circleRadius: 120,
  anticipationMs: 180,
  hatAngleDeg: 25,
  barSwapEnabled: true,
  flipStartingSides: false,
  tomMode: 'top',
  showKeyHints: false,
  showDebugIK: false,
};

export interface MusicalTime {
  beatFloat: number;
  beatInBar: number;
  beatPhase: number;
  barIndex: number;
  barParity: BarParity;
}

export interface BandPalette {
  hex: string;
  bright: string;
  glow: string;
  dim: string;
}

export const BAND_PALETTES: Record<NormalizedBand, BandPalette> = {
  kick: {
    hex: '#F59E0B',
    bright: '#FDE68A',
    glow: 'rgba(245, 158, 11, 0.42)',
    dim: 'rgba(245, 158, 11, 0.14)',
  },
  snare: {
    hex: '#10B981',
    bright: '#A7F3D0',
    glow: 'rgba(16, 185, 129, 0.42)',
    dim: 'rgba(16, 185, 129, 0.14)',
  },
  hat: {
    hex: '#38BDF8',
    bright: '#BAE6FD',
    glow: 'rgba(56, 189, 248, 0.38)',
    dim: 'rgba(56, 189, 248, 0.12)',
  },
  tom: {
    hex: '#EC4899',
    bright: '#FBCFE8',
    glow: 'rgba(236, 72, 153, 0.44)',
    dim: 'rgba(236, 72, 153, 0.14)',
  },
};

export const LANE_KEYS: Record<0 | 1 | 2 | 3, string> = {
  0: 'D',
  1: 'F',
  2: 'J',
  3: 'K',
};

export type TauntId = 'taunt0' | 'taunt1' | 'taunt2' | (string & {});

export interface PoseVec2 {
  x: number;
  y: number;
}

export interface PoseBendSigns {
  leftLeg: 1 | -1;
  rightLeg: 1 | -1;
  leftArm: 1 | -1;
  rightArm: 1 | -1;
}

export interface PoseKeyframe {
  hipShiftX: number;
  hipShiftY: number;
  torsoAngle: number;
  twist: number;
  leftFoot: PoseVec2;
  rightFoot: PoseVec2;
  leftHand: PoseVec2;
  rightHand: PoseVec2;
  bendSigns: PoseBendSigns;
}

export interface StrikeTrailConfig {
  enabled: boolean;
  from: PoseVec2;
  midControl: PoseVec2;
  thickness: number;
  intensity: number;
}

export interface StrikePoseDefinition {
  style: StrikeStyle;
  band: NormalizedBand;
  label: string;
  limb?: LimbId;
  defaultAngleDeg?: number;
  ringAngleBiasDeg: number;
  windupHoldScale: number;
  hitstopHoldScale: number;
  windup: PoseKeyframe;
  hitstop: PoseKeyframe;
  trail?: StrikeTrailConfig;
  customized?: boolean;
  isCustom?: boolean;
}

export interface TauntPoseDefinition {
  id: TauntId;
  label: string;
  pose: PoseKeyframe;
  customized?: boolean;
  isCustom?: boolean;
}

export interface PerformerPoseLibrary {
  role: FighterRole;
  restPose?: TauntPoseDefinition;
  strikes: Record<string, StrikePoseDefinition>;
  taunts: Record<string, TauntPoseDefinition>;
}

export interface HitstopPoseLibrary {
  version: 1;
  performers: Record<FighterRole, PerformerPoseLibrary>;
}

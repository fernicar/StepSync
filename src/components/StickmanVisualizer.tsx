import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppWindow, Maximize2, Minimize2 } from 'lucide-react';
import {
  ChartDifficulty,
  DrumEvent,
  JudgementTier,
  Section,
  SimSoundMode,
  SyncData,
} from '../types';
import { engine } from '../lib/AudioEngine';
import { cn } from '../lib/utils';
import { triggerBlobDownload } from '../lib/projectCache';
import {
  BAND_PALETTES,
  DEFAULT_TUNING,
  HitstopPoseLibrary,
  MappedCue,
  NormalizedBand,
  PlayMode,
  StageViewMode,
  TuningConfig,
} from '../lib/stickman/types';
import {
  assignFighterRolesFromDifficultyCharts,
  getCrossingBarMeta,
  getCrossingCueTargetCx,
  getCrossingFlankAngles,
  getMusicalTime,
  getSectionAtBeat,
  getSidescrollStageMeta,
  mapCuesAndAllocateLimbs,
} from '../lib/stickman/chartProcessor';
import {
  getDefaultHitstopPoseLibrary,
  parseImportedPoseLibrary,
  setPublicDefaultPoseLibrary,
} from '../lib/stickman/poseLibrary';
import {
  ManualStrikeTrigger,
  StickmanAnimator,
  StickmanSkeleton,
} from '../lib/stickman/stickmanAnimator';
import {
  FighterColorTier,
  KiBurstEffect,
  renderStage,
  RingImpactArc,
  ShadowCloneRenderItem,
  ShatterShard,
} from '../lib/stickman/stageRenderer';
import type {
  ScreensaverExportHandle,
  ScreensaverScoreSummary,
  ScreensaverWebmExportState,
} from './ScreensaverVisualizer';

interface JudgementHudSnapshot {
  tier: JudgementTier;
  offsetMs: number | null;
  combo: number;
  atMs: number;
}

interface Props {
  sync: SyncData;
  sections: Section[];
  isPlaying: boolean;
  songDurationSec: number;
  easyDrumEvents: DrumEvent[];
  normalDrumEvents: DrumEvent[];
  hardDrumEvents: DrumEvent[];
  showDrumBaseLayer: boolean;
  difficulty: ChartDifficulty;
  simSoundMode: SimSoundMode;
  delayCompensation?: number;
  lastJudgementHudRef?: React.RefObject<JudgementHudSnapshot | null>;
  playScoreRef?: React.RefObject<ScreensaverScoreSummary>;
  onPlaybackTick?: (currentTime: number) => void;
  fileName?: string;
  onBeforeDemoExportStart?: () => void;
  exportHandleRef?: React.MutableRefObject<ScreensaverExportHandle | null>;
  onWebmExportStateChange?: (state: ScreensaverWebmExportState) => void;
  exportWidth?: number;
  exportHeight?: number;
}

const STAGE_VIEWS: ReadonlyArray<{ id: StageViewMode; keyNum: string; label: string }> = [
  { id: 'centered', keyNum: '1', label: 'Centered' },
  { id: 'sidescroll', keyNum: '2', label: 'Sidescroll' },
  { id: 'crossing', keyNum: '3', label: 'Crossing' },
];

const DIFF_META: Record<ChartDifficulty, { label: string; accentHex: string }> = {
  easy: { label: 'Easy', accentHex: '#38bdf8' },
  normal: { label: 'Normal', accentHex: '#f59e0b' },
  hard: { label: 'Hard', accentHex: '#34d399' },
};

const TIER_HUD_META: Record<JudgementTier, { label: string; color: string }> = {
  marvelous: { label: 'MARVELOUS', color: '#67e8f9' },
  perfect: { label: 'PERFECT', color: '#fde047' },
  great: { label: 'GREAT', color: '#34d399' },
  good: { label: 'GOOD', color: '#38bdf8' },
  boo: { label: 'BOO', color: '#c084fc' },
  miss: { label: 'MISS', color: '#f87171' },
};

const KEY_TO_LANE: Record<string, 0 | 1 | 2 | 3> = {
  KeyD: 0,
  ArrowLeft: 0,
  KeyA: 0,
  KeyF: 1,
  ArrowDown: 1,
  KeyS: 1,
  KeyJ: 2,
  ArrowUp: 2,
  KeyW: 2,
  KeyK: 3,
  ArrowRight: 3,
  KeyL: 3,
};

function normalizeExportDimension(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  const clamped = Math.max(min, Math.min(max, raw));
  const even = clamped - (clamped % 2);
  return Math.max(min, even);
}

interface FloorRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function getStickmanFloorLayout(w: number, h: number): {
  isPortrait: boolean;
  floorTopY: number;
  circleRadius: number;
  cy: number;
  leftBay: FloorRect;
  centerBay: FloorRect;
  rightBay: FloorRect;
} {
  const isPortrait = h > w * 1.05;
  const floorTopY = isPortrait ? h * 0.785 : h * 0.725;
  const circleRadius = Math.round(
    Math.max(62, Math.min(floorTopY * 0.285, w * (isPortrait ? 0.245 : 0.225))),
  );
  // Keep fighter groundY (cy + 0.84 * R) cleanly raised above the dashboard deck
  // so planted feet, ground shadow, full Personal Space Circle, and Crossing kick staging all clear the dashboard.
  const cy = floorTopY - 1.34 * circleRadius;

  if (isPortrait) {
    return {
      isPortrait: true,
      floorTopY,
      circleRadius,
      cy,
      centerBay: { x: w * 0.032, y: floorTopY + h * 0.008, w: w * 0.936, h: h * 0.062 },
      leftBay: { x: w * 0.032, y: h * 0.862, w: w * 0.454, h: h * 0.116 },
      rightBay: { x: w * 0.514, y: h * 0.862, w: w * 0.454, h: h * 0.116 },
    };
  }

  return {
    isPortrait: false,
    floorTopY,
    circleRadius,
    cy,
    leftBay: { x: w * 0.03, y: h * 0.748, w: w * 0.305, h: h * 0.222 },
    centerBay: { x: w * 0.352, y: h * 0.748, w: w * 0.296, h: h * 0.222 },
    rightBay: { x: w * 0.665, y: h * 0.748, w: w * 0.305, h: h * 0.222 },
  };
}

interface DashTrack {
  currentX: number;
  fromX: number;
  toX: number;
  startTime: number;
  wallStartTime: number;
  duration: number;
  lastAttackSpanPx: number;
  barIndex: number;
  lastScheduledChordId: number;
  initialized: boolean;
  lastWidth: number;
}

interface CloneRuntimeState {
  visible: boolean;
  suppressed: boolean;
  isFadingOut: boolean;
  vanishProgress: number;
  currentX: number;
  fromX: number;
  toX: number;
  startTime: number;
  wallStartTime: number;
  duration: number;
  lastScheduledChordId: number;
  lastHitTime: number;
  lastHitNextGap: number;
  activeFromTime: number;
  manualStrikes: ManualStrikeTrigger[];
}

function makeEmptyDash(): DashTrack {
  return {
    currentX: 400,
    fromX: 400,
    toX: 400,
    startTime: 0,
    wallStartTime: 0,
    duration: 0,
    lastAttackSpanPx: 0,
    barIndex: 0,
    lastScheduledChordId: -1,
    initialized: false,
    lastWidth: 0,
  };
}

function makeEmptyCloneState(x = 400): CloneRuntimeState {
  return {
    visible: false,
    suppressed: false,
    isFadingOut: false,
    vanishProgress: 0,
    currentX: x,
    fromX: x,
    toX: x,
    startTime: 0,
    wallStartTime: 0,
    duration: 0,
    lastScheduledChordId: -1,
    lastHitTime: -999,
    lastHitNextGap: 9.9,
    activeFromTime: Infinity,
    manualStrikes: [],
  };
}

function computeFighterColorTier(
  sk: StickmanSkeleton,
  lastHitTime: number,
  audioTime: number,
  sixteenthSec: number,
  vanishProgress = 0,
  isVanishing = false,
): FighterColorTier {
  if (isVanishing) {
    return vanishProgress >= 0.5 ? 'vanish2' : 'vanish1';
  }
  const sinceHit = audioTime - lastHitTime;
  if (lastHitTime > -900 && sinceHit >= -0.004 && sinceHit < sixteenthSec) {
    return sinceHit < sixteenthSec * 0.6 ? 'hit' : 'windup';
  }
  if (
    sk.activeStrikes.some(
      (st) => st.phase === 'chamber' || st.phase === 'smear' || st.phase === 'snap',
    )
  ) {
    return 'windup';
  }
  return 'base';
}

function getCenteredCloneTargetX(
  role: 'paleBlue' | 'deepBlue',
  cue: Pick<MappedCue, 'angleRad'>,
  centerX: number,
  unit: number,
): number {
  const cosA = Math.cos(cue.angleRad);
  const flankSign = Math.abs(cosA) > 0.22 ? (cosA >= 0 ? 1 : -1) : role === 'paleBlue' ? -1 : 1;
  const dist = (role === 'paleBlue' ? 30 : 48) * unit;
  return centerX + flankSign * dist;
}

function getSidescrollCloneTargetX(
  role: 'paleBlue' | 'deepBlue',
  cue: Pick<MappedCue, 'band'>,
  whiteCx: number,
  unit: number,
): number {
  const baseOffset = role === 'paleBlue' ? 30 : -34;
  const bandAdvance = cue.band === 'kick' || cue.band === 'snare' ? 10 : 0;
  return whiteCx + (baseOffset + bandAdvance) * unit;
}

function findNextUnresolvedCue(
  list: MappedCue[],
  audioTime: number,
  resolvedIds: Set<string>,
): MappedCue | null {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].time < audioTime - 0.004) lo = mid + 1;
    else hi = mid;
  }
  while (lo < list.length && resolvedIds.has(list[lo].id)) {
    lo++;
  }
  return list[lo] ?? null;
}

function findCueInWindow(
  list: MappedCue[],
  minTime: number,
  maxTime: number,
  resolvedIds: Set<string>,
): MappedCue | null {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].time < minTime) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < list.length && list[i].time <= maxTime; i++) {
    if (!resolvedIds.has(list[i].id)) return list[i];
  }
  return null;
}

export function StickmanVisualizer({
  sync,
  sections,
  isPlaying,
  songDurationSec,
  easyDrumEvents,
  normalDrumEvents,
  hardDrumEvents,
  showDrumBaseLayer,
  difficulty,
  simSoundMode,
  delayCompensation = 0,
  lastJudgementHudRef,
  playScoreRef,
  onPlaybackTick,
  fileName,
  onBeforeDemoExportStart,
  exportHandleRef,
  onWebmExportStateChange,
  exportWidth = 1280,
  exportHeight = 720,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [stageView, setStageView] = useState<StageViewMode>('centered');
  const [poseLibrary, setPoseLibrary] = useState<HitstopPoseLibrary>(() =>
    getDefaultHitstopPoseLibrary(),
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFillTab, setIsFillTab] = useState(false);
  const [activeExportSize, setActiveExportSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [isArmedToRecord, setIsArmedToRecord] = useState(false);
  const [isPortraitView, setIsPortraitView] = useState(() => exportHeight > exportWidth * 1.05);

  const stageViewRef = useRef<StageViewMode>(stageView);
  stageViewRef.current = stageView;
  const isPortraitViewRef = useRef(isPortraitView);
  isPortraitViewRef.current = isPortraitView;

  const animatorRef = useRef<StickmanAnimator>(new StickmanAnimator());
  const paleBlueAnimatorRef = useRef<StickmanAnimator>(new StickmanAnimator());
  const deepBlueAnimatorRef = useRef<StickmanAnimator>(new StickmanAnimator());

  // Also check public/hitstop-pose-library.json at runtime in case the public file was updated on disk
  useEffect(() => {
    let cancelled = false;
    const loadPublicPoses = async () => {
      try {
        const res = await fetch('/hitstop-pose-library.json', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const raw = await res.text();
        const parsed = parseImportedPoseLibrary(raw);
        if (!parsed || cancelled) return;
        setPublicDefaultPoseLibrary(parsed);
        setPoseLibrary(parsed);
      } catch {
        // Bundled hitstop-pose-library.json default is already active synchronously
      }
    };
    loadPublicPoses();
    return () => {
      cancelled = true;
    };
  }, []);

  // Build fighter-roled cues from StepSync's pre-computed Easy / Normal / Hard charts
  const cues = useMemo(() => {
    if (!showDrumBaseLayer) return [];
    const tiered = assignFighterRolesFromDifficultyCharts(
      easyDrumEvents,
      normalDrumEvents,
      hardDrumEvents,
      difficulty,
    );
    return mapCuesAndAllocateLimbs(
      tiered,
      sync,
      DEFAULT_TUNING,
      stageView,
      difficulty,
      poseLibrary,
    );
  }, [
    showDrumBaseLayer,
    easyDrumEvents,
    normalDrumEvents,
    hardDrumEvents,
    difficulty,
    sync,
    stageView,
    poseLibrary,
  ]);

  const roleCues = useMemo(() => {
    const white: MappedCue[] = [];
    const paleBlue: MappedCue[] = [];
    const deepBlue: MappedCue[] = [];
    for (const c of cues) {
      const role = c.fighterRole ?? 'white';
      if (role === 'paleBlue') paleBlue.push(c);
      else if (role === 'deepBlue') deepBlue.push(c);
      else white.push(c);
    }
    return { white, paleBlue, deepBlue };
  }, [cues]);

  const exportSessionRef = useRef<{
    active: boolean;
    armed: boolean;
    finishing: boolean;
    cancelled: boolean;
    recorder: MediaRecorder | null;
    videoStream: MediaStream | null;
    chunks: Blob[];
    mimeType: string;
    prevLoop: boolean;
    durationSec: number;
    width: number;
    height: number;
    outFileName: string;
    startedPlaybackAtMs: number;
    lastProgressUiMs: number;
    finishTimerId: number | null;
    beginCaptureFn?: () => Promise<void>;
  } | null>(null);

  const propsRef = useRef({
    cues,
    roleCues,
    sync,
    sections,
    isPlaying,
    songDurationSec,
    difficulty,
    simSoundMode,
    delayCompensation,
    poseLibrary,
    lastJudgementHudRef,
    playScoreRef,
    onPlaybackTick,
    fileName,
    onBeforeDemoExportStart,
    onWebmExportStateChange,
    exportWidth,
    exportHeight,
  });
  propsRef.current = {
    cues,
    roleCues,
    sync,
    sections,
    isPlaying,
    songDurationSec,
    difficulty,
    simSoundMode,
    delayCompensation,
    poseLibrary,
    lastJudgementHudRef,
    playScoreRef,
    onPlaybackTick,
    fileName,
    onBeforeDemoExportStart,
    onWebmExportStateChange,
    exportWidth,
    exportHeight,
  };

  const simRef = useRef({
    lastAudioTime: 0,
    resolvedIds: new Set<string>(),
    missedIds: new Set<string>(),
    kiTriggeredChords: new Set<number>(),
    lastKiTime: -10,
    lastWhiteHitTime: -999,
    lastPlayableKiWall: -10,
    recentPlayableKeys: [] as Array<{ lane: number; wallTime: number }>,
    impacts: [] as RingImpactArc[],
    shards: [] as ShatterShard[],
    kiBursts: [] as KiBurstEffect[],
    manualStrikes: [] as ManualStrikeTrigger[],
    bandMeters: { kick: 0, snare: 0, tom: 0, hat: 0 },
    hatWingParity: 'A' as 'A' | 'B',
    hatAGlow: 0,
    hatBGlow: 0,
    fpsSmooth: 60,
    crossingDash: makeEmptyDash(),
    whiteDash: makeEmptyDash(),
    cloneStates: {
      paleBlue: makeEmptyCloneState(),
      deepBlue: makeEmptyCloneState(),
    } as Record<'paleBlue' | 'deepBlue', CloneRuntimeState>,
    stageDim: { width: 800, height: 500 },
  });

  // Track browser fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Lock page scroll and allow Esc to exit Fill Tab (full available area) mode
  useEffect(() => {
    if (!isFillTab) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        setIsFillTab(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFillTab]);

  const toggleFillTab = async () => {
    if (document.fullscreenElement === containerRef.current) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore fullscreen exit errors
      }
      setIsFillTab(true);
      return;
    }
    setIsFillTab((v) => !v);
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch (err) {
      console.warn('Fullscreen toggle unavailable:', err);
    }
  };

  // Number keys 1..3 quick stage-view switching (Centered / Sidescroll / Crossing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const matched = STAGE_VIEWS.find((v) => v.keyNum === e.key);
      if (matched) {
        setStageView(matched.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Capture Spacebar while recording is armed so the window has focus before capture starts
  useEffect(() => {
    const onKeyDownCapture = (e: KeyboardEvent) => {
      const sess = exportSessionRef.current;
      if (!sess || !sess.active || !sess.armed) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (!e.repeat) {
          void sess.beginCaptureFn?.();
        }
      }
    };
    window.addEventListener('keydown', onKeyDownCapture, true);
    return () => window.removeEventListener('keydown', onKeyDownCapture, true);
  }, []);

  const syncDashTrackForCues = (
    t: number,
    width: number,
    cueList: MappedCue[],
    activeSync: { bpm: number; offset: number },
    activeTuning: TuningConfig,
    track: DashTrack,
  ) => {
    const mt = getMusicalTime(t, activeSync);
    const barMeta = getCrossingBarMeta(
      mt.barParity,
      width,
      activeTuning.circleRadius,
      activeTuning.flipStartingSides,
    );
    let pos = barMeta.startX;
    for (let i = cueList.length - 1; i >= 0; i--) {
      const c = cueList[i];
      if (c.time <= t) {
        if (c.barIndex === mt.barIndex) {
          pos = getCrossingCueTargetCx(
            c,
            width,
            activeTuning.circleRadius,
            activeTuning.flipStartingSides,
          ).hitCx;
        }
        break;
      }
    }
    track.currentX = pos;
    track.fromX = pos;
    track.toX = pos;
    track.startTime = t;
    track.wallStartTime = performance.now() / 1000;
    track.duration = 0;
    track.lastAttackSpanPx = 0;
    track.barIndex = mt.barIndex;
    track.lastScheduledChordId = -1;
    track.initialized = true;
    track.lastWidth = width;
    return pos;
  };

  const resetArenaState = (t: number, width: number, height: number) => {
    const sim = simRef.current;
    const { cues: activeCues, roleCues: rCues, sync: activeSync } = propsRef.current;
    const sv = stageViewRef.current;
    const layout = getStickmanFloorLayout(width, height);
    const activeTuning: TuningConfig = { ...DEFAULT_TUNING, circleRadius: layout.circleRadius };

    let ringCx = width / 2;
    let whiteCx = width / 2;
    if (sv === 'crossing') {
      ringCx = syncDashTrackForCues(
        t,
        width,
        activeCues,
        activeSync,
        activeTuning,
        sim.crossingDash,
      );
      whiteCx = syncDashTrackForCues(
        t,
        width,
        rCues.white,
        activeSync,
        activeTuning,
        sim.whiteDash,
      );
    } else if (sv === 'sidescroll') {
      const ssMeta = getSidescrollStageMeta(width, layout.floorTopY, activeTuning.circleRadius);
      ringCx = ssMeta.cx;
      whiteCx = ssMeta.cx;
    }

    const initFacing = sv === 'sidescroll' ? 1 : undefined;
    sim.cloneStates.paleBlue = makeEmptyCloneState(whiteCx);
    sim.cloneStates.deepBlue = makeEmptyCloneState(whiteCx);
    animatorRef.current.reset(whiteCx, layout.cy, activeTuning.circleRadius, initFacing);
    paleBlueAnimatorRef.current.reset(whiteCx, layout.cy, activeTuning.circleRadius, initFacing);
    deepBlueAnimatorRef.current.reset(whiteCx, layout.cy, activeTuning.circleRadius, initFacing);
    return ringCx;
  };

  const clearTransientSimState = (t: number, width: number, height: number) => {
    const sim = simRef.current;
    sim.lastAudioTime = t;
    sim.resolvedIds.clear();
    sim.missedIds.clear();
    sim.kiTriggeredChords.clear();
    sim.lastKiTime = -10;
    sim.lastWhiteHitTime = -999;
    sim.recentPlayableKeys = [];
    sim.impacts = [];
    sim.shards = [];
    sim.kiBursts = [];
    sim.manualStrikes = [];
    sim.bandMeters = { kick: 0, snare: 0, tom: 0, hat: 0 };
    sim.hatAGlow = 0;
    sim.hatBGlow = 0;

    for (const c of propsRef.current.cues) {
      if (c.time < t - 0.02) {
        sim.resolvedIds.add(c.id);
      }
    }
    resetArenaState(t, width, height);
  };

  const bumpBandMeter = (band: NormalizedBand, energy = 0.9) => {
    const sim = simRef.current;
    const boost = Math.max(0.65, Math.min(1, 0.55 + energy * 0.45));
    sim.bandMeters[band] = Math.max(sim.bandMeters[band], boost);
    if (band === 'hat') {
      if (sim.hatWingParity === 'A') {
        sim.hatAGlow = Math.max(sim.hatAGlow, boost);
        sim.hatWingParity = 'B';
      } else {
        sim.hatBGlow = Math.max(sim.hatBGlow, boost);
        sim.hatWingParity = 'A';
      }
    }
  };

  const triggerKiExplosion = (
    x: number,
    y: number,
    radius: number,
    audioTime: number,
    nowWallSec: number,
  ) => {
    const sim = simRef.current;
    sim.kiBursts.push({
      x,
      y,
      age: 0,
      maxAge: 0.36,
      kind: 'explosion',
    });
    sim.lastKiTime = audioTime;
    for (const r of ['paleBlue', 'deepBlue'] as const) {
      const cs = sim.cloneStates[r];
      if (cs.visible) {
        cs.fromX = cs.currentX;
        cs.toX = x;
        cs.startTime = audioTime;
        cs.wallStartTime = nowWallSec;
        cs.duration = 0.085;
        cs.vanishProgress = Math.max(cs.vanishProgress, 0.05);
      }
      cs.suppressed = true;
    }
    animatorRef.current.triggerImpactRecoil(-Math.PI / 2, 1.35);

    const unit = radius / 152;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      const speed = (220 + Math.random() * 240) * unit;
      const startR = radius * 0.25;
      sim.shards.push({
        x: x + Math.cos(a) * startR,
        y: y + Math.sin(a) * startR,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        rot: a,
        vRot: 0,
        size: 7.5 * unit,
        color: i % 2 === 0 ? '#38BDF8' : '#BAE6FD',
        bright: '#FFFFFF',
        age: 0,
        maxAge: 0.28 + Math.random() * 0.12,
        isSpark: true,
      });
    }
  };

  const activateCloneFromWhite = (
    role: 'paleBlue' | 'deepBlue',
    targetX: number,
    whiteX: number,
    cy: number,
    circleRadius: number,
    audioTime: number,
    nowWallSec: number,
    duration: number,
    chordId: number,
    minCueTime: number,
    initialFacing?: number,
  ) => {
    const sim = simRef.current;
    const cs = sim.cloneStates[role];
    const isFreshSplit =
      !cs.visible || cs.suppressed || (cs.isFadingOut && cs.vanishProgress >= 0.5);

    if (isFreshSplit) {
      cs.currentX = whiteX;
      cs.fromX = whiteX;
      cs.vanishProgress = 0;
      cs.activeFromTime = minCueTime;
      cs.lastHitTime = -999;
      cs.lastHitNextGap = 9.9;
      cs.manualStrikes = cs.manualStrikes.filter((m) => m.time >= minCueTime);
      const anim =
        role === 'paleBlue' ? paleBlueAnimatorRef.current : deepBlueAnimatorRef.current;
      anim.reset(whiteX, cy, circleRadius, initialFacing);
      sim.kiBursts.push({
        x: whiteX,
        y: cy,
        age: 0,
        maxAge: 0.22,
        kind: 'cloneSplit',
        color: role === 'paleBlue' ? '#38BDF8' : '#3B82F6',
      });
    } else {
      cs.fromX = cs.currentX;
      cs.vanishProgress = 0;
      if (cs.isFadingOut) {
        cs.activeFromTime = Math.max(cs.activeFromTime, minCueTime);
      }
    }

    cs.visible = true;
    cs.suppressed = false;
    cs.isFadingOut = false;
    cs.toX = targetX;
    cs.startTime = audioTime;
    cs.wallStartTime = nowWallSec;
    cs.duration = Math.max(0.055, duration);
    cs.lastScheduledChordId = chordId;
  };

  const spawnCueShatter = (
    cx: number,
    cy: number,
    radius: number,
    angleRad: number,
    band: NormalizedBand,
    energy: number,
    hitOverride?: { x: number; y: number },
  ) => {
    const sim = simRef.current;
    const pal = BAND_PALETTES[band];
    const hx = hitOverride ? hitOverride.x : cx + Math.cos(angleRad) * radius;
    const hy = hitOverride ? hitOverride.y : cy + Math.sin(angleRad) * radius;
    const outX = hitOverride ? 1 : Math.cos(angleRad);
    const outY = hitOverride ? 0 : Math.sin(angleRad);

    sim.impacts.push({
      angleRad: hitOverride ? 0 : angleRad,
      band,
      age: 0,
      maxAge: band === 'hat' ? 0.24 : 0.34,
      strength: band === 'kick' ? 1.15 : band === 'snare' ? 1.12 : band === 'tom' ? 1.15 : 0.88,
      cx,
      cy,
      hitX: hitOverride?.x,
      hitY: hitOverride?.y,
    });

    const unit = radius / 152;
    const shardCount = band === 'hat' ? 4 : 6;
    for (let i = 0; i < shardCount; i++) {
      const spread = (Math.random() - 0.5) * 1.45;
      const a = angleRad + spread;
      const speed = (130 + Math.random() * 210) * (0.75 + 0.4 * energy) * unit;
      sim.shards.push({
        x: hx,
        y: hy,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        rot: a,
        vRot: (Math.random() - 0.5) * 14,
        size: (3.5 + Math.random() * 4.2) * unit,
        color: pal.hex,
        bright: pal.bright,
        age: 0,
        maxAge: 0.26 + Math.random() * 0.18,
        isSpark: i >= shardCount - 2,
      });
    }

    for (let s = -1; s <= 1; s += 2) {
      const tx = -outY * s;
      const ty = outX * s;
      sim.shards.push({
        x: hx,
        y: hy,
        vx: (outX * 0.5 + tx * 0.9) * (170 + Math.random() * 80) * unit,
        vy: (outY * 0.5 + ty * 0.9) * (170 + Math.random() * 80) * unit,
        rot: Math.atan2(outY * 0.5 + ty * 0.9, outX * 0.5 + tx * 0.9),
        vRot: 0,
        size: 6.5 * unit,
        color: pal.hex,
        bright: '#FFFFFF',
        age: 0,
        maxAge: 0.19,
        isSpark: true,
      });
    }
  };

  // Reset transient state when chart, song, mode, stageView, or difficulty changes
  useEffect(() => {
    const t = engine.getCurrentTime();
    const { width, height } = simRef.current.stageDim;
    clearTransientSimState(t, width, height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cues, simSoundMode, stageView, difficulty, fileName]);

  // Handle D F J K / Arrow keyboard input for visual fighter strikes in Input (Playtest) mode
  // (Scoring & hit sounds are handled by Simulator.tsx so nothing is duplicated!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      const lane = KEY_TO_LANE[e.code];
      if (lane === undefined) return;

      const {
        simSoundMode: activeMode,
        difficulty: activeDifficulty,
        sync: activeSync,
        cues: activeCues,
        delayCompensation: activeDelay,
      } = propsRef.current;
      if (activeMode !== 'input') return;

      const activeStageView = stageViewRef.current;
      let nowTime = engine.getCurrentTime();
      const buf = engine.getBuffer();
      if (buf && engine.getLoop()) {
        nowTime = nowTime % buf.duration;
      }
      const tapTime = nowTime - activeDelay;
      const nowWall = performance.now() / 1000;
      const sim = simRef.current;
      const stageWidth = sim.stageDim.width;
      const stageHeight = sim.stageDim.height;
      const layout = getStickmanFloorLayout(stageWidth, stageHeight);
      const R = layout.circleRadius;
      const cy = layout.cy;
      const unit = R / 152;
      const activeTuning: TuningConfig = { ...DEFAULT_TUNING, circleRadius: R };

      // Track simultaneous 3-button press within 90ms for on-demand Ki Explosion
      sim.recentPlayableKeys = sim.recentPlayableKeys.filter((k) => nowWall - k.wallTime < 0.09);
      sim.recentPlayableKeys.push({ lane, wallTime: nowWall });
      const distinctLanes = new Set(sim.recentPlayableKeys.map((k) => k.lane));
      const threeButtonsPressed =
        distinctLanes.size >= 3 && nowWall - sim.lastPlayableKiWall > 0.18;

      let bestCue: MappedCue | null = null;
      let bestAbs = 0.185;
      if (engine.getIsPlaying()) {
        for (const c of activeCues) {
          if (sim.resolvedIds.has(c.id) || sim.missedIds.has(c.id)) continue;
          if (c.lane !== lane) continue;
          const absDiff = Math.abs(c.time - tapTime);
          if (absDiff < bestAbs) {
            bestAbs = absDiff;
            bestCue = c;
          }
        }
      }

      if (bestCue) {
        sim.resolvedIds.add(bestCue.id);
        bumpBandMeter(bestCue.band, bestCue.energy);

        const role = activeDifficulty === 'easy' ? 'white' : (bestCue.fighterRole ?? 'white');
        const strikePayload: ManualStrikeTrigger = {
          id: `manual-${bestCue.id}-${nowTime.toFixed(3)}`,
          time: nowTime,
          band: bestCue.band,
          angleRad: bestCue.angleRad,
          assignedLimb: bestCue.assignedLimb,
          strikeStyle: bestCue.strikeStyle,
          side: bestCue.side,
          isSyncopated: bestCue.isSyncopated,
        };

        const ssMeta =
          activeStageView === 'sidescroll'
            ? getSidescrollStageMeta(stageWidth, layout.floorTopY, R)
            : null;
        const cueCx =
          activeStageView === 'crossing'
            ? getCrossingCueTargetCx(
                bestCue,
                stageWidth,
                R,
                activeTuning.flipStartingSides,
              ).hitCx
            : ssMeta
              ? ssMeta.cx
              : stageWidth / 2;

        if (activeStageView === 'crossing') {
          sim.crossingDash.fromX = sim.crossingDash.currentX;
          sim.crossingDash.toX = cueCx;
          sim.crossingDash.startTime = nowTime;
          sim.crossingDash.wallStartTime = nowWall;
          sim.crossingDash.duration = 0.075;
          sim.crossingDash.lastScheduledChordId = bestCue.chordId;
        }

        const whiteXNow =
          activeStageView === 'crossing'
            ? sim.whiteDash.currentX
            : ssMeta
              ? ssMeta.cx
              : stageWidth / 2;

        if (bestCue.isKiExplosion || role === 'white') {
          sim.manualStrikes.push(strikePayload);
          sim.lastWhiteHitTime = nowTime;
          if (activeStageView === 'crossing') {
            sim.whiteDash.fromX = sim.whiteDash.currentX;
            sim.whiteDash.toX = cueCx;
            sim.whiteDash.startTime = nowTime;
            sim.whiteDash.wallStartTime = nowWall;
            sim.whiteDash.duration = 0.075;
            sim.whiteDash.lastAttackSpanPx = Math.abs(cueCx - sim.whiteDash.currentX);
            sim.whiteDash.lastScheduledChordId = bestCue.chordId;
          }
          if (bestCue.isKiExplosion && !sim.kiTriggeredChords.has(bestCue.chordId)) {
            sim.kiTriggeredChords.add(bestCue.chordId);
            sim.lastPlayableKiWall = nowWall;
            triggerKiExplosion(cueCx, cy, R, nowTime, nowWall);
          } else {
            animatorRef.current.triggerImpactRecoil(
              bestCue.angleRad,
              bestCue.band === 'kick' ? 1.15 : bestCue.band === 'snare' ? 1.0 : 0.75,
            );
          }
        } else {
          const cs = sim.cloneStates[role];
          const cloneTargetX =
            activeStageView === 'crossing'
              ? cueCx
              : ssMeta
                ? getSidescrollCloneTargetX(role, bestCue, ssMeta.cx, unit)
                : getCenteredCloneTargetX(role, bestCue, stageWidth / 2, unit);
          activateCloneFromWhite(
            role,
            cloneTargetX,
            whiteXNow,
            cy,
            R,
            nowTime,
            nowWall,
            0.08,
            bestCue.chordId,
            nowTime - 0.02,
          );
          cs.manualStrikes.push(strikePayload);
          cs.lastHitTime = nowTime;
          cs.lastHitNextGap =
            bestCue.nextChordTime !== null ? bestCue.nextChordTime - bestCue.time : 9.9;
          const anim =
            role === 'paleBlue' ? paleBlueAnimatorRef.current : deepBlueAnimatorRef.current;
          anim.triggerImpactRecoil(
            bestCue.angleRad,
            bestCue.band === 'kick' ? 1.05 : bestCue.band === 'snare' ? 0.95 : 0.7,
          );
        }

        if (threeButtonsPressed && !bestCue.isKiExplosion) {
          sim.lastPlayableKiWall = nowWall;
          sim.recentPlayableKeys = [];
          triggerKiExplosion(whiteXNow, cy, R, nowTime, nowWall);
        }

        spawnCueShatter(
          cueCx,
          cy,
          R,
          bestCue.angleRad,
          bestCue.band,
          bestCue.energy,
          ssMeta ? { x: ssMeta.receptorX, y: cy + ssMeta.laneOffsets[bestCue.band] } : undefined,
        );
      } else {
        // Free shadow-box strike on empty tap
        const hatRad = ((activeTuning.hatAngleDeg ?? 25) * Math.PI) / 180;
        const defaultBands: NormalizedBand[] = ['hat', 'hat', 'kick', 'snare'];
        const band = defaultBands[lane];
        bumpBandMeter(band, 0.7);
        sim.lastWhiteHitTime = nowTime;

        if (activeStageView === 'crossing' || activeStageView === 'sidescroll') {
          const mtNow = getMusicalTime(nowTime, activeSync);
          const cDir =
            activeStageView === 'sidescroll'
              ? 1
              : getCrossingBarMeta(
                  mtNow.barParity,
                  stageWidth,
                  R,
                  activeTuning.flipStartingSides,
                ).dir;
          const cf = getCrossingFlankAngles(cDir, activeTuning);
          const angleMap = [cf.hatAngle, cf.hatAngle, cf.kickAngle, cf.snareAngle];
          const limbMap = [
            cf.side === 'right' ? 'leftArm' : 'rightArm',
            cf.side === 'right' ? 'leftArm' : 'rightArm',
            cf.side === 'right' ? 'rightLeg' : 'leftLeg',
            cf.side === 'right' ? 'rightArm' : 'leftArm',
          ] as const;
          const styleMap = ['knifeHand', 'diagParry', 'sideKick', 'straightCross'] as const;
          sim.manualStrikes.push({
            id: `shadow-${lane}-${nowTime.toFixed(3)}`,
            time: nowTime,
            band,
            angleRad: angleMap[lane],
            assignedLimb: limbMap[lane],
            strikeStyle: styleMap[lane],
            side: cf.side,
          });
        } else {
          const defaultAngles = [-(Math.PI - hatRad), -hatRad, Math.PI - 0.11, -0.11];
          const defaultLimbs = ['leftArm', 'rightArm', 'leftLeg', 'rightArm'] as const;
          const defaultStyles = ['knifeHand', 'diagParry', 'sideKick', 'straightCross'] as const;
          sim.manualStrikes.push({
            id: `shadow-${lane}-${nowTime.toFixed(3)}`,
            time: nowTime,
            band,
            angleRad: defaultAngles[lane],
            assignedLimb: defaultLimbs[lane],
            strikeStyle: defaultStyles[lane],
            side: lane === 0 || lane === 2 ? 'left' : 'right',
          });
        }

        if (threeButtonsPressed) {
          const wx =
            activeStageView === 'crossing'
              ? sim.whiteDash.currentX
              : activeStageView === 'sidescroll'
                ? getSidescrollStageMeta(stageWidth, layout.floorTopY, R).cx
                : stageWidth / 2;
          sim.lastPlayableKiWall = nowWall;
          sim.recentPlayableKeys = [];
          triggerKiExplosion(wx, cy, R, nowTime, nowWall);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Main 60fps Stickman Stage + Screensaver-style Dashboard Floor Renderer + WebM Export
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let prevNow = performance.now();

    const stepDashTrack = (
      track: DashTrack,
      audioTime: number,
      nowSec: number,
      playing: boolean,
    ): number => {
      let dashIntensity = 0;
      if (track.duration > 0.001) {
        const elapsed = playing ? audioTime - track.startTime : nowSec - track.wallStartTime;
        const u = Math.max(0, Math.min(1, elapsed / track.duration));
        const eased = 1 - Math.pow(1 - u, 4);
        track.currentX = track.fromX + (track.toX - track.fromX) * eased;
        if (u < 1 && Math.abs(track.toX - track.fromX) > 6) {
          const sign = track.toX >= track.fromX ? 1 : -1;
          dashIntensity = sign * Math.pow(1 - u, 1.35);
        } else {
          track.currentX = track.toX;
          track.duration = 0;
        }
      } else {
        track.currentX = track.toX;
      }
      return dashIntensity;
    };

    const drawDashboardFloor = (
      c: CanvasRenderingContext2D,
      w: number,
      h: number,
      layout: ReturnType<typeof getStickmanFloorLayout>,
      musicalTime: ReturnType<typeof getMusicalTime>,
      activeSectionLabel: string,
      curDiff: ChartDifficulty,
      curSimMode: SimSoundMode,
      activeStageView: StageViewMode,
      curScore: ScreensaverScoreSummary | undefined,
      curJudgement: JudgementHudSnapshot | null | undefined,
      meters: { kick: number; snare: number; tom: number; hat: number },
      hatAG: number,
      hatBG: number,
      isExportRender: boolean,
      drawCanvasRightTopControls: boolean,
    ) => {
      const { floorTopY, leftBay, centerBay, rightBay, isPortrait } = layout;
      const scale = Math.max(0.65, Math.min(2.2, Math.min(w, h) / 680));
      const fs = Math.min(leftBay.w / 196, leftBay.h / 104) * 16;

      c.save();

      // 1. Solid metallic Screensaver-style Dashboard Deck acting as the Stickman's Floor
      const floorGrad = c.createLinearGradient(0, floorTopY, 0, h);
      floorGrad.addColorStop(0, '#131823');
      floorGrad.addColorStop(0.08, '#0c1018');
      floorGrad.addColorStop(0.35, '#090b10');
      floorGrad.addColorStop(1, '#04060b');
      c.fillStyle = floorGrad;
      c.fillRect(0, floorTopY, w, h - floorTopY);

      // Subtle bevelled top floor edge directly underneath the fighter's soles
      const rimGlow = Math.min(1, meters.snare * 0.45 + meters.kick * 0.35);
      const rimGrad = c.createLinearGradient(0, floorTopY, w, floorTopY);
      rimGrad.addColorStop(0, 'rgba(71, 85, 105, 0.14)');
      rimGrad.addColorStop(0.2, `rgba(148, 163, 184, ${(0.24 + rimGlow * 0.25).toFixed(3)})`);
      rimGrad.addColorStop(0.5, `rgba(226, 232, 240, ${(0.34 + rimGlow * 0.32).toFixed(3)})`);
      rimGrad.addColorStop(0.8, `rgba(148, 163, 184, ${(0.24 + rimGlow * 0.25).toFixed(3)})`);
      rimGrad.addColorStop(1, 'rgba(71, 85, 105, 0.14)');
      c.strokeStyle = rimGrad;
      c.lineWidth = Math.max(1.5, 2.0 * scale);
      c.beginPath();
      c.moveTo(0, floorTopY + 0.5);
      c.lineTo(w, floorTopY + 0.5);
      c.stroke();

      // Twin Hi-Hat A/B wing ticks embedded along the floor sill (signature Screensaver accent)
      const wingSegments = 5;
      const wingSpan = isPortrait ? 0.18 : 0.22;
      const wingY = floorTopY + Math.max(4, 5.5 * scale);
      for (let i = 0; i < wingSegments; i++) {
        const t = i / (wingSegments - 1);
        const segW = (isPortrait ? 10 : 14) * scale;
        const segH = Math.max(1.5, 2.2 * scale);
        const wxL = w * (0.038 + t * wingSpan);
        c.fillStyle = `rgba(56, 189, 248, ${(0.1 + hatAG * (0.75 - i * 0.1)).toFixed(3)})`;
        c.fillRect(wxL, wingY, segW, segH);

        const wxR = w * (0.962 - t * wingSpan) - segW;
        c.fillStyle = `rgba(125, 211, 252, ${(0.1 + hatBG * (0.75 - i * 0.1)).toFixed(3)})`;
        c.fillRect(wxR, wingY, segW, segH);
      }

      // 2. Recessed Screen Bezels (Left Score Bay, Center Judgement Console, Right Stage Bay)
      const drawBezel = (r: FloorRect, subtle = false) => {
        const rad = 7 * scale;
        c.save();
        c.beginPath();
        c.roundRect(r.x, r.y, r.w, r.h, rad);
        c.fillStyle = subtle ? 'rgba(4, 6, 11, 0.84)' : '#04060b';
        c.fill();
        c.strokeStyle = subtle ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.18)';
        c.lineWidth = Math.max(1, 1.3 * scale);
        c.stroke();

        c.beginPath();
        c.roundRect(r.x - 1.5 * scale, r.y - 1.5 * scale, r.w + 3 * scale, r.h + 3 * scale, rad + 1.5 * scale);
        c.strokeStyle = 'rgba(0, 0, 0, 0.78)';
        c.lineWidth = Math.max(1.5, 2.4 * scale);
        c.stroke();
        c.restore();
      };

      drawBezel(leftBay);
      drawBezel(centerBay, true);
      drawBezel(rightBay);

      // 3. LEFT BAY: Demotest / Playtest Score + Difficulty + Accu / Combo / Max + 2x3 Judgement Counts
      const dMeta = DIFF_META[curDiff];
      const lpx = fs * 0.625;
      const lpy = fs * 0.48;
      const score = curScore ?? {
        counts: { marvelous: 0, perfect: 0, great: 0, good: 0, boo: 0, miss: 0 },
        combo: 0,
        maxCombo: 0,
        accuracy: 100,
        lastTier: null,
        lastOffsetMs: null,
      };

      const isDemo = curSimMode === 'demo';
      c.textBaseline = 'top';
      c.font = `700 ${Math.round(fs * 0.56)}px monospace`;
      c.textAlign = 'left';
      c.fillStyle = isDemo ? '#6ee7b7' : '#d1d5db';
      c.fillText(isDemo ? 'Demotest Score' : 'Playtest Score', leftBay.x + lpx, leftBay.y + lpy);

      c.textAlign = 'right';
      c.fillStyle = dMeta.accentHex;
      c.fillText(`${dMeta.label} Difficulty`, leftBay.x + leftBay.w - lpx, leftBay.y + lpy);

      const midY = leftBay.y + lpy + fs * 1.15;
      c.font = `700 ${Math.round(fs * 0.58)}px monospace`;
      c.textAlign = 'left';
      c.fillStyle = '#34d399';
      c.fillText(`Accu ${score.accuracy.toFixed(1)}%`, leftBay.x + lpx, midY);

      c.textAlign = 'center';
      c.fillStyle = '#ffffff';
      c.fillText(`Combo ${score.combo}`, leftBay.x + leftBay.w * 0.6, midY);

      c.textAlign = 'right';
      c.fillStyle = '#fcd34d';
      c.fillText(`Max ${score.maxCombo}`, leftBay.x + leftBay.w - lpx, midY);

      const countsGridTop = leftBay.y + leftBay.h - lpy - fs * 1.9;
      const cells = [
        { k: 'MARV', v: score.counts.marvelous, col: '#67e8f9' },
        { k: 'PERF', v: score.counts.perfect, col: '#fde047' },
        { k: 'GREAT', v: score.counts.great, col: '#34d399' },
        { k: 'GOOD', v: score.counts.good, col: '#38bdf8' },
        { k: 'BOO', v: score.counts.boo, col: '#c084fc' },
        { k: 'MISS', v: score.counts.miss, col: '#f87171' },
      ];
      const colW = (leftBay.w - lpx * 2 - fs * 0.6) / 3;
      c.font = `600 ${Math.round(fs * 0.59)}px monospace`;
      cells.forEach((cell, idx) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        const cx0 = leftBay.x + lpx + col * (colW + fs * 0.3);
        const cy0 = countsGridTop + row * (fs * 0.96);
        c.textAlign = 'left';
        c.fillStyle = cell.col;
        c.fillText(cell.k, cx0, cy0);
        c.textAlign = 'right';
        c.fillStyle = '#e5e7eb';
        c.fillText(String(cell.v), cx0 + colW, cy0);
      });

      // 4. CENTER BAY: Live Hit/Miss Judgement + Timing Offset + Combo & Quiet Bar/Section Status
      const ccx = centerBay.x + centerBay.w * 0.5;
      const barNum = Math.max(1, musicalTime.barIndex + 1);
      const beatNum = Math.floor(musicalTime.beatInBar) + 1;

      if (isPortrait) {
        // Compact single-row horizontal HUD strip between stickman floor & twin bays
        const midCy = centerBay.y + centerBay.h * 0.5;
        c.textBaseline = 'middle';
        c.font = `600 ${Math.round(fs * 0.56)}px monospace`;
        c.textAlign = 'left';
        c.fillStyle = musicalTime.barParity === 'A' ? '#fbbf24' : '#34d399';
        c.fillText(`BAR ${musicalTime.barParity} · B${String(barNum).padStart(2, '0')}·${beatNum}`, centerBay.x + lpx, midCy);

        if (activeSectionLabel) {
          c.textAlign = 'right';
          c.fillStyle = '#94a3b8';
          c.fillText(activeSectionLabel, centerBay.x + centerBay.w - lpx, midCy);
        }

        if (curJudgement) {
          const age = performance.now() - curJudgement.atMs;
          if (age < 750) {
            const alpha = Math.max(0, 1 - Math.max(0, age - 480) / 270);
            const meta = TIER_HUD_META[curJudgement.tier];
            const errPart =
              curJudgement.offsetMs === null
                ? ''
                : curJudgement.offsetMs === 0
                  ? ' 0ms'
                  : ` ${curJudgement.offsetMs > 0 ? '+' : ''}${curJudgement.offsetMs}ms`;
            const comboPart = curJudgement.combo >= 2 ? ` · ${curJudgement.combo}x` : '';
            c.save();
            c.globalAlpha = alpha;
            c.textAlign = 'center';
            c.font = `700 ${Math.round(fs * 0.68)}px monospace`;
            c.fillStyle = meta.color;
            c.fillText(`${meta.label}${errPart}${comboPart}`, ccx, midCy);
            c.restore();
          }
        }
      } else {
        // Landscape center bay: top status strip + centered judgement readout
        c.textBaseline = 'top';
        c.font = `600 ${Math.round(fs * 0.54)}px monospace`;
        c.textAlign = 'left';
        c.fillStyle = musicalTime.barParity === 'A' ? '#fbbf24' : '#34d399';
        c.fillText(`BAR ${musicalTime.barParity}`, centerBay.x + lpx, centerBay.y + lpy);

        c.textAlign = 'center';
        c.fillStyle = '#9ca3af';
        c.fillText(
          `B${String(barNum).padStart(2, '0')}·${beatNum}`,
          ccx,
          centerBay.y + lpy,
        );

        c.textAlign = 'right';
        c.fillStyle = '#cbd5e1';
        c.fillText(
          activeSectionLabel ? activeSectionLabel.slice(0, 14) : `${Math.round(propsRef.current.sync.bpm)} BPM`,
          centerBay.x + centerBay.w - lpx,
          centerBay.y + lpy,
        );

        let drewJudgement = false;
        if (curJudgement) {
          const age = performance.now() - curJudgement.atMs;
          if (age < 750) {
            drewJudgement = true;
            const alpha = Math.max(0, 1 - Math.max(0, age - 480) / 270);
            const meta = TIER_HUD_META[curJudgement.tier];
            c.save();
            c.globalAlpha = alpha;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.font = `700 ${Math.round(fs * 0.92)}px monospace`;
            c.fillStyle = meta.color;
            c.fillText(meta.label, ccx, centerBay.y + centerBay.h * 0.5);

            const detailY = centerBay.y + centerBay.h * 0.76;
            const msText =
              curJudgement.offsetMs === null
                ? 'MISS'
                : curJudgement.offsetMs === 0
                  ? '0ms'
                  : `${curJudgement.offsetMs > 0 ? '+' : ''}${curJudgement.offsetMs}ms`;
            const comboText = curJudgement.combo >= 2 ? `${curJudgement.combo} COMBO` : '';
            c.font = `600 ${Math.round(fs * 0.58)}px monospace`;
            c.fillStyle =
              curJudgement.offsetMs !== null && curJudgement.offsetMs < 0
                ? '#7dd3fc'
                : curJudgement.offsetMs !== null && curJudgement.offsetMs > 0
                  ? '#fcd34d'
                  : '#e2e8f0';
            c.fillText(comboText ? `${msText} · ${comboText}` : msText, ccx, detailY);
            c.restore();
          }
        }

        if (!drewJudgement) {
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.font = `600 ${Math.round(fs * 0.54)}px monospace`;
          c.fillStyle = 'rgba(148, 163, 184, 0.48)';
          c.fillText(
            curSimMode === 'input'
              ? 'D · F · J · K  TO STRIKE'
              : curSimMode === 'demo'
                ? 'DEMO AUTO-PLAY'
                : 'SYNC AUTO-PLAY',
            ccx,
            centerBay.y + centerBay.h * 0.6,
          );
        }
      }

      // 5. RIGHT BAY: Stage View Mode (1 Centered / 2 Sidescroll / 3 Crossing) + Mode Badge + K/S/T/H Impulse Meters
      const rpx = fs * 0.625;
      const rpy = fs * 0.48;
      const tileGap = fs * 0.24;
      const topRowY = rightBay.y + rpy;
      const tileH = fs * 1.15;
      const innerW = rightBay.w - rpx * 2;
      const badgeColW = fs * 2.15;
      const viewAreaW = innerW - badgeColW - tileGap;

      // Top row: drawn on Canvas during WebM export/armed preview (live mode uses crisp DOM buttons in Right Bay)
      if (drawCanvasRightTopControls) {
        const viewBtnW = (viewAreaW - tileGap * 2) / 3;
        c.textBaseline = 'middle';
        c.font = `600 ${Math.round(fs * 0.52)}px monospace`;
        STAGE_VIEWS.forEach((v, idx) => {
          const vx = rightBay.x + rpx + idx * (viewBtnW + tileGap);
          const isOn = activeStageView === v.id;
          c.beginPath();
          c.roundRect(vx, topRowY, viewBtnW, tileH, fs * 0.18);
          c.fillStyle = isOn ? '#10b981' : 'rgba(255, 255, 255, 0.05)';
          c.fill();
          c.textAlign = 'center';
          c.fillStyle = isOn ? '#030712' : '#cbd5e1';
          const shortLabel = isPortrait ? v.label.slice(0, 6) : v.label;
          c.fillText(`${v.keyNum} ${shortLabel}`, vx + viewBtnW * 0.5, topRowY + tileH * 0.5);
        });

        const badgeX = rightBay.x + rightBay.w - rpx - badgeColW;
        c.beginPath();
        c.roundRect(badgeX, topRowY, badgeColW, tileH, fs * 0.18);
        c.fillStyle =
          curSimMode === 'demo'
            ? 'rgba(16, 185, 129, 0.18)'
            : curSimMode === 'input'
              ? 'rgba(244, 63, 94, 0.2)'
              : 'rgba(56, 189, 248, 0.18)';
        c.fill();
        c.textAlign = 'center';
        c.font = `700 ${Math.round(fs * 0.5)}px monospace`;
        c.fillStyle =
          curSimMode === 'demo' ? '#6ee7b7' : curSimMode === 'input' ? '#fda4af' : '#7dd3fc';
        c.fillText(
          isExportRender ? `${curSimMode.toUpperCase()} ${Math.min(w, h)}p` : curSimMode.toUpperCase(),
          badgeX + badgeColW * 0.5,
          topRowY + tileH * 0.5,
        );
      }

      // Middle subtle legend row (Mode + Fighter Count)
      const legendY = topRowY + tileH + fs * 0.55;
      if (legendY < rightBay.y + rightBay.h - rpy - fs * 1.15) {
        c.textBaseline = 'middle';
        c.font = `600 ${Math.round(fs * 0.48)}px monospace`;
        c.textAlign = 'left';
        c.fillStyle =
          curSimMode === 'demo' ? '#6ee7b7' : curSimMode === 'input' ? '#fda4af' : '#7dd3fc';
        c.fillText(`STICKMAN · ${curSimMode.toUpperCase()}`, rightBay.x + rpx, legendY);

        c.textAlign = 'right';
        c.fillStyle = '#64748b';
        const cloneLabel =
          curDiff === 'hard'
            ? '3 FIGHTERS'
            : curDiff === 'normal'
              ? '2 FIGHTERS'
              : 'SOLO FIGHTER';
        c.fillText(cloneLabel, rightBay.x + rightBay.w - rpx, legendY);
      }

      // Bottom K / S / T / H Impulse Meters
      const stripTop = rightBay.y + rightBay.h - rpy - fs * 0.92;
      c.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(rightBay.x + rpx, stripTop);
      c.lineTo(rightBay.x + rightBay.w - rpx, stripTop);
      c.stroke();

      const meterY = stripTop + fs * 0.56;
      const meterList = [
        { label: 'K', val: meters.kick, color: '#fbbf24' },
        { label: 'S', val: meters.snare, color: '#34d399' },
        { label: 'T', val: meters.tom, color: '#f472b6' },
        { label: 'H', val: meters.hat, color: '#38bdf8' },
      ];
      const slotGap = fs * 0.36;
      const slotW = (innerW - slotGap * (meterList.length - 1)) / meterList.length;
      c.font = `600 ${Math.round(fs * 0.56)}px monospace`;
      meterList.forEach((m, idx) => {
        const mx = rightBay.x + rpx + idx * (slotW + slotGap);
        c.textAlign = 'left';
        c.fillStyle = m.color;
        c.fillText(m.label, mx, meterY);
        const barX = mx + fs * 0.56;
        const barW = Math.max(6, slotW - fs * 0.56);
        const barH = fs * 0.34;
        c.beginPath();
        c.roundRect(barX, meterY - barH * 0.5, barW, barH, fs * 0.09);
        c.fillStyle = 'rgba(255, 255, 255, 0.1)';
        c.fill();
        if (m.val > 0.01) {
          c.beginPath();
          c.roundRect(barX, meterY - barH * 0.5, barW * Math.min(1, m.val), barH, fs * 0.09);
          c.fillStyle = m.color;
          c.fill();
        }
      });

      c.restore();
    };

    const renderFrame = (
      targetCtx: CanvasRenderingContext2D,
      width: number,
      height: number,
      rawDt: number,
      nowMs: number,
      isExportRender: boolean,
      drawCanvasRightTopControls = isExportRender,
    ) => {
      const nowSec = nowMs / 1000;
      const sim = simRef.current;
      sim.stageDim = { width, height };

      const {
        cues: activeCues,
        roleCues: activeRoleCues,
        sync: activeSync,
        sections: curSections,
        isPlaying: propPlaying,
        difficulty: activeDifficulty,
        simSoundMode: activeMode,
        delayCompensation: activeDelay,
        poseLibrary: activePoseLibrary,
        lastJudgementHudRef: curJudgementRef,
        playScoreRef: curPlayScoreRef,
        onPlaybackTick: curOnPlaybackTick,
      } = propsRef.current;

      const playing = propPlaying || engine.getIsPlaying();
      const activeStageView = stageViewRef.current;
      // In StepSync, both 'demo' and 'sync' auto-sync to the chart; only 'input' is manual keyboard Playtest.
      const isAutoPlay = activeMode !== 'input';
      const fighterPlayMode: PlayMode = isAutoPlay ? 'demo' : 'input';

      let audioTime = engine.getCurrentTime();
      const buf = engine.getBuffer();
      if (buf && engine.getLoop()) {
        audioTime = audioTime % buf.duration;
      }

      // Tick shared StepSync scoring & Demo auto-play / Input miss detection
      curOnPlaybackTick?.(audioTime);

      const layout = getStickmanFloorLayout(width, height);
      const R = layout.circleRadius;
      const cy = layout.cy;
      const arenaHeight = layout.floorTopY;
      const unit = R / 152;
      const activeTuning: TuningConfig = { ...DEFAULT_TUNING, circleRadius: R };

      const musicalTime = getMusicalTime(audioTime, activeSync);
      const activeSection = getSectionAtBeat(curSections, musicalTime.beatFloat);
      const vfxDt = rawDt * (playing ? 1.0 : 0.7);
      const anticipationSec = Math.max(0.04, Math.min(0.2, activeTuning.anticipationMs / 1000));

      const sidescrollMeta =
        activeStageView === 'sidescroll'
          ? getSidescrollStageMeta(width, arenaHeight, R)
          : null;
      const defaultCx = sidescrollMeta ? sidescrollMeta.cx : width / 2;

      // Decay dashboard percussion meters smoothly
      const meterDecay = Math.exp(-rawDt * 8.5);
      sim.bandMeters.kick *= meterDecay;
      sim.bandMeters.snare *= meterDecay;
      sim.bandMeters.tom *= meterDecay;
      sim.bandMeters.hat *= meterDecay;
      sim.hatAGlow *= Math.exp(-rawDt * 7.5);
      sim.hatBGlow *= Math.exp(-rawDt * 7.5);

      // Handle seek / loop jump cleanly
      const bigTimeJump =
        audioTime < sim.lastAudioTime - 0.12 || audioTime - sim.lastAudioTime > 0.6;
      if (bigTimeJump) {
        sim.resolvedIds.clear();
        sim.missedIds.clear();
        sim.kiTriggeredChords.clear();
        sim.lastKiTime = -10;
        sim.lastWhiteHitTime = -999;
        sim.impacts = [];
        sim.shards = [];
        sim.kiBursts = [];
        sim.cloneStates.paleBlue = makeEmptyCloneState(defaultCx);
        sim.cloneStates.deepBlue = makeEmptyCloneState(defaultCx);
        const jumpFacing = activeStageView === 'sidescroll' ? 1 : undefined;
        paleBlueAnimatorRef.current.reset(defaultCx, cy, R, jumpFacing);
        deepBlueAnimatorRef.current.reset(defaultCx, cy, R, jumpFacing);
        for (const c of activeCues) {
          if (c.time < audioTime - 0.02) {
            sim.resolvedIds.add(c.id);
          }
        }
      }

      let cx = defaultCx;
      let whiteCx = defaultCx;
      let crossingDir: 1 | -1 = 1;
      let whiteDashIntensity = 0;

      if (activeStageView === 'crossing') {
        const barMeta = getCrossingBarMeta(
          musicalTime.barParity,
          width,
          R,
          activeTuning.flipStartingSides,
        );
        crossingDir = barMeta.dir;

        if (
          bigTimeJump ||
          !sim.crossingDash.initialized ||
          Math.abs(sim.crossingDash.lastWidth - width) > 4
        ) {
          resetArenaState(audioTime, width, height);
        }

        if (musicalTime.barIndex !== sim.crossingDash.barIndex) {
          sim.crossingDash.barIndex = musicalTime.barIndex;
          if (Math.abs(sim.crossingDash.currentX - barMeta.startX) > Math.max(54, width * 0.18)) {
            sim.crossingDash.fromX = sim.crossingDash.currentX;
            sim.crossingDash.toX = barMeta.startX;
            sim.crossingDash.startTime = audioTime;
            sim.crossingDash.wallStartTime = nowSec;
            sim.crossingDash.duration = 0.155;
            sim.crossingDash.lastScheduledChordId = -1;
          }
        }
        if (musicalTime.barIndex !== sim.whiteDash.barIndex) {
          sim.whiteDash.barIndex = musicalTime.barIndex;
          sim.whiteDash.lastAttackSpanPx = 0;
          if (Math.abs(sim.whiteDash.currentX - barMeta.startX) > Math.max(54, width * 0.18)) {
            sim.whiteDash.fromX = sim.whiteDash.currentX;
            sim.whiteDash.toX = barMeta.startX;
            sim.whiteDash.startTime = audioTime;
            sim.whiteDash.wallStartTime = nowSec;
            sim.whiteDash.duration = 0.155;
            sim.whiteDash.lastScheduledChordId = -1;
          }
        }

        if (playing && isAutoPlay) {
          const nextAllCue = findNextUnresolvedCue(activeCues, audioTime, sim.resolvedIds);
          if (nextAllCue) {
            const gap =
              nextAllCue.prevChordTime !== null ? nextAllCue.time - nextAllCue.prevChordTime : 0.35;
            const dashDur = Math.max(0.055, Math.min(0.105, gap * 0.42));
            if (
              nextAllCue.time - audioTime <= dashDur &&
              sim.crossingDash.lastScheduledChordId !== nextAllCue.chordId
            ) {
              const targetCx = getCrossingCueTargetCx(
                nextAllCue,
                width,
                R,
                activeTuning.flipStartingSides,
              ).hitCx;
              sim.crossingDash.fromX = sim.crossingDash.currentX;
              sim.crossingDash.toX = targetCx;
              sim.crossingDash.startTime = nextAllCue.time - dashDur;
              sim.crossingDash.wallStartTime = nowSec;
              sim.crossingDash.duration = dashDur;
              sim.crossingDash.lastScheduledChordId = nextAllCue.chordId;
            }
          }

          const nextWhiteCue = findNextUnresolvedCue(
            activeRoleCues.white,
            audioTime,
            sim.resolvedIds,
          );
          if (nextWhiteCue) {
            const wGap =
              nextWhiteCue.prevChordTime !== null
                ? nextWhiteCue.time - nextWhiteCue.prevChordTime
                : 0.35;
            const wDashDur = Math.max(0.055, Math.min(0.105, wGap * 0.42));
            if (
              nextWhiteCue.time - audioTime <= wDashDur &&
              sim.whiteDash.lastScheduledChordId !== nextWhiteCue.chordId
            ) {
              const wTargetCx = getCrossingCueTargetCx(
                nextWhiteCue,
                width,
                R,
                activeTuning.flipStartingSides,
              ).hitCx;
              sim.whiteDash.fromX = sim.whiteDash.currentX;
              sim.whiteDash.toX = wTargetCx;
              sim.whiteDash.startTime = nextWhiteCue.time - wDashDur;
              sim.whiteDash.wallStartTime = nowSec;
              sim.whiteDash.duration = wDashDur;
              sim.whiteDash.lastAttackSpanPx = Math.abs(wTargetCx - sim.whiteDash.currentX);
              sim.whiteDash.lastScheduledChordId = nextWhiteCue.chordId;
            }
          }
        }

        stepDashTrack(sim.crossingDash, audioTime, nowSec, playing);
        whiteDashIntensity = stepDashTrack(sim.whiteDash, audioTime, nowSec, playing);
        cx = sim.crossingDash.currentX;
        whiteCx = sim.whiteDash.currentX;
      }

      // Demo auto-hits, 3-drum Ki Explosions, and Input/Sync miss stumble detection
      if (playing) {
        const evalTime = audioTime - activeDelay;
        const scanStart = Math.max(0, sim.lastAudioTime - 0.25);
        const scanEnd = audioTime + 0.012;

        let lo = 0;
        let hi = activeCues.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (activeCues[mid].time < scanStart) lo = mid + 1;
          else hi = mid;
        }

        for (let i = lo; i < activeCues.length && activeCues[i].time <= scanEnd; i++) {
          const cue = activeCues[i];

          if (isAutoPlay && cue.time <= audioTime && !sim.resolvedIds.has(cue.id)) {
            sim.resolvedIds.add(cue.id);
            bumpBandMeter(cue.band, cue.energy);

            const cueCx =
              activeStageView === 'crossing'
                ? getCrossingCueTargetCx(cue, width, R, activeTuning.flipStartingSides).hitCx
                : cx;

            spawnCueShatter(
              cueCx,
              cy,
              R,
              cue.angleRad,
              cue.band,
              cue.energy,
              sidescrollMeta
                ? { x: sidescrollMeta.receptorX, y: cy + sidescrollMeta.laneOffsets[cue.band] }
                : undefined,
            );

            const cueRole = activeDifficulty === 'easy' ? 'white' : (cue.fighterRole ?? 'white');
            if (cue.isKiExplosion && !sim.kiTriggeredChords.has(cue.chordId)) {
              sim.kiTriggeredChords.add(cue.chordId);
              sim.lastWhiteHitTime = cue.time;
              triggerKiExplosion(cueCx, cy, R, cue.time, nowSec);
            } else if (cueRole === 'white') {
              sim.lastWhiteHitTime = cue.time;
              animatorRef.current.triggerImpactRecoil(
                cue.angleRad,
                cue.band === 'kick' ? 1.15 : cue.band === 'hat' ? 0.4 : 0.8,
              );
            } else {
              const cs = sim.cloneStates[cueRole];
              cs.lastHitTime = cue.time;
              cs.lastHitNextGap =
                cue.nextChordTime !== null ? cue.nextChordTime - cue.time : 9.9;
              const anim =
                cueRole === 'paleBlue' ? paleBlueAnimatorRef.current : deepBlueAnimatorRef.current;
              anim.triggerImpactRecoil(
                cue.angleRad,
                cue.band === 'kick' ? 1.05 : cue.band === 'hat' ? 0.35 : 0.72,
              );
            }
          }

          if (
            !isAutoPlay &&
            evalTime - cue.time > 0.18 &&
            !sim.resolvedIds.has(cue.id) &&
            !sim.missedIds.has(cue.id)
          ) {
            sim.missedIds.add(cue.id);
            animatorRef.current.triggerStumble(Math.cos(cue.angleRad) < 0 ? -1 : 1);
          }
        }
      }

      sim.lastAudioTime = audioTime;

      // Advance VFX particles
      for (let i = sim.impacts.length - 1; i >= 0; i--) {
        sim.impacts[i].age += vfxDt;
        if (sim.impacts[i].age >= sim.impacts[i].maxAge) sim.impacts.splice(i, 1);
      }
      for (let i = sim.kiBursts.length - 1; i >= 0; i--) {
        sim.kiBursts[i].age += vfxDt;
        if (sim.kiBursts[i].age >= sim.kiBursts[i].maxAge) sim.kiBursts.splice(i, 1);
      }
      for (let i = sim.shards.length - 1; i >= 0; i--) {
        const s = sim.shards[i];
        s.age += vfxDt;
        if (s.age >= s.maxAge) {
          sim.shards.splice(i, 1);
          continue;
        }
        s.x += s.vx * vfxDt;
        s.y += s.vy * vfxDt;
        s.vx *= Math.exp(-vfxDt * 4.5);
        s.vy = s.vy * Math.exp(-vfxDt * 4.5) + 180 * vfxDt;
        s.rot += s.vRot * vfxDt;
      }

      if (sim.manualStrikes.length > 24) {
        sim.manualStrikes = sim.manualStrikes.filter((m) => audioTime - m.time < 0.4);
      }

      // Evaluate main White fighter
      const wideKickDash =
        activeStageView === 'crossing' &&
        sim.whiteDash.lastAttackSpanPx >= Math.max(108, width * 0.13);
      const skeleton = animatorRef.current.evaluate({
        cx: whiteCx,
        ringCx: activeStageView === 'crossing' ? whiteCx : cx,
        cy,
        audioTime,
        dt: rawDt,
        playbackRate: 1.0,
        bpm: activeSync.bpm,
        musicalTime,
        cues: activeRoleCues.white,
        manualStrikes: sim.manualStrikes,
        mode: fighterPlayMode,
        stageView: activeStageView,
        crossingDir,
        crossingDash: whiteDashIntensity,
        wideDashActive: wideKickDash,
        freezeToVanish: false,
        fighterRole: 'white',
        poseLibrary: activePoseLibrary,
        tuning: activeTuning,
        isPlaying: playing,
      });

      // Evaluate Pale Blue & Deep Blue Shadow Clones
      const activeClonesRender: ShadowCloneRenderItem[] = [];
      const enabledCloneRoles: Array<'deepBlue' | 'paleBlue'> =
        activeDifficulty === 'hard'
          ? ['deepBlue', 'paleBlue']
          : activeDifficulty === 'normal'
            ? ['paleBlue']
            : [];

      for (const role of enabledCloneRoles) {
        const cs = sim.cloneStates[role];
        const roleCueList = activeRoleCues[role];
        const anim =
          role === 'paleBlue' ? paleBlueAnimatorRef.current : deepBlueAnimatorRef.current;

        if (cs.manualStrikes.length > 16) {
          cs.manualStrikes = cs.manualStrikes.filter((m) => audioTime - m.time < 0.5);
        }

        const maxSpawnScan = isAutoPlay ? Math.max(anticipationSec * 2.5 + 0.05, 0.48) : 0;
        const candidateCue =
          playing && maxSpawnScan > 0
            ? findCueInWindow(
                roleCueList,
                Math.max(sim.lastKiTime + 0.04, audioTime - 0.02),
                audioTime + maxSpawnScan,
                sim.resolvedIds,
              )
            : null;
        let imminentCue: MappedCue | null = null;
        let cloneDashDur = activeStageView === 'crossing' ? 0.085 : 0.095;
        if (candidateCue) {
          if (isAutoPlay) {
            const customDef =
              activePoseLibrary?.performers?.[role]?.strikes?.[candidateCue.strikeStyle];
            const windupMult =
              customDef && (customDef.customized || customDef.isCustom)
                ? Math.max(0.35, Math.min(2.5, customDef.windupHoldScale))
                : 1.0;
            const basePre =
              candidateCue.band === 'hat'
                ? Math.max(0.075, Math.min(anticipationSec * 0.82, 0.15))
                : candidateCue.strikeStyle === 'axeDropKick'
                  ? Math.max(anticipationSec * 1.25, 0.12)
                  : anticipationSec;
            const cueWindupPre = basePre * windupMult;
            const willFreshSplit =
              !cs.visible || cs.suppressed || (cs.isFadingOut && cs.vanishProgress >= 0.5);
            const wakePre = willFreshSplit
              ? Math.max(0.06, cueWindupPre - 0.004)
              : Math.max(0.055, Math.min(cueWindupPre - 0.004, 0.105));
            const remainingPre = candidateCue.time - audioTime;
            if (remainingPre <= wakePre) {
              imminentCue = candidateCue;
              cloneDashDur = willFreshSplit
                ? Math.max(0.055, Math.min(0.22, remainingPre - 0.012))
                : Math.max(0.055, remainingPre - 0.01);
            }
          } else {
            imminentCue = candidateCue;
          }
        }

        if (imminentCue && cs.lastScheduledChordId !== imminentCue.chordId) {
          const targetX =
            activeStageView === 'crossing'
              ? getCrossingCueTargetCx(imminentCue, width, R, activeTuning.flipStartingSides).hitCx
              : sidescrollMeta
                ? getSidescrollCloneTargetX(role, imminentCue, sidescrollMeta.cx, unit)
                : getCenteredCloneTargetX(role, imminentCue, width / 2, unit);
          activateCloneFromWhite(
            role,
            targetX,
            whiteCx,
            cy,
            R,
            audioTime,
            nowSec,
            cloneDashDur,
            imminentCue.chordId,
            imminentCue.time - 0.001,
            skeleton.facing,
          );
        }

        if (!cs.visible) {
          cs.currentX = whiteCx;
          cs.toX = whiteCx;
          cs.fromX = whiteCx;
          continue;
        }

        if (cs.suppressed) {
          cs.toX = whiteCx;
        }

        let cloneDashIntensity = 0;
        if (cs.duration > 0.001) {
          const elapsed = playing ? audioTime - cs.startTime : nowSec - cs.wallStartTime;
          const u = Math.max(0, Math.min(1, elapsed / cs.duration));
          const eased = 1 - Math.pow(1 - u, 4);
          cs.currentX = cs.fromX + (cs.toX - cs.fromX) * eased;
          if (u < 1 && Math.abs(cs.toX - cs.fromX) > 6) {
            const sign = cs.toX >= cs.fromX ? 1 : -1;
            cloneDashIntensity = sign * Math.pow(1 - u, 1.35);
          } else {
            cs.currentX = cs.toX;
            cs.duration = 0;
          }
        } else {
          cs.currentX = cs.toX;
        }

        const cloneSkel = anim.evaluate({
          cx: cs.currentX,
          ringCx: activeStageView === 'crossing' ? cs.currentX : cx,
          cy,
          audioTime,
          dt: rawDt,
          playbackRate: 1.0,
          bpm: activeSync.bpm,
          musicalTime,
          cues: cs.suppressed ? [] : roleCueList,
          manualStrikes: cs.suppressed ? [] : cs.manualStrikes,
          mode: fighterPlayMode,
          stageView: activeStageView,
          crossingDir,
          crossingDash: activeStageView === 'crossing' ? cloneDashIntensity : 0,
          wideDashActive: false,
          freezeToVanish: true,
          minCueTime: cs.activeFromTime,
          fighterRole: role,
          poseLibrary: activePoseLibrary,
          tuning: activeTuning,
          isPlaying: playing,
        });

        const beatSec = 60 / Math.max(40, activeSync.bpm || 120);
        const sixteenthSec = beatSec * 0.25;
        const soloHoldDur = Math.max(0.24, Math.min(0.4, beatSec * 0.44));
        const timeSinceLastHit = audioTime - cs.lastHitTime;
        const comboHoldActive =
          cs.lastHitNextGap <= Math.max(0.45, beatSec * 0.78) &&
          timeSinceLastHit >= -0.02 &&
          timeSinceLastHit <= cs.lastHitNextGap + 0.08;
        const soloHoldActive =
          cs.lastHitTime > -900 && timeSinceLastHit >= -0.02 && timeSinceLastHit < soloHoldDur;
        const manualHoldActive = cs.manualStrikes.some(
          (m) => audioTime - m.time >= -0.02 && audioTime - m.time < soloHoldDur,
        );
        const preHitActive =
          cs.duration > 0.001 ||
          Boolean(imminentCue) ||
          cloneSkel.activeStrikes.some(
            (st) => st.phase === 'chamber' || st.phase === 'smear' || st.phase === 'snap',
          );

        const hasActiveWork =
          !cs.suppressed &&
          (preHitActive || comboHoldActive || soloHoldActive || manualHoldActive);

        if (cs.suppressed) {
          cs.isFadingOut = true;
          cs.vanishProgress = Math.min(1, cs.vanishProgress + rawDt * 7.5);
          if (cs.vanishProgress >= 1 && cs.duration <= 0.001) {
            cs.visible = false;
            cs.isFadingOut = false;
            cs.vanishProgress = 0;
            cs.lastHitTime = -999;
            cs.lastHitNextGap = 9.9;
            cs.activeFromTime = Infinity;
            cs.manualStrikes = [];
          }
        } else if (hasActiveWork) {
          cs.isFadingOut = false;
          cs.vanishProgress = 0;
        } else {
          cs.isFadingOut = true;
          cs.vanishProgress = Math.min(1, cs.vanishProgress + rawDt * 4.5);
          if (cs.vanishProgress >= 1) {
            cs.visible = false;
            cs.isFadingOut = false;
            cs.vanishProgress = 0;
            cs.lastHitTime = -999;
            cs.lastHitNextGap = 9.9;
            cs.activeFromTime = Infinity;
            cs.manualStrikes = [];
          }
        }

        if (cs.visible) {
          const cloneTier = computeFighterColorTier(
            cloneSkel,
            cs.lastHitTime,
            audioTime,
            sixteenthSec,
            cs.vanishProgress,
            cs.isFadingOut,
          );
          activeClonesRender.push({
            role,
            skeleton: cloneSkel,
            tier: cloneTier,
            drawRank: cs.suppressed ? -10 : undefined,
          });
        }
      }

      const whiteBeatSec = 60 / Math.max(40, activeSync.bpm || 120);
      const whiteTier = computeFighterColorTier(
        skeleton,
        sim.lastWhiteHitTime,
        audioTime,
        whiteBeatSec * 0.25,
      );

      // Clip arena rendering cleanly to the upper stage above the floor, then draw the floor dashboard underneath
      targetCtx.save();
      targetCtx.fillStyle = '#0B0E14';
      targetCtx.fillRect(0, 0, width, height);

      // Draw dashboard floor FIRST beneath the stickman's ground shadow & feet? No —
      // draw stage first in [0 .. floorTopY + 12] so background/rails stay cleanly above the deck,
      // then draw the solid dashboard floor at floorTopY, and let the fighter's ground contact rest cleanly on the sill!
      targetCtx.save();
      targetCtx.beginPath();
      targetCtx.rect(0, 0, width, layout.floorTopY + 8);
      targetCtx.clip();

      renderStage({
        ctx: targetCtx,
        width,
        height: arenaHeight,
        cx,
        cy,
        audioTime,
        musicalTime,
        skeleton,
        whiteTier,
        clones: activeClonesRender,
        kiBursts: sim.kiBursts,
        cues: activeCues,
        resolvedCueIds: sim.resolvedIds,
        missedCueIds: sim.missedIds,
        impacts: sim.impacts,
        shards: sim.shards,
        judgmentPopup: null,
        combo: curPlayScoreRef?.current?.combo ?? 0,
        mode: fighterPlayMode,
        stageView: activeStageView,
        sync: activeSync,
        tuning: activeTuning,
        fps: sim.fpsSmooth,
        hideFloorBarLabels: true,
        hideSkyJudgmentPopup: true,
      });
      targetCtx.restore();

      // Solid Screensaver Dashboard as the Stickman's Floor
      drawDashboardFloor(
        targetCtx,
        width,
        height,
        layout,
        musicalTime,
        activeSection?.label ?? '',
        activeDifficulty,
        activeMode,
        activeStageView,
        curPlayScoreRef?.current,
        curJudgementRef?.current,
        sim.bandMeters,
        sim.hatAGlow,
        sim.hatBGlow,
        isExportRender,
        drawCanvasRightTopControls,
      );

      targetCtx.restore();
    };

    const tick = (nowMs: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - prevNow) / 1000));
      prevNow = nowMs;
      simRef.current.fpsSmooth = simRef.current.fpsSmooth * 0.92 + (1 / rawDt) * 0.08;

      const container = containerRef.current;
      const exportSess = exportSessionRef.current;
      const exporting = Boolean(exportSess?.active);

      if (container) {
        const rect = container.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cssW = Math.max(320, Math.round(rect.width));
        const cssH = Math.max(240, Math.round(rect.height));

        // Keep --dash-fs synced with drawDashboardFloor's fs formula in CSS pixels for Right Bay DOM controls
        const cssLayout = getStickmanFloorLayout(cssW, cssH);
        const dashFs = Math.min(cssLayout.leftBay.w / 196, cssLayout.leftBay.h / 104) * 16;
        const dashFsRounded = `${dashFs.toFixed(2)}px`;
        if (container.style.getPropertyValue('--dash-fs') !== dashFsRounded) {
          container.style.setProperty('--dash-fs', dashFsRounded);
        }

        const targetPixelW = exporting && exportSess ? exportSess.width : Math.round(cssW * dpr);
        const targetPixelH = exporting && exportSess ? exportSess.height : Math.round(cssH * dpr);
        const nextPortrait = targetPixelH > targetPixelW * 1.05;
        if (isPortraitViewRef.current !== nextPortrait) {
          isPortraitViewRef.current = nextPortrait;
          setIsPortraitView(nextPortrait);
        }

        if (exporting && exportSess) {
          if (canvas.width !== exportSess.width || canvas.height !== exportSess.height) {
            canvas.width = exportSess.width;
            canvas.height = exportSess.height;
          }
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          renderFrame(ctx, exportSess.width, exportSess.height, rawDt, nowMs, !exportSess.armed, true);
        } else {
          if (canvas.width !== targetPixelW || canvas.height !== targetPixelH) {
            canvas.width = targetPixelW;
            canvas.height = targetPixelH;
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderFrame(ctx, cssW, cssH, rawDt, nowMs, false, false);
        }
      }

      // Copy exact frame to WebM capture canvas once recording is active
      if (exportSess?.active && !exportSess.armed) {
        const expCanvas = exportCanvasRef.current;
        if (expCanvas) {
          const expCtx = expCanvas.getContext('2d', { alpha: false });
          if (expCtx) {
            expCtx.drawImage(canvas, 0, 0, exportSess.width, exportSess.height);
          }
        }

        if (!exportSess.finishing && exportSess.startedPlaybackAtMs > 0) {
          const currentTime = engine.getCurrentTime();
          const elapsed = Math.min(exportSess.durationSec, Math.max(0, currentTime));
          if (nowMs - exportSess.lastProgressUiMs > 180) {
            exportSess.lastProgressUiMs = nowMs;
            propsRef.current.onWebmExportStateChange?.({
              status: 'recording',
              elapsedSec: elapsed,
              durationSec: exportSess.durationSec,
              error: null,
              lastFileName: null,
            });
          }

          const pastGraceWindow = performance.now() - exportSess.startedPlaybackAtMs > 300;
          const reachedEnd =
            exportSess.durationSec > 0 && currentTime >= exportSess.durationSec - 0.035;
          const stoppedNaturally = pastGraceWindow && !engine.getIsPlaying();

          if (reachedEnd || stoppedNaturally) {
            exportSess.finishing = true;
            propsRef.current.onWebmExportStateChange?.({
              status: 'finalizing',
              elapsedSec: exportSess.durationSec,
              durationSec: exportSess.durationSec,
              error: null,
              lastFileName: null,
            });
            exportSess.finishTimerId = window.setTimeout(() => {
              const s = exportSessionRef.current;
              if (s?.recorder && s.recorder.state !== 'inactive') {
                s.recorder.stop();
              }
            }, 180);
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      const sess = exportSessionRef.current;
      if (sess?.active) {
        sess.cancelled = true;
        sess.armed = false;
        if (sess.finishTimerId !== null) {
          window.clearTimeout(sess.finishTimerId);
          sess.finishTimerId = null;
        }
        if (sess.recorder && sess.recorder.state !== 'inactive') {
          sess.recorder.stop();
        } else {
          sess.active = false;
          exportSessionRef.current = null;
          engine.setLoop(sess.prevLoop);
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wire imperative WebM export handle (identical UX to Screensaver: arm -> Press space to begin -> record -> save)
  useEffect(() => {
    const nextFrame = () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });

    const handle: ScreensaverExportHandle = {
      startDemoWebmExport: async (options) => {
        const {
          songDurationSec: propDur,
          onBeforeDemoExportStart: beforeStart,
          onWebmExportStateChange: setState,
          exportWidth: curExportW,
          exportHeight: curExportH,
        } = propsRef.current;

        if (exportSessionRef.current?.active) return;

        if (
          typeof MediaRecorder === 'undefined' ||
          typeof HTMLCanvasElement.prototype.captureStream !== 'function'
        ) {
          setState?.({
            status: 'idle',
            elapsedSec: 0,
            durationSec: 0,
            error: 'Browser does not support Canvas WebM MediaRecorder export.',
            lastFileName: null,
          });
          return;
        }

        const exportW = normalizeExportDimension(options?.width ?? curExportW, 1280, 320, 3840);
        const exportH = normalizeExportDimension(options?.height ?? curExportH, 720, 240, 2160);

        const supportedMime =
          [
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=vp8,opus',
            'video/webm;codecs=vp9',
            'video/webm;codecs=vp8',
            'video/webm',
          ].find((t) => MediaRecorder.isTypeSupported(t)) || 'video/webm';

        let expCanvas = exportCanvasRef.current;
        if (!expCanvas) {
          expCanvas = document.createElement('canvas');
          exportCanvasRef.current = expCanvas;
        }
        expCanvas.width = exportW;
        expCanvas.height = exportH;

        const prevLoop = engine.getLoop();
        const buf = engine.getBuffer();
        const exportDuration =
          buf && buf.duration > 0 ? buf.duration : Math.max(1, propDur || engine.getDuration());

        engine.pause();
        engine.setLoop(false);
        engine.seek(0);
        beforeStart?.();
        clearTransientSimState(0, exportW, exportH);

        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl && activeEl !== document.body && typeof activeEl.blur === 'function') {
          activeEl.blur();
        }

        const chunks: Blob[] = [];
        const session: NonNullable<typeof exportSessionRef.current> = {
          active: true,
          armed: true,
          finishing: false,
          cancelled: false,
          recorder: null,
          videoStream: null,
          chunks,
          mimeType: supportedMime,
          prevLoop,
          durationSec: exportDuration,
          width: exportW,
          height: exportH,
          outFileName: '',
          startedPlaybackAtMs: 0,
          lastProgressUiMs: 0,
          finishTimerId: null,
        };

        session.beginCaptureFn = async () => {
          if (!session.active || !session.armed || session.cancelled) return;
          session.armed = false;
          setIsArmedToRecord(false);

          const {
            simSoundMode: activeMode,
            fileName: trackName,
            onBeforeDemoExportStart: onBeginReset,
            onWebmExportStateChange: onExportState,
          } = propsRef.current;

          const baseName = (trackName || 'stickman')
            .replace(/\.[^/.]+$/, '')
            .replace(/[^a-zA-Z0-9._-]+/g, '_');
          session.outFileName = `${baseName}_stickman_${activeMode}_${exportW}x${exportH}.webm`;

          engine.pause();
          engine.setLoop(false);
          engine.seek(0);
          onBeginReset?.();
          clearTransientSimState(0, exportW, exportH);

          onExportState?.({
            status: 'recording',
            elapsedSec: 0,
            durationSec: exportDuration,
            error: null,
            lastFileName: null,
          });

          await nextFrame();
          await nextFrame();

          if (!exportSessionRef.current || exportSessionRef.current !== session || session.cancelled) {
            return;
          }

          const audioStream = engine.getCaptureAudioStream();
          const videoStream = expCanvas!.captureStream(60);
          session.videoStream = videoStream;

          const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
          if (audioStream) {
            tracks.push(...audioStream.getAudioTracks());
          }
          const combinedStream = new MediaStream(tracks);

          const targetVideoBitrate = Math.max(
            4_000_000,
            Math.min(18_000_000, Math.round(((exportW * exportH) / (1280 * 720)) * 7_500_000)),
          );

          let recorder: MediaRecorder;
          try {
            recorder = new MediaRecorder(combinedStream, {
              mimeType: supportedMime,
              videoBitsPerSecond: targetVideoBitrate,
              audioBitsPerSecond: 192_000,
            });
          } catch {
            try {
              recorder = new MediaRecorder(combinedStream, { mimeType: supportedMime });
            } catch {
              recorder = new MediaRecorder(combinedStream);
            }
          }
          session.recorder = recorder;

          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              session.chunks.push(ev.data);
            }
          };

          recorder.onstop = () => {
            if (session.finishTimerId !== null) {
              window.clearTimeout(session.finishTimerId);
              session.finishTimerId = null;
            }
            session.videoStream?.getVideoTracks().forEach((t) => t.stop());
            session.active = false;
            session.armed = false;
            if (exportSessionRef.current === session) {
              exportSessionRef.current = null;
            }
            setIsArmedToRecord(false);
            setActiveExportSize(null);

            engine.pause();
            engine.setLoop(session.prevLoop);

            if (!session.cancelled && session.chunks.length > 0) {
              const blob = new Blob(session.chunks, {
                type: recorder.mimeType || session.mimeType || 'video/webm',
              });
              triggerBlobDownload(blob, session.outFileName);
              propsRef.current.onWebmExportStateChange?.({
                status: 'idle',
                elapsedSec: 0,
                durationSec: session.durationSec,
                error: null,
                lastFileName: session.outFileName,
              });
            } else {
              propsRef.current.onWebmExportStateChange?.({
                status: 'idle',
                elapsedSec: 0,
                durationSec: 0,
                error: null,
                lastFileName: null,
              });
            }
          };

          recorder.onerror = () => {
            session.cancelled = true;
            propsRef.current.onWebmExportStateChange?.({
              status: 'idle',
              elapsedSec: 0,
              durationSec: 0,
              error: 'WebM encoding failed during capture.',
              lastFileName: null,
            });
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
          };

          recorder.start(250);
          session.startedPlaybackAtMs = performance.now();
          engine.play();
        };

        exportSessionRef.current = session;
        setActiveExportSize({ width: exportW, height: exportH });
        setIsArmedToRecord(true);
        setState?.({
          status: 'armed',
          elapsedSec: 0,
          durationSec: exportDuration,
          error: null,
          lastFileName: null,
        });
      },
      stopAndSaveDemoWebmExport: () => {
        const sess = exportSessionRef.current;
        if (!sess || !sess.active || sess.armed) return;
        sess.finishing = true;
        if (sess.finishTimerId !== null) {
          window.clearTimeout(sess.finishTimerId);
          sess.finishTimerId = null;
        }
        propsRef.current.onWebmExportStateChange?.({
          status: 'finalizing',
          elapsedSec: Math.min(sess.durationSec, engine.getCurrentTime()),
          durationSec: sess.durationSec,
          error: null,
          lastFileName: null,
        });
        if (sess.recorder && sess.recorder.state !== 'inactive') {
          sess.recorder.stop();
        }
      },
      cancelDemoWebmExport: () => {
        const sess = exportSessionRef.current;
        if (!sess || !sess.active) return;
        sess.cancelled = true;
        sess.finishing = true;
        sess.armed = false;
        if (sess.finishTimerId !== null) {
          window.clearTimeout(sess.finishTimerId);
          sess.finishTimerId = null;
        }
        if (sess.recorder && sess.recorder.state !== 'inactive') {
          sess.recorder.stop();
        } else {
          sess.active = false;
          exportSessionRef.current = null;
          setIsArmedToRecord(false);
          setActiveExportSize(null);
          engine.pause();
          engine.setLoop(sess.prevLoop);
          propsRef.current.onWebmExportStateChange?.({
            status: 'idle',
            elapsedSec: 0,
            durationSec: 0,
            error: null,
            lastFileName: null,
          });
        }
      },
    };

    if (exportHandleRef) {
      exportHandleRef.current = handle;
    }
    return () => {
      if (exportHandleRef && exportHandleRef.current === handle) {
        exportHandleRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportHandleRef]);

  const isFullView = isFullscreen || isFillTab;
  const targetPreviewSize =
    activeExportSize ??
    (exportHeight > exportWidth * 1.05 ? { width: exportWidth, height: exportHeight } : null);
  const isPortraitPreview = Boolean(
    !isFullView && targetPreviewSize && targetPreviewSize.height > targetPreviewSize.width * 1.05,
  );

  return (
    <div
      ref={containerRef}
      style={
        !isFullView && targetPreviewSize
          ? { aspectRatio: `${targetPreviewSize.width} / ${targetPreviewSize.height}` }
          : undefined
      }
      className={cn(
        'overflow-hidden bg-[#0B0E14] select-none',
        isFullscreen
          ? 'relative h-screen w-screen'
          : isFillTab
            ? 'fixed inset-0 z-50 h-screen w-screen'
            : isPortraitPreview
              ? 'relative h-[min(74vh,640px)] max-w-full mx-auto'
              : activeExportSize
                ? 'relative w-full min-h-[420px]'
                : 'relative w-full aspect-[16/10] min-h-[420px]',
      )}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full block"
        aria-label="Stickman Rhythm Arena with Dashboard Floor"
      />

      {/* Armed WebM Recording Gate Prompt (DOM-only, never burned into recorded video) */}
      {isArmedToRecord && (
        <div className="pointer-events-none absolute inset-x-0 top-[16%] z-20 flex flex-col items-center justify-center px-4 text-center">
          <div className="px-4 py-2 rounded-sm bg-black/75 border border-emerald-400/45 shadow-lg">
            <div className="text-sm font-mono font-bold tracking-wider uppercase text-emerald-300">
              Press space to begin
            </div>
            <div className="mt-0.5 text-xs font-mono text-gray-300">
              Mode: {simSoundMode.toUpperCase()} · {stageView.toUpperCase()}
              {activeExportSize ? ` · ${activeExportSize.width}×${activeExportSize.height}` : ''}
            </div>
          </div>
        </div>
      )}

      {/* Right Dashboard Bay Interactive Controls: Stage View Switcher + Fill Tab & Fullscreen (hidden during export) */}
      {!activeExportSize && (
        <div
          style={{ fontSize: 'var(--dash-fs, 16px)' }}
          className={cn(
            'pointer-events-none absolute z-10 flex flex-col justify-start px-[0.625em] py-[0.48em] font-mono tabular-nums overflow-hidden',
            isPortraitView
              ? 'left-[51.4%] right-[3.2%] top-[86.2%] bottom-[2.2%]'
              : 'left-[66.5%] right-[3%] top-[74.8%] bottom-[3%]',
          )}
        >
          <div className="pointer-events-auto flex items-center gap-[0.24em] h-[1.15em]">
            <div className="grid grid-cols-3 gap-[0.24em] flex-1 min-w-0 h-full">
              {STAGE_VIEWS.map((v) => {
                const isOn = stageView === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setStageView(v.id)}
                    title={`Switch Stickman view to ${v.label} (Key ${v.keyNum})`}
                    aria-label={`${v.label} stage view`}
                    className={cn(
                      'h-full px-[0.25em] rounded-[0.18em] text-[0.52em] font-semibold leading-none transition-colors truncate flex items-center justify-center',
                      isOn
                        ? 'bg-emerald-500 text-gray-950'
                        : 'bg-white/[0.05] text-slate-300 hover:text-white hover:bg-white/[0.12]',
                    )}
                  >
                    {v.keyNum} {isPortraitView ? v.label.slice(0, 6) : v.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-[0.2em] shrink-0 h-full">
              <button
                type="button"
                aria-pressed={isFillTab}
                onClick={toggleFillTab}
                title={isFillTab ? 'Exit Fill Browser Tab (Esc)' : 'Fill Available Browser Tab Area'}
                aria-label={isFillTab ? 'Exit Fill Browser Tab' : 'Fill Available Browser Tab Area'}
                className={cn(
                  'h-full aspect-square rounded-[0.18em] transition-colors flex items-center justify-center shrink-0',
                  isFillTab
                    ? 'bg-emerald-500 text-gray-950'
                    : 'bg-white/[0.05] text-slate-300 hover:text-white hover:bg-white/[0.12]',
                )}
              >
                <AppWindow className="w-[0.75em] h-[0.75em]" />
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Stickman'}
                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                className="h-full aspect-square rounded-[0.18em] bg-white/[0.05] text-slate-300 hover:text-white hover:bg-white/[0.12] transition-colors flex items-center justify-center shrink-0"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-[0.75em] h-[0.75em]" />
                ) : (
                  <Maximize2 className="w-[0.75em] h-[0.75em]" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

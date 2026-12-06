import {
  BAND_PALETTES,
  DEFAULT_LAYER_ORDER,
  FighterRole,
  Judgment,
  LANE_KEYS,
  LimbId,
  MappedCue,
  MusicalTime,
  NormalizedBand,
  PlayMode,
  StageViewMode,
  StickmanLayerId,
  TuningConfig,
} from './types';
import {
  getCrossingBarMeta,
  getCrossingCueTargetCx,
  getCrossingFlankAngles,
  getFlankAngles,
  getSidescrollStageMeta,
} from './chartProcessor';
import { Vec2 } from './ikSolver';
import { StickmanSkeleton } from './stickmanAnimator';

export interface RingImpactArc {
  angleRad: number;
  band: NormalizedBand;
  age: number;
  maxAge: number;
  strength: number;
  cx?: number;
  cy?: number;
  hitX?: number;
  hitY?: number;
}

export interface ShatterShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  size: number;
  color: string;
  bright: string;
  age: number;
  maxAge: number;
  isSpark: boolean;
}

export interface JudgmentPopup {
  text: Judgment;
  subtext?: string;
  color: string;
  age: number;
  maxAge: number;
}

export interface KiBurstEffect {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  kind: 'explosion' | 'cloneSplit';
  color?: string;
}

export type FighterColorTier = 'hit' | 'windup' | 'base' | 'vanish1' | 'vanish2';

export interface FighterPalette {
  frontBone: string;
  backBone: string;
  torso: string;
  head: string;
  headband: string;
  scarfBase: string;
  scarfTip: string;
}

export function getFighterPalette(
  fighterRole: FighterRole,
  tier: FighterColorTier = 'base',
): FighterPalette {
  if (tier === 'hit') {
    return {
      head: '#FFFFFF',
      backBone: '#FFFFFF',
      torso: '#F5F7FA',
      frontBone: '#EDF1F5',
      headband:
        fighterRole === 'paleBlue'
          ? '#38BDF8'
          : fighterRole === 'deepBlue'
            ? '#60A5FA'
            : '#EF4444',
      scarfBase:
        fighterRole === 'paleBlue'
          ? '#0EA5E9'
          : fighterRole === 'deepBlue'
            ? '#3B82F6'
            : '#DC2626',
      scarfTip:
        fighterRole === 'paleBlue'
          ? '#7DD3FC'
          : fighterRole === 'deepBlue'
            ? '#93C5FD'
            : '#F87171',
    };
  }

  if (fighterRole === 'paleBlue') {
    if (tier === 'windup') {
      return {
        head: '#A5C6E8',
        backBone: '#AACBE9',
        torso: '#9CC0E3',
        frontBone: '#91B6DB',
        headband: '#38BDF8',
        scarfBase: '#0284C7',
        scarfTip: '#7DD3FC',
      };
    }
    if (tier === 'vanish1') {
      return {
        head: '#344C69',
        backBone: '#37506E',
        torso: '#2F4661',
        frontBone: '#293E57',
        headband: '#1D4ED8',
        scarfBase: '#1E40AF',
        scarfTip: '#2563EB',
      };
    }
    if (tier === 'vanish2') {
      return {
        head: '#182233',
        backBone: '#192435',
        torso: '#151F2E',
        frontBone: '#121B28',
        headband: '#1E3A8A',
        scarfBase: '#172554',
        scarfTip: '#1E3A8A',
      };
    }
    return {
      head: '#5F84AE',
      backBone: '#6489B3',
      torso: '#597EA8',
      frontBone: '#50749D',
      headband: '#0284C7',
      scarfBase: '#0284C7',
      scarfTip: '#38BDF8',
    };
  }

  if (fighterRole === 'deepBlue') {
    if (tier === 'windup') {
      return {
        head: '#6F98E8',
        backBone: '#769EEB',
        torso: '#6690E3',
        frontBone: '#5B86DB',
        headband: '#60A5FA',
        scarfBase: '#2563EB',
        scarfTip: '#60A5FA',
      };
    }
    if (tier === 'vanish1') {
      return {
        head: '#1B346E',
        backBone: '#1D3774',
        torso: '#182E63',
        frontBone: '#142857',
        headband: '#172554',
        scarfBase: '#172554',
        scarfTip: '#1E3A8A',
      };
    }
    if (tier === 'vanish2') {
      return {
        head: '#12192B',
        backBone: '#131B2E',
        torso: '#101626',
        frontBone: '#0D1321',
        headband: '#151E34',
        scarfBase: '#12192B',
        scarfTip: '#162038',
      };
    }
    return {
      head: '#2B57B8',
      backBone: '#2F5CC0',
      torso: '#2650AE',
      frontBone: '#21479E',
      headband: '#1E3A8A',
      scarfBase: '#1E3A8A',
      scarfTip: '#2563EB',
    };
  }

  // Main fighter ('white'): Solid Medium Gray base -> Soft Light-Gray wind-up -> Pure White hit
  if (tier === 'windup') {
    return {
      head: '#C2CCD8',
      backBone: '#C6D0DC',
      torso: '#BAC4D0',
      frontBone: '#B0BAC7',
      headband: '#EF4444',
      scarfBase: '#DC2626',
      scarfTip: '#F87171',
    };
  }
  return {
    head: '#848F9E',
    backBone: '#8893A2',
    torso: '#7E8998',
    frontBone: '#75808F',
    headband: '#DC2626',
    scarfBase: '#B91C1C',
    scarfTip: '#EF4444',
  };
}

export function getFighterDrawRank(
  fighterRole: FighterRole,
  tier: FighterColorTier = 'base',
): number {
  const tie = fighterRole === 'white' ? 0.3 : fighterRole === 'paleBlue' ? 0.2 : 0.1;
  switch (tier) {
    case 'hit':
      return 100 + tie;
    case 'windup':
      return 80 + tie * 10;
    case 'base':
      return 40 + tie * 30;
    case 'vanish1':
      return 20 + tie * 10;
    case 'vanish2':
      return 8 + tie * 5;
  }
}

export interface ShadowCloneRenderItem {
  role: 'paleBlue' | 'deepBlue';
  skeleton: StickmanSkeleton;
  tier: FighterColorTier;
  drawRank?: number;
}

export interface StageRenderInput {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  cx: number;
  cy: number;
  audioTime: number;
  musicalTime: MusicalTime;
  skeleton: StickmanSkeleton;
  whiteTier?: FighterColorTier;
  clones?: ShadowCloneRenderItem[];
  kiBursts?: KiBurstEffect[];
  cues: MappedCue[];
  resolvedCueIds: Set<string>;
  missedCueIds: Set<string>;
  impacts: RingImpactArc[];
  shards: ShatterShard[];
  judgmentPopup: JudgmentPopup | null;
  combo: number;
  mode: PlayMode;
  stageView: StageViewMode;
  sync: { bpm: number; offset: number };
  tuning: TuningConfig;
  fps: number;
  hideFloorBarLabels?: boolean;
  hideSkyJudgmentPopup?: boolean;
}

function drawTaperedSegment(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  r1: number,
  r2: number,
  color: string,
) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return;

  const nx = -dy / len;
  const ny = dx / len;

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(a.x + nx * r1, a.y + ny * r1);
  ctx.lineTo(b.x + nx * r2, b.y + ny * r2);
  ctx.lineTo(b.x - nx * r2, b.y - ny * r2);
  ctx.lineTo(a.x - nx * r1, a.y - ny * r1);
  ctx.closePath();
  ctx.fill();

  // Smooth rounded joint caps
  ctx.beginPath();
  ctx.arc(a.x, a.y, r1, 0, Math.PI * 2);
  ctx.arc(b.x, b.y, r2, 0, Math.PI * 2);
  ctx.fill();
}

function drawDirectionalWedge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  band: NormalizedBand,
  badge: string,
  progress: number, // 0 at spawn, 1 at ring contact
  energy: number,
  unit: number,
  isQueued = false,
) {
  const pal = BAND_PALETTES[band];
  const inwardAngle = angleRad + Math.PI; // points inward toward Personal Space Circle
  const baseBandScale = band === 'hat' ? 0.84 : band === 'kick' ? 1.08 : 0.98;
  const scale = isQueued ? baseBandScale * 0.8 : baseBandScale * (0.85 + 0.2 * progress);
  const s = scale * unit;
  const length = 26 * s;
  const halfWidth = 11.5 * s;
  const tailLen = (28 + 26 * progress) * s;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(inwardAngle);

  // Subtle approach speed tail behind the wedge (omitted while parked at red light)
  if (!isQueued) {
    const tailStart = -length * 0.72;
    const tailEnd = -(length + tailLen);
    const tailGrad = ctx.createLinearGradient(tailStart, 0, tailEnd, 0);
    tailGrad.addColorStop(0, pal.glow);
    tailGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = tailGrad;
    ctx.lineWidth = Math.max(1.5, halfWidth * 0.42);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tailStart, 0);
    ctx.lineTo(tailEnd, 0);
    ctx.stroke();
  }

  // Sharp martial chevron / directional wedge: leading tip sits at exact (0, 0)
  // so at dt = 0 (distFromCenter = R) the tip kisses the Personal Space Circle without entering it.
  ctx.beginPath();
  ctx.moveTo(0, 0); // Leading tip right on contact coordinate
  ctx.lineTo(-length, -halfWidth); // Top barb
  ctx.lineTo(-length * 0.72, 0); // Inner notch
  ctx.lineTo(-length, halfWidth); // Bottom barb
  ctx.closePath();

  ctx.fillStyle = pal.hex;
  ctx.fill();

  // Bright leading edge bevel for crisp 60fps contrast
  ctx.strokeStyle = progress > 0.88 ? '#FFFFFF' : pal.bright;
  ctx.lineWidth = Math.max(1, 1.6 * unit);
  ctx.stroke();

  // High-energy core accent dot
  if (energy > 0.82) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-length * 0.42, 0, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Upright crisp band badge nestled cleanly behind the wedge barbs (scales uniformly with unit)
  const badgeRadius = 8.5 * unit;
  const badgeOffset = length + 10.5 * unit;
  const bx = x + Math.cos(angleRad) * badgeOffset;
  const by = y + Math.sin(angleRad) * badgeOffset;

  ctx.save();
  ctx.font = `600 ${Math.max(7, 10 * unit).toFixed(1)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0B0E14';
  ctx.beginPath();
  ctx.arc(bx, by, badgeRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.hex;
  ctx.lineWidth = Math.max(0.85, 1.25 * unit);
  ctx.stroke();
  ctx.fillStyle = pal.bright;
  ctx.fillText(badge, bx, by + 0.5 * unit);
  ctx.restore();
}

export function renderStage(input: StageRenderInput) {
  const {
    ctx,
    width,
    height,
    cx,
    cy,
    audioTime,
    musicalTime,
    skeleton,
    whiteTier = 'base',
    clones,
    kiBursts,
    cues,
    resolvedCueIds,
    missedCueIds,
    impacts,
    shards,
    judgmentPopup,
    combo,
    mode,
    stageView,
    sync,
    tuning,
    fps,
    hideFloorBarLabels = false,
    hideSkyJudgmentPopup = false,
  } = input;

  const isCrossing = stageView === 'crossing';
  const isSidescroll = stageView === 'sidescroll';
  const R = tuning.circleRadius;
  const unit = R / 152;
  const sidescrollMeta = isSidescroll ? getSidescrollStageMeta(width, height, R) : null;
  const referenceSpan = Math.max(1.45 * R, Math.min(width * 0.43, height * 0.46) - R);
  const fullStageRunway = Math.max(
    referenceSpan,
    Math.max(cx, width - cx, cy, height - cy) - R + 44 * unit,
  );
  const sidescrollSpan = sidescrollMeta
    ? Math.max(1.8 * R, sidescrollMeta.highwayRight - sidescrollMeta.receptorX)
    : 0;
  const revealRatio = Math.max(0.1, Math.min(1, (tuning.cueRevealPct ?? 100) / 100));
  const visibleRunway = sidescrollMeta
    ? 90 * unit + (sidescrollSpan - 90 * unit) * revealRatio
    : 70 * unit + (fullStageRunway - 70 * unit) * revealRatio;
  const cueSpeedPxPerSec = sidescrollMeta
    ? (sidescrollSpan / Math.max(0.15, tuning.approachLeadTime)) * 0.4
    : referenceSpan / Math.max(0.15, tuning.approachLeadTime);
  const flanks = getFlankAngles(musicalTime.barParity, tuning);
  const crossingState = isCrossing
    ? getCrossingBarMeta(musicalTime.barParity, width, R, tuning.flipStartingSides)
    : null;
  const crossingFlanks = crossingState
    ? getCrossingFlankAngles(crossingState.dir, tuning)
    : null;

  // 1. Clean matte dark stage
  ctx.fillStyle = '#0B0E14';
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient arena spotlight centered on fighter
  const bgGrad = ctx.createRadialGradient(cx, cy, R * 0.15, cx, cy, R * 2.5);
  bgGrad.addColorStop(0, 'rgba(30, 41, 59, 0.28)');
  bgGrad.addColorStop(0.55, 'rgba(15, 23, 42, 0.10)');
  bgGrad.addColorStop(1, 'rgba(11, 14, 20, 0)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Ground horizon line & Crossing corridor markers
  const groundY = skeleton.groundY;
  const floorLeft = crossingState
    ? Math.max(16, crossingState.xLeft - R * 1.45)
    : sidescrollMeta
      ? Math.max(12, cx - R * 1.45)
      : cx - R * 1.9;
  const floorRight = crossingState
    ? Math.min(width - 16, crossingState.xRight + R * 1.45)
    : sidescrollMeta
      ? width - 12
      : cx + R * 1.9;
  const floorGrad = ctx.createLinearGradient(floorLeft, groundY, floorRight, groundY);
  floorGrad.addColorStop(0, 'rgba(71, 85, 105, 0)');
  floorGrad.addColorStop(0.18, 'rgba(71, 85, 105, 0.34)');
  floorGrad.addColorStop(0.5, 'rgba(148, 163, 184, 0.45)');
  floorGrad.addColorStop(0.82, 'rgba(71, 85, 105, 0.34)');
  floorGrad.addColorStop(1, 'rgba(71, 85, 105, 0)');
  ctx.strokeStyle = floorGrad;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(floorLeft, groundY);
  ctx.lineTo(floorRight, groundY);
  ctx.stroke();

  if (crossingState) {
    // Subtle horizontal crossing path & Bar A / B turnaround markers
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(crossingState.xLeft, cy);
    ctx.lineTo(crossingState.xRight, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    const markers: Array<{ x: number; label: string; active: boolean; color: string }> = [
      {
        x: crossingState.xLeft,
        label: 'BAR A →',
        active: musicalTime.barParity === 'A',
        color: '#F59E0B',
      },
      {
        x: crossingState.xRight,
        label: '← BAR B',
        active: musicalTime.barParity === 'B',
        color: '#10B981',
      },
    ];
    for (const m of markers) {
      ctx.strokeStyle = m.active ? 'rgba(148, 163, 184, 0.32)' : 'rgba(71, 85, 105, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(m.x, groundY - 10);
      ctx.lineTo(m.x, groundY + 6);
      ctx.stroke();

      if (!hideFloorBarLabels) {
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = m.active ? m.color : 'rgba(100, 116, 139, 0.55)';
        ctx.globalAlpha = m.active ? 0.72 : 0.55;
        ctx.fillText(m.label, m.x, groundY + 10);
      }
    }
    ctx.restore();
  }

  const beatPulse = Math.exp(-musicalTime.beatPhase * 5.5);

  // 3. Subtle Lanes: Parallel Horizontal Highway in Sidescroll, Radial Rails in Centered / Crossing
  if (sidescrollMeta) {
    const ssBands: Array<{
      band: NormalizedBand;
      label: string;
      keyHint: string;
    }> = [
      { band: 'tom', label: 'T', keyHint: 'T' },
      { band: 'hat', label: 'H', keyHint: `${LANE_KEYS[0]}/${LANE_KEYS[1]}` },
      { band: 'snare', label: 'S', keyHint: LANE_KEYS[3] },
      { band: 'kick', label: 'K', keyHint: LANE_KEYS[2] },
    ];
    const rx = sidescrollMeta.receptorX;
    const hwRight = Math.min(width - 12, rx + visibleRunway);
    const yTopLane = cy + sidescrollMeta.laneOffsets.tom;
    const yBotLane = cy + sidescrollMeta.laneOffsets.kick;

    // Subtle highway panel backdrop & scrolling beat/measure vertical grid lines
    ctx.save();
    const hwGrad = ctx.createLinearGradient(rx, 0, hwRight, 0);
    hwGrad.addColorStop(0, 'rgba(19, 24, 34, 0.56)');
    hwGrad.addColorStop(0.8, 'rgba(15, 23, 42, 0.28)');
    hwGrad.addColorStop(1, 'rgba(15, 23, 42, 0.04)');
    ctx.fillStyle = hwGrad;
    ctx.fillRect(rx, yTopLane - 22, Math.max(0, hwRight - rx), yBotLane - yTopLane + 44);

    const beatSecGrid = 60 / Math.max(40, sync.bpm || 120);
    const offsetGrid = sync.offset || 0;
    const minBeatIdx = Math.floor((audioTime - offsetGrid) / beatSecGrid);
    const maxBeatTime = audioTime + visibleRunway / cueSpeedPxPerSec;
    const maxBeatIdx = Math.ceil((maxBeatTime - offsetGrid) / beatSecGrid);
    for (let bIdx = minBeatIdx; bIdx <= maxBeatIdx; bIdx++) {
      const bTime = offsetGrid + bIdx * beatSecGrid;
      const gx = rx + (bTime - audioTime) * cueSpeedPxPerSec;
      if (gx < rx || gx > hwRight) continue;
      const isBarLine = ((bIdx % 4) + 4) % 4 === 0;
      const edgeFade =
        revealRatio < 0.99 ? Math.max(0, Math.min(1, (hwRight - gx) / 36)) : 1;
      ctx.strokeStyle = isBarLine
        ? `rgba(148, 163, 184, ${0.22 * edgeFade})`
        : `rgba(71, 85, 105, ${0.14 * edgeFade})`;
      ctx.lineWidth = isBarLine ? 1.25 : 1;
      ctx.beginPath();
      ctx.moveTo(gx, yTopLane - 20);
      ctx.lineTo(gx, yBotLane + 20);
      ctx.stroke();
    }

    // 4 parallel horizontal cue lines & receptor target rings
    for (const laneInfo of ssBands) {
      const ly = cy + sidescrollMeta.laneOffsets[laneInfo.band];
      const pal = BAND_PALETTES[laneInfo.band];

      const laneGrad = ctx.createLinearGradient(rx, ly, hwRight, ly);
      laneGrad.addColorStop(0, pal.dim);
      laneGrad.addColorStop(0.35, 'rgba(148, 163, 184, 0.2)');
      laneGrad.addColorStop(1, revealRatio >= 0.99 ? 'rgba(71, 85, 105, 0.08)' : 'rgba(71, 85, 105, 0)');

      ctx.strokeStyle = laneGrad;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(rx - 12, ly);
      ctx.lineTo(hwRight, ly);
      ctx.stroke();

      // Receptor ring right on the vertical Judgment Line (scales cleanly with unit)
      const receptorR = 10.5 * unit;
      ctx.fillStyle = '#0B0E14';
      ctx.beginPath();
      ctx.arc(rx, ly, receptorR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = pal.hex;
      ctx.globalAlpha = 0.72 + beatPulse * 0.2;
      ctx.lineWidth = Math.max(1.2, 2 * unit);
      ctx.beginPath();
      ctx.arc(rx, ly, receptorR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      const text =
        tuning.showKeyHints || mode !== 'demo'
          ? `${laneInfo.label} · ${laneInfo.keyHint}`
          : laneInfo.label;
      ctx.font = `600 ${Math.max(7.5, 9.5 * unit).toFixed(1)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = pal.bright;
      ctx.globalAlpha = 0.78;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, rx - 16 * unit, ly);
      ctx.globalAlpha = 1;
    }

    // Crisp vertical Judgment / Receptor line tangent to the front of Personal Space
    ctx.strokeStyle = `rgba(226, 232, 240, ${0.32 + beatPulse * 0.16})`;
    ctx.lineWidth = Math.max(1.2, 2 * unit);
    ctx.beginPath();
    ctx.moveTo(rx, yTopLane - 24 * unit);
    ctx.lineTo(rx, yBotLane + 24 * unit);
    ctx.stroke();
    ctx.restore();
  } else {
    const rails: Array<{
      angle: number;
      band: NormalizedBand;
      label: string;
      keyHint?: string;
    }> = crossingFlanks
      ? [
          { angle: crossingFlanks.kickAngle, band: 'kick', label: 'K', keyHint: LANE_KEYS[2] },
          { angle: crossingFlanks.snareAngle, band: 'snare', label: 'C', keyHint: LANE_KEYS[3] },
          {
            angle: crossingFlanks.hatAngle,
            band: 'hat',
            label: 'H',
            keyHint: crossingFlanks.walkDir >= 0 ? LANE_KEYS[1] : LANE_KEYS[0],
          },
          { angle: crossingFlanks.tomAngle, band: 'tom', label: 'T', keyHint: 'T' },
        ]
      : [
          { angle: flanks.kickAngle, band: 'kick', label: 'K', keyHint: LANE_KEYS[2] },
          { angle: flanks.snareAngle, band: 'snare', label: 'C', keyHint: LANE_KEYS[3] },
          { angle: flanks.hatLeftAngle, band: 'hat', label: 'H', keyHint: LANE_KEYS[0] },
          { angle: flanks.hatRightAngle, band: 'hat', label: 'H', keyHint: LANE_KEYS[1] },
        ];

    if (!crossingFlanks) {
      if (tuning.tomMode === 'top') {
        rails.push({ angle: flanks.tomTopAngle, band: 'tom', label: 'T', keyHint: 'T' });
      } else {
        rails.push({ angle: -0.42, band: 'tom', label: 'T' });
        rails.push({ angle: Math.PI + 0.42, band: 'tom', label: 'T' });
      }
    }

    for (const rail of rails) {
      const pal = BAND_PALETTES[rail.band];
      const rStart = R + 6;
      const rEnd = isCrossing
        ? R + 38
        : R + visibleRunway + (revealRatio >= 0.99 ? 0 : 18);
      const x1 = cx + Math.cos(rail.angle) * rStart;
      const y1 = cy + Math.sin(rail.angle) * rStart;
      const x2 = cx + Math.cos(rail.angle) * rEnd;
      const y2 = cy + Math.sin(rail.angle) * rEnd;

      const railGrad = ctx.createLinearGradient(x1, y1, x2, y2);
      railGrad.addColorStop(0, pal.dim);
      railGrad.addColorStop(0.75, 'rgba(71, 85, 105, 0.09)');
      railGrad.addColorStop(
        1,
        !isCrossing && revealRatio >= 0.99 ? 'rgba(71, 85, 105, 0.04)' : 'rgba(71, 85, 105, 0)',
      );

      ctx.strokeStyle = railGrad;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Small receptor notch on Personal Space Circle perimeter
      const rx = cx + Math.cos(rail.angle) * R;
      const ry = cy + Math.sin(rail.angle) * R;
      ctx.fillStyle = pal.hex;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(rx, ry, 2.8 * unit, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Optional D F J K key hints & band side tags
      if (tuning.showKeyHints || mode !== 'demo') {
        const hintDist = R + 28 * unit;
        const hx = cx + Math.cos(rail.angle) * hintDist;
        const hy = cy + Math.sin(rail.angle) * hintDist;
        const text =
          tuning.showKeyHints && rail.keyHint ? `${rail.label} · ${rail.keyHint}` : rail.label;
        ctx.font = `500 ${Math.max(8, 10 * unit).toFixed(1)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, hx, hy);
      }
    }
  }

  // 4. Personal Space Circle (subtle beat-synced pulse + Bar A/B flank orientation cue)
  const ringR = R + beatPulse * 1.8 * unit;

  // Inner subtle containment tint
  ctx.fillStyle = isSidescroll ? 'rgba(15, 23, 42, 0.16)' : 'rgba(15, 23, 42, 0.24)';
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.fill();

  // Main Personal Space Circle perimeter
  ctx.strokeStyle = `rgba(148, 163, 184, ${(isSidescroll ? 0.18 : 0.28) + beatPulse * 0.12})`;
  ctx.lineWidth = Math.max(1.1, (isSidescroll ? 1.4 : 1.75) * unit);
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.stroke();

  if (!isSidescroll) {
    // Subtle Bar A / Bar B lead-flank indicator arcs
    const kickArcAngle = crossingFlanks ? crossingFlanks.kickAngle : flanks.kickAngle;
    const snareArcAngle = crossingFlanks ? crossingFlanks.snareAngle : flanks.snareAngle;
    ctx.strokeStyle = BAND_PALETTES.kick.dim;
    ctx.lineWidth = Math.max(1.8, 3 * unit);
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, kickArcAngle - 0.22, kickArcAngle + 0.22);
    ctx.stroke();

    ctx.strokeStyle = BAND_PALETTES.snare.dim;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, snareArcAngle - 0.22, snareArcAngle + 0.22);
    ctx.stroke();
  }

  // 5. Impact Shockwave Arcs on the Personal Space Circle or Sidescroll Receptor Rings
  for (const imp of impacts) {
    const t = imp.age / imp.maxAge;
    const alpha = Math.pow(1 - t, 1.8);
    const pal = BAND_PALETTES[imp.band];

    if (imp.hitX !== undefined && imp.hitY !== undefined) {
      ctx.save();
      const ringExpand = (10.5 + t * 20 * imp.strength) * unit;
      ctx.strokeStyle = pal.hex;
      ctx.globalAlpha = alpha * 0.92;
      ctx.lineWidth = Math.max(1, (4.0 - t * 3.0) * imp.strength * unit);
      ctx.beginPath();
      ctx.arc(imp.hitX, imp.hitY, ringExpand, 0, Math.PI * 2);
      ctx.stroke();

      if (t < 0.35) {
        ctx.globalAlpha = (1 - t / 0.35) * 0.9;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(imp.hitX, imp.hitY, (7 + t * 11) * imp.strength * unit, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    const span = 0.22 + t * 0.42;
    const expandR = R + t * 14 * imp.strength * unit;
    const impCx = imp.cx ?? cx;
    const impCy = imp.cy ?? cy;

    ctx.save();
    ctx.strokeStyle = pal.hex;
    ctx.globalAlpha = alpha * 0.9;
    ctx.lineWidth = Math.max(1, (4.5 - t * 3.5) * imp.strength * unit);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(impCx, impCy, expandR, imp.angleRad - span, imp.angleRad + span);
    ctx.stroke();

    // Hot white core flash right at contact point
    if (t < 0.35) {
      const fx = impCx + Math.cos(imp.angleRad) * R;
      const fy = impCy + Math.sin(imp.angleRad) * R;
      ctx.globalAlpha = (1 - t / 0.35) * 0.9;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(fx, fy, (7 + t * 12) * imp.strength * unit, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 6. Ground Shadow underneath fighter
  const shadowWidth = 46 * unit;
  const shadowGrad = ctx.createRadialGradient(
    skeleton.pelvis.x,
    groundY,
    2,
    skeleton.pelvis.x,
    groundY,
    shadowWidth,
  );
  shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(skeleton.pelvis.x, groundY, shadowWidth, 7 * unit, 0, 0, Math.PI * 2);
  ctx.fill();

  // 6.5–9.5 Unified Solid-Opaque Fighter & Shadow Clone Draw Stack (sorted by luminance rank)
  const renderQueue: Array<{
    role: FighterRole;
    skeleton: StickmanSkeleton;
    tier: FighterColorTier;
    rank: number;
    isMain: boolean;
  }> = [
    {
      role: 'white',
      skeleton,
      tier: whiteTier,
      rank: getFighterDrawRank('white', whiteTier),
      isMain: true,
    },
  ];
  if (clones && clones.length > 0) {
    for (const clone of clones) {
      renderQueue.push({
        role: clone.role,
        skeleton: clone.skeleton,
        tier: clone.tier,
        rank: clone.drawRank ?? getFighterDrawRank(clone.role, clone.tier),
        isMain: false,
      });
    }
  }
  renderQueue.sort((a, b) => a.rank - b.rank);

  const limbOrder: Array<Exclude<LimbId, 'bothArms' | 'bothLegs'>> = [
    'leftLeg',
    'rightLeg',
    'leftArm',
    'rightArm',
  ];

  for (const fighter of renderQueue) {
    const fSk = fighter.skeleton;
    const isVanishing = fighter.tier === 'vanish1' || fighter.tier === 'vanish2';

    if (!fighter.isMain && fighter.tier !== 'vanish2') {
      const cShadowGrad = ctx.createRadialGradient(
        fSk.pelvis.x,
        groundY,
        2,
        fSk.pelvis.x,
        groundY,
        shadowWidth * 0.85,
      );
      cShadowGrad.addColorStop(
        0,
        fighter.tier === 'vanish1' ? 'rgba(0, 0, 0, 0.2)' : 'rgba(0, 0, 0, 0.38)',
      );
      cShadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = cShadowGrad;
      ctx.beginPath();
      ctx.ellipse(fSk.pelvis.x, groundY, shadowWidth * 0.85, 5.5 * unit, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (fighter.isMain) {
      for (const limb of limbOrder) {
        const trail = fSk.smearTrails[limb];
        if (trail.length < 2) continue;
        for (let i = 1; i < trail.length; i++) {
          const p0 = trail[i - 1];
          const p1 = trail[i];
          const pal = BAND_PALETTES[p1.band];
          const ratio = i / trail.length;
          ctx.save();
          ctx.strokeStyle = pal.hex;
          ctx.globalAlpha = Math.max(0, p1.alpha * ratio * 0.45);
          ctx.lineWidth = (2 + ratio * 9.5) * unit;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p0.pos.x, p0.pos.y);
          ctx.lineTo(p1.pos.x, p1.pos.y);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    if (!isVanishing) {
      for (const arc of fSk.smearArcs) {
        drawSmearArc(ctx, arc, unit);
      }
    }

    drawFlowingScarf(ctx, fSk.scarfNodes, unit, fighter.role, fighter.tier);
    drawTaperedStickman(ctx, fSk, unit, tuning, fighter.role, fighter.tier);

    if (!isVanishing) {
      for (const st of fSk.activeStrikes) {
        if (st.phase === 'hitstop' && st.hitstopProgress < 0.72 && st.isRingContact !== false) {
          drawHitstopContactFlare(ctx, st, unit);
        }
      }
    }
  }

  // 9.8 Ki Explosion (3-drum chord collapsing clones) & Clone-Split Bursts
  if (kiBursts && kiBursts.length > 0) {
    for (const kb of kiBursts) {
      const t = Math.max(0, Math.min(1, kb.age / kb.maxAge));
      const inv = 1 - t;
      ctx.save();
      ctx.translate(kb.x, kb.y);
      if (kb.kind === 'explosion') {
        const outerR = R * (0.35 + Math.pow(t, 0.55) * 1.18);
        const coreR = R * (0.22 + t * 0.55);

        // Luminous Ki dome flash
        const domeGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, outerR);
        domeGrad.addColorStop(0, `rgba(255, 255, 255, ${0.55 * inv * inv})`);
        domeGrad.addColorStop(0.45, `rgba(56, 189, 248, ${0.38 * inv})`);
        domeGrad.addColorStop(1, 'rgba(37, 99, 235, 0)');
        ctx.fillStyle = domeGrad;
        ctx.beginPath();
        ctx.arc(0, 0, outerR, 0, Math.PI * 2);
        ctx.fill();

        // Crisp shockwave rings
        ctx.strokeStyle = '#FFFFFF';
        ctx.globalAlpha = Math.pow(inv, 1.3) * 0.92;
        ctx.lineWidth = Math.max(1.5, 6.5 * inv * unit);
        ctx.beginPath();
        ctx.arc(0, 0, outerR * 0.92, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#38BDF8';
        ctx.globalAlpha = Math.pow(inv, 1.1) * 0.78;
        ctx.lineWidth = Math.max(1, 3.2 * inv * unit);
        ctx.beginPath();
        ctx.arc(0, 0, coreR, 0, Math.PI * 2);
        ctx.stroke();

        // Radial Ki spikes
        const rays = 10;
        ctx.strokeStyle = '#BAE6FD';
        ctx.lineCap = 'round';
        for (let rIdx = 0; rIdx < rays; rIdx++) {
          const ang = (rIdx / rays) * Math.PI * 2 + t * 0.25;
          const rIn = outerR * (0.42 + (rIdx % 2) * 0.14);
          const rOut = outerR * (0.98 + (rIdx % 2) * 0.22);
          ctx.globalAlpha = inv * 0.85;
          ctx.lineWidth = (rIdx % 2 === 0 ? 2.8 : 1.6) * unit;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * rIn, Math.sin(ang) * rIn);
          ctx.lineTo(Math.cos(ang) * rOut, Math.sin(ang) * rOut);
          ctx.stroke();
        }
      } else {
        // Clone-split cyan/blue burst when spawning out from White
        const splitR = R * (0.16 + Math.pow(t, 0.5) * 0.48);
        ctx.strokeStyle = kb.color ?? '#38BDF8';
        ctx.globalAlpha = Math.pow(inv, 1.3) * 0.78;
        ctx.lineWidth = Math.max(1, 3.4 * inv * unit);
        ctx.beginPath();
        ctx.arc(0, 0, splitR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 10. Incoming Directional Wedge Cues
  const leadTime = Math.max(0.28, tuning.approachLeadTime);
  const beatSec = 60 / Math.max(40, sync.bpm || 120);
  const maxVisibleLeadTime = isCrossing
    ? Math.max(2.6, beatSec * 6.0)
    : visibleRunway / cueSpeedPxPerSec;
  const pastWindow = mode === 'demo' ? 0.015 : isCrossing ? 0.46 : 0.2;
  // Binary search first visible cue
  let lo = 0;
  let hi = cues.length;
  const minTime = audioTime - pastWindow;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].time < minTime) lo = mid + 1;
    else hi = mid;
  }

  const maxTime = audioTime + maxVisibleLeadTime;
  const fadeEdgePx = 36 * unit;

  if (isCrossing) {
    const vCruise = Math.max(150 * unit, Math.min(240 * unit, width * 0.165));
    const boostSpan = Math.max(175 * unit, Math.min(325 * unit, width * 0.21));
    const edgeMargin = Math.min(96 * unit, Math.max(68 * unit, width * 0.088));
    const xLeftPole = edgeMargin;
    const xRightPole = width - edgeMargin;
    const yTopPole = 30 * unit;
    const yBottomPole = height - 22 * unit;

    const solveDtForTravel = (targetTravel: number) => {
      if (targetTravel <= 0) return 0;
      let loDt = 0;
      let hiDt = 4.0;
      for (let iter = 0; iter < 14; iter++) {
        const midDt = 0.5 * (loDt + hiDt);
        const tr = vCruise * midDt + boostSpan * Math.pow(midDt / leadTime, 2.15);
        if (tr < targetTravel) loDt = midDt;
        else hiDt = midDt;
      }
      return 0.5 * (loDt + hiDt);
    };

    interface CrossingActiveDrone {
      cue: MappedCue;
      dt: number;
      hitX: number;
      hitY: number;
      x: number;
      y: number;
      renderAngle: number;
    }

    interface CrossingQueuedChord {
      chordId: number;
      launchTime: number;
      items: Array<{
        cue: MappedCue;
        poleX: number;
        poleY: number;
        entrySide: 1 | -1;
        rayAngle: number;
      }>;
    }

    const activeDrones: CrossingActiveDrone[] = [];
    const queuedLeft: CrossingQueuedChord[] = [];
    const queuedRight: CrossingQueuedChord[] = [];
    const queuedChordMapLeft = new Map<number, CrossingQueuedChord>();
    const queuedChordMapRight = new Map<number, CrossingQueuedChord>();
    let lastLaunchLeft = -9999;
    let lastLaunchRight = -9999;

    for (let i = lo; i < cues.length && cues[i].time <= maxTime; i++) {
      const cue = cues[i];
      if (resolvedCueIds.has(cue.id)) continue;

      const dt = cue.time - audioTime; // positive while approaching, negative if missed/late
      if (mode === 'demo' && dt < 0) continue;

      const cueTarget = getCrossingCueTargetCx(cue, width, R, tuning.flipStartingSides);
      const ux = Math.cos(cue.angleRad);
      const uy = Math.sin(cue.angleRad);
      const hitX = cueTarget.hitCx + ux * R;
      const hitY = cy + uy * R;
      const entrySide: 1 | -1 = ux >= 0 ? 1 : -1;
      const xPole = entrySide > 0 ? xRightPole : xLeftPole;

      const maxTravelX =
        ux > 0.02 ? (xRightPole - hitX) / ux : ux < -0.02 ? (xLeftPole - hitX) / ux : 99999;
      const maxTravelY =
        uy < -0.02 ? (yTopPole - hitY) / uy : uy > 0.02 ? (yBottomPole - hitY) / uy : 99999;

      // Keep downward-entering cues (kick) anchored to the vertical red-light pole (xLeftPole / xRightPole)
      // instead of clamping early inside the crossing corridor where they would overlap the stickman's legs.
      let rayUx = ux;
      let rayUy = uy;
      let rayAngle = cue.angleRad;
      let poleTravel = Math.max(18 * unit, Math.min(maxTravelX, maxTravelY));

      if (uy > 0.02 && maxTravelY < maxTravelX) {
        const dxPole = xPole - hitX;
        const dyPole = yBottomPole - hitY;
        const distPole = Math.hypot(dxPole, dyPole);
        if (distPole > 18 * unit) {
          rayUx = dxPole / distPole;
          rayUy = dyPole / distPole;
          rayAngle = Math.atan2(rayUy, rayUx);
          poleTravel = distPole;
        }
      }

      const dtAtPole = solveDtForTravel(poleTravel);
      const launchTime = cue.time - dtAtPole;

      if (dt <= dtAtPole) {
        if (dt >= 0) {
          if (entrySide > 0) lastLaunchRight = Math.max(lastLaunchRight, launchTime);
          else lastLaunchLeft = Math.max(lastLaunchLeft, launchTime);
        }

        let x = hitX;
        let y = hitY;
        let renderAngle = rayAngle;

        if (dt >= 0) {
          const u = dt / leadTime;
          const travel = vCruise * dt + boostSpan * Math.pow(u, 2.15);
          x = hitX + rayUx * travel;
          y = hitY + rayUy * travel;
        } else {
          const missedTime = -dt;
          const drift = (1 - Math.exp(-missedTime * 5)) / 5;
          x = hitX - rayUx * vCruise * drift;
          y = hitY - rayUy * vCruise * drift - 1750 * missedTime * missedTime;

          const escapeT = Math.min(1, missedTime / 0.16);
          let delta = Math.PI / 2 - rayAngle;
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          renderAngle = rayAngle + delta * (1 - Math.pow(1 - escapeT, 2));
        }

        activeDrones.push({ cue, dt, hitX, hitY, x, y, renderAngle });
      } else {
        const poleX = hitX + rayUx * poleTravel;
        const poleY = hitY + rayUy * poleTravel;
        const map = entrySide > 0 ? queuedChordMapRight : queuedChordMapLeft;
        const list = entrySide > 0 ? queuedRight : queuedLeft;
        let group = map.get(cue.chordId);
        if (!group) {
          group = { chordId: cue.chordId, launchTime, items: [] };
          map.set(cue.chordId, group);
          list.push(group);
        }
        group.launchTime = Math.min(group.launchTime, launchTime);
        group.items.push({ cue, poleX, poleY, entrySide, rayAngle });
      }
    }

    // Subtle Left & Right Red-Light Staging Line indicators at the pole borders
    const gateSpecs: Array<{
      xPole: number;
      queueCount: number;
      lastLaunch: number;
    }> = [
      { xPole: xLeftPole, queueCount: queuedLeft.length, lastLaunch: lastLaunchLeft },
      { xPole: xRightPole, queueCount: queuedRight.length, lastLaunch: lastLaunchRight },
    ];
    for (const g of gateSpecs) {
      const greenFlash = g.lastLaunch > -999 && audioTime - g.lastLaunch < 0.12;
      if (g.queueCount === 0 && !greenFlash) continue;
      ctx.save();
      ctx.strokeStyle = greenFlash
        ? 'rgba(52, 211, 153, 0.36)'
        : 'rgba(248, 113, 113, 0.24)';
      ctx.lineWidth = Math.max(1, 1.15 * unit);
      ctx.setLineDash([3 * unit, 5 * unit]);
      const gateTopY = Math.max(24 * unit, cy - R * 0.92);
      const gateBottomY = Math.min(height - 12 * unit, Math.max(groundY + 18 * unit, cy + R * 1.22));
      ctx.beginPath();
      ctx.moveTo(g.xPole, gateTopY);
      ctx.lineTo(g.xPole, gateBottomY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = greenFlash ? '#34D399' : '#FB7185';
      ctx.globalAlpha = greenFlash ? 0.85 : 0.65;
      ctx.beginPath();
      ctx.arc(g.xPole, Math.max(18 * unit, gateTopY - 6 * unit), 2.8 * unit, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw queued Red-Light drone cars first (back-to-front so rank 0 pole car renders cleanly on top)
    const slotSpacing = Math.min(22 * unit, Math.max(13 * unit, edgeMargin * 0.23));
    const maxQueuedVisible = 7;

    const renderQueueSide = (list: CrossingQueuedChord[], lastLaunch: number) => {
      if (list.length === 0) return;
      const firstLaunch = list[0].launchTime;
      const hasPrev = lastLaunch > -999;
      const rollWindow = hasPrev
        ? Math.min(0.18, Math.max(0.05, (firstLaunch - lastLaunch) * 0.72))
        : 0.16;
      const sinceLaunch = hasPrev ? Math.max(0, audioTime - lastLaunch) : rollWindow;
      const rollT = Math.max(0, Math.min(1, sinceLaunch / rollWindow));
      const rollEase = 1 - Math.pow(1 - rollT, 3);

      const visibleCount = Math.min(list.length, maxQueuedVisible);
      for (let rank = visibleCount - 1; rank >= 0; rank--) {
        const group = list[rank];
        const effectiveRank = rank + (1 - rollEase);
        const offsetBack = effectiveRank * slotSpacing;
        const queueTailFade =
          effectiveRank > 4 ? Math.max(0, Math.min(1, (6.4 - effectiveRank) / 2.4)) : 1;
        if (queueTailFade <= 0.02) continue;

        for (const item of group.items) {
          const qx = item.poleX + item.entrySide * offsetBack;
          const qy = item.poleY;
          if (qx < -24 * unit || qx > width + 24 * unit) continue;

          const edgeFade =
            item.entrySide > 0
              ? Math.max(0.12, Math.min(1, (width - 10 * unit - qx) / (28 * unit)))
              : Math.max(0.12, Math.min(1, (qx - 10 * unit) / (28 * unit)));
          const alpha = 0.74 * queueTailFade * edgeFade;

          ctx.save();
          ctx.globalAlpha = alpha;
          drawDirectionalWedge(
            ctx,
            qx,
            qy,
            item.rayAngle,
            item.cue.band,
            item.cue.badge,
            0,
            item.cue.energy,
            unit,
            true,
          );
          ctx.restore();
        }
      }
    };

    renderQueueSide(queuedLeft, lastLaunchLeft);
    renderQueueSide(queuedRight, lastLaunchRight);

    // Draw active Green-Light decelerating drones and escaping missed drones
    for (const d of activeDrones) {
      const { cue, dt, hitX, hitY, x, y, renderAngle } = d;
      if (x < -64 * unit || x > width + 64 * unit || y < -64 * unit || y > height + 64 * unit) continue;

      const progress = Math.max(0, Math.min(1, 1 - dt / leadTime));
      const alpha = dt < 0 ? Math.max(0, 1 - (-dt) / pastWindow) : 1;

      // Debug intersection markers at future hit coordinates along the bar
      if (tuning.showDebugIK && dt >= 0 && dt <= leadTime * 1.15) {
        const pal = BAND_PALETTES[cue.band];
        ctx.save();
        ctx.strokeStyle = pal.hex;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hitX - 5 * unit, hitY);
        ctx.lineTo(hitX + 5 * unit, hitY);
        ctx.moveTo(hitX, hitY - 5 * unit);
        ctx.lineTo(hitX, hitY + 5 * unit);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(hitX, hitY, 3.2 * unit, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = alpha;

      // Subtle closing lock-on reticle while drone decelerates into the strike window
      if (dt >= 0 && dt <= leadTime) {
        const pal = BAND_PALETTES[cue.band];
        const ringRadius = (11.5 + (dt / leadTime) * 18) * unit;
        ctx.save();
        ctx.strokeStyle = dt < 0.065 ? '#FFFFFF' : pal.bright;
        ctx.globalAlpha = alpha * (0.28 + progress * 0.45);
        ctx.lineWidth = Math.max(1, (dt < 0.065 ? 1.8 : 1.15) * unit);
        ctx.beginPath();
        ctx.arc(x, y, ringRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      drawDirectionalWedge(ctx, x, y, renderAngle, cue.band, cue.badge, progress, cue.energy, unit);
      ctx.restore();
    }
  } else if (sidescrollMeta) {
    const rx = sidescrollMeta.receptorX;
    const visibleCues: Array<{ cue: MappedCue; dt: number; x: number; y: number }> = [];
    const chordLinks = new Map<number, { x: number; minY: number; maxY: number; count: number }>();

    for (let i = lo; i < cues.length && cues[i].time <= maxTime; i++) {
      const cue = cues[i];
      if (resolvedCueIds.has(cue.id)) continue;

      const dt = cue.time - audioTime;
      if (mode === 'demo' && dt < 0) continue;

      const x = rx + dt * cueSpeedPxPerSec;
      const y = cy + sidescrollMeta.laneOffsets[cue.band];
      if (x < rx - 96 * unit || x > width + 48 * unit) continue;

      visibleCues.push({ cue, dt, x, y });
      if (dt >= 0) {
        const existing = chordLinks.get(cue.chordId);
        if (existing) {
          existing.minY = Math.min(existing.minY, y);
          existing.maxY = Math.max(existing.maxY, y);
          existing.count++;
        } else {
          chordLinks.set(cue.chordId, { x, minY: y, maxY: y, count: 1 });
        }
      }
    }

    // Subtle vertical chord connector between simultaneous notes scrolling in parallel lanes
    for (const link of chordLinks.values()) {
      if (link.count < 2) continue;
      let linkAlpha = 0.24;
      if (revealRatio < 0.99) {
        const distFromOuterEdge = rx + visibleRunway - link.x;
        if (distFromOuterEdge < fadeEdgePx) {
          linkAlpha *= Math.max(0, Math.min(1, distFromOuterEdge / fadeEdgePx));
        }
      }
      if (linkAlpha <= 0.01) continue;
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.globalAlpha = linkAlpha;
      ctx.lineWidth = Math.max(1, 1.5 * unit);
      ctx.beginPath();
      ctx.moveTo(link.x, link.minY);
      ctx.lineTo(link.x, link.maxY);
      ctx.stroke();
      ctx.restore();
    }

    for (const item of visibleCues) {
      const { cue, dt, x, y } = item;
      const progress = Math.max(0, Math.min(1, 1 - dt / leadTime));

      ctx.save();
      if (missedCueIds.has(cue.id) || dt < -0.04) {
        ctx.globalAlpha = Math.max(0.15, 1 + dt * 4);
      } else if (revealRatio < 0.99) {
        const distFromOuterEdge = rx + visibleRunway - x;
        if (distFromOuterEdge < fadeEdgePx) {
          ctx.globalAlpha = Math.max(0, Math.min(1, distFromOuterEdge / fadeEdgePx));
        }
      }
      drawDirectionalWedge(ctx, x, y, 0, cue.band, cue.badge, progress, cue.energy, unit);
      ctx.restore();
    }
  } else {
    for (let i = lo; i < cues.length && cues[i].time <= maxTime; i++) {
      const cue = cues[i];
      if (resolvedCueIds.has(cue.id)) continue;

      const dt = cue.time - audioTime; // positive while approaching, negative if breaching ring
      if (mode === 'demo' && dt < 0) continue;

      const distFromCenter = R + dt * cueSpeedPxPerSec;
      if (distFromCenter < R * 0.45) continue;

      const x = cx + Math.cos(cue.angleRad) * distFromCenter;
      const y = cy + Math.sin(cue.angleRad) * distFromCenter;
      // Skip cues still outside the visible canvas bounds
      if (x < -48 * unit || x > width + 48 * unit || y < -48 * unit || y > height + 48 * unit) continue;

      const progress = Math.max(0, Math.min(1, 1 - dt / leadTime));

      ctx.save();
      if (missedCueIds.has(cue.id) || dt < -0.04) {
        ctx.globalAlpha = Math.max(0.15, 1 + dt * 4);
      } else if (revealRatio < 0.99) {
        const distFromOuterEdge = R + visibleRunway - distFromCenter;
        if (distFromOuterEdge < fadeEdgePx) {
          ctx.globalAlpha = Math.max(0, Math.min(1, distFromOuterEdge / fadeEdgePx));
        }
      }
      drawDirectionalWedge(ctx, x, y, cue.angleRad, cue.band, cue.badge, progress, cue.energy, unit);
      ctx.restore();
    }
  }

  // 11. Defeated Cue Shatter Shards & Directional Hit Sparks
  for (const s of shards) {
    const t = s.age / s.maxAge;
    const alpha = Math.pow(1 - t, 1.4);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.rot);
    ctx.globalAlpha = alpha;

    if (s.isSpark) {
      ctx.strokeStyle = s.bright;
      ctx.lineWidth = Math.max(1, (1 - t) * 2.2);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s.size * 1.4, 0);
      ctx.lineTo(s.size * 1.4, 0);
      ctx.stroke();
    } else {
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.moveTo(s.size, 0);
      ctx.lineTo(-s.size * 0.7, -s.size * 0.55);
      ctx.lineTo(-s.size * 0.5, s.size * 0.65);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // 12. Manual Mode Judgment Popup (Sync / Input only)
  if (!hideSkyJudgmentPopup && mode !== 'demo' && judgmentPopup) {
    const t = judgmentPopup.age / judgmentPopup.maxAge;
    const alpha = t < 0.15 ? t / 0.15 : Math.pow(1 - (t - 0.15) / 0.85, 1.5);
    const riseY = cy - R - 34 - t * 14;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = '700 18px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = judgmentPopup.color;
    ctx.fillText(judgmentPopup.text.toUpperCase(), cx, riseY);
    if (combo >= 3) {
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(`${combo} COMBO`, cx, riseY + 18);
    }
    ctx.restore();
  }

  // 13. Optional IK / Debug Vectors Overlay
  if (tuning.showDebugIK) {
    drawDebugIKOverlay(ctx, cx, cy, R, skeleton, musicalTime, tuning, fps);
  }
}

function getStickmanRadii(tuning: TuningConfig, unit: number) {
  const taper = Math.max(0, Math.min(1, (tuning.limbTaperPct ?? 0) / 100));
  const baseR = Math.max(2.2, Math.min(10, tuning.stickThickness ?? 4.8)) * unit;
  const scale = baseR / (5.0 * unit);
  const mix = (taperedRef: number) =>
    baseR * (1 - taper) + taperedRef * unit * scale * taper;

  return {
    baseR,
    torsoTop: mix(8.8),
    torsoBot: mix(6.2),
    neckTop: mix(4.2),
    neckBot: mix(3.6),
    thighTop: mix(6.8),
    thighBot: mix(4.8),
    shinTop: mix(4.6),
    shinBot: mix(3.0),
    upperArmTop: mix(5.2),
    upperArmBot: mix(3.8),
    forearmTop: mix(3.7),
    forearmBot: mix(2.7),
  };
}

export function drawPoseGhost(
  ctx: CanvasRenderingContext2D,
  g: StickmanSkeleton['poseGhosts'][number],
  unit: number,
  tuning: TuningConfig,
  colorOverride?: string,
) {
  const ghostColor = colorOverride ?? BAND_PALETTES[g.band].hex;
  const r = getStickmanRadii(tuning, unit);
  ctx.save();
  ctx.globalAlpha = Math.max(0, g.alpha);

  drawTaperedSegment(ctx, g.leftHip, g.leftKnee, r.thighTop * 0.94, r.thighBot * 0.94, ghostColor);
  drawTaperedSegment(ctx, g.leftKnee, g.leftFoot, r.shinTop * 0.94, r.shinBot * 0.94, ghostColor);
  drawTaperedSegment(ctx, g.rightHip, g.rightKnee, r.thighTop * 0.94, r.thighBot * 0.94, ghostColor);
  drawTaperedSegment(ctx, g.rightKnee, g.rightFoot, r.shinTop * 0.94, r.shinBot * 0.94, ghostColor);
  drawTaperedSegment(ctx, g.chest, g.pelvis, r.torsoTop * 0.94, r.torsoBot * 0.94, ghostColor);
  drawTaperedSegment(ctx, g.chest, g.neck, r.neckTop * 0.94, r.neckBot * 0.94, ghostColor);
  drawTaperedSegment(ctx, g.leftShoulder, g.leftElbow, r.upperArmTop * 0.94, r.upperArmBot * 0.94, ghostColor);
  drawTaperedSegment(ctx, g.leftElbow, g.leftHand, r.forearmTop * 0.94, r.forearmBot * 0.94, ghostColor);
  drawTaperedSegment(ctx, g.rightShoulder, g.rightElbow, r.upperArmTop * 0.94, r.upperArmBot * 0.94, ghostColor);
  drawTaperedSegment(ctx, g.rightElbow, g.rightHand, r.forearmTop * 0.94, r.forearmBot * 0.94, ghostColor);

  ctx.fillStyle = ghostColor;
  ctx.beginPath();
  ctx.arc(g.head.x, g.head.y, g.headRadius * 0.96, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawSmearArc(
  ctx: CanvasRenderingContext2D,
  arc: StickmanSkeleton['smearArcs'][number],
  unit: number,
) {
  const pal = BAND_PALETTES[arc.band];
  const { from, to, midControl, pivot, alpha, thickness, isSyncopated } = arc;

  // Compute inner control point pulled slightly toward pivot to form a razor-sharp crescent blade!
  const innerPull = 0.28;
  const innerControl = {
    x: midControl.x + (pivot.x - midControl.x) * innerPull,
    y: midControl.y + (pivot.y - midControl.y) * innerPull,
  };

  ctx.save();
  // Colored fighting-game slash crescent body
  const grad = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  grad.addColorStop(0.45, pal.hex);
  grad.addColorStop(1, isSyncopated ? '#FFFFFF' : pal.bright);

  ctx.globalAlpha = Math.min(1, alpha * 0.72);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.quadraticCurveTo(midControl.x, midControl.y, to.x, to.y);
  ctx.quadraticCurveTo(innerControl.x, innerControl.y, from.x, from.y);
  ctx.closePath();
  ctx.fill();

  // Sharp anime/brawler leading edge highlight line along outer curve
  ctx.globalAlpha = Math.min(1, alpha * 0.92);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1.4, thickness * 0.22 * unit);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.quadraticCurveTo(midControl.x, midControl.y, to.x, to.y);
  ctx.stroke();

  ctx.restore();
}

export function drawHitstopContactFlare(
  ctx: CanvasRenderingContext2D,
  st: StickmanSkeleton['activeStrikes'][number],
  unit: number,
) {
  const pal = BAND_PALETTES[st.band];
  const t = st.hitstopProgress / 0.72; // 0 -> 1
  const alpha = Math.pow(1 - t, 1.45) * (st.band === 'hat' ? 0.55 : 0.95);
  const size =
    (st.band === 'snare' ? (st.isSyncopated ? 19 : 16) : st.band === 'kick' ? 17 : st.band === 'tom' ? 19 : 10) *
    unit *
    (1 - t * 0.45);

  const { x, y } = st.targetOnRing;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(st.angleRad);
  ctx.globalAlpha = alpha;

  // Crisp 4-point martial impact cross-star (signals solid contact against mass!)
  ctx.fillStyle = st.hitstopProgress < 0.22 ? '#FFFFFF' : pal.bright;
  ctx.beginPath();
  ctx.moveTo(size * 1.15, 0);
  ctx.lineTo(size * 0.2, size * 0.18);
  ctx.lineTo(0, size * 0.95);
  ctx.lineTo(-size * 0.2, size * 0.18);
  ctx.lineTo(-size * 0.85, 0);
  ctx.lineTo(-size * 0.2, -size * 0.18);
  ctx.lineTo(0, -size * 0.95);
  ctx.lineTo(size * 0.2, -size * 0.18);
  ctx.closePath();
  ctx.fill();

  // Extra razor-sharp outer diamond ring on syncopated Snares & heavy Toms
  if ((st.band === 'snare' && st.isSyncopated) || st.band === 'tom') {
    ctx.strokeStyle = pal.hex;
    ctx.lineWidth = 1.6 * unit;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.85, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawFlowingScarf(
  ctx: CanvasRenderingContext2D,
  nodes: Vec2[],
  unit: number,
  fighterRole: FighterRole = 'white',
  colorTier: FighterColorTier = 'base',
) {
  if (nodes.length < 2) return;

  const pal = getFighterPalette(fighterRole, colorTier);
  const baseCol = pal.scarfBase;
  const tipCol = pal.scarfTip;

  ctx.save();
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const t0 = i / (nodes.length - 1);
    const t1 = (i + 1) / (nodes.length - 1);
    const w0 = (5.2 - t0 * 3.4) * unit;
    const w1 = (5.2 - t1 * 3.4) * unit;
    drawTaperedSegment(ctx, a, b, w0, w1, i < 2 ? baseCol : tipCol);
  }
  ctx.restore();
}

function drawExtremityCap(
  ctx: CanvasRenderingContext2D,
  prevJoint: Vec2,
  tip: Vec2,
  limbRadius: number,
  color: string,
  unit: number,
  tuning: TuningConfig,
  opts: {
    kind: 'hand' | 'foot';
    facing: number;
    groundY: number;
    isStriking: boolean;
    footDir?: 1 | -1;
  },
) {
  const style = tuning.extremityStyle ?? 'stick';
  const offsetPx = Math.max(0, tuning.extremityOffset ?? 4.5) * unit;

  if (style === 'flush') {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, limbRadius * (opts.isStriking ? 1.28 : 1.05), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Compute natural Xiao Xiao extremity orientation vector
  const rawDx = tip.x - prevJoint.x;
  const rawDy = tip.y - prevJoint.y;
  const rawLen = Math.hypot(rawDx, rawDy) || 1;
  let ux = rawDx / rawLen;
  let uy = rawDy / rawLen;

  if (opts.kind === 'foot') {
    const footSign = opts.footDir ?? (opts.facing < 0 ? -1 : 1);
    const isPlanted = Math.abs(tip.y - opts.groundY) < 6 * unit && !opts.isStriking;
    if (isPlanted) {
      // Planted foot stub points along footSign (synced with knee bend polarity!)
      ux = footSign;
      uy = 0;
    } else {
      // Airborne / kicking foot: keep foot joint at 80° to the shin (dorsiflexed heel/sole strike).
      const px = footSign * uy;
      const py = -footSign * ux;
      const cos80 = Math.cos((80 * Math.PI) / 180);
      const sin80 = Math.sin((80 * Math.PI) / 180);
      ux = -ux * cos80 + px * sin80;
      uy = -uy * cos80 + py * sin80;
    }
  }

  const isHand = opts.kind === 'hand';
  const handStartShift = isHand ? -rawLen * 0.1 : 0;

  if (style === 'ball') {
    const ballR = isHand
      ? limbRadius * (opts.isStriking ? 1.22 : 1.15)
      : limbRadius * (opts.isStriking ? 1.18 : 1.02);
    const distFromTip = offsetPx + limbRadius * 0.65 + handStartShift;
    const bx = tip.x + ux * distFromTip;
    let by = tip.y + uy * distFromTip;
    if (opts.kind === 'foot' && Math.abs(tip.y - opts.groundY) < 6 * unit && !opts.isStriking) {
      by = Math.min(by, opts.groundY);
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(bx, by, ballR, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Xiao Xiao Mini-Stick:
  // - Hands: start 10% earlier along the forearm, ~1/3 length, +15% thicker than normal
  // - Feet: angled Xiao Xiao foot stub with offset
  const stubR = isHand
    ? limbRadius * (opts.isStriking ? 1.22 : 1.15)
    : limbRadius * (opts.isStriking ? 1.04 : 0.94);
  const startGap = (offsetPx > 0.2 ? offsetPx + limbRadius * 0.35 : 0) + handStartShift;
  const stubLen = isHand
    ? Math.max(5.2 * unit, limbRadius * 1.65) / 3
    : Math.max(7.5 * unit, limbRadius * 2.45);

  const start: Vec2 = {
    x: tip.x + ux * startGap,
    y: tip.y + uy * startGap,
  };
  const end: Vec2 = {
    x: start.x + ux * stubLen,
    y: start.y + uy * stubLen,
  };

  if (opts.kind === 'foot' && Math.abs(tip.y - opts.groundY) < 6 * unit && !opts.isStriking) {
    start.y = Math.min(start.y, opts.groundY);
    end.y = Math.min(end.y, opts.groundY);
  }

  drawTaperedSegment(ctx, start, end, stubR, stubR, color);
}

interface DebugMemberStyle {
  num: string;
  label: string;
  color: string;
}

const DEBUG_MEMBERS: Record<
  | 'torso'
  | 'leftUpperArm'
  | 'leftForearm'
  | 'rightUpperArm'
  | 'rightForearm'
  | 'leftThigh'
  | 'leftShin'
  | 'rightThigh'
  | 'rightShin',
  DebugMemberStyle
> = {
  torso: { num: '0', label: 'Torso', color: '#E2E8F0' },
  leftUpperArm: { num: '1', label: 'L-UpperArm', color: '#EF4444' },
  leftForearm: { num: '2', label: 'L-Forearm', color: '#FB923C' },
  rightUpperArm: { num: '3', label: 'R-UpperArm', color: '#3B82F6' },
  rightForearm: { num: '4', label: 'R-Forearm', color: '#22D3EE' },
  leftThigh: { num: '5', label: 'L-Thigh', color: '#22C55E' },
  leftShin: { num: '6', label: 'L-Shin', color: '#A3E635' },
  rightThigh: { num: '7', label: 'R-Thigh', color: '#A855F7' },
  rightShin: { num: '8', label: 'R-Shin', color: '#F472B6' },
};

export function drawTaperedStickman(
  ctx: CanvasRenderingContext2D,
  sk: StickmanSkeleton,
  unit: number,
  tuning: TuningConfig,
  fighterRole: FighterRole = 'white',
  colorTier: FighterColorTier = 'base',
) {
  const pal = getFighterPalette(fighterRole, colorTier);
  const frontBone = pal.frontBone;
  const backBone = pal.backBone;
  const torsoColor = pal.torso;
  const headColor = pal.head;
  const headbandColor = pal.headband;
  const r = getStickmanRadii(tuning, unit);
  const debugColorMode = tuning.showDebugIK && fighterRole === 'white';

  const activeBands = new Map<Exclude<LimbId, 'bothArms' | 'bothLegs'>, NormalizedBand>();
  for (const st of sk.activeStrikes) {
    if (
      st.phase === 'snap' ||
      st.phase === 'smear' ||
      st.phase === 'hitstop' ||
      st.phase === 'impact'
    ) {
      activeBands.set(st.limb, st.band);
    }
  }

  // Relative to facing: Left is front when facing LEFT (< 0), Right is front when facing RIGHT (>= 0)
  const frontSide: 'left' | 'right' = sk.facing < 0 ? 'left' : 'right';
  const backSide: 'left' | 'right' = sk.facing < 0 ? 'right' : 'left';

  const drawThigh = (side: 'left' | 'right', color: string) => {
    const hip = side === 'left' ? sk.leftHip : sk.rightHip;
    const knee = side === 'left' ? sk.leftKnee : sk.rightKnee;
    const c = debugColorMode
      ? side === 'left'
        ? DEBUG_MEMBERS.leftThigh.color
        : DEBUG_MEMBERS.rightThigh.color
      : color;
    drawTaperedSegment(ctx, hip, knee, r.thighTop, r.thighBot, c);
  };

  const drawShin = (side: 'left' | 'right', color: string) => {
    const knee = side === 'left' ? sk.leftKnee : sk.rightKnee;
    const foot = side === 'left' ? sk.leftFoot : sk.rightFoot;
    const c = debugColorMode
      ? side === 'left'
        ? DEBUG_MEMBERS.leftShin.color
        : DEBUG_MEMBERS.rightShin.color
      : color;
    drawTaperedSegment(ctx, knee, foot, r.shinTop, r.shinBot, c);
  };

  const drawFoot = (side: 'left' | 'right', color: string) => {
    const knee = side === 'left' ? sk.leftKnee : sk.rightKnee;
    const foot = side === 'left' ? sk.leftFoot : sk.rightFoot;
    const limbId: Exclude<LimbId, 'bothArms' | 'bothLegs'> = side === 'left' ? 'leftLeg' : 'rightLeg';
    const strikeBand = activeBands.get(limbId);
    const lowerColor = debugColorMode
      ? side === 'left'
        ? DEBUG_MEMBERS.leftShin.color
        : DEBUG_MEMBERS.rightShin.color
      : color;
    const isVanishingTier = colorTier === 'vanish1' || colorTier === 'vanish2';
    const tipColor = debugColorMode
      ? lowerColor
      : isVanishingTier
        ? color
        : colorTier === 'hit'
          ? '#FFFFFF'
          : strikeBand
            ? BAND_PALETTES[strikeBand].bright
            : color;
    drawExtremityCap(ctx, knee, foot, r.shinBot, tipColor, unit, tuning, {
      kind: 'foot',
      facing: sk.facing,
      groundY: sk.groundY,
      isStriking: Boolean(strikeBand),
      footDir: side === 'left' ? sk.leftFootDir : sk.rightFootDir,
    });
  };

  const drawUpperArm = (side: 'left' | 'right', color: string) => {
    const sh = side === 'left' ? sk.leftShoulder : sk.rightShoulder;
    const el = side === 'left' ? sk.leftElbow : sk.rightElbow;
    const c = debugColorMode
      ? side === 'left'
        ? DEBUG_MEMBERS.leftUpperArm.color
        : DEBUG_MEMBERS.rightUpperArm.color
      : color;
    drawTaperedSegment(ctx, sh, el, r.upperArmTop, r.upperArmBot, c);
  };

  const drawForearm = (side: 'left' | 'right', color: string) => {
    const el = side === 'left' ? sk.leftElbow : sk.rightElbow;
    const ha = side === 'left' ? sk.leftHand : sk.rightHand;
    const c = debugColorMode
      ? side === 'left'
        ? DEBUG_MEMBERS.leftForearm.color
        : DEBUG_MEMBERS.rightForearm.color
      : color;
    drawTaperedSegment(ctx, el, ha, r.forearmTop, r.forearmBot, c);
  };

  const drawHand = (side: 'left' | 'right', color: string) => {
    const el = side === 'left' ? sk.leftElbow : sk.rightElbow;
    const ha = side === 'left' ? sk.leftHand : sk.rightHand;
    const limbId: Exclude<LimbId, 'bothArms' | 'bothLegs'> = side === 'left' ? 'leftArm' : 'rightArm';
    const strikeBand = activeBands.get(limbId);
    const lowerColor = debugColorMode
      ? side === 'left'
        ? DEBUG_MEMBERS.leftForearm.color
        : DEBUG_MEMBERS.rightForearm.color
      : color;
    const isVanishingTier = colorTier === 'vanish1' || colorTier === 'vanish2';
    const tipColor = debugColorMode
      ? lowerColor
      : isVanishingTier
        ? color
        : colorTier === 'hit'
          ? '#FFFFFF'
          : strikeBand
            ? BAND_PALETTES[strikeBand].bright
            : color;
    drawExtremityCap(ctx, el, ha, r.forearmBot, tipColor, unit, tuning, {
      kind: 'hand',
      facing: sk.facing,
      groundY: sk.groundY,
      isStriking: Boolean(strikeBand),
    });
  };

  const drawHead = () => {
    ctx.fillStyle = headColor;
    ctx.beginPath();
    ctx.arc(sk.head.x, sk.head.y, sk.headRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(sk.head.x, sk.head.y);
    ctx.rotate(sk.torsoAngle * 0.7);
    ctx.fillStyle = headbandColor;
    ctx.beginPath();
    ctx.roundRect(
      -sk.headRadius * 0.98,
      -sk.headRadius * 0.36,
      sk.headRadius * 1.96,
      sk.headRadius * 0.32,
      2,
    );
    ctx.fill();
    ctx.restore();
  };

  const drawLayer = (layer: StickmanLayerId) => {
    switch (layer) {
      case 'frontUpperArm':
        drawUpperArm(frontSide, frontBone);
        break;
      case 'frontForearm':
        drawForearm(frontSide, frontBone);
        break;
      case 'frontHand':
        drawHand(frontSide, frontBone);
        break;
      case 'frontThigh':
        drawThigh(frontSide, frontBone);
        break;
      case 'frontShin':
        drawShin(frontSide, frontBone);
        break;
      case 'frontFoot':
        drawFoot(frontSide, frontBone);
        break;
      case 'head':
        drawHead();
        break;
      case 'body':
        drawTaperedSegment(ctx, sk.chest, sk.pelvis, r.torsoTop, r.torsoBot, torsoColor);
        break;
      case 'neck':
        drawTaperedSegment(ctx, sk.chest, sk.neck, r.neckTop, r.neckBot, torsoColor);
        break;
      case 'backThigh':
        drawThigh(backSide, backBone);
        break;
      case 'backShin':
        drawShin(backSide, backBone);
        break;
      case 'backFoot':
        drawFoot(backSide, backBone);
        break;
      case 'backForearm':
        drawForearm(backSide, backBone);
        break;
      case 'backUpperArm':
        drawUpperArm(backSide, backBone);
        break;
      case 'backHand':
        drawHand(backSide, backBone);
        break;
    }
  };

  // Draw from BOTTOM of layerOrder (backmost) up to TOP of layerOrder (frontmost)
  const order =
    tuning.layerOrder && tuning.layerOrder.length > 0 ? tuning.layerOrder : DEFAULT_LAYER_ORDER;
  for (let i = order.length - 1; i >= 0; i--) {
    drawLayer(order[i]);
  }
}

function drawMemberNumberTag(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  member: DebugMemberStyle,
  offsetNormal = 0,
) {
  const mx = (a.x + b.x) * 0.5;
  const my = (a.y + b.y) * 0.5;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const tx = mx + nx * offsetNormal;
  const ty = my + ny * offsetNormal;

  ctx.save();
  ctx.fillStyle = '#0B0E14';
  ctx.beginPath();
  ctx.arc(tx, ty, 8.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = member.color;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = member.color;
  ctx.fillText(member.num, tx, ty + 0.5);
  ctx.restore();
}

function drawDebugIKOverlay(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  sk: StickmanSkeleton,
  mt: MusicalTime,
  tuning: TuningConfig,
  fps: number,
) {
  ctx.save();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 10, cy);
  ctx.lineTo(cx + 10, cy);
  ctx.moveTo(cx, cy - 10);
  ctx.lineTo(cx, cy + 10);
  ctx.stroke();

  for (const st of sk.activeStrikes) {
    const pal = BAND_PALETTES[st.band];
    const root =
      st.limb === 'leftLeg'
        ? sk.leftHip
        : st.limb === 'rightLeg'
          ? sk.rightHip
          : st.limb === 'leftArm'
            ? sk.leftShoulder
            : sk.rightShoulder;

    ctx.strokeStyle = pal.hex;
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(root.x, root.y);
    ctx.lineTo(st.targetOnRing.x, st.targetOnRing.y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = pal.bright;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(st.targetOnRing.x, st.targetOnRing.y, 8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillStyle = pal.bright;
    ctx.textAlign = st.targetOnRing.x < cx ? 'right' : 'left';
    const tag = `${st.strikeStyle} [${st.phase.toUpperCase()}]${st.isCombo ? ' · COMBO' : ''}`;
    ctx.fillText(
      tag,
      st.targetOnRing.x + (st.targetOnRing.x < cx ? -14 : 14),
      st.targetOnRing.y - 10,
    );
  }

  const joints: Array<{ p: Vec2; c: string }> = [
    { p: sk.pelvis, c: '#F59E0B' },
    { p: sk.chest, c: '#F59E0B' },
    { p: sk.leftShoulder, c: '#38BDF8' },
    { p: sk.rightShoulder, c: '#38BDF8' },
    { p: sk.leftElbow, c: '#38BDF8' },
    { p: sk.rightElbow, c: '#38BDF8' },
    { p: sk.leftHand, c: '#BAE6FD' },
    { p: sk.rightHand, c: '#BAE6FD' },
    { p: sk.leftHip, c: '#10B981' },
    { p: sk.rightHip, c: '#10B981' },
    { p: sk.leftKnee, c: '#10B981' },
    { p: sk.rightKnee, c: '#10B981' },
    { p: sk.leftFoot, c: '#A7F3D0' },
    { p: sk.rightFoot, c: '#A7F3D0' },
  ];
  for (const j of joints) {
    ctx.fillStyle = j.c;
    ctx.beginPath();
    ctx.arc(j.p.x, j.p.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Numbered, color-coded tags directly on every arm/leg member + torso (0..8)
  drawMemberNumberTag(ctx, sk.chest, sk.pelvis, DEBUG_MEMBERS.torso, 0);
  drawMemberNumberTag(ctx, sk.leftShoulder, sk.leftElbow, DEBUG_MEMBERS.leftUpperArm, 0);
  drawMemberNumberTag(ctx, sk.leftElbow, sk.leftHand, DEBUG_MEMBERS.leftForearm, 0);
  drawMemberNumberTag(ctx, sk.rightShoulder, sk.rightElbow, DEBUG_MEMBERS.rightUpperArm, 0);
  drawMemberNumberTag(ctx, sk.rightElbow, sk.rightHand, DEBUG_MEMBERS.rightForearm, 0);
  drawMemberNumberTag(ctx, sk.leftHip, sk.leftKnee, DEBUG_MEMBERS.leftThigh, 0);
  drawMemberNumberTag(ctx, sk.leftKnee, sk.leftFoot, DEBUG_MEMBERS.leftShin, 0);
  drawMemberNumberTag(ctx, sk.rightHip, sk.rightKnee, DEBUG_MEMBERS.rightThigh, 0);
  drawMemberNumberTag(ctx, sk.rightKnee, sk.rightFoot, DEBUG_MEMBERS.rightShin, 0);

  const facingLabel = sk.facing < 0 ? 'LEFT' : 'RIGHT';
  const layerShort = (id: StickmanLayerId): string => {
    const facingLeft = sk.facing < 0;
    switch (id) {
      case 'frontUpperArm':
        return facingLeft ? '1' : '3';
      case 'frontForearm':
        return facingLeft ? '2' : '4';
      case 'frontHand':
        return facingLeft ? 'LH' : 'RH';
      case 'frontThigh':
        return facingLeft ? '5' : '7';
      case 'frontShin':
        return facingLeft ? '6' : '8';
      case 'frontFoot':
        return facingLeft ? 'LF' : 'RF';
      case 'head':
        return 'Hd';
      case 'body':
        return '0';
      case 'neck':
        return 'Nk';
      case 'backThigh':
        return facingLeft ? '7' : '5';
      case 'backShin':
        return facingLeft ? '8' : '6';
      case 'backFoot':
        return facingLeft ? 'RF' : 'LF';
      case 'backForearm':
        return facingLeft ? '4' : '2';
      case 'backUpperArm':
        return facingLeft ? '3' : '1';
      case 'backHand':
        return facingLeft ? 'RH' : 'LH';
    }
  };
  const activeOrder =
    tuning.layerOrder && tuning.layerOrder.length > 0 ? tuning.layerOrder : DEFAULT_LAYER_ORDER;
  const currentOrder = activeOrder.map(layerShort).join('>');

  const lines = [
    `FACING ${facingLabel}  ·  STYLE ${tuning.animationStyle.toUpperCase()}  ·  BAR ${mt.barParity} (#${mt.barIndex + 1})  ·  ${Math.round(fps)} FPS`,
    `HITSTOP ${sk.inHitstop ? `LOCKED (${sk.hitstopBand ?? '—'})` : 'IDLE'}  ·  RADIUS ${Math.round(R)}px  ·  BEAT ${mt.beatFloat.toFixed(2)}`,
    `ORDER (TOP→BOTTOM): ${currentOrder}`,
  ];

  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(19, 24, 34, 0.9)';
  ctx.strokeStyle = 'rgba(35, 43, 58, 0.92)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(16, 16, 512, 126, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#94A3B8';
  lines.forEach((line, idx) => {
    ctx.fillStyle = idx === 0 ? '#F8FAFC' : '#94A3B8';
    ctx.fillText(line, 28, 25 + idx * 17);
  });

  // Compact color-coded member tag legend (0..8)
  const legendRows: DebugMemberStyle[][] = [
    [
      DEBUG_MEMBERS.torso,
      DEBUG_MEMBERS.leftUpperArm,
      DEBUG_MEMBERS.leftForearm,
      DEBUG_MEMBERS.rightUpperArm,
      DEBUG_MEMBERS.rightForearm,
    ],
    [
      DEBUG_MEMBERS.leftThigh,
      DEBUG_MEMBERS.leftShin,
      DEBUG_MEMBERS.rightThigh,
      DEBUG_MEMBERS.rightShin,
    ],
  ];

  ctx.font = '600 10.5px "JetBrains Mono", monospace';
  legendRows.forEach((row, rIdx) => {
    let lx = 28;
    const ly = 82 + rIdx * 22;
    for (const item of row) {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(lx + 6, ly + 6, 5.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0B0E14';
      ctx.font = '700 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.num, lx + 6, ly + 6.5);

      ctx.fillStyle = item.color;
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(item.label, lx + 15, ly + 1);
      lx += item.label.length * 6.4 + 26;
    }
  });

  ctx.restore();
}

import {
  BandColor,
  BarParity,
  Difficulty,
  DrumEvent,
  FighterRole,
  HitstopPoseLibrary,
  LimbId,
  MappedCue,
  MusicalTime,
  NormalizedBand,
  Section,
  StageViewMode,
  StepSyncProject,
  StrikeStyle,
  TuningConfig,
} from './types';

export function normalizeBand(rawBand: string): NormalizedBand {
  const b = (rawBand || '').toLowerCase().trim();
  if (b === 'kick') return 'kick';
  if (b === 'snare' || b === 'clap') return 'snare';
  if (b === 'hat' || b === 'hihat' || b === 'hi-hat') return 'hat';
  return 'tom';
}

export function getDefaultColor(band: NormalizedBand): BandColor {
  switch (band) {
    case 'kick':
      return 'amber';
    case 'snare':
      return 'emerald';
    case 'hat':
      return 'sky';
    case 'tom':
      return 'pink';
  }
}

export function getDefaultBadge(band: NormalizedBand): string {
  switch (band) {
    case 'kick':
      return 'K';
    case 'snare':
      return 'S';
    case 'hat':
      return 'H';
    case 'tom':
      return 'T';
  }
}

export function getMusicalTime(
  currentTime: number,
  sync: { bpm: number; offset: number },
): MusicalTime {
  const bpm = Math.max(20, sync.bpm || 120);
  const secPerBeat = 60 / bpm;
  const beatFloat = (currentTime - (sync.offset || 0)) / secPerBeat;
  const barIndex = Math.floor(beatFloat / 4);
  const barParity: BarParity = ((barIndex % 2) + 2) % 2 === 0 ? 'A' : 'B';
  const beatInBar = ((beatFloat % 4) + 4) % 4;
  const beatPhase = ((beatFloat % 1) + 1) % 1;
  return { beatFloat, beatInBar, beatPhase, barIndex, barParity };
}

export function getCrossingStageBounds(
  width: number,
  circleRadius: number,
): { xLeft: number; xRight: number } {
  const edgePad = Math.max(circleRadius + 78, Math.min(width * 0.24, circleRadius + 126));
  const halfTravel = Math.max(36, width * 0.5 - edgePad);
  const mid = width * 0.5;
  return {
    xLeft: mid - halfTravel,
    xRight: mid + halfTravel,
  };
}

/**
 * Deterministic horizontal stage center for Crossing mode:
 * Bar A sweeps Left -> Right, Bar B sweeps Right -> Left continuously across the 4 beats.
 */
export function getCrossingCenterX(
  currentTime: number,
  sync: { bpm: number; offset: number },
  width: number,
  circleRadius: number,
  flipStartingSides = false,
): { cx: number; dir: 1 | -1; xLeft: number; xRight: number; barPhase: number } {
  const mt = getMusicalTime(currentTime, sync);
  const { xLeft, xRight } = getCrossingStageBounds(width, circleRadius);
  const barPhase = mt.beatInBar / 4;
  const moveRight = flipStartingSides ? mt.barParity === 'B' : mt.barParity === 'A';
  if (moveRight) {
    return {
      cx: xLeft + (xRight - xLeft) * barPhase,
      dir: 1,
      xLeft,
      xRight,
      barPhase,
    };
  }
  return {
    cx: xRight - (xRight - xLeft) * barPhase,
    dir: -1,
    xLeft,
    xRight,
    barPhase,
  };
}

export function getCrossingBarMeta(
  barParity: BarParity,
  width: number,
  circleRadius: number,
  flipStartingSides = false,
): { startX: number; endX: number; dir: 1 | -1; xLeft: number; xRight: number } {
  const { xLeft, xRight } = getCrossingStageBounds(width, circleRadius);
  const moveRight = flipStartingSides ? barParity === 'B' : barParity === 'A';
  return {
    startX: moveRight ? xLeft : xRight,
    endX: moveRight ? xRight : xLeft,
    dir: moveRight ? 1 : -1,
    xLeft,
    xRight,
  };
}

export function getCrossingCueTargetCx(
  cue: Pick<MappedCue, 'barParity' | 'crossingBarProgress'>,
  width: number,
  circleRadius: number,
  flipStartingSides = false,
): { hitCx: number; dir: 1 | -1; startX: number; endX: number; xLeft: number; xRight: number } {
  const meta = getCrossingBarMeta(cue.barParity, width, circleRadius, flipStartingSides);
  const progress = cue.crossingBarProgress ?? 0.52;
  return {
    hitCx: meta.startX + (meta.endX - meta.startX) * progress,
    ...meta,
  };
}

/**
 * Sidescroll stage geometry: gray fighter stands on the left while 4 parallel drum lanes
 * stream horizontally from right to left at linear speed into the vertical receptor line.
 */
export function getSidescrollStageMeta(
  width: number,
  height: number,
  circleRadius: number,
): {
  cx: number;
  cy: number;
  receptorX: number;
  highwayRight: number;
  laneOffsets: Record<NormalizedBand, number>;
} {
  const cx = Math.max(circleRadius + 56, Math.min(width * 0.21, circleRadius + 165));
  const cy = height * 0.5;
  const receptorX = cx + circleRadius;
  const highwayRight = Math.max(receptorX + 240, width - 20);
  const laneOffsets: Record<NormalizedBand, number> = {
    tom: -0.74 * circleRadius,
    hat: -0.34 * circleRadius,
    snare: 0.02 * circleRadius,
    kick: 0.36 * circleRadius,
  };
  return { cx, cy, receptorX, highwayRight, laneOffsets };
}

export function getSectionAtBeat(sections: Section[], beat: number): Section | null {
  if (!sections || sections.length === 0) return null;
  const sorted = [...sections].sort((a, b) => a.beat - b.beat);
  let active = sorted[0];
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].beat <= beat + 0.001) {
      active = sorted[i];
    } else {
      break;
    }
  }
  return active;
}

/**
 * Filter raw drumEvents + manualEdits through sections, difficultyMatrix, and laneRules priority.
 */
export function filterStepSyncEvents(
  project: StepSyncProject,
  difficulty: Difficulty,
): DrumEvent[] {
  const bpm = Math.max(20, project.sync?.bpm || 120);
  const offset = project.sync?.offset || 0;
  const spb = 60 / bpm;

  const baseEvents: DrumEvent[] = Array.isArray(project.drumEvents)
    ? [...project.drumEvents]
    : [];

  // Merge manual additions
  const additions = project.manualEdits?.additions ?? [];
  for (const add of additions) {
    if (typeof add.time !== 'number') continue;
    const norm = normalizeBand(add.band);
    baseEvents.push({
      time: add.time,
      beat: add.beat ?? (add.time - offset) / spb,
      band: add.band,
      color: add.color ?? getDefaultColor(norm),
      badge: add.badge ?? getDefaultBadge(norm),
      energy: typeof add.energy === 'number' ? add.energy : 0.95,
      lane: (add.lane ?? 0) as 0 | 1 | 2 | 3,
      source: 'user',
    });
  }

  // Apply manual suppressions
  const suppressions = project.manualEdits?.suppressions ?? [];
  const afterSuppressions =
    suppressions.length === 0
      ? baseEvents
      : baseEvents.filter((ev) => {
          return !suppressions.some((sup) => {
            const timeMatch =
              typeof sup.time === 'number' ? Math.abs(sup.time - ev.time) < 0.025 : true;
            const bandMatch = sup.band ? sup.band === ev.band : true;
            const laneMatch = typeof sup.lane === 'number' ? sup.lane === ev.lane : true;
            return timeMatch && bandMatch && laneMatch;
          });
        });

  // Build laneRules lookup (priority by order in laneRules)
  const priorityMap = new Map<string, number>();
  const enabledMap = new Map<string, boolean>();
  (project.laneRules ?? []).forEach((rule, idx) => {
    priorityMap.set(rule.id, idx);
    enabledMap.set(rule.id, rule.enabled);
  });

  const getPriority = (ev: DrumEvent): number => {
    if (ev.source === 'user') return -1;
    if (priorityMap.has(ev.band)) return priorityMap.get(ev.band)!;
    const norm = normalizeBand(ev.band);
    if (priorityMap.has(norm)) return priorityMap.get(norm)!;
    const fallbackOrder: Record<NormalizedBand, number> = {
      kick: 10,
      snare: 11,
      tom: 12,
      hat: 13,
    };
    return fallbackOrder[norm];
  };

  const isRuleEnabled = (ev: DrumEvent): boolean => {
    if (ev.source === 'user') return true;
    if (enabledMap.has(ev.band)) return enabledMap.get(ev.band)!;
    return true;
  };

  const sections = [...(project.sections ?? [])].sort((a, b) => a.beat - b.beat);
  const matrix = project.difficultyMatrix;

  const passedSubdivision: Array<DrumEvent & { _beat: number; _maxChords: number | null }> = [];

  for (const ev of afterSuppressions) {
    if (!isRuleEnabled(ev)) continue;

    const beat = typeof ev.beat === 'number' ? ev.beat : (ev.time - offset) / spb;
    const sec = getSectionAtBeat(sections, beat);
    const density = sec?.density ?? 'Medium';
    const cell = matrix?.[density]?.[difficulty] ?? {
      subdivision: 'all' as const,
      maxChords: null,
    };

    if (ev.source !== 'user') {
      if (cell.subdivision === 0) continue;
      if (cell.subdivision !== 'all') {
        const step = 4 / cell.subdivision;
        const nearest = Math.round(beat / step);
        const err = Math.abs(beat / step - nearest);
        if (err > 0.09) continue;
      }
    }

    passedSubdivision.push({
      ...ev,
      beat,
      _beat: beat,
      _maxChords: cell.maxChords,
    });
  }

  passedSubdivision.sort((a, b) => a.time - b.time);

  // Group into chord clusters within 18ms and enforce maxChords using laneRules priority
  const result: DrumEvent[] = [];
  let i = 0;
  while (i < passedSubdivision.length) {
    const group = [passedSubdivision[i]];
    const t0 = passedSubdivision[i].time;
    i++;
    while (i < passedSubdivision.length && passedSubdivision[i].time - t0 <= 0.018) {
      group.push(passedSubdivision[i]);
      i++;
    }

    // Deduplicate identical normalized bands within the exact same instant (keep higher energy)
    const byBand = new Map<string, (typeof group)[number]>();
    for (const item of group) {
      const key = `${normalizeBand(item.band)}:${item.lane}`;
      const existing = byBand.get(key);
      if (!existing || item.energy > existing.energy) {
        byBand.set(key, item);
      }
    }
    const deduped = Array.from(byBand.values());

    deduped.sort((a, b) => {
      const pa = getPriority(a);
      const pb = getPriority(b);
      if (pa !== pb) return pa - pb;
      return b.energy - a.energy;
    });

    const maxChords = deduped[0]._maxChords;
    const kept = maxChords === null ? deduped : deduped.slice(0, maxChords);

    for (const item of kept) {
      result.push({
        time: item.time,
        beat: item.beat,
        band: item.band,
        color: item.color,
        badge: item.badge,
        energy: item.energy,
        lane: item.lane,
        source: item.source,
      });
    }
  }

  return result;
}

export interface TieredDrumEvent extends DrumEvent {
  fighterRole?: FighterRole;
}

function makeTierMatchKey(ev: DrumEvent): string {
  const timeBucket = Math.round(ev.time * 40); // 25ms tolerance bucket
  return `${timeBucket}:${normalizeBand(ev.band)}:${ev.lane}`;
}

/**
 * Splits difficulty layers cleanly:
 * - Easy -> 'white'
 * - Normal - Easy -> 'paleBlue'
 * - Hard - Normal -> 'deepBlue'
 */
export function filterStepSyncEventsWithRoles(
  project: StepSyncProject,
  difficulty: Difficulty,
): TieredDrumEvent[] {
  const easyEvents = filterStepSyncEvents(project, 'easy');
  if (difficulty === 'easy') {
    return easyEvents.map((ev) => ({ ...ev, fighterRole: 'white' as const }));
  }

  const easyKeys = new Set(easyEvents.map(makeTierMatchKey));
  const normalEvents = filterStepSyncEvents(project, 'normal');

  if (difficulty === 'normal') {
    return normalEvents.map((ev) => ({
      ...ev,
      fighterRole: easyKeys.has(makeTierMatchKey(ev)) ? ('white' as const) : ('paleBlue' as const),
    }));
  }

  const normalKeys = new Set(normalEvents.map(makeTierMatchKey));
  const hardEvents = filterStepSyncEvents(project, 'hard');
  return hardEvents.map((ev) => {
    const key = makeTierMatchKey(ev);
    if (easyKeys.has(key)) return { ...ev, fighterRole: 'white' as const };
    if (normalKeys.has(key)) return { ...ev, fighterRole: 'paleBlue' as const };
    return { ...ev, fighterRole: 'deepBlue' as const };
  });
}

/**
 * Assigns Stickman fighter roles (white / paleBlue / deepBlue) directly from
 * StepSync's pre-computed Easy / Normal / Hard difficulty charts so chart
 * filtering is never duplicated.
 */
export function assignFighterRolesFromDifficultyCharts(
  easyEvents: Array<{
    time: number;
    beat?: number;
    band: string;
    color?: string;
    badge?: string;
    energy?: number;
    lane: 0 | 1 | 2 | 3;
    source?: 'drum' | 'user';
  }>,
  normalEvents: Array<{
    time: number;
    beat?: number;
    band: string;
    color?: string;
    badge?: string;
    energy?: number;
    lane: 0 | 1 | 2 | 3;
    source?: 'drum' | 'user';
  }>,
  hardEvents: Array<{
    time: number;
    beat?: number;
    band: string;
    color?: string;
    badge?: string;
    energy?: number;
    lane: 0 | 1 | 2 | 3;
    source?: 'drum' | 'user';
  }>,
  difficulty: Difficulty,
): TieredDrumEvent[] {
  const toEvent = (
    ev: {
      time: number;
      beat?: number;
      band: string;
      color?: string;
      badge?: string;
      energy?: number;
      lane: 0 | 1 | 2 | 3;
      source?: 'drum' | 'user';
    },
    fighterRole: FighterRole,
  ): TieredDrumEvent => {
    const norm = normalizeBand(ev.band);
    return {
      time: ev.time,
      beat: ev.beat,
      band: ev.band,
      color: (ev.color as BandColor | undefined) ?? getDefaultColor(norm),
      badge: ev.badge ?? getDefaultBadge(norm),
      energy: typeof ev.energy === 'number' ? ev.energy : 0.9,
      lane: ev.lane,
      source: ev.source ?? 'drum',
      fighterRole,
    };
  };

  const toKey = (ev: { time: number; band: string; lane: 0 | 1 | 2 | 3 }) =>
    `${Math.round(ev.time * 40)}:${normalizeBand(ev.band)}:${ev.lane}`;

  if (difficulty === 'easy') {
    return easyEvents.map((ev) => toEvent(ev, 'white'));
  }

  const easyKeys = new Set(easyEvents.map(toKey));
  if (difficulty === 'normal') {
    return normalEvents.map((ev) =>
      toEvent(ev, easyKeys.has(toKey(ev)) ? 'white' : 'paleBlue'),
    );
  }

  const normalKeys = new Set(normalEvents.map(toKey));
  return hardEvents.map((ev) => {
    const k = toKey(ev);
    if (easyKeys.has(k)) return toEvent(ev, 'white');
    if (normalKeys.has(k)) return toEvent(ev, 'paleBlue');
    return toEvent(ev, 'deepBlue');
  });
}

/**
 * Spatial trajectory angles (in Canvas radians: 0 = Right, PI = Left, -PI/2 = Top).
 */
export function getFlankAngles(barParity: BarParity, tuning: TuningConfig) {
  let kickOnLeft = tuning.barSwapEnabled ? barParity === 'A' : true;
  if (tuning.flipStartingSides) {
    kickOnLeft = !kickOnLeft;
  }

  // Slight vertical separation: kicks attack mid-low waist height; snares attack chest height
  const kickAngle = kickOnLeft ? Math.PI - 0.11 : 0.11;
  const snareAngle = kickOnLeft ? -0.11 : Math.PI + 0.11;
  const hatRad = ((tuning.hatAngleDeg ?? 25) * Math.PI) / 180;

  return {
    kickOnLeft,
    kickSide: (kickOnLeft ? 'left' : 'right') as 'left' | 'right',
    snareSide: (kickOnLeft ? 'right' : 'left') as 'left' | 'right',
    kickAngle,
    snareAngle,
    hatLeftAngle: -(Math.PI - hatRad), // Upper-Left (default ~155 deg / 25 deg above left)
    hatRightAngle: -hatRad, // Upper-Right (default -25 deg / 25 deg above right)
    tomTopAngle: -Math.PI / 2, // Straight Top (-90 deg)
  };
}

/**
 * Crossing-mode trajectory angles: ALL bands enter strictly from the active walking direction
 * (no left/right side splitting) so every note intersects the front of Personal Space.
 */
export function getCrossingFlankAngles(walkDir: 1 | -1, tuning: TuningConfig) {
  const hatRad = ((tuning.hatAngleDeg ?? 25) * Math.PI) / 180;
  if (walkDir >= 0) {
    return {
      walkDir: 1 as const,
      side: 'right' as const,
      kickAngle: 0.22,
      snareAngle: -0.06,
      hatAngle: -hatRad,
      tomAngle: -1.06,
    };
  }
  return {
    walkDir: -1 as const,
    side: 'left' as const,
    kickAngle: Math.PI - 0.22,
    snareAngle: Math.PI + 0.06,
    hatAngle: -(Math.PI - hatRad),
    tomAngle: -(Math.PI - 1.06),
  };
}

/**
 * Maps filtered DrumEvents onto radial trajectories around the Personal Space Circle
 * and runs the Chord Limb Allocator so simultaneous drum bands compose cleanly into
 * coordinated martial-arts poses without limb tangling.
 */
export function mapCuesAndAllocateLimbs(
  events: TieredDrumEvent[],
  sync: { bpm: number; offset: number },
  tuning: TuningConfig,
  stageView: StageViewMode = 'centered',
  difficulty: Difficulty = 'normal',
  poseLibrary?: HitstopPoseLibrary,
): MappedCue[] {
  const bpm = Math.max(20, sync.bpm || 120);
  const spb = 60 / bpm;

  // Cluster into simultaneous chords (<= 20ms apart)
  const clusters: TieredDrumEvent[][] = [];
  for (const ev of events) {
    const last = clusters[clusters.length - 1];
    if (last && ev.time - last[0].time <= 0.02) {
      last.push(ev);
    } else {
      clusters.push([ev]);
    }
  }

  const mapped: MappedCue[] = [];
  let globalIdx = 0;
  let lastHatSide: 'left' | 'right' = 'right';
  let lastHatTime = -10;
  let kickCounter = 0;
  let snareCounter = 0;
  let hatCounter = 0;
  const hatCounterByRole: Record<FighterRole, number> = {
    white: 0,
    paleBlue: 0,
    deepBlue: 0,
  };
  let tomCounter = 0;
  let lastKickSide: 'left' | 'right' | null = null;
  let lastKickTime = -10;
  let lastKickStyle: StrikeStyle | null = null;
  let lastSnareSide: 'left' | 'right' | null = null;
  let lastSnareTime = -10;
  let lastSnareStyle: StrikeStyle | null = null;

  // Track combo chain across clusters (consecutive hits within <= 0.72 * spb)
  const comboGapThreshold = Math.max(0.36, spb * 0.72);
  let comboRun = 0;
  let prevClusterTime: number | null = null;

  // Track per-role limb & chord links so each shadow clone holds an extended independent hitstop!
  const lastCueIdxByRoleLimb = new Map<string, number>();
  const lastRoleClusterTime: Record<FighterRole, number | null> = {
    white: null,
    paleBlue: null,
    deepBlue: null,
  };
  const lastRoleCueIndices: Record<FighterRole, number[]> = {
    white: [],
    paleBlue: [],
    deepBlue: [],
  };
  const availableRoles: FighterRole[] =
    difficulty === 'easy'
      ? ['white']
      : difficulty === 'normal'
        ? ['white', 'paleBlue']
        : ['white', 'paleBlue', 'deepBlue'];
  const rapidSpillThreshold = Math.max(0.24, spb * 0.46);

  // In Crossing mode, distribute each bar's chord intersections monotonically along the bar corridor
  const crossingChordProgress = new Map<number, number>();
  if (stageView === 'crossing') {
    const chordsByBar = new Map<number, number[]>();
    clusters.forEach((cluster, chordId) => {
      const mtBar = getMusicalTime(cluster[0].time, sync);
      const list = chordsByBar.get(mtBar.barIndex);
      if (list) list.push(chordId);
      else chordsByBar.set(mtBar.barIndex, [chordId]);
    });
    for (const chordIds of chordsByBar.values()) {
      const total = chordIds.length;
      chordIds.forEach((cId, order) => {
        const progress = total <= 1 ? 0.52 : 0.14 + (order / (total - 1)) * 0.78;
        crossingChordProgress.set(cId, progress);
      });
    }
  }

  clusters.forEach((cluster, chordId) => {
    const chordTime = cluster[0].time;

    if (prevClusterTime !== null && chordTime - prevClusterTime <= comboGapThreshold) {
      comboRun++;
    } else {
      comboRun = 0;
    }
    prevClusterTime = chordTime;

    const mt = getMusicalTime(chordTime, sync);
    const flanks = getFlankAngles(mt.barParity, tuning);
    const crossingWalkDir: 1 | -1 = (
      tuning.flipStartingSides ? mt.barParity === 'B' : mt.barParity === 'A'
    )
      ? 1
      : -1;
    const crossingFlanks =
      stageView === 'crossing'
        ? getCrossingFlankAngles(crossingWalkDir, tuning)
        : stageView === 'sidescroll'
          ? getCrossingFlankAngles(1, tuning)
          : null;

    // Detect syncopated off-beats (e.g., 1/8th or 1/16th push off the main quarter pulse)
    const distFromQuarter = Math.abs(mt.beatInBar - Math.round(mt.beatInBar));
    const isSyncopated = distFromQuarter > 0.12;

    // Sort cluster internally so legs (kick) allocate first, then snare, then tom, then hat
    const bandRank: Record<NormalizedBand, number> = {
      kick: 0,
      snare: 1,
      tom: 2,
      hat: 3,
    };
    const sorted = [...cluster].sort(
      (a, b) => bandRank[normalizeBand(a.band)] - bandRank[normalizeBand(b.band)],
    );

    const isKiExplosion = sorted.length >= 3;
    const bandCountsInOrder = sorted.map((e) => normalizeBand(e.band));
    const assignedRoles: FighterRole[] = sorted.map((ev, idx) => {
      if (isKiExplosion || difficulty === 'easy') return 'white';
      const evBand = bandCountsInOrder[idx];
      // White stickman anchors all kicks unless consecutive kicks collide rapidly
      if (evBand === 'kick') {
        const kickGap = chordTime - lastKickTime;
        if (kickGap >= Math.max(0.19, spb * 0.36)) {
          return 'white';
        }
        const cloneRole = ev.fighterRole && ev.fighterRole !== 'white' ? ev.fighterRole : 'paleBlue';
        if (difficulty === 'normal' && cloneRole === 'deepBlue') return 'paleBlue';
        return cloneRole;
      }
      const base = ev.fighterRole ?? 'white';
      if (difficulty === 'normal' && base === 'deepBlue') return 'paleBlue';
      return base;
    });

    if (!isKiExplosion && availableRoles.length > 1) {
      if (sorted.length === 2 && assignedRoles[0] === assignedRoles[1]) {
        const alt =
          availableRoles.find(
            (r) =>
              r !== assignedRoles[0] &&
              (lastRoleClusterTime[r] === null || chordTime - lastRoleClusterTime[r]! > 0.12),
          ) ?? availableRoles.find((r) => r !== assignedRoles[0]);
        if (alt) assignedRoles[1] = alt;
      } else if (sorted.length === 1) {
        const soloBand = bandCountsInOrder[0];
        const primary = assignedRoles[0];
        const lastT = lastRoleClusterTime[primary];
        const canSpill =
          soloBand !== 'kick' || chordTime - lastKickTime < Math.max(0.19, spb * 0.36);
        if (canSpill && lastT !== null && chordTime - lastT < rapidSpillThreshold) {
          let bestRole = primary;
          let oldestTime = lastT;
          for (const candidate of availableRoles) {
            const ct = lastRoleClusterTime[candidate] ?? -999;
            if (ct < oldestTime) {
              oldestTime = ct;
              bestRole = candidate;
            }
          }
          assignedRoles[0] = bestRole;
        }
      }
    }

    const usedLimbsByRole = new Map<FighterRole, Set<LimbId>>();
    const chordBands = sorted.map((e) => normalizeBand(e.band));
    const hasKick = chordBands.includes('kick');
    const hasSnare = chordBands.includes('snare');
    const newIndicesByRole = new Map<FighterRole, number[]>();

    for (let evIdx = 0; evIdx < sorted.length; evIdx++) {
      const ev = sorted[evIdx];
      const fighterRole = assignedRoles[evIdx];
      let usedLimbs = usedLimbsByRole.get(fighterRole);
      if (!usedLimbs) {
        usedLimbs = new Set<LimbId>();
        usedLimbsByRole.set(fighterRole, usedLimbs);
      }
      const band = normalizeBand(ev.band);
      const beat = typeof ev.beat === 'number' ? ev.beat : (ev.time - sync.offset) / spb;
      const color = ev.color ?? getDefaultColor(band);
      const badge = ev.badge ?? getDefaultBadge(band);

      let angleRad = 0;
      let side: 'left' | 'right' | 'top' = 'right';
      let assignedLimb: LimbId = 'rightArm';
      let strikeStyle: StrikeStyle = 'straightCross';

      if (band === 'kick') {
        side = crossingFlanks ? crossingFlanks.side : flanks.kickSide;
        angleRad = crossingFlanks ? crossingFlanks.kickAngle : flanks.kickAngle;
        const preferredLeg: LimbId = side === 'left' ? 'leftLeg' : 'rightLeg';
        const bothLegsFree = !usedLimbs.has('leftLeg') && !usedLimbs.has('rightLeg');

        const gapSinceLastKick = chordTime - lastKickTime;
        const isRapidDoubleKick = lastKickSide === side && gapSinceLastKick <= spb * 0.85;

        // Check if another kick follows immediately on this same flank (for intentional raise -> drop pairing)
        let nextKickSoonSameFlank = false;
        if (chordId < clusters.length - 1) {
          for (let look = chordId + 1; look < Math.min(clusters.length, chordId + 4); look++) {
            const dtLook = clusters[look][0].time - chordTime;
            if (dtLook > spb * 0.85) break;
            if (clusters[look].some((e) => normalizeBand(e.band) === 'kick')) {
              const lookMt = getMusicalTime(clusters[look][0].time, sync);
              const lookSide = crossingFlanks
                ? stageView === 'sidescroll'
                  ? 'right'
                  : (lookMt.barParity === 'A' ? 1 : -1) * (tuning.flipStartingSides ? -1 : 1) >= 0
                    ? 'right'
                    : 'left'
                : getFlankAngles(lookMt.barParity, tuning).kickSide;
              if (lookSide === side) {
                nextKickSoonSameFlank = true;
              }
              break;
            }
          }
        }

        // Martial Kick Pose Library & Double-Kick Chaining:
        if (isRapidDoubleKick && lastKickStyle === 'risingKick') {
          strikeStyle = 'axeDropKick';
        } else if (isRapidDoubleKick && lastKickStyle === 'lowSweepKick') {
          strikeStyle = 'spinningKick';
        } else if (isRapidDoubleKick) {
          strikeStyle = lastKickStyle === 'sideKick' ? 'roundhouseKick' : 'axeDropKick';
        } else if (nextKickSoonSameFlank) {
          strikeStyle = 'risingKick';
        } else {
          const kickCycle: StrikeStyle[] = crossingFlanks
            ? [
                'sideKick',
                'spinningKick',
                'roundhouseKick',
                'scissorsKick',
                'risingKick',
                'lowSweepKick',
              ]
            : [
                'sideKick',
                'spinningKick',
                'roundhouseKick',
                'scissorsKick',
                'risingKick',
                'lowSweepKick',
                'backKick',
              ];
          let picked = kickCycle[kickCounter % kickCycle.length];
          if (picked === 'backKick' && hasSnare) {
            picked = 'spinningKick';
          }
          if (picked === 'scissorsKick' && (hasSnare || !bothLegsFree)) {
            picked = 'spinningKick';
          }
          if (picked === lastKickStyle) {
            picked = kickCycle[(kickCounter + 1) % kickCycle.length];
            if (picked === 'scissorsKick' && (hasSnare || !bothLegsFree)) {
              picked = 'roundhouseKick';
            }
          }
          strikeStyle = picked;
        }

        if (strikeStyle === 'scissorsKick' && bothLegsFree) {
          assignedLimb = 'bothLegs';
          usedLimbs.add('leftLeg');
          usedLimbs.add('rightLeg');
        } else {
          assignedLimb = usedLimbs.has(preferredLeg)
            ? preferredLeg === 'leftLeg'
              ? 'rightLeg'
              : 'leftLeg'
            : preferredLeg;
          usedLimbs.add(assignedLimb);
        }

        lastKickSide = side;
        lastKickTime = chordTime;
        lastKickStyle = strikeStyle;
        kickCounter++;
      } else if (band === 'snare') {
        side = crossingFlanks ? crossingFlanks.side : flanks.snareSide;
        angleRad = crossingFlanks ? crossingFlanks.snareAngle : flanks.snareAngle;
        const preferredArm: LimbId = side === 'left' ? 'leftArm' : 'rightArm';
        const otherArm: LimbId = preferredArm === 'leftArm' ? 'rightArm' : 'leftArm';
        const bothArmsFree = !usedLimbs.has('leftArm') && !usedLimbs.has('rightArm');
        const isClone = fighterRole !== 'white';

        const rapidSameSide = lastSnareSide === side && chordTime - lastSnareTime < spb * 0.8;

        // Snare accentuates syncopation & backbeat snap; shadow clones unleash exaggerated dash-momentum punches!
        if (isClone) {
          const cloneSnareCycle: StrikeStyle[] = [
            'supermanPunch',
            'dragonLunge',
            'doublePalm',
            'overheadSnap',
            'hookPunch',
            'spinningBackfist',
          ];
          let picked = cloneSnareCycle[snareCounter % cloneSnareCycle.length];
          if (picked === lastSnareStyle) {
            picked = cloneSnareCycle[(snareCounter + 1) % cloneSnareCycle.length];
          }
          if (picked === 'doublePalm' && !bothArmsFree) {
            picked = 'dragonLunge';
          }
          strikeStyle = picked;
          if (strikeStyle === 'doublePalm') {
            assignedLimb = 'bothArms';
            usedLimbs.add('leftArm');
            usedLimbs.add('rightArm');
          } else {
            assignedLimb = usedLimbs.has(preferredArm) ? otherArm : preferredArm;
            usedLimbs.add(assignedLimb);
          }
        } else {
          assignedLimb = usedLimbs.has(preferredArm) ? otherArm : preferredArm;
          usedLimbs.add(assignedLimb);

          if (rapidSameSide) {
            // Rapid double-snare combo: snap sharply between two contrasting silhouettes
            if (lastSnareStyle === 'leadJab' || lastSnareStyle === 'straightCross') {
              strikeStyle = 'spinningBackfist';
            } else if (lastSnareStyle === 'spinningBackfist') {
              strikeStyle = 'hookPunch';
            } else {
              strikeStyle = 'straightCross';
            }
          } else if (isSyncopated) {
            // Syncopated snare pops with high-drama silhouettes (whipping backfist, power hook, palm thrust)
            const syncCycle: StrikeStyle[] = ['spinningBackfist', 'hookPunch', 'palmThrust'];
            strikeStyle = syncCycle[snareCounter % syncCycle.length];
          } else {
            const snareCycle: StrikeStyle[] = [
              'straightCross',
              'hookPunch',
              'palmThrust',
              'spinningBackfist',
              'leadJab',
            ];
            let picked = snareCycle[snareCounter % snareCycle.length];
            if (picked === lastSnareStyle) {
              picked = snareCycle[(snareCounter + 1) % snareCycle.length];
            }
            strikeStyle = picked;
          }
        }

        lastSnareSide = side;
        lastSnareTime = chordTime;
        lastSnareStyle = strikeStyle;
        snareCounter++;
      } else if (band === 'tom') {
        const isClone = fighterRole !== 'white';
        if (crossingFlanks) {
          side = crossingFlanks.side;
          angleRad = crossingFlanks.tomAngle;
          const bothArmsFree = !usedLimbs.has('leftArm') && !usedLimbs.has('rightArm');
          const legsFree = !usedLimbs.has('leftLeg') && !usedLimbs.has('rightLeg');
          const prefArm: LimbId = side === 'left' ? 'leftArm' : 'rightArm';
          const altArm: LimbId = prefArm === 'leftArm' ? 'rightArm' : 'leftArm';

          if (!hasKick && bothArmsFree && tomCounter % 4 === 2) {
            assignedLimb = 'bothArms';
            usedLimbs.add('leftArm');
            usedLimbs.add('rightArm');
            strikeStyle = isClone && tomCounter % 2 === 1 ? 'doublePalm' : 'skySlam';
          } else if (!isClone && !hasKick && legsFree && tomCounter % 4 === 3) {
            assignedLimb = side === 'left' ? 'leftLeg' : 'rightLeg';
            usedLimbs.add(assignedLimb);
            strikeStyle = 'risingSkyKick';
          } else if (!usedLimbs.has(prefArm)) {
            assignedLimb = prefArm;
            usedLimbs.add(assignedLimb);
            strikeStyle = isClone
              ? tomCounter % 3 === 0
                ? 'overheadSnap'
                : tomCounter % 3 === 1
                  ? 'shoryukenUppercut'
                  : 'supermanPunch'
              : tomCounter % 2 === 0
                ? 'shoryukenUppercut'
                : 'hammerFist';
          } else {
            assignedLimb = altArm;
            usedLimbs.add(assignedLimb);
            strikeStyle = isClone ? 'overheadSnap' : 'hammerFist';
          }
        } else if (tuning.tomMode === 'top') {
          side = 'top';
          const nudge = (tomCounter % 2 === 0 ? -1 : 1) * 0.09;
          angleRad = flanks.tomTopAngle + nudge;

          const bothArmsFree = !usedLimbs.has('leftArm') && !usedLimbs.has('rightArm');
          const legsFree = !usedLimbs.has('leftLeg') && !usedLimbs.has('rightLeg');

          if (!hasKick && bothArmsFree && tomCounter % 4 === 2) {
            assignedLimb = 'bothArms';
            usedLimbs.add('leftArm');
            usedLimbs.add('rightArm');
            strikeStyle = 'skySlam';
          } else if (!isClone && !hasKick && legsFree && tomCounter % 4 === 3) {
            assignedLimb = flanks.kickSide === 'left' ? 'rightLeg' : 'leftLeg';
            usedLimbs.add(assignedLimb);
            strikeStyle = 'risingSkyKick';
          } else {
            const prefArm: LimbId =
              tomCounter % 2 === 0
                ? flanks.kickSide === 'left'
                  ? 'rightArm'
                  : 'leftArm'
                : flanks.kickSide === 'left'
                  ? 'leftArm'
                  : 'rightArm';
            assignedLimb = usedLimbs.has(prefArm)
              ? prefArm === 'leftArm'
                ? 'rightArm'
                : 'leftArm'
              : prefArm;
            usedLimbs.add(assignedLimb);
            strikeStyle = isClone
              ? tomCounter % 3 === 0
                ? 'overheadSnap'
                : tomCounter % 3 === 1
                  ? 'shoryukenUppercut'
                  : 'hammerFist'
              : tomCounter % 2 === 0
                ? 'shoryukenUppercut'
                : 'hammerFist';
          }
        } else {
          const baseLeft = mt.barParity === 'B';
          const useLeft = tomCounter % 2 === 0 ? baseLeft : !baseLeft;
          side = useLeft ? 'left' : 'right';
          angleRad = useLeft ? Math.PI + 0.42 : -0.42;
          const prefArm: LimbId = useLeft ? 'leftArm' : 'rightArm';
          assignedLimb = usedLimbs.has(prefArm)
            ? prefArm === 'leftArm'
              ? 'rightArm'
              : 'leftArm'
            : prefArm;
          usedLimbs.add(assignedLimb);
          strikeStyle = isClone
            ? tomCounter % 2 === 0
              ? 'overheadSnap'
              : 'supermanPunch'
            : tomCounter % 2 === 0
              ? 'spinningBackfist'
              : 'hookPunch';
        }
        tomCounter++;
      } else {
        // Hi-Hat ('hat'): Upper-Left & Upper-Right in Centered; strictly front-upper in Sidescroll / Crossing
        const isClone = fighterRole !== 'white';
        const roleHatIdx = hatCounterByRole[fighterRole];
        const hatStyles: StrikeStyle[] = ['knifeHand', 'diagParry', 'diagJab', 'elbowSlash'];

        if (crossingFlanks) {
          side = crossingFlanks.side;
          angleRad = crossingFlanks.hatAngle;
          const preferredArm: LimbId = side === 'left' ? 'leftArm' : 'rightArm';
          const otherArm: LimbId = preferredArm === 'leftArm' ? 'rightArm' : 'leftArm';

          if (!usedLimbs.has(preferredArm)) {
            assignedLimb = preferredArm;
            strikeStyle = hatStyles[roleHatIdx % hatStyles.length];
          } else if (!usedLimbs.has(otherArm)) {
            assignedLimb = otherArm;
            strikeStyle = hatStyles[roleHatIdx % hatStyles.length];
          } else if (!isClone) {
            assignedLimb = side === 'right' ? 'rightLeg' : 'leftLeg';
            strikeStyle = 'risingKick';
          } else {
            assignedLimb = otherArm;
            strikeStyle = hatStyles[roleHatIdx % hatStyles.length];
          }
          usedLimbs.add(assignedLimb);
          lastHatSide = side;
          lastHatTime = chordTime;
          hatCounterByRole[fighterRole]++;
          hatCounter++;
        } else {
          let hatSide: 'left' | 'right';
          if (ev.lane === 0) {
            hatSide = 'left';
          } else if (ev.lane === 1) {
            hatSide = 'right';
          } else {
            const sixteenthIdx = Math.round(beat * 4);
            hatSide = sixteenthIdx % 2 === 0 ? 'left' : 'right';
          }

          if (chordTime - lastHatTime < 0.32 && hatSide === lastHatSide && !hasSnare) {
            hatSide = lastHatSide === 'left' ? 'right' : 'left';
          }

          side = hatSide;
          angleRad = hatSide === 'left' ? flanks.hatLeftAngle : flanks.hatRightAngle;

          const preferredArm: LimbId = hatSide === 'left' ? 'leftArm' : 'rightArm';
          const otherArm: LimbId = preferredArm === 'leftArm' ? 'rightArm' : 'leftArm';

          if (!usedLimbs.has(preferredArm)) {
            assignedLimb = preferredArm;
            strikeStyle = hatStyles[roleHatIdx % hatStyles.length];
          } else if (!usedLimbs.has(otherArm)) {
            assignedLimb = otherArm;
            strikeStyle = hatStyles[roleHatIdx % hatStyles.length];
          } else if (!isClone) {
            assignedLimb = usedLimbs.has('leftLeg') ? 'rightLeg' : 'leftLeg';
            strikeStyle = 'risingKick';
          } else {
            assignedLimb = otherArm;
            strikeStyle = hatStyles[roleHatIdx % hatStyles.length];
          }
          usedLimbs.add(assignedLimb);
          lastHatSide = hatSide;
          lastHatTime = chordTime;
          hatCounterByRole[fighterRole]++;
          hatCounter++;
        }
      }

      // Respect user Add / Remove edits in HitstopPoseLibrary per performer & band
      if (poseLibrary) {
        const perfStrikes = poseLibrary.performers?.[fighterRole]?.strikes;
        if (perfStrikes) {
          const activeInBand = Object.values(perfStrikes).filter((s) => s.band === band);
          if (activeInBand.length > 0) {
            const customInBand = activeInBand.filter((s) => s.isCustom);
            const stillExists = Boolean(perfStrikes[strikeStyle]);
            const bandIdx =
              band === 'kick'
                ? kickCounter
                : band === 'snare'
                  ? snareCounter
                  : band === 'tom'
                    ? tomCounter
                    : Math.max(0, hatCounterByRole[fighterRole] - 1);
            if (!stillExists) {
              const fallbackDef = activeInBand[bandIdx % activeInBand.length];
              strikeStyle = fallbackDef.style;
            } else if (customInBand.length > 0 && bandIdx % Math.max(2, activeInBand.length) >= activeInBand.length - customInBand.length) {
              const customPick = customInBand[bandIdx % customInBand.length];
              strikeStyle = customPick.style;
            }
          }
        }
      }

      // Link previous/next timing for each occupied limb *within* the same fighterRole
      const occupiedLimbs: Array<Exclude<LimbId, 'bothArms' | 'bothLegs'>> =
        assignedLimb === 'bothArms'
          ? ['leftArm', 'rightArm']
          : assignedLimb === 'bothLegs'
            ? ['leftLeg', 'rightLeg']
            : [assignedLimb];

      let prevLimbTime: number | null = null;
      let prevLimbAngleRad: number | null = null;
      for (const limb of occupiedLimbs) {
        const roleLimbKey = `${fighterRole}:${limb}`;
        const prevIdx = lastCueIdxByRoleLimb.get(roleLimbKey);
        if (prevIdx !== undefined) {
          const prevCue = mapped[prevIdx];
          if (prevLimbTime === null || prevCue.time > prevLimbTime) {
            prevLimbTime = prevCue.time;
            prevLimbAngleRad = prevCue.angleRad;
          }
          if (prevCue.nextLimbTime === null) {
            prevCue.nextLimbTime = ev.time;
            prevCue.nextLimbStyle = strikeStyle;
          }
        }
        lastCueIdxByRoleLimb.set(roleLimbKey, globalIdx);
      }

      const rolePrevChordTime = lastRoleClusterTime[fighterRole];
      mapped.push({
        id: `cue-${globalIdx}`,
        index: globalIdx,
        time: ev.time,
        beat,
        barIndex: mt.barIndex,
        barParity: mt.barParity,
        band,
        rawBand: ev.band,
        color,
        badge,
        energy: ev.energy,
        lane: ev.lane,
        source: ev.source,
        angleRad,
        side,
        chordId,
        chordSize: sorted.length,
        chordBands,
        assignedLimb,
        strikeStyle,
        isSyncopated,
        comboIndex: comboRun,
        prevChordTime: rolePrevChordTime,
        nextChordTime: null,
        prevLimbTime,
        nextLimbTime: null,
        nextLimbStyle: null,
        prevLimbAngleRad,
        crossingBarProgress: crossingChordProgress.get(chordId),
        fighterRole,
        isKiExplosion,
      });

      const listForRole = newIndicesByRole.get(fighterRole);
      if (listForRole) listForRole.push(globalIdx);
      else newIndicesByRole.set(fighterRole, [globalIdx]);

      globalIdx++;
    }

    // Close nextChordTime links per role so each clone's hitstop fills its own real idle gap!
    for (const [role, indices] of newIndicesByRole.entries()) {
      for (const prevIdx of lastRoleCueIndices[role]) {
        mapped[prevIdx].nextChordTime = chordTime;
      }
      lastRoleClusterTime[role] = chordTime;
      lastRoleCueIndices[role] = indices;
    }
  });

  return mapped;
}

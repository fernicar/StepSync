# Fighting Stickman Rhythm Visualizer & Prototype — Starter Prompt

Build a focused, animation-first web app (React + TypeScript + HTML5 2D Canvas + Web Audio) that reimagines a rhythm game / music visualizer as a **center-stage fighting stickman defending their personal space in sync with the drums**.

> **Priority for this first prototype:** Do **not** spend effort on complex backgrounds, WebGL shaders, or heavy chrome yet. Keep the stage clean and minimal (dark canvas, crisp vector geometry) so we can **focus 100% on solving the procedural stickman animation, radial note readability, multi-hit poses, and rhythmic entertainment value** first—especially in **Demo (auto-play)** mode.

---

## 1. Core Concept: The Personal Space Circle

- A procedural, articulated **stickman fighter** stands in the **center** of the canvas.
- Surrounding the stickman is a visible **Personal Space Circle** (the radial equivalent of a StepMania hit line / receptor bar).
- Instead of arrows falling down vertical lanes, **incoming rhythm cues** travel inward from outside the arena toward the perimeter of the Personal Space Circle.
- The exact moment a cue touches the Personal Space Circle (`t === event.time`) is the hit window:
  - In **Demo** mode, the stickman automatically executes a perfectly timed kick, punch, uppercut, or parry that connects right on the ring edge and shatters/deflects the incoming cue.
  - In **Input** / **Sync** mode, the player presses **`D F J K`** (or Arrow keys) as cues reach the circle to defend the personal space; missed cues breach the ring and trigger a brief stumble/hit-recoil animation.

---

## 2. Spatial Trajectories & Bar A / Bar B Swapping

Derive musical time deterministically from the loaded track's `sync.bpm` and `sync.offset`:
- `beatFloat = (currentTime - sync.offset) / (60 / sync.bpm)`
- `barIndex = Math.floor(beatFloat / 4)`
- `barParity = ((barIndex % 2) + 2) % 2 === 0 ? 'A' : 'B'`

Map incoming drum cues around the Personal Space Circle using Bar A / Bar B alternation so the stickman naturally pivots and fights across the whole arena in 2-bar musical phrases:

1. **Kick (`kick`, amber, badge `K`) & Snare (`snare`, emerald, badge `C`/`S`) — Horizontal Flanks (Swapping on Bar A / Bar B):**
   - Approach horizontally from opposite **Left** and **Right** sides toward mid/low-body height on the circle.
   - **Bar A:** Kick comes from the **Left**, Snare comes from the **Right** (or configurable).
   - **Bar B:** They **swap sides** — Kick comes from the **Right**, Snare comes from the **Left**.
   - *(Optional toggle in the tuning panel to flip or lock sides so we can compare readability and choreography.)*
2. **Hi-Hat (`hat`, sky blue, badge `H`) — Upper Diagonals:**
   - Approach from the **Upper-Left (`~135°`)** and **Upper-Right (`~45°`)** diagonals toward upper-body / head height on the circle.
   - Alternate Left/Right diagonal cleanly based on the event's `lane` (`D` = lane 0 → Upper-Left, `F` = lane 1 → Upper-Right) or 1/16th parity so fast hi-hat runs produce crisp alternating diagonal strikes/deflections.
3. **Tom (`tom` / pink custom bands, badge `T`) — Overhead Drop (Top):**
   - Falls from the **Top (`90°` straight down, or slightly angled left/right by Bar A/B)** toward the crown of the Personal Space Circle.
   - Include a small toggle (`Tom: Top Drop` vs `Tom: Side Swap`) so we can test which looks and reads better during drum fills.

---

## 3. Procedural Stickman Animation (Main Engineering Focus)

Treat this as the heart of the app—make the stickman look genuinely **fluid, martial, weighted, and readable** at 60fps:

- **Articulated 2D Skeleton + 2-Bone IK:**
  - Model head, neck, torso/spine, hip/pelvis, left/right shoulders → elbows → hands, and left/right hips → knees → feet (planted on a subtle ground line under the circle).
  - Use **2-bone analytical Inverse Kinematics (IK)** (with natural knee/elbow bend directions) so whichever limb strikes an incoming cue actually **reaches the exact contact point on the Personal Space Circle** without stretching or detaching.
- **Rhythmic Idle Bounce & Stance Shift:**
  - Between hits, keep the stickman alive in a grounded martial-arts guard bouncing gently on `beatPhase`, shifting torso weight and facing toward the current Bar A / Bar B lead side.
- **Distinct Strike Archetypes per Drum Band:**
  - **Kick (`K`):** Heavy planted-foot **side kick / roundhouse kick** (with torso counter-lean and guard arm tucked) extending straight to the Left/Right ring edge. Vary occasionally (e.g., high kick vs low-mid thrust kick on strong beats) for variety.
  - **Snare (`S`/`C`):** Snappy **cross punch / jab / backfist** with shoulder/torso twist and crisp snap-back recovery.
  - **Hi-Hat (`H`):** Fast, light **upper-diagonal jabs, knife-hand parries, or deflection blocks** capable of handling rapid 1/8th and 1/16th streams cleanly without limbs tangling.
  - **Tom (`T`):** Dramatic **overhead uppercut, rising knee/sky-kick, or two-hand overhead guard slam** meeting the falling cue at the top of the circle.
- **Simultaneous Chords (Jumps / Hands) Must Compose Cleanly:**
  - Real drum charts frequently fire 2–3 bands on the exact same beat (e.g., `Kick + Hi-Hat`, `Snare + Hi-Hat`, `Kick + Snare`).
  - Design a **limb allocator / pose composer** so simultaneous hits coordinate naturally instead of overwriting each other:
    - Example: `Kick (Left)` uses the left leg while `Hi-Hat (Upper-Right)` uses the right arm simultaneously.
    - Example: `Kick + Snare` executes a dynamic split-stance kick-and-counter-punch pose.
    - Example: `Double Hi-Hat` or `Tom + Kick` allocates free limbs without ever breaking knee/elbow constraints.
- **Anticipation, Impact & Follow-Through:**
  - **Lookahead Anticipation (in Demo / Sync):** Because future `drumEvents` are known ahead of time, coil the torso / chamber the striking leg or fist `~60–110ms` before `event.time` so strikes snap out with realistic martial weight and land *exactly* on the beat.
  - **Impact Frame & Visual Clarity:** At contact, flash a crisp radial impact arc + directional hit sparks on the Personal Space Circle, apply a brief micro-stretch/recoil, and shatter/knock away the defeated cue.
  - **Smooth Spring Recovery:** Return limbs smoothly to the rhythmic guard stance after follow-through.

---

## 4. Reusing Existing Project Assets (`public/`)

This app will use the **exact same companion assets** from my StepSync project's `public/` folder:
- `/166.m4a` — default music track (loaded automatically on startup)
- `/166.stepsync.json` — default synchronized chart & metadata (loaded automatically on startup)
- Also allow loading any other audio file + `.stepsync.json` via file input or drag-and-drop.

### Expected `.stepsync.json` Structure (`StepSyncProject`, `version: 1`)
```ts
interface DrumEvent {
  time: number;          // seconds from audio start
  beat?: number;
  band: string;          // 'kick' | 'snare' | 'hat' | custom tom band id
  color?: 'amber' | 'emerald' | 'sky' | 'pink' | 'violet';
  badge?: string;        // 'K' | 'C' | 'H' | 'T'
  energy: number;
  lane: 0 | 1 | 2 | 3;   // 0: D (Left), 1: F (Down), 2: J (Up), 3: K (Right)
  source: 'drum' | 'user';
}

interface Section {
  id: string;
  beat: number;
  label: string;
  density: 'Sparse' | 'Medium' | 'Dense';
  preset?: string;
}

interface StepSyncProject {
  version: 1;
  exportedAt: string;
  audioMeta: { fileName: string; sampleRate: number; duration: number } | null;
  sync: { bpm: number; offset: number; metronomeActive: boolean; volume: number };
  sections: Section[];
  difficultyMatrix: Record<'Sparse' | 'Medium' | 'Dense', Record<'easy' | 'normal' | 'hard', {
    subdivision: 0 | 1 | 2 | 4 | 8 | 16 | 'all';
    maxChords: 1 | 2 | 3 | null;
  }>>;
  laneRules: Array<{
    id: string; name: string; enabled: boolean;
    lane: 0 | 1 | 2 | 3; altLane?: 0 | 1 | 2 | 3 | null;
    color: string; badge: string;
  }>;
  simulatorDifficulty: 'easy' | 'normal' | 'hard';
  simSoundMode?: 'demo' | 'sync' | 'input';
  simSoundEnabled: { kick: boolean; snare: boolean; hat: boolean; tom?: boolean };
  simVolume: number;
  manualEdits: { suppressions: any[]; additions: any[] };
  drumEvents?: DrumEvent[];
}
```

- Filter `drumEvents` through `sections` + `difficultyMatrix` + `laneRules` priority order when switching between **`Easy`**, **`Normal`**, and **`Hard`** difficulties (keeping `Easy`, `Normal`, `Hard` as clean labels).
- Treat any band not equal to `'kick' | 'snare' | 'hat'` as `'tom'` (so custom tom bands in `laneRules` automatically work).

---

## 5. Modes, Audio & Minimal Animation Sandbox Controls

Keep the UI minimal and out of the way of the center canvas:

1. **Modes (`Demo` | `Sync` | `Input`):**
   - Default to **`Demo`** on startup so I can hit `Space` and immediately watch the stickman fight in sync with the music.
   - **`Sync`**: Synthesizes optional Web Audio drum clicks (Kick/Snare/Hi-Hat/Tom) in sync with playback while letting me test `D F J K` inputs.
   - **`Input`**: Strictly triggers stickman attacks and optional drum sounds from my live `D F J K` (or Arrow key) hits, judging accuracy against the Personal Space Circle (`Marvelous <= 22.5ms`, `Perfect <= 45ms`, `Great <= 90ms`, `Good <= 135ms`, `Boo <= 180ms`, `Miss > 180ms`).
2. **Transport & Slow-Motion Inspection:**
   - **`Space`**: Play / Pause
   - **Timeline Scrubber** with section labels (so I can jump straight to Chorus / Verse / Instrumental fills to inspect choreography)
   - **Playback Rate selector** (`0.25×`, `0.5×`, `0.75×`, `1.0×`) — crucial for debugging limb IK, anticipation, and multi-hit poses in slow motion!
   - **Difficulty selector**: `Easy` / `Normal` / `Hard`
   - **Audio Volume** + optional **Sim Drum Sound** toggle
3. **Compact Animation Tuning Drawer (for rapid iteration):**
   - **Approach Lead Time** (how long cues travel from spawn to the Personal Space Circle, e.g. `0.45s – 1.2s`)
   - **Personal Space Radius**
   - **Anticipation Wind-up (ms)** (how early the stickman chambers before impact in Demo mode)
   - **Bar A / B Side Swap** toggle (ON by default)
   - **Tom Trajectory** toggle (`Top Drop` vs `Side Swap`)
   - **Show Key Hints (`D F J K`)** & **Show IK / Debug Vectors** toggle (draws joint pivots, target points on the ring, current Bar A/B, beat phase, and active limbs so we can diagnose any awkward pose immediately)

---

## 6. Success Criteria for Prototype v1

- Loads `/166.m4a` and `/166.stepsync.json` out of the box and runs at a locked 60fps in **Demo** mode.
- Scrubbing or looping stays 100% deterministic and in sync with the audio clock.
- Kicks, Snares, Hi-Hats, and Toms are visually unmistakable in both trajectory and stickman move vocabulary, swapping sides smoothly across Bar A and Bar B.
- Simultaneous drum chords produce natural coordinated martial poses rather than snapping or broken limbs.
- Slow-motion (`0.5×`) makes it easy to inspect and iteratively polish the animation feel before we ever think about visual themes or shaders.

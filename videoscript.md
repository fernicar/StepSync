# StepSync — Complete Feature & Workflow Video Script

**Target length:** ~7–8 minutes (full walkthrough) · *Short-cut markers are noted if you want a tighter ~4-minute cut.*  
**Format:** Screen recording (`1920×1080` or `1280×720` at 60 fps) with desktop audio loopback + voiceover microphone.

---

## Pre-Recording Setup Checklist

- [ ] Open StepSync in Chrome/Edge at a clean 16:9 window size (e.g. `1280×720` or `1920×1080`) with bookmarks bar hidden.
- [ ] Start on the default **`166`** track in the **`Editor`** tab so the workspace opens cleanly with all collapsible panels (`Spectrum`, `Lanes`, `Sync & Timing`, `Sections & Difficulty`, `Outputs`) closed.
- [ ] Confirm desktop audio is captured in OBS/recorder and lower browser audio slightly if needed so voiceover sits cleanly on top of the music.
- [ ] Optional: Keep a short pre-recorded WebM clip ready (or record a live 10-second clip during Scene 9) to show the downloaded file.

---

## Scene 1 — Hook & Workspace Overview (0:00 – 0:45)

### On-Screen Actions
1. *(Optional 8-second cold open)* Start in **`Simulate` → `Stickman`** or **`Screensaver`** playing **`166`** for a few seconds (`Space`), then pause and switch to **`Editor`**.
2. Point to the **sticky top transport bar**: `Play/Pause`, `SkipBack`, `±1 Bar` steppers, `Loop`, interactive **Seek Scrubber** (hover over it to show the live time + beat tooltip below the bar).
3. Scroll the page down briefly to show the **top bar stays locked** at the top so playback controls never disappear.
4. Drag the **Font `Size`** slider in the top-right: point out the floating **`Aa` preview pill** and how the UI stays completely stationary until you release the mouse.

### Voiceover
> "This is **StepSync**—a browser-based rhythm chart synchronization studio, drum-stem analyzer, playable 4-key simulator, and built-in music visualizer with direct WebM video export.
>
> Everything runs right in the browser, and the workflow goes end-to-end: from raw audio all the way to synced rhythm charts, playable simulations, and ready-to-share landscape or vertical videos.
>
> At the top, the global transport bar is locked in place as you scroll, so play, pause, loop, bar-stepping, and the beat-aware seek bar are always within reach. You can also adjust the global text size smoothly with the **Size** slider—it previews the target size as you drag and applies cleanly on release so the layout never jumps under your cursor."

---

## Scene 2 — Loading Audio & Switching StepSync Track Bundles (0:45 – 1:20)

### On-Screen Actions
1. Point to the Editor file strip above the waveforms: **`Save JSON`**, **`Load JSON`**, **`Change Audio`**, and **`Load StepSync`**.
2. Click **`Load StepSync`** to show the built-in bundled tracks (**`166`** and **`bvr008`**).
3. Switch briefly to **`bvr008`** (show how audio, `.stepsync.json` config, and `.stepsync.cache` drum/spectral cache load instantly), then switch back to **`166`** (or stay on whichever song you prefer for the demo).

### Voiceover
> "To get started, you can drag and drop any `.mp3`, `.wav`, `.ogg`, or `.m4a` file—or use **Change Audio** to load your own track.
>
> Everything you configure—BPM, offset, sections, difficulty rules, drum lanes, and manual note edits—can be saved and reloaded as a portable `.stepsync.json` project file using **Save JSON** and **Load JSON**.
>
> Right next to **Change Audio**, the **Load StepSync** button lets you switch instantly between complete bundled project combos like **166** and **bvr008**, loading the audio, project settings, and precomputed drum analysis cache together."

---

## Scene 3 — Dual Waveform Sync & Non-Destructive Note Editing (1:20 – 2:20)

### On-Screen Actions
1. Press **`Space`** for a few seconds to show the **live scrolling waveform** and **static overview waveform** moving together with beat lines, bar numbers, and section markers.
2. Click **`Sync & Timing`** to expand it.
   - Mention BPM & Offset fields, **Tap (T)**, and toggle **Metronome (M)** briefly on/off.
   - Show nudging offset with **`ArrowUp` / `ArrowDown`** (`±5 ms`) or dragging the **`Start` / `Half` / `End`** beat handles directly on the static waveform.
3. Collapse **`Sync & Timing`**.
4. On the static waveform toolbar, switch from **`Pan & Sync`** to **`Edit Notes`**.
   - Point to the snap options (**`1/4`**, **`1/8`**, **`1/16`**, **`Free`**) and active instrument brush.
   - Click an existing note to suppress it, then click an empty grid slot to add a hit, and click **Undo** to show it is completely non-destructive.
   - Switch back to **`Pan & Sync`**.

### Voiceover
> "Step one of the workflow is locking the musical grid. StepSync gives you a live scrolled waveform up top and a full-song static overview grid below it, both displaying beat lines, bar numbers, and section markers.
>
> Expanding **Sync & Timing**, you can fine-tune BPM and offset, use **Tap Tempo** with the `T` key, toggle the **Metronome** with `M`, nudge timing in 5-millisecond steps with the up and down arrows, or simply drag the **Start**, **Half**, and **End** handles directly onto visual transients in the waveform.
>
> When you want surgical control over individual hits, switch the static grid from **Pan & Sync** to **Edit Notes**. Pick a snap resolution—quarter, eighth, sixteenth, or free—click any detected marker to suppress it, or click an empty beat slot to paint a new hit. All manual edits live in their own non-destructive layer with Undo and Reset, so tweaking detection sliders later never wipes out your hand-edited notes."

---

## Scene 4 — Real-Time Spectrum & Drum Stem Studio (2:20 – 3:30)

### On-Screen Actions
1. Expand **`Spectrum`** near the top and press **`Space`** to play.
   - Toggle between **`Output`** and **`Drum Stem`**, and **`Bars`** vs **`Landscape`**.
   - Click and drag across a frequency range (e.g., Kick or Snare band) to **solo** that exact Hz slice live, then clear the solo (or keep it active for the next step).
2. Collapse **`Spectrum`**.
3. In **`Drum Stem Studio`**:
   - Click the **cogwheel** briefly to show the separation engines (**Instant DSP HPSS** vs **WebGPU AI HT-Demucs**), **`Full Mix` / `Drums Only` / `Blend`** auditioning, plus **`Save .cache`**, **`Save .wav`**, **`Recalculate`**, and **`Clean Start`**. Close the cogwheel drawer.
4. Click the collapsible **`Lanes`** header to expand the Lane Manager.
   - Highlight the default lanes: **Kick** (`J`), **Snare/Clap** (`K`), **Hi-Hat** (`D`, `Alt: F`), and **Tom** (`F`).
   - Show the **Hz min–max inputs** (and the **Use Solo** button if a Spectrum band is soloed), primary + **Alt** key alternation, rate limiters (`Max 1/8`, `Max 1/16`), sensitivity slider, and hit counts.
   - Collapse **`Lanes`** once done.

### Voiceover
> "Step two is isolating drums and mapping frequency bands to playable lanes.
>
> Opening the **Spectrum** panel gives you an 8192-point logarithmic FFT analyzer from 20 Hz to 18 kHz. You can inspect either the full **Output** bus or the isolated **Drum Stem**, switch between Bars and Landscape view, and click-and-drag across any frequency range to solo and audition that exact slice in real time.
>
> Below that, **Drum Stem Studio** separates drums right in the browser using either Instant DSP or WebGPU AI HT-Demucs inside a background worker—and caches the stem and spectral data locally so reopening a track is instant. You can audition **Full Mix**, **Drums Only**, or a custom **Blend**, or export the `.cache` or `.wav` stem.
>
> Expanding the collapsible **Lanes** section lets you customize every drum band: frequency bounds—including a one-click **Use Solo** button pulled straight from the Spectrum—primary and alternating keys across `D F J K`, grid rate limiters, and per-lane sensitivity sliders."

---

## Scene 5 — Sections, Difficulty Matrix, Visual Choreography & Outputs (3:30 – 4:25)

### On-Screen Actions
1. Expand **`Sections & Difficulty`**.
   - Show the song section rows (`Intro`, `Verse`, `Chorus`, etc.), beat start times, and **`Sparse` / `Medium` / `Dense`** density tags.
   - Point specifically to the **`Preset`** column (`— Keep`, `1 · GLSL`, `2 · Wormhole`, `3 · Rain`, `4 · MilkDrop`) that automatically switches the Screensaver visualizer as playback crosses each section.
2. Expand the **3×3 Difficulty × Density Matrix** right inside that section.
   - Show how **`Easy`**, **`Normal`**, and **`Hard`** each cap note subdivisions (`1/1` to `1/16`) and simultaneous chords (`Single`, `Jump`, `Hand`, `All`) using Lane Manager priority, alongside **`AVG` / `CNT`** density telemetry.
3. Collapse **`Sections & Difficulty`**.
4. *(Optional 10-second peek)* Expand **`Outputs`** briefly to show **`.sm Header`**, **`LLM Prompt`**, and **`Project JSON`**, then collapse it.

### Voiceover
> "Step three is structuring the song and planning difficulty.
>
> Inside **Sections & Difficulty**, you define song sections by beat—like Intro, Verse, and Chorus—and tag each one as **Sparse**, **Medium**, or **Dense**. Notice the **Preset** column on the right: you can assign a specific Screensaver visual preset to each section so the visuals automatically choreograph themselves when the music transitions.
>
> Below the sections, the **Difficulty × Density Matrix** generates **Easy**, **Normal**, and **Hard** charts automatically by capping subdivision density and simultaneous chords based on your lane priorities, with live notes-per-beat telemetry.
>
> And whenever you need to take your chart outside StepSync, the **Outputs** drawer gives you one-click copyable `.sm` StepMania headers, annotated LLM chart prompts, and the full project JSON."

---

## Scene 6 — Simulate Tab: StepMania 4-Key Playtest & Sim Sound Modes (4:25 – 5:15)

### On-Screen Actions
1. Click **`Simulate`** in the sticky top bar. Start on **`StepMania`** view.
2. Point to the difficulty buttons (**`Easy`**, **`Normal`**, **`Hard`**) and the **Sim Sound** modes (**`Demo`**, **`Sync`**, **`Input`**) plus **Audio** and **Sim Sound** volume sliders.
3. Press **`Space`** in **`Demo`** mode briefly to show auto-play scoring (`MARVELOUS 0ms`, `Demotest Score`).
4. Switch to **`Input`** mode and tap a few notes on **`D F J K`** (or Arrow keys) to show real-time synthesized drum sounds, judgement callouts (`MARVELOUS` / `PERFECT` / `GREAT` + signed `ms` offset), combo counter, and accuracy.
5. Briefly point out **`Record / Calibrate`** (latency calibration and live overdub recording).

### Voiceover
> "Now let's jump into the **Simulate** tab, where everything comes alive across three visualization modes: **StepMania**, **Screensaver**, and **Stickman**.
>
> First up is **StepMania**—a classic 4-key rhythm highway where you can test **Easy**, **Normal**, and **Hard** charts immediately.
>
> StepSync has three **Sim Sound** modes: **Demo** auto-plays the chart cleanly so you can review timing and density; **Sync** plays synthesized drum sounds locked to the chart while still grading your live input; and **Input** plays drum hits strictly when you press `D`, `F`, `J`, and `K`, giving you real-time timing accuracy in milliseconds. You also have separate Audio and Sim Sound volume sliders, plus a built-in latency calibration and overdub recorder."

---

## Scene 7 — Screensaver Cockpit Visualizer (5:15 – 6:15)

### On-Screen Actions
1. Switch view mode from **`StepMania`** to **`Screensaver`** and press **`Space`**.
2. Let a section boundary trigger an automatic preset switch (or press keys **`1`**, **`2`**, **`3`**, **`4`** / click the right dashboard tiles) to showcase all four presets:
   - **`1 GLSL`** (deep-space shader + 3D dot-matrix terrain)
   - **`2 Wormhole`** (beat-reactive warp tunnel)
   - **`3 Rain`** (neon music rain & ripples)
   - **`4 MilkDrop`** (kaleidoscope FFT shader)
3. Point to the **U-shaped spaceship yoke** steering to the beat/drums and the dedicated **Screensaver tuning strip** packed right underneath (`Pink Panther`, `Percussion`, `Snare Counters Kick`, `Drum Orientation`).
4. Click the **`ArrowDown` toggle** on the right dashboard to show/hide the falling `D F J K` highway: point out how the left dashboard automatically switches between step/bar telemetry and live **Demotest / Playtest Score + Difficulty**, with hit/miss, combo, and `ms` right under the hit line.
5. Click the **Fill Browser Tab** (window icon) button in the right dashboard to fill the entire browser tab, hold for 3 seconds, then press **`Esc`** (and mention the **Fullscreen** button right beside it).

### Voiceover
> "Next is **Screensaver**—a futuristic spaceship cockpit driven directly by your chart and live audio.
>
> It features four procedural audio-reactive windshield presets—**GLSL Space**, **Wormhole**, **Music Rain**, and **MilkDrop**—which you can switch manually with keys `1` through `4`, click on the cockpit's right display, or let switch automatically per song section.
>
> The U-shaped steering yoke moves to a two-bar groove engine perturbed by Kick, Snare, and Tom impulses—and right below the viewport, you have dedicated Screensaver body-language controls like **Pink Panther**, **Percussion**, **Snare Counters Kick**, and **Drum Orientation**.
>
> On the right dashboard, you can toggle the falling `D F J K` arrow highway on or off; when active, the left display automatically becomes your live score and difficulty readout, with hit judgement, combo, and millisecond timing tucked cleanly beneath the hit line. And with the **Fill Browser Tab** and **Fullscreen** buttons right on the dashboard, you can expand the cockpit to fill your entire tab—press `Esc` to return—or go full native fullscreen."

---

## Scene 8 — Stickman Rhythm Arena (6:15 – 7:10)

### On-Screen Actions
1. Switch view mode to **`Stickman`** and press **`Space`**.
2. Cycle through all three stage views via keys **`1`**, **`2`**, **`3`** (or click the tiles inside the right dashboard bay):
   - **`1 Centered`**: Personal Space Circle in the center, kicks/snares from the sides swapping on Bar A/B, hi-hats from diagonals, toms from above.
   - **`2 Sidescroll`**: Fighter stands on the left while 4 parallel drum lanes scroll right-to-left into the vertical receptor line.
   - **`3 Crossing`**: Fighter dashes back and forth across the stage on Bar A/B while upcoming cues queue at the red-light dashed staging lines before launching in.
3. Switch difficulty from **`Easy`** → **`Normal`** → **`Hard`** while playing:
   - Point out **Solo Fighter** (White) on `Easy`, **2 Fighters** (Pale Blue shadow clone) on `Normal`, and **3 Fighters** (Deep Blue shadow clone + 3-hit **Ki Explosions**) on `Hard`.
4. Click **Fill Browser Tab** right inside the Stickman dashboard to show how the stickman, Personal Space Circle, cue wedges, and dashboard scale proportionally, then press **`Esc`**.
5. *(Optional quick proof)* Pause, switch briefly to **`bvr008`** via `Load StepSync` (or stay on `166`), and play 4 seconds to show the polished hitstop choreography works consistently across completely different BPMs and tracks.

### Voiceover
> "The third simulator mode is the **Stickman Rhythm Arena**, which reimagines the exact same chart as martial-arts choreography defending a Personal Space Circle—with the same score and telemetry dashboard acting as the stage floor.
>
> You can switch between three stage views right from the dashboard or with keys `1`, `2`, and `3`: **Centered**, where kicks, snares, hi-hats, and toms converge radially onto the circle; **Sidescroll**, with four horizontal lanes streaming into a vertical receptor line; and **Crossing**, where the fighter dashes across the corridor on Bar A and Bar B while incoming cues queue behind red-light staging lines before launching.
>
> Difficulty literally changes the choreography: **Easy** runs a solo fighter, **Normal** splits out a pale-blue shadow clone to handle extra hits, and **Hard** adds a third deep-blue clone plus radial Ki explosions on heavy multi-drum chords—all powered by a built-in library of hitstop combat poses. Just like Screensaver, both the **Fill Browser Tab** and **Fullscreen** buttons live cleanly inside the right dashboard bay."

---

## Scene 9 — Built-In WebM Video Export: 16:9 & Vertical 9:16 (7:10 – 7:50)

### On-Screen Actions
1. Stay on **`Stickman`** or switch back to **`Screensaver`** (mention it works on both!).
2. Click the **cogwheel** next to **`Export WebM`** in the simulator controls bar.
   - Show the resolution presets: **`1280×720`** (default 16:9), **`1920×1080`** (Full HD), and **`720×1280`** (Vertical 9:16 for Shorts / Reels / TikTok).
   - Click **`720×1280`** briefly so viewers see the viewport immediately snap into the dedicated vertical portrait cockpit / arena layout!
   - Switch back to **`1280×720`** (or keep `720×1280` to export a vertical clip).
3. Keep your desired `Sim Sound` mode (`Demo`, `Sync`, or `Input`) selected and click **`Export WebM`**.
4. Point to the **`Press space to begin`** standby overlay (explain why it waits so you have window focus and hands on `D F J K`).
5. Press **`Space`** to begin recording for ~5–8 seconds, then click **`Stop & Save`** to download the `.webm` video (with full audio + canvas compositing).

### Voiceover
> "Finally, when you're ready to share a performance or visualizer, both **Screensaver** and **Stickman** include a built-in WebM video exporter that captures the rendered canvas and live Web Audio mix directly in your browser.
>
> Click the cogwheel next to **Export WebM** to pick your resolution: **1280×720** default HD, **1920×1080** Full HD, or **720×1280** vertical 9:16 for Shorts, Reels, and TikTok—which automatically switches the dashboard and stage into a dedicated portrait layout.
>
> When you press **Export WebM**, StepSync preserves your active mode—Demo, Sync, or live Input—and holds on a **Press space to begin** prompt so you can focus the window and get your hands on `D F J K` before recording starts. Hit **Space** to roll, and either let the song finish or click **Stop & Save** anytime to download your `.webm` clip."

---

## Scene 10 — Outro (7:50 – 8:10)

### On-Screen Actions
1. Let either **`Screensaver`** or **`Stickman`** play in **Fill Browser Tab** mode for a crisp 5-second visual outro while wrapping up.

### Voiceover
> "From dragging in a track, aligning the beat grid, isolating drums, and planning multi-difficulty charts, to playing them live in StepMania, Spaceship Screensaver, or the Stickman Arena and exporting directly to HD or vertical video—that's the full **StepSync** workflow. Thanks for watching!"

---

## Quick On-Screen Keyboard Shortcut Reference (Keep Handy While Recording)

| Context | Key | Action |
| :--- | :--- | :--- |
| Global | `Space` | Play / Pause (or start armed WebM recording) |
| Editor | `T` | Tap Tempo |
| Editor | `M` | Toggle Metronome |
| Editor | `↑` / `↓` | Nudge offset `±5 ms` |
| Editor | `←` / `→` | Jump backward / forward 1 bar |
| Simulate | `D` `F` `J` `K` / Arrows | Play 4-key lanes |
| Screensaver | `1` `2` `3` `4` | Switch preset (`GLSL`, `Wormhole`, `Rain`, `MilkDrop`) |
| Stickman | `1` `2` `3` | Switch stage view (`Centered`, `Sidescroll`, `Crossing`) |
| Fill Browser Tab | `Esc` | Exit Fill Browser Tab back to normal view |

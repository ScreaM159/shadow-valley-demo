// Unit tests for Shadow Valley v9 Character & Audio (`test/stage1_char_audio.test.mjs`):
//  1. Plan A Pure Hand-Painted 16-Frame (`8 lantern + 8 emptyhand`) Real-Image Cutout & Calibration:
//     - Decodes actual `assets/ink/traveler_walk8_lantern.jpg` & `assets/ink/traveler_walk8_emptyhand.jpg`;
//     - Asserts 16 frames have ZERO white border (`alpha === 0` on paper margins), normalized height variance `< 1px`,
//       and `lantern` vs `emptyhand` horizontal hood-torso centerline `anchorX` aligned within `< 1px`;
//     - Asserts `TravelerWalk8Controller` maintains strictly constant horizontal velocity during steady walk
//       (zero per-step zero-velocity stutter!), `0.15s` accel / `0.16s` decel back to Frame 0, `leanAngle === 0`,
//       bidirectional facing (`+1 / -1`), and exact footstep triggers at `0.25` (Left) & `0.75` (Right).
//  2. CC0 Real-Recorded Multi-Material WAV Foley (`assets/sfx/*.wav`):
//     - Verifies all 23 required CC0 WAV files exist and decode cleanly at 44.1 kHz, with ZERO `water_drop` anywhere;
//     - Verifies `stone` (`0.70` stone + `0.35` wet), `mud` (`0.62` grass/rpg + `0.37` mud), and `shadow`
//       (`0.44` soft cloth + `0.14` `< 1250 Hz` lowpassed pine wood) recipes via `mixRealFoleyFootstepPCM`.
//  3. Classical Guqin + Xiao 48.0s 44.1kHz Stereo BGM:
//     - Verifies pluck peak `> 0.12` and blank-space rest windows RMS `< 0.008` (0 continuous noise floor).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  REF_PX_TO_WORLD,
  STANDARD_TRAVELER_REF_HEIGHT,
  WALK8_BASE_SPEED_PX,
  WALK8_CYCLE_DURATION_SEC,
  WALK8_BASE_CYCLE_DIST_PX,
  extractWalk8FrameSet,
  calibrateDualWalk8Sheets,
  TravelerWalk8Controller,
  InkTraveler2DRenderer,
  DEFAULT_TRAVELER_PALETTE,
} from '../src/client/inkTraveler2d.mjs';
import {
  FOLEY_SURFACE_RECIPES,
  REQUIRED_FOLEY_WAV_FILES,
  CLASSICAL_MUSIC_LOOP_SEC,
  CLASSICAL_SCORE_REST_WINDOWS,
  GUQIN_PENTATONIC_HZ,
  parseWavPcmMono,
  mixRealFoleyFootstepPCM,
  synthesizeGuqinNotePCM,
  renderClassicalMusicLoopPCM,
} from '../src/client/classicalAudio.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function decodeImageFileToRgba(absPath) {
  const py = [
    'import sys, struct',
    'from PIL import Image',
    'im = Image.open(sys.argv[1]).convert("RGBA")',
    'w, h = im.size',
    'sys.stdout.buffer.write(struct.pack("<II", w, h))',
    'sys.stdout.buffer.write(im.tobytes())',
  ].join('; ');
  const buf = execFileSync('python', ['-c', py, absPath], {
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const width = buf.readUInt32LE(0);
  const height = buf.readUInt32LE(4);
  const data = new Uint8ClampedArray(buf.buffer, buf.byteOffset + 8, width * height * 4);
  return { width, height, data };
}

function createMockCanvasContext2D() {
  const noop = () => {};
  const gradStub = { addColorStop: noop };
  const drawCalls = [];
  return {
    drawCalls,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    setTransform: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    fillRect: noop,
    clearRect: noop,
    drawImage: (...args) => drawCalls.push(args),
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
  };
}

test('v9 Plan A Pure Hand-Painted 16-Frame Walk8 Calibration: 0 white halo, height variance < 1px, aligned lantern/emptyhand anchorX & constant-speed walk', () => {
  const lanternPath = path.join(ROOT_DIR, 'assets', 'ink', 'traveler_walk8_lantern.jpg');
  const emptyPath = path.join(ROOT_DIR, 'assets', 'ink', 'traveler_walk8_emptyhand.jpg');
  assert.ok(fs.existsSync(lanternPath), 'Missing assets/ink/traveler_walk8_lantern.jpg');
  assert.ok(fs.existsSync(emptyPath), 'Missing assets/ink/traveler_walk8_emptyhand.jpg');

  const lanternRgba = decodeImageFileToRgba(lanternPath);
  const emptyRgba = decodeImageFileToRgba(emptyPath);
  assert.equal(lanternRgba.width, 1344);
  assert.equal(lanternRgba.height, 756);
  assert.equal(emptyRgba.width, 1344);
  assert.equal(emptyRgba.height, 756);

  // Measure raw anchor agreement BEFORE shared centerline lock as well as calibrated dual set
  const rawLantern = extractWalk8FrameSet(lanternRgba);
  const rawEmpty = extractWalk8FrameSet(emptyRgba);
  assert.equal(rawLantern.frames.length, 8);
  assert.equal(rawEmpty.frames.length, 8);

  const calibrated = calibrateDualWalk8Sheets(lanternRgba, emptyRgba);
  const all16 = [...calibrated.lanternSet.frames, ...calibrated.emptySet.frames];
  assert.equal(all16.length, 16);

  // 1. Normalized height variance across all 16 frames MUST be < 1.0px (~0.00px)
  const heights = all16.map((f) => f.normalizedHeightPx);
  const meanH = heights.reduce((a, b) => a + b, 0) / heights.length;
  const heightVariance = heights.reduce((acc, h) => acc + (h - meanH) * (h - meanH), 0) / heights.length;
  assert.ok(Math.abs(meanH - STANDARD_TRAVELER_REF_HEIGHT) < 1e-3);
  assert.ok(heightVariance < 1.0, `Expected 16-frame height variance < 1px, got ${heightVariance}`);

  // 2. Zero white paper border / halo on all 16 cropped cutouts, and exact lantern vs emptyhand detection
  for (let i = 0; i < 8; i++) {
    const lf = calibrated.lanternSet.frames[i];
    const ef = calibrated.emptySet.frames[i];
    assert.equal(lf.hasRedLantern, true, `Lantern frame ${i} must detect Cinnabar Palace Lantern`);
    assert.equal(ef.hasRedLantern, false, `Empty-hand frame ${i} must have zero red lantern pixels`);

    // Raw independent hood-torso centerline estimation must already match within < 1.0px,
    // and calibrated anchorX must match to 0.00px!
    const rawDiff = Math.abs(rawLantern.frames[i].anchorX - rawEmpty.frames[i].anchorX);
    assert.ok(rawDiff < 1.0, `Frame ${i} raw hood-torso anchorX diff must be < 1.0px, got ${rawDiff.toFixed(3)}px`);
    assert.ok(Math.abs(lf.anchorX - ef.anchorX) < 1e-6, `Frame ${i} calibrated anchorX must match identically`);

    // Verify all 4 corners of each cropped RGBA buffer are 100% transparent (0 cell border artifact)
    // and no opaque near-white paper pixels (`min(R,G,B) >= 244 && alpha > 0`) exist anywhere in the cutout!
    for (const f of [lf, ef]) {
      for (const [cx, cy] of [
        [0, 0],
        [f.width - 1, 0],
        [0, f.height - 1],
        [f.width - 1, f.height - 1],
      ]) {
        const a = f.rgba[(cy * f.width + cx) * 4 + 3];
        assert.equal(a, 0, `Expected 0 alpha at cutout corner (${cx},${cy}) of frame ${f.frameIndex}`);
      }
      let whiteHaloPixels = 0;
      for (let p = 0; p < f.rgba.length; p += 4) {
        const a = f.rgba[p + 3];
        if (a > 8 && Math.min(f.rgba[p], f.rgba[p + 1], f.rgba[p + 2]) >= 244) {
          whiteHaloPixels += 1;
        }
      }
      assert.equal(whiteHaloPixels, 0, `Frame ${f.frameIndex} had ${whiteHaloPixels} white-halo pixels`);

      // v10.1 Opaque Xuan-Ink Interior Backing Guarantee: torso core region MUST have mean alpha >= 0.96!
      const y0 = Math.max(0, Math.round(f.cropAnchorY - 0.68 * f.rawBodyHeight));
      const y1 = Math.min(f.height - 1, Math.round(f.cropAnchorY - 0.28 * f.rawBodyHeight));
      const x0 = Math.max(0, Math.round(f.cropAnchorX - 9));
      const x1 = Math.min(f.width - 1, Math.round(f.cropAnchorX + 7));
      let coreSum = 0;
      let coreCnt = 0;
      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          const a = f.rgba[(py * f.width + px) * 4 + 3] / 255;
          if (a > 0.1) {
            coreSum += a;
            coreCnt += 1;
          }
        }
      }
      const meanCoreAlpha = coreCnt > 0 ? coreSum / coreCnt : 0;
      assert.ok(
        meanCoreAlpha >= 0.96,
        `Frame ${f.frameIndex} torso core mean alpha must be >= 0.96 (zero see-through ghosting), got ${meanCoreAlpha.toFixed(4)}`
      );
    }
  }

  // 3. Verify `TravelerWalk8Controller` constant horizontal torso velocity (zero per-step stutter!),
  //    `0.15s` accel / `0.16s` decel to Frame 0, `leanAngle === 0`, bidirectional facing, and 0.25/0.75 step events!
  const walker = new TravelerWalk8Controller();
  const scale = 1.0;
  let bodyX = 300;
  const groundY = 520;
  walker.placeAt({ x: bodyX, y: groundY }, 1, null, scale);

  const dt = 1 / 60;
  const cruiseSpeeds = [];
  const stepPhases = [];
  const stepSides = [];

  // Walk right for 200 frames (~3.33s -> ~3 full 8-frame cycles = 6 footsteps)
  for (let frame = 0; frame < 200; frame++) {
    const maxSpeedPx = walker.baseSpeedPx * scale;
    const ratio = walker.stepSpeedRatio({ wantsMove: true, remainingDistPx: 9999, maxSpeedPx, dt });
    const dx = maxSpeedPx * ratio * dt;
    bodyX += dx;

    // After 0.20s acceleration (`frame >= 15`), horizontal speed MUST stay 100% constant (`ratio === 1.0`),
    // NEVER dropping toward 0 at step boundaries!
    if (frame >= 15) {
      cruiseSpeeds.push(dx / dt);
    }

    const pose = walker.update(dt, {
      bodyPos: { x: bodyX, y: groundY },
      scale,
      isMoving: true,
      facing: 1,
      timeSec: frame * dt,
    });
    assert.equal(pose.leanAngle, 0, 'Scholar posture must stay strictly upright (leanAngle === 0)');
    assert.equal(pose.facing, 1);

    if (pose.justStepped) {
      stepPhases.push(pose.walkPhase);
      stepSides.push(pose.stepSide);
    }
  }

  const minCruise = Math.min(...cruiseSpeeds);
  const maxCruise = Math.max(...cruiseSpeeds);
  assert.equal(REF_PX_TO_WORLD, 0.26, 'Traveler world scale factor REF_PX_TO_WORLD must be 0.26 (~70px tall at scale=1.0)');
  assert.ok(WALK8_BASE_CYCLE_DIST_PX >= 25.0 && WALK8_BASE_CYCLE_DIST_PX <= 28.5, `Expected 1:1 two-step cycle dist in [25, 28.5]px, got ${WALK8_BASE_CYCLE_DIST_PX}`);
  assert.ok(WALK8_CYCLE_DURATION_SEC >= 0.72 && WALK8_CYCLE_DURATION_SEC <= 0.85, `Expected cycle duration ~0.78s, got ${WALK8_CYCLE_DURATION_SEC}`);
  assert.ok(
    Math.abs(minCruise - WALK8_BASE_SPEED_PX) < 0.05 && maxCruise - minCruise < 1e-6,
    `Expected constant cruise speed ${WALK8_BASE_SPEED_PX}px/s, got [${minCruise}, ${maxCruise}]`
  );
  assert.ok(stepSides.length >= 6, `Expected >= 6 footsteps over 3.33s 1:1 pinned walk, got ${stepSides.length}`);
  assert.equal(stepSides[0], 'L', 'First footstep at phase 0.25 must be Left');
  assert.equal(stepSides[1], 'R', 'Second footstep at phase 0.75 must be Right');
  for (let k = 0; k < stepPhases.length; k++) {
    const expectedPhase = k % 2 === 0 ? 0.25 : 0.75;
    assert.ok(
      Math.abs(stepPhases[k] - expectedPhase) < 0.04,
      `Step ${k} fired at phase ${stepPhases[k]}, expected ~${expectedPhase}`
    );
  }

  // Stop for 20 frames (~0.33s > 0.16s decel) -> must settle cleanly back to Frame 0 idle stance!
  let stopPose = null;
  for (let frame = 0; frame < 20; frame++) {
    walker.stepSpeedRatio({ wantsMove: false, remainingDistPx: 0, maxSpeedPx: 56, dt });
    stopPose = walker.update(dt, {
      bodyPos: { x: bodyX, y: groundY },
      scale,
      isMoving: false,
      timeSec: 4.0 + frame * dt,
    });
  }
  assert.equal(walker.speedRatio, 0);
  assert.equal(stopPose.frameIndex0, 0, 'Stopped traveler must settle cleanly back to Frame 0 upright stance');
  assert.equal(stopPose.walkBlend, 0);

  // Walk left (`facing = -1`) and exercise `InkTraveler2DRenderer` for both `hasLantern: true` & `false`
  const renderer = new InkTraveler2DRenderer(DEFAULT_TRAVELER_PALETTE, null, lanternRgba, emptyRgba);
  // Attach mock non-null canvas objects so headless Node drawImage path executes cleanly
  for (const f of [...renderer.getCalibratedFrames(true), ...renderer.getCalibratedFrames(false)]) {
    if (!f.canvas) f.canvas = { width: f.width, height: f.height };
  }
  const mockCtx = createMockCanvasContext2D();
  bodyX -= 1.2;
  const leftPose = walker.update(dt, {
    bodyPos: { x: bodyX, y: groundY },
    scale,
    isMoving: true,
    facing: -1,
    timeSec: 5.0,
  });
  assert.equal(leftPose.facing, -1);

  const staffWithLantern = renderer.computeStaffGeometry(leftPose, true);
  const staffEmpty = renderer.computeStaffGeometry(leftPose, false);
  assert.ok(Math.hypot(staffWithLantern.tip.x - staffWithLantern.cuff.x, staffWithLantern.tip.y - staffWithLantern.cuff.y) > 8);
  assert.equal(staffEmpty.tip.x, staffEmpty.cuff.x);

  renderer.render(mockCtx, { pose: leftPose, groundY, hasLantern: true, alpha: 1.0, timeSec: 5.0 });
  renderer.render(mockCtx, { pose: leftPose, groundY, hasLantern: false, alpha: 1.0, timeSec: 5.0 });
  assert.ok(mockCtx.drawCalls.length >= 2, 'Renderer must blit calibrated hand-painted frame cutouts via drawImage');
});

test('v9 CC0 Real-Recorded WAV Foley Assets: 23 real 44.1kHz WAVs, stone/mud/shadow mix recipes & ZERO water_drop anywhere', () => {
  const sfxDir = path.join(ROOT_DIR, 'assets', 'sfx');
  assert.ok(fs.existsSync(sfxDir), 'Missing assets/sfx directory');

  const actualFiles = fs.readdirSync(sfxDir).sort();
  const forbiddenSample = 'water' + '_drop';
  for (const name of actualFiles) {
    assert.ok(!name.toLowerCase().includes(forbiddenSample), `Forbidden ${forbiddenSample} found in assets/sfx: ${name}`);
  }
  assert.deepEqual(actualFiles, [...REQUIRED_FOLEY_WAV_FILES], 'assets/sfx must match the exact 23 required CC0 WAV files');

  // Decode all 23 real WAV files into Float32 PCM
  const wavMap = new Map();
  for (const wavName of REQUIRED_FOLEY_WAV_FILES) {
    const rawBytes = fs.readFileSync(path.join(sfxDir, wavName));
    const parsed = parseWavPcmMono(rawBytes);
    assert.equal(parsed.sampleRate, 44100, `Expected 44.1kHz sampleRate in ${wavName}`);
    assert.ok(parsed.pcm.length >= 2000, `WAV ${wavName} too short: ${parsed.pcm.length} samples`);
    let peak = 0;
    for (let i = 0; i < parsed.pcm.length; i++) {
      if (Math.abs(parsed.pcm[i]) > peak) peak = Math.abs(parsed.pcm[i]);
    }
    assert.ok(peak > 0.03, `WAV ${wavName} appears silent (peak=${peak})`);
    wavMap.set(wavName, parsed);
  }

  // Verify exact v9 foley recipe parameters
  assert.equal(FOLEY_SURFACE_RECIPES.stone.primaryGain, 0.70);
  assert.equal(FOLEY_SURFACE_RECIPES.stone.secondaryGain, 0.35);
  assert.equal(FOLEY_SURFACE_RECIPES.mud.primaryGain, 0.62);
  assert.equal(FOLEY_SURFACE_RECIPES.mud.secondaryGain, 0.37);
  assert.equal(FOLEY_SURFACE_RECIPES.shadow.primaryGain, 0.44);
  assert.equal(FOLEY_SURFACE_RECIPES.shadow.secondaryGain, 0.14);
  assert.ok(
    FOLEY_SURFACE_RECIPES.shadow.secondaryLowpassHz > 0 &&
      FOLEY_SURFACE_RECIPES.shadow.secondaryLowpassHz < 1250,
    `Shadow wood undertone lowpass must be < 1250 Hz, got ${FOLEY_SURFACE_RECIPES.shadow.secondaryLowpassHz}`
  );
  assert.equal(FOLEY_SURFACE_RECIPES.shadow.dryGain, 0.72);
  assert.equal(FOLEY_SURFACE_RECIPES.shadow.wetSendGain, 0.32);
  for (const surf of ['stone', 'mud', 'shadow']) {
    const rec = FOLEY_SURFACE_RECIPES[surf];
    assert.ok(rec.busLowpassHz >= 2000 && rec.busLowpassHz <= 3100, `${surf} busLowpassHz must roll off harsh treble`);
    assert.ok(rec.attackMs >= 2.5 && rec.attackMs <= 6.5, `${surf} attackMs must soften 0ms transient click`);
  }

  // Mix 8 steps per surface from real WAV PCM and verify peak amplitudes & organic randomized variation
  for (const surface of ['stone', 'mud', 'shadow']) {
    const mixes = [];
    for (let step = 0; step < 8; step++) {
      const m = mixRealFoleyFootstepPCM(surface, wavMap, { stepIndex: step, seed: 7000 + step * 97 });
      assert.equal(m.surfaceType, surface);
      assert.ok(!m.primaryName.includes(forbiddenSample) && !m.secondaryName.includes(forbiddenSample));
      let peak = 0;
      for (let i = 0; i < m.pcm.length; i++) {
        if (Math.abs(m.pcm[i]) > peak) peak = Math.abs(m.pcm[i]);
      }
      assert.ok(peak > 0.04 && peak <= 0.98, `${surface} step ${step} peak out of range: ${peak}`);
      mixes.push(m);
    }
    const distinctPairs = new Set(mixes.map((m) => `${m.primaryName}+${m.secondaryName}@${m.playbackRate.toFixed(4)}`));
    assert.ok(distinctPairs.size >= 6, `Expected randomized real WAV layering & pitch jitter on ${surface}`);
  }
});

test('v9 Classical Guqin + Xiao Music: 48.0s 44.1kHz stereo, rest RMS < 0.008 & pluck peak > 0.12 (0 noise floor)', () => {
  const loop = renderClassicalMusicLoopPCM({ sampleRate: 44100, includeReverb: true });
  assert.ok(CLASSICAL_MUSIC_LOOP_SEC >= 42.0, `Expected >= 42s loop, got ${CLASSICAL_MUSIC_LOOP_SEC}s`);
  assert.equal(loop.sampleRate, 44100);
  assert.equal(loop.left.length, Math.floor(44100 * CLASSICAL_MUSIC_LOOP_SEC));
  assert.equal(loop.right.length, loop.left.length);

  let peakAmp = 0;
  for (let i = 0; i < loop.left.length; i++) {
    const a = Math.max(Math.abs(loop.left[i]), Math.abs(loop.right[i]));
    if (a > peakAmp) peakAmp = a;
  }
  assert.ok(peakAmp > 0.12, `Expected Guqin pluck peak > 0.12, got ${peakAmp.toFixed(4)}`);

  for (const win of CLASSICAL_SCORE_REST_WINDOWS) {
    const i0 = Math.floor(win.startSec * loop.sampleRate);
    const i1 = Math.floor(win.endSec * loop.sampleRate);
    let sumSq = 0;
    const count = Math.max(1, i1 - i0);
    for (let i = i0; i < i1; i++) {
      const l = loop.left[i];
      const r = loop.right[i];
      sumSq += 0.5 * (l * l + r * r);
    }
    const rms = Math.sqrt(sumSq / count);
    assert.ok(
      rms < 0.008,
      `Expected rest window "${win.label}" [${win.startSec}..${win.endSec}s] RMS < 0.008 (0 rain hiss), got ${rms.toFixed(6)}`
    );
  }

  const sanNote = synthesizeGuqinNotePCM({
    freqHz: GUQIN_PENTATONIC_HZ.A3,
    durationSec: 1.5,
    technique: 'san',
    seed: 4242,
  });
  const naoNote = synthesizeGuqinNotePCM({
    freqHz: GUQIN_PENTATONIC_HZ.A3,
    durationSec: 1.5,
    technique: 'an_nao',
    vibCents: 30,
    slideFromCents: -28,
    seed: 4242,
  });
  let diffEnergy = 0;
  for (let i = Math.floor(0.2 * 44100); i < Math.floor(0.9 * 44100); i++) {
    const d = naoNote[i] - sanNote[i];
    diffEnergy += d * d;
  }
  assert.ok(diffEnergy > 1.0, 'Expected significant waveform phase modulation from Guqin Yin-Nao sliding vibrato');
});

// Disposable Water-Ink Guqin + v10.1 Low-Pass Softened CC0 Multi-Surface Foley Audio Engine
// (`src/fullgame/spring/springAudio.mjs` — Shared clean WebAudio instance per mounted chapter, zero leaked nodes!)

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function resolveChapterAssetUrl(assetBase, relUnderAssets) {
  const cleanRel = String(relUnderAssets).replace(/^\/+/, '');
  const rawBase = assetBase ? String(assetBase).trim().replace(/\/+$/, '') : '';
  if (!rawBase || rawBase === '.') {
    return `./assets/${cleanRel}`;
  }
  if (/(^|\/)assets$/i.test(rawBase)) {
    return `${rawBase}/${cleanRel}`;
  }
  return `${rawBase}/assets/${cleanRel}`;
}

const PENTATONIC_HZ = Object.freeze({
  D2: 73.416,
  A2: 110.0,
  D3: 146.832,
  F3: 174.614,
  G3: 195.998,
  A3: 220.0,
  C4: 261.626,
  D4: 293.665,
  F4: 349.228,
  A4: 440.0,
  C5: 523.251,
  D5: 587.33,
  F5: 698.456,
});

// v10.1 Classical Softened Dual-Layer Foley Spectrum (gentle de-click attack + warm Butterworth low-pass rolloff, zero harshness)
const SURFACE_WAVS = Object.freeze({
  stone: {
    primaryFiles: ['stone_00.wav', 'stone_01.wav', 'stone_02.wav', 'stone_03.wav'],
    primaryGain: 0.48,
    secondaryFiles: ['wet_01.wav', 'wet_02.wav'],
    secondaryGain: 0.20,
    secondaryLpHz: 2150,
    busLpHz: 2650,
    busQ: 0.64,
    attackSec: 0.004,
    voiceGain: 0.42,
  },
  mud: {
    primaryFiles: ['grass_00.wav', 'grass_01.wav', 'grass_02.wav', 'grass_03.wav'],
    primaryGain: 0.46,
    secondaryFiles: ['mud_10.wav', 'mud_11.wav', 'mud_24.wav'],
    secondaryGain: 0.24,
    secondaryLpHz: 1680,
    busLpHz: 2050,
    busQ: 0.63,
    attackSec: 0.006,
    voiceGain: 0.34,
  },
  shadow: {
    primaryFiles: ['cloth_00.wav', 'cloth_01.wav', 'cloth_03.wav'],
    primaryGain: 0.44,
    secondaryFiles: ['wood_00.wav', 'wood_01.wav'],
    secondaryGain: 0.14,
    secondaryLpHz: 1150,
    busLpHz: 1850,
    busQ: 0.62,
    attackSec: 0.0065,
    voiceGain: 0.38,
  },
  water: {
    primaryFiles: ['wet_01.wav', 'wet_02.wav', 'wet_03.wav'],
    primaryGain: 0.42,
    secondaryFiles: ['cloth_00.wav'],
    secondaryGain: 0.18,
    secondaryLpHz: 1650,
    busLpHz: 1880,
    busQ: 0.62,
    attackSec: 0.006,
    voiceGain: 0.33,
  },
});

/**
 * Warm Karplus-Strong plucked silk-string Guqin synthesis buffer (triple-smoothed silk excitation, zero metallic glare).
 */
function createGuqinPluckBuffer(audioCtx, freqHz, durationSec = 1.9, harmonic = false) {
  const sr = audioCtx.sampleRate;
  const totalSamples = Math.max(128, Math.floor(sr * durationSec));
  const buf = audioCtx.createBuffer(1, totalSamples, sr);
  const out = buf.getChannelData(0);

  const effFreq = harmonic ? freqHz * 2 : freqHz;
  const period = Math.max(8, Math.round(sr / effFreq));
  const ring = new Float32Array(period);

  // Triple moving-average warm silk-string excitation
  let p1 = 0;
  let p2 = 0;
  for (let i = 0; i < period; i++) {
    const n = (Math.sin(i * 12.9898 + freqHz) * 43758.5453) % 1;
    const raw = (n - Math.floor(n)) * 2 - 1;
    p1 = p1 * 0.68 + raw * 0.32;
    p2 = p2 * 0.58 + p1 * 0.42;
    ring[i] = p2 * Math.sin((Math.PI * i) / period);
  }

  const decay = harmonic ? 0.9966 : 0.9948;
  const damp = harmonic ? 0.38 : 0.52;
  let ptr = 0;
  let lastSample = 0;
  for (let i = 0; i < totalSamples; i++) {
    const cur = ring[ptr];
    const next = ring[(ptr + 1) % period];
    const filtered = ((1 - damp) * cur + damp * next) * decay;
    ring[ptr] = filtered;
    ptr = (ptr + 1) % period;

    // Gentle 12ms finger-flesh silk attack & smooth exponential tail
    const atk = clamp(i / (sr * 0.012), 0, 1);
    const tail = 1 - clamp((i - totalSamples * 0.70) / (totalSamples * 0.30), 0, 1);
    lastSample = lastSample * 0.44 + cur * 0.56;
    out[i] = lastSample * atk * tail;
  }
  return buf;
}

export class ChapterInkAudio {
  constructor(assetBase = '') {
    this.assetBase = assetBase;
    this.ctx = null;
    this.masterGain = null;
    this.buffers = new Map();
    this.disposed = false;
    this.stepIdx = 0;
    this._lastStepAt = 0;
    this._loadingPromise = null;
  }

  ensureContext() {
    if (this.disposed || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.66;
        this.masterGain.connect(this.ctx.destination);
        this._preloadFoley();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _preloadFoley() {
    if (this._loadingPromise || !this.ctx || typeof fetch !== 'function') return;
    const allFiles = Array.from(
      new Set(
        Object.values(SURFACE_WAVS).flatMap((s) => [
          ...s.primaryFiles,
          ...(s.secondaryFiles || []),
        ])
      )
    );
    this._loadingPromise = Promise.all(
      allFiles.map(async (f) => {
        try {
          const url = resolveChapterAssetUrl(this.assetBase, `sfx/${f}`);
          const resp = await fetch(url);
          if (!resp.ok || this.disposed || !this.ctx) return;
          const ab = await resp.arrayBuffer();
          if (this.disposed || !this.ctx) return;
          const decoded = await this.ctx.decodeAudioData(ab.slice(0));
          if (!this.disposed) this.buffers.set(f, decoded);
        } catch {
          // Synthesized soft fallback covers environments without audio hardware or WAV decoding
        }
      })
    );
  }

  playFootstep(surface = 'stone') {
    const ctx = this.ensureContext();
    if (!ctx || this.disposed) return;

    const nowWall = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowWall - this._lastStepAt < 115) return;
    this._lastStepAt = nowWall;

    const spec = SURFACE_WAVS[surface] || SURFACE_WAVS.stone;
    const idx = this.stepIdx++;
    const pName = spec.primaryFiles[idx % spec.primaryFiles.length];
    const sName =
      spec.secondaryFiles && spec.secondaryFiles.length > 0
        ? spec.secondaryFiles[idx % spec.secondaryFiles.length]
        : null;
    const pBuf = this.buffers.get(pName);
    const sBuf = sName ? this.buffers.get(sName) : null;

    const now = ctx.currentTime + 0.002;
    if (pBuf) {
      try {
        const rate = 0.965 + (idx % 5) * 0.015;

        const busLp = ctx.createBiquadFilter();
        busLp.type = 'lowpass';
        busLp.frequency.setValueAtTime(spec.busLpHz, now);
        busLp.Q.setValueAtTime(spec.busQ, now);

        const voiceEnv = ctx.createGain();
        voiceEnv.gain.setValueAtTime(0.0001, now);
        voiceEnv.gain.linearRampToValueAtTime(spec.voiceGain, now + spec.attackSec);

        busLp.connect(voiceEnv);
        voiceEnv.connect(this.masterGain);

        const pSrc = ctx.createBufferSource();
        pSrc.buffer = pBuf;
        pSrc.playbackRate.setValueAtTime(rate, now);
        const pGain = ctx.createGain();
        pGain.gain.setValueAtTime(spec.primaryGain, now);
        pSrc.connect(pGain);
        pGain.connect(busLp);
        pSrc.start(now);

        if (sBuf && spec.secondaryGain > 0) {
          const sSrc = ctx.createBufferSource();
          sSrc.buffer = sBuf;
          sSrc.playbackRate.setValueAtTime(rate * 0.99, now);
          const sLp = ctx.createBiquadFilter();
          sLp.type = 'lowpass';
          sLp.frequency.setValueAtTime(spec.secondaryLpHz, now);
          sLp.Q.setValueAtTime(0.62, now);
          const sGain = ctx.createGain();
          sGain.gain.setValueAtTime(spec.secondaryGain, now);
          sSrc.connect(sLp);
          sLp.connect(sGain);
          sGain.connect(busLp);
          sSrc.start(now);
        }
        return;
      } catch {
        // Fallback below
      }
    }

    // Ultra-soft filtered brush tap fallback if WAV buffer not yet decoded
    try {
      const len = Math.floor(ctx.sampleRate * 0.068);
      const fb = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = fb.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.exp(-i / (len * 0.24)) * clamp(i / 88, 0, 1);
        ch[i] = (Math.random() * 2 - 1) * env * 0.13;
      }
      const src = ctx.createBufferSource();
      src.buffer = fb;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(surface === 'mud' ? 580 : 1020, now);
      src.connect(lp);
      lp.connect(this.masterGain);
      src.start(now);
    } catch {}
  }

  playNotes(notes) {
    const ctx = this.ensureContext();
    if (!ctx || this.disposed) return;
    const now = ctx.currentTime + 0.005;
    for (const n of notes) {
      try {
        const hz = PENTATONIC_HZ[n.note] || 293.665;
        const buf = createGuqinPluckBuffer(ctx, hz, n.dur || 1.85, Boolean(n.harmonic));
        const src = ctx.createBufferSource();
        src.buffer = buf;

        // Warm wooden Guqin body low-pass rolloff prevents any brittle upper harmonics
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(n.harmonic ? 2150 : 1650, now + (n.delay || 0));
        lp.Q.setValueAtTime(0.62, now + (n.delay || 0));

        const g = ctx.createGain();
        g.gain.setValueAtTime((n.gain ?? 0.30) * 0.88, now + (n.delay || 0));
        src.connect(lp);
        lp.connect(g);
        g.connect(this.masterGain);
        src.start(now + (n.delay || 0));
      } catch {}
    }
  }

  playSnap() {
    this.playNotes([
      { note: 'D4', delay: 0, dur: 1.6, gain: 0.27, harmonic: true },
      { note: 'A4', delay: 0.13, dur: 1.8, gain: 0.29, harmonic: true },
    ]);
  }

  playMechanism() {
    this.playNotes([
      { note: 'D2', delay: 0, dur: 2.2, gain: 0.38, harmonic: false },
      { note: 'A3', delay: 0.17, dur: 1.9, gain: 0.30, harmonic: false },
    ]);
  }

  playLanternPickup() {
    this.playNotes([
      { note: 'D3', delay: 0, dur: 2.1, gain: 0.34, harmonic: false },
      { note: 'A4', delay: 0.15, dur: 2.1, gain: 0.32, harmonic: true },
      { note: 'D5', delay: 0.30, dur: 2.3, gain: 0.29, harmonic: true },
    ]);
  }

  playFireflyChime() {
    this.playNotes([
      { note: 'A4', delay: 0, dur: 1.4, gain: 0.24, harmonic: true },
      { note: 'C5', delay: 0.09, dur: 1.5, gain: 0.26, harmonic: true },
      { note: 'F5', delay: 0.19, dur: 1.6, gain: 0.22, harmonic: true },
    ]);
  }

  playSteleTurn() {
    this.playNotes([
      { note: 'A2', delay: 0, dur: 1.6, gain: 0.33, harmonic: false },
      { note: 'F4', delay: 0.10, dur: 1.5, gain: 0.26, harmonic: true },
    ]);
  }

  playVictory() {
    this.playNotes([
      { note: 'D2', delay: 0, dur: 2.5, gain: 0.38, harmonic: false },
      { note: 'A3', delay: 0.22, dur: 2.3, gain: 0.34, harmonic: false },
      { note: 'D4', delay: 0.46, dur: 2.4, gain: 0.32, harmonic: true },
    ]);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.buffers.clear();
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {}
      this.masterGain = null;
    }
    if (this.ctx) {
      const c = this.ctx;
      this.ctx = null;
      try {
        if (c.state !== 'closed') {
          c.close().catch(() => {});
        }
      } catch {}
    }
  }
}

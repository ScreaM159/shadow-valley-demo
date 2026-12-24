// Volume 2 · Summer Night — Self-Contained Disposable Guqin & Pond Foley Audio Engine
// (`src/fullgame/summer/summerAudio.mjs` — Zero cross-directory coupling, zero leaked WebAudio nodes)

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function resolveSummerAssetUrl(assetBase, relUnderAssets) {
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

const SURFACE_WAVS = Object.freeze({
  stone: {
    files: ['stone_00.wav', 'stone_01.wav', 'stone_02.wav', 'wood_00.wav'],
    lpHz: 2650,
    gain: 0.42,
  },
  water: {
    files: ['wet_01.wav', 'wet_02.wav', 'cloth_00.wav'],
    lpHz: 1950,
    gain: 0.36,
  },
});

function createGuqinPluckBuffer(audioCtx, freqHz, durationSec = 1.7, harmonic = false) {
  const sr = audioCtx.sampleRate;
  const totalSamples = Math.max(128, Math.floor(sr * durationSec));
  const buf = audioCtx.createBuffer(1, totalSamples, sr);
  const out = buf.getChannelData(0);

  const effFreq = harmonic ? freqHz * 2 : freqHz;
  const period = Math.max(8, Math.round(sr / effFreq));
  const ring = new Float32Array(period);

  let prev = 0;
  for (let i = 0; i < period; i++) {
    const n = (Math.sin(i * 12.9898 + freqHz) * 43758.5453) % 1;
    const raw = (n - Math.floor(n)) * 2 - 1;
    prev = prev * 0.62 + raw * 0.38;
    ring[i] = prev * Math.sin((Math.PI * i) / period);
  }

  const decay = harmonic ? 0.9965 : 0.9945;
  const damp = harmonic ? 0.32 : 0.48;
  let ptr = 0;
  let lastSample = 0;
  for (let i = 0; i < totalSamples; i++) {
    const cur = ring[ptr];
    const next = ring[(ptr + 1) % period];
    ring[ptr] = ((1 - damp) * cur + damp * next) * decay;
    ptr = (ptr + 1) % period;

    const atk = clamp(i / (sr * 0.008), 0, 1);
    const tail = 1 - clamp((i - totalSamples * 0.72) / (totalSamples * 0.28), 0, 1);
    lastSample = lastSample * 0.35 + cur * 0.65;
    out[i] = lastSample * atk * tail;
  }
  return buf;
}

export class SummerChapterAudio {
  constructor(assetBase = '') {
    this.assetBase = assetBase;
    this.ctx = null;
    this.masterGain = null;
    this.buffers = new Map();
    this.disposed = false;
    this.stepIdx = 0;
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
        this.masterGain.gain.value = 0.68;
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
    const allFiles = Array.from(new Set(Object.values(SURFACE_WAVS).flatMap((s) => s.files)));
    this._loadingPromise = Promise.all(
      allFiles.map(async (f) => {
        try {
          const url = resolveSummerAssetUrl(this.assetBase, `sfx/${f}`);
          const resp = await fetch(url);
          if (!resp.ok || this.disposed || !this.ctx) return;
          const ab = await resp.arrayBuffer();
          if (this.disposed || !this.ctx) return;
          const decoded = await this.ctx.decodeAudioData(ab.slice(0));
          if (!this.disposed) this.buffers.set(f, decoded);
        } catch {}
      })
    );
  }

  playFootstep(surface = 'stone') {
    const ctx = this.ensureContext();
    if (!ctx || this.disposed) return;
    const spec = SURFACE_WAVS[surface] || SURFACE_WAVS.stone;
    const fName = spec.files[this.stepIdx++ % spec.files.length];
    const buf = this.buffers.get(fName);

    const now = ctx.currentTime + 0.001;
    if (buf) {
      try {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.setValueAtTime(0.96 + (this.stepIdx % 5) * 0.018, now);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(spec.lpHz, now);
        lp.Q.setValueAtTime(0.65, now);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(spec.gain, now + 0.005);

        src.connect(lp);
        lp.connect(g);
        g.connect(this.masterGain);
        src.start(now);
        return;
      } catch {}
    }

    try {
      const len = Math.floor(ctx.sampleRate * 0.06);
      const fb = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = fb.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.exp(-i / (len * 0.24)) * clamp(i / 64, 0, 1);
        ch[i] = (Math.random() * 2 - 1) * env * 0.14;
      }
      const src = ctx.createBufferSource();
      src.buffer = fb;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(surface === 'water' ? 920 : 1250, now);
      src.connect(lp);
      lp.connect(this.masterGain);
      src.start(now);
    } catch {}
  }

  playNotes(notes) {
    const ctx = this.ensureContext();
    if (!ctx || this.disposed) return;
    const now = ctx.currentTime + 0.004;
    for (const n of notes) {
      try {
        const hz = PENTATONIC_HZ[n.note] || 293.665;
        const buf = createGuqinPluckBuffer(ctx, hz, n.dur || 1.7, Boolean(n.harmonic));
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const g = ctx.createGain();
        g.gain.setValueAtTime(n.gain ?? 0.32, now + (n.delay || 0));
        src.connect(g);
        g.connect(this.masterGain);
        src.start(now + (n.delay || 0));
      } catch {}
    }
  }

  playLanternPickup() {
    this.playNotes([
      { note: 'D3', delay: 0, dur: 1.9, gain: 0.36, harmonic: false },
      { note: 'A4', delay: 0.14, dur: 1.9, gain: 0.34, harmonic: true },
      { note: 'D5', delay: 0.28, dur: 2.1, gain: 0.32, harmonic: true },
    ]);
  }

  playFireflyChime() {
    this.playNotes([
      { note: 'A4', delay: 0, dur: 1.4, gain: 0.25, harmonic: true },
      { note: 'C5', delay: 0.09, dur: 1.5, gain: 0.27, harmonic: true },
      { note: 'F5', delay: 0.19, dur: 1.6, gain: 0.23, harmonic: true },
    ]);
  }

  playSteleTurn() {
    this.playNotes([
      { note: 'A2', delay: 0, dur: 1.6, gain: 0.35, harmonic: false },
      { note: 'F4', delay: 0.10, dur: 1.5, gain: 0.27, harmonic: true },
    ]);
  }

  playVictory() {
    this.playNotes([
      { note: 'D2', delay: 0, dur: 2.3, gain: 0.40, harmonic: false },
      { note: 'A3', delay: 0.22, dur: 2.1, gain: 0.36, harmonic: false },
      { note: 'D4', delay: 0.45, dur: 2.2, gain: 0.34, harmonic: true },
    ]);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.buffers.clear();
    if (this.masterGain) {
      try { this.masterGain.disconnect(); } catch {}
      this.masterGain = null;
    }
    if (this.ctx) {
      const c = this.ctx;
      this.ctx = null;
      try {
        if (c.state !== 'closed') c.close().catch(() => {});
      } catch {}
    }
  }
}

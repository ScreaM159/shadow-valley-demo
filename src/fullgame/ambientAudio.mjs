/**
 * 《影谷长卷》四季柔和衔接背景声景引擎 (`src/fullgame/ambientAudio.mjs`)
 *
 * 纯 WebAudio 零外链合成，首次用户交互安全解锁 AudioContext，随季节平滑交叉淡入淡出：
 *  - cover  : 宣纸微风极轻五声底韵
 *  - spring : 主动让位给 springChapter 自带古琴与脚步声，仅铺极轻柔雨歇山岚雾底（零重音打架）
 *  - summer : 轻柔荷塘远蛙、疏朗荷露水滴泛音与夏夜风吟
 *  - autumn : 清亮秋涧溪水潺潺 + 稀疏古琴五声散音
 *  - winter : 低沉真实的阵风暴雪呼啸 + 篝火微噼啪暖音
 *  - finale : 温润宁静的五声音阶拂晓长和弦
 */

const PENTATONIC_NOTES_HZ = Object.freeze([
  146.83, // D3
  196.00, // G3
  220.00, // A3
  261.63, // C4
  293.66, // D4
  392.00, // G4
  440.00, // A4
]);

function createPinkNoiseBuffer(ctx, durationSec = 4.0) {
  const sr = ctx.sampleRate;
  const len = Math.max(1024, Math.floor(sr * durationSec));
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);

  // Paul Kellet's gentle pink-noise filter + seamless loop crossfade at endpoints
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
    b6 = white * 0.115926;
  }

  // Smooth loop seam over 2048 samples so looping never clicks
  const fadeLen = Math.min(2048, Math.floor(len * 0.1));
  for (let i = 0; i < fadeLen; i++) {
    const t = i / fadeLen;
    out[i] = out[i] * t + out[len - fadeLen + i] * (1 - t);
  }
  return buf;
}

function createKarplusPluckBuffer(ctx, freqHz, durationSec = 2.4) {
  const sr = ctx.sampleRate;
  const total = Math.max(256, Math.floor(sr * durationSec));
  const buf = ctx.createBuffer(1, total, sr);
  const out = buf.getChannelData(0);
  const period = Math.max(8, Math.round(sr / freqHz));
  const ring = new Float32Array(period);

  let prev = 0;
  for (let i = 0; i < period; i++) {
    const raw = Math.random() * 2 - 1;
    prev = prev * 0.68 + raw * 0.32;
    ring[i] = prev * Math.sin((Math.PI * i) / period);
  }

  let ptr = 0;
  let smooth = 0;
  for (let i = 0; i < total; i++) {
    const a = ring[ptr];
    const b = ring[(ptr + 1) % period];
    ring[ptr] = (0.54 * a + 0.46 * b) * 0.9955;
    ptr = (ptr + 1) % period;
    const atk = Math.min(1, i / (sr * 0.012));
    const tail = 1 - Math.max(0, (i - total * 0.7) / (total * 0.3));
    smooth = smooth * 0.4 + a * 0.6;
    out[i] = smooth * atk * tail;
  }
  return buf;
}

export function createAmbientAudio({ initialMuted = false } = {}) {
  let ctx = null;
  let masterGain = null;
  let compressor = null;
  let pinkNoiseBuf = null;

  let muted = Boolean(initialMuted);
  let unlocked = false;
  let disposed = false;
  let currentSeason = 'cover';
  let activeVoice = null;

  const MASTER_LEVEL = 0.22; // Strictly restrained, warm & non-fatiguing ceiling

  function ensureContext() {
    if (disposed || typeof window === 'undefined') return null;
    if (!ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      try {
        ctx = new Ctor();
        compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -20;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.015;
        compressor.release.value = 0.25;

        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0.0001 : MASTER_LEVEL;

        masterGain.connect(compressor);
        compressor.connect(ctx.destination);
        pinkNoiseBuf = createPinkNoiseBuffer(ctx, 4.2);
      } catch {
        ctx = null;
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    unlocked = ctx.state === 'running';
    return ctx;
  }

  function makeNoiseLoop(audioCtx) {
    const src = audioCtx.createBufferSource();
    src.buffer = pinkNoiseBuf || createPinkNoiseBuffer(audioCtx, 4.0);
    src.loop = true;
    return src;
  }

  /**
   * Build seasonal soundscape subgraph returning `{ bus, stop() }`.
   */
  function buildSeasonVoice(audioCtx, seasonId) {
    const bus = audioCtx.createGain();
    bus.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    bus.connect(masterGain);

    const ownedNodes = [];
    const timers = [];
    let stopped = false;

    const addTimer = (fn, minMs, maxMs) => {
      if (stopped) return;
      const delay = minMs + Math.random() * Math.max(100, maxMs - minMs);
      const id = window.setTimeout(() => {
        if (stopped || disposed) return;
        try {
          if (!muted && audioCtx.state === 'running') fn();
        } catch {}
        addTimer(fn, minMs, maxMs);
      }, delay);
      timers.push(id);
    };

    if (seasonId === 'cover') {
      // Subtle Xuan-scroll silk harmonic breath
      for (const [hz, amp] of [[146.83, 0.045], [220.0, 0.032]]) {
        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = hz;
        const g = audioCtx.createGain();
        g.gain.value = amp;
        osc.connect(g);
        g.connect(bus);
        osc.start();
        ownedNodes.push(osc);
      }
    } else if (seasonId === 'spring') {
      // 卷一·早春：主动让位给 springChapter 自带古琴与脚步声，仅铺极轻柔雨歇山岚微底
      const rain = makeNoiseLoop(audioCtx);
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 540;
      bp.Q.value = 0.65;

      const lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;

      const g = audioCtx.createGain();
      g.gain.value = 0.085; // Final post-master level ~0.018 (ultra-gentle mist veil)

      rain.connect(bp);
      bp.connect(lp);
      lp.connect(g);
      g.connect(bus);
      rain.start();
      ownedNodes.push(rain);
    } else if (seasonId === 'summer') {
      // 卷二·夏夜：荷塘夜风吟 + 疏朗水滴泛音 + 极轻柔远蛙
      const breeze = makeNoiseLoop(audioCtx);
      const lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 380;

      const lfo = audioCtx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.14;
      const lfoGain = audioCtx.createGain();
      lfoGain.gain.value = 110;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);

      const breezeGain = audioCtx.createGain();
      breezeGain.gain.value = 0.24;
      breeze.connect(lp);
      lp.connect(breezeGain);
      breezeGain.connect(bus);
      breeze.start();
      lfo.start();
      ownedNodes.push(breeze, lfo);

      // Lotus dewdrop overtones
      addTimer(() => {
        const now = audioCtx.currentTime + 0.01;
        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        const base = [659.25, 783.99, 880.0, 1046.5][Math.floor(Math.random() * 4)];
        osc.frequency.setValueAtTime(base * 0.92, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.22, now + 0.09);

        const g = audioCtx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.11, now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

        osc.connect(g);
        g.connect(bus);
        osc.start(now);
        osc.stop(now + 0.52);
      }, 2200, 4800);

      // Soft distant lotus-pond frog murmur
      addTimer(() => {
        const chirps = 1 + Math.floor(Math.random() * 2);
        for (let c = 0; c < chirps; c++) {
          const t0 = audioCtx.currentTime + 0.02 + c * 0.19;
          const carrier = audioCtx.createOscillator();
          carrier.type = 'triangle';
          carrier.frequency.setValueAtTime(215 + Math.random() * 35, t0);
          carrier.frequency.linearRampToValueAtTime(265, t0 + 0.09);

          const bp = audioCtx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 520;
          bp.Q.value = 3.2;

          const g = audioCtx.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.075, t0 + 0.025);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);

          carrier.connect(bp);
          bp.connect(g);
          g.connect(bus);
          carrier.start(t0);
          carrier.stop(t0 + 0.16);
        }
      }, 4500, 8200);
    } else if (seasonId === 'autumn') {
      // 卷三·早秋：清亮秋涧溪水潺潺 + 稀疏古琴五声散音
      const streamA = makeNoiseLoop(audioCtx);
      const bpA = audioCtx.createBiquadFilter();
      bpA.type = 'bandpass';
      bpA.frequency.value = 680;
      bpA.Q.value = 1.4;

      const bpB = audioCtx.createBiquadFilter();
      bpB.type = 'bandpass';
      bpB.frequency.value = 1280;
      bpB.Q.value = 1.8;

      const lfoA = audioCtx.createOscillator();
      lfoA.type = 'sine';
      lfoA.frequency.value = 0.32;
      const lfoAGain = audioCtx.createGain();
      lfoAGain.gain.value = 140;
      lfoA.connect(lfoAGain);
      lfoAGain.connect(bpA.frequency);

      const lfoB = audioCtx.createOscillator();
      lfoB.type = 'sine';
      lfoB.frequency.value = 0.51;
      const lfoBGain = audioCtx.createGain();
      lfoBGain.gain.value = 210;
      lfoB.connect(lfoBGain);
      lfoBGain.connect(bpB.frequency);

      const gA = audioCtx.createGain();
      gA.gain.value = 0.16;
      const gB = audioCtx.createGain();
      gB.gain.value = 0.09;

      streamA.connect(bpA);
      streamA.connect(bpB);
      bpA.connect(gA);
      bpB.connect(gB);
      gA.connect(bus);
      gB.connect(bus);

      streamA.start();
      lfoA.start();
      lfoB.start();
      ownedNodes.push(streamA, lfoA, lfoB);

      // Sparse Guqin pentatonic scattered notes
      addTimer(() => {
        const hz = PENTATONIC_NOTES_HZ[Math.floor(Math.random() * PENTATONIC_NOTES_HZ.length)];
        const buf = createKarplusPluckBuffer(audioCtx, hz, 2.5);
        const src = audioCtx.createBufferSource();
        src.buffer = buf;

        const lp = audioCtx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1850;

        const g = audioCtx.createGain();
        g.gain.value = 0.24;
        src.connect(lp);
        lp.connect(g);
        g.connect(bus);
        src.start();
      }, 3600, 6800);
    } else if (seasonId === 'winter') {
      // 卷四·冬夜：低沉真实的阵风暴雪呼啸 + 篝火微噼啪暖音
      const wind = makeNoiseLoop(audioCtx);
      const windBp = audioCtx.createBiquadFilter();
      windBp.type = 'bandpass';
      windBp.frequency.value = 340;
      windBp.Q.value = 2.4;

      const gustLfo = audioCtx.createOscillator();
      gustLfo.type = 'sine';
      gustLfo.frequency.value = 0.17;
      const gustFreqGain = audioCtx.createGain();
      gustFreqGain.gain.value = 145;
      gustLfo.connect(gustFreqGain);
      gustFreqGain.connect(windBp.frequency);

      const windGain = audioCtx.createGain();
      windGain.gain.value = 0.34;
      gustLfo.start();

      // Low warm hearth rumble
      const hearthLp = audioCtx.createBiquadFilter();
      hearthLp.type = 'lowpass';
      hearthLp.frequency.value = 155;
      const hearthGain = audioCtx.createGain();
      hearthGain.gain.value = 0.22;

      wind.connect(windBp);
      windBp.connect(windGain);
      windGain.connect(bus);

      wind.connect(hearthLp);
      hearthLp.connect(hearthGain);
      hearthGain.connect(bus);

      wind.start();
      ownedNodes.push(wind, gustLfo);

      // Gentle bonfire ember crackle
      addTimer(() => {
        const pops = 1 + Math.floor(Math.random() * 3);
        for (let p = 0; p < pops; p++) {
          const t0 = audioCtx.currentTime + 0.01 + p * (0.04 + Math.random() * 0.08);
          const dur = 0.028;
          const len = Math.max(32, Math.floor(audioCtx.sampleRate * dur));
          const cb = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
          const ch = cb.getChannelData(0);
          for (let i = 0; i < len; i++) {
            ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
          }
          const src = audioCtx.createBufferSource();
          src.buffer = cb;

          const bp = audioCtx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1350 + Math.random() * 650;
          bp.Q.value = 1.6;

          const g = audioCtx.createGain();
          g.gain.value = 0.14;
          src.connect(bp);
          bp.connect(g);
          g.connect(bus);
          src.start(t0);
        }
      }, 950, 2600);
    } else if (seasonId === 'finale') {
      // 终幕·归卷：温润宁静的五声音阶拂晓长和弦 (D3 - A3 - D4 - E4 - A4)
      const chord = [
        [146.83, 0.095, 'sine'],
        [220.00, 0.075, 'sine'],
        [293.66, 0.058, 'triangle'],
        [329.63, 0.042, 'sine'],
        [440.00, 0.036, 'sine'],
      ];
      const lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 880;
      lp.connect(bus);

      const breathLfo = audioCtx.createOscillator();
      breathLfo.type = 'sine';
      breathLfo.frequency.value = 0.11;
      const breathGain = audioCtx.createGain();
      breathGain.gain.value = 120;
      breathLfo.connect(breathGain);
      breathGain.connect(lp.frequency);
      breathLfo.start();
      ownedNodes.push(breathLfo);

      for (const [hz, amp, type] of chord) {
        const osc = audioCtx.createOscillator();
        osc.type = type;
        osc.frequency.value = hz;
        const g = audioCtx.createGain();
        g.gain.value = amp;
        osc.connect(g);
        g.connect(lp);
        osc.start();
        ownedNodes.push(osc);
      }
    }

    // Fade in smoothly over ~0.9s
    const now = audioCtx.currentTime;
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.setTargetAtTime(1.0, now + 0.02, 0.35);

    return {
      seasonId,
      bus,
      fadeOutAndStop(fadeSec = 0.85) {
        if (stopped) return;
        stopped = true;
        while (timers.length) window.clearTimeout(timers.pop());
        try {
          const t = audioCtx.currentTime;
          bus.gain.cancelScheduledValues(t);
          bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), t);
          bus.gain.setTargetAtTime(0.0001, t, Math.max(0.08, fadeSec * 0.28));
        } catch {}
        window.setTimeout(() => {
          for (const n of ownedNodes) {
            try { n.stop?.(); } catch {}
            try { n.disconnect?.(); } catch {}
          }
          try { bus.disconnect(); } catch {}
        }, Math.round(fadeSec * 1000) + 120);
      },
    };
  }

  function syncSeasonVoice() {
    if (disposed || !ctx) return;
    if (activeVoice && activeVoice.seasonId === currentSeason) return;
    if (activeVoice) {
      activeVoice.fadeOutAndStop(0.85);
      activeVoice = null;
    }
    if (!muted) {
      activeVoice = buildSeasonVoice(ctx, currentSeason);
    }
  }

  return {
    unlock() {
      const c = ensureContext();
      if (c && !activeVoice && !muted) {
        syncSeasonVoice();
      }
      return Boolean(c);
    },

    setSeason(seasonId) {
      const next = seasonId || 'cover';
      if (next === currentSeason && activeVoice) return;
      currentSeason = next;
      if (ctx) {
        syncSeasonVoice();
      }
    },

    setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      if (ctx && masterGain) {
        const now = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(muted ? 0.0001 : MASTER_LEVEL, now, 0.08);
        if (muted && activeVoice) {
          activeVoice.fadeOutAndStop(0.35);
          activeVoice = null;
        } else if (!muted && !activeVoice) {
          syncSeasonVoice();
        }
      }
      return muted;
    },

    toggleMute() {
      if (!muted && !ctx) {
        return this.setMuted(true);
      }
      if (muted) {
        ensureContext();
      }
      return this.setMuted(!muted);
    },

    isMuted() {
      return muted;
    },

    getSeason() {
      return currentSeason;
    },

    getDebugState() {
      return {
        muted,
        unlocked: Boolean(ctx && ctx.state === 'running'),
        contextState: ctx ? ctx.state : 'uninitialized',
        currentSeason,
        hasActiveVoice: Boolean(activeVoice),
      };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (activeVoice) {
        activeVoice.fadeOutAndStop(0.05);
        activeVoice = null;
      }
      if (ctx) {
        const c = ctx;
        ctx = null;
        try {
          if (c.state !== 'closed') c.close().catch(() => {});
        } catch {}
      }
    },
  };
}

// Water-Ink Classical Chinese Music (Extended Karplus-Strong Silk-String Guqin + Xiao + 2.8s Velvet-Noise Valley Reverb)
// & CC0 Real-Recorded Multi-Surface Foley Footstep Engine (`src/client/classicalAudio.mjs`)
// (`影谷长卷` v9 — Zero continuous noise floor; 100% CC0 real-recorded WAV footsteps; file:// offline WebAudio decodeAudioData)

import { clamp } from '../logic/ik2d.mjs';

function createRng(seed = 123456789) {
  let a = (seed >>> 0) || 1;
  return function nextRand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngRange(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}

// ============================================================================
// Biquad Filter Primitives (Pure Float32 DSP — Shared by Browser & Node Tests)
// ============================================================================

export function designBiquad(type, freqHz, sampleRate, Q = 0.7071) {
  const nyq = sampleRate * 0.49;
  const f = clamp(freqHz, 12, nyq);
  const w0 = (2 * Math.PI * f) / sampleRate;
  const cosW = Math.cos(w0);
  const sinW = Math.sin(w0);
  const alpha = sinW / (2 * Math.max(0.05, Q));

  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (type === 'lowpass') {
    b0 = (1 - cosW) * 0.5;
    b1 = 1 - cosW;
    b2 = (1 - cosW) * 0.5;
    a0 = 1 + alpha;
    a1 = -2 * cosW;
    a2 = 1 - alpha;
  } else if (type === 'highpass') {
    b0 = (1 + cosW) * 0.5;
    b1 = -(1 + cosW);
    b2 = (1 + cosW) * 0.5;
    a0 = 1 + alpha;
    a1 = -2 * cosW;
    a2 = 1 - alpha;
  } else if (type === 'bandpass') {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cosW;
    a2 = 1 - alpha;
  }

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
    x1: 0,
    x2: 0,
    y1: 0,
    y2: 0,
  };
}

export function stepBiquad(flt, x) {
  const y = flt.b0 * x + flt.b1 * flt.x1 + flt.b2 * flt.x2 - flt.a1 * flt.y1 - flt.a2 * flt.y2;
  flt.x2 = flt.x1;
  flt.x1 = x;
  flt.y2 = flt.y1;
  flt.y1 = y;
  return y;
}

export function applyBiquadInPlace(buf, type, freqHz, sampleRate, Q = 0.7071) {
  const flt = designBiquad(type, freqHz, sampleRate, Q);
  for (let i = 0; i < buf.length; i++) {
    buf[i] = stepBiquad(flt, buf[i]);
  }
  return buf;
}

// ============================================================================
// CC0 Real-Recorded Foley Footstep Asset Table & Exact Mix Recipes (v9 Final)
// ============================================================================

export const FOLEY_SURFACE_RECIPES = Object.freeze({
  stone: Object.freeze({
    id: 'stone',
    primaryFiles: Object.freeze(['stone_00.wav', 'stone_01.wav', 'stone_02.wav', 'stone_03.wav']),
    primaryGain: 0.70,
    secondaryFiles: Object.freeze(['wet_01.wav', 'wet_02.wav', 'wet_03.wav']),
    secondaryGain: 0.35,
    secondaryLowpassHz: 2350, // Smooths 3.3–8.9 kHz raw splash sibilance into moist bluestone sheen
    busLowpassHz: 2950,       // Gentle 2.95 kHz Butterworth rolloff: crisp wet stone without piercing glare
    busLowpassQ: 0.66,
    attackMs: 2.8,            // 2.8 ms soft de-click preserves crisp stone body while removing 0ms snap
    voiceGain: 0.88,          // Balanced warmly alongside Guqin (-16.99 dB peak) & mud (-38.3 dB RMS)
    rateMin: 1.0 - 0.035,
    rateMax: 1.0 + 0.035,
    dryGain: 1.0,
    wetSendGain: 0.16,        // Subtle open-valley natural acoustic air
  }),
  mud: Object.freeze({
    id: 'mud',
    primaryFiles: Object.freeze([
      'grass_00.wav',
      'grass_01.wav',
      'grass_02.wav',
      'grass_03.wav',
      'rpg_00.wav',
      'rpg_01.wav',
    ]),
    primaryGain: 0.62,
    secondaryFiles: Object.freeze([
      'mud_10.wav',
      'mud_11.wav',
      'mud_24.wav',
      'mud_25.wav',
      'mud_06.wav',
    ]),
    secondaryGain: 0.37,
    secondaryLowpassHz: 1850, // Removes 3.5–5.9 kHz sharp mud squelch spikes while keeping spongy body
    busLowpassHz: 2250,       // Warm 2.25 kHz rolloff tames brittle grass/rpg high-frequency scratchiness
    busLowpassQ: 0.65,
    attackMs: 5.2,            // 5.2 ms soft attack removes 0 dBFS sample-0 transient snap
    voiceGain: 0.44,          // Loudness-matched to stone so Act 1 shore -> bluestone transition is seamless
    rateMin: 1.0 - 0.035,
    rateMax: 1.0 + 0.035,
    dryGain: 1.0,
    wetSendGain: 0.13,        // Subtle damp valley air
  }),
  shadow: Object.freeze({
    id: 'shadow',
    primaryFiles: Object.freeze(['cloth_00.wav', 'cloth_01.wav', 'cloth_03.wav']),
    primaryGain: 0.44,
    secondaryFiles: Object.freeze(['wood_00.wav', 'wood_01.wav']),
    secondaryGain: 0.14,
    secondaryLowpassHz: 1180, // Strictly < 1250 Hz soft pine/ink wood undertone
    busLowpassHz: 2100,       // Velvety 2.10 kHz ink-brush rolloff
    busLowpassQ: 0.65,
    attackMs: 5.5,            // 5.5 ms feathery brush-on transient
    voiceGain: 0.54,
    rateMin: 0.94,
    rateMax: 1.02,
    dryGain: 0.72,
    wetSendGain: 0.32, // Fed directly into 2.8s mountain valley convolution reverb
  }),
});

export const REQUIRED_FOLEY_WAV_FILES = Object.freeze(
  Array.from(
    new Set(
      Object.values(FOLEY_SURFACE_RECIPES).flatMap((r) => [
        ...r.primaryFiles,
        ...r.secondaryFiles,
      ])
    )
  ).sort()
);

/**
 * Decode a Base64 data URI (`data:audio/wav;base64,...`) or raw Base64 string into an `ArrayBuffer`.
 */
export function base64ToArrayBuffer(dataUriOrB64) {
  const commaIdx = dataUriOrB64.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUriOrB64.slice(commaIdx + 1) : dataUriOrB64;
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes.buffer;
  }
  const buf = Buffer.from(b64, 'base64');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

/**
 * Parse a 16-bit / 32-bit float PCM RIFF WAV byte buffer into `{ sampleRate, channels, pcm: Float32Array }`
 * for deterministic Node.js offline mix verification & spectral QA.
 */
export function parseWavPcmMono(arrayBufferOrBytes) {
  const bytes =
    arrayBufferOrBytes instanceof Uint8Array
      ? arrayBufferOrBytes
      : new Uint8Array(arrayBufferOrBytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (
    bytes.byteLength < 44 ||
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'RIFF' ||
    String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) !== 'WAVE'
  ) {
    throw new Error('Invalid RIFF/WAVE header in foley WAV asset');
  }

  let audioFormat = 1;
  let channels = 1;
  let sampleRate = 44100;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataByteLen = 0;

  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const chunkId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const chunkSize = view.getUint32(offset + 4, true);
    const bodyStart = offset + 8;
    if (chunkId === 'fmt ') {
      audioFormat = view.getUint16(bodyStart, true);
      channels = Math.max(1, view.getUint16(bodyStart + 2, true));
      sampleRate = view.getUint32(bodyStart + 4, true);
      bitsPerSample = view.getUint16(bodyStart + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataByteLen = Math.min(chunkSize, bytes.byteLength - bodyStart);
      break;
    }
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataByteLen <= 0) {
    throw new Error('Missing data chunk in foley WAV asset');
  }

  const bytesPerSample = Math.max(1, bitsPerSample >> 3);
  const frameStride = bytesPerSample * channels;
  const frameCount = Math.floor(dataByteLen / frameStride);
  const pcm = new Float32Array(frameCount);

  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      const p = dataOffset + i * frameStride + ch * bytesPerSample;
      if (audioFormat === 3 && bitsPerSample === 32) {
        sum += view.getFloat32(p, true);
      } else if (bitsPerSample === 16) {
        sum += view.getInt16(p, true) / 32768;
      } else if (bitsPerSample === 24) {
        const b0 = bytes[p];
        const b1 = bytes[p + 1];
        const b2 = bytes[p + 2];
        const signed = ((b2 << 24) | (b1 << 16) | (b0 << 8)) >> 8;
        sum += signed / 8388608;
      } else {
        sum += (bytes[p] - 128) / 128;
      }
    }
    pcm[i] = sum / channels;
  }

  return { sampleRate, channels, bitsPerSample, pcm };
}

function resampleLinear(src, playbackRate) {
  const rate = clamp(playbackRate, 0.5, 2.0);
  const outLen = Math.max(1, Math.floor(src.length / rate));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * rate;
    const idx = Math.min(src.length - 1, Math.floor(pos));
    const next = Math.min(src.length - 1, idx + 1);
    const frac = pos - idx;
    out[i] = src[idx] * (1 - frac) + src[next] * frac;
  }
  return out;
}

/**
 * Offline deterministic mixer using real decoded WAV PCM buffers (`Map<fileName, { sampleRate, pcm }>`).
 * Used by Node unit tests to verify the exact real-recorded foley recipes (`stone`, `mud`, `shadow`).
 */
export function mixRealFoleyFootstepPCM(
  surfaceType = 'stone',
  wavPcmMap,
  { stepIndex = 0, seed = null } = {}
) {
  const recipe = FOLEY_SURFACE_RECIPES[surfaceType] || FOLEY_SURFACE_RECIPES.stone;
  const effectiveSeed =
    seed !== null && seed !== undefined
      ? seed
      : Math.floor(Math.random() * 0x7fffffff) ^ (stepIndex * 2654435761);
  const rng = createRng(effectiveSeed);

  const primaryName = recipe.primaryFiles[Math.floor(rng() * recipe.primaryFiles.length)];
  const secondaryName = recipe.secondaryFiles[Math.floor(rng() * recipe.secondaryFiles.length)];
  const playbackRate = rngRange(rng, recipe.rateMin, recipe.rateMax);

  const pEntry = wavPcmMap instanceof Map ? wavPcmMap.get(primaryName) : wavPcmMap?.[primaryName];
  const sEntry = wavPcmMap instanceof Map ? wavPcmMap.get(secondaryName) : wavPcmMap?.[secondaryName];
  if (!pEntry || !sEntry) {
    throw new Error(`Missing real WAV PCM buffer for ${primaryName} or ${secondaryName}`);
  }

  const sampleRate = pEntry.sampleRate || 44100;
  const pResampled = resampleLinear(pEntry.pcm, playbackRate);
  const sResampled = resampleLinear(sEntry.pcm, playbackRate);
  if (recipe.secondaryLowpassHz) {
    applyBiquadInPlace(sResampled, 'lowpass', recipe.secondaryLowpassHz, sampleRate, 0.707);
  }

  const outLen = Math.max(pResampled.length, sResampled.length);
  const out = new Float32Array(outLen);
  const voiceGain = recipe.voiceGain ?? 1.0;
  for (let i = 0; i < outLen; i++) {
    const pv = i < pResampled.length ? pResampled[i] * recipe.primaryGain : 0;
    const sv = i < sResampled.length ? sResampled[i] * recipe.secondaryGain : 0;
    out[i] = pv + sv;
  }

  if (recipe.busLowpassHz) {
    applyBiquadInPlace(out, 'lowpass', recipe.busLowpassHz, sampleRate, recipe.busLowpassQ ?? 0.66);
  }

  const atkSamples = Math.max(1, Math.round(((recipe.attackMs ?? 4.5) / 1000) * sampleRate));
  const relSamples = Math.max(1, Math.min(Math.floor(outLen * 0.15), Math.round(0.008 * sampleRate)));
  const scaleOut = voiceGain * recipe.dryGain;
  for (let i = 0; i < outLen; i++) {
    let env = 1.0;
    if (i < atkSamples) {
      env = 0.5 * (1 - Math.cos((Math.PI * i) / atkSamples));
    }
    const rem = outLen - 1 - i;
    if (rem < relSamples) {
      env *= 0.5 * (1 - Math.cos((Math.PI * rem) / relSamples));
    }
    out[i] = clamp(out[i] * env * scaleOut, -0.98, 0.98);
  }

  return {
    surfaceType: recipe.id,
    primaryName,
    secondaryName,
    playbackRate,
    sampleRate,
    pcm: out,
  };
}

// ============================================================================
// Traditional Guqin Zhengdiao (正调 D 羽 / F 宫五声) Pitch Table & 48s Score
// ============================================================================

export const GUQIN_PENTATONIC_HZ = Object.freeze({
  D2: 73.416,
  F2: 87.307,
  G2: 97.999,
  A2: 110.0,
  C3: 130.813,
  D3: 146.832,
  F3: 174.614,
  G3: 195.998,
  A3: 220.0,
  C4: 261.626,
  D4: 293.665,
  F4: 349.228,
  G4: 391.995,
  A4: 440.0,
  C5: 523.251,
  D5: 587.33,
});

export const CLASSICAL_MUSIC_LOOP_SEC = 48.0;

export const CLASSICAL_SCORE_REST_WINDOWS = Object.freeze([
  Object.freeze({ startSec: 12.15, endSec: 13.75, label: '第一阕后空山留白' }),
  Object.freeze({ startSec: 25.35, endSec: 27.15, label: '第二阕泛音后留白' }),
  Object.freeze({ startSec: 38.55, endSec: 40.25, label: '第三阕吟猱后留白' }),
  Object.freeze({ startSec: 46.35, endSec: 47.85, label: '尾阕收韵留白' }),
]);

export const GUQIN_CLASSICAL_SCORE = Object.freeze([
  // --- 第一阕：空山初叩（0.0s ~ 13.8s） ---
  { t: 0.18, note: 'D2', tech: 'san', gain: 0.92, dur: 4.1, pan: -0.18, vibCents: 0 },
  { t: 0.92, note: 'A2', tech: 'san', gain: 0.84, dur: 3.6, pan: 0.14, vibCents: 0 },
  { t: 2.15, note: 'D3', tech: 'an_yin', gain: 0.88, dur: 3.2, pan: -0.06, vibCents: 21 },
  { t: 3.35, note: 'F3', tech: 'an_nao', gain: 0.90, dur: 3.3, pan: 0.12, vibCents: 31, slideFromCents: -28 },
  { t: 4.78, note: 'G3', tech: 'an_yin', gain: 0.82, dur: 2.9, pan: 0.18, vibCents: 19 },
  { t: 5.86, note: 'A3', tech: 'an_nao', gain: 0.94, dur: 3.4, pan: 0.05, vibCents: 33, slideFromCents: -32 },
  { t: 7.35, note: 'F3', tech: 'an_yin', gain: 0.76, dur: 2.6, pan: -0.10, vibCents: 20 },
  { t: 8.32, note: 'D3', tech: 'an_nao', gain: 0.86, dur: 2.6, pan: -0.14, vibCents: 26, slideFromCents: 24 },

  // --- 第二阕：寒潭泛月（13.85s ~ 27.25s） ---
  { t: 13.88, note: 'A4', tech: 'fan', gain: 0.84, dur: 3.0, pan: 0.22 },
  { t: 14.82, note: 'G4', tech: 'fan', gain: 0.80, dur: 2.9, pan: -0.16 },
  { t: 15.84, note: 'F4', tech: 'fan', gain: 0.82, dur: 3.0, pan: 0.15 },
  { t: 16.96, note: 'D4', tech: 'fan', gain: 0.88, dur: 3.2, pan: -0.12 },
  { t: 18.32, note: 'A3', tech: 'san', gain: 0.78, dur: 3.3, pan: -0.20 },
  { t: 19.34, note: 'C4', tech: 'fan', gain: 0.82, dur: 2.8, pan: 0.18 },
  { t: 20.42, note: 'D4', tech: 'fan', gain: 0.88, dur: 3.0, pan: 0.06 },
  { t: 21.55, note: 'A3', tech: 'an_yin', gain: 0.80, dur: 2.5, pan: -0.08, vibCents: 20 },

  // --- 第三阕：云水吟猱（27.25s ~ 40.35s） ---
  { t: 27.28, note: 'F2', tech: 'san', gain: 0.90, dur: 3.9, pan: -0.22 },
  { t: 28.18, note: 'C3', tech: 'an_yin', gain: 0.84, dur: 3.0, pan: 0.08, vibCents: 20 },
  { t: 29.26, note: 'D3', tech: 'an_nao', gain: 0.90, dur: 3.2, pan: -0.05, vibCents: 30, slideFromCents: -30 },
  { t: 30.48, note: 'F3', tech: 'an_yin', gain: 0.85, dur: 2.9, pan: 0.14, vibCents: 22 },
  { t: 31.46, note: 'A3', tech: 'an_nao', gain: 0.94, dur: 3.3, pan: 0.18, vibCents: 34, slideFromCents: -28 },
  { t: 32.68, note: 'C4', tech: 'an_yin', gain: 0.88, dur: 2.8, pan: 0.06, vibCents: 23 },
  { t: 33.74, note: 'A3', tech: 'an_nao', gain: 0.84, dur: 2.8, pan: -0.10, vibCents: 27, slideFromCents: 26 },
  { t: 34.78, note: 'G3', tech: 'an_yin', gain: 0.78, dur: 2.4, pan: 0.10, vibCents: 18 },
  { t: 35.52, note: 'D3', tech: 'san', gain: 0.86, dur: 2.3, pan: -0.14 },

  // --- 第四阕：归岚收韵（40.35s ~ 48.0s） ---
  { t: 40.38, note: 'G2', tech: 'san', gain: 0.86, dur: 3.3, pan: -0.18 },
  { t: 41.28, note: 'D3', tech: 'an_yin', gain: 0.84, dur: 2.8, pan: 0.08, vibCents: 21 },
  { t: 42.22, note: 'F3', tech: 'an_nao', gain: 0.82, dur: 2.6, pan: 0.12, vibCents: 28, slideFromCents: -24 },
  { t: 43.05, note: 'A2', tech: 'san', gain: 0.84, dur: 2.5, pan: -0.12 },
  { t: 43.62, note: 'D4', tech: 'fan', gain: 0.80, dur: 2.1, pan: 0.16 },
]);

export const XIAO_DISTANT_SCORE = Object.freeze([
  { t: 4.55, note: 'A3', dur: 3.55, gain: 0.34, pan: 0.28 },
  { t: 17.05, note: 'D4', dur: 3.95, gain: 0.32, pan: -0.26 },
  { t: 30.35, note: 'F4', dur: 3.45, gain: 0.30, pan: 0.25 },
  { t: 40.85, note: 'D4', dur: 2.65, gain: 0.29, pan: -0.24 },
]);

// ============================================================================
// 1. Extended Karplus-Strong Silk-String Guqin Physical Model
// ============================================================================

export function synthesizeGuqinNotePCM({
  freqHz = 146.832,
  durationSec = 3.2,
  sampleRate = 44100,
  technique = 'an_yin',
  gain = 0.85,
  vibCents = 22,
  slideFromCents = -28,
  seed = 104729,
} = {}) {
  const rng = createRng(seed);
  const totalSamples = Math.max(64, Math.floor(durationSec * sampleRate));
  const out = new Float32Array(totalSamples);

  const isHarmonic = technique === 'fan';
  const effBaseFreq = clamp(freqHz, 55, 1200);

  const maxDelay = Math.ceil(sampleRate / (effBaseFreq * 0.92)) + 16;
  const ring = new Float32Array(maxDelay);
  let writeIdx = 0;

  const nominalDelay = sampleRate / effBaseFreq;
  const N0 = Math.max(8, Math.round(nominalDelay));

  const beta = isHarmonic ? 0.26 : 0.175;
  const pluckIdx = Math.max(2, Math.min(N0 - 3, Math.round(N0 * beta)));
  for (let i = 0; i < N0; i++) {
    const tri = i < pluckIdx ? i / pluckIdx : (N0 - i) / Math.max(1, N0 - pluckIdx);
    const smoothTri = tri * tri * (3 - 2 * tri) - 0.5;
    if (isHarmonic) {
      ring[i] =
        0.52 * Math.sin((2 * Math.PI * i) / N0) +
        0.34 * Math.sin((4 * Math.PI * i) / N0) +
        (rng() * 2 - 1) * 0.08;
    } else {
      ring[i] = smoothTri * 0.95 + (rng() * 2 - 1) * 0.22;
    }
  }

  const initCutoff = isHarmonic ? 1380 : clamp(effBaseFreq * 6.2, 760, 1340);
  const initLp = designBiquad('lowpass', initCutoff, sampleRate, 0.72);
  for (let i = N0 - 8; i < N0; i++) {
    if (i >= 0) stepBiquad(initLp, ring[i]);
  }
  for (let i = 0; i < N0; i++) {
    ring[i] = stepBiquad(initLp, ring[i]);
  }

  const burstLen = Math.floor(sampleRate * (isHarmonic ? 0.009 : 0.015));
  const burstBuf = new Float32Array(burstLen);
  for (let i = 0; i < burstLen; i++) {
    const u = i / Math.max(1, burstLen - 1);
    const win = Math.sin(Math.PI * u);
    burstBuf[i] = (rng() * 2 - 1) * win * win * (isHarmonic ? 0.24 : 0.36);
  }
  applyBiquadInPlace(burstBuf, 'lowpass', initCutoff, sampleRate, 0.75);

  const silkDamp = isHarmonic
    ? 0.14
    : clamp(0.36 - (effBaseFreq - 75) * 0.00045, 0.18, 0.38);
  const decayTargetSec = isHarmonic ? durationSec * 1.15 : durationSec * 1.05;
  const loopGain = Math.pow(0.0012, 1 / Math.max(20, effBaseFreq * decayTargetSec));
  const apCoeff = isHarmonic ? -0.14 : -0.24;

  const approxFilterDelay =
    (silkDamp / Math.max(0.1, 1 - silkDamp)) * 0.48 + ((1 + apCoeff) / (1 - apCoeff)) * 0.32;

  let lpState = 0;
  let prevLp = 0;
  let apPrevIn = 0;
  let apPrevOut = 0;

  const body115 = designBiquad('bandpass', 115, sampleRate, 2.2);
  const body245 = designBiquad('bandpass', 245, sampleRate, 2.0);
  const body530 = designBiquad('bandpass', 530, sampleRate, 2.3);
  const warmTopLp = designBiquad('lowpass', isHarmonic ? 3400 : 2650, sampleRate, 0.68);

  const combDelay = Math.max(2, Math.floor(N0 * beta));
  const vibRateHz = 4.7 + (seed % 7) * 0.11;

  for (let n = 0; n < totalSamples; n++) {
    const t = n / sampleRate;
    let cents = 0;
    if (technique === 'an_yin') {
      if (t > 0.13 && t < 1.28) {
        const u = (t - 0.13) / 1.15;
        const env = Math.sin(Math.PI * u) * (1 - 0.35 * u);
        cents = vibCents * env * Math.sin(2 * Math.PI * vibRateHz * (t - 0.13));
      }
    } else if (technique === 'an_nao') {
      let glide = 0;
      if (t < 0.22) {
        const g = 1 - t / 0.22;
        glide = slideFromCents * (g * g * (3 - 2 * g));
      }
      let nao = 0;
      if (t > 0.15 && t < 1.12) {
        const u = (t - 0.15) / 0.97;
        const env = Math.sin(Math.PI * u) * (1 - 0.28 * u);
        nao = vibCents * env * Math.sin(2 * Math.PI * (vibRateHz * 1.06) * (t - 0.15));
      }
      cents = glide + nao;
    } else if (technique === 'san') {
      cents = 2.4 * Math.exp(-t * 14.0);
    }

    const instFreq = effBaseFreq * Math.pow(2, cents / 1200);
    const exactDelay = clamp(sampleRate / instFreq - approxFilterDelay, 4.0, maxDelay - 5.0);

    const dInt = Math.floor(exactDelay);
    const frac = exactDelay - dInt;

    const i0 = (writeIdx - dInt + 1 + maxDelay * 2) % maxDelay;
    const i1 = (writeIdx - dInt + maxDelay * 2) % maxDelay;
    const i2 = (writeIdx - dInt - 1 + maxDelay * 2) % maxDelay;
    const i3 = (writeIdx - dInt - 2 + maxDelay * 2) % maxDelay;

    const y0 = ring[i0];
    const y1 = ring[i1];
    const y2 = ring[i2];
    const y3 = ring[i3];

    const c0 = -((frac * (frac - 1) * (frac - 2)) / 6);
    const c1 = ((frac + 1) * (frac - 1) * (frac - 2)) / 2;
    const c2 = -((frac + 1) * frac * (frac - 2)) / 2;
    const c3 = ((frac + 1) * frac * (frac - 1)) / 6;
    const delayed = c0 * y0 + c1 * y1 + c2 * y2 + c3 * y3;

    lpState = (1 - silkDamp) * delayed + silkDamp * lpState;
    const damped = (0.88 * lpState + 0.12 * prevLp) * loopGain;
    prevLp = lpState;

    const apOut = apCoeff * damped + apPrevIn - apCoeff * apPrevOut;
    apPrevIn = damped;
    apPrevOut = apOut;

    let excite = 0;
    if (n < burstLen) excite += burstBuf[n];
    if (n >= combDelay && n - combDelay < burstLen) excite -= 0.68 * burstBuf[n - combDelay];

    const loopSample = clamp(apOut + excite, -1.5, 1.5);
    ring[writeIdx] = loopSample - 0.035 * loopSample * Math.abs(loopSample);
    writeIdx = (writeIdx + 1) % maxDelay;

    let tailEnv = 1.0;
    const remSec = (totalSamples - n) / sampleRate;
    if (remSec < 0.30) {
      const u = clamp(remSec / 0.30, 0, 1);
      tailEnv = u * u * (3 - 2 * u);
    }
    const atkEnv = n < sampleRate * 0.0035 ? n / (sampleRate * 0.0035) : 1.0;

    const sRaw = delayed;
    const f1 = stepBiquad(body115, sRaw);
    const f2 = stepBiquad(body245, sRaw);
    const f3 = stepBiquad(body530, sRaw);
    const woody = isHarmonic
      ? sRaw * 0.76 + f2 * 0.14 + f3 * 0.22
      : sRaw * 0.56 + f1 * 0.28 + f2 * 0.25 + f3 * 0.20;

    out[n] = stepBiquad(warmTopLp, woody) * gain * 0.42 * atkEnv * tailEnv;
  }

  return out;
}

// ============================================================================
// 2. Distant Bamboo Xiao (`洞箫空山远韵`) Physical Bore + Breath Edge Model
// ============================================================================

export function synthesizeXiaoNotePCM({
  freqHz = 293.665,
  durationSec = 3.5,
  sampleRate = 44100,
  gain = 0.32,
  seed = 314159,
} = {}) {
  const rng = createRng(seed);
  const totalSamples = Math.max(64, Math.floor(durationSec * sampleRate));
  const out = new Float32Array(totalSamples);

  const boreLp = designBiquad('lowpass', Math.min(1850, freqHz * 5.2), sampleRate, 0.75);
  const breathBp = designBiquad('bandpass', Math.min(2100, freqHz * 4.5), sampleRate, 3.8);

  const atkSec = Math.min(1.1, durationSec * 0.38);
  const relSec = Math.min(0.95, durationSec * 0.34);

  let phase = 0;
  for (let n = 0; n < totalSamples; n++) {
    const t = n / sampleRate;
    let env = 1.0;
    if (t < atkSec) {
      env = 0.5 * (1 - Math.cos((Math.PI * t) / atkSec));
    } else if (t > durationSec - relSec) {
      const u = clamp((durationSec - t) / relSec, 0, 1);
      env = 0.5 * (1 - Math.cos(Math.PI * u));
    }

    const vibWarm = clamp((t - 0.65) / 0.8, 0, 1);
    const cents = 8.0 * vibWarm * Math.sin(2 * Math.PI * 4.2 * t);
    const fInst = freqHz * Math.pow(2, cents / 1200);
    phase += (2 * Math.PI * fInst) / sampleRate;

    const reed =
      Math.sin(phase) * 0.78 +
      Math.sin(phase * 2 + 0.3) * 0.19 +
      Math.sin(phase * 3 + 0.7) * 0.24 +
      Math.sin(phase * 4) * 0.05 +
      Math.sin(phase * 5) * 0.04;

    const breathEdge = stepBiquad(breathBp, rng() * 2 - 1) * 0.045 * Math.sqrt(env);
    out[n] = (stepBiquad(boreLp, reed) + breathEdge) * env * gain * 0.21;
  }

  return out;
}

// ============================================================================
// 3. 2.8-Second Stereo Velvet-Noise Mountain Valley Impulse Response
// ============================================================================

export function buildValleyVelvetIRData(sampleRate = 44100, durationSec = 2.8) {
  const irLen = Math.floor(sampleRate * durationSec);
  const left = new Float32Array(irLen);
  const right = new Float32Array(irLen);
  const rng = createRng(20260808);

  const earlyTaps = [
    { ms: 26, gL: 0.24, gR: 0.11 },
    { ms: 49, gL: 0.10, gR: 0.22 },
    { ms: 83, gL: -0.16, gR: 0.14 },
    { ms: 128, gL: 0.12, gR: -0.15 },
  ];
  for (const tap of earlyTaps) {
    const idx = Math.min(irLen - 1, Math.floor((tap.ms / 1000) * sampleRate));
    left[idx] += tap.gL;
    right[idx] += tap.gR;
  }

  const gridStep = Math.max(8, Math.floor(sampleRate / 1250));
  const decayRate = 6.9078 / durationSec;

  for (let base = Math.floor(0.018 * sampleRate); base < irLen - gridStep; base += gridStep) {
    const t = base / sampleRate;
    const bloom = 1 - Math.exp(-t / 0.045);
    const tailWin = t > durationSec - 0.18 ? 0.5 * (1 - Math.cos((Math.PI * (durationSec - t)) / 0.18)) : 1.0;
    const env = bloom * Math.exp(-decayRate * t) * tailWin * 0.135;

    const idxL = base + Math.floor(rng() * (gridStep - 1));
    const idxR = base + Math.floor(rng() * (gridStep - 1));
    left[idxL] += (rng() < 0.5 ? -1 : 1) * env;
    right[idxR] += (rng() < 0.5 ? -1 : 1) * env;
  }

  applyBiquadInPlace(left, 'lowpass', 2550, sampleRate, 0.707);
  applyBiquadInPlace(right, 'lowpass', 2550, sampleRate, 0.707);

  return { left, right, sampleRate, durationSec };
}

export function renderClassicalMusicLoopPCM({
  sampleRate = 44100,
  includeReverb = true,
} = {}) {
  const totalSamples = Math.floor(CLASSICAL_MUSIC_LOOP_SEC * sampleRate);
  const dryL = new Float32Array(totalSamples);
  const dryR = new Float32Array(totalSamples);

  GUQIN_CLASSICAL_SCORE.forEach((ev, idx) => {
    const freqHz = GUQIN_PENTATONIC_HZ[ev.note] || 146.832;
    const notePcm = synthesizeGuqinNotePCM({
      freqHz,
      durationSec: ev.dur,
      sampleRate,
      technique: ev.tech,
      gain: ev.gain,
      vibCents: ev.vibCents ?? 22,
      slideFromCents: ev.slideFromCents ?? -28,
      seed: 9001 + idx * 7919,
    });

    const startIdx = Math.floor(ev.t * sampleRate);
    const angle = ((clamp(ev.pan || 0, -1, 1) + 1) * Math.PI) / 4;
    const gL = Math.cos(angle);
    const gR = Math.sin(angle);

    for (let i = 0; i < notePcm.length; i++) {
      const dst = (startIdx + i) % totalSamples;
      const s = notePcm[i];
      dryL[dst] += s * gL;
      dryR[dst] += s * gR;
    }
  });

  XIAO_DISTANT_SCORE.forEach((ev, idx) => {
    const freqHz = GUQIN_PENTATONIC_HZ[ev.note] || 293.665;
    const xiaoPcm = synthesizeXiaoNotePCM({
      freqHz,
      durationSec: ev.dur,
      sampleRate,
      gain: ev.gain,
      seed: 55001 + idx * 4211,
    });

    const startIdx = Math.floor(ev.t * sampleRate);
    const angle = ((clamp(ev.pan || 0, -1, 1) + 1) * Math.PI) / 4;
    const gL = Math.cos(angle);
    const gR = Math.sin(angle);

    for (let i = 0; i < xiaoPcm.length; i++) {
      const dst = (startIdx + i) % totalSamples;
      const s = xiaoPcm[i];
      dryL[dst] += s * gL;
      dryR[dst] += s * gR;
    }
  });

  if (!includeReverb) {
    return { left: dryL, right: dryR, sampleRate, durationSec: CLASSICAL_MUSIC_LOOP_SEC };
  }

  const wetL = new Float32Array(totalSamples);
  const wetR = new Float32Array(totalSamples);
  const rng = createRng(88482026);
  const reverbDur = 2.8;
  const decayRate = 6.9078 / reverbDur;
  const tapsL = [
    { d: Math.floor(0.026 * sampleRate), g: 0.22 },
    { d: Math.floor(0.051 * sampleRate), g: 0.14 },
    { d: Math.floor(0.086 * sampleRate), g: -0.15 },
    { d: Math.floor(0.132 * sampleRate), g: 0.12 },
  ];
  const tapsR = [
    { d: Math.floor(0.031 * sampleRate), g: 0.15 },
    { d: Math.floor(0.049 * sampleRate), g: 0.21 },
    { d: Math.floor(0.092 * sampleRate), g: 0.14 },
    { d: Math.floor(0.139 * sampleRate), g: -0.13 },
  ];

  const stepSamples = Math.max(16, Math.floor(sampleRate / 185));
  const irSamples = Math.floor(reverbDur * sampleRate);
  for (let base = Math.floor(0.022 * sampleRate); base < irSamples - stepSamples; base += stepSamples) {
    const t = base / sampleRate;
    const bloom = 1 - Math.exp(-t / 0.045);
    const tailWin = t > reverbDur - 0.18 ? 0.5 * (1 - Math.cos((Math.PI * (reverbDur - t)) / 0.18)) : 1.0;
    const env = bloom * Math.exp(-decayRate * t) * tailWin * 0.072;
    tapsL.push({
      d: base + Math.floor(rng() * (stepSamples - 1)),
      g: (rng() < 0.5 ? -1 : 1) * env,
    });
    tapsR.push({
      d: base + Math.floor(rng() * (stepSamples - 1)),
      g: (rng() < 0.5 ? -1 : 1) * env,
    });
  }

  for (let k = 0; k < tapsL.length; k++) {
    const { d, g } = tapsL[k];
    for (let i = 0; i < totalSamples; i++) {
      const dst = i + d < totalSamples ? i + d : i + d - totalSamples;
      wetL[dst] += dryL[i] * g;
    }
  }
  for (let k = 0; k < tapsR.length; k++) {
    const { d, g } = tapsR[k];
    for (let i = 0; i < totalSamples; i++) {
      const dst = i + d < totalSamples ? i + d : i + d - totalSamples;
      wetR[dst] += dryR[i] * g;
    }
  }

  applyBiquadInPlace(wetL, 'lowpass', 2550, sampleRate, 0.707);
  applyBiquadInPlace(wetR, 'lowpass', 2550, sampleRate, 0.707);

  const outL = new Float32Array(totalSamples);
  const outR = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    outL[i] = clamp(dryL[i] * 0.86 + wetL[i] * 0.36 + wetR[i] * 0.08, -0.96, 0.96);
    outR[i] = clamp(dryR[i] * 0.86 + wetR[i] * 0.36 + wetL[i] * 0.08, -0.96, 0.96);
  }

  return {
    left: outL,
    right: outR,
    sampleRate,
    durationSec: CLASSICAL_MUSIC_LOOP_SEC,
  };
}

// ============================================================================
// 4. Real-Time Browser WebAudio Engine (`ClassicalAudioEngine`)
// ============================================================================

function resolveInlineSfxDataUri(fileName) {
  if (typeof window !== 'undefined') {
    if (window.__INLINE_SFX__ && window.__INLINE_SFX__[fileName]) {
      return window.__INLINE_SFX__[fileName];
    }
    if (window.__INLINE_ASSETS__ && window.__INLINE_ASSETS__[fileName]) {
      return window.__INLINE_ASSETS__[fileName];
    }
  }
  return null;
}

export class ClassicalAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.convolver = null;
    this.reverbOutGain = null;

    this.dryMusicBuffer = null;
    this.musicSource = null;
    this.musicPlaying = false;
    this.musicEnabled = true;
    this.muted = false;

    this.foleyBuffers = new Map();
    this._foleyDecodePromise = null;

    this.phraseCursor = 0;
    this.stepCounter = 0;
    this._boundUnlock = null;
    this._iosPrimed = false;
  }

  ensureContext({ startMusicIfEnabled = true } = {}) {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx({ sampleRate: 44100 });
      } catch {
        try {
          this.ctx = new AudioCtx();
        } catch {
          this.ctx = null;
          return null;
        }
      }

      const sr = this.ctx.sampleRate;
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0.0 : 0.92, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.setValueAtTime(this.musicEnabled ? 0.88 : 0.0, this.ctx.currentTime);
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.setValueAtTime(0.86, this.ctx.currentTime);
      this.sfxGain.connect(this.masterGain);

      // 2.8-second Stereo Velvet-Noise Mountain Valley ConvolverNode (unity output so per-send wet ratios are exact)
      const ir = buildValleyVelvetIRData(sr, 2.8);
      const irBuf = this.ctx.createBuffer(2, ir.left.length, sr);
      irBuf.getChannelData(0).set(ir.left);
      irBuf.getChannelData(1).set(ir.right);

      this.convolver = this.ctx.createConvolver();
      this.convolver.normalize = false;
      this.convolver.buffer = irBuf;

      this.reverbOutGain = this.ctx.createGain();
      this.reverbOutGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.convolver.connect(this.reverbOutGain);
      this.reverbOutGain.connect(this.masterGain);

      // Pre-synthesize the 48.0s dry stereo Guqin + Xiao score buffer
      const dryLoop = renderClassicalMusicLoopPCM({ sampleRate: sr, includeReverb: false });
      this.dryMusicBuffer = this.ctx.createBuffer(2, dryLoop.left.length, sr);
      this.dryMusicBuffer.getChannelData(0).set(dryLoop.left);
      this.dryMusicBuffer.getChannelData(1).set(dryLoop.right);

      this._ensureFoleyDecoded();
    }

    if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
      this.ctx.resume().catch(() => {});
    }

    // Prime iOS Safari / WeChat WKWebView hardware audio output with a 1-frame silent buffer on first gesture
    if (!this._iosPrimed && this.ctx) {
      try {
        const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
        const sSrc = this.ctx.createBufferSource();
        sSrc.buffer = silent;
        sSrc.connect(this.ctx.destination);
        sSrc.start(0);
        this._iosPrimed = true;
      } catch {
        // Ignore if blocked before gesture
      }
    }

    if (startMusicIfEnabled && this.musicEnabled && !this.musicPlaying) {
      if (this.ctx.state === 'running') {
        this._startMusicLoop();
      } else if (!this._boundUnlock) {
        this._boundUnlock = () => {
          if (this.ctx && this.ctx.state === 'running' && this.musicEnabled && !this.musicPlaying) {
            this._startMusicLoop();
          }
        };
        this.ctx.addEventListener('statechange', this._boundUnlock);
      }
    }

    return this.ctx;
  }

  _ensureFoleyDecoded() {
    if (this._foleyDecodePromise || !this.ctx) return this._foleyDecodePromise;

    const ctx = this.ctx;
    const tasks = REQUIRED_FOLEY_WAV_FILES.map(async (fileName) => {
      try {
        let arrayBuf = null;
        const inlineUri = resolveInlineSfxDataUri(fileName);
        if (inlineUri) {
          arrayBuf = base64ToArrayBuffer(inlineUri);
        } else if (typeof fetch === 'function') {
          const resp = await fetch(`./assets/sfx/${fileName}`);
          if (resp.ok) arrayBuf = await resp.arrayBuffer();
        }
        if (arrayBuf) {
          const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
          this.foleyBuffers.set(fileName, decoded);
        }
      } catch {
        // Keep engine resilient if an environment restricts audio hardware decoding
      }
    });

    this._foleyDecodePromise = Promise.all(tasks);
    return this._foleyDecodePromise;
  }

  _startMusicLoop() {
    if (this.musicPlaying || !this.ctx || !this.dryMusicBuffer) return;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.dryMusicBuffer;
      src.loop = true;

      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setValueAtTime(0.0001, now);
      this.musicGain.gain.linearRampToValueAtTime(0.88, now + 0.55);

      const musicReverbSend = this.ctx.createGain();
      musicReverbSend.gain.setValueAtTime(0.38, now);

      src.connect(this.musicGain);
      this.musicGain.connect(musicReverbSend);
      musicReverbSend.connect(this.convolver);

      src.start(now);
      this.musicSource = src;
      this.musicPlaying = true;
    } catch {
      // Wait for user interaction gesture
    }
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    const ctx = this.ensureContext({ startMusicIfEnabled: this.musicEnabled });
    if (!ctx || !this.musicGain) return this.musicEnabled;

    const now = ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    if (this.musicEnabled) {
      if (!this.musicPlaying) {
        this._startMusicLoop();
      } else {
        this.musicGain.gain.setTargetAtTime(0.88, now, 0.14);
      }
    } else {
      this.musicGain.gain.setTargetAtTime(0.0, now, 0.12);
    }
    return this.musicEnabled;
  }

  toggleMusic() {
    return this.setMusicEnabled(!this.musicEnabled);
  }

  isMusicActive() {
    return Boolean(this.musicEnabled && !this.muted);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0.0 : 0.92, this.ctx.currentTime, 0.08);
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  /**
   * Play a 100% CC0 real-recorded foley footstep for `'stone' | 'mud' | 'shadow'` via decoded `AudioBuffer`s!
   */
  playFootstep(surfaceType = 'stone', stepIndex = null) {
    const ctx = this.ensureContext({ startMusicIfEnabled: false });
    if (!ctx || this.muted) return;

    const idx = stepIndex !== null ? stepIndex : this.stepCounter++;
    const recipe = FOLEY_SURFACE_RECIPES[surfaceType] || FOLEY_SURFACE_RECIPES.stone;

    const triggerNow = () => {
      if (!this.ctx || this.muted) return;
      const pName =
        recipe.primaryFiles[(Math.floor(Math.random() * recipe.primaryFiles.length) + idx) % recipe.primaryFiles.length];
      const sName =
        recipe.secondaryFiles[
          (Math.floor(Math.random() * recipe.secondaryFiles.length) + idx) % recipe.secondaryFiles.length
        ];
      const pBuf = this.foleyBuffers.get(pName);
      const sBuf = this.foleyBuffers.get(sName);
      if (!pBuf && !sBuf) return;

      const now = this.ctx.currentTime + 0.001;
      const rate = recipe.rateMin + Math.random() * (recipe.rateMax - recipe.rateMin);

      const mixNode = this.ctx.createGain();
      mixNode.gain.setValueAtTime(1.0, now);

      // Gentle lowpass rolloff (2.10–2.85 kHz) eliminates harsh treble sibilance while keeping 3-surface distinction
      const stepBus = this.ctx.createGain();
      const voiceGain = recipe.voiceGain ?? 1.0;
      const atkSec = clamp((recipe.attackMs ?? 4.5) / 1000, 0.002, 0.015);
      stepBus.gain.setValueAtTime(0.0001, now);
      stepBus.gain.linearRampToValueAtTime(voiceGain, now + atkSec);

      if (recipe.busLowpassHz) {
        const busLp = this.ctx.createBiquadFilter();
        busLp.type = 'lowpass';
        busLp.frequency.setValueAtTime(recipe.busLowpassHz, now);
        busLp.Q.setValueAtTime(recipe.busLowpassQ ?? 0.66, now);
        mixNode.connect(busLp);
        busLp.connect(stepBus);
      } else {
        mixNode.connect(stepBus);
      }

      if (pBuf) {
        const pSrc = this.ctx.createBufferSource();
        pSrc.buffer = pBuf;
        pSrc.playbackRate.setValueAtTime(rate, now);
        const pGain = this.ctx.createGain();
        pGain.gain.setValueAtTime(recipe.primaryGain, now);
        pSrc.connect(pGain);
        pGain.connect(mixNode);
        pSrc.start(now);
      }

      if (sBuf) {
        const sSrc = this.ctx.createBufferSource();
        sSrc.buffer = sBuf;
        sSrc.playbackRate.setValueAtTime(rate, now);
        const sGain = this.ctx.createGain();
        sGain.gain.setValueAtTime(recipe.secondaryGain, now);

        if (recipe.secondaryLowpassHz) {
          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(recipe.secondaryLowpassHz, now);
          lp.Q.setValueAtTime(0.68, now);
          sSrc.connect(lp);
          lp.connect(sGain);
        } else {
          sSrc.connect(sGain);
        }
        sGain.connect(mixNode);
        sSrc.start(now);
      }

      // Dry path (`0.72` on `shadow`, `1.0` on `stone` / `mud`)
      const dryNode = this.ctx.createGain();
      dryNode.gain.setValueAtTime(recipe.dryGain, now);
      stepBus.connect(dryNode);
      dryNode.connect(this.sfxGain);

      // Valley convolution reverb wet send (`0.13..0.32` into 2.8s valley IR for natural mountain air!)
      if (this.convolver && recipe.wetSendGain > 0) {
        const wetNode = this.ctx.createGain();
        wetNode.gain.setValueAtTime(recipe.wetSendGain, now);
        stepBus.connect(wetNode);
        wetNode.connect(this.convolver);
      }
    };

    if (this.foleyBuffers.size >= REQUIRED_FOLEY_WAV_FILES.length) {
      triggerNow();
    } else if (this._foleyDecodePromise) {
      this._foleyDecodePromise.then(triggerNow).catch(() => {});
    }
  }

  _playGuqinNotes(notes) {
    const ctx = this.ensureContext({ startMusicIfEnabled: false });
    if (!ctx || this.muted) return;
    const sr = ctx.sampleRate;
    const now = ctx.currentTime + 0.004;

    notes.forEach((n, idx) => {
      const pcm = synthesizeGuqinNotePCM({
        freqHz: GUQIN_PENTATONIC_HZ[n.note] || 293.665,
        durationSec: n.dur ?? 2.2,
        sampleRate: sr,
        technique: n.tech ?? 'fan',
        gain: n.gain ?? 0.72,
        vibCents: n.vibCents ?? 20,
        slideFromCents: n.slideFromCents ?? -24,
        seed: 70001 + this.phraseCursor * 313 + idx * 97,
      });
      this.phraseCursor += 1;

      const buf = ctx.createBuffer(2, pcm.length, sr);
      const angle = ((clamp(n.pan || 0, -1, 1) + 1) * Math.PI) / 4;
      const gL = Math.cos(angle);
      const gR = Math.sin(angle);
      const chL = buf.getChannelData(0);
      const chR = buf.getChannelData(1);
      for (let i = 0; i < pcm.length; i++) {
        chL[i] = pcm[i] * gL;
        chR[i] = pcm[i] * gR;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.sfxGain);

      if (this.convolver) {
        const send = ctx.createGain();
        send.gain.setValueAtTime(n.wet ?? 0.42, now);
        src.connect(send);
        send.connect(this.convolver);
      }
      src.start(now + (n.delay || 0));
    });
  }

  /**
   * Crystalline Guqin flageolet harmonic resonance (`古琴泛音共鸣`) on Sun Orb or Bamboo-Pole Lantern sweet-spot magnetic snap!
   */
  playMagneticSnap(stage = 1) {
    if (stage === 2) {
      this._playGuqinNotes([
        { delay: 0.0, note: 'A4', tech: 'fan', dur: 2.3, gain: 0.68, pan: 0.08, wet: 0.46 },
        { delay: 0.14, note: 'D5', tech: 'fan', dur: 2.5, gain: 0.72, pan: -0.06, wet: 0.50 },
      ]);
    } else {
      this._playGuqinNotes([
        { delay: 0.0, note: 'D4', tech: 'fan', dur: 2.2, gain: 0.66, pan: -0.06, wet: 0.44 },
        { delay: 0.14, note: 'A4', tech: 'fan', dur: 2.4, gain: 0.70, pan: 0.10, wet: 0.48 },
      ]);
    }
  }

  playLanternPickup() {
    this._playGuqinNotes([
      { delay: 0.0, note: 'D3', tech: 'san', dur: 2.7, gain: 0.74, pan: -0.12, wet: 0.44 },
      { delay: 0.14, note: 'A4', tech: 'fan', dur: 2.6, gain: 0.78, pan: 0.10, wet: 0.50 },
      { delay: 0.30, note: 'D5', tech: 'fan', dur: 2.8, gain: 0.72, pan: -0.06, wet: 0.54 },
    ]);
  }

  playLanternHang() {
    this._playGuqinNotes([
      { delay: 0.0, note: 'A3', tech: 'san', dur: 2.3, gain: 0.68, pan: 0.10, wet: 0.40 },
      { delay: 0.16, note: 'D4', tech: 'fan', dur: 2.3, gain: 0.72, pan: -0.08, wet: 0.46 },
    ]);
  }

  playVictory() {
    this._playGuqinNotes([
      { delay: 0.0, note: 'D2', tech: 'san', dur: 3.4, gain: 0.84, pan: -0.16, wet: 0.46 },
      { delay: 0.28, note: 'A3', tech: 'an_nao', dur: 3.0, gain: 0.82, pan: 0.10, wet: 0.46 },
      { delay: 0.64, note: 'D4', tech: 'fan', dur: 3.0, gain: 0.80, pan: 0.16, wet: 0.52 },
    ]);
  }

  playBlocked() {
    this._playGuqinNotes([
      { delay: 0.0, note: 'G2', tech: 'san', dur: 1.1, gain: 0.44, pan: 0.0, wet: 0.24 },
    ]);
  }

  playUnreachable() {
    this.playBlocked();
  }

  playSnap() {
    this._playGuqinNotes([
      { delay: 0.0, note: 'A4', tech: 'fan', dur: 1.8, gain: 0.56, pan: 0.05, wet: 0.40 },
    ]);
  }

  playGuqinAuditionMotif() {
    const motifs = [
      [
        { delay: 0.0, note: 'D2', tech: 'san', dur: 3.2, gain: 0.92, pan: -0.15, wet: 0.42 },
        { delay: 0.42, note: 'A3', tech: 'an_nao', dur: 2.9, gain: 0.94, pan: 0.10, vibCents: 32, slideFromCents: -30, wet: 0.44 },
        { delay: 1.18, note: 'D4', tech: 'fan', dur: 2.8, gain: 0.86, pan: 0.18, wet: 0.48 },
      ],
      [
        { delay: 0.0, note: 'F2', tech: 'san', dur: 3.2, gain: 0.90, pan: -0.18, wet: 0.42 },
        { delay: 0.44, note: 'C4', tech: 'an_nao', dur: 2.8, gain: 0.92, pan: 0.08, vibCents: 30, slideFromCents: -28, wet: 0.44 },
        { delay: 1.15, note: 'A4', tech: 'fan', dur: 2.7, gain: 0.84, pan: 0.20, wet: 0.48 },
      ],
      [
        { delay: 0.0, note: 'A2', tech: 'san', dur: 3.1, gain: 0.90, pan: -0.14, wet: 0.42 },
        { delay: 0.40, note: 'F3', tech: 'an_nao', dur: 2.9, gain: 0.94, pan: 0.12, vibCents: 33, slideFromCents: -28, wet: 0.44 },
        { delay: 1.12, note: 'D3', tech: 'an_yin', dur: 2.8, gain: 0.88, pan: -0.06, vibCents: 22, wet: 0.44 },
      ],
    ];
    const motif = motifs[this.phraseCursor % motifs.length];
    this._playGuqinNotes(motif);
  }
}

export const classicalAudio = new ClassicalAudioEngine();

#!/usr/bin/env python3
"""
Phase D Real CC0 Sampled Synchronized 4-Stem Soundscape & Natural Foley Builder
(`tools/build_cc0_sync_audio.py`)

Design Reference: `ch1_gris_ink_redesign_spec.md` Section 7
Output Directory: `res://assets/ch1_2d/audio_cc0/`

STRICT ZERO-SYNTHETIC-WAVE GUARANTEE:
Every musical stem and every interaction SFX is rendered exclusively from authentic
CC0-1.0 / Public Domain acoustic recordings (real plucked Guzheng, real blown Bamboo Xiao,
real forest birds, real outdoor mountain wind, real flowing stream water, and real
wood/stone/cloth/paper/bronze-bell foley), processed via polyphase resampling
(`scipy.signal.resample_poly`), physical filtering, and true-stereo mountain-valley
impulse convolution (`scipy.signal.fftconvolve`). Zero pure sine/triangle oscillators.

Verified CC0-1.0 Sources:
1. `sparklecatta-lang/XSXB-Band-Samples` (GitHub, License: CC0-1.0)
   - `guzheng.sfz` + `samples/guzheng/guzheng-*.flac` (34 real Guzheng pluck recordings, 48 kHz)
   - `xiao.sfz` + `samples/xiao/*-xiao.flac` (56 real Bamboo Xiao sustain/vibrato/staccato recordings, 48 kHz)
2. `voicenux/voicenux` -> `data/ambience/` (GitHub / Freesound CC0-1.0, documented in `SOURCES.md`)
   - `wind.ogg`: Freesound #84914 (`wind howl.mp3` by swiftoid, CC0)
   - `birds.ogg`: Freesound #474342 (`forest-birds3a.WAV` by pborel, CC0)
   - `campfire.ogg`: Freesound #637523 (`fire small campfire crackling short +air tone.flac` by kyles, CC0)
   - `drips.ogg`: Freesound #177958 (`Water Dripping in Cave.wav` by Sclolex, CC0)
3. `lavenderdotpet/CC0-Public-Domain-Sounds` (GitHub, License: CC0-1.0)
   - Flowing water loops: `100-cc0-sfx-2/sfx100v2_loop_water_01..03.ogg`, `30-cc0-sfx-loops/water_flowing.ogg`, `water_boiling.ogg`
   - Stone & ink-sand footsteps: `kenney_impactsounds/Audio/footstep_concrete_000..003.ogg`, `footstep_snow_000..002.ogg`,
     `100-cc0-sfx-2/sfx100v2_footstep_01..02.ogg`, `sfx100v2_footstep_wet_01..02.ogg`, `100-CC0-SFX/paper_01..02.ogg`
   - Wood & lantern foley: `100-CC0-SFX/wooden_01..02.ogg`, `100-CC0-wood-metal-SFX/wood_misc_01.ogg`
   - Feather wing swishes & cloth: `Micro Pack - Organic Wooshes/Gentle Swish.wav`, `Classic Swish 1.wav`, `kenney_rpgaudio/Audio/cloth1..2.ogg`
   - Bronze gong & jade bells: `100-CC0-SFX/gong_01..02.ogg`, `100-CC0-SFX/bell_01..03.ogg`,
     `kenney_impactsounds/Audio/impactBell_heavy_000.ogg`, `80-CC0-RPG-SFX/item_gem_01.ogg`

Musical Specification (4 Vertical Synchronized Stems):
- Key / Mode: D Yu Pentatonic (D - F - G - A - C / 羽五声调式)
- Tempo & Length: 60.0 BPM, 4/4, 16 Bars = 64 Beats = strictly 64.000 seconds (3,072,000 stereo frames @ 48000 Hz)
- Loop Craft: Circular wrap-around convolution tail (6.0s reverb wrap-around + 2.5s equal-power ambience wrap)
- Encoding: `libvorbis -q:a 6`, 48000 Hz stereo `.ogg`
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
from fractions import Fraction
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy import signal
import soundfile as sf

SR = 48000
BPM = 60.0
BEATS = 64
DURATION_SEC = 64.0  # 60 BPM, 16 bars * 4 beats = 64.000 s
N_LOOP = int(round(SR * DURATION_SEC))  # 3,072,000 frames
N_TAIL = int(round(SR * 6.0))           # 6.0 s circular wrap-around tail

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "assets", "ch1_2d", "audio_cc0")
FFMPEG_BIN = r"C:\Users\Administrator\.local\bin\ffmpeg.EXE"
if not os.path.exists(FFMPEG_BIN):
    FFMPEG_BIN = shutil.which("ffmpeg") or "ffmpeg"


@dataclass
class SfzRegion:
    sample_path: str
    pitch_keycenter: int
    lokey: int
    hikey: int
    tune_cents: float
    volume_db: float
    group_name: str


def db_to_lin(db: float) -> float:
    return float(10.0 ** (db / 20.0))


def lin_to_db(x: float) -> float:
    return float(20.0 * math.log10(max(x, 1e-12)))


def midi_to_hz(midi_note: float) -> float:
    return float(440.0 * (2.0 ** ((midi_note - 69.0) / 12.0)))


def ensure_cc0_sources(temp_root: str) -> Tuple[str, str, str, List[str]]:
    """Ensure the 3 CC0 sample repositories are sparse-checked-out in $TEMP."""
    created: List[str] = []

    xsxb_dir = os.path.join(temp_root, "xsxb_samples_tmp")
    if not os.path.exists(os.path.join(xsxb_dir, "guzheng.sfz")):
        print("[CC0] Sparse-cloning sparklecatta-lang/XSXB-Band-Samples...")
        if os.path.exists(xsxb_dir):
            shutil.rmtree(xsxb_dir, ignore_errors=True)
        subprocess.run(
            ["git", "clone", "--depth", "1", "--filter=blob:none", "--no-checkout",
             "https://github.com/sparklecatta-lang/XSXB-Band-Samples.git", xsxb_dir],
            check=True,
        )
        subprocess.run(["git", "-C", xsxb_dir, "sparse-checkout", "init", "--no-cone"], check=True)
        subprocess.run(
            ["git", "-C", xsxb_dir, "sparse-checkout", "set",
             "/LICENSE", "/guzheng.sfz", "/xiao.sfz", "/samples/guzheng/*", "/samples/xiao/*"],
            check=True,
        )
        subprocess.run(["git", "-C", xsxb_dir, "checkout"], check=True)
        created.append(xsxb_dir)

    voicenux_dir = os.path.join(temp_root, "voicenux_tmp")
    if not os.path.exists(os.path.join(voicenux_dir, "data", "ambience", "birds.ogg")):
        print("[CC0] Sparse-cloning voicenux/voicenux (data/ambience)...")
        if os.path.exists(voicenux_dir):
            shutil.rmtree(voicenux_dir, ignore_errors=True)
        subprocess.run(
            ["git", "clone", "--depth", "1", "--filter=blob:none", "--sparse",
             "https://github.com/voicenux/voicenux.git", voicenux_dir],
            check=True,
        )
        subprocess.run(["git", "-C", voicenux_dir, "sparse-checkout", "set", "data/ambience"], check=True)
        created.append(voicenux_dir)

    cc0_sfx_dir = os.path.join(temp_root, "cc0_sounds_1")
    if not os.path.exists(os.path.join(cc0_sfx_dir, "100-CC0-SFX", "gong_01.ogg")):
        print("[CC0] Sparse-cloning lavenderdotpet/CC0-Public-Domain-Sounds...")
        if os.path.exists(cc0_sfx_dir):
            shutil.rmtree(cc0_sfx_dir, ignore_errors=True)
        subprocess.run(
            ["git", "clone", "--depth", "1", "--filter=blob:none", "--no-checkout",
             "https://github.com/lavenderdotpet/CC0-Public-Domain-Sounds.git", cc0_sfx_dir],
            check=True,
        )
        subprocess.run(["git", "-C", cc0_sfx_dir, "sparse-checkout", "init", "--no-cone"], check=True)
        subprocess.run(
            [
                "git", "-C", cc0_sfx_dir, "sparse-checkout", "set",
                "/100-CC0-SFX/bell_*.ogg",
                "/100-CC0-SFX/gong_*.ogg",
                "/100-CC0-SFX/paper_*.ogg",
                "/100-CC0-SFX/wooden_*.ogg",
                "/100-CC0-wood-metal-SFX/wood_hit_01.ogg",
                "/100-CC0-wood-metal-SFX/wood_misc_01.ogg",
                "/100-cc0-sfx-2/sfx100v2_air_*.ogg",
                "/100-cc0-sfx-2/sfx100v2_footstep_*.ogg",
                "/100-cc0-sfx-2/sfx100v2_loop_water_*.ogg",
                "/30-cc0-sfx-loops/water_*.ogg",
                "/40-cc0-water-splash-slime-sfx/loop_water_01.ogg",
                "/80-CC0-RPG-SFX/item_gem_*.ogg",
                "/kenney_impactsounds/Audio/footstep_*.ogg",
                "/kenney_impactsounds/Audio/impactBell_heavy_*.ogg",
                "/kenney_rpgaudio/Audio/cloth*.ogg",
                "/Micro Pack - Organic Wooshes/Gentle Swish.wav",
                "/Micro Pack - Organic Wooshes/Classic Swish *.wav",
            ],
            check=True,
        )
        subprocess.run(["git", "-C", cc0_sfx_dir, "checkout"], check=True)
        created.append(cc0_sfx_dir)

    return xsxb_dir, voicenux_dir, cc0_sfx_dir, created


def load_audio(path: str, target_sr: int = SR, mono: bool = False) -> np.ndarray:
    """Load real audio file as float64 at target_sr (48000 Hz)."""
    data, sr = sf.read(path, dtype="float64", always_2d=True)
    if sr != target_sr:
        frac = Fraction(target_sr, sr).limit_denominator(512)
        cols = [signal.resample_poly(data[:, ch], frac.numerator, frac.denominator) for ch in range(data.shape[1])]
        data = np.column_stack(cols)
    if mono:
        return np.mean(data, axis=1)
    if data.shape[1] == 1:
        return np.column_stack([data[:, 0], data[:, 0]])
    return data[:, :2]


def resample_pitch(sig: np.ndarray, semitones: float) -> np.ndarray:
    """Pitch-shift real audio by `semitones` via high-precision polyphase FIR resampling."""
    if abs(semitones) < 1e-4:
        return sig.copy()
    # Pitch up (+semitones) -> shorter duration -> time_ratio < 1.0
    time_ratio = 2.0 ** (-semitones / 12.0)
    frac = Fraction(time_ratio).limit_denominator(600)
    if sig.ndim == 1:
        return signal.resample_poly(sig, frac.numerator, frac.denominator)
    cols = [signal.resample_poly(sig[:, ch], frac.numerator, frac.denominator) for ch in range(sig.shape[1])]
    return np.column_stack(cols)


def butter_filter(sig: np.ndarray, cutoff, btype: str, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, cutoff, btype=btype, fs=SR, output="sos")
    return signal.sosfiltfilt(sos, sig, axis=0)


def apply_fades(sig: np.ndarray, fade_in_s: float, fade_out_s: float) -> np.ndarray:
    out = sig.copy()
    n = len(out)
    fi = min(int(round(fade_in_s * SR)), n // 2)
    fo = min(int(round(fade_out_s * SR)), n - fi)
    if fi > 1:
        w_in = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, fi)))
        out[:fi] *= w_in[:, None] if out.ndim == 2 else w_in
    if fo > 1:
        w_out = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fo)))
        out[-fo:] *= w_out[:, None] if out.ndim == 2 else w_out
    return out


def pan_mono_to_stereo(mono_sig: np.ndarray, pan: float, haas_ms: float = 0.0) -> np.ndarray:
    """Equal-power stereo pan (`pan` in [-1.0, +1.0]) with optional subtle Haas micro-delay."""
    angle = (np.clip(pan, -1.0, 1.0) + 1.0) * (math.pi / 4.0)
    g_l = math.cos(angle)
    g_r = math.sin(angle)
    left = mono_sig * g_l
    right = mono_sig * g_r
    delay_samples = int(round(abs(haas_ms) * 0.001 * SR))
    if delay_samples > 0 and len(mono_sig) > delay_samples + 16:
        if pan < 0:
            right = np.concatenate([np.zeros(delay_samples), right[:-delay_samples]])
        else:
            left = np.concatenate([np.zeros(delay_samples), left[:-delay_samples]])
    return np.column_stack([left, right])


def build_mountain_valley_ir(rt60: float = 3.8, pre_delay_ms: float = 24.0, seed: int = 202604) -> np.ndarray:
    """
    Construct a warm, true-stereo mountain-valley & Song-pavilion impulse response (IR)
    for `scipy.signal.fftconvolve`. Uses discrete cliff/pavilion early reflections plus
    frequency-damped decorrelated diffuse decay (warm mist absorption above 3.6 kHz,
    zero metallic comb-filter ringing).
    """
    rng = np.random.default_rng(seed)
    n_ir = int(round((rt60 + 0.6) * SR))
    t = np.arange(n_ir, dtype=np.float64) / SR
    ir = np.zeros((n_ir, 2), dtype=np.float64)

    # 1. Early reflections from distant valley cliffs & stone pavilion eaves (18 ms .. 210 ms)
    early_taps = [
        (0.019, 0.24, -0.45),
        (0.029, 0.20, +0.52),
        (0.043, 0.17, -0.28),
        (0.058, 0.15, +0.36),
        (0.076, 0.13, -0.62),
        (0.097, 0.11, +0.58),
        (0.121, 0.095, -0.35),
        (0.149, 0.082, +0.42),
        (0.181, 0.070, -0.48),
        (0.218, 0.058, +0.50),
    ]
    for delay_s, amp, pan in early_taps:
        idx = int(round((delay_s + pre_delay_ms * 0.001) * SR))
        if idx < n_ir:
            ang = (pan + 1.0) * (math.pi / 4.0)
            ir[idx, 0] += amp * math.cos(ang)
            ir[idx, 1] += amp * math.sin(ang)
    # Soften early taps with a short 4 ms velvet wood/stone diffusion kernel
    k_len = int(0.004 * SR)
    kernel = np.hanning(k_len)
    kernel /= np.sum(kernel)
    ir[:, 0] = np.convolve(ir[:, 0], kernel, mode="same")
    ir[:, 1] = np.convolve(ir[:, 1], kernel, mode="same")

    # 2. Diffuse valley tail (multi-band air/mist damping: lows linger warmly, highs melt fast)
    onset_s = pre_delay_ms * 0.001 + 0.025
    t_rel = np.maximum(0.0, t - onset_s)
    attack = 1.0 - np.exp(-t_rel / 0.055)
    attack[t < onset_s] = 0.0

    common = rng.standard_normal(n_ir)
    side_l = rng.standard_normal(n_ir)
    side_r = rng.standard_normal(n_ir)
    noise_l = 0.22 * common + 0.975 * side_l
    noise_r = 0.22 * common + 0.975 * side_r
    diffuse_raw = np.column_stack([noise_l, noise_r])

    # Split into warm body (110..2600 Hz) and airy mist sheen (2600..5400 Hz)
    warm_band = butter_filter(diffuse_raw, [115.0, 2600.0], "bandpass", order=2)
    air_band = butter_filter(diffuse_raw, [2600.0, 5200.0], "bandpass", order=2)

    decay_warm = np.exp(-6.9078 * t_rel / rt60) * attack
    decay_air = np.exp(-6.9078 * t_rel / (rt60 * 0.42)) * attack

    tail = warm_band * (decay_warm[:, None] * 0.016) + air_band * (decay_air[:, None] * 0.0065)
    ir = butter_filter(ir, [110.0, 4600.0], "bandpass", order=2) + tail
    ir = apply_fades(ir, 0.002, 0.35)

    # Normalize IR energy so wet gain is predictable and unity-comparable
    energy = float(np.sqrt(np.sum(ir ** 2) / 2.0))
    if energy > 1e-9:
        ir /= energy
    return ir


def convolve_reverb(dry_stereo: np.ndarray, ir_stereo: np.ndarray, wet: float, dry: float = 1.0) -> np.ndarray:
    """Apply true-stereo convolution reverb and keep length matching `dry_stereo`."""
    n = len(dry_stereo)
    mono_mid = 0.5 * (dry_stereo[:, 0] + dry_stereo[:, 1])
    # Cross-feed stereo + mid into stereo IR for spacious hall image
    wet_l = 0.72 * signal.fftconvolve(dry_stereo[:, 0], ir_stereo[:, 0])[:n] + \
            0.28 * signal.fftconvolve(mono_mid, ir_stereo[:, 0])[:n]
    wet_r = 0.72 * signal.fftconvolve(dry_stereo[:, 1], ir_stereo[:, 1])[:n] + \
            0.28 * signal.fftconvolve(mono_mid, ir_stereo[:, 1])[:n]
    return dry * dry_stereo + wet * np.column_stack([wet_l, wet_r])


def parse_sfz(sfz_path: str) -> List[SfzRegion]:
    base_dir = os.path.dirname(sfz_path)
    regions: List[SfzRegion] = []
    current_group = "default"
    with open(sfz_path, "r", encoding="utf-8") as f:
        for raw_line in f:
            line = raw_line.strip()
            if not line or line.startswith("//"):
                continue
            if line.startswith("<group>"):
                comment = line.split("//", 1)[1].strip() if "//" in line else "group"
                current_group = comment
                continue
            if line.startswith("<region>"):
                body = line[len("<region>"):].split("//", 1)[0].strip()
                m_sample = re.search(r"sample=([^\s]+)", body)
                if not m_sample:
                    continue
                rel_sample = m_sample.group(1).replace("/", os.sep)
                kv = dict(re.findall(r"([a-zA-Z_]+)=([-0-9.]+)", body))
                regions.append(
                    SfzRegion(
                        sample_path=os.path.join(base_dir, rel_sample),
                        pitch_keycenter=int(float(kv.get("pitch_keycenter", "60"))),
                        lokey=int(float(kv.get("lokey", "0"))),
                        hikey=int(float(kv.get("hikey", "127"))),
                        tune_cents=float(kv.get("tune", "0.0")),
                        volume_db=float(kv.get("volume", "0.0")),
                        group_name=current_group,
                    )
                )
    return regions


class RealInstrumentSampler:
    """Polyphase-resampled SFZ sampler with round-robin anti-machine-gunning and level calibration."""

    def __init__(self, sfz_path: str, is_sustained: bool = False) -> None:
        self.regions = parse_sfz(sfz_path)
        self.is_sustained = is_sustained
        self._cache: Dict[str, np.ndarray] = {}
        self._rr_counter: Dict[int, int] = {}

    def _get_calibrated_mono(self, reg: SfzRegion) -> np.ndarray:
        if reg.sample_path not in self._cache:
            sig = load_audio(reg.sample_path, SR, mono=True)
            # Calibrate raw recording loudness so cross-region timbres blend seamlessly
            if self.is_sustained:
                s0 = min(int(0.35 * SR), len(sig) // 4)
                s1 = min(int(2.20 * SR), len(sig))
                rms = float(np.sqrt(np.mean(sig[s0:s1] ** 2)))
                if rms > 1e-5:
                    sig = sig * (0.14 / rms)
            else:
                s1 = min(int(1.20 * SR), len(sig))
                rms = float(np.sqrt(np.mean(sig[:s1] ** 2)))
                if rms > 1e-5:
                    sig = sig * (0.12 / rms)
            self._cache[reg.sample_path] = sig
        return self._cache[reg.sample_path]

    def render_note(
        self,
        midi_note: int,
        dur_s: float,
        velocity: float = 0.8,
        group_filter: Optional[str] = None,
        harmonic_flageolet: bool = False,
    ) -> np.ndarray:
        pool = [
            r for r in self.regions
            if (group_filter is None or group_filter.lower() in r.group_name.lower())
        ]
        if not pool:
            pool = self.regions

        # Pick regions closest in pitchcenter (prefer exact recording, cycle round-robins!)
        min_dist = min(abs(r.pitch_keycenter - midi_note) for r in pool)
        candidates = [r for r in pool if abs(r.pitch_keycenter - midi_note) == min_dist]
        rr_idx = self._rr_counter.get(midi_note, 0)
        reg = candidates[rr_idx % len(candidates)]
        self._rr_counter[midi_note] = rr_idx + 1

        raw = self._get_calibrated_mono(reg)
        semitone_shift = (midi_note - reg.pitch_keycenter) + (reg.tune_cents / 100.0)
        pitched = resample_pitch(raw, semitone_shift)

        target_n = int(round(dur_s * SR))
        if self.is_sustained:
            # Breath instrument (Bamboo Xiao): if note duration exceeds recording, extend sustain smoothly
            if len(pitched) < target_n + int(0.2 * SR):
                loop_a = int(len(pitched) * 0.35)
                loop_b = int(len(pitched) * 0.80)
                seg = pitched[loop_a:loop_b]
                xf = min(int(0.25 * SR), len(seg) // 3)
                out = pitched[:loop_b].copy()
                while len(out) < target_n + int(0.1 * SR):
                    w = np.linspace(0.0, math.pi / 2.0, xf)
                    out[-xf:] = out[-xf:] * np.cos(w) + seg[:xf] * np.sin(w)
                    out = np.concatenate([out, seg[xf:]])
                pitched = out
            note = pitched[:target_n].copy()
            # Natural human breath phrase contour (soft attack, expressive middle swell, gentle breath release)
            t = np.linspace(0.0, 1.0, len(note))
            swell = 0.78 + 0.24 * np.sin(math.pi * (t ** 0.85))
            note *= swell
            atk = min(0.62, dur_s * 0.26)
            rel = min(1.05, dur_s * 0.34)
            note = apply_fades(note, atk, rel)
            # Tame any recorder-like upper edge above 3.8 kHz for warm, breathy Song bamboo Xiao tone
            note = 0.82 * butter_filter(note, [145.0, 3600.0], "bandpass", order=2) + \
                   0.18 * butter_filter(note, [145.0, 6200.0], "bandpass", order=2)
        else:
            # Plucked string (Guzheng / Guqin silk aesthetic)
            if len(pitched) > target_n:
                note = pitched[:target_n].copy()
                note = apply_fades(note, 0.002, min(0.45, dur_s * 0.25))
            else:
                note = apply_fades(pitched, 0.002, 0.18)
                if len(note) < target_n:
                    note = np.pad(note, (0, target_n - len(note)))

            if harmonic_flageolet:
                # Authentic flageolet harmonic (泛音) sculpted from real string overtones:
                # isolate fundamental/2nd overtone purity and soften plectrum click
                f0 = midi_to_hz(midi_note)
                lo = max(180.0, f0 * 0.82)
                hi = min(7500.0, f0 * 2.35)
                note = butter_filter(note, [lo, hi], "bandpass", order=2)
                note = apply_fades(note, 0.016, min(0.55, dur_s * 0.30)) * 1.35
            else:
                # Warm silk-string Guqin/Guzheng body filter: velocity-dependent brightness
                cutoff = 2500.0 + 2400.0 * np.clip(velocity, 0.2, 1.0)
                warm = butter_filter(note, [65.0, cutoff], "bandpass", order=2)
                note = 0.80 * warm + 0.20 * note

        return note * velocity


def place_event(buf: np.ndarray, start_s: float, clip_stereo: np.ndarray) -> None:
    """Mix `clip_stereo` into `buf` starting at `start_s`."""
    i0 = int(round(start_s * SR))
    if i0 >= len(buf) or i0 < 0:
        return
    n = min(len(clip_stereo), len(buf) - i0)
    if n > 0:
        buf[i0 : i0 + n] += clip_stereo[:n]


def finalize_circular_stem(extended_buf: np.ndarray, target_rms_db: float, max_peak_db: float = -4.0) -> np.ndarray:
    """
    Wrap `[N_LOOP : N_LOOP + N_TAIL]` additively onto `[0 : N_TAIL]` for mathematically
    seamless circular looping, calibrate RMS loudness, and enforce peak ceiling.
    """
    assert len(extended_buf) >= N_LOOP + N_TAIL
    stem = extended_buf[:N_LOOP].copy()
    stem[:N_TAIL] += extended_buf[N_LOOP : N_LOOP + N_TAIL]

    # Remove any sub-20Hz DC offset
    stem -= np.mean(stem, axis=0, keepdims=True)

    # Micro endpoint de-step over 64 samples (1.3 ms) just in case dry signal remained past 70.0 s
    diff = stem[-1] - stem[0]
    if np.max(np.abs(diff)) > 1e-5:
        ramp = np.linspace(0.5, 0.0, 64)[:, None]
        stem[:64] += diff * ramp
        stem[-64:] -= diff * ramp[::-1]

    rms = float(np.sqrt(np.mean(stem ** 2)))
    if rms > 1e-8:
        stem *= db_to_lin(target_rms_db) / rms

    peak = float(np.max(np.abs(stem)))
    ceil_lin = db_to_lin(max_peak_db)
    if peak > ceil_lin:
        # Gentle soft-knee tanh saturation only near ceiling so peaks stay velvety
        stem = ceil_lin * np.tanh(stem / ceil_lin)

    assert stem.shape == (N_LOOP, 2)
    return stem


def make_seamless_ambience_bed(source_stereo: np.ndarray, total_frames: int, crossfade_s: float = 3.0) -> np.ndarray:
    """
    Tile & equal-power-crossfade a real field recording into a continuous buffer of length
    `total_frames + xf`, then wrap the final `xf` frames onto `[0 : xf]` with equal-power
    circular crossfade so frame `total_frames - 1` loops into frame `0` with zero seam.
    """
    xf = int(round(crossfade_s * SR))
    seg_len = len(source_stereo)
    assert seg_len > xf * 3, "Ambience source too short for crossfade"

    # Trim edges of source slightly to skip file-boundary fades
    trim = min(int(0.4 * SR), seg_len // 12)
    chunk = source_stereo[trim : seg_len - trim].copy()
    c_len = len(chunk)

    needed = total_frames + xf
    out = chunk.copy()
    flip = False
    while len(out) < needed:
        nxt = chunk[:, ::-1].copy() if flip else chunk.copy()
        flip = not flip
        w = np.linspace(0.0, math.pi / 2.0, xf)[:, None]
        out[-xf:] = out[-xf:] * np.cos(w) + nxt[:xf] * np.sin(w)
        out = np.concatenate([out, nxt[xf:]], axis=0)

    out = out[:needed].copy()
    # Equal-power circular wrap of `[total_frames : total_frames + xf]` into `[0 : xf]`
    w_loop = np.linspace(0.0, math.pi / 2.0, xf)[:, None]
    tail_wrap = out[total_frames : total_frames + xf]
    looped = out[:total_frames].copy()
    looped[:xf] = tail_wrap * np.cos(w_loop) + looped[:xf] * np.sin(w_loop)
    looped -= np.mean(looped, axis=0, keepdims=True)
    return looped


def encode_ogg_vorbis(stem_stereo: np.ndarray, out_ogg_path: str) -> None:
    """Encode 48000 Hz stereo float buffer to `.ogg` via ffmpeg `libvorbis -q:a 6`."""
    os.makedirs(os.path.dirname(out_ogg_path), exist_ok=True)
    fd, tmp_wav = tempfile.mkstemp(suffix=".wav")
    os.close(fd)
    try:
        sf.write(tmp_wav, stem_stereo, SR, subtype="FLOAT")
        cmd = [
            FFMPEG_BIN, "-y", "-hide_banner", "-loglevel", "error",
            "-i", tmp_wav,
            "-c:a", "libvorbis", "-q:a", "6",
            "-ar", str(SR), "-ac", "2",
            out_ogg_path,
        ]
        subprocess.run(cmd, check=True)
    finally:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)


def save_sfx_wav(sig_stereo: np.ndarray, filename: str, target_peak_db: float = -3.6) -> str:
    """Normalize SFX peak strictly inside -3.0 dBFS, apply clean zero-click fades, and write 48kHz WAV."""
    os.makedirs(OUT_DIR, exist_ok=True)
    x = sig_stereo.copy()
    if x.ndim == 1:
        x = np.column_stack([x, x])
    x -= np.mean(x, axis=0, keepdims=True)
    x = apply_fades(x, 0.004, min(0.08, len(x) / SR * 0.25))
    pk = float(np.max(np.abs(x)))
    if pk > 1e-8:
        x *= db_to_lin(target_peak_db) / pk
    out_path = os.path.join(OUT_DIR, filename)
    sf.write(out_path, x, SR, subtype="PCM_16")
    return out_path


# ==============================================================================
# 1. FOUR SYNCHRONIZED 64.000s STEMS (D Yu Pentatonic: D - F - G - A - C, 60 BPM)
# ==============================================================================

def build_stem_01_wind_ambient(voicenux_dir: str, cc0_sfx_dir: str) -> np.ndarray:
    """
    `stem_01_wind_ambient.ogg` (64.000s):
    Ethereal Northern-Song valley spring breeze + warm Xuan-paper air room tone (~ -24 LUFS).
    """
    wind_mono = load_audio(os.path.join(voicenux_dir, "data", "ambience", "wind.ogg"), SR, mono=True)
    # Create natural wide-valley decorrelated stereo from two well-separated segments (0s vs +21.5s)
    split = int(21.5 * SR)
    wind_r = np.concatenate([wind_mono[split:], wind_mono[:split]])
    wind_st = np.column_stack([wind_mono, wind_r])

    # Sculpt away sub-rumble (< 95 Hz) and harsh high hiss (> 2900 Hz) for soft, airy silk-scroll warmth
    wind_warm = butter_filter(wind_st, [95.0, 2400.0], "bandpass", order=2)
    wind_sheen = butter_filter(wind_st, [2400.0, 4800.0], "bandpass", order=2) * 0.22
    bed = make_seamless_ambience_bed(wind_warm + wind_sheen, N_LOOP, crossfade_s=4.0)

    # Gentle organic breathing swells (period = 16s & 32s, exact integer divisors of 64.0s!)
    t = np.arange(N_LOOP, dtype=np.float64) / DURATION_SEC
    swell_l = 0.82 + 0.18 * np.sin(2.0 * math.pi * 2.0 * t - 0.4) + 0.08 * np.sin(2.0 * math.pi * 4.0 * t)
    swell_r = 0.82 + 0.18 * np.sin(2.0 * math.pi * 2.0 * t + 0.7) + 0.08 * np.cos(2.0 * math.pi * 3.0 * t)
    bed[:, 0] *= swell_l
    bed[:, 1] *= swell_r

    # Subtle distant pine-breeze gusts from real `sfx100v2_air_01..02.ogg` + warm paper room texture
    air1 = load_audio(os.path.join(cc0_sfx_dir, "100-cc0-sfx-2", "sfx100v2_air_01.ogg"), SR)
    air1 = apply_fades(butter_filter(air1, [140.0, 2200.0], "bandpass", order=2), 0.7, 1.1) * 0.11
    ext = np.zeros((N_LOOP + N_TAIL, 2), dtype=np.float64)
    ext[:N_LOOP] = bed
    for beat_pos, pan_flip in [(6.5, False), (22.0, True), (38.5, False), (54.0, True)]:
        g_clip = air1[:, ::-1] if pan_flip else air1
        place_event(ext, beat_pos, g_clip)

    # Target ~ -25.0 dBFS RMS (approx -24 LUFS stereo integrated)
    return finalize_circular_stem(ext, target_rms_db=-25.2, max_peak_db=-10.0)


def build_stem_02_guqin_base(xsxb_dir: str, ir_valley: np.ndarray) -> np.ndarray:
    """
    `stem_02_guqin_base.ogg` (64.000s):
    Sparse, meditative D-Yu Pentatonic (D - F - G - A - C) plucked main theme & crystalline
    harmonics (泛音) from real CC0 Guzheng recordings, wrapped in true-stereo mountain hall reverb.
    """
    sampler = RealInstrumentSampler(os.path.join(xsxb_dir, "guzheng.sfz"), is_sustained=False)
    dry = np.zeros((N_LOOP + N_TAIL, 2), dtype=np.float64)

    # Score tuple: (beat_time_s, midi_note, dur_s, velocity, pan, is_harmonic)
    # D Yu Pentatonic MIDI reference:
    # D2=38, G2=43, A2=45 | C3=48, D3=50, F3=53, G3=55, A3=57 | C4=60, D4=62, F4=65, G4=67, A4=69 | C5=72, D5=74, F5=77, G5=79, A5=81, D6=86
    score: List[Tuple[float, int, float, float, float, bool]] = [
        # --- Section A (Bars 1-4, 0..16s): Mist Rising (淡雾初起) ---
        (0.00, 50, 5.2, 0.82, -0.22, False),   # D3 deep open string
        (0.11, 62, 4.6, 0.64, +0.12, False),   # D4 gentle octave roll
        (2.00, 69, 4.2, 0.68, +0.20, False),   # A4 fifth
        (4.00, 67, 3.8, 0.58, +0.10, False),   # G4
        (5.50, 65, 4.5, 0.62, -0.08, False),   # F4 -> 2.5s breathing silence
        (7.25, 74, 3.6, 0.46, +0.34, True),    # D5 crystalline harmonic chime (泛音)

        (8.00, 45, 5.4, 0.75, -0.26, False),   # Bar 3: A2 deep bass
        (9.00, 60, 3.8, 0.58, -0.05, False),   # C4
        (10.50, 62, 4.2, 0.68, +0.08, False),  # D4
        (12.50, 69, 3.8, 0.52, +0.26, True),   # Bar 4: A4 harmonic
        (14.00, 74, 3.8, 0.48, +0.36, True),   # D5 harmonic -> breathing space

        # --- Section B (Bars 5-8, 16..32s): Early Green Spreading (远山微绿) ---
        (16.00, 53, 5.0, 0.78, -0.20, False),  # Bar 5: F3 warm relative major root
        (17.00, 60, 4.0, 0.62, -0.04, False),  # C4
        (18.50, 62, 3.8, 0.65, +0.08, False),  # D4
        (20.00, 65, 4.0, 0.70, +0.14, False),  # Bar 6: F4
        (21.50, 67, 3.6, 0.66, +0.20, False),  # G4
        (22.75, 69, 4.2, 0.72, +0.24, False),  # A4 lyrical peak

        (24.00, 43, 5.2, 0.76, -0.28, False),  # Bar 7: G2 warm valley bass
        (24.12, 62, 4.4, 0.64, +0.06, False),  # D4 fifth
        (26.00, 60, 3.8, 0.60, -0.06, False),  # C4
        (27.50, 57, 4.6, 0.66, -0.14, False),  # A3
        (29.00, 72, 3.6, 0.46, +0.30, True),   # Bar 8: C5 harmonic
        (30.50, 69, 3.6, 0.44, +0.22, True),   # A4 harmonic

        # --- Section C (Bars 9-12, 32..48s): The Leaning White Tower Climax (残塔飞桥) ---
        (32.00, 38, 5.5, 0.86, -0.28, False),  # Bar 9: D2 + D3 majestic octave
        (32.09, 50, 5.0, 0.76, -0.14, False),  # D3
        (33.00, 57, 4.2, 0.66, -0.04, False),  # A3
        (34.00, 62, 4.2, 0.72, +0.06, False),  # D4
        (35.00, 65, 4.0, 0.74, +0.14, False),  # F4
        (36.00, 69, 4.4, 0.80, +0.20, False),  # Bar 10: A4
        (37.50, 72, 4.0, 0.76, +0.26, False),  # C5
        (39.00, 74, 4.6, 0.82, +0.30, False),  # D5 radiant summit

        (40.00, 53, 4.8, 0.78, -0.20, False),  # Bar 11: F3 warm sustain
        (41.00, 60, 4.0, 0.66, -0.06, False),  # C4
        (42.50, 67, 4.2, 0.72, +0.16, False),  # G4
        (44.00, 43, 5.0, 0.76, -0.26, False),  # Bar 12: G2 bass
        (44.10, 65, 4.2, 0.70, +0.12, False),  # F4
        (45.50, 62, 4.0, 0.66, +0.04, False),  # D4
        (47.00, 57, 4.2, 0.62, -0.12, False),  # A3

        # --- Section D (Bars 13-16, 48..64s): Mist Returning & Loop Resolution (烟消归寂) ---
        (48.00, 45, 5.4, 0.74, -0.24, False),  # Bar 13: A2 deep sustain
        (49.50, 65, 4.0, 0.62, +0.10, False),  # F4
        (51.00, 62, 4.2, 0.64, +0.04, False),  # D4
        (52.50, 55, 4.6, 0.66, -0.16, False),  # Bar 14: G3
        (54.00, 60, 4.2, 0.58, -0.04, False),  # C4
        (55.50, 57, 4.8, 0.60, -0.12, False),  # A3

        (57.00, 74, 4.2, 0.50, +0.32, True),   # Bar 15: D5 ethereal harmonic
        (59.00, 69, 4.2, 0.46, +0.22, True),   # A4 harmonic
        (61.00, 65, 4.4, 0.42, +0.12, True),   # Bar 16: F4 gentle harmonic melting into Bar 1 D3!
    ]

    for beat_s, midi_n, dur_s, vel, pan, is_harm in score:
        mono_note = sampler.render_note(midi_n, dur_s, velocity=vel, harmonic_flageolet=is_harm)
        st_note = pan_mono_to_stereo(mono_note, pan=pan, haas_ms=4.5 * abs(pan))
        place_event(dry, beat_s, st_note)

    # Lush Song-scroll mountain hall space (dry clarity + enveloping 3.8s valley tail)
    mixed = convolve_reverb(dry, ir_valley, wet=0.46, dry=0.88)
    return finalize_circular_stem(mixed, target_rms_db=-20.4, max_peak_db=-4.5)


def build_stem_03_stream_birds(voicenux_dir: str, cc0_sfx_dir: str, ir_valley: np.ndarray) -> np.ndarray:
    """
    `stem_03_stream_birds.ogg` (64.000s):
    Clear, gentle distant mountain spring brook + sparse, authentic wild forest bird calls
    echoing lightly across the valley (fades in after rescuing the Azure Bird in 1-2).
    """
    # 1. Layer two complementary real CC0 flowing water recordings at distant-valley EQ
    w1 = load_audio(os.path.join(cc0_sfx_dir, "100-cc0-sfx-2", "sfx100v2_loop_water_02.ogg"), SR)
    w2 = load_audio(os.path.join(cc0_sfx_dir, "100-cc0-sfx-2", "sfx100v2_loop_water_03.ogg"), SR)
    w1_f = butter_filter(w1, [240.0, 4800.0], "bandpass", order=2)
    w2_f = butter_filter(w2, [320.0, 5600.0], "bandpass", order=2) * 0.55

    bed_a = make_seamless_ambience_bed(w1_f, N_LOOP, crossfade_s=2.2)
    bed_b = make_seamless_ambience_bed(w2_f, N_LOOP, crossfade_s=2.5)
    stream_bed = 0.68 * bed_a + 0.32 * bed_b[:, ::-1]

    # Subtle undulating valley distance shimmer
    t = np.arange(N_LOOP, dtype=np.float64) / DURATION_SEC
    stream_bed *= (0.88 + 0.12 * np.sin(2.0 * math.pi * 3.0 * t))[:, None]

    # 2. Sparse, hand-selected real wild bird calls from `voicenux/birds.ogg` (Freesound #474342)
    birds_raw = load_audio(os.path.join(voicenux_dir, "data", "ambience", "birds.ogg"), SR, mono=True)
    # Remove low forest wind rumble below 1650 Hz so only crystal-clear wild bird voices remain
    birds_clean = butter_filter(birds_raw, [1650.0, 8200.0], "bandpass", order=3)

    # Slices verified by SNR scan: (src_start_s, src_dur_s, dest_beat_s, gain, pan)
    bird_events = [
        (24.28, 0.85,  6.20, 0.32, +0.48),  # Bar 2 breathing gap: crisp solo山雀 chirp right
        (40.25, 0.95, 14.60, 0.26, -0.52),  # Bar 4 gap: distant answer left
        (12.35, 0.90, 23.30, 0.28, +0.38),  # Bar 6 response
        (41.45, 0.95, 30.80, 0.25, -0.42),  # Bar 8 pre-climax hush
        ( 0.18, 0.85, 39.60, 0.30, +0.55),  # Bar 10 soaring valley echo
        (14.75, 0.90, 47.20, 0.27, -0.46),  # Bar 12 gentle descent
        (13.35, 0.85, 58.20, 0.24, +0.35),  # Bar 15 misty farewell
    ]
    birds_dry = np.zeros((N_LOOP + N_TAIL, 2), dtype=np.float64)
    for s_t0, s_dur, dst_beat, gain, pan in bird_events:
        i0 = int(round(s_t0 * SR))
        i1 = min(len(birds_clean), i0 + int(round(s_dur * SR)))
        clip = apply_fades(birds_clean[i0:i1], 0.04, 0.16)
        pk = float(np.max(np.abs(clip)))
        if pk > 1e-6:
            clip = clip * (gain / pk)
        place_event(birds_dry, dst_beat, pan_mono_to_stereo(clip, pan=pan, haas_ms=7.0))

    birds_echoed = convolve_reverb(birds_dry, ir_valley, wet=0.58, dry=0.62)

    ext = np.zeros((N_LOOP + N_TAIL, 2), dtype=np.float64)
    ext[:N_LOOP] = convolve_reverb(stream_bed, ir_valley, wet=0.30, dry=0.80) * 0.65
    ext += birds_echoed * 0.52
    return finalize_circular_stem(ext, target_rms_db=-24.4, max_peak_db=-6.0)


def build_stem_04_xiao_climax(xsxb_dir: str, ir_valley: np.ndarray) -> np.ndarray:
    """
    `stem_04_xiao_climax.ogg` (64.000s):
    Authentic blown Bamboo Xiao long-tone sighs & deeply emotional counter-melody, strictly
    locked to 60 BPM and D Yu Pentatonic (`stem_02_guqin_base` counterpoint).
    Fades in upon ascending the 1-3 pavilion and swells to full emotional climax in 1-4's tower.
    """
    sampler = RealInstrumentSampler(os.path.join(xsxb_dir, "xiao.sfz"), is_sustained=True)
    dry = np.zeros((N_LOOP + N_TAIL, 2), dtype=np.float64)

    # Score tuple: (beat_time_s, midi_note, dur_s, velocity, pan, articulation_group)
    # Counterpoint philosophy: enters on off-bars / sustained breaths when Guzheng leaves space,
    # soaring into the radiant D5..G5 register during Bars 9-12 (the Leaning White Tower).
    xiao_score: List[Tuple[float, int, float, float, float, str]] = [
        # --- Section A (Bars 1-4, 0..16s): Distant Bamboo Sigh ---
        ( 2.20, 69, 4.1, 0.54, -0.14, "vibrato"),  # A4 gentle breath entrance
        ( 6.10, 67, 3.4, 0.48, -0.10, "sustain"),  # G4
        ( 9.60, 62, 4.6, 0.52, -0.16, "vibrato"),  # D4 warm low resolution -> rests Bars 4

        # --- Section B (Bars 5-8, 16..32s): Warm Dialogue Across the Gorge ---
        (17.20, 60, 3.0, 0.54, -0.12, "sustain"),  # C4 warm low breath
        (20.10, 62, 3.8, 0.60, -0.08, "vibrato"),  # D4 holding under Guzheng's F4-G4-A4 rise
        (25.00, 65, 2.8, 0.58, -0.10, "vibrato"),  # F4 tender sigh
        (27.60, 57, 4.0, 0.52, -0.16, "vibrato"),  # A3 deep bamboo resonance

        # --- Section C (Bars 9-12, 32..48s): Dual-Era Tower Climax (一画双时高潮) ---
        (32.40, 74, 4.2, 0.78, -0.06, "vibrato"),  # D5 soaring entrance!
        (36.50, 79, 2.7, 0.74, +0.06, "vibrato"),  # G5 poignant emotional peak
        (39.10, 74, 2.2, 0.70, +0.00, "sustain"),  # D5
        (41.20, 72, 3.0, 0.68, -0.08, "sustain"),  # C5 floating over F3 chord
        (44.10, 69, 3.8, 0.66, -0.12, "vibrato"),  # A4 warm resolution

        # --- Section D (Bars 13-16, 48..64s): Fading into Xuan-Paper Mist ---
        (49.60, 65, 3.4, 0.54, -0.14, "vibrato"),  # F4 nostalgic farewell
        (53.00, 62, 5.4, 0.50, -0.10, "sustain"),  # D4 pure long tone melting into silence by 58.4s
    ]

    for beat_s, midi_n, dur_s, vel, pan, group in xiao_score:
        mono_note = sampler.render_note(midi_n, dur_s, velocity=vel, group_filter=group)
        st_note = pan_mono_to_stereo(mono_note, pan=pan, haas_ms=6.0)
        place_event(dry, beat_s, st_note)

    # Enveloping valley echo (slightly wetter than Guzheng so Xiao floats deep in the misty gorge)
    mixed = convolve_reverb(dry, ir_valley, wet=0.56, dry=0.80)
    return finalize_circular_stem(mixed, target_rms_db=-21.4, max_peak_db=-4.8)


# ==============================================================================
# 2. TWELVE REAL-SAMPLE NATURAL INTERACTION SFX (48000 Hz Stereo WAV, <= -3 dBFS)
# ==============================================================================

def build_all_sfx(xsxb_dir: str, voicenux_dir: str, cc0_sfx_dir: str, ir_valley: np.ndarray) -> List[str]:
    guzheng = RealInstrumentSampler(os.path.join(xsxb_dir, "guzheng.sfz"), is_sustained=False)
    xiao = RealInstrumentSampler(os.path.join(xsxb_dir, "xiao.sfz"), is_sustained=True)
    ir_short = build_mountain_valley_ir(rt60=1.25, pre_delay_ms=11.0, seed=202699)
    written: List[str] = []

    # --- 1) sfx_step_stone_01..03.wav (3 subtle bluestone light footstep variations) ---
    cloth = load_audio(os.path.join(cc0_sfx_dir, "kenney_rpgaudio", "Audio", "cloth1.ogg"), SR)
    cloth_tail = apply_fades(butter_filter(cloth[: int(0.16 * SR)], [280.0, 4200.0], "bandpass"), 0.01, 0.09)
    stone_specs = [
        ("sfx_step_stone_01.wav", "footstep_concrete_000.ogg", 0.0, -4.5),
        ("sfx_step_stone_02.wav", "footstep_concrete_001.ogg", +0.7, -4.8),
        ("sfx_step_stone_03.wav", "footstep_concrete_002.ogg", -0.6, -4.6),
    ]
    for out_name, src_name, pitch_st, pk_db in stone_specs:
        st = load_audio(os.path.join(cc0_sfx_dir, "kenney_impactsounds", "Audio", src_name), SR)
        st = resample_pitch(st, pitch_st)
        st = butter_filter(st, [165.0, 4800.0], "bandpass", order=2)
        buf = np.zeros((int(0.24 * SR), 2), dtype=np.float64)
        place_event(buf, 0.002, apply_fades(st, 0.002, 0.045) * 0.85)
        place_event(buf, 0.012, cloth_tail * 0.14)
        buf = convolve_reverb(buf, ir_short, wet=0.14, dry=0.92)
        written.append(save_sfx_wav(buf, out_name, target_peak_db=pk_db))

    # --- 2) sfx_step_ink_01..02.wav (Soft wet-ink / Xuan-paper sand footsteps) ---
    paper1 = load_audio(os.path.join(cc0_sfx_dir, "100-CC0-SFX", "paper_01.ogg"), SR)
    wet1 = load_audio(os.path.join(cc0_sfx_dir, "100-cc0-sfx-2", "sfx100v2_footstep_wet_01.ogg"), SR)
    ink_specs = [
        ("sfx_step_ink_01.wav", "footstep_snow_000.ogg", 0.0, -4.8),
        ("sfx_step_ink_02.wav", "footstep_snow_001.ogg", -1.1, -5.0),
    ]
    for out_name, snow_name, pitch_st, pk_db in ink_specs:
        sn = resample_pitch(
            load_audio(os.path.join(cc0_sfx_dir, "kenney_impactsounds", "Audio", snow_name), SR),
            pitch_st,
        )
        sn = butter_filter(sn[: int(0.24 * SR)], [150.0, 3400.0], "bandpass", order=2)
        pp = butter_filter(paper1[: int(0.22 * SR)], [220.0, 3800.0], "bandpass", order=2)
        wt = butter_filter(wet1[: int(0.20 * SR)], [260.0, 2900.0], "bandpass", order=2)
        buf = np.zeros((int(0.28 * SR), 2), dtype=np.float64)
        place_event(buf, 0.002, apply_fades(sn, 0.006, 0.09) * 0.68)
        place_event(buf, 0.008, apply_fades(pp, 0.008, 0.09) * 0.34)
        place_event(buf, 0.015, apply_fades(wt, 0.010, 0.10) * 0.22)
        buf = convolve_reverb(buf, ir_short, wet=0.18, dry=0.90)
        written.append(save_sfx_wav(buf, out_name, target_peak_db=pk_db))

    # --- 3) sfx_lantern_place.wav (Warm wood handle + vermilion lantern resting on stone hook) ---
    w_body = load_audio(os.path.join(cc0_sfx_dir, "100-CC0-SFX", "wooden_02.ogg"), SR)
    w_hook = load_audio(os.path.join(cc0_sfx_dir, "100-CC0-wood-metal-SFX", "wood_misc_01.ogg"), SR)
    b_soft = load_audio(os.path.join(cc0_sfx_dir, "100-CC0-SFX", "bell_02.ogg"), SR)
    gz_res = pan_mono_to_stereo(guzheng.render_note(62, 0.55, velocity=0.35, harmonic_flageolet=True), 0.0)
    buf_lan = np.zeros((int(0.62 * SR), 2), dtype=np.float64)
    place_event(buf_lan, 0.004, apply_fades(butter_filter(w_body, [120.0, 2800.0], "bandpass"), 0.003, 0.12) * 0.65)
    place_event(buf_lan, 0.048, apply_fades(butter_filter(w_hook, [180.0, 3400.0], "bandpass"), 0.004, 0.15) * 0.48)
    place_event(buf_lan, 0.055, apply_fades(butter_filter(b_soft, [260.0, 2600.0], "bandpass"), 0.008, 0.28) * 0.22)
    place_event(buf_lan, 0.060, gz_res * 0.26)
    buf_lan = convolve_reverb(buf_lan, ir_short, wet=0.25, dry=0.88)
    written.append(save_sfx_wav(buf_lan, "sfx_lantern_place.wav", target_peak_db=-3.8))

    # --- 4) sfx_bird_fly.wav (Light feather wing-flaps) ---
    swish1 = load_audio(os.path.join(cc0_sfx_dir, "Micro Pack - Organic Wooshes", "Gentle Swish.wav"), SR)
    swish2 = load_audio(os.path.join(cc0_sfx_dir, "Micro Pack - Organic Wooshes", "Classic Swish 1.wav"), SR)
    cloth2 = load_audio(os.path.join(cc0_sfx_dir, "kenney_rpgaudio", "Audio", "cloth2.ogg"), SR)
    flap_a = apply_fades(butter_filter(resample_pitch(swish1, +4.0), [320.0, 6500.0], "bandpass"), 0.01, 0.08)
    flap_b = apply_fades(butter_filter(resample_pitch(swish2, +5.5), [360.0, 6800.0], "bandpass"), 0.01, 0.08)
    flutter = apply_fades(butter_filter(resample_pitch(cloth2, +6.0), [420.0, 7200.0], "bandpass"), 0.01, 0.07)
    buf_fly = np.zeros((int(0.54 * SR), 2), dtype=np.float64)
    place_event(buf_fly, 0.005, flap_a[: int(0.18 * SR)] * 1.4 + flutter[: int(0.18 * SR)] * 0.45)
    place_event(buf_fly, 0.135, flap_b[: int(0.18 * SR), ::-1] * 0.82 + flutter[: int(0.18 * SR)] * 0.35)
    place_event(buf_fly, 0.265, flap_a[: int(0.18 * SR)] * 0.95 + flutter[: int(0.18 * SR), ::-1] * 0.25)
    buf_fly = convolve_reverb(buf_fly, ir_short, wet=0.22, dry=0.90)
    written.append(save_sfx_wav(buf_fly, "sfx_bird_fly.wav", target_peak_db=-4.0))

    # --- 5) sfx_bird_chirp.wav (Crisp real wild bird call from Freesound #474342) ---
    birds_raw = load_audio(os.path.join(voicenux_dir, "data", "ambience", "birds.ogg"), SR, mono=True)
    birds_clean = butter_filter(birds_raw, [1750.0, 8600.0], "bandpass", order=3)
    # 24.34s .. 24.92s is the highest-SNR (11.5x) crisp wild songbird call
    chirp_mono = apply_fades(birds_clean[int(24.34 * SR) : int(24.94 * SR)], 0.025, 0.14)
    buf_chirp = np.zeros((int(0.76 * SR), 2), dtype=np.float64)
    place_event(buf_chirp, 0.005, pan_mono_to_stereo(chirp_mono, pan=+0.08, haas_ms=3.0))
    buf_chirp = convolve_reverb(buf_chirp, ir_short, wet=0.30, dry=0.86)
    written.append(save_sfx_wav(buf_chirp, "sfx_bird_chirp.wav", target_peak_db=-3.8))

    # --- 6) sfx_shadow_dissolve.wav (Warm vermilion light dissolving ink shadow into steam mist) ---
    boil = load_audio(os.path.join(cc0_sfx_dir, "30-cc0-sfx-loops", "water_boiling.ogg"), SR)
    camp = load_audio(os.path.join(voicenux_dir, "data", "ambience", "campfire.ogg"), SR)
    air_mist = load_audio(os.path.join(cc0_sfx_dir, "100-cc0-sfx-2", "sfx100v2_air_01.ogg"), SR)
    n_dis = int(0.88 * SR)
    s_boil = butter_filter(boil[int(0.4 * SR) : int(0.4 * SR) + n_dis], [900.0, 6800.0], "bandpass", order=2)
    s_camp = butter_filter(camp[int(2.0 * SR) : int(2.0 * SR) + n_dis], [1400.0, 7600.0], "bandpass", order=2)
    s_air = butter_filter(air_mist[:n_dis], [450.0, 4200.0], "bandpass", order=2)
    t_dis = np.linspace(0.0, 1.0, n_dis)[:, None]
    env_sizzle = np.sin(math.pi * (t_dis ** 0.55)) * np.exp(-1.4 * t_dis)
    env_mist = np.sin(math.pi * (t_dis ** 0.8)) * 0.65
    buf_dis = (s_boil * 1.15 + s_camp * 0.48) * env_sizzle + s_air * 0.35 * env_mist
    buf_dis = convolve_reverb(apply_fades(buf_dis, 0.018, 0.24), ir_short, wet=0.34, dry=0.82)
    written.append(save_sfx_wav(buf_dis, "sfx_shadow_dissolve.wav", target_peak_db=-4.2))

    # --- 7) sfx_era_shift.wav (1-4 Dawn <-> Dusk ancient bronze bell / gong overtone in D Yu key) ---
    # `impactBell_heavy_000.ogg` measured f0 = 379.5 Hz -> shift -5.47 st to A3 (276->220Hz: -9.44 st -> 220.0 Hz A3!)
    # and -16.46 st to D3 (146.83 Hz), layered with `gong_02.ogg` (262.9 Hz -> shifted -2.07 st to C4/D3 bronze body)
    bell_h = load_audio(os.path.join(cc0_sfx_dir, "kenney_impactsounds", "Audio", "impactBell_heavy_000.ogg"), SR)
    gong2 = load_audio(os.path.join(cc0_sfx_dir, "100-CC0-SFX", "gong_02.ogg"), SR)
    semis_bell_to_a3 = 12.0 * math.log2(220.0 / 379.52)     # -9.45 st -> A3 (220.0 Hz)
    semis_bell_to_d3 = 12.0 * math.log2(146.83 / 379.52)    # -16.45 st -> D3 (146.83 Hz)
    semis_gong_to_d3 = 12.0 * math.log2(146.83 / 262.94)    # -10.08 st -> D3 deep bronze gong

    bronze_d3 = butter_filter(resample_pitch(bell_h, semis_bell_to_d3), [70.0, 2600.0], "bandpass")
    bronze_a3 = butter_filter(resample_pitch(bell_h, semis_bell_to_a3), [120.0, 3400.0], "bandpass")
    gong_low = butter_filter(resample_pitch(gong2, semis_gong_to_d3), [55.0, 1800.0], "bandpass")
    gz_d2 = pan_mono_to_stereo(guzheng.render_note(38, 2.5, velocity=0.75), -0.08)
    xiao_breath = pan_mono_to_stereo(xiao.render_note(62, 2.1, velocity=0.35, group_filter="sustain"), +0.10)

    buf_era = np.zeros((int(2.75 * SR), 2), dtype=np.float64)
    place_event(buf_era, 0.005, apply_fades(gong_low, 0.012, 0.85) * 0.75)
    place_event(buf_era, 0.008, apply_fades(bronze_d3, 0.008, 0.95) * 0.82)
    place_event(buf_era, 0.022, apply_fades(bronze_a3[:, ::-1], 0.015, 0.95) * 0.45)
    place_event(buf_era, 0.015, gz_d2 * 0.55)
    place_event(buf_era, 0.120, xiao_breath * 0.30)
    buf_era = convolve_reverb(buf_era, ir_valley, wet=0.58, dry=0.78)
    written.append(save_sfx_wav(buf_era, "sfx_era_shift.wav", target_peak_db=-3.5))

    # --- 8) sfx_seal_collect.wav (Crystalline jade qing / harmonic chime on Hidden Ink Seal pickup) ---
    # `bell_01.ogg` measured f0 = 1855.96 Hz -> shift -7.92 st to pure D6 (1174.66 Hz) & -12.92 st to A5 (880.0 Hz)
    bell1 = load_audio(os.path.join(cc0_sfx_dir, "100-CC0-SFX", "bell_01.ogg"), SR)
    jade_d6 = butter_filter(resample_pitch(bell1, 12.0 * math.log2(1174.66 / 1855.96)), [400.0, 7200.0], "bandpass")
    jade_a5 = butter_filter(resample_pitch(bell1, 12.0 * math.log2(880.00 / 1855.96)), [350.0, 6200.0], "bandpass")
    gz_d5_harm = pan_mono_to_stereo(guzheng.render_note(74, 1.5, velocity=0.75, harmonic_flageolet=True), -0.15)
    gz_d6_harm = pan_mono_to_stereo(guzheng.render_note(86, 1.4, velocity=0.65, harmonic_flageolet=True), +0.18)

    buf_seal = np.zeros((int(1.65 * SR), 2), dtype=np.float64)
    place_event(buf_seal, 0.004, apply_fades(jade_a5, 0.004, 0.55) * 0.42)
    place_event(buf_seal, 0.004, gz_d5_harm * 0.68)
    place_event(buf_seal, 0.095, apply_fades(jade_d6[:, ::-1], 0.004, 0.65) * 0.52)
    place_event(buf_seal, 0.095, gz_d6_harm * 0.62)
    buf_seal = convolve_reverb(buf_seal, ir_valley, wet=0.50, dry=0.82)
    written.append(save_sfx_wav(buf_seal, "sfx_seal_collect.wav", target_peak_db=-3.6))

    # --- 9) sfx_bridge_chime.wav (Single ethereal flageolet harmonic cue when shadow bridge connects) ---
    bell3 = load_audio(os.path.join(cc0_sfx_dir, "100-CC0-SFX", "bell_03.ogg"), SR)
    # `bell_03.ogg` measured f0 = 1827.39 Hz -> shift -12.65 st to warm A5 (880.0 Hz) soft overtone halo
    halo_a5 = butter_filter(resample_pitch(bell3, 12.0 * math.log2(880.00 / 1827.39)), [320.0, 4600.0], "bandpass")
    gz_harm_a4 = pan_mono_to_stereo(guzheng.render_note(69, 1.6, velocity=0.80, harmonic_flageolet=True), -0.06)
    xiao_a4 = pan_mono_to_stereo(xiao.render_note(69, 1.2, velocity=0.28, group_filter="sustain"), +0.08)

    buf_bridge = np.zeros((int(1.70 * SR), 2), dtype=np.float64)
    place_event(buf_bridge, 0.004, gz_harm_a4 * 0.85)
    place_event(buf_bridge, 0.012, apply_fades(halo_a5, 0.018, 0.75) * 0.22)
    place_event(buf_bridge, 0.030, xiao_a4 * 0.32)
    buf_bridge = convolve_reverb(buf_bridge, ir_valley, wet=0.54, dry=0.80)
    written.append(save_sfx_wav(buf_bridge, "sfx_bridge_chime.wav", target_peak_db=-3.8))

    return written


def verify_outputs(stem_paths: List[str], sfx_paths: List[str]) -> None:
    print("\n=== HARD VERIFICATION REPORT (`assets/ch1_2d/audio_cc0/`) ===")
    stem_durs: List[float] = []
    stem_buffers: List[np.ndarray] = []

    for p in stem_paths:
        data, sr = sf.read(p, dtype="float64", always_2d=True)
        dur = len(data) / sr
        pk_db = lin_to_db(float(np.max(np.abs(data))))
        rms_db = lin_to_db(float(np.sqrt(np.mean(data ** 2))))
        seam_jump = float(np.max(np.abs(data[0] - data[-1])))
        has_nan = bool(np.isnan(data).any() or np.isinf(data).any())
        print(
            f"  [STEM] {os.path.basename(p):28s} | sr={sr} ch={data.shape[1]} "
            f"| frames={len(data)} ({dur:.6f}s) | peak={pk_db:6.2f} dBFS | rms={rms_db:6.2f} dBFS "
            f"| seam_delta={seam_jump:.5f}"
        )
        assert sr == SR and data.shape[1] == 2, f"Invalid format on {p}"
        assert not has_nan, f"NaN/Inf detected in {p}"
        assert abs(dur - DURATION_SEC) < 0.005, f"Duration drift on {p}: {dur}s != {DURATION_SEC}s"
        assert pk_db <= -1.0, f"Peak too hot on {p}: {pk_db:.2f} dBFS"
        assert -34.0 <= rms_db <= -14.0, f"Abnormal RMS on {p}: {rms_db:.2f} dBFS"
        stem_durs.append(dur)
        stem_buffers.append(data)

    spread_ms = (max(stem_durs) - min(stem_durs)) * 1000.0
    min_len = min(len(b) for b in stem_buffers)
    combined = sum(b[:min_len] for b in stem_buffers)
    comb_pk_db = lin_to_db(float(np.max(np.abs(combined))))
    comb_rms_db = lin_to_db(float(np.sqrt(np.mean(combined ** 2))))
    print(
        f"  [SYNC] 4-stem duration spread = {spread_ms:.4f} ms (< 5.0 ms required) | "
        f"All-4-stems combined peak = {comb_pk_db:.2f} dBFS, combined RMS = {comb_rms_db:.2f} dBFS"
    )
    assert spread_ms < 5.0, f"Stem sync spread {spread_ms} ms >= 5 ms!"
    assert comb_pk_db <= -1.0, f"4-stem combined sum clips/exceeds -1 dBFS ({comb_pk_db:.2f} dBFS)!"

    for p in sfx_paths:
        data, sr = sf.read(p, dtype="float64", always_2d=True)
        dur = len(data) / sr
        pk_db = lin_to_db(float(np.max(np.abs(data))))
        rms_db = lin_to_db(float(np.sqrt(np.mean(data ** 2))))
        has_nan = bool(np.isnan(data).any() or np.isinf(data).any())
        print(
            f"  [SFX ] {os.path.basename(p):28s} | sr={sr} ch={data.shape[1]} "
            f"| dur={dur:5.3f}s | peak={pk_db:6.2f} dBFS | rms={rms_db:6.2f} dBFS"
        )
        assert sr == SR, f"SFX {p} sr={sr} != {SR}"
        assert not has_nan, f"NaN/Inf in {p}"
        assert -6.5 <= pk_db <= -3.0, f"SFX {p} peak {pk_db:.2f} dBFS outside [-6.5, -3.0] dBFS"
        assert rms_db > -40.0, f"SFX {p} too quiet ({rms_db:.2f} dBFS)"


def main() -> int:
    parser = argparse.ArgumentParser(description="Build Phase D CC0 synchronized stems & natural SFX.")
    parser.add_argument("--clean-temp", action="store_true", help="Remove all temporary CC0 repos in $TEMP after build.")
    args = parser.parse_args()

    temp_root = os.environ.get("TEMP") or tempfile.gettempdir()
    xsxb_dir, voicenux_dir, cc0_sfx_dir, _created = ensure_cc0_sources(temp_root)

    os.makedirs(OUT_DIR, exist_ok=True)
    print("[1/4] Building True-Stereo Mountain-Valley Convolution IR...")
    ir_valley = build_mountain_valley_ir(rt60=3.8, pre_delay_ms=24.0, seed=202604)

    print("[2/4] Rendering 4 strictly synchronized 64.000s vertical stems (.ogg, libvorbis -q:a 6)...")
    stems = [
        ("stem_01_wind_ambient.ogg", build_stem_01_wind_ambient(voicenux_dir, cc0_sfx_dir)),
        ("stem_02_guqin_base.ogg", build_stem_02_guqin_base(xsxb_dir, ir_valley)),
        ("stem_03_stream_birds.ogg", build_stem_03_stream_birds(voicenux_dir, cc0_sfx_dir, ir_valley)),
        ("stem_04_xiao_climax.ogg", build_stem_04_xiao_climax(xsxb_dir, ir_valley)),
    ]

    # Guarantee combined 4-stem peak headroom <= -1.8 dBFS before Vorbis encoding
    combined_raw = sum(buf for _, buf in stems)
    comb_pk = float(np.max(np.abs(combined_raw)))
    ceil_4stem = db_to_lin(-1.8)
    if comb_pk > ceil_4stem:
        scale = ceil_4stem / comb_pk
        stems = [(name, buf * scale) for name, buf in stems]

    stem_paths: List[str] = []
    for name, buf in stems:
        out_p = os.path.join(OUT_DIR, name)
        encode_ogg_vorbis(buf, out_p)
        imp_p = out_p + ".import"
        if os.path.exists(imp_p):
            with open(imp_p, "r", encoding="utf-8") as f:
                imp_txt = f.read()
            imp_txt = imp_txt.replace("loop=false", "loop=true").replace("bpm=0", "bpm=60").replace("beat_count=0", "beat_count=64")
            with open(imp_p, "w", encoding="utf-8") as f:
                f.write(imp_txt)
        stem_paths.append(out_p)

    print("[3/4] Rendering 12 real-sample interaction SFX (.wav, 48000 Hz)...")
    sfx_paths = build_all_sfx(xsxb_dir, voicenux_dir, cc0_sfx_dir, ir_valley)

    print("[4/4] Running hard verification on decoded .ogg stems and .wav SFX...")
    verify_outputs(stem_paths, sfx_paths)

    if args.clean_temp:
        for d in [xsxb_dir, voicenux_dir, cc0_sfx_dir]:
            if os.path.exists(d):
                print(f"[CLEAN] Removing temp cache: {d}")
                shutil.rmtree(d, ignore_errors=True)

    print("\nALL PHASE D CC0 AUDIO ASSETS BUILT & VERIFIED SUCCESSFULLY.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

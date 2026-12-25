#!/usr/bin/env python3
"""
Chapter 1 Audio Atmosphere Generator (`tools/generate_ch1_audio.py`)
Synthesizes warm, zero-click 44.1kHz 16-bit PCM WAV files into `res://assets/ch1_2d/sfx/`:
- `bgm_spring_guqin.wav` (36s seamless loop: ethereal pentatonic Guqin silk strings + gentle spring breeze)
- `sfx_guqin_chime.wav` (puzzle solved / shadow bridge connected Guqin harmonic泛音)
- `sfx_lantern_pickup.wav` (warm dual-note fifth/octave Guqin & chime chord on vermilion lantern pickup)
- `sfx_bird_chirp.wav` (crisp melodic spirit bird chirp)
- `sfx_ink_brush.wav` (wet wolf-hair calligraphy brush stroke across Xuan paper)
- `sfx_water_bridge.wav` (clear stream water swell + resonant reflection bridge emergence)
- `sfx_waterwheel_creak.wav` (6s seamless loop: gentle wooden waterwheel creak + stream trickle)
- `sfx_ink_step.wav` (delicate wet-ink ripple footstep)
"""
from __future__ import annotations

import math
import os
import wave

import numpy as np
from scipy import signal

SR = 44100
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SFX_DIR = os.path.join(PROJECT_ROOT, "assets", "ch1_2d", "sfx")


def save_wav(filename: str, audio: np.ndarray, peak: float = 0.72) -> None:
    os.makedirs(SFX_DIR, exist_ok=True)
    x = np.asarray(audio, dtype=np.float64)
    mx = np.max(np.abs(x))
    if mx > 1e-8:
        x = x * (peak / mx)
    pcm = np.clip(np.round(x * 32767.0), -32767, 32767).astype(np.int16)
    out_path = os.path.join(SFX_DIR, filename)
    with wave.open(out_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def guqin_note(freq: float, dur: float, harmonic_flute: bool = False, vibrato: float = 0.0025) -> np.ndarray:
    """Karplus-inspired silk-string Guqin tone with warm wood body resonance & subtle Yin-Nao vibrato."""
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float64) / SR
    # Gentle delayed finger vibrato (吟猱)
    vib_env = np.clip((t - 0.18) / 0.45, 0.0, 1.0) * np.exp(-t * 0.4)
    inst_f = freq * (1.0 + vibrato * vib_env * np.sin(2.0 * math.pi * 5.2 * t))
    phase = 2.0 * math.pi * np.cumsum(inst_f) / SR

    if harmonic_flute:
        # Guqin 泛音 (ethereal flageolet harmonic)
        attack = 1.0 - np.exp(-t / 0.008)
        sig = (
            0.74 * np.sin(phase) * np.exp(-t * 1.45)
            + 0.22 * np.sin(2.0 * phase + 0.3) * np.exp(-t * 2.3)
            + 0.06 * np.sin(3.0 * phase + 0.7) * np.exp(-t * 3.6)
        ) * attack
    else:
        # Guqin 散音/按音 (warm plucked silk string + wooden soundboard)
        attack = 1.0 - np.exp(-t / 0.011)
        pluck_transient = np.exp(-t / 0.018) * np.sin(phase * 3.5) * 0.12
        sig = (
            0.56 * np.sin(phase) * np.exp(-t * 0.92)
            + 0.28 * np.sin(2.0 * phase + 0.2) * np.exp(-t * 1.35)
            + 0.12 * np.sin(3.0 * phase + 0.5) * np.exp(-t * 1.95)
            + 0.06 * np.sin(4.0 * phase + 1.1) * np.exp(-t * 2.7)
            + 0.03 * np.sin(5.0 * phase) * np.exp(-t * 3.5)
            + pluck_transient
        ) * attack

    # Smooth cosine tail fade so zero click ever occurs
    fade_n = min(int(SR * 0.06), n // 4)
    if fade_n > 0:
        sig[-fade_n:] *= 0.5 * (1.0 + np.cos(np.linspace(0, math.pi, fade_n)))
    return sig


def build_bgm_spring_guqin() -> None:
    dur = 36.0
    n = int(SR * dur)
    buf = np.zeros(n, dtype=np.float64)

    # D Pentatonic (D3=146.83, E3=164.81, F#3=185.0, A3=220.0, B3=246.94, D4=293.66, E4=329.63, F#4=369.99, A4=440.0)
    # Sparse, meditative Guo Xi spring landscape melody with generous breathing silence
    score = [
        (0.4, 146.83, 5.2, False, 0.55),
        (2.6, 220.00, 4.4, False, 0.48),
        (5.1, 246.94, 3.8, False, 0.42),
        (7.2, 293.66, 5.0, True, 0.46),
        (10.8, 329.63, 4.0, True, 0.38),
        (13.2, 220.00, 5.2, False, 0.50),
        (16.4, 164.81, 4.6, False, 0.45),
        (19.0, 146.83, 5.8, False, 0.54),
        (22.6, 440.00, 4.2, True, 0.36),
        (25.0, 329.63, 4.0, True, 0.35),
        (27.5, 293.66, 4.8, False, 0.46),
        (30.6, 220.00, 4.8, False, 0.44),
        (33.2, 164.81, 4.6, False, 0.40),
    ]
    for start_s, freq, ndur, is_harm, amp in score:
        note = guqin_note(freq, ndur, harmonic_flute=is_harm) * amp
        i0 = int(start_s * SR)
        # Wrap circularly across 36.0s so tail reverberation loops 100% seamlessly!
        idx = (np.arange(len(note)) + i0) % n
        buf[idx] += note

    # Ultra-gentle seamless spring breeze & valley mist floor (periodic FFT bandpass noise)
    rng = np.random.default_rng(301)
    white = rng.standard_normal(n)
    freqs = np.abs(np.fft.rfftfreq(n, 1.0 / SR))
    spec = np.fft.rfft(white)
    # Soft warm breeze centered around 280Hz..720Hz, zero harsh highs, zero sub-rumble
    breeze_env = np.exp(-(((freqs - 380.0) / 260.0) ** 2)) + 0.35 * np.exp(-(((freqs - 780.0) / 340.0) ** 2))
    breeze = np.fft.irfft(spec * breeze_env, n=n)
    breeze = breeze / (np.max(np.abs(breeze)) + 1e-8)
    t = np.arange(n, dtype=np.float64) / SR
    breeze_swell = 0.042 * (0.65 + 0.35 * np.sin(2.0 * math.pi * t / 12.0))
    buf += breeze * breeze_swell

    save_wav("bgm_spring_guqin.wav", buf, peak=0.38)


def build_sfx_guqin_chime() -> None:
    dur = 2.1
    n = int(SR * dur)
    buf = np.zeros(n, dtype=np.float64)
    # Crisp ascending pentatonic harmonic arpeggio (A4 -> D5 -> E5 泛音)
    for delay, f, amp in [(0.0, 440.0, 0.55), (0.11, 587.33, 0.68), (0.24, 659.25, 0.52)]:
        nt = guqin_note(f, dur - delay, harmonic_flute=True, vibrato=0.001) * amp
        i0 = int(delay * SR)
        buf[i0 : i0 + len(nt)] += nt
    save_wav("sfx_guqin_chime.wav", buf, peak=0.58)


def build_sfx_lantern_pickup() -> None:
    dur = 2.6
    n = int(SR * dur)
    buf = np.zeros(n, dtype=np.float64)
    # Warm resonant D3 + A3 + F#4 + D5 glowing chord
    notes = [
        (0.00, 146.83, False, 0.55),
        (0.05, 220.00, False, 0.52),
        (0.14, 369.99, True, 0.48),
        (0.26, 587.33, True, 0.56),
    ]
    for d, f, harm, amp in notes:
        nt = guqin_note(f, dur - d, harmonic_flute=harm) * amp
        i0 = int(d * SR)
        buf[i0 : i0 + len(nt)] += nt
    save_wav("sfx_lantern_pickup.wav", buf, peak=0.64)


def build_sfx_bird_chirp() -> None:
    dur = 0.62
    n = int(SR * dur)
    buf = np.zeros(n, dtype=np.float64)

    # Two lively Song-bird syllables (chirp-wee!)
    syllables = [
        (0.02, 0.16, 2150.0, 3150.0, 0.72),
        (0.23, 0.28, 2450.0, 3580.0, 0.90),
    ]
    for s0, sdur, f_start, f_end, amp in syllables:
        sn = int(sdur * SR)
        st = np.linspace(0.0, 1.0, sn)
        # Curved pitch contour + light syrinx trill
        f_curve = f_start + (f_end - f_start) * np.sin(st * math.pi * 0.78) + 95.0 * np.sin(2 * math.pi * 24.0 * st * sdur)
        ph = 2.0 * math.pi * np.cumsum(f_curve) / SR
        env = np.sin(st * math.pi) ** 1.4
        tone = (0.82 * np.sin(ph) + 0.18 * np.sin(2.0 * ph)) * env * amp
        i0 = int(s0 * SR)
        buf[i0 : i0 + sn] += tone

    save_wav("sfx_bird_chirp.wav", buf, peak=0.52)


def build_sfx_ink_brush() -> None:
    dur = 1.35
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(404)

    # Three swift wolf-hair brush sweeps on raw Xuan paper + gentle wet-ink chime
    noise = rng.standard_normal(n)
    sos = signal.butter(3, [420.0, 2600.0], btype="bandpass", fs=SR, output="sos")
    paper_friction = signal.sosfilt(sos, noise)

    sweep_env = (
        0.75 * np.exp(-(((t - 0.18) / 0.11) ** 2))
        + 0.95 * np.exp(-(((t - 0.52) / 0.15) ** 2))
        + 0.85 * np.exp(-(((t - 0.92) / 0.18) ** 2))
    )
    sig = paper_friction * sweep_env * 0.45
    # Add warm subtle Guqin harmonic shimmer as ink condenses into solid pine branches
    chime = guqin_note(587.33, 0.85, harmonic_flute=True) * 0.32
    i0 = int(0.45 * SR)
    sig[i0 : i0 + len(chime)] += chime
    save_wav("sfx_ink_brush.wav", sig, peak=0.55)


def build_sfx_water_bridge() -> None:
    dur = 2.4
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(505)

    # Rising filtered water ripple wash + warm pentatonic reflection resonance
    sos = signal.butter(2, [240.0, 1250.0], btype="bandpass", fs=SR, output="sos")
    water_swirl = signal.sosfilt(sos, rng.standard_normal(n))
    water_env = np.sin(np.clip(t / dur, 0.0, 1.0) * math.pi) ** 1.3 * (0.7 + 0.3 * np.sin(2 * math.pi * 4.5 * t))
    sig = water_swirl * water_env * 0.22

    for d, f, amp in [(0.08, 196.0, 0.48), (0.28, 293.66, 0.52), (0.52, 440.0, 0.56), (0.78, 587.33, 0.48)]:
        nt = guqin_note(f, dur - d, harmonic_flute=True) * amp
        i0 = int(d * SR)
        sig[i0 : i0 + len(nt)] += nt
    save_wav("sfx_water_bridge.wav", sig, peak=0.58)


def build_sfx_waterwheel_creak() -> None:
    """Seamless 6.0s loop of soft spring stream flow + rhythmic warm wooden axle creak."""
    dur = 6.0
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(606)

    # Seamless periodic stream water murmur via FFT bandpass
    white = rng.standard_normal(n)
    freqs = np.abs(np.fft.rfftfreq(n, 1.0 / SR))
    spec = np.fft.rfft(white)
    stream_filter = np.exp(-(((freqs - 520.0) / 340.0) ** 2)) + 0.45 * np.exp(-(((freqs - 1350.0) / 550.0) ** 2))
    stream = np.fft.irfft(spec * stream_filter, n=n)
    stream = stream / (np.max(np.abs(stream)) + 1e-8)
    paddle_rhythm = 0.72 + 0.28 * np.sin(2.0 * math.pi * 2.0 * t / dur * 3.0)  # 1 Hz gentle paddle dip
    sig = stream * paddle_rhythm * 0.24

    # Two gentle low-pitched wooden axle creaks per 6s loop (around t=1.4s and t=4.4s)
    for c_t, base_f in [(1.4, 168.0), (4.4, 152.0)]:
        env = np.exp(-(((t - c_t) / 0.16) ** 2))
        creak_f = base_f + 22.0 * np.sin(2 * math.pi * 3.0 * (t - c_t))
        ph = 2.0 * math.pi * np.cumsum(creak_f) / SR
        creak = (0.65 * np.sin(ph) + 0.35 * np.sin(2.0 * ph + 0.4)) * env * 0.16
        sig += creak

    save_wav("sfx_waterwheel_creak.wav", sig, peak=0.34)


def build_sfx_ink_step() -> None:
    dur = 0.28
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(707)

    # Soft muted wet-ink droplet & silk-paper contact thud
    thud = np.sin(2.0 * math.pi * (145.0 * np.exp(-t * 9.0)) * t) * np.exp(-t / 0.045) * 0.55
    drop = np.sin(2.0 * math.pi * (620.0 + 180.0 * t / dur) * t) * np.exp(-t / 0.055) * (1.0 - np.exp(-t / 0.006)) * 0.26
    sos = signal.butter(2, [350.0, 1400.0], btype="bandpass", fs=SR, output="sos")
    brush = signal.sosfilt(sos, rng.standard_normal(n)) * np.exp(-t / 0.04) * 0.15
    sig = thud + drop + brush

    fade_n = int(SR * 0.04)
    sig[-fade_n:] *= 0.5 * (1.0 + np.cos(np.linspace(0, math.pi, fade_n)))
    save_wav("sfx_ink_step.wav", sig, peak=0.45)


def main() -> None:
    print("Generating Chapter 1 44.1kHz PCM WAV audio suite...")
    build_bgm_spring_guqin()
    build_sfx_guqin_chime()
    build_sfx_lantern_pickup()
    build_sfx_bird_chirp()
    build_sfx_ink_brush()
    build_sfx_water_bridge()
    build_sfx_waterwheel_creak()
    build_sfx_ink_step()
    print(f"DONE! 8 WAV files written to {SFX_DIR}")


if __name__ == "__main__":
    main()

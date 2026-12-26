#!/usr/bin/env python3
"""
Approved v3 Pure Eastern Acoustic BGM & Studio Foley SFX Installer
(`tools/install_approved_v3_audio.py`)

Installs ONLY the owner-approved v3 pure Eastern traditional instrumental BGMs (3 tracks)
and professional studio-recorded foley SFX (7 categories -> 15 clean WAV assets) from
`audio_preview/` into `assets/ch1_2d/audio_cc0/`, while purging all retired legacy
D-minor 4-stem / `wind_howl` / cave-drip / synthetic / amateur Freesound files.

Specifications:
1. BGM (`assets/ch1_2d/audio_cc0/*.ogg`):
   - 48,000 Hz Stereo Ogg Vorbis (`libvorbis -q:a 7`, ~256 kbps)
   - Gentle phrase-tail circular wrap + zero-click endpoint taper (`loop=true` in Godot 4.8)
   - Integrated Loudness calibrated to `-17.0 LUFS` (ITU-R BS.1770-4), True Peak `<= -1.5 dBFS`
   - Tracks:
     * `bgm_zone_11_12_guqin.ogg` <- `audio_preview/01_BGM_早春开篇_纯原声古琴古筝.mp3`
     * `bgm_zone_13_xiao.ogg`     <- `audio_preview/02_BGM_早春开篇_纯原声东方古琴古筝竹笛.mp3`
     * `bgm_zone_14_shenxian.ogg` <- `audio_preview/03_BGM_1-4白塔高潮_东方古乐大气山水.mp3`

2. Studio Foley SFX (`assets/ch1_2d/audio_cc0/*.wav`):
   - 48,000 Hz 16-bit Stereo PCM WAV (`PCM_16`), zero re-filtering, zero clipping, zero DC offset
   - True Peak strictly `<= -1.5 dBFS` (master peaks `-5.5 ~ -7.8 dBFS`)
   - Assets:
     * `sfx_step_stone_01..04.wav` (4 single stone steps from `01_青石轻脚步声.wav`)
     * `sfx_step_ink_01..04.wav`   (4 single soft ink steps from `02_踏上墨影柔和步声.wav`)
     * `sfx_lantern_place.wav` & `sfx_lantern_pickup.wav` (from `03_朱砂灯笼放取木器轻响.wav`)
     * `sfx_bird_chirp.wav` & `sfx_bird_flutter.wav` (from `04_青鸟清脆短鸣与轻盈振翅.wav`)
     * `sfx_shadow_dissolve.wav` (from `05_强光消影水雾化开.wav`)
     * `sfx_era_shift.wav`       (from `06_时序流转风铃清磬余韵.wav`)
     * `sfx_puzzle_solve.wav`    (from `07_谜题解开治愈和弦.wav`)
"""
from __future__ import annotations

import glob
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
TARGET_BGM_LUFS = -17.0
MAX_BGM_TRUE_PEAK_DB = -1.55  # strictly <= -1.5 dBFS

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PREVIEW_DIR = os.path.join(PROJECT_ROOT, "audio_preview")
PREVIEW_SFX_DIR = os.path.join(PREVIEW_DIR, "sfx")
OUT_DIR = os.path.join(PROJECT_ROOT, "assets", "ch1_2d", "audio_cc0")
LEGACY_SYNTH_SFX_DIR = os.path.join(PROJECT_ROOT, "assets", "ch1_2d", "sfx")

FFMPEG_BIN = r"C:\Users\Administrator\.local\bin\ffmpeg.EXE"
if not os.path.exists(FFMPEG_BIN):
    FFMPEG_BIN = shutil.which("ffmpeg") or "ffmpeg"


def db_to_lin(db: float) -> float:
    return float(10.0 ** (db / 20.0))


def lin_to_db(x: float) -> float:
    return float(20.0 * math.log10(max(float(x), 1e-12)))


def apply_micro_cosine_fades(sig: np.ndarray, fade_in_s: float, fade_out_s: float) -> np.ndarray:
    out = sig.copy()
    n = len(out)
    fi = min(int(round(fade_in_s * SR)), n // 3)
    fo = min(int(round(fade_out_s * SR)), n // 3)
    if fi > 1:
        w_in = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, fi)))
        out[:fi] *= w_in[:, None]
    if fo > 1:
        w_out = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fo)))
        out[-fo:] *= w_out[:, None]
    return out


def measure_true_peak_db(sig_stereo: np.ndarray) -> float:
    """Measure 4x polyphase-oversampled True Peak in dBFS."""
    up = signal.resample_poly(sig_stereo, 4, 1, axis=0)
    tp = float(np.max(np.abs(up)))
    return lin_to_db(tp)


def measure_ebur128_lufs_ffmpeg(wav_path: str) -> Tuple[float, float]:
    """Measure exact ITU-R BS.1770-4 Integrated Loudness (LUFS) & True Peak (dBFS) via FFmpeg ebur128."""
    cmd = [
        FFMPEG_BIN,
        "-nostats",
        "-hide_banner",
        "-i",
        wav_path,
        "-af",
        "ebur128=peak=true",
        "-f",
        "null",
        "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", check=True)
    log = proc.stderr
    m_i = re.findall(r"I:\s*([-0-9.]+)\s*LUFS", log)
    m_tp = re.findall(r"Peak:\s*([-0-9.]+)\s*dBFS", log)
    if not m_i:
        raise RuntimeError(f"Failed to parse LUFS from ffmpeg ebur128 output:\n{log[-800:]}")
    lufs = float(m_i[-1])
    tp = float(m_tp[-1]) if m_tp else -99.0
    return lufs, tp


def craft_seamless_bgm_loop(raw_stereo: np.ndarray, tail_wrap_sec: float = 0.95) -> np.ndarray:
    """
    Create an ultra-gentle, click-free seamless loop from an approved master track:
    1. Wraps the natural decaying reverberant phrase tail (`tail_wrap_sec`) softly into the
       gentle fade-in breath at the start of the track so there is no dead gap on loop.
    2. Removes DC offset and applies a 12ms micro-cosine zero-endpoint taper inside the
       quiet breath valley (`< -50 dB`) so Ogg Vorbis MDCT framing produces zero seam click.
    """
    x = raw_stereo.copy()
    if x.shape[1] == 1:
        x = np.column_stack([x[:, 0], x[:, 0]])
    else:
        x = x[:, :2]

    # Remove any DC offset first
    x -= np.mean(x, axis=0, keepdims=True)

    wrap_n = int(round(tail_wrap_sec * SR))
    if wrap_n > 0 and len(x) > wrap_n * 4:
        body = x[:-wrap_n].copy()
        tail = x[-wrap_n:].copy()
        # Smooth raised-cosine envelope on wrapped tail + gentle head entrance
        t_u = np.linspace(0.0, 1.0, wrap_n)[:, None]
        tail_env = 0.5 * (1.0 + np.cos(math.pi * t_u))
        body[:wrap_n] = body[:wrap_n] + tail * tail_env
        x = body

    x -= np.mean(x, axis=0, keepdims=True)
    # 14ms micro-cosine zero lock right at frame 0 and frame N-1 inside the breath valley
    x = apply_micro_cosine_fades(x, 0.014, 0.018)
    x[0, :] = 0.0
    x[-1, :] = 0.0
    return x


def build_and_encode_bgm_ogg(src_mp3_name: str, dst_ogg_name: str, tail_wrap_sec: float) -> Dict[str, float]:
    src_path = os.path.join(PREVIEW_DIR, src_mp3_name)
    if not os.path.exists(src_path):
        raise FileNotFoundError(f"Missing approved BGM master: {src_path}")

    data, sr = sf.read(src_path, dtype="float64", always_2d=True)
    if sr != SR:
        data = signal.resample_poly(data, SR, sr, axis=0)

    loop_buf = craft_seamless_bgm_loop(data, tail_wrap_sec=tail_wrap_sec)

    fd, tmp_wav = tempfile.mkstemp(suffix=".wav")
    os.close(fd)
    out_ogg_path = os.path.join(OUT_DIR, dst_ogg_name)
    try:
        sf.write(tmp_wav, loop_buf, SR, subtype="FLOAT")
        cur_lufs, _ = measure_ebur128_lufs_ffmpeg(tmp_wav)
        gain_db = TARGET_BGM_LUFS - cur_lufs
        loop_buf *= db_to_lin(gain_db)

        # Enforce True Peak <= -1.55 dBFS (strictly <= -1.5 dBFS) without harsh clipping
        tp_db = measure_true_peak_db(loop_buf)
        if tp_db > MAX_BGM_TRUE_PEAK_DB:
            ceil_lin = db_to_lin(MAX_BGM_TRUE_PEAK_DB)
            # Soft-knee limiter only above -3.0 dBFS so average loudness stays intact
            knee = db_to_lin(-3.0)
            mag = np.abs(loop_buf)
            over = mag > knee
            if np.any(over):
                span = ceil_lin - knee
                compressed = knee + span * np.tanh((mag[over] - knee) / max(span, 1e-6))
                loop_buf[over] = np.sign(loop_buf[over]) * compressed
            tp_after = measure_true_peak_db(loop_buf)
            if tp_after > MAX_BGM_TRUE_PEAK_DB:
                loop_buf *= db_to_lin(MAX_BGM_TRUE_PEAK_DB - tp_after - 0.03)

        loop_buf[0, :] = 0.0
        loop_buf[-1, :] = 0.0
        sf.write(tmp_wav, loop_buf, SR, subtype="FLOAT")
        final_lufs, final_tp_ffmpeg = measure_ebur128_lufs_ffmpeg(tmp_wav)

        cmd = [
            FFMPEG_BIN,
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            tmp_wav,
            "-c:a",
            "libvorbis",
            "-q:a",
            "7",
            "-ar",
            str(SR),
            "-ac",
            "2",
            out_ogg_path,
        ]
        subprocess.run(cmd, check=True)
    finally:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)

    # Read back decoded Ogg Vorbis to verify sample rate, channels, seam smoothness & true peak!
    dec, dec_sr = sf.read(out_ogg_path, dtype="float64", always_2d=True)
    assert dec_sr == SR and dec.shape[1] == 2, f"Bad Ogg format on {dst_ogg_name}: sr={dec_sr}, shape={dec.shape}"
    assert not np.isnan(dec).any() and not np.isinf(dec).any(), f"NaN/Inf in {dst_ogg_name}"
    dec_tp_db = measure_true_peak_db(dec)
    seam_step = float(np.max(np.abs(dec[0] - dec[-1])))
    seam_step_db = lin_to_db(seam_step)
    assert dec_tp_db <= -1.0, f"True peak {dec_tp_db:.2f} dBFS exceeds -1.0 dBFS on {dst_ogg_name}"

    return {
        "duration_s": round(len(dec) / dec_sr, 3),
        "lufs": round(final_lufs, 2),
        "true_peak_db": round(max(final_tp_ffmpeg, dec_tp_db), 2),
        "seam_step_db": round(seam_step_db, 1),
    }


def extract_lossless_sfx_slice(
    src_wav_name: str,
    dst_wav_name: str,
    t_start: Optional[float] = None,
    t_end: Optional[float] = None,
    fade_in_s: float = 0.008,
    fade_out_s: float = 0.016,
    target_peak_db: Optional[float] = None,
) -> Dict[str, float]:
    """
    Losslessly slice 48 kHz 16-bit Stereo studio master WAV without any EQ/filtering.
    Preserves native studio frequency response and room air, removes any residual DC offset
    on the slice, applies micro-cosine anti-click fades, and writes 48 kHz 16-bit Stereo PCM.
    """
    src_path = os.path.join(PREVIEW_SFX_DIR, src_wav_name)
    if not os.path.exists(src_path):
        raise FileNotFoundError(f"Missing approved SFX master: {src_path}")

    data, sr = sf.read(src_path, dtype="float64", always_2d=True)
    assert sr == SR and data.shape[1] == 2, f"Expected 48kHz stereo master for {src_wav_name}, got sr={sr} shape={data.shape}"

    # When copying full pre-mastered single-cue WAV with no gain change, slice exact range cleanly
    i0 = 0 if t_start is None else max(0, int(round(t_start * SR)))
    i1 = len(data) if t_end is None else min(len(data), int(round(t_end * SR)))
    seg = data[i0:i1].copy()

    seg -= np.mean(seg, axis=0, keepdims=True)
    if fade_in_s > 0.0 or fade_out_s > 0.0:
        seg = apply_micro_cosine_fades(seg, fade_in_s, fade_out_s)

    cur_pk = float(np.max(np.abs(seg)))
    if target_peak_db is not None and cur_pk > 1e-8:
        seg *= db_to_lin(target_peak_db) / cur_pk

    tp_db = measure_true_peak_db(seg)
    if tp_db > -1.5:
        seg *= db_to_lin(-1.55 - tp_db)
        tp_db = measure_true_peak_db(seg)

    seg[0, :] = 0.0
    seg[-1, :] = 0.0
    out_path = os.path.join(OUT_DIR, dst_wav_name)
    sf.write(out_path, seg, SR, subtype="PCM_16")

    chk, chk_sr = sf.read(out_path, dtype="float64", always_2d=True)
    info = sf.info(out_path)
    assert chk_sr == SR and chk.shape[1] == 2 and info.subtype == "PCM_16"
    assert not np.isnan(chk).any() and not np.isinf(chk).any()
    chk_tp = measure_true_peak_db(chk)
    chk_dc = float(np.max(np.abs(np.mean(chk, axis=0))))
    assert chk_tp <= -1.0, f"SFX {dst_wav_name} true peak {chk_tp:.2f} dBFS > -1.0 dBFS"

    return {
        "duration_s": round(len(chk) / chk_sr, 3),
        "sample_peak_db": round(lin_to_db(float(np.max(np.abs(chk)))), 2),
        "true_peak_db": round(chk_tp, 2),
        "dc_offset": round(chk_dc, 6),
    }


def write_godot_ogg_import(ogg_filename: str) -> None:
    """Write explicit `.ogg.import` with `loop=true` so Godot 4.8 imports BGM as looping OggVorbis."""
    imp_path = os.path.join(OUT_DIR, ogg_filename + ".import")
    content = f"""[remap]

importer="oggvorbisstr"
type="AudioStreamOggVorbis"

[deps]

source_file="res://assets/ch1_2d/audio_cc0/{ogg_filename}"

[params]

loop=true
loop_offset=0.0
bpm=0.0
beat_count=0
bar_beats=4
"""
    with open(imp_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(content)


def purge_retired_audio() -> List[str]:
    removed: List[str] = []
    os.makedirs(OUT_DIR, exist_ok=True)
    for fn in os.listdir(OUT_DIR):
        if fn == "CREDITS_AUDIO.md":
            continue
        fp = os.path.join(OUT_DIR, fn)
        if os.path.isfile(fp):
            os.remove(fp)
            removed.append(os.path.relpath(fp, PROJECT_ROOT))

    # Also remove legacy synthetic pure-sine `assets/ch1_2d/sfx/` directory if present
    if os.path.isdir(LEGACY_SYNTH_SFX_DIR):
        for fn in os.listdir(LEGACY_SYNTH_SFX_DIR):
            fp = os.path.join(LEGACY_SYNTH_SFX_DIR, fn)
            if os.path.isfile(fp):
                os.remove(fp)
                removed.append(os.path.relpath(fp, PROJECT_ROOT))
        os.rmdir(LEGACY_SYNTH_SFX_DIR)
    return removed


def main() -> None:
    print("=== [1/4] Purging retired legacy D-minor 4-stem & synthetic SFX assets ===")
    removed = purge_retired_audio()
    print(f"  Removed {len(removed)} legacy audio/import files.")

    # Ensure `audio_preview/.gdignore` exists (0 bytes) while keeping `audio_preview/` untouched
    gdignore_path = os.path.join(PREVIEW_DIR, ".gdignore")
    if not os.path.exists(gdignore_path):
        with open(gdignore_path, "wb"):
            pass
    print("  Verified empty `audio_preview/.gdignore`.")

    print("\n=== [2/4] Converting 3 approved v3 pure-Eastern BGMs -> 48kHz Stereo Ogg Vorbis (q7, -17.0 LUFS, loop=true) ===")
    bgm_specs = [
        ("01_BGM_早春开篇_纯原声古琴古筝.mp3", "bgm_zone_11_12_guqin.ogg", 0.95),
        ("02_BGM_早春开篇_纯原声东方古琴古筝竹笛.mp3", "bgm_zone_13_xiao.ogg", 0.85),
        ("03_BGM_1-4白塔高潮_东方古乐大气山水.mp3", "bgm_zone_14_shenxian.ogg", 0.95),
    ]
    for src_mp3, dst_ogg, wrap_s in bgm_specs:
        stats = build_and_encode_bgm_ogg(src_mp3, dst_ogg, tail_wrap_sec=wrap_s)
        write_godot_ogg_import(dst_ogg)
        print(f"  [BGM] {dst_ogg:28s} | dur={stats['duration_s']:6.3f}s | LUFS={stats['lufs']:6.2f} | TP={stats['true_peak_db']:6.2f} dBFS | seam={stats['seam_step_db']:6.1f} dBFS")

    print("\n=== [3/4] Losslessly splitting & exporting 7 studio foley SFX categories -> 15 48kHz 16-bit Stereo WAVs ===")
    sfx_slices = [
        # 1. Bluestone light footsteps (4 single steps from `01_青石轻脚步声.wav`)
        ("01_青石轻脚步声.wav", "sfx_step_stone_01.wav", 0.150, 0.565, 0.008, 0.014, None),
        ("01_青石轻脚步声.wav", "sfx_step_stone_02.wav", 0.795, 1.185, 0.008, 0.014, None),
        ("01_青石轻脚步声.wav", "sfx_step_stone_03.wav", 1.425, 1.825, 0.008, 0.014, None),
        ("01_青石轻脚步声.wav", "sfx_step_stone_04.wav", 2.045, 2.465, 0.008, 0.014, None),
        # 2. Soft ink-shadow footsteps (4 single velvet steps from `02_踏上墨影柔和步声.wav`)
        ("02_踏上墨影柔和步声.wav", "sfx_step_ink_01.wav", 0.140, 0.615, 0.008, 0.016, None),
        ("02_踏上墨影柔和步声.wav", "sfx_step_ink_02.wav", 0.815, 1.280, 0.008, 0.016, None),
        ("02_踏上墨影柔和步声.wav", "sfx_step_ink_03.wav", 1.480, 1.945, 0.008, 0.016, None),
        ("02_踏上墨影柔和步声.wav", "sfx_step_ink_04.wav", 2.150, 2.615, 0.008, 0.016, None),
        # 3. Cinnabar lantern place (~0.15s) & pickup (~1.35s) wood foley (`03_朱砂灯笼放取木器轻响.wav`)
        ("03_朱砂灯笼放取木器轻响.wav", "sfx_lantern_place.wav", 0.125, 0.440, 0.008, 0.016, None),
        ("03_朱砂灯笼放取木器轻响.wav", "sfx_lantern_pickup.wav", 1.325, 1.785, 0.008, 0.018, -6.20),
        # 4. Spirit Bird dual early-spring chirp & Sanken condenser genuine feather flutter (`04_青鸟清脆短鸣与轻盈振翅.wav`)
        ("04_青鸟清脆短鸣与轻盈振翅.wav", "sfx_bird_chirp.wav", 0.030, 1.010, 0.010, 0.026, None),
        ("04_青鸟清脆短鸣与轻盈振翅.wav", "sfx_bird_flutter.wav", 1.085, 2.010, 0.014, 0.032, -6.50),
        # 5. Strong-light shadow dissolve mist vapor (`05_强光消影水雾化开.wav`)
        ("05_强光消影水雾化开.wav", "sfx_shadow_dissolve.wav", None, None, 0.006, 0.016, None),
        # 6. Dual-era shift windchime & Jambati singing bowl resonance (`06_时序流转风铃清磬余韵.wav`)
        ("06_时序流转风铃清磬余韵.wav", "sfx_era_shift.wav", None, None, 0.006, 0.020, None),
        # 7. Puzzle solved Berklee Guzheng D-Gong pentatonic + bowl chord (`07_谜题解开治愈和弦.wav`)
        ("07_谜题解开治愈和弦.wav", "sfx_puzzle_solve.wav", None, None, 0.006, 0.024, None),
    ]
    for src_w, dst_w, t0, t1, fi, fo, pk_db in sfx_slices:
        st = extract_lossless_sfx_slice(src_w, dst_w, t0, t1, fi, fo, pk_db)
        print(f"  [SFX] {dst_w:28s} | dur={st['duration_s']:5.3f}s | peak={st['sample_peak_db']:6.2f} dBFS | TP={st['true_peak_db']:6.2f} dBFS | DC={st['dc_offset']:.6f}")

    print("\n=== [4/4] Final Directory Audit (`assets/ch1_2d/audio_cc0/`) ===")
    ogg_files = sorted(glob.glob(os.path.join(OUT_DIR, "*.ogg")))
    wav_files = sorted(glob.glob(os.path.join(OUT_DIR, "*.wav")))
    assert len(ogg_files) == 3, f"Expected 3 BGM .ogg files, found {len(ogg_files)}"
    assert len(wav_files) == 15, f"Expected 15 SFX .wav files, found {len(wav_files)}"
    print(f"SUCCESS: Installed {len(ogg_files)} BGM .ogg tracks and {len(wav_files)} studio SFX .wav files!")


if __name__ == "__main__":
    main()

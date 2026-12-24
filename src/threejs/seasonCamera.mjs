// Unified Four-Season Three.js Camera Evolution Controller (`src/threejs/seasonCamera.mjs`)
//
// Supports seamless `1.2s` one-take C2 interpolation inside the SAME Three.js scene across:
//  - `autumn_iso`: Default Milestone 1 view — ~32° oblique isometric scattered-perspective (`秋 · 45° 等距斜俯`),
//                  with restrained damped drag micro-orbit (`±14°` yaw, `±4.5°` pitch, zero dizziness / zero clipping)
//                  and horizontal-FOV preservation so mobile portrait (`390x844`) frames the full East-to-West river crossing!
//  - `summer_25d`: Narrow-FOV (`21°`) multi-plane horizontal scroll parallax reference (`夏 · 2.5D 横卷`)
//  - `winter_fpv_preview`: Smooth one-take dolly into the traveler's hood eye position (`冬 · 第一人称预览`),
//                  demonstrating unified Three.js 3D first-person elevation with automatic self-hood fade (`零穿帮`)!
//  - `spring_2d`: Ultra-telephoto zero-parallax flat painting plane preset ready for Milestone 3 (`春 · 2D 观画`).

import * as THREE from 'three';
import { clamp, smoothstep } from '../logic/ik2d.mjs';

export const SEASON_CAMERA_MODES = Object.freeze({
  SPRING_2D: 'spring_2d',
  SUMMER_25D: 'summer_25d',
  AUTUMN_ISO: 'autumn_iso',
  WINTER_FPV: 'winter_fpv_preview',
});

const TRANSITION_DURATION_SEC = 1.20;

// C2-continuous quintic ease-in-out (`6t^5 - 15t^4 + 10t^3`) for cinematic 1.2s one-take camera glides
function quinticEaseInOut(t) {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

export class UnifiedSeasonCameraController {
  constructor(aspect = 16 / 9) {
    this.aspect = Math.max(0.35, aspect);
    this.camera = new THREE.PerspectiveCamera(32, this.aspect, 0.14, 160);

    this.mode = SEASON_CAMERA_MODES.AUTUMN_ISO;
    this.fromSnapshot = null;
    this.transitionElapsed = TRANSITION_DURATION_SEC;
    this.transitionDuration = TRANSITION_DURATION_SEC;
    this.isTransitioning = false;

    // Restrained damped user orbit / look-around offsets (radians)
    this.targetOrbitYaw = 0;
    this.targetOrbitPitch = 0;
    this.currentOrbitYaw = 0;
    this.currentOrbitPitch = 0;

    // Smoothly tracked traveler focus point
    this.trackedX = 6.5;
    this.trackedY = 1.1;
    this.initialized = false;

    this.currentPos = new THREE.Vector3(2.2, 10.6, 15.8);
    this.currentLookAt = new THREE.Vector3(0.1, 1.0, 0.0);
    this.currentFov = 32;
    this.fpvSelfFade = 1.0; // 1.0 = full traveler visible, 0.0 = camera inside traveler eye (zero hood clipping!)
  }

  setAspect(width, height) {
    this.aspect = Math.max(0.35, width / Math.max(1, height));
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Switch camera dimension mode with a smooth `1.2s` one-take glide (or instant snap if `immediate = true`).
   */
  setMode(nextMode, { immediate = false } = {}) {
    if (!Object.values(SEASON_CAMERA_MODES).includes(nextMode)) {
      return this.mode;
    }
    if (nextMode === this.mode && !immediate) {
      return this.mode;
    }

    // Reset orbit offsets gently when switching season camera paradigm
    this.targetOrbitYaw = 0;
    this.targetOrbitPitch = 0;

    if (immediate || !this.initialized) {
      this.mode = nextMode;
      this.isTransitioning = false;
      this.transitionElapsed = this.transitionDuration;
      this.fromSnapshot = null;
      this.currentOrbitYaw = 0;
      this.currentOrbitPitch = 0;
      return this.mode;
    }

    this.fromSnapshot = {
      pos: this.currentPos.clone(),
      lookAt: this.currentLookAt.clone(),
      fov: this.currentFov,
      fromMode: this.mode,
    };
    this.mode = nextMode;
    this.transitionElapsed = 0;
    this.isTransitioning = true;
    return this.mode;
  }

  /**
   * Apply damped drag rotation (`微幅阻尼旋镜赏画` in `autumn_iso`, gentle head-look in `winter_fpv_preview`).
   */
  addDragDelta(deltaNormX, deltaNormY) {
    if (this.mode === SEASON_CAMERA_MODES.AUTUMN_ISO) {
      // Strictly restrained ±14 deg yaw & -4..+5 deg pitch so composition never breaks or causes vertigo
      this.targetOrbitYaw = clamp(this.targetOrbitYaw - deltaNormX * 0.52, -0.245, 0.245);
      this.targetOrbitPitch = clamp(this.targetOrbitPitch + deltaNormY * 0.24, -0.075, 0.090);
    } else if (this.mode === SEASON_CAMERA_MODES.WINTER_FPV) {
      this.targetOrbitYaw = clamp(this.targetOrbitYaw - deltaNormX * 1.15, -0.62, 0.62);
      this.targetOrbitPitch = clamp(this.targetOrbitPitch - deltaNormY * 0.65, -0.28, 0.30);
    } else if (this.mode === SEASON_CAMERA_MODES.SUMMER_25D) {
      this.targetOrbitYaw = clamp(this.targetOrbitYaw - deltaNormX * 0.16, -0.06, 0.06);
    }
  }

  resetOrbit() {
    this.targetOrbitYaw = 0;
    this.targetOrbitPitch = 0;
  }

  /**
   * Compute ideal target `{ pos, lookAt, fov }` for a given season camera preset & live scene state.
   */
  _computePresetPose(mode, sceneFocus, timeSec) {
    const {
      travelerPos = { x: 8.0, y: 1.5, z: 0 },
      travelerFacing = -1, // -1 = Westward across river, +1 = Eastward
      lanternHungOnPole = false,
      bridgeConnected = false,
    } = sceneFocus;

    // Portrait / narrow-aspect distance multiplier so full East-to-West river panorama stays framed on 390x844 phones!
    const refAspect = 1.62;
    const portraitScale = this.aspect < refAspect ? clamp(refAspect / Math.max(0.43, this.aspect), 1.0, 2.75) : 1.0;

    if (mode === SEASON_CAMERA_MODES.AUTUMN_ISO) {
      // Follow traveler softly while framing both the East Wupeng skiff & West 3D Pavilion across the cold river
      const followWeight = this.aspect < 1.0 ? 0.08 : 0.20;
      const centerBias = bridgeConnected ? -0.35 : lanternHungOnPole ? 0.25 : 0.65;
      const focusX = clamp(this.trackedX * followWeight + centerBias * (1 - followWeight), -1.35, 2.25);
      const focusY = clamp(0.92 + this.trackedY * 0.14, 0.88, 1.35);
      const focusZ = 0.12;

      // Elevation ~32.5 deg (strictly inside 28°~38° spec!), oblique Song-scroll azimuth ~ -14 deg + micro-orbit
      const baseElevationRad = 0.568 + this.currentOrbitPitch; // ~32.5 deg
      const baseAzimuthRad = -0.242 + this.currentOrbitYaw;   // ~-13.9 deg oblique scattered perspective
      const radius = 21.4 * Math.pow(portraitScale, 0.98);

      // Subtle living breath (`呼吸微动`)
      const breathY = Math.sin(timeSec * 0.55) * 0.045;
      const horizDist = radius * Math.cos(baseElevationRad);
      const pos = new THREE.Vector3(
        focusX + horizDist * Math.sin(baseAzimuthRad),
        focusY + radius * Math.sin(baseElevationRad) + breathY,
        focusZ + horizDist * Math.cos(baseAzimuthRad)
      );
      const lookAt = new THREE.Vector3(focusX - 0.15, focusY, focusZ - 0.18);
      return { pos, lookAt, fov: 34.0 };
    }

    if (mode === SEASON_CAMERA_MODES.SUMMER_25D) {
      // Narrow FOV (`21°`) side-on horizontal handscroll framing with multi-plane depth parallax
      const scrollTrackX = clamp(this.trackedX * (this.aspect < 1.0 ? 0.10 : 0.26), -1.6, 2.6);
      const distZ = 31.2 * Math.pow(portraitScale, 0.98);
      const yaw = this.currentOrbitYaw;
      const pos = new THREE.Vector3(
        scrollTrackX + Math.sin(yaw) * distZ,
        2.15 + Math.sin(timeSec * 0.48) * 0.03,
        Math.cos(yaw) * distZ
      );
      const lookAt = new THREE.Vector3(scrollTrackX, 1.48, -0.4);
      return { pos, lookAt, fov: 21.0 };
    }

    if (mode === SEASON_CAMERA_MODES.SPRING_2D) {
      const distZ = 72.0 * Math.pow(portraitScale, 0.92);
      const pos = new THREE.Vector3(0.4, 1.65, distZ);
      const lookAt = new THREE.Vector3(0.4, 1.55, 0.0);
      return { pos, lookAt, fov: 8.4 };
    }

    // `WINTER_FPV`: First-Person 3D Preview — camera glides smoothly into the traveler's eye inside the scholar hood!
    const eyeHeight = 1.44;
    const eyePos = new THREE.Vector3(
      travelerPos.x,
      travelerPos.y + eyeHeight + Math.sin(timeSec * 1.72) * 0.012,
      travelerPos.z + 0.04
    );

    // Default gaze looks forward along the river crossing toward the West 3D Pavilion (or toward the Wupeng boat/pole
    // if facing East on the East Pier), modulated by gentle user head-look (`currentOrbitYaw / Pitch`)
    let baseYaw = travelerFacing < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    // In our Three.js world, -X is West and +X is East. Looking toward -X from eyePos means dir = (-cosPitch*cosYaw...)
    const dirSignX = travelerFacing <= 0 ? -1 : 1;
    // Slightly angle gaze toward the Wupeng skiff (+Z=1.4) when standing on East stairs/pier before bridge connects
    const scenicBiasYaw =
      !bridgeConnected && travelerPos.x > 4.2 && dirSignX < 0 ? -0.18 : 0.03;
    const totalYaw = scenicBiasYaw + this.currentOrbitYaw;
    const totalPitch = -0.19 + this.currentOrbitPitch; // -11 deg downward gaze frames both 3D ink-arch path & 3D Pavilion!

    const lookDist = 8.5;
    const fwdX = dirSignX * Math.cos(totalYaw) * Math.cos(totalPitch);
    const fwdY = Math.sin(totalPitch);
    const fwdZ = -dirSignX * Math.sin(totalYaw) * Math.cos(totalPitch);

    const lookAt = new THREE.Vector3(
      eyePos.x + fwdX * lookDist,
      eyePos.y + fwdY * lookDist,
      eyePos.z + fwdZ * lookDist
    );
    const fpvFov = this.aspect < 0.85 ? 64.0 : 54.0;
    return { pos: eyePos, lookAt, fov: fpvFov };
  }

  update(dt, sceneFocus = {}, timeSec = 0) {
    const safeDt = clamp(dt, 1 / 240, 0.1);
    const trav = sceneFocus.travelerPos || { x: 8.0, y: 1.5, z: 0 };

    if (!this.initialized) {
      this.trackedX = trav.x;
      this.trackedY = trav.y;
    } else {
      const trackRate = 1 - Math.exp(-safeDt * 3.8);
      this.trackedX += (trav.x - this.trackedX) * trackRate;
      this.trackedY += (trav.y - this.trackedY) * trackRate;
    }

    // Damped spring smoothing on micro-orbit / look-around
    const orbitRate = 1 - Math.exp(-safeDt * 9.5);
    this.currentOrbitYaw += (this.targetOrbitYaw - this.currentOrbitYaw) * orbitRate;
    this.currentOrbitPitch += (this.targetOrbitPitch - this.currentOrbitPitch) * orbitRate;

    const targetPose = this._computePresetPose(this.mode, sceneFocus, timeSec);

    if (!this.initialized) {
      this.currentPos.copy(targetPose.pos);
      this.currentLookAt.copy(targetPose.lookAt);
      this.currentFov = targetPose.fov;
      this.initialized = true;
    } else if (this.isTransitioning && this.fromSnapshot) {
      this.transitionElapsed = Math.min(this.transitionDuration, this.transitionElapsed + safeDt);
      const rawT = this.transitionElapsed / this.transitionDuration;
      const e = quinticEaseInOut(rawT);

      this.currentPos.lerpVectors(this.fromSnapshot.pos, targetPose.pos, e);
      // Add a subtle poetic arc lift during 3D -> FPV or 2.5D -> Iso transitions so camera never skims low rocks
      const midArc = Math.sin(Math.PI * e) * 0.42;
      this.currentPos.y += midArc;

      this.currentLookAt.lerpVectors(this.fromSnapshot.lookAt, targetPose.lookAt, e);
      this.currentFov = this.fromSnapshot.fov + (targetPose.fov - this.fromSnapshot.fov) * e;

      if (rawT >= 1.0 - 1e-6) {
        this.isTransitioning = false;
        this.fromSnapshot = null;
      }
    } else {
      const followLerp = this.mode === SEASON_CAMERA_MODES.WINTER_FPV ? 1 - Math.exp(-safeDt * 18) : 1 - Math.exp(-safeDt * 8.5);
      this.currentPos.lerp(targetPose.pos, followLerp);
      this.currentLookAt.lerp(targetPose.lookAt, followLerp);
      this.currentFov += (targetPose.fov - this.currentFov) * followLerp;
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
    if (Math.abs(this.camera.fov - this.currentFov) > 1e-3) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();

    // Compute smooth self-fade whenever camera approaches within 1.25m of traveler's head/eye (`零穿帮`)!
    const eyeWorldX = trav.x;
    const eyeWorldY = trav.y + 1.42;
    const eyeWorldZ = trav.z;
    const distToTravelerEye = Math.hypot(
      this.currentPos.x - eyeWorldX,
      this.currentPos.y - eyeWorldY,
      this.currentPos.z - eyeWorldZ
    );
    this.fpvSelfFade = smoothstep(0.42, 1.35, distToTravelerEye);

    return {
      mode: this.mode,
      isTransitioning: this.isTransitioning,
      transitionProgress: this.isTransitioning
        ? Number((this.transitionElapsed / this.transitionDuration).toFixed(3))
        : 1.0,
      position: {
        x: Number(this.currentPos.x.toFixed(3)),
        y: Number(this.currentPos.y.toFixed(3)),
        z: Number(this.currentPos.z.toFixed(3)),
      },
      lookAt: {
        x: Number(this.currentLookAt.x.toFixed(3)),
        y: Number(this.currentLookAt.y.toFixed(3)),
        z: Number(this.currentLookAt.z.toFixed(3)),
      },
      fov: Number(this.currentFov.toFixed(2)),
      orbitYawDeg: Number(((this.currentOrbitYaw * 180) / Math.PI).toFixed(2)),
      orbitPitchDeg: Number(((this.currentOrbitPitch * 180) / Math.PI).toFixed(2)),
      fpvSelfFade: Number(this.fpvSelfFade.toFixed(3)),
    };
  }
}

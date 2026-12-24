// 60 FPS Hand-Painted Water-Ink Modular Rig, 12x16 Deformable Cloak Mesh, World-Pinned 2-Bone IK,
// & Driven Damped Pendulum Lantern Controller (`src/pilot25d/inkRig60fps.mjs`)
//
// Standalone Pilot 2.5D v2 module (`影谷_25D质感样板_夜渡.html`) — zero changes to v10.1 files.

import { clamp, smoothstep, hermite01, solveTwoBoneIK2D } from '../logic/ik2d.mjs';

// Match canonical 272 refPx height to the exact 69.68 world-px height of v10.1 (268 * 0.26 = 69.68)
export const RIG60_CANONICAL_HEIGHT_REF = 272.0;
export const RIG60_REF_TO_WORLD = (268.0 * 0.26) / RIG60_CANONICAL_HEIGHT_REF; // 0.25617647

// Exact packed 2x super-sampled RGBA atlas manifest (`src/pilot25d/assets/pilot25d_traveler_parts.png`, 768x640)
export const TRAVELER_PART_ATLAS_SPEC = Object.freeze({
  atlasWidth: 768,
  atlasHeight: 640,
  pixelScale: 2.0,
  cloakCols: 12,
  cloakRows: 16,
  parts: Object.freeze({
    cloakMesh: Object.freeze({
      x: 10, y: 10, w: 240, h: 368,
      u0: 10 / 768, v0: 10 / 640, u1: 250 / 768, v1: 378 / 640,
      refW: 120.0, refH: 184.0, pivotRefX: 71.5, pivotRefY: 19.0,
    }),
    handheldLantern: Object.freeze({
      x: 260, y: 10, w: 112, h: 232,
      u0: 260 / 768, v0: 10 / 640, u1: 372 / 768, v1: 242 / 640,
      refW: 56.0, refH: 116.0, pivotRefX: 27.5, pivotRefY: 3.5,
      lightCoreDyRef: 56.5,
    }),
    frontThigh: Object.freeze({
      x: 382, y: 10, w: 104, h: 188,
      u0: 382 / 768, v0: 10 / 640, u1: 486 / 768, v1: 198 / 640,
      refW: 52.0, refH: 94.0, pivotRefX: 26.0, pivotRefY: 16.0, boneLenRef: 62.0,
    }),
    backThigh: Object.freeze({
      x: 496, y: 10, w: 104, h: 188,
      u0: 496 / 768, v0: 10 / 640, u1: 600 / 768, v1: 198 / 640,
      refW: 52.0, refH: 94.0, pivotRefX: 26.0, pivotRefY: 16.0, boneLenRef: 62.0,
    }),
    frontArmEmpty: Object.freeze({
      x: 610, y: 10, w: 108, h: 176,
      u0: 610 / 768, v0: 10 / 640, u1: 718 / 768, v1: 186 / 640,
      refW: 54.0, refH: 88.0, pivotRefX: 16.0, pivotRefY: 10.0,
    }),
    hoodHead: Object.freeze({
      x: 10, y: 388, w: 168, h: 168,
      u0: 10 / 768, v0: 388 / 640, u1: 178 / 768, v1: 556 / 640,
      refW: 84.0, refH: 84.0, pivotRefX: 41.5, pivotRefY: 69.0,
    }),
    frontArmStaff: Object.freeze({
      x: 188, y: 388, w: 268, h: 152,
      u0: 188 / 768, v0: 388 / 640, u1: 456 / 768, v1: 540 / 640,
      refW: 134.0, refH: 76.0, pivotRefX: 16.0, pivotRefY: 22.0,
      hookDxRef: 105.5, hookDyRef: -10.0,
    }),
    backSleeve: Object.freeze({
      x: 466, y: 388, w: 92, h: 132,
      u0: 466 / 768, v0: 388 / 640, u1: 558 / 768, v1: 520 / 640,
      refW: 46.0, refH: 66.0, pivotRefX: 8.0, pivotRefY: 10.0,
    }),
    frontShin: Object.freeze({
      x: 568, y: 388, w: 64, h: 124,
      u0: 568 / 768, v0: 388 / 640, u1: 632 / 768, v1: 512 / 640,
      refW: 32.0, refH: 62.0, pivotRefX: 16.0, pivotRefY: 12.0, boneLenRef: 39.0,
    }),
    backShin: Object.freeze({
      x: 642, y: 388, w: 64, h: 124,
      u0: 642 / 768, v0: 388 / 640, u1: 706 / 768, v1: 512 / 640,
      refW: 32.0, refH: 62.0, pivotRefX: 16.0, pivotRefY: 12.0, boneLenRef: 39.0,
    }),
    frontBoot: Object.freeze({
      x: 10, y: 566, w: 92, h: 56,
      u0: 10 / 768, v0: 566 / 640, u1: 102 / 768, v1: 622 / 640,
      refW: 46.0, refH: 28.0, pivotRefX: 14.0, pivotRefY: 9.0, soleOffsetRefY: 13.5,
    }),
    backBoot: Object.freeze({
      x: 112, y: 566, w: 92, h: 56,
      u0: 112 / 768, v0: 566 / 640, u1: 204 / 768, v1: 622 / 640,
      refW: 46.0, refH: 28.0, pivotRefX: 14.0, pivotRefY: 9.0, soleOffsetRefY: 13.5,
    }),
  }),
});

// Interleaved vertex layout: [worldX, worldY, texU, texV, partAlpha, normalSignX] (6 floats / vertex)
export const RIG60_VERTEX_FLOATS = 6;
const MAX_RIG60_TRIANGLES = 12 * 16 * 2 + 16 * 2; // 384 cloak + up to 32 limb/prop triangles = 416 tris

/**
 * 4-Node Cascaded Cloth Wave Integrator for the `12 x 16` Sumi Cloak Mesh (`大氅四阶柔性垂摆波`).
 * Produces genuine *Gris*-style traveling-wave inertia along `v ∈ [0, 1]` on start, walk, turn & stop.
 */
class CloakWavePhysics {
  constructor() {
    this.dispX = new Float64Array(4); // world-px horizontal trail offset at v-bands [0.25, 0.50, 0.75, 1.00]
    this.velX = new Float64Array(4);
  }

  reset() {
    this.dispX.fill(0);
    this.velX.fill(0);
  }

  impulse(worldImpulseVx) {
    const gains = [0.24, 0.52, 0.80, 1.05];
    for (let i = 0; i < 4; i++) {
      this.velX[i] = clamp(this.velX[i] + worldImpulseVx * gains[i], -95, 95);
    }
  }

  step(dt, { worldVx = 0, worldAx = 0, scale = 1.0 } = {}) {
    if (dt <= 0) return;
    const subSteps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / subSteps;

    const stiffUp = [108.0, 84.0, 64.0, 48.0];
    const stiffDown = [28.0, 22.0, 16.0, 0.0];
    const anchorSpring = [22.0, 18.0, 14.0, 11.5];
    const damp = [12.5, 10.4, 8.6, 7.0];
    const trailGain = [0.045, 0.095, 0.155, 0.215];
    const accelGain = [0.006, 0.013, 0.021, 0.030];
    const maxPx = [2.4 * scale, 4.8 * scale, 7.6 * scale, 10.8 * scale];

    for (let s = 0; s < subSteps; s++) {
      for (let i = 0; i < 4; i++) {
        const upX = i === 0 ? 0 : this.dispX[i - 1];
        const curX = this.dispX[i];
        const dnX = i < 3 ? this.dispX[i + 1] : curX;

        const fSpring =
          stiffUp[i] * (upX - curX) +
          (i < 3 ? stiffDown[i] * (dnX - curX) : 0) -
          anchorSpring[i] * curX;

        // Aerodynamic velocity trail (-worldVx) + takeoff/stop rotational inertia (-worldAx)
        const targetTrail = clamp(-worldVx * trailGain[i], -8.4 * scale, 8.4 * scale);
        const fDrive =
          targetTrail * 34.0 +
          clamp(-worldAx * accelGain[i], -7.5 * scale, 7.5 * scale) * 26.0;

        const acc = fSpring + fDrive - damp[i] * this.velX[i];
        this.velX[i] += acc * h;
        this.dispX[i] = clamp(curX + this.velX[i] * h, -maxPx[i], maxPx[i]);
      }
    }
  }

  sampleTrailAtWeight(tv) {
    if (tv <= 0.001) return 0;
    const pos = clamp(tv * 4.0, 0, 4.0);
    if (pos <= 1.0) return this.dispX[0] * pos;
    const idx = Math.min(2, Math.floor(pos) - 1);
    const frac = pos - (idx + 1);
    const sf = frac * frac * (3 - 2 * frac);
    return this.dispX[idx] * (1 - sf) + this.dispX[idx + 1] * sf;
  }
}

/**
 * Second-Order Driven Damped Pendulum for the Handheld Hexagonal Cinnabar Palace Lantern (`二阶阻尼单摆宫灯`).
 * Driven by horizontal world acceleration + subtle 60 FPS gait cadence & cold-river breeze.
 */
class HandheldLanternPendulum {
  constructor() {
    this.theta = 0; // radians in world space (+theta swings toward +X right, -theta toward -X left)
    this.omega = 0;
  }

  reset(theta = 0, omega = 0) {
    this.theta = theta;
    this.omega = omega;
  }

  impulse(deltaOmega) {
    this.omega = clamp(this.omega + deltaOmega, -3.6, 3.6);
  }

  step(dt, { worldAx = 0, walkBlend = 0, walkPhase = 0, facing = -1, timeSec = 0 } = {}) {
    if (dt <= 0) return this.theta;
    const subSteps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / subSteps;

    // Natural frequency omega0 ≈ 7.4 rad/s (period ~ 0.85s), under-damped zeta ≈ 0.27 so stopping
    // gently swings twice before coming to rest in the river breeze!
    const omega0Sq = 54.8;
    const damping = 4.0;
    const maxAngle = 0.36; // ~20.6 deg max swing

    // Ambient cold-river breeze angle (~1.5 deg gentle breathing even when standing still)
    const breezeTheta =
      -0.018 +
      0.024 * Math.sin(timeSec * 1.52 + 0.5) +
      0.011 * Math.sin(timeSec * 2.94 + 1.8);

    // Rhythmic walking arm-cadence micro-drive (~3.5 to 6 deg gentle sway during steady stroll)
    const gaitDrive =
      walkBlend *
      (1.85 * Math.sin(walkPhase * Math.PI * 2 + 0.4) * -facing +
        0.95 * Math.sin(walkPhase * Math.PI * 4));

    // Horizontal acceleration inertial drive: accelerating left (worldAx < 0) swings lantern right (+theta)!
    const accelDrive = clamp(-worldAx * 0.042, -13.5, 13.5);

    for (let i = 0; i < subSteps; i++) {
      const alpha =
        -omega0Sq * Math.sin(this.theta - breezeTheta) -
        damping * this.omega +
        (accelDrive + gaitDrive) * Math.cos(this.theta);
      this.omega += alpha * h;
      this.theta += this.omega * h;
      if (Math.abs(this.theta) > maxAngle) {
        this.theta = Math.sign(this.theta) * maxAngle;
        this.omega *= -0.25;
      }
    }
    return this.theta;
  }
}

/**
 * 60 FPS Modular Hand-Painted Water-Ink Traveler Controller & WebGL2 Deformable Mesh Builder.
 */
export class TravelerInkRig60FPS {
  constructor() {
    // Canonical limb dimensions in `refPx` (`272 refPx` total height)
    this.thighLenRef = 62.0;
    this.shinLenRef = 39.0;
    this.bootSoleRef = 13.5;
    this.standingHipRatio = 0.962; // Poised upright scholar leg extension (`< 1.0` allows continuous knee micro-bend!)
    this.idleFootSpreadRef = 11.5; // Natural standing front-back boot separation (`~2.95 world px`)
    this.stepLeadRef = 25.5;       // Calm small-step half-stride ahead of hip (`~6.53 world px` at scale=1)
    this.stepTriggerRef = 22.0;    // Distance from planted foot triggering smooth handoff (`~5.64 world px`)
    this.baseStepDurationSec = 0.34; // ~0.34s per step (~0.68s two-step cycle, calm Song-painting scholar cadence!)

    this.bodyPos = { x: 0, y: 0, s: 0 };
    this.prevBodyPos = { x: 0, y: 0 };
    this.prevVx = 0;
    this.smoothVx = 0;
    this.smoothAx = 0;

    this.scale = 0.88;
    this.targetFacing = -1;
    this.turnValue = -1.0; // Smoothly eases between -1.0 (left) and +1.0 (right) over ~0.15s!
    this.turnRatePerSec = 2.0 / 0.15; // Full -1 <-> +1 sweep in 0.15s

    // Persistent world-locked feet (`stanceSide` is 100% locked in world coordinates during weight-bearing!)
    // `'B'` = backLeg (far-side leg behind cloak), `'F'` = frontLeg (near-side leg)
    this.footB = { x: 0, y: 0 };
    this.footF = { x: 0, y: 0 };
    this.pitchB = 0;
    this.pitchF = 0;
    this.liftB = 0;
    this.liftF = 0;

    this.stanceSide = 'F'; // 'F' | 'B'
    this.isStepping = false;
    this.isSettling = false;
    this.swingT = 0;
    this.activeStepDur = this.baseStepDurationSec;
    this.swingFrom = { x: 0, y: 0 };
    this.swingTo = { x: 0, y: 0 };

    this.pelvis = { x: 0, y: 0 };
    this.pelvisHandoffOffset = { x: 0, y: 0 };
    this.neck = { x: 0, y: 0 };

    this.walkBlend = 0;
    this.walkPhase = 0;
    this.strideWave = 0;
    this.stepCount = 0;
    this.lanternCarryBlend = 1.0; // Smoothly blends 1.0 (holding lantern) <-> 0.0 (emptyhand sleeve) over 0.16s!

    this.cloakPhysics = new CloakWavePhysics();
    this.lanternPendulum = new HandheldLanternPendulum();

    // Reusable interleaved GPU vertex buffer (`[wx, wy, u, v, alpha, normalFlipX]`)
    this.vertexBufferData = new Float32Array(MAX_RIG60_TRIANGLES * 3 * RIG60_VERTEX_FLOATS);
    this.vertexCount = 0;
    this.lastPose = null;
  }

  get facing() {
    return this.targetFacing;
  }

  placeAt(pos, facing = -1, sampleAtOffsetPxFn = null, scale = 0.88, hasLantern = true) {
    const dir = facing >= 0 ? 1 : -1;
    this.targetFacing = dir;
    this.turnValue = dir;
    this.scale = clamp(scale, 0.45, 2.0);
    this.bodyPos = { x: pos.x, y: pos.y, s: pos.s ?? 0 };
    this.prevBodyPos = { x: pos.x, y: pos.y };
    this.prevVx = 0;
    this.smoothVx = 0;
    this.smoothAx = 0;

    const uScale = RIG60_REF_TO_WORLD * this.scale;
    const halfSpread = 0.5 * this.idleFootSpreadRef * uScale;

    // In calm idle stance, frontLeg (`F`) stands slightly forward (+dir * halfSpread) and backLeg (`B`) slightly back
    const ptBack = sampleAtOffsetPxFn
      ? sampleAtOffsetPxFn(-halfSpread * dir)
      : { x: pos.x - dir * halfSpread, y: pos.y };
    const ptFront = sampleAtOffsetPxFn
      ? sampleAtOffsetPxFn(halfSpread * dir)
      : { x: pos.x + dir * halfSpread, y: pos.y };

    this.footB = { x: ptBack.x, y: ptBack.y };
    this.footF = { x: ptFront.x, y: ptFront.y };
    this.pitchB = 0;
    this.pitchF = 0;
    this.liftB = 0;
    this.liftF = 0;

    this.stanceSide = 'F';
    this.isStepping = false;
    this.isSettling = false;
    this.swingT = 0;
    this.swingFrom = { ...this.footB };
    this.swingTo = { ...this.footB };

    this.pelvisHandoffOffset = { x: 0, y: 0 };
    this.walkBlend = 0;
    this.walkPhase = 0;
    this.strideWave = 0;
    this.lanternCarryBlend = hasLantern ? 1.0 : 0.0;

    this.cloakPhysics.reset();
    this.lanternPendulum.reset(0, 0);

    this.lastPose = this._buildPoseAndMesh({
      groundSlope: 0,
      timeSec: 0,
      justStepped: false,
      landedFoot: null,
      activelyMoving: false,
    });
    return this.lastPose;
  }

  _getStanceFoot() {
    return this.stanceSide === 'F' ? this.footF : this.footB;
  }

  _getSwingFoot() {
    return this.stanceSide === 'F' ? this.footB : this.footF;
  }

  _startStep(targetPt, durationSec, isSettling = false) {
    const swing = this._getSwingFoot();
    this.isStepping = true;
    this.isSettling = isSettling;
    this.swingT = 0;
    this.activeStepDur = Math.max(0.13, durationSec);
    this.swingFrom = { x: swing.x, y: swing.y };
    this.swingTo = { x: targetPt.x, y: targetPt.y };
  }

  update(
    dt,
    {
      bodyPos,
      scale = this.scale,
      groundSlope = 0,
      isMoving = false,
      facing = undefined,
      hasLantern = true,
      sampleWorldAheadPxFn = null, // `(signedWorldDx) => { x, y }` along PILOT_PATH
      timeSec = 0,
    } = {}
  ) {
    const safeDt = clamp(dt, 1 / 240, 0.05);
    const prevX = this.bodyPos.x;
    const prevY = this.bodyPos.y;

    this.bodyPos = { x: bodyPos.x, y: bodyPos.y, s: bodyPos.s ?? this.bodyPos.s };
    this.scale = clamp(scale, 0.45, 2.0);
    const uScale = RIG60_REF_TO_WORLD * this.scale;

    const dx = this.bodyPos.x - prevX;
    const dy = this.bodyPos.y - prevY;
    const distMoved = Math.hypot(dx, dy);

    const rawVx = dt > 1e-5 ? dx / safeDt : 0;
    const rawSpeed = dt > 1e-5 ? distMoved / safeDt : 0;
    const vRate = 1 - Math.exp(-safeDt * 24);
    const nextSmoothVx = this.smoothVx + (rawVx - this.smoothVx) * vRate;
    const rawAx = (nextSmoothVx - this.smoothVx) / safeDt;
    this.smoothVx = nextSmoothVx;
    this.smoothAx += (rawAx - this.smoothAx) * (1 - Math.exp(-safeDt * 18));

    // 1. Facing & 0.15s Smooth Turnaround with Cloak/Lantern Whip Inertia (`0.15s 丝滑缓动转身`)
    let desiredFacing = this.targetFacing;
    if (facing !== undefined && facing !== 0) {
      desiredFacing = facing >= 0 ? 1 : -1;
    } else if (Math.abs(dx) > 0.02) {
      desiredFacing = dx >= 0 ? 1 : -1;
    }
    if (desiredFacing !== this.targetFacing) {
      const turnDir = desiredFacing - this.targetFacing; // ±2
      this.targetFacing = desiredFacing;
      // Add subtle physical cape whip & lantern sway when turning around!
      this.cloakPhysics.impulse(-turnDir * 14.0 * this.scale);
      this.lanternPendulum.impulse(-turnDir * 0.55);
    }
    if (this.turnValue !== this.targetFacing) {
      const stepTurn = this.turnRatePerSec * safeDt;
      if (Math.abs(this.targetFacing - this.turnValue) <= stepTurn) {
        this.turnValue = this.targetFacing;
      } else {
        this.turnValue += Math.sign(this.targetFacing - this.turnValue) * stepTurn;
      }
    }

    // Smooth `hasLantern` arm cross-fade (`0.16s`) when hanging lantern on bamboo pole
    const targetCarry = hasLantern ? 1.0 : 0.0;
    this.lanternCarryBlend += (targetCarry - this.lanternCarryBlend) * Math.min(1, safeDt / 0.065);
    if (Math.abs(targetCarry - this.lanternCarryBlend) < 0.004) {
      this.lanternCarryBlend = targetCarry;
    }

    // 2. Smooth Walk Blend (`0 <-> 1`) & Continuous Gait Phase
    const activelyMoving = Boolean(isMoving && distMoved > 1e-4);
    if (activelyMoving) {
      this.walkBlend = Math.min(1.0, this.walkBlend + safeDt / 0.14);
      const twoStepDist = Math.max(6.0, 2.0 * this.stepLeadRef * uScale * 1.05);
      this.walkPhase = (this.walkPhase + distMoved / twoStepDist) % 1.0;
    } else {
      this.walkBlend = Math.max(0.0, this.walkBlend - safeDt / 0.17);
    }

    // 3. Continuous World-Pinned Dual-Foot Gait State Machine (`支撑脚世界坐标 0.00px 绝对钉死`)
    const dir = this.targetFacing;
    const stepLeadWorld = this.stepLeadRef * uScale;
    const triggerDistWorld = this.stepTriggerRef * uScale;
    const idleSpreadWorld = this.idleFootSpreadRef * uScale;

    const normSpeed = rawSpeed / Math.max(0.5, this.scale);
    const speedFactor = clamp(normSpeed / 40.0, 0.58, 1.22);
    const dynamicStepDur = clamp(this.baseStepDurationSec / speedFactor, 0.22, 0.39);

    const sampleAtBodyDx = (worldDx) => {
      if (sampleWorldAheadPxFn) {
        return sampleWorldAheadPxFn(worldDx);
      }
      return {
        x: this.bodyPos.x + worldDx,
        y: this.bodyPos.y + worldDx * Math.tan(groundSlope),
      };
    };

    let justStepped = false;
    let landedFoot = null;

    if (!this.isStepping) {
      const stanceFoot = this._getStanceFoot();
      const swingFoot = this._getSwingFoot();

      if (activelyMoving) {
        const bodyAheadOfStance = (this.bodyPos.x - stanceFoot.x) * dir;
        const bodyAheadOfSwing = (this.bodyPos.x - swingFoot.x) * dir;
        const distBodyStance = Math.hypot(this.bodyPos.x - stanceFoot.x, this.bodyPos.y - stanceFoot.y);

        // Begin smooth swing as soon as torso glides past the planted foot or trailing foot falls behind
        if (
          (bodyAheadOfStance >= 0.45 * uScale && bodyAheadOfSwing >= 3.5 * uScale) ||
          distBodyStance >= triggerDistWorld * 0.52 ||
          bodyAheadOfSwing >= triggerDistWorld * 0.72
        ) {
          // Predict where bodyPos will be at touchdown (`+0.5 * rawVx * dynamicStepDur`) + forward lead!
          const predictedTouchdownLeadX =
            dir * stepLeadWorld * (0.68 + 0.32 * this.walkBlend) + rawVx * dynamicStepDur * 0.45;
          const clampedLeadX = clamp(
            predictedTouchdownLeadX,
            -stepLeadWorld * 1.35,
            stepLeadWorld * 1.35
          );
          const targetPt = sampleAtBodyDx(clampedLeadX);
          this._startStep(targetPt, dynamicStepDur, false);
        }
      } else {
        // Settle cleanly into calm `idleSpreadWorld` scholar standing pose when stopped (`绝不急停劈叉`)
        const spread = Math.hypot(this.footF.x - this.footB.x, this.footF.y - this.footB.y);
        if (spread > idleSpreadWorld * 1.45 || spread < idleSpreadWorld * 0.42) {
          const desiredRelX = this.stanceSide === 'F' ? -0.55 * dir * idleSpreadWorld : 0.55 * dir * idleSpreadWorld;
          const settlePt = sampleAtBodyDx(desiredRelX);
          if (Math.hypot(settlePt.x - swingFoot.x, settlePt.y - swingFoot.y) > 0.65 * this.scale) {
            this._startStep(settlePt, 0.17, true);
          }
        }
      }
    } else if (!activelyMoving && !this.isSettling) {
      // Stopped mid-stride: redirect in-flight swing foot smoothly to compact standing stance!
      this.isSettling = true;
      const desiredRelX = this.stanceSide === 'F' ? -0.55 * dir * idleSpreadWorld : 0.55 * dir * idleSpreadWorld;
      const compactPt = sampleAtBodyDx(desiredRelX);
      const remain = 1.0 - hermite01(this.swingT);
      this.swingTo = {
        x: this.swingTo.x * (1 - remain) + compactPt.x * remain,
        y: this.swingTo.y * (1 - remain) + compactPt.y * remain,
      };
    }

    // Advance active swing foot (`NEVER` mutating `stanceFoot`, guaranteeing 0.000px world slip!)
    if (this.isStepping) {
      const nextT = this.swingT + safeDt / this.activeStepDur;
      if (nextT >= 1.0 - 1e-7) {
        const landingSide = this.stanceSide === 'F' ? 'B' : 'F';
        const exactLand = { x: this.swingTo.x, y: this.swingTo.y };
        const prevPelvis = { ...this.pelvis };

        if (landingSide === 'F') {
          this.footF = exactLand;
          this.pitchF = 0;
          this.liftF = 0;
        } else {
          this.footB = exactLand;
          this.pitchB = 0;
          this.liftB = 0;
        }

        // Handoff weight-bearing cleanly to the newly planted foot!
        this.stanceSide = landingSide;
        this.isStepping = false;
        this.isSettling = false;
        this.swingT = 0;
        this.stepCount += 1;
        justStepped = true;
        landedFoot = exactLand;

        const rawAfter = this._computeTargetPelvis(uScale, timeSec);
        this.pelvisHandoffOffset = {
          x: clamp(prevPelvis.x - rawAfter.x, -2.5 * this.scale, 2.5 * this.scale),
          y: clamp(prevPelvis.y - rawAfter.y, -1.8 * this.scale, 1.8 * this.scale),
        };

        // Zero-dead-frame continuous stride handoff during steady walking!
        if (activelyMoving) {
          const nextSwing = this._getSwingFoot();
          const behind = (this.bodyPos.x - nextSwing.x) * dir;
          if (behind >= 2.2 * uScale) {
            const nextLeadX = clamp(
              dir * stepLeadWorld * 0.96 + rawVx * dynamicStepDur * 0.42,
              -stepLeadWorld * 1.35,
              stepLeadWorld * 1.35
            );
            this._startStep(sampleAtBodyDx(nextLeadX), dynamicStepDur, false);
            this.swingT = clamp(nextT - 1.0, 0, 0.18);
          }
        }
      } else {
        this.swingT = nextT;
      }

      if (this.isStepping) {
        const t = this.swingT;
        const swingSide = this.stanceSide === 'F' ? 'B' : 'F';
        const easeH = hermite01(t);

        const sxPos = this.swingFrom.x + (this.swingTo.x - this.swingFrom.x) * easeH;
        const syBase = this.swingFrom.y + (this.swingTo.y - this.swingFrom.y) * easeH;

        // Calm, dignified low-arch Song-painting small-step foot clearance (`~2.4 * scale` world px)
        const dyStep = this.swingTo.y - this.swingFrom.y;
        const stairClearance = clamp(-dyStep * 0.25, 0, 1.6 * this.scale);
        const settleMul = this.isSettling ? 0.55 : 1.0;
        const archBell = Math.pow(Math.sin(Math.PI * t), 1.45) * (1.0 - 0.28 * t);
        const liftPx = (2.45 * this.scale + stairClearance) * archBell * settleMul;

        // Subtle heel-to-toe foot roll: +0.15 rad toe push-off early, -0.18 rad gentle dorsiflexion before heel touchdown
        const localPitch =
          (t < 0.42
            ? 0.15 * Math.sin((Math.PI * t) / 0.42)
            : -0.18 * Math.sin((Math.PI * (t - 0.42)) / 0.58)) * settleMul;

        if (swingSide === 'F') {
          this.footF = { x: sxPos, y: syBase - liftPx };
          this.pitchF = localPitch;
          this.liftF = liftPx;
          this.pitchB *= Math.exp(-safeDt * 18);
          this.liftB = 0;
        } else {
          this.footB = { x: sxPos, y: syBase - liftPx };
          this.pitchB = localPitch;
          this.liftB = liftPx;
          this.pitchF *= Math.exp(-safeDt * 18);
          this.liftF = 0;
        }
      }
    } else {
      const decay = Math.exp(-safeDt * 18);
      this.pitchB *= decay;
      this.pitchF *= decay;
      this.liftB = 0;
      this.liftF = 0;
    }

    // Decay pelvis swap-smoothing offset smoothly
    const pDecay = Math.exp(-safeDt * 20);
    this.pelvisHandoffOffset.x *= pDecay;
    this.pelvisHandoffOffset.y *= pDecay;

    // Continuous alternating arm/cloak stride wave `[-1, +1]`
    const rawWave = this.isStepping
      ? (this.stanceSide === 'F' ? 1 : -1) * Math.sin(Math.PI * this.swingT) * (this.isSettling ? 0.45 : 1.0)
      : 0;
    this.strideWave += (rawWave - this.strideWave) * (1 - Math.exp(-safeDt * 16));

    // 4. Step Deformable Cloak Wave Physics & Handheld Lantern Damped Pendulum at 60 FPS!
    this.cloakPhysics.step(safeDt, {
      worldVx: this.smoothVx,
      worldAx: this.smoothAx,
      scale: this.scale,
    });
    this.lanternPendulum.step(safeDt, {
      worldAx: this.smoothAx,
      walkBlend: this.walkBlend,
      walkPhase: this.walkPhase,
      facing: dir,
      timeSec,
    });

    this.lastPose = this._buildPoseAndMesh({
      groundSlope,
      timeSec,
      justStepped,
      landedFoot,
      activelyMoving,
    });
    return this.lastPose;
  }

  _computeTargetPelvis(uScale, timeSec) {
    const legLen = (this.thighLenRef + this.shinLenRef) * uScale;
    const bootH = this.bootSoleRef * uScale;
    const stanceFoot = this._getStanceFoot();

    // Restrained `±1.05px` (`<= ±1.2px`) walking center-of-mass undulation + `±0.34px` quiet 60 FPS idle breath
    const walkWaveY = this.isStepping
      ? -Math.sin(Math.PI * this.swingT) * 1.05 * this.scale * this.walkBlend
      : 0;
    const idleBreathY = (1.0 - this.walkBlend) * Math.sin(timeSec * 1.72) * 0.34 * this.scale;

    // Blend ground reference smoothly between planted foot & path bodyPos.y for silky stair climbing/descent
    const refGroundY = stanceFoot.y * 0.58 + this.bodyPos.y * 0.42;
    const standHipAboveGround = bootH + this.standingHipRatio * legLen;

    return {
      x: this.bodyPos.x,
      y: refGroundY - standHipAboveGround + walkWaveY + idleBreathY,
      walkWaveY,
      idleBreathY,
    };
  }

  _computeAnkleAndBootBasis(footWorld, groundSlope, localFootPitch, dir, turnWidth, uScale) {
    // Ground tangent in facing direction `dir` and downward ground normal
    const cosS = Math.cos(groundSlope);
    const sinS = Math.sin(groundSlope);
    const tFwdX = dir * cosS;
    const tFwdY = dir * sinS;
    const nDownX = -sinS;
    const nDownY = cosS;

    const cp = Math.cos(localFootPitch);
    const sp = Math.sin(localFootPitch);
    // Orthonormal boot frame `(bFwd, bDown)` where `footWorld = ankleWorld + bDown * (bootSoleRef * uScale)`
    const bFwdX = (cp * tFwdX + sp * nDownX) * turnWidth;
    const bFwdY = cp * tFwdY + sp * nDownY;
    const bDownX = -sp * tFwdX + cp * nDownX;
    const bDownY = -sp * tFwdY + cp * nDownY;

    const soleDist = this.bootSoleRef * uScale;
    const ankle = {
      x: footWorld.x - bDownX * soleDist,
      y: footWorld.y - bDownY * soleDist,
    };

    return {
      ankle,
      exX: bFwdX * uScale,
      exY: bFwdY * uScale,
      eyX: bDownX * uScale,
      eyY: bDownY * uScale,
    };
  }

  _buildPoseAndMesh({ groundSlope = 0, timeSec = 0, justStepped = false, landedFoot = null, activelyMoving = false }) {
    const uScale = RIG60_REF_TO_WORLD * this.scale;
    const L1 = this.thighLenRef * uScale;
    const L2 = this.shinLenRef * uScale;
    const legLen = L1 + L2;

    const dir = this.turnValue >= 0 ? 1 : -1;
    const turnWidth = 0.38 + 0.62 * Math.abs(this.turnValue);
    const sx = dir * turnWidth;

    const bootB = this._computeAnkleAndBootBasis(this.footB, groundSlope, this.pitchB, dir, turnWidth, uScale);
    const bootF = this._computeAnkleAndBootBasis(this.footF, groundSlope, this.pitchF, dir, turnWidth, uScale);

    const rawPelvis = this._computeTargetPelvis(uScale, timeSec);
    let px = rawPelvis.x + this.pelvisHandoffOffset.x;
    let py = rawPelvis.y + this.pelvisHandoffOffset.y;

    // Guarantee planted ankle is 100% within `[0.88, 0.994] * (L1 + L2)` so `solveTwoBoneIK2D` NEVER clamps or slips `stanceFoot`!
    const plantedAnkle = this.stanceSide === 'F' ? bootF.ankle : bootB.ankle;
    const dxP = px - plantedAnkle.x;
    const dyP = py - plantedAnkle.y;
    const distP = Math.hypot(dxP, dyP);
    const maxSafeReach = 0.993 * legLen;
    const minSafeReach = 0.86 * legLen;
    if (distP > maxSafeReach && distP > 1e-6) {
      const r = maxSafeReach / distP;
      px = plantedAnkle.x + dxP * r;
      py = plantedAnkle.y + dyP * r;
    } else if (distP < minSafeReach && distP > 1e-6) {
      const r = minSafeReach / distP;
      px = plantedAnkle.x + dxP * r;
      py = plantedAnkle.y + dyP * r;
    }

    // When both feet are on the ground (`!isStepping`), also ensure non-primary foot never hyper-extends on steep stairs
    if (!this.isStepping) {
      const otherAnkle = this.stanceSide === 'F' ? bootB.ankle : bootF.ankle;
      const dO = Math.hypot(px - otherAnkle.x, py - otherAnkle.y);
      if (dO > 0.996 * legLen && dO > 1e-6) {
        const pull = 0.5 * (dO - 0.994 * legLen);
        py += pull * 0.7;
      }
    }

    this.pelvis = { x: px, y: py };

    // Slight anatomical hip front/back depth offset (`±1.6 refPx`) so frontLeg & backLeg read with 2.5D volume
    const hipB = { x: px - sx * 1.5 * uScale, y: py + 0.4 * uScale };
    const hipF = { x: px + sx * 1.6 * uScale, y: py };

    const ikB = solveTwoBoneIK2D(hipB, bootB.ankle, L1, L2, dir);
    const ikF = solveTwoBoneIK2D(hipF, bootF.ankle, L1, L2, dir);

    // Subtle 60 FPS chest/hood breathing (`±0.28px` secondary breath lag above pelvis)
    const neckBreathY = Math.sin(timeSec * 1.72 - 0.55) * 0.26 * this.scale * (1.0 - 0.5 * this.walkBlend);
    const neckBreathX = Math.cos(timeSec * 1.15) * 0.16 * this.scale;
    this.neck = {
      x: px + neckBreathX,
      y: py - 95.5 * uScale + neckBreathY,
    };

    // =========================================================================
    // Build Single Interleaved WebGL2 Triangle Buffer (`[wx, wy, u, v, alpha, normalFlipX]`)
    // =========================================================================
    const verts = this.vertexBufferData;
    let ptr = 0;
    const parts = TRAVELER_PART_ATLAS_SPEC.parts;
    const normalFlip = dir >= 0 ? 1.0 : -1.0;

    const pushVertex = (wx, wy, u, v, alpha = 1.0) => {
      verts[ptr++] = wx;
      verts[ptr++] = wy;
      verts[ptr++] = u;
      verts[ptr++] = v;
      verts[ptr++] = alpha;
      verts[ptr++] = normalFlip;
    };

    const pushQuadFromBasis = (part, originX, originY, exX, exY, eyX, eyY, alpha = 1.0) => {
      if (alpha <= 0.004) return;
      const x0 = -part.pivotRefX;
      const x1 = part.refW - part.pivotRefX;
      const y0 = -part.pivotRefY;
      const y1 = part.refH - part.pivotRefY;

      const p00x = originX + x0 * exX + y0 * eyX;
      const p00y = originY + x0 * exY + y0 * eyY;
      const p10x = originX + x1 * exX + y0 * eyX;
      const p10y = originY + x1 * exY + y0 * eyY;
      const p01x = originX + x0 * exX + y1 * eyX;
      const p01y = originY + x0 * exY + y1 * eyY;
      const p11x = originX + x1 * exX + y1 * eyX;
      const p11y = originY + x1 * exY + y1 * eyY;

      pushVertex(p00x, p00y, part.u0, part.v0, alpha);
      pushVertex(p10x, p10y, part.u1, part.v0, alpha);
      pushVertex(p01x, p01y, part.u0, part.v1, alpha);

      pushVertex(p01x, p01y, part.u0, part.v1, alpha);
      pushVertex(p10x, p10y, part.u1, part.v0, alpha);
      pushVertex(p11x, p11y, part.u1, part.v1, alpha);
    };

    const pushBonePart = (part, jointA, jointB, nominalRefLen) => {
      const bdx = jointB.x - jointA.x;
      const bdy = jointB.y - jointA.y;
      const len = Math.max(1e-4, Math.hypot(bdx, bdy));
      const ux = bdx / len;
      const uy = bdy / len;
      // Exact axial vector from jointA to jointB (`1 refPx = len / nominalRefLen`)
      const eyX = bdx / nominalRefLen;
      const eyY = bdy / nominalRefLen;
      // Orthogonal forward vector (`+X` when bone points `+Y` down and `dir = +1`; `-X` when `dir = -1`)
      const exX = dir * uy * uScale * turnWidth;
      const exY = -dir * ux * uScale * turnWidth;
      pushQuadFromBasis(part, jointA.x, jointA.y, exX, exY, eyX, eyY, 1.0);
    };

    // 1. Back Leg (`backThigh` -> `backBoot` -> `backShin`, soft receding ink value prevents dark-blob leg merging!)
    pushBonePart(parts.backThigh, ikB.hip, ikB.knee, this.thighLenRef);
    pushQuadFromBasis(parts.backBoot, bootB.ankle.x, bootB.ankle.y, bootB.exX, bootB.exY, bootB.eyX, bootB.eyY, 1.0);
    pushBonePart(parts.backShin, ikB.knee, ikB.ankle, this.shinLenRef);

    // 2. Back Empty Sleeve (`backSleeve`, subtle counter-stride swing peeking past front cloak edge when empty-handed)
    const emptyBlend = 1.0 - this.lanternCarryBlend;
    if (emptyBlend > 0.01) {
      const backArmSwing = (0.08 + 0.16 * Math.max(-0.35, -this.strideWave * this.walkBlend));
      const cb = Math.cos(backArmSwing);
      const sb = Math.sin(backArmSwing);
      const bsOriginX = this.neck.x + 12.5 * uScale * sx;
      const bsOriginY = this.neck.y + 35.0 * uScale;
      pushQuadFromBasis(
        parts.backSleeve,
        bsOriginX,
        bsOriginY,
        cb * uScale * sx,
        sb * uScale,
        -sb * uScale * sx,
        cb * uScale,
        emptyBlend * 0.92
      );
    }

    // 3. Front Leg (`frontThigh` -> `frontBoot` -> `frontShin`, layered underneath the wide flowing sumi cloak!)
    pushBonePart(parts.frontThigh, ikF.hip, ikF.knee, this.thighLenRef);
    pushQuadFromBasis(parts.frontBoot, bootF.ankle.x, bootF.ankle.y, bootF.exX, bootF.exY, bootF.eyX, bootF.eyY, 1.0);
    pushBonePart(parts.frontShin, ikF.knee, ikF.ankle, this.shinLenRef);

    // 4. `cloakMesh`: `12 x 16` Deformable Water-Ink Quad Mesh (`Velocity Trail + Dual-Harmonic Wind + Stride Push`)!
    const cols = TRAVELER_PART_ATLAS_SPEC.cloakCols; // 12
    const rows = TRAVELER_PART_ATLAS_SPEC.cloakRows; // 16
    const cloak = parts.cloakMesh;
    const gridW = cols + 1;
    const cloakGridX = new Float32Array(gridW * (rows + 1));
    const cloakGridY = new Float32Array(gridW * (rows + 1));

    // Measure how far forward the leading knee pushes into the front lower cloak hem (`Stride Push`)
    const kneeFRelFwd = ((ikF.knee.x - px) * dir) / Math.max(1e-4, uScale);
    const kneeBRelFwd = ((ikB.knee.x - px) * dir) / Math.max(1e-4, uScale);
    const leadKneePushRef = clamp(Math.max(kneeFRelFwd, kneeBRelFwd) - 3.2, 0, 14.0);

    const gust = 0.80 + 0.20 * Math.sin(timeSec * 0.54 + this.neck.x * 0.004);
    let sampleBackTip = { x: 0, y: 0 };
    let sampleMidHem = { x: 0, y: 0 };
    let sampleFrontHem = { x: 0, y: 0 };
    let peakWindWorldPx = 0;
    let peakTrailWorldPx = 0;
    let peakStridePushWorldPx = 0;

    for (let ri = 0; ri <= rows; ri++) {
      const v = ri / rows;
      // Shoulder/collar zone (v <= 0.15) is anchored 100% to neck/shoulders (`w = 0`); hem reaches `w = 1.0`
      const tv = v <= 0.15 ? 0.0 : (v - 0.15) / 0.85;
      const w = tv <= 0.0 ? 0.0 : Math.pow(tv, 1.42);
      const trailWorldX = this.cloakPhysics.sampleTrailAtWeight(tv);
      if (ri === rows) peakTrailWorldPx = trailWorldX;

      for (let ci = 0; ci <= cols; ci++) {
        const u = ci / cols;
        const restLx = u * cloak.refW - cloak.pivotRefX;
        const restLy = v * cloak.refH - cloak.pivotRefY;

        // (a) Cold-river dual-harmonic breeze synchronized with Z5/Z6 reeds & weeping willows (`1.38 & 2.52 rad/s`)
        const wave1 = Math.sin(timeSec * 1.40 - tv * 2.35 + u * 1.80);
        const wave2 = Math.sin(timeSec * 2.54 - tv * 3.75 - u * 2.35 + 1.05);
        const windWorldX = (-0.48 + (wave1 * 0.68 + wave2 * 0.32) * 1.85) * gust * this.scale * w;

        // Subtle internal vertical fold accordion breathing across the 12 columns
        const foldRippleRefX =
          Math.sin(timeSec * 1.95 + u * 4.4 - tv * 2.2) * 1.65 * w * Math.sin(Math.PI * u);

        // (b) Leading-leg stride push on lower-front cloak skirt (`u > 0.44, v > 0.36`)
        const frontSkirtMask = smoothstep(0.44, 0.95, u) * smoothstep(0.36, 0.98, v);
        const stridePushWorldX = dir * leadKneePushRef * 0.56 * frontSkirtMask * uScale;
        const stridePushWorldY = -leadKneePushRef * 0.15 * frontSkirtMask * uScale;

        const totalDx = trailWorldX + windWorldX + stridePushWorldX;
        // Arc-length cloth rise prevents vertical rubber-stretching when the hem billows!
        const arcLiftWorldY =
          -Math.min(2.8 * this.scale, (totalDx * totalDx) / Math.max(7.0, 25.0 * this.scale)) * w +
          Math.sin(timeSec * 2.54 + u * 3.1) * 0.22 * this.scale * w;

        const wx = this.neck.x + (restLx + foldRippleRefX) * uScale * sx + totalDx;
        const wy = this.neck.y + restLy * uScale + arcLiftWorldY + stridePushWorldY;

        const gIdx = ri * gridW + ci;
        cloakGridX[gIdx] = wx;
        cloakGridY[gIdx] = wy;

        if (ri === rows) {
          if (ci === 0) {
            sampleBackTip = { x: wx, y: wy };
            peakWindWorldPx = windWorldX;
          } else if (ci === 6) {
            sampleMidHem = { x: wx, y: wy };
          } else if (ci === cols) {
            sampleFrontHem = { x: wx, y: wy };
            peakStridePushWorldPx = stridePushWorldX;
          }
        }
      }
    }

    for (let ri = 0; ri < rows; ri++) {
      const v0 = cloak.v0 + (ri / rows) * (cloak.v1 - cloak.v0);
      const v1 = cloak.v0 + ((ri + 1) / rows) * (cloak.v1 - cloak.v0);
      for (let ci = 0; ci < cols; ci++) {
        const u0 = cloak.u0 + (ci / cols) * (cloak.u1 - cloak.u0);
        const u1 = cloak.u0 + ((ci + 1) / cols) * (cloak.u1 - cloak.u0);

        const i00 = ri * gridW + ci;
        const i10 = i00 + 1;
        const i01 = i00 + gridW;
        const i11 = i01 + 1;

        pushVertex(cloakGridX[i00], cloakGridY[i00], u0, v0, 1.0);
        pushVertex(cloakGridX[i10], cloakGridY[i10], u1, v0, 1.0);
        pushVertex(cloakGridX[i01], cloakGridY[i01], u0, v1, 1.0);

        pushVertex(cloakGridX[i01], cloakGridY[i01], u0, v1, 1.0);
        pushVertex(cloakGridX[i10], cloakGridY[i10], u1, v0, 1.0);
        pushVertex(cloakGridX[i11], cloakGridY[i11], u1, v1, 1.0);
      }
    }

    // 5. `hoodHead`: Sculpted Scholar Hood & Collar (seamless overlap onto `cloakMesh` shoulder with subtle poise nod)
    const headNod =
      0.016 * this.walkBlend + 0.010 * Math.sin(timeSec * 1.45) + 0.008 * Math.sin(this.walkPhase * Math.PI * 4) * this.walkBlend;
    const ch = Math.cos(headNod);
    const sh = Math.sin(headNod);
    pushQuadFromBasis(
      parts.hoodHead,
      this.neck.x,
      this.neck.y,
      ch * uScale * sx,
      sh * uScale,
      -sh * uScale * sx,
      ch * uScale,
      1.0
    );

    // 6. Front Arm: Emptyhand Draped Wide Sleeve (`frontArmEmpty`) <-> Bamboo Staff + Pendulum Cinnabar Lantern!
    const shoulderX = this.neck.x + 0.5 * uScale * sx;
    const shoulderY = this.neck.y + 27.0 * uScale;

    if (emptyBlend > 0.005) {
      const emptySwing =
        0.11 * this.strideWave * this.walkBlend + 0.018 * Math.sin(timeSec * 1.65 + 0.7);
      const ce = Math.cos(emptySwing);
      const se = Math.sin(emptySwing);
      pushQuadFromBasis(
        parts.frontArmEmpty,
        shoulderX,
        shoulderY,
        ce * uScale * sx,
        se * uScale,
        -se * uScale * sx,
        ce * uScale,
        emptyBlend
      );
    }

    let hookWorld = { x: shoulderX + sx * 26.0 * this.scale, y: shoulderY - 3.0 * this.scale };
    let lanternWorldCenter = { x: hookWorld.x, y: hookWorld.y + 14.0 * this.scale };

    if (this.lanternCarryBlend > 0.005) {
      const staff = parts.frontArmStaff;
      const lantern = parts.handheldLantern;

      // Subtle forearm + bamboo-rod carry sway (`±1.6 deg`)
      const armPitch =
        -0.026 * this.strideWave * this.walkBlend +
        0.013 * Math.sin(timeSec * 1.78 + 0.3) +
        (1.0 - this.lanternCarryBlend) * 0.22; // gently lowers arm while hanging lantern!
      const ca = Math.cos(armPitch);
      const sa = Math.sin(armPitch);
      const armExX = ca * uScale * sx;
      const armExY = sa * uScale;
      const armEyX = -sa * uScale * sx;
      const armEyY = ca * uScale;

      pushQuadFromBasis(staff, shoulderX, shoulderY, armExX, armExY, armEyX, armEyY, this.lanternCarryBlend);

      // Exact world coordinates of the bamboo rod tip suspension hook
      hookWorld = {
        x: shoulderX + staff.hookDxRef * armExX + staff.hookDyRef * armEyX,
        y: shoulderY + staff.hookDxRef * armExY + staff.hookDyRef * armEyY,
      };

      // Hanging Hexagonal Cinnabar Palace Lantern swings by true world-gravity pendulum angle `theta`!
      const theta = this.lanternPendulum.theta;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      // Downward vector along string: `(sinT, cosT)`; perpendicular horizontal vector: `(cosT * dir, -sinT * dir)`
      const lanEyX = sinT * uScale;
      const lanEyY = cosT * uScale;
      const lanExX = cosT * uScale * sx;
      const lanExY = -sinT * uScale * sx;

      pushQuadFromBasis(lantern, hookWorld.x, hookWorld.y, lanExX, lanExY, lanEyX, lanEyY, this.lanternCarryBlend);

      lanternWorldCenter = {
        x: hookWorld.x + sinT * lantern.lightCoreDyRef * uScale,
        y: hookWorld.y + cosT * lantern.lightCoreDyRef * uScale,
      };
    }

    this.vertexCount = ptr / RIG60_VERTEX_FLOATS;

    // Compute compact frame-to-frame motion signature across cloak, limbs & lantern for 60 FPS smoothness verification
    const stanceFoot = this._getStanceFoot();
    const swingFoot = this._getSwingFoot();

    return {
      rigMode: 'rig60fps',
      x: this.bodyPos.x,
      y: this.bodyPos.y,
      groundY: this.bodyPos.y,
      pelvis: { ...this.pelvis },
      neck: { ...this.neck },
      facing: dir,
      targetFacing: this.targetFacing,
      turnValue: this.turnValue,
      turnWidth,
      scale: this.scale,
      leanAngle: 0,
      walkPhase: this.walkPhase,
      walkBlend: this.walkBlend,
      strideWave: this.strideWave,
      stanceSide: this.stanceSide,
      stepPhase: this.swingT,
      isStepping: this.isStepping,
      isMoving: Boolean(activelyMoving || this.isStepping),
      justStepped,
      landedFoot,
      stepCount: this.stepCount,
      stancePinWorldDX: 0,
      pinnedDrawX: this.bodyPos.x,
      pinnedStanceFootWorldX: stanceFoot.x,
      bobOffsetY: rawPelvis.walkWaveY + rawPelvis.idleBreathY,
      stanceFootWorld: { ...stanceFoot },
      swingFootWorld: { ...swingFoot },
      footBackWorld: { ...this.footB },
      footFrontWorld: { ...this.footF },
      footLiftBackPx: this.liftB,
      footLiftFrontPx: this.liftF,
      legBack: { hip: ikB.hip, knee: ikB.knee, ankle: ikB.ankle },
      legFront: { hip: ikF.hip, knee: ikF.knee, ankle: ikF.ankle },
      cloakHemSample: {
        backTip: sampleBackTip,
        midHem: sampleMidHem,
        frontHem: sampleFrontHem,
        trailWorldPx: Number(peakTrailWorldPx.toFixed(4)),
        windWorldPx: Number(peakWindWorldPx.toFixed(4)),
        stridePushWorldPx: Number(peakStridePushWorldPx.toFixed(4)),
      },
      lanternAngleRad: this.lanternPendulum.theta,
      lanternAngularVel: this.lanternPendulum.omega,
      lanternHookWorld: hookWorld,
      lanternWorldCenter,
      lanternCarryBlend: this.lanternCarryBlend,
      vertexCount: this.vertexCount,
      worldBounds: {
        leftX: Math.min(this.neck.x - 52 * uScale, sampleBackTip.x - 4, this.footB.x - 10, this.footF.x - 10),
        topY: this.neck.y - 70 * uScale,
        rightX: Math.max(this.neck.x + 52 * uScale, sampleFrontHem.x + 4, this.footB.x + 10, this.footF.x + 10),
        bottomY: Math.max(this.footB.y, this.footF.y) + 2,
      },
    };
  }
}

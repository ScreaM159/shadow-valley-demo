// Pure 2D Analytical Two-Bone Law-of-Cosines IK, Continuous Hermite Heel-to-Toe Gait & 4-Node Spring Cloak
// (`SPEC_v7_polish_cinematic.md` Section 2 — zero DOM dependencies, shared by Node tests & Canvas)
//
// Geometric & Kinematic Guarantees:
//  - World-locked planted foot: `maxPlantedFootSlip === 0.0` throughout stance
//  - Tall, poised straight-leg proportion: `hipToAnkle / (L1 + L2) >= 0.95` across standing & walking
//  - Smooth start/stop inertia (`0.18s` accel, `0.22s` decel) + settle-to-stand (never frozen mid-stride!)
//  - Continuous Cubic Hermite swing curve (`dx/dt = 0` at liftoff & touchdown) + Heel-to-Toe foot roll
//  - Continuous sinusoidal pelvis height wave + smooth handoff damping (zero foot-swap jerk!)
//  - 4-node spring-damper physical chain (`CloakSpringChain2D`) driving the sumi rain-cloak hem

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function hermite01(x) {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

export function quintic01(x) {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Smooth start (`0.18s`) & stop/arrival (`0.22s`) velocity ratio integrator (`speedRatio ∈ [0, 1]`).
 */
export function stepWalkSpeedRatio(
  currentRatio,
  { wantsMove = false, remainingDistPx = Infinity, maxSpeedPx = 68, dt = 1 / 60, accelSec = 0.18, decelSec = 0.22 } = {}
) {
  if (dt <= 0) return clamp(currentRatio, 0, 1);
  let target = wantsMove ? 1 : 0;
  if (wantsMove && Number.isFinite(remainingDistPx)) {
    const brakeDist = Math.max(4.0, 0.55 * maxSpeedPx * decelSec);
    if (remainingDistPx < brakeDist) {
      // Smooth arrival ease down to a gentle 0.22 creep so arrival lands cleanly without abrupt snap
      target = clamp(0.20 + 0.80 * (remainingDistPx / brakeDist), 0.20, 1.0);
    }
  }

  if (target > currentRatio) {
    return clamp(currentRatio + dt / Math.max(0.04, accelSec), 0, target);
  }
  return clamp(currentRatio - dt / Math.max(0.04, decelSec), target, 1);
}

/**
 * Analytical 2D Two-Bone (Thigh-Knee-Shin) Law-of-Cosines Inverse Kinematics.
 * Canvas 2D coordinate convention: +x = right, +y = down.
 */
export function solveTwoBoneIK2D(hip, ankle, L1, L2, facing = 1) {
  const hx = hip.x;
  const hy = hip.y;
  const ax = ankle.x;
  const ay = ankle.y;

  const dx = ax - hx;
  const dy = ay - hy;
  const dist = Math.hypot(dx, dy);

  const dirSign = facing >= 0 ? 1 : -1;
  const ux = dist > 1e-8 ? dx / dist : 0;
  const uy = dist > 1e-8 ? dy / dist : 1;

  const maxReach = L1 + L2;
  const minReach = Math.abs(L1 - L2);

  if (dist >= maxReach - 1e-9) {
    return {
      hip: { x: hx, y: hy },
      knee: { x: hx + ux * L1, y: hy + uy * L1 },
      ankle: { x: hx + ux * maxReach, y: hy + uy * maxReach },
      L1,
      L2,
      clamped: dist > maxReach + 1e-6,
      reachDist: dist,
      extensionRatio: 1.0,
    };
  }

  if (dist <= minReach + 1e-9) {
    const sign2 = L1 >= L2 ? -1 : 1;
    return {
      hip: { x: hx, y: hy },
      knee: { x: hx + ux * L1, y: hy + uy * L1 },
      ankle: { x: hx + ux * (L1 + sign2 * L2), y: hy + uy * (L1 + sign2 * L2) },
      L1,
      L2,
      clamped: dist < minReach - 1e-6,
      reachDist: dist,
      extensionRatio: minReach / Math.max(1e-8, maxReach),
    };
  }

  const cosTheta = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));

  const nx = dirSign * uy;
  const ny = -dirSign * ux;

  const kx = hx + ux * (L1 * cosTheta) + nx * (L1 * sinTheta);
  const ky = hy + uy * (L1 * cosTheta) + ny * (L1 * sinTheta);

  return {
    hip: { x: hx, y: hy },
    knee: { x: kx, y: ky },
    ankle: { x: ax, y: ay },
    L1,
    L2,
    clamped: false,
    reachDist: dist,
    extensionRatio: dist / maxReach,
  };
}

/**
 * Second-order driven damped pendulum integrator for the handheld cinnabar lantern.
 */
export class DampedPendulum2D {
  constructor({ omega0Sq = 34.0, damping = 4.2, maxAngle = 0.46 } = {}) {
    this.omega0Sq = omega0Sq;
    this.damping = damping;
    this.maxAngle = maxAngle;
    this.theta = 0;
    this.omega = 0;
  }

  reset(theta = 0, omega = 0) {
    this.theta = theta;
    this.omega = omega;
  }

  impulse(deltaOmega) {
    this.omega = clamp(this.omega + deltaOmega, -4.5, 4.5);
  }

  step(dt, { accelX = 0, timeSec = 0, breezeAmp = 0.044 } = {}) {
    if (dt <= 0) return this.theta;
    const subSteps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / subSteps;
    const windAngle =
      breezeAmp * Math.sin(timeSec * 1.65 + 0.4) +
      breezeAmp * 0.45 * Math.sin(timeSec * 3.15 + 1.9);
    const drive = clamp(accelX * 0.026, -11, 11);

    for (let i = 0; i < subSteps; i++) {
      const alpha =
        -this.omega0Sq * Math.sin(this.theta - windAngle) -
        this.damping * this.omega -
        drive * Math.cos(this.theta);
      this.omega += alpha * h;
      this.theta += this.omega * h;
      if (Math.abs(this.theta) > this.maxAngle) {
        this.theta = Math.sign(this.theta) * this.maxAngle;
        this.omega *= -0.25;
      }
    }
    return this.theta;
  }
}

/**
 * 4-Segment Spring-Damper Physical Chain for the Sumi Straw/Scholar Rain-Cloak (`4 段弹簧链蓑衣披风`).
 * Node 0 is pinned at the neck; Nodes 1..4 cascade down to the lower-thigh hem with whip inertia,
 * gentle stop-oscillation回荡, and mountain rain-breeze breathing.
 */
export class CloakSpringChain2D {
  constructor() {
    this.count = 4;
    this.offsetX = new Float64Array(4); // normalized scale=1 horizontal displacement (px)
    this.velX = new Float64Array(4);
    this.liftY = new Float64Array(4);
  }

  reset() {
    this.offsetX.fill(0);
    this.velX.fill(0);
    this.liftY.fill(0);
  }

  step(dt, { normVx = 0, normAx = 0, facing = -1, strideWave = 0, timeSec = 0 } = {}) {
    if (dt <= 0) return this.getSnapshot();
    const subSteps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / subSteps;

    const stiffUp = [78.0, 62.0, 48.0, 38.0];
    const stiffDown = [22.0, 18.0, 14.0, 0.0];
    const damp = [10.5, 9.0, 7.6, 6.4];
    const dragGain = [0.014, 0.028, 0.045, 0.064];
    const inertiaGain = [0.0022, 0.0045, 0.0072, 0.0102];
    const maxDisp = [1.8, 3.6, 5.8, 8.2];

    // Subtle rain-wind blowing gently down-left (`-x`) plus organic breathing gusts
    const breezeBase =
      -0.38 +
      0.52 * Math.sin(timeSec * 1.55 + 0.3) +
      0.26 * Math.sin(timeSec * 2.85 + 1.7);

    for (let stepIdx = 0; stepIdx < subSteps; stepIdx++) {
      for (let i = 0; i < 4; i++) {
        const prevX = i === 0 ? 0 : this.offsetX[i - 1];
        const curX = this.offsetX[i];
        const nextX = i < 3 ? this.offsetX[i + 1] : curX;

        const springForce =
          stiffUp[i] * (prevX - curX) +
          (i < 3 ? stiffDown[i] * (nextX - curX) : 0) -
          12.0 * curX;

        // Aerodynamic trail behind velocity + takeoff backward billow + subtle stride flutter + mountain breeze
        const windWave =
          breezeBase * (0.28 + i * 0.32) +
          0.24 * (i + 1) * Math.sin(timeSec * 2.3 - i * 0.65);
        const walkFlutter = strideWave * (0.18 + i * 0.22) * -facing;
        const driveForce =
          clamp(-normVx * dragGain[i], -3.6, 3.6) * 28.0 +
          clamp(-normAx * inertiaGain[i], -4.2, 4.2) * 24.0 +
          (windWave + walkFlutter) * 18.0;

        const acc = springForce + driveForce - damp[i] * this.velX[i];
        this.velX[i] += acc * h;
        this.offsetX[i] = clamp(curX + this.velX[i] * h, -maxDisp[i], maxDisp[i]);
        this.liftY[i] = clamp(Math.abs(this.offsetX[i]) * (0.08 + i * 0.045), 0, 1.8);
      }
    }

    return this.getSnapshot();
  }

  getSnapshot() {
    return [
      { dx: 0, dy: 0 },
      { dx: this.offsetX[0], dy: -this.liftY[0] },
      { dx: this.offsetX[1], dy: -this.liftY[1] },
      { dx: this.offsetX[2], dy: -this.liftY[2] },
      { dx: this.offsetX[3], dy: -this.liftY[3] },
    ];
  }
}

/**
 * Compute smooth Heel-to-Toe foot pitch angle (radians in Canvas +x right, +y down coordinates).
 *  - Early swing (`t ∈ [0, 0.42]`): soft toe push-off (`+dir * 0.18`)
 *  - Late swing (`t ∈ [0.45, 1.0]`): heel-strike dorsiflexion (`-dir * 0.21` toe tilted up), settling flat (`0`) at `t = 1.0`!
 */
function computeSwingFootPitch(t, dir) {
  if (t < 0.43) {
    const u = t / 0.43;
    return dir * 0.175 * Math.sin(Math.PI * u);
  }
  const u = (t - 0.43) / 0.57;
  return -dir * 0.215 * Math.sin(Math.PI * u);
}

/**
 * Continuous Dual-Foot Hermite Gait State Machine with 0.0px Planted Slip, Straight Legs & 4-Node Spring Cloak.
 */
export class TravelerGaitMachine {
  constructor({
    baseL1 = 12.2,
    baseL2 = 12.2,
    baseBootHeight = 1.8,
    standingHipRatio = 0.980,
    baseStanceOffsetPx = 3.0,
    baseStepTriggerAheadPx = 0.25,
    baseStepTriggerDistPx = 3.6,
    baseStepLeadPx = 5.8,
    stepDurationSec = 0.205,
  } = {}) {
    this.baseL1 = baseL1;
    this.baseL2 = baseL2;
    this.baseBootHeight = baseBootHeight;
    this.standingHipRatio = standingHipRatio;
    this.baseStanceOffsetPx = baseStanceOffsetPx;
    this.baseStepTriggerAheadPx = baseStepTriggerAheadPx;
    this.baseStepTriggerDistPx = baseStepTriggerDistPx;
    this.baseStepLeadPx = baseStepLeadPx;
    this.stepDurationSec = stepDurationSec;

    this.scale = 1.0;
    this.footL = { x: 0, y: 0 };
    this.footR = { x: 0, y: 0 };
    this.footPitchL = 0;
    this.footPitchR = 0;
    this.planted = 'L'; // 'L' | 'R'

    this.isStepping = false;
    this.isSettling = false;
    this.swingT = 0;
    this.activeStepDuration = stepDurationSec;
    this.swingFrom = { x: 0, y: 0 };
    this.swingTo = { x: 0, y: 0 };

    this.bodyPos = { x: 0, y: 0 };
    this.pelvis = { x: 0, y: 0 };
    this.pelvisSmoothOffset = { x: 0, y: 0 };
    this.moveBlend = 0;
    this.strideWave = 0;
    this.facing = -1;
    this.leanAngle = 0;
    this.cloakSway = 0;

    this.cloakChain = new CloakSpringChain2D();
    this.lanternPendulum = new DampedPendulum2D();
    this.prevBodyVx = 0;

    this.footprints = [];
    this.stepCount = 0;
  }

  /**
   * Place the traveler cleanly in a tall, straight-legged stance (`3px` front-back foot offset) at `centerPt`.
   */
  placeAt(centerPt, facing = -1, sampleOffsetFn = null, scale = 1.0) {
    const dir = facing >= 0 ? 1 : -1;
    this.facing = dir;
    this.scale = clamp(scale, 0.35, 6.0);
    this.bodyPos = { x: centerPt.x, y: centerPt.y };

    const halfStance = 0.5 * this.baseStanceOffsetPx * this.scale;
    const backPt = sampleOffsetFn
      ? sampleOffsetFn(-halfStance * dir)
      : { x: centerPt.x - halfStance * dir, y: centerPt.y };
    const frontPt = sampleOffsetFn
      ? sampleOffsetFn(halfStance * dir)
      : { x: centerPt.x + halfStance * dir, y: centerPt.y };

    this.footL = { x: backPt.x, y: backPt.y };
    this.footR = { x: frontPt.x, y: frontPt.y };
    this.footPitchL = 0;
    this.footPitchR = 0;
    this.planted = 'R';
    this.isStepping = false;
    this.isSettling = false;
    this.swingT = 0;
    this.activeStepDuration = this.stepDurationSec;
    this.swingFrom = { ...this.footL };
    this.swingTo = { ...this.footL };
    this.pelvisSmoothOffset = { x: 0, y: 0 };
    this.moveBlend = 0;
    this.strideWave = 0;
    this.leanAngle = dir * 0.022;
    this.cloakSway = 0;
    this.prevBodyVx = 0;
    this.cloakChain.reset();
    this.lanternPendulum.reset(0, 0);

    return this._solvePelvisAndIK();
  }

  getPlantedFoot() {
    return this.planted === 'L' ? this.footL : this.footR;
  }

  getSwingFoot() {
    return this.planted === 'L' ? this.footR : this.footL;
  }

  _beginStride(targetPt, durationSec, isSettling = false) {
    const swingFoot = this.getSwingFoot();
    this.isStepping = true;
    this.isSettling = isSettling;
    this.swingT = 0;
    this.activeStepDuration = Math.max(0.11, durationSec);
    this.swingFrom = { x: swingFoot.x, y: swingFoot.y };
    this.swingTo = { x: targetPt.x, y: targetPt.y };
  }

  /**
   * Advance the continuous Hermite straight-leg gait machine by `dt` seconds.
   */
  update(
    dt,
    {
      bodyPos,
      scale = this.scale,
      isMoving,
      moveDir = { x: -1, y: 0 },
      facing,
      sampleAheadFn,
      timeSec = 0,
    }
  ) {
    const prevBodyX = this.bodyPos.x;
    const prevBodyY = this.bodyPos.y;

    this.bodyPos = { x: bodyPos.x, y: bodyPos.y };
    this.scale = clamp(scale, 0.35, 6.0);
    const s = this.scale;

    if (facing !== undefined && facing !== 0) {
      this.facing = facing > 0 ? 1 : -1;
    } else if (isMoving && Math.abs(moveDir.x) > 0.08) {
      this.facing = moveDir.x > 0 ? 1 : -1;
    }

    const safeDt = Math.max(1e-4, dt);
    const vx = dt > 1e-5 ? (this.bodyPos.x - prevBodyX) / safeDt : 0;
    const vy = dt > 1e-5 ? (this.bodyPos.y - prevBodyY) / safeDt : 0;
    const speed = Math.hypot(vx, vy);
    const normSpeed = speed / Math.max(0.45, s);
    const accelX = dt > 1e-5 ? (vx - this.prevBodyVx) / safeDt : 0;
    this.prevBodyVx = vx;

    // Smooth 0.18s accel / 0.22s decel locomotion blend
    if (dt > 0) {
      if (isMoving && normSpeed > 1.5) {
        this.moveBlend = clamp(this.moveBlend + dt / 0.18, 0, 1);
      } else {
        this.moveBlend = clamp(this.moveBlend - dt / 0.22, 0, 1);
      }
    }

    if (dt > 0 && this.footprints.length > 0) {
      for (let i = this.footprints.length - 1; i >= 0; i--) {
        this.footprints[i].age += dt;
        if (this.footprints[i].age >= this.footprints[i].maxAge) {
          this.footprints.splice(i, 1);
        }
      }
    }

    let justStepped = false;
    let landedFoot = null;

    const triggerAhead = this.baseStepTriggerAheadPx * s;
    const triggerDist = this.baseStepTriggerDistPx * s;
    // Dynamic stride lead scales smoothly with current damped speed (`0.18s` ramp-up, `0.22s` ramp-down)
    const speedFactor = clamp(normSpeed / 68.0, 0.35, 1.08);
    const leadPx = this.baseStepLeadPx * s * (0.62 + 0.38 * speedFactor);
    const dynamicStepDur = clamp(this.stepDurationSec / clamp(speedFactor, 0.68, 1.15), 0.165, 0.255);

    if (!this.isStepping) {
      const plantedFoot = this.getPlantedFoot();
      const swingFoot = this.getSwingFoot();

      if (isMoving && normSpeed > 1.0) {
        const ahead =
          (this.bodyPos.x - plantedFoot.x) * moveDir.x +
          (this.bodyPos.y - plantedFoot.y) * moveDir.y;
        const swingBehind =
          (this.bodyPos.x - swingFoot.x) * moveDir.x +
          (this.bodyPos.y - swingFoot.y) * moveDir.y;
        const distFromPlanted = Math.hypot(
          this.bodyPos.x - plantedFoot.x,
          this.bodyPos.y - plantedFoot.y
        );

        if ((ahead >= triggerAhead && swingBehind >= 1.1 * s) || distFromPlanted >= triggerDist) {
          const targetPt = sampleAheadFn
            ? sampleAheadFn(leadPx)
            : {
                x: this.bodyPos.x + moveDir.x * leadPx,
                y: this.bodyPos.y + moveDir.y * leadPx,
              };
          this._beginStride(targetPt, dynamicStepDur, false);
        }
      } else if (!isMoving && dt > 0) {
        // Settle any wide or stacked stopped stride back into crisp `3px` upright idle stance (`绝不急停卡在半空或劈叉姿势`)
        const footSpread = Math.hypot(this.footR.x - this.footL.x, this.footR.y - this.footL.y);
        const targetSpread = this.baseStanceOffsetPx * s;
        if (footSpread > Math.max(4.15 * s, targetSpread * 1.38) || footSpread < Math.min(1.6 * s, targetSpread * 0.53)) {
          const plantedAheadOfBody = (plantedFoot.x - this.bodyPos.x) * this.facing;
          const settleLeadFromBody =
            plantedAheadOfBody > 0.2 * s
              ? plantedAheadOfBody - targetSpread
              : plantedAheadOfBody + targetSpread;
          const settlePt = sampleAheadFn
            ? sampleAheadFn(settleLeadFromBody)
            : {
                x:
                  plantedFoot.x +
                  this.facing * (plantedAheadOfBody > 0.2 * s ? -targetSpread : targetSpread),
                y: plantedFoot.y,
              };
          const dSettle = Math.hypot(settlePt.x - swingFoot.x, settlePt.y - swingFoot.y);
          if (dSettle > 0.6 * s) {
            this._beginStride(settlePt, 0.175, true);
          }
        }
      }
    } else if (!isMoving && !this.isSettling) {
      // Player released movement mid-stride: smoothly redirect landing target to natural `3px` stance straddling body!
      this.isSettling = true;
      const plantedFoot = this.getPlantedFoot();
      const targetSpread = this.baseStanceOffsetPx * s;
      const plantedAheadOfBody = (plantedFoot.x - this.bodyPos.x) * this.facing;
      const settleLeadFromBody =
        plantedAheadOfBody > 0.2 * s
          ? plantedAheadOfBody - targetSpread
          : plantedAheadOfBody + targetSpread;
      const compactPt = sampleAheadFn
        ? sampleAheadFn(settleLeadFromBody)
        : {
            x:
              plantedFoot.x +
              this.facing * (plantedAheadOfBody > 0.2 * s ? -targetSpread : targetSpread),
            y: plantedFoot.y,
          };
      const blendRemain = 1 - hermite01(this.swingT);
      this.swingTo = {
        x: this.swingTo.x * (1 - blendRemain) + compactPt.x * blendRemain,
        y: this.swingTo.y * (1 - blendRemain) + compactPt.y * blendRemain,
      };
    }

    if (this.isStepping && dt > 0) {
      const rawNextT = this.swingT + dt / this.activeStepDuration;

      if (rawNextT >= 1 - 1e-9) {
        const swingSide = this.planted === 'L' ? 'R' : 'L';
        const exactLand = { x: this.swingTo.x, y: this.swingTo.y };
        const prevPelvis = { ...this.pelvis };

        if (swingSide === 'L') {
          this.footL = exactLand;
          this.footPitchL = 0;
        } else {
          this.footR = exactLand;
          this.footPitchR = 0;
        }

        this.footprints.push({
          x: exactLand.x,
          y: exactLand.y,
          scale: s,
          side: swingSide,
          age: 0,
          maxAge: 2.6,
        });
        if (this.footprints.length > 28) {
          this.footprints.shift();
        }

        this.planted = swingSide;
        this.isStepping = false;
        this.isSettling = false;
        this.swingT = 0;
        this.stepCount += 1;
        justStepped = true;
        landedFoot = exactLand;

        // Measure raw un-smoothed pelvis at new planted foot so we can damp out 100% of swap discontinuity!
        const rawAfterSwap = this._computeRawTargetPelvis();
        this.pelvisSmoothOffset = {
          x: clamp(prevPelvis.x - rawAfterSwap.x, -2.4 * s, 2.4 * s),
          y: clamp(prevPelvis.y - rawAfterSwap.y, -1.8 * s, 1.8 * s),
        };

        // Continuous Dual-Foot Phase Handoff: if still moving steadily, immediately begin the opposite foot's
        // Hermite swing (`dx/dt = 0` at `t = 0`), eliminating any dead-frame pause between steps!
        const nextSwingFoot = this.getSwingFoot();
        const nextBehind =
          (this.bodyPos.x - nextSwingFoot.x) * moveDir.x +
          (this.bodyPos.y - nextSwingFoot.y) * moveDir.y;
        if (isMoving && normSpeed > 10.0 && nextBehind >= 0.8 * s) {
          const nextTarget = sampleAheadFn
            ? sampleAheadFn(leadPx)
            : {
                x: this.bodyPos.x + moveDir.x * leadPx,
                y: this.bodyPos.y + moveDir.y * leadPx,
              };
          this._beginStride(nextTarget, dynamicStepDur, false);
          const carryT = clamp(rawNextT - 1.0, 0, 0.25);
          this.swingT = carryT;
        }
      } else {
        this.swingT = rawNextT;
      }

      if (this.isStepping) {
        const t = this.swingT;
        const swingSide = this.planted === 'L' ? 'R' : 'L';
        // Cubic Hermite horizontal curve (`3t^2 - 2t^3`): zero velocity at liftoff (t=0) and touchdown (t=1)!
        const easeH = hermite01(t);

        const bx = this.swingFrom.x + (this.swingTo.x - this.swingFrom.x) * easeH;
        const by = this.swingFrom.y + (this.swingTo.y - this.swingFrom.y) * easeH;

        const dyStep = this.swingTo.y - this.swingFrom.y;
        const uphillStepBoost = clamp(-dyStep * 0.28, 0, 1.8 * s);
        const settleScale = this.isSettling ? 0.58 : 1.0;
        const bellMid = Math.pow(Math.sin(Math.PI * t), 1.65) * (1 - 0.36 * t);
        const lift = (2.85 * s + uphillStepBoost) * bellMid * settleScale;

        const swingPitch = computeSwingFootPitch(t, this.facing) * settleScale;

        // Mutate ONLY the swing foot — NEVER the planted foot!
        if (swingSide === 'L') {
          this.footL = { x: bx, y: by - lift };
          this.footPitchL = swingPitch;
          this.footPitchR *= Math.exp(-dt * 18);
        } else {
          this.footR = { x: bx, y: by - lift };
          this.footPitchR = swingPitch;
          this.footPitchL *= Math.exp(-dt * 18);
        }
      }
    } else if (!this.isStepping && dt > 0) {
      const decay = Math.exp(-dt * 18);
      this.footPitchL *= decay;
      this.footPitchR *= decay;
    }

    // Decay pelvis handoff smoothing residual
    if (dt > 0) {
      const pDecay = Math.exp(-dt * 22);
      this.pelvisSmoothOffset.x *= pDecay;
      this.pelvisSmoothOffset.y *= pDecay;
    }

    // Continuous signed alternating arm/stride wave (`[-1, +1]`)
    const targetWave = this.isStepping
      ? (this.planted === 'L' ? 1 : -1) * Math.sin(Math.PI * this.swingT) * (this.isSettling ? 0.45 : 1.0)
      : 0;
    const waveBlend = dt > 0 ? 1 - Math.exp(-dt * 18) : 1;
    this.strideWave += (targetWave - this.strideWave) * waveBlend;

    // Smooth torso forward lean interpolation (accompanies 0.18s start accel & 0.22s stop decel)
    const uphillRatio = speed > 1.0 ? clamp(-vy / Math.max(1, speed), -0.75, 0.75) : 0;
    const targetLean =
      this.facing *
      (0.016 +
        0.026 * this.moveBlend +
        Math.max(0, uphillRatio) * 0.062 * this.moveBlend -
        Math.max(0, -uphillRatio) * 0.014 * this.moveBlend);
    const leanBlend = dt > 0 ? 1 - Math.exp(-dt * 11) : 1;
    this.leanAngle += (targetLean - this.leanAngle) * leanBlend;

    const normVx = vx / Math.max(0.5, s);
    const normAx = accelX / Math.max(0.5, s);
    const cloakNodes = this.cloakChain.step(dt, {
      normVx,
      normAx,
      facing: this.facing,
      strideWave: this.strideWave,
      timeSec,
    });
    this.cloakSway = clamp(cloakNodes[4].dx / 9.5, -0.45, 0.45);

    this.lanternPendulum.step(dt, { accelX: normAx, timeSec });

    const pose = this._solvePelvisAndIK(cloakNodes);
    return {
      ...pose,
      justStepped,
      landedFoot,
    };
  }

  _computeRawTargetPelvis() {
    const s = this.scale;
    const L1 = this.baseL1 * s;
    const L2 = this.baseL2 * s;
    const legLen = L1 + L2;
    const bootH = this.baseBootHeight * s;

    const plantedFoot = this.getPlantedFoot();
    const plantedAnkle = { x: plantedFoot.x, y: plantedFoot.y - bootH };

    const maxHorizOverhang = 0.24 * legLen;
    const dx = clamp(this.bodyPos.x - plantedAnkle.x, -maxHorizOverhang, maxHorizOverhang);
    const uphillLift = clamp((plantedFoot.y - this.bodyPos.y) / Math.max(1, 4.0 * s), 0, 1);

    // Continuous smooth sinusoidal vertical gait wave: vaults gently at mid-stance (`t = 0.5`),
    // softens gracefully at double-support (`t = 0, 1`), staying tall & straight (`>= 0.974`)!
    const sineBounce = this.isStepping ? Math.sin(Math.PI * this.swingT) : 0.45;
    const targetPlantedRatio = clamp(
      0.975 + 0.011 * sineBounce + 0.005 * uphillLift,
      0.972,
      0.991
    );
    const targetDist = targetPlantedRatio * legLen;
    const dy = Math.sqrt(Math.max(0.5 * legLen * legLen, targetDist * targetDist - dx * dx));

    return {
      x: plantedAnkle.x + dx,
      y: plantedAnkle.y - dy,
    };
  }

  _solvePelvisAndIK(cloakNodes = null) {
    const s = this.scale;
    const L1 = this.baseL1 * s;
    const L2 = this.baseL2 * s;
    const legLen = L1 + L2;
    const bootH = this.baseBootHeight * s;

    const plantedFoot = this.getPlantedFoot();
    const otherFoot = this.getSwingFoot();
    const plantedAnkle = { x: plantedFoot.x, y: plantedFoot.y - bootH };
    const otherAnkle = { x: otherFoot.x, y: otherFoot.y - bootH };

    const rawPelvis = this._computeRawTargetPelvis();
    let px = rawPelvis.x + this.pelvisSmoothOffset.x;
    let py = rawPelvis.y + this.pelvisSmoothOffset.y;

    // Enforce strict straight-leg & zero-slip annulus `[0.960, 0.992] * legLen` around `plantedAnkle`
    const maxHorizOverhang = 0.25 * legLen;
    const clampedDx = clamp(px - plantedAnkle.x, -maxHorizOverhang, maxHorizOverhang);
    const rawDy = Math.max(0.91 * legLen, plantedAnkle.y - py);
    const curDist = Math.hypot(clampedDx, rawDy);
    const minPlantedReach = 0.960 * legLen;
    const maxSafeReach = 0.9925 * legLen;
    const targetReach = clamp(curDist, minPlantedReach, maxSafeReach);
    const clampedDy = Math.sqrt(Math.max(0.5 * legLen * legLen, targetReach * targetReach - clampedDx * clampedDx));
    px = plantedAnkle.x + clampedDx;
    py = plantedAnkle.y - clampedDy;

    if (!this.isStepping) {
      const dOther = Math.hypot(px - otherAnkle.x, py - otherAnkle.y);
      if (dOther > maxSafeReach && dOther > 1e-6) {
        const ratio = maxSafeReach / dOther;
        const candX = otherAnkle.x + (px - otherAnkle.x) * ratio;
        const candY = otherAnkle.y + (py - otherAnkle.y) * ratio;
        const candPlanted = Math.hypot(candX - plantedAnkle.x, candY - plantedAnkle.y);
        if (candPlanted >= 0.962 * legLen && candPlanted <= maxSafeReach) {
          px = candX;
          py = candY;
        } else {
          // Steep stair toe-off: lift ONLY the unplanted trailing foot along the leg chord so planted knee never squats
          const ux = (otherAnkle.x - px) / dOther;
          const uy = (otherAnkle.y - py) / dOther;
          const liftedAnkleX = px + ux * maxSafeReach;
          const liftedAnkleY = py + uy * maxSafeReach;
          if (this.planted === 'L') {
            this.footR = { x: liftedAnkleX, y: liftedAnkleY + bootH };
          } else {
            this.footL = { x: liftedAnkleX, y: liftedAnkleY + bootH };
          }
        }
      }
    }

    this.pelvis = { x: px, y: py };

    const ankleL = { x: this.footL.x, y: this.footL.y - bootH };
    const ankleR = { x: this.footR.x, y: this.footR.y - bootH };

    const legL = solveTwoBoneIK2D(this.pelvis, ankleL, L1, L2, this.facing);
    const legR = solveTwoBoneIK2D(this.pelvis, ankleR, L1, L2, this.facing);

    const plantedLeg = this.planted === 'L' ? legL : legR;
    const supportGroundY = plantedFoot.y;
    const hipHeight = supportGroundY - this.pelvis.y;

    return {
      scale: s,
      pelvis: { ...this.pelvis },
      footL: { ...this.footL },
      footR: { ...this.footR },
      footPitchL: this.footPitchL,
      footPitchR: this.footPitchR,
      planted: this.planted,
      isStepping: this.isStepping,
      isSettling: this.isSettling,
      swingT: this.swingT,
      moveBlend: this.moveBlend,
      strideWave: this.strideWave,
      facing: this.facing,
      leanAngle: this.leanAngle,
      cloakSway: this.cloakSway,
      cloakNodes: cloakNodes || this.cloakChain.getSnapshot(),
      lanternAngle: this.lanternPendulum.theta,
      hipHeight,
      hipHeightRatio: hipHeight / legLen,
      plantedExtensionRatio: plantedLeg.extensionRatio,
      legL,
      legR,
    };
  }
}

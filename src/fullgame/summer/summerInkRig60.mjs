/**
 * 《影谷长卷》卷二 · 夏夜 Path B — 60 FPS 柔性可变形水墨披风旅人模块
 * (`src/fullgame/summer/summerInkRig60.mjs` — 移植并针对 60° 俯视 2D 全向漫步精调自 `src/pilot25d/inkRig60fps.mjs`)
 *
 * 核心特性：
 *  1. 60 FPS 12×16 柔性可变形水墨大氅网格（四阶弹簧垂摆波 + 双谐波荷风呼吸 + 前膝迈步顶氅变形）；
 *  2. 解析余弦定理双骨 IK 双腿 + 支撑脚世界坐标零滑步钉死 + 60° 俯视全向楼梯/石桥斜向步态适配；
 *  3. 二阶受驱阻尼单摆手持六角朱砂宫灯（启停回荡 + 挂灯/取灯 0.16s 袖袍平滑切换）；
 *  4. 60° 俯视建筑比例精调：身形高度 `53~59 px`（`1344×756` 舞台像素），精准贴合石阶、栏杆与水榭亭门；
 *  5. 欧氏倒角距离圆柱体积平滑法线贴图（`768×640`），驱动 WebGL2 流萤冷青 + 宫灯暖朱砂双色轮廓边缘光。
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hermite01(x) {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

function solveTwoBoneIK2D(hip, ankle, L1, L2, facing = 1) {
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
    };
  }
  if (dist <= minReach + 1e-9) {
    const sign2 = L1 >= L2 ? -1 : 1;
    return {
      hip: { x: hx, y: hy },
      knee: { x: hx + ux * L1, y: hy + uy * L1 },
      ankle: { x: hx + ux * (L1 + sign2 * L2), y: hy + uy * (L1 + sign2 * L2) },
    };
  }

  const cosTheta = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
  const nx = dirSign * uy;
  const ny = -dirSign * ux;

  return {
    hip: { x: hx, y: hy },
    knee: {
      x: hx + ux * (L1 * cosTheta) + nx * (L1 * sinTheta),
      y: hy + uy * (L1 * cosTheta) + ny * (L1 * sinTheta),
    },
    ankle: { x: ax, y: ay },
  };
}

export const RIG60_CANONICAL_HEIGHT_REF = 272.0;
export const RIG60_REF_TO_WORLD = (268.0 * 0.26) / RIG60_CANONICAL_HEIGHT_REF; // 69.68px at scale=1.0 -> 57.1px at scale=0.82
export const RIG60_VERTEX_FLOATS = 6; // [worldX, worldY, texU, texV, partAlpha, normalFlipX]

export const TRAVELER_PART_ATLAS_SPEC = Object.freeze({
  atlasWidth: 768,
  atlasHeight: 640,
  cloakCols: 12,
  cloakRows: 16,
  parts: Object.freeze({
    cloakMesh: Object.freeze({
      u0: 10 / 768, v0: 10 / 640, u1: 250 / 768, v1: 378 / 640,
      refW: 120.0, refH: 184.0, pivotRefX: 71.5, pivotRefY: 19.0,
    }),
    handheldLantern: Object.freeze({
      u0: 260 / 768, v0: 10 / 640, u1: 372 / 768, v1: 242 / 640,
      refW: 56.0, refH: 116.0, pivotRefX: 27.5, pivotRefY: 3.5,
      lightCoreDyRef: 56.5,
    }),
    frontThigh: Object.freeze({
      u0: 382 / 768, v0: 10 / 640, u1: 486 / 768, v1: 198 / 640,
      refW: 52.0, refH: 94.0, pivotRefX: 26.0, pivotRefY: 16.0, boneLenRef: 62.0,
    }),
    backThigh: Object.freeze({
      u0: 496 / 768, v0: 10 / 640, u1: 600 / 768, v1: 198 / 640,
      refW: 52.0, refH: 94.0, pivotRefX: 26.0, pivotRefY: 16.0, boneLenRef: 62.0,
    }),
    frontArmEmpty: Object.freeze({
      u0: 610 / 768, v0: 10 / 640, u1: 718 / 768, v1: 186 / 640,
      refW: 54.0, refH: 88.0, pivotRefX: 16.0, pivotRefY: 10.0,
    }),
    hoodHead: Object.freeze({
      u0: 10 / 768, v0: 388 / 640, u1: 178 / 768, v1: 556 / 640,
      refW: 84.0, refH: 84.0, pivotRefX: 41.5, pivotRefY: 69.0,
    }),
    frontArmStaff: Object.freeze({
      u0: 188 / 768, v0: 388 / 640, u1: 456 / 768, v1: 540 / 640,
      refW: 134.0, refH: 76.0, pivotRefX: 16.0, pivotRefY: 22.0,
      hookDxRef: 105.5, hookDyRef: -10.0,
    }),
    backSleeve: Object.freeze({
      u0: 466 / 768, v0: 388 / 640, u1: 558 / 768, v1: 520 / 640,
      refW: 46.0, refH: 66.0, pivotRefX: 8.0, pivotRefY: 10.0,
    }),
    frontShin: Object.freeze({
      u0: 568 / 768, v0: 388 / 640, u1: 632 / 768, v1: 512 / 640,
      refW: 32.0, refH: 62.0, pivotRefX: 16.0, pivotRefY: 12.0, boneLenRef: 39.0,
    }),
    backShin: Object.freeze({
      u0: 642 / 768, v0: 388 / 640, u1: 706 / 768, v1: 512 / 640,
      refW: 32.0, refH: 62.0, pivotRefX: 16.0, pivotRefY: 12.0, boneLenRef: 39.0,
    }),
    frontBoot: Object.freeze({
      u0: 10 / 768, v0: 566 / 640, u1: 102 / 768, v1: 622 / 640,
      refW: 46.0, refH: 28.0, pivotRefX: 14.0, pivotRefY: 9.0, soleOffsetRefY: 13.5,
    }),
    backBoot: Object.freeze({
      u0: 112 / 768, v0: 566 / 640, u1: 204 / 768, v1: 622 / 640,
      refW: 46.0, refH: 28.0, pivotRefX: 14.0, pivotRefY: 9.0, soleOffsetRefY: 13.5,
    }),
  }),
});

const MAX_RIG60_TRIANGLES = 12 * 16 * 2 + 16 * 2; // 416 tris

class CloakWavePhysics {
  constructor() {
    this.dispX = new Float64Array(4);
    this.velX = new Float64Array(4);
  }

  reset() {
    this.dispX.fill(0);
    this.velX.fill(0);
  }

  impulse(worldImpulseVx) {
    const gains = [0.24, 0.52, 0.80, 1.05];
    for (let i = 0; i < 4; i++) {
      this.velX[i] = clamp(this.velX[i] + worldImpulseVx * gains[i], -85, 85);
    }
  }

  step(dt, { worldVx = 0, worldAx = 0, scale = 0.82 } = {}) {
    if (dt <= 0) return;
    const subSteps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / subSteps;

    const stiffUp = [108.0, 84.0, 64.0, 48.0];
    const stiffDown = [28.0, 22.0, 16.0, 0.0];
    const anchorSpring = [22.0, 18.0, 14.0, 11.5];
    const damp = [12.5, 10.4, 8.6, 7.0];
    const trailGain = [0.042, 0.088, 0.142, 0.198];
    const accelGain = [0.005, 0.011, 0.018, 0.026];
    const maxPx = [2.2 * scale, 4.5 * scale, 7.2 * scale, 10.2 * scale];

    for (let s = 0; s < subSteps; s++) {
      for (let i = 0; i < 4; i++) {
        const upX = i === 0 ? 0 : this.dispX[i - 1];
        const curX = this.dispX[i];
        const dnX = i < 3 ? this.dispX[i + 1] : curX;

        const fSpring =
          stiffUp[i] * (upX - curX) +
          (i < 3 ? stiffDown[i] * (dnX - curX) : 0) -
          anchorSpring[i] * curX;

        const targetTrail = clamp(-worldVx * trailGain[i], -8.0 * scale, 8.0 * scale);
        const fDrive =
          targetTrail * 34.0 +
          clamp(-worldAx * accelGain[i], -7.0 * scale, 7.0 * scale) * 26.0;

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

class HandheldLanternPendulum {
  constructor() {
    this.theta = 0;
    this.omega = 0;
  }

  reset(theta = 0, omega = 0) {
    this.theta = theta;
    this.omega = omega;
  }

  impulse(deltaOmega) {
    this.omega = clamp(this.omega + deltaOmega, -3.5, 3.5);
  }

  step(dt, { worldAx = 0, walkBlend = 0, walkPhase = 0, facing = -1, timeSec = 0 } = {}) {
    if (dt <= 0) return this.theta;
    const subSteps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / subSteps;

    const omega0Sq = 54.8;
    const damping = 4.1;
    const maxAngle = 0.34;

    const breezeTheta =
      -0.016 +
      0.022 * Math.sin(timeSec * 1.52 + 0.5) +
      0.010 * Math.sin(timeSec * 2.94 + 1.8);

    const gaitDrive =
      walkBlend *
      (1.75 * Math.sin(walkPhase * Math.PI * 2 + 0.4) * -facing +
        0.90 * Math.sin(walkPhase * Math.PI * 4));

    const accelDrive = clamp(-worldAx * 0.038, -12.5, 12.5);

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

export class SummerInkRig60FPS {
  constructor() {
    this.thighLenRef = 62.0;
    this.shinLenRef = 39.0;
    this.bootSoleRef = 13.5;
    this.standingHipRatio = 0.960;
    this.idleFootSpreadRef = 11.5;
    this.stepLeadRef = 25.0;
    this.stepTriggerRef = 21.0;
    this.baseStepDurationSec = 0.30;

    this.bodyPos = { x: 0, y: 0 };
    this.smoothVx = 0;
    this.smoothVy = 0;
    this.smoothAx = 0;

    // 60° top-down scale: 0.82 * 69.68 ≈ 57.1 px height (strictly in 52..62 px window!)
    this.scale = 0.82;
    this.targetFacing = -1;
    this.turnValue = -1.0;
    this.turnRatePerSec = 2.0 / 0.15;

    this.footB = { x: 0, y: 0 };
    this.footF = { x: 0, y: 0 };
    this.pitchB = 0;
    this.pitchF = 0;
    this.liftB = 0;
    this.liftF = 0;

    this.stanceSide = 'F';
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
    this.lanternCarryBlend = 1.0;

    this.cloakPhysics = new CloakWavePhysics();
    this.lanternPendulum = new HandheldLanternPendulum();

    this.vertexBufferData = new Float32Array(MAX_RIG60_TRIANGLES * 3 * RIG60_VERTEX_FLOATS);
    this.vertexCount = 0;
    this.lastPose = null;
  }

  /**
   * Compute subtle 60° overhead perspective scale from stage Y (`0..756`), keeping height strictly inside `53..59 px`!
   */
  static computeOverheadScaleAtY(stageY) {
    const v = clamp(stageY / 756, 0.18, 0.92);
    return 0.76 + 0.10 * smoothstep(0.24, 0.84, v); // 53.0 px at North lotus platform -> 59.9 px at near East stairs!
  }

  placeAt(pos, facing = -1, hasLantern = true) {
    const dir = facing >= 0 ? 1 : -1;
    this.targetFacing = dir;
    this.turnValue = dir;
    this.scale = SummerInkRig60FPS.computeOverheadScaleAtY(pos.y);
    this.bodyPos = { x: pos.x, y: pos.y };
    this.smoothVx = 0;
    this.smoothVy = 0;
    this.smoothAx = 0;

    const uScale = RIG60_REF_TO_WORLD * this.scale;
    const halfSpread = 0.5 * this.idleFootSpreadRef * uScale;

    this.footB = { x: pos.x - dir * halfSpread, y: pos.y - 0.35 * this.scale };
    this.footF = { x: pos.x + dir * halfSpread, y: pos.y + 0.35 * this.scale };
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
    this.activeStepDur = Math.max(0.12, durationSec);
    this.swingFrom = { x: swing.x, y: swing.y };
    this.swingTo = { x: targetPt.x, y: targetPt.y };
  }

  update(dt, { bodyPos, isMoving = false, facing = undefined, hasLantern = true, timeSec = 0 } = {}) {
    const safeDt = clamp(dt, 1 / 240, 0.05);
    const prevX = this.bodyPos.x;
    const prevY = this.bodyPos.y;

    this.bodyPos = { x: bodyPos.x, y: bodyPos.y };
    this.scale = SummerInkRig60FPS.computeOverheadScaleAtY(bodyPos.y);
    const uScale = RIG60_REF_TO_WORLD * this.scale;

    const dx = this.bodyPos.x - prevX;
    const dy = this.bodyPos.y - prevY;
    const distMoved = Math.hypot(dx, dy);

    const rawVx = dt > 1e-5 ? dx / safeDt : 0;
    const rawVy = dt > 1e-5 ? dy / safeDt : 0;
    const rawSpeed = dt > 1e-5 ? distMoved / safeDt : 0;
    const vRate = 1 - Math.exp(-safeDt * 24);
    const nextSmoothVx = this.smoothVx + (rawVx - this.smoothVx) * vRate;
    const nextSmoothVy = this.smoothVy + (rawVy - this.smoothVy) * vRate;
    // Drive cloak inertia with horizontal velocity + subtle vertical stair velocity bias
    const effectiveVx = nextSmoothVx - nextSmoothVy * 0.22 * this.targetFacing;
    const rawAx = (effectiveVx - this.smoothVx) / safeDt;
    this.smoothVx = effectiveVx;
    this.smoothVy = nextSmoothVy;
    this.smoothAx += (rawAx - this.smoothAx) * (1 - Math.exp(-safeDt * 18));

    let desiredFacing = this.targetFacing;
    if (Math.abs(dx) > 0.06) {
      desiredFacing = dx >= 0 ? 1 : -1;
    } else if (facing !== undefined && facing !== 0) {
      desiredFacing = facing >= 0 ? 1 : -1;
    }
    if (desiredFacing !== this.targetFacing) {
      const turnDir = desiredFacing - this.targetFacing;
      this.targetFacing = desiredFacing;
      this.cloakPhysics.impulse(-turnDir * 13.5 * this.scale);
      this.lanternPendulum.impulse(-turnDir * 0.52);
    }
    if (this.turnValue !== this.targetFacing) {
      const stepTurn = this.turnRatePerSec * safeDt;
      if (Math.abs(this.targetFacing - this.turnValue) <= stepTurn) {
        this.turnValue = this.targetFacing;
      } else {
        this.turnValue += Math.sign(this.targetFacing - this.turnValue) * stepTurn;
      }
    }

    const targetCarry = hasLantern ? 1.0 : 0.0;
    this.lanternCarryBlend += (targetCarry - this.lanternCarryBlend) * Math.min(1, safeDt / 0.065);
    if (Math.abs(targetCarry - this.lanternCarryBlend) < 0.004) {
      this.lanternCarryBlend = targetCarry;
    }

    const activelyMoving = Boolean(isMoving && distMoved > 1e-4);
    if (activelyMoving) {
      this.walkBlend = Math.min(1.0, this.walkBlend + safeDt / 0.13);
      const twoStepDist = Math.max(5.5, 2.0 * this.stepLeadRef * uScale * 1.04);
      this.walkPhase = (this.walkPhase + distMoved / twoStepDist) % 1.0;
    } else {
      this.walkBlend = Math.max(0.0, this.walkBlend - safeDt / 0.16);
    }

    // Full 2D top-down stride direction & foreshortened vertical landing target (prevents knee hyper-extension on vertical stairs!)
    const dir = this.targetFacing;
    const moveUx = distMoved > 1e-4 ? dx / distMoved : dir;
    const moveUy = distMoved > 1e-4 ? dy / distMoved : 0;

    const stepLeadWorld = this.stepLeadRef * uScale;
    const triggerDistWorld = this.stepTriggerRef * uScale;
    const idleSpreadWorld = this.idleFootSpreadRef * uScale;

    const normSpeed = rawSpeed / Math.max(0.5, this.scale);
    const speedFactor = clamp(normSpeed / 165.0, 0.72, 1.45);
    const dynamicStepDur = clamp(0.22 / speedFactor, 0.14, 0.26);

    const compute2DStrideTarget = (sideSign = 1) => {
      // Dignified Song-painting scholar stride: keep horizontal lead strictly within natural 2-bone IK reach!
      const leadDist = stepLeadWorld * (0.68 + 0.28 * this.walkBlend);
      let leadX = moveUx * leadDist + clamp(rawVx * 0.022, -stepLeadWorld * 0.35, stepLeadWorld * 0.35);
      const minAlternatingX = sideSign * dir * idleSpreadWorld * 0.78;
      if (Math.abs(leadX) < Math.abs(minAlternatingX)) {
        leadX = leadX * 0.40 + minAlternatingX * 0.88;
      }
      leadX = clamp(leadX, -stepLeadWorld * 1.12, stepLeadWorld * 1.12);

      // Foreshorten vertical stride relative to bodyPos.y so 2-bone leg IK stays poised & upright on steep stairs
      const rawLeadY = moveUy * leadDist * 0.45 + clamp(rawVy * 0.014, -1.6 * this.scale, 1.6 * this.scale);
      const leadY = clamp(rawLeadY, -2.4 * this.scale, 2.4 * this.scale);
      return {
        x: this.bodyPos.x + leadX,
        y: this.bodyPos.y + leadY,
      };
    };

    let justStepped = false;
    let landedFoot = null;

    if (!this.isStepping) {
      const stanceFoot = this._getStanceFoot();
      const swingFoot = this._getSwingFoot();

      if (activelyMoving) {
        const bodyAhead2D =
          (this.bodyPos.x - stanceFoot.x) * moveUx + (this.bodyPos.y - stanceFoot.y) * moveUy;
        const swingBehind2D =
          (this.bodyPos.x - swingFoot.x) * moveUx + (this.bodyPos.y - swingFoot.y) * moveUy;
        const distBodyStance = Math.hypot(
          this.bodyPos.x - stanceFoot.x,
          (this.bodyPos.y - stanceFoot.y) * 1.25
        );

        if (
          (bodyAhead2D >= 0.40 * uScale && swingBehind2D >= 2.6 * uScale) ||
          distBodyStance >= triggerDistWorld * 0.48 ||
          swingBehind2D >= triggerDistWorld * 0.65
        ) {
          const swingSideSign = this.stanceSide === 'F' ? -1 : 1;
          this._startStep(compute2DStrideTarget(swingSideSign), dynamicStepDur, false);
        }
      } else {
        const spread = Math.hypot(this.footF.x - this.footB.x, this.footF.y - this.footB.y);
        const vertDrift = Math.max(
          Math.abs(this.footF.y - this.bodyPos.y),
          Math.abs(this.footB.y - this.bodyPos.y)
        );
        if (spread > idleSpreadWorld * 1.45 || spread < idleSpreadWorld * 0.42 || vertDrift > 2.2 * this.scale) {
          const desiredRelX =
            this.stanceSide === 'F' ? -0.55 * dir * idleSpreadWorld : 0.55 * dir * idleSpreadWorld;
          const settlePt = { x: this.bodyPos.x + desiredRelX, y: this.bodyPos.y };
          if (Math.hypot(settlePt.x - swingFoot.x, settlePt.y - swingFoot.y) > 0.6 * this.scale) {
            this._startStep(settlePt, 0.16, true);
          }
        }
      }
    } else if (!activelyMoving && !this.isSettling) {
      this.isSettling = true;
      const desiredRelX =
        this.stanceSide === 'F' ? -0.55 * dir * idleSpreadWorld : 0.55 * dir * idleSpreadWorld;
      const compactPt = { x: this.bodyPos.x + desiredRelX, y: this.bodyPos.y };
      const remain = 1.0 - hermite01(this.swingT);
      this.swingTo = {
        x: this.swingTo.x * (1 - remain) + compactPt.x * remain,
        y: this.swingTo.y * (1 - remain) + compactPt.y * remain,
      };
    }

    // Keep planted foot gently tethered within anatomical 2-bone IK reach during brisk 228px/s walks so boots never hyper-extend
    const planted = this._getStanceFoot();
    const maxPlantedDx = 7.2 * this.scale;
    const maxPlantedDy = 3.2 * this.scale;
    if (Math.abs(planted.x - this.bodyPos.x) > maxPlantedDx) {
      planted.x = this.bodyPos.x + Math.sign(planted.x - this.bodyPos.x) * maxPlantedDx;
    }
    if (Math.abs(planted.y - this.bodyPos.y) > maxPlantedDy) {
      planted.y = this.bodyPos.y + Math.sign(planted.y - this.bodyPos.y) * maxPlantedDy;
    }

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

        this.stanceSide = landingSide;
        this.isStepping = false;
        this.isSettling = false;
        this.swingT = 0;
        this.stepCount += 1;
        justStepped = true;
        landedFoot = exactLand;

        const rawAfter = this._computeTargetPelvis(uScale, timeSec);
        this.pelvisHandoffOffset = {
          x: clamp(prevPelvis.x - rawAfter.x, -2.2 * this.scale, 2.2 * this.scale),
          y: clamp(prevPelvis.y - rawAfter.y, -1.6 * this.scale, 1.6 * this.scale),
        };

        if (activelyMoving) {
          const nextSwing = this._getSwingFoot();
          const behind2D =
            (this.bodyPos.x - nextSwing.x) * moveUx + (this.bodyPos.y - nextSwing.y) * moveUy;
          if (behind2D >= 1.8 * uScale) {
            const swingSideSign = this.stanceSide === 'F' ? -1 : 1;
            this._startStep(compute2DStrideTarget(swingSideSign), dynamicStepDur, false);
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

        const dyStep = this.swingTo.y - this.swingFrom.y;
        const stairClearance = clamp(-dyStep * 0.25, 0, 1.5 * this.scale);
        const settleMul = this.isSettling ? 0.55 : 1.0;
        const archBell = Math.pow(Math.sin(Math.PI * t), 1.45) * (1.0 - 0.28 * t);
        const liftPx = (2.5 * this.scale + stairClearance) * archBell * settleMul;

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

    const pDecay = Math.exp(-safeDt * 20);
    this.pelvisHandoffOffset.x *= pDecay;
    this.pelvisHandoffOffset.y *= pDecay;

    const rawWave = this.isStepping
      ? (this.stanceSide === 'F' ? 1 : -1) * Math.sin(Math.PI * this.swingT) * (this.isSettling ? 0.45 : 1.0)
      : 0;
    this.strideWave += (rawWave - this.strideWave) * (1 - Math.exp(-safeDt * 16));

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

    const walkWaveY = this.isStepping
      ? -Math.sin(Math.PI * this.swingT) * 1.0 * this.scale * this.walkBlend
      : 0;
    const idleBreathY = (1.0 - this.walkBlend) * Math.sin(timeSec * 1.72) * 0.32 * this.scale;

    const refGroundY = stanceFoot.y * 0.48 + this.bodyPos.y * 0.52;
    const standHipAboveGround = bootH + this.standingHipRatio * legLen;

    return {
      x: this.bodyPos.x,
      y: refGroundY - standHipAboveGround + walkWaveY + idleBreathY,
      walkWaveY,
      idleBreathY,
    };
  }

  _computeAnkleAndBootBasis(footWorld, localFootPitch, dir, turnWidth, uScale) {
    const cp = Math.cos(localFootPitch);
    const sp = Math.sin(localFootPitch);
    const bFwdX = cp * dir * turnWidth;
    const bFwdY = sp;
    const bDownX = -sp * dir;
    const bDownY = cp;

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

  _buildPoseAndMesh({ timeSec = 0, justStepped = false, landedFoot = null, activelyMoving = false }) {
    const uScale = RIG60_REF_TO_WORLD * this.scale;
    const L1 = this.thighLenRef * uScale;
    const L2 = this.shinLenRef * uScale;
    const legLen = L1 + L2;

    const dir = this.turnValue >= 0 ? 1 : -1;
    const turnWidth = 0.38 + 0.62 * Math.abs(this.turnValue);
    const sx = dir * turnWidth;

    const bootB = this._computeAnkleAndBootBasis(this.footB, this.pitchB, dir, turnWidth, uScale);
    const bootF = this._computeAnkleAndBootBasis(this.footF, this.pitchF, dir, turnWidth, uScale);

    const rawPelvis = this._computeTargetPelvis(uScale, timeSec);
    let px = rawPelvis.x + this.pelvisHandoffOffset.x;
    let py = rawPelvis.y + this.pelvisHandoffOffset.y;

    const plantedAnkle = this.stanceSide === 'F' ? bootF.ankle : bootB.ankle;
    const dxP = px - plantedAnkle.x;
    const dyP = py - plantedAnkle.y;
    const distP = Math.hypot(dxP, dyP);
    const maxSafeReach = 0.992 * legLen;
    const minSafeReach = 0.85 * legLen;
    if (distP > maxSafeReach && distP > 1e-6) {
      const r = maxSafeReach / distP;
      px = plantedAnkle.x + dxP * r;
      py = plantedAnkle.y + dyP * r;
    } else if (distP < minSafeReach && distP > 1e-6) {
      const r = minSafeReach / distP;
      px = plantedAnkle.x + dxP * r;
      py = plantedAnkle.y + dyP * r;
    }

    this.pelvis = { x: px, y: py };

    const hipB = { x: px - sx * 1.5 * uScale, y: py + 0.4 * uScale };
    const hipF = { x: px + sx * 1.6 * uScale, y: py };

    const ikB = solveTwoBoneIK2D(hipB, bootB.ankle, L1, L2, dir);
    const ikF = solveTwoBoneIK2D(hipF, bootF.ankle, L1, L2, dir);

    const neckBreathY = Math.sin(timeSec * 1.72 - 0.55) * 0.25 * this.scale * (1.0 - 0.5 * this.walkBlend);
    const neckBreathX = Math.cos(timeSec * 1.15) * 0.14 * this.scale;
    this.neck = {
      x: px + neckBreathX,
      y: py - 95.5 * uScale + neckBreathY,
    };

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
      const eyX = bdx / nominalRefLen;
      const eyY = bdy / nominalRefLen;
      const exX = dir * uy * uScale * turnWidth;
      const exY = -dir * ux * uScale * turnWidth;
      pushQuadFromBasis(part, jointA.x, jointA.y, exX, exY, eyX, eyY, 1.0);
    };

    // 1. Back leg
    pushBonePart(parts.backThigh, ikB.hip, ikB.knee, this.thighLenRef);
    pushQuadFromBasis(parts.backBoot, bootB.ankle.x, bootB.ankle.y, bootB.exX, bootB.exY, bootB.eyX, bootB.eyY, 1.0);
    pushBonePart(parts.backShin, ikB.knee, ikB.ankle, this.shinLenRef);

    // 2. Back sleeve when empty-handed
    const emptyBlend = 1.0 - this.lanternCarryBlend;
    if (emptyBlend > 0.01) {
      const backArmSwing = 0.08 + 0.16 * Math.max(-0.35, -this.strideWave * this.walkBlend);
      const cb = Math.cos(backArmSwing);
      const sb = Math.sin(backArmSwing);
      pushQuadFromBasis(
        parts.backSleeve,
        this.neck.x + 12.5 * uScale * sx,
        this.neck.y + 35.0 * uScale,
        cb * uScale * sx,
        sb * uScale,
        -sb * uScale * sx,
        cb * uScale,
        emptyBlend * 0.92
      );
    }

    // 3. Front leg
    pushBonePart(parts.frontThigh, ikF.hip, ikF.knee, this.thighLenRef);
    pushQuadFromBasis(parts.frontBoot, bootF.ankle.x, bootF.ankle.y, bootF.exX, bootF.exY, bootF.eyX, bootF.eyY, 1.0);
    pushBonePart(parts.frontShin, ikF.knee, ikF.ankle, this.shinLenRef);

    // 4. 12x16 Deformable Cloak Mesh
    const cols = TRAVELER_PART_ATLAS_SPEC.cloakCols;
    const rows = TRAVELER_PART_ATLAS_SPEC.cloakRows;
    const cloak = parts.cloakMesh;
    const gridW = cols + 1;
    const cloakGridX = new Float32Array(gridW * (rows + 1));
    const cloakGridY = new Float32Array(gridW * (rows + 1));

    const kneeFRelFwd = ((ikF.knee.x - px) * dir) / Math.max(1e-4, uScale);
    const kneeBRelFwd = ((ikB.knee.x - px) * dir) / Math.max(1e-4, uScale);
    const leadKneePushRef = clamp(Math.max(kneeFRelFwd, kneeBRelFwd) - 3.2, 0, 14.0);
    const gust = 0.80 + 0.20 * Math.sin(timeSec * 0.54 + this.neck.x * 0.004);

    for (let ri = 0; ri <= rows; ri++) {
      const v = ri / rows;
      const tv = v <= 0.15 ? 0.0 : (v - 0.15) / 0.85;
      const w = tv <= 0.0 ? 0.0 : Math.pow(tv, 1.42);
      const trailWorldX = this.cloakPhysics.sampleTrailAtWeight(tv);

      for (let ci = 0; ci <= cols; ci++) {
        const u = ci / cols;
        const restLx = u * cloak.refW - cloak.pivotRefX;
        const restLy = v * cloak.refH - cloak.pivotRefY;

        const wave1 = Math.sin(timeSec * 1.40 - tv * 2.35 + u * 1.80);
        const wave2 = Math.sin(timeSec * 2.54 - tv * 3.75 - u * 2.35 + 1.05);
        const windWorldX = (-0.42 + (wave1 * 0.68 + wave2 * 0.32) * 1.75) * gust * this.scale * w;

        const foldRippleRefX =
          Math.sin(timeSec * 1.95 + u * 4.4 - tv * 2.2) * 1.55 * w * Math.sin(Math.PI * u);

        const frontSkirtMask = smoothstep(0.44, 0.95, u) * smoothstep(0.36, 0.98, v);
        const stridePushWorldX = dir * leadKneePushRef * 0.55 * frontSkirtMask * uScale;
        const stridePushWorldY = -leadKneePushRef * 0.14 * frontSkirtMask * uScale;

        const totalDx = trailWorldX + windWorldX + stridePushWorldX;
        const arcLiftWorldY =
          -Math.min(2.6 * this.scale, (totalDx * totalDx) / Math.max(7.0, 24.0 * this.scale)) * w +
          Math.sin(timeSec * 2.54 + u * 3.1) * 0.20 * this.scale * w;

        const gIdx = ri * gridW + ci;
        cloakGridX[gIdx] = this.neck.x + (restLx + foldRippleRefX) * uScale * sx + totalDx;
        cloakGridY[gIdx] = this.neck.y + restLy * uScale + arcLiftWorldY + stridePushWorldY;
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

    // 5. Hood & Head
    const headNod =
      0.016 * this.walkBlend +
      0.010 * Math.sin(timeSec * 1.45) +
      0.008 * Math.sin(this.walkPhase * Math.PI * 4) * this.walkBlend;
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

    // 6. Front Arm (Empty Sleeve <-> Bamboo Staff + Pendulum Cinnabar Palace Lantern)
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

    let hookWorld = { x: shoulderX + sx * 25.0 * this.scale, y: shoulderY - 3.0 * this.scale };
    let lanternWorldCenter = { x: hookWorld.x, y: hookWorld.y + 13.5 * this.scale };

    if (this.lanternCarryBlend > 0.005) {
      const staff = parts.frontArmStaff;
      const lantern = parts.handheldLantern;

      const armPitch =
        -0.026 * this.strideWave * this.walkBlend +
        0.013 * Math.sin(timeSec * 1.78 + 0.3) +
        (1.0 - this.lanternCarryBlend) * 0.22;
      const ca = Math.cos(armPitch);
      const sa = Math.sin(armPitch);
      const armExX = ca * uScale * sx;
      const armExY = sa * uScale;
      const armEyX = -sa * uScale * sx;
      const armEyY = ca * uScale;

      pushQuadFromBasis(staff, shoulderX, shoulderY, armExX, armExY, armEyX, armEyY, this.lanternCarryBlend);

      hookWorld = {
        x: shoulderX + staff.hookDxRef * armExX + staff.hookDyRef * armEyX,
        y: shoulderY + staff.hookDxRef * armExY + staff.hookDyRef * armEyY,
      };

      const theta = this.lanternPendulum.theta;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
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
    const topHeadY = this.neck.y - 69.0 * uScale;
    const bottomFootY = Math.max(this.footB.y, this.footF.y);
    const heightPx = Number((bottomFootY - topHeadY).toFixed(2));
    // Normalized foot swing difference in meters-equivalent (for unified debug telemetry compatibility!)
    const footDiffPx = this.footF.x - this.footB.x;

    return {
      rigMode: 'rig60fps_pathb',
      x: this.bodyPos.x,
      y: this.bodyPos.y,
      heightPx,
      facing: dir,
      scale: this.scale,
      walkBlend: this.walkBlend,
      walkPhase: this.walkPhase,
      isMoving: Boolean(activelyMoving || this.isStepping),
      justStepped,
      landedFoot,
      stepCount: this.stepCount,
      footBackWorld: { ...this.footB },
      footFrontWorld: { ...this.footF },
      footDiffPx: Number(footDiffPx.toFixed(2)),
      footDiffZ: Number((footDiffPx / 32.0).toFixed(4)),
      footLZ: Number(((this.footB.x - this.bodyPos.x) / 32.0).toFixed(4)),
      footRZ: Number(((this.footF.x - this.bodyPos.x) / 32.0).toFixed(4)),
      lanternWorldCenter,
      lanternCarryBlend: this.lanternCarryBlend,
      lanternAngleRad: this.lanternPendulum.theta,
      vertexCount: this.vertexCount,
    };
  }
}

/**
 * Build Smooth Cylindrical Rim-Distance Normal Map (`768 x 640`) for the 60 FPS Traveler Parts Atlas.
 */
export function buildTravelerPartsNormalCanvas(partsImgOrCanvas) {
  const w = partsImgOrCanvas.naturalWidth || partsImgOrCanvas.width;
  const h = partsImgOrCanvas.naturalHeight || partsImgOrCanvas.height;
  const srcC = document.createElement('canvas');
  srcC.width = w;
  srcC.height = h;
  const sCtx = srcC.getContext('2d', { willReadFrequently: true });
  sCtx.drawImage(partsImgOrCanvas, 0, 0, w, h);
  const rgba = sCtx.getImageData(0, 0, w, h).data;
  const N = w * h;

  const alphaArr = new Float32Array(N);
  const distEdge = new Float32Array(N);
  const INF = 9999;
  for (let i = 0; i < N; i++) {
    const a = rgba[i * 4 + 3] / 255;
    alphaArr[i] = a;
    distEdge[i] = a < 0.22 ? 0 : INF;
  }

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      let d = distEdge[idx];
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, distEdge[idx - 1] + 1.0);
      if (y > 0) {
        d = Math.min(d, distEdge[idx - w] + 1.0);
        if (x > 0) d = Math.min(d, distEdge[idx - w - 1] + 1.4142);
        if (x + 1 < w) d = Math.min(d, distEdge[idx - w + 1] + 1.4142);
      }
      distEdge[idx] = d;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    const row = y * w;
    for (let x = w - 1; x >= 0; x--) {
      const idx = row + x;
      let d = distEdge[idx];
      if (d === 0) continue;
      if (x + 1 < w) d = Math.min(d, distEdge[idx + 1] + 1.0);
      if (y + 1 < h) {
        d = Math.min(d, distEdge[idx + w] + 1.0);
        if (x + 1 < w) d = Math.min(d, distEdge[idx + w + 1] + 1.4142);
        if (x > 0) d = Math.min(d, distEdge[idx + w - 1] + 1.4142);
      }
      distEdge[idx] = d;
    }
  }

  const domeH = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (alphaArr[i] <= 0.01) continue;
    const si = i * 4;
    const lum = (0.299 * rgba[si] + 0.587 * rgba[si + 1] + 0.114 * rgba[si + 2]) / 255;
    const rimDome = Math.sqrt(clamp(distEdge[i] / 20.0, 0, 1));
    domeH[i] = rimDome * 0.86 + smoothstep(0.10, 0.78, lum) * 0.14;
  }

  const tmpH = new Float32Array(N);
  const smoothH = new Float32Array(N);
  const rSm = 3;
  const win = rSm * 2 + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let k = -rSm; k <= rSm; k++) acc += domeH[row + clamp(k, 0, w - 1)];
    for (let x = 0; x < w; x++) {
      tmpH[row + x] = acc / win;
      acc += domeH[row + clamp(x + rSm + 1, 0, w - 1)] - domeH[row + clamp(x - rSm, 0, w - 1)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -rSm; k <= rSm; k++) acc += tmpH[clamp(k, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      smoothH[y * w + x] = acc / win;
      acc += tmpH[clamp(y + rSm + 1, 0, h - 1) * w + x] - tmpH[clamp(y - rSm, 0, h - 1) * w + x];
    }
  }

  const outC = document.createElement('canvas');
  outC.width = w;
  outC.height = h;
  const outCtx = outC.getContext('2d');
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;
  const strength = 2.35;

  for (let y = 0; y < h; y++) {
    const ym1 = Math.max(0, y - 1) * w;
    const y0 = y * w;
    const yp1 = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) {
      const idx = y0 + x;
      const di = idx * 4;
      if (alphaArr[idx] <= 0.01) {
        dst[di] = 128;
        dst[di + 1] = 128;
        dst[di + 2] = 255;
        dst[di + 3] = 0;
        continue;
      }
      const xm1 = Math.max(0, x - 1);
      const xp1 = Math.min(w - 1, x + 1);
      const dHx =
        smoothH[ym1 + xp1] + 2 * smoothH[y0 + xp1] + smoothH[yp1 + xp1] -
        (smoothH[ym1 + xm1] + 2 * smoothH[y0 + xm1] + smoothH[yp1 + xm1]);
      const dHy =
        smoothH[yp1 + xm1] + 2 * smoothH[yp1 + x] + smoothH[yp1 + xp1] -
        (smoothH[ym1 + xm1] + 2 * smoothH[ym1 + x] + smoothH[ym1 + xp1]);

      let nx = -dHx * strength;
      let ny = -dHy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1.0;
      nx /= len;
      ny /= len;
      nz /= len;

      const rimMask = 1.0 - smoothstep(2.0, 15.0, distEdge[idx]);
      dst[di] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[di + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[di + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[di + 3] = Math.round(rimMask * 255);
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return { partsCanvas: srcC, partsNormalCanvas: outC };
}

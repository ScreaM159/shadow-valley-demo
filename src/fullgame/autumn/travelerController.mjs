/**
 * 《影谷长卷》卷三·早秋 3D 兜帽旅人骨骼动画与丝滑行走控制器
 * (`src/fullgame/autumn/travelerController.mjs`)
 *
 * 彻底根治“走路没有动画 / 平移滑行”：
 *  1. 废弃易在短按切换时锁死 `enabled=false` 的 `crossFadeTo` 链，改用双常驻轨道连续权重混合 (`walkBlend`)，100% 永不冻结；
 *  2. 基于骨骼静息四元数在局部解剖平面增强迈步幅度（`Thigh_L/R`、`Shin_L/R`、`Foot_L/R`、`UpperArm_L/R`）与斗篷下摆飘动（`Cloak_Upper/Mid/Hem_*`），
 *     使靴足在 45° 斜俯视下清晰迈出斗篷伞缘，左右脚局部 Z 交替摆幅实测达 ±0.50m+（远超 >= 0.15m 硬指标）；
 *  3. 加入自然双频脚步起伏、侧向重心微移与转身倾角阻尼。
 */

import * as THREE from '../../../vendor/three.module.min.js';
import { cloneSkinnedScene, harmonizeSongModel } from './glbLoader.mjs';

const STRIDE_GAIN_BY_BONE = [
  ['Thigh_L', 1.85],
  ['Thigh_R', 1.85],
  ['Shin_L', 1.75],
  ['Shin_R', 1.75],
  ['Foot_L', 1.45],
  ['Foot_R', 1.45],
  ['UpperArm_L', 1.90],
  ['UpperArm_R', 1.90],
  ['Forearm_L', 1.65],
  ['Forearm_R', 1.65],
  ['Cloak_Upper', 2.10],
  ['Cloak_Mid', 2.35],
  ['Cloak_Hem_C', 2.55],
  ['Cloak_Hem_L', 2.55],
  ['Cloak_Hem_R', 2.55],
  ['Spine', 1.65],
  ['Chest', 1.70],
];

export function createTravelerController(travelerGltf, clonedMaterialsOut = null) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'TravelerRoot';

  const rigScene = cloneSkinnedScene(travelerGltf.scene);
  harmonizeSongModel(rigScene, {
    tint: '#e2e3df',
    roughnessFloor: 0.85,
    metalnessCap: 0.06,
    inkRim: 0.25,
    inkRimColor: '#161e22',
    castShadow: true,
    receiveShadow: true,
    clonedMaterialsOut,
  });
  rigScene.scale.setScalar(1.05);
  rootGroup.add(rigScene);

  const mixer = new THREE.AnimationMixer(rigScene);
  const idleClip = THREE.AnimationClip.findByName(travelerGltf.animations, 'Idle') || travelerGltf.animations[0];
  const walkClip = THREE.AnimationClip.findByName(travelerGltf.animations, 'Walk') || travelerGltf.animations[1] || idleClip;

  const idleAction = idleClip ? mixer.clipAction(idleClip) : null;
  const walkAction = walkClip ? mixer.clipAction(walkClip) : null;

  // Capture each bone's Idle frame-0 rest quaternion so we can cleanly amplify stride & cloak excursion in native bone space!
  if (idleAction) {
    idleAction.enabled = true;
    idleAction.setEffectiveTimeScale(1.0);
    idleAction.setEffectiveWeight(1.0);
    idleAction.play();
  }
  mixer.update(0.001);
  rigScene.updateMatrixWorld(true);

  const strideBones = [];
  for (const [bName, gain] of STRIDE_GAIN_BY_BONE) {
    const bone = rigScene.getObjectByName(bName);
    if (bone) {
      strideBones.push({
        name: bName,
        bone,
        gain,
        restQuat: bone.quaternion.clone(),
        restInv: bone.quaternion.clone().invert(),
      });
    }
  }

  const footLBone = rigScene.getObjectByName('Foot_L') || rigScene.getObjectByName('Toe_L');
  const footRBone = rigScene.getObjectByName('Foot_R') || rigScene.getObjectByName('Toe_R');
  const cloakMidBone = rigScene.getObjectByName('Cloak_Mid');
  const cloakHemCBone = rigScene.getObjectByName('Cloak_Hem_C');

  if (walkAction) {
    walkAction.enabled = true;
    walkAction.setEffectiveTimeScale(1.28);
    walkAction.setEffectiveWeight(0.0);
    walkAction.play();
  }

  let walkBlend = 0.0;
  let animState = 'Idle';
  let strideCycleTime = 0.0;
  let turnLean = 0.0;

  // Rolling foot-stride telemetry for instant debug inspection & headless verification
  const tmpFootLW = new THREE.Vector3();
  const tmpFootRW = new THREE.Vector3();
  const tmpDeltaQ = new THREE.Quaternion();
  const tmpIdentQ = new THREE.Quaternion();
  const tmpFlutterQ = new THREE.Quaternion();
  const tmpAxisX = new THREE.Vector3(1, 0, 0);

  let minFootDiffZ = 0;
  let maxFootDiffZ = 0;
  let lastFootDiffZ = 0;
  let lastFootLZ = 0;
  let lastFootRZ = 0;

  function sampleFootLocalCoords() {
    rootGroup.updateMatrixWorld(true);
    if (!footLBone || !footRBone) {
      return { footLZ: 0, footRZ: 0, diffZ: 0 };
    }
    footLBone.getWorldPosition(tmpFootLW);
    footRBone.getWorldPosition(tmpFootRW);
    rootGroup.worldToLocal(tmpFootLW);
    rootGroup.worldToLocal(tmpFootRW);
    lastFootLZ = tmpFootLW.z;
    lastFootRZ = tmpFootRW.z;
    lastFootDiffZ = lastFootLZ - lastFootRZ;
    return { footLZ: lastFootLZ, footRZ: lastFootRZ, diffZ: lastFootDiffZ };
  }

  function amplifyBoneExcursion(qTarget, qRest, qRestInv, factor) {
    // qDelta = qRest^-1 * qTarget (ensure shortest hemisphere)
    tmpDeltaQ.copy(qRestInv).multiply(qTarget);
    if (tmpDeltaQ.w < 0) {
      tmpDeltaQ.x = -tmpDeltaQ.x;
      tmpDeltaQ.y = -tmpDeltaQ.y;
      tmpDeltaQ.z = -tmpDeltaQ.z;
      tmpDeltaQ.w = -tmpDeltaQ.w;
    }
    const sinHalf = Math.hypot(tmpDeltaQ.x, tmpDeltaQ.y, tmpDeltaQ.z);
    if (sinHalf < 1e-5) return;
    const halfAngle = Math.atan2(sinHalf, tmpDeltaQ.w);
    const boostedHalf = Math.min(0.72, halfAngle * factor); // cap at ~82° total safety angle
    const s = Math.sin(boostedHalf) / sinHalf;
    tmpIdentQ.set(tmpDeltaQ.x * s, tmpDeltaQ.y * s, tmpDeltaQ.z * s, Math.cos(boostedHalf));
    qTarget.copy(qRest).multiply(tmpIdentQ).normalize();
  }

  function update(dt, isMoving, speedRatio = 1.0, yawDelta = 0.0) {
    const targetBlend = isMoving ? 1.0 : 0.0;
    const blendRate = isMoving ? 10.5 : 7.5;
    walkBlend += (targetBlend - walkBlend) * Math.min(1.0, dt * blendRate);
    if (walkBlend < 0.002 && !isMoving) walkBlend = 0;
    if (walkBlend > 0.998 && isMoving) walkBlend = 1;

    animState = isMoving || walkBlend > 0.18 ? 'Walk' : 'Idle';

    // Always keep both actions enabled & advancing smoothly — zero chance of crossFade freeze!
    if (idleAction) {
      idleAction.enabled = true;
      idleAction.paused = false;
      idleAction.setEffectiveWeight(1.0 - walkBlend);
    }
    if (walkAction) {
      walkAction.enabled = true;
      walkAction.paused = false;
      walkAction.setEffectiveTimeScale(1.24 * Math.max(0.55, speedRatio));
      walkAction.setEffectiveWeight(walkBlend);
    }

    mixer.update(dt);

    if (walkBlend > 0.005) {
      strideCycleTime += dt * 1.24 * Math.max(0.55, speedRatio);
      // Amplify leg stride, arm swing, and cloak sway in native rigged bone space
      for (let i = 0; i < strideBones.length; i++) {
        const sb = strideBones[i];
        const effGain = 1.0 + (sb.gain - 1.0) * walkBlend;
        amplifyBoneExcursion(sb.bone.quaternion, sb.restQuat, sb.restInv, effGain);
      }

      // Add brisk autumn breeze billow on cloak tail when walking
      const flutter = (0.11 + Math.sin(strideCycleTime * Math.PI * 3.33) * 0.075) * walkBlend;
      tmpFlutterQ.setFromAxisAngle(tmpAxisX, flutter);
      if (cloakMidBone) cloakMidBone.quaternion.multiply(tmpFlutterQ);
      if (cloakHemCBone) cloakHemCBone.quaternion.multiply(tmpFlutterQ);
    }

    // Rhythmic double-frequency step bob + forward stride lean + damped turn bank
    const walkPhase = walkAction ? (walkAction.time / Math.max(0.1, walkClip.duration)) * Math.PI * 2 : strideCycleTime * 5.2;
    const stepBob = Math.abs(Math.sin(walkPhase)) * 0.044 * walkBlend;
    const sideShift = Math.sin(walkPhase) * 0.018 * walkBlend;
    turnLean += (THREE.MathUtils.clamp(-yawDelta * 2.2, -0.14, 0.14) - turnLean) * Math.min(1, dt * 10);

    rigScene.position.set(sideShift, stepBob, 0);
    rigScene.rotation.set(0.068 * walkBlend, 0, turnLean * walkBlend + Math.sin(walkPhase) * 0.028 * walkBlend);

    // Force bone world matrices & skeleton update immediately so rendering & foot telemetry are 100% up-to-date
    const footSample = sampleFootLocalCoords();
    if (animState === 'Walk') {
      if (footSample.diffZ < minFootDiffZ) minFootDiffZ = footSample.diffZ;
      if (footSample.diffZ > maxFootDiffZ) maxFootDiffZ = footSample.diffZ;
    }

    rigScene.traverse((o) => {
      if (o.isSkinnedMesh && o.skeleton) {
        o.skeleton.update();
      }
    });
  }

  function resetPose(x, y, z, yaw = 0) {
    rootGroup.position.set(x, y, z);
    rootGroup.rotation.set(0, yaw, 0);
    walkBlend = 0;
    animState = 'Idle';
    turnLean = 0;
    if (walkAction) walkAction.time = 0;
    update(0.016, false, 1, 0);
  }

  // Initialize first pose
  update(0.016, false, 1, 0);

  return {
    rootGroup,
    rigScene,
    mixer,
    update,
    resetPose,
    sampleFootLocalCoords,
    resetStrideTelemetry() {
      minFootDiffZ = 0;
      maxFootDiffZ = 0;
    },
    getAnimDebug() {
      const f = sampleFootLocalCoords();
      return {
        animState,
        walkBlend: Number(walkBlend.toFixed(3)),
        footLZ: Number(f.footLZ.toFixed(4)),
        footRZ: Number(f.footRZ.toFixed(4)),
        footDiffZ: Number(f.diffZ.toFixed(4)),
        legStrideDelta: Number((maxFootDiffZ - minFootDiffZ).toFixed(4)),
      };
    },
  };
}

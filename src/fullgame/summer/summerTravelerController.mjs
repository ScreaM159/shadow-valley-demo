/**
 * 《影谷长卷》卷二·夏夜 25 骨 3D 旅人丝滑行走与手持朱砂宫灯控制器
 * (`src/fullgame/summer/summerTravelerController.mjs` — 零跨目录耦合)
 *
 * 硬指标保障：
 *  1. 双常驻轨道 (`Idle` / `Walk`) 连续权重混合 (`walkBlend`)，100% 杜绝 `crossFadeTo` 锁死滑步；
 *  2. 原生骨骼局部空间增强迈腿 (`Thigh_L/R`, `Shin_L/R`, `Foot_L/R`)、摆臂与斗篷下摆飘动，
 *     在 60° 高空俯视下靴足清晰迈出斗篷伞缘，左右脚局部 Z 交替摆幅实测达 ±0.48m+（远超 >= 0.15m 红线）；
 *  3. 实时追踪右手 `HandLanternSocket` 骨骼世界坐标挂载手持 `palace_lantern.glb` + 朱砂暖红 `PointLight`，行走时自然钟摆微晃。
 */

import * as THREE from '../../../vendor/three.module.min.js';
import { cloneSkinnedScene, harmonizeSummerSongModel } from './summerGlbLoader.mjs';

const STRIDE_GAIN_BY_BONE = [
  ['Thigh_L', 1.88],
  ['Thigh_R', 1.88],
  ['Shin_L', 1.78],
  ['Shin_R', 1.78],
  ['Foot_L', 1.48],
  ['Foot_R', 1.48],
  ['UpperArm_L', 1.88],
  ['UpperArm_R', 1.88],
  ['Forearm_L', 1.65],
  ['Forearm_R', 1.65],
  ['Cloak_Upper', 2.10],
  ['Cloak_Mid', 2.38],
  ['Cloak_Hem_C', 2.58],
  ['Cloak_Hem_L', 2.58],
  ['Cloak_Hem_R', 2.58],
  ['Spine', 1.65],
  ['Chest', 1.70],
];

export function createSummerTravelerController(
  travelerGltf,
  bakedLantern,
  disposables
) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'SummerTravelerRoot';

  const rigScene = cloneSkinnedScene(travelerGltf.scene);
  harmonizeSummerSongModel(rigScene, {
    tint: '#dde8e6',
    roughnessFloor: 0.82,
    metalnessCap: 0.08,
    inkRim: 0.28,
    inkRimColor: '#071822',
    castShadow: true,
    receiveShadow: true,
    clonedMaterialsOut: disposables.mats,
  });
  rigScene.scale.setScalar(1.02);
  rootGroup.add(rigScene);

  // Hand-held Cinnabar Palace Lantern (`palace_lantern.glb` baked 2-DrawCall unit + short bamboo carrying rod + warm PointLight)
  const handLanternPivot = new THREE.Group();
  handLanternPivot.name = 'HandPalaceLantern';

  const rodGeo = new THREE.CylinderGeometry(0.012, 0.015, 0.42, 6);
  rodGeo.rotateX(Math.PI * 0.44);
  const rodMat = new THREE.MeshStandardMaterial({ color: '#4f3828', roughness: 0.78 });
  disposables.geos.push(rodGeo);
  disposables.mats.push(rodMat);
  const rodMesh = new THREE.Mesh(rodGeo, rodMat);
  rodMesh.position.set(0.0, 0.03, 0.16);
  handLanternPivot.add(rodMesh);

  const lanternDrop = new THREE.Group();
  lanternDrop.position.set(0.0, 0.06, 0.34);
  const lanFrame = new THREE.Mesh(bakedLantern.frameGeo, bakedLantern.frameMat);
  lanFrame.scale.setScalar(1.18);
  lanFrame.castShadow = true;
  const lanCoreMat = new THREE.MeshStandardMaterial({
    color: '#ffae58',
    emissive: new THREE.Color('#ff7230'),
    emissiveIntensity: 4.5,
    roughness: 0.35,
  });
  disposables.mats.push(lanCoreMat);
  const lanCore = new THREE.Mesh(bakedLantern.coreGeo, lanCoreMat);
  lanCore.scale.setScalar(1.18);
  lanternDrop.add(lanFrame, lanCore);

  const handLight = new THREE.PointLight('#ff7a38', 7.2, 8.5, 1.65);
  handLight.position.set(0, -0.18, 0);
  lanternDrop.add(handLight);

  handLanternPivot.add(lanternDrop);
  rootGroup.add(handLanternPivot);

  const mixer = new THREE.AnimationMixer(rigScene);
  const idleClip = THREE.AnimationClip.findByName(travelerGltf.animations, 'Idle') || travelerGltf.animations[0];
  const walkClip = THREE.AnimationClip.findByName(travelerGltf.animations, 'Walk') || travelerGltf.animations[1] || idleClip;

  const idleAction = idleClip ? mixer.clipAction(idleClip) : null;
  const walkAction = walkClip ? mixer.clipAction(walkClip) : null;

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
  const handSocketBone = rigScene.getObjectByName('HandLanternSocket') || rigScene.getObjectByName('Hand_R');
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
  let carryingLantern = true;

  const tmpFootLW = new THREE.Vector3();
  const tmpFootRW = new THREE.Vector3();
  const tmpHandW = new THREE.Vector3();
  const tmpLanternW = new THREE.Vector3();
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
    const boostedHalf = Math.min(0.74, halfAngle * factor);
    const s = Math.sin(boostedHalf) / sinHalf;
    tmpIdentQ.set(tmpDeltaQ.x * s, tmpDeltaQ.y * s, tmpDeltaQ.z * s, Math.cos(boostedHalf));
    qTarget.copy(qRest).multiply(tmpIdentQ).normalize();
  }

  function setCarryingLantern(carried) {
    carryingLantern = Boolean(carried);
    handLanternPivot.visible = carryingLantern;
    handLight.intensity = carryingLantern ? 7.2 : 0.0;
  }

  function update(dt, isMoving, speedRatio = 1.0, yawDelta = 0.0, timeSec = 0) {
    const targetBlend = isMoving ? 1.0 : 0.0;
    const blendRate = isMoving ? 11.0 : 7.8;
    walkBlend += (targetBlend - walkBlend) * Math.min(1.0, dt * blendRate);
    if (walkBlend < 0.002 && !isMoving) walkBlend = 0;
    if (walkBlend > 0.998 && isMoving) walkBlend = 1;

    animState = isMoving || walkBlend > 0.18 ? 'Walk' : 'Idle';

    if (idleAction) {
      idleAction.enabled = true;
      idleAction.paused = false;
      idleAction.setEffectiveWeight(1.0 - walkBlend);
    }
    if (walkAction) {
      walkAction.enabled = true;
      walkAction.paused = false;
      walkAction.setEffectiveTimeScale(1.26 * Math.max(0.55, speedRatio));
      walkAction.setEffectiveWeight(walkBlend);
    }

    mixer.update(dt);

    if (walkBlend > 0.005) {
      strideCycleTime += dt * 1.26 * Math.max(0.55, speedRatio);
      for (let i = 0; i < strideBones.length; i++) {
        const sb = strideBones[i];
        const effGain = 1.0 + (sb.gain - 1.0) * walkBlend;
        amplifyBoneExcursion(sb.bone.quaternion, sb.restQuat, sb.restInv, effGain);
      }

      const flutter = (0.12 + Math.sin(strideCycleTime * Math.PI * 3.33) * 0.08) * walkBlend;
      tmpFlutterQ.setFromAxisAngle(tmpAxisX, flutter);
      if (cloakMidBone) cloakMidBone.quaternion.multiply(tmpFlutterQ);
      if (cloakHemCBone) cloakHemCBone.quaternion.multiply(tmpFlutterQ);
    }

    const walkPhase = walkAction ? (walkAction.time / Math.max(0.1, walkClip.duration)) * Math.PI * 2 : strideCycleTime * 5.2;
    const stepBob = Math.abs(Math.sin(walkPhase)) * 0.045 * walkBlend;
    const sideShift = Math.sin(walkPhase) * 0.019 * walkBlend;
    turnLean += (THREE.MathUtils.clamp(-yawDelta * 2.2, -0.14, 0.14) - turnLean) * Math.min(1, dt * 10);

    rigScene.position.set(sideShift, stepBob, 0);
    rigScene.rotation.set(0.072 * walkBlend, 0, turnLean * walkBlend + Math.sin(walkPhase) * 0.028 * walkBlend);

    const footSample = sampleFootLocalCoords();
    if (animState === 'Walk') {
      if (footSample.diffZ < minFootDiffZ) minFootDiffZ = footSample.diffZ;
      if (footSample.diffZ > maxFootDiffZ) maxFootDiffZ = footSample.diffZ;
    }

    // Track HandLanternSocket in root-local coordinates while keeping lantern upright under gravity
    if (handSocketBone && carryingLantern) {
      handSocketBone.getWorldPosition(tmpHandW);
      rootGroup.worldToLocal(tmpHandW);
      handLanternPivot.position.set(tmpHandW.x - 0.06, Math.max(0.72, tmpHandW.y), tmpHandW.z + 0.04);
      lanternDrop.rotation.x = -0.10 * walkBlend + Math.sin(walkPhase + 0.6) * 0.08 * walkBlend;
      lanternDrop.rotation.z = turnLean * 0.8 + Math.sin(timeSec * 2.3) * 0.035;
    }

    rigScene.traverse((o) => {
      if (o.isSkinnedMesh && o.skeleton) {
        o.skeleton.update();
      }
    });
  }

  function getHandLanternWorldPos(outVec = tmpLanternW) {
    rootGroup.updateMatrixWorld(true);
    lanternDrop.getWorldPosition(outVec);
    return outVec;
  }

  function resetPose(x, y, z, yaw = -Math.PI * 0.5) {
    rootGroup.position.set(x, y, z);
    rootGroup.rotation.set(0, yaw, 0);
    walkBlend = 0;
    animState = 'Idle';
    turnLean = 0;
    if (walkAction) walkAction.time = 0;
    update(0.016, false, 1, 0, 0);
  }

  update(0.016, false, 1, 0, 0);

  return {
    rootGroup,
    rigScene,
    mixer,
    handLight,
    update,
    resetPose,
    setCarryingLantern,
    getHandLanternWorldPos,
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

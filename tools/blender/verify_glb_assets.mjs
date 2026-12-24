#!/usr/bin/env node
/**
 * glTF 2.0 Binary (.glb) & Official Three.js r170 Scene-Graph Validator
 * for 《影谷长卷》(Shadow Valley) Blender 5.3 PoC Assets.
 *
 * Validates:
 *   1. assets/models/palace_lantern.glb
 *   2. assets/models/water_pavilion_window.glb
 *
 * Checks binary GLB spec compliance, bufferView/accessor bounds, finite vertex/normal/UV data,
 * reconstructs full THREE.Group / THREE.Mesh / THREE.MeshPhysicalMaterial hierarchy using
 * official `vendor/three.module.min.js`, verifies triangle budgets, material slot names,
 * movable child objects (`LanternCore_Emissive`, `Tassel`, `WindowLeaf_Left`, `WindowLeaf_Right`),
 * world bounding boxes (meters), and live Three.js `rotation.y` / `rotation.z` pivot kinematics.
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import * as THREE from '../../vendor/three.module.min.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..', '..');

const COMPONENT_ARRAY = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};

const TYPE_COMPONENTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT3: 9,
  MAT4: 16,
};

function parseGlbAndBuildThreeScene(glbPath) {
  const buf = fs.readFileSync(glbPath);
  assert.ok(buf.length >= 28, `GLB file too small: ${glbPath}`);

  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  assert.equal(magic, 0x46546c67, 'Invalid GLB magic header (expected glTF)');
  assert.equal(version, 2, 'Expected glTF 2.0');
  assert.equal(totalLength, buf.length, 'GLB header length mismatch');

  // Chunk 0: JSON
  const jsonChunkLen = buf.readUInt32LE(12);
  const jsonChunkType = buf.readUInt32LE(16);
  assert.equal(jsonChunkType, 0x4e4f534a, 'Expected JSON chunk at offset 12');
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonChunkLen).toString('utf8'));

  // Chunk 1: BIN
  const binHeaderOffset = 20 + jsonChunkLen;
  const binChunkLen = buf.readUInt32LE(binHeaderOffset);
  const binChunkType = buf.readUInt32LE(binHeaderOffset + 4);
  assert.equal(binChunkType, 0x004e4942, 'Expected BIN chunk');
  const binStart = binHeaderOffset + 8;
  const binBuf = buf.subarray(binStart, binStart + binChunkLen);

  function readAccessor(accIdx) {
    const acc = gltf.accessors[accIdx];
    assert.ok(acc, `Missing accessor ${accIdx}`);
    const bv = gltf.bufferViews[acc.bufferView];
    assert.ok(bv, `Missing bufferView ${acc.bufferView}`);
    const TypedArr = COMPONENT_ARRAY[acc.componentType];
    assert.ok(TypedArr, `Unsupported componentType ${acc.componentType}`);
    const numComp = TYPE_COMPONENTS[acc.type];
    assert.ok(numComp, `Unsupported accessor type ${acc.type}`);

    const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const elemCount = acc.count * numComp;
    const byteLen = elemCount * TypedArr.BYTES_PER_ELEMENT;
    assert.ok(byteOffset + byteLen <= binBuf.length, `Accessor ${accIdx} exceeds BIN buffer`);

    // Copy to aligned ArrayBuffer for TypedArray safety
    const slice = binBuf.subarray(byteOffset, byteOffset + byteLen);
    const aligned = new Uint8Array(slice.length);
    aligned.set(slice);
    const arr = new TypedArr(aligned.buffer);

    if (TypedArr === Float32Array) {
      for (let i = 0; i < arr.length; i++) {
        assert.ok(Number.isFinite(arr[i]), `Non-finite float at accessor ${accIdx}[${i}]`);
      }
    }
    return { arr, numComp, count: acc.count, acc };
  }

  // Build THREE materials
  const threeMaterials = (gltf.materials || []).map((m) => {
    const pbr = m.pbrMetallicRoughness || {};
    const bc = pbr.baseColorFactor || [1, 1, 1, 1];
    const em = m.emissiveFactor || [0, 0, 0];
    const emStrength = m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1.0;

    const mat = new THREE.MeshPhysicalMaterial({
      name: m.name || 'UnnamedMaterial',
      color: new THREE.Color(bc[0], bc[1], bc[2]),
      opacity: bc[3] ?? 1.0,
      transparent: m.alphaMode === 'BLEND',
      metalness: pbr.metallicFactor ?? 0.0,
      roughness: pbr.roughnessFactor ?? 0.5,
      emissive: new THREE.Color(em[0], em[1], em[2]),
      emissiveIntensity: emStrength,
    });
    return mat;
  });

  let totalTriangles = 0;
  let totalVertices = 0;

  // Build THREE nodes
  const threeNodes = (gltf.nodes || []).map((n) => {
    let obj;
    if (n.mesh !== undefined) {
      const meshDef = gltf.meshes[n.mesh];
      assert.ok(meshDef && meshDef.primitives.length > 0, `Empty mesh ${n.mesh}`);

      const buildPrimitiveMesh = (prim, primName) => {
        const geom = new THREE.BufferGeometry();
        assert.ok(prim.attributes.POSITION !== undefined, `Missing POSITION in ${primName}`);
        assert.ok(prim.attributes.NORMAL !== undefined, `Missing NORMAL in ${primName}`);

        const pos = readAccessor(prim.attributes.POSITION);
        const nor = readAccessor(prim.attributes.NORMAL);
        geom.setAttribute('position', new THREE.BufferAttribute(pos.arr, 3));
        geom.setAttribute('normal', new THREE.BufferAttribute(nor.arr, 3));
        totalVertices += pos.count;

        if (prim.attributes.TEXCOORD_0 !== undefined) {
          const uv = readAccessor(prim.attributes.TEXCOORD_0);
          geom.setAttribute('uv', new THREE.BufferAttribute(uv.arr, 2));
        }

        if (prim.indices !== undefined) {
          const idx = readAccessor(prim.indices);
          for (let i = 0; i < idx.arr.length; i++) {
            assert.ok(idx.arr[i] < pos.count, `Out-of-range vertex index in ${primName}`);
          }
          geom.setIndex(new THREE.BufferAttribute(idx.arr, 1));
          totalTriangles += idx.count / 3;
        } else {
          totalTriangles += pos.count / 3;
        }

        const mat = prim.material !== undefined ? threeMaterials[prim.material] : new THREE.MeshStandardMaterial();
        const mObj = new THREE.Mesh(geom, mat);
        mObj.name = primName;
        return mObj;
      };

      if (meshDef.primitives.length === 1) {
        obj = buildPrimitiveMesh(meshDef.primitives[0], n.name || meshDef.name || 'Mesh');
      } else {
        obj = new THREE.Group();
        obj.name = n.name || meshDef.name || 'MultiMaterialGroup';
        meshDef.primitives.forEach((prim, idx) => {
          obj.add(buildPrimitiveMesh(prim, `${obj.name}_prim${idx}`));
        });
      }
    } else {
      obj = new THREE.Group();
      obj.name = n.name || 'Node';
    }

    if (n.translation) obj.position.fromArray(n.translation);
    if (n.rotation) obj.quaternion.fromArray(n.rotation);
    if (n.scale) obj.scale.fromArray(n.scale);
    if (n.matrix) {
      const m4 = new THREE.Matrix4().fromArray(n.matrix);
      m4.decompose(obj.position, obj.quaternion, obj.scale);
    }
    return obj;
  });

  // Wire parent-child hierarchy
  (gltf.nodes || []).forEach((n, idx) => {
    if (Array.isArray(n.children)) {
      for (const childIdx of n.children) {
        threeNodes[idx].add(threeNodes[childIdx]);
      }
    }
  });

  const sceneRoot = new THREE.Group();
  sceneRoot.name = 'GLTFScene';
  const defScene = gltf.scenes[gltf.scene ?? 0];
  for (const rootIdx of defScene.nodes) {
    sceneRoot.add(threeNodes[rootIdx]);
  }
  sceneRoot.updateMatrixWorld(true);

  const bbox = new THREE.Box3().setFromObject(sceneRoot);
  const size = new THREE.Vector3();
  bbox.getSize(size);

  return {
    filePath: glbPath,
    fileSizeKB: Number((buf.length / 1024).toFixed(1)),
    gltfVersion: gltf.asset?.version,
    generator: gltf.asset?.generator,
    triangles: totalTriangles,
    vertices: totalVertices,
    materials: threeMaterials.map((m) => ({
      name: m.name,
      transparent: m.transparent,
      opacity: Number(m.opacity.toFixed(3)),
      roughness: Number(m.roughness.toFixed(3)),
      metalness: Number(m.metalness.toFixed(3)),
      emissiveHex: `#${m.emissive.getHexString()}`,
      emissiveIntensity: Number(m.emissiveIntensity.toFixed(2)),
    })),
    nodeNames: threeNodes.map((n) => n.name),
    bboxMin: [Number(bbox.min.x.toFixed(4)), Number(bbox.min.y.toFixed(4)), Number(bbox.min.z.toFixed(4))],
    bboxMax: [Number(bbox.max.x.toFixed(4)), Number(bbox.max.y.toFixed(4)), Number(bbox.max.z.toFixed(4))],
    dimensionsM: {
      widthX: Number(size.x.toFixed(4)),
      heightY: Number(size.y.toFixed(4)),
      depthZ: Number(size.z.toFixed(4)),
    },
    sceneRoot,
  };
}

// ---------------------------------------------------------------------------
// 1. Validate Palace Lantern (`assets/models/palace_lantern.glb`)
// ---------------------------------------------------------------------------
const lanternPath = path.join(ROOT_DIR, 'assets', 'models', 'palace_lantern.glb');
const lantern = parseGlbAndBuildThreeScene(lanternPath);

assert.ok(
  lantern.triangles >= 4000 && lantern.triangles <= 18000,
  `Palace lantern triangles ${lantern.triangles} outside [4000, 18000]`
);
assert.ok(
  Math.abs(lantern.dimensionsM.heightY - 0.42) <= 0.015,
  `Palace lantern height ${lantern.dimensionsM.heightY}m expected ~0.42m`
);
// Origin (0,0,0) anchored at top hanging ring suspension point -> max Y near 0 (+0.002m wire crown), min Y ~ -0.419m
assert.ok(
  Math.abs(lantern.bboxMax[1]) <= 0.01 && Math.abs(lantern.bboxMin[1] + 0.42) <= 0.015,
  `Palace lantern top suspension point not anchored at Y=0: bboxY=[${lantern.bboxMin[1]}, ${lantern.bboxMax[1]}]`
);

const coreMat = lantern.materials.find((m) => m.name === 'LanternCore_Emissive');
assert.ok(coreMat, 'Missing required material slot LanternCore_Emissive');
assert.ok(coreMat.emissiveIntensity > 0 && coreMat.transparent, 'LanternCore_Emissive should be emissive & translucent');

const coreObj = lantern.sceneRoot.getObjectByName('LanternCore_Emissive');
const tasselObj = lantern.sceneRoot.getObjectByName('Tassel');
assert.ok(coreObj, 'Missing named child object LanternCore_Emissive');
assert.ok(tasselObj, 'Missing named child object Tassel');

// Test Three.js wind-pendulum rotation on `Tassel`
const tasselPivotBefore = tasselObj.getWorldPosition(new THREE.Vector3());
const tasselBoxBefore = new THREE.Box3().setFromObject(tasselObj);
tasselObj.rotation.z = THREE.MathUtils.degToRad(20);
lantern.sceneRoot.updateMatrixWorld(true);
const tasselPivotAfter = tasselObj.getWorldPosition(new THREE.Vector3());
const tasselBoxAfter = new THREE.Box3().setFromObject(tasselObj);
assert.ok(tasselPivotBefore.distanceTo(tasselPivotAfter) < 1e-6, 'Tassel pivot drifted during rotation');
assert.ok(Math.abs(tasselBoxAfter.max.x - tasselBoxBefore.max.x) > 0.03, 'Tassel tip did not swing horizontally');

// ---------------------------------------------------------------------------
// 2. Validate Water Pavilion Window (`assets/models/water_pavilion_window.glb`)
// ---------------------------------------------------------------------------
const windowPath = path.join(ROOT_DIR, 'assets', 'models', 'water_pavilion_window.glb');
const win = parseGlbAndBuildThreeScene(windowPath);

assert.ok(
  win.triangles >= 6000 && win.triangles <= 25000,
  `Water pavilion window triangles ${win.triangles} outside [6000, 25000]`
);
assert.ok(
  Math.abs(win.bboxMin[1]) <= 0.001,
  `Water pavilion window bottom should rest at Y=0, got ${win.bboxMin[1]}`
);
assert.ok(
  Math.abs(win.dimensionsM.widthX - 2.2) <= 0.08 && Math.abs(win.dimensionsM.heightY - 2.6) <= 0.08,
  `Water pavilion window dimensions (${win.dimensionsM.widthX} x ${win.dimensionsM.heightY}) expected ~2.2m x 2.6m`
);

const leafL = win.sceneRoot.getObjectByName('WindowLeaf_Left');
const leafR = win.sceneRoot.getObjectByName('WindowLeaf_Right');
assert.ok(leafL, 'Missing named movable child object WindowLeaf_Left');
assert.ok(leafR, 'Missing named movable child object WindowLeaf_Right');

// Test Three.js casement opening (`rotation.y`) around outer vertical wooden pivot pins
const pivotL0 = leafL.getWorldPosition(new THREE.Vector3());
const pivotR0 = leafR.getWorldPosition(new THREE.Vector3());
const boxLClosed = new THREE.Box3().setFromObject(leafL);
const boxRClosed = new THREE.Box3().setFromObject(leafR);
const closedGapX = boxRClosed.min.x - boxLClosed.max.x;

leafL.rotation.y = THREE.MathUtils.degToRad(-68);
leafR.rotation.y = THREE.MathUtils.degToRad(+68);
win.sceneRoot.updateMatrixWorld(true);

const pivotL1 = leafL.getWorldPosition(new THREE.Vector3());
const pivotR1 = leafR.getWorldPosition(new THREE.Vector3());
const boxLOpen = new THREE.Box3().setFromObject(leafL);
const boxROpen = new THREE.Box3().setFromObject(leafR);
const openGapX = boxROpen.min.x - boxLOpen.max.x;

assert.ok(pivotL0.distanceTo(pivotL1) < 1e-6 && pivotR0.distanceTo(pivotR1) < 1e-6, 'Window hinge pivots drifted');
assert.ok(openGapX > 0.80, `Expected wide-open clear central aperture > 0.80m at 68 deg, got ${openGapX.toFixed(3)}m`);

// Also test full 90 deg outward opening
leafL.rotation.y = THREE.MathUtils.degToRad(-90);
leafR.rotation.y = THREE.MathUtils.degToRad(+90);
win.sceneRoot.updateMatrixWorld(true);
const openGap90X = new THREE.Box3().setFromObject(leafR).min.x - new THREE.Box3().setFromObject(leafL).max.x;
assert.ok(openGap90X > 1.30, `Expected full 90 deg clear aperture > 1.30m, got ${openGap90X.toFixed(3)}m`);

const report = {
  threeRevision: THREE.REVISION,
  palaceLantern: {
    file: 'assets/models/palace_lantern.glb',
    fileSizeKB: lantern.fileSizeKB,
    generator: lantern.generator,
    triangles: lantern.triangles,
    vertices: lantern.vertices,
    bboxMinM: lantern.bboxMin,
    bboxMaxM: lantern.bboxMax,
    dimensionsM: lantern.dimensionsM,
    materials: lantern.materials,
    movableObjects: {
      LanternCore_Emissive: { present: true, materialSlot: 'LanternCore_Emissive' },
      Tassel: {
        present: true,
        pivotWorldM: [
          Number(tasselPivotBefore.x.toFixed(4)),
          Number(tasselPivotBefore.y.toFixed(4)),
          Number(tasselPivotBefore.z.toFixed(4)),
        ],
        swing20DegTipShiftXM: Number((tasselBoxAfter.max.x - tasselBoxBefore.max.x).toFixed(4)),
      },
    },
  },
  waterPavilionWindow: {
    file: 'assets/models/water_pavilion_window.glb',
    fileSizeKB: win.fileSizeKB,
    generator: win.generator,
    triangles: win.triangles,
    vertices: win.vertices,
    bboxMinM: win.bboxMin,
    bboxMaxM: win.bboxMax,
    dimensionsM: win.dimensionsM,
    materials: win.materials,
    movableObjects: {
      WindowLeaf_Left: {
        present: true,
        pivotWorldM: [Number(pivotL0.x.toFixed(4)), Number(pivotL0.y.toFixed(4)), Number(pivotL0.z.toFixed(4))],
      },
      WindowLeaf_Right: {
        present: true,
        pivotWorldM: [Number(pivotR0.x.toFixed(4)), Number(pivotR0.y.toFixed(4)), Number(pivotR0.z.toFixed(4))],
      },
      closedSeamGapXM: Number(closedGapX.toFixed(4)),
      open68DegClearApertureXM: Number(openGapX.toFixed(4)),
      open68DegForwardProjectionZM: Number(boxLOpen.max.z.toFixed(4)),
    },
  },
};

console.log(JSON.stringify(report, null, 2));

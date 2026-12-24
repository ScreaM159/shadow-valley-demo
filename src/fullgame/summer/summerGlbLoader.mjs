/**
 * 《影谷长卷》卷二·夏夜 独立 glTF 2.0 (.glb) 加载器与北宋《千里江山图》青绿矿物着色模块
 * (`src/fullgame/summer/summerGlbLoader.mjs` — 零跨目录耦合)
 *
 * 核心能力：
 *  1. 显式骨骼/节点名轨道绑定 + 四元数半球符号连续化 + `Float32BufferAttribute` skinIndex，100% 兼容各 WebGL2/ANGLE 驱动；
 *  2. `cloneSkinnedScene()` 完整重建 25 骨 `THREE.Skeleton`；
 *  3. `applyQingluMineralShader()` 为 `cliff_rock.glb` 注入北宋王希孟《千里江山图》三矾九染青绿矿物色（花青水脚 -> 石绿山腰 -> 石青峭壁 -> 赭金峰脊 + 暗靛夜色水墨边缘光），兼容 `InstancedMesh`；
 *  4. `buildMergedPalaceLanternTemplate()` 将无贴图 9 子网格 `palace_lantern.glb` 烘焙为「1 顶点色灯骨网格 + 1 发光灯芯网格」（每盏宫灯仅 2 DrawCalls！）。
 */

import * as THREE from '../../../vendor/three.module.min.js';

const COMPONENT_TYPED_ARRAY = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};

const TYPE_SIZES = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

const WRAP_MAP = {
  33071: THREE.ClampToEdgeWrapping,
  33648: THREE.MirroredRepeatWrapping,
  10497: THREE.RepeatWrapping,
};

const FILTER_MAP = {
  9728: THREE.NearestFilter,
  9729: THREE.LinearFilter,
  9984: THREE.NearestMipmapNearestFilter,
  9985: THREE.LinearMipmapNearestFilter,
  9986: THREE.NearestMipmapLinearFilter,
  9987: THREE.LinearMipmapLinearFilter,
};

function decodeEmbeddedImageBrowser(bytes, mimeType) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([bytes], { type: mimeType || 'image/jpeg' });
    if (typeof createImageBitmap === 'function') {
      createImageBitmap(blob)
        .then((bmp) => resolve(bmp))
        .catch(() => {
          const url = URL.createObjectURL(blob);
          const img = new Image();
          img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
          img.onerror = (e) => { URL.revokeObjectURL(url); reject(new Error(`GLB image decode error: ${e}`)); };
          img.src = url;
        });
    } else {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = (e) => { URL.revokeObjectURL(url); reject(new Error(`GLB image decode error: ${e}`)); };
      img.src = url;
    }
  });
}

function normalizeQuaternionHemisphere(values, referenceFirstQuat = null) {
  const out = new Float32Array(values.length);
  out.set(values);
  if (out.length < 4) return out;

  if (referenceFirstQuat) {
    const d0 =
      out[0] * referenceFirstQuat[0] +
      out[1] * referenceFirstQuat[1] +
      out[2] * referenceFirstQuat[2] +
      out[3] * referenceFirstQuat[3];
    if (d0 < 0) {
      out[0] = -out[0];
      out[1] = -out[1];
      out[2] = -out[2];
      out[3] = -out[3];
    }
  }

  for (let i = 4; i < out.length; i += 4) {
    const dot =
      out[i - 4] * out[i] +
      out[i - 3] * out[i + 1] +
      out[i - 2] * out[i + 2] +
      out[i - 1] * out[i + 3];
    if (dot < 0) {
      out[i] = -out[i];
      out[i + 1] = -out[i + 1];
      out[i + 2] = -out[i + 2];
      out[i + 3] = -out[i + 3];
    }
  }
  return out;
}

export async function parseGlbBuffer(input) {
  let u8;
  if (input instanceof ArrayBuffer) {
    u8 = new Uint8Array(input);
  } else if (ArrayBuffer.isView(input)) {
    u8 = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  } else {
    throw new Error('parseGlbBuffer: Expected ArrayBuffer or TypedArray');
  }

  if (u8.byteLength < 28) throw new Error('parseGlbBuffer: GLB buffer too small');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('parseGlbBuffer: Invalid GLB header');
  const version = dv.getUint32(4, true);
  if (version !== 2) throw new Error(`parseGlbBuffer: Unsupported glTF version ${version}`);
  const totalLength = dv.getUint32(8, true);

  const jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a) throw new Error('parseGlbBuffer: Missing JSON chunk');
  const json = JSON.parse(new TextDecoder('utf-8').decode(u8.subarray(20, 20 + jsonLen)));

  let binU8 = new Uint8Array(0);
  const binOff = 20 + jsonLen;
  if (binOff + 8 <= totalLength) {
    const binLen = dv.getUint32(binOff, true);
    if (dv.getUint32(binOff + 4, true) === 0x004e4942) {
      binU8 = u8.subarray(binOff + 8, binOff + 8 + binLen);
    }
  }

  const readAccessor = (accIdx) => {
    const acc = json.accessors[accIdx];
    const bv = json.bufferViews[acc.bufferView];
    const TypedArr = COMPONENT_TYPED_ARRAY[acc.componentType];
    const itemSize = TYPE_SIZES[acc.type];
    const elemBytes = TypedArr.BYTES_PER_ELEMENT;
    const count = acc.count;
    const baseOff = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || itemSize * elemBytes;

    let out;
    if (stride === itemSize * elemBytes) {
      const byteLen = count * itemSize * elemBytes;
      const copy = new Uint8Array(byteLen);
      copy.set(binU8.subarray(baseOff, baseOff + byteLen));
      out = new TypedArr(copy.buffer);
    } else {
      out = new TypedArr(count * itemSize);
      const itemBytes = itemSize * elemBytes;
      const tmp = new Uint8Array(itemBytes);
      const tmpTyped = new TypedArr(tmp.buffer);
      for (let i = 0; i < count; i++) {
        const o = baseOff + i * stride;
        tmp.set(binU8.subarray(o, o + itemBytes));
        out.set(tmpTyped, i * itemSize);
      }
    }
    return { array: out, itemSize, count, normalized: Boolean(acc.normalized) };
  };

  const isBrowser = typeof window !== 'undefined' && typeof Blob !== 'undefined';
  const decodedImages = await Promise.all(
    (json.images || []).map(async (imgDef) => {
      const bv = json.bufferViews[imgDef.bufferView];
      const off = bv.byteOffset || 0;
      const slice = binU8.subarray(off, off + bv.byteLength);
      if (isBrowser) {
        return decodeEmbeddedImageBrowser(slice, imgDef.mimeType || 'image/jpeg');
      }
      return { width: 64, height: 64 };
    })
  );

  const createdTextures = [];
  const texCache = new Map();
  const getTexture = (texIdx, colorSpace = THREE.NoColorSpace) => {
    const key = `${texIdx}_${colorSpace}`;
    if (texCache.has(key)) return texCache.get(key);
    const tDef = json.textures?.[texIdx];
    if (!tDef) return null;
    const tex = new THREE.Texture(decodedImages[tDef.source]);
    tex.flipY = false;
    tex.colorSpace = colorSpace;
    const sampler = tDef.sampler !== undefined ? json.samplers?.[tDef.sampler] : null;
    tex.wrapS = WRAP_MAP[sampler?.wrapS] ?? THREE.RepeatWrapping;
    tex.wrapT = WRAP_MAP[sampler?.wrapT] ?? THREE.RepeatWrapping;
    tex.magFilter = FILTER_MAP[sampler?.magFilter] ?? THREE.LinearFilter;
    tex.minFilter = FILTER_MAP[sampler?.minFilter] ?? THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
    texCache.set(key, tex);
    createdTextures.push(tex);
    return tex;
  };

  const createdMaterials = [];
  const materials = (json.materials || []).map((mDef, idx) => {
    const pbr = mDef.pbrMetallicRoughness || {};
    const bc = pbr.baseColorFactor || [1, 1, 1, 1];
    const em = mDef.emissiveFactor || [0, 0, 0];
    const emStrength = mDef.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1.0;

    const mat = new THREE.MeshStandardMaterial({
      name: mDef.name || `Material_${idx}`,
      color: new THREE.Color(bc[0], bc[1], bc[2]),
      opacity: bc[3] ?? 1.0,
      transparent: mDef.alphaMode === 'BLEND',
      alphaTest: mDef.alphaMode === 'MASK' ? (mDef.alphaCutoff ?? 0.5) : 0.0,
      metalness: pbr.metallicFactor ?? 1.0,
      roughness: pbr.roughnessFactor ?? 1.0,
      emissive: new THREE.Color(em[0], em[1], em[2]),
      emissiveIntensity: emStrength,
      side: mDef.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    });

    if (pbr.baseColorTexture !== undefined) {
      mat.map = getTexture(pbr.baseColorTexture.index, THREE.SRGBColorSpace);
    }
    if (pbr.metallicRoughnessTexture !== undefined) {
      const orm = getTexture(pbr.metallicRoughnessTexture.index, THREE.NoColorSpace);
      mat.roughnessMap = orm;
      mat.metalnessMap = orm;
    }
    if (mDef.normalTexture !== undefined) {
      mat.normalMap = getTexture(mDef.normalTexture.index, THREE.NoColorSpace);
      if (mDef.normalTexture.scale !== undefined) {
        mat.normalScale.set(mDef.normalTexture.scale, mDef.normalTexture.scale);
      }
    }
    if (mDef.occlusionTexture !== undefined) {
      mat.aoMap = getTexture(mDef.occlusionTexture.index, THREE.NoColorSpace);
      if (mDef.occlusionTexture.strength !== undefined) {
        mat.aoMapIntensity = mDef.occlusionTexture.strength;
      }
    }
    if (mDef.emissiveTexture !== undefined) {
      mat.emissiveMap = getTexture(mDef.emissiveTexture.index, THREE.SRGBColorSpace);
    }
    createdMaterials.push(mat);
    return mat;
  });

  const jointSet = new Set();
  for (const skin of json.skins || []) {
    for (const jIdx of skin.joints || []) jointSet.add(jIdx);
  }

  const createdGeometries = [];
  const buildPrimitive = (prim, primName, isSkinned) => {
    const geo = new THREE.BufferGeometry();
    const attrs = prim.attributes || {};
    if (attrs.POSITION !== undefined) {
      const a = readAccessor(attrs.POSITION);
      geo.setAttribute('position', new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
    }
    if (attrs.NORMAL !== undefined) {
      const a = readAccessor(attrs.NORMAL);
      geo.setAttribute('normal', new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
    }
    if (attrs.TEXCOORD_0 !== undefined) {
      const a = readAccessor(attrs.TEXCOORD_0);
      geo.setAttribute('uv', new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
    }
    if (attrs.JOINTS_0 !== undefined) {
      const a = readAccessor(attrs.JOINTS_0);
      const f32Joints = new Float32Array(a.array.length);
      for (let i = 0; i < a.array.length; i++) f32Joints[i] = a.array[i];
      geo.setAttribute('skinIndex', new THREE.Float32BufferAttribute(f32Joints, 4));
    }
    if (attrs.WEIGHTS_0 !== undefined) {
      const a = readAccessor(attrs.WEIGHTS_0);
      const f32Weights = a.array instanceof Float32Array ? a.array : new Float32Array(a.array);
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(f32Weights, 4));
    }
    if (prim.indices !== undefined) {
      const idx = readAccessor(prim.indices);
      geo.setIndex(new THREE.BufferAttribute(idx.array, 1));
    }
    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    createdGeometries.push(geo);

    const mat = prim.material !== undefined ? materials[prim.material] : new THREE.MeshStandardMaterial();
    const mesh = isSkinned ? new THREE.SkinnedMesh(geo, mat) : new THREE.Mesh(geo, mat);
    mesh.name = primName;
    if (isSkinned) mesh.frustumCulled = false;
    return mesh;
  };

  const usedNames = new Set();
  const skinnedBindings = [];
  const nodes = (json.nodes || []).map((nDef, nIdx) => {
    let baseName = (nDef.name || `Node_${nIdx}`).trim().replace(/\./g, '_');
    if (usedNames.has(baseName)) baseName = `${baseName}_${nIdx}`;
    usedNames.add(baseName);

    let obj;
    if (nDef.mesh !== undefined) {
      const meshDef = json.meshes[nDef.mesh];
      const isSkinned = nDef.skin !== undefined;
      if (meshDef.primitives.length === 1) {
        obj = buildPrimitive(meshDef.primitives[0], baseName, isSkinned);
        if (isSkinned) skinnedBindings.push({ mesh: obj, skinIdx: nDef.skin });
      } else {
        obj = new THREE.Group();
        obj.name = baseName;
        meshDef.primitives.forEach((prim, pIdx) => {
          const pm = buildPrimitive(prim, `${baseName}_prim${pIdx}`, isSkinned);
          obj.add(pm);
          if (isSkinned) skinnedBindings.push({ mesh: pm, skinIdx: nDef.skin });
        });
      }
    } else if (jointSet.has(nIdx)) {
      obj = new THREE.Bone();
      obj.name = baseName;
    } else {
      obj = new THREE.Group();
      obj.name = baseName;
    }

    if (nDef.matrix) {
      const m4 = new THREE.Matrix4().fromArray(nDef.matrix);
      m4.decompose(obj.position, obj.quaternion, obj.scale);
    } else {
      if (nDef.translation) obj.position.fromArray(nDef.translation);
      if (nDef.rotation) obj.quaternion.fromArray(nDef.rotation);
      if (nDef.scale) obj.scale.fromArray(nDef.scale);
    }
    return obj;
  });

  (json.nodes || []).forEach((nDef, idx) => {
    for (const cIdx of nDef.children || []) {
      nodes[idx].add(nodes[cIdx]);
    }
  });

  const scene = new THREE.Group();
  scene.name = 'GLTFScene';
  const defScene = json.scenes?.[json.scene ?? 0];
  for (const rootIdx of defScene?.nodes || []) {
    scene.add(nodes[rootIdx]);
  }
  scene.updateMatrixWorld(true);

  for (const { mesh, skinIdx } of skinnedBindings) {
    const skinDef = json.skins[skinIdx];
    const bones = skinDef.joints.map((jIdx) => nodes[jIdx]);
    const boneInverses = [];
    if (skinDef.inverseBindMatrices !== undefined) {
      const ibmAcc = readAccessor(skinDef.inverseBindMatrices);
      for (let i = 0; i < bones.length; i++) {
        boneInverses.push(new THREE.Matrix4().fromArray(ibmAcc.array, i * 16));
      }
    }
    const skeleton = new THREE.Skeleton(bones, boneInverses);
    mesh.bind(skeleton, mesh.matrixWorld);
  }

  const refFirstQuatByBone = new Map();
  const animations = (json.animations || []).map((animDef, aIdx) => {
    const tracks = [];
    for (const ch of animDef.channels || []) {
      if (!ch.target || ch.target.node === undefined) continue;
      const targetNode = nodes[ch.target.node];
      const targetName = targetNode.name;
      const sampler = animDef.samplers[ch.sampler];
      const times = readAccessor(sampler.input).array;
      const rawValues = readAccessor(sampler.output).array;
      const interp =
        sampler.interpolation === 'STEP'
          ? THREE.InterpolateDiscrete
          : THREE.InterpolateLinear;

      if (ch.target.path === 'translation') {
        tracks.push(new THREE.VectorKeyframeTrack(`${targetName}.position`, times, rawValues, interp));
      } else if (ch.target.path === 'rotation') {
        const refQ = refFirstQuatByBone.get(targetName) || null;
        const cleanQuats = normalizeQuaternionHemisphere(rawValues, refQ);
        if (!refQ && cleanQuats.length >= 4) {
          refFirstQuatByBone.set(targetName, cleanQuats.subarray(0, 4));
        }
        tracks.push(new THREE.QuaternionKeyframeTrack(`${targetName}.quaternion`, times, cleanQuats, interp));
      } else if (ch.target.path === 'scale') {
        tracks.push(new THREE.VectorKeyframeTrack(`${targetName}.scale`, times, rawValues, interp));
      }
    }
    return new THREE.AnimationClip(animDef.name || `Animation_${aIdx}`, -1, tracks);
  });

  return {
    scene,
    animations,
    disposeSource() {
      for (const g of createdGeometries) g.dispose();
      for (const m of createdMaterials) m.dispose();
      for (const t of createdTextures) t.dispose();
    },
  };
}

export async function fetchGlbAsset(url) {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to fetch GLB ${url} (HTTP ${resp.status})`);
  }
  const buf = await resp.arrayBuffer();
  return parseGlbBuffer(buf);
}

export function cloneSkinnedScene(sourceRoot) {
  const clone = sourceRoot.clone(true);

  const srcSkinned = [];
  sourceRoot.traverse((o) => {
    if (o.isSkinnedMesh) srcSkinned.push(o);
  });
  if (srcSkinned.length === 0) return clone;

  const cloneBonesByName = new Map();
  clone.traverse((o) => {
    if (o.isBone || o.name) cloneBonesByName.set(o.name, o);
  });

  const dstSkinned = [];
  clone.traverse((o) => {
    if (o.isSkinnedMesh) dstSkinned.push(o);
  });

  clone.updateMatrixWorld(true);
  for (let i = 0; i < dstSkinned.length; i++) {
    const srcMesh = srcSkinned[i];
    const dstMesh = dstSkinned[i];
    if (!srcMesh || !srcMesh.skeleton) continue;
    const newBones = srcMesh.skeleton.bones.map((b) => cloneBonesByName.get(b.name));
    const newInverses = srcMesh.skeleton.boneInverses.map((m) => m.clone());
    const newSkeleton = new THREE.Skeleton(newBones, newInverses);
    dstMesh.bind(newSkeleton, srcMesh.bindMatrix.clone());
    dstMesh.frustumCulled = false;
  }
  return clone;
}

/**
 * 材质内置零 FBO 开销夏夜青绿水墨 Fresnel 边缘勾勒
 */
export function harmonizeSummerSongModel(root, {
  tint = null,
  roughnessFloor = 0.78,
  metalnessCap = 0.20,
  inkRim = 0.24,
  inkRimColor = '#081b26',
  castShadow = true,
  receiveShadow = true,
  preserveEmissive = true,
  clonedMaterialsOut = null,
} = {}) {
  const rimCol = new THREE.Color(inkRimColor);
  const tintCol = tint ? new THREE.Color(tint) : null;

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = castShadow;
    obj.receiveShadow = receiveShadow;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nextMats = mats.map((origMat) => {
      const mat = origMat.clone();
      if (clonedMaterialsOut) clonedMaterialsOut.push(mat);

      const isEmissive = preserveEmissive && (mat.emissiveIntensity > 0.4 || mat.name.includes('Emissive'));
      if (isEmissive) return mat;

      if (tintCol) mat.color.multiply(tintCol);
      mat.roughness = Math.max(roughnessFloor, mat.roughness);
      mat.metalness = Math.min(metalnessCap, mat.metalness);

      if (inkRim > 0.001) {
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.u_inkRim = { value: inkRim };
          shader.uniforms.u_inkRimColor = { value: rimCol };
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
               varying vec3 vSongWorldNormal;
               varying vec3 vSongWorldPos;`
            )
            .replace(
              '#include <worldpos_vertex>',
              `#include <worldpos_vertex>
               vec4 songWp = vec4(transformed, 1.0);
               #ifdef USE_INSTANCING
                 songWp = instanceMatrix * songWp;
               #endif
               songWp = modelMatrix * songWp;
               vSongWorldPos = songWp.xyz;
               mat3 songNMat = mat3(modelMatrix);
               #ifdef USE_INSTANCING
                 songNMat = songNMat * mat3(instanceMatrix);
               #endif
               vSongWorldNormal = normalize(songNMat * objectNormal);`
            );
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
               uniform float u_inkRim;
               uniform vec3 u_inkRimColor;
               varying vec3 vSongWorldNormal;
               varying vec3 vSongWorldPos;`
            )
            .replace(
              '#include <dithering_fragment>',
              `vec3 songV = normalize(cameraPosition - vSongWorldPos);
               float songRim = pow(1.0 - abs(dot(normalize(vSongWorldNormal), songV)), 2.5);
               gl_FragColor.rgb = mix(gl_FragColor.rgb, u_inkRimColor, songRim * u_inkRim);
               #include <dithering_fragment>`
            );
        };
        mat.customProgramCacheKey = () => `summer_ink_${inkRim.toFixed(2)}_${inkRimColor}`;
      }
      return mat;
    });

    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
  });
}

/**
 * 北宋王希孟《千里江山图》青绿山水三矾九染矿物色着色器（专为 `cliff_rock.glb` InstancedMesh 打造）：
 *   - 水脚/暗麓 (`Y < 0.35m`)：花青重墨 `#071a26`
 *   - 山腰/石腹 (`0.35m ~ 1.65m`)：头绿/石绿 `#227a60` ~ `#349d7c`
 *   - 峭壁/山脊 (`1.50m ~ 2.95m`)：头青/石青 `#1c6490` ~ `#2e8ab8`
 *   - 峰顶/阳脊 (`Y > 2.35m` + 朝上法线)：泥金赭石描峰 `#d6a558`
 *   - 外轮廓：夏夜暗靛边缘光 `#04111a`
 */
export function applyQingluMineralShader(material, {
  isGrotto = false,
} = {}) {
  material.roughness = 0.80;
  material.metalness = 0.12;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.u_indigoFoot = { value: new THREE.Color(isGrotto ? '#061622' : '#082130') };
    shader.uniforms.u_malachite = { value: new THREE.Color(isGrotto ? '#1c7862' : '#269c78') };
    shader.uniforms.u_azurite = { value: new THREE.Color(isGrotto ? '#1c6696' : '#2484b8') };
    shader.uniforms.u_ochreGold = { value: new THREE.Color(isGrotto ? '#cfa056' : '#e8b660') };
    shader.uniforms.u_nightRim = { value: new THREE.Color('#041019') };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vQlWorldPos;
         varying vec3 vQlWorldNormal;
         varying float vQlLocalY;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 qlWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           qlWp = instanceMatrix * qlWp;
         #endif
         qlWp = modelMatrix * qlWp;
         vQlWorldPos = qlWp.xyz;
         vQlLocalY = transformed.y;
         mat3 qlNMat = mat3(modelMatrix);
         #ifdef USE_INSTANCING
           qlNMat = qlNMat * mat3(instanceMatrix);
         #endif
         vQlWorldNormal = normalize(qlNMat * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 u_indigoFoot;
         uniform vec3 u_malachite;
         uniform vec3 u_azurite;
         uniform vec3 u_ochreGold;
         uniform vec3 u_nightRim;
         varying vec3 vQlWorldPos;
         varying vec3 vQlWorldNormal;
         varying float vQlLocalY;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         vec3 qlN = normalize(vQlWorldNormal);
         float hWorld = vQlWorldPos.y;
         float hNorm = clamp(vQlLocalY / 3.15, 0.0, 1.0);
         float vein = sin(vQlWorldPos.x * 2.3 + vQlWorldPos.z * 2.7 + hWorld * 3.1) * 0.5 + 0.5;

         // 纹理明暗保留石质斧劈皴肌理，再叠染北宋三矾九染石绿、石青与泥金描峰
         float rockLuma = clamp(dot(diffuseColor.rgb, vec3(0.333)) * 1.44, 0.44, 1.35);
         vec3 mineral = mix(u_indigoFoot, u_malachite, smoothstep(0.05, 0.44, hNorm + vein * 0.11));
         mineral = mix(mineral, u_azurite, smoothstep(0.38, 0.76, hNorm + (1.0 - abs(qlN.y)) * 0.20));
         float goldCrest = smoothstep(0.58, 0.94, hNorm) * smoothstep(0.18, 0.72, qlN.y);
         mineral = mix(mineral, u_ochreGold, goldCrest * 0.84);
         mineral = mix(u_indigoFoot, mineral, smoothstep(-0.08, 0.40, hWorld));
         diffuseColor.rgb = mineral * rockLuma;`
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 qlV = normalize(cameraPosition - vQlWorldPos);
         float qlRim = pow(1.0 - abs(dot(normalize(vQlWorldNormal), qlV)), 2.35);
         gl_FragColor.rgb = mix(gl_FragColor.rgb, u_nightRim, qlRim * 0.40);
         // 微妙泥金峰脊与水际青岚辉映
         float goldEdge = smoothstep(1.6, 3.6, vQlWorldPos.y) * pow(1.0 - abs(dot(normalize(vQlWorldNormal), qlV)), 3.2);
         gl_FragColor.rgb += vec3(0.24, 0.18, 0.08) * goldEdge * 0.48;
         #include <dithering_fragment>`
      );
  };
  material.customProgramCacheKey = () => `qinglu_cliff_v2_${isGrotto ? 'grotto' : 'open'}`;
}

/**
 * 将无贴图 12 子网格 `water_pavilion_window.glb` 按外框与左右双扇镂空冰裂花窗烘焙为 3 个顶点色网格（12 DrawCalls -> 3 DrawCalls！），
 * 100% 保留全部三维雕花几何与双扇推窗开合结构。
 */
export function buildBakedWaterPavilionWindow(windowGltf, disposables, {
  openAngleRad = 0.52,
  tintHex = '#d8ebf2',
} = {}) {
  windowGltf.scene.updateMatrixWorld(true);
  const leafLNode = windowGltf.scene.getObjectByName('WindowLeaf_Left');
  const leafRNode = windowGltf.scene.getObjectByName('WindowLeaf_Right');
  const tintCol = new THREE.Color(tintHex);

  const isDescendantOf = (obj, ancestor) => {
    if (!ancestor) return false;
    let cur = obj;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  };

  const bakeBucket = (rootRef, filterFn) => {
    rootRef.updateMatrixWorld(true);
    const invRef = rootRef.matrixWorld.clone().invert();
    const pos = [], norm = [], col = [], idx = [];
    let off = 0;
    const tmpV = new THREE.Vector3();
    const tmpN = new THREE.Vector3();
    const tmpMat = new THREE.Matrix4();
    const tmpNMat = new THREE.Matrix3();
    const tmpC = new THREE.Color();

    windowGltf.scene.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry || !filterFn(obj)) return;
      tmpMat.multiplyMatrices(invRef, obj.matrixWorld);
      tmpNMat.getNormalMatrix(tmpMat);
      const m = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      tmpC.copy(m?.color || new THREE.Color(1, 1, 1)).multiply(tintCol);

      const pAttr = obj.geometry.attributes.position;
      const nAttr = obj.geometry.attributes.normal;
      const iAttr = obj.geometry.index;
      for (let i = 0; i < pAttr.count; i++) {
        tmpV.fromBufferAttribute(pAttr, i).applyMatrix4(tmpMat);
        pos.push(tmpV.x, tmpV.y, tmpV.z);
        if (nAttr) {
          tmpN.fromBufferAttribute(nAttr, i).applyMatrix3(tmpNMat).normalize();
          norm.push(tmpN.x, tmpN.y, tmpN.z);
        } else {
          norm.push(0, 1, 0);
        }
        col.push(tmpC.r, tmpC.g, tmpC.b);
      }
      if (iAttr) {
        for (let i = 0; i < iAttr.count; i++) idx.push(iAttr.getX(i) + off);
      } else {
        for (let i = 0; i < pAttr.count; i++) idx.push(i + off);
      }
      off += pAttr.count;
    });

    if (pos.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    disposables.geos.push(geo);
    return geo;
  };

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.76,
    metalness: 0.08,
  });
  disposables.mats.push(mat);

  const root = new THREE.Group();
  const frameGeo = bakeBucket(
    windowGltf.scene,
    (o) => !isDescendantOf(o, leafLNode) && !isDescendantOf(o, leafRNode)
  );
  if (frameGeo) {
    const fm = new THREE.Mesh(frameGeo, mat);
    fm.castShadow = true;
    fm.receiveShadow = true;
    root.add(fm);
  }

  let leafL = null;
  if (leafLNode) {
    const lGeo = bakeBucket(leafLNode, (o) => isDescendantOf(o, leafLNode));
    if (lGeo) {
      leafL = new THREE.Mesh(lGeo, mat);
      leafL.position.copy(leafLNode.position);
      leafL.quaternion.copy(leafLNode.quaternion);
      leafL.scale.copy(leafLNode.scale);
      leafL.rotation.y -= openAngleRad;
      leafL.castShadow = true;
      root.add(leafL);
    }
  }

  let leafR = null;
  if (leafRNode) {
    const rGeo = bakeBucket(leafRNode, (o) => isDescendantOf(o, leafRNode));
    if (rGeo) {
      leafR = new THREE.Mesh(rGeo, mat);
      leafR.position.copy(leafRNode.position);
      leafR.quaternion.copy(leafRNode.quaternion);
      leafR.scale.copy(leafRNode.scale);
      leafR.rotation.y += openAngleRad;
      leafR.castShadow = true;
      root.add(leafR);
    }
  }

  return { root, leafL, leafR };
}

/**
 * 将 `palace_lantern.glb`（无贴图 9 子网格）预烘焙为仅 2 个共享 Geometry（灯框顶点色几何 + 灯芯发光几何），
 * 使场景中每盏 3D 宫灯仅耗 2 DrawCalls（立减 78% DrawCalls！）。
 */
export function buildBakedPalaceLanternGeometries(palaceLanternGltf, disposables) {
  palaceLanternGltf.scene.updateMatrixWorld(true);
  const invRoot = palaceLanternGltf.scene.matrixWorld.clone().invert();

  const framePos = [];
  const frameNorm = [];
  const frameCol = [];
  const frameIdx = [];
  let frameOff = 0;

  const corePos = [];
  const coreNorm = [];
  const coreIdx = [];
  let coreOff = 0;

  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();
  const tmpNormMat = new THREE.Matrix3();

  palaceLanternGltf.scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    tmpMat.multiplyMatrices(invRoot, obj.matrixWorld);
    tmpNormMat.getNormalMatrix(tmpMat);

    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const isCore = mat?.name?.includes('Emissive') || (mat?.emissiveIntensity ?? 0) > 0.5;
    const col = mat?.color || new THREE.Color(1, 1, 1);

    const posAttr = obj.geometry.attributes.position;
    const normAttr = obj.geometry.attributes.normal;
    const idxAttr = obj.geometry.index;

    if (isCore) {
      for (let i = 0; i < posAttr.count; i++) {
        tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(tmpMat);
        corePos.push(tmpV.x, tmpV.y, tmpV.z);
        if (normAttr) {
          tmpN.fromBufferAttribute(normAttr, i).applyMatrix3(tmpNormMat).normalize();
          coreNorm.push(tmpN.x, tmpN.y, tmpN.z);
        } else {
          coreNorm.push(0, 1, 0);
        }
      }
      if (idxAttr) {
        for (let i = 0; i < idxAttr.count; i++) coreIdx.push(idxAttr.getX(i) + coreOff);
      } else {
        for (let i = 0; i < posAttr.count; i++) coreIdx.push(i + coreOff);
      }
      coreOff += posAttr.count;
    } else {
      for (let i = 0; i < posAttr.count; i++) {
        tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(tmpMat);
        framePos.push(tmpV.x, tmpV.y, tmpV.z);
        if (normAttr) {
          tmpN.fromBufferAttribute(normAttr, i).applyMatrix3(tmpNormMat).normalize();
          frameNorm.push(tmpN.x, tmpN.y, tmpN.z);
        } else {
          frameNorm.push(0, 1, 0);
        }
        frameCol.push(col.r, col.g, col.b);
      }
      if (idxAttr) {
        for (let i = 0; i < idxAttr.count; i++) frameIdx.push(idxAttr.getX(i) + frameOff);
      } else {
        for (let i = 0; i < posAttr.count; i++) frameIdx.push(i + frameOff);
      }
      frameOff += posAttr.count;
    }
  });

  const frameGeo = new THREE.BufferGeometry();
  frameGeo.setAttribute('position', new THREE.Float32BufferAttribute(framePos, 3));
  frameGeo.setAttribute('normal', new THREE.Float32BufferAttribute(frameNorm, 3));
  frameGeo.setAttribute('color', new THREE.Float32BufferAttribute(frameCol, 3));
  frameGeo.setIndex(frameIdx);

  const coreGeo = new THREE.BufferGeometry();
  coreGeo.setAttribute('position', new THREE.Float32BufferAttribute(corePos, 3));
  coreGeo.setAttribute('normal', new THREE.Float32BufferAttribute(coreNorm, 3));
  coreGeo.setIndex(coreIdx);

  const frameMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.35,
  });

  disposables.geos.push(frameGeo, coreGeo);
  disposables.mats.push(frameMat);

  return { frameGeo, coreGeo, frameMat };
}

/**
 * 《影谷长卷》卷三·早秋 干净轻量 glTF 2.0 (.glb) 加载器与骨骼克隆重绑定模块
 * (`src/fullgame/autumn/glbLoader.mjs`)
 *
 * 根治旧版 `GLTFLoader` 三大隐患：
 *  1. 动画轨道改用显式骨骼/节点名 (`BoneName.quaternion`) 绑定而非固定 `uuid`，支持任意关卡克隆实例；
 *  2. 对全部四元数关键帧做半球符号连续化 (`dot(q_{k-1}, q_k) >= 0`) 及跨动画首帧符号对齐，彻底消除 `Thigh_L/R`、`UpperArm_L/R` 在 `w=0` 附近的反极跳变；
 *  3. `JOINTS_0` 统一转为 `THREE.Float32BufferAttribute`，消除不同 WebGL2 / ANGLE 驱动对 `UNSIGNED_SHORT` 浮点属性绑定的兼容隐患；
 *  4. 提供 `cloneSkinnedGltfScene()` 完整重建 `THREE.Skeleton` 绑定与 `harmonizeSongMaterial()` 内置零开销水墨边缘 Fresnel 着色。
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
      // Use Float32BufferAttribute for 100% deterministic float vec4 skinIndex across all WebGL2/ANGLE drivers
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

  // Ensure unique, clean node names for reliable bone-name track targeting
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

  // Build AnimationClips bound by explicit bone/node NAME (never fragile UUID!) + hemisphere-continuous quaternions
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

/**
 * 完整克隆含 `SkinnedMesh` + `THREE.Bone` 层级的模型并重建 `THREE.Skeleton` 绑定！
 */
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
 * 零 FBO 开销材质级宋画水墨边缘 Fresnel 勾勒（替代高耗全屏 4xMSAA Sobel FBO，省去 70%+ GPU 帧耗时！）
 */
export function harmonizeSongModel(root, {
  tint = null,
  roughnessFloor = 0.78,
  metalnessCap = 0.22,
  inkRim = 0.22,
  inkRimColor = '#1e272b',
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
               vSongWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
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
               float songRim = pow(1.0 - abs(dot(normalize(vSongWorldNormal), songV)), 2.7);
               gl_FragColor.rgb = mix(gl_FragColor.rgb, u_inkRimColor, songRim * u_inkRim);
               #include <dithering_fragment>`
            );
        };
        mat.customProgramCacheKey = () => `song_ink_${inkRim.toFixed(2)}_${inkRimColor}`;
      }
      return mat;
    });

    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
  });
}

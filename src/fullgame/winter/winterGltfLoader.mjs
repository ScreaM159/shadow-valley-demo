/**
 * 独立轻量 glTF 2.0 Binary (.glb) 加载器 (`src/fullgame/winter/winterGltfLoader.mjs`)
 * 专供《影谷长卷》卷四·冬夜加载 `assets/models/opt/*.glb`，零外部依赖，支持完整纹理/PBR材质解析与资源释放。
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

function decodeEmbeddedImage(bytes, mimeType) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([bytes], { type: mimeType || 'image/jpeg' });
    if (typeof createImageBitmap === 'function') {
      createImageBitmap(blob)
        .then((bmp) => resolve(bmp))
        .catch(() => {
          const url = URL.createObjectURL(blob);
          const img = new Image();
          img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
          };
          img.onerror = (e) => {
            URL.revokeObjectURL(url);
            reject(new Error(`GLB image decode failed: ${e}`));
          };
          img.src = url;
        });
    } else {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = (e) => {
        URL.revokeObjectURL(url);
        reject(new Error(`GLB image decode failed: ${e}`));
      };
      img.src = url;
    }
  });
}

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export class WinterGLTFLoader {
  async loadAsync(url) {
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} loading GLB: ${url}`);
    }
    const buf = await resp.arrayBuffer();
    return this.parseAsync(buf);
  }

  async parseAsync(input) {
    let u8;
    if (input instanceof ArrayBuffer) {
      u8 = new Uint8Array(input);
    } else if (ArrayBuffer.isView(input)) {
      u8 = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    } else {
      throw new Error('WinterGLTFLoader: Expected ArrayBuffer or TypedArray');
    }

    if (u8.byteLength < 28) throw new Error('WinterGLTFLoader: GLB too small');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const magic = dv.getUint32(0, true);
    const version = dv.getUint32(4, true);
    const totalLength = dv.getUint32(8, true);
    if (magic !== 0x46546c67 || version !== 2 || totalLength > u8.byteLength) {
      throw new Error('WinterGLTFLoader: Invalid GLB header');
    }

    const jsonLen = dv.getUint32(12, true);
    const jsonType = dv.getUint32(16, true);
    if (jsonType !== 0x4e4f534a) throw new Error('WinterGLTFLoader: Missing JSON chunk');

    const json = JSON.parse(new TextDecoder('utf-8').decode(u8.subarray(20, 20 + jsonLen)));
    let binU8 = new Uint8Array(0);
    const binOff = 20 + jsonLen;
    if (binOff + 8 <= totalLength) {
      const binLen = dv.getUint32(binOff, true);
      const binType = dv.getUint32(binOff + 4, true);
      if (binType === 0x004e4942) {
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
      return { array: out, itemSize, normalized: Boolean(acc.normalized) };
    };

    const decodedImages = await Promise.all(
      (json.images || []).map((imgDef) => {
        const bv = json.bufferViews[imgDef.bufferView];
        const off = bv.byteOffset || 0;
        const slice = binU8.subarray(off, off + bv.byteLength);
        return decodeEmbeddedImage(slice, imgDef.mimeType || 'image/jpeg');
      })
    );

    const textures = [];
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
      textures.push(tex);
      return tex;
    };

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
      return mat;
    });

    const geometries = [];
    const buildPrimitive = (prim, primName) => {
      const geo = new THREE.BufferGeometry();
      geometries.push(geo);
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
      if (prim.indices !== undefined) {
        const idx = readAccessor(prim.indices);
        geo.setIndex(new THREE.BufferAttribute(idx.array, 1));
      }
      if (!geo.attributes.normal) {
        geo.computeVertexNormals();
      }
      const mat = prim.material !== undefined ? materials[prim.material] : new THREE.MeshStandardMaterial();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = primName;
      return mesh;
    };

    const nodes = (json.nodes || []).map((nDef, nIdx) => {
      let obj;
      const baseName = nDef.name || `Node_${nIdx}`;
      if (nDef.mesh !== undefined) {
        const meshDef = json.meshes[nDef.mesh];
        if (meshDef.primitives.length === 1) {
          obj = buildPrimitive(meshDef.primitives[0], baseName);
        } else {
          obj = new THREE.Group();
          obj.name = baseName;
          meshDef.primitives.forEach((prim, pIdx) => {
            obj.add(buildPrimitive(prim, `${baseName}_prim${pIdx}`));
          });
        }
      } else {
        obj = new THREE.Group();
        obj.name = baseName;
      }

      if (nDef.matrix) {
        new THREE.Matrix4().fromArray(nDef.matrix).decompose(obj.position, obj.quaternion, obj.scale);
      } else {
        if (nDef.translation) obj.position.fromArray(nDef.translation);
        if (nDef.rotation) obj.quaternion.fromArray(nDef.rotation);
        if (nDef.scale) obj.scale.fromArray(nDef.scale);
      }
      return obj;
    });

    (json.nodes || []).forEach((nDef, idx) => {
      for (const cIdx of nDef.children || []) nodes[idx].add(nodes[cIdx]);
    });

    const scene = new THREE.Group();
    scene.name = 'GLTFScene';
    const defScene = json.scenes?.[json.scene ?? 0];
    for (const rootIdx of defScene?.nodes || []) scene.add(nodes[rootIdx]);
    scene.updateMatrixWorld(true);

    return { scene, textures, materials, geometries, decodedImages };
  }
}

/**
 * Resolve winter `.glb` asset URL cleanly across arbitrary host pages or `ctx.assetBase` formats.
 */
export function resolveWinterGlbCandidates(assetBase, fileName) {
  const candidates = [];
  if (typeof assetBase === 'string' && assetBase.trim().length > 0) {
    const clean = assetBase.trim().replace(/\/+$/, '');
    if (clean.endsWith('/models/opt') || clean.endsWith('/opt')) {
      candidates.push(`${clean}/${fileName}`);
    } else if (clean.endsWith('/models')) {
      candidates.push(`${clean}/opt/${fileName}`);
    } else if (clean.endsWith('/assets') || clean === 'assets') {
      candidates.push(`${clean}/models/opt/${fileName}`);
    } else {
      candidates.push(`${clean}/assets/models/opt/${fileName}`);
      candidates.push(`${clean}/models/opt/${fileName}`);
    }
  }
  candidates.push(new URL(`../../../assets/models/opt/${fileName}`, import.meta.url).href);
  return candidates;
}

export async function loadWinterOptModels(assetBase, onProgress) {
  const loader = new WinterGLTFLoader();
  const entries = [
    ['cliff_rock', 'cliff_rock.glb', '大斧劈皴雪岩'],
    ['pine_winter', 'pine_winter.glb', '雪景寒林枯松'],
    ['bonfire_brazier', 'bonfire_brazier.glb', '古石篝火炉'],
    ['palace_lantern', 'palace_lantern.glb', '六角朱砂宫灯'],
    ['pavilion', 'pavilion.glb', '飞檐寒林古亭'],
  ];

  const inlineMap = (typeof window !== 'undefined' && window.__OPT_GLBS__) || null;
  const out = {};

  for (let i = 0; i < entries.length; i++) {
    const [key, file, label] = entries[i];
    onProgress?.(i, entries.length, label);
    if (inlineMap && inlineMap[key]) {
      out[key] = await loader.parseAsync(base64ToArrayBuffer(inlineMap[key]));
      continue;
    }
    const urls = resolveWinterGlbCandidates(assetBase, file);
    let lastErr = null;
    for (const u of urls) {
      try {
        out[key] = await loader.loadAsync(u);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (lastErr) throw lastErr;
  }
  return out;
}

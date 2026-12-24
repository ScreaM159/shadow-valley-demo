/**
 * Self-contained Offline glTF 2.0 Binary (.glb) Loader for Official Three.js r170
 * (`vendor/three.module.min.js`) — 《影谷长卷》 Node 2 Preview & Validator.
 *
 * Full support for:
 *  - Core glTF 2.0 binary `.glb` (`parse` / `parseAsync` / `load` / `loadAsync`)
 *  - Embedded JPEG/PNG/WebP textures with exact glTF UV convention (`flipY = false`)
 *    and correct color spaces (`SRGBColorSpace` for BaseColor/Emissive, `NoColorSpace` for Normal/ORM)
 *  - PBR Metallic-Roughness materials, `KHR_materials_emissive_strength`, `alphaMode`, `doubleSided`
 *  - Full Skeletal Skinning (`THREE.Bone`, `THREE.Skeleton`, `THREE.SkinnedMesh`, `JOINTS_0`, `WEIGHTS_0`, `inverseBindMatrices`)
 *  - Full Keyframe Animations (`THREE.AnimationClip`: `translation`, `rotation`, `scale` tracks)
 */

import * as THREE from '../../vendor/three.module.min.js';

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
          img.onerror = (e) => { URL.revokeObjectURL(url); reject(new Error(`Failed to decode GLB image: ${e}`)); };
          img.src = url;
        });
    } else {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = (e) => { URL.revokeObjectURL(url); reject(new Error(`Failed to decode GLB image: ${e}`)); };
      img.src = url;
    }
  });
}

function inspectImageDimensionsNode(bytes, mimeType) {
  // Parse JPEG SOF0/SOF2 or PNG IHDR header for Node.js headless validation
  if (mimeType === 'image/png' && bytes.length >= 24) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: dv.getUint32(16, false), height: dv.getUint32(20, false), byteLength: bytes.byteLength };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const marker = bytes[i + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const h = (bytes[i + 5] << 8) | bytes[i + 6];
        const w = (bytes[i + 7] << 8) | bytes[i + 8];
        return { width: w, height: h, byteLength: bytes.byteLength };
      }
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (len < 2) break;
      i += 2 + len;
    }
  }
  return { width: 0, height: 0, byteLength: bytes.byteLength };
}

export class GLTFLoader extends THREE.Loader {
  constructor(manager) {
    super(manager);
  }

  load(url, onLoad, onProgress, onError) {
    const loader = new THREE.FileLoader(this.manager);
    loader.setPath(this.path);
    loader.setResponseType('arraybuffer');
    loader.load(
      url,
      (data) => {
        this.parse(data, '', onLoad, onError);
      },
      onProgress,
      onError
    );
  }

  loadAsync(url, onProgress) {
    return new Promise((resolve, reject) => {
      this.load(url, resolve, onProgress, reject);
    });
  }

  parseAsync(data, path = '') {
    return new Promise((resolve, reject) => {
      this.parse(data, path, resolve, reject);
    });
  }

  parse(data, _path, onLoad, onError) {
    this._parseInternal(data).then(onLoad, (err) => {
      if (onError) onError(err);
      else throw err;
    });
  }

  async _parseInternal(input) {
    let u8;
    if (input instanceof ArrayBuffer) {
      u8 = new Uint8Array(input);
    } else if (ArrayBuffer.isView(input)) {
      u8 = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    } else {
      throw new Error('GLTFLoader: Expected ArrayBuffer or TypedArray');
    }

    if (u8.byteLength < 28) throw new Error('GLTFLoader: GLB buffer too small');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const magic = dv.getUint32(0, true);
    const version = dv.getUint32(4, true);
    const totalLength = dv.getUint32(8, true);
    if (magic !== 0x46546c67) throw new Error('GLTFLoader: Invalid GLB magic header');
    if (version !== 2) throw new Error(`GLTFLoader: Unsupported glTF version ${version}`);
    if (totalLength > u8.byteLength) throw new Error('GLTFLoader: Truncated GLB file');

    const jsonLen = dv.getUint32(12, true);
    const jsonType = dv.getUint32(16, true);
    if (jsonType !== 0x4e4f534a) throw new Error('GLTFLoader: Missing JSON chunk');

    const jsonStr = new TextDecoder('utf-8').decode(u8.subarray(20, 20 + jsonLen));
    const json = JSON.parse(jsonStr);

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
      if (!acc) throw new Error(`GLTFLoader: Missing accessor ${accIdx}`);
      const bv = json.bufferViews[acc.bufferView];
      if (!bv) throw new Error(`GLTFLoader: Missing bufferView ${acc.bufferView}`);
      const TypedArr = COMPONENT_TYPED_ARRAY[acc.componentType];
      if (!TypedArr) throw new Error(`GLTFLoader: Unsupported componentType ${acc.componentType}`);
      const itemSize = TYPE_SIZES[acc.type];
      if (!itemSize) throw new Error(`GLTFLoader: Unsupported accessor type ${acc.type}`);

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
      return { array: out, itemSize, count, normalized: Boolean(acc.normalized), acc };
    };

    // 1. Decode embedded images
    const isBrowser = typeof window !== 'undefined' && typeof Blob !== 'undefined';
    const imageMetadata = [];
    const decodedImages = await Promise.all(
      (json.images || []).map(async (imgDef, idx) => {
        if (imgDef.bufferView === undefined) {
          throw new Error(`GLTFLoader: External image URI not supported in offline GLB (${imgDef.uri})`);
        }
        const bv = json.bufferViews[imgDef.bufferView];
        const off = bv.byteOffset || 0;
        const slice = binU8.subarray(off, off + bv.byteLength);
        const mime = imgDef.mimeType || 'image/jpeg';
        if (isBrowser) {
          const bmp = await decodeEmbeddedImageBrowser(slice, mime);
          imageMetadata[idx] = { name: imgDef.name || `Image_${idx}`, mime, width: bmp.width, height: bmp.height, byteLength: slice.byteLength };
          return bmp;
        } else {
          const meta = inspectImageDimensionsNode(slice, mime);
          imageMetadata[idx] = { name: imgDef.name || `Image_${idx}`, mime, ...meta };
          return { width: meta.width, height: meta.height };
        }
      })
    );

    // 2. Build textures lazily by (textureIndex, colorSpace)
    const texCache = new Map();
    const getTexture = (texIdx, colorSpace = THREE.NoColorSpace) => {
      const key = `${texIdx}_${colorSpace}`;
      if (texCache.has(key)) return texCache.get(key);
      const tDef = json.textures?.[texIdx];
      if (!tDef) return null;
      const img = decodedImages[tDef.source];
      const tex = new THREE.Texture(img);
      tex.flipY = false; // glTF 2.0 UV origin is top-left
      tex.colorSpace = colorSpace;
      const sampler = tDef.sampler !== undefined ? json.samplers?.[tDef.sampler] : null;
      tex.wrapS = WRAP_MAP[sampler?.wrapS] ?? THREE.RepeatWrapping;
      tex.wrapT = WRAP_MAP[sampler?.wrapT] ?? THREE.RepeatWrapping;
      tex.magFilter = FILTER_MAP[sampler?.magFilter] ?? THREE.LinearFilter;
      tex.minFilter = FILTER_MAP[sampler?.minFilter] ?? THREE.LinearMipmapLinearFilter;
      tex.needsUpdate = true;
      texCache.set(key, tex);
      return tex;
    };

    // 3. Build materials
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

    // Identify joint node indices across all skins so they become `THREE.Bone`
    const jointSet = new Set();
    for (const skin of json.skins || []) {
      for (const jIdx of skin.joints || []) jointSet.add(jIdx);
    }

    // 4. Build geometry + node objects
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
      if (attrs.TEXCOORD_1 !== undefined) {
        const a = readAccessor(attrs.TEXCOORD_1);
        geo.setAttribute('uv1', new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
      }
      if (attrs.JOINTS_0 !== undefined) {
        const a = readAccessor(attrs.JOINTS_0);
        const u16 = a.array instanceof Uint16Array ? a.array : new Uint16Array(a.array);
        geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(u16, 4));
      }
      if (attrs.WEIGHTS_0 !== undefined) {
        const a = readAccessor(attrs.WEIGHTS_0);
        const f32 = a.array instanceof Float32Array ? a.array : new Float32Array(a.array);
        geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(f32, 4));
      }
      if (prim.indices !== undefined) {
        const idx = readAccessor(prim.indices);
        geo.setIndex(new THREE.BufferAttribute(idx.array, 1));
      }
      if (!geo.attributes.normal) {
        geo.computeVertexNormals();
      }

      const mat = prim.material !== undefined ? materials[prim.material] : new THREE.MeshStandardMaterial();
      const mesh = isSkinned ? new THREE.SkinnedMesh(geo, mat) : new THREE.Mesh(geo, mat);
      mesh.name = primName;
      return mesh;
    };

    const skinnedBindings = [];
    const nodes = (json.nodes || []).map((nDef, nIdx) => {
      let obj;
      const baseName = nDef.name || `Node_${nIdx}`;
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

    // Wire hierarchy
    (json.nodes || []).forEach((nDef, idx) => {
      for (const cIdx of nDef.children || []) {
        nodes[idx].add(nodes[cIdx]);
      }
    });

    // Assemble default scene
    const scene = new THREE.Group();
    scene.name = 'GLTFScene';
    const defScene = json.scenes?.[json.scene ?? 0];
    for (const rootIdx of defScene?.nodes || []) {
      scene.add(nodes[rootIdx]);
    }
    scene.updateMatrixWorld(true);

    // 5. Bind skeletons for SkinnedMeshes
    for (const { mesh, skinIdx } of skinnedBindings) {
      const skinDef = json.skins[skinIdx];
      const bones = skinDef.joints.map((jIdx) => nodes[jIdx]);
      let boneInverses = [];
      if (skinDef.inverseBindMatrices !== undefined) {
        const ibmAcc = readAccessor(skinDef.inverseBindMatrices);
        for (let i = 0; i < bones.length; i++) {
          boneInverses.push(new THREE.Matrix4().fromArray(ibmAcc.array, i * 16));
        }
      }
      const skeleton = new THREE.Skeleton(bones, boneInverses);
      mesh.bind(skeleton, mesh.matrixWorld);
    }

    // 6. Build AnimationClips
    const animations = (json.animations || []).map((animDef, aIdx) => {
      const tracks = [];
      for (const ch of animDef.channels || []) {
        if (!ch.target || ch.target.node === undefined) continue;
        const targetNode = nodes[ch.target.node];
        const sampler = animDef.samplers[ch.sampler];
        const times = readAccessor(sampler.input).array;
        const values = readAccessor(sampler.output).array;
        const interp =
          sampler.interpolation === 'STEP'
            ? THREE.InterpolateDiscrete
            : THREE.InterpolateLinear;

        if (ch.target.path === 'translation') {
          tracks.push(new THREE.VectorKeyframeTrack(`${targetNode.uuid}.position`, times, values, interp));
        } else if (ch.target.path === 'rotation') {
          tracks.push(new THREE.QuaternionKeyframeTrack(`${targetNode.uuid}.quaternion`, times, values, interp));
        } else if (ch.target.path === 'scale') {
          tracks.push(new THREE.VectorKeyframeTrack(`${targetNode.uuid}.scale`, times, values, interp));
        }
      }
      return new THREE.AnimationClip(animDef.name || `Animation_${aIdx}`, -1, tracks);
    });

    return {
      scene,
      scenes: [scene],
      animations,
      asset: json.asset || {},
      parser: { json, imageMetadata },
    };
  }
}

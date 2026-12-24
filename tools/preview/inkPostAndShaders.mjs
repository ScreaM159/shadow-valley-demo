/**
 * Song-Yuan Water-Ink Post-Processing & Real-GLB Material Harmonizer (`tools/preview/inkPostAndShaders.mjs`)
 * for 《影谷长卷》 Node 2 Real-Engine Three.js r170 Previews.
 *
 * Provides:
 *  1. Seamless 512x512 Cold-Pressed Raw Xuan Paper texture (`冷压生宣青檀皮纤维与竹帘纹`)
 *  2. 4x MSAA Offscreen WebGLRenderTarget post-pass with:
 *       - Capillary Ink-Edge Darkening / Water-Line Pooling (`墨缘微积墨描边/水线`)
 *       - Raw Xuan Fiber Pigment Absorption (`宿墨入纸纤维`)
 *       - Warm Subsurface Cinnabar Paper Glow (`透纸暖朱光晕`) from up to 2 3D warm light sources
 *       - Subtle classical Song-scroll atmospheric grading
 *  3. Non-destructive PBR Material Enhancer (`harmonizeGlbMaterial`) for real `.glb` meshes:
 *       - Preserves 100% of baked 1024px BaseColor / Normal / ORM maps
 *       - Injects optional frost/snow-cap accumulation on upward-facing facets (`normal.y > 0.42`)
 *         for Winter Snow-Cliff rocks & pines!
 *       - Injects subtle Song sumi-ink Fresnel edge-contour ink line so 3D models blend organically into Xuan paper
 */

import * as THREE from '../../vendor/three.module.min.js';

function hash2D(ix, iy, period, seed) {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

function tileNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2D(x0, y0, period, seed);
  const n10 = hash2D(x0 + 1, y0, period, seed);
  const n01 = hash2D(x0, y0 + 1, period, seed);
  const n11 = hash2D(x0 + 1, y0 + 1, period, seed);
  return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
}

export function buildXuanPaperTexture(size = 512) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Fine horizontal laid bamboo-screen lines (`竹帘纹`)
    const laidLine = Math.sin(v * Math.PI * 2 * 64) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const nCoarse = tileNoise(u, v, 10, 1.3);
      const nMid = tileNoise(u, v, 28, 4.7);
      const nFine = tileNoise(u, v, 84, 9.1);
      const grain = 0.5 + (nCoarse - 0.5) * 0.38 + (nMid - 0.5) * 0.32 + (nFine - 0.5) * 0.24 + (laidLine - 0.5) * 0.08;
      // Mulberry bark fibers (`青檀皮纤维`)
      const fiberA = tileNoise(u * 1.4, v * 0.45, 36, 13.4);
      const fiberB = tileNoise(u * 0.45, v * 1.6, 42, 19.8);
      const fiber = Math.max(0, Math.min(1, 0.36 + (fiberA - 0.5) * 0.55 + (fiberB - 0.5) * 0.45));
      const cloud = tileNoise(u, v, 6, 27.2);

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(Math.max(0, Math.min(1, grain)) * 255);
      d[idx + 1] = Math.round(fiber * 255);
      d[idx + 2] = Math.round(cloud * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Add subtle long mulberry strands wrapped seamlessly
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = 0.9;
  for (let i = 0; i < 65; i++) {
    const x0 = hash2D(i, 3, 256, 31.1) * size;
    const y0 = hash2D(i, 7, 256, 41.3) * size;
    const ang = hash2D(i, 11, 256, 53.7) * Math.PI * 2;
    const len = 14 + hash2D(i, 17, 256, 61.9) * 32;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    ctx.strokeStyle = 'rgba(20, 26, 14, 0.22)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.beginPath();
        ctx.moveTo(x0 + ox, y0 + oy);
        ctx.quadraticCurveTo(x0 + ox + dx * 0.5 + 3, y0 + oy + dy * 0.5 - 3, x0 + ox + dx, y0 + oy + dy);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  return tex;
}

const POST_VS = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const POST_FS = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D u_sceneTex;
  uniform sampler2D u_xuanTex;
  uniform vec2 u_resolution;
  uniform vec2 u_glowUv0;
  uniform float u_glowStrength0;
  uniform vec3 u_glowColor0;
  uniform vec2 u_glowUv1;
  uniform float u_glowStrength1;
  uniform vec3 u_glowColor1;
  uniform float u_paperStrength;
  uniform float u_edgeInkStrength;
  uniform float u_vignetteStrength;
  uniform vec3 u_paperTint;

  float luma(vec3 c) {
    return dot(c, vec3(0.299, 0.587, 0.114));
  }

  void main() {
    vec3 scene = texture2D(u_sceneTex, vUv).rgb;
    vec2 screenPx = vUv * u_resolution;

    // Dual-scale Cold-Pressed Raw Xuan Paper fibers & bamboo laid screen
    vec3 paperCoarse = texture2D(u_xuanTex, screenPx / 420.0).rgb;
    vec3 paperFine = texture2D(u_xuanTex, screenPx / 168.0).rgb;
    float grain = mix(paperCoarse.r, paperFine.r, 0.45) - 0.5;
    float mulberry = paperCoarse.g;
    float cloud = paperCoarse.b;

    // 1. Capillary Ink-Edge Darkening (ink edge pooling) via Sobel + Laplacian edge pooling
    vec2 texel = 1.15 / max(u_resolution, vec2(1.0));
    float lC = luma(scene);
    float lL = luma(texture2D(u_sceneTex, vUv - vec2(texel.x, 0.0)).rgb);
    float lR = luma(texture2D(u_sceneTex, vUv + vec2(texel.x, 0.0)).rgb);
    float lU = luma(texture2D(u_sceneTex, vUv + vec2(0.0, texel.y)).rgb);
    float lD = luma(texture2D(u_sceneTex, vUv - vec2(0.0, texel.y)).rgb);
    float avgN = 0.25 * (lL + lR + lU + lD);
    float grad = length(vec2(lR - lL, lU - lD));

    float inkDensity = 1.0 - lC;
    float edgePool = clamp((avgN - lC) * 2.1, 0.0, 0.15) * smoothstep(0.08, 0.58, inkDensity);
    float contourInk = smoothstep(0.11, 0.30, grad) * 0.15 * smoothstep(0.22, 0.72, inkDensity) * u_edgeInkStrength;
    vec3 color = scene * (1.0 - edgePool * 0.62 * u_edgeInkStrength - contourInk);

    // 2. Cold-Pressed Raw Xuan Paper Fiber Absorption
    float fiberMod = (grain * 0.060 + (mulberry - 0.36) * 0.032) * u_paperStrength;
    color += u_paperTint * fiberMod * mix(0.85, 0.42, smoothstep(0.18, 0.80, inkDensity));

    // 3. Subsurface Warm Cinnabar / Hearth Paper Glow
    vec2 aspect = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
    float paperMask = (0.48 + 0.52 * lC) * (0.76 + 0.44 * cloud + 0.24 * mulberry);

    if (u_glowStrength0 > 0.001) {
      float d0 = length((vUv - u_glowUv0) * aspect);
      float env0 = exp(-(d0 * d0) / (0.26 * 0.26)) * 0.16 + exp(-(d0 * d0) / (0.08 * 0.08)) * 0.14;
      color += u_glowColor0 * env0 * paperMask * u_glowStrength0;
    }
    if (u_glowStrength1 > 0.001) {
      float d1 = length((vUv - u_glowUv1) * aspect);
      float env1 = exp(-(d1 * d1) / (0.30 * 0.30)) * 0.17 + exp(-(d1 * d1) / (0.095 * 0.095)) * 0.13;
      color += u_glowColor1 * env1 * paperMask * u_glowStrength1;
    }

    // 4. Classical Silk-Mount Framing Vignette
    vec2 vigUv = vUv * 2.0 - 1.0;
    float vig = 1.0 - dot(vigUv * vec2(0.55, 0.68), vigUv * vec2(0.55, 0.68)) * u_vignetteStrength;
    color *= clamp(vig, 0.68, 1.0);

    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;

export class Node2InkPostPass {
  constructor(renderer, width, height, pixelRatio = 2) {
    this.renderer = renderer;
    this.xuanTex = buildXuanPaperTexture(512);
    const rtW = Math.max(2, Math.round(width * pixelRatio));
    const rtH = Math.max(2, Math.round(height * pixelRatio));
    this.renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
      samples: 4,
    });

    this.uniforms = {
      u_sceneTex: { value: this.renderTarget.texture },
      u_xuanTex: { value: this.xuanTex },
      u_resolution: { value: new THREE.Vector2(width, height) },
      u_glowUv0: { value: new THREE.Vector2(0.5, 0.5) },
      u_glowStrength0: { value: 0.0 },
      u_glowColor0: { value: new THREE.Color(0.98, 0.44, 0.18) },
      u_glowUv1: { value: new THREE.Vector2(0.5, 0.5) },
      u_glowStrength1: { value: 0.0 },
      u_glowColor1: { value: new THREE.Color(1.0, 0.50, 0.22) },
      u_paperStrength: { value: 1.0 },
      u_edgeInkStrength: { value: 1.0 },
      u_vignetteStrength: { value: 0.09 },
      u_paperTint: { value: new THREE.Color(1.0, 0.97, 0.91) },
    };

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: POST_VS,
        fragmentShader: POST_FS,
        uniforms: this.uniforms,
        depthTest: false,
        depthWrite: false,
      })
    );
    quad.frustumCulled = false;
    this.postScene.add(quad);
    this._proj = new THREE.Vector3();
  }

  _projectLight(worldPos, camera, uvUniform, strengthUniform, baseStrength) {
    if (!worldPos || baseStrength <= 0) {
      strengthUniform.value = 0;
      return;
    }
    this._proj.copy(worldPos).project(camera);
    const u = this._proj.x * 0.5 + 0.5;
    const v = this._proj.y * 0.5 + 0.5;
    const inFront = this._proj.z <= 1.0 ? 1.0 : 0.0;
    uvUniform.value.set(u, v);
    strengthUniform.value = baseStrength * inFront;
  }

  render(scene, camera, opts = {}) {
    this._projectLight(opts.glowPos0, camera, this.uniforms.u_glowUv0, this.uniforms.u_glowStrength0, opts.glowStrength0 ?? 0);
    this._projectLight(opts.glowPos1, camera, this.uniforms.u_glowUv1, this.uniforms.u_glowStrength1, opts.glowStrength1 ?? 0);
    if (opts.glowColor0) this.uniforms.u_glowColor0.value.set(opts.glowColor0);
    if (opts.glowColor1) this.uniforms.u_glowColor1.value.set(opts.glowColor1);
    if (opts.paperStrength !== undefined) this.uniforms.u_paperStrength.value = opts.paperStrength;
    if (opts.edgeInkStrength !== undefined) this.uniforms.u_edgeInkStrength.value = opts.edgeInkStrength;
    if (opts.vignetteStrength !== undefined) this.uniforms.u_vignetteStrength.value = opts.vignetteStrength;
    if (opts.paperTint) this.uniforms.u_paperTint.value.set(opts.paperTint);

    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.clear(true, true, false);
    this.renderer.render(scene, camera);
    this.lastSceneRenderInfo = {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }
}

/**
 * Harmonize loaded `.glb` MeshStandardMaterial into the Song-dynasty water-ink world:
 *  - Keeps baked BaseColor / Normal / ORM maps 100% intact!
 *  - Clamps overly shiny surfaces into matte Song-painting mineral/ink roughness
 *  - Optionally adds procedural frost/snow accumulation on upward-facing facets (`snowCover > 0`)
 *    and subtle Fresnel rim-ink outline (`inkRim > 0`) via `onBeforeCompile`.
 */
export function harmonizeGlbModel(root, {
  tint = null,
  roughnessFloor = 0.72,
  metalnessCap = 0.25,
  snowCover = 0.0,
  snowColor = '#dce7f2',
  inkRim = 0.26,
  inkRimColor = '#1c262a',
  castShadow = true,
  receiveShadow = true,
  preserveEmissive = true,
} = {}) {
  const snowCol = new THREE.Color(snowColor);
  const rimCol = new THREE.Color(inkRimColor);
  const tintCol = tint ? new THREE.Color(tint) : null;

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = castShadow;
    obj.receiveShadow = receiveShadow;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedMats = mats.map((origMat) => {
      const mat = origMat.clone();
      const isEmissiveCore = preserveEmissive && (mat.emissiveIntensity > 0.4 || mat.name.includes('Emissive'));
      if (isEmissiveCore) {
        return mat;
      }

      if (tintCol) {
        mat.color.multiply(tintCol);
      }
      mat.roughness = Math.max(roughnessFloor, mat.roughness);
      mat.metalness = Math.min(metalnessCap, mat.metalness);

      if (snowCover > 0.001 || inkRim > 0.001) {
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.u_snowCover = { value: snowCover };
          shader.uniforms.u_snowColor = { value: snowCol };
          shader.uniforms.u_inkRim = { value: inkRim };
          shader.uniforms.u_inkRimColor = { value: rimCol };

          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
               varying vec3 vSvWorldNormal;
               varying vec3 vSvWorldPos;`
            )
            .replace(
              '#include <worldpos_vertex>',
              `#include <worldpos_vertex>
               vec4 svWp = vec4(transformed, 1.0);
               #ifdef USE_INSTANCING
                 svWp = instanceMatrix * svWp;
               #endif
               svWp = modelMatrix * svWp;
               vSvWorldPos = svWp.xyz;
               vSvWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
            );

          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
               uniform float u_snowCover;
               uniform vec3 u_snowColor;
               uniform float u_inkRim;
               uniform vec3 u_inkRimColor;
               varying vec3 vSvWorldNormal;
               varying vec3 vSvWorldPos;`
            )
            .replace(
              '#include <map_fragment>',
              `#include <map_fragment>
               if (u_snowCover > 0.001) {
                 float upMask = smoothstep(0.32, 0.78, vSvWorldNormal.y);
                 float drift = 0.5 + 0.5 * sin(vSvWorldPos.x * 2.7 + vSvWorldPos.z * 2.1) * cos(vSvWorldPos.y * 3.3);
                 float snowAmt = clamp(upMask * (0.72 + 0.38 * drift) * u_snowCover, 0.0, 0.92);
                 diffuseColor.rgb = mix(diffuseColor.rgb, u_snowColor, snowAmt);
               }`
            )
            .replace(
              '#include <dithering_fragment>',
              `if (u_inkRim > 0.001) {
                 vec3 svV = normalize(cameraPosition - vSvWorldPos);
                 float rim = pow(1.0 - abs(dot(normalize(vSvWorldNormal), svV)), 2.8);
                 gl_FragColor.rgb = mix(gl_FragColor.rgb, u_inkRimColor, rim * u_inkRim);
               }
               #include <dithering_fragment>`
            );
        };
        mat.customProgramCacheKey = () => `sv_ink_${snowCover.toFixed(2)}_${inkRim.toFixed(2)}`;
      }
      return mat;
    });

    obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
  });
}

/**
 * Create a soft radial glow halo sprite for the palace lantern & bonfire embers.
 */
export function createWarmHaloSprite(innerRgba, midRgba, size = 1.0, opacity = 0.9) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0.0, innerRgba);
  g.addColorStop(0.35, midRgba);
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  sp.scale.set(size, size, 1);
  return sp;
}

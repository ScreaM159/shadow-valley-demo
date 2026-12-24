// Unified Three.js Offscreen `WebGLRenderTarget` Water-Ink & Raw Xuan Paper Post-Processing Pipeline
// (`src/threejs/inkPostPass.mjs`)
//
// Encapsulates:
//  1. Offscreen multisample / high-DPI `THREE.WebGLRenderTarget` (`sceneRenderTarget` with depth buffer)
//  2. Seamless tileable `512x512` Cold-Pressed Raw Xuan Mulberry-Bark Fiber Texture (`冷压生宣青檀皮纤维与帘纹`)
//  3. Capillary Ink-Edge Darkening / Water-Line Pooling (`墨缘微积墨描边/水线`)
//  4. Crab-Shell Nocturnal Atmospheric Grading & Warm Subsurface Cinnabar Paper Glow (`透纸暖朱光晕`)

import * as THREE from 'three';
import { buildSeamlessXuanPaperTextureCanvas } from '../pilot25d/layerExtractor.mjs';

const INK_POST_VS = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const INK_POST_FS = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D u_sceneTex;
  uniform sampler2D u_xuanTex;
  uniform vec2 u_resolution;
  uniform vec2 u_paperScrollPx;
  uniform vec2 u_lanternUv;
  uniform float u_lanternVisible;
  uniform float u_lanternIntensity;
  uniform float u_enabled;

  void main() {
    vec3 scene = texture2D(u_sceneTex, vUv).rgb;
    if (u_enabled < 0.5) {
      gl_FragColor = vec4(scene, 1.0);
      return;
    }

    vec2 screenPx = vUv * u_resolution;
    vec2 paperPx = screenPx + u_paperScrollPx;

    // Dual-scale Cold-Pressed Raw Xuan Paper (512x512 seamless torus-wrapped mulberry bark fibers + bamboo screen lines)
    vec3 paperCoarse = texture2D(u_xuanTex, paperPx / 410.0).rgb;
    vec3 paperFine = texture2D(u_xuanTex, paperPx / 164.0).rgb;

    float grain = mix(paperCoarse.r, paperFine.r, 0.46) - 0.5;
    float mulberryFiber = paperCoarse.g;
    float cloudTranslucency = paperCoarse.b;

    // 1. Capillary Ink-Edge Darkening (ink-edge pooling): Laplacian density rim where wet sumi pools along Xuan fibers
    vec2 texel = 1.35 / max(u_resolution, vec2(1.0));
    float lumC = dot(scene, vec3(0.299, 0.587, 0.114));
    float lumL = dot(texture2D(u_sceneTex, vUv - vec2(texel.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
    float lumR = dot(texture2D(u_sceneTex, vUv + vec2(texel.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
    float lumU = dot(texture2D(u_sceneTex, vUv + vec2(0.0, texel.y)).rgb, vec3(0.299, 0.587, 0.114));
    float lumD = dot(texture2D(u_sceneTex, vUv - vec2(0.0, texel.y)).rgb, vec3(0.299, 0.587, 0.114));
    float avgN = 0.25 * (lumL + lumR + lumU + lumD);

    float inkDensity = 1.0 - lumC;
    float edgePool = clamp((avgN - lumC) * 2.25, 0.0, 0.14) * smoothstep(0.06, 0.54, inkDensity);
    vec3 color = scene * (1.0 - edgePool * 0.68);

    // 2. Dry-Brush & Wet-Pigment Fiber Absorption (pigment in paper fiber)
    float fiberMod = grain * 0.055 + (mulberryFiber - 0.36) * 0.030;
    float darkInkWeight = smoothstep(0.16, 0.78, inkDensity);
    color += fiberMod * mix(0.72, 0.40, darkInkWeight);

    // 3. Subsurface Warm Cinnabar Paper Glow (subsurface paper glow)
    if (u_lanternVisible > 0.01) {
      vec2 aspectVec = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
      float distUv = length((vUv - u_lanternUv) * aspectVec);
      float subEnv = exp(-(distUv * distUv) / (0.28 * 0.28));
      float coreEnv = exp(-(distUv * distUv) / (0.085 * 0.085));
      float paperGlowMask = (0.42 + 0.58 * lumC) * (0.74 + 0.48 * cloudTranslucency + 0.24 * mulberryFiber);
      vec3 subGlow =
        vec3(0.96, 0.43, 0.20) * (subEnv * 0.135 + coreEnv * 0.095) * paperGlowMask * u_lanternIntensity * u_lanternVisible;
      color += subGlow;
    }

    // 4. Subtle Classical Silk-Mount Framing Vignette
    vec2 vigUv = vUv * 2.0 - 1.0;
    float vig = 1.0 - dot(vigUv * vec2(0.54, 0.66), vigUv * vec2(0.54, 0.66)) * 0.082;
    color *= vig;

    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;

export class SongInkPostProcessor {
  constructor(renderer, width, height, pixelRatio = 1) {
    this.renderer = renderer;
    this.enabled = true;

    const xuanCanvas = buildSeamlessXuanPaperTextureCanvas(512);
    this.xuanTexture = new THREE.CanvasTexture(xuanCanvas);
    this.xuanTexture.wrapS = THREE.RepeatWrapping;
    this.xuanTexture.wrapT = THREE.RepeatWrapping;
    this.xuanTexture.minFilter = THREE.LinearMipmapLinearFilter;
    this.xuanTexture.magFilter = THREE.LinearFilter;
    this.xuanTexture.generateMipmaps = true;

    const rtW = Math.max(2, Math.round(width * pixelRatio));
    const rtH = Math.max(2, Math.round(height * pixelRatio));
    this.renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
      samples: 4, // WebGL2 hardware MSAA on offscreen FBO eliminates 3D silhouette stair-stepping!
    });

    this.uniforms = {
      u_sceneTex: { value: this.renderTarget.texture },
      u_xuanTex: { value: this.xuanTexture },
      u_resolution: { value: new THREE.Vector2(width, height) },
      u_paperScrollPx: { value: new THREE.Vector2(0, 0) },
      u_lanternUv: { value: new THREE.Vector2(0.7, 0.5) },
      u_lanternVisible: { value: 1.0 },
      u_lanternIntensity: { value: 1.0 },
      u_enabled: { value: 1.0 },
    };

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.postMaterial = new THREE.ShaderMaterial({
      vertexShader: INK_POST_VS,
      fragmentShader: INK_POST_FS,
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
    });
    this.quadMesh = new THREE.Mesh(quadGeo, this.postMaterial);
    this.quadMesh.frustumCulled = false;
    this.postScene.add(this.quadMesh);

    this._projVec = new THREE.Vector3();
  }

  setSize(cssWidth, cssHeight, pixelRatio = 1) {
    const rtW = Math.max(2, Math.round(cssWidth * pixelRatio));
    const rtH = Math.max(2, Math.round(cssHeight * pixelRatio));
    this.renderTarget.setSize(rtW, rtH);
    this.uniforms.u_resolution.value.set(cssWidth, cssHeight);
  }

  render(scene, camera, { lanternWorldPos3D, lanternIntensity = 1.0, paperScrollOffset = { x: 0, y: 0 } } = {}) {
    // Project 3D Cinnabar Lantern position into screen UV `[0..1]` for Subsurface Xuan Paper Glow
    if (lanternWorldPos3D) {
      this._projVec.set(lanternWorldPos3D.x, lanternWorldPos3D.y, lanternWorldPos3D.z);
      this._projVec.project(camera);
      const inFront = this._projVec.z <= 1.0 ? 1.0 : 0.0;
      const u = this._projVec.x * 0.5 + 0.5;
      const v = this._projVec.y * 0.5 + 0.5;
      const edgeFade =
        inFront *
        THREE.MathUtils.smoothstep(u, -0.25, 0.05) *
        (1.0 - THREE.MathUtils.smoothstep(u, 0.95, 1.25)) *
        THREE.MathUtils.smoothstep(v, -0.25, 0.05) *
        (1.0 - THREE.MathUtils.smoothstep(v, 0.95, 1.25));
      this.uniforms.u_lanternUv.value.set(u, v);
      this.uniforms.u_lanternVisible.value = edgeFade;
    } else {
      this.uniforms.u_lanternVisible.value = 0.0;
    }

    this.uniforms.u_lanternIntensity.value = lanternIntensity;
    this.uniforms.u_paperScrollPx.value.set(paperScrollOffset.x, paperScrollOffset.y);
    this.uniforms.u_enabled.value = this.enabled ? 1.0 : 0.0;

    // Pass 1: Render 3D scene into WebGL2 MSAA offscreen WebGLRenderTarget
    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.clear(true, true, false);
    this.renderer.render(scene, camera);

    // Pass 2: Composite Cold-Pressed Raw Xuan Paper + Capillary Ink-Edge Darkening + Subsurface Glow to canvas
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }

  dispose() {
    this.renderTarget.dispose();
    this.xuanTexture.dispose();
    this.postMaterial.dispose();
    this.quadMesh.geometry.dispose();
  }
}

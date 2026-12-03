/**
 * WebGL2 Multi-Pass Storybook Gouache Diorama Renderer
 *
 * Passes:
 *   0  - Gouache Painterly Terrain + Ground Decals
 *   1  - Animated 5-Color Translucent Water, Caustics, Shoreline Foam, Reflections, Lily Pads, Wakes
 *   2  - Soft Angled Tile Drop Shadows + 4-Band Concentric Terraced Cliffs, Bridges, Holes, Doors, Springboards
 *   3  - Angled Soft Entity & Bullet Cast Shadows
 *   4  - Entities (Destructibles, Pickups, NPCs, Enemies, Multi-Part Bosses, Allies, 7-Frame Lean / 5-Frame Dash Hero Ship)
 *   5  - 3-Layer Glowing Bullets, Active Bombs, Pooled Particles & Outlined Floating Combat Texts
 *   6A - Additive Half-Res Separable 9-Tap Gaussian Bloom
 *   6B - Real-Time 2D Analytical Radial Lighting
 *   6C - Final Biome Post-FX Composite (26 Biomes, Slow-Mo, Vignette, Lens Distortion, Screen Flash, ColorBlind)
 *
 * Strict gl.LINEAR / gl.LINEAR_MIPMAP_LINEAR filtering; zero per-frame GPU/gradient/array allocations.
 */

import {
  CAMERA_JUICE_CONSTANTS,
  INK_OUTLINE_HEX,
  WATER_REFLECTION_COLORS,
  isLowHpForRage,
  type BiomePostFxProfile,
  type RenderSettings,
  type RenderSnapshot,
  type SimState,
  type TileKind,
  type Vec2,
  type WorldSceneDef,
} from '../contracts';
import {
  BLOOM_EXTRACT_FRAG,
  BLUR_FRAG,
  CLIFF_FRAG,
  CLIFF_VERT,
  COMPOSITE_FRAG,
  DEFAULT_FALLBACK_BIOME_PROFILE,
  FULLSCREEN_VERT,
  LIGHT_FRAG,
  LIGHT_VERT,
  SPRITE_FRAG,
  SPRITE_VERT,
  TERRAIN_FRAG,
  WATER_FRAG,
  WATER_VERT,
  colorBlindModeToInt,
  createProgram,
  hexToRgb,
  isDungeonLikeBiome,
} from './shaders';
import {
  CliffBatch,
  LightBatch,
  SpriteBatch,
  WaterBatch,
  clamp,
  createInternalFxAtlas,
  getBulletVisualSpec,
  getEnemyTierRgb,
  lerp,
  lerpAngle,
  normalizeAtlasRegions,
  resolveBossRegion,
  resolveBulletSpriteKey,
  resolveDestructibleSpriteKey,
  resolveEnemyFallbackKey,
  resolveEnemyRegion,
  resolveNpcSpriteKey,
  resolvePickupSpriteKey,
  resolvePlayerShipRegion,
  screenPointToWorld,
  worldPointToScreen,
  writeOrthoViewProj,
  type ActiveCameraView,
  type InternalFxAtlas,
  type NormalizedAtlasRegion,
  type RenderAtlasSource,
  type RenderSceneContext,
} from './SpriteBatch';
import { MAX_DECALS, MAX_FLOATING_TEXTS, MAX_PARTICLES, ParticlesAndDecals } from './ParticlesAndDecals';

interface RenderTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

const BARREL_ROLL_WIDTH_SCALE = [1.0, 0.604, 0.418, 0.385, 0.604] as const;

function tileKindToCliffShaderKind(kind: TileKind): number {
  switch (kind) {
    case 'Cliff1':
    case 'Cliff2':
    case 'Cliff3':
    case 'Cliff4':
      return 0;
    case 'Wall':
      return 1;
    case 'WallLow':
      return 2;
    case 'Hole':
      return 3;
    case 'Bridge':
      return 4;
    case 'CrystalWall':
      return 5;
    case 'BossDoor':
      return 6;
    case 'Hazard':
      return 7;
    case 'Springboard':
      return 8;
    default:
      return -1;
  }
}

function tileKindDefaultElevation(kind: TileKind): number {
  switch (kind) {
    case 'Cliff4':
      return 4;
    case 'Cliff3':
      return 3;
    case 'Cliff2':
      return 2;
    default:
      return 1;
  }
}

function deterministicHash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export class WebGL2DioramaRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;

  // Programs
  private readonly terrainProg: WebGLProgram;
  private readonly waterProg: WebGLProgram;
  private readonly cliffProg: WebGLProgram;
  private readonly spriteProg: WebGLProgram;
  private readonly lightProg: WebGLProgram;
  private readonly bloomExtractProg: WebGLProgram;
  private readonly blurProg: WebGLProgram;
  private readonly compositeProg: WebGLProgram;

  // Empty VAO for fullscreen triangle passes
  private readonly fullscreenVao: WebGLVertexArrayObject;

  // Batches (pre-allocated typed buffers)
  private readonly spriteBatch: SpriteBatch;
  private readonly waterBatch: WaterBatch;
  private readonly cliffBatch: CliffBatch;
  private readonly lightBatch: LightBatch;

  // Cached uniform locations (zero string lookups per frame)
  private readonly uTerrain: {
    camPos: WebGLUniformLocation | null;
    halfView: WebGLUniformLocation | null;
    shakeAngle: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    cellSize: WebGLUniformLocation | null;
    ground0: WebGLUniformLocation | null;
    ground1: WebGLUniformLocation | null;
    ground2: WebGLUniformLocation | null;
    ground3: WebGLUniformLocation | null;
    outlineColor: WebGLUniformLocation | null;
    sceneBounds: WebGLUniformLocation | null;
  };
  private readonly uWater: {
    viewProj: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    baseColor: WebGLUniformLocation | null;
    deepColor: WebGLUniformLocation | null;
    reflectionColor: WebGLUniformLocation | null;
    foamColor: WebGLUniformLocation | null;
    reflectionAlpha: WebGLUniformLocation | null;
    outlineColor: WebGLUniformLocation | null;
  };
  private readonly uCliff: {
    viewProj: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    band0: WebGLUniformLocation | null;
    band1: WebGLUniformLocation | null;
    band2: WebGLUniformLocation | null;
    band3: WebGLUniformLocation | null;
    outlineColor: WebGLUniformLocation | null;
    tileShadowColor: WebGLUniformLocation | null;
    tileShadowAlpha: WebGLUniformLocation | null;
  };
  private readonly uLight: {
    viewProj: WebGLUniformLocation | null;
  };
  private readonly uBloomExtract: {
    sceneTex: WebGLUniformLocation | null;
    emissiveTex: WebGLUniformLocation | null;
    threshold: WebGLUniformLocation | null;
  };
  private readonly uBlur: {
    sourceTex: WebGLUniformLocation | null;
    direction: WebGLUniformLocation | null;
  };
  private readonly uComposite: {
    sceneTex: WebGLUniformLocation | null;
    bloomTex: WebGLUniformLocation | null;
    lightTex: WebGLUniformLocation | null;
    tint: WebGLUniformLocation | null;
    saturation: WebGLUniformLocation | null;
    contrast: WebGLUniformLocation | null;
    vignette: WebGLUniformLocation | null;
    fogDensity: WebGLUniformLocation | null;
    bloomIntensity: WebGLUniformLocation | null;
    bloomEnabled: WebGLUniformLocation | null;
    radialLightingEnabled: WebGLUniformLocation | null;
    lensDistortion: WebGLUniformLocation | null;
    slowMoFactor: WebGLUniformLocation | null;
    flashColor: WebGLUniformLocation | null;
    flashAlpha: WebGLUniformLocation | null;
    colorBlindMode: WebGLUniformLocation | null;
    outlineColor: WebGLUniformLocation | null;
  };

  // Textures & Atlas state
  private readonly internalAtlas: InternalFxAtlas;
  private readonly internalFxTex: WebGLTexture;
  private externalAtlasTex: WebGLTexture | null = null;
  private externalAtlasInvW = 1 / 1024;
  private externalAtlasInvH = 1 / 1024;
  private externalRegions: Map<string, NormalizedAtlasRegion> | null = null;
  private externalAtlasVersion = -1;
  public localPackLoaded = false;

  // Render targets
  private sceneRt: RenderTarget | null = null;
  private emissiveRt: RenderTarget | null = null;
  private bloomRtA: RenderTarget | null = null;
  private bloomRtB: RenderTarget | null = null;
  private lightRt: RenderTarget | null = null;

  // Frame & camera state (zero per-frame allocations)
  private readonly viewProj = new Float32Array(16);
  public readonly cameraView: ActiveCameraView = {
    camX: 0,
    camY: 0,
    orthoSize: CAMERA_JUICE_CONSTANTS.orthoDefault,
    halfW: CAMERA_JUICE_CONSTANTS.orthoDefault * (16 / 9),
    halfH: CAMERA_JUICE_CONSTANTS.orthoDefault,
    shakeAngle: 0,
    viewportWidth: 1280,
    viewportHeight: 720,
    dpr: 1,
  };

  private animTime = 0;
  private thrusterEmitAccum = 0;
  private wakeEmitAccum = 0;
  private spiritEmitAccum = 0;
  private ambientEmitAccum = 0;
  public lastDrawCalls = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;

    const internal = createInternalFxAtlas();
    if (!internal) {
      throw new Error('[Render] Failed to create internal procedural FX atlas');
    }
    this.internalAtlas = internal;

    // Compile all multi-pass programs
    this.terrainProg = createProgram(gl, FULLSCREEN_VERT, TERRAIN_FRAG, 'terrain');
    this.waterProg = createProgram(gl, WATER_VERT, WATER_FRAG, 'water');
    this.cliffProg = createProgram(gl, CLIFF_VERT, CLIFF_FRAG, 'cliff');
    this.spriteProg = createProgram(gl, SPRITE_VERT, SPRITE_FRAG, 'sprite');
    this.lightProg = createProgram(gl, LIGHT_VERT, LIGHT_FRAG, 'light');
    this.bloomExtractProg = createProgram(gl, FULLSCREEN_VERT, BLOOM_EXTRACT_FRAG, 'bloomExtract');
    this.blurProg = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG, 'blur');
    this.compositeProg = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG, 'composite');

    const fsVao = gl.createVertexArray();
    if (!fsVao) throw new Error('[Render] Failed to create fullscreen VAO');
    this.fullscreenVao = fsVao;

    // Pre-allocated typed GPU batchers
    this.spriteBatch = new SpriteBatch(gl, this.spriteProg);
    this.waterBatch = new WaterBatch(gl);
    this.cliffBatch = new CliffBatch(gl);
    this.lightBatch = new LightBatch(gl);

    // Cache all uniform locations once
    this.uTerrain = {
      camPos: gl.getUniformLocation(this.terrainProg, 'uCamPos'),
      halfView: gl.getUniformLocation(this.terrainProg, 'uHalfView'),
      shakeAngle: gl.getUniformLocation(this.terrainProg, 'uShakeAngle'),
      time: gl.getUniformLocation(this.terrainProg, 'uTime'),
      cellSize: gl.getUniformLocation(this.terrainProg, 'uCellSize'),
      ground0: gl.getUniformLocation(this.terrainProg, 'uGround0'),
      ground1: gl.getUniformLocation(this.terrainProg, 'uGround1'),
      ground2: gl.getUniformLocation(this.terrainProg, 'uGround2'),
      ground3: gl.getUniformLocation(this.terrainProg, 'uGround3'),
      outlineColor: gl.getUniformLocation(this.terrainProg, 'uOutlineColor'),
      sceneBounds: gl.getUniformLocation(this.terrainProg, 'uSceneBounds'),
    };
    this.uWater = {
      viewProj: gl.getUniformLocation(this.waterProg, 'uViewProj'),
      time: gl.getUniformLocation(this.waterProg, 'uTime'),
      baseColor: gl.getUniformLocation(this.waterProg, 'uBaseColor'),
      deepColor: gl.getUniformLocation(this.waterProg, 'uDeepColor'),
      reflectionColor: gl.getUniformLocation(this.waterProg, 'uReflectionColor'),
      foamColor: gl.getUniformLocation(this.waterProg, 'uFoamColor'),
      reflectionAlpha: gl.getUniformLocation(this.waterProg, 'uReflectionAlpha'),
      outlineColor: gl.getUniformLocation(this.waterProg, 'uOutlineColor'),
    };
    this.uCliff = {
      viewProj: gl.getUniformLocation(this.cliffProg, 'uViewProj'),
      time: gl.getUniformLocation(this.cliffProg, 'uTime'),
      band0: gl.getUniformLocation(this.cliffProg, 'uBand0'),
      band1: gl.getUniformLocation(this.cliffProg, 'uBand1'),
      band2: gl.getUniformLocation(this.cliffProg, 'uBand2'),
      band3: gl.getUniformLocation(this.cliffProg, 'uBand3'),
      outlineColor: gl.getUniformLocation(this.cliffProg, 'uOutlineColor'),
      tileShadowColor: gl.getUniformLocation(this.cliffProg, 'uTileShadowColor'),
      tileShadowAlpha: gl.getUniformLocation(this.cliffProg, 'uTileShadowAlpha'),
    };
    this.uLight = {
      viewProj: gl.getUniformLocation(this.lightProg, 'uViewProj'),
    };
    this.uBloomExtract = {
      sceneTex: gl.getUniformLocation(this.bloomExtractProg, 'uSceneTex'),
      emissiveTex: gl.getUniformLocation(this.bloomExtractProg, 'uEmissiveTex'),
      threshold: gl.getUniformLocation(this.bloomExtractProg, 'uThreshold'),
    };
    this.uBlur = {
      sourceTex: gl.getUniformLocation(this.blurProg, 'uSourceTex'),
      direction: gl.getUniformLocation(this.blurProg, 'uDirection'),
    };
    this.uComposite = {
      sceneTex: gl.getUniformLocation(this.compositeProg, 'uSceneTex'),
      bloomTex: gl.getUniformLocation(this.compositeProg, 'uBloomTex'),
      lightTex: gl.getUniformLocation(this.compositeProg, 'uLightTex'),
      tint: gl.getUniformLocation(this.compositeProg, 'uTint'),
      saturation: gl.getUniformLocation(this.compositeProg, 'uSaturation'),
      contrast: gl.getUniformLocation(this.compositeProg, 'uContrast'),
      vignette: gl.getUniformLocation(this.compositeProg, 'uVignette'),
      fogDensity: gl.getUniformLocation(this.compositeProg, 'uFogDensity'),
      bloomIntensity: gl.getUniformLocation(this.compositeProg, 'uBloomIntensity'),
      bloomEnabled: gl.getUniformLocation(this.compositeProg, 'uBloomEnabled'),
      radialLightingEnabled: gl.getUniformLocation(this.compositeProg, 'uRadialLightingEnabled'),
      lensDistortion: gl.getUniformLocation(this.compositeProg, 'uLensDistortion'),
      slowMoFactor: gl.getUniformLocation(this.compositeProg, 'uSlowMoFactor'),
      flashColor: gl.getUniformLocation(this.compositeProg, 'uFlashColor'),
      flashAlpha: gl.getUniformLocation(this.compositeProg, 'uFlashAlpha'),
      colorBlindMode: gl.getUniformLocation(this.compositeProg, 'uColorBlindMode'),
      outlineColor: gl.getUniformLocation(this.compositeProg, 'uOutlineColor'),
    };

    // Upload internal procedural FX & fallback atlas with smooth LINEAR_MIPMAP_LINEAR filtering
    this.internalFxTex = this.uploadCanvasTexture(internal.canvas, null);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    this.resize();
  }

  private uploadCanvasTexture(
    source: HTMLCanvasElement | OffscreenCanvas | ImageBitmap,
    existing: WebGLTexture | null,
  ): WebGLTexture {
    const gl = this.gl;
    const tex = existing ?? gl.createTexture();
    if (!tex) throw new Error('[Render] Failed to create WebGL2 texture');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    // Strict smooth bilinear/trilinear filtering ONLY (storybook gouache anti-aliased quality)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  private createRenderTarget(width: number, height: number): RenderTarget {
    const gl = this.gl;
    const w = Math.max(2, width | 0);
    const h = Math.max(2, height | 0);

    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) throw new Error('[Render] Failed to allocate FBO render target');

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    return { fbo, tex, width: w, height: h };
  }

  private destroyRenderTarget(rt: RenderTarget | null): void {
    if (!rt) return;
    this.gl.deleteFramebuffer(rt.fbo);
    this.gl.deleteTexture(rt.tex);
  }

  private ensureRenderTargets(width: number, height: number): void {
    const w = Math.max(2, width | 0);
    const h = Math.max(2, height | 0);
    if (this.sceneRt && this.sceneRt.width === w && this.sceneRt.height === h) {
      return;
    }
    this.destroyRenderTarget(this.sceneRt);
    this.destroyRenderTarget(this.emissiveRt);
    this.destroyRenderTarget(this.bloomRtA);
    this.destroyRenderTarget(this.bloomRtB);
    this.destroyRenderTarget(this.lightRt);

    const hw = Math.max(2, (w >> 1) | 0);
    const hh = Math.max(2, (h >> 1) | 0);
    this.sceneRt = this.createRenderTarget(w, h);
    this.emissiveRt = this.createRenderTarget(hw, hh);
    this.bloomRtA = this.createRenderTarget(hw, hh);
    this.bloomRtB = this.createRenderTarget(hw, hh);
    this.lightRt = this.createRenderTarget(hw, hh);
  }

  public setAtlas(atlas: RenderAtlasSource | null): void {
    if (!atlas || !atlas.atlasCanvas) {
      this.externalRegions = null;
      this.localPackLoaded = false;
      this.externalAtlasVersion = -1;
      return;
    }
    if (atlas.version === this.externalAtlasVersion && this.externalAtlasTex) {
      this.localPackLoaded = atlas.isCustomPack;
      return;
    }
    this.externalAtlasVersion = atlas.version;
    this.externalRegions = normalizeAtlasRegions(atlas);
    this.externalAtlasTex = this.uploadCanvasTexture(atlas.atlasCanvas, this.externalAtlasTex);
    this.externalAtlasInvW = 1 / Math.max(1, atlas.atlasCanvas.width);
    this.externalAtlasInvH = 1 / Math.max(1, atlas.atlasCanvas.height);
    this.localPackLoaded = atlas.isCustomPack;
  }

  public resize(cssWidth?: number, cssHeight?: number): void {
    if (this.disposed) return;
    const dpr = clamp(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1, 2);
    const cw = cssWidth ?? (this.canvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280));
    const ch = cssHeight ?? (this.canvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720));
    const pixelW = Math.max(2, Math.round(cw * dpr));
    const pixelH = Math.max(2, Math.round(ch * dpr));

    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    }
    this.cameraView.viewportWidth = pixelW;
    this.cameraView.viewportHeight = pixelH;
    this.cameraView.dpr = dpr;
    this.ensureRenderTargets(pixelW, pixelH);
  }

  public screenToWorld(clientX: number, clientY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    return screenPointToWorld(clientX, clientY, rect, this.cameraView);
  }

  public worldToScreen(worldX: number, worldY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    return worldPointToScreen(worldX, worldY, rect, this.cameraView);
  }

  private isVisible(cx: number, cy: number, halfW: number, halfH: number, pad = 1.5): boolean {
    const cam = this.cameraView;
    return (
      cx + halfW + pad >= cam.camX - cam.halfW &&
      cx - halfW - pad <= cam.camX + cam.halfW &&
      cy + halfH + pad >= cam.camY - cam.halfH &&
      cy - halfH - pad <= cam.camY + cam.halfH
    );
  }

  private getFxRegion(key: string): NormalizedAtlasRegion {
    return this.internalAtlas.regions.get(key) ?? this.internalAtlas.regions.get('_fx_white')!;
  }

  private drawSpriteKeyOrFallback(
    extKey: string,
    fbKey: string,
    cx: number,
    cy: number,
    w: number,
    h: number,
    rotation: number,
    r: number,
    g: number,
    b: number,
    a: number,
    flash: number,
    outlineBoost = 0,
  ): void {
    const ext = this.externalRegions?.get(extKey);
    if (ext && this.externalAtlasTex) {
      this.spriteBatch.drawRegion(ext, cx, cy, w, h, rotation, r, g, b, a, flash, 0, outlineBoost);
    } else {
      const fb = this.getFxRegion(fbKey);
      this.spriteBatch.drawRegion(fb, cx, cy, w, h, rotation, r, g, b, a, flash, 1, 0);
    }
  }

  public render(
    state: Readonly<SimState>,
    prevSnapshot: RenderSnapshot | null,
    interpAlpha: number,
    sceneCtx: RenderSceneContext | null,
    settings: Readonly<RenderSettings>,
    particles: ParticlesAndDecals,
    dt: number,
  ): void {
    if (this.disposed) return;
    const gl = this.gl;
    const clampedDt = dt > 0.05 ? 0.05 : dt > 0 ? dt : 0;
    this.animTime += clampedDt;

    // Ensure backing resolution stays sharp on resize
    const dpr = clamp(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1, 2);
    const targetW = Math.max(2, Math.round((this.canvas.clientWidth || this.cameraView.viewportWidth) * dpr));
    const targetH = Math.max(2, Math.round((this.canvas.clientHeight || this.cameraView.viewportHeight) * dpr));
    if (targetW !== this.canvas.width || targetH !== this.canvas.height || !this.sceneRt) {
      this.resize();
    }

    const sceneRt = this.sceneRt;
    const emissiveRt = this.emissiveRt;
    const bloomRtA = this.bloomRtA;
    const bloomRtB = this.bloomRtB;
    const lightRt = this.lightRt;
    if (!sceneRt || !emissiveRt || !bloomRtA || !bloomRtB || !lightRt) return;

    const biomeProfile: BiomePostFxProfile = sceneCtx?.biomeProfile ?? DEFAULT_FALLBACK_BIOME_PROFILE;
    const scene: WorldSceneDef | null = sceneCtx?.scene ?? null;
    const activeRaceCourse =
      state.race.active &&
      sceneCtx?.activeRaceCourse &&
      sceneCtx.activeRaceCourse.sceneId === state.sceneId
        ? sceneCtx.activeRaceCourse
        : null;
    const activeRaceBonusTorches = sceneCtx?.activeRaceBonusTorchIndices;
    const waterSpec = WATER_REFLECTION_COLORS[biomeProfile.waterType] ?? WATER_REFLECTION_COLORS.Normal;

    // Decoupled frame pacing interpolation
    const alpha = settings.interpolationMode === 'classic_50hz_snap' ? 1.0 : clamp(interpAlpha, 0, 1);

    const prevCamX = prevSnapshot ? prevSnapshot.cameraX : state.camera.prevPos.x;
    const prevCamY = prevSnapshot ? prevSnapshot.cameraY : state.camera.prevPos.y;
    const prevOrtho = prevSnapshot ? prevSnapshot.cameraOrtho : state.camera.prevOrthoSize;

    const shakeScale = clamp(settings.screenShake, 0, 1);
    const camX = lerp(prevCamX, state.camera.pos.x, alpha) + state.camera.shakeOffset.x * shakeScale;
    const camY = lerp(prevCamY, state.camera.pos.y, alpha) + state.camera.shakeOffset.y * shakeScale;
    const orthoSize = Math.max(
      4.5,
      lerp(prevOrtho, state.camera.orthoSize, alpha) + state.camera.zoomPunchOffset,
    );
    const shakeAngle = state.camera.shakeAngle * shakeScale;

    const aspect = sceneRt.width / Math.max(1, sceneRt.height);
    const halfH = orthoSize;
    const halfW = orthoSize * aspect;

    this.cameraView.camX = camX;
    this.cameraView.camY = camY;
    this.cameraView.orthoSize = orthoSize;
    this.cameraView.halfW = halfW;
    this.cameraView.halfH = halfH;
    this.cameraView.shakeAngle = shakeAngle;

    writeOrthoViewProj(this.viewProj, camX, camY, halfW, halfH, shakeAngle);

    // Interpolated player pose
    const prevPx = prevSnapshot ? prevSnapshot.playerX : state.player.prevPos.x;
    const prevPy = prevSnapshot ? prevSnapshot.playerY : state.player.prevPos.y;
    const prevPAngle = prevSnapshot ? prevSnapshot.playerAngle : state.player.prevAngle;
    const px = lerp(prevPx, state.player.pos.x, alpha);
    const py = lerp(prevPy, state.player.pos.y, alpha);
    const pAngle = lerpAngle(prevPAngle, state.player.angle, alpha);

    // Continuous visual particles (thruster flame, SpiritDash trail, water wake, ambient motes)
    this.emitContinuousParticles(state, px, py, pAngle, waterSpec.foamColor, biomeProfile, particles, clampedDt);

    // Pre-parsed biome palette tuples (cached inside hexToRgb map)
    const ground0 = hexToRgb(biomeProfile.groundPalette[0]);
    const ground1 = hexToRgb(biomeProfile.groundPalette[1]);
    const ground2 = hexToRgb(biomeProfile.groundPalette[2]);
    const ground3 = hexToRgb(biomeProfile.groundPalette[3]);
    const band0 = hexToRgb(biomeProfile.cliffBands[0]);
    const band1 = hexToRgb(biomeProfile.cliffBands[1]);
    const band2 = hexToRgb(biomeProfile.cliffBands[2]);
    const band3 = hexToRgb(biomeProfile.cliffBands[3]);
    const outlineRgb = hexToRgb(biomeProfile.outlineColor || INK_OUTLINE_HEX);
    const waterBaseRgb = hexToRgb(waterSpec.baseColor);
    const waterDeepRgb = hexToRgb(waterSpec.deepColor);
    const waterReflRgb = hexToRgb(waterSpec.reflectionColor);
    const waterFoamRgb = hexToRgb(waterSpec.foamColor);

    const dungeonLike = isDungeonLikeBiome(biomeProfile.biome);
    const tileShadowRgb = hexToRgb(
      dungeonLike ? CAMERA_JUICE_CONSTANTS.tileDungeonShadowColor : CAMERA_JUICE_CONSTANTS.tileShadowColor,
    );
    const tileShadowAlpha = dungeonLike
      ? CAMERA_JUICE_CONSTANTS.tileDungeonShadowAlpha
      : CAMERA_JUICE_CONSTANTS.tileShadowAlpha;

    let drawCalls = 0;

    // ========================================================================
    // PASS 0: Gouache Painterly Terrain Backdrop + Ground Decals -> sceneRt
    // ========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneRt.fbo);
    gl.viewport(0, 0, sceneRt.width, sceneRt.height);
    gl.disable(gl.BLEND);

    gl.useProgram(this.terrainProg);
    gl.uniform2f(this.uTerrain.camPos, camX, camY);
    gl.uniform2f(this.uTerrain.halfView, halfW, halfH);
    gl.uniform1f(this.uTerrain.shakeAngle, shakeAngle);
    gl.uniform1f(this.uTerrain.time, this.animTime);
    gl.uniform1f(this.uTerrain.cellSize, scene ? scene.cellSize : 2.0);
    gl.uniform3f(this.uTerrain.ground0, ground0.r, ground0.g, ground0.b);
    gl.uniform3f(this.uTerrain.ground1, ground1.r, ground1.g, ground1.b);
    gl.uniform3f(this.uTerrain.ground2, ground2.r, ground2.g, ground2.b);
    gl.uniform3f(this.uTerrain.ground3, ground3.r, ground3.g, ground3.b);
    gl.uniform3f(this.uTerrain.outlineColor, outlineRgb.r, outlineRgb.g, outlineRgb.b);
    if (scene) {
      gl.uniform4f(
        this.uTerrain.sceneBounds,
        scene.bounds.x,
        scene.bounds.y,
        scene.bounds.w,
        scene.bounds.h,
      );
    } else {
      gl.uniform4f(this.uTerrain.sceneBounds, -40, -40, 80, 80);
    }
    gl.bindVertexArray(this.fullscreenVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    drawCalls++;

    // Ground decals on terrain
    if (particles.activeDecalCount > 0) {
      this.spriteBatch.begin(
        this.viewProj,
        this.externalAtlasTex,
        this.externalAtlasInvW,
        this.externalAtlasInvH,
        this.internalFxTex,
        outlineRgb,
        'alpha',
      );
      const shadowReg = this.getFxRegion('_fx_shadow');
      const ringReg = this.getFxRegion('_fx_ring');
      for (let i = 0; i < MAX_DECALS; i++) {
        const d = particles.decals[i];
        if (!d.active) continue;
        if (!this.isVisible(d.x, d.y, d.size, d.size)) continue;
        const lifeT = d.age / d.maxAge;
        const fade = lifeT > 0.7 ? (1 - lifeT) / 0.3 : 1;
        const reg = d.kind === 'dash_ring' ? ringReg : shadowReg;
        this.spriteBatch.drawRegion(
          reg,
          d.x,
          d.y,
          d.size,
          d.size,
          d.rotation,
          d.r,
          d.g,
          d.b,
          d.a * fade,
          0,
          1,
          0,
        );
      }
      drawCalls += this.spriteBatch.end();
    }

    // ========================================================================
    // PASS 1: Animated 5-Color Water, Reflections, Lily Pads & Water Wakes
    // ========================================================================
    let hasVisibleWater = false;
    if (scene) {
      this.waterBatch.reset();
      for (let i = 0; i < scene.obstacles.length; i++) {
        const obs = scene.obstacles[i];
        if (obs.tileKind !== 'Water' && obs.tileKind !== 'WaterDeep') continue;
        const b = obs.bounds;
        if (!this.isVisible(b.x + b.w * 0.5, b.y + b.h * 0.5, b.w * 0.5, b.h * 0.5)) continue;
        this.waterBatch.addWaterRect(b.x, b.y, b.w, b.h, obs.tileKind === 'WaterDeep' ? 1.0 : 0.0);
        hasVisibleWater = true;
      }

      if (hasVisibleWater) {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(this.waterProg);
        gl.uniformMatrix4fv(this.uWater.viewProj, false, this.viewProj);
        gl.uniform1f(this.uWater.time, this.animTime);
        gl.uniform3f(this.uWater.baseColor, waterBaseRgb.r, waterBaseRgb.g, waterBaseRgb.b);
        gl.uniform3f(this.uWater.deepColor, waterDeepRgb.r, waterDeepRgb.g, waterDeepRgb.b);
        gl.uniform3f(this.uWater.reflectionColor, waterReflRgb.r, waterReflRgb.g, waterReflRgb.b);
        gl.uniform3f(this.uWater.foamColor, waterFoamRgb.r, waterFoamRgb.g, waterFoamRgb.b);
        gl.uniform1f(this.uWater.reflectionAlpha, waterSpec.reflectionAlpha);
        gl.uniform3f(this.uWater.outlineColor, outlineRgb.r, outlineRgb.g, outlineRgb.b);
        drawCalls += this.waterBatch.flush();

        // Pass 1B: Translucent water reflections, floating lily pads & lotus, water wakes
        this.spriteBatch.begin(
          this.viewProj,
          this.externalAtlasTex,
          this.externalAtlasInvW,
          this.externalAtlasInvH,
          this.internalFxTex,
          outlineRgb,
          'alpha',
        );

        // Water wake ripples
        const wakeReg = this.getFxRegion('_fx_ring');
        for (let i = 0; i < MAX_PARTICLES; i++) {
          const p = particles.particles[i];
          if (!p.active || p.kind !== 'wake') continue;
          const t = p.age / p.maxAge;
          const sz = lerp(p.size, p.endSize, t);
          this.spriteBatch.drawRegion(
            wakeReg,
            p.x,
            p.y,
            sz,
            sz,
            p.rotation,
            p.r,
            p.g,
            p.b,
            p.a * (1 - t),
            0,
            1,
            0,
          );
        }

        // Subtle inverted translucent ship reflection when hovering over water
        if (state.player.isHoveringWater) {
          const shipReflW = 1.25;
          const shipReflH = 1.1;
          const rippleX = Math.sin(this.animTime * 4.2) * 0.04;
          const shipReg = resolvePlayerShipRegion(
            this.externalRegions,
            state.player.leanFrame,
            state.player.dashTimer > 0,
            state.player.dashRollFrame,
          );
          if (shipReg && this.externalAtlasTex) {
            this.spriteBatch.drawRegion(
              shipReg,
              px + rippleX,
              py - 0.52,
              shipReflW,
              -shipReflH * 0.72,
              pAngle - Math.PI * 0.5,
              waterReflRgb.r * 1.15,
              waterReflRgb.g * 1.15,
              waterReflRgb.b * 1.15,
              waterSpec.reflectionAlpha * 0.65,
              0,
              0,
              0,
            );
          } else {
            this.spriteBatch.drawRegion(
              this.getFxRegion('_fb_ship_0'),
              px + rippleX,
              py - 0.52,
              shipReflW,
              -shipReflH * 0.72,
              pAngle - Math.PI * 0.5,
              waterReflRgb.r * 1.15,
              waterReflRgb.g * 1.15,
              waterReflRgb.b * 1.15,
              waterSpec.reflectionAlpha * 0.65,
              0,
              1,
              0,
            );
          }
        }

        // Deterministic storybook lily pads & lotus flowers on shallow Overworld/Forest/Swamp water
        const allowLily =
          biomeProfile.waterType === 'Normal' ||
          biomeProfile.waterType === 'Soiled' ||
          biomeProfile.waterType === 'Gold';
        if (allowLily) {
          for (let i = 0; i < scene.obstacles.length; i++) {
            const obs = scene.obstacles[i];
            if (obs.tileKind !== 'Water') continue;
            const b = obs.bounds;
            if (b.w < 2.2 || b.h < 2.2) continue;
            if (!this.isVisible(b.x + b.w * 0.5, b.y + b.h * 0.5, b.w * 0.5, b.h * 0.5)) continue;
            const pads = Math.min(4, Math.floor((b.w * b.h) / 14) + 1);
            for (let k = 0; k < pads; k++) {
              const h1 = deterministicHash(b.x + k * 7.3, b.y + k * 3.1);
              const h2 = deterministicHash(b.y + k * 5.9, b.x + k * 11.7);
              const lx = b.x + 0.8 + h1 * Math.max(0.2, b.w - 1.6);
              const ly = b.y + 0.8 + h2 * Math.max(0.2, b.h - 1.6);
              const bob = Math.sin(this.animTime * 1.6 + h1 * 12.0) * 0.05;
              const rot = h2 * Math.PI * 2 + Math.sin(this.animTime * 0.8 + k) * 0.08;
              const sz = 0.78 + h1 * 0.36;
              this.drawSpriteKeyOrFallback(
                k % 2 === 0 ? 'prop_lilypad_0' : 'prop_lilypad_1',
                '_fb_lilypad',
                lx,
                ly + bob,
                sz,
                sz,
                rot,
                1,
                1,
                1,
                0.96,
                0,
              );
              if (h1 > 0.62) {
                this.drawSpriteKeyOrFallback(
                  'prop_lotus',
                  '_fb_lotus',
                  lx + 0.08,
                  ly + bob + 0.08,
                  sz * 0.62,
                  sz * 0.62,
                  -rot * 0.5,
                  1,
                  1,
                  1,
                  0.98,
                  0,
                );
              }
            }
          }
        }
        drawCalls += this.spriteBatch.end();
      }
    }

    // ========================================================================
    // PASS 2: Soft Angled Tile Shadows & 4-Band Terraced Cliffs, Bridges, Holes
    // ========================================================================
    if (scene) {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.cliffProg);
      gl.uniformMatrix4fv(this.uCliff.viewProj, false, this.viewProj);
      gl.uniform1f(this.uCliff.time, this.animTime);
      gl.uniform3f(this.uCliff.band0, band0.r, band0.g, band0.b);
      gl.uniform3f(this.uCliff.band1, band1.r, band1.g, band1.b);
      gl.uniform3f(this.uCliff.band2, band2.r, band2.g, band2.b);
      gl.uniform3f(this.uCliff.band3, band3.r, band3.g, band3.b);
      gl.uniform3f(this.uCliff.outlineColor, outlineRgb.r, outlineRgb.g, outlineRgb.b);
      gl.uniform3f(this.uCliff.tileShadowColor, tileShadowRgb.r, tileShadowRgb.g, tileShadowRgb.b);
      gl.uniform1f(this.uCliff.tileShadowAlpha, tileShadowAlpha);

      // 2A: Holes, Bridges, Hazards, and Springboards sit flush on ground/water
      this.cliffBatch.reset();
      for (let i = 0; i < scene.obstacles.length; i++) {
        const obs = scene.obstacles[i];
        const k = tileKindToCliffShaderKind(obs.tileKind);
        if (k !== 3 && k !== 4 && k !== 7 && k !== 8) continue;
        const b = obs.bounds;
        if (!this.isVisible(b.x + b.w * 0.5, b.y + b.h * 0.5, b.w * 0.5, b.h * 0.5)) continue;
        this.cliffBatch.addRect(b.x, b.y, b.w, b.h, 1, k);
      }
      for (let i = 0; i < scene.springboards.length; i++) {
        const sb = scene.springboards[i];
        if (!this.isVisible(sb.pos.x, sb.pos.y, 1.2, 1.2)) continue;
        this.cliffBatch.addRect(sb.pos.x - 0.85, sb.pos.y - 0.85, 1.7, 1.7, 1, 8);
      }
      drawCalls += this.cliffBatch.flush();

      // Build alive destructible ID set so destroyed CrystalWalls / obstacles & their shadows vanish immediately
      const aliveDestructibleIds = new Set<string>();
      for (let i = 0; i < state.destructibles.length; i++) {
        const d = state.destructibles[i];
        if (!d.destroyed && d.hp > 0) {
          aliveDestructibleIds.add(d.id);
        }
      }

      // 2B: Soft angled cast shadows for elevated cliffs, walls, doors, crystal walls
      this.cliffBatch.reset();
      for (let i = 0; i < scene.obstacles.length; i++) {
        const obs = scene.obstacles[i];
        if (obs.tileKind === 'BossDoor' && state.openedDoors[obs.id]) continue;
        if ((obs.destructible || obs.tileKind === 'CrystalWall') && !aliveDestructibleIds.has(obs.id)) continue;
        const k = tileKindToCliffShaderKind(obs.tileKind);
        if (k !== 0 && k !== 1 && k !== 2 && k !== 5 && k !== 6) continue;
        const b = obs.bounds;
        if (!this.isVisible(b.x + b.w * 0.5, b.y + b.h * 0.5, b.w * 0.5 + 1, b.h * 0.5 + 1)) continue;
        const elev = obs.cliffElevation ?? tileKindDefaultElevation(obs.tileKind);
        const sScale = k === 2 ? 0.55 : 0.75 + elev * 0.22;
        this.cliffBatch.addRect(b.x + 0.24 * sScale, b.y - 0.30 * sScale, b.w, b.h, elev, 9);
      }
      drawCalls += this.cliffBatch.flush();

      // 2C: 4-Band Concentric Terraced Cliffs, Stone Walls, Low Walls, Crystal Walls, Boss Doors
      this.cliffBatch.reset();
      for (let i = 0; i < scene.obstacles.length; i++) {
        const obs = scene.obstacles[i];
        if (obs.tileKind === 'BossDoor' && state.openedDoors[obs.id]) continue;
        if ((obs.destructible || obs.tileKind === 'CrystalWall') && !aliveDestructibleIds.has(obs.id)) continue;
        const k = tileKindToCliffShaderKind(obs.tileKind);
        if (k !== 0 && k !== 1 && k !== 2 && k !== 5 && k !== 6) continue;
        const b = obs.bounds;
        if (!this.isVisible(b.x + b.w * 0.5, b.y + b.h * 0.5, b.w * 0.5, b.h * 0.5)) continue;
        const elev = obs.cliffElevation ?? tileKindDefaultElevation(obs.tileKind);
        this.cliffBatch.addRect(b.x, b.y, b.w, b.h, elev, k);
      }
      drawCalls += this.cliffBatch.flush();
    }

    // ========================================================================
    // PASS 3: Angled Soft Entity & Bullet Cast Shadows + Portals/Checkpoints
    // ========================================================================
    this.spriteBatch.begin(
      this.viewProj,
      this.externalAtlasTex,
      this.externalAtlasInvW,
      this.externalAtlasInvH,
      this.internalFxTex,
      outlineRgb,
      'alpha',
    );

    const shadowReg = this.getFxRegion('_fx_shadow');
    const bulletShadowRgb = hexToRgb(CAMERA_JUICE_CONSTANTS.bulletShadowColor);

    // Portals (swirling magical ground vortexes)
    if (scene) {
      for (let i = 0; i < scene.portals.length; i++) {
        const portal = scene.portals[i];
        const r = Math.max(1.1, portal.radius);
        if (!this.isVisible(portal.pos.x, portal.pos.y, r * 1.4, r * 1.4)) continue;
        const pulse = 1.0 + Math.sin(this.animTime * 3.5 + i) * 0.06;
        this.drawSpriteKeyOrFallback(
          'prop_portal',
          '_fb_portal',
          portal.pos.x,
          portal.pos.y,
          r * 2.15 * pulse,
          r * 2.15 * pulse,
          this.animTime * 1.15,
          1,
          1,
          1,
          0.95,
          0,
        );
      }

      // Springboard directional launch indicators
      for (let i = 0; i < scene.springboards.length; i++) {
        const sb = scene.springboards[i];
        if (!this.isVisible(sb.pos.x, sb.pos.y, 1.2, 1.2)) continue;
        const dirAngle = Math.atan2(sb.dir.y, sb.dir.x);
        const bob = Math.sin(this.animTime * 6.0 + i) * 0.12;
        this.spriteBatch.drawRegion(
          this.getFxRegion('_fx_spark'),
          sb.pos.x + sb.dir.x * (0.28 + bob),
          sb.pos.y + sb.dir.y * (0.28 + bob),
          0.65,
          0.35,
          dirAngle,
          1.0,
          0.98,
          0.85,
          0.92,
          0,
          1,
          0,
        );
      }

      // Dungeon4 Fallen BossDead4 Shrine
      if (scene.hasDeadBossShrine && scene.deadBossShrinePos) {
        const sp = scene.deadBossShrinePos;
        if (this.isVisible(sp.x, sp.y, 2.5, 2.5)) {
          this.spriteBatch.drawRegion(shadowReg, sp.x + 0.2, sp.y - 0.25, 3.2, 2.4, 0, 0.1, 0.04, 0.08, 0.34, 0, 1);
          this.drawSpriteKeyOrFallback('boss_dead_shrine', '_fb_shrine', sp.x, sp.y, 2.8, 2.6, 0, 1, 1, 1, 1, 0);
        }
      }

      // Checkpoints (cool teal inactive -> warm amber active)
      for (let i = 0; i < scene.checkpoints.length; i++) {
        const cp = scene.checkpoints[i];
        if (!this.isVisible(cp.pos.x, cp.pos.y, 1.8, 1.8)) continue;
        const active = !!state.discoveredCheckpoints[cp.id] || state.activeCheckpointId === cp.id;
        this.spriteBatch.drawRegion(shadowReg, cp.pos.x + 0.12, cp.pos.y - 0.22, 1.6, 1.1, 0, 0.12, 0.05, 0.04, 0.26, 0, 1);
        this.drawSpriteKeyOrFallback(
          active ? 'prop_checkpoint_on' : 'prop_checkpoint_off',
          active ? '_fb_checkpoint_on' : '_fb_checkpoint_off',
          cp.pos.x,
          cp.pos.y,
          1.35,
          1.85,
          0,
          1,
          1,
          1,
          1,
          0,
        );
      }
    }

    // Active Race Checkpoints (cleared floor rings, upcoming preview ring, active glowing gate & +1.8s bonus torches)
    if (activeRaceCourse) {
      const raceRingReg = this.getFxRegion('_fx_ring');
      const nextIdx = state.race.nextCheckpointIndex;
      const racePulse = 1.0 + Math.sin(this.animTime * 6.5) * 0.055;
      for (let i = 0; i < activeRaceCourse.checkpoints.length; i++) {
        const cp = activeRaceCourse.checkpoints[i];
        const diam = cp.radius * 2.0;
        if (!this.isVisible(cp.pos.x, cp.pos.y, diam + 2.5, diam + 2.5)) continue;

        const isCleared = cp.index < nextIdx;
        const isActive = cp.index === nextIdx;
        const isUpcoming = cp.index === nextIdx + 1;
        const isBonusTorch = Boolean(
          activeRaceBonusTorches && activeRaceBonusTorches.includes(cp.index),
        );

        if (isCleared) {
          this.spriteBatch.drawRegion(
            raceRingReg,
            cp.pos.x,
            cp.pos.y,
            diam * 0.88,
            diam * 0.88,
            0,
            0.42,
            0.84,
            0.78,
            0.22,
            0,
            1,
          );
          continue;
        }

        if (isUpcoming) {
          const ur = isBonusTorch ? 1.0 : 0.48;
          const ug = isBonusTorch ? 0.82 : 0.9;
          const ub = isBonusTorch ? 0.36 : 1.0;
          this.spriteBatch.drawRegion(
            raceRingReg,
            cp.pos.x,
            cp.pos.y,
            diam * 0.98,
            diam * 0.98,
            this.animTime * 0.45,
            ur,
            ug,
            ub,
            0.46,
            0,
            1,
          );
          const previewGateW = cp.radius * 1.25;
          this.drawSpriteKeyOrFallback(
            'prop_race_gate',
            '_fx_ring',
            cp.pos.x,
            cp.pos.y,
            previewGateW,
            previewGateW / 1.235,
            0,
            1,
            1,
            1,
            0.44,
            0,
          );
          continue;
        }

        if (isActive) {
          // Soft shadow & crisp dark contrast ring so gate pops on every biome palette
          this.spriteBatch.drawRegion(
            shadowReg,
            cp.pos.x + 0.14,
            cp.pos.y - 0.24,
            diam * 1.08,
            diam * 0.78,
            0,
            0.12,
            0.05,
            0.04,
            0.24,
            0,
            1,
          );
          this.spriteBatch.drawRegion(
            raceRingReg,
            cp.pos.x,
            cp.pos.y,
            diam * 1.08 * racePulse,
            diam * 1.08 * racePulse,
            0,
            outlineRgb.r,
            outlineRgb.g,
            outlineRgb.b,
            0.52,
            0,
            1,
          );
          // Hand-painted Race archway gate
          const gateW = cp.radius * 1.48 * racePulse;
          this.drawSpriteKeyOrFallback(
            'prop_race_gate',
            '_fx_ring',
            cp.pos.x,
            cp.pos.y,
            gateW,
            gateW / 1.235,
            0,
            1,
            1,
            1,
            0.96,
            0,
          );
          // Flanking +1.8s bonus torch braziers on highlighted torch gates
          if (isBonusTorch) {
            const torchOffset = cp.radius * 0.92;
            const torchBob = Math.sin(this.animTime * 9.0) * 0.05;
            this.drawSpriteKeyOrFallback(
              'prop_race_torch',
              '_fx_glow',
              cp.pos.x - torchOffset,
              cp.pos.y + 0.15 + torchBob,
              0.96,
              1.36,
              0,
              1,
              1,
              1,
              0.98,
              0,
            );
            this.drawSpriteKeyOrFallback(
              'prop_race_torch',
              '_fx_glow',
              cp.pos.x + torchOffset,
              cp.pos.y + 0.15 - torchBob,
              0.96,
              1.36,
              0,
              1,
              1,
              1,
              0.98,
              0,
            );
          }
        }
      }
    }

    // Entity shadows (Destructibles, Pickups, NPCs, Enemies, Boss, Allies, Hero Ship)
    const shipShadowOx = CAMERA_JUICE_CONSTANTS.shipShadowOffset.x;
    const shipShadowOy = CAMERA_JUICE_CONSTANTS.shipShadowOffset.y;

    for (let i = 0; i < state.destructibles.length; i++) {
      const d = state.destructibles[i];
      if (d.destroyed || !this.isVisible(d.pos.x, d.pos.y, d.radius * 2, d.radius * 2)) continue;
      this.spriteBatch.drawRegion(
        shadowReg,
        d.pos.x + 0.1,
        d.pos.y - 0.16,
        d.radius * 2.4,
        d.radius * 1.9,
        0,
        0.15,
        0.05,
        0.03,
        0.24,
        0,
        1,
      );
    }

    for (let i = 0; i < state.pickups.length; i++) {
      const pk = state.pickups[i];
      if (!this.isVisible(pk.pos.x, pk.pos.y, 1.2, 1.2)) continue;
      this.spriteBatch.drawRegion(shadowReg, pk.pos.x + 0.06, pk.pos.y - 0.18, 0.85, 0.55, 0, 0.15, 0.05, 0.03, 0.22, 0, 1);
    }

    for (let i = 0; i < state.npcs.length; i++) {
      const npc = state.npcs[i];
      if (!this.isVisible(npc.pos.x, npc.pos.y, 1.5, 1.5)) continue;
      this.spriteBatch.drawRegion(shadowReg, npc.pos.x + 0.1, npc.pos.y - 0.2, 1.35, 0.9, 0, 0.14, 0.05, 0.03, 0.24, 0, 1);
    }

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      const prev = prevSnapshot?.enemies.get(e.id);
      const ex = lerp(prev ? prev.x : e.prevPos.x, e.pos.x, alpha);
      const ey = lerp(prev ? prev.y : e.prevPos.y, e.pos.y, alpha);
      if (!this.isVisible(ex, ey, e.radius * 2.5, e.radius * 2.5)) continue;
      this.spriteBatch.drawRegion(
        shadowReg,
        ex + shipShadowOx * 1.35,
        ey + shipShadowOy * 1.35,
        e.radius * 2.5,
        e.radius * 2.0,
        0,
        0.15,
        0.05,
        0.03,
        0.24,
        0,
        1,
      );
    }

    if (state.activeBoss && !state.activeBoss.defeated) {
      const boss = state.activeBoss;
      const bx = lerp(prevSnapshot?.boss ? prevSnapshot.boss.x : boss.prevPos.x, boss.pos.x, alpha);
      const by = lerp(prevSnapshot?.boss ? prevSnapshot.boss.y : boss.prevPos.y, boss.pos.y, alpha);
      this.spriteBatch.drawRegion(
        shadowReg,
        bx + 0.25,
        by - 0.42,
        boss.radius * 2.7,
        boss.radius * 2.2,
        0,
        0.14,
        0.04,
        0.03,
        0.3,
        0,
        1,
      );
    }

    // Hero ship cast shadow (canonical offset (0.08, -0.15) @ alpha 0.196, lifted when springboard jumping)
    const jumpArc = state.player.springboardTimer > 0
      ? Math.sin(clamp(state.player.springboardTimer / (state.player.springboardBoosted ? 1.0 : 0.3), 0, 1) * Math.PI)
      : 0;
    this.spriteBatch.drawRegion(
      shadowReg,
      px + shipShadowOx + jumpArc * 0.22,
      py + shipShadowOy - jumpArc * 0.38,
      1.35 * (1 - jumpArc * 0.22),
      1.15 * (1 - jumpArc * 0.22),
      0,
      0.16,
      0.06,
      0.03,
      0.196,
      0,
      1,
    );

    // Bullet cast shadows (canonical offset (0.1, -0.1), #1c0b09 @ alpha 0.718)
    const bShadOx = CAMERA_JUICE_CONSTANTS.bulletShadowOffset.x;
    const bShadOy = CAMERA_JUICE_CONSTANTS.bulletShadowOffset.y;
    const bShadAlpha = CAMERA_JUICE_CONSTANTS.bulletShadowAlpha;
    for (let i = 0; i < state.bullets.length; i++) {
      const b = state.bullets[i];
      const prev = prevSnapshot?.bullets.get(b.id);
      const bx = lerp(prev ? prev.x : b.prevPos.x, b.pos.x, alpha);
      const by = lerp(prev ? prev.y : b.prevPos.y, b.pos.y, alpha);
      if (!this.isVisible(bx, by, b.radius * 2, b.radius * 2)) continue;
      const dSize = b.radius * 2.35;
      this.spriteBatch.drawRegion(
        shadowReg,
        bx + bShadOx,
        by + bShadOy,
        dSize,
        dSize,
        0,
        bulletShadowRgb.r,
        bulletShadowRgb.g,
        bulletShadowRgb.b,
        bShadAlpha * 0.55,
        0,
        1,
      );
    }

    // ========================================================================
    // PASS 4: Entities, Ships, Bosses, NPCs, Pickups & Crisp #270804 Ink Outlines
    // ========================================================================

    // 4A: Destructibles
    for (let i = 0; i < state.destructibles.length; i++) {
      const d = state.destructibles[i];
      if (d.destroyed || !this.isVisible(d.pos.x, d.pos.y, d.radius * 2.2, d.radius * 2.2)) continue;
      const spec = resolveDestructibleSpriteKey(d);
      const tint = hexToRgb(spec.tintHex);
      const flash = d.hitFlashTimer > 0 ? clamp(d.hitFlashTimer * 8, 0, 1) : 0;
      const wobble = d.hitFlashTimer > 0 ? Math.sin(this.animTime * 48) * 0.14 : 0;
      const sz = d.radius * 2.25;
      this.drawSpriteKeyOrFallback(
        spec.ext,
        spec.fb,
        d.pos.x,
        d.pos.y,
        sz,
        sz,
        wobble,
        tint.r,
        tint.g,
        tint.b,
        1,
        flash,
        1,
      );
    }

    // 4B: Pickups (gentle hover bob + luminous halo)
    const glowReg = this.getFxRegion('_fx_glow');
    for (let i = 0; i < state.pickups.length; i++) {
      const pk = state.pickups[i];
      if (!this.isVisible(pk.pos.x, pk.pos.y, 1.5, 1.5)) continue;
      const spec = resolvePickupSpriteKey(pk.kind);
      const gRgb = hexToRgb(spec.glowHex);
      const bob = Math.sin(this.animTime * 4.0 + pk.age * 3.0 + i) * 0.1;
      const isMajor =
        pk.kind === 'BulletNumber' ||
        pk.kind === 'Skill' ||
        pk.kind === 'Power' ||
        pk.kind === 'Module' ||
        pk.kind === 'Scarab';
      const sz = isMajor ? 1.15 : pk.kind === 'XpCrystal' ? 0.56 : 0.78;
      // Soft ambient glow behind pickup
      this.spriteBatch.drawRegion(
        glowReg,
        pk.pos.x,
        pk.pos.y + bob,
        sz * 2.2,
        sz * 2.2,
        0,
        gRgb.r,
        gRgb.g,
        gRgb.b,
        isMajor ? 0.55 : 0.35,
        0,
        1,
      );
      this.drawSpriteKeyOrFallback(
        spec.ext,
        spec.fb,
        pk.pos.x,
        pk.pos.y + bob,
        sz,
        sz,
        isMajor ? Math.sin(this.animTime * 2.5 + i) * 0.12 : 0,
        pk.kind === 'XpCrystal' || pk.kind === 'SuperCrystal' ? gRgb.r : 1,
        pk.kind === 'XpCrystal' || pk.kind === 'SuperCrystal' ? gRgb.g : 1,
        pk.kind === 'XpCrystal' || pk.kind === 'SuperCrystal' ? gRgb.b : 1,
        1,
        0,
        1,
      );
    }

    // 4C: NPCs (crystalized or friendly waving townsfolk)
    for (let i = 0; i < state.npcs.length; i++) {
      const npc = state.npcs[i];
      if (!this.isVisible(npc.pos.x, npc.pos.y, 2.0, 2.0)) continue;
      const keys = resolveNpcSpriteKey(npc);
      const bob = npc.crystalized
        ? Math.sin(this.animTime * 2.4 + i) * 0.05
        : Math.abs(Math.sin(this.animTime * 3.6 + npc.wobblePhase)) * 0.1;
      const tilt = npc.crystalized ? 0 : Math.sin(this.animTime * 3.6 + npc.wobblePhase) * 0.08;
      if (npc.crystalized) {
        this.spriteBatch.drawRegion(glowReg, npc.pos.x, npc.pos.y, 2.2, 2.2, 0, 0.36, 0.88, 1.0, 0.38, 0, 1);
      }
      this.drawSpriteKeyOrFallback(
        keys.ext,
        keys.fb,
        npc.pos.x,
        npc.pos.y + bob,
        npc.crystalized ? 1.35 : 1.15,
        npc.crystalized ? 1.55 : 1.25,
        tilt,
        1,
        1,
        1,
        1,
        0,
        1,
      );
    }

    // 4D: Enemies (all 20 families + Dungeon5BulletBlocker)
    const whiteReg = this.getFxRegion('_fx_white');
    const ringReg = this.getFxRegion('_fx_ring');
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      const prev = prevSnapshot?.enemies.get(e.id);
      const ex = lerp(prev ? prev.x : e.prevPos.x, e.pos.x, alpha);
      const ey = lerp(prev ? prev.y : e.prevPos.y, e.pos.y, alpha);
      const eAngle = lerpAngle(prev ? prev.angle : e.angle, e.angle, alpha);
      if (!this.isVisible(ex, ey, e.radius * 2.5, e.radius * 2.5)) continue;

      if (e.hidden) {
        // Ambush bush disguise with subtle rustle
        const rustle = Math.sin(this.animTime * 8 + i) * 0.04;
        this.drawSpriteKeyOrFallback('prop_bush_0', '_fb_bush', ex, ey, e.radius * 2.3, e.radius * 2.3, rustle, 1, 1, 1, 1, 0, 1);
        continue;
      }

      const breath = 1.0 + Math.sin(this.animTime * 4.2 + i * 1.7) * 0.04;
      const sz = e.radius * 2.35 * breath;
      const flash = e.hitFlashTimer > 0 ? clamp(e.hitFlashTimer * 8, 0, 1) : 0;
      const extReg = resolveEnemyRegion(this.externalRegions, e);

      if (extReg && this.externalAtlasTex) {
        // External atlas sprites already encode tier colors
        const dmgTint = e.stunTimer > 0 ? 0.85 : 1.0;
        this.spriteBatch.drawRegion(
          extReg,
          ex,
          ey,
          sz * extReg.aspect,
          sz,
          eAngle - Math.PI * 0.5,
          dmgTint,
          e.stunTimer > 0 ? 0.95 : 1.0,
          1.0,
          1.0,
          flash,
          0,
          1,
        );
      } else {
        const tierRgb = e.invincibleBlocker ? { r: 1, g: 1, b: 1 } : getEnemyTierRgb(e.tier);
        const fbReg = this.getFxRegion(resolveEnemyFallbackKey(e));
        this.spriteBatch.drawRegion(
          fbReg,
          ex,
          ey,
          sz,
          sz,
          eAngle - Math.PI * 0.5,
          tierRgb.r,
          tierRgb.g,
          tierRgb.b,
          1,
          flash,
          1,
          0,
        );
      }

      // Directional EnemyShield arc
      if (e.shieldAngle !== undefined) {
        const shX = ex + Math.cos(e.shieldAngle) * (e.radius * 1.15);
        const shY = ey + Math.sin(e.shieldAngle) * (e.radius * 1.15);
        this.spriteBatch.drawRegion(
          this.getFxRegion('_fx_spark'),
          shX,
          shY,
          e.radius * 1.6,
          0.32,
          e.shieldAngle + Math.PI * 0.5,
          0.42,
          0.92,
          1.0,
          0.92,
          0,
          1,
        );
      }

      // Electric cyan stun ring
      if (e.stunTimer > 0) {
        this.spriteBatch.drawRegion(
          ringReg,
          ex,
          ey,
          e.radius * 2.8,
          e.radius * 2.8,
          this.animTime * 5.0,
          0.38,
          0.9,
          1.0,
          0.8,
          0,
          1,
        );
      }

      // Clean micro HP bar above damaged non-invincible enemies
      if (!e.invincibleBlocker && e.hp < e.maxHp && e.maxHp > 0) {
        const hpRatio = clamp(e.hp / e.maxHp, 0, 1);
        const barW = Math.max(0.85, e.radius * 1.7);
        const barH = 0.14;
        const barY = ey + e.radius * 1.35 + 0.18;
        this.spriteBatch.drawRegion(whiteReg, ex, barY, barW + 0.08, barH + 0.08, 0, outlineRgb.r, outlineRgb.g, outlineRgb.b, 0.92, 0, 1);
        const fillW = barW * hpRatio;
        this.spriteBatch.drawRegion(
          whiteReg,
          ex - (barW - fillW) * 0.5,
          barY,
          fillW,
          barH,
          0,
          hpRatio > 0.35 ? 1.0 : 1.0,
          hpRatio > 0.35 ? 0.38 : 0.2,
          hpRatio > 0.35 ? 0.32 : 0.24,
          1,
          0,
          1,
        );
      }
    }

    // 4E: Active Boss & Multi-Part Destructible Hulls
    if (state.activeBoss && !state.activeBoss.defeated) {
      const boss = state.activeBoss;
      const bx = lerp(prevSnapshot?.boss ? prevSnapshot.boss.x : boss.prevPos.x, boss.pos.x, alpha);
      const by = lerp(prevSnapshot?.boss ? prevSnapshot.boss.y : boss.prevPos.y, boss.pos.y, alpha);
      const bAngle = lerpAngle(prevSnapshot?.boss ? prevSnapshot.boss.angle : boss.angle, boss.angle, alpha);
      const flash = boss.hitFlashTimer > 0 ? clamp(boss.hitFlashTimer * 8, 0, 1) : 0;
      const pulse = 1.0 + Math.sin(this.animTime * 4.5) * 0.035;

      // Enraged / Form 2 boss rim glow
      this.spriteBatch.drawRegion(
        glowReg,
        bx,
        by,
        boss.radius * 3.4 * pulse,
        boss.radius * 3.4 * pulse,
        0,
        boss.form === 2 ? 0.85 : 1.0,
        boss.form === 2 ? 0.24 : 0.55,
        boss.form === 2 ? 0.95 : 0.25,
        0.45,
        0,
        1,
      );

      const bossReg = resolveBossRegion(this.externalRegions, boss.bossId, boss.form);
      const bSize = boss.radius * 2.4 * pulse;
      if (bossReg && this.externalAtlasTex) {
        this.spriteBatch.drawRegion(
          bossReg,
          bx,
          by,
          bSize * bossReg.aspect,
          bSize,
          bAngle - Math.PI * 0.5,
          boss.form === 2 ? 1.0 : 1.0,
          boss.form === 2 ? 0.78 : 1.0,
          boss.form === 2 ? 0.96 : 1.0,
          1,
          flash,
          0,
          1,
        );
      } else {
        this.spriteBatch.drawRegion(
          this.getFxRegion('_fb_boss'),
          bx,
          by,
          bSize,
          bSize,
          bAngle - Math.PI * 0.5,
          boss.form === 2 ? 0.92 : 1.0,
          boss.form === 2 ? 0.65 : 0.96,
          boss.form === 2 ? 1.0 : 0.92,
          1,
          flash,
          1,
          0,
        );
      }

      // Boss destructible parts
      const ca = Math.cos(bAngle);
      const sa = Math.sin(bAngle);
      for (let i = 0; i < boss.parts.length; i++) {
        const part = boss.parts[i];
        if (part.destroyed) continue;
        const partX = bx + part.localOffset.x * ca - part.localOffset.y * sa;
        const partY = by + part.localOffset.x * sa + part.localOffset.y * ca;
        const partExtKey = part.id.toLowerCase().includes('wing') ? 'boss_part_wing' : 'boss_part_turret';
        this.drawSpriteKeyOrFallback(
          partExtKey,
          '_fb_enemy_turret',
          partX,
          partY,
          part.radius * 2.2,
          part.radius * 2.2,
          bAngle - Math.PI * 0.5,
          1,
          1,
          1,
          1,
          flash,
          1,
        );
      }

      // Phase recovery invincibility dome
      if (boss.invincibleBetweenPhases) {
        this.spriteBatch.drawRegion(
          ringReg,
          bx,
          by,
          boss.radius * 2.9 * (1 + Math.sin(this.animTime * 12) * 0.05),
          boss.radius * 2.9 * (1 + Math.sin(this.animTime * 12) * 0.05),
          this.animTime * 3.0,
          1.0,
          0.92,
          0.55,
          0.88,
          0,
          1,
        );
      }
    }

    // 4F: Ally Drones
    for (let i = 0; i < state.allies.length; i++) {
      const ally = state.allies[i];
      const prev = prevSnapshot?.allies.get(ally.id);
      const ax = lerp(prev ? prev.x : ally.prevPos.x, ally.pos.x, alpha);
      const ay = lerp(prev ? prev.y : ally.prevPos.y, ally.pos.y, alpha);
      const aAngle = lerpAngle(prev ? prev.angle : ally.angle, ally.angle, alpha);
      this.drawSpriteKeyOrFallback(
        'ally_drone',
        '_fb_ally',
        ax,
        ay,
        0.82,
        0.82,
        aAngle - Math.PI * 0.5,
        1,
        1,
        1,
        1,
        0,
        1,
      );
    }

    // 4G: Hero Ship (7-frame lean + 5-frame Dash barrel roll squash + SpiritDash #5cd8f1 + Thruster flame!)
    const player = state.player;
    const isDashing = player.dashTimer > 0;
    const isSpiritDash = isDashing && !!player.modulesEquipped.SpiritDash;
    const isRageActive = !!player.modulesEquipped.Rage && isLowHpForRage(player.hpQuarters, player.hpMaxQuarters);
    const speedSq = player.vel.x * player.vel.x + player.vel.y * player.vel.y;
    const speedMag = Math.sqrt(speedSq);
    const shipScale = 1.0 + jumpArc * 0.38;

    // Warm thruster flame behind tail
    const tailDist = 0.56 * shipScale;
    const tx = px - Math.cos(pAngle) * tailDist;
    const ty = py - Math.sin(pAngle) * tailDist;
    const flameFlicker = 0.85 + Math.sin(this.animTime * 38.0) * 0.18;
    const flameLen = (player.isBoosting ? 1.15 : 0.52 + clamp(speedMag / 14, 0, 0.45)) * flameFlicker * shipScale;
    const flameW = (player.isBoosting ? 0.62 : 0.44) * shipScale;
    this.spriteBatch.setBlendMode('additive');
    this.drawSpriteKeyOrFallback(
      player.isBoosting ? 'thruster_boost' : 'thruster_base',
      '_fb_ship_thruster',
      tx,
      ty,
      flameW,
      flameLen,
      pAngle - Math.PI * 0.5,
      player.isBoosting ? 0.48 : 1.0,
      player.isBoosting ? 0.94 : 0.82,
      player.isBoosting ? 1.0 : 0.46,
      0.92,
      0,
    );

    // SpiritDash #5cd8f1 cyan aura ring around hero
    if (isSpiritDash) {
      this.drawSpriteKeyOrFallback(
        'ship_spirit_aura',
        '_fx_ring',
        px,
        py,
        1.95 * shipScale,
        1.95 * shipScale,
        this.animTime * 6.0,
        0.361,
        0.847,
        0.945,
        0.88,
        0,
      );
    } else if (isRageActive) {
      this.spriteBatch.drawRegion(
        glowReg,
        px,
        py,
        1.85 * shipScale,
        1.85 * shipScale,
        0,
        1.0,
        0.28,
        0.18,
        0.48 + Math.sin(this.animTime * 14) * 0.14,
        0,
        1,
      );
    }

    // Teleport charge circle
    if (player.teleportHoldTimer > 0.05) {
      const tpT = clamp(player.teleportHoldTimer / 3.0, 0, 1);
      this.spriteBatch.drawRegion(
        ringReg,
        px,
        py,
        (2.4 - tpT * 1.1) * shipScale,
        (2.4 - tpT * 1.1) * shipScale,
        this.animTime * 5.0,
        0.42,
        0.94,
        1.0,
        0.85,
        0,
        1,
      );
    }

    this.spriteBatch.setBlendMode('alpha');

    // Hero ship body
    const invulnBlink = player.invulnTimer > 0 && Math.floor(this.animTime * 18) % 2 === 0;
    const shipAlpha = invulnBlink ? 0.52 : 1.0;
    const shipFlash = player.hitFlashTimer > 0 ? clamp(player.hitFlashTimer * 8, 0, 1) : 0;
    const shipReg = resolvePlayerShipRegion(
      this.externalRegions,
      player.leanFrame,
      isDashing,
      player.dashRollFrame,
    );

    if (shipReg && this.externalAtlasTex) {
      const baseH = 1.24 * shipScale;
      const baseW = baseH * shipReg.aspect;
      this.spriteBatch.drawRegion(
        shipReg,
        px,
        py + jumpArc * 0.35,
        baseW,
        baseH,
        pAngle - Math.PI * 0.5,
        isSpiritDash ? 0.72 : 1.0,
        isSpiritDash ? 0.96 : 1.0,
        1.0,
        shipAlpha,
        shipFlash,
        0,
        1,
      );
    } else {
      // Crisp inked procedural hero ship with exact 7-frame lean & 5-frame dash squash
      const rollIdx = clamp(Math.round(player.dashRollFrame), 0, 4);
      const leanSquash = 1.0 - Math.abs(clamp(player.leanFrame, -3, 3)) * 0.07;
      const rollSquash = isDashing ? BARREL_ROLL_WIDTH_SCALE[rollIdx] : 1.0;
      const shipW = 1.26 * leanSquash * rollSquash * shipScale;
      const shipH = 1.22 * (isDashing ? 1.04 : 1.0) * shipScale;
      const leanTilt = isDashing ? 0 : -clamp(player.leanFrame, -3, 3) * 0.035;
      this.spriteBatch.drawRegion(
        this.getFxRegion('_fb_ship_0'),
        px,
        py + jumpArc * 0.35,
        shipW,
        shipH,
        pAngle - Math.PI * 0.5 + leanTilt,
        isSpiritDash ? 0.65 : 1.0,
        isSpiritDash ? 0.96 : 1.0,
        1.0,
        shipAlpha,
        shipFlash,
        1,
        0,
      );
    }

    // ========================================================================
    // PASS 5: Non-Additive Particles, 3-Layer Glowing Bullets, Bombs, Additive FX & Floating Texts
    // ========================================================================

    // 5A: Alpha-blended particles (gouache smoke puffs, ink shards)
    const puffReg = this.getFxRegion('_fx_puff');
    const shardReg = this.getFxRegion('_fx_shard');
    const sparkReg = this.getFxRegion('_fx_spark');
    const starReg = this.getFxRegion('_fx_star');
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles.particles[i];
      if (!p.active || p.additive || p.kind === 'wake') continue;
      if (!this.isVisible(p.x, p.y, p.size * 1.5, p.size * 1.5)) continue;
      const t = p.age / p.maxAge;
      const sz = lerp(p.size, p.endSize, t);
      const reg = p.kind === 'puff' ? puffReg : p.kind === 'shard' ? shardReg : glowReg;
      this.spriteBatch.drawRegion(reg, p.x, p.y, sz, sz, p.rotation, p.r, p.g, p.b, p.a * (1 - t), 0, 1);
    }

    // 5B: 3-LAYER GLOWING BULLETS!
    // Layer 1: Additive outer glow halo
    const rimReg = this.getFxRegion('_fx_bullet_rim');
    const hotReg = this.getFxRegion('_fx_bullet_hot');
    this.spriteBatch.setBlendMode('additive');
    for (let i = 0; i < state.bullets.length; i++) {
      const b = state.bullets[i];
      const prev = prevSnapshot?.bullets.get(b.id);
      const bx = lerp(prev ? prev.x : b.prevPos.x, b.pos.x, alpha);
      const by = lerp(prev ? prev.y : b.prevPos.y, b.pos.y, alpha);
      if (!this.isVisible(bx, by, b.radius * 3, b.radius * 3)) continue;
      const spec = getBulletVisualSpec(b.kind);
      const pulse = b.kind === 'enemy_death' ? 1.0 + Math.sin(this.animTime * 14 + b.id) * 0.14 : 1.0;
      const haloD = b.radius * 2.0 * spec.haloScale * pulse;
      this.spriteBatch.drawRegion(
        glowReg,
        bx,
        by,
        spec.elongated ? haloD * 1.25 : haloD,
        haloD,
        spec.elongated ? b.angle : 0,
        spec.halo.r,
        spec.halo.g,
        spec.halo.b,
        0.72,
        0,
        1,
      );
    }

    // Layer 2: Crisp dark contrast rim (#270804) + saturated mid-core (alpha blended)
    this.spriteBatch.setBlendMode('alpha');
    for (let i = 0; i < state.bullets.length; i++) {
      const b = state.bullets[i];
      const prev = prevSnapshot?.bullets.get(b.id);
      const bx = lerp(prev ? prev.x : b.prevPos.x, b.pos.x, alpha);
      const by = lerp(prev ? prev.y : b.prevPos.y, b.pos.y, alpha);
      if (!this.isVisible(bx, by, b.radius * 2, b.radius * 2)) continue;
      const spec = getBulletVisualSpec(b.kind);
      const extKey = resolveBulletSpriteKey(b.kind);
      const extBullet = this.externalRegions?.get(extKey);

      const coreW = b.radius * 2.15 * (spec.elongated ? 1.32 : 1.0);
      const coreH = b.radius * 2.15;
      if (extBullet && this.externalAtlasTex) {
        this.spriteBatch.drawRegion(extBullet, bx, by, coreW * 1.15, coreH * 1.15, b.angle, 1, 1, 1, 1, 0, 0);
      } else {
        // Ink contrast border for readability on bright snow/sand
        this.spriteBatch.drawRegion(
          rimReg,
          bx,
          by,
          coreW * 1.18,
          coreH * 1.18,
          spec.elongated ? b.angle : 0,
          outlineRgb.r,
          outlineRgb.g,
          outlineRgb.b,
          0.92,
          0,
          1,
        );
        // Vibrant saturated mid core
        this.spriteBatch.drawRegion(
          rimReg,
          bx,
          by,
          coreW,
          coreH,
          spec.elongated ? b.angle : 0,
          spec.core.r,
          spec.core.g,
          spec.core.b,
          1.0,
          0,
          1,
        );
      }
    }

    // Layer 3: Pure luminous hot white center hotspot (#fffdf6) + Active Bombs + Additive Particles
    this.spriteBatch.setBlendMode('additive');
    for (let i = 0; i < state.bullets.length; i++) {
      const b = state.bullets[i];
      const prev = prevSnapshot?.bullets.get(b.id);
      const bx = lerp(prev ? prev.x : b.prevPos.x, b.pos.x, alpha);
      const by = lerp(prev ? prev.y : b.prevPos.y, b.pos.y, alpha);
      if (!this.isVisible(bx, by, b.radius * 2, b.radius * 2)) continue;
      const spec = getBulletVisualSpec(b.kind);
      const hotW = b.radius * 1.22 * (spec.elongated ? 1.35 : 1.0);
      const hotH = b.radius * 1.22;
      this.spriteBatch.drawRegion(
        hotReg,
        bx,
        by,
        hotW,
        hotH,
        spec.elongated ? b.angle : 0,
        spec.hot.r,
        spec.hot.g,
        spec.hot.b,
        0.96,
        0,
        1,
      );
    }

    // Active Bomb expanding shockwave domes
    for (let i = 0; i < state.activeBombs.length; i++) {
      const bomb = state.activeBombs[i];
      const progress = clamp(bomb.elapsed / Math.max(0.05, bomb.duration), 0, 1);
      const fade = 1 - progress;
      const diam = bomb.radius * 2.0;
      this.spriteBatch.drawRegion(glowReg, bomb.pos.x, bomb.pos.y, diam * 1.15, diam * 1.15, 0, 0.45, 0.92, 1.0, fade * 0.42, 0, 1);
      this.spriteBatch.drawRegion(ringReg, bomb.pos.x, bomb.pos.y, diam, diam, this.animTime * 2.0, 0.78, 0.98, 1.0, fade * 0.95, 0, 1);
      this.spriteBatch.drawRegion(ringReg, bomb.pos.x, bomb.pos.y, diam * 0.72, diam * 0.72, -this.animTime * 3.0, 1.0, 0.9, 0.52, fade * 0.65, 0, 1);
    }

    // Active Race Glowing Checkpoint Rings + Directional Golden Guidance Chevron
    if (activeRaceCourse) {
      const nextIdx = state.race.nextCheckpointIndex;
      const racePulse = 1.0 + Math.sin(this.animTime * 6.5) * 0.055;
      const activeCp = activeRaceCourse.checkpoints[nextIdx];
      const upcomingCp = activeRaceCourse.checkpoints[nextIdx + 1];

      if (upcomingCp && this.isVisible(upcomingCp.pos.x, upcomingCp.pos.y, upcomingCp.radius * 2.5, upcomingCp.radius * 2.5)) {
        const uDiam = upcomingCp.radius * 2.0;
        const uBonus = Boolean(activeRaceBonusTorches && activeRaceBonusTorches.includes(upcomingCp.index));
        this.spriteBatch.drawRegion(
          ringReg,
          upcomingCp.pos.x,
          upcomingCp.pos.y,
          uDiam * 0.96,
          uDiam * 0.96,
          this.animTime * 0.5,
          uBonus ? 1.0 : 0.44,
          uBonus ? 0.8 : 0.92,
          uBonus ? 0.3 : 1.0,
          0.36,
          0,
          1,
        );
      }

      if (activeCp) {
        const isBonus = Boolean(activeRaceBonusTorches && activeRaceBonusTorches.includes(activeCp.index));
        const aDiam = activeCp.radius * 2.0;
        const rMain = isBonus ? 1.0 : 0.42;
        const gMain = isBonus ? 0.76 : 0.96;
        const bMain = isBonus ? 0.24 : 1.0;

        if (this.isVisible(activeCp.pos.x, activeCp.pos.y, aDiam * 1.6, aDiam * 1.6)) {
          // Luminous radiant field + double counter-rotating glowing rings
          this.spriteBatch.drawRegion(
            glowReg,
            activeCp.pos.x,
            activeCp.pos.y,
            aDiam * 1.28 * racePulse,
            aDiam * 1.28 * racePulse,
            0,
            rMain,
            gMain,
            bMain,
            0.42,
            0,
            1,
          );
          this.spriteBatch.drawRegion(
            ringReg,
            activeCp.pos.x,
            activeCp.pos.y,
            aDiam * 1.04 * racePulse,
            aDiam * 1.04 * racePulse,
            this.animTime * 1.15,
            rMain,
            gMain,
            bMain,
            0.96,
            0,
            1,
          );
          this.spriteBatch.drawRegion(
            ringReg,
            activeCp.pos.x,
            activeCp.pos.y,
            aDiam * 0.76 / racePulse,
            aDiam * 0.76 / racePulse,
            -this.animTime * 1.65,
            1.0,
            0.9,
            0.46,
            0.85,
            0,
            1,
          );
          if (isBonus) {
            const torchOffset = activeCp.radius * 0.92;
            const flamePulse = 1.0 + Math.sin(this.animTime * 12.0) * 0.14;
            this.spriteBatch.drawRegion(glowReg, activeCp.pos.x - torchOffset, activeCp.pos.y + 0.42, 1.55 * flamePulse, 1.55 * flamePulse, 0, 1.0, 0.68, 0.22, 0.78, 0, 1);
            this.spriteBatch.drawRegion(glowReg, activeCp.pos.x + torchOffset, activeCp.pos.y + 0.42, 1.55 * flamePulse, 1.55 * flamePulse, 0, 1.0, 0.68, 0.22, 0.78, 0, 1);
          }
        }

        // Directional golden chevron orbiting the player toward the active ring
        const dx = activeCp.pos.x - px;
        const dy = activeCp.pos.y - py;
        const dist = Math.hypot(dx, dy);
        if (dist > activeCp.radius * 0.85) {
          const ux = dx / dist;
          const uy = dy / dist;
          const dirAngle = Math.atan2(dy, dx);
          const orbitR = 2.05 + Math.sin(this.animTime * 7.5) * 0.14;
          const cx = px + ux * orbitR;
          const cy = py + uy * orbitR;
          const perpX = -uy;
          const perpY = ux;
          const wingBack = 0.22;
          const wingSpread = 0.24;
          const cr = 1.0;
          const cg = isBonus ? 0.76 : 0.9;
          const cb = isBonus ? 0.24 : 0.36;

          this.spriteBatch.drawRegion(glowReg, cx, cy, 1.35, 1.35, 0, cr, cg, cb, 0.44, 0, 1);
          this.spriteBatch.drawRegion(sparkReg, cx + ux * 0.12, cy + uy * 0.12, 0.72, 0.32, dirAngle, 1.0, 0.96, 0.72, 0.96, 0, 1);
          this.spriteBatch.drawRegion(
            sparkReg,
            cx - ux * wingBack + perpX * wingSpread,
            cy - uy * wingBack + perpY * wingSpread,
            0.58,
            0.22,
            dirAngle - 0.56,
            cr,
            cg,
            cb,
            0.94,
            0,
            1,
          );
          this.spriteBatch.drawRegion(
            sparkReg,
            cx - ux * wingBack - perpX * wingSpread,
            cy - uy * wingBack - perpY * wingSpread,
            0.58,
            0.22,
            dirAngle + 0.56,
            cr,
            cg,
            cb,
            0.94,
            0,
            1,
          );
        }
      }
    }

    // Additive glowing particles (sparks, stars, rings, SpiritDash trails)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles.particles[i];
      if (!p.active || !p.additive) continue;
      if (!this.isVisible(p.x, p.y, p.size * 1.5, p.size * 1.5)) continue;
      const t = p.age / p.maxAge;
      const sz = lerp(p.size, p.endSize, t);
      let reg = glowReg;
      if (p.kind === 'ring') reg = ringReg;
      else if (p.kind === 'spark') reg = sparkReg;
      else if (p.kind === 'star') reg = starReg;
      else if (p.kind === 'shard') reg = shardReg;
      else if (p.kind === 'trail') reg = this.getFxRegion('_fb_ship_0');
      this.spriteBatch.drawRegion(
        reg,
        p.x,
        p.y,
        sz,
        p.kind === 'spark' ? sz * 0.52 : sz,
        p.kind === 'trail' ? p.rotation - Math.PI * 0.5 : p.rotation,
        p.r,
        p.g,
        p.b,
        p.a * (1 - t),
        0,
        1,
      );
    }

    // 5C: Pooled Floating Combat Texts (crisp outlined bitmap glyphs in WebGL2!)
    if (particles.activeTextCount > 0) {
      this.spriteBatch.setBlendMode('alpha');
      const glyphMap = this.internalAtlas.glyphMap;
      for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
        const ft = particles.floatingTexts[i];
        if (!ft.active) continue;
        const t = ft.age / ft.maxAge;
        const fade = t > 0.65 ? (1 - t) / 0.35 : 1;
        const pop = t < 0.14 ? 0.7 + (t / 0.14) * 0.45 : 1.0;
        const charSz = 0.44 * ft.scale * pop;
        const step = charSz * 0.62;
        const len = ft.text.length;
        const startX = ft.x - ((len - 1) * step) * 0.5;
        for (let c = 0; c < len; c++) {
          const ch = ft.text[c].toUpperCase();
          if (ch === ' ') continue;
          const gReg = glyphMap.get(ch);
          if (!gReg) continue;
          this.spriteBatch.drawRegion(
            gReg,
            startX + c * step,
            ft.y,
            charSz,
            charSz,
            0,
            ft.r,
            ft.g,
            ft.b,
            fade,
            0,
            1,
          );
        }
      }
    }

    drawCalls += this.spriteBatch.end();

    // ========================================================================
    // PASS 6A: Additive Half-Res Separable Gaussian Bloom (if enabled)
    // ========================================================================
    if (settings.bloomEnabled) {
      // Render dedicated emissive sprites (bullets, bombs, portals, crystals, additive sparks) into emissiveRt
      gl.bindFramebuffer(gl.FRAMEBUFFER, emissiveRt.fbo);
      gl.viewport(0, 0, emissiveRt.width, emissiveRt.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      this.spriteBatch.begin(
        this.viewProj,
        this.externalAtlasTex,
        this.externalAtlasInvW,
        this.externalAtlasInvH,
        this.internalFxTex,
        outlineRgb,
        'additive',
      );

      // Bullet emissive cores
      for (let i = 0; i < state.bullets.length; i++) {
        const b = state.bullets[i];
        const prev = prevSnapshot?.bullets.get(b.id);
        const bx = lerp(prev ? prev.x : b.prevPos.x, b.pos.x, alpha);
        const by = lerp(prev ? prev.y : b.prevPos.y, b.pos.y, alpha);
        if (!this.isVisible(bx, by, b.radius * 3, b.radius * 3)) continue;
        const spec = getBulletVisualSpec(b.kind);
        const d = b.radius * 2.3 * spec.haloScale;
        this.spriteBatch.drawRegion(glowReg, bx, by, d, d, 0, spec.halo.r, spec.halo.g, spec.halo.b, 0.78, 0, 1);
      }

      // Hero thruster & SpiritDash emissive
      this.spriteBatch.drawRegion(
        glowReg,
        tx,
        ty,
        player.isBoosting ? 2.2 : 1.2,
        player.isBoosting ? 2.2 : 1.2,
        0,
        player.isBoosting ? 0.38 : 1.0,
        player.isBoosting ? 0.92 : 0.72,
        player.isBoosting ? 1.0 : 0.32,
        0.65,
        0,
        1,
      );
      if (isSpiritDash) {
        this.spriteBatch.drawRegion(glowReg, px, py, 2.8, 2.8, 0, 0.361, 0.847, 0.945, 0.8, 0, 1);
      }

      // Active Bombs emissive
      for (let i = 0; i < state.activeBombs.length; i++) {
        const bomb = state.activeBombs[i];
        const fade = 1 - clamp(bomb.elapsed / Math.max(0.05, bomb.duration), 0, 1);
        this.spriteBatch.drawRegion(ringReg, bomb.pos.x, bomb.pos.y, bomb.radius * 2.1, bomb.radius * 2.1, 0, 0.65, 0.96, 1.0, fade * 0.9, 0, 1);
      }

      // Portals & active checkpoints emissive
      if (scene) {
        for (let i = 0; i < scene.portals.length; i++) {
          const portal = scene.portals[i];
          if (!this.isVisible(portal.pos.x, portal.pos.y, 3, 3)) continue;
          this.spriteBatch.drawRegion(glowReg, portal.pos.x, portal.pos.y, portal.radius * 3.0, portal.radius * 3.0, 0, 0.42, 0.88, 1.0, 0.55, 0, 1);
        }
      }

      // Active Race checkpoint rings & directional chevron emissive bloom
      if (activeRaceCourse) {
        const nextIdx = state.race.nextCheckpointIndex;
        const racePulse = 1.0 + Math.sin(this.animTime * 6.5) * 0.055;
        const activeCp = activeRaceCourse.checkpoints[nextIdx];
        const upcomingCp = activeRaceCourse.checkpoints[nextIdx + 1];
        if (activeCp) {
          const isBonus = Boolean(activeRaceBonusTorches && activeRaceBonusTorches.includes(activeCp.index));
          const aDiam = activeCp.radius * 2.0;
          const rMain = isBonus ? 1.0 : 0.42;
          const gMain = isBonus ? 0.76 : 0.96;
          const bMain = isBonus ? 0.24 : 1.0;
          if (this.isVisible(activeCp.pos.x, activeCp.pos.y, aDiam * 1.6, aDiam * 1.6)) {
            this.spriteBatch.drawRegion(ringReg, activeCp.pos.x, activeCp.pos.y, aDiam * 1.08 * racePulse, aDiam * 1.08 * racePulse, this.animTime * 1.15, rMain, gMain, bMain, 0.9, 0, 1);
            this.spriteBatch.drawRegion(glowReg, activeCp.pos.x, activeCp.pos.y, aDiam * 1.45, aDiam * 1.45, 0, rMain, gMain, bMain, 0.58, 0, 1);
          }
          const dx = activeCp.pos.x - px;
          const dy = activeCp.pos.y - py;
          const dist = Math.hypot(dx, dy);
          if (dist > activeCp.radius * 0.85) {
            const orbitR = 2.05 + Math.sin(this.animTime * 7.5) * 0.14;
            this.spriteBatch.drawRegion(glowReg, px + (dx / dist) * orbitR, py + (dy / dist) * orbitR, 1.45, 1.45, 0, 1.0, 0.88, 0.36, 0.65, 0, 1);
          }
        }
        if (upcomingCp && this.isVisible(upcomingCp.pos.x, upcomingCp.pos.y, upcomingCp.radius * 2.5, upcomingCp.radius * 2.5)) {
          this.spriteBatch.drawRegion(ringReg, upcomingCp.pos.x, upcomingCp.pos.y, upcomingCp.radius * 1.92, upcomingCp.radius * 1.92, this.animTime * 0.5, 0.48, 0.9, 1.0, 0.34, 0, 1);
        }
      }

      // Emissive particles
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = particles.particles[i];
        if (!p.active || !p.emissive) continue;
        if (!this.isVisible(p.x, p.y, p.size * 2, p.size * 2)) continue;
        const t = p.age / p.maxAge;
        const sz = lerp(p.size, p.endSize, t) * 1.35;
        this.spriteBatch.drawRegion(glowReg, p.x, p.y, sz, sz, 0, p.r, p.g, p.b, p.a * (1 - t) * 0.85, 0, 1);
      }
      drawCalls += this.spriteBatch.end();

      // Bright-pass extract: sceneRt + emissiveRt -> bloomRtA
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRtA.fbo);
      gl.viewport(0, 0, bloomRtA.width, bloomRtA.height);
      gl.useProgram(this.bloomExtractProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneRt.tex);
      gl.uniform1i(this.uBloomExtract.sceneTex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, emissiveRt.tex);
      gl.uniform1i(this.uBloomExtract.emissiveTex, 1);
      gl.uniform1f(this.uBloomExtract.threshold, biomeProfile.bloomThreshold);
      gl.bindVertexArray(this.fullscreenVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      drawCalls++;

      // Horizontal 9-tap separable Gaussian blur: bloomRtA -> bloomRtB
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRtB.fbo);
      gl.useProgram(this.blurProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, bloomRtA.tex);
      gl.uniform1i(this.uBlur.sourceTex, 0);
      gl.uniform2f(this.uBlur.direction, 1.35 / bloomRtA.width, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      drawCalls++;

      // Vertical 9-tap separable Gaussian blur: bloomRtB -> bloomRtA
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomRtA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, bloomRtB.tex);
      gl.uniform2f(this.uBlur.direction, 0, 1.35 / bloomRtA.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      drawCalls++;
    }

    // ========================================================================
    // PASS 6B: Real-Time 2D Analytical Radial Lighting (if enabled)
    // ========================================================================
    if (settings.radialLightingEnabled) {
      const ambRgb = hexToRgb(biomeProfile.ambientLight);
      const ambInt = clamp(biomeProfile.ambientIntensity, 0.22, 1.0);
      // Lift dark dungeon ambient floor gently so terraced stone walls stay readable while preserving cozy lantern mood
      const clearLift = ambInt < 0.7 ? 0.14 * (1.0 - ambInt) : 0.0;

      gl.bindFramebuffer(gl.FRAMEBUFFER, lightRt.fbo);
      gl.viewport(0, 0, lightRt.width, lightRt.height);
      gl.clearColor(
        clamp(ambRgb.r * ambInt + clearLift, 0, 1),
        clamp(ambRgb.g * ambInt + clearLift, 0, 1),
        clamp(ambRgb.b * ambInt + clearLift * 1.15, 0, 1),
        1.0,
      );
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      this.lightBatch.reset();

      // Darkness boost factor so caves/dungeons/primordial feel dramatically yet warmly lit by ship lantern
      const darkBoost = clamp(1.0 - ambInt, 0, 0.85);

      // Hero ship warm storybook lantern + thruster light
      const lanternR = 8.4 + darkBoost * 5.2;
      const lanternInt = 0.34 + darkBoost * 1.05;
      this.lightBatch.addLight(px, py, lanternR, 1.0, 0.93, 0.78, lanternInt, 1.85);
      if (isSpiritDash) {
        this.lightBatch.addLight(px, py, 5.2, 0.361, 0.847, 0.945, 0.75, 1.8);
      } else if (player.isBoosting) {
        this.lightBatch.addLight(tx, ty, 4.4, 0.45, 0.94, 1.0, 0.55, 2.0);
      }

      // Checkpoints, portals, crystal walls, and fallen boss shrines
      if (scene) {
        for (let i = 0; i < scene.checkpoints.length; i++) {
          const cp = scene.checkpoints[i];
          if (!this.isVisible(cp.pos.x, cp.pos.y, 6, 6)) continue;
          const active = !!state.discoveredCheckpoints[cp.id] || state.activeCheckpointId === cp.id;
          if (active) {
            this.lightBatch.addLight(cp.pos.x, cp.pos.y, 5.8, 1.0, 0.72, 0.36, 0.45 + darkBoost * 0.65, 2.0);
          } else {
            this.lightBatch.addLight(cp.pos.x, cp.pos.y, 4.4, 0.2, 0.82, 0.68, 0.32 + darkBoost * 0.5, 2.1);
          }
        }
        for (let i = 0; i < scene.portals.length; i++) {
          const portal = scene.portals[i];
          if (!this.isVisible(portal.pos.x, portal.pos.y, 6, 6)) continue;
          this.lightBatch.addLight(portal.pos.x, portal.pos.y, 5.4, 0.42, 0.88, 1.0, 0.45 + darkBoost * 0.65, 2.0);
        }
        if (scene.hasDeadBossShrine && scene.deadBossShrinePos) {
          const sp = scene.deadBossShrinePos;
          if (this.isVisible(sp.x, sp.y, 7, 7)) {
            this.lightBatch.addLight(sp.x, sp.y, 6.2, 0.68, 0.56, 1.0, 0.55 + darkBoost * 0.55, 2.0);
          }
        }
      }

      // Active Race checkpoint radial lighting
      if (activeRaceCourse) {
        const nextIdx = state.race.nextCheckpointIndex;
        const activeCp = activeRaceCourse.checkpoints[nextIdx];
        const upcomingCp = activeRaceCourse.checkpoints[nextIdx + 1];
        if (activeCp && this.isVisible(activeCp.pos.x, activeCp.pos.y, activeCp.radius * 3.5, activeCp.radius * 3.5)) {
          const isBonus = Boolean(activeRaceBonusTorches && activeRaceBonusTorches.includes(activeCp.index));
          this.lightBatch.addLight(
            activeCp.pos.x,
            activeCp.pos.y,
            activeCp.radius * 3.2,
            isBonus ? 1.0 : 0.42,
            isBonus ? 0.74 : 0.95,
            isBonus ? 0.26 : 1.0,
            0.62 + darkBoost * 0.55,
            1.85,
          );
        }
        if (upcomingCp && this.isVisible(upcomingCp.pos.x, upcomingCp.pos.y, upcomingCp.radius * 2.5, upcomingCp.radius * 2.5)) {
          this.lightBatch.addLight(
            upcomingCp.pos.x,
            upcomingCp.pos.y,
            upcomingCp.radius * 2.1,
            0.46,
            0.88,
            1.0,
            0.28 + darkBoost * 0.35,
            2.1,
          );
        }
      }

      // Glowing destructible crystals
      for (let i = 0; i < state.destructibles.length; i++) {
        const d = state.destructibles[i];
        if (d.destroyed || (d.kind !== 'crystal' && d.kind !== 'crystal_wall')) continue;
        if (!this.isVisible(d.pos.x, d.pos.y, 4, 4)) continue;
        this.lightBatch.addLight(
          d.pos.x,
          d.pos.y,
          3.4,
          d.kind === 'crystal_wall' ? 1.0 : 0.38,
          d.kind === 'crystal_wall' ? 0.38 : 0.9,
          d.kind === 'crystal_wall' ? 0.48 : 1.0,
          0.25 + darkBoost * 0.48,
          2.2,
        );
      }

      // Major pickups & crystalized NPCs
      for (let i = 0; i < state.pickups.length; i++) {
        const pk = state.pickups[i];
        if (!this.isVisible(pk.pos.x, pk.pos.y, 3.5, 3.5)) continue;
        const g = hexToRgb(resolvePickupSpriteKey(pk.kind).glowHex);
        this.lightBatch.addLight(pk.pos.x, pk.pos.y, 2.8, g.r, g.g, g.b, 0.22 + darkBoost * 0.38, 2.2);
      }

      // Active Boss core glow
      if (state.activeBoss && !state.activeBoss.defeated) {
        const boss = state.activeBoss;
        const bx = lerp(prevSnapshot?.boss ? prevSnapshot.boss.x : boss.prevPos.x, boss.pos.x, alpha);
        const by = lerp(prevSnapshot?.boss ? prevSnapshot.boss.y : boss.prevPos.y, boss.pos.y, alpha);
        this.lightBatch.addLight(
          bx,
          by,
          boss.radius * 3.8,
          boss.form === 2 ? 0.85 : 1.0,
          boss.form === 2 ? 0.26 : 0.52,
          boss.form === 2 ? 0.96 : 0.24,
          0.45 + darkBoost * 0.55,
          2.0,
        );
      }

      // Active Bombs massive flash illumination
      for (let i = 0; i < state.activeBombs.length; i++) {
        const bomb = state.activeBombs[i];
        const fade = 1 - clamp(bomb.elapsed / Math.max(0.05, bomb.duration), 0, 1);
        this.lightBatch.addLight(bomb.pos.x, bomb.pos.y, bomb.radius * 1.45, 0.72, 0.96, 1.0, fade * 1.4, 1.6);
      }

      // Active bullets (budgeted up to 96 visible bullets for dynamic cavern lighting)
      let bulletLights = 0;
      for (let i = 0; i < state.bullets.length && bulletLights < 96; i++) {
        const b = state.bullets[i];
        const prev = prevSnapshot?.bullets.get(b.id);
        const bx = lerp(prev ? prev.x : b.prevPos.x, b.pos.x, alpha);
        const by = lerp(prev ? prev.y : b.prevPos.y, b.pos.y, alpha);
        if (!this.isVisible(bx, by, 3, 3)) continue;
        const spec = getBulletVisualSpec(b.kind);
        this.lightBatch.addLight(
          bx,
          by,
          Math.max(1.5, b.radius * 5.2),
          spec.halo.r,
          spec.halo.g,
          spec.halo.b,
          (0.16 + darkBoost * 0.34),
          2.3,
        );
        bulletLights++;
      }

      // Bright explosion particles (budgeted up to 48)
      let particleLights = 0;
      for (let i = 0; i < MAX_PARTICLES && particleLights < 48; i++) {
        const p = particles.particles[i];
        if (!p.active || !p.emissive || p.size < 0.32) continue;
        if (!this.isVisible(p.x, p.y, 4, 4)) continue;
        const fade = 1 - p.age / p.maxAge;
        this.lightBatch.addLight(p.x, p.y, Math.max(2.0, p.size * 2.8), p.r, p.g, p.b, fade * (0.25 + darkBoost * 0.4), 2.2);
        particleLights++;
      }

      gl.useProgram(this.lightProg);
      gl.uniformMatrix4fv(this.uLight.viewProj, false, this.viewProj);
      drawCalls += this.lightBatch.flush();
    }

    // ========================================================================
    // PASS 6C: Final Biome Post-FX Composite -> Screen
    // ========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, sceneRt.width, sceneRt.height);
    gl.disable(gl.BLEND);

    const slowMoFactor =
      state.player.slowMoTimer > 0
        ? clamp(state.player.slowMoTimer / 0.35, 0, 1)
        : state.slowMoTimeScale < 0.95
          ? clamp((1.0 - state.slowMoTimeScale) * 1.4, 0, 1)
          : 0;

    const tintRgb = hexToRgb(biomeProfile.tint);
    const effectiveBloom = clamp(
      biomeProfile.bloomIntensity * 0.65 +
        slowMoFactor * CAMERA_JUICE_CONSTANTS.slowMotionBloom * 0.45,
      0.0,
      1.35,
    );
    // Normalize retail Unity [-100, +100] color grading offsets (0 = neutral) to shader multipliers (1.0 = neutral)
    const effectiveSaturation = clamp(
      1.0 + (biomeProfile.saturation + slowMoFactor * CAMERA_JUICE_CONSTANTS.slowMotionSaturation) / 100,
      0.2,
      2.0,
    );
    const effectiveContrast = clamp(1.0 + biomeProfile.contrast / 100, 0.5, 2.0);

    gl.useProgram(this.compositeProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneRt.tex);
    gl.uniform1i(this.uComposite.sceneTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomRtA.tex);
    gl.uniform1i(this.uComposite.bloomTex, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, lightRt.tex);
    gl.uniform1i(this.uComposite.lightTex, 2);

    gl.uniform3f(this.uComposite.tint, tintRgb.r, tintRgb.g, tintRgb.b);
    gl.uniform1f(this.uComposite.saturation, effectiveSaturation);
    gl.uniform1f(this.uComposite.contrast, effectiveContrast);
    gl.uniform1f(this.uComposite.vignette, biomeProfile.vignette);
    gl.uniform1f(this.uComposite.fogDensity, biomeProfile.fogDensity);
    gl.uniform1f(this.uComposite.bloomIntensity, effectiveBloom);
    gl.uniform1f(this.uComposite.bloomEnabled, settings.bloomEnabled ? 1.0 : 0.0);
    gl.uniform1f(this.uComposite.radialLightingEnabled, settings.radialLightingEnabled ? 1.0 : 0.0);
    gl.uniform1f(this.uComposite.lensDistortion, settings.lensDistortion ? 0.055 : 0.0);
    gl.uniform1f(this.uComposite.slowMoFactor, slowMoFactor);
    gl.uniform3f(this.uComposite.flashColor, particles.flashR, particles.flashG, particles.flashB);
    gl.uniform1f(this.uComposite.flashAlpha, settings.screenFlash ? particles.flashAlpha : 0.0);
    gl.uniform1i(this.uComposite.colorBlindMode, colorBlindModeToInt(settings.colorBlindMode));
    gl.uniform3f(this.uComposite.outlineColor, outlineRgb.r, outlineRgb.g, outlineRgb.b);

    gl.bindVertexArray(this.fullscreenVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    drawCalls++;

    this.lastDrawCalls = drawCalls;
  }

  private emitContinuousParticles(
    state: Readonly<SimState>,
    px: number,
    py: number,
    pAngle: number,
    foamHex: string,
    biomeProfile: BiomePostFxProfile,
    particles: ParticlesAndDecals,
    dt: number,
  ): void {
    if (dt <= 0) return;
    const player = state.player;
    const speedSq = player.vel.x * player.vel.x + player.vel.y * player.vel.y;

    // Thruster trail particles
    if (player.isBoosting || speedSq > 4.0) {
      this.thrusterEmitAccum += dt;
      const interval = player.isBoosting ? 0.018 : 0.045;
      if (this.thrusterEmitAccum >= interval) {
        this.thrusterEmitAccum = 0;
        const bx = px - Math.cos(pAngle) * 0.55;
        const by = py - Math.sin(pAngle) * 0.55;
        particles.emitThruster(bx, by, pAngle, player.isBoosting);
      }
    }

    // SpiritDash #5cd8f1 cyan afterimage trail
    if (player.dashTimer > 0 && player.modulesEquipped.SpiritDash) {
      this.spiritEmitAccum += dt;
      if (this.spiritEmitAccum >= 0.025) {
        this.spiritEmitAccum = 0;
        particles.emitSpiritTrail(px, py, pAngle);
      }
    }

    // Water wake ripples when hovering over water
    if (player.isHoveringWater && speedSq > 1.2) {
      this.wakeEmitAccum += dt;
      if (this.wakeEmitAccum >= 0.055) {
        this.wakeEmitAccum = 0;
        const foam = hexToRgb(foamHex);
        particles.emitWaterWake(px, py, foam.r, foam.g, foam.b);
      }
    }

    // Gentle storybook ambient floating fireflies / dust motes
    this.ambientEmitAccum += dt;
    if (this.ambientEmitAccum >= 0.24) {
      this.ambientEmitAccum = 0;
      const dark = biomeProfile.ambientIntensity < 0.72;
      particles.emitAmbientMote(
        this.cameraView.camX,
        this.cameraView.camY,
        this.cameraView.halfW,
        this.cameraView.halfH,
        dark ? 0.65 : 1.0,
        dark ? 0.92 : 0.96,
        dark ? 1.0 : 0.72,
        dark,
      );
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    this.spriteBatch.dispose();
    this.waterBatch.dispose();
    this.cliffBatch.dispose();
    this.lightBatch.dispose();
    this.destroyRenderTarget(this.sceneRt);
    this.destroyRenderTarget(this.emissiveRt);
    this.destroyRenderTarget(this.bloomRtA);
    this.destroyRenderTarget(this.bloomRtB);
    this.destroyRenderTarget(this.lightRt);
    gl.deleteVertexArray(this.fullscreenVao);
    gl.deleteTexture(this.internalFxTex);
    if (this.externalAtlasTex) gl.deleteTexture(this.externalAtlasTex);
    gl.deleteProgram(this.terrainProg);
    gl.deleteProgram(this.waterProg);
    gl.deleteProgram(this.cliffProg);
    gl.deleteProgram(this.spriteProg);
    gl.deleteProgram(this.lightProg);
    gl.deleteProgram(this.bloomExtractProg);
    gl.deleteProgram(this.blurProg);
    gl.deleteProgram(this.compositeProg);
  }
}

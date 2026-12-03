/**
 * High-DPI Canvas2D Fallback Gouache Diorama Renderer
 *
 * Activated ONLY when WebGL2 context creation fails or suffers unrecoverable context loss.
 * Mirrors the exact orthographic camera projection, decoupled interpolation,
 * 4-band terraced cliffs, 5-color water, #270804 ink outlines, 3-layer glowing bullets,
 * 7-frame ship lean / 5-frame dash squash, and pooled particles — with zero per-frame
 * radial-gradient or buffer allocations!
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
  type Vec2,
  type WorldSceneDef,
} from '../contracts';
import {
  DEFAULT_FALLBACK_BIOME_PROFILE,
  hexToRgb,
  isDungeonLikeBiome,
} from './shaders';
import {
  clamp,
  createInternalFxAtlas,
  getBulletVisualSpec,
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
  type ActiveCameraView,
  type InternalFxAtlas,
  type NormalizedAtlasRegion,
  type RenderAtlasSource,
  type RenderSceneContext,
} from './SpriteBatch';
import {
  MAX_DECALS,
  MAX_FLOATING_TEXTS,
  MAX_PARTICLES,
  ParticlesAndDecals,
} from './ParticlesAndDecals';

const BARREL_ROLL_WIDTH_SCALE = [1.0, 0.604, 0.418, 0.385, 0.604] as const;

/** Pre-bake a smooth edge vignette texture ONCE at init via pixel math (no gradient calls). */
function createPrebakedVignetteCanvas(size = 256): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    const ny = (y + 0.5 - half) / half;
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5 - half) / half;
      const r = Math.sqrt(nx * nx + ny * ny);
      const t = clamp((r - 0.52) / 0.85, 0, 1);
      const alpha = t * t * 0.92;
      const idx = (y * size + x) * 4;
      d[idx] = 24;
      d[idx + 1] = 8;
      d[idx + 2] = 6;
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Pre-bake a dark cave/dungeon radial lantern mask ONCE at init via pixel math. */
function createPrebakedLanternMask(size = 256): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    const ny = (y + 0.5 - half) / half;
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5 - half) / half;
      const r = Math.sqrt(nx * nx + ny * ny);
      const darkness = clamp((r - 0.24) / 0.72, 0, 1);
      const smooth = darkness * darkness * (3 - 2 * darkness);
      const idx = (y * size + x) * 4;
      d[idx] = 16;
      d[idx + 1] = 10;
      d[idx + 2] = 28;
      d[idx + 3] = Math.round(smooth * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export class Canvas2DFallbackRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly internalAtlas: InternalFxAtlas | null;
  private readonly vignetteCanvas: HTMLCanvasElement | null;
  private readonly lanternMaskCanvas: HTMLCanvasElement | null;

  private externalCanvas: HTMLCanvasElement | OffscreenCanvas | ImageBitmap | null = null;
  private externalRegions: Map<string, NormalizedAtlasRegion> | null = null;
  private externalAtlasVersion = -1;
  public localPackLoaded = false;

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
  public lastDrawCalls = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
    this.canvas = canvas;
    this.ctx = ctx;
    this.internalAtlas = createInternalFxAtlas();
    this.vignetteCanvas = createPrebakedVignetteCanvas(256);
    this.lanternMaskCanvas = createPrebakedLanternMask(256);
    this.resize();
  }

  public setAtlas(atlas: RenderAtlasSource | null): void {
    if (!atlas || !atlas.atlasCanvas) {
      this.externalCanvas = null;
      this.externalRegions = null;
      this.localPackLoaded = false;
      this.externalAtlasVersion = -1;
      return;
    }
    if (atlas.version === this.externalAtlasVersion && this.externalCanvas) {
      this.localPackLoaded = atlas.isCustomPack;
      return;
    }
    this.externalAtlasVersion = atlas.version;
    this.externalCanvas = atlas.atlasCanvas;
    this.externalRegions = normalizeAtlasRegions(atlas);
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
  }

  public screenToWorld(clientX: number, clientY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    return screenPointToWorld(clientX, clientY, rect, this.cameraView);
  }

  public worldToScreen(worldX: number, worldY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    return worldPointToScreen(worldX, worldY, rect, this.cameraView);
  }

  private drawRegionCentered(
    source: HTMLCanvasElement | OffscreenCanvas | ImageBitmap,
    reg: NormalizedAtlasRegion,
    wx: number,
    wy: number,
    w: number,
    h: number,
    rotationRad: number,
    alpha = 1,
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(wx, -wy);
    if (rotationRad !== 0) {
      // Y-down canvas rotation is opposite sign of Y-up math angle
      ctx.rotate(-rotationRad);
    }
    ctx.drawImage(source, reg.x, reg.y, reg.w, reg.h, -w * 0.5, -h * 0.5, w, h);
    ctx.restore();
  }

  private drawSpriteOrFallback(
    extKey: string,
    fbKey: string,
    wx: number,
    wy: number,
    w: number,
    h: number,
    rotationRad: number,
    alpha = 1,
  ): void {
    const ext = this.externalRegions?.get(extKey);
    if (ext && this.externalCanvas) {
      this.drawRegionCentered(this.externalCanvas, ext, wx, wy, w, h, rotationRad, alpha);
      return;
    }
    const fb = this.internalAtlas?.regions.get(fbKey);
    if (fb && this.internalAtlas) {
      this.drawRegionCentered(this.internalAtlas.canvas, fb, wx, wy, w, h, rotationRad, alpha);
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
    const clampedDt = dt > 0.05 ? 0.05 : dt > 0 ? dt : 0;
    this.animTime += clampedDt;

    const dpr = clamp(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1, 2);
    const targetW = Math.max(2, Math.round((this.canvas.clientWidth || this.cameraView.viewportWidth) * dpr));
    const targetH = Math.max(2, Math.round((this.canvas.clientHeight || this.cameraView.viewportHeight) * dpr));
    if (targetW !== this.canvas.width || targetH !== this.canvas.height) {
      this.resize();
    }

    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    const biomeProfile: BiomePostFxProfile = sceneCtx?.biomeProfile ?? DEFAULT_FALLBACK_BIOME_PROFILE;
    const scene: WorldSceneDef | null = sceneCtx?.scene ?? null;
    const waterSpec = WATER_REFLECTION_COLORS[biomeProfile.waterType] ?? WATER_REFLECTION_COLORS.Normal;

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

    const aspect = width / Math.max(1, height);
    const halfH = orthoSize;
    const halfW = orthoSize * aspect;
    const pxPerUnit = height / (orthoSize * 2);

    this.cameraView.camX = camX;
    this.cameraView.camY = camY;
    this.cameraView.orthoSize = orthoSize;
    this.cameraView.halfW = halfW;
    this.cameraView.halfH = halfH;
    this.cameraView.shakeAngle = shakeAngle;

    const prevPx = prevSnapshot ? prevSnapshot.playerX : state.player.prevPos.x;
    const prevPy = prevSnapshot ? prevSnapshot.playerY : state.player.prevPos.y;
    const prevPAngle = prevSnapshot ? prevSnapshot.playerAngle : state.player.prevAngle;
    const px = lerp(prevPx, state.player.pos.x, alpha);
    const py = lerp(prevPy, state.player.pos.y, alpha);
    const pAngle = lerpAngle(prevPAngle, state.player.angle, alpha);

    // Emit continuous trail / wake particles
    this.emitContinuousParticles(state, px, py, pAngle, waterSpec.foamColor, particles, clampedDt);

    let drawOps = 0;

    // Smooth anti-aliased scaling (never blocky pixel art!)
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Apply optional high-contrast / colorblind CSS filter on canvas
    if (settings.colorBlindMode === 'high_contrast') {
      ctx.filter = 'contrast(1.24) saturate(1.28)';
    } else if (settings.colorBlindMode === 'protanopia' || settings.colorBlindMode === 'deuteranopia') {
      ctx.filter = 'hue-rotate(14deg) contrast(1.12) saturate(1.18)';
    } else if (settings.colorBlindMode === 'tritanopia') {
      ctx.filter = 'hue-rotate(-18deg) contrast(1.12) saturate(1.18)';
    } else {
      ctx.filter = 'none';
    }

    // Pass 0: Gouache ground base fill
    ctx.save();
    ctx.fillStyle = biomeProfile.groundPalette[1];
    ctx.fillRect(0, 0, width, height);
    drawOps++;

    // Transform into world camera space (Y-up via -y on drawing coords)
    ctx.translate(width * 0.5, height * 0.5);
    if (shakeAngle !== 0) ctx.rotate(shakeAngle);
    ctx.scale(pxPerUnit, pxPerUnit);
    ctx.translate(-camX, camY);

    // Subtle organic gouache meadow blotches aligned to macro cells
    const cell = scene ? scene.cellSize * 2 : 4.0;
    const minTileX = Math.floor((camX - halfW - cell) / cell);
    const maxTileX = Math.ceil((camX + halfW + cell) / cell);
    const minTileY = Math.floor((camY - halfH - cell) / cell);
    const maxTileY = Math.ceil((camY + halfH + cell) / cell);
    ctx.globalAlpha = 0.28;
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        const h = Math.sin(tx * 12.9898 + ty * 78.233) * 43758.5453;
        const f = h - Math.floor(h);
        if (f < 0.42) continue;
        ctx.fillStyle = f > 0.72 ? biomeProfile.groundPalette[0] : biomeProfile.groundPalette[3];
        ctx.beginPath();
        ctx.ellipse(tx * cell + cell * 0.5, -(ty * cell + cell * 0.5), cell * 0.58, cell * 0.42, f * 3.14, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    drawOps++;

    // Ground decals
    for (let i = 0; i < MAX_DECALS; i++) {
      const d = particles.decals[i];
      if (!d.active) continue;
      const fade = d.age / d.maxAge > 0.7 ? (1 - d.age / d.maxAge) / 0.3 : 1;
      ctx.fillStyle = `rgba(${Math.round(d.r * 255)}, ${Math.round(d.g * 255)}, ${Math.round(d.b * 255)}, ${(d.a * fade).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(d.x, -d.y, d.size * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const outlineColor = biomeProfile.outlineColor || INK_OUTLINE_HEX;
    const dungeonLike = isDungeonLikeBiome(biomeProfile.biome);
    const tileShadowColor = dungeonLike
      ? CAMERA_JUICE_CONSTANTS.tileDungeonShadowColor
      : CAMERA_JUICE_CONSTANTS.tileShadowColor;
    const tileShadowAlpha = dungeonLike
      ? CAMERA_JUICE_CONSTANTS.tileDungeonShadowAlpha
      : CAMERA_JUICE_CONSTANTS.tileShadowAlpha;

    // Pass 1: Animated 5-color translucent water
    if (scene) {
      for (let i = 0; i < scene.obstacles.length; i++) {
        const obs = scene.obstacles[i];
        if (obs.tileKind !== 'Water' && obs.tileKind !== 'WaterDeep') continue;
        const b = obs.bounds;
        if (b.x + b.w < camX - halfW - 1 || b.x > camX + halfW + 1 || b.y + b.h < camY - halfH - 1 || b.y > camY + halfH + 1) continue;
        const topY = -(b.y + b.h);
        const rad = Math.min(0.55, Math.min(b.w, b.h) * 0.35);

        ctx.fillStyle = obs.tileKind === 'WaterDeep' ? waterSpec.deepColor : waterSpec.baseColor;
        ctx.beginPath();
        ctx.roundRect(b.x, topY, b.w, b.h, rad);
        ctx.fill();

        // Translucent caustic shimmer ripple stripes
        ctx.save();
        ctx.globalAlpha = waterSpec.reflectionAlpha * 0.55;
        ctx.strokeStyle = waterSpec.reflectionColor;
        ctx.lineWidth = 0.24;
        const waveShift = Math.sin(this.animTime * 2.2) * 0.25;
        ctx.beginPath();
        ctx.roundRect(b.x + 0.35 + waveShift * 0.3, topY + 0.35, Math.max(0.2, b.w - 0.7), Math.max(0.2, b.h - 0.7), Math.max(0.1, rad * 0.7));
        ctx.stroke();
        ctx.restore();

        // Shoreline foam contour + espresso bank rim
        ctx.strokeStyle = waterSpec.foamColor;
        ctx.lineWidth = 0.16;
        ctx.beginPath();
        ctx.roundRect(b.x + 0.12, topY + 0.12, Math.max(0.1, b.w - 0.24), Math.max(0.1, b.h - 0.24), Math.max(0.1, rad - 0.08));
        ctx.stroke();

        ctx.strokeStyle = outlineColor;
        ctx.lineWidth = 0.09;
        ctx.beginPath();
        ctx.roundRect(b.x, topY, b.w, b.h, rad);
        ctx.stroke();
        drawOps++;
      }

      // Build alive destructible set so destroyed CrystalWalls / destructibles vanish cleanly
      const aliveDestructibleIds = new Set<string>();
      for (let i = 0; i < state.destructibles.length; i++) {
        const d = state.destructibles[i];
        if (!d.destroyed && d.hp > 0) {
          aliveDestructibleIds.add(d.id);
        }
      }

      // Pass 2: Holes, Bridges, Springboards, Soft Angled Tile Shadows & 4-Band Terraced Cliffs
      for (let i = 0; i < scene.obstacles.length; i++) {
        const obs = scene.obstacles[i];
        if (obs.tileKind === 'BossDoor' && state.openedDoors[obs.id]) continue;
        if ((obs.destructible || obs.tileKind === 'CrystalWall') && !aliveDestructibleIds.has(obs.id)) continue;
        const b = obs.bounds;
        if (b.x + b.w < camX - halfW - 1.5 || b.x > camX + halfW + 1.5 || b.y + b.h < camY - halfH - 1.5 || b.y > camY + halfH + 1.5) continue;
        const topY = -(b.y + b.h);

        if (obs.tileKind === 'Hole') {
          ctx.fillStyle = '#120714';
          ctx.strokeStyle = outlineColor;
          ctx.lineWidth = 0.12;
          ctx.beginPath();
          ctx.roundRect(b.x, topY, b.w, b.h, 0.35);
          ctx.fill();
          ctx.stroke();
        } else if (obs.tileKind === 'Bridge') {
          ctx.fillStyle = '#b98852';
          ctx.strokeStyle = outlineColor;
          ctx.lineWidth = 0.1;
          ctx.beginPath();
          ctx.roundRect(b.x, topY, b.w, b.h, 0.18);
          ctx.fill();
          ctx.stroke();
        } else if (
          obs.tileKind === 'Cliff1' ||
          obs.tileKind === 'Cliff2' ||
          obs.tileKind === 'Cliff3' ||
          obs.tileKind === 'Cliff4' ||
          obs.tileKind === 'Wall' ||
          obs.tileKind === 'WallLow' ||
          obs.tileKind === 'CrystalWall' ||
          (obs.tileKind === 'BossDoor' && !state.openedDoors[obs.id])
        ) {
          const elev = obs.cliffElevation ?? (obs.tileKind === 'WallLow' ? 1 : 2);
          const rad = Math.min(0.5, Math.min(b.w, b.h) * 0.38);

          // Soft angled tile shadow
          ctx.save();
          ctx.globalAlpha = tileShadowAlpha;
          ctx.fillStyle = tileShadowColor;
          ctx.beginPath();
          ctx.roundRect(b.x + 0.24 * elev * 0.6, topY + 0.3 * elev * 0.6, b.w, b.h, rad);
          ctx.fill();
          ctx.restore();

          // Band 3 (deep #270804 grounded base skirt)
          ctx.fillStyle = biomeProfile.cliffBands[3];
          ctx.beginPath();
          ctx.roundRect(b.x, topY, b.w, b.h, rad);
          ctx.fill();

          // Band 2 (shaded rock slope)
          const inset2 = Math.min(0.14, Math.min(b.w, b.h) * 0.15);
          ctx.fillStyle = obs.tileKind === 'CrystalWall' ? '#38c7dc' : obs.tileKind === 'BossDoor' ? '#583f54' : biomeProfile.cliffBands[2];
          ctx.beginPath();
          ctx.roundRect(b.x + inset2, topY + inset2 * 0.5, Math.max(0.1, b.w - inset2 * 2), Math.max(0.1, b.h - inset2 * 2.1), Math.max(0.08, rad * 0.85));
          ctx.fill();

          // Band 1 (warm mid plateau)
          const skirt = Math.min(0.45, b.h * 0.34);
          const inset1 = Math.min(0.22, b.w * 0.18);
          ctx.fillStyle = obs.tileKind === 'CrystalWall' ? '#9cf8ff' : obs.tileKind === 'BossDoor' ? '#d9a441' : biomeProfile.cliffBands[1];
          ctx.beginPath();
          ctx.roundRect(b.x + inset1, topY + inset1 * 0.6, Math.max(0.1, b.w - inset1 * 2), Math.max(0.1, b.h - skirt - inset1), Math.max(0.06, rad * 0.7));
          ctx.fill();

          // Band 0 (sunlit upper rim)
          ctx.strokeStyle = biomeProfile.cliffBands[0];
          ctx.lineWidth = 0.12;
          ctx.beginPath();
          ctx.roundRect(b.x + inset1 + 0.06, topY + inset1 * 0.6 + 0.06, Math.max(0.1, b.w - inset1 * 2 - 0.12), Math.max(0.1, b.h - skirt - inset1 - 0.12), Math.max(0.05, rad * 0.6));
          ctx.stroke();

          // Crisp #270804 espresso ink outline
          ctx.strokeStyle = outlineColor;
          ctx.lineWidth = 0.12;
          ctx.beginPath();
          ctx.roundRect(b.x, topY, b.w, b.h, rad);
          ctx.stroke();
          drawOps++;
        }
      }

      // Springboards, Portals, Checkpoints, BossDead4 Shrine
      for (let i = 0; i < scene.springboards.length; i++) {
        const sb = scene.springboards[i];
        ctx.fillStyle = '#25c4b8';
        ctx.strokeStyle = outlineColor;
        ctx.lineWidth = 0.11;
        ctx.beginPath();
        ctx.arc(sb.pos.x, -sb.pos.y, 0.78, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      for (let i = 0; i < scene.portals.length; i++) {
        const portal = scene.portals[i];
        const r = Math.max(1.1, portal.radius);
        this.drawSpriteOrFallback('prop_portal', '_fb_portal', portal.pos.x, portal.pos.y, r * 2.1, r * 2.1, this.animTime * 1.1);
      }
      for (let i = 0; i < scene.checkpoints.length; i++) {
        const cp = scene.checkpoints[i];
        const active = !!state.discoveredCheckpoints[cp.id] || state.activeCheckpointId === cp.id;
        this.drawSpriteOrFallback(
          active ? 'prop_checkpoint_on' : 'prop_checkpoint_off',
          active ? '_fb_checkpoint_on' : '_fb_checkpoint_off',
          cp.pos.x,
          cp.pos.y,
          1.35,
          1.85,
          0,
        );
      }
      if (scene.hasDeadBossShrine && scene.deadBossShrinePos) {
        this.drawSpriteOrFallback('boss_dead_shrine', '_fb_shrine', scene.deadBossShrinePos.x, scene.deadBossShrinePos.y, 2.8, 2.6, 0);
      }
    }

    // Active Race Checkpoint Rings (Canvas2D fallback — zero per-frame gradients!)
    const activeRaceCourse =
      state.race.active &&
      sceneCtx?.activeRaceCourse &&
      sceneCtx.activeRaceCourse.sceneId === state.sceneId
        ? sceneCtx.activeRaceCourse
        : null;
    const activeRaceBonusTorches = sceneCtx?.activeRaceBonusTorchIndices;
    if (activeRaceCourse) {
      const nextIdx = state.race.nextCheckpointIndex;
      const racePulse = 1.0 + Math.sin(this.animTime * 6.5) * 0.055;
      for (let i = 0; i < activeRaceCourse.checkpoints.length; i++) {
        const cp = activeRaceCourse.checkpoints[i];
        const isCleared = cp.index < nextIdx;
        const isActive = cp.index === nextIdx;
        const isUpcoming = cp.index === nextIdx + 1;
        const isBonus = Boolean(activeRaceBonusTorches && activeRaceBonusTorches.includes(cp.index));

        if (isCleared) {
          ctx.save();
          ctx.strokeStyle = 'rgba(104, 214, 198, 0.24)';
          ctx.lineWidth = 0.14;
          ctx.beginPath();
          ctx.arc(cp.pos.x, -cp.pos.y, cp.radius * 0.88, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          continue;
        }

        if (isUpcoming) {
          ctx.save();
          ctx.strokeStyle = isBonus ? 'rgba(255, 206, 86, 0.52)' : 'rgba(116, 232, 255, 0.48)';
          ctx.lineWidth = 0.18;
          ctx.beginPath();
          ctx.arc(cp.pos.x, -cp.pos.y, cp.radius * 0.96, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 0.45;
          const previewGateW = cp.radius * 1.25;
          this.drawSpriteOrFallback('prop_race_gate', '_fx_ring', cp.pos.x, cp.pos.y, previewGateW, previewGateW / 1.235, 0);
          ctx.restore();
          continue;
        }

        if (isActive) {
          ctx.save();
          // Ink contrast outer halo ring + vibrant cyan/amber double ring
          ctx.strokeStyle = outlineColor;
          ctx.lineWidth = 0.34;
          ctx.beginPath();
          ctx.arc(cp.pos.x, -cp.pos.y, cp.radius * racePulse, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = isBonus ? '#ffbe3d' : '#58f2ff';
          ctx.lineWidth = 0.22;
          ctx.beginPath();
          ctx.arc(cp.pos.x, -cp.pos.y, cp.radius * racePulse, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#ffe678';
          ctx.lineWidth = 0.14;
          ctx.beginPath();
          ctx.arc(cp.pos.x, -cp.pos.y, cp.radius * 0.76 / racePulse, 0, Math.PI * 2);
          ctx.stroke();

          const gateW = cp.radius * 1.48 * racePulse;
          this.drawSpriteOrFallback('prop_race_gate', '_fx_ring', cp.pos.x, cp.pos.y, gateW, gateW / 1.235, 0);
          if (isBonus) {
            const torchOffset = cp.radius * 0.92;
            this.drawSpriteOrFallback('prop_race_torch', '_fx_glow', cp.pos.x - torchOffset, cp.pos.y + 0.15, 0.96, 1.36, 0);
            this.drawSpriteOrFallback('prop_race_torch', '_fx_glow', cp.pos.x + torchOffset, cp.pos.y + 0.15, 0.96, 1.36, 0);
          }
          ctx.restore();
        }
      }
    }

    // Pass 3: Soft angled shadows (using pre-baked radial shadow sprite)
    const shadowReg = this.internalAtlas?.regions.get('_fx_shadow');
    const glowReg = this.internalAtlas?.regions.get('_fx_glow');
    if (shadowReg && this.internalAtlas) {
      // Hero ship shadow
      this.drawRegionCentered(
        this.internalAtlas.canvas,
        shadowReg,
        px + CAMERA_JUICE_CONSTANTS.shipShadowOffset.x,
        py + CAMERA_JUICE_CONSTANTS.shipShadowOffset.y,
        1.35,
        1.15,
        0,
        0.196,
      );
      // Bullet shadows
      for (let i = 0; i < state.bullets.length; i++) {
        const b = state.bullets[i];
        const prev = prevSnapshot?.bullets.get(b.id);
        const bx = lerp(prev ? prev.x : b.prevPos.x, b.pos.x, alpha);
        const by = lerp(prev ? prev.y : b.prevPos.y, b.pos.y, alpha);
        ctx.fillStyle = CAMERA_JUICE_CONSTANTS.bulletShadowColor;
        ctx.globalAlpha = CAMERA_JUICE_CONSTANTS.bulletShadowAlpha * 0.45;
        ctx.beginPath();
        ctx.arc(bx + CAMERA_JUICE_CONSTANTS.bulletShadowOffset.x, -(by + CAMERA_JUICE_CONSTANTS.bulletShadowOffset.y), b.radius * 0.95, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Pass 4: Destructibles, Pickups, NPCs, Enemies, Boss, Allies, Hero Ship
    for (let i = 0; i < state.destructibles.length; i++) {
      const d = state.destructibles[i];
      if (d.destroyed) continue;
      const spec = resolveDestructibleSpriteKey(d);
      this.drawSpriteOrFallback(spec.ext, spec.fb, d.pos.x, d.pos.y, d.radius * 2.2, d.radius * 2.2, 0);
    }

    for (let i = 0; i < state.pickups.length; i++) {
      const pk = state.pickups[i];
      const spec = resolvePickupSpriteKey(pk.kind);
      const bob = Math.sin(this.animTime * 4 + i) * 0.1;
      this.drawSpriteOrFallback(spec.ext, spec.fb, pk.pos.x, pk.pos.y + bob, 0.85, 0.85, 0);
    }

    for (let i = 0; i < state.npcs.length; i++) {
      const npc = state.npcs[i];
      const keys = resolveNpcSpriteKey(npc);
      this.drawSpriteOrFallback(keys.ext, keys.fb, npc.pos.x, npc.pos.y, 1.25, 1.35, 0);
    }

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      const prev = prevSnapshot?.enemies.get(e.id);
      const ex = lerp(prev ? prev.x : e.prevPos.x, e.pos.x, alpha);
      const ey = lerp(prev ? prev.y : e.prevPos.y, e.pos.y, alpha);
      const eAngle = lerpAngle(prev ? prev.angle : e.angle, e.angle, alpha);
      if (e.hidden) {
        this.drawSpriteOrFallback('prop_bush_0', '_fb_bush', ex, ey, e.radius * 2.3, e.radius * 2.3, 0);
        continue;
      }
      const extReg = resolveEnemyRegion(this.externalRegions, e);
      const sz = e.radius * 2.35;
      if (extReg && this.externalCanvas) {
        this.drawRegionCentered(this.externalCanvas, extReg, ex, ey, sz * extReg.aspect, sz, eAngle - Math.PI * 0.5);
      } else {
        this.drawSpriteOrFallback('', resolveEnemyFallbackKey(e), ex, ey, sz, sz, eAngle - Math.PI * 0.5);
      }
      if (!e.invincibleBlocker && e.hp < e.maxHp && e.maxHp > 0) {
        const ratio = clamp(e.hp / e.maxHp, 0, 1);
        const bw = Math.max(0.85, e.radius * 1.6);
        const byTop = -(ey + e.radius * 1.35 + 0.24);
        ctx.fillStyle = outlineColor;
        ctx.fillRect(ex - bw * 0.5 - 0.04, byTop - 0.04, bw + 0.08, 0.2);
        ctx.fillStyle = '#ff5244';
        ctx.fillRect(ex - bw * 0.5, byTop, bw * ratio, 0.12);
      }
      drawOps++;
    }

    if (state.activeBoss && !state.activeBoss.defeated) {
      const boss = state.activeBoss;
      const bx = lerp(prevSnapshot?.boss ? prevSnapshot.boss.x : boss.prevPos.x, boss.pos.x, alpha);
      const by = lerp(prevSnapshot?.boss ? prevSnapshot.boss.y : boss.prevPos.y, boss.pos.y, alpha);
      const bAngle = lerpAngle(prevSnapshot?.boss ? prevSnapshot.boss.angle : boss.angle, boss.angle, alpha);
      const bReg = resolveBossRegion(this.externalRegions, boss.bossId, boss.form);
      const sz = boss.radius * 2.4;
      if (bReg && this.externalCanvas) {
        this.drawRegionCentered(this.externalCanvas, bReg, bx, by, sz * bReg.aspect, sz, bAngle - Math.PI * 0.5);
      } else {
        this.drawSpriteOrFallback('', '_fb_boss', bx, by, sz, sz, bAngle - Math.PI * 0.5);
      }
      drawOps++;
    }

    for (let i = 0; i < state.allies.length; i++) {
      const a = state.allies[i];
      const prev = prevSnapshot?.allies.get(a.id);
      const ax = lerp(prev ? prev.x : a.prevPos.x, a.pos.x, alpha);
      const ay = lerp(prev ? prev.y : a.prevPos.y, a.pos.y, alpha);
      const aAngle = lerpAngle(prev ? prev.angle : a.angle, a.angle, alpha);
      this.drawSpriteOrFallback('ally_drone', '_fb_ally', ax, ay, 0.82, 0.82, aAngle - Math.PI * 0.5);
    }

    // Hero ship: thruster flame, SpiritDash aura, 7-frame lean / 5-frame dash squash
    const player = state.player;
    const isDashing = player.dashTimer > 0;
    const isSpiritDash = isDashing && !!player.modulesEquipped.SpiritDash;
    const tx = px - Math.cos(pAngle) * 0.56;
    const ty = py - Math.sin(pAngle) * 0.56;
    this.drawSpriteOrFallback(
      player.isBoosting ? 'thruster_boost' : 'thruster_base',
      '_fb_ship_thruster',
      tx,
      ty,
      player.isBoosting ? 0.62 : 0.44,
      player.isBoosting ? 1.15 : 0.68,
      pAngle - Math.PI * 0.5,
      0.92,
    );

    if (isSpiritDash) {
      ctx.strokeStyle = '#5cd8f1';
      ctx.lineWidth = 0.14;
      ctx.beginPath();
      ctx.arc(px, -py, 0.92, 0, Math.PI * 2);
      ctx.stroke();
    } else if (player.modulesEquipped.Rage && isLowHpForRage(player.hpQuarters, player.hpMaxQuarters)) {
      ctx.strokeStyle = 'rgba(255, 76, 40, 0.72)';
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      ctx.arc(px, -py, 0.88, 0, Math.PI * 2);
      ctx.stroke();
    }

    const invulnBlink = player.invulnTimer > 0 && Math.floor(this.animTime * 18) % 2 === 0;
    const shipAlpha = invulnBlink ? 0.52 : 1.0;
    const shipReg = resolvePlayerShipRegion(this.externalRegions, player.leanFrame, isDashing, player.dashRollFrame);
    if (shipReg && this.externalCanvas) {
      this.drawRegionCentered(this.externalCanvas, shipReg, px, py, 1.24 * shipReg.aspect, 1.24, pAngle - Math.PI * 0.5, shipAlpha);
    } else {
      const rollIdx = clamp(Math.round(player.dashRollFrame), 0, 4);
      const leanSquash = 1 - Math.abs(clamp(player.leanFrame, -3, 3)) * 0.07;
      const rollSquash = isDashing ? BARREL_ROLL_WIDTH_SCALE[rollIdx] : 1;
      this.drawSpriteOrFallback('', '_fb_ship_0', px, py, 1.26 * leanSquash * rollSquash, 1.22, pAngle - Math.PI * 0.5, shipAlpha);
    }
    drawOps++;

    // Pass 5: 3-Layer Glowing Bullets, Active Bombs, Pooled Particles & Floating Texts
    for (let i = 0; i < state.bullets.length; i++) {
      const b = state.bullets[i];
      const prev = prevSnapshot?.bullets.get(b.id);
      const bx = lerp(prev ? prev.x : b.prevPos.x, b.pos.x, alpha);
      const by = lerp(prev ? prev.y : b.prevPos.y, b.pos.y, alpha);
      const spec = getBulletVisualSpec(b.kind);

      // Layer 1: Outer soft glow halo (additive)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(${Math.round(spec.halo.r * 255)}, ${Math.round(spec.halo.g * 255)}, ${Math.round(spec.halo.b * 255)}, 0.34)`;
      ctx.beginPath();
      ctx.arc(bx, -by, b.radius * spec.haloScale * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Layer 2: Crisp espresso rim + saturated mid core (or external atlas bullet)
      const extBullet = this.externalRegions?.get(resolveBulletSpriteKey(b.kind));
      if (extBullet && this.externalCanvas) {
        this.drawRegionCentered(this.externalCanvas, extBullet, bx, by, b.radius * 2.35, b.radius * 2.35, b.angle);
      } else {
        ctx.fillStyle = outlineColor;
        ctx.beginPath();
        ctx.arc(bx, -by, b.radius * 1.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgb(${Math.round(spec.core.r * 255)}, ${Math.round(spec.core.g * 255)}, ${Math.round(spec.core.b * 255)})`;
        ctx.beginPath();
        ctx.arc(bx, -by, b.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Layer 3: Pure luminous white center hotspot
      ctx.fillStyle = '#fffdf6';
      ctx.beginPath();
      ctx.arc(bx, -by, b.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
    if (state.bullets.length > 0) drawOps++;

    // Active Bombs
    for (let i = 0; i < state.activeBombs.length; i++) {
      const bomb = state.activeBombs[i];
      const fade = 1 - clamp(bomb.elapsed / Math.max(0.05, bomb.duration), 0, 1);
      ctx.strokeStyle = `rgba(145, 245, 255, ${(fade * 0.92).toFixed(3)})`;
      ctx.lineWidth = 0.28;
      ctx.beginPath();
      ctx.arc(bomb.pos.x, -bomb.pos.y, bomb.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Active Race Directional Golden Chevron near the player
    if (activeRaceCourse) {
      const activeCp = activeRaceCourse.checkpoints[state.race.nextCheckpointIndex];
      if (activeCp) {
        const dx = activeCp.pos.x - px;
        const dy = activeCp.pos.y - py;
        const dist = Math.hypot(dx, dy);
        if (dist > activeCp.radius * 0.85) {
          const isBonus = Boolean(activeRaceBonusTorches && activeRaceBonusTorches.includes(activeCp.index));
          const ux = dx / dist;
          const uy = dy / dist;
          const orbitR = 2.05 + Math.sin(this.animTime * 7.5) * 0.14;
          const cx = px + ux * orbitR;
          const cy = py + uy * orbitR;
          const angle = Math.atan2(-dy, dx);
          ctx.save();
          ctx.translate(cx, -cy);
          ctx.rotate(angle);
          ctx.fillStyle = isBonus ? '#ffb638' : '#ffe166';
          ctx.strokeStyle = outlineColor;
          ctx.lineWidth = 0.11;
          ctx.beginPath();
          ctx.moveTo(0.48, 0);
          ctx.lineTo(-0.34, -0.34);
          ctx.lineTo(-0.14, 0);
          ctx.lineTo(-0.34, 0.34);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Pooled Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles.particles[i];
      if (!p.active) continue;
      const t = p.age / p.maxAge;
      const sz = lerp(p.size, p.endSize, t);
      ctx.save();
      if (p.additive) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp(p.a * (1 - t), 0, 1);
      const col = `rgb(${Math.round(p.r * 255)}, ${Math.round(p.g * 255)}, ${Math.round(p.b * 255)})`;
      if (p.kind === 'ring' || p.kind === 'wake') {
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(0.06, sz * 0.09);
        ctx.beginPath();
        ctx.arc(p.x, -p.y, sz * 0.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (glowReg && this.internalAtlas && p.kind === 'soft') {
        this.drawRegionCentered(this.internalAtlas.canvas, glowReg, p.x, p.y, sz, sz, 0, 1);
      } else {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p.x, -p.y, Math.max(0.04, sz * 0.42), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Pooled Floating Texts
    if (particles.activeTextCount > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
        const ft = particles.floatingTexts[i];
        if (!ft.active) continue;
        const t = ft.age / ft.maxAge;
        const fade = t > 0.65 ? (1 - t) / 0.35 : 1;
        ctx.globalAlpha = clamp(fade, 0, 1);
        ctx.font = `900 ${(0.44 * ft.scale).toFixed(2)}px "Segoe UI", system-ui, sans-serif`;
        ctx.strokeStyle = outlineColor;
        ctx.lineWidth = 0.12;
        ctx.strokeText(ft.text, ft.x, -ft.y);
        ctx.fillStyle = `rgb(${Math.round(ft.r * 255)}, ${Math.round(ft.g * 255)}, ${Math.round(ft.b * 255)})`;
        ctx.fillText(ft.text, ft.x, -ft.y);
      }
      ctx.restore();
    }

    // Return to screen space for lighting mask, vignette, slow-mo, and screen flash
    ctx.restore();

    // Pass 6: Pre-baked dark dungeon radial lantern + storybook vignette + Slow-Mo + Screen Flash
    if (settings.radialLightingEnabled && biomeProfile.ambientIntensity < 0.85 && this.lanternMaskCanvas) {
      const darkAlpha = clamp((0.88 - biomeProfile.ambientIntensity) * 0.92, 0, 0.78);
      ctx.save();
      ctx.globalAlpha = darkAlpha;
      // Center lantern mask on hero ship screen position
      const pScreenX = width * 0.5 + (px - camX) * pxPerUnit;
      const pScreenY = height * 0.5 - (py - camY) * pxPerUnit;
      const maskSize = Math.max(width, height) * 2.2;
      ctx.drawImage(this.lanternMaskCanvas, pScreenX - maskSize * 0.5, pScreenY - maskSize * 0.5, maskSize, maskSize);
      ctx.restore();
      drawOps++;
    }

    const slowMoFactor =
      state.player.slowMoTimer > 0
        ? clamp(state.player.slowMoTimer / 0.35, 0, 1)
        : state.slowMoTimeScale < 0.95
          ? clamp((1 - state.slowMoTimeScale) * 1.4, 0, 1)
          : 0;
    if (slowMoFactor > 0.01) {
      ctx.fillStyle = `rgba(74, 184, 232, ${(slowMoFactor * 0.16).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
    }

    if (this.vignetteCanvas && biomeProfile.vignette > 0.01) {
      ctx.save();
      ctx.globalAlpha = clamp(biomeProfile.vignette * 1.15, 0, 0.85);
      ctx.drawImage(this.vignetteCanvas, 0, 0, width, height);
      ctx.restore();
      drawOps++;
    }

    if (settings.screenFlash && particles.flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(${Math.round(particles.flashR * 255)}, ${Math.round(particles.flashG * 255)}, ${Math.round(particles.flashB * 255)}, ${clamp(particles.flashAlpha, 0, 0.8).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
      drawOps++;
    }

    ctx.filter = 'none';
    this.lastDrawCalls = drawOps;
  }

  private emitContinuousParticles(
    state: Readonly<SimState>,
    px: number,
    py: number,
    pAngle: number,
    foamHex: string,
    particles: ParticlesAndDecals,
    dt: number,
  ): void {
    if (dt <= 0) return;
    const player = state.player;
    const speedSq = player.vel.x * player.vel.x + player.vel.y * player.vel.y;
    if (player.isBoosting || speedSq > 4.0) {
      this.thrusterEmitAccum += dt;
      if (this.thrusterEmitAccum >= (player.isBoosting ? 0.025 : 0.055)) {
        this.thrusterEmitAccum = 0;
        particles.emitThruster(px - Math.cos(pAngle) * 0.55, py - Math.sin(pAngle) * 0.55, pAngle, player.isBoosting);
      }
    }
    if (player.dashTimer > 0 && player.modulesEquipped.SpiritDash) {
      this.spiritEmitAccum += dt;
      if (this.spiritEmitAccum >= 0.03) {
        this.spiritEmitAccum = 0;
        particles.emitSpiritTrail(px, py, pAngle);
      }
    }
    if (player.isHoveringWater && speedSq > 1.2) {
      this.wakeEmitAccum += dt;
      if (this.wakeEmitAccum >= 0.065) {
        this.wakeEmitAccum = 0;
        const foam = hexToRgb(foamHex);
        particles.emitWaterWake(px, py, foam.r, foam.g, foam.b);
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.externalCanvas = null;
    this.externalRegions = null;
  }
}

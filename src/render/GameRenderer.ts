/**
 * Unified GameRenderer Facade
 *
 * Auto-initializes WebGL2DioramaRenderer on canvas#game-canvas with
 * { antialias: true, alpha: false, powerPreference: 'high-performance' },
 * falling back cleanly to Canvas2DFallbackRenderer ONLY if WebGL2 fails,
 * and running safely in 'headless' mode in Node/DOM-free environments.
 */

import {
  CAMERA_JUICE_CONSTANTS,
  type RenderSettings,
  type RenderSnapshot,
  type SimEvent,
  type SimState,
  type Vec2,
} from '../contracts';
import { ParticlesAndDecals } from './ParticlesAndDecals';
import {
  clamp,
  lerp,
  screenPointToWorld,
  worldPointToScreen,
  type ActiveCameraView,
  type RenderAtlasSource,
  type RenderMetrics,
  type RenderSceneContext,
} from './SpriteBatch';
import { WebGL2DioramaRenderer } from './WebGL2DioramaRenderer';
import { Canvas2DFallbackRenderer } from './Canvas2DFallbackRenderer';

export class GameRenderer {
  private readonly canvas: HTMLCanvasElement | null;
  private webglRenderer: WebGL2DioramaRenderer | null = null;
  private canvas2dRenderer: Canvas2DFallbackRenderer | null = null;
  private backend: 'webgl2' | 'canvas2d' | 'headless' = 'headless';

  public readonly particles: ParticlesAndDecals;

  private lastAtlas: RenderAtlasSource | null = null;
  private localPackLoaded = false;
  private lastConsumedEventTick = -1;
  private contextLost = false;
  private disposed = false;

  // Rolling FPS tracking (zero allocations)
  private fps = 60;
  private fpsFrames = 0;
  private fpsAccumDt = 0;

  // Headless camera view fallback
  private readonly headlessCamera: ActiveCameraView = {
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

  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;

  constructor(canvas?: HTMLCanvasElement | null) {
    this.particles = new ParticlesAndDecals();

    if (canvas !== undefined) {
      this.canvas = canvas;
    } else if (typeof document !== 'undefined') {
      const el = document.getElementById('game-canvas');
      this.canvas = el instanceof HTMLCanvasElement ? el : null;
    } else {
      this.canvas = null;
    }

    this.onContextLostBound = (ev: Event) => {
      ev.preventDefault();
      this.contextLost = true;
    };

    this.onContextRestoredBound = () => {
      if (this.disposed || !this.canvas) return;
      this.contextLost = false;
      this.tryInitWebGL2();
      if (this.lastAtlas) {
        this.setAtlas(this.lastAtlas);
      }
    };

    if (this.canvas) {
      this.canvas.addEventListener('webglcontextlost', this.onContextLostBound, false);
      this.canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);
      if (!this.tryInitWebGL2()) {
        this.tryInitCanvas2D();
      }
    }
  }

  private tryInitWebGL2(): boolean {
    if (!this.canvas) return false;
    try {
      const gl = this.canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
      if (!gl) return false;
      if (this.webglRenderer) {
        this.webglRenderer.dispose();
        this.webglRenderer = null;
      }
      this.webglRenderer = new WebGL2DioramaRenderer(this.canvas, gl);
      this.backend = 'webgl2';
      return true;
    } catch {
      this.webglRenderer = null;
      return false;
    }
  }

  private tryInitCanvas2D(): boolean {
    if (!this.canvas) return false;
    try {
      const ctx = this.canvas.getContext('2d', { alpha: false });
      if (!ctx) return false;
      if (this.canvas2dRenderer) {
        this.canvas2dRenderer.dispose();
        this.canvas2dRenderer = null;
      }
      this.canvas2dRenderer = new Canvas2DFallbackRenderer(this.canvas, ctx);
      this.backend = 'canvas2d';
      return true;
    } catch {
      this.canvas2dRenderer = null;
      this.backend = 'headless';
      return false;
    }
  }

  public setAtlas(atlas: RenderAtlasSource | null): void {
    this.lastAtlas = atlas;
    this.localPackLoaded = !!(atlas && atlas.isCustomPack && atlas.atlasCanvas);
    if (this.webglRenderer) {
      this.webglRenderer.setAtlas(atlas);
    } else if (this.canvas2dRenderer) {
      this.canvas2dRenderer.setAtlas(atlas);
    }
  }

  public consumeSimEvents(
    events: readonly SimEvent[],
    playerPos?: Readonly<Vec2>,
    tick?: number,
  ): void {
    if (events.length === 0) return;
    this.particles.consumeEvents(events, playerPos);
    if (tick !== undefined) {
      this.lastConsumedEventTick = tick;
    }
  }

  public render(
    state: Readonly<SimState>,
    prevSnapshot: RenderSnapshot | null,
    interpAlpha: number,
    sceneCtx: RenderSceneContext | null,
    settings: Readonly<RenderSettings>,
    dt: number,
  ): void {
    if (this.disposed) return;

    // Update FPS tracker
    if (dt > 0 && dt < 1.0) {
      this.fpsFrames++;
      this.fpsAccumDt += dt;
      if (this.fpsAccumDt >= 0.25) {
        const instantFps = this.fpsFrames / this.fpsAccumDt;
        this.fps = Math.round(this.fps * 0.35 + instantFps * 0.65);
        this.fpsFrames = 0;
        this.fpsAccumDt = 0;
      }
    }

    // Automatically react to state.events if caller did not explicitly call consumeSimEvents for this tick
    if (state.events.length > 0 && state.tick !== this.lastConsumedEventTick) {
      this.particles.consumeEvents(state.events, state.player.pos);
      this.lastConsumedEventTick = state.tick;
    }

    // Advance pooled particles, decals, screen flash & floating texts
    this.particles.update(dt);

    if (this.webglRenderer && !this.contextLost) {
      this.webglRenderer.render(
        state,
        prevSnapshot,
        interpAlpha,
        sceneCtx,
        settings,
        this.particles,
        dt,
      );
      return;
    }

    if (this.canvas2dRenderer) {
      this.canvas2dRenderer.render(
        state,
        prevSnapshot,
        interpAlpha,
        sceneCtx,
        settings,
        this.particles,
        dt,
      );
      return;
    }

    // Headless fallback: keep active camera view synced so screenToWorld works in tests
    const alpha = settings.interpolationMode === 'classic_50hz_snap' ? 1.0 : clamp(interpAlpha, 0, 1);
    const prevCamX = prevSnapshot ? prevSnapshot.cameraX : state.camera.prevPos.x;
    const prevCamY = prevSnapshot ? prevSnapshot.cameraY : state.camera.prevPos.y;
    const prevOrtho = prevSnapshot ? prevSnapshot.cameraOrtho : state.camera.prevOrthoSize;
    const shakeScale = clamp(settings.screenShake, 0, 1);
    this.headlessCamera.camX = lerp(prevCamX, state.camera.pos.x, alpha) + state.camera.shakeOffset.x * shakeScale;
    this.headlessCamera.camY = lerp(prevCamY, state.camera.pos.y, alpha) + state.camera.shakeOffset.y * shakeScale;
    this.headlessCamera.orthoSize = Math.max(4.5, lerp(prevOrtho, state.camera.orthoSize, alpha) + state.camera.zoomPunchOffset);
    this.headlessCamera.halfH = this.headlessCamera.orthoSize;
    this.headlessCamera.halfW =
      this.headlessCamera.orthoSize *
      (this.headlessCamera.viewportWidth / Math.max(1, this.headlessCamera.viewportHeight));
    this.headlessCamera.shakeAngle = state.camera.shakeAngle * shakeScale;
  }

  public getMetrics(): RenderMetrics {
    if (this.webglRenderer) {
      return {
        backend: 'webgl2',
        fps: this.fps,
        drawCalls: this.webglRenderer.lastDrawCalls,
        width: this.webglRenderer.cameraView.viewportWidth,
        height: this.webglRenderer.cameraView.viewportHeight,
        localPackLoaded: this.webglRenderer.localPackLoaded || this.localPackLoaded,
      };
    }
    if (this.canvas2dRenderer) {
      return {
        backend: 'canvas2d',
        fps: this.fps,
        drawCalls: this.canvas2dRenderer.lastDrawCalls,
        width: this.canvas2dRenderer.cameraView.viewportWidth,
        height: this.canvas2dRenderer.cameraView.viewportHeight,
        localPackLoaded: this.canvas2dRenderer.localPackLoaded || this.localPackLoaded,
      };
    }
    return {
      backend: 'headless',
      fps: this.fps,
      drawCalls: 0,
      width: this.headlessCamera.viewportWidth,
      height: this.headlessCamera.viewportHeight,
      localPackLoaded: this.localPackLoaded,
    };
  }

  public screenToWorld(clientX: number, clientY: number): Vec2 {
    if (this.webglRenderer) {
      return this.webglRenderer.screenToWorld(clientX, clientY);
    }
    if (this.canvas2dRenderer) {
      return this.canvas2dRenderer.screenToWorld(clientX, clientY);
    }
    const rect = this.canvas
      ? this.canvas.getBoundingClientRect()
      : { left: 0, top: 0, width: this.headlessCamera.viewportWidth, height: this.headlessCamera.viewportHeight };
    return screenPointToWorld(clientX, clientY, rect, this.headlessCamera);
  }

  public worldToScreen(worldX: number, worldY: number): Vec2 {
    if (this.webglRenderer) {
      return this.webglRenderer.worldToScreen(worldX, worldY);
    }
    if (this.canvas2dRenderer) {
      return this.canvas2dRenderer.worldToScreen(worldX, worldY);
    }
    const rect = this.canvas
      ? this.canvas.getBoundingClientRect()
      : { left: 0, top: 0, width: this.headlessCamera.viewportWidth, height: this.headlessCamera.viewportHeight };
    return worldPointToScreen(worldX, worldY, rect, this.headlessCamera);
  }

  public resize(cssWidth?: number, cssHeight?: number): void {
    if (this.disposed) return;
    if (this.webglRenderer) {
      this.webglRenderer.resize(cssWidth, cssHeight);
    } else if (this.canvas2dRenderer) {
      this.canvas2dRenderer.resize(cssWidth, cssHeight);
    } else {
      if (cssWidth && cssWidth > 0) this.headlessCamera.viewportWidth = Math.round(cssWidth);
      if (cssHeight && cssHeight > 0) this.headlessCamera.viewportHeight = Math.round(cssHeight);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound, false);
      this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound, false);
    }
    if (this.webglRenderer) {
      this.webglRenderer.dispose();
      this.webglRenderer = null;
    }
    if (this.canvas2dRenderer) {
      this.canvas2dRenderer.dispose();
      this.canvas2dRenderer = null;
    }
    this.particles.clearAll();
  }
}

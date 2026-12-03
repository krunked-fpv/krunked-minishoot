/**
 * Krunked Minishoot Adventures — Unified Runtime AssetRegistry
 *
 * Manages live switching between the Built-In Storybook Gouache Atlas and an
 * optional Custom Pack (Vite dev middleware `/__minishoot_pack__/` or browser
 * folder picker cached in IndexedDB).
 *
 * Guarantees:
 * - Zero retail assets ever bundled or committed.
 * - 100% Node/headless-safe imports (never accesses `document` unless rendering
 *   an atlas in a browser environment).
 * - Instant live hot-swap (`setArtPackMode('builtin' | 'custom')`) with
 *   subscriber callbacks so `WebGL2DioramaRenderer` uploads the active atlas
 *   cleanly without reloading the page.
 * - Seamless per-sprite fallback (Custom Pack -> Built-In Gouache Atlas) and
 *   custom audio lookup (`getAudioEntry`, `getAudioUrl`) with graceful
 *   procedural Web Audio fallback.
 */

import {
  LOCAL_PACK_MOUNT_PREFIX,
  SPRITE_PPU,
  type ArtPackMode,
  type AssetAudioEntry,
  type ColorBlindMode,
  type Rect,
  type Vec2,
} from '../contracts';
import {
  ATLAS_PACK_PADDING,
  BUILTIN_SPRITE_KEYS,
  DEFAULT_ATLAS_PAGE_SIZE,
  MAX_WEBGL2_SAFE_ATLAS_HEIGHT,
  buildBuiltinGouacheAtlas,
  type AtlasSpriteRegion,
  type BuiltinAtlasResult,
  type RenderAtlasSource,
} from './ProceduralGouacheAtlas';
import {
  clearCachedCustomPack,
  loadCachedCustomPack,
  loadCustomPackFromFiles,
  pickCustomPackDirectory,
  probeDevMiddlewarePack,
  summarizeCustomPack,
  type CustomPackSummary,
  type LoadedCustomPack,
} from './CustomPackLoader';

// ============================================================================
// 1. Public Interfaces
// ============================================================================

export interface ResolvedSprite {
  readonly key: string;
  readonly source: ArtPackMode;
  readonly image: HTMLCanvasElement | HTMLImageElement;
  readonly rect: Rect;
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
  readonly width: number;
  readonly height: number;
  readonly pivot: Vec2;
  readonly ppu: number;
  readonly worldWidth: number;
  readonly worldHeight: number;
}

export interface AssetRegistryChangeEvent {
  readonly artPackMode: ArtPackMode;
  readonly effectiveMode: ArtPackMode;
  readonly colorBlindMode: ColorBlindMode;
  readonly customPackAvailable: boolean;
  readonly atlasVersion: number;
  readonly atlas: RenderAtlasSource | null;
}

export type AssetRegistryListener = (event: AssetRegistryChangeEvent) => void;

export type CustomPackStatsSource = 'none' | 'dev-middleware' | 'indexeddb' | 'folder-picker';

export interface CustomPackStats {
  readonly loaded: boolean;
  readonly mappedSpriteCount: number;
  readonly totalBuiltinKeys: number;
  readonly audioCount: number;
  readonly proceduralAudioFallbackCount: number;
  readonly source: CustomPackStatsSource;
}

export interface AssetRegistryInitOptions {
  /** Probe Vite dev/preview middleware at `/__minishoot_pack__/manifest.json` (default: true) */
  readonly probeDevMiddleware?: boolean;
  /** Restore previously uploaded pack from IndexedDB if middleware pack is absent (default: true) */
  readonly restoreIndexedDb?: boolean;
  /** Automatically activate `'custom'` mode when a pack is detected at startup (default: false) */
  readonly autoActivateCustom?: boolean;
  /** Initial art pack mode preference (default: `'builtin'`) */
  readonly initialArtPackMode?: ArtPackMode;
  /** Initial colorblind palette mode (default: `'none'`) */
  readonly colorBlindMode?: ColorBlindMode;
  /** Custom dev mount prefix override (default: `LOCAL_PACK_MOUNT_PREFIX`) */
  readonly mountPrefix?: string;
}

// ============================================================================
// 2. Composite Custom-Over-Builtin Atlas Builder
// ============================================================================

interface CompositeItem {
  readonly key: string;
  readonly width: number;
  readonly height: number;
  readonly pivot: Vec2;
  readonly ppu: number;
  readonly draw: (ctx: CanvasRenderingContext2D, dx: number, dy: number, dw: number, dh: number) => void;
}

function clampCustomSpriteDimensions(w: number, h: number, maxDim = 256): [number, number] {
  const safeW = Math.max(1, Math.round(w));
  const safeH = Math.max(1, Math.round(h));
  if (safeW <= maxDim && safeH <= maxDim) return [safeW, safeH];
  const scale = maxDim / Math.max(safeW, safeH);
  return [Math.max(1, Math.round(safeW * scale)), Math.max(1, Math.round(safeH * scale))];
}

const SPRITE_KEY_ALIASES: Readonly<Record<string, string>> = {
  boss_TrueLast: 'boss_BossTrueLast',
};

function isUsableLoadedImage(img: HTMLImageElement | undefined): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
}

/**
 * Builds a single WebGL2-ready composite atlas containing every matched Custom
 * Pack sprite at its authentic aspect ratio plus Built-In Gouache fallback
 * sprites for every remaining key in `BUILTIN_SPRITE_KEYS`.
 * Guarantees `height <= MAX_WEBGL2_SAFE_ATLAS_HEIGHT (4096)` and zero blank squares.
 */
function buildCustomCompositeAtlas(
  builtin: BuiltinAtlasResult,
  pack: LoadedCustomPack,
  version: number,
): RenderAtlasSource {
  if (typeof document === 'undefined') {
    return { ...builtin, isCustomPack: false, version };
  }

  const pageWidth = DEFAULT_ATLAS_PAGE_SIZE;
  const maxDimCandidates = [256, 208, 176, 144] as const;

  let chosenPlacements: Array<{ item: CompositeItem; x: number; y: number }> = [];
  let pageHeight: number = pageWidth;

  for (const maxDim of maxDimCandidates) {
    const items: CompositeItem[] = [];
    for (const key of BUILTIN_SPRITE_KEYS) {
      const customBinding = pack.sprites[key];
      const builtinRegion = builtin.regions[key];

      if (customBinding && isUsableLoadedImage(customBinding.image)) {
        const img = customBinding.image;
        const srcW = Math.max(1, Math.min(customBinding.cropRect.w, img.naturalWidth));
        const srcH = Math.max(1, Math.min(customBinding.cropRect.h, img.naturalHeight));
        const srcX = Math.max(0, Math.min(img.naturalWidth - srcW, customBinding.cropRect.x));
        const srcY = Math.max(0, Math.min(img.naturalHeight - srcH, customBinding.cropRect.y));
        const [dstW, dstH] = clampCustomSpriteDimensions(srcW, srcH, maxDim);
        const scaleFactor = dstW / Math.max(1, srcW);
        items.push({
          key,
          width: dstW,
          height: dstH,
          pivot: customBinding.pivot,
          ppu: customBinding.ppu * scaleFactor,
          draw: (ctx, dx, dy, dw, dh) => {
            ctx.drawImage(img, srcX, srcY, srcW, srcH, dx, dy, dw, dh);
          },
        });
      } else if (builtinRegion) {
        const br = builtinRegion.rect;
        items.push({
          key,
          width: br.w,
          height: br.h,
          pivot: builtinRegion.pivot,
          ppu: builtinRegion.ppu,
          draw: (ctx, dx, dy, dw, dh) => {
            ctx.drawImage(builtin.atlasCanvas, br.x, br.y, br.w, br.h, dx, dy, dw, dh);
          },
        });
      }
    }

    const sorted = items.sort(
      (a, b) => b.height - a.height || b.width - a.width || a.key.localeCompare(b.key),
    );

    const placements: Array<{ item: CompositeItem; x: number; y: number }> = [];
    let cursorX = ATLAS_PACK_PADDING;
    let cursorY = ATLAS_PACK_PADDING;
    let shelfHeight = 0;

    for (const item of sorted) {
      if (cursorX + item.width + ATLAS_PACK_PADDING > pageWidth) {
        cursorX = ATLAS_PACK_PADDING;
        cursorY += shelfHeight + ATLAS_PACK_PADDING;
        shelfHeight = 0;
      }
      placements.push({ item, x: cursorX, y: cursorY });
      cursorX += item.width + ATLAS_PACK_PADDING;
      if (item.height > shelfHeight) shelfHeight = item.height;
    }

    const reqH = cursorY + shelfHeight + ATLAS_PACK_PADDING;
    const candidateH = reqH <= pageWidth ? pageWidth : Math.pow(2, Math.ceil(Math.log2(reqH)));
    chosenPlacements = placements;
    pageHeight = Math.min(MAX_WEBGL2_SAFE_ATLAS_HEIGHT, candidateH);
    if (candidateH <= MAX_WEBGL2_SAFE_ATLAS_HEIGHT) {
      break;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = pageWidth;
  canvas.height = pageHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { ...builtin, isCustomPack: false, version };
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const regions: Record<string, AtlasSpriteRegion> = {};
  for (const { item, x, y } of chosenPlacements) {
    if (y + item.height > pageHeight) continue;
    item.draw(ctx, x, y, item.width, item.height);
    const safePpu = item.ppu > 0 ? item.ppu : SPRITE_PPU;
    regions[item.key] = {
      key: item.key,
      rect: { x, y, w: item.width, h: item.height },
      u0: x / pageWidth,
      v0: y / pageHeight,
      u1: (x + item.width) / pageWidth,
      v1: (y + item.height) / pageHeight,
      width: item.width,
      height: item.height,
      pivot: item.pivot,
      ppu: safePpu,
      worldWidth: item.width / safePpu,
      worldHeight: item.height / safePpu,
      pageIndex: 0,
    };
  }

  return {
    atlasCanvas: canvas,
    regions,
    width: pageWidth,
    height: pageHeight,
    isCustomPack: true,
    version,
  };
}

// ============================================================================
// 3. Unified AssetRegistry Class
// ============================================================================

export class AssetRegistry {
  private artPackMode: ArtPackMode = 'builtin';
  private colorBlindMode: ColorBlindMode = 'none';
  private atlasVersion = 0;

  private builtinAtlas: BuiltinAtlasResult | null = null;
  private customPack: LoadedCustomPack | null = null;
  private customCompositeAtlas: RenderAtlasSource | null = null;

  private readonly listeners = new Set<AssetRegistryListener>();
  private initialized = false;

  /** Returns the requested art pack mode (`'builtin' | 'custom'`). */
  getArtPackMode(): ArtPackMode {
    return this.artPackMode;
  }

  /** Returns `'custom'` only if custom mode is requested AND a custom pack is loaded. */
  getEffectiveArtPackMode(): ArtPackMode {
    return this.artPackMode === 'custom' && this.customPack !== null ? 'custom' : 'builtin';
  }

  getColorBlindMode(): ColorBlindMode {
    return this.colorBlindMode;
  }

  getAtlasVersion(): number {
    return this.atlasVersion;
  }

  isCustomPackAvailable(): boolean {
    return this.customPack !== null;
  }

  isCustomPackActive(): boolean {
    return this.artPackMode === 'custom' && this.customPack !== null;
  }

  getCustomPackSummary(): CustomPackSummary {
    return summarizeCustomPack(this.customPack);
  }

  /**
   * Concise Custom Pack diagnostics for Gate A verification & Title screen status pill.
   * Reports mapped sprite coverage against `BUILTIN_SPRITE_KEYS`, audio count,
   * procedural audio fallback count, and active pack source.
   */
  getCustomPackStats(): CustomPackStats {
    const totalBuiltinKeys = BUILTIN_SPRITE_KEYS.length;
    if (!this.customPack) {
      return {
        loaded: false,
        mappedSpriteCount: 0,
        totalBuiltinKeys,
        audioCount: 0,
        proceduralAudioFallbackCount: 0,
        source: 'none',
      };
    }

    const audioCount = this.customPack.manifest.audioCount;
    const decodedAudioCount = Math.min(audioCount, Math.max(0, this.customPack.decodedAudioCount));
    const proceduralAudioFallbackCount = Math.max(0, audioCount - decodedAudioCount);
    const source: CustomPackStatsSource =
      this.customPack.source === 'dev_middleware'
        ? 'dev-middleware'
        : this.customPack.source === 'indexeddb'
          ? 'indexeddb'
          : 'folder-picker';

    return {
      loaded: true,
      mappedSpriteCount: this.customPack.mappedSpriteCount,
      totalBuiltinKeys,
      audioCount,
      proceduralAudioFallbackCount,
      source,
    };
  }

  getCustomPack(): LoadedCustomPack | null {
    return this.customPack;
  }

  getSpriteKeys(): readonly string[] {
    return BUILTIN_SPRITE_KEYS;
  }

  /**
   * Initializes the registry in browser or headless environments:
   * - Builds the Built-In Gouache Atlas (in browser environments).
   * - Probes Vite dev middleware `/__minishoot_pack__/manifest.json` silently.
   * - Restores cached folder pack from IndexedDB if middleware pack is absent.
   */
  async init(options: AssetRegistryInitOptions = {}): Promise<CustomPackSummary> {
    if (options.colorBlindMode) {
      this.colorBlindMode = options.colorBlindMode;
    }
    if (options.initialArtPackMode) {
      this.artPackMode = options.initialArtPackMode;
    }

    this.ensureBuiltinAtlas();

    const probeMiddleware = options.probeDevMiddleware !== false;
    const restoreIdb = options.restoreIndexedDb !== false;
    let foundPack: LoadedCustomPack | null = null;

    if (probeMiddleware) {
      foundPack = await probeDevMiddlewarePack(options.mountPrefix ?? LOCAL_PACK_MOUNT_PREFIX);
    }
    if (!foundPack && restoreIdb) {
      foundPack = await loadCachedCustomPack();
    }

    if (foundPack) {
      this.applyCustomPack(foundPack, options.autoActivateCustom === true);
    } else if (!this.initialized) {
      this.initialized = true;
      this.notifyListeners();
    }

    this.initialized = true;
    return this.getCustomPackSummary();
  }

  /**
   * Instant live switch between `'builtin'` and `'custom'` without page reload.
   * Notifies all subscribers (e.g. `WebGL2DioramaRenderer`) so textures hot-swap immediately.
   */
  setArtPackMode(mode: ArtPackMode): ArtPackMode {
    const prevEffective = this.getEffectiveArtPackMode();
    this.artPackMode = mode;
    const nextEffective = this.getEffectiveArtPackMode();

    if (nextEffective === 'custom' && this.customPack && !this.customCompositeAtlas) {
      this.rebuildCustomCompositeAtlas();
    }

    if (prevEffective !== nextEffective || this.atlasVersion === 0) {
      this.atlasVersion++;
      if (this.customCompositeAtlas && nextEffective === 'custom') {
        this.customCompositeAtlas = { ...this.customCompositeAtlas, version: this.atlasVersion };
      } else if (this.builtinAtlas) {
        this.builtinAtlas = { ...this.builtinAtlas, version: this.atlasVersion };
      }
    }

    this.notifyListeners();
    return this.artPackMode;
  }

  /**
   * Rebuilds the Built-In Gouache Atlas with ColorBlind / High-Contrast palette
   * overrides and notifies subscribers so WebGL2 hot-swaps textures immediately.
   */
  setColorBlindMode(mode: ColorBlindMode): void {
    if (this.colorBlindMode === mode && this.builtinAtlas !== null) return;
    this.colorBlindMode = mode;
    if (typeof document !== 'undefined') {
      this.atlasVersion++;
      this.builtinAtlas = buildBuiltinGouacheAtlas({
        colorBlindMode: this.colorBlindMode,
        version: this.atlasVersion,
      });
      if (this.customPack) {
        this.rebuildCustomCompositeAtlas();
      }
    }
    this.notifyListeners();
  }

  /** Subscribes to live atlas / artPackMode / custom pack changes. Returns unsubscribe fn. */
  subscribe(listener: AssetRegistryListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Alias for `subscribe` for ergonomic EventTarget-like usage. */
  onChange(listener: AssetRegistryListener): () => void {
    return this.subscribe(listener);
  }

  /**
   * Ensures the Built-In Gouache Atlas is built in browser contexts.
   * Returns `null` safely in Node/headless environments without DOM.
   */
  ensureBuiltinAtlas(): BuiltinAtlasResult | null {
    if (this.builtinAtlas) return this.builtinAtlas;
    if (typeof document === 'undefined') return null;
    this.atlasVersion = Math.max(1, this.atlasVersion + 1);
    this.builtinAtlas = buildBuiltinGouacheAtlas({
      colorBlindMode: this.colorBlindMode,
      version: this.atlasVersion,
    });
    return this.builtinAtlas;
  }

  /**
   * Returns the active `RenderAtlasSource` (`{ atlasCanvas, regions, isCustomPack, version }`)
   * for direct upload into `GameRenderer.setAtlas(...)`.
   */
  getRenderAtlasSource(): RenderAtlasSource | null {
    const builtin = this.ensureBuiltinAtlas();
    if (!builtin) return null;

    if (this.artPackMode === 'custom' && this.customPack) {
      if (!this.customCompositeAtlas) {
        this.rebuildCustomCompositeAtlas();
      }
      if (this.customCompositeAtlas) {
        return this.customCompositeAtlas;
      }
    }

    return builtin;
  }

  /**
   * Resolves a sprite by logical Krunked key with automatic fallback:
   * Custom Pack (when `artPackMode === 'custom'` and matched) -> Built-In Gouache Atlas.
   */
  getSprite(key: string): ResolvedSprite | null {
    const canonicalKey = SPRITE_KEY_ALIASES[key] ?? key;

    if (this.artPackMode === 'custom' && this.customPack) {
      const custom = this.customPack.sprites[canonicalKey];
      if (custom && isUsableLoadedImage(custom.image)) {
        const iw = Math.max(1, custom.image.naturalWidth);
        const ih = Math.max(1, custom.image.naturalHeight);
        const r = custom.cropRect;
        const w = Math.max(1, Math.min(r.w, iw));
        const h = Math.max(1, Math.min(r.h, ih));
        const x = Math.max(0, Math.min(iw - w, r.x));
        const y = Math.max(0, Math.min(ih - h, r.y));
        const ppu = custom.ppu > 0 ? custom.ppu : SPRITE_PPU;
        return {
          key: canonicalKey,
          source: 'custom',
          image: custom.image,
          rect: { x, y, w, h },
          u0: x / iw,
          v0: y / ih,
          u1: (x + w) / iw,
          v1: (y + h) / ih,
          width: w,
          height: h,
          pivot: custom.pivot,
          ppu,
          worldWidth: w / ppu,
          worldHeight: h / ppu,
        };
      }
    }

    const builtin = this.ensureBuiltinAtlas();
    if (!builtin) return null;
    const region = builtin.regions[canonicalKey];
    if (!region) return null;

    return {
      key: region.key,
      source: 'builtin',
      image: builtin.atlasCanvas,
      rect: region.rect,
      u0: region.u0,
      v0: region.v0,
      u1: region.u1,
      v1: region.v1,
      width: region.width,
      height: region.height,
      pivot: region.pivot,
      ppu: region.ppu,
      worldWidth: region.worldWidth,
      worldHeight: region.worldHeight,
    };
  }

  /**
   * Looks up a Custom Pack `AssetAudioEntry` by clip name (exact, lowercase, or normalized).
   * Returns `null` when no Custom Pack is loaded or clip is absent.
   */
  getAudioEntry(name: string): AssetAudioEntry | null {
    if (!this.customPack || !name) return null;
    const direct =
      this.customPack.audioEntries[name] ??
      this.customPack.audioEntries[name.toLowerCase()] ??
      this.customPack.audioEntries[
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
      ];
    return direct ? direct.entry : null;
  }

  /**
   * Returns a playable decoded audio URL (middleware URL or IndexedDB Blob URL)
   * when Custom Pack mode is active and the clip was decoded; otherwise `null`
   * so `AudioEngine` falls back cleanly to built-in Web Audio synthesis.
   */
  getAudioUrl(name: string, ignoreArtPackMode = false): string | null {
    if (!this.customPack || !name) return null;
    if (!ignoreArtPackMode && this.artPackMode !== 'custom') return null;

    const binding =
      this.customPack.audioEntries[name] ??
      this.customPack.audioEntries[name.toLowerCase()] ??
      this.customPack.audioEntries[
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
      ];
    if (!binding || binding.entry.audioFallback !== 'decoded') return null;
    return binding.url;
  }

  /** Loads a Custom Pack from `<input webkitdirectory>` or dropped `File[]`, caches in IndexedDB, and activates it. */
  async loadCustomPackFromFiles(
    files: FileList | readonly File[],
    activateImmediately = true,
  ): Promise<CustomPackSummary> {
    const loaded = await loadCustomPackFromFiles(files, { persist: true });
    if (loaded) {
      this.applyCustomPack(loaded, activateImmediately);
    }
    return this.getCustomPackSummary();
  }

  /** Prompts user for a local folder via File System Access API (with `<input webkitdirectory>` fallback). */
  async pickCustomPackDirectory(activateImmediately = true): Promise<CustomPackSummary> {
    const loaded = await pickCustomPackDirectory();
    if (loaded) {
      this.applyCustomPack(loaded, activateImmediately);
    }
    return this.getCustomPackSummary();
  }

  /** Programmatically attaches a pre-loaded custom pack (useful for tests & custom integrations). */
  setCustomPack(pack: LoadedCustomPack | null, activateImmediately = false): void {
    this.applyCustomPack(pack, activateImmediately);
  }

  /** Clears any loaded custom pack and wipes the IndexedDB cache cleanly. */
  async clearCustomPack(): Promise<void> {
    await clearCachedCustomPack();
    this.applyCustomPack(null, false);
    if (this.artPackMode === 'custom') {
      this.artPackMode = 'builtin';
      this.atlasVersion++;
      this.notifyListeners();
    }
  }

  /** Releases Blob object URLs and clears subscribers. */
  dispose(): void {
    if (this.customPack) {
      this.customPack.dispose();
      this.customPack = null;
    }
    this.customCompositeAtlas = null;
    this.listeners.clear();
  }

  // --------------------------------------------------------------------------
  // Internal Helpers
  // --------------------------------------------------------------------------

  private applyCustomPack(pack: LoadedCustomPack | null, activateImmediately: boolean): void {
    if (this.customPack && this.customPack !== pack) {
      this.customPack.dispose();
    }
    this.customPack = pack;
    this.customCompositeAtlas = null;

    if (pack && activateImmediately) {
      this.artPackMode = 'custom';
    } else if (!pack && this.artPackMode === 'custom') {
      this.artPackMode = 'builtin';
    }

    this.atlasVersion++;
    if (this.customPack && this.artPackMode === 'custom') {
      this.rebuildCustomCompositeAtlas();
    } else if (this.builtinAtlas) {
      this.builtinAtlas = { ...this.builtinAtlas, version: this.atlasVersion };
    }

    this.notifyListeners();
  }

  private rebuildCustomCompositeAtlas(): void {
    const builtin = this.ensureBuiltinAtlas();
    if (!builtin || !this.customPack) {
      this.customCompositeAtlas = null;
      return;
    }
    this.customCompositeAtlas = buildCustomCompositeAtlas(
      builtin,
      this.customPack,
      this.atlasVersion,
    );
  }

  private notifyListeners(): void {
    if (this.listeners.size === 0) return;
    const event: AssetRegistryChangeEvent = {
      artPackMode: this.artPackMode,
      effectiveMode: this.getEffectiveArtPackMode(),
      colorBlindMode: this.colorBlindMode,
      customPackAvailable: this.customPack !== null,
      atlasVersion: this.atlasVersion,
      atlas: this.getRenderAtlasSource(),
    };
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Never allow one subscriber failure to break other listeners
      }
    }
  }
}

export function createAssetRegistry(): AssetRegistry {
  return new AssetRegistry();
}

/** Lazy default singleton instance (safe to import in Node without DOM side effects). */
export const assetRegistry = new AssetRegistry();

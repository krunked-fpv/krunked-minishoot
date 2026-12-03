/**
 * Krunked Minishoot Adventures — Custom Asset Pack Loader & IndexedDB Store
 *
 * Clean-room local/user-provided asset pack loader:
 * 1. Probes Vite dev/preview middleware at `/__minishoot_pack__/manifest.json`
 *    (`LOCAL_PACK_MOUNT_PREFIX`) silently without throwing on 404 or SPA HTML.
 * 2. Supports client-side folder selection via File System Access API
 *    (`window.showDirectoryPicker`) with `<input type="file" webkitdirectory>`
 *    fallback, plus direct `loadCustomPackFromFiles(files)`.
 * 3. Persists user-loaded pack manifest & PNG/audio blobs in IndexedDB
 *    (`krunked_minishoot_custom_pack_v1`) and cleans up / revokes object URLs cleanly.
 * 4. Maps extracted retail texture/sprite names cleanly to logical Krunked sprite
 *    keys (`BUILTIN_SPRITE_KEYS`) with graceful fallback to the Built-In Gouache Atlas.
 */

import {
  ACTIVE_ENEMY_FAMILY_IDS,
  LOCAL_PACK_MOUNT_PREFIX,
  SPRITE_PPU,
  type AssetAudioEntry,
  type AssetManifest,
  type AssetSpriteEntry,
  type AssetTextureEntry,
  type Rect,
  type Vec2,
} from '../contracts';
import { BUILTIN_SPRITE_KEYS } from './ProceduralGouacheAtlas';

// ============================================================================
// 1. Constants & Public Types
// ============================================================================

export const CUSTOM_PACK_DB_NAME = 'krunked_minishoot_custom_pack_v1' as const;
export const CUSTOM_PACK_DB_VERSION = 1 as const;
const STORE_META = 'meta';
const STORE_BLOBS = 'blobs';
const META_CURRENT_KEY = 'current';

export type CustomPackSourceKind = 'dev_middleware' | 'folder_upload' | 'indexeddb';

export interface CustomPackSpriteBinding {
  readonly logicalKey: string;
  readonly sourceSpriteName: string;
  readonly textureRelativePath: string;
  /** Top-down Canvas2D pixel crop rect inside the decoded PNG */
  readonly cropRect: Rect;
  readonly pivot: Vec2;
  readonly ppu: number;
  readonly image?: HTMLImageElement;
}

export interface CustomPackAudioBinding {
  readonly entry: AssetAudioEntry;
  /** Resolvable URL (either middleware URL or Blob object URL) if decoded audio is present */
  readonly url: string | null;
}

export interface LoadedCustomPack {
  readonly source: CustomPackSourceKind;
  readonly sourceLabel: string;
  readonly loadedAtIso: string;
  readonly manifest: AssetManifest;
  /** Mapped logical Krunked sprite keys -> bound custom sprite + loaded image */
  readonly sprites: Readonly<Record<string, CustomPackSpriteBinding>>;
  /** Decoded image textures indexed by normalized relative path */
  readonly textures: Readonly<Record<string, HTMLImageElement>>;
  /** Indexed audio entries (both exact and lowercase normalized keys) */
  readonly audioEntries: Readonly<Record<string, CustomPackAudioBinding>>;
  readonly mappedSpriteCount: number;
  readonly decodedAudioCount: number;
  /** Cleanup function to revoke any created Blob object URLs */
  dispose(): void;
}

export interface CustomPackSummary {
  readonly available: boolean;
  readonly source: CustomPackSourceKind | null;
  readonly sourceLabel: string | null;
  readonly textureCount: number;
  readonly decodedTextureCount: number;
  readonly spriteCount: number;
  readonly mappedSpriteCount: number;
  readonly audioCount: number;
  readonly decodedAudioCount: number;
}

// ============================================================================
// 2. Raw Manifest Parsing & Dual-Schema Normalization
// ============================================================================

interface RawTextureRecord {
  name?: unknown;
  pathId?: unknown;
  sourceFile?: unknown;
  width?: unknown;
  height?: unknown;
  format?: unknown;
  formatName?: unknown;
  decoded?: unknown;
  relativePath?: unknown;
  file?: unknown;
}

interface RawSpriteRecord {
  name?: unknown;
  pathId?: unknown;
  sourceFile?: unknown;
  rect?: { x?: unknown; y?: unknown; w?: unknown; h?: unknown; width?: unknown; height?: unknown };
  pivot?: { x?: unknown; y?: unknown };
  pixelsToUnits?: unknown;
  texturePathId?: unknown;
}

interface RawAudioRecord {
  name?: unknown;
  pathId?: unknown;
  sourceFile?: unknown;
  channels?: unknown;
  frequency?: unknown;
  duration?: unknown;
  streamSource?: unknown;
  audioFallback?: unknown;
  decodedPath?: unknown;
  file?: unknown;
}

interface RawManifestInput {
  schemaVersion?: unknown;
  generatedAtIso?: unknown;
  extractedAt?: unknown;
  provenance?: unknown;
  gameVersion?: unknown;
  textureCount?: unknown;
  decodedTextureCount?: unknown;
  spriteCount?: unknown;
  audioCount?: unknown;
  audioFallbackCount?: unknown;
  textures?: unknown;
  sprites?: unknown;
  audio?: unknown;
}

interface NormalizedManifestBundle {
  readonly manifest: AssetManifest;
  /** String-keyed texture pathId lookup (handles 64-bit Unity pathIDs without precision loss) */
  readonly textureByPathId: ReadonlyMap<string, AssetTextureEntry>;
  readonly spriteTexturePathIdStr: ReadonlyMap<AssetSpriteEntry, string>;
  /** True when sprite rects originate from Unity bottom-left coordinates */
  readonly unityBottomUpRects: boolean;
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : v != null ? String(v) : fallback;
}

function asNumber(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

export function normalizeRelativePath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/^\.\//, '')
    .replace(/\/+/g, '/');
}

/**
 * Normalizes both `tools/extract-assets.ts` output (`file`, `width`/`height`,
 * string `pathId`, `'vgmstream'`) and `src/contracts/index.ts` `AssetManifest`
 * (`relativePath`, `w`/`h`, numeric `pathId`, `'decoded'`).
 */
export function normalizeRawManifest(rawInput: unknown): NormalizedManifestBundle | null {
  if (!rawInput || typeof rawInput !== 'object') return null;
  const raw = rawInput as RawManifestInput;
  if (!Array.isArray(raw.textures) && !Array.isArray(raw.sprites) && !Array.isArray(raw.audio)) {
    return null;
  }

  const rawTextures = Array.isArray(raw.textures) ? (raw.textures as RawTextureRecord[]) : [];
  const rawSprites = Array.isArray(raw.sprites) ? (raw.sprites as RawSpriteRecord[]) : [];
  const rawAudio = Array.isArray(raw.audio) ? (raw.audio as RawAudioRecord[]) : [];

  const textureByPathId = new Map<string, AssetTextureEntry>();
  const textures: AssetTextureEntry[] = [];
  let decodedTextureCount = 0;

  for (const t of rawTextures) {
    const pathIdStr = asString(t.pathId, '0');
    const relRaw = typeof t.relativePath === 'string' ? t.relativePath : typeof t.file === 'string' ? t.file : undefined;
    const relativePath = relRaw ? normalizeRelativePath(relRaw) : undefined;
    const decoded = Boolean(t.decoded) && Boolean(relativePath);
    if (decoded) decodedTextureCount++;

    const entry: AssetTextureEntry = {
      name: asString(t.name, 'unnamed'),
      pathId: asNumber(t.pathId, 0),
      sourceFile: asString(t.sourceFile, ''),
      width: asNumber(t.width, 0),
      height: asNumber(t.height, 0),
      format: asNumber(t.format, 0),
      formatName: asString(t.formatName, 'RGBA32'),
      decoded,
      relativePath,
    };
    textures.push(entry);
    if (pathIdStr !== '0' && !textureByPathId.has(pathIdStr)) {
      textureByPathId.set(pathIdStr, entry);
    }
    if (entry.sourceFile) {
      textureByPathId.set(`${entry.sourceFile}:${pathIdStr}`, entry);
    }
  }

  const spriteTexturePathIdStr = new Map<AssetSpriteEntry, string>();
  const sprites: AssetSpriteEntry[] = [];
  for (const s of rawSprites) {
    const r = s.rect ?? {};
    const w = asNumber(r.w ?? r.width, 0);
    const h = asNumber(r.h ?? r.height, 0);
    const texPathStr = asString(s.texturePathId, '0');
    const entry: AssetSpriteEntry = {
      name: asString(s.name, 'unnamed'),
      pathId: asNumber(s.pathId, 0),
      sourceFile: asString(s.sourceFile, ''),
      rect: {
        x: asNumber(r.x, 0),
        y: asNumber(r.y, 0),
        w,
        h,
      },
      pivot: {
        x: asNumber(s.pivot?.x, 0.5),
        y: asNumber(s.pivot?.y, 0.5),
      },
      pixelsToUnits: asNumber(s.pixelsToUnits, SPRITE_PPU) || SPRITE_PPU,
      texturePathId: asNumber(s.texturePathId, 0),
    };
    sprites.push(entry);
    spriteTexturePathIdStr.set(entry, texPathStr);
  }

  const audio: AssetAudioEntry[] = [];
  let audioFallbackCount = 0;
  for (const a of rawAudio) {
    const decRaw =
      typeof a.decodedPath === 'string'
        ? a.decodedPath
        : typeof a.file === 'string'
          ? a.file
          : undefined;
    const decodedPath = decRaw ? normalizeRelativePath(decRaw) : undefined;
    const isDecoded =
      Boolean(decodedPath) &&
      (a.audioFallback === 'decoded' || a.audioFallback === 'vgmstream');
    if (!isDecoded) audioFallbackCount++;

    audio.push({
      name: asString(a.name, 'unnamed'),
      pathId: asNumber(a.pathId, 0),
      sourceFile: asString(a.sourceFile, ''),
      channels: asNumber(a.channels, 2),
      frequency: asNumber(a.frequency, 44100),
      duration: asNumber(a.duration, 0),
      streamSource: typeof a.streamSource === 'string' ? a.streamSource : undefined,
      audioFallback: isDecoded ? 'decoded' : 'procedural',
      decodedPath: isDecoded ? decodedPath : undefined,
    });
  }

  const manifest: AssetManifest = {
    schemaVersion: asNumber(raw.schemaVersion, 1),
    generatedAtIso: asString(raw.generatedAtIso ?? raw.extractedAt, new Date().toISOString()),
    gameVersion: asString(raw.gameVersion, 'custom'),
    textureCount: textures.length,
    decodedTextureCount,
    spriteCount: sprites.length,
    audioCount: audio.length,
    audioFallbackCount,
    textures,
    sprites,
    audio,
  };

  // Unity extracted manifests always store Sprite.m_Rect in Unity bottom-left coordinates
  // while tools/extract-assets.ts writes vertically flipped top-down PNGs.
  const unityBottomUpRects =
    raw.provenance === 'extracted' ||
    sprites.some((s) => s.sourceFile.endsWith('.assets'));

  return {
    manifest,
    textureByPathId,
    spriteTexturePathIdStr,
    unityBottomUpRects,
  };
}

// ============================================================================
// 3. Retail Texture / Sprite Name -> Logical Krunked Sprite Key Mapper
// ============================================================================

function normalizeToken(raw: string): string {
  return raw
    .replace(/\.[a-z0-9]+$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9+-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function compactToken(raw: string): string {
  return raw
    .replace(/\.[a-z0-9]+$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

interface AliasRule {
  readonly logicalKey: string;
  readonly exactTokens: readonly string[];
  readonly containsPatterns?: readonly RegExp[];
}

function buildSpriteAliasRules(): readonly AliasRule[] {
  const rules: AliasRule[] = [
    // Hero ship 7-frame banking
    { logicalKey: 'ship_lean_-3', exactTokens: ['ship_lean_-3', 'playership_lean_-3', 'ship_left_3', 'hero_lean_l3'], containsPatterns: [/(player|hero|ship).*(lean|bank).*(-3|l3|left3)/] },
    { logicalKey: 'ship_lean_-2', exactTokens: ['ship_lean_-2', 'playership_lean_-2', 'ship_left_2', 'hero_lean_l2'], containsPatterns: [/(player|hero|ship).*(lean|bank).*(-2|l2|left2)/] },
    { logicalKey: 'ship_lean_-1', exactTokens: ['ship_lean_-1', 'playership_lean_-1', 'ship_left_1', 'hero_lean_l1'], containsPatterns: [/(player|hero|ship).*(lean|bank).*(-1|l1|left1)/] },
    { logicalKey: 'ship_lean_0', exactTokens: ['ship_lean_0', 'player', 'playership', 'playership_0', 'hero_ship', 'ship_idle', 'ship_center', 'ship'], containsPatterns: [/^(player|player_?ship|hero_?ship|ship_?idle|ship_?lean_?0)$/] },
    { logicalKey: 'ship_lean_+1', exactTokens: ['ship_lean_+1', 'ship_lean_1', 'playership_lean_1', 'ship_right_1', 'hero_lean_r1'], containsPatterns: [/(player|hero|ship).*(lean|bank).*(\+1|r1|right1)/] },
    { logicalKey: 'ship_lean_+2', exactTokens: ['ship_lean_+2', 'ship_lean_2', 'playership_lean_2', 'ship_right_2', 'hero_lean_r2'], containsPatterns: [/(player|hero|ship).*(lean|bank).*(\+2|r2|right2)/] },
    { logicalKey: 'ship_lean_+3', exactTokens: ['ship_lean_+3', 'ship_lean_3', 'playership_lean_3', 'ship_right_3', 'hero_lean_r3'], containsPatterns: [/(player|hero|ship).*(lean|bank).*(\+3|r3|right3)/] },

    // Hero 5-frame dash barrel-roll squash (supports both 0-indexed and 1-indexed retail PlayerDash1..5)
    { logicalKey: 'ship_dash_0', exactTokens: ['ship_dash_0', 'player_dash_0', 'playerdash1', 'dash_roll_0', 'dash_0'], containsPatterns: [/(ship|player).*dash.*0$/] },
    { logicalKey: 'ship_dash_1', exactTokens: ['ship_dash_1', 'player_dash_1', 'playerdash2', 'dash_roll_1', 'dash_1'], containsPatterns: [/(ship|player).*dash.*1$/] },
    { logicalKey: 'ship_dash_2', exactTokens: ['ship_dash_2', 'player_dash_2', 'playerdash3', 'dash_roll_2', 'dash_2'], containsPatterns: [/(ship|player).*dash.*2$/] },
    { logicalKey: 'ship_dash_3', exactTokens: ['ship_dash_3', 'player_dash_3', 'playerdash4', 'dash_roll_3', 'dash_3'], containsPatterns: [/(ship|player).*dash.*3$/] },
    { logicalKey: 'ship_dash_4', exactTokens: ['ship_dash_4', 'player_dash_4', 'playerdash5', 'dash_roll_4', 'dash_4'], containsPatterns: [/(ship|player).*dash.*4$/] },

    { logicalKey: 'ship_spirit_aura', exactTokens: ['ship_spirit_aura', 'spirit_dash', 'spirit_aura'], containsPatterns: [/spirit.*(dash|aura)/] },
    { logicalKey: 'thruster_base', exactTokens: ['thruster_base', 'thruster', 'reactor_base', 'flame_base'], containsPatterns: [/(thruster|reactor|flame).*(base|normal|idle)/] },
    { logicalKey: 'thruster_boost', exactTokens: ['thruster_boost', 'boost_flame', 'reactor_boost'], containsPatterns: [/(thruster|reactor|flame).*boost/] },
    { logicalKey: 'ally_drone', exactTokens: ['ally_drone', 'ally', 'power_ally_ship'], containsPatterns: [/^(ally_?drone|power_?ally)$/] },

    // Blocker enemy
    { logicalKey: 'enemy_Dungeon5BulletBlocker', exactTokens: ['enemy_dungeon5bulletblocker', 'dungeon5bulletblocker', 'bulletblocker'], containsPatterns: [/bullet_?blocker/] },

    // Bosses & Dead Shrine
    { logicalKey: 'boss_Boss1', exactTokens: ['boss_boss1', 'boss1', 'dungeon1_boss1'], containsPatterns: [/(^|_)boss_?1($|_)/] },
    { logicalKey: 'boss_Boss2', exactTokens: ['boss_boss2', 'boss2', 'dungeon2_boss2'], containsPatterns: [/(^|_)boss_?2($|_)/] },
    { logicalKey: 'boss_Boss3', exactTokens: ['boss_boss3', 'boss3', 'dungeon3_boss3'], containsPatterns: [/(^|_)boss_?3($|_)/] },
    { logicalKey: 'boss_Boss4', exactTokens: ['boss_boss4', 'boss4', 'finalboss', 'dungeon5_boss4'], containsPatterns: [/(^|_)boss_?4($|_form1)/] },
    { logicalKey: 'boss_Boss4_form2', exactTokens: ['boss_boss4_form2', 'boss4_form2', 'finalboss_form2'], containsPatterns: [/boss_?4.*(form2|phase2|second)/] },
    { logicalKey: 'boss_BossTrueLast', exactTokens: ['boss_bosstruelast', 'bosstruelast', 'snow_bosstruelast', 'truelastboss'], containsPatterns: [/true_?last/] },
    { logicalKey: 'boss_MinibossScarabA', exactTokens: ['boss_minibossscaraba', 'minibossscaraba', 'scaraba', 'boss_scarab_a'], containsPatterns: [/scarab_?a($|_)/] },
    { logicalKey: 'boss_MinibossScarabB', exactTokens: ['boss_minibossscarabb', 'minibossscarabb', 'scarabb', 'boss_scarab_b'], containsPatterns: [/scarab_?b($|_)/] },
    { logicalKey: 'boss_MinibossScarabC', exactTokens: ['boss_minibossscarabc', 'minibossscarabc', 'scarabc', 'boss_scarab_c'], containsPatterns: [/scarab_?c($|_)/] },
    { logicalKey: 'boss_MinibossSnaker', exactTokens: ['boss_minibosssnaker', 'minibosssnaker', 'snaker'], containsPatterns: [/snaker/] },
    { logicalKey: 'boss_MinibossBusher', exactTokens: ['boss_minibossbusher', 'minibossbusher', 'boss_busher'], containsPatterns: [/miniboss.*busher|boss.*busher/] },
    { logicalKey: 'boss_MinibossSheller', exactTokens: ['boss_minibosssheller', 'minibosssheller', 'sheller'], containsPatterns: [/sheller/] },
    { logicalKey: 'boss_MinibossBlober', exactTokens: ['boss_minibossblober', 'minibossblober', 'boss_blober'], containsPatterns: [/miniboss.*blober|boss.*blober/] },
    { logicalKey: 'boss_MinibossDarkerA', exactTokens: ['boss_minibossdarkera', 'minibossdarkera', 'darkera'], containsPatterns: [/darker_?a/] },
    { logicalKey: 'boss_MinibossDarkerB', exactTokens: ['boss_minibossdarkerb', 'minibossdarkerb', 'darkerb'], containsPatterns: [/darker_?b/] },
    { logicalKey: 'boss_part_turret', exactTokens: ['boss_part_turret', 'boss_turret'], containsPatterns: [/boss.*turret/] },
    { logicalKey: 'boss_part_wing', exactTokens: ['boss_part_wing', 'boss_wing'], containsPatterns: [/boss.*wing/] },
    { logicalKey: 'boss_dead_shrine', exactTokens: ['boss_dead_shrine', 'bossdead4', 'boss_dead_4'], containsPatterns: [/boss_?dead/] },

    // 10 Bullets
    { logicalKey: 'bullet_player', exactTokens: ['bullet_player', 'playerbullet', 'bullet_main'], containsPatterns: [/bullet.*(player|main)(?!.*super)/] },
    { logicalKey: 'bullet_rage', exactTokens: ['bullet_rage', 'playerragebullet', 'rage_bullet'], containsPatterns: [/bullet.*rage|rage.*bullet/] },
    { logicalKey: 'bullet_supershot', exactTokens: ['bullet_supershot', 'supershot_bullet', 'bullet_super'], containsPatterns: [/bullet.*super|super.*bullet/] },
    { logicalKey: 'bullet_primordial', exactTokens: ['bullet_primordial', 'primordial_bullet'], containsPatterns: [/primordial.*bullet|bullet.*primordial/] },
    { logicalKey: 'bullet_burst', exactTokens: ['bullet_burst', 'burst_bullet'], containsPatterns: [/burst.*bullet|bullet.*burst/] },
    { logicalKey: 'bullet_ally', exactTokens: ['bullet_ally', 'ally_bullet'], containsPatterns: [/ally.*bullet|bullet.*ally/] },
    { logicalKey: 'bullet_enemy_std', exactTokens: ['bullet_enemy_std', 'bullet_enemy', 'enemybullet'], containsPatterns: [/bullet.*enemy.*(std|normal|small|med)/] },
    { logicalKey: 'bullet_enemy_aimed', exactTokens: ['bullet_enemy_aimed', 'bullet_aimed'], containsPatterns: [/bullet.*aimed/] },
    { logicalKey: 'bullet_enemy_dark', exactTokens: ['bullet_enemy_dark', 'bullet_dark'], containsPatterns: [/bullet.*dark/] },
    { logicalKey: 'bullet_enemy_death', exactTokens: ['bullet_enemy_death', 'bulletdeath', 'bullet_death'], containsPatterns: [/bullet.*death/] },

    // Props
    { logicalKey: 'prop_bush_0', exactTokens: ['prop_bush_0', 'bush_0', 'bush0', 'bush'], containsPatterns: [/^bush(_?0|_?a)?$/] },
    { logicalKey: 'prop_bush_1', exactTokens: ['prop_bush_1', 'bush_1', 'bush1'], containsPatterns: [/^bush(_?1|_?b)$/] },
    { logicalKey: 'prop_bush_2', exactTokens: ['prop_bush_2', 'bush_2', 'bush2'], containsPatterns: [/^bush(_?2|_?c)$/] },
    { logicalKey: 'prop_crystal_blue', exactTokens: ['prop_crystal_blue', 'crystal_blue', 'crystalblue'], containsPatterns: [/crystal.*blue/] },
    { logicalKey: 'prop_crystal_red', exactTokens: ['prop_crystal_red', 'crystal_red', 'crystalred'], containsPatterns: [/crystal.*red/] },
    { logicalKey: 'prop_crystal_gold', exactTokens: ['prop_crystal_gold', 'crystal_gold', 'crystalgold'], containsPatterns: [/crystal.*gold/] },
    { logicalKey: 'prop_crystal_dark', exactTokens: ['prop_crystal_dark', 'crystal_dark', 'crystaldark'], containsPatterns: [/crystal.*dark/] },
    { logicalKey: 'prop_ruin_pillar', exactTokens: ['prop_ruin_pillar', 'ruin_pillar', 'pillar'], containsPatterns: [/pillar/] },
    { logicalKey: 'prop_ruin_arch', exactTokens: ['prop_ruin_arch', 'ruin_arch', 'arch'], containsPatterns: [/ruin.*arch|^arch$/] },
    { logicalKey: 'prop_cracked_wall', exactTokens: ['prop_cracked_wall', 'cracked_wall', 'destructible_wall'], containsPatterns: [/cracked_?wall/] },
    { logicalKey: 'prop_bridge', exactTokens: ['prop_bridge', 'bridge', 'wood_bridge'], containsPatterns: [/^bridge$|wood_?bridge/] },
    { logicalKey: 'prop_springboard', exactTokens: ['prop_springboard', 'springboard', 'bumper_jump'], containsPatterns: [/springboard/] },
    { logicalKey: 'prop_lilypad_0', exactTokens: ['prop_lilypad_0', 'lilypad_0', 'lilypad'], containsPatterns: [/lily_?pad(_?0)?$/] },
    { logicalKey: 'prop_lilypad_1', exactTokens: ['prop_lilypad_1', 'lilypad_1'], containsPatterns: [/lily_?pad_?1$/] },
    { logicalKey: 'prop_lotus', exactTokens: ['prop_lotus', 'lotus'], containsPatterns: [/lotus/] },
    { logicalKey: 'prop_checkpoint_off', exactTokens: ['prop_checkpoint_off', 'checkpoint_off', 'checkpoint_idle'], containsPatterns: [/^(?!.*icon).*checkpoint.*(?:^|_)(off|idle|inactive)(?:$|_)/] },
    { logicalKey: 'prop_checkpoint_on', exactTokens: ['prop_checkpoint_on', 'checkpoint_on', 'checkpoint_active'], containsPatterns: [/^(?!.*icon).*checkpoint.*(?:^|_)(on|active|lit)(?:$|_)/] },
    { logicalKey: 'prop_portal', exactTokens: ['prop_portal', 'portal', 'teleporter'], containsPatterns: [/^portal$|vortex_?portal/] },
    { logicalKey: 'prop_house', exactTokens: ['prop_house', 'house', 'cottage'], containsPatterns: [/^(town_?)?house$|cottage/] },
    { logicalKey: 'prop_forge', exactTokens: ['prop_forge', 'forge', 'anvil'], containsPatterns: [/forge|anvil/] },
    { logicalKey: 'prop_jar', exactTokens: ['prop_jar', 'jar', 'pot'], containsPatterns: [/^jar$|house_?jar/] },
    { logicalKey: 'prop_coconut', exactTokens: ['prop_coconut', 'coconut'], containsPatterns: [/coconut/] },
    { logicalKey: 'prop_rock', exactTokens: ['prop_rock', 'rock', 'boulder'], containsPatterns: [/^rock$|boulder/] },

    // NPCs
    { logicalKey: 'npc_crystal', exactTokens: ['npc_crystal', 'crystalized_npc', 'npc_prison'], containsPatterns: [/npc.*crystal|crystal.*npc/] },
    { logicalKey: 'npc_townsfolk', exactTokens: ['npc_townsfolk', 'townsfolk', 'familly1', 'npc_villager'], containsPatterns: [/townsfolk|familly/] },
    { logicalKey: 'npc_blacksmith', exactTokens: ['npc_blacksmith', 'blacksmith'], containsPatterns: [/blacksmith/] },
    { logicalKey: 'npc_merchant', exactTokens: ['npc_merchant', 'merchant', 'mercanthub'], containsPatterns: [/mercant|merchant/] },
    { logicalKey: 'npc_bard', exactTokens: ['npc_bard', 'bard'], containsPatterns: [/(^|_)bard($|_)/] },
    { logicalKey: 'npc_healer', exactTokens: ['npc_healer', 'healer'], containsPatterns: [/healer/] },
    { logicalKey: 'npc_scarab_collector', exactTokens: ['npc_scarab_collector', 'scarabcollector'], containsPatterns: [/scarab_?collector/] },

    // Pickups
    { logicalKey: 'pickup_hp', exactTokens: ['pickup_hp', 'hp_pickup', 'heart_pickup', 'hpdrop'], containsPatterns: [/(pickup|drop).*(hp|heart)/] },
    { logicalKey: 'pickup_energy', exactTokens: ['pickup_energy', 'energy_pickup', 'energydrop'], containsPatterns: [/(pickup|drop).*energy/] },
    { logicalKey: 'pickup_xp', exactTokens: ['pickup_xp', 'xp_pickup', 'xpcrystal'], containsPatterns: [/(pickup|drop).*xp|xp_?crystal/] },
    { logicalKey: 'pickup_supercrystal', exactTokens: ['pickup_supercrystal', 'supercrystal', 'super_crystal'], containsPatterns: [/super_?crystal/] },
    { logicalKey: 'pickup_scarab', exactTokens: ['pickup_scarab', 'scarab_pickup', 'scarab'], containsPatterns: [/pickup.*scarab|^scarab$/] },
    { logicalKey: 'pickup_gun', exactTokens: ['pickup_gun', 'gun_pickup', 'bulletnumber_pickup'], containsPatterns: [/pickup.*gun|gun_?upgrade/] },
    { logicalKey: 'pickup_skill', exactTokens: ['pickup_skill', 'skill_pickup'], containsPatterns: [/pickup.*skill/] },
    { logicalKey: 'pickup_power', exactTokens: ['pickup_power', 'power_pickup'], containsPatterns: [/pickup.*power/] },
    { logicalKey: 'pickup_module', exactTokens: ['pickup_module', 'module_pickup'], containsPatterns: [/pickup.*module/] },
    { logicalKey: 'pickup_key', exactTokens: ['pickup_key', 'key_pickup', 'dungeon_key'], containsPatterns: [/pickup.*key|dungeon_?key/] },
    { logicalKey: 'pickup_lore', exactTokens: ['pickup_lore', 'lore_pickup', 'lore_tablet'], containsPatterns: [/pickup.*lore|lore_?tablet/] },
    { logicalKey: 'pickup_map', exactTokens: ['pickup_map', 'map_pickup', 'map_fragment'], containsPatterns: [/pickup.*map|map_?fragment/] },

    // FX
    { logicalKey: 'fx_shadow_soft', exactTokens: ['fx_shadow_soft', 'shadow_soft', 'shadow'], containsPatterns: [/shadow_?soft/] },
    { logicalKey: 'fx_light_radial', exactTokens: ['fx_light_radial', 'light_radial', 'point_light'], containsPatterns: [/light_?radial|point_?light/] },
    { logicalKey: 'fx_ring_shockwave', exactTokens: ['fx_ring_shockwave', 'ring_shockwave', 'shockwave'], containsPatterns: [/shockwave/] },
    { logicalKey: 'fx_particle_soft', exactTokens: ['fx_particle_soft', 'particle_soft', 'particle'], containsPatterns: [/particle_?soft/] },
  ];

  // Dynamically generate exact + regex alias rules for all 20 active enemy families x 3 tiers
  for (const family of ACTIVE_ENEMY_FAMILY_IDS) {
    const low = family.toLowerCase();
    for (const tier of [1, 2, 3] as const) {
      rules.push({
        logicalKey: `enemy_${family}_t${tier}`,
        exactTokens: [
          `enemy_${low}_t${tier}`,
          `${low}_t${tier}`,
          `${low}${tier}`,
          `enemy_${low}_${tier}`,
          ...(tier === 1 ? [`enemy_${low}`, low] : []),
        ],
        containsPatterns: [
          new RegExp(`(^|_)${low}(_|)(t|tier)?${tier}($|_)`),
        ],
      });
    }
  }

  return rules;
}

const SPRITE_ALIAS_RULES: readonly AliasRule[] = buildSpriteAliasRules();
const BUILTIN_KEY_SET = new Set<string>(BUILTIN_SPRITE_KEYS);

const EXACT_ALIAS_MAP: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const key of BUILTIN_SPRITE_KEYS) {
    map.set(key.toLowerCase(), key);
    map.set(normalizeToken(key), key);
    map.set(compactToken(key), key);
  }
  for (const rule of SPRITE_ALIAS_RULES) {
    for (const tok of rule.exactTokens) {
      if (!map.has(tok)) map.set(tok, rule.logicalKey);
      const compact = compactToken(tok);
      if (compact && !map.has(compact)) map.set(compact, rule.logicalKey);
    }
  }
  return map;
})();

/**
 * Pure helper mapping any extracted retail sprite or texture filename/name
 * to a logical Krunked sprite key (or `null` if unmatched).
 */
export function resolveLogicalSpriteKey(rawName: string): string | null {
  if (!rawName) return null;
  if (BUILTIN_KEY_SET.has(rawName)) return rawName;

  const trimmed = rawName.replace(/\.[a-z0-9]+$/i, '');
  if (BUILTIN_KEY_SET.has(trimmed)) return trimmed;

  const lower = trimmed.toLowerCase();
  const exactLower = EXACT_ALIAS_MAP.get(lower);
  if (exactLower) return exactLower;

  const norm = normalizeToken(trimmed);
  const exactNorm = EXACT_ALIAS_MAP.get(norm);
  if (exactNorm) return exactNorm;

  const compact = compactToken(trimmed);
  const exactCompact = EXACT_ALIAS_MAP.get(compact);
  if (exactCompact) return exactCompact;

  for (const rule of SPRITE_ALIAS_RULES) {
    if (!rule.containsPatterns) continue;
    for (const pattern of rule.containsPatterns) {
      if (pattern.test(norm)) return rule.logicalKey;
    }
  }

  return null;
}

/**
 * Builds logical sprite bindings from a normalized manifest (pure & Node-testable!).
 */
export function mapManifestToSpriteBindings(
  bundle: NormalizedManifestBundle,
): Record<string, CustomPackSpriteBinding> {
  const bindings: Record<string, CustomPackSpriteBinding> = {};
  const priority = new Map<string, number>();

  const tryBind = (
    logicalKey: string,
    score: number,
    binding: CustomPackSpriteBinding,
  ): void => {
    const prev = priority.get(logicalKey) ?? -1;
    if (score > prev) {
      priority.set(logicalKey, score);
      bindings[logicalKey] = binding;
    }
  };

  // Pass 1: Sprite entries referencing decoded textures
  for (const sprite of bundle.manifest.sprites) {
    const logicalKey = resolveLogicalSpriteKey(sprite.name);
    if (!logicalKey) continue;

    const texPathIdStr = bundle.spriteTexturePathIdStr.get(sprite) ?? String(sprite.texturePathId ?? 0);
    const tex =
      (sprite.sourceFile
        ? bundle.textureByPathId.get(`${sprite.sourceFile}:${texPathIdStr}`)
        : undefined) ?? bundle.textureByPathId.get(texPathIdStr);
    if (!tex || !tex.decoded || !tex.relativePath) continue;

    const rectW = Math.max(1, Math.round(sprite.rect.w || tex.width));
    const rectH = Math.max(1, Math.round(sprite.rect.h || tex.height));
    const rawX = Math.max(0, Math.round(sprite.rect.x));
    const rawY = Math.max(0, Math.round(sprite.rect.y));
    const canvasY =
      bundle.unityBottomUpRects && tex.height > 0
        ? Math.max(0, Math.min(tex.height - rectH, tex.height - (rawY + rectH)))
        : Math.max(0, Math.min(Math.max(0, tex.height - rectH), rawY));

    const isExact = sprite.name === logicalKey || sprite.name.toLowerCase() === logicalKey.toLowerCase();
    tryBind(logicalKey, isExact ? 100 : 75, {
      logicalKey,
      sourceSpriteName: sprite.name,
      textureRelativePath: tex.relativePath,
      cropRect: { x: rawX, y: canvasY, w: rectW, h: rectH },
      pivot: sprite.pivot,
      ppu: sprite.pixelsToUnits > 0 ? sprite.pixelsToUnits : SPRITE_PPU,
    });
  }

  // Pass 2: Direct decoded textures (also supports loose user-crafted PNG custom packs!)
  for (const tex of bundle.manifest.textures) {
    if (!tex.decoded || !tex.relativePath) continue;
    const baseName = tex.relativePath.split('/').pop() ?? tex.name;
    const logicalKey = resolveLogicalSpriteKey(tex.name) ?? resolveLogicalSpriteKey(baseName);
    if (!logicalKey) continue;

    const isExact =
      tex.name === logicalKey ||
      baseName.replace(/\.[a-z0-9]+$/i, '').toLowerCase() === logicalKey.toLowerCase();
    tryBind(logicalKey, isExact ? 95 : 50, {
      logicalKey,
      sourceSpriteName: tex.name,
      textureRelativePath: tex.relativePath,
      cropRect: {
        x: 0,
        y: 0,
        w: Math.max(1, tex.width),
        h: Math.max(1, tex.height),
      },
      pivot: { x: 0.5, y: 0.5 },
      ppu: SPRITE_PPU,
    });
  }

  return bindings;
}

// ============================================================================
// 4. Browser Image & Audio Helpers
// ============================================================================

function loadHtmlImage(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function buildAudioLookup(
  manifest: AssetManifest,
  resolveUrl: (relativePath: string) => string | null,
): { entries: Record<string, CustomPackAudioBinding>; decodedCount: number } {
  const entries: Record<string, CustomPackAudioBinding> = {};
  let decodedCount = 0;

  for (const item of manifest.audio) {
    const url =
      item.audioFallback === 'decoded' && item.decodedPath
        ? resolveUrl(item.decodedPath)
        : null;
    if (url) decodedCount++;
    const binding: CustomPackAudioBinding = { entry: item, url };
    entries[item.name] = binding;
    const lower = item.name.toLowerCase();
    if (!(lower in entries)) entries[lower] = binding;
    const norm = normalizeToken(item.name);
    if (norm && !(norm in entries)) entries[norm] = binding;
  }

  return { entries, decodedCount };
}

async function hydrateBindingsWithImages(
  rawBindings: Record<string, CustomPackSpriteBinding>,
  resolveTextureUrl: (relativePath: string) => string | null,
): Promise<{
  sprites: Record<string, CustomPackSpriteBinding>;
  textures: Record<string, HTMLImageElement>;
}> {
  const neededPaths = new Set<string>();
  for (const b of Object.values(rawBindings)) {
    neededPaths.add(b.textureRelativePath);
  }

  const textures: Record<string, HTMLImageElement> = {};
  await Promise.all(
    Array.from(neededPaths).map(async (relPath) => {
      const url = resolveTextureUrl(relPath);
      if (!url) return;
      const img = await loadHtmlImage(url);
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        textures[relPath] = img;
      }
    }),
  );

  const sprites: Record<string, CustomPackSpriteBinding> = {};
  for (const [key, b] of Object.entries(rawBindings)) {
    const img = textures[b.textureRelativePath];
    if (!img) continue;
    const w = b.cropRect.w > 1 ? Math.min(b.cropRect.w, img.naturalWidth) : img.naturalWidth;
    const h = b.cropRect.h > 1 ? Math.min(b.cropRect.h, img.naturalHeight) : img.naturalHeight;
    const x = Math.max(0, Math.min(img.naturalWidth - w, b.cropRect.x));
    const y = Math.max(0, Math.min(img.naturalHeight - h, b.cropRect.y));
    sprites[key] = {
      ...b,
      cropRect: { x, y, w, h },
      image: img,
    };
  }

  return { sprites, textures };
}

// ============================================================================
// 5. Vite Dev Middleware Probe (Silent 404 Handling)
// ============================================================================

/**
 * Probes Vite dev/preview middleware at `/__minishoot_pack__/manifest.json`
 * without ever throwing on 404, offline environments, or SPA HTML fallback.
 */
export async function probeDevMiddlewarePack(
  mountPrefix: string = LOCAL_PACK_MOUNT_PREFIX,
): Promise<LoadedCustomPack | null> {
  if (typeof fetch !== 'function') return null;

  const prefix = mountPrefix.endsWith('/') ? mountPrefix : `${mountPrefix}/`;
  let rawJson: unknown;
  try {
    const res = await fetch(`${prefix}manifest.json`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.trimStart().startsWith('{')) return null;
    rawJson = JSON.parse(text);
  } catch {
    return null;
  }

  const bundle = normalizeRawManifest(rawJson);
  if (!bundle) return null;

  const rawBindings = mapManifestToSpriteBindings(bundle);
  const resolveUrl = (relPath: string): string =>
    `${prefix}${normalizeRelativePath(relPath)
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;

  const { sprites, textures } = await hydrateBindingsWithImages(rawBindings, resolveUrl);
  const { entries: audioEntries, decodedCount: decodedAudioCount } = buildAudioLookup(
    bundle.manifest,
    resolveUrl,
  );

  return {
    source: 'dev_middleware',
    sourceLabel: 'Local Dev Pack (/__minishoot_pack__)',
    loadedAtIso: new Date().toISOString(),
    manifest: bundle.manifest,
    sprites,
    textures,
    audioEntries,
    mappedSpriteCount: Object.keys(sprites).length,
    decodedAudioCount,
    dispose: () => {
      // Middleware URLs are HTTP paths; no blob URLs to revoke.
    },
  };
}

// ============================================================================
// 6. IndexedDB Persistence (`krunked_minishoot_custom_pack_v1`)
// ============================================================================

interface StoredPackMetaRecord {
  readonly id: string;
  readonly sourceLabel: string;
  readonly savedAtIso: string;
  readonly rawManifest: unknown;
}

interface StoredPackBlobRecord {
  readonly path: string;
  readonly blob: Blob;
  readonly mimeType: string;
}

function isIndexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openCustomPackDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CUSTOM_PACK_DB_NAME, CUSTOM_PACK_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_BLOBS)) {
          db.createObjectStore(STORE_BLOBS, { keyPath: 'path' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function savePackToIndexedDb(
  sourceLabel: string,
  rawManifest: unknown,
  blobsByPath: ReadonlyMap<string, Blob>,
): Promise<boolean> {
  const db = await openCustomPackDb();
  if (!db) return false;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
      const metaStore = tx.objectStore(STORE_META);
      const blobStore = tx.objectStore(STORE_BLOBS);

      metaStore.clear();
      blobStore.clear();

      const meta: StoredPackMetaRecord = {
        id: META_CURRENT_KEY,
        sourceLabel,
        savedAtIso: new Date().toISOString(),
        rawManifest,
      };
      metaStore.put(meta);

      for (const [relPath, blob] of blobsByPath.entries()) {
        const rec: StoredPackBlobRecord = {
          path: relPath,
          blob,
          mimeType: blob.type || 'application/octet-stream',
        };
        blobStore.put(rec);
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
    });
    return true;
  } catch {
    return false;
  } finally {
    db.close();
  }
}

export async function clearCachedCustomPack(): Promise<void> {
  const db = await openCustomPackDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
      tx.objectStore(STORE_META).clear();
      tx.objectStore(STORE_BLOBS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore cleanup errors in restricted environments
  } finally {
    db.close();
  }
}

async function hydrateBlobPack(
  source: CustomPackSourceKind,
  sourceLabel: string,
  rawManifest: unknown,
  blobsByPath: ReadonlyMap<string, Blob>,
): Promise<LoadedCustomPack | null> {
  const bundle = normalizeRawManifest(rawManifest);
  if (!bundle) return null;

  const objectUrls: string[] = [];
  const urlCache = new Map<string, string>();
  const lowerBlobMap = new Map<string, Blob>();
  for (const [p, blob] of blobsByPath.entries()) {
    lowerBlobMap.set(p.toLowerCase(), blob);
  }

  const resolveBlobUrl = (relPath: string): string | null => {
    const norm = normalizeRelativePath(relPath);
    const existing = urlCache.get(norm);
    if (existing) return existing;

    const blob = blobsByPath.get(norm) ?? lowerBlobMap.get(norm.toLowerCase());
    if (!blob || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return null;
    }
    const url = URL.createObjectURL(blob);
    objectUrls.push(url);
    urlCache.set(norm, url);
    return url;
  };

  const rawBindings = mapManifestToSpriteBindings(bundle);
  const { sprites, textures } = await hydrateBindingsWithImages(rawBindings, resolveBlobUrl);
  const { entries: audioEntries, decodedCount: decodedAudioCount } = buildAudioLookup(
    bundle.manifest,
    resolveBlobUrl,
  );

  let disposed = false;
  return {
    source,
    sourceLabel,
    loadedAtIso: new Date().toISOString(),
    manifest: bundle.manifest,
    sprites,
    textures,
    audioEntries,
    mappedSpriteCount: Object.keys(sprites).length,
    decodedAudioCount,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        for (const u of objectUrls) {
          try {
            URL.revokeObjectURL(u);
          } catch {
            // Ignore revoke failures
          }
        }
      }
      objectUrls.length = 0;
      urlCache.clear();
    },
  };
}

export async function loadCachedCustomPack(): Promise<LoadedCustomPack | null> {
  const db = await openCustomPackDb();
  if (!db) return null;
  try {
    const { meta, blobs } = await new Promise<{
      meta: StoredPackMetaRecord | null;
      blobs: Map<string, Blob>;
    }>((resolve) => {
      const tx = db.transaction([STORE_META, STORE_BLOBS], 'readonly');
      const metaReq = tx.objectStore(STORE_META).get(META_CURRENT_KEY);
      const blobsReq = tx.objectStore(STORE_BLOBS).getAll();
      let metaRes: StoredPackMetaRecord | null = null;
      const blobMap = new Map<string, Blob>();

      metaReq.onsuccess = () => {
        metaRes = (metaReq.result as StoredPackMetaRecord | undefined) ?? null;
      };
      blobsReq.onsuccess = () => {
        const list = (blobsReq.result as StoredPackBlobRecord[] | undefined) ?? [];
        for (const item of list) {
          if (item?.path && item.blob) {
            blobMap.set(normalizeRelativePath(item.path), item.blob);
          }
        }
      };
      tx.oncomplete = () => resolve({ meta: metaRes, blobs: blobMap });
      tx.onerror = () => resolve({ meta: null, blobs: new Map() });
      tx.onabort = () => resolve({ meta: null, blobs: new Map() });
    });

    if (!meta || !meta.rawManifest) return null;
    return await hydrateBlobPack('indexeddb', meta.sourceLabel, meta.rawManifest, blobs);
  } catch {
    return null;
  } finally {
    db.close();
  }
}

// ============================================================================
// 7. Client-Side Folder Upload & File System Access Directory Picker
// ============================================================================

export interface LoadFilesOptions {
  readonly persist?: boolean;
  readonly sourceLabel?: string;
}

const IMAGE_EXT_RE = /\.(png|webp|jpg|jpeg)$/i;
const AUDIO_EXT_RE = /\.(wav|ogg|mp3)$/i;

interface CollectedPackFile {
  readonly relativePath: string;
  readonly file: File;
}

function stripCommonRootFolder(entries: readonly CollectedPackFile[]): CollectedPackFile[] {
  if (entries.length === 0) return [];
  const segments = entries.map((e) => normalizeRelativePath(e.relativePath).split('/'));
  const hasSlash = segments.every((parts) => parts.length >= 2);
  if (!hasSlash) {
    return entries.map((e) => ({
      relativePath: normalizeRelativePath(e.relativePath),
      file: e.file,
    }));
  }
  const firstRoot = segments[0][0];
  const sameRoot = segments.every((parts) => parts[0] === firstRoot);
  if (!sameRoot) {
    return entries.map((e) => ({
      relativePath: normalizeRelativePath(e.relativePath),
      file: e.file,
    }));
  }
  return entries.map((e, idx) => ({
    relativePath: segments[idx].slice(1).join('/'),
    file: e.file,
  }));
}

function synthesizeManifestFromFiles(entries: readonly CollectedPackFile[]): AssetManifest {
  const textures: AssetTextureEntry[] = [];
  const audio: AssetAudioEntry[] = [];
  let idCounter = 1;

  for (const { relativePath } of entries) {
    const baseName = (relativePath.split('/').pop() ?? relativePath).replace(/\.[a-z0-9]+$/i, '');
    if (IMAGE_EXT_RE.test(relativePath)) {
      textures.push({
        name: baseName,
        pathId: idCounter++,
        sourceFile: 'custom-folder',
        width: 0,
        height: 0,
        format: 4,
        formatName: 'RGBA32',
        decoded: true,
        relativePath,
      });
    } else if (AUDIO_EXT_RE.test(relativePath)) {
      audio.push({
        name: baseName,
        pathId: idCounter++,
        sourceFile: 'custom-folder',
        channels: 2,
        frequency: 44100,
        duration: 0,
        audioFallback: 'decoded',
        decodedPath: relativePath,
      });
    }
  }

  return {
    schemaVersion: 1,
    generatedAtIso: new Date().toISOString(),
    gameVersion: 'custom-folder',
    textureCount: textures.length,
    decodedTextureCount: textures.length,
    spriteCount: 0,
    audioCount: audio.length,
    audioFallbackCount: 0,
    textures,
    sprites: [],
    audio,
  };
}

/**
 * Loads a Custom Pack from an uploaded `FileList` or `File[]` (from `<input webkitdirectory>`,
 * drag-and-drop, or `showDirectoryPicker`), parses `manifest.json` + PNG/audio blobs,
 * and persists them into IndexedDB (`krunked_minishoot_custom_pack_v1`).
 */
export async function loadCustomPackFromFiles(
  files: FileList | readonly File[],
  options: LoadFilesOptions = {},
): Promise<LoadedCustomPack | null> {
  const list = Array.from(files);
  if (list.length === 0) return null;

  const rawCollected: CollectedPackFile[] = list.map((file) => {
    const rel =
      typeof (file as File & { webkitRelativePath?: string }).webkitRelativePath === 'string' &&
      (file as File & { webkitRelativePath?: string }).webkitRelativePath!.length > 0
        ? (file as File & { webkitRelativePath?: string }).webkitRelativePath!
        : file.name;
    return { relativePath: rel, file };
  });

  const normalized = stripCommonRootFolder(rawCollected);
  let manifestEntry: CollectedPackFile | undefined;
  const blobsByPath = new Map<string, Blob>();

  for (const item of normalized) {
    const lower = item.relativePath.toLowerCase();
    if (lower === 'manifest.json' || (!manifestEntry && lower.endsWith('/manifest.json'))) {
      manifestEntry = item;
    } else if (IMAGE_EXT_RE.test(lower) || AUDIO_EXT_RE.test(lower)) {
      blobsByPath.set(item.relativePath, item.file);
    }
  }

  let rawManifest: unknown = null;
  if (manifestEntry) {
    try {
      const text = await manifestEntry.file.text();
      rawManifest = JSON.parse(text);
    } catch {
      rawManifest = null;
    }
  }
  if (!rawManifest) {
    rawManifest = synthesizeManifestFromFiles(normalized);
  }

  const label = options.sourceLabel ?? 'Custom Folder Pack';
  const loaded = await hydrateBlobPack('folder_upload', label, rawManifest, blobsByPath);
  if (!loaded) return null;

  if (options.persist !== false) {
    // Store only blobs referenced by mapped textures or decoded audio (or all custom folder images)
    const blobsToPersist = new Map<string, Blob>();
    for (const binding of Object.values(loaded.sprites)) {
      const b = blobsByPath.get(binding.textureRelativePath);
      if (b) blobsToPersist.set(binding.textureRelativePath, b);
    }
    for (const audio of Object.values(loaded.audioEntries)) {
      if (audio.entry.decodedPath) {
        const b = blobsByPath.get(audio.entry.decodedPath);
        if (b) blobsToPersist.set(audio.entry.decodedPath, b);
      }
    }
    // If no sprites matched yet, preserve small loose blobs up to 64 files so user edits aren't lost
    if (blobsToPersist.size === 0) {
      let count = 0;
      for (const [p, b] of blobsByPath.entries()) {
        if (count++ >= 64) break;
        blobsToPersist.set(p, b);
      }
    }
    await savePackToIndexedDb(label, rawManifest, blobsToPersist);
  }

  return loaded;
}

interface FsDirectoryHandleLike {
  readonly kind: 'directory';
  readonly name: string;
  entries(): AsyncIterableIterator<[string, FsHandleLike]>;
}

interface FsFileHandleLike {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
}

type FsHandleLike = FsDirectoryHandleLike | FsFileHandleLike;

async function collectFilesFromDirectoryHandle(
  dirHandle: FsDirectoryHandleLike,
  prefix: string,
  out: CollectedPackFile[],
): Promise<void> {
  for await (const [name, handle] of dirHandle.entries()) {
    const rel = prefix ? `${prefix}/${name}` : name;
    if (handle.kind === 'directory') {
      await collectFilesFromDirectoryHandle(handle, rel, out);
    } else if (handle.kind === 'file') {
      const lower = name.toLowerCase();
      if (lower === 'manifest.json' || IMAGE_EXT_RE.test(lower) || AUDIO_EXT_RE.test(lower)) {
        const file = await handle.getFile();
        out.push({ relativePath: rel, file });
      }
    }
  }
}

function pickDirectoryViaHiddenInput(): Promise<File[] | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.opacity = '0';

    let settled = false;
    const finish = (result: File[] | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(result);
    };

    input.addEventListener('change', () => {
      const files = input.files ? Array.from(input.files) : [];
      finish(files.length > 0 ? files : null);
    });
    input.addEventListener('cancel', () => finish(null));

    document.body.appendChild(input);
    input.click();
  });
}

/**
 * Prompts the user to select an extracted `.minishoot-assets` or custom art pack folder.
 * Uses File System Access API (`window.showDirectoryPicker`) when supported, falling back
 * to `<input type="file" webkitdirectory>` across all other browsers.
 */
export async function pickCustomPackDirectory(): Promise<LoadedCustomPack | null> {
  if (typeof window === 'undefined') return null;

  const pickerWin = window as Window & {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FsDirectoryHandleLike>;
  };

  if (typeof pickerWin.showDirectoryPicker === 'function') {
    try {
      const dirHandle = await pickerWin.showDirectoryPicker({ mode: 'read' });
      const collected: CollectedPackFile[] = [];
      await collectFilesFromDirectoryHandle(dirHandle, '', collected);
      if (collected.length === 0) return null;

      // Wrap collected files into synthetic relative-path File views via loadCustomPackFromFiles
      const blobsByPath = new Map<string, Blob>();
      let rawManifest: unknown = null;
      for (const item of collected) {
        const norm = normalizeRelativePath(item.relativePath);
        if (norm.toLowerCase() === 'manifest.json') {
          try {
            rawManifest = JSON.parse(await item.file.text());
          } catch {
            rawManifest = null;
          }
        } else {
          blobsByPath.set(norm, item.file);
        }
      }
      if (!rawManifest) {
        rawManifest = synthesizeManifestFromFiles(collected);
      }

      const label = `Custom Pack (${dirHandle.name})`;
      const loaded = await hydrateBlobPack('folder_upload', label, rawManifest, blobsByPath);
      if (loaded) {
        const blobsToPersist = new Map<string, Blob>();
        for (const binding of Object.values(loaded.sprites)) {
          const b = blobsByPath.get(binding.textureRelativePath);
          if (b) blobsToPersist.set(binding.textureRelativePath, b);
        }
        for (const audio of Object.values(loaded.audioEntries)) {
          if (audio.entry.decodedPath) {
            const b = blobsByPath.get(audio.entry.decodedPath);
            if (b) blobsToPersist.set(audio.entry.decodedPath, b);
          }
        }
        await savePackToIndexedDb(label, rawManifest, blobsToPersist);
      }
      return loaded;
    } catch (err) {
      // User cancelled picker -> return null silently
      if (err instanceof DOMException && err.name === 'AbortError') {
        return null;
      }
      // Fall through to <input webkitdirectory> if showDirectoryPicker was blocked
    }
  }

  const picked = await pickDirectoryViaHiddenInput();
  if (!picked || picked.length === 0) return null;
  return loadCustomPackFromFiles(picked, { persist: true });
}

export function summarizeCustomPack(pack: LoadedCustomPack | null): CustomPackSummary {
  if (!pack) {
    return {
      available: false,
      source: null,
      sourceLabel: null,
      textureCount: 0,
      decodedTextureCount: 0,
      spriteCount: 0,
      mappedSpriteCount: 0,
      audioCount: 0,
      decodedAudioCount: 0,
    };
  }
  return {
    available: true,
    source: pack.source,
    sourceLabel: pack.sourceLabel,
    textureCount: pack.manifest.textureCount,
    decodedTextureCount: pack.manifest.decodedTextureCount,
    spriteCount: pack.manifest.spriteCount,
    mappedSpriteCount: pack.mappedSpriteCount,
    audioCount: pack.manifest.audioCount,
    decodedAudioCount: pack.decodedAudioCount,
  };
}

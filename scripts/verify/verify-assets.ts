#!/usr/bin/env node
/**
 * GATE A — Asset, Oracle, Taste & IP Hygiene Verification (`scripts/verify/verify-assets.ts`)
 *
 * Tracked for GitHub Actions CI & local developer verification.
 * - Always validates: Built-In 167-sprite Gouache Atlas coverage & non-overlapping packing,
 *   all 62 SFX & 35 MusicClips, all 26 Biome Post-FX profiles & 5 Water Reflection colors,
 *   localization & clean Krunked branding, full quantitative mechanic parity constants,
 *   TASTE_NOTES automated invariants, and strict IP Firewall (git ls-files + dist/).
 * - When local `.minishoot-assets/oracle.json` & `.minishoot-assets/manifest.json` exist
 *   (or `--pack-dir <dir>` is supplied), additionally runs full extracted-oracle cross-checks,
 *   CustomPackLoader sprite-binding checks, and verified FSB5 procedural audio fallback checks.
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  ACHIEVEMENT_IDS,
  ACTIVE_ENEMY_FAMILY_IDS,
  ARENA_BOSS_STAGE_INDEXES,
  ARENA_MEDALS_PER_STAGE,
  ARENA_STAGE_COUNT,
  FIXED_DT,
  GRID_CELL_SIZE,
  MAP_REGION_IDS,
  MODULE_IDS,
  NPC_IDS,
  POSTFX_BIOME_IDS,
  POWER_IDS,
  RACE_MUSIC_LOOP_SECONDS,
  SCENE_IDS,
  SIM_HZ,
  SKILL_IDS,
  SPENDABLE_STAT_IDS,
  SPENDABLE_STAT_SPECS,
  SPRITE_PPU,
  SR_LAYERS,
  TOTAL_ENERGY_PICKUPS,
  TOTAL_HP_PICKUPS,
  TOTAL_PORTAL_COUNT,
  TOTAL_SHOP_SCARABS,
  TOTAL_SHOP_SUPER_CRYSTALS,
  TOTAL_SPENDABLE_SP,
  WATER_REFLECTION_COLORS,
  WATER_TYPE_IDS,
  type BulletKind,
  type DestructibleEntity,
  type EnemyEntity,
  type NpcEntity,
  type PickupKind,
} from '../../src/contracts';
import {
  ALL_ACHIEVEMENT_LIST,
  ALL_BIOME_POSTFX_LIST,
  ALL_WORLD_SCENES,
  ARENA_METADATA,
  ARENA_STAGES,
  BIOME_POSTFX_PROFILES,
  BOSS_DEFS,
  ENEMY_ARCHETYPES,
  GAME_SUBTITLE,
  GAME_TITLE,
  LORE_TABLET_ENTRIES,
  MODULE_COPY,
  NPC_NAMES,
  POWER_COPY,
  RACE_COURSES,
  REGION_NAMES,
  SCENE_NAMES,
  SHOP_ECONOMY_TOTALS,
  SHOP_ITEMS,
  SHOP_MERCHANT_NPCS,
  SKILL_COPY,
  UI_STRINGS,
  WORLD_SCENES,
} from '../../src/data';
import {
  BUILTIN_SPRITE_KEYS,
  BUILTIN_SPRITE_SPECS,
  HERO_DASH_FRAME_DIMENSIONS,
  MAX_WEBGL2_SAFE_ATLAS_HEIGHT,
  computeBuiltinAtlasLayout,
} from '../../src/assets/ProceduralGouacheAtlas';
import {
  mapManifestToSpriteBindings,
  normalizeRawManifest,
} from '../../src/assets/CustomPackLoader';
import {
  ALL_MUSIC_CLIP_IDS,
  ALL_SFX_IDS,
  BIOME_MUSIC_CLIP_MAP,
  MUSIC_MANIFEST,
  SFX_MANIFEST,
  TOWN_LOOP_SECONDS,
  createManifestAudioResolver,
} from '../../src/audio/soundManifest';
import { PROCEDURAL_MUSIC_TRACKS } from '../../src/audio/ProceduralMusic';
import { AxisBaselineCalibrator } from '../../src/input/AxisBaselineCalibrator';
import { TouchOverlayController } from '../../src/input/TouchOverlayController';
import {
  normalizeAtlasRegions,
  resolveBossRegion,
  resolveBulletSpriteKey,
  resolveDestructibleSpriteKey,
  resolveEnemyRegion,
  resolveNpcSpriteKey,
  resolvePickupSpriteKey,
  resolvePlayerShipRegion,
} from '../../src/render/SpriteBatch';

interface CheckResult {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

const results: CheckResult[] = [];
const failures: string[] = [];

function check(name: string, condition: boolean, detail: string): void {
  results.push({ name, ok: condition, detail });
  if (!condition) {
    failures.push(`[FAIL] ${name}: ${detail}`);
  }
}

function stripTsComments(source: string): string {
  // Remove block comments and line comments cleanly while preserving string literals
  let out = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (inSingle) {
      out += ch;
      if (ch === '\\' && i + 1 < source.length) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i++;
      continue;
    }
    if (inDouble) {
      out += ch;
      if (ch === '\\' && i + 1 < source.length) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i++;
      continue;
    }
    if (inTemplate) {
      out += ch;
      if (ch === '\\' && i + 1 < source.length) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '`') inTemplate = false;
      i++;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '`') inTemplate = true;

    out += ch;
    i++;
  }
  return out;
}

function walkFiles(dir: string, exts: readonly string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  const stack = [dir];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    for (const entry of fs.readdirSync(curr, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') {
        continue;
      }
      const full = path.join(curr, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (exts.length === 0 || exts.some((e) => entry.name.endsWith(e))) {
        files.push(full);
      }
    }
  }
  return files;
}

function parsePackDirArg(argv: readonly string[]): string {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--pack-dir' && argv[i + 1]) {
      return path.resolve(argv[i + 1]);
    }
    if (argv[i].startsWith('--pack-dir=')) {
      return path.resolve(argv[i].slice('--pack-dir='.length));
    }
  }
  return path.resolve(process.cwd(), '.minishoot-assets');
}

// ============================================================================
// 1. Built-In 167-Sprite Gouache Atlas & Renderer Key Resolution
// ============================================================================

function verifySpriteCatalogAndAtlas(): void {
  const keySet = new Set(BUILTIN_SPRITE_KEYS);
  check(
    'Built-in sprite catalog count & uniqueness',
    BUILTIN_SPRITE_KEYS.length === 167 && keySet.size === 167 && BUILTIN_SPRITE_SPECS.length === 167,
    `keys=${BUILTIN_SPRITE_KEYS.length}, unique=${keySet.size}, specs=${BUILTIN_SPRITE_SPECS.length}`,
  );

  // Verify deterministic shelf packing & zero overlap
  const layout = computeBuiltinAtlasLayout();
  let overlapCount = 0;
  let outOfBoundsCount = 0;
  for (let i = 0; i < layout.placements.length; i++) {
    const a = layout.placements[i];
    if (
      a.x < layout.padding ||
      a.y < layout.padding ||
      a.x + a.spec.width + layout.padding > layout.width ||
      a.y + a.spec.height + layout.padding > layout.height
    ) {
      outOfBoundsCount++;
    }
    for (let j = i + 1; j < layout.placements.length; j++) {
      const b = layout.placements[j];
      if (
        a.x < b.x + b.spec.width + layout.padding &&
        a.x + a.spec.width + layout.padding > b.x &&
        a.y < b.y + b.spec.height + layout.padding &&
        a.y + a.spec.height + layout.padding > b.y
      ) {
        overlapCount++;
      }
    }
  }
  check(
    'Built-in Gouache Atlas packing (0 overlaps, WebGL2 safe)',
    layout.placements.length === 167 &&
      layout.height <= MAX_WEBGL2_SAFE_ATLAS_HEIGHT &&
      overlapCount === 0 &&
      outOfBoundsCount === 0,
    `${layout.width}x${layout.height}, packed=${layout.placements.length}, overlaps=${overlapCount}, oob=${outOfBoundsCount}`,
  );

  // Build normalized region map identical to WebGL2DioramaRenderer
  const fakeRegions: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const p of layout.placements) {
    fakeRegions[p.spec.key] = { x: p.x, y: p.y, w: p.spec.width, h: p.spec.height };
  }
  const regionMap = normalizeAtlasRegions({
    atlasCanvas: null,
    regions: fakeRegions,
    isCustomPack: false,
    version: 1,
  });

  // 7 Hero lean frames + 5 Dash barrel-roll frames (exact retail squash dims)
  const expectedDashDims = [
    [91, 87],
    [55, 89],
    [38, 89],
    [35, 89],
    [55, 89],
  ];
  const heroMissing: string[] = [];
  for (let lean = -3; lean <= 3; lean++) {
    if (!resolvePlayerShipRegion(regionMap, lean, false, 0)) {
      heroMissing.push(`lean_${lean}`);
    }
  }
  for (let d = 0; d < 5; d++) {
    if (!resolvePlayerShipRegion(regionMap, 0, true, d)) {
      heroMissing.push(`dash_${d}`);
    }
    const spec = HERO_DASH_FRAME_DIMENSIONS[d];
    if (!spec || spec.width !== expectedDashDims[d][0] || spec.height !== expectedDashDims[d][1]) {
      heroMissing.push(`dash_dim_${d}`);
    }
  }
  for (const extra of ['ship_spirit_aura', 'thruster_base', 'thruster_boost', 'ally_drone']) {
    if (!keySet.has(extra)) heroMissing.push(extra);
  }
  check(
    'Hero ship 7-frame lean + 5-frame dash squash + thruster/drone sprites',
    heroMissing.length === 0,
    heroMissing.length === 0 ? 'All 16 hero/companion sprites resolved' : `Missing: ${heroMissing.join(', ')}`,
  );

  // All 20 active enemy families x 3 tiers + Dungeon5BulletBlocker
  const enemyMissing: string[] = [];
  for (const family of ACTIVE_ENEMY_FAMILY_IDS) {
    for (const tier of [1, 2, 3] as const) {
      const dummyEnemy = { family, tier } as EnemyEntity;
      if (!keySet.has(`enemy_${family}_t${tier}`) || !resolveEnemyRegion(regionMap, dummyEnemy)) {
        enemyMissing.push(`enemy_${family}_t${tier}`);
      }
    }
  }
  const blockerOk =
    keySet.has('enemy_Dungeon5BulletBlocker') &&
    Boolean(resolveEnemyRegion(regionMap, { family: 'Dungeon5BulletBlocker', tier: 3 } as EnemyEntity));
  if (!blockerOk) enemyMissing.push('enemy_Dungeon5BulletBlocker');
  check(
    'Enemy sprite keys (20 families x 3 tiers + Dungeon5BulletBlocker)',
    enemyMissing.length === 0,
    enemyMissing.length === 0 ? 'All 61 enemy sprite keys resolved' : `Missing: ${enemyMissing.join(', ')}`,
  );

  // All 21 bosses + Boss4 Form 2 + parts + boss_dead_shrine
  const bossMissing: string[] = [];
  for (const boss of BOSS_DEFS) {
    const f1 = resolveBossRegion(regionMap, boss.id, 1);
    if (!f1) bossMissing.push(`${boss.id}:form1`);
    if (boss.hasSecondForm) {
      const f2 = resolveBossRegion(regionMap, boss.id, 2);
      if (!f2) bossMissing.push(`${boss.id}:form2`);
    }
  }
  for (const requiredBossKey of ['boss_Boss4_form2', 'boss_part_turret', 'boss_part_wing', 'boss_dead_shrine']) {
    if (!keySet.has(requiredBossKey)) bossMissing.push(requiredBossKey);
  }
  check(
    'Boss sprite keys (all 21 live bosses + Form 2 + parts + boss_dead_shrine)',
    bossMissing.length === 0,
    bossMissing.length === 0 ? `All ${BOSS_DEFS.length} bosses + Form2 + shrine resolved` : `Missing: ${bossMissing.join(', ')}`,
  );

  // All 10 bullet sprite keys across every BulletKind
  const allBulletKinds: readonly BulletKind[] = [
    'player_normal',
    'player_rage',
    'player_supershot',
    'player_supershot_extra',
    'player_primordial',
    'player_burst',
    'player_ally',
    'enemy_small',
    'enemy_medium',
    'enemy_big',
    'enemy_huge',
    'enemy_aimed',
    'enemy_dark',
    'enemy_death',
  ];
  const resolvedBulletKeys = new Set<string>();
  const bulletMissing: string[] = [];
  for (const kind of allBulletKinds) {
    const key = resolveBulletSpriteKey(kind);
    resolvedBulletKeys.add(key);
    if (!keySet.has(key)) bulletMissing.push(`${kind}->${key}`);
  }
  check(
    'Bullet sprite keys (all 10 bullet textures across 14 BulletKinds)',
    bulletMissing.length === 0 && resolvedBulletKeys.size === 10,
    `resolvedUnique=${resolvedBulletKeys.size}, missing=${bulletMissing.length}`,
  );

  // Pickups, NPCs, Destructibles & Biome Props
  const allPickupKinds: readonly PickupKind[] = [
    'HpShard',
    'EnergyCore',
    'BulletNumber',
    'Skill',
    'Power',
    'Module',
    'MapFragment',
    'LoreTablet',
    'DungeonKey',
    'BossKey',
    'CrystalBoss',
    'Scarab',
    'SuperCrystal',
    'XpCrystal',
    'HpDrop',
    'EnergyDrop',
  ];
  const pickupMissing = allPickupKinds.filter((k) => !keySet.has(resolvePickupSpriteKey(k).ext));
  const npcMissing: string[] = [];
  for (const scene of ALL_WORLD_SCENES) {
    for (const npc of scene.npcs) {
      const freeKey = resolveNpcSpriteKey({ id: npc.id, role: npc.role, crystalized: false } as NpcEntity).ext;
      const crysKey = resolveNpcSpriteKey({ id: npc.id, role: npc.role, crystalized: true } as NpcEntity).ext;
      if (!keySet.has(freeKey)) npcMissing.push(`${npc.id}:${freeKey}`);
      if (!keySet.has(crysKey)) npcMissing.push(`${npc.id}:${crysKey}`);
    }
  }
  const destructibleKinds: readonly DestructibleEntity['kind'][] = [
    'crystal',
    'rock',
    'jar',
    'coconut',
    'bush',
    'crystal_wall',
  ];
  const destMissing = destructibleKinds.filter(
    (k) => !keySet.has(resolveDestructibleSpriteKey({ kind: k } as DestructibleEntity).ext),
  );
  const propKeys = BUILTIN_SPRITE_KEYS.filter((k) => k.startsWith('prop_'));
  check(
    'Pickup, NPC, Destructible & Biome Prop sprites',
    pickupMissing.length === 0 && npcMissing.length === 0 && destMissing.length === 0 && propKeys.length >= 35,
    `pickupsOk=${pickupMissing.length === 0}, npcsOk=${npcMissing.length === 0}, destructiblesOk=${destMissing.length === 0}, props=${propKeys.length}`,
  );
}

// ============================================================================
// 2. Audio Manifest (62 SFX + 35 Music), Biomes (26) & Clean Localization
// ============================================================================

function verifyAudioBiomesAndLocalization(): void {
  check(
    'Audio SFX manifest coverage (62 SfxId)',
    ALL_SFX_IDS.length === 62 && ALL_SFX_IDS.every((id) => Boolean(SFX_MANIFEST[id])),
    `sfxCount=${ALL_SFX_IDS.length}`,
  );

  check(
    'Audio Music manifest & ProceduralMusic tracks (35 MusicClipId)',
    ALL_MUSIC_CLIP_IDS.length === 35 &&
      ALL_MUSIC_CLIP_IDS.every(
        (id) => Boolean(MUSIC_MANIFEST[id]) && Boolean(PROCEDURAL_MUSIC_TRACKS[id]),
      ) &&
      TOWN_LOOP_SECONDS === 36.09 &&
      MUSIC_MANIFEST.Race.loopDurationSeconds === RACE_MUSIC_LOOP_SECONDS,
    `musicCount=${ALL_MUSIC_CLIP_IDS.length}, townLoop=${TOWN_LOOP_SECONDS}s, raceLoop=${RACE_MUSIC_LOOP_SECONDS}s`,
  );

  const biomeMissing = POSTFX_BIOME_IDS.filter(
    (b) => !BIOME_POSTFX_PROFILES[b] || !BIOME_MUSIC_CLIP_MAP[b] || !MUSIC_MANIFEST[BIOME_POSTFX_PROFILES[b].musicClip],
  );
  check(
    'Biome Post-FX profiles & music bindings (26 POSTFX_BIOME_IDS)',
    POSTFX_BIOME_IDS.length === 26 && ALL_BIOME_POSTFX_LIST.length === 26 && biomeMissing.length === 0,
    `profiles=${ALL_BIOME_POSTFX_LIST.length}, missing=${biomeMissing.length}`,
  );

  // Localization completeness & zero third-party copyrighted brand leaks
  const allCopyStrings: string[] = [
    GAME_TITLE,
    GAME_SUBTITLE,
    ...Object.values(UI_STRINGS),
    ...Object.values(REGION_NAMES),
    ...Object.values(SCENE_NAMES),
    ...Object.values(SKILL_COPY).flatMap((v) => [v.name, v.description]),
    ...Object.values(POWER_COPY).flatMap((v) => [v.name, v.description]),
    ...Object.values(MODULE_COPY).flatMap((v) => [v.name, v.description]),
    ...Object.values(NPC_NAMES),
    ...LORE_TABLET_ENTRIES.flatMap((l) => [l.title, l.body]),
  ];
  const emptyStrings = allCopyStrings.filter((s) => !s || s.trim().length === 0);
  const forbiddenBrandRe = /\b(SoulGame|Devolver|Valve|Steamworks)\b/i;
  const leakedBrands = allCopyStrings.filter((s) => forbiddenBrandRe.test(s));
  const indexHtmlPath = path.resolve(process.cwd(), 'index.html');
  const indexHtml = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : '';
  const htmlLeaked = forbiddenBrandRe.test(indexHtml);

  check(
    'Localization completeness & zero third-party brand leaks',
    emptyStrings.length === 0 &&
      leakedBrands.length === 0 &&
      !htmlLeaked &&
      GAME_TITLE.includes('Krunked') &&
      Object.keys(REGION_NAMES).length === 8 &&
      Object.keys(SCENE_NAMES).length === 16 &&
      Object.keys(NPC_NAMES).length === 20 &&
      LORE_TABLET_ENTRIES.length === 5,
    `strings=${allCopyStrings.length}, empty=${emptyStrings.length}, brandLeaks=${leakedBrands.length + (htmlLeaked ? 1 : 0)}`,
  );
}

// ============================================================================
// 3. Quantitative Mechanic Oracle Parity Checks
// ============================================================================

function verifyCanonicalParityConstants(): void {
  check(
    'Core clock & world grid constants',
    SIM_HZ === 50 && FIXED_DT === 0.02 && GRID_CELL_SIZE === 2.0 && SPRITE_PPU === 100,
    `SIM_HZ=${SIM_HZ}, FIXED_DT=${FIXED_DT}, GRID_CELL_SIZE=${GRID_CELL_SIZE}, SPRITE_PPU=${SPRITE_PPU}`,
  );

  // 11 spendable stats totaling exact 136 SP
  const expectedStatSp: Record<string, number> = {
    BulletDamage: 33,
    FireRate: 22,
    FireRange: 21,
    Supershot: 15,
    MoveSpeed: 8,
    BoostSpeed: 7,
    BulletSpeed: 6,
    CriticChance: 6,
    PowerBombLevel: 6,
    PowerSlowLevel: 6,
    PowerAllyLevel: 6,
  };
  let computedTotalSp = 0;
  const statMismatches: string[] = [];
  for (const statId of SPENDABLE_STAT_IDS) {
    const spec = SPENDABLE_STAT_SPECS[statId];
    const costSum = spec.costs.reduce((acc, c) => acc + c, 0);
    computedTotalSp += costSum;
    if (costSum !== expectedStatSp[statId] || spec.totalSp !== expectedStatSp[statId]) {
      statMismatches.push(`${statId}(sum=${costSum},spec=${spec.totalSp},exp=${expectedStatSp[statId]})`);
    }
  }
  check(
    '11 spendable stats totaling exact 136 SP',
    SPENDABLE_STAT_IDS.length === 11 &&
      TOTAL_SPENDABLE_SP === 136 &&
      computedTotalSp === 136 &&
      statMismatches.length === 0,
    `stats=${SPENDABLE_STAT_IDS.length}, totalSp=${computedTotalSp}, mismatches=${statMismatches.length}`,
  );

  check(
    '4 Skills, 3 Powers, 17 Modules',
    SKILL_IDS.length === 4 &&
      SKILL_IDS.join(',') === 'Boost,Dash,Supershot,Hover' &&
      POWER_IDS.length === 3 &&
      POWER_IDS.join(',') === 'Bomb,Slow,Ally' &&
      MODULE_IDS.length === 17,
    `skills=${SKILL_IDS.length}, powers=${POWER_IDS.length}, modules=${MODULE_IDS.length}`,
  );

  check(
    '20 active enemy families + Dungeon5BulletBlocker',
    ACTIVE_ENEMY_FAMILY_IDS.length === 20 &&
      Object.keys(ENEMY_ARCHETYPES).length === 21 &&
      ENEMY_ARCHETYPES.Dungeon5BulletBlocker.invincibleBlocker === true,
    `active=${ACTIVE_ENEMY_FAMILY_IDS.length}, total=${Object.keys(ENEMY_ARCHETYPES).length}`,
  );

  const boss4 = BOSS_DEFS.find((b) => b.id === 'Dungeon5_Boss4');
  const hardcoreBosses = BOSS_DEFS.filter((b) => b.sceneId === 'CaveArena' && b.isHardcore);
  const dungeon4 = WORLD_SCENES.Dungeon4;
  check(
    '21 live Bosses (Dungeon4 0 live + DeadBossShrine, Boss4 fakeDeathAt=3, CaveArena 7 Hardcore)',
    BOSS_DEFS.length === 21 &&
      dungeon4.bossIds.length === 0 &&
      dungeon4.hasDeadBossShrine === true &&
      boss4?.fakeDeathAt === 3 &&
      boss4?.hasSecondForm === true &&
      hardcoreBosses.length === 7,
    `bosses=${BOSS_DEFS.length}, d4Bosses=${dungeon4.bossIds.length}, d4Shrine=${Boolean(dungeon4.hasDeadBossShrine)}, boss4FakeDeath=${boss4?.fakeDeathAt}, arenaHardcore=${hardcoreBosses.length}`,
  );

  // 16 Scenes, 255 Portals (zero wall-overlap), 8 MapRegions, 20 NPCs
  const totalPortals = ALL_WORLD_SCENES.reduce((sum, s) => sum + s.portals.length, 0);
  let portalWallOverlaps = 0;
  for (const sc of ALL_WORLD_SCENES) {
    for (const p of sc.portals) {
      for (const obs of sc.obstacles) {
        if (obs.destructible) continue;
        if (obs.layer !== SR_LAYERS.Block && obs.layer !== SR_LAYERS.BlockAlways) continue;
        const b = obs.bounds;
        if (p.pos.x >= b.x && p.pos.x <= b.x + b.w && p.pos.y >= b.y && p.pos.y <= b.y + b.h) {
          portalWallOverlaps++;
        }
      }
      const dest = WORLD_SCENES[p.toScene];
      if (dest) {
        for (const obs of dest.obstacles) {
          if (obs.destructible) continue;
          if (obs.layer !== SR_LAYERS.Block && obs.layer !== SR_LAYERS.BlockAlways) continue;
          const b = obs.bounds;
          if (
            p.targetPos.x >= b.x &&
            p.targetPos.x <= b.x + b.w &&
            p.targetPos.y >= b.y &&
            p.targetPos.y <= b.y + b.h
          ) {
            portalWallOverlaps++;
          }
        }
      }
    }
  }
  const uniquePlacedNpcs = new Set(ALL_WORLD_SCENES.flatMap((s) => s.npcs.map((n) => n.id)));
  check(
    '16 Scenes, 255 Portals (0 wall overlaps), 8 MapRegions, 20 NPCs',
    SCENE_IDS.length === 16 &&
      ALL_WORLD_SCENES.length === 16 &&
      totalPortals === TOTAL_PORTAL_COUNT &&
      totalPortals === 255 &&
      portalWallOverlaps === 0 &&
      MAP_REGION_IDS.length === 8 &&
      NPC_IDS.length === 20 &&
      uniquePlacedNpcs.size === 20,
    `scenes=${ALL_WORLD_SCENES.length}, portals=${totalPortals}, portalWallOverlaps=${portalWallOverlaps}, regions=${MAP_REGION_IDS.length}, npcs=${uniquePlacedNpcs.size}`,
  );

  // 22 Shop items totaling 370 SC + 18 Scarabs
  check(
    '22 Shop items totaling 370 SuperCrystals + 18 Scarabs',
    SHOP_ITEMS.length === 22 &&
      SHOP_MERCHANT_NPCS.length === 6 &&
      SHOP_ECONOMY_TOTALS.totalSuperCrystals === 370 &&
      SHOP_ECONOMY_TOTALS.totalScarabs === 18 &&
      TOTAL_SHOP_SUPER_CRYSTALS === 370 &&
      TOTAL_SHOP_SCARABS === 18,
    `items=${SHOP_ITEMS.length}, merchants=${SHOP_MERCHANT_NPCS.length}, SC=${SHOP_ECONOMY_TOTALS.totalSuperCrystals}, Scarabs=${SHOP_ECONOMY_TOTALS.totalScarabs}`,
  );

  // 5 Races quantized to 2.7247s
  const loops = RACE_COURSES.map((r) => r.musicLoopCount);
  const durs = RACE_COURSES.map((r) => r.durationSeconds);
  const cps = RACE_COURSES.map((r) => r.checkpointCount);
  check(
    '5 Races quantized to 2.7247s ([17,9,6,5,4] loops, [32,25,14,11,13] checkpoints)',
    RACE_COURSES.length === 5 &&
      RACE_MUSIC_LOOP_SECONDS === 2.7247 &&
      loops.join(',') === '17,9,6,5,4' &&
      durs.join(',') === '46.32,24.52,16.35,13.62,10.9' &&
      cps.join(',') === '32,25,14,11,13' &&
      RACE_COURSES.every((r) => r.checkpoints.length === r.checkpointCount),
    `loops=[${loops}], durs=[${durs}], cps=[${cps}]`,
  );

  // 10 Arena stages, bossIndexes [2, 5, 8, 9], 2 medals/stage, 7 hardcore bosses
  check(
    '10 Arena stages (bossIndexes [2,5,8,9], 2 Hitless Medals/stage, 7 hardcore bosses)',
    ARENA_STAGES.length === 10 &&
      ARENA_STAGE_COUNT === 10 &&
      ARENA_BOSS_STAGE_INDEXES.join(',') === '2,5,8,9' &&
      ARENA_MEDALS_PER_STAGE === 2 &&
      ARENA_METADATA.totalMedals === 20 &&
      ARENA_METADATA.hardcoreBossIds.length === 7,
    `stages=${ARENA_STAGES.length}, bossIndexes=[${ARENA_BOSS_STAGE_INDEXES}], totalMedals=${ARENA_METADATA.totalMedals}, hardcoreBosses=${ARENA_METADATA.hardcoreBossIds.length}`,
  );

  // 34 Achievements & 5 Water Reflection colors
  const expectedWaterHex = ['#1baa99', '#008970', '#60844e', '#5e4d9c', '#e0b04a'];
  const actualWaterHex = WATER_TYPE_IDS.map((w) => WATER_REFLECTION_COLORS[w].reflectionColor.toLowerCase());
  check(
    '34 Achievements & 5 Water Reflection colors',
    ACHIEVEMENT_IDS.length === 34 &&
      ALL_ACHIEVEMENT_LIST.length === 34 &&
      WATER_TYPE_IDS.length === 5 &&
      actualWaterHex.join(',') === expectedWaterHex.join(','),
    `achievements=${ALL_ACHIEVEMENT_LIST.length}, waterHex=[${actualWaterHex.join(', ')}]`,
  );

  // World + Shop collectible totals: 28 HP, 8 Energy, 18 Scarabs, 5 Lore, 17 Modules, 8 Maps
  const worldPickups = ALL_WORLD_SCENES.flatMap((s) => s.pickups);
  const countWorld = (kind: PickupKind) => worldPickups.filter((p) => p.kind === kind).length;
  const countShop = (kind: PickupKind) => SHOP_ITEMS.filter((s) => s.rewardKind === kind).length;

  const hpTotal = countWorld('HpShard') + countShop('HpShard');
  const energyTotal = countWorld('EnergyCore') + countShop('EnergyCore');
  const scarabTotal = countWorld('Scarab');
  const loreTotal = countWorld('LoreTablet') + countShop('LoreTablet');
  const uniqueModules = new Set([
    ...worldPickups.filter((p) => p.kind === 'Module' && p.itemId).map((p) => p.itemId!),
    ...SHOP_ITEMS.filter((s) => s.rewardKind === 'Module' && s.rewardId).map((s) => s.rewardId!),
  ]);
  const uniqueMaps = new Set([
    ...worldPickups.filter((p) => p.kind === 'MapFragment' && p.itemId).map((p) => p.itemId!),
    ...SHOP_ITEMS.filter((s) => s.rewardKind === 'MapFragment' && s.rewardId).map((s) => s.rewardId!),
  ]);

  check(
    'World collectible totals (28 HP, 8 Energy, 18 Scarabs, 5 Lore, 17 Modules, 8 Maps)',
    hpTotal === TOTAL_HP_PICKUPS &&
      hpTotal === 28 &&
      energyTotal === TOTAL_ENERGY_PICKUPS &&
      energyTotal === 8 &&
      scarabTotal === 18 &&
      loreTotal === 5 &&
      uniqueModules.size === 17 &&
      uniqueMaps.size === 8,
    `HP=${hpTotal} (25w+3s), Energy=${energyTotal} (7w+1s), Scarabs=${scarabTotal}, Lore=${loreTotal} (3w+2s), Modules=${uniqueModules.size}, Maps=${uniqueMaps.size}`,
  );
}

// ============================================================================
// 4. Local Extracted Oracle & Custom Pack Manifest Verification (Optional in CI)
// ============================================================================

interface ExtractedOracleJson {
  provenance?: string;
  retailAudit?: {
    engineVersion?: string;
    sceneCount?: number;
    keyPathIds?: Record<string, { verified?: boolean }>;
    assetCounts?: { texture2D?: number; sprite?: number; audioClip?: number };
  };
  simHz?: number;
  fixedDeltaTime?: number;
  gridCellSize?: number;
  spritePpu?: number;
  stats?: {
    totalSp?: number;
    spendableCount?: number;
    spendable?: Array<{ id: string; totalCost: number; floor: number; costs: number[] }>;
  };
  skills?: { count?: number; names?: string[] };
  powers?: { count?: number; names?: string[] };
  modules?: { count?: number; ids?: string[] };
  enemyFamilies?: { activeCount?: number; special?: Array<{ name: string }> };
  bosses?: { count?: number; dungeon4HasLiveBoss?: boolean; boss4FakeDeathAt?: number };
  scenes?: { count?: number; portalCount?: number; mapRegionCount?: number };
  shops?: { itemCount?: number; totalSuperCrystals?: number; totalScarabs?: number; npcCount?: number };
  races?: {
    count?: number;
    quantizeUnitSec?: number;
    loopCounts?: number[];
    durationsSec?: number[];
    checkpoints?: number[];
  };
  arena?: { stageCount?: number; bossIndexes?: number[]; hardcoreBossCount?: number; hitlessMedalsPerStage?: number };
  achievements?: { count?: number };
  biomePostFx?: {
    profileCount?: number;
    waterReflectionColorCount?: number;
    waterReflectionColors?: Array<{ hex: string }>;
  };
}

function verifyLocalOracleAndManifest(packDir: string): void {
  const oraclePath = path.join(packDir, 'oracle.json');
  const manifestPath = path.join(packDir, 'manifest.json');
  const hasOracle = fs.existsSync(oraclePath);
  const hasManifest = fs.existsSync(manifestPath);

  if (!hasOracle && !hasManifest) {
    console.log(
      '[CI mode: local .minishoot-assets absent — validating built-in pack, canonical parity constants, TASTE_NOTES, and IP firewall]',
    );
    return;
  }

  console.log(`[Local mode: validating extracted retail pack at ${packDir}]`);

  if (hasOracle) {
    const oracle = JSON.parse(fs.readFileSync(oraclePath, 'utf8')) as ExtractedOracleJson;
    const allKeyPathsVerified = Object.values(oracle.retailAudit?.keyPathIds ?? {}).every(
      (k) => k.verified === true,
    );
    check(
      'Oracle provenance & retail receipts',
      oracle.provenance === 'extracted' &&
        oracle.retailAudit?.engineVersion === '2021.3.14f1' &&
        oracle.retailAudit?.sceneCount === 16 &&
        allKeyPathsVerified,
      `provenance=${oracle.provenance}, engine=${oracle.retailAudit?.engineVersion}, scenes=${oracle.retailAudit?.sceneCount}`,
    );

    const oracleWaterHex = (oracle.biomePostFx?.waterReflectionColors ?? []).map((w) =>
      w.hex.toLowerCase(),
    );
    const localWaterHex = WATER_TYPE_IDS.map((w) =>
      WATER_REFLECTION_COLORS[w].reflectionColor.toLowerCase(),
    );

    const oracleStatMatch = (oracle.stats?.spendable ?? []).every((st) => {
      const localSpec = SPENDABLE_STAT_SPECS[st.id as keyof typeof SPENDABLE_STAT_SPECS];
      return (
        Boolean(localSpec) &&
        localSpec.totalSp === st.totalCost &&
        localSpec.floorLevel === st.floor &&
        localSpec.costs.join(',') === st.costs.join(',')
      );
    });

    check(
      'Cross-check src/ against extracted oracle.json',
      oracle.simHz === SIM_HZ &&
        oracle.fixedDeltaTime === FIXED_DT &&
        oracle.gridCellSize === GRID_CELL_SIZE &&
        oracle.spritePpu === SPRITE_PPU &&
        oracle.stats?.totalSp === TOTAL_SPENDABLE_SP &&
        oracle.stats?.spendableCount === SPENDABLE_STAT_IDS.length &&
        oracleStatMatch &&
        oracle.skills?.count === SKILL_IDS.length &&
        oracle.powers?.count === POWER_IDS.length &&
        oracle.modules?.count === MODULE_IDS.length &&
        oracle.enemyFamilies?.activeCount === ACTIVE_ENEMY_FAMILY_IDS.length &&
        oracle.bosses?.count === BOSS_DEFS.length &&
        oracle.bosses?.dungeon4HasLiveBoss === false &&
        oracle.bosses?.boss4FakeDeathAt === 3 &&
        oracle.scenes?.count === ALL_WORLD_SCENES.length &&
        oracle.scenes?.portalCount === TOTAL_PORTAL_COUNT &&
        oracle.scenes?.mapRegionCount === MAP_REGION_IDS.length &&
        oracle.shops?.itemCount === SHOP_ITEMS.length &&
        oracle.shops?.totalSuperCrystals === TOTAL_SHOP_SUPER_CRYSTALS &&
        oracle.shops?.totalScarabs === TOTAL_SHOP_SCARABS &&
        oracle.shops?.npcCount === NPC_IDS.length &&
        oracle.races?.count === RACE_COURSES.length &&
        oracle.races?.quantizeUnitSec === RACE_MUSIC_LOOP_SECONDS &&
        (oracle.races?.loopCounts ?? []).join(',') === RACE_COURSES.map((r) => r.musicLoopCount).join(',') &&
        (oracle.races?.durationsSec ?? []).join(',') === RACE_COURSES.map((r) => r.durationSeconds).join(',') &&
        (oracle.races?.checkpoints ?? []).join(',') === RACE_COURSES.map((r) => r.checkpointCount).join(',') &&
        oracle.arena?.stageCount === ARENA_STAGE_COUNT &&
        (oracle.arena?.bossIndexes ?? []).join(',') === ARENA_BOSS_STAGE_INDEXES.join(',') &&
        oracle.arena?.hardcoreBossCount === ARENA_METADATA.hardcoreBossIds.length &&
        oracle.arena?.hitlessMedalsPerStage === ARENA_MEDALS_PER_STAGE &&
        oracle.achievements?.count === ACHIEVEMENT_IDS.length &&
        oracle.biomePostFx?.profileCount === POSTFX_BIOME_IDS.length &&
        oracleWaterHex.join(',') === localWaterHex.join(','),
      `100% parity verified against extracted oracle.json`,
    );
  }

  if (hasManifest) {
    const rawManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      provenance?: string;
      vgmstreamAvailable?: boolean;
      audioCount?: number;
      audioFallbackCount?: number;
    };
    const bundle = normalizeRawManifest(rawManifest);
    check('Custom Pack manifest normalizes cleanly', bundle !== null, `provenance=${rawManifest.provenance}`);
    if (bundle) {
      const bindings = mapManifestToSpriteBindings(bundle);
      const mappedCount = Object.keys(bindings).length;
      const missingTextureFiles: string[] = [];
      for (const b of Object.values(bindings)) {
        const diskPath = path.join(packDir, b.textureRelativePath);
        if (!fs.existsSync(diskPath)) {
          missingTextureFiles.push(b.textureRelativePath);
        }
      }
      check(
        'CustomPackLoader sprite mapping & extracted PNG presence',
        mappedCount >= 100 && missingTextureFiles.length === 0,
        `mappedSprites=${mappedCount}/${BUILTIN_SPRITE_KEYS.length}, decodedTextures=${bundle.manifest.decodedTextureCount}/${bundle.manifest.textureCount}, missingFiles=${missingTextureFiles.length}`,
      );

      // FSB5 procedural audio fallback verification
      const resolver = createManifestAudioResolver(bundle.manifest);
      const vgmstreamAbsent = rawManifest.vgmstreamAvailable === false;
      const allAudioProcedural = bundle.manifest.audio.every((a) => a.audioFallback === 'procedural');
      const fallbackCheck = vgmstreamAbsent
        ? bundle.manifest.audioFallbackCount === bundle.manifest.audioCount &&
          allAudioProcedural &&
          resolver('Overworld', 'music', ['Overworld']) === null
        : bundle.manifest.audioCount > 0;
      check(
        'FSB5 procedural audio fallback verified',
        fallbackCheck,
        `audioCount=${bundle.manifest.audioCount}, audioFallbackCount=${bundle.manifest.audioFallbackCount}, vgmstreamAvailable=${String(rawManifest.vgmstreamAvailable)}`,
      );
    }
  }
}

// ============================================================================
// 5. TASTE_NOTES Automated Checks
// ============================================================================

function verifyTasteNotes(): void {
  // 5a. AxisBaselineCalibrator normalizes resting -1.0 triggers to 0.0 (zero phantom firing)
  const cal = new AxisBaselineCalibrator({}, [0, 0, 0, 0, -1, -1]);
  const ltRest = cal.getTrigger(4, -1);
  const rtRest = cal.getTrigger(5, -1);
  const rtHalf = cal.getTrigger(5, 0);
  const rtFull = cal.getTrigger(5, 1);
  check(
    'TASTE_NOTES: AxisBaselineCalibrator normalizes resting -1.0 triggers to 0.0',
    cal.isCalibrated() &&
      cal.isTriggerAxis(4) &&
      cal.isTriggerAxis(5) &&
      ltRest === 0 &&
      rtRest === 0 &&
      rtHalf > 0.3 &&
      rtHalf < 0.7 &&
      rtFull === 1,
    `rest=(${ltRest},${rtRest}), half=${rtHalf.toFixed(3)}, full=${rtFull}`,
  );

  // 5b. TouchOverlayController initializes touchActive === false
  const touch = new TouchOverlayController();
  check(
    'TASTE_NOTES: TouchOverlayController boots with touchActive === false',
    touch.isTouchActive() === false && touch.getState().touchActive === false,
    `touchActive=${touch.isTouchActive()}`,
  );

  // 5c. src/render/ uses gl.LINEAR / gl.LINEAR_MIPMAP_LINEAR ONLY (0 gl.NEAREST, 0 createRadialGradient)
  const renderDir = path.resolve(process.cwd(), 'src', 'render');
  const renderFiles = walkFiles(renderDir, ['.ts']);
  let linearCount = 0;
  const nearestViolations: string[] = [];
  const radialGradientViolations: string[] = [];

  for (const file of renderFiles) {
    const code = stripTsComments(fs.readFileSync(file, 'utf8'));
    const rel = path.relative(process.cwd(), file);
    if (/\bgl\.LINEAR(_MIPMAP_LINEAR)?\b/.test(code)) linearCount++;
    if (/\b(gl\.)?NEAREST(_MIPMAP_(NEAREST|LINEAR))?\b/.test(code)) {
      nearestViolations.push(rel);
    }
    if (/\bcreateRadialGradient\s*\(/.test(code)) {
      radialGradientViolations.push(rel);
    }
  }
  check(
    'TASTE_NOTES: src/render/ uses gl.LINEAR/LINEAR_MIPMAP_LINEAR ONLY (0 gl.NEAREST, 0 createRadialGradient)',
    linearCount > 0 && nearestViolations.length === 0 && radialGradientViolations.length === 0,
    `linearFiles=${linearCount}, nearestViolations=${nearestViolations.length}, radialGradViolations=${radialGradientViolations.length}`,
  );

  // 5d. ZERO ffmpeg calls anywhere in src/ or tools/
  const codeFiles = [
    ...walkFiles(path.resolve(process.cwd(), 'src'), ['.ts']),
    ...walkFiles(path.resolve(process.cwd(), 'tools'), ['.ts']),
  ];
  const ffmpegViolations: string[] = [];
  for (const file of codeFiles) {
    const code = stripTsComments(fs.readFileSync(file, 'utf8'));
    if (/\bffmpeg\b/i.test(code)) {
      ffmpegViolations.push(path.relative(process.cwd(), file));
    }
  }
  check(
    'TASTE_NOTES: Zero ffmpeg calls anywhere in src/ or tools/',
    ffmpegViolations.length === 0,
    ffmpegViolations.length === 0 ? '0 ffmpeg references in executable code' : `Found in: ${ffmpegViolations.join(', ')}`,
  );

  // 5e. ZERO hardcoded AI model IDs anywhere in code or .agents/agents/*.md
  const modelScanFiles = [
    ...codeFiles,
    ...walkFiles(path.resolve(process.cwd(), '.agents', 'agents'), ['.md']),
  ];
  const hardcodedModelRe =
    /\b(claude-(?:3|3\.5|3\.7|4|sonnet|opus|haiku)[\w.-]*|gpt-(?:3\.5|4|4o|4\.1|4\.5|5)[\w.-]*|gemini-(?:1\.5|2\.0|2\.5|3|pro|flash)[\w.-]*|o1-(?:mini|preview)|o3-(?:mini|pro))\b/i;
  const modelViolations: string[] = [];
  for (const file of modelScanFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (hardcodedModelRe.test(content)) {
      modelViolations.push(path.relative(process.cwd(), file));
    }
  }
  check(
    'TASTE_NOTES: Zero hardcoded AI model IDs in code or .agents/agents/*.md',
    modelViolations.length === 0,
    modelViolations.length === 0 ? `Scanned ${modelScanFiles.length} files cleanly` : `Found in: ${modelViolations.join(', ')}`,
  );
}

// ============================================================================
// 6. IP Firewall Check (git ls-files & dist/)
// ============================================================================

function verifyIpFirewall(): void {
  const trackedRaw = execSync('git ls-files', { encoding: 'utf8', cwd: process.cwd() });
  const trackedFiles = trackedRaw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const forbiddenTrackedRe =
    /(^\.minishoot-assets\/|\.(assets|resS|resource|fsb|bank)$|Assembly-CSharp\.dll$|^dna\/|^export-dna\.ts$|^scripts\/verify\/playtest-100\.ts$|^scripts\/verify\/verify-all\.ts$)/i;
  const forbiddenTracked = trackedFiles.filter((f) => forbiddenTrackedRe.test(f));
  const extraMarkdown = trackedFiles.filter((f) => f.endsWith('.md') && f !== 'README.md');

  check(
    'IP Firewall: git ls-files tracks ZERO retail/extracted/local-only artifacts',
    forbiddenTracked.length === 0 && extraMarkdown.length === 0,
    `tracked=${trackedFiles.length}, forbidden=${forbiddenTracked.length}, extraMd=${extraMarkdown.length}`,
  );

  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    const distFiles = walkFiles(distDir, []).map((f) =>
      path.relative(distDir, f).replace(/\\/g, '/'),
    );
    const leakedDistRe =
      /(\.minishoot-assets|__minishoot_pack__|\.(assets|resS|resource|fsb|bank)$|Assembly-CSharp\.dll$)/i;
    const leakedDist = distFiles.filter((f) => leakedDistRe.test(f));
    check(
      'IP Firewall: dist/ contains ZERO retail/extracted artifacts',
      leakedDist.length === 0,
      `distFiles=${distFiles.length}, leaked=${leakedDist.length}`,
    );
  } else {
    check('IP Firewall: dist/ check', true, 'dist/ not present yet (clean)');
  }
}

// ============================================================================
// Main Runner
// ============================================================================

function main(): void {
  const packDir = parsePackDirArg(process.argv.slice(2));
  console.log('=== GATE A: Krunked Minishoot Asset, Oracle, Taste & IP Hygiene ===');

  verifySpriteCatalogAndAtlas();
  verifyAudioBiomesAndLocalization();
  verifyCanonicalParityConstants();
  verifyLocalOracleAndManifest(packDir);
  verifyTasteNotes();
  verifyIpFirewall();

  for (const r of results) {
    console.log(`${r.ok ? '[PASS]' : '[FAIL]'} ${r.name} — ${r.detail}`);
  }

  console.log(
    `\nGate A Summary: ${results.filter((r) => r.ok).length}/${results.length} checks passed.`,
  );

  if (failures.length > 0) {
    console.error('\nGate A FAILED:');
    for (const msg of failures) console.error(`  ${msg}`);
    process.exit(1);
  }
}

main();

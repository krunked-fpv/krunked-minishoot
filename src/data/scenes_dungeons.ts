import {
  GRID_CELL_SIZE,
  SR_LAYERS,
  type PortalDef,
  type Rect,
  type SceneObstacleDef,
  type TileKind,
  type WorldSceneDef,
} from '../contracts';

function wall(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  tileKind: TileKind = 'Wall',
  cliffElevation?: 1 | 2 | 3 | 4,
): SceneObstacleDef {
  return {
    id,
    bounds: { x, y, w, h },
    layer: SR_LAYERS.BlockAlways,
    tileKind,
    cliffElevation,
  };
}

function lowFence(id: string, x: number, y: number, w: number, h: number): SceneObstacleDef {
  return {
    id,
    bounds: { x, y, w, h },
    layer: SR_LAYERS.BlockNotBullet,
    tileKind: 'WallLow',
  };
}

function waterRect(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  deep = false,
): SceneObstacleDef {
  return {
    id,
    bounds: { x, y, w, h },
    layer: deep ? SR_LAYERS.WaterDeep : SR_LAYERS.Water,
    tileKind: deep ? 'WaterDeep' : 'Water',
  };
}

function holeRect(id: string, x: number, y: number, w: number, h: number): SceneObstacleDef {
  return {
    id,
    bounds: { x, y, w, h },
    layer: SR_LAYERS.Hole,
    tileKind: 'Hole',
  };
}

function bridgeRect(id: string, x: number, y: number, w: number, h: number): SceneObstacleDef {
  return {
    id,
    bounds: { x, y, w, h },
    layer: SR_LAYERS.Bridge,
    tileKind: 'Bridge',
  };
}

function crystalWall(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  hp = 4,
  tileKind: TileKind = 'CrystalWall',
): SceneObstacleDef {
  return {
    id,
    bounds: { x, y, w, h },
    layer: SR_LAYERS.Block,
    tileKind,
    destructible: true,
    hp,
  };
}

function frameRoomWalls(prefix: string, bounds: Rect, thickness = 2): SceneObstacleDef[] {
  const { x, y, w, h } = bounds;
  return [
    wall(`${prefix}_north`, x, y + h - thickness, w, thickness, 'Cliff3', 3),
    wall(`${prefix}_south`, x, y, w, thickness, 'Cliff3', 3),
    wall(`${prefix}_west`, x, y + thickness, thickness, h - thickness * 2, 'Cliff2', 2),
    wall(`${prefix}_east`, x + w - thickness, y + thickness, thickness, h - thickness * 2, 'Cliff2', 2),
  ];
}

// ============================================================================
// 1. DUNGEON 2 — GALE BASTION (Forest/Solar Keep -> Supershot Shrine -> Boss2)
// ============================================================================

const D2_BOUNDS: Rect = { x: -36, y: -6, w: 72, h: 100 };

export const DUNGEON2_SCENE: WorldSceneDef = {
  id: 'Dungeon2',
  buildIndex: 8,
  displayName: 'Gale Bastion (Dungeon II)',
  playable: true,
  defaultBiome: 'Dungeon',
  defaultRegion: 'Forest',
  cellSize: GRID_CELL_SIZE,
  bounds: D2_BOUNDS,
  defaultSpawn: { x: 0, y: 2 },
  biomeZones: [
    { id: 'd2_zone_main', biome: 'Dungeon', regionId: 'Forest', bounds: D2_BOUNDS },
    { id: 'd2_zone_solar_west', biome: 'Forest', regionId: 'Forest', bounds: { x: -34, y: 14, w: 14, h: 28 } },
    { id: 'd2_zone_sunstone_east', biome: 'Temple', regionId: 'Forest', bounds: { x: 20, y: 14, w: 14, h: 28 } },
  ],
  obstacles: [
    ...frameRoomWalls('d2_outer', D2_BOUNDS, 2),

    // Entry vestibule cliffs (X[-14..14], Y[-4..12] open)
    wall('d2_entry_w', -34, -4, 20, 18, 'Cliff3', 3),
    wall('d2_entry_e', 14, -4, 20, 18, 'Cliff3', 3),
    wall('d2_entry_n_l', -14, 12, 9, 2, 'Cliff2', 2),
    wall('d2_entry_n_r', 5, 12, 9, 2, 'Cliff2', 2),

    // Central Gale Hall dividers into West Solar Wing (Supershot) & East Sunstone Chamber (HP + Key)
    wall('d2_wing_w_s', -22, 14, 2, 10, 'Cliff2', 2),
    wall('d2_wing_w_n', -22, 32, 2, 10, 'Cliff2', 2),
    wall('d2_wing_e_s', 20, 14, 2, 10, 'Cliff2', 2),
    wall('d2_wing_e_n', 20, 32, 2, 10, 'Cliff2', 2),
    crystalWall('d2_east_crystal_gate', 20, 24, 2, 8, 5, 'CrystalWall'),

    // Shallow forest aqueduct canals & wooden crossings inside Central Gale Hall
    waterRect('d2_canal_w', -14, 19, 4, 16, false),
    waterRect('d2_canal_e', 10, 19, 4, 16, false),
    bridgeRect('d2_bridge_w', -14, 26, 4, 4),
    bridgeRect('d2_bridge_e', 10, 26, 4, 4),

    // Low cover pillars (shoot-over) in Gale Hall
    lowFence('d2_pillar_sw', -6, 20, 2, 2),
    lowFence('d2_pillar_se', 4, 20, 2, 2),
    lowFence('d2_pillar_nw', -6, 34, 2, 2),
    lowFence('d2_pillar_ne', 4, 34, 2, 2),

    // North hall wall -> Pre-Boss Corridor (X[-12..12], Y[44..54])
    wall('d2_hall_n_l', -34, 42, 29, 2, 'Cliff3', 3),
    wall('d2_hall_n_r', 5, 42, 29, 2, 'Cliff3', 3),
    wall('d2_preboss_w', -34, 44, 22, 12, 'Cliff3', 3),
    wall('d2_preboss_e', 12, 44, 22, 12, 'Cliff3', 3),

    // Boss2 Gate & Destructible BossDoor
    wall('d2_boss_div_l', -12, 54, 8, 2, 'Cliff3', 3),
    wall('d2_boss_div_r', 4, 54, 8, 2, 'Cliff3', 3),
    crystalWall('d2_boss_door', -4, 54, 8, 2, 6, 'BossDoor'),

    // Boss2 Rotunda flanking walls (X[-22..22], Y[56..92] wide open!)
    wall('d2_boss_w', -34, 56, 12, 36, 'Cliff4', 4),
    wall('d2_boss_e', 22, 56, 12, 36, 'Cliff4', 4),
    lowFence('d2_arena_brazier_sw', -18, 60, 2, 2),
    lowFence('d2_arena_brazier_se', 16, 60, 2, 2),
    lowFence('d2_arena_brazier_nw', -18, 84, 2, 2),
    lowFence('d2_arena_brazier_ne', 16, 84, 2, 2),
  ],
  springboards: [],
  portals: [
    {
      id: 'portal_dungeon2_to_overworld',
      fromScene: 'Dungeon2',
      toScene: 'Overworld',
      pos: { x: 0, y: -2 },
      targetPos: { x: -190, y: 54 },
      radius: 2.3,
      label: 'Return to Whispering Grove',
    },
  ],
  checkpoints: [
    {
      id: 'cp_dungeon2_entry',
      sceneId: 'Dungeon2',
      regionId: 'Forest',
      pos: { x: 0, y: 5 },
      isTeleportBeacon: true,
      displayName: 'Gale Bastion Entry',
    },
    {
      id: 'cp_dungeon2_preboss',
      sceneId: 'Dungeon2',
      regionId: 'Forest',
      pos: { x: 0, y: 48 },
      isTeleportBeacon: false,
      displayName: 'Gale Rotunda Gate',
    },
  ],
  pickups: [
    // Exact preserved Wave 2A pickups: d2_skill_supershot, d2_hp_1, d2_crystal_boss
    { id: 'd2_skill_supershot', sceneId: 'Dungeon2', pos: { x: -28, y: 28 }, kind: 'Skill', itemId: 'Supershot', amount: 1 },
    { id: 'd2_hp_1', sceneId: 'Dungeon2', pos: { x: 28, y: 28 }, kind: 'HpShard', amount: 1 },
    { id: 'd2_crystal_boss', sceneId: 'Dungeon2', pos: { x: -4, y: 88 }, kind: 'CrystalBoss', amount: 1 },
    // Dungeon key & SuperCrystal chamber caches
    { id: 'd2_key_1', sceneId: 'Dungeon2', pos: { x: 28, y: 20 }, kind: 'DungeonKey', itemId: 'Dungeon2', amount: 1 },
    { id: 'd2_sc_west', sceneId: 'Dungeon2', pos: { x: -28, y: 20 }, kind: 'SuperCrystal', amount: 6 },
    { id: 'd2_sc_victory', sceneId: 'Dungeon2', pos: { x: 4, y: 88 }, kind: 'SuperCrystal', amount: 8 },
  ],
  enemies: [
    // Central Gale Hall encounter group
    { id: 'd2_fighter_1', family: 'Fighter', tier: 2, size: 'Medium', level: 3, pos: { x: -7, y: 26 }, arenaGroup: 'd2_gale_hall' },
    { id: 'd2_bouncer_1', family: 'Bouncer', tier: 2, size: 'Medium', level: 3, pos: { x: 7, y: 26 }, arenaGroup: 'd2_gale_hall' },
    { id: 'd2_dodger_1', family: 'Dodger', tier: 2, size: 'Small', level: 3, pos: { x: 0, y: 31 }, arenaGroup: 'd2_gale_hall' },
    { id: 'd2_spitter_1', family: 'Spitter', tier: 2, size: 'Medium', level: 3, pos: { x: -6, y: 37 }, arenaGroup: 'd2_gale_hall' },
    { id: 'd2_crosser_1', family: 'Crosser', tier: 2, size: 'Medium', level: 3, pos: { x: 6, y: 37 }, arenaGroup: 'd2_gale_hall' },
    // West Solar Wing guards
    { id: 'd2_west_piercer', family: 'Piercer', tier: 2, size: 'Small', level: 3, pos: { x: -28, y: 36 }, arenaGroup: 'd2_solar_wing' },
    { id: 'd2_west_doubler', family: 'Doubler', tier: 2, size: 'Medium', level: 3, pos: { x: -26, y: 24 }, arenaGroup: 'd2_solar_wing' },
    // East Sunstone Chamber guards
    { id: 'd2_east_timber', family: 'Timber', tier: 2, size: 'Big', level: 3, pos: { x: 28, y: 35 }, arenaGroup: 'd2_sunstone_wing' },
    { id: 'd2_east_busher', family: 'Busher', tier: 2, size: 'Medium', level: 3, pos: { x: 26, y: 24 }, arenaGroup: 'd2_sunstone_wing' },
  ],
  bossIds: ['Dungeon2_Boss2'],
  npcs: [],
};

// ============================================================================
// 2. DUNGEON 3 — DUNE CITADEL (Water/Desert + Hover Shrine + 2 Races + Boss3)
// ============================================================================

const D3_BOUNDS: Rect = { x: -46, y: -6, w: 92, h: 108 };

export const DUNGEON3_SCENE: WorldSceneDef = {
  id: 'Dungeon3',
  buildIndex: 9,
  displayName: 'Dune Citadel (Dungeon III)',
  playable: true,
  defaultBiome: 'Desert',
  defaultRegion: 'Desert',
  cellSize: GRID_CELL_SIZE,
  bounds: D3_BOUNDS,
  defaultSpawn: { x: 0, y: 2 },
  biomeZones: [
    { id: 'd3_zone_main', biome: 'Desert', regionId: 'Desert', bounds: D3_BOUNDS },
    { id: 'd3_zone_aqueduct', biome: 'SunkenCity', regionId: 'SunkenCity', bounds: { x: -18, y: 12, w: 36, h: 36 } },
    { id: 'd3_zone_race_west', biome: 'Swamp', regionId: 'Swamp', bounds: { x: -44, y: 10, w: 24, h: 38 } },
    { id: 'd3_zone_race_east', biome: 'SunkenCity', regionId: 'SunkenCity', bounds: { x: 20, y: 10, w: 24, h: 38 } },
  ],
  obstacles: [
    ...frameRoomWalls('d3_outer', D3_BOUNDS, 2),

    // Entry sandstone vestibule (X[-14..14], Y[-4..10] open)
    wall('d3_entry_w', -44, -4, 30, 14, 'Cliff3', 3),
    wall('d3_entry_e', 14, -4, 30, 14, 'Cliff3', 3),
    wall('d3_entry_n_l', -14, 10, 9, 2, 'Cliff2', 2),
    wall('d3_entry_n_r', 5, 10, 9, 2, 'Cliff2', 2),

    // Wing walls separating Central Aqueduct from West Oasis Speedway (Dungeon3Race0) & East Hover Speedway (Dungeon3Race1)
    // West Speedway X[-44..-20], Y[10..48] stays 100% obstacle-free for smooth 25-checkpoint racing!
    // East Speedway X[20..44], Y[10..48] stays 100% obstacle-free for smooth 14-checkpoint racing!
    wall('d3_wing_w_s', -20, 10, 2, 13, 'Cliff2', 2),
    wall('d3_wing_w_n', -20, 33, 2, 15, 'Cliff2', 2),
    wall('d3_wing_e_s', 18, 10, 2, 13, 'Cliff2', 2),
    wall('d3_wing_e_n', 18, 33, 2, 15, 'Cliff2', 2),

    // Central Aqueduct deep water channels (Hover surfing!) + sandstone bridges
    waterRect('d3_deep_canal_w', -14, 16, 4, 24, true),
    waterRect('d3_deep_canal_e', 10, 16, 4, 24, true),
    bridgeRect('d3_bridge_w', -14, 25, 4, 6),
    bridgeRect('d3_bridge_e', 10, 25, 4, 6),
    waterRect('d3_moat_n', -10, 41, 20, 4, true),
    bridgeRect('d3_bridge_n', -4, 41, 8, 4),

    // Low cover pillars along center aqueduct deck
    lowFence('d3_deck_pillar_l', -6, 20, 2, 2),
    lowFence('d3_deck_pillar_r', 4, 20, 2, 2),
    lowFence('d3_deck_pillar_nl', -6, 34, 2, 2),
    lowFence('d3_deck_pillar_nr', 4, 34, 2, 2),

    // North Aqueduct divider -> Pre-Boss Rampart (X[-12..12], Y[48..58])
    wall('d3_north_div_l', -44, 48, 39, 2, 'Cliff3', 3),
    wall('d3_north_div_r', 5, 48, 39, 2, 'Cliff3', 3),
    wall('d3_preboss_w', -44, 50, 32, 10, 'Cliff3', 3),
    wall('d3_preboss_e', 12, 50, 32, 10, 'Cliff3', 3),

    // Boss3 Gate & BossDoor
    wall('d3_boss_div_l', -12, 58, 8, 2, 'Cliff3', 3),
    wall('d3_boss_div_r', 4, 58, 8, 2, 'Cliff3', 3),
    crystalWall('d3_boss_door', -4, 58, 8, 2, 7, 'BossDoor'),

    // Boss3 Dreadnought Court (X[-24..24], Y[60..100] wide open!)
    wall('d3_boss_w', -44, 60, 20, 40, 'Cliff4', 4),
    wall('d3_boss_e', 24, 60, 20, 40, 'Cliff4', 4),
    lowFence('d3_arena_obelisk_sw', -20, 64, 2, 2),
    lowFence('d3_arena_obelisk_se', 18, 64, 2, 2),
    lowFence('d3_arena_obelisk_nw', -20, 92, 2, 2),
    lowFence('d3_arena_obelisk_ne', 18, 92, 2, 2),
  ],
  springboards: [
    { id: 'd3_spring_w', pos: { x: -16, y: 28 }, dir: { x: 1, y: 0 } },
    { id: 'd3_spring_e', pos: { x: 16, y: 28 }, dir: { x: -1, y: 0 } },
    { id: 'd3_spring_n', pos: { x: 0, y: 39 }, dir: { x: 0, y: 1 } },
  ],
  portals: [
    {
      id: 'portal_dungeon3_to_overworld',
      fromScene: 'Dungeon3',
      toScene: 'Overworld',
      pos: { x: 0, y: -2 },
      targetPos: { x: 188, y: 44 },
      radius: 2.3,
      label: 'Return to Amber Dunes',
    },
  ],
  checkpoints: [
    {
      id: 'cp_dungeon3_entry',
      sceneId: 'Dungeon3',
      regionId: 'Desert',
      pos: { x: 0, y: 5 },
      isTeleportBeacon: true,
      displayName: 'Dune Citadel Entry',
    },
    {
      id: 'cp_dungeon3_preboss',
      sceneId: 'Dungeon3',
      regionId: 'Desert',
      pos: { x: 0, y: 53 },
      isTeleportBeacon: false,
      displayName: 'Dreadnought Threshold',
    },
  ],
  pickups: [
    // Exact preserved Wave 2A pickups: d3_skill_hover, d3_hp_1, d3_crystal_boss
    { id: 'd3_skill_hover', sceneId: 'Dungeon3', pos: { x: 32, y: 29 }, kind: 'Skill', itemId: 'Hover', amount: 1 },
    { id: 'd3_hp_1', sceneId: 'Dungeon3', pos: { x: -32, y: 29 }, kind: 'HpShard', amount: 1 },
    { id: 'd3_crystal_boss', sceneId: 'Dungeon3', pos: { x: -4, y: 96 }, kind: 'CrystalBoss', amount: 1 },
    // Dungeon key & SuperCrystal caches
    { id: 'd3_key_1', sceneId: 'Dungeon3', pos: { x: -32, y: 38 }, kind: 'DungeonKey', itemId: 'Dungeon3', amount: 1 },
    { id: 'd3_sc_east', sceneId: 'Dungeon3', pos: { x: 32, y: 20 }, kind: 'SuperCrystal', amount: 6 },
    { id: 'd3_sc_victory', sceneId: 'Dungeon3', pos: { x: 4, y: 96 }, kind: 'SuperCrystal', amount: 10 },
  ],
  enemies: [
    // Central Aqueduct encounter group
    { id: 'd3_slider_1', family: 'Slider', tier: 3, size: 'Medium', level: 4, pos: { x: -6, y: 26 }, arenaGroup: 'd3_aqueduct' },
    { id: 'd3_junker_1', family: 'Junker', tier: 3, size: 'Medium', level: 4, pos: { x: 6, y: 26 }, arenaGroup: 'd3_aqueduct' },
    { id: 'd3_fisher_1', family: 'Fisher', tier: 2, size: 'Medium', level: 4, pos: { x: 0, y: 31 }, arenaGroup: 'd3_aqueduct' },
    { id: 'd3_frogger_1', family: 'Frogger', tier: 2, size: 'Medium', level: 4, pos: { x: -7, y: 36 }, arenaGroup: 'd3_aqueduct' },
    { id: 'd3_bouncer_1', family: 'Bouncer', tier: 3, size: 'Medium', level: 4, pos: { x: 7, y: 36 }, arenaGroup: 'd3_aqueduct' },
    // Outer wing flankers
    { id: 'd3_west_jarrer', family: 'Jarrer', tier: 2, size: 'Medium', level: 4, pos: { x: -28, y: 29 } },
    { id: 'd3_east_squider', family: 'Squider', tier: 3, size: 'Medium', level: 4, pos: { x: 28, y: 29 } },
  ],
  bossIds: ['Dungeon3_Boss3'],
  npcs: [],
};

// ============================================================================
// 3. DUNGEON 4 — MONUMENT OF SILENCE (Eerie Mossy Ruin, ZERO Live Bosses,
//                BossDead4 Fallen Guardian Shrine + Dungeon4CrystalBoss Pedestal!)
// ============================================================================

const D4_BOUNDS: Rect = { x: -28, y: -6, w: 56, h: 66 };

export const DUNGEON4_SCENE: WorldSceneDef = {
  id: 'Dungeon4',
  buildIndex: 10,
  displayName: 'Monument of Silence (Dungeon IV)',
  playable: true,
  defaultBiome: 'DeadVillage',
  defaultRegion: 'Swamp',
  cellSize: GRID_CELL_SIZE,
  bounds: D4_BOUNDS,
  defaultSpawn: { x: 0, y: 2 },
  biomeZones: [
    { id: 'd4_zone_main', biome: 'DeadVillage', regionId: 'Swamp', bounds: D4_BOUNDS },
    { id: 'd4_zone_shrine', biome: 'Cemetery', regionId: 'Swamp', bounds: { x: -24, y: 24, w: 48, h: 34 } },
  ],
  obstacles: [
    ...frameRoomWalls('d4_outer', D4_BOUNDS, 2),

    // Moss-draped entry ruins
    wall('d4_entry_w', -26, -4, 16, 12, 'Cliff3', 3),
    wall('d4_entry_e', 10, -4, 16, 12, 'Cliff3', 3),

    // Flooded silent vestibule pools
    waterRect('d4_pool_sw', -24, 10, 14, 12, false),
    waterRect('d4_pool_se', 10, 10, 14, 12, false),
    lowFence('d4_colonnade_w', -8, 12, 2, 8),
    lowFence('d4_colonnade_e', 6, 12, 2, 8),

    // Ruined shrine threshold archway
    wall('d4_arch_w', -26, 22, 20, 2, 'Cliff2', 2),
    wall('d4_arch_e', 6, 22, 20, 2, 'Cliff2', 2),

    // Serene memorial pools flanking BossDead4 fallen guardian shrine at (0, 34)
    waterRect('d4_shrine_moat_w', -22, 28, 10, 18, false),
    waterRect('d4_shrine_moat_e', 12, 28, 10, 18, false),
    bridgeRect('d4_shrine_bridge_w', -22, 34, 10, 4),
    bridgeRect('d4_shrine_bridge_e', 12, 34, 10, 4),

    // Shattered low obelisks framing the fallen guardian monument
    lowFence('d4_monolith_sw', -8, 30, 2, 2),
    lowFence('d4_monolith_se', 6, 30, 2, 2),
    lowFence('d4_monolith_nw', -8, 38, 2, 2),
    lowFence('d4_monolith_ne', 6, 38, 2, 2),
  ],
  springboards: [],
  portals: [
    {
      id: 'portal_dungeon4_to_overworld',
      fromScene: 'Dungeon4',
      toScene: 'Overworld',
      pos: { x: 0, y: -2 },
      targetPos: { x: -196, y: -176 },
      radius: 2.3,
      label: 'Return to Mistmire Swamp',
    },
  ],
  checkpoints: [
    {
      id: 'cp_dungeon4_entry',
      sceneId: 'Dungeon4',
      regionId: 'Swamp',
      pos: { x: 0, y: 5 },
      isTeleportBeacon: true,
      displayName: 'Monument of Silence',
    },
    {
      id: 'cp_dungeon4_shrine',
      sceneId: 'Dungeon4',
      regionId: 'Swamp',
      pos: { x: 0, y: 26 },
      isTeleportBeacon: false,
      displayName: 'Fallen Guardian Shrine',
    },
  ],
  pickups: [
    // Ceremonial Boss Crystal pedestal behind the fallen BossDead4 shrine!
    {
      id: 'Dungeon4CrystalBoss',
      sceneId: 'Dungeon4',
      pos: { x: 0, y: 44 },
      kind: 'CrystalBoss',
      itemId: 'Dungeon4CrystalBoss',
      amount: 1,
    },
    // Exact preserved Wave 2A LoreTablet pickup!
    {
      id: 'd4_lore_4',
      sceneId: 'Dungeon4',
      pos: { x: 0, y: 52 },
      kind: 'LoreTablet',
      itemId: 'LorePickup4',
      amount: 1,
    },
    {
      id: 'd4_sc_memorial',
      sceneId: 'Dungeon4',
      pos: { x: -17, y: 36 },
      kind: 'SuperCrystal',
      amount: 6,
    },
  ],
  enemies: [
    // Two hushed mossy sentinels in the outer vestibule; inner fallen-boss sanctuary stays eerily silent
    { id: 'd4_outer_timber', family: 'Timber', tier: 2, size: 'Medium', level: 4, pos: { x: -3, y: 16 } },
    { id: 'd4_outer_frogger', family: 'Frogger', tier: 2, size: 'Small', level: 4, pos: { x: 3, y: 16 } },
  ],
  // STRICT RETAIL INVARIANT: Dungeon4 has ZERO live bosses!
  bossIds: [],
  hasDeadBossShrine: true,
  deadBossShrinePos: { x: 0, y: 34 },
  npcs: [],
};

// ============================================================================
// 4. DUNGEON 5 — ABYSSAL SANCTUM (Obsidian Citadel, Dungeon5BulletBlocker Halls,
//                Twin MinibossDarkerA/B, & Boss4 2-Form Final Sanctum!)
// ============================================================================

const D5_BOUNDS: Rect = { x: -38, y: -6, w: 76, h: 112 };

export const DUNGEON5_SCENE: WorldSceneDef = {
  id: 'Dungeon5',
  buildIndex: 11,
  displayName: 'Abyssal Sanctum (Dungeon V)',
  playable: true,
  defaultBiome: 'Void',
  defaultRegion: 'Abyss',
  cellSize: GRID_CELL_SIZE,
  bounds: D5_BOUNDS,
  defaultSpawn: { x: 0, y: 2 },
  biomeZones: [
    { id: 'd5_zone_main', biome: 'Void', regionId: 'Abyss', bounds: D5_BOUNDS },
    { id: 'd5_zone_darker_w', biome: 'Abyss', regionId: 'Abyss', bounds: { x: -36, y: 24, w: 24, h: 30 } },
    { id: 'd5_zone_darker_e', biome: 'Abyss', regionId: 'Abyss', bounds: { x: 12, y: 24, w: 24, h: 30 } },
    { id: 'd5_zone_sovereign', biome: 'Primordial', regionId: 'Abyss', bounds: { x: -28, y: 60, w: 56, h: 44 } },
  ],
  obstacles: [
    ...frameRoomWalls('d5_outer', D5_BOUNDS, 2),

    // Grand Obsidian Nave south corners (leaves X[-26..26], Y[6..22] & Overworld side targets (-14,10)/(14,10) 100% open!)
    wall('d5_nave_sw', -36, -4, 18, 10, 'Cliff4', 4),
    wall('d5_nave_se', 18, -4, 18, 10, 'Cliff4', 4),
    wall('d5_nave_w_flank', -36, 6, 8, 16, 'Cliff3', 3),
    wall('d5_nave_e_flank', 28, 6, 8, 16, 'Cliff3', 3),

    // Obsidian arch dividers between Nave (Y<=22) and Twin Darker Halls + Central Ascension Bridge (Y>=24)
    // Leaves 3 clear portals/arches: West Hall X[-28..-20], Center Bridge X[-6..6], East Hall X[20..28]
    wall('d5_div_far_w', -36, 22, 8, 2, 'Cliff3', 3),
    wall('d5_div_mid_w', -20, 22, 14, 2, 'Cliff3', 3),
    wall('d5_div_mid_e', 6, 22, 14, 2, 'Cliff3', 3),
    wall('d5_div_far_e', 28, 22, 8, 2, 'Cliff3', 3),

    // Interior walls separating West DarkerA Hall (X[-36..-12]), Central Bridge (X[-10..10]), East DarkerB Hall (X[12..36])
    wall('d5_hall_sep_w', -12, 24, 2, 32, 'Cliff4', 4),
    wall('d5_hall_sep_e', 10, 24, 2, 32, 'Cliff4', 4),

    // Void chasms framing the Central Ascension Causeway (X[-6..6] walkable stone causeway!)
    holeRect('d5_void_chasm_w', -10, 28, 4, 22),
    holeRect('d5_void_chasm_e', 6, 28, 4, 22),

    // North ceiling of Twin Darker Halls & Final Boss4 Gate (Y=54..60)
    wall('d5_darker_n_w', -36, 54, 26, 6, 'Cliff4', 4),
    wall('d5_darker_n_e', 10, 54, 26, 6, 'Cliff4', 4),
    wall('d5_boss_div_l', -10, 58, 6, 2, 'Cliff4', 4),
    wall('d5_boss_div_r', 4, 58, 6, 2, 'Cliff4', 4),
    crystalWall('d5_boss_door', -4, 58, 8, 2, 8, 'BossDoor'),

    // Final Sovereign Sanctum — Boss4 2-Form Arena (X[-26..26], Y[60..104] wide open!)
    wall('d5_sanctum_w', -36, 60, 10, 44, 'Cliff4', 4),
    wall('d5_sanctum_e', 26, 60, 10, 44, 'Cliff4', 4),
    lowFence('d5_sanctum_pillar_sw', -20, 66, 2, 2),
    lowFence('d5_sanctum_pillar_se', 18, 66, 2, 2),
    lowFence('d5_sanctum_pillar_nw', -20, 94, 2, 2),
    lowFence('d5_sanctum_pillar_ne', 18, 94, 2, 2),
  ],
  springboards: [],
  portals: [
    // Exact 4 preserved Wave 2A portals matching Overworld main + west/east gates!
    {
      id: 'portal_dungeon5_to_overworld',
      fromScene: 'Dungeon5',
      toScene: 'Overworld',
      pos: { x: 0, y: -2 },
      targetPos: { x: 0, y: 210 },
      radius: 2.3,
      label: 'Return to Abyssal Ridge',
    },
    {
      id: 'portal_dungeon5_west_to_overworld',
      fromScene: 'Dungeon5',
      toScene: 'Overworld',
      pos: { x: -24, y: 10 },
      targetPos: { x: -28, y: 210 },
      radius: 2.0,
      label: 'Abyssal West Gate',
    },
    {
      id: 'portal_dungeon5_east_to_overworld',
      fromScene: 'Dungeon5',
      toScene: 'Overworld',
      pos: { x: 24, y: 10 },
      targetPos: { x: 28, y: 210 },
      radius: 2.0,
      label: 'Abyssal East Gate',
    },
    {
      id: 'portal_dungeon5_victory',
      fromScene: 'Dungeon5',
      toScene: 'Overworld',
      pos: { x: 0, y: 99 },
      targetPos: { x: 0, y: 4 },
      radius: 2.2,
      label: 'Return to Emerald Town',
    },
  ],
  checkpoints: [
    {
      id: 'cp_dungeon5_entry',
      sceneId: 'Dungeon5',
      regionId: 'Abyss',
      pos: { x: 0, y: 5 },
      isTeleportBeacon: true,
      displayName: 'Abyssal Sanctum Entry',
    },
    {
      id: 'cp_dungeon5_preboss',
      sceneId: 'Dungeon5',
      regionId: 'Abyss',
      pos: { x: 0, y: 54 },
      isTeleportBeacon: true,
      displayName: 'Sovereign Threshold',
    },
  ],
  pickups: [
    { id: 'd5_key_west', sceneId: 'Dungeon5', pos: { x: -24, y: 50 }, kind: 'DungeonKey', itemId: 'Dungeon5', amount: 1 },
    { id: 'd5_key_east', sceneId: 'Dungeon5', pos: { x: 24, y: 50 }, kind: 'DungeonKey', itemId: 'Dungeon5', amount: 1 },
    { id: 'd5_sc_sanctum', sceneId: 'Dungeon5', pos: { x: 0, y: 94 }, kind: 'SuperCrystal', amount: 12 },
  ],
  enemies: [
    // Invincible mass=100 Dungeon5BulletBlocker sentinels shielding obsidian elite squads!
    { id: 'd5_blocker_1', family: 'Dungeon5BulletBlocker', tier: 3, size: 'Big', level: 7, pos: { x: -8, y: 13 } },
    { id: 'd5_blocker_2', family: 'Dungeon5BulletBlocker', tier: 3, size: 'Big', level: 7, pos: { x: 8, y: 13 } },
    { id: 'd5_blocker_3', family: 'Dungeon5BulletBlocker', tier: 3, size: 'Big', level: 7, pos: { x: -3, y: 34 } },
    { id: 'd5_blocker_4', family: 'Dungeon5BulletBlocker', tier: 3, size: 'Big', level: 7, pos: { x: 3, y: 44 } },
    // Nave obsidian vanguard
    { id: 'd5_nave_sneaker', family: 'Sneaker', tier: 3, size: 'Medium', level: 7, pos: { x: -11, y: 17 }, arenaGroup: 'd5_nave' },
    { id: 'd5_nave_crosser', family: 'Crosser', tier: 3, size: 'Medium', level: 7, pos: { x: 0, y: 18 }, arenaGroup: 'd5_nave' },
    { id: 'd5_nave_piercer', family: 'Piercer', tier: 3, size: 'Medium', level: 7, pos: { x: 11, y: 17 }, arenaGroup: 'd5_nave' },
    // Ascension Bridge elite guards behind BulletBlockers
    { id: 'd5_bridge_slider', family: 'Slider', tier: 3, size: 'Big', level: 7, pos: { x: 0, y: 39 }, arenaGroup: 'd5_bridge' },
    { id: 'd5_bridge_junker', family: 'Junker', tier: 3, size: 'Big', level: 7, pos: { x: 0, y: 48 }, arenaGroup: 'd5_bridge' },
  ],
  bossIds: ['Dungeon5_Miniboss_DarkerA', 'Dungeon5_Miniboss_DarkerB', 'Dungeon5_Boss4'],
  npcs: [],
};

// ============================================================================
// 5. TEMPLE 2 — TEMPLE OF TIME (MinibossScarabB + Power of Time Slow Shrine)
// ============================================================================

const T2_BOUNDS: Rect = { x: -26, y: -6, w: 52, h: 78 };

export const TEMPLE2_SCENE: WorldSceneDef = {
  id: 'Temple2',
  buildIndex: 13,
  displayName: 'Temple of Time',
  playable: true,
  defaultBiome: 'Temple',
  defaultRegion: 'Forest',
  cellSize: GRID_CELL_SIZE,
  bounds: T2_BOUNDS,
  defaultSpawn: { x: 0, y: 2 },
  biomeZones: [
    { id: 't2_zone_main', biome: 'Temple', regionId: 'Forest', bounds: T2_BOUNDS },
  ],
  obstacles: [
    ...frameRoomWalls('t2_outer', T2_BOUNDS, 2),

    // Gilded entry portico
    wall('t2_entry_w', -24, -4, 14, 14, 'Cliff2', 2),
    wall('t2_entry_e', 10, -4, 14, 14, 'Cliff2', 2),

    // Hourglass Gauntlet golden reflection pools & marble pillars (Y[10..28])
    waterRect('t2_pool_w', -24, 10, 9, 18, false),
    waterRect('t2_pool_e', 15, 10, 9, 18, false),
    lowFence('t2_pillar_sw', -8, 16, 2, 2),
    lowFence('t2_pillar_se', 6, 16, 2, 2),
    lowFence('t2_pillar_nw', -8, 24, 2, 2),
    lowFence('t2_pillar_ne', 6, 24, 2, 2),

    // Chrono Sanctum threshold (Y=28..30)
    wall('t2_gate_w', -24, 28, 18, 2, 'Cliff3', 3),
    wall('t2_gate_e', 6, 28, 18, 2, 'Cliff3', 3),

    // Chrono Sanctum (X[-20..20], Y[30..58] open for ScarabB Sneak + Boomerang fight!)
    wall('t2_sanctum_w', -24, 30, 4, 28, 'Cliff3', 3),
    wall('t2_sanctum_e', 20, 30, 4, 28, 'Cliff3', 3),
    lowFence('t2_clock_brazier_sw', -16, 34, 2, 2),
    lowFence('t2_clock_brazier_se', 14, 34, 2, 2),

    // Altar of Time framing (Y[58..70])
    wall('t2_altar_w', -24, 58, 15, 12, 'Cliff3', 3),
    wall('t2_altar_e', 9, 58, 15, 12, 'Cliff3', 3),
  ],
  springboards: [],
  portals: [
    // Exact 2 preserved Wave 2A portals
    {
      id: 'portal_temple2_to_overworld',
      fromScene: 'Temple2',
      toScene: 'Overworld',
      pos: { x: 0, y: -2 },
      targetPos: { x: -168, y: -28 },
      radius: 2.3,
      label: 'Return to Whispering Grove',
    },
    {
      id: 'portal_temple2_exit',
      fromScene: 'Temple2',
      toScene: 'Overworld',
      pos: { x: 6, y: 65 },
      targetPos: { x: -168, y: -28 },
      radius: 2.1,
      label: 'Return to Whispering Grove',
    },
  ],
  checkpoints: [
    {
      id: 'cp_temple2_entry',
      sceneId: 'Temple2',
      regionId: 'Forest',
      pos: { x: 0, y: 5 },
      isTeleportBeacon: true,
      displayName: 'Temple of Time',
    },
  ],
  pickups: [
    { id: 't2_sc_1', sceneId: 'Temple2', pos: { x: -11, y: 20 }, kind: 'SuperCrystal', amount: 6 },
    // Exact preserved Wave 2A Power pickup!
    { id: 't2_power_slow', sceneId: 'Temple2', pos: { x: 0, y: 65 }, kind: 'Power', itemId: 'Slow', amount: 1 },
  ],
  enemies: [
    { id: 't2_sneaker_1', family: 'Sneaker', tier: 2, size: 'Small', level: 3, pos: { x: -5, y: 15 }, arenaGroup: 't2_chronos_gauntlet' },
    { id: 't2_dodger_1', family: 'Dodger', tier: 2, size: 'Small', level: 3, pos: { x: 5, y: 15 }, arenaGroup: 't2_chronos_gauntlet' },
    { id: 't2_crosser_1', family: 'Crosser', tier: 2, size: 'Medium', level: 3, pos: { x: 0, y: 21 }, arenaGroup: 't2_chronos_gauntlet' },
    { id: 't2_fisher_1', family: 'Fisher', tier: 2, size: 'Medium', level: 3, pos: { x: -5, y: 25 }, arenaGroup: 't2_chronos_gauntlet' },
    { id: 't2_blober_1', family: 'Blober', tier: 2, size: 'Medium', level: 3, pos: { x: 5, y: 25 }, arenaGroup: 't2_chronos_gauntlet' },
  ],
  bossIds: ['Temple2_Miniboss_ScarabB'],
  npcs: [],
};

// ============================================================================
// 6. TEMPLE 3 — TEMPLE OF SPIRITS (MinibossScarabC + Power of Spirits Ally
//               + 2 Embedded Race Courses Temple3Race0 & Temple3Race1!)
// ============================================================================

const T3_BOUNDS: Rect = { x: -46, y: -6, w: 92, h: 82 };

export const TEMPLE3_SCENE: WorldSceneDef = {
  id: 'Temple3',
  buildIndex: 14,
  displayName: 'Temple of Spirits',
  playable: true,
  defaultBiome: 'Temple',
  defaultRegion: 'Desert',
  cellSize: GRID_CELL_SIZE,
  bounds: T3_BOUNDS,
  defaultSpawn: { x: 0, y: 2 },
  biomeZones: [
    { id: 't3_zone_main', biome: 'Temple', regionId: 'Desert', bounds: T3_BOUNDS },
    { id: 't3_zone_race_west', biome: 'Desert', regionId: 'Desert', bounds: { x: -44, y: 10, w: 24, h: 34 } },
    { id: 't3_zone_race_east', biome: 'Abyss', regionId: 'Abyss', bounds: { x: 20, y: 10, w: 24, h: 34 } },
  ],
  obstacles: [
    ...frameRoomWalls('t3_outer', T3_BOUNDS, 2),

    // Entry vestibule (X[-14..14], Y[-4..10] open)
    wall('t3_entry_w', -44, -4, 30, 14, 'Cliff2', 2),
    wall('t3_entry_e', 14, -4, 30, 14, 'Cliff2', 2),

    // Wing walls separating Central Spirit Nave from West Spirit Trial Ring (Temple3Race0) & East Astral Trial Ring (Temple3Race1)
    // West Ring X[-44..-20], Y[10..44] stays 100% open for 11-checkpoint Race_Desert (Temple3Race0)!
    // East Ring X[20..44], Y[10..44] stays 100% open for 13-checkpoint Race_Abyss (Temple3Race1)!
    wall('t3_wing_w_s', -20, 10, 2, 10, 'Cliff2', 2),
    wall('t3_wing_w_n', -20, 30, 2, 14, 'Cliff2', 2),
    wall('t3_wing_e_s', 18, 10, 2, 10, 'Cliff2', 2),
    wall('t3_wing_e_n', 18, 30, 2, 14, 'Cliff2', 2),

    // Low decorative pillars in Central Spirit Nave
    lowFence('t3_nave_pillar_sw', -9, 16, 2, 2),
    lowFence('t3_nave_pillar_se', 7, 16, 2, 2),
    lowFence('t3_nave_pillar_nw', -9, 25, 2, 2),
    lowFence('t3_nave_pillar_ne', 7, 25, 2, 2),

    // Gate into Aegis Sanctum (Y=31..33)
    wall('t3_gate_w', -18, 31, 12, 2, 'Cliff3', 3),
    wall('t3_gate_e', 6, 31, 12, 2, 'Cliff3', 3),

    // North caps above side race wings + Aegis Sanctum framing (X[-20..20], Y[33..62] wide open for ScarabC!)
    wall('t3_race_n_w', -44, 44, 24, 30, 'Cliff3', 3),
    wall('t3_race_n_e', 20, 44, 24, 30, 'Cliff3', 3),
    lowFence('t3_aegis_brazier_sw', -16, 37, 2, 2),
    lowFence('t3_aegis_brazier_se', 14, 37, 2, 2),

    // Altar of Spirits framing (Y[62..74])
    wall('t3_altar_w', -20, 62, 11, 12, 'Cliff3', 3),
    wall('t3_altar_e', 9, 62, 11, 12, 'Cliff3', 3),
  ],
  springboards: [],
  portals: [
    // Exact 2 preserved Wave 2A portals
    {
      id: 'portal_temple3_to_overworld',
      fromScene: 'Temple3',
      toScene: 'Overworld',
      pos: { x: 0, y: -2 },
      targetPos: { x: 204, y: -44 },
      radius: 2.3,
      label: 'Return to Amber Dunes',
    },
    {
      id: 'portal_temple3_exit',
      fromScene: 'Temple3',
      toScene: 'Overworld',
      pos: { x: 6, y: 69 },
      targetPos: { x: 204, y: -44 },
      radius: 2.1,
      label: 'Return to Amber Dunes',
    },
  ],
  checkpoints: [
    {
      id: 'cp_temple3_entry',
      sceneId: 'Temple3',
      regionId: 'Desert',
      pos: { x: 0, y: 5 },
      isTeleportBeacon: true,
      displayName: 'Temple of Spirits',
    },
  ],
  pickups: [
    { id: 't3_sc_1', sceneId: 'Temple3', pos: { x: -12, y: 21 }, kind: 'SuperCrystal', amount: 6 },
    // Exact preserved Wave 2A Power pickup!
    { id: 't3_power_ally', sceneId: 'Temple3', pos: { x: 0, y: 69 }, kind: 'Power', itemId: 'Ally', amount: 1 },
  ],
  enemies: [
    { id: 't3_slider_1', family: 'Slider', tier: 3, size: 'Medium', level: 4, pos: { x: -6, y: 16 }, arenaGroup: 't3_spirit_gauntlet' },
    { id: 't3_squider_1', family: 'Squider', tier: 3, size: 'Medium', level: 4, pos: { x: 6, y: 16 }, arenaGroup: 't3_spirit_gauntlet' },
    { id: 't3_piercer_1', family: 'Piercer', tier: 3, size: 'Small', level: 4, pos: { x: -5, y: 24 }, arenaGroup: 't3_spirit_gauntlet' },
    { id: 't3_junker_1', family: 'Junker', tier: 3, size: 'Medium', level: 4, pos: { x: 5, y: 24 }, arenaGroup: 't3_spirit_gauntlet' },
    { id: 't3_sneaker_1', family: 'Sneaker', tier: 3, size: 'Medium', level: 4, pos: { x: 0, y: 27 }, arenaGroup: 't3_spirit_gauntlet' },
  ],
  bossIds: ['Temple3_Miniboss_ScarabC'],
  npcs: [],
};

// ============================================================================
// 7. SNOW — FROSTCROWN SUMMIT (Alpine Climb, UnchosenPurpleSnow NPC,
//           & BossTrueLast 8-Phase Celestial Summit!)
// ============================================================================

const SNOW_BOUNDS: Rect = { x: -34, y: -6, w: 68, h: 98 };

export const SNOW_SCENE: WorldSceneDef = {
  id: 'Snow',
  buildIndex: 15,
  displayName: 'Frostcrown Summit',
  playable: true,
  defaultBiome: 'Snow',
  defaultRegion: 'Abyss',
  cellSize: GRID_CELL_SIZE,
  bounds: SNOW_BOUNDS,
  defaultSpawn: { x: 0, y: 2 },
  biomeZones: [
    { id: 'snow_zone_base', biome: 'Snow', regionId: 'Abyss', bounds: SNOW_BOUNDS },
    { id: 'snow_zone_celestial', biome: 'Primordial', regionId: 'Abyss', bounds: { x: -28, y: 50, w: 56, h: 42 } },
  ],
  obstacles: [
    ...frameRoomWalls('snow_outer', SNOW_BOUNDS, 2),

    // Base Camp alpine ridges (keeps (-12, 12) Overworld west trail landing & (-24, 12) portal 100% clear!)
    wall('snow_base_sw', -32, -4, 18, 10, 'Cliff3', 3),
    wall('snow_base_se', 14, -4, 18, 12, 'Cliff3', 3),
    wall('snow_ridge_e1', 22, 8, 10, 14, 'Cliff3', 3),
    lowFence('snow_camp_lantern_l', -6, 12, 2, 2),
    lowFence('snow_camp_lantern_r', 6, 12, 2, 2),

    // Glacial Switchback Ascent (Y[18..44]) with icy crevasses & alpine timber bridges
    wall('snow_ascent_w', -32, 18, 12, 32, 'Cliff4', 4),
    wall('snow_ascent_e', 20, 22, 12, 28, 'Cliff4', 4),
    holeRect('snow_crevasse_w', -18, 28, 12, 5),
    holeRect('snow_crevasse_e', 6, 28, 12, 5),
    bridgeRect('snow_bridge_w', -14, 28, 4, 5),
    bridgeRect('snow_bridge_e', 10, 28, 4, 5),
    lowFence('snow_cairn_w', -10, 38, 2, 2),
    lowFence('snow_cairn_e', 8, 38, 2, 2),

    // Pre-Summit narrow alpine pass (X[-8..8], Y[44..52])
    wall('snow_pass_w', -32, 46, 24, 6, 'Cliff4', 4),
    wall('snow_pass_e', 8, 46, 24, 6, 'Cliff4', 4),

    // Celestial Summit Plateau (X[-24..24], Y[52..90] wide open 48x38 BossTrueLast arena!)
    wall('snow_summit_w', -32, 52, 8, 38, 'Cliff4', 4),
    wall('snow_summit_e', 24, 52, 8, 38, 'Cliff4', 4),
    lowFence('snow_star_pillar_sw', -20, 56, 2, 2),
    lowFence('snow_star_pillar_se', 18, 56, 2, 2),
    lowFence('snow_star_pillar_nw', -20, 82, 2, 2),
    lowFence('snow_star_pillar_ne', 18, 82, 2, 2),
  ],
  springboards: [
    { id: 'snow_spring_up', pos: { x: 0, y: 25 }, dir: { x: 0, y: 1 } },
  ],
  portals: [
    // Exact 3 preserved Wave 2A portals
    {
      id: 'portal_snow_to_overworld',
      fromScene: 'Snow',
      toScene: 'Overworld',
      pos: { x: 0, y: -2 },
      targetPos: { x: 110, y: 208 },
      radius: 2.3,
      label: 'Descend to Abyssal Ridge',
    },
    {
      id: 'portal_snow_west_to_overworld',
      fromScene: 'Snow',
      toScene: 'Overworld',
      pos: { x: -24, y: 12 },
      targetPos: { x: 94, y: 210 },
      radius: 2.0,
      label: 'Frostcrown West Trail',
    },
    {
      id: 'portal_snow_summit_return',
      fromScene: 'Snow',
      toScene: 'Overworld',
      pos: { x: 0, y: 86 },
      targetPos: { x: 0, y: 4 },
      radius: 2.2,
      label: 'Return to Emerald Town',
    },
  ],
  checkpoints: [
    {
      id: 'cp_snow_entry',
      sceneId: 'Snow',
      regionId: 'Abyss',
      pos: { x: 0, y: 5 },
      isTeleportBeacon: true,
      displayName: 'Frostcrown Base Camp',
    },
    {
      id: 'cp_snow_summit',
      sceneId: 'Snow',
      regionId: 'Abyss',
      pos: { x: 0, y: 49 },
      isTeleportBeacon: true,
      displayName: 'Celestial Overlook',
    },
  ],
  pickups: [
    { id: 'snow_sc_ridge', sceneId: 'Snow', pos: { x: 14, y: 16 }, kind: 'SuperCrystal', amount: 8 },
    { id: 'snow_sc_summit', sceneId: 'Snow', pos: { x: 0, y: 81 }, kind: 'SuperCrystal', amount: 15 },
  ],
  enemies: [
    // Alpine T3 vanguard along the glacial switchback
    { id: 'snow_sneaker_1', family: 'Sneaker', tier: 3, size: 'Medium', level: 8, pos: { x: -9, y: 22 }, arenaGroup: 'snow_ascent' },
    { id: 'snow_slider_1', family: 'Slider', tier: 3, size: 'Big', level: 8, pos: { x: 9, y: 22 }, arenaGroup: 'snow_ascent' },
    { id: 'snow_bouncer_1', family: 'Bouncer', tier: 3, size: 'Medium', level: 8, pos: { x: -7, y: 36 }, arenaGroup: 'snow_ascent' },
    { id: 'snow_piercer_1', family: 'Piercer', tier: 3, size: 'Medium', level: 8, pos: { x: 7, y: 36 }, arenaGroup: 'snow_ascent' },
    { id: 'snow_timber_1', family: 'Timber', tier: 3, size: 'Big', level: 8, pos: { x: 0, y: 41 }, arenaGroup: 'snow_ascent' },
  ],
  bossIds: ['Snow_BossTrueLast'],
  npcs: [
    // Exact preserved Wave 2A NPC #20: UnchosenPurpleSnow!
    {
      id: 'UnchosenPurpleSnow',
      sceneId: 'Snow',
      pos: { x: -10, y: 14 },
      startsCrystalized: false,
      displayName: 'Summit Shade',
      role: 'special',
      dialogLines: [
        'You shattered the Abyssal Sovereign, yet one final echo lingers above the clouds.',
        'At the crown of winter awaits the Primordial Architect. Cleanse the sky and bring true peace!',
      ],
    },
  ],
};

// ============================================================================
// 8. CAVE ARENA — COLOSSEUM HUB (25 Portals, 10 Stages, 7 Hardcore Bosses,
//                 20 Hitless Medals, & CaveArenaRace0 46.32s/17 loops/32 cp!)
// ============================================================================

const CAVE_ARENA_PORTALS: readonly PortalDef[] = [
  // 1. Main Exit to Overworld Beach/Desert Arena Entrance
  {
    id: 'portal_cavearena_to_overworld',
    fromScene: 'CaveArena',
    toScene: 'Overworld',
    pos: { x: 0, y: -18 },
    targetPos: { x: 164, y: -100 },
    radius: 2.3,
    label: 'Return to Overworld',
  },
  // 2..21. 10 Stage Trial Bays (5 West pairs + 5 East pairs cleanly along outer corridors!)
  ...[0, 1, 2, 3, 4].flatMap((idx): PortalDef[] => {
    const y = -12 + idx * 10;
    return [
      {
        id: `portal_arena_stage_${idx + 1}_in`,
        fromScene: 'CaveArena',
        toScene: 'CaveArena',
        pos: { x: -26, y },
        targetPos: { x: -34, y: y + 4 },
        radius: 1.5,
        label: `Stage ${idx + 1} Ready Bay`,
      },
      {
        id: `portal_arena_stage_${idx + 1}_out`,
        fromScene: 'CaveArena',
        toScene: 'CaveArena',
        pos: { x: -38, y },
        targetPos: { x: -22, y: y + 4 },
        radius: 1.5,
        label: 'Arena Floor',
      },
    ];
  }),
  ...[5, 6, 7, 8, 9].flatMap((idx): PortalDef[] => {
    const y = -12 + (idx - 5) * 10;
    return [
      {
        id: `portal_arena_stage_${idx + 1}_in`,
        fromScene: 'CaveArena',
        toScene: 'CaveArena',
        pos: { x: 26, y },
        targetPos: { x: 34, y: y + 4 },
        radius: 1.5,
        label: `Stage ${idx + 1} Ready Bay`,
      },
      {
        id: `portal_arena_stage_${idx + 1}_out`,
        fromScene: 'CaveArena',
        toScene: 'CaveArena',
        pos: { x: 38, y },
        targetPos: { x: 22, y: y + 4 },
        radius: 1.5,
        label: 'Arena Floor',
      },
    ];
  }),
  // 22..25. 4 North Gallery & Spectator Shortcut Portals (2 Bidirectional Pairs)
  { id: 'portal_arena_gallery_w_a', fromScene: 'CaveArena', toScene: 'CaveArena', pos: { x: -16, y: 34 }, targetPos: { x: 10, y: 34 }, radius: 1.5, label: 'East Gallery' },
  { id: 'portal_arena_gallery_e_a', fromScene: 'CaveArena', toScene: 'CaveArena', pos: { x: 16, y: 34 }, targetPos: { x: -10, y: 34 }, radius: 1.5, label: 'West Gallery' },
  { id: 'portal_arena_hall_s_w', fromScene: 'CaveArena', toScene: 'CaveArena', pos: { x: -16, y: -18 }, targetPos: { x: 10, y: -18 }, radius: 1.5, label: 'South East Hall' },
  { id: 'portal_arena_hall_s_e', fromScene: 'CaveArena', toScene: 'CaveArena', pos: { x: 16, y: -18 }, targetPos: { x: -10, y: -18 }, radius: 1.5, label: 'South West Hall' },
];

const CAVE_ARENA_BOUNDS: Rect = { x: -42, y: -22, w: 84, h: 60 };

export const CAVE_ARENA_SCENE: WorldSceneDef = {
  id: 'CaveArena',
  buildIndex: 5,
  displayName: 'Cavern Arena',
  playable: true,
  defaultBiome: 'Arena',
  defaultRegion: 'None',
  cellSize: GRID_CELL_SIZE,
  bounds: CAVE_ARENA_BOUNDS,
  defaultSpawn: { x: 0, y: -10 },
  biomeZones: [
    { id: 'CaveArena_default_zone', biome: 'Arena', regionId: 'None', bounds: CAVE_ARENA_BOUNDS },
    { id: 'CaveArena_race_gallery', biome: 'CaveRace', regionId: 'Beach', bounds: { x: -22, y: 24, w: 44, h: 12 } },
  ],
  obstacles: [
    ...frameRoomWalls('CaveArena_frame', CAVE_ARENA_BOUNDS, 2),
    // Colosseum spectator balustrades (WallLow) framing North Gallery & corner plinths cleanly OUTSIDE
    // the X[-22..22], Y[-15..22] combat floor, all 25 portals, and the CaveArenaRace0 32-cp circuit!
    lowFence('arena_rail_nw', -23, 24, 14, 2),
    lowFence('arena_rail_ne', 9, 24, 14, 2),
    lowFence('arena_plinth_sw', -23, -16, 2, 2),
    lowFence('arena_plinth_se', 21, -16, 2, 2),
    lowFence('arena_gallery_pedestal', -3, 30, 6, 2),
  ],
  springboards: [],
  portals: CAVE_ARENA_PORTALS,
  checkpoints: [
    {
      id: 'cp_cavearena_entry',
      sceneId: 'CaveArena',
      regionId: 'None',
      pos: { x: 0, y: -6 },
      isTeleportBeacon: true,
      displayName: 'Cavern Arena',
    },
    {
      id: 'cp_cavearena_gallery',
      sceneId: 'CaveArena',
      regionId: 'None',
      pos: { x: 0, y: 28 },
      isTeleportBeacon: false,
      displayName: 'Champion Gallery',
    },
  ],
  pickups: [],
  enemies: [],
  bossIds: [],
  npcs: [],
};

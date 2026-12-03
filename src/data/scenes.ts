import {
  GRID_CELL_SIZE,
  SCENE_IDS,
  SR_LAYERS,
  type PortalDef,
  type Rect,
  type SceneId,
  type SceneObstacleDef,
  type TileKind,
  type WorldSceneDef,
} from '../contracts';
import { OVERWORLD_SCENE } from './scenes_overworld';
import { CAVE_EXTRA_SCENE, CAVE_SCENE, TOWER_SCENE } from './scenes_caves_tower';
import {
  CAVE_ARENA_SCENE,
  DUNGEON2_SCENE,
  DUNGEON3_SCENE,
  DUNGEON4_SCENE,
  DUNGEON5_SCENE,
  SNOW_SCENE,
  TEMPLE2_SCENE,
  TEMPLE3_SCENE,
} from './scenes_dungeons';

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
// FLAGSHIP SCENE: DUNGEON 1 (0.40 Dark Stone Keep -> Dash Shrine -> Boss1 5-Phase Arena)
// ============================================================================

const DUNGEON1_SCENE: WorldSceneDef = {
  id: 'Dungeon1',
  buildIndex: 7,
  displayName: 'Crystal Keep (Dungeon I)',
  playable: true,
  defaultBiome: 'Dungeon',
  defaultRegion: 'Green',
  cellSize: GRID_CELL_SIZE,
  bounds: { x: -32, y: -6, w: 64, h: 88 },
  defaultSpawn: { x: 0, y: 2 },
  biomeZones: [
    {
      id: 'd1_zone_main',
      biome: 'Dungeon',
      regionId: 'Green',
      bounds: { x: -32, y: -6, w: 64, h: 88 },
    },
  ],
  obstacles: [
    ...frameRoomWalls('d1_outer', { x: -32, y: -6, w: 64, h: 88 }, 2),
    wall('d1_r1_w', -30, -4, 18, 18, 'Cliff3', 3),
    wall('d1_r1_e', 12, -4, 18, 18, 'Cliff3', 3),
    wall('d1_r1_n_l', -12, 12, 8, 2, 'Cliff2', 2),
    wall('d1_r1_n_r', 4, 12, 8, 2, 'Cliff2', 2),
    wall('d1_r2_w_s', -18, 14, 2, 7, 'Cliff2', 2),
    wall('d1_r2_w_n', -18, 27, 2, 9, 'Cliff2', 2),
    wall('d1_r2_e_s', 16, 14, 2, 7, 'Cliff2', 2),
    wall('d1_r2_e_n', 16, 27, 2, 9, 'Cliff2', 2),
    wall('d1_wing_w_n', -30, 32, 12, 4, 'Cliff3', 3),
    wall('d1_wing_e_n', 18, 32, 12, 4, 'Cliff3', 3),
    waterRect('d1_r2_water_l', -12, 20, 4, 8, false),
    waterRect('d1_r2_water_r', 8, 20, 4, 8, false),
    lowFence('d1_r2_pillar_l', -5, 22, 2, 2),
    lowFence('d1_r2_pillar_r', 3, 22, 2, 2),
    wall('d1_r2_n_l', -18, 34, 14, 2, 'Cliff2', 2),
    wall('d1_r2_n_r', 4, 34, 14, 2, 'Cliff2', 2),
    wall('d1_r3_w', -30, 36, 20, 16, 'Cliff3', 3),
    wall('d1_r3_e', 10, 36, 20, 16, 'Cliff3', 3),
    wall('d1_boss_div_l', -10, 50, 6, 2, 'Cliff3', 3),
    wall('d1_boss_div_r', 4, 50, 6, 2, 'Cliff3', 3),
    crystalWall('d1_boss_door', -4, 50, 8, 2, 6, 'BossDoor'),
    wall('d1_boss_w', -30, 52, 12, 28, 'Cliff4', 4),
    wall('d1_boss_e', 18, 52, 12, 28, 'Cliff4', 4),
    lowFence('d1_arena_brazier_sw', -15, 55, 2, 2),
    lowFence('d1_arena_brazier_se', 13, 55, 2, 2),
    lowFence('d1_arena_brazier_nw', -15, 73, 2, 2),
    lowFence('d1_arena_brazier_ne', 13, 73, 2, 2),
  ],
  springboards: [],
  portals: [
    {
      id: 'portal_dungeon1_to_overworld',
      fromScene: 'Dungeon1',
      toScene: 'Overworld',
      pos: { x: 0, y: -2 },
      targetPos: { x: 0, y: 44 },
      radius: 2.3,
      label: 'Exit to Overworld',
    },
    {
      id: 'portal_dungeon1_victory',
      fromScene: 'Dungeon1',
      toScene: 'Overworld',
      pos: { x: 0, y: 77 },
      targetPos: { x: 0, y: 4 },
      radius: 2.3,
      label: 'Return to Emerald Town',
    },
  ],
  checkpoints: [
    {
      id: 'cp_dungeon1_entry',
      sceneId: 'Dungeon1',
      regionId: 'Green',
      pos: { x: 0, y: 5 },
      isTeleportBeacon: true,
      displayName: 'Crystal Keep Entry',
    },
    {
      id: 'cp_dungeon1_preboss',
      sceneId: 'Dungeon1',
      regionId: 'Green',
      pos: { x: 0, y: 43 },
      isTeleportBeacon: false,
      displayName: 'Warden’s Threshold',
    },
  ],
  pickups: [
    { id: 'd1_skill_dash', sceneId: 'Dungeon1', pos: { x: -24, y: 24 }, kind: 'Skill', itemId: 'Dash', amount: 1 },
    { id: 'd1_west_sc', sceneId: 'Dungeon1', pos: { x: -26, y: 18 }, kind: 'SuperCrystal', amount: 5 },
    { id: 'd1_key_1', sceneId: 'Dungeon1', pos: { x: 24, y: 24 }, kind: 'DungeonKey', itemId: 'Dungeon1', amount: 1 },
    { id: 'd1_hp_1', sceneId: 'Dungeon1', pos: { x: 26, y: 28 }, kind: 'HpShard', amount: 1 },
    { id: 'd1_crystal_boss_reward', sceneId: 'Dungeon1', pos: { x: -4, y: 76 }, kind: 'CrystalBoss', amount: 1 },
    { id: 'd1_victory_sc', sceneId: 'Dungeon1', pos: { x: 4, y: 76 }, kind: 'SuperCrystal', amount: 8 },
  ],
  enemies: [
    { id: 'd1_shooter_1', family: 'Shooter', tier: 1, size: 'Small', level: 2, pos: { x: -6, y: 18 }, arenaGroup: 'd1_hall' },
    { id: 'd1_shooter_2', family: 'Shooter', tier: 1, size: 'Small', level: 2, pos: { x: 6, y: 18 }, arenaGroup: 'd1_hall' },
    { id: 'd1_doubler_1', family: 'Doubler', tier: 1, size: 'Medium', level: 2, pos: { x: -6, y: 29 }, arenaGroup: 'd1_hall' },
    { id: 'd1_fighter_1', family: 'Fighter', tier: 2, size: 'Small', level: 2, pos: { x: 6, y: 29 }, arenaGroup: 'd1_hall' },
    { id: 'd1_crosser_1', family: 'Crosser', tier: 2, size: 'Small', level: 2, pos: { x: 0, y: 26 }, arenaGroup: 'd1_hall' },
    { id: 'd1_east_squider', family: 'Squider', tier: 2, size: 'Medium', level: 2, pos: { x: 22, y: 20 } },
    { id: 'd1_east_piercer', family: 'Piercer', tier: 2, size: 'Small', level: 2, pos: { x: 26, y: 20 } },
  ],
  bossIds: ['Dungeon1_Boss1'],
  npcs: [],
};

// ============================================================================
// FLAGSHIP SCENE: TEMPLE 1 (Radiant Golden Gauntlet -> ScarabA 3-Phase -> Bomb Power)
// ============================================================================

const TEMPLE1_SCENE: WorldSceneDef = {
  id: 'Temple1',
  buildIndex: 12,
  displayName: 'Temple of Protection',
  playable: true,
  defaultBiome: 'Temple',
  defaultRegion: 'Green',
  cellSize: GRID_CELL_SIZE,
  bounds: { x: -24, y: -6, w: 48, h: 68 },
  defaultSpawn: { x: 0, y: 2 },
  biomeZones: [
    {
      id: 't1_zone_main',
      biome: 'Temple',
      regionId: 'Green',
      bounds: { x: -24, y: -6, w: 48, h: 68 },
    },
  ],
  obstacles: [
    ...frameRoomWalls('t1_outer', { x: -24, y: -6, w: 48, h: 68 }, 2),
    wall('t1_entry_w', -22, -4, 12, 14, 'Cliff2', 2),
    wall('t1_entry_e', 10, -4, 12, 14, 'Cliff2', 2),
    waterRect('t1_gold_pool_w', -22, 10, 8, 16, false),
    waterRect('t1_gold_pool_e', 14, 10, 8, 16, false),
    lowFence('t1_pillar_w', -7, 17, 2, 2),
    lowFence('t1_pillar_e', 5, 17, 2, 2),
    wall('t1_gate_w', -22, 26, 17, 2, 'Cliff3', 3),
    wall('t1_gate_e', 5, 26, 17, 2, 'Cliff3', 3),
    wall('t1_altar_w', -22, 52, 14, 8, 'Cliff3', 3),
    wall('t1_altar_e', 8, 52, 14, 8, 'Cliff3', 3),
  ],
  springboards: [],
  portals: [
    {
      id: 'portal_temple1_to_overworld',
      fromScene: 'Temple1',
      toScene: 'Overworld',
      pos: { x: 0, y: -2 },
      targetPos: { x: 58, y: 0 },
      radius: 2.3,
      label: 'Exit to Overworld',
    },
    {
      id: 'portal_temple1_exit',
      fromScene: 'Temple1',
      toScene: 'Overworld',
      pos: { x: 5, y: 56 },
      targetPos: { x: 58, y: 0 },
      radius: 2.2,
      label: 'Return to Meadow',
    },
  ],
  checkpoints: [
    {
      id: 'cp_temple1_entry',
      sceneId: 'Temple1',
      regionId: 'Green',
      pos: { x: 0, y: 5 },
      isTeleportBeacon: true,
      displayName: 'Temple of Protection',
    },
  ],
  pickups: [
    { id: 't1_sc_1', sceneId: 'Temple1', pos: { x: -10, y: 18 }, kind: 'SuperCrystal', amount: 5 },
    { id: 't1_energy_1', sceneId: 'Temple1', pos: { x: 10, y: 18 }, kind: 'EnergyCore', amount: 1 },
    { id: 't1_power_bomb', sceneId: 'Temple1', pos: { x: 0, y: 56 }, kind: 'Power', itemId: 'Bomb', amount: 1 },
  ],
  enemies: [
    { id: 't1_stroller_1', family: 'Stroller', tier: 1, size: 'Medium', level: 2, pos: { x: -6, y: 14 }, arenaGroup: 't1_gauntlet' },
    { id: 't1_doubler_1', family: 'Doubler', tier: 1, size: 'Small', level: 2, pos: { x: 6, y: 14 }, arenaGroup: 't1_gauntlet' },
    { id: 't1_crosser_1', family: 'Crosser', tier: 2, size: 'Small', level: 2, pos: { x: -5, y: 22 }, arenaGroup: 't1_gauntlet' },
    { id: 't1_squider_1', family: 'Squider', tier: 2, size: 'Small', level: 2, pos: { x: 5, y: 22 }, arenaGroup: 't1_gauntlet' },
  ],
  bossIds: ['Temple1_Miniboss_ScarabA'],
  npcs: [],
};

// ============================================================================
// NON-PLAYABLE CORE BOOT SCENES
// ============================================================================

function makeBootScene(opts: {
  id: SceneId;
  buildIndex: number;
  displayName: string;
  bounds: Rect;
}): WorldSceneDef {
  return {
    id: opts.id,
    buildIndex: opts.buildIndex,
    displayName: opts.displayName,
    playable: false,
    defaultBiome: 'Overworld',
    defaultRegion: 'None',
    cellSize: GRID_CELL_SIZE,
    bounds: opts.bounds,
    defaultSpawn: { x: 0, y: 0 },
    biomeZones: [
      {
        id: `${opts.id}_default_zone`,
        biome: 'Overworld',
        regionId: 'None',
        bounds: opts.bounds,
      },
    ],
    obstacles: [],
    springboards: [],
    portals: [] as readonly PortalDef[],
    checkpoints: [],
    pickups: [],
    enemies: [],
    bossIds: [],
    npcs: [],
  };
}

export const WORLD_SCENES: Record<SceneId, WorldSceneDef> = {
  '-Main': makeBootScene({
    id: '-Main',
    buildIndex: 0,
    displayName: 'Title Sanctuary',
    bounds: { x: -20, y: -14, w: 40, h: 28 },
  }),

  '-GlobalObjects': makeBootScene({
    id: '-GlobalObjects',
    buildIndex: 1,
    displayName: 'Core Registry',
    bounds: { x: -10, y: -10, w: 20, h: 20 },
  }),

  Overworld: OVERWORLD_SCENE,
  Cave: CAVE_SCENE,
  CaveExtra: CAVE_EXTRA_SCENE,
  CaveArena: CAVE_ARENA_SCENE,
  Tower: TOWER_SCENE,
  Dungeon1: DUNGEON1_SCENE,
  Dungeon2: DUNGEON2_SCENE,
  Dungeon3: DUNGEON3_SCENE,
  Dungeon4: DUNGEON4_SCENE,
  Dungeon5: DUNGEON5_SCENE,
  Temple1: TEMPLE1_SCENE,
  Temple2: TEMPLE2_SCENE,
  Temple3: TEMPLE3_SCENE,
  Snow: SNOW_SCENE,
};

export const ALL_WORLD_SCENES: readonly WorldSceneDef[] = SCENE_IDS.map((id) => WORLD_SCENES[id]);

export function getSceneDef(sceneId: SceneId): WorldSceneDef {
  return WORLD_SCENES[sceneId];
}

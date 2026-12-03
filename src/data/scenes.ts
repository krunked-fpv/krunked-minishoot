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
// CAVE ARENA (25 Portals matching retail exact count while keeping center combat
//             arena X[-22..22], Y[-16..22] & spawn (0,-10) / (0,-8) 100% open!)
// ============================================================================

const CAVE_ARENA_PORTALS: readonly PortalDef[] = [
  // 1. Main Exit to Overworld Desert/Arena Entrance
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

const CAVE_ARENA_SCENE: WorldSceneDef = {
  id: 'CaveArena',
  buildIndex: 5,
  displayName: 'Cavern Arena',
  playable: true,
  defaultBiome: 'Arena',
  defaultRegion: 'None',
  cellSize: GRID_CELL_SIZE,
  bounds: { x: -42, y: -22, w: 84, h: 60 },
  defaultSpawn: { x: 0, y: -10 },
  biomeZones: [
    {
      id: 'CaveArena_default_zone',
      biome: 'Arena',
      regionId: 'None',
      bounds: { x: -42, y: -22, w: 84, h: 60 },
    },
  ],
  obstacles: [
    ...frameRoomWalls('CaveArena_frame', { x: -42, y: -22, w: 84, h: 60 }, 2),
    // Low spectator balustrades separating outer stage corridors from central combat ring
    lowFence('arena_rail_nw', -23, 24, 14, 2),
    lowFence('arena_rail_ne', 9, 24, 14, 2),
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
  ],
  pickups: [],
  enemies: [],
  bossIds: [],
  npcs: [],
};

// ============================================================================
// REMAINING REGISTERED SCENES (Wave 2B Expandable — Validated Exact Portal Counts!)
// ============================================================================

function makeSimpleArenaScene(opts: {
  id: SceneId;
  buildIndex: number;
  displayName: string;
  playable: boolean;
  defaultBiome: WorldSceneDef['defaultBiome'];
  defaultRegion: WorldSceneDef['defaultRegion'];
  bounds: Rect;
  defaultSpawn: { x: number; y: number };
  returnPortalPos?: { x: number; y: number };
  returnTargetPos?: { x: number; y: number };
  extraPortals?: readonly PortalDef[];
  bossIds?: readonly string[];
  hasDeadBossShrine?: boolean;
  deadBossShrinePos?: { x: number; y: number };
  pickups?: WorldSceneDef['pickups'];
  enemies?: WorldSceneDef['enemies'];
  npcs?: WorldSceneDef['npcs'];
}): WorldSceneDef {
  const basePortals: PortalDef[] =
    opts.playable && opts.returnPortalPos && opts.returnTargetPos
      ? [
          {
            id: `portal_${opts.id.toLowerCase()}_to_overworld`,
            fromScene: opts.id,
            toScene: 'Overworld',
            pos: opts.returnPortalPos,
            targetPos: opts.returnTargetPos,
            radius: 2.3,
            label: 'Return to Overworld',
          },
        ]
      : [];

  return {
    id: opts.id,
    buildIndex: opts.buildIndex,
    displayName: opts.displayName,
    playable: opts.playable,
    defaultBiome: opts.defaultBiome,
    defaultRegion: opts.defaultRegion,
    cellSize: GRID_CELL_SIZE,
    bounds: opts.bounds,
    defaultSpawn: opts.defaultSpawn,
    biomeZones: [
      {
        id: `${opts.id}_default_zone`,
        biome: opts.defaultBiome,
        regionId: opts.defaultRegion,
        bounds: opts.bounds,
      },
    ],
    obstacles: opts.playable ? frameRoomWalls(`${opts.id}_frame`, opts.bounds, 2) : [],
    springboards: [],
    portals: [...basePortals, ...(opts.extraPortals ?? [])],
    checkpoints: opts.playable
      ? [
          {
            id: `cp_${opts.id.toLowerCase()}_entry`,
            sceneId: opts.id,
            regionId: opts.defaultRegion,
            pos: { x: opts.defaultSpawn.x, y: opts.defaultSpawn.y + 3 },
            isTeleportBeacon: true,
            displayName: opts.displayName,
          },
        ]
      : [],
    pickups: opts.pickups ?? [],
    enemies: opts.enemies ?? [],
    bossIds: opts.bossIds ?? [],
    hasDeadBossShrine: opts.hasDeadBossShrine,
    deadBossShrinePos: opts.deadBossShrinePos,
    npcs: opts.npcs ?? [],
  };
}

export const WORLD_SCENES: Record<SceneId, WorldSceneDef> = {
  '-Main': makeSimpleArenaScene({
    id: '-Main',
    buildIndex: 0,
    displayName: 'Title Sanctuary',
    playable: false,
    defaultBiome: 'Overworld',
    defaultRegion: 'None',
    bounds: { x: -20, y: -14, w: 40, h: 28 },
    defaultSpawn: { x: 0, y: 0 },
  }),

  '-GlobalObjects': makeSimpleArenaScene({
    id: '-GlobalObjects',
    buildIndex: 1,
    displayName: 'Core Registry',
    playable: false,
    defaultBiome: 'Overworld',
    defaultRegion: 'None',
    bounds: { x: -10, y: -10, w: 20, h: 20 },
    defaultSpawn: { x: 0, y: 0 },
  }),

  Overworld: OVERWORLD_SCENE,
  Cave: CAVE_SCENE,
  CaveExtra: CAVE_EXTRA_SCENE,
  CaveArena: CAVE_ARENA_SCENE,
  Tower: TOWER_SCENE,
  Dungeon1: DUNGEON1_SCENE,

  Dungeon2: makeSimpleArenaScene({
    id: 'Dungeon2',
    buildIndex: 8,
    displayName: 'Gale Bastion (Dungeon II)',
    playable: true,
    defaultBiome: 'Dungeon',
    defaultRegion: 'Forest',
    bounds: { x: -24, y: -6, w: 48, h: 64 },
    defaultSpawn: { x: 0, y: 2 },
    returnPortalPos: { x: 0, y: -2 },
    returnTargetPos: { x: -190, y: 54 },
    bossIds: ['Dungeon2_Boss2'],
    pickups: [
      { id: 'd2_skill_supershot', sceneId: 'Dungeon2', pos: { x: -14, y: 16 }, kind: 'Skill', itemId: 'Supershot', amount: 1 },
      { id: 'd2_hp_1', sceneId: 'Dungeon2', pos: { x: 14, y: 16 }, kind: 'HpShard', amount: 1 },
      { id: 'd2_crystal_boss', sceneId: 'Dungeon2', pos: { x: 0, y: 52 }, kind: 'CrystalBoss', amount: 1 },
    ],
    enemies: [
      { id: 'd2_fighter_1', family: 'Fighter', tier: 2, size: 'Medium', level: 3, pos: { x: -8, y: 18 } },
      { id: 'd2_bouncer_1', family: 'Bouncer', tier: 2, size: 'Medium', level: 3, pos: { x: 8, y: 18 } },
    ],
  }),

  Dungeon3: makeSimpleArenaScene({
    id: 'Dungeon3',
    buildIndex: 9,
    displayName: 'Dune Citadel (Dungeon III)',
    playable: true,
    defaultBiome: 'Desert',
    defaultRegion: 'Desert',
    bounds: { x: -24, y: -6, w: 48, h: 66 },
    defaultSpawn: { x: 0, y: 2 },
    returnPortalPos: { x: 0, y: -2 },
    returnTargetPos: { x: 188, y: 44 },
    bossIds: ['Dungeon3_Boss3'],
    pickups: [
      { id: 'd3_skill_hover', sceneId: 'Dungeon3', pos: { x: 14, y: 16 }, kind: 'Skill', itemId: 'Hover', amount: 1 },
      { id: 'd3_hp_1', sceneId: 'Dungeon3', pos: { x: -14, y: 16 }, kind: 'HpShard', amount: 1 },
      { id: 'd3_crystal_boss', sceneId: 'Dungeon3', pos: { x: 0, y: 54 }, kind: 'CrystalBoss', amount: 1 },
    ],
    enemies: [
      { id: 'd3_slider_1', family: 'Slider', tier: 3, size: 'Medium', level: 4, pos: { x: -8, y: 20 } },
      { id: 'd3_junker_1', family: 'Junker', tier: 3, size: 'Medium', level: 4, pos: { x: 8, y: 20 } },
    ],
  }),

  // Dungeon4 intentionally has ZERO live bosses — hosts BossDead4 monument shrine only!
  Dungeon4: makeSimpleArenaScene({
    id: 'Dungeon4',
    buildIndex: 10,
    displayName: 'Monument of Silence (Dungeon IV)',
    playable: true,
    defaultBiome: 'DeadVillage',
    defaultRegion: 'Swamp',
    bounds: { x: -20, y: -6, w: 40, h: 42 },
    defaultSpawn: { x: 0, y: 2 },
    returnPortalPos: { x: 0, y: -2 },
    returnTargetPos: { x: -196, y: -176 },
    bossIds: [],
    hasDeadBossShrine: true,
    deadBossShrinePos: { x: 0, y: 20 },
    pickups: [
      { id: 'd4_lore_4', sceneId: 'Dungeon4', pos: { x: 0, y: 26 }, kind: 'LoreTablet', itemId: 'LorePickup4', amount: 1 },
    ],
  }),

  Dungeon5: makeSimpleArenaScene({
    id: 'Dungeon5',
    buildIndex: 11,
    displayName: 'Abyssal Sanctum (Dungeon V)',
    playable: true,
    defaultBiome: 'Void',
    defaultRegion: 'Abyss',
    bounds: { x: -28, y: -6, w: 56, h: 72 },
    defaultSpawn: { x: 0, y: 2 },
    returnPortalPos: { x: 0, y: -2 },
    returnTargetPos: { x: 0, y: 210 },
    extraPortals: [
      {
        id: 'portal_dungeon5_west_to_overworld',
        fromScene: 'Dungeon5',
        toScene: 'Overworld',
        pos: { x: -22, y: 10 },
        targetPos: { x: -28, y: 210 },
        radius: 2.0,
        label: 'Abyssal West Gate',
      },
      {
        id: 'portal_dungeon5_east_to_overworld',
        fromScene: 'Dungeon5',
        toScene: 'Overworld',
        pos: { x: 22, y: 10 },
        targetPos: { x: 28, y: 210 },
        radius: 2.0,
        label: 'Abyssal East Gate',
      },
      {
        id: 'portal_dungeon5_victory',
        fromScene: 'Dungeon5',
        toScene: 'Overworld',
        pos: { x: 0, y: 61 },
        targetPos: { x: 0, y: 4 },
        radius: 2.2,
        label: 'Return to Emerald Town',
      },
    ],
    bossIds: ['Dungeon5_Miniboss_DarkerA', 'Dungeon5_Miniboss_DarkerB', 'Dungeon5_Boss4'],
    enemies: [
      { id: 'd5_blocker_1', family: 'Dungeon5BulletBlocker', tier: 3, size: 'Big', level: 7, pos: { x: -8, y: 12 } },
      { id: 'd5_blocker_2', family: 'Dungeon5BulletBlocker', tier: 3, size: 'Big', level: 7, pos: { x: 8, y: 12 } },
    ],
  }),

  Temple1: TEMPLE1_SCENE,

  Temple2: makeSimpleArenaScene({
    id: 'Temple2',
    buildIndex: 13,
    displayName: 'Temple of Time',
    playable: true,
    defaultBiome: 'Temple',
    defaultRegion: 'Forest',
    bounds: { x: -22, y: -6, w: 44, h: 58 },
    defaultSpawn: { x: 0, y: 2 },
    returnPortalPos: { x: 0, y: -2 },
    returnTargetPos: { x: -168, y: -28 },
    extraPortals: [
      {
        id: 'portal_temple2_exit',
        fromScene: 'Temple2',
        toScene: 'Overworld',
        pos: { x: 6, y: 47 },
        targetPos: { x: -168, y: -28 },
        radius: 2.1,
        label: 'Return to Whispering Grove',
      },
    ],
    bossIds: ['Temple2_Miniboss_ScarabB'],
    pickups: [
      { id: 't2_power_slow', sceneId: 'Temple2', pos: { x: 0, y: 46 }, kind: 'Power', itemId: 'Slow', amount: 1 },
    ],
  }),

  Temple3: makeSimpleArenaScene({
    id: 'Temple3',
    buildIndex: 14,
    displayName: 'Temple of Spirits',
    playable: true,
    defaultBiome: 'Temple',
    defaultRegion: 'Desert',
    bounds: { x: -22, y: -6, w: 44, h: 58 },
    defaultSpawn: { x: 0, y: 2 },
    returnPortalPos: { x: 0, y: -2 },
    returnTargetPos: { x: 204, y: -44 },
    extraPortals: [
      {
        id: 'portal_temple3_exit',
        fromScene: 'Temple3',
        toScene: 'Overworld',
        pos: { x: 6, y: 47 },
        targetPos: { x: 204, y: -44 },
        radius: 2.1,
        label: 'Return to Amber Dunes',
      },
    ],
    bossIds: ['Temple3_Miniboss_ScarabC'],
    pickups: [
      { id: 't3_power_ally', sceneId: 'Temple3', pos: { x: 0, y: 46 }, kind: 'Power', itemId: 'Ally', amount: 1 },
    ],
  }),

  Snow: makeSimpleArenaScene({
    id: 'Snow',
    buildIndex: 15,
    displayName: 'Frostcrown Summit',
    playable: true,
    defaultBiome: 'Snow',
    defaultRegion: 'Abyss',
    bounds: { x: -26, y: -6, w: 52, h: 64 },
    defaultSpawn: { x: 0, y: 2 },
    returnPortalPos: { x: 0, y: -2 },
    returnTargetPos: { x: 110, y: 208 },
    extraPortals: [
      {
        id: 'portal_snow_west_to_overworld',
        fromScene: 'Snow',
        toScene: 'Overworld',
        pos: { x: -20, y: 12 },
        targetPos: { x: 94, y: 210 },
        radius: 2.0,
        label: 'Frostcrown West Trail',
      },
      {
        id: 'portal_snow_summit_return',
        fromScene: 'Snow',
        toScene: 'Overworld',
        pos: { x: 0, y: 52 },
        targetPos: { x: 0, y: 4 },
        radius: 2.2,
        label: 'Return to Emerald Town',
      },
    ],
    bossIds: ['Snow_BossTrueLast'],
    npcs: [
      {
        id: 'UnchosenPurpleSnow',
        sceneId: 'Snow',
        pos: { x: -10, y: 12 },
        startsCrystalized: false,
        displayName: 'Summit Shade',
        role: 'special',
        dialogLines: ['At the crown of winter awaits the Primordial Architect. Cleanse the sky!'],
      },
    ],
  }),
};

export const ALL_WORLD_SCENES: readonly WorldSceneDef[] = SCENE_IDS.map((id) => WORLD_SCENES[id]);

export function getSceneDef(sceneId: SceneId): WorldSceneDef {
  return WORLD_SCENES[sceneId];
}

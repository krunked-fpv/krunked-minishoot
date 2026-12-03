import {
  GRID_CELL_SIZE,
  OVERWORLD_MACRO_TILE_SIZE,
  SCENE_IDS,
  SR_LAYERS,
  type Rect,
  type SceneId,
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
// FLAGSHIP SCENE 1: CAVE (Awakening Chamber -> Gun Lv1 -> Crystal Wall -> Skirmish -> Overworld Portal)
// ============================================================================

const CAVE_SCENE: WorldSceneDef = {
  id: 'Cave',
  buildIndex: 3,
  displayName: 'Awakening Cavern',
  playable: true,
  defaultBiome: 'Cave',
  defaultRegion: 'None',
  cellSize: GRID_CELL_SIZE,
  bounds: { x: -46, y: -12, w: 92, h: 62 },
  defaultSpawn: { x: 0, y: -4 },
  biomeZones: [
    {
      id: 'cave_main_zone',
      biome: 'Cave',
      regionId: 'None',
      bounds: { x: -46, y: -12, w: 92, h: 62 },
    },
    {
      id: 'cave_shop_zone',
      biome: 'Shop',
      regionId: 'None',
      bounds: { x: -20, y: 10, w: 12, h: 18 },
    },
  ],
  obstacles: [
    // Outer cavern perimeter
    ...frameRoomWalls('cave_outer', { x: -46, y: -12, w: 92, h: 62 }, 2),

    // Awakening Chamber side dividers (keeps opening room intimate, exits north through crystal wall)
    wall('cave_wake_west', -24, -10, 12, 18, 'Cliff2', 2),
    wall('cave_wake_east', 12, -10, 12, 18, 'Cliff2', 2),
    wall('cave_wake_north_l', -12, 6, 9, 2, 'Cliff2', 2),
    wall('cave_wake_north_r', 3, 6, 9, 2, 'Cliff2', 2),

    // Destructible crystal barrier right beyond the Awakening Gun pedestal!
    crystalWall('cave_intro_crystal_wall', -3, 6, 6, 2, 4, 'CrystalWall'),

    // West Miniboss Blober Chamber wall with wide doorway y in [20, 28]
    wall('cave_west_wing_s', -24, 8, 2, 12, 'Cliff3', 3),
    wall('cave_west_wing_n', -24, 28, 2, 20, 'Cliff3', 3),

    // East Cavern cliff wall shaping skirmish hall
    wall('cave_east_cliff', 22, 8, 22, 40, 'Cliff3', 3),

    // North Exit Ascent funnel walls (doorway x in [-5, 5] at y = 30..32)
    wall('cave_exit_l', -22, 30, 17, 2, 'Cliff2', 2),
    wall('cave_exit_r', 5, 30, 17, 2, 'Cliff2', 2),
    wall('cave_exit_corridor_l', -12, 32, 2, 16, 'Cliff2', 2),
    wall('cave_exit_corridor_r', 10, 32, 2, 16, 'Cliff2', 2),

    // Decorative glowing cavern pool with wooden bridge + low crystal ledges (bullets pass over)
    waterRect('cave_pool_center', -5, 14, 10, 4, false),
    bridgeRect('cave_pool_bridge', -2, 14, 4, 4),
    lowFence('cave_ledge_l', -9, 19, 3, 1.5),
    lowFence('cave_ledge_r', 6, 19, 3, 1.5),

    // Destructible crystal cluster guarding bonus SuperCrystals
    crystalWall('cave_bonus_crystal', 17, 20, 3, 2, 3, 'CrystalWall'),
  ],
  springboards: [],
  portals: [
    {
      id: 'portal_cave_to_overworld',
      fromScene: 'Cave',
      toScene: 'Overworld',
      pos: { x: 0, y: 43 },
      targetPos: { x: 0, y: -12 },
      radius: 2.3,
      label: 'Overworld Town',
    },
  ],
  checkpoints: [
    {
      id: 'CaveCheckpoint0',
      sceneId: 'Cave',
      regionId: 'None',
      pos: { x: 0, y: -4 },
      isTeleportBeacon: true,
      displayName: 'Awakening Chamber',
    },
    {
      id: 'CaveCheckpointExit',
      sceneId: 'Cave',
      regionId: 'None',
      pos: { x: 0, y: 36 },
      isTeleportBeacon: false,
      displayName: 'Cavern Ascent',
    },
  ],
  pickups: [
    // Primary Awakening Cannon pedestal — directly in front of player spawn!
    {
      id: 'cave_gun_lv1',
      sceneId: 'Cave',
      pos: { x: 0, y: 1.5 },
      kind: 'BulletNumber',
      itemId: 'BulletNumber1',
      amount: 1,
    },
    {
      id: 'cave_sc_1',
      sceneId: 'Cave',
      pos: { x: -7, y: 11 },
      kind: 'SuperCrystal',
      amount: 3,
    },
    {
      id: 'cave_sc_2',
      sceneId: 'Cave',
      pos: { x: 18.5, y: 24 },
      kind: 'SuperCrystal',
      amount: 4,
    },
    {
      id: 'cave_hp_1',
      sceneId: 'Cave',
      pos: { x: 18, y: 27 },
      kind: 'HpShard',
      amount: 1,
    },
    {
      id: 'cave_blober_energy',
      sceneId: 'Cave',
      pos: { x: -40, y: 24 },
      kind: 'EnergyCore',
      amount: 1,
    },
  ],
  enemies: [
    {
      id: 'cave_shooter_1',
      family: 'Shooter',
      tier: 1,
      size: 'Small',
      level: 1,
      pos: { x: -7, y: 23 },
      patrolRadius: 3,
    },
    {
      id: 'cave_shooter_2',
      family: 'Shooter',
      tier: 1,
      size: 'Small',
      level: 1,
      pos: { x: 7, y: 23 },
      patrolRadius: 3,
    },
    {
      id: 'cave_creeper_1',
      family: 'Creeper',
      tier: 1,
      size: 'Small',
      level: 1,
      pos: { x: -4, y: 26 },
      patrolRadius: 4,
    },
    {
      id: 'cave_creeper_2',
      family: 'Creeper',
      tier: 1,
      size: 'Small',
      level: 1,
      pos: { x: 4, y: 26 },
      patrolRadius: 4,
    },
    {
      id: 'cave_doubler_1',
      family: 'Doubler',
      tier: 1,
      size: 'Small',
      level: 1,
      pos: { x: 0, y: 28 },
      patrolRadius: 3,
    },
  ],
  bossIds: ['Cave_Miniboss_Blober'],
  npcs: [
    {
      id: 'MercantJar',
      sceneId: 'Cave',
      pos: { x: -16, y: 12 },
      startsCrystalized: false,
      displayName: 'Pottery Peddler',
      role: 'merchant',
      dialogLines: [
        'Welcome, little starship! Stock up on thruster coils and regional charts!',
      ],
    },
    {
      id: 'MercantBush',
      sceneId: 'Cave',
      pos: { x: -16, y: 24 },
      startsCrystalized: false,
      displayName: 'Briar Peddler',
      role: 'merchant',
      dialogLines: [
        'Found any SuperCrystals in the moss? I trade energy cores and scholar prisms.',
      ],
    },
    {
      id: 'MercantFrogger',
      sceneId: 'Cave',
      pos: { x: 16, y: 12 },
      startsCrystalized: false,
      displayName: 'Marsh Peddler',
      role: 'merchant',
      dialogLines: [
        'Ribbit! Crimson Dew charms and swamp maps — fresh from the marsh!',
      ],
    },
  ],
};

// ============================================================================
// FLAGSHIP SCENE 2: OVERWORLD (Town Hub + Emerald Meadows + Forest + Beach + Portals)
// ============================================================================

const OVERWORLD_SCENE: WorldSceneDef = {
  id: 'Overworld',
  buildIndex: 2,
  displayName: 'Emerald Overworld',
  playable: true,
  defaultBiome: 'Overworld',
  defaultRegion: 'Green',
  cellSize: OVERWORLD_MACRO_TILE_SIZE,
  bounds: { x: -76, y: -60, w: 172, h: 120 },
  defaultSpawn: { x: 0, y: -10 },
  biomeZones: [
    {
      id: 'ow_zone_town',
      biome: 'Town',
      regionId: 'Green',
      bounds: { x: -20, y: -18, w: 40, h: 36 },
    },
    {
      id: 'ow_zone_green_north',
      biome: 'Overworld',
      regionId: 'Green',
      bounds: { x: -30, y: 18, w: 68, h: 42 },
    },
    {
      id: 'ow_zone_forest_west',
      biome: 'Forest',
      regionId: 'Forest',
      bounds: { x: -76, y: -18, w: 56, h: 78 },
    },
    {
      id: 'ow_zone_meadow_east',
      biome: 'Overworld',
      regionId: 'Green',
      bounds: { x: 20, y: -18, w: 76, h: 78 },
    },
    {
      id: 'ow_zone_beach_south',
      biome: 'Overworld',
      regionId: 'Beach',
      bounds: { x: -76, y: -60, w: 172, h: 42 },
    },
  ],
  obstacles: [
    // Outer world cliffs
    ...frameRoomWalls('ow_outer', { x: -76, y: -60, w: 172, h: 120 }, 3),

    // Terraced 4-band plateaus framing the northern valley approach to Dungeon1
    wall('ow_plateau_nw_1', -24, 28, 12, 10, 'Cliff2', 2),
    wall('ow_plateau_nw_2', -22, 30, 8, 6, 'Cliff4', 4),
    wall('ow_plateau_ne_1', 12, 28, 12, 10, 'Cliff2', 2),
    wall('ow_plateau_ne_2', 14, 30, 8, 6, 'Cliff4', 4),

    // Northern Emerald River (Normal water) with broad central wooden Bridge to Dungeon1
    waterRect('ow_river_north', -26, 18, 52, 6, false),
    bridgeRect('ow_bridge_north', -5, 18, 10, 6),

    // Eastern Brook (Normal water) with wooden Bridge leading toward Temple1 & Meadow Snaker
    waterRect('ow_river_east', 24, -14, 6, 30, false),
    bridgeRect('ow_bridge_east', 24, -4, 6, 8),

    // Southern Lagoon (Normal & Deep water) with stepping bridges toward Dungeon5 / Arena
    waterRect('ow_lagoon_south_w', -38, -42, 30, 10, false),
    waterRect('ow_lagoon_south_deep', -28, -40, 14, 6, true),
    bridgeRect('ow_bridge_south_w', -34, -42, 6, 10),
    waterRect('ow_lagoon_south_e', 14, -42, 40, 10, false),
    bridgeRect('ow_bridge_south_e', 28, -42, 8, 10),

    // Western Forest terraced cliff ridges & low BlockNotBullet fences (bullets fly over!)
    wall('ow_west_ridge_s', -34, -12, 8, 14, 'Cliff2', 2),
    lowFence('ow_west_fence_1', -26, 6, 2, 8),
    lowFence('ow_town_hedge_l', -18, 14, 8, 2),
    lowFence('ow_town_hedge_r', 10, 14, 8, 2),
    lowFence('ow_east_fence', 36, 14, 10, 2),

    // Destructible crystal clusters in the meadow hiding bonus SuperCrystals
    crystalWall('ow_crystal_cluster_w', -20, -14, 3, 3, 3, 'CrystalWall'),
    crystalWall('ow_crystal_cluster_e', 34, -14, 3, 3, 4, 'CrystalWall'),
    crystalWall('ow_crystal_cluster_n', -10, 42, 3, 3, 4, 'CrystalWall'),
  ],
  springboards: [
    {
      id: 'ow_spring_west',
      pos: { x: -22, y: 10 },
      dir: { x: -1, y: 0 },
      requiresBoost: false,
    },
    {
      id: 'ow_spring_south',
      pos: { x: 8, y: -28 },
      dir: { x: 0, y: -1 },
      requiresBoost: false,
    },
  ],
  portals: [
    // Flagship Wave 1 Portals
    {
      id: 'portal_overworld_to_cave',
      fromScene: 'Overworld',
      toScene: 'Cave',
      pos: { x: 0, y: -16 },
      targetPos: { x: 0, y: 38 },
      radius: 2.3,
      label: 'Awakening Cavern',
    },
    {
      id: 'portal_overworld_to_dungeon1',
      fromScene: 'Overworld',
      toScene: 'Dungeon1',
      pos: { x: 0, y: 50 },
      targetPos: { x: 0, y: 2 },
      radius: 2.6,
      label: 'Dungeon I — Crystal Keep',
    },
    {
      id: 'portal_overworld_to_temple1',
      fromScene: 'Overworld',
      toScene: 'Temple1',
      pos: { x: 64, y: 0 },
      targetPos: { x: 0, y: 2 },
      radius: 2.6,
      label: 'Temple of Protection',
    },

    // Full World Topology Gateway Portals (Wave 2 ready, playable now!)
    {
      id: 'portal_overworld_to_dungeon2',
      fromScene: 'Overworld',
      toScene: 'Dungeon2',
      pos: { x: -64, y: 42 },
      targetPos: { x: 0, y: 2 },
      radius: 2.4,
      label: 'Dungeon II — Gale Bastion',
    },
    {
      id: 'portal_overworld_to_dungeon3',
      fromScene: 'Overworld',
      toScene: 'Dungeon3',
      pos: { x: 80, y: 42 },
      targetPos: { x: 0, y: 2 },
      radius: 2.4,
      label: 'Dungeon III — Dune Citadel',
    },
    {
      id: 'portal_overworld_to_dungeon4',
      fromScene: 'Overworld',
      toScene: 'Dungeon4',
      pos: { x: -64, y: -44 },
      targetPos: { x: 0, y: 2 },
      radius: 2.4,
      label: 'Dungeon IV — Monument of Silence',
    },
    {
      id: 'portal_overworld_to_dungeon5',
      fromScene: 'Overworld',
      toScene: 'Dungeon5',
      pos: { x: 0, y: -50 },
      targetPos: { x: 0, y: 2 },
      radius: 2.6,
      label: 'Dungeon V — Abyssal Sanctum',
    },
    {
      id: 'portal_overworld_to_temple2',
      fromScene: 'Overworld',
      toScene: 'Temple2',
      pos: { x: -66, y: 0 },
      targetPos: { x: 0, y: 2 },
      radius: 2.4,
      label: 'Temple of Time',
    },
    {
      id: 'portal_overworld_to_temple3',
      fromScene: 'Overworld',
      toScene: 'Temple3',
      pos: { x: 84, y: -14 },
      targetPos: { x: 0, y: 2 },
      radius: 2.4,
      label: 'Temple of Spirits',
    },
    {
      id: 'portal_overworld_to_tower',
      fromScene: 'Overworld',
      toScene: 'Tower',
      pos: { x: -34, y: 50 },
      targetPos: { x: 0, y: 2 },
      radius: 2.4,
      label: 'Starlight Spire',
    },
    {
      id: 'portal_overworld_to_arena',
      fromScene: 'Overworld',
      toScene: 'CaveArena',
      pos: { x: 32, y: -50 },
      targetPos: { x: 0, y: -10 },
      radius: 2.5,
      label: 'Cavern Arena',
    },
    {
      id: 'portal_overworld_to_snow',
      fromScene: 'Overworld',
      toScene: 'Snow',
      pos: { x: 36, y: 50 },
      targetPos: { x: 0, y: 2 },
      radius: 2.4,
      label: 'Frostcrown Summit',
    },
    {
      id: 'portal_overworld_to_cave_extra',
      fromScene: 'Overworld',
      toScene: 'CaveExtra',
      pos: { x: -34, y: -50 },
      targetPos: { x: 0, y: 2 },
      radius: 2.3,
      label: 'Hidden Grotto',
    },
  ],
  checkpoints: [
    {
      id: 'cp_overworld_town',
      sceneId: 'Overworld',
      regionId: 'Green',
      pos: { x: 0, y: 0 },
      isTeleportBeacon: true,
      displayName: 'Emerald Town Square',
    },
    {
      id: 'cp_overworld_north_gate',
      sceneId: 'Overworld',
      regionId: 'Green',
      pos: { x: 0, y: 42 },
      isTeleportBeacon: true,
      displayName: 'Crystal Keep Gate',
    },
    {
      id: 'cp_overworld_east_shrine',
      sceneId: 'Overworld',
      regionId: 'Green',
      pos: { x: 54, y: 0 },
      isTeleportBeacon: true,
      displayName: 'Temple Meadow',
    },
    {
      id: 'cp_overworld_west_forest',
      sceneId: 'Overworld',
      regionId: 'Forest',
      pos: { x: -46, y: 6 },
      isTeleportBeacon: true,
      displayName: 'Whispering Clearing',
    },
  ],
  pickups: [
    // Flagship Boost Skill Shrine right northeast of Town!
    {
      id: 'ow_skill_boost',
      sceneId: 'Overworld',
      pos: { x: 16, y: 11 },
      kind: 'Skill',
      itemId: 'Boost',
      amount: 1,
    },
    // Flagship Modules
    {
      id: 'ow_module_spirit_dash',
      sceneId: 'Overworld',
      pos: { x: -32, y: 10 },
      kind: 'Module',
      itemId: 'SpiritDash',
      amount: 1,
    },
    {
      id: 'ow_module_hearth_crystal',
      sceneId: 'Overworld',
      pos: { x: 42, y: -18 },
      kind: 'Module',
      itemId: 'HearthCrystal',
      amount: 1,
    },
    // SuperCrystals (generous early-game funds for Blacksmith & MercantHub)
    { id: 'ow_sc_1', sceneId: 'Overworld', pos: { x: -16, y: 10 }, kind: 'SuperCrystal', amount: 4 },
    { id: 'ow_sc_2', sceneId: 'Overworld', pos: { x: 18, y: -10 }, kind: 'SuperCrystal', amount: 4 },
    { id: 'ow_sc_3', sceneId: 'Overworld', pos: { x: -8, y: 34 }, kind: 'SuperCrystal', amount: 5 },
    { id: 'ow_sc_4', sceneId: 'Overworld', pos: { x: 38, y: 6 }, kind: 'SuperCrystal', amount: 5 },
    { id: 'ow_sc_5', sceneId: 'Overworld', pos: { x: -42, y: -6 }, kind: 'SuperCrystal', amount: 6 },
    // HP Shards & Energy Core
    { id: 'ow_hp_1', sceneId: 'Overworld', pos: { x: -16, y: -12 }, kind: 'HpShard', amount: 1 },
    { id: 'ow_hp_2', sceneId: 'Overworld', pos: { x: 38, y: -12 }, kind: 'HpShard', amount: 1 },
    { id: 'ow_hp_3', sceneId: 'Overworld', pos: { x: -10, y: 46 }, kind: 'HpShard', amount: 1 },
    { id: 'ow_energy_1', sceneId: 'Overworld', pos: { x: 10, y: 46 }, kind: 'EnergyCore', amount: 1 },
    // Golden Scarabs for ScarabCollector
    { id: 'ow_scarab_1', sceneId: 'Overworld', pos: { x: -30, y: 15 }, kind: 'Scarab', amount: 1 },
    { id: 'ow_scarab_2', sceneId: 'Overworld', pos: { x: 48, y: -12 }, kind: 'Scarab', amount: 1 },
    { id: 'ow_scarab_3', sceneId: 'Overworld', pos: { x: -56, y: 20 }, kind: 'Scarab', amount: 1 },
    // Lore Tablet
    { id: 'ow_lore_2', sceneId: 'Overworld', pos: { x: 34, y: 20 }, kind: 'LoreTablet', itemId: 'LorePickup2', amount: 1 },
  ],
  enemies: [
    // Northern approach to Dungeon 1
    { id: 'ow_n_shooter_1', family: 'Shooter', tier: 1, size: 'Small', level: 1, pos: { x: -6, y: 29 }, patrolRadius: 4 },
    { id: 'ow_n_doubler_1', family: 'Doubler', tier: 1, size: 'Small', level: 2, pos: { x: 6, y: 29 }, patrolRadius: 4 },
    { id: 'ow_n_stroller_1', family: 'Stroller', tier: 1, size: 'Medium', level: 2, pos: { x: 0, y: 36 }, patrolRadius: 5 },
    { id: 'ow_n_fighter_1', family: 'Fighter', tier: 2, size: 'Small', level: 2, pos: { x: 8, y: 38 }, patrolRadius: 5 },

    // Eastern meadow toward Temple 1 & Meadow Snaker
    { id: 'ow_e_creeper_1', family: 'Creeper', tier: 1, size: 'Small', level: 1, pos: { x: 35, y: 2 }, patrolRadius: 4 },
    { id: 'ow_e_piercer_1', family: 'Piercer', tier: 2, size: 'Small', level: 2, pos: { x: 44, y: -4 }, patrolRadius: 4 },
    { id: 'ow_e_squider_1', family: 'Squider', tier: 2, size: 'Medium', level: 2, pos: { x: 46, y: 8 }, patrolRadius: 4 },
    { id: 'ow_e_crosser_1', family: 'Crosser', tier: 2, size: 'Small', level: 2, pos: { x: 56, y: 6 }, patrolRadius: 4 },

    // Western forest approach toward Bramble Busher
    { id: 'ow_w_busher_1', family: 'Busher', tier: 1, size: 'Small', level: 2, pos: { x: -38, y: 4 }, patrolRadius: 3 },
    { id: 'ow_w_busher_2', family: 'Busher', tier: 1, size: 'Medium', level: 2, pos: { x: -46, y: 12 }, patrolRadius: 3 },
    { id: 'ow_w_shooter_1', family: 'Shooter', tier: 1, size: 'Small', level: 2, pos: { x: -54, y: 4 }, patrolRadius: 4 },
    { id: 'ow_w_doubler_1', family: 'Doubler', tier: 1, size: 'Medium', level: 2, pos: { x: -38, y: 18 }, patrolRadius: 4 },

    // Southern shore scouts
    { id: 'ow_s_frogger_1', family: 'Frogger', tier: 2, size: 'Small', level: 2, pos: { x: -12, y: -28 }, patrolRadius: 4 },
    { id: 'ow_s_spitter_1', family: 'Spitter', tier: 1, size: 'Medium', level: 2, pos: { x: 18, y: -26 }, patrolRadius: 4 },
  ],
  bossIds: ['Overworld_Miniboss_Busher', 'Overworld_Miniboss_Snaker', 'Overworld_Miniboss_Sheller'],
  npcs: [
    {
      id: 'Blacksmith',
      sceneId: 'Overworld',
      pos: { x: -10, y: 6 },
      startsCrystalized: false,
      displayName: 'Ember Blacksmith',
      role: 'blacksmith',
      dialogLines: [
        'Bring me SuperCrystals and I will re-forge your starship cannon up to five blazing barrels!',
      ],
    },
    {
      id: 'MercantHub',
      sceneId: 'Overworld',
      pos: { x: 10, y: 6 },
      startsCrystalized: false,
      displayName: 'Town Outfitter',
      role: 'merchant',
      dialogLines: [
        'Need a Starlight Compass, Recall Beacon, or Treasure Scanner? Best modules in Emerald Town!',
      ],
    },
    {
      id: 'ScarabCollector',
      sceneId: 'Overworld',
      pos: { x: 13, y: -5 },
      startsCrystalized: false,
      displayName: 'Scarab Curator',
      role: 'merchant',
      dialogLines: [
        'Oh! If you find shimmering Golden Scarabs, trade them here for sacred Idols and Heart Shards!',
      ],
    },
    {
      id: 'Bard',
      sceneId: 'Overworld',
      pos: { x: -10, y: -6 },
      startsCrystalized: false,
      displayName: 'Meadow Bard',
      role: 'bard',
      dialogLines: [
        'As more friends return to Town, our song grows richer. Listen closely to the breeze!',
      ],
    },
    {
      id: 'Healer',
      sceneId: 'Overworld',
      pos: { x: -6, y: 11 },
      startsCrystalized: false,
      displayName: 'Bloom Healer',
      role: 'healer',
      dialogLines: [
        'Rest easy, pilot. I have mended your hull and filled your hearts to the brim!',
      ],
    },
    {
      id: 'Academician',
      sceneId: 'Overworld',
      pos: { x: 6, y: 11 },
      startsCrystalized: false,
      displayName: 'Sage Archivist',
      role: 'townsfolk',
      dialogLines: [
        'Crystal Keep lies straight north across the bridge. East lies the Temple of Protection!',
        'Grab the Boost shrine just east of here, and seek Dash inside Dungeon I.',
      ],
    },
    {
      id: 'Familly1',
      sceneId: 'Overworld',
      pos: { x: -24, y: -4 },
      startsCrystalized: true,
      rescueSceneId: 'Overworld',
      rescuePos: { x: -14, y: 0 },
      displayName: 'Pip the Villager',
      role: 'townsfolk',
      dialogLines: [
        'You shattered the crystal cage! Thank you! I am heading straight back to Emerald Town!',
      ],
    },
    {
      id: 'Familly2',
      sceneId: 'Overworld',
      pos: { x: 36, y: -4 },
      startsCrystalized: true,
      rescueSceneId: 'Overworld',
      rescuePos: { x: -12, y: 2 },
      displayName: 'Milo the Villager',
      role: 'townsfolk',
      dialogLines: [
        'Free at last! Watch out for the Meadow Snaker north of the eastern brook!',
      ],
    },
  ],
};

// ============================================================================
// FLAGSHIP SCENE 3: DUNGEON 1 (0.40 Dark Stone Keep -> Dash Shrine -> Boss1 5-Phase Arena)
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
    // Outer stone dungeon frame
    ...frameRoomWalls('d1_outer', { x: -32, y: -6, w: 64, h: 88 }, 2),

    // Room 1 (Entry Vestibule) side barriers: x in [-12, 12], y in [-4, 12]
    wall('d1_r1_w', -30, -4, 18, 18, 'Cliff3', 3),
    wall('d1_r1_e', 12, -4, 18, 18, 'Cliff3', 3),
    // Doorway from Room 1 -> Room 2 (x in [-4, 4] at y = 12..14)
    wall('d1_r1_n_l', -12, 12, 8, 2, 'Cliff2', 2),
    wall('d1_r1_n_r', 4, 12, 8, 2, 'Cliff2', 2),

    // Room 2 (Central Combat Hall) walls to West Wing (Dash) & East Wing (Key)
    wall('d1_r2_w_s', -18, 14, 2, 7, 'Cliff2', 2),
    wall('d1_r2_w_n', -18, 27, 2, 9, 'Cliff2', 2),
    wall('d1_r2_e_s', 16, 14, 2, 7, 'Cliff2', 2),
    wall('d1_r2_e_n', 16, 27, 2, 9, 'Cliff2', 2),
    // North walls of West & East Wings
    wall('d1_wing_w_n', -30, 32, 12, 4, 'Cliff3', 3),
    wall('d1_wing_e_n', 18, 32, 12, 4, 'Cliff3', 3),

    // Room 2 interior dungeon water basins & low cover pillars
    waterRect('d1_r2_water_l', -12, 20, 4, 8, false),
    waterRect('d1_r2_water_r', 8, 20, 4, 8, false),
    lowFence('d1_r2_pillar_l', -5, 22, 2, 2),
    lowFence('d1_r2_pillar_r', 3, 22, 2, 2),

    // Room 2 -> Room 3 Ante-Chamber divider (doorway x in [-4, 4] at y = 34..36)
    wall('d1_r2_n_l', -18, 34, 14, 2, 'Cliff2', 2),
    wall('d1_r2_n_r', 4, 34, 14, 2, 'Cliff2', 2),

    // Room 3 (Ante-Chamber) side walls: x in [-10, 10], y in [36, 50]
    wall('d1_r3_w', -30, 36, 20, 16, 'Cliff3', 3),
    wall('d1_r3_e', 10, 36, 20, 16, 'Cliff3', 3),

    // Boss Door Divider at y = 50..52 (destructible BossDoor in center x in [-4, 4])
    wall('d1_boss_div_l', -10, 50, 6, 2, 'Cliff3', 3),
    wall('d1_boss_div_r', 4, 50, 6, 2, 'Cliff3', 3),
    crystalWall('d1_boss_door', -4, 50, 8, 2, 6, 'BossDoor'),

    // Room 4 (Boss1 Arena) side walls: x in [-18, 18], y in [52, 80]
    wall('d1_boss_w', -30, 52, 12, 28, 'Cliff4', 4),
    wall('d1_boss_e', 18, 52, 12, 28, 'Cliff4', 4),

    // Corner low stone braziers in Boss1 Arena (bullets fly over)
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
    // Flagship Dash Skill Shrine!
    {
      id: 'd1_skill_dash',
      sceneId: 'Dungeon1',
      pos: { x: -24, y: 24 },
      kind: 'Skill',
      itemId: 'Dash',
      amount: 1,
    },
    {
      id: 'd1_west_sc',
      sceneId: 'Dungeon1',
      pos: { x: -26, y: 18 },
      kind: 'SuperCrystal',
      amount: 5,
    },
    {
      id: 'd1_key_1',
      sceneId: 'Dungeon1',
      pos: { x: 24, y: 24 },
      kind: 'DungeonKey',
      itemId: 'Dungeon1',
      amount: 1,
    },
    {
      id: 'd1_hp_1',
      sceneId: 'Dungeon1',
      pos: { x: 26, y: 28 },
      kind: 'HpShard',
      amount: 1,
    },
    // Boss victory chest rewards at north end of Boss1 Arena
    {
      id: 'd1_crystal_boss_reward',
      sceneId: 'Dungeon1',
      pos: { x: -4, y: 76 },
      kind: 'CrystalBoss',
      amount: 1,
    },
    {
      id: 'd1_victory_sc',
      sceneId: 'Dungeon1',
      pos: { x: 4, y: 76 },
      kind: 'SuperCrystal',
      amount: 8,
    },
  ],
  enemies: [
    // Room 2 Combat Hall
    { id: 'd1_shooter_1', family: 'Shooter', tier: 1, size: 'Small', level: 2, pos: { x: -6, y: 18 }, arenaGroup: 'd1_hall' },
    { id: 'd1_shooter_2', family: 'Shooter', tier: 1, size: 'Small', level: 2, pos: { x: 6, y: 18 }, arenaGroup: 'd1_hall' },
    { id: 'd1_doubler_1', family: 'Doubler', tier: 1, size: 'Medium', level: 2, pos: { x: -6, y: 29 }, arenaGroup: 'd1_hall' },
    { id: 'd1_fighter_1', family: 'Fighter', tier: 2, size: 'Small', level: 2, pos: { x: 6, y: 29 }, arenaGroup: 'd1_hall' },
    { id: 'd1_crosser_1', family: 'Crosser', tier: 2, size: 'Small', level: 2, pos: { x: 0, y: 26 }, arenaGroup: 'd1_hall' },

    // East Key Sanctum guards
    { id: 'd1_east_squider', family: 'Squider', tier: 2, size: 'Medium', level: 2, pos: { x: 22, y: 20 } },
    { id: 'd1_east_piercer', family: 'Piercer', tier: 2, size: 'Small', level: 2, pos: { x: 26, y: 20 } },
  ],
  bossIds: ['Dungeon1_Boss1'],
  npcs: [],
};

// ============================================================================
// FLAGSHIP SCENE 4: TEMPLE 1 (Radiant Golden Gauntlet -> ScarabA 3-Phase -> Bomb Power)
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

    // Entry sanctuary flanking walls
    wall('t1_entry_w', -22, -4, 12, 14, 'Cliff2', 2),
    wall('t1_entry_e', 10, -4, 12, 14, 'Cliff2', 2),

    // Golden reflection water basins framing the Temple Gauntlet
    waterRect('t1_gold_pool_w', -22, 10, 8, 16, false),
    waterRect('t1_gold_pool_e', 14, 10, 8, 16, false),
    lowFence('t1_pillar_w', -7, 17, 2, 2),
    lowFence('t1_pillar_e', 5, 17, 2, 2),

    // Temple Gate before Solar Scarab Arena (doorway x in [-5, 5] at y = 26..28)
    wall('t1_gate_w', -22, 26, 17, 2, 'Cliff3', 3),
    wall('t1_gate_e', 5, 26, 17, 2, 'Cliff3', 3),

    // Altar of Protection framing walls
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
    {
      id: 't1_sc_1',
      sceneId: 'Temple1',
      pos: { x: -10, y: 18 },
      kind: 'SuperCrystal',
      amount: 5,
    },
    {
      id: 't1_energy_1',
      sceneId: 'Temple1',
      pos: { x: 10, y: 18 },
      kind: 'EnergyCore',
      amount: 1,
    },
    // Power of Protection (Bomb) Unlock Shrine!
    {
      id: 't1_power_bomb',
      sceneId: 'Temple1',
      pos: { x: 0, y: 56 },
      kind: 'Power',
      itemId: 'Bomb',
      amount: 1,
    },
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
// REMAINING 12 REGISTERED SCENES (Clean Walkable Wave 1 Scaffolds — Wave 2 Expandable)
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
  bossIds?: readonly string[];
  hasDeadBossShrine?: boolean;
  deadBossShrinePos?: { x: number; y: number };
  pickups?: WorldSceneDef['pickups'];
  enemies?: WorldSceneDef['enemies'];
  npcs?: WorldSceneDef['npcs'];
}): WorldSceneDef {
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
    portals:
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
        : [],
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

  CaveExtra: makeSimpleArenaScene({
    id: 'CaveExtra',
    buildIndex: 4,
    displayName: 'Hidden Grotto',
    playable: true,
    defaultBiome: 'Cave',
    defaultRegion: 'Beach',
    bounds: { x: -24, y: -6, w: 48, h: 36 },
    defaultSpawn: { x: 0, y: 2 },
    returnPortalPos: { x: 0, y: -2 },
    returnTargetPos: { x: -34, y: -44 },
    pickups: [
      { id: 'cave_extra_energy_secret', sceneId: 'CaveExtra', pos: { x: 0, y: 22 }, kind: 'EnergyCore', amount: 1, secretGroup: 'double_secret' },
      { id: 'cave_extra_mod_rage', sceneId: 'CaveExtra', pos: { x: -14, y: 18 }, kind: 'Module', itemId: 'Rage', amount: 1 },
    ],
    npcs: [
      {
        id: '_Ermit',
        sceneId: 'CaveExtra',
        pos: { x: 12, y: 16 },
        startsCrystalized: false,
        displayName: 'Grotto Hermit',
        role: 'special',
        dialogLines: ['You found my quiet grotto! Take the Ember Rage module if you dare fly on the edge.'],
      },
    ],
  }),

  CaveArena: makeSimpleArenaScene({
    id: 'CaveArena',
    buildIndex: 5,
    displayName: 'Cavern Arena',
    playable: true,
    defaultBiome: 'Arena',
    defaultRegion: 'None',
    bounds: { x: -24, y: -18, w: 48, h: 42 },
    defaultSpawn: { x: 0, y: -10 },
    returnPortalPos: { x: 0, y: -14 },
    returnTargetPos: { x: 32, y: -44 },
    bossIds: [],
  }),

  Tower: makeSimpleArenaScene({
    id: 'Tower',
    buildIndex: 6,
    displayName: 'Starlight Spire',
    playable: true,
    defaultBiome: 'Tower',
    defaultRegion: 'Forest',
    bounds: { x: -24, y: -6, w: 48, h: 48 },
    defaultSpawn: { x: 0, y: 2 },
    returnPortalPos: { x: 0, y: -2 },
    returnTargetPos: { x: -34, y: 44 },
    pickups: [
      { id: 'tower_mod_overcharge', sceneId: 'Tower', pos: { x: 0, y: 32 }, kind: 'Module', itemId: 'Overcharge', amount: 1 },
    ],
    enemies: [
      { id: 'tower_sneaker_1', family: 'Sneaker', tier: 3, size: 'Small', level: 4, pos: { x: -8, y: 20 } },
      { id: 'tower_dodger_1', family: 'Dodger', tier: 2, size: 'Medium', level: 4, pos: { x: 8, y: 20 } },
    ],
  }),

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
    returnTargetPos: { x: -58, y: 42 },
    bossIds: ['Dungeon2_Boss2'],
    pickups: [
      { id: 'd2_skill_supershot', sceneId: 'Dungeon2', pos: { x: -14, y: 16 }, kind: 'Skill', itemId: 'Supershot', amount: 1 },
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
    returnTargetPos: { x: 74, y: 42 },
    bossIds: ['Dungeon3_Boss3'],
    pickups: [
      { id: 'd3_skill_hover', sceneId: 'Dungeon3', pos: { x: 14, y: 16 }, kind: 'Skill', itemId: 'Hover', amount: 1 },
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
    defaultRegion: 'Abyss',
    bounds: { x: -20, y: -6, w: 40, h: 42 },
    defaultSpawn: { x: 0, y: 2 },
    returnPortalPos: { x: 0, y: -2 },
    returnTargetPos: { x: -58, y: -44 },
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
    returnTargetPos: { x: 0, y: -44 },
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
    returnTargetPos: { x: -60, y: 0 },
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
    returnTargetPos: { x: 78, y: -14 },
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
    returnTargetPos: { x: 36, y: 44 },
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

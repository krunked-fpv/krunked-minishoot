import {
  GRID_CELL_SIZE,
  SR_LAYERS,
  type BiomeZoneDef,
  type CheckpointDef,
  type EncounterSpawnDef,
  type NpcPlacementDef,
  type PortalDef,
  type Rect,
  type SceneObstacleDef,
  type SpringboardDef,
  type TileKind,
  type WorldPickupDef,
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

// Helper to build a pair of bidirectional internal portals cleanly inside one scene
function makeInternalPair(
  sceneId: 'Cave' | 'CaveExtra' | 'Tower',
  idA: string,
  posA: { x: number; y: number },
  landA: { x: number; y: number },
  labelA: string,
  idB: string,
  posB: { x: number; y: number },
  landB: { x: number; y: number },
  labelB: string,
  radius = 1.8,
): [PortalDef, PortalDef] {
  return [
    { id: idA, fromScene: sceneId, toScene: sceneId, pos: posA, targetPos: landB, radius, label: labelA },
    { id: idB, fromScene: sceneId, toScene: sceneId, pos: posB, targetPos: landA, radius, label: labelB },
  ];
}

// ============================================================================
// SCENE 3: CAVE (Awakening Cavern + Blober West Wing + BeachCave + SwampCave
//                + JunkyardCave/Sewer + CaveRace + Double-Secret Chamber)
// Exact Portal Count: 69 (1 main exit + 30 Overworld returns + 38 internal tunnels)
// ============================================================================

const CAVE_BOUNDS: Rect = { x: -160, y: -120, w: 320, h: 240 };

const CAVE_BIOME_ZONES: readonly BiomeZoneDef[] = [
  { id: 'cave_main_zone', biome: 'Cave', regionId: 'None', bounds: CAVE_BOUNDS },
  // Preserved Wave 1 Shop alcove around MercantJar & MercantBush
  { id: 'cave_shop_zone', biome: 'Shop', regionId: 'None', bounds: { x: -20, y: 10, w: 12, h: 18 } },
  { id: 'cave_shop_frogger', biome: 'Shop', regionId: 'None', bounds: { x: 10, y: 9, w: 10, h: 9 } },
  // Regional Subterranean Biome Wings
  { id: 'cave_wing_nw_pottery', biome: 'Shop', regionId: 'Forest', bounds: { x: -156, y: 30, w: 102, h: 86 } },
  { id: 'cave_wing_ne_race', biome: 'CaveRace', regionId: 'Desert', bounds: { x: 54, y: 30, w: 102, h: 86 } },
  { id: 'cave_wing_double_secret', biome: 'Primordial', regionId: 'None', bounds: { x: -156, y: -6, w: 34, h: 28 } },
  { id: 'cave_wing_swamp_cave', biome: 'SwampCave', regionId: 'Swamp', bounds: { x: -156, y: -116, w: 102, h: 72 } },
  { id: 'cave_wing_junkyard_cave', biome: 'JunkyardCave', regionId: 'Junkyard', bounds: { x: -48, y: -116, w: 96, h: 96 } },
  { id: 'cave_wing_sewer', biome: 'Sewer', regionId: 'Junkyard', bounds: { x: -44, y: -114, w: 88, h: 46 } },
  { id: 'cave_wing_beach_cave', biome: 'BeachCave', regionId: 'Beach', bounds: { x: 54, y: -116, w: 102, h: 96 } },
];

const CAVE_HOUSE_JARS: readonly SceneObstacleDef[] = [
  // 6 decorative cave-shop jars (bringing world total with Overworld Town to 12 for DestroyHouseJars!)
  [-19, 10.5],
  [-19, 13.5],
  [-19, 22.5],
  [-19, 25.5],
  [18.5, 10.0],
  [18.5, 13.0],
].map(([jx, jy], idx) =>
  crystalWall(`cave_house_jar_${idx + 1}`, jx, jy, 1.4, 1.4, 2, 'CrystalWall'),
);

const CAVE_OBSTACLES: readonly SceneObstacleDef[] = [
  // Outer subterranean cavern perimeter
  ...frameRoomWalls('cave_outer_full', CAVE_BOUNDS, 2),

  // ---- Preserved Wave 1 Core Awakening Cavern X[-46..46], Y[-12..50] ----
  // Core chamber framing walls (separating Core from outer deep wings)
  wall('cave_core_n', -46, 48, 92, 4, 'Cliff3', 3),
  wall('cave_core_s', -46, -14, 92, 4, 'Cliff3', 3),
  wall('cave_core_w', -48, -12, 4, 62, 'Cliff3', 3),
  wall('cave_core_e', 44, -12, 4, 62, 'Cliff3', 3),

  // Exact Wave 1 Awakening Room & Blober Wing internals
  wall('cave_wake_west', -24, -10, 12, 18, 'Cliff2', 2),
  wall('cave_wake_east', 12, -10, 12, 18, 'Cliff2', 2),
  wall('cave_wake_north_l', -12, 6, 9, 2, 'Cliff2', 2),
  wall('cave_wake_north_r', 3, 6, 9, 2, 'Cliff2', 2),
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

  // Glowing cavern pool with wooden bridge + low crystal ledges + bonus crystal
  waterRect('cave_pool_center', -5, 14, 10, 4, false),
  bridgeRect('cave_pool_bridge', -2, 14, 4, 4),
  lowFence('cave_ledge_l', -9, 19, 3, 1.5),
  lowFence('cave_ledge_r', 6, 19, 3, 1.5),
  crystalWall('cave_bonus_crystal', 17, 20, 3, 2, 3, 'CrystalWall'),

  // ---- Deep Wing Structural Dividers (Cleanly separating all 7 Deep Wings) ----
  // Horizontal divider between North wings (y>=30) and Mid wings (y<=24)
  wall('cave_div_nw_mid', -158, 24, 110, 6, 'Cliff3', 3),
  wall('cave_div_ne_mid', 48, 24, 110, 6, 'Cliff3', 3),
  // Horizontal divider between Mid wings and South wings
  wall('cave_div_sw_mid', -158, -44, 110, 6, 'Cliff3', 3),
  wall('cave_div_se_mid', 48, -20, 110, 6, 'Cliff3', 3),
  // Vertical dividers separating South-Central Junkyard/Sewer wing from SW SwampCave & SE BeachCave
  wall('cave_div_sw_sc', -54, -118, 6, 104, 'Cliff3', 3),
  wall('cave_div_sc_se', 48, -118, 6, 104, 'Cliff3', 3),
  // Vertical divider above Core separating NW Forest wing and NE Desert/Race wing
  wall('cave_div_nw_ne', -54, 52, 108, 66, 'Cliff4', 4),

  // ---- Double-Secret EnergyCore Chamber inside West Mid Wing (X[-156..-54], Y[-38..24]) ----
  // Outer Secret Wall #1 at x = -118..-114 with crystal breach at y in [4..10]
  wall('cave_dsec_wall1_s', -118, -6, 4, 10, 'Cliff3', 3),
  wall('cave_dsec_wall1_n', -118, 10, 4, 14, 'Cliff3', 3),
  wall('cave_dsec_floor_s', -158, -10, 44, 4, 'Cliff3', 3),
  crystalWall('cave_secret_wall_1', -118, 4, 4, 6, 5, 'CrystalWall'),
  // Inner Double-Secret Wall #2 at x = -136..-132 with second crystal breach at y in [4..10]
  wall('cave_dsec_wall2_s', -136, -6, 4, 10, 'Cliff4', 4),
  wall('cave_dsec_wall2_n', -136, 10, 4, 14, 'Cliff4', 4),
  crystalWall('cave_secret_wall_2', -136, 4, 4, 6, 6, 'CrystalWall'),

  // ---- Biome Terrain Features inside Deep Wings ----
  // BeachCave tidal pool & bridge (SE Wing)
  waterRect('cave_beach_pool', 86, -78, 36, 16, false),
  waterRect('cave_beach_pool_deep', 94, -74, 20, 8, true),
  bridgeRect('cave_beach_bridge', 99, -78, 10, 16),
  lowFence('cave_beach_rock_1', 66, -64, 8, 2),
  lowFence('cave_beach_rock_2', 132, -64, 8, 2),

  // SwampCave bog channel & plank bridge (SW Wing)
  waterRect('cave_swamp_pool', -126, -86, 48, 14, false),
  bridgeRect('cave_swamp_bridge_w', -116, -86, 10, 14),
  bridgeRect('cave_swamp_bridge_e', -92, -86, 10, 14),
  lowFence('cave_swamp_ledge', -144, -80, 10, 2),

  // JunkyardCave & Sewer canal & steel walkway (South-Central Wing)
  waterRect('cave_sewer_channel', -38, -74, 76, 10, false),
  bridgeRect('cave_sewer_bridge_c', -6, -74, 12, 10),
  lowFence('cave_junk_barricade_l', -30, -56, 14, 2),
  lowFence('cave_junk_barricade_r', 16, -56, 14, 2),

  // NW Forest/Pottery Wing terraced pillars & low hedges
  lowFence('cave_nw_pillar_1', -92, 66, 12, 2),
  lowFence('cave_nw_pillar_2', -124, 66, 12, 2),

  // NE Desert/CaveRace Speedway Track Divider
  lowFence('cave_ne_track_divider', 76, 68, 56, 3),

  // House Jars inside Cave Merchant Alcoves
  ...CAVE_HOUSE_JARS,
];

const CAVE_PORTALS: readonly PortalDef[] = [
  // ---- 1 Preserved Wave 1 Main Exit to Overworld Town ----
  {
    id: 'portal_cave_to_overworld',
    fromScene: 'Cave',
    toScene: 'Overworld',
    pos: { x: 0, y: 43 },
    targetPos: { x: 0, y: -12 },
    radius: 2.3,
    label: 'Overworld Town',
  },

  // ---- 30 Deep Wing Exits Returning Cleanly to Overworld ----
  // Green Meadow returns (6)
  { id: 'portal_cave_to_ow_town_cellar', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -20, y: 16 }, targetPos: { x: -8, y: -14 }, radius: 1.8, label: 'Emerald Town' },
  { id: 'portal_cave_to_ow_meadow_grotto', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 72, y: 14 }, targetPos: { x: 30, y: 34 }, radius: 1.9, label: 'Emerald Meadow' },
  { id: 'portal_cave_to_ow_north_cliff', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -72, y: 38 }, targetPos: { x: -24, y: 50 }, radius: 1.9, label: 'North Meadow' },
  { id: 'portal_cave_to_ow_east_dugout', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 102, y: 14 }, targetPos: { x: 78, y: 20 }, radius: 1.9, label: 'Eastern Meadow' },
  { id: 'portal_cave_to_ow_west_burrow', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -34, y: 43 }, targetPos: { x: -64, y: -10 }, radius: 1.9, label: 'Western Meadow' },
  { id: 'portal_cave_to_ow_south_cellar', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 19.5, y: 15 }, targetPos: { x: 14, y: -19 }, radius: 1.7, label: 'South Meadow' },

  // BeachCave returns (5)
  { id: 'portal_cave_to_ow_beach_sea', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 72, y: -32 }, targetPos: { x: 96, y: -94 }, radius: 1.9, label: 'Sunlit Coast' },
  { id: 'portal_cave_to_ow_beach_coral', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 104, y: -32 }, targetPos: { x: 144, y: -160 }, radius: 1.9, label: 'Coral Shore' },
  { id: 'portal_cave_to_ow_beach_sheller', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 136, y: -32 }, targetPos: { x: 94, y: -52 }, radius: 1.9, label: 'Sheller Cove' },
  { id: 'portal_cave_to_ow_beach_coconut', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 72, y: -102 }, targetPos: { x: 196, y: -116 }, radius: 1.9, label: 'Coconut Cove' },
  { id: 'portal_cave_to_ow_beach_smuggler', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 136, y: -102 }, targetPos: { x: 206, y: -184 }, radius: 1.9, label: 'Smuggler Beach' },

  // Forest/Pottery returns (5)
  { id: 'portal_cave_to_ow_forest_jar', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -104, y: 38 }, targetPos: { x: -114, y: 8 }, radius: 1.9, label: 'Forest Clearing' },
  { id: 'portal_cave_to_ow_forest_roots', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -136, y: 38 }, targetPos: { x: -158, y: 46 }, radius: 1.9, label: 'Great Tree Grove' },
  { id: 'portal_cave_to_ow_forest_hollow', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -72, y: 102 }, targetPos: { x: -234, y: 4 }, radius: 1.9, label: 'Western Woods' },
  { id: 'portal_cave_to_ow_forest_briar', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -104, y: 102 }, targetPos: { x: -138, y: -18 }, radius: 1.9, label: 'Briar Woods' },
  { id: 'portal_cave_to_ow_forest_canopy', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -136, y: 102 }, targetPos: { x: -242, y: 76 }, radius: 1.9, label: 'Northern Canopy' },

  // Desert/Race returns (4)
  { id: 'portal_cave_to_ow_desert_oasis', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 72, y: 38 }, targetPos: { x: 124, y: 26 }, radius: 1.9, label: 'Desert Oasis' },
  { id: 'portal_cave_to_ow_desert_dune', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 104, y: 38 }, targetPos: { x: 174, y: 78 }, radius: 1.9, label: 'Amber Dunes' },
  { id: 'portal_cave_to_ow_desert_catacomb', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 136, y: 38 }, targetPos: { x: 232, y: -20 }, radius: 1.9, label: 'Eastern Sands' },
  { id: 'portal_cave_to_ow_desert_mirage', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 104, y: 102 }, targetPos: { x: 132, y: -30 }, radius: 1.9, label: 'Mirage Dunes' },

  // SwampCave returns (4)
  { id: 'portal_cave_to_ow_swamp_frogger', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -72, y: -54 }, targetPos: { x: -152, y: -126 }, radius: 1.9, label: 'Swamp Marsh' },
  { id: 'portal_cave_to_ow_swamp_sluice', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -104, y: -54 }, targetPos: { x: -244, y: -134 }, radius: 1.9, label: 'West Bog' },
  { id: 'portal_cave_to_ow_swamp_lily', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -136, y: -54 }, targetPos: { x: -116, y: -138 }, radius: 1.9, label: 'Lily Basin' },
  { id: 'portal_cave_to_ow_swamp_crypt', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -104, y: -106 }, targetPos: { x: -236, y: -206 }, radius: 1.9, label: 'South Marsh' },

  // SunkenCity returns (3)
  { id: 'portal_cave_to_ow_sunken_aqueduct', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -72, y: -20 }, targetPos: { x: -234, y: 138 }, radius: 1.9, label: 'Sunken Ruins' },
  { id: 'portal_cave_to_ow_sunken_cistern', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -104, y: -20 }, targetPos: { x: -144, y: 230 }, radius: 1.9, label: 'Coral Cistern Exit' },
  { id: 'portal_cave_to_ow_sunken_vault', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 136, y: 102 }, targetPos: { x: -206, y: 230 }, radius: 1.9, label: 'Sunken Vault Exit' },

  // JunkyardCave & Sewer returns (3)
  { id: 'portal_cave_to_ow_junkyard_tunnel', fromScene: 'Cave', toScene: 'Overworld', pos: { x: -28, y: -32 }, targetPos: { x: -46, y: -118 }, radius: 1.9, label: 'Scrapyard Basin' },
  { id: 'portal_cave_to_ow_sewer_w', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 0, y: -96 }, targetPos: { x: -34, y: -170 }, radius: 1.9, label: 'Sewer West Exit' },
  { id: 'portal_cave_to_ow_sewer_e', fromScene: 'Cave', toScene: 'Overworld', pos: { x: 28, y: -32 }, targetPos: { x: 24, y: -170 }, radius: 1.9, label: 'Sewer East Exit' },

  // ---- 38 Internal Subterranean Tunnel Portals (19 Bidirectional Pairs) ----
  // 1. Core Blober Wing <-> West Deep Aqueduct Wing
  ...makeInternalPair('Cave', 'portal_cave_t1_a', { x: -41, y: 14 }, { x: -35, y: 14 }, 'Deep West Tunnel', 'portal_cave_t1_b', { x: -62, y: 14 }, { x: -68, y: 14 }, 'Blober Chamber'),
  // 2. Core Main Hall <-> NW Forest/Pottery Wing
  ...makeInternalPair('Cave', 'portal_cave_t2_a', { x: -41, y: 38 }, { x: -35, y: 38 }, 'Pottery Cavern', 'portal_cave_t2_b', { x: -62, y: 66 }, { x: -68, y: 66 }, 'Blober Chamber'),
  // 3. Core Main Hall <-> South JunkyardCave Wing
  ...makeInternalPair('Cave', 'portal_cave_t3_a', { x: -8, y: 11 }, { x: -8, y: 16 }, 'Scrapyard Shaft', 'portal_cave_t3_b', { x: 0, y: -28 }, { x: 0, y: -36 }, 'Main Cavern'),
  // 4. Core Main Hall <-> East Crystal Relay Wing
  ...makeInternalPair('Cave', 'portal_cave_t4_a', { x: 14, y: 27 }, { x: 10, y: 27 }, 'Crystal Relay', 'portal_cave_t4_b', { x: 62, y: -6 }, { x: 68, y: -6 }, 'Main Cavern'),
  // 5. NW Pottery Wing <-> West Deep Aqueduct Wing
  ...makeInternalPair('Cave', 'portal_cave_t5_a', { x: -88, y: 38 }, { x: -88, y: 46 }, 'Aqueduct Tunnel', 'portal_cave_t5_b', { x: -88, y: 16 }, { x: -88, y: 8 }, 'Pottery Cavern'),
  // 6. NW Pottery Wing <-> NE Desert/Race Wing
  ...makeInternalPair('Cave', 'portal_cave_t6_a', { x: -62, y: 84 }, { x: -68, y: 84 }, 'Desert Speedway', 'portal_cave_t6_b', { x: 62, y: 84 }, { x: 68, y: 84 }, 'Pottery Cavern'),
  // 7. NE Desert/Race Wing <-> East Crystal Relay Wing
  ...makeInternalPair('Cave', 'portal_cave_t7_a', { x: 88, y: 38 }, { x: 88, y: 46 }, 'Crystal Relay', 'portal_cave_t7_b', { x: 88, y: 16 }, { x: 88, y: 8 }, 'Desert Cavern'),
  // 8. East Crystal Relay Wing <-> SE BeachCave Wing
  ...makeInternalPair('Cave', 'portal_cave_t8_a', { x: 120, y: -6 }, { x: 120, y: 2 }, 'Tidal Sea Cave', 'portal_cave_t8_b', { x: 120, y: -32 }, { x: 120, y: -40 }, 'Crystal Relay'),
  // 9. East Crystal Relay Wing <-> SE BeachCave East Pass
  ...makeInternalPair('Cave', 'portal_cave_t9_a', { x: 146, y: -6 }, { x: 140, y: -6 }, 'Deep Beach Grotto', 'portal_cave_t9_b', { x: 148, y: -56 }, { x: 142, y: -56 }, 'Crystal Relay'),
  // 10. SE BeachCave Wing <-> South-Central Junkyard/Sewer Wing (North)
  ...makeInternalPair('Cave', 'portal_cave_t10_a', { x: 62, y: -56 }, { x: 68, y: -56 }, 'Scrapyard Tunnel', 'portal_cave_t10_b', { x: 40, y: -56 }, { x: 34, y: -56 }, 'Beach Cavern'),
  // 11. SE BeachCave Wing <-> South-Central Sewer (South)
  ...makeInternalPair('Cave', 'portal_cave_t11_a', { x: 62, y: -96 }, { x: 68, y: -96 }, 'Sewer Sluice', 'portal_cave_t11_b', { x: 40, y: -96 }, { x: 34, y: -96 }, 'Tidal Cavern'),
  // 12. South-Central Junkyard/Sewer <-> SW SwampCave (North)
  ...makeInternalPair('Cave', 'portal_cave_t12_a', { x: -40, y: -56 }, { x: -34, y: -56 }, 'Swamp Cavern', 'portal_cave_t12_b', { x: -62, y: -68 }, { x: -68, y: -68 }, 'Scrapyard Tunnel'),
  // 13. South-Central Sewer <-> SW SwampCave (South)
  ...makeInternalPair('Cave', 'portal_cave_t13_a', { x: -40, y: -96 }, { x: -34, y: -96 }, 'Deep Bog Crypt', 'portal_cave_t13_b', { x: -62, y: -102 }, { x: -68, y: -102 }, 'Sewer Sluice'),
  // 14. SW SwampCave <-> West Deep Aqueduct Wing (East)
  ...makeInternalPair('Cave', 'portal_cave_t14_a', { x: -88, y: -54 }, { x: -88, y: -62 }, 'Aqueduct Rise', 'portal_cave_t14_b', { x: -88, y: -32 }, { x: -88, y: -24 }, 'Swamp Cavern'),
  // 15. SW SwampCave <-> West Deep Aqueduct Wing (West)
  ...makeInternalPair('Cave', 'portal_cave_t15_a', { x: -120, y: -54 }, { x: -120, y: -62 }, 'Secret Antechamber', 'portal_cave_t15_b', { x: -128, y: -32 }, { x: -128, y: -24 }, 'Swamp Cavern'),
  // 16. NW Pottery Wing Internal Shortcut (West <-> East)
  ...makeInternalPair('Cave', 'portal_cave_t16_a', { x: -148, y: 70 }, { x: -142, y: 70 }, 'Pottery Vault East', 'portal_cave_t16_b', { x: -62, y: 50 }, { x: -68, y: 50 }, 'Pottery Vault West'),
  // 17. NE Desert Speedway Loop Portal (West <-> East)
  ...makeInternalPair('Cave', 'portal_cave_t17_a', { x: 64, y: 66 }, { x: 70, y: 66 }, 'Speedway East', 'portal_cave_t17_b', { x: 146, y: 66 }, { x: 140, y: 66 }, 'Speedway West'),
  // 18. SE BeachCave Tide Loop (North <-> South)
  ...makeInternalPair('Cave', 'portal_cave_t18_a', { x: 104, y: -54 }, { x: 104, y: -46 }, 'Tide Chamber South', 'portal_cave_t18_b', { x: 104, y: -96 }, { x: 104, y: -104 }, 'Tide Chamber North'),
  // 19. SW SwampCave Bog Loop (West <-> East)
  ...makeInternalPair('Cave', 'portal_cave_t19_a', { x: -146, y: -98 }, { x: -140, y: -98 }, 'Marsh East', 'portal_cave_t19_b', { x: -72, y: -98 }, { x: -78, y: -98 }, 'Marsh West'),
];

const CAVE_CHECKPOINTS: readonly CheckpointDef[] = [
  { id: 'CaveCheckpoint0', sceneId: 'Cave', regionId: 'None', pos: { x: 0, y: -4 }, isTeleportBeacon: true, displayName: 'Awakening Chamber' },
  { id: 'CaveCheckpointExit', sceneId: 'Cave', regionId: 'None', pos: { x: 0, y: 36 }, isTeleportBeacon: false, displayName: 'Cavern Ascent' },
  { id: 'cp_cave_beach_wing', sceneId: 'Cave', regionId: 'Beach', pos: { x: 104, y: -62 }, isTeleportBeacon: true, displayName: 'Tidal Sea Grotto' },
  { id: 'cp_cave_swamp_wing', sceneId: 'Cave', regionId: 'Swamp', pos: { x: -104, y: -68 }, isTeleportBeacon: true, displayName: 'Mossy Swamp Cave' },
  { id: 'cp_cave_junkyard_wing', sceneId: 'Cave', regionId: 'Junkyard', pos: { x: 0, y: -56 }, isTeleportBeacon: true, displayName: 'Sewer Junction' },
];

const CAVE_PICKUPS: readonly WorldPickupDef[] = [
  // Preserved Wave 1 Awakening Gun Lv1 & core pickups
  { id: 'cave_gun_lv1', sceneId: 'Cave', pos: { x: 0, y: 1.5 }, kind: 'BulletNumber', itemId: 'BulletNumber1', amount: 1 },
  { id: 'cave_sc_1', sceneId: 'Cave', pos: { x: -7, y: 11 }, kind: 'SuperCrystal', amount: 3 },
  { id: 'cave_sc_2', sceneId: 'Cave', pos: { x: 18.5, y: 24 }, kind: 'SuperCrystal', amount: 4 },
  { id: 'cave_hp_1', sceneId: 'Cave', pos: { x: 18, y: 27 }, kind: 'HpShard', amount: 1 },
  { id: 'cave_blober_energy', sceneId: 'Cave', pos: { x: -40, y: 24 }, kind: 'EnergyCore', amount: 1 },

  // Double-Secret EnergyCore behind two hidden destructible crystal walls -> triggers FindEnergyMaxInDoubleSecret!
  {
    id: 'cave_double_secret_energy',
    sceneId: 'Cave',
    pos: { x: -146, y: 7 },
    kind: 'EnergyCore',
    itemId: 'cave_double_secret_energy',
    amount: 1,
    hidden: true,
    secretGroup: 'double_secret_energy',
  },

  // 4 Deep Wing HpShards (Cave total = 5 HpShards)
  { id: 'cave_hp_beach', sceneId: 'Cave', pos: { x: 128, y: -76 }, kind: 'HpShard', amount: 1 },
  { id: 'cave_hp_swamp', sceneId: 'Cave', pos: { x: -142, y: -70 }, kind: 'HpShard', amount: 1 },
  { id: 'cave_hp_junkyard', sceneId: 'Cave', pos: { x: -26, y: -96 }, kind: 'HpShard', amount: 1 },
  { id: 'cave_hp_blober_vault', sceneId: 'Cave', pos: { x: -124, y: 7 }, kind: 'HpShard', amount: 1, hidden: true },

  // 3 Deep Wing Golden Scarabs
  { id: 'cave_scarab_beach', sceneId: 'Cave', pos: { x: 146, y: -82 }, kind: 'Scarab', amount: 1 },
  { id: 'cave_scarab_swamp', sceneId: 'Cave', pos: { x: -82, y: -106 }, kind: 'Scarab', amount: 1 },
  { id: 'cave_scarab_junkyard', sceneId: 'Cave', pos: { x: 26, y: -96 }, kind: 'Scarab', amount: 1 },

  // Generous Deep Cavern SuperCrystal Caches (Total in Cave = 85 SC)
  { id: 'cave_sc_nw_1', sceneId: 'Cave', pos: { x: -120, y: 78 }, kind: 'SuperCrystal', amount: 12 },
  { id: 'cave_sc_ne_1', sceneId: 'Cave', pos: { x: 118, y: 78 }, kind: 'SuperCrystal', amount: 12 },
  { id: 'cave_sc_east_1', sceneId: 'Cave', pos: { x: 126, y: 12 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'cave_sc_beach_1', sceneId: 'Cave', pos: { x: 84, y: -56 }, kind: 'SuperCrystal', amount: 12 },
  { id: 'cave_sc_swamp_1', sceneId: 'Cave', pos: { x: -124, y: -102 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'cave_sc_junk_1', sceneId: 'Cave', pos: { x: 16, y: -44 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'cave_sc_dsec_1', sceneId: 'Cave', pos: { x: -146, y: 14 }, kind: 'SuperCrystal', amount: 12, hidden: true },
];

const CAVE_ENEMIES: readonly EncounterSpawnDef[] = [
  // Wave 1 Core Awakening Hall enemies (preserved 1:1!)
  { id: 'cave_shooter_1', family: 'Shooter', tier: 1, size: 'Small', level: 1, pos: { x: -7, y: 23 }, patrolRadius: 3 },
  { id: 'cave_shooter_2', family: 'Shooter', tier: 1, size: 'Small', level: 1, pos: { x: 7, y: 23 }, patrolRadius: 3 },
  { id: 'cave_creeper_1', family: 'Creeper', tier: 1, size: 'Small', level: 1, pos: { x: -4, y: 26 }, patrolRadius: 4 },
  { id: 'cave_creeper_2', family: 'Creeper', tier: 1, size: 'Small', level: 1, pos: { x: 4, y: 26 }, patrolRadius: 4 },
  { id: 'cave_doubler_1', family: 'Doubler', tier: 1, size: 'Small', level: 1, pos: { x: 0, y: 28 }, patrolRadius: 3 },

  // Deep Wing patrols (incl. Size-3 heavyweights!)
  { id: 'cave_nw_jarrer_1', family: 'Jarrer', tier: 1, size: 'Medium', level: 2, pos: { x: -92, y: 78 }, patrolRadius: 4 },
  { id: 'cave_nw_busher_1', family: 'Busher', tier: 2, size: 'Big', level: 3, pos: { x: -124, y: 78 }, patrolRadius: 3 },
  { id: 'cave_ne_slider_1', family: 'Slider', tier: 2, size: 'Medium', level: 4, pos: { x: 96, y: 56 }, patrolRadius: 5 },
  { id: 'cave_ne_bouncer_big', family: 'Bouncer', tier: 2, size: 'Big', level: 4, pos: { x: 118, y: 84 }, patrolRadius: 5 },
  { id: 'cave_w_blober_1', family: 'Blober', tier: 2, size: 'Medium', level: 4, pos: { x: -96, y: 6 }, patrolRadius: 4 },
  { id: 'cave_w_blober_big', family: 'Blober', tier: 3, size: 'Big', level: 5, pos: { x: -108, y: -24 }, patrolRadius: 4 },
  { id: 'cave_sw_frogger_1', family: 'Frogger', tier: 2, size: 'Medium', level: 4, pos: { x: -86, y: -74 }, patrolRadius: 4 },
  { id: 'cave_sw_spitter_big', family: 'Spitter', tier: 2, size: 'Big', level: 4, pos: { x: -128, y: -74 }, patrolRadius: 4 },
  { id: 'cave_sc_junker_1', family: 'Junker', tier: 2, size: 'Big', level: 4, pos: { x: -16, y: -48 }, patrolRadius: 4 },
  { id: 'cave_sc_blober_1', family: 'Blober', tier: 2, size: 'Medium', level: 4, pos: { x: 16, y: -88 }, patrolRadius: 4 },
  { id: 'cave_se_fisher_1', family: 'Fisher', tier: 2, size: 'Medium', level: 3, pos: { x: 84, y: -48 }, patrolRadius: 4 },
  { id: 'cave_se_squider_big', family: 'Squider', tier: 2, size: 'Big', level: 4, pos: { x: 124, y: -86 }, patrolRadius: 4 },
  { id: 'cave_e_crosser_1', family: 'Crosser', tier: 2, size: 'Medium', level: 3, pos: { x: 116, y: 6 }, patrolRadius: 4 },
];

const CAVE_NPCS: readonly NpcPlacementDef[] = [
  {
    id: 'MercantJar',
    sceneId: 'Cave',
    pos: { x: -16, y: 12 },
    startsCrystalized: false,
    displayName: 'Pottery Peddler',
    role: 'merchant',
    dialogLines: [
      'Welcome, little starship! Stock up on thruster coils, heart shards, and Forest charts!',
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
      'Found any SuperCrystals in the moss? I trade energy cores, lore tablets, and scholar prisms.',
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
      'Ribbit! Crimson Dew charms, tide-carved lore, and swamp maps — fresh from the marsh!',
    ],
  },
];

export const CAVE_SCENE: WorldSceneDef = {
  id: 'Cave',
  buildIndex: 3,
  displayName: 'Awakening Cavern',
  playable: true,
  defaultBiome: 'Cave',
  defaultRegion: 'None',
  cellSize: GRID_CELL_SIZE,
  bounds: CAVE_BOUNDS,
  defaultSpawn: { x: 0, y: -4 },
  biomeZones: CAVE_BIOME_ZONES,
  obstacles: CAVE_OBSTACLES,
  springboards: [],
  portals: CAVE_PORTALS,
  checkpoints: CAVE_CHECKPOINTS,
  pickups: CAVE_PICKUPS,
  enemies: CAVE_ENEMIES,
  bossIds: ['Cave_Miniboss_Blober'],
  npcs: CAVE_NPCS,
};

// ============================================================================
// SCENE 4: CAVE EXTRA (Hidden Sanctuary Chambers — 9 Portals, 3 Rare Modules:
//          Rage, PrimordialCrystal, Overcharge; LoreTablet 5; 2 Scarabs; 2 HpShards; 60 SC)
// ============================================================================

const CAVE_EXTRA_BOUNDS: Rect = { x: -84, y: -56, w: 168, h: 124 };

const CAVE_EXTRA_BIOME_ZONES: readonly BiomeZoneDef[] = [
  { id: 'ce_zone_main', biome: 'Cave', regionId: 'SunkenCity', bounds: CAVE_EXTRA_BOUNDS },
  { id: 'ce_zone_west_rage', biome: 'Void', regionId: 'Forest', bounds: { x: -82, y: -8, w: 54, h: 48 } },
  { id: 'ce_zone_east_primordial', biome: 'Primordial', regionId: 'Desert', bounds: { x: 28, y: -8, w: 54, h: 48 } },
  { id: 'ce_zone_north_archive', biome: 'Sanctuary', regionId: 'Abyss', bounds: { x: -38, y: 34, w: 76, h: 32 } },
  { id: 'ce_zone_south_scarab', biome: 'SwampCave', regionId: 'Swamp', bounds: { x: -38, y: -54, w: 76, h: 44 } },
];

const CAVE_EXTRA_OBSTACLES: readonly SceneObstacleDef[] = [
  ...frameRoomWalls('ce_outer', CAVE_EXTRA_BOUNDS, 2),

  // Chamber dividers separating Center Grotto from West/East/North/South Sanctuaries
  wall('ce_div_w', -30, -10, 4, 46, 'Cliff3', 3),
  wall('ce_div_e', 26, -10, 4, 46, 'Cliff3', 3),
  wall('ce_div_n', -82, 32, 164, 4, 'Cliff3', 3),
  wall('ce_div_s', -82, -12, 164, 4, 'Cliff3', 3),

  // Decorative sanctuary water pools & low balustrades
  waterRect('ce_north_gold_pool_l', -34, 46, 12, 14, false),
  waterRect('ce_north_gold_pool_r', 22, 46, 12, 14, false),
  lowFence('ce_center_ledge_l', -12, 12, 5, 2),
  lowFence('ce_center_ledge_r', 7, 12, 5, 2),
  crystalWall('ce_west_seal', -60, 14, 8, 2, 5, 'CrystalWall'),
  crystalWall('ce_east_seal', 52, 14, 8, 2, 5, 'CrystalWall'),
];

const CAVE_EXTRA_PORTALS: readonly PortalDef[] = [
  // ---- 5 Exits to Overworld ----
  { id: 'portal_caveextra_to_overworld', fromScene: 'CaveExtra', toScene: 'Overworld', pos: { x: 0, y: -3 }, targetPos: { x: -168, y: 168 }, radius: 2.0, label: 'Sunken Ruins Grotto' },
  { id: 'portal_caveextra_west_to_ow', fromScene: 'CaveExtra', toScene: 'Overworld', pos: { x: -56, y: -3 }, targetPos: { x: -264, y: -24 }, radius: 2.0, label: 'Forest Secret Hollow' },
  { id: 'portal_caveextra_east_to_ow', fromScene: 'CaveExtra', toScene: 'Overworld', pos: { x: 56, y: -3 }, targetPos: { x: 236, y: 84 }, radius: 2.0, label: 'Desert Secret Tomb' },
  { id: 'portal_caveextra_north_to_ow', fromScene: 'CaveExtra', toScene: 'Overworld', pos: { x: 0, y: 38 }, targetPos: { x: 188, y: 196 }, radius: 2.0, label: 'Primordial Ridge' },
  { id: 'portal_caveextra_south_to_ow', fromScene: 'CaveExtra', toScene: 'Overworld', pos: { x: 0, y: -48 }, targetPos: { x: -168, y: -226 }, radius: 2.0, label: 'Swamp Secret Bog' },

  // ---- 4 Internal Sanctuary Connectors (2 Bidirectional Pairs) ----
  ...makeInternalPair('CaveExtra', 'portal_ce_c_to_n', { x: 0, y: 26 }, { x: 0, y: 18 }, 'Starlight Archive', 'portal_ce_n_to_c', { x: -14, y: 44 }, { x: -14, y: 52 }, 'Hermit Grotto'),
  ...makeInternalPair('CaveExtra', 'portal_ce_c_to_s', { x: -18, y: 22 }, { x: -12, y: 22 }, 'Scarab Crypt', 'portal_ce_s_to_c', { x: -22, y: -32 }, { x: -14, y: -32 }, 'Hermit Grotto'),
];

const CAVE_EXTRA_PICKUPS: readonly WorldPickupDef[] = [
  // 3 Rare Sanctuary Modules: Rage (FindModuleRage!), PrimordialCrystal, Overcharge
  { id: 'cave_extra_mod_rage', sceneId: 'CaveExtra', pos: { x: -56, y: 24 }, kind: 'Module', itemId: 'Rage', amount: 1 },
  { id: 'cave_extra_mod_primordial', sceneId: 'CaveExtra', pos: { x: 56, y: 24 }, kind: 'Module', itemId: 'PrimordialCrystal', amount: 1 },
  { id: 'cave_extra_mod_overcharge', sceneId: 'CaveExtra', pos: { x: 0, y: 58 }, kind: 'Module', itemId: 'Overcharge', amount: 1 },

  // 5th Ancient Lore Tablet (Completes ReadAllLore with Lore1..4!)
  { id: 'cave_extra_lore_5', sceneId: 'CaveExtra', pos: { x: 12, y: 54 }, kind: 'LoreTablet', itemId: 'LorePickup5', amount: 1 },

  // 2 Scarabs & 2 HpShards
  { id: 'cave_extra_scarab_1', sceneId: 'CaveExtra', pos: { x: 16, y: -32 }, kind: 'Scarab', amount: 1 },
  { id: 'cave_extra_scarab_2', sceneId: 'CaveExtra', pos: { x: -12, y: 58 }, kind: 'Scarab', amount: 1 },
  { id: 'cave_extra_hp_1', sceneId: 'CaveExtra', pos: { x: -72, y: 24 }, kind: 'HpShard', amount: 1 },
  { id: 'cave_extra_hp_2', sceneId: 'CaveExtra', pos: { x: 72, y: 24 }, kind: 'HpShard', amount: 1 },

  // 60 SuperCrystals across Sanctuary Vaults
  { id: 'cave_extra_sc_1', sceneId: 'CaveExtra', pos: { x: -12, y: 6 }, kind: 'SuperCrystal', amount: 15 },
  { id: 'cave_extra_sc_2', sceneId: 'CaveExtra', pos: { x: -42, y: 24 }, kind: 'SuperCrystal', amount: 15 },
  { id: 'cave_extra_sc_3', sceneId: 'CaveExtra', pos: { x: 42, y: 24 }, kind: 'SuperCrystal', amount: 15 },
  { id: 'cave_extra_sc_4', sceneId: 'CaveExtra', pos: { x: 0, y: -24 }, kind: 'SuperCrystal', amount: 15 },
];

export const CAVE_EXTRA_SCENE: WorldSceneDef = {
  id: 'CaveExtra',
  buildIndex: 4,
  displayName: 'Hidden Grotto',
  playable: true,
  defaultBiome: 'Cave',
  defaultRegion: 'SunkenCity',
  cellSize: GRID_CELL_SIZE,
  bounds: CAVE_EXTRA_BOUNDS,
  defaultSpawn: { x: 0, y: 2 },
  biomeZones: CAVE_EXTRA_BIOME_ZONES,
  obstacles: CAVE_EXTRA_OBSTACLES,
  springboards: [],
  portals: CAVE_EXTRA_PORTALS,
  checkpoints: [
    { id: 'cp_caveextra_entry', sceneId: 'CaveExtra', regionId: 'SunkenCity', pos: { x: 0, y: 6 }, isTeleportBeacon: true, displayName: 'Hermit Grotto' },
  ],
  pickups: CAVE_EXTRA_PICKUPS,
  enemies: [
    { id: 'ce_sneaker_w', family: 'Sneaker', tier: 3, size: 'Medium', level: 5, pos: { x: -56, y: 10 }, patrolRadius: 4 },
    { id: 'ce_crosser_e', family: 'Crosser', tier: 3, size: 'Big', level: 6, pos: { x: 56, y: 10 }, patrolRadius: 4 },
    { id: 'ce_blober_s', family: 'Blober', tier: 2, size: 'Medium', level: 4, pos: { x: 0, y: -32 }, patrolRadius: 4 },
  ],
  bossIds: [],
  npcs: [
    {
      id: '_Ermit',
      sceneId: 'CaveExtra',
      pos: { x: 12, y: 16 },
      startsCrystalized: false,
      displayName: 'Grotto Hermit',
      role: 'special',
      dialogLines: [
        'You found my quiet sanctuary! Hidden chambers hold Ember Rage, the Primordial Crystal, and the Fifth Lore Tablet.',
      ],
    },
  ],
};

// ============================================================================
// SCENE 6: TOWER — STARLIGHT SPIRE (Floors 1-5 + TowerSpirit Top Sanctum)
// Exact Portal Count: 57 (5 Overworld + 38 Floor Stairs + 8 Express Lifts + 6 Vault/Plunge)
// Features: 5th-Floor Ledge Hole & Plunge Chute (FallFrom5thFloor!) + PrimordialScarab (MeetPrimordialScarab!)
// ============================================================================

const TOWER_BOUNDS: Rect = { x: -64, y: -12, w: 128, h: 256 };

const TOWER_BIOME_ZONES: readonly BiomeZoneDef[] = [
  { id: 'tower_floors_1_to_5', biome: 'Tower', regionId: 'Abyss', bounds: { x: -64, y: -12, w: 128, h: 206 } },
  { id: 'tower_floor_5_zone', biome: 'Tower', regionId: 'Abyss', bounds: { x: -64, y: 152, w: 128, h: 42 } },
  { id: 'tower_spirit_summit', biome: 'TowerSpirit', regionId: 'Abyss', bounds: { x: -64, y: 194, w: 128, h: 50 } },
];

const TOWER_OBSTACLES: readonly SceneObstacleDef[] = [
  ...frameRoomWalls('tower_outer', TOWER_BOUNDS, 2),

  // Horizontal Spire Floor Separators (6 stacked floors: F1[-10..30], F2[34..70], F3[74..110], F4[114..150], F5[154..192], F6/Spirit[196..242])
  wall('tower_sep_1_2', -62, 30, 124, 4, 'Cliff3', 3),
  wall('tower_sep_2_3', -62, 70, 124, 4, 'Cliff3', 3),
  wall('tower_sep_3_4', -62, 110, 124, 4, 'Cliff3', 3),
  wall('tower_sep_4_5', -62, 150, 124, 4, 'Cliff3', 3),
  wall('tower_sep_5_6', -62, 192, 124, 4, 'Cliff4', 4),

  // Floor 1 — Spire Vestibule decorative pillars
  lowFence('tower_f1_pillar_w', -14, 10, 4, 4),
  lowFence('tower_f1_pillar_e', 10, 10, 4, 4),

  // Floor 2 — Hall of Wind channels
  lowFence('tower_f2_wall_w', -22, 48, 12, 2),
  lowFence('tower_f2_wall_e', 10, 48, 12, 2),
  waterRect('tower_f2_pool_c', -6, 56, 12, 6, false),
  bridgeRect('tower_f2_bridge_c', -3, 56, 6, 6),

  // Floor 3 — Clockwork Gallery gold pools & bridges
  waterRect('tower_f3_pool_w', -24, 86, 12, 10, false),
  bridgeRect('tower_f3_bridge_w', -21, 86, 6, 10),
  waterRect('tower_f3_pool_e', 12, 86, 12, 10, false),
  bridgeRect('tower_f3_bridge_e', 15, 86, 6, 10),

  // Floor 4 — Astral Ramparts cover parapets
  lowFence('tower_f4_parapet_w', -18, 128, 10, 2),
  lowFence('tower_f4_parapet_e', 8, 128, 10, 2),
  crystalWall('tower_f4_secret_seal', -40, 130, 2, 8, 5, 'CrystalWall'),

  // Floor 5 — Precipice of Sky (Features iconic 5th-Floor Ledge Hole triggering FallFrom5thFloor!)
  lowFence('tower_f5_railing_w', -18, 162, 10, 2),
  lowFence('tower_f5_railing_e', 8, 162, 10, 2),
  holeRect('tower_5th_floor_ledge_hole', -6, 158, 12, 4),

  // Floor 6 — TowerSpirit Top Sanctum (Golden water reflections & grand bridge to PrimordialScarab!)
  waterRect('tower_f6_gold_pool_w', -30, 208, 22, 18, false),
  waterRect('tower_f6_gold_pool_e', 8, 208, 22, 18, false),
  bridgeRect('tower_f6_sanctum_bridge', -8, 208, 16, 18),
  lowFence('tower_f6_altar_w', -14, 232, 6, 2),
  lowFence('tower_f6_altar_e', 8, 232, 6, 2),
];

const TOWER_SPRINGBOARDS: readonly SpringboardDef[] = [
  { id: 'tower_f2_spring', pos: { x: 0, y: 52 }, dir: { x: 0, y: 1 }, requiresBoost: false },
  { id: 'tower_f5_spring_ledge', pos: { x: 0, y: 170 }, dir: { x: 0, y: -1 }, requiresBoost: false },
];

const TOWER_PORTALS: readonly PortalDef[] = [
  // ---- 5 Exits to Overworld ----
  { id: 'portal_tower_to_overworld', fromScene: 'Tower', toScene: 'Overworld', pos: { x: 0, y: -4 }, targetPos: { x: -84, y: 178 }, radius: 2.2, label: 'Exit to Abyssal Ridge' },
  { id: 'portal_tower_f2_to_ow', fromScene: 'Tower', toScene: 'Overworld', pos: { x: 54, y: 52 }, targetPos: { x: -56, y: 196 }, radius: 1.9, label: 'Spire Terrace Exit' },
  { id: 'portal_tower_f3_to_ow', fromScene: 'Tower', toScene: 'Overworld', pos: { x: 54, y: 92 }, targetPos: { x: -56, y: 214 }, radius: 1.9, label: 'Clockwork Arch Exit' },
  { id: 'portal_tower_f4_to_ow', fromScene: 'Tower', toScene: 'Overworld', pos: { x: 54, y: 132 }, targetPos: { x: -56, y: 232 }, radius: 1.9, label: 'Astral Ledge Exit' },
  { id: 'portal_tower_summit_to_ow', fromScene: 'Tower', toScene: 'Overworld', pos: { x: 54, y: 216 }, targetPos: { x: -84, y: 234 }, radius: 1.9, label: 'Spire Skyway Exit' },

  // ---- 38 Inter-Floor Stair Portals (19 Bidirectional Pairs) ----
  // Floor 1 <-> Floor 2 (4 pairs = 8 portals)
  ...makeInternalPair('Tower', 'portal_tw_f1_f2_m_up', { x: -12, y: 24 }, { x: -12, y: 18 }, 'Floor 2 Main Stairs', 'portal_tw_f2_f1_m_dn', { x: -12, y: 40 }, { x: -12, y: 46 }, 'Floor 1 Main Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f1_f2_e_up', { x: 12, y: 24 }, { x: 12, y: 18 }, 'Floor 2 East Stairs', 'portal_tw_f2_f1_e_dn', { x: 12, y: 40 }, { x: 12, y: 46 }, 'Floor 1 East Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f1_f2_w_up', { x: -32, y: 24 }, { x: -32, y: 18 }, 'Floor 2 West Stairs', 'portal_tw_f2_f1_w_dn', { x: -32, y: 40 }, { x: -32, y: 46 }, 'Floor 1 West Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f1_f2_s_up', { x: 32, y: 24 }, { x: 32, y: 18 }, 'Floor 2 Spiral', 'portal_tw_f2_f1_s_dn', { x: 32, y: 40 }, { x: 32, y: 46 }, 'Floor 1 Spiral'),

  // Floor 2 <-> Floor 3 (4 pairs = 8 portals)
  ...makeInternalPair('Tower', 'portal_tw_f2_f3_m_up', { x: -12, y: 64 }, { x: -12, y: 58 }, 'Floor 3 Main Stairs', 'portal_tw_f3_f2_m_dn', { x: -12, y: 80 }, { x: -8, y: 86 }, 'Floor 2 Main Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f2_f3_e_up', { x: 12, y: 64 }, { x: 12, y: 58 }, 'Floor 3 East Stairs', 'portal_tw_f3_f2_e_dn', { x: 12, y: 80 }, { x: 8, y: 86 }, 'Floor 2 East Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f2_f3_w_up', { x: -32, y: 64 }, { x: -32, y: 58 }, 'Floor 3 West Stairs', 'portal_tw_f3_f2_w_dn', { x: -32, y: 80 }, { x: -32, y: 86 }, 'Floor 2 West Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f2_f3_s_up', { x: 32, y: 64 }, { x: 32, y: 58 }, 'Floor 3 Spiral', 'portal_tw_f3_f2_s_dn', { x: 32, y: 80 }, { x: 32, y: 86 }, 'Floor 2 Spiral'),

  // Floor 3 <-> Floor 4 (4 pairs = 8 portals)
  ...makeInternalPair('Tower', 'portal_tw_f3_f4_m_up', { x: -12, y: 104 }, { x: -12, y: 98 }, 'Floor 4 Main Stairs', 'portal_tw_f4_f3_m_dn', { x: -12, y: 120 }, { x: -12, y: 126 }, 'Floor 3 Main Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f3_f4_e_up', { x: 12, y: 104 }, { x: 12, y: 98 }, 'Floor 4 East Stairs', 'portal_tw_f4_f3_e_dn', { x: 12, y: 120 }, { x: 12, y: 126 }, 'Floor 3 East Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f3_f4_w_up', { x: -32, y: 104 }, { x: -32, y: 98 }, 'Floor 4 West Stairs', 'portal_tw_f4_f3_w_dn', { x: -32, y: 120 }, { x: -32, y: 126 }, 'Floor 3 West Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f3_f4_s_up', { x: 32, y: 104 }, { x: 32, y: 98 }, 'Floor 4 Spiral', 'portal_tw_f4_f3_s_dn', { x: 32, y: 120 }, { x: 32, y: 126 }, 'Floor 3 Spiral'),

  // Floor 4 <-> Floor 5 (4 pairs = 8 portals)
  ...makeInternalPair('Tower', 'portal_tw_f4_f5_m_up', { x: -12, y: 144 }, { x: -12, y: 138 }, 'Floor 5 Main Stairs', 'portal_tw_f5_f4_m_dn', { x: -24, y: 160 }, { x: -24, y: 166 }, 'Floor 4 Main Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f4_f5_e_up', { x: 12, y: 144 }, { x: 12, y: 138 }, 'Floor 5 East Stairs', 'portal_tw_f5_f4_e_dn', { x: 24, y: 160 }, { x: 24, y: 166 }, 'Floor 4 East Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f4_f5_w_up', { x: -32, y: 144 }, { x: -32, y: 138 }, 'Floor 5 West Stairs', 'portal_tw_f5_f4_w_dn', { x: -38, y: 160 }, { x: -38, y: 166 }, 'Floor 4 West Stairs'),
  ...makeInternalPair('Tower', 'portal_tw_f4_f5_s_up', { x: 32, y: 144 }, { x: 32, y: 138 }, 'Floor 5 Spiral', 'portal_tw_f5_f4_s_dn', { x: 38, y: 160 }, { x: 38, y: 166 }, 'Floor 4 Spiral'),

  // Floor 5 <-> Floor 6 Top Sanctum (TowerSpirit) (3 pairs = 6 portals)
  ...makeInternalPair('Tower', 'portal_tw_f5_f6_c_up', { x: 0, y: 186 }, { x: 0, y: 180 }, 'TowerSpirit Sanctum', 'portal_tw_f6_f5_c_dn', { x: 0, y: 200 }, { x: 0, y: 206 }, 'Floor 5 Precipice'),
  ...makeInternalPair('Tower', 'portal_tw_f5_f6_w_up', { x: -24, y: 186 }, { x: -24, y: 180 }, 'Sanctum West Wing', 'portal_tw_f6_f5_w_dn', { x: -38, y: 202 }, { x: -38, y: 210 }, 'Floor 5 West'),
  ...makeInternalPair('Tower', 'portal_tw_f5_f6_e_up', { x: 24, y: 186 }, { x: 24, y: 180 }, 'Sanctum East Wing', 'portal_tw_f6_f5_e_dn', { x: 38, y: 202 }, { x: 38, y: 210 }, 'Floor 5 East'),

  // ---- 8 Express Spire Lifts (4 Bidirectional Pairs) ----
  ...makeInternalPair('Tower', 'portal_tw_lift_1_3_a', { x: -50, y: 12 }, { x: -44, y: 12 }, 'Express Lift -> F3', 'portal_tw_lift_1_3_b', { x: -50, y: 92 }, { x: -44, y: 92 }, 'Express Lift -> F1'),
  ...makeInternalPair('Tower', 'portal_tw_lift_1_5_a', { x: 50, y: 12 }, { x: 44, y: 12 }, 'Express Lift -> F5', 'portal_tw_lift_1_5_b', { x: 50, y: 174 }, { x: 44, y: 174 }, 'Express Lift -> F1'),
  ...makeInternalPair('Tower', 'portal_tw_lift_2_4_a', { x: -50, y: 52 }, { x: -44, y: 52 }, 'Express Lift -> F4', 'portal_tw_lift_2_4_b', { x: -50, y: 132 }, { x: -44, y: 132 }, 'Express Lift -> F2'),
  ...makeInternalPair('Tower', 'portal_tw_lift_3_6_a', { x: -50, y: 102 }, { x: -44, y: 102 }, 'Express Lift -> Sanctum', 'portal_tw_lift_3_6_b', { x: -50, y: 220 }, { x: -44, y: 220 }, 'Express Lift -> F3'),

  // ---- 6 Side Vault Connectors & 5th-Floor Plunge Chute (FallFrom5thFloor!) ----
  ...makeInternalPair('Tower', 'portal_tw_f1_vault_w', { x: -50, y: 22 }, { x: -44, y: 22 }, 'East Vault', 'portal_tw_f1_vault_e', { x: 50, y: 22 }, { x: 44, y: 22 }, 'West Vault'),
  ...makeInternalPair('Tower', 'portal_tw_f2_vault_w', { x: -50, y: 62 }, { x: -44, y: 62 }, 'Wind Gallery East', 'portal_tw_f2_vault_e', { x: 46, y: 62 }, { x: 40, y: 62 }, 'Wind Gallery West'),
  {
    id: 'portal_tower_f5_drop_to_f1',
    fromScene: 'Tower',
    toScene: 'Tower',
    pos: { x: 0, y: 165 },
    targetPos: { x: 0, y: 14 },
    radius: 1.9,
    label: '5th-Floor Precipice Drop',
    oneWay: true,
  },
  {
    id: 'portal_tower_f4_to_f5_ledge',
    fromScene: 'Tower',
    toScene: 'Tower',
    pos: { x: 0, y: 142 },
    targetPos: { x: 0, y: 174 },
    radius: 1.8,
    label: 'Ascend to 5th-Floor Precipice',
    oneWay: true,
  },
];

const TOWER_CHECKPOINTS: readonly CheckpointDef[] = [
  { id: 'cp_tower_entry', sceneId: 'Tower', regionId: 'Abyss', pos: { x: 0, y: 5 }, isTeleportBeacon: true, displayName: 'Starlight Spire Base' },
  { id: 'cp_tower_f3', sceneId: 'Tower', regionId: 'Abyss', pos: { x: 0, y: 92 }, isTeleportBeacon: true, displayName: 'Spire Clockwork Gallery' },
  { id: 'cp_tower_f5', sceneId: 'Tower', regionId: 'Abyss', pos: { x: -12, y: 174 }, isTeleportBeacon: false, displayName: 'Spire 5th-Floor Ledge' },
  { id: 'cp_tower_summit', sceneId: 'Tower', regionId: 'Abyss', pos: { x: 0, y: 206 }, isTeleportBeacon: true, displayName: 'TowerSpirit Sanctum' },
];

const TOWER_PICKUPS: readonly WorldPickupDef[] = [
  // 2 HpShards, 1 EnergyCore, 3 Scarabs, 75 SuperCrystals
  { id: 'tower_hp_f2', sceneId: 'Tower', pos: { x: 38, y: 52 }, kind: 'HpShard', amount: 1 },
  { id: 'tower_hp_f4', sceneId: 'Tower', pos: { x: -46, y: 138 }, kind: 'HpShard', amount: 1 },
  { id: 'tower_energy_f3', sceneId: 'Tower', pos: { x: 0, y: 102 }, kind: 'EnergyCore', amount: 1 },
  { id: 'tower_scarab_f2', sceneId: 'Tower', pos: { x: -38, y: 52 }, kind: 'Scarab', amount: 1 },
  { id: 'tower_scarab_f4', sceneId: 'Tower', pos: { x: 38, y: 132 }, kind: 'Scarab', amount: 1 },
  { id: 'tower_scarab_spirit', sceneId: 'Tower', pos: { x: 16, y: 230 }, kind: 'Scarab', amount: 1 },
  { id: 'tower_sc_f1', sceneId: 'Tower', pos: { x: 24, y: 12 }, kind: 'SuperCrystal', amount: 15 },
  { id: 'tower_sc_f3', sceneId: 'Tower', pos: { x: 38, y: 92 }, kind: 'SuperCrystal', amount: 20 },
  { id: 'tower_sc_f5', sceneId: 'Tower', pos: { x: 30, y: 174 }, kind: 'SuperCrystal', amount: 20 },
  { id: 'tower_sc_spirit', sceneId: 'Tower', pos: { x: -16, y: 230 }, kind: 'SuperCrystal', amount: 20 },
];

const TOWER_ENEMIES: readonly EncounterSpawnDef[] = [
  // Floor 1
  { id: 'tower_f1_sneaker_1', family: 'Sneaker', tier: 3, size: 'Small', level: 4, pos: { x: -20, y: 14 }, patrolRadius: 4 },
  { id: 'tower_f1_dodger_1', family: 'Dodger', tier: 2, size: 'Medium', level: 4, pos: { x: 20, y: 14 }, patrolRadius: 4 },
  // Floor 2
  { id: 'tower_f2_crosser_1', family: 'Crosser', tier: 3, size: 'Medium', level: 5, pos: { x: -18, y: 56 }, patrolRadius: 4 },
  { id: 'tower_f2_bouncer_big', family: 'Bouncer', tier: 3, size: 'Big', level: 5, pos: { x: 18, y: 56 }, patrolRadius: 4 },
  // Floor 3
  { id: 'tower_f3_slider_big', family: 'Slider', tier: 3, size: 'Big', level: 5, pos: { x: -32, y: 92 }, patrolRadius: 4 },
  { id: 'tower_f3_piercer_1', family: 'Piercer', tier: 3, size: 'Medium', level: 5, pos: { x: 30, y: 92 }, patrolRadius: 4 },
  // Floor 4
  { id: 'tower_f4_junker_big', family: 'Junker', tier: 3, size: 'Big', level: 6, pos: { x: -20, y: 136 }, patrolRadius: 4 },
  { id: 'tower_f4_fighter_big', family: 'Fighter', tier: 3, size: 'Big', level: 6, pos: { x: 20, y: 136 }, patrolRadius: 4 },
  // Floor 5
  { id: 'tower_f5_crosser_big', family: 'Crosser', tier: 3, size: 'Big', level: 6, pos: { x: -26, y: 174 }, patrolRadius: 4 },
  { id: 'tower_f5_sneaker_big', family: 'Sneaker', tier: 3, size: 'Big', level: 6, pos: { x: 26, y: 174 }, patrolRadius: 4 },
];

export const TOWER_SCENE: WorldSceneDef = {
  id: 'Tower',
  buildIndex: 6,
  displayName: 'Starlight Spire',
  playable: true,
  defaultBiome: 'Tower',
  defaultRegion: 'Abyss',
  cellSize: GRID_CELL_SIZE,
  bounds: TOWER_BOUNDS,
  defaultSpawn: { x: 0, y: 2 },
  biomeZones: TOWER_BIOME_ZONES,
  obstacles: TOWER_OBSTACLES,
  springboards: TOWER_SPRINGBOARDS,
  portals: TOWER_PORTALS,
  checkpoints: TOWER_CHECKPOINTS,
  pickups: TOWER_PICKUPS,
  enemies: TOWER_ENEMIES,
  bossIds: [],
  npcs: [
    {
      id: 'PrimordialScarab',
      sceneId: 'Tower',
      pos: { x: 0, y: 230 },
      startsCrystalized: false,
      displayName: 'Primordial Scarab',
      role: 'special',
      dialogLines: [
        'At last, winged starlight ascends to the Spire’s crown. I am the Primordial Scarab — keeper of the ancient constellations.',
        'Seek the Frostcrown Summit once the Abyssal Sovereign falls, and awaken the true dawn.',
      ],
    },
  ],
};

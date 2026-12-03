import {
  OVERWORLD_MACRO_TILE_SIZE,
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

function bridgeRect(id: string, x: number, y: number, w: number, h: number): SceneObstacleDef {
  return {
    id,
    bounds: { x, y, w, h },
    layer: SR_LAYERS.Bridge,
    tileKind: 'Bridge',
  };
}

function destructibleProp(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  hp = 3,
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

function frameOuterCliffs(prefix: string, bounds: Rect, thickness = 4): SceneObstacleDef[] {
  const { x, y, w, h } = bounds;
  return [
    wall(`${prefix}_north`, x, y + h - thickness, w, thickness, 'Cliff4', 4),
    wall(`${prefix}_south`, x, y, w, thickness, 'Cliff4', 4),
    wall(`${prefix}_west`, x, y + thickness, thickness, h - thickness * 2, 'Cliff3', 3),
    wall(`${prefix}_east`, x + w - thickness, y + thickness, thickness, h - thickness * 2, 'Cliff3', 3),
  ];
}

const OVERWORLD_BOUNDS: Rect = { x: -296, y: -252, w: 556, h: 516 };

// ============================================================================
// BIOME ZONES (Later zones override earlier base zones in resolveBiomeAt)
// Covers all 8 MapRegions + Town, Cemetery, DeadVillage, Sanctuary, Sewer, Void, Primordial
// ============================================================================

const OVERWORLD_BIOME_ZONES: readonly BiomeZoneDef[] = [
  // Base 8 MapRegion coverage
  {
    id: 'ow_zone_green',
    biome: 'Overworld',
    regionId: 'Green',
    bounds: { x: -76, y: -32, w: 172, h: 116 },
  },
  {
    id: 'ow_zone_forest',
    biome: 'Forest',
    regionId: 'Forest',
    bounds: { x: -296, y: -68, w: 220, h: 176 },
  },
  {
    id: 'ow_zone_desert',
    biome: 'Desert',
    regionId: 'Desert',
    bounds: { x: 96, y: -88, w: 164, h: 204 },
  },
  {
    id: 'ow_zone_beach_south',
    biome: 'Overworld',
    regionId: 'Beach',
    bounds: { x: 44, y: -252, w: 216, h: 164 },
  },
  {
    id: 'ow_zone_beach_sheller_cove',
    biome: 'Overworld',
    regionId: 'Beach',
    bounds: { x: 44, y: -88, w: 52, h: 56 },
  },
  {
    id: 'ow_zone_junkyard',
    biome: 'Junkyard',
    regionId: 'Junkyard',
    bounds: { x: -96, y: -252, w: 140, h: 220 },
  },
  {
    id: 'ow_zone_swamp',
    biome: 'Swamp',
    regionId: 'Swamp',
    bounds: { x: -296, y: -252, w: 200, h: 184 },
  },
  {
    id: 'ow_zone_sunken_city',
    biome: 'SunkenCity',
    regionId: 'SunkenCity',
    bounds: { x: -296, y: 108, w: 220, h: 156 },
  },
  {
    id: 'ow_zone_abyss_west',
    biome: 'Abyss',
    regionId: 'Abyss',
    bounds: { x: -76, y: 84, w: 172, h: 180 },
  },
  {
    id: 'ow_zone_abyss_east',
    biome: 'Abyss',
    regionId: 'Abyss',
    bounds: { x: 96, y: 116, w: 164, h: 148 },
  },

  // Specific Storybook Sub-Biomes (override base region biome while keeping regionId!)
  {
    id: 'ow_zone_town',
    biome: 'Town',
    regionId: 'Green',
    bounds: { x: -20, y: -18, w: 40, h: 36 },
  },
  {
    id: 'ow_zone_desert_oasis_sanctuary',
    biome: 'Sanctuary',
    regionId: 'Desert',
    bounds: { x: 136, y: -12, w: 48, h: 40 },
  },
  {
    id: 'ow_zone_junkyard_sewer',
    biome: 'Sewer',
    regionId: 'Junkyard',
    bounds: { x: -64, y: -206, w: 72, h: 50 },
  },
  {
    id: 'ow_zone_abyss_cemetery',
    biome: 'Cemetery',
    regionId: 'Abyss',
    bounds: { x: -72, y: 106, w: 54, h: 60 },
  },
  {
    id: 'ow_zone_abyss_dead_village',
    biome: 'DeadVillage',
    regionId: 'Abyss',
    bounds: { x: 30, y: 112, w: 62, h: 58 },
  },
  {
    id: 'ow_zone_abyss_void_citadel',
    biome: 'Void',
    regionId: 'Abyss',
    bounds: { x: -38, y: 184, w: 76, h: 68 },
  },
  {
    id: 'ow_zone_abyss_primordial_ridge',
    biome: 'Primordial',
    regionId: 'Abyss',
    bounds: { x: 118, y: 164, w: 78, h: 56 },
  },
  {
    id: 'ow_zone_beach_grotto_shore',
    biome: 'BeachCave',
    regionId: 'Beach',
    bounds: { x: 186, y: -224, w: 58, h: 48 },
  },
];

// ============================================================================
// OBSTACLES: Terraced 4-Band Cliffs, Rivers, Bridges, Low Fences,
// 24 Coastal Coconuts, 6 Town House Jars, 12 Forest Bushes & Crystal Clusters
// ============================================================================

const BEACH_COCONUTS: readonly SceneObstacleDef[] = [
  // 24 destructible coconuts scattered along the Beach coast (for DestroyCoconuts!)
  [66, -70], [74, -74], [88, -72], [98, -76],
  [108, -94], [116, -104], [126, -100], [136, -108],
  [148, -118], [158, -124], [166, -114], [176, -126],
  [112, -142], [122, -154], [148, -158], [158, -148],
  [172, -162], [184, -152], [198, -144], [208, -158],
  [84, -168], [96, -176], [132, -184], [146, -188],
].map(([cx, cy], idx) =>
  destructibleProp(`ow_beach_coconut_${idx + 1}`, cx, cy, 1.8, 1.8, 2, 'CrystalWall'),
);

const TOWN_HOUSE_JARS: readonly SceneObstacleDef[] = [
  // 6 sheltered decorative house jars around Emerald Town cottages (for DestroyHouseJars!)
  [-17.5, 4.0],
  [-17.5, 1.2],
  [15.8, 4.0],
  [15.8, 1.2],
  [-16.5, -10.5],
  [14.8, -10.5],
].map(([jx, jy], idx) =>
  destructibleProp(`ow_town_house_jar_${idx + 1}`, jx, jy, 1.5, 1.5, 2, 'CrystalWall'),
);

const FOREST_BUSHES: readonly SceneObstacleDef[] = [
  // 12 lush destructible bushes across Whispering Grove
  [-92, 18], [-102, 26], [-112, 42], [-126, 56],
  [-152, 54], [-164, 38], [-174, 16], [-146, -10],
  [-124, -22], [-108, -36], [-212, 24], [-228, -14],
].map(([bx, by], idx) =>
  destructibleProp(`ow_forest_bush_${idx + 1}`, bx, by, 2.2, 2.2, 2, 'CrystalWall'),
);

const OVERWORLD_OBSTACLES: readonly SceneObstacleDef[] = [
  // Outer 4-band world perimeter cliffs
  ...frameOuterCliffs('ow_outer', OVERWORLD_BOUNDS, 4),

  // ==========================================================================
  // 1. GREEN MEADOWS & TOWN HUB (Wave 1 Landmarks Preserved 1:1!)
  // ==========================================================================
  wall('ow_plateau_nw_1', -24, 28, 12, 10, 'Cliff2', 2),
  wall('ow_plateau_nw_2', -22, 30, 8, 6, 'Cliff4', 4),
  wall('ow_plateau_ne_1', 12, 28, 12, 10, 'Cliff2', 2),
  wall('ow_plateau_ne_2', 14, 30, 8, 6, 'Cliff4', 4),

  // Northern Emerald River + Central Bridge to Dungeon 1
  waterRect('ow_river_north', -26, 18, 52, 6, false),
  bridgeRect('ow_bridge_north', -5, 18, 10, 6),

  // Eastern Brook + Wooden Bridge to Temple 1 & Meadow Snaker
  waterRect('ow_river_east', 24, -14, 6, 30, false),
  bridgeRect('ow_bridge_east', 24, -4, 6, 8),

  // Western Forest Ridge & Low BlockNotBullet Fences (bullets fly over!)
  wall('ow_west_ridge_s', -34, -12, 8, 14, 'Cliff2', 2),
  lowFence('ow_west_fence_1', -26, 6, 2, 8),
  lowFence('ow_town_hedge_l', -18, 14, 8, 2),
  lowFence('ow_town_hedge_r', 10, 14, 8, 2),
  lowFence('ow_east_fence', 36, 14, 10, 2),

  // Wave 1 Destructible Crystal Clusters
  destructibleProp('ow_crystal_cluster_w', -20, -14, 3, 3, 3, 'CrystalWall'),
  destructibleProp('ow_crystal_cluster_e', 34, -14, 3, 3, 4, 'CrystalWall'),
  destructibleProp('ow_crystal_cluster_n', -10, 42, 3, 3, 4, 'CrystalWall'),

  // Southern Meadow Lagoon (with bridges down to Junkyard & Beach, leaving Sheller cove 68..96,-58..-30 open!)
  waterRect('ow_lagoon_south_w', -48, -42, 34, 10, false),
  waterRect('ow_lagoon_south_deep', -38, -40, 14, 6, true),
  bridgeRect('ow_bridge_south_w', -34, -42, 8, 10),
  waterRect('ow_lagoon_south_e', 14, -42, 40, 10, false),
  bridgeRect('ow_bridge_south_e', 28, -42, 8, 10),

  // Regional Cliff Borders separating Green from Abyss (wide North Pass x in [-16..16], East Pass [56..76], West Pass [-66..-50])
  wall('ow_green_abyss_ridge_l', -50, 74, 34, 10, 'Cliff3', 3),
  wall('ow_green_abyss_ridge_l_top', -46, 76, 26, 6, 'Cliff4', 4),
  wall('ow_green_abyss_ridge_r', 16, 74, 40, 10, 'Cliff3', 3),
  wall('ow_green_abyss_ridge_r_top', 20, 76, 32, 6, 'Cliff4', 4),

  // ==========================================================================
  // 2. FOREST — WHISPERING GROVE (West: X[-296..-76], Y[-68..108])
  // ==========================================================================
  // Terraced woodland bluffs framing trails to Ancient Great Tree, Temple 2 & Dungeon 2
  wall('ow_forest_bluff_n1', -116, 68, 28, 16, 'Cliff2', 2),
  wall('ow_forest_bluff_n2', -112, 72, 20, 8, 'Cliff4', 4),
  wall('ow_forest_bluff_w1', -266, 34, 24, 34, 'Cliff3', 3),
  wall('ow_forest_bluff_w2', -262, 38, 16, 26, 'Cliff4', 4),
  wall('ow_forest_bluff_s1', -244, -56, 36, 16, 'Cliff2', 2),
  wall('ow_forest_bluff_c1', -154, -46, 20, 14, 'Cliff2', 2),
  lowFence('ow_forest_fence_1', -126, 2, 14, 2),
  lowFence('ow_forest_fence_2', -188, 22, 2, 16),

  // Woodland Stream & Bridges
  waterRect('ow_forest_stream', -100, -56, 8, 52, false),
  bridgeRect('ow_forest_bridge_1', -100, -34, 8, 10),
  bridgeRect('ow_forest_bridge_2', -100, -14, 8, 8),

  // Ancient Great Tree Landmark (-140, 44): Terraced trunk canopy + corrupted crystal knot!
  wall('ow_great_tree_trunk', -145, 45, 10, 8, 'Cliff4', 4),
  lowFence('ow_great_tree_ring_l', -151, 41, 4, 8),
  lowFence('ow_great_tree_ring_r', -133, 41, 4, 8),
  destructibleProp('ow_great_tree_knot', -142, 41, 4, 2.5, 4, 'CrystalWall'),

  // ==========================================================================
  // 3. DESERT — AMBER DUNES (East: X[96..260], Y[-88..116])
  // ==========================================================================
  // Sandstone Terraced Mesas
  wall('ow_desert_mesa_n1', 112, 68, 36, 18, 'Cliff2', 2),
  wall('ow_desert_mesa_n2', 118, 72, 24, 10, 'Cliff4', 4),
  wall('ow_desert_mesa_e1', 224, 8, 24, 42, 'Cliff3', 3),
  wall('ow_desert_mesa_e2', 228, 14, 16, 30, 'Cliff4', 4),
  wall('ow_desert_mesa_s1', 118, -68, 28, 14, 'Cliff2', 2),
  lowFence('ow_desert_dune_wall_1', 152, 40, 18, 2),
  lowFence('ow_desert_dune_wall_2', 186, -12, 16, 2),

  // Golden Oasis Pool (Sanctuary biome renders Gold water!) + Oasis Bridge
  waterRect('ow_desert_oasis_pool', 148, -2, 24, 14, false),
  waterRect('ow_desert_oasis_deep', 154, 2, 12, 6, true),
  bridgeRect('ow_desert_oasis_bridge', 156, -2, 8, 14),
  destructibleProp('ow_desert_crystal_cache', 214, 62, 3, 3, 5, 'CrystalWall'),

  // ==========================================================================
  // 4. BEACH — SUNLIT COAST (South-East: X[44..260], Y[-252..-32])
  // Note: Sheller Cove X[68..96], Y[-58..-30] stays 100% open walkable sand!
  // ==========================================================================
  // Coastal Terraced Headlands
  wall('ow_beach_cliff_ne1', 226, -126, 22, 34, 'Cliff2', 2),
  wall('ow_beach_cliff_ne2', 230, -120, 14, 22, 'Cliff4', 4),
  wall('ow_beach_cliff_sw1', 54, -148, 20, 26, 'Cliff2', 2),

  // Turquoise Sea Channels (Normal + Deep Water for Hover surfing!) + Pier Bridges
  waterRect('ow_beach_bay_south', 64, -242, 180, 34, true),
  waterRect('ow_beach_shallows_w', 64, -208, 72, 14, false),
  waterRect('ow_beach_shallows_e', 164, -208, 80, 14, false),
  bridgeRect('ow_beach_pier_1', 96, -242, 10, 48),
  bridgeRect('ow_beach_pier_2', 178, -242, 10, 48),
  waterRect('ow_beach_lagoon_mid', 150, -138, 34, 14, false),
  bridgeRect('ow_beach_lagoon_bridge', 162, -138, 10, 14),
  lowFence('ow_beach_driftwood_1', 112, -130, 12, 2),
  lowFence('ow_beach_driftwood_2', 188, -108, 12, 2),

  // ==========================================================================
  // 5. JUNKYARD & SEWER PASSAGE (South-Central: X[-96..44], Y[-252..-32])
  // ==========================================================================
  // Scrap Walls & Terraced Scrap Piles
  wall('ow_junk_pile_w1', -86, -118, 22, 26, 'Cliff2', 2),
  wall('ow_junk_pile_w2', -82, -114, 14, 18, 'Cliff4', 4),
  wall('ow_junk_pile_e1', 12, -118, 24, 24, 'Cliff2', 2),
  wall('ow_junk_pile_e2', 16, -114, 16, 16, 'Cliff3', 3),
  wall('ow_junk_sewer_wall_n', -60, -158, 22, 4, 'Cliff3', 3),
  wall('ow_junk_sewer_wall_n2', -16, -158, 22, 4, 'Cliff3', 3),
  wall('ow_junk_sewer_wall_s', -60, -204, 66, 4, 'Cliff3', 3),
  lowFence('ow_junk_scrap_fence_1', -44, -92, 18, 2),
  lowFence('ow_junk_scrap_fence_2', -14, -142, 18, 2),

  // Sewer Runoff Canals (Soiled water) + Steel Catwalk Bridges
  waterRect('ow_sewer_canal_w', -56, -192, 18, 28, false),
  bridgeRect('ow_sewer_bridge_w', -56, -182, 18, 8),
  waterRect('ow_sewer_canal_e', -12, -192, 18, 28, false),
  bridgeRect('ow_sewer_bridge_e', -12, -182, 18, 8),
  destructibleProp('ow_junk_crystal_gate', -32, -222, 4, 3, 5, 'CrystalWall'),

  // ==========================================================================
  // 6. SWAMP — GLOOMFEN MARSH (South-West: X[-296..-96], Y[-252..-68])
  // ==========================================================================
  // Mossy Bog Water (Soiled #60844e!) + Boardwalk Bridges
  waterRect('ow_swamp_bog_n', -252, -112, 86, 18, false),
  waterRect('ow_swamp_bog_n_deep', -232, -108, 44, 10, true),
  bridgeRect('ow_swamp_bridge_n1', -216, -112, 10, 18),
  bridgeRect('ow_swamp_bridge_n2', -180, -112, 10, 18),

  waterRect('ow_swamp_bog_s', -266, -172, 110, 18, false),
  waterRect('ow_swamp_bog_s_deep', -244, -168, 64, 10, true),
  bridgeRect('ow_swamp_bridge_s1', -202, -172, 12, 18),
  bridgeRect('ow_swamp_bridge_s2', -170, -172, 10, 18),

  waterRect('ow_swamp_bog_e', -140, -214, 30, 56, false),
  bridgeRect('ow_swamp_bridge_e', -140, -190, 30, 10),

  // Mossy Cliff Outcrops
  wall('ow_swamp_mound_w1', -282, -150, 22, 26, 'Cliff2', 2),
  wall('ow_swamp_mound_s1', -266, -238, 34, 16, 'Cliff3', 3),
  lowFence('ow_swamp_reed_fence', -154, -134, 14, 2),
  destructibleProp('ow_swamp_crystal_node', -248, -194, 3, 3, 5, 'CrystalWall'),

  // ==========================================================================
  // 7. SUNKEN CITY — FLOODED RUINS (North-West: X[-296..-76], Y[108..264])
  // ==========================================================================
  // Flooded Aqueducts (Blue water!) + Hover Channels + Stone Causeways
  waterRect('ow_sunken_canal_s', -264, 118, 160, 18, false),
  waterRect('ow_sunken_canal_s_deep', -246, 122, 120, 10, true),
  bridgeRect('ow_sunken_bridge_s1', -210, 118, 12, 18),
  bridgeRect('ow_sunken_bridge_s2', -156, 118, 12, 18),
  bridgeRect('ow_sunken_bridge_s3', -120, 118, 12, 18),

  waterRect('ow_sunken_basin_nw', -268, 174, 80, 48, true),
  bridgeRect('ow_sunken_bridge_nw', -234, 174, 12, 48),
  waterRect('ow_sunken_basin_ne', -142, 192, 54, 42, true),
  bridgeRect('ow_sunken_bridge_ne', -122, 192, 12, 42),

  // Ancient Marble Pillars & Terraced Ruin Walls
  wall('ow_sunken_ruin_w1', -282, 144, 18, 22, 'Cliff3', 3),
  wall('ow_sunken_ruin_w2', -278, 148, 10, 14, 'Cliff4', 4),
  wall('ow_sunken_ruin_c1', -188, 152, 12, 12, 'Cliff2', 2),
  lowFence('ow_sunken_balustrade_1', -152, 166, 20, 2),
  lowFence('ow_sunken_balustrade_2', -222, 162, 16, 2),
  destructibleProp('ow_sunken_crystal_vault', -254, 232, 3.5, 3.5, 5, 'CrystalWall'),

  // ==========================================================================
  // 8. ABYSS, CEMETERY, DEAD VILLAGE, VOID & PRIMORDIAL PEAK (North)
  // ==========================================================================
  // Obsidian Terraced Ridges framing Abyssal Approaches
  wall('ow_abyss_spire_w1', -70, 170, 24, 18, 'Cliff3', 3),
  wall('ow_abyss_spire_w2', -66, 174, 16, 10, 'Cliff4', 4),
  wall('ow_abyss_spire_e1', 46, 174, 28, 18, 'Cliff3', 3),
  wall('ow_abyss_spire_e2', 50, 178, 20, 10, 'Cliff4', 4),
  wall('ow_abyss_snow_ridge', 148, 228, 86, 16, 'Cliff4', 4),

  // Void Moat around Dungeon 5 Citadel with Obsidian Causeway Bridge
  waterRect('ow_abyss_moat', -46, 194, 92, 12, true),
  bridgeRect('ow_abyss_bridge_main', -8, 194, 16, 12),
  bridgeRect('ow_abyss_bridge_w', -34, 194, 10, 12),
  bridgeRect('ow_abyss_bridge_e', 24, 194, 10, 12),

  // Cemetery Low Stone Fences & DeadVillage Ruined Walls
  lowFence('ow_cemetery_fence_1', -66, 120, 18, 2),
  lowFence('ow_cemetery_fence_2', -66, 156, 18, 2),
  lowFence('ow_deadvillage_wall_1', 36, 126, 16, 2),
  lowFence('ow_deadvillage_wall_2', 64, 148, 16, 2),
  lowFence('ow_primordial_ring_1', 132, 176, 18, 2),
  lowFence('ow_primordial_ring_2', 162, 176, 18, 2),
  destructibleProp('ow_abyss_crystal_seal', 184, 188, 3.5, 3.5, 6, 'CrystalWall'),

  // Destructible Biome Props (Coconuts, Town Jars, Forest Bushes)
  ...BEACH_COCONUTS,
  ...TOWN_HOUSE_JARS,
  ...FOREST_BUSHES,
];

// ============================================================================
// SPRINGBOARDS (Across Overworld Cliffs, Rivers & Flooded SunkenCity Channels)
// ============================================================================

const OVERWORLD_SPRINGBOARDS: readonly SpringboardDef[] = [
  { id: 'ow_spring_west', pos: { x: -22, y: 10 }, dir: { x: -1, y: 0 }, requiresBoost: false },
  { id: 'ow_spring_south', pos: { x: 8, y: -28 }, dir: { x: 0, y: -1 }, requiresBoost: false },
  { id: 'ow_spring_forest_stream', pos: { x: -88, y: -24 }, dir: { x: -1, y: 0 }, requiresBoost: false },
  { id: 'ow_spring_desert_oasis', pos: { x: 142, y: 5 }, dir: { x: 1, y: 0 }, requiresBoost: true },
  { id: 'ow_spring_beach_lagoon', pos: { x: 146, y: -131 }, dir: { x: 1, y: 0 }, requiresBoost: false },
  { id: 'ow_spring_swamp_bog', pos: { x: -196, y: -118 }, dir: { x: 0, y: 1 }, requiresBoost: false },
  { id: 'ow_spring_sunken_w', pos: { x: -228, y: 168 }, dir: { x: 0, y: 1 }, requiresBoost: true },
  { id: 'ow_spring_sunken_e', pos: { x: -116, y: 186 }, dir: { x: 0, y: 1 }, requiresBoost: true },
  { id: 'ow_spring_junkyard_sewer', pos: { x: -34, y: -152 }, dir: { x: 0, y: -1 }, requiresBoost: false },
  { id: 'ow_spring_abyss_moat', pos: { x: 0, y: 189 }, dir: { x: 0, y: 1 }, requiresBoost: true },
];

// ============================================================================
// PORTALS (EXACTLY 77 PORTALS IN OVERWORLD)
//  - 13 Main Story & Scene Entrances (Cave, D1..5, T1..3, Tower, Arena, Snow, CaveExtra)
//  - 30 Deep Cave Wing Entrances (Green, BeachCave, Forest/MercantJar, Desert, SwampCave/MercantFrogger, SunkenCity, JunkyardCave/Sewer)
//  -  4 Secret CaveExtra Chamber Entrances
//  -  4 Tower External Balcony / Spire Shortcuts
//  -  3 Dungeon5 / Snow Flanking Side Entrances
//  - 23 Overworld Regional Waygate / Cliff Tunnel Shortcuts (11 pairs + 1 Abyssal Return)
//  Total = 13 + 30 + 4 + 4 + 3 + 23 = 77!
// ============================================================================

const OVERWORLD_PORTALS: readonly PortalDef[] = [
  // ---- 13 Primary Scene Entrances ----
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
  {
    id: 'portal_overworld_to_dungeon2',
    fromScene: 'Overworld',
    toScene: 'Dungeon2',
    pos: { x: -190, y: 62 },
    targetPos: { x: 0, y: 2 },
    radius: 2.6,
    label: 'Dungeon II — Gale Bastion',
  },
  {
    id: 'portal_overworld_to_temple2',
    fromScene: 'Overworld',
    toScene: 'Temple2',
    pos: { x: -168, y: -20 },
    targetPos: { x: 0, y: 2 },
    radius: 2.5,
    label: 'Temple of Time',
  },
  {
    id: 'portal_overworld_to_dungeon3',
    fromScene: 'Overworld',
    toScene: 'Dungeon3',
    pos: { x: 188, y: 52 },
    targetPos: { x: 0, y: 2 },
    radius: 2.6,
    label: 'Dungeon III — Dune Citadel',
  },
  {
    id: 'portal_overworld_to_temple3',
    fromScene: 'Overworld',
    toScene: 'Temple3',
    pos: { x: 204, y: -36 },
    targetPos: { x: 0, y: 2 },
    radius: 2.5,
    label: 'Temple of Spirits',
  },
  {
    id: 'portal_overworld_to_arena',
    fromScene: 'Overworld',
    toScene: 'CaveArena',
    pos: { x: 164, y: -92 },
    targetPos: { x: 0, y: -10 },
    radius: 2.6,
    label: 'Cavern Arena',
  },
  {
    id: 'portal_overworld_to_dungeon4',
    fromScene: 'Overworld',
    toScene: 'Dungeon4',
    pos: { x: -196, y: -184 },
    targetPos: { x: 0, y: 2 },
    radius: 2.6,
    label: 'Dungeon IV — Monument of Silence',
  },
  {
    id: 'portal_overworld_to_tower',
    fromScene: 'Overworld',
    toScene: 'Tower',
    pos: { x: -84, y: 186 },
    targetPos: { x: 0, y: 2 },
    radius: 2.6,
    label: 'Starlight Spire',
  },
  {
    id: 'portal_overworld_to_dungeon5',
    fromScene: 'Overworld',
    toScene: 'Dungeon5',
    pos: { x: 0, y: 218 },
    targetPos: { x: 0, y: 2 },
    radius: 2.8,
    label: 'Dungeon V — Abyssal Sanctum',
  },
  {
    id: 'portal_overworld_to_snow',
    fromScene: 'Overworld',
    toScene: 'Snow',
    pos: { x: 110, y: 216 },
    targetPos: { x: 0, y: 2 },
    radius: 2.6,
    label: 'Frostcrown Summit',
  },
  {
    id: 'portal_overworld_to_cave_extra',
    fromScene: 'Overworld',
    toScene: 'CaveExtra',
    pos: { x: -168, y: 176 },
    targetPos: { x: 0, y: 2 },
    radius: 2.4,
    label: 'Hidden Grotto',
  },

  // ---- 30 Deep Cave Wing Entrances (Overworld -> Cave) ----
  // Green Meadow caves (6)
  { id: 'portal_ow_cave_town_cellar', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -14, y: -14 }, targetPos: { x: -14, y: 16 }, radius: 1.9, label: 'Town Cellar' },
  { id: 'portal_ow_cave_meadow_grotto', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 30, y: 42 }, targetPos: { x: 72, y: 6 }, radius: 2.0, label: 'Meadow Crystal Grotto' },
  { id: 'portal_ow_cave_north_cliff', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -24, y: 58 }, targetPos: { x: -72, y: 46 }, radius: 2.0, label: 'North Cliff Tunnel' },
  { id: 'portal_ow_cave_east_dugout', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 78, y: 28 }, targetPos: { x: 102, y: 6 }, radius: 2.0, label: 'Eastern Dugout' },
  { id: 'portal_ow_cave_west_burrow', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -64, y: -18 }, targetPos: { x: -34, y: 36 }, radius: 2.0, label: 'Blober Burrow' },
  { id: 'portal_ow_cave_south_cellar', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 14, y: -26 }, targetPos: { x: 14, y: 18 }, radius: 1.9, label: 'Meadow Vault' },

  // Beach caves (BeachCave wing, 5)
  { id: 'portal_ow_cave_beach_sea', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 96, y: -102 }, targetPos: { x: 72, y: -42 }, radius: 2.1, label: 'Sunlit Sea Grotto' },
  { id: 'portal_ow_cave_beach_coral', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 144, y: -168 }, targetPos: { x: 104, y: -42 }, radius: 2.1, label: 'Coral Arch Cave' },
  { id: 'portal_ow_cave_beach_sheller', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 102, y: -52 }, targetPos: { x: 136, y: -42 }, radius: 2.0, label: 'Tide Sheller Back-Cave' },
  { id: 'portal_ow_cave_beach_coconut', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 196, y: -124 }, targetPos: { x: 72, y: -92 }, radius: 2.1, label: 'Coconut Cove Tunnel' },
  { id: 'portal_ow_cave_beach_smuggler', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 214, y: -184 }, targetPos: { x: 136, y: -92 }, radius: 2.1, label: 'Smuggler Tidal Den' },

  // Forest caves (MercantJar link + Forest wing, 5)
  { id: 'portal_ow_cave_forest_jar', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -114, y: 16 }, targetPos: { x: -104, y: 46 }, radius: 2.1, label: 'Pottery Peddler Cave' },
  { id: 'portal_ow_cave_forest_roots', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -158, y: 54 }, targetPos: { x: -136, y: 46 }, radius: 2.1, label: 'Great Tree Root Cave' },
  { id: 'portal_ow_cave_forest_hollow', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -234, y: 12 }, targetPos: { x: -72, y: 92 }, radius: 2.1, label: 'Mossy Hollow' },
  { id: 'portal_ow_cave_forest_briar', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -138, y: -26 }, targetPos: { x: -104, y: 92 }, radius: 2.0, label: 'Briar Peddler Den' },
  { id: 'portal_ow_cave_forest_canopy', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -242, y: 84 }, targetPos: { x: -136, y: 92 }, radius: 2.1, label: 'Canopy Shortcut Cave' },

  // Desert caves (Desert/Race wing, 4)
  { id: 'portal_ow_cave_desert_oasis', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 124, y: 34 }, targetPos: { x: 72, y: 46 }, radius: 2.1, label: 'Oasis Cavern' },
  { id: 'portal_ow_cave_desert_dune', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 174, y: 86 }, targetPos: { x: 104, y: 46 }, radius: 2.1, label: 'Dune Vault' },
  { id: 'portal_ow_cave_desert_catacomb', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 232, y: -12 }, targetPos: { x: 136, y: 46 }, radius: 2.1, label: 'Sandstone Catacomb' },
  { id: 'portal_ow_cave_desert_mirage', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 132, y: -38 }, targetPos: { x: 104, y: 92 }, radius: 2.1, label: 'Mirage Speedway Cave' },

  // Swamp caves (SwampCave + MercantFrogger link, 4)
  { id: 'portal_ow_cave_swamp_frogger', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -152, y: -118 }, targetPos: { x: -72, y: -62 }, radius: 2.1, label: 'Marsh Peddler Cave' },
  { id: 'portal_ow_cave_swamp_sluice', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -244, y: -126 }, targetPos: { x: -104, y: -62 }, radius: 2.1, label: 'Bog Sluice Cave' },
  { id: 'portal_ow_cave_swamp_lily', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -116, y: -146 }, targetPos: { x: -136, y: -62 }, radius: 2.1, label: 'Lily Pad Grotto' },
  { id: 'portal_ow_cave_swamp_crypt', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -236, y: -214 }, targetPos: { x: -104, y: -98 }, radius: 2.1, label: 'Gloomfen Crypt' },

  // SunkenCity caves (3)
  { id: 'portal_ow_cave_sunken_aqueduct', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -234, y: 146 }, targetPos: { x: -72, y: -12 }, radius: 2.1, label: 'Flooded Aqueduct' },
  { id: 'portal_ow_cave_sunken_cistern', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -144, y: 238 }, targetPos: { x: -104, y: -12 }, radius: 2.1, label: 'Coral Cistern' },
  { id: 'portal_ow_cave_sunken_vault', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -206, y: 238 }, targetPos: { x: 136, y: 92 }, radius: 2.1, label: 'Sunken Vault' },

  // Junkyard & Sewer caves (3)
  { id: 'portal_ow_cave_junkyard_tunnel', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -46, y: -126 }, targetPos: { x: -28, y: -42 }, radius: 2.1, label: 'Scrapyard Tunnel' },
  { id: 'portal_ow_cave_sewer_w', fromScene: 'Overworld', toScene: 'Cave', pos: { x: -34, y: -178 }, targetPos: { x: 0, y: -86 }, radius: 2.1, label: 'Sewer Grate West' },
  { id: 'portal_ow_cave_sewer_e', fromScene: 'Overworld', toScene: 'Cave', pos: { x: 24, y: -178 }, targetPos: { x: 28, y: -42 }, radius: 2.1, label: 'Sewer Grate East' },

  // ---- 4 Secret CaveExtra Chamber Entrances ----
  { id: 'portal_ow_extra_forest_rage', fromScene: 'Overworld', toScene: 'CaveExtra', pos: { x: -264, y: -16 }, targetPos: { x: -56, y: 4 }, radius: 2.0, label: 'Hidden Ember Hollow' },
  { id: 'portal_ow_extra_desert_primordial', fromScene: 'Overworld', toScene: 'CaveExtra', pos: { x: 236, y: 92 }, targetPos: { x: 56, y: 4 }, radius: 2.0, label: 'Hidden Primordial Tomb' },
  { id: 'portal_ow_extra_abyss_lore', fromScene: 'Overworld', toScene: 'CaveExtra', pos: { x: 188, y: 204 }, targetPos: { x: 0, y: 44 }, radius: 2.0, label: 'Starlight Archive Vault' },
  { id: 'portal_ow_extra_swamp_scarab', fromScene: 'Overworld', toScene: 'CaveExtra', pos: { x: -168, y: -234 }, targetPos: { x: 0, y: -42 }, radius: 2.0, label: 'Hidden Scarab Bog' },

  // ---- 4 Tower Balcony / External Shortcuts ----
  { id: 'portal_ow_tower_balcony_f2', fromScene: 'Overworld', toScene: 'Tower', pos: { x: -64, y: 196 }, targetPos: { x: 46, y: 52 }, radius: 2.0, label: 'Spire Terrace (Floor 2)' },
  { id: 'portal_ow_tower_balcony_f3', fromScene: 'Overworld', toScene: 'Tower', pos: { x: -64, y: 214 }, targetPos: { x: 46, y: 92 }, radius: 2.0, label: 'Clockwork Arch (Floor 3)' },
  { id: 'portal_ow_tower_balcony_f4', fromScene: 'Overworld', toScene: 'Tower', pos: { x: -64, y: 232 }, targetPos: { x: 46, y: 132 }, radius: 2.0, label: 'Astral Ledge (Floor 4)' },
  { id: 'portal_ow_tower_summit', fromScene: 'Overworld', toScene: 'Tower', pos: { x: -84, y: 242 }, targetPos: { x: 46, y: 216 }, radius: 2.0, label: 'Spire Skyway (Summit)' },

  // ---- 3 Dungeon5 & Snow Flanking Side Entrances ----
  { id: 'portal_ow_d5_west_gate', fromScene: 'Overworld', toScene: 'Dungeon5', pos: { x: -28, y: 218 }, targetPos: { x: -14, y: 10 }, radius: 2.1, label: 'Abyssal West Gate' },
  { id: 'portal_ow_d5_east_gate', fromScene: 'Overworld', toScene: 'Dungeon5', pos: { x: 28, y: 218 }, targetPos: { x: 14, y: 10 }, radius: 2.1, label: 'Abyssal East Gate' },
  { id: 'portal_ow_snow_west_trail', fromScene: 'Overworld', toScene: 'Snow', pos: { x: 94, y: 218 }, targetPos: { x: -12, y: 12 }, radius: 2.1, label: 'Frostcrown West Trail' },

  // ---- 23 Overworld Regional Ancient Waygates (11 Bidirectional Pairs + 1 Abyssal Return) ----
  // Pair 1: Green <-> Forest
  { id: 'portal_ow_gate_green_to_forest', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -68, y: 36 }, targetPos: { x: -122, y: 34 }, radius: 1.9, label: 'Forest Waygate' },
  { id: 'portal_ow_gate_forest_to_green', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -130, y: 34 }, targetPos: { x: -60, y: 36 }, radius: 1.9, label: 'Meadow Waygate' },
  // Pair 2: Green <-> Desert
  { id: 'portal_ow_gate_green_to_desert', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: 86, y: 4 }, targetPos: { x: 122, y: 4 }, radius: 1.9, label: 'Desert Waygate' },
  { id: 'portal_ow_gate_desert_to_green', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: 114, y: 4 }, targetPos: { x: 78, y: 4 }, radius: 1.9, label: 'Meadow Waygate' },
  // Pair 3: Green <-> Junkyard
  { id: 'portal_ow_gate_green_to_junkyard', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -4, y: -50 }, targetPos: { x: -4, y: -82 }, radius: 1.9, label: 'Scrapyard Waygate' },
  { id: 'portal_ow_gate_junkyard_to_green', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -4, y: -90 }, targetPos: { x: -4, y: -42 }, radius: 1.9, label: 'Town South Waygate' },
  // Pair 4: Forest <-> Swamp
  { id: 'portal_ow_gate_forest_to_swamp', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -190, y: -56 }, targetPos: { x: -190, y: -80 }, radius: 1.9, label: 'Swamp Waygate' },
  { id: 'portal_ow_gate_swamp_to_forest', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -190, y: -88 }, targetPos: { x: -190, y: -48 }, radius: 1.9, label: 'Forest Waygate' },
  // Pair 5: Forest <-> SunkenCity
  { id: 'portal_ow_gate_forest_to_sunken', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -190, y: 98 }, targetPos: { x: -190, y: 152 }, radius: 1.9, label: 'Sunken Ruins Waygate' },
  { id: 'portal_ow_gate_sunken_to_forest', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -190, y: 144 }, targetPos: { x: -190, y: 90 }, radius: 1.9, label: 'Forest Waygate' },
  // Pair 6: Desert <-> Beach
  { id: 'portal_ow_gate_desert_to_beach', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: 204, y: -76 }, targetPos: { x: 204, y: -108 }, radius: 1.9, label: 'Beach Waygate' },
  { id: 'portal_ow_gate_beach_to_desert', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: 204, y: -116 }, targetPos: { x: 204, y: -68 }, radius: 1.9, label: 'Desert Waygate' },
  // Pair 7: Beach <-> Junkyard
  { id: 'portal_ow_gate_beach_to_junkyard', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: 54, y: -182 }, targetPos: { x: 22, y: -150 }, radius: 1.9, label: 'Scrapyard Pass' },
  { id: 'portal_ow_gate_junkyard_to_beach', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: 22, y: -142 }, targetPos: { x: 62, y: -182 }, radius: 1.9, label: 'Coast Pass' },
  // Pair 8: Junkyard <-> Swamp
  { id: 'portal_ow_gate_junkyard_to_swamp', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -84, y: -178 }, targetPos: { x: -154, y: -184 }, radius: 1.9, label: 'Swamp Pass' },
  { id: 'portal_ow_gate_swamp_to_junkyard', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -146, y: -184 }, targetPos: { x: -76, y: -178 }, radius: 1.9, label: 'Junkyard Pass' },
  // Pair 9: SunkenCity <-> Abyss (Cemetery)
  { id: 'portal_ow_gate_sunken_to_abyss', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -92, y: 152 }, targetPos: { x: -58, y: 144 }, radius: 1.9, label: 'Cemetery Gate' },
  { id: 'portal_ow_gate_abyss_to_sunken', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -66, y: 144 }, targetPos: { x: -100, y: 152 }, radius: 1.9, label: 'Sunken Ruins Gate' },
  // Pair 10: Desert <-> Abyss (DeadVillage)
  { id: 'portal_ow_gate_desert_to_abyss', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: 148, y: 104 }, targetPos: { x: 84, y: 138 }, radius: 1.9, label: 'Dead Village Pass' },
  { id: 'portal_ow_gate_abyss_to_desert', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: 84, y: 146 }, targetPos: { x: 148, y: 96 }, radius: 1.9, label: 'Amber Dunes Pass' },
  // Pair 11: Cemetery <-> DeadVillage shortcut across Abyss
  { id: 'portal_ow_gate_cemetery_to_deadvillage', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: -34, y: 134 }, targetPos: { x: 46, y: 136 }, radius: 1.9, label: 'Dead Village Rift' },
  { id: 'portal_ow_gate_deadvillage_to_cemetery', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: 38, y: 136 }, targetPos: { x: -42, y: 134 }, radius: 1.9, label: 'Cemetery Rift' },
  // 23rd portal: One-way Primordial Shrine return directly to Emerald Town Square
  { id: 'portal_ow_primordial_to_town', fromScene: 'Overworld', toScene: 'Overworld', pos: { x: 158, y: 196 }, targetPos: { x: 0, y: 4 }, radius: 2.0, label: 'Town Return Gate', oneWay: true },
];

// ============================================================================
// CHECKPOINTS (12 Teleport Beacons: Town + Wave 1 + All 8 Regions + Cemetery)
// ============================================================================

const OVERWORLD_CHECKPOINTS: readonly CheckpointDef[] = [
  // Preserved Wave 1 checkpoints
  { id: 'cp_overworld_town', sceneId: 'Overworld', regionId: 'Green', pos: { x: 0, y: 0 }, isTeleportBeacon: true, displayName: 'Emerald Town Square' },
  { id: 'cp_overworld_north_gate', sceneId: 'Overworld', regionId: 'Green', pos: { x: 0, y: 42 }, isTeleportBeacon: true, displayName: 'Crystal Keep Gate' },
  { id: 'cp_overworld_east_shrine', sceneId: 'Overworld', regionId: 'Green', pos: { x: 54, y: 0 }, isTeleportBeacon: true, displayName: 'Temple Meadow' },
  { id: 'cp_overworld_west_forest', sceneId: 'Overworld', regionId: 'Forest', pos: { x: -46, y: 6 }, isTeleportBeacon: true, displayName: 'Whispering Clearing' },
  // Full 8-region teleport beacons
  { id: 'cp_overworld_forest_heart', sceneId: 'Overworld', regionId: 'Forest', pos: { x: -158, y: 22 }, isTeleportBeacon: true, displayName: 'Whispering Grove Shrine' },
  { id: 'cp_overworld_beach_cove', sceneId: 'Overworld', regionId: 'Beach', pos: { x: 122, y: -124 }, isTeleportBeacon: true, displayName: 'Sunlit Coast Beacon' },
  { id: 'cp_overworld_desert_oasis', sceneId: 'Overworld', regionId: 'Desert', pos: { x: 158, y: 20 }, isTeleportBeacon: true, displayName: 'Amber Oasis Beacon' },
  { id: 'cp_overworld_swamp_mire', sceneId: 'Overworld', regionId: 'Swamp', pos: { x: -172, y: -138 }, isTeleportBeacon: true, displayName: 'Gloomfen Marsh Beacon' },
  { id: 'cp_overworld_sunken_plaza', sceneId: 'Overworld', regionId: 'SunkenCity', pos: { x: -164, y: 152 }, isTeleportBeacon: true, displayName: 'Sunken Ruins Beacon' },
  { id: 'cp_overworld_junkyard_hub', sceneId: 'Overworld', regionId: 'Junkyard', pos: { x: -26, y: -124 }, isTeleportBeacon: true, displayName: 'Scrapyard Basin Beacon' },
  { id: 'cp_overworld_abyss_citadel', sceneId: 'Overworld', regionId: 'Abyss', pos: { x: 0, y: 174 }, isTeleportBeacon: true, displayName: 'Abyssal Citadel Beacon' },
  { id: 'cp_overworld_cemetery', sceneId: 'Overworld', regionId: 'Abyss', pos: { x: -52, y: 134 }, isTeleportBeacon: true, displayName: 'Silent Cemetery Beacon' },
];

// ============================================================================
// PICKUPS (Skill Boost, 4 Modules, 13 HpShards, 3 EnergyCores, 6 MapFragments,
//          10 Scarabs, 1 LoreTablet, ~260 SuperCrystals)
// ============================================================================

const OVERWORLD_PICKUPS: readonly WorldPickupDef[] = [
  // Skill: Boost (Wave 1 preserved!)
  { id: 'ow_skill_boost', sceneId: 'Overworld', pos: { x: 16, y: 11 }, kind: 'Skill', itemId: 'Boost', amount: 1 },

  // 4 Overworld Modules (SpiritDash, HearthCrystal, BlueBullet, Retaliation)
  { id: 'ow_module_spirit_dash', sceneId: 'Overworld', pos: { x: -32, y: 10 }, kind: 'Module', itemId: 'SpiritDash', amount: 1 },
  { id: 'ow_module_hearth_crystal', sceneId: 'Overworld', pos: { x: 42, y: -18 }, kind: 'Module', itemId: 'HearthCrystal', amount: 1 },
  { id: 'ow_module_blue_bullet', sceneId: 'Overworld', pos: { x: -228, y: 228 }, kind: 'Module', itemId: 'BlueBullet', amount: 1 },
  { id: 'ow_module_retaliation', sceneId: 'Overworld', pos: { x: -32, y: -232 }, kind: 'Module', itemId: 'Retaliation', amount: 1 },

  // 6 World Map Fragments (Forest & Swamp are in shops -> all 8 MAP_REGION_IDS covered!)
  { id: 'ow_map_green', sceneId: 'Overworld', pos: { x: 8, y: 34 }, kind: 'MapFragment', itemId: 'Green', amount: 1 },
  { id: 'ow_map_beach', sceneId: 'Overworld', pos: { x: 134, y: -116 }, kind: 'MapFragment', itemId: 'Beach', amount: 1 },
  { id: 'ow_map_desert', sceneId: 'Overworld', pos: { x: 174, y: 22 }, kind: 'MapFragment', itemId: 'Desert', amount: 1 },
  { id: 'ow_map_sunken', sceneId: 'Overworld', pos: { x: -174, y: 146 }, kind: 'MapFragment', itemId: 'SunkenCity', amount: 1 },
  { id: 'ow_map_junkyard', sceneId: 'Overworld', pos: { x: -26, y: -108 }, kind: 'MapFragment', itemId: 'Junkyard', amount: 1 },
  { id: 'ow_map_abyss', sceneId: 'Overworld', pos: { x: -16, y: 138 }, kind: 'MapFragment', itemId: 'Abyss', amount: 1 },

  // 13 Overworld HpShards (3 Green + 2 Beach + 2 Forest + 2 Desert + 1 Swamp + 1 SunkenCity + 1 Junkyard + 1 Abyss)
  { id: 'ow_hp_1', sceneId: 'Overworld', pos: { x: -16, y: -12 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_2', sceneId: 'Overworld', pos: { x: 38, y: -12 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_3', sceneId: 'Overworld', pos: { x: -10, y: 46 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_beach_1', sceneId: 'Overworld', pos: { x: 100, y: -186 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_beach_2', sceneId: 'Overworld', pos: { x: 214, y: -168 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_forest_1', sceneId: 'Overworld', pos: { x: -140, y: 32 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_forest_2', sceneId: 'Overworld', pos: { x: -232, y: 48 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_desert_1', sceneId: 'Overworld', pos: { x: 162, y: 66 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_desert_2', sceneId: 'Overworld', pos: { x: 220, y: -56 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_swamp_1', sceneId: 'Overworld', pos: { x: -252, y: -198 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_sunken_1', sceneId: 'Overworld', pos: { x: -254, y: 240 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_junkyard_1', sceneId: 'Overworld', pos: { x: -34, y: -168 }, kind: 'HpShard', amount: 1 },
  { id: 'ow_hp_abyss_1', sceneId: 'Overworld', pos: { x: 64, y: 124 }, kind: 'HpShard', amount: 1 },

  // 3 Overworld EnergyCores (Green, SunkenCity, Desert)
  { id: 'ow_energy_1', sceneId: 'Overworld', pos: { x: 10, y: 46 }, kind: 'EnergyCore', amount: 1 },
  { id: 'ow_energy_sunken', sceneId: 'Overworld', pos: { x: -116, y: 242 }, kind: 'EnergyCore', amount: 1 },
  { id: 'ow_energy_desert', sceneId: 'Overworld', pos: { x: 218, y: 74 }, kind: 'EnergyCore', amount: 1 },

  // 10 Overworld Golden Scarabs (3 Wave 1 + 7 Regional)
  { id: 'ow_scarab_1', sceneId: 'Overworld', pos: { x: -30, y: 15 }, kind: 'Scarab', amount: 1 },
  { id: 'ow_scarab_2', sceneId: 'Overworld', pos: { x: 48, y: -12 }, kind: 'Scarab', amount: 1 },
  { id: 'ow_scarab_3', sceneId: 'Overworld', pos: { x: -56, y: 20 }, kind: 'Scarab', amount: 1 },
  { id: 'ow_scarab_beach', sceneId: 'Overworld', pos: { x: 184, y: -234 }, kind: 'Scarab', amount: 1 },
  { id: 'ow_scarab_forest', sceneId: 'Overworld', pos: { x: -252, y: -28 }, kind: 'Scarab', amount: 1 },
  { id: 'ow_scarab_desert', sceneId: 'Overworld', pos: { x: 238, y: 66 }, kind: 'Scarab', amount: 1 },
  { id: 'ow_scarab_swamp', sceneId: 'Overworld', pos: { x: -268, y: -88 }, kind: 'Scarab', amount: 1 },
  { id: 'ow_scarab_sunken', sceneId: 'Overworld', pos: { x: -230, y: 204 }, kind: 'Scarab', amount: 1 },
  { id: 'ow_scarab_junkyard', sceneId: 'Overworld', pos: { x: -72, y: -224 }, kind: 'Scarab', amount: 1 },
  { id: 'ow_scarab_abyss', sceneId: 'Overworld', pos: { x: 74, y: 158 }, kind: 'Scarab', amount: 1 },

  // Lore Tablet II (Wave 1 preserved!)
  { id: 'ow_lore_2', sceneId: 'Overworld', pos: { x: 34, y: 20 }, kind: 'LoreTablet', itemId: 'LorePickup2', amount: 1 },

  // Generous SuperCrystal Caches across all 8 Regions (Total = 260 SC)
  // Green (Wave 1 preserved: 24 SC)
  { id: 'ow_sc_1', sceneId: 'Overworld', pos: { x: -16, y: 10 }, kind: 'SuperCrystal', amount: 4 },
  { id: 'ow_sc_2', sceneId: 'Overworld', pos: { x: 18, y: -10 }, kind: 'SuperCrystal', amount: 4 },
  { id: 'ow_sc_3', sceneId: 'Overworld', pos: { x: -8, y: 34 }, kind: 'SuperCrystal', amount: 5 },
  { id: 'ow_sc_4', sceneId: 'Overworld', pos: { x: 38, y: 6 }, kind: 'SuperCrystal', amount: 5 },
  { id: 'ow_sc_5', sceneId: 'Overworld', pos: { x: -42, y: -6 }, kind: 'SuperCrystal', amount: 6 },
  // Forest (34 SC)
  { id: 'ow_sc_forest_1', sceneId: 'Overworld', pos: { x: -116, y: 48 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'ow_sc_forest_2', sceneId: 'Overworld', pos: { x: -214, y: 44 }, kind: 'SuperCrystal', amount: 12 },
  { id: 'ow_sc_forest_3', sceneId: 'Overworld', pos: { x: -206, y: -28 }, kind: 'SuperCrystal', amount: 12 },
  // Beach (36 SC)
  { id: 'ow_sc_beach_1', sceneId: 'Overworld', pos: { x: 82, y: -56 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'ow_sc_beach_2', sceneId: 'Overworld', pos: { x: 168, y: -132 }, kind: 'SuperCrystal', amount: 12 },
  { id: 'ow_sc_beach_3', sceneId: 'Overworld', pos: { x: 204, y: -182 }, kind: 'SuperCrystal', amount: 14 },
  // Desert (38 SC)
  { id: 'ow_sc_desert_1', sceneId: 'Overworld', pos: { x: 160, y: 5 }, kind: 'SuperCrystal', amount: 12 },
  { id: 'ow_sc_desert_2', sceneId: 'Overworld', pos: { x: 214, y: 68 }, kind: 'SuperCrystal', amount: 14 },
  { id: 'ow_sc_desert_3', sceneId: 'Overworld', pos: { x: 174, y: -54 }, kind: 'SuperCrystal', amount: 12 },
  // Swamp (32 SC)
  { id: 'ow_sc_swamp_1', sceneId: 'Overworld', pos: { x: -212, y: -102 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'ow_sc_swamp_2', sceneId: 'Overworld', pos: { x: -164, y: -188 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'ow_sc_swamp_3', sceneId: 'Overworld', pos: { x: -242, y: -204 }, kind: 'SuperCrystal', amount: 12 },
  // SunkenCity (34 SC)
  { id: 'ow_sc_sunken_1', sceneId: 'Overworld', pos: { x: -204, y: 128 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'ow_sc_sunken_2', sceneId: 'Overworld', pos: { x: -148, y: 176 }, kind: 'SuperCrystal', amount: 12 },
  { id: 'ow_sc_sunken_3', sceneId: 'Overworld', pos: { x: -248, y: 226 }, kind: 'SuperCrystal', amount: 12 },
  // Junkyard & Sewer (30 SC)
  { id: 'ow_sc_junk_1', sceneId: 'Overworld', pos: { x: -24, y: -86 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'ow_sc_junk_2', sceneId: 'Overworld', pos: { x: -48, y: -178 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'ow_sc_junk_3', sceneId: 'Overworld', pos: { x: 16, y: -222 }, kind: 'SuperCrystal', amount: 10 },
  // Abyss, Cemetery, DeadVillage & Primordial Ridge (32 SC)
  { id: 'ow_sc_abyss_1', sceneId: 'Overworld', pos: { x: -44, y: 118 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'ow_sc_abyss_2', sceneId: 'Overworld', pos: { x: 56, y: 154 }, kind: 'SuperCrystal', amount: 10 },
  { id: 'ow_sc_abyss_3', sceneId: 'Overworld', pos: { x: 184, y: 196 }, kind: 'SuperCrystal', amount: 12 },
];

// ============================================================================
// ENEMIES (All 20 Active Families represented + 22 Size-3 Heavyweights on Overworld!)
// ============================================================================

const OVERWORLD_ENEMIES: readonly EncounterSpawnDef[] = [
  // ---- Green Meadows (Wave 1 preserved!) ----
  { id: 'ow_n_shooter_1', family: 'Shooter', tier: 1, size: 'Small', level: 1, pos: { x: -6, y: 29 }, patrolRadius: 4 },
  { id: 'ow_n_doubler_1', family: 'Doubler', tier: 1, size: 'Small', level: 2, pos: { x: 6, y: 29 }, patrolRadius: 4 },
  { id: 'ow_n_stroller_1', family: 'Stroller', tier: 1, size: 'Medium', level: 2, pos: { x: 0, y: 36 }, patrolRadius: 5 },
  { id: 'ow_n_fighter_1', family: 'Fighter', tier: 2, size: 'Small', level: 2, pos: { x: 8, y: 38 }, patrolRadius: 5 },
  { id: 'ow_e_creeper_1', family: 'Creeper', tier: 1, size: 'Small', level: 1, pos: { x: 35, y: 2 }, patrolRadius: 4 },
  { id: 'ow_e_piercer_1', family: 'Piercer', tier: 2, size: 'Small', level: 2, pos: { x: 44, y: -4 }, patrolRadius: 4 },
  { id: 'ow_e_squider_1', family: 'Squider', tier: 2, size: 'Medium', level: 2, pos: { x: 46, y: 8 }, patrolRadius: 4 },
  { id: 'ow_e_crosser_1', family: 'Crosser', tier: 2, size: 'Small', level: 2, pos: { x: 56, y: 6 }, patrolRadius: 4 },
  { id: 'ow_w_busher_1', family: 'Busher', tier: 1, size: 'Small', level: 2, pos: { x: -38, y: 4 }, patrolRadius: 3 },
  { id: 'ow_w_busher_2', family: 'Busher', tier: 1, size: 'Medium', level: 2, pos: { x: -46, y: 12 }, patrolRadius: 3 },
  { id: 'ow_w_shooter_1', family: 'Shooter', tier: 1, size: 'Small', level: 2, pos: { x: -54, y: 4 }, patrolRadius: 4 },
  { id: 'ow_w_doubler_1', family: 'Doubler', tier: 1, size: 'Medium', level: 2, pos: { x: -38, y: 18 }, patrolRadius: 4 },
  { id: 'ow_s_frogger_1', family: 'Frogger', tier: 2, size: 'Small', level: 2, pos: { x: -12, y: -28 }, patrolRadius: 4 },
  { id: 'ow_s_spitter_1', family: 'Spitter', tier: 1, size: 'Medium', level: 2, pos: { x: 18, y: -26 }, patrolRadius: 4 },

  // ---- Forest (Busher, Timber, Spitter, Jarrer, Dodger) ----
  { id: 'ow_for_busher_1', family: 'Busher', tier: 1, size: 'Medium', level: 2, pos: { x: -106, y: 10 }, patrolRadius: 4 },
  { id: 'ow_for_jarrer_1', family: 'Jarrer', tier: 1, size: 'Small', level: 2, pos: { x: -122, y: -8 }, patrolRadius: 3 },
  { id: 'ow_for_spitter_1', family: 'Spitter', tier: 2, size: 'Medium', level: 3, pos: { x: -156, y: 4 }, patrolRadius: 4 },
  { id: 'ow_for_dodger_1', family: 'Dodger', tier: 2, size: 'Small', level: 3, pos: { x: -178, y: 38 }, patrolRadius: 5 },
  { id: 'ow_for_timber_big_1', family: 'Timber', tier: 2, size: 'Big', level: 3, pos: { x: -168, y: 52 }, patrolRadius: 3 },
  { id: 'ow_for_timber_big_2', family: 'Timber', tier: 2, size: 'Big', level: 4, pos: { x: -214, y: 18 }, patrolRadius: 3 },
  { id: 'ow_for_busher_big_1', family: 'Busher', tier: 2, size: 'Big', level: 3, pos: { x: -196, y: -14 }, patrolRadius: 3 },
  { id: 'ow_for_doubler_1', family: 'Doubler', tier: 2, size: 'Medium', level: 3, pos: { x: -222, y: 66 }, patrolRadius: 4 },

  // ---- Beach (Frogger, Fisher, Spitter, Squider, Bouncer) ----
  { id: 'ow_bch_frogger_1', family: 'Frogger', tier: 2, size: 'Small', level: 3, pos: { x: 112, y: -112 }, patrolRadius: 5 },
  { id: 'ow_bch_fisher_1', family: 'Fisher', tier: 2, size: 'Medium', level: 3, pos: { x: 136, y: -132 }, patrolRadius: 4 },
  { id: 'ow_bch_spitter_1', family: 'Spitter', tier: 2, size: 'Medium', level: 3, pos: { x: 162, y: -152 }, patrolRadius: 4 },
  { id: 'ow_bch_bouncer_1', family: 'Bouncer', tier: 2, size: 'Medium', level: 4, pos: { x: 190, y: -136 }, patrolRadius: 5 },
  { id: 'ow_bch_squider_big_1', family: 'Squider', tier: 2, size: 'Big', level: 4, pos: { x: 118, y: -168 }, patrolRadius: 4 },
  { id: 'ow_bch_fisher_big_1', family: 'Fisher', tier: 2, size: 'Big', level: 4, pos: { x: 194, y: -168 }, patrolRadius: 4 },
  { id: 'ow_bch_piercer_1', family: 'Piercer', tier: 2, size: 'Medium', level: 4, pos: { x: 82, y: -116 }, patrolRadius: 4 },

  // ---- Desert (Slider, Dodger, Piercer, Fighter, Bouncer, Sneaker) ----
  { id: 'ow_des_slider_1', family: 'Slider', tier: 2, size: 'Medium', level: 4, pos: { x: 132, y: 42 }, patrolRadius: 5 },
  { id: 'ow_des_dodger_1', family: 'Dodger', tier: 2, size: 'Medium', level: 4, pos: { x: 168, y: 34 }, patrolRadius: 5 },
  { id: 'ow_des_piercer_1', family: 'Piercer', tier: 2, size: 'Medium', level: 4, pos: { x: 188, y: 12 }, patrolRadius: 4 },
  { id: 'ow_des_fighter_1', family: 'Fighter', tier: 2, size: 'Medium', level: 4, pos: { x: 182, y: -28 }, patrolRadius: 5 },
  { id: 'ow_des_bouncer_big_1', family: 'Bouncer', tier: 3, size: 'Big', level: 5, pos: { x: 198, y: 32 }, patrolRadius: 4 },
  { id: 'ow_des_slider_big_1', family: 'Slider', tier: 3, size: 'Big', level: 5, pos: { x: 158, y: -42 }, patrolRadius: 4 },
  { id: 'ow_des_sneaker_1', family: 'Sneaker', tier: 3, size: 'Small', level: 5, pos: { x: 208, y: 74 }, patrolRadius: 5 },

  // ---- Swamp (Frogger, Blober, Spitter, Busher, Jarrer, Fisher) ----
  { id: 'ow_swp_frogger_1', family: 'Frogger', tier: 2, size: 'Medium', level: 4, pos: { x: -144, y: -88 }, patrolRadius: 5 },
  { id: 'ow_swp_blober_1', family: 'Blober', tier: 2, size: 'Medium', level: 4, pos: { x: -188, y: -128 }, patrolRadius: 4 },
  { id: 'ow_swp_spitter_1', family: 'Spitter', tier: 2, size: 'Medium', level: 4, pos: { x: -228, y: -136 }, patrolRadius: 4 },
  { id: 'ow_swp_jarrer_1', family: 'Jarrer', tier: 2, size: 'Medium', level: 4, pos: { x: -158, y: -196 }, patrolRadius: 4 },
  { id: 'ow_swp_blober_big_1', family: 'Blober', tier: 3, size: 'Big', level: 5, pos: { x: -222, y: -192 }, patrolRadius: 4 },
  { id: 'ow_swp_frogger_big_1', family: 'Frogger', tier: 3, size: 'Big', level: 5, pos: { x: -182, y: -214 }, patrolRadius: 4 },
  { id: 'ow_swp_fisher_1', family: 'Fisher', tier: 2, size: 'Medium', level: 4, pos: { x: -124, y: -126 }, patrolRadius: 4 },

  // ---- SunkenCity (Fisher, Squider, Crosser, Slider, Sneaker, Bouncer) ----
  { id: 'ow_snk_fisher_1', family: 'Fisher', tier: 2, size: 'Medium', level: 5, pos: { x: -146, y: 148 }, patrolRadius: 5 },
  { id: 'ow_snk_squider_1', family: 'Squider', tier: 3, size: 'Medium', level: 5, pos: { x: -212, y: 152 }, patrolRadius: 4 },
  { id: 'ow_snk_crosser_big_1', family: 'Crosser', tier: 3, size: 'Big', level: 5, pos: { x: -168, y: 204 }, patrolRadius: 4 },
  { id: 'ow_snk_squider_big_1', family: 'Squider', tier: 3, size: 'Big', level: 5, pos: { x: -242, y: 234 }, patrolRadius: 4 },
  { id: 'ow_snk_slider_big_1', family: 'Slider', tier: 3, size: 'Big', level: 6, pos: { x: -152, y: 218 }, patrolRadius: 4 },
  { id: 'ow_snk_sneaker_1', family: 'Sneaker', tier: 3, size: 'Medium', level: 5, pos: { x: -182, y: 232 }, patrolRadius: 5 },

  // ---- Junkyard & Sewer (Junker, Timber, Bouncer, Stroller, Slider, Blober) ----
  { id: 'ow_jnk_junker_1', family: 'Junker', tier: 2, size: 'Medium', level: 4, pos: { x: -44, y: -74 }, patrolRadius: 4 },
  { id: 'ow_jnk_junker_big_1', family: 'Junker', tier: 3, size: 'Big', level: 5, pos: { x: -12, y: -112 }, patrolRadius: 4 },
  { id: 'ow_jnk_timber_big_1', family: 'Timber', tier: 3, size: 'Big', level: 5, pos: { x: -54, y: -142 }, patrolRadius: 3 },
  { id: 'ow_jnk_junker_big_2', family: 'Junker', tier: 3, size: 'Big', level: 5, pos: { x: 8, y: -148 }, patrolRadius: 4 },
  { id: 'ow_jnk_stroller_1', family: 'Stroller', tier: 2, size: 'Medium', level: 4, pos: { x: -26, y: -176 }, patrolRadius: 4 },
  { id: 'ow_jnk_blober_big_1', family: 'Blober', tier: 3, size: 'Big', level: 5, pos: { x: -16, y: -222 }, patrolRadius: 4 },
  { id: 'ow_jnk_timber_big_2', family: 'Timber', tier: 3, size: 'Big', level: 6, pos: { x: -58, y: -224 }, patrolRadius: 3 },

  // ---- Abyss, Cemetery, DeadVillage & Primordial Ridge (T3 Elites + Big Heavies) ----
  { id: 'ow_aby_sneaker_1', family: 'Sneaker', tier: 3, size: 'Medium', level: 6, pos: { x: -44, y: 132 }, patrolRadius: 5 },
  { id: 'ow_aby_crosser_big_1', family: 'Crosser', tier: 3, size: 'Big', level: 6, pos: { x: -14, y: 118 }, patrolRadius: 4 },
  { id: 'ow_aby_slider_big_1', family: 'Slider', tier: 3, size: 'Big', level: 6, pos: { x: 16, y: 146 }, patrolRadius: 4 },
  { id: 'ow_aby_piercer_1', family: 'Piercer', tier: 3, size: 'Medium', level: 6, pos: { x: 58, y: 136 }, patrolRadius: 5 },
  { id: 'ow_aby_junker_big_1', family: 'Junker', tier: 3, size: 'Big', level: 6, pos: { x: 24, y: 176 }, patrolRadius: 4 },
  { id: 'ow_aby_dodger_1', family: 'Dodger', tier: 3, size: 'Medium', level: 6, pos: { x: 108, y: 158 }, patrolRadius: 5 },
  { id: 'ow_aby_crosser_big_2', family: 'Crosser', tier: 3, size: 'Big', level: 7, pos: { x: 154, y: 186 }, patrolRadius: 4 },
  { id: 'ow_aby_fighter_big_1', family: 'Fighter', tier: 3, size: 'Big', level: 7, pos: { x: 128, y: 204 }, patrolRadius: 5 },
];

// ============================================================================
// NPCS (14 of the 20 NPC_IDS live on Overworld: 6 Town Core + 8 Crystalized Rescues!)
// Remaining 6 NPCs: MercantJar, MercantBush, MercantFrogger (Cave), _Ermit (CaveExtra),
//                   PrimordialScarab (Tower), UnchosenPurpleSnow (Snow) -> Total = 20!
// ============================================================================

const OVERWORLD_NPCS: readonly NpcPlacementDef[] = [
  // ---- 6 Emerald Town Core NPCs (Wave 1 Coordinates Preserved 1:1!) ----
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
      'As more friends return to Town, our song grows richer. Pause a moment and listen to our serenade!',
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
      'Bring me all 5 ancient Lore Tablets scattered across the realm so we can decipher the starship chronicle!',
      'Crystal Keep lies north across the bridge, Temple of Protection east, and eight vibrant regions await beyond.',
    ],
  },

  // ---- 8 Crystalized Rescue NPCs across ALL Regions (Freeing all 8 triggers FreeAllNpc!) ----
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
  {
    id: 'Familly3',
    sceneId: 'Overworld',
    pos: { x: -118, y: -74 },
    startsCrystalized: true,
    rescueSceneId: 'Overworld',
    rescuePos: { x: -10, y: 0 },
    displayName: 'Nora the Villager',
    role: 'townsfolk',
    dialogLines: [
      'Pip and Milo must be so worried! Thank you for rescuing me from the marsh edge — our family is whole again!',
    ],
  },
  {
    id: 'Explorer',
    sceneId: 'Overworld',
    pos: { x: 132, y: 16 },
    startsCrystalized: true,
    rescueSceneId: 'Overworld',
    rescuePos: { x: 14, y: 1 },
    displayName: 'Compass Scout',
    role: 'explorer',
    dialogLines: [
      'Whew! That amber crystal trap was tough. I have charted the Oasis, Dune Citadel, and Cavern Arena for you!',
    ],
  },
  {
    id: 'Tiny',
    sceneId: 'Overworld',
    pos: { x: -132, y: 34 },
    startsCrystalized: true,
    rescueSceneId: 'Overworld',
    rescuePos: { x: -14, y: -4 },
    displayName: 'Tiny Sprout',
    role: 'townsfolk',
    dialogLines: [
      'Chirrup! Thank you, starship! Blast the dark crystal knot on the Great Tree nearby to wake its canopy!',
    ],
  },
  {
    id: 'UnchosenPurple',
    sceneId: 'Overworld',
    pos: { x: -48, y: 152 },
    startsCrystalized: true,
    rescueSceneId: 'Overworld',
    rescuePos: { x: 12, y: 10 },
    displayName: 'Violet Wanderer',
    role: 'special',
    dialogLines: [
      'Beyond the obsidian moat stands the Abyssal Sanctum... and to the west rises the Starlight Spire.',
    ],
  },
  {
    id: 'UnchosenBlue',
    sceneId: 'Overworld',
    pos: { x: -124, y: 142 },
    startsCrystalized: true,
    rescueSceneId: 'Overworld',
    rescuePos: { x: -14, y: 10 },
    displayName: 'Cerulean Wanderer',
    role: 'special',
    dialogLines: [
      'These sunken causeways reward Hydro Hover and bold springboard leaps. May starlight guide your wings!',
    ],
  },
  {
    id: 'Turtle',
    sceneId: 'Overworld',
    pos: { x: 134, y: -148 },
    startsCrystalized: true,
    rescueSceneId: 'Overworld',
    rescuePos: { x: 134, y: -148 },
    displayName: 'Elder Sea Turtle',
    role: 'special',
    dialogLines: [
      'Mmmmm... a warm starlight chime wakes me at last! The coastal caves and reefs are yours to explore, little vessel.',
    ],
  },
];

// ============================================================================
// EXPORT FULL INTERCONNECTED OVERWORLD SCENE
// ============================================================================

export const OVERWORLD_SCENE: WorldSceneDef = {
  id: 'Overworld',
  buildIndex: 2,
  displayName: 'Emerald Overworld',
  playable: true,
  defaultBiome: 'Overworld',
  defaultRegion: 'Green',
  cellSize: OVERWORLD_MACRO_TILE_SIZE,
  bounds: OVERWORLD_BOUNDS,
  defaultSpawn: { x: 0, y: -10 },
  biomeZones: OVERWORLD_BIOME_ZONES,
  obstacles: OVERWORLD_OBSTACLES,
  springboards: OVERWORLD_SPRINGBOARDS,
  portals: OVERWORLD_PORTALS,
  checkpoints: OVERWORLD_CHECKPOINTS,
  pickups: OVERWORLD_PICKUPS,
  enemies: OVERWORLD_ENEMIES,
  bossIds: ['Overworld_Miniboss_Busher', 'Overworld_Miniboss_Snaker', 'Overworld_Miniboss_Sheller'],
  npcs: OVERWORLD_NPCS,
};

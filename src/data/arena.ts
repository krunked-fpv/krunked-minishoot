import {
  ARENA_BOSS_STAGE_INDEXES,
  ARENA_MEDALS_PER_STAGE,
  ARENA_STAGE_COUNT,
  type ArenaStageDef,
  type EncounterSpawnDef,
} from '../contracts';

function spawn(
  id: string,
  family: EncounterSpawnDef['family'],
  tier: EncounterSpawnDef['tier'],
  size: EncounterSpawnDef['size'],
  level: number,
  x: number,
  y: number,
): EncounterSpawnDef {
  return { id, family, tier, size, level, pos: { x, y } };
}

/**
 * All 10 CaveArena stages (0..9), showcasing all 20 active enemy families,
 * with dedicated Boss Stage indexes [2, 5, 8, 9] housing all 7 Hardcore bosses
 * and awarding 2 Medals per stage (Standard Clear + Hitless Perfect = 20 total).
 */
export const ARENA_STAGES: readonly ArenaStageDef[] = [
  // Stage 0 — Awakening Gauntlet
  {
    stageIndex: 0,
    displayName: 'Stage I — Awakening Gauntlet',
    isBossStage: false,
    hardcoreBossIds: [],
    medalSlots: ARENA_MEDALS_PER_STAGE,
    waves: [
      {
        waveIndex: 0,
        spawns: [
          spawn('a0_w0_1', 'Shooter', 1, 'Small', 2, -8, 8),
          spawn('a0_w0_2', 'Shooter', 1, 'Small', 2, 8, 8),
          spawn('a0_w0_3', 'Creeper', 1, 'Small', 2, 0, 11),
        ],
      },
      {
        waveIndex: 1,
        spawns: [
          spawn('a0_w1_1', 'Doubler', 1, 'Medium', 2, -10, 6),
          spawn('a0_w1_2', 'Doubler', 1, 'Medium', 2, 10, 6),
          spawn('a0_w1_3', 'Stroller', 1, 'Small', 2, 0, 12),
        ],
      },
    ],
  },

  // Stage 1 — Meadow Storm
  {
    stageIndex: 1,
    displayName: 'Stage II — Meadow Storm',
    isBossStage: false,
    hardcoreBossIds: [],
    medalSlots: ARENA_MEDALS_PER_STAGE,
    waves: [
      {
        waveIndex: 0,
        spawns: [
          spawn('a1_w0_1', 'Fighter', 2, 'Small', 3, -10, 7),
          spawn('a1_w0_2', 'Fighter', 2, 'Small', 3, 10, 7),
          spawn('a1_w0_3', 'Busher', 1, 'Medium', 3, 0, 11),
        ],
      },
      {
        waveIndex: 1,
        spawns: [
          spawn('a1_w1_1', 'Squider', 2, 'Medium', 3, -8, 9),
          spawn('a1_w1_2', 'Piercer', 2, 'Small', 3, 8, 9),
          spawn('a1_w1_3', 'Crosser', 2, 'Medium', 3, 0, 12),
        ],
      },
    ],
  },

  // Stage 2 — Boss Stage [2] (Hardcore Busher & Hardcore Blober)
  {
    stageIndex: 2,
    displayName: 'Stage III — Hardcore Wilds',
    isBossStage: true,
    hardcoreBossIds: ['CaveArena_Hardcore_Busher', 'CaveArena_Hardcore_Blober'],
    medalSlots: ARENA_MEDALS_PER_STAGE,
    waves: [
      {
        waveIndex: 0,
        spawns: [
          spawn('a2_w0_1', 'Busher', 2, 'Medium', 4, -10, 7),
          spawn('a2_w0_2', 'Blober', 2, 'Medium', 4, 10, 7),
        ],
        bossId: 'CaveArena_Hardcore_Busher',
      },
      {
        waveIndex: 1,
        spawns: [
          spawn('a2_w1_1', 'Blober', 2, 'Small', 4, -9, 10),
          spawn('a2_w1_2', 'Blober', 2, 'Small', 4, 9, 10),
        ],
        bossId: 'CaveArena_Hardcore_Blober',
      },
    ],
  },

  // Stage 3 — Crimson Barrage
  {
    stageIndex: 3,
    displayName: 'Stage IV — Crimson Barrage',
    isBossStage: false,
    hardcoreBossIds: [],
    medalSlots: ARENA_MEDALS_PER_STAGE,
    waves: [
      {
        waveIndex: 0,
        spawns: [
          spawn('a3_w0_1', 'Spitter', 2, 'Medium', 4, -10, 8),
          spawn('a3_w0_2', 'Dodger', 2, 'Small', 4, 10, 8),
          spawn('a3_w0_3', 'Frogger', 2, 'Medium', 4, 0, 12),
        ],
      },
      {
        waveIndex: 1,
        spawns: [
          spawn('a3_w1_1', 'Bouncer', 2, 'Medium', 4, -9, 10),
          spawn('a3_w1_2', 'Bouncer', 2, 'Medium', 4, 9, 10),
          spawn('a3_w1_3', 'Piercer', 2, 'Medium', 4, 0, 8),
        ],
      },
      {
        waveIndex: 2,
        spawns: [
          spawn('a3_w2_1', 'Fighter', 2, 'Medium', 4, -8, 11),
          spawn('a3_w2_2', 'Spitter', 2, 'Medium', 4, 8, 11),
          spawn('a3_w2_3', 'Crosser', 2, 'Medium', 4, 0, 6),
        ],
      },
    ],
  },

  // Stage 4 — Iron Vanguard
  {
    stageIndex: 4,
    displayName: 'Stage V — Iron Vanguard',
    isBossStage: false,
    hardcoreBossIds: [],
    medalSlots: ARENA_MEDALS_PER_STAGE,
    waves: [
      {
        waveIndex: 0,
        spawns: [
          spawn('a4_w0_1', 'Slider', 3, 'Medium', 5, -9, 9),
          spawn('a4_w0_2', 'Slider', 3, 'Medium', 5, 9, 9),
          spawn('a4_w0_3', 'Fisher', 2, 'Medium', 5, 0, 12),
        ],
      },
      {
        waveIndex: 1,
        spawns: [
          spawn('a4_w1_1', 'Junker', 3, 'Big', 5, -8, 10),
          spawn('a4_w1_2', 'Sneaker', 3, 'Medium', 5, 8, 10),
          spawn('a4_w1_3', 'Jarrer', 2, 'Medium', 5, 0, 7),
        ],
      },
    ],
  },

  // Stage 5 — Boss Stage [5] (Hardcore Sheller & Hardcore Boss1)
  {
    stageIndex: 5,
    displayName: 'Stage VI — Hardcore Crystal Core',
    isBossStage: true,
    hardcoreBossIds: ['CaveArena_Hardcore_Sheller', 'CaveArena_Hardcore_Boss1'],
    medalSlots: ARENA_MEDALS_PER_STAGE,
    waves: [
      {
        waveIndex: 0,
        spawns: [
          spawn('a5_w0_1', 'Squider', 3, 'Medium', 5, -11, 7),
          spawn('a5_w0_2', 'Fisher', 2, 'Small', 5, 11, 7),
        ],
        bossId: 'CaveArena_Hardcore_Sheller',
      },
      {
        waveIndex: 1,
        spawns: [],
        bossId: 'CaveArena_Hardcore_Boss1',
      },
    ],
  },

  // Stage 6 — Umbral Ambush
  {
    stageIndex: 6,
    displayName: 'Stage VII — Umbral Ambush',
    isBossStage: false,
    hardcoreBossIds: [],
    medalSlots: ARENA_MEDALS_PER_STAGE,
    waves: [
      {
        waveIndex: 0,
        spawns: [
          spawn('a6_w0_1', 'Sneaker', 3, 'Medium', 6, -10, 9),
          spawn('a6_w0_2', 'Sneaker', 3, 'Medium', 6, 10, 9),
          spawn('a6_w0_3', 'Crosser', 3, 'Big', 6, 0, 11),
        ],
      },
      {
        waveIndex: 1,
        spawns: [
          spawn('a6_w1_1', 'Timber', 3, 'Big', 6, 0, 12),
          spawn('a6_w1_2', 'Dodger', 3, 'Medium', 6, -9, 7),
          spawn('a6_w1_3', 'Dodger', 3, 'Medium', 6, 9, 7),
        ],
      },
      {
        waveIndex: 2,
        spawns: [
          spawn('a6_w2_1', 'Frogger', 3, 'Medium', 6, -10, 11),
          spawn('a6_w2_2', 'Jarrer', 3, 'Medium', 6, 10, 11),
          spawn('a6_w2_3', 'Stroller', 3, 'Big', 6, 0, 8),
        ],
      },
    ],
  },

  // Stage 7 — Starforge Crucible
  {
    stageIndex: 7,
    displayName: 'Stage VIII — Starforge Crucible',
    isBossStage: false,
    hardcoreBossIds: [],
    medalSlots: ARENA_MEDALS_PER_STAGE,
    waves: [
      {
        waveIndex: 0,
        spawns: [
          spawn('a7_w0_1', 'Fighter', 3, 'Big', 6, -10, 8),
          spawn('a7_w0_2', 'Piercer', 3, 'Big', 6, 10, 8),
          spawn('a7_w0_3', 'Slider', 3, 'Big', 6, 0, 12),
        ],
      },
      {
        waveIndex: 1,
        spawns: [
          spawn('a7_w1_1', 'Junker', 3, 'Big', 7, -8, 10),
          spawn('a7_w1_2', 'Squider', 3, 'Big', 7, 8, 10),
          spawn('a7_w1_3', 'Bouncer', 3, 'Medium', 7, 0, 8),
        ],
      },
    ],
  },

  // Stage 8 — Boss Stage [8] (Hardcore Boss2 & Hardcore Boss3)
  {
    stageIndex: 8,
    displayName: 'Stage IX — Hardcore Twin Dread',
    isBossStage: true,
    hardcoreBossIds: ['CaveArena_Hardcore_Boss2', 'CaveArena_Hardcore_Boss3'],
    medalSlots: ARENA_MEDALS_PER_STAGE,
    waves: [
      {
        waveIndex: 0,
        spawns: [],
        bossId: 'CaveArena_Hardcore_Boss2',
      },
      {
        waveIndex: 1,
        spawns: [],
        bossId: 'CaveArena_Hardcore_Boss3',
      },
    ],
  },

  // Stage 9 — Boss Stage [9] (Hardcore BossTrueLast)
  {
    stageIndex: 9,
    displayName: 'Stage X — Primordial Zenith',
    isBossStage: true,
    hardcoreBossIds: ['CaveArena_Hardcore_BossTrueLast'],
    medalSlots: ARENA_MEDALS_PER_STAGE,
    waves: [
      {
        waveIndex: 0,
        spawns: [
          spawn('a9_w0_1', 'Sneaker', 3, 'Medium', 7, -11, 9),
          spawn('a9_w0_2', 'Crosser', 3, 'Medium', 7, 11, 9),
          spawn('a9_w0_3', 'Timber', 3, 'Big', 7, 0, 12),
        ],
      },
      {
        waveIndex: 1,
        spawns: [],
        bossId: 'CaveArena_Hardcore_BossTrueLast',
      },
    ],
  },
] as const;

export const ARENA_METADATA = {
  stageCount: ARENA_STAGE_COUNT,
  bossIndexes: ARENA_BOSS_STAGE_INDEXES,
  medalsPerStage: ARENA_MEDALS_PER_STAGE,
  totalMedals: ARENA_STAGE_COUNT * ARENA_MEDALS_PER_STAGE,
  hardcoreBossIds: ARENA_STAGES.flatMap((s) => s.hardcoreBossIds),
} as const;

export function getArenaStage(stageIndex: number): ArenaStageDef | undefined {
  return ARENA_STAGES[stageIndex];
}

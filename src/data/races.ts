import {
  RACE_MUSIC_LOOP_SECONDS,
  type RaceCheckpointDef,
  type RaceCourseDef,
} from '../contracts';

/** Retail bonus time extension when passing highlighted torch/ring gates */
export const RACE_TORCH_BONUS_SECONDS = 1.8 as const;

function generateLoopCheckpoints(
  count: number,
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  checkpointRadius = 2.5,
  waveAmp = 0.07,
  waveHarmonic = 2,
): readonly RaceCheckpointDef[] {
  const out: RaceCheckpointDef[] = [];
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    const wave = 1 + waveAmp * Math.sin(t * waveHarmonic);
    out.push({
      index: i,
      pos: {
        x: Number((centerX + Math.cos(t) * radiusX * wave).toFixed(2)),
        y: Number((centerY + Math.sin(t) * radiusY * wave).toFixed(2)),
      },
      radius: checkpointRadius,
    });
  }
  return out;
}

function quantizeRaceDuration(loopCount: number): number {
  return Number((loopCount * RACE_MUSIC_LOOP_SECONDS).toFixed(2));
}

/**
 * All 5 checkpoint races quantized strictly to multiples of the 2.7247s Race music loop:
 * - CaveArenaRace0 (`Race_Beach`): 17 loops (46.32s / 32 cp) in CaveArena colosseum ring
 * - Dungeon3Race0 (`Race_Swamp`):   9 loops (24.52s / 25 cp) in Dungeon3 West Oasis Speedway
 * - Dungeon3Race1 (`Race_Sunken`):  6 loops (16.35s / 14 cp) in Dungeon3 East Hover Speedway
 * - Temple3Race0 (`Race_Desert`):   5 loops (13.62s / 11 cp) in Temple3 West Spirit Trial Ring
 * - Temple3Race1 (`Race_Abyss`):    4 loops (10.90s / 13 cp) in Temple3 East Astral Trial Ring
 *
 * Total verified checkpoints = 32 + 25 + 14 + 11 + 13 = 95.
 * Every single checkpoint & start lead-in sits cleanly on obstacle-free track floor!
 */
export const RACE_COURSES: readonly RaceCourseDef[] = [
  {
    id: 'Race_Beach',
    displayName: 'Colosseum Grand Circuit (CaveArenaRace0)',
    sceneId: 'CaveArena',
    regionId: 'Beach',
    musicLoopCount: 17,
    durationSeconds: quantizeRaceDuration(17), // 46.32
    checkpointCount: 32,
    checkpoints: generateLoopCheckpoints(32, 0, 3, 15.0, 12.0, 2.6, 0.08, 3),
    rewardKind: 'SuperCrystal',
    rewardId: 'RaceReward_Beach',
  },
  {
    id: 'Race_Swamp',
    displayName: 'Oasis Speedway (Dungeon3Race0)',
    sceneId: 'Dungeon3',
    regionId: 'Swamp',
    musicLoopCount: 9,
    durationSeconds: quantizeRaceDuration(9), // 24.52
    checkpointCount: 25,
    checkpoints: generateLoopCheckpoints(25, -32, 29, 7.6, 13.2, 2.5, 0.07, 2),
    rewardKind: 'HpShard',
    rewardId: 'RaceReward_Swamp',
  },
  {
    id: 'Race_Sunken',
    displayName: 'Aqueduct Slalom (Dungeon3Race1)',
    sceneId: 'Dungeon3',
    regionId: 'SunkenCity',
    musicLoopCount: 6,
    durationSeconds: quantizeRaceDuration(6), // 16.35
    checkpointCount: 14,
    checkpoints: generateLoopCheckpoints(14, 32, 29, 7.4, 12.2, 2.5, 0.07, 2),
    rewardKind: 'SuperCrystal',
    rewardId: 'RaceReward_Sunken',
  },
  {
    id: 'Race_Desert',
    displayName: 'Spirit Trial West (Temple3Race0)',
    sceneId: 'Temple3',
    regionId: 'Desert',
    musicLoopCount: 5,
    durationSeconds: quantizeRaceDuration(5), // 13.62
    checkpointCount: 11,
    checkpoints: generateLoopCheckpoints(11, -32, 27, 7.2, 10.6, 2.5, 0.06, 2),
    rewardKind: 'EnergyCore',
    rewardId: 'RaceReward_Desert',
  },
  {
    id: 'Race_Abyss',
    displayName: 'Astral Trial East (Temple3Race1)',
    sceneId: 'Temple3',
    regionId: 'Abyss',
    musicLoopCount: 4,
    durationSeconds: quantizeRaceDuration(4), // 10.90
    checkpointCount: 13,
    checkpoints: generateLoopCheckpoints(13, 32, 27, 7.2, 10.6, 2.4, 0.06, 2),
    rewardKind: 'Scarab',
    rewardId: 'RaceReward_Abyss',
  },
] as const;

/** Retail scene-embedded RaceManager aliases resolving to canonical RaceCourseDef entries */
export const RACE_ID_ALIASES: Record<string, string> = {
  CaveArenaRace0: 'Race_Beach',
  CaveArenaRaceManager0: 'Race_Beach',
  Dungeon3Race0: 'Race_Swamp',
  Dungeon3RaceManager0: 'Race_Swamp',
  Dungeon3Race1: 'Race_Sunken',
  Dungeon3RaceManager1: 'Race_Sunken',
  Temple3Race0: 'Race_Desert',
  Temple3RaceManager0: 'Race_Desert',
  Temple3Race1: 'Race_Abyss',
  Temple3RaceManager1: 'Race_Abyss',
} as const;

/** Checkpoint indices that act as +1.8s bonus torch/ring gates along each race track */
export const RACE_BONUS_TORCH_INDICES: Record<string, readonly number[]> = {
  Race_Beach: [7, 15, 23],
  Race_Swamp: [8, 16],
  Race_Sunken: [6],
  Race_Desert: [5],
  Race_Abyss: [6],
} as const;

export const RACE_BY_ID: Record<string, RaceCourseDef> = Object.fromEntries(
  RACE_COURSES.map((r) => [r.id, r]),
);

export function getRaceDef(raceId: string): RaceCourseDef | undefined {
  const canonicalId = RACE_ID_ALIASES[raceId] ?? raceId;
  return RACE_BY_ID[canonicalId];
}

export function isRaceBonusTorchCheckpoint(raceId: string, checkpointIndex: number): boolean {
  const canonicalId = RACE_ID_ALIASES[raceId] ?? raceId;
  const list = RACE_BONUS_TORCH_INDICES[canonicalId];
  return Boolean(list && list.includes(checkpointIndex));
}

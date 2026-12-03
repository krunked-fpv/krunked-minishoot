import {
  RACE_MUSIC_LOOP_SECONDS,
  type RaceCheckpointDef,
  type RaceCourseDef,
} from '../contracts';

function generateLoopCheckpoints(
  count: number,
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  checkpointRadius = 2.4,
): readonly RaceCheckpointDef[] {
  const out: RaceCheckpointDef[] = [];
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    const wave = 1 + 0.14 * Math.sin(t * 3);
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
 * 17 loops (46.32s / 32), 9 loops (24.52s / 25), 6 loops (16.35s / 14),
 * 5 loops (13.62s / 11), 4 loops (10.90s / 13). Total verified checkpoints = 95.
 */
export const RACE_COURSES: readonly RaceCourseDef[] = [
  {
    id: 'Race_Beach',
    displayName: 'Sunshore Circuit',
    sceneId: 'CaveArena',
    regionId: 'Beach',
    musicLoopCount: 17,
    durationSeconds: quantizeRaceDuration(17), // 46.32
    checkpointCount: 32,
    checkpoints: generateLoopCheckpoints(32, 0, 0, 14, 10, 2.6),
    rewardKind: 'SuperCrystal',
    rewardId: 'RaceReward_Beach',
  },
  {
    id: 'Race_Swamp',
    displayName: 'Mire Dash',
    sceneId: 'Dungeon3',
    regionId: 'Swamp',
    musicLoopCount: 9,
    durationSeconds: quantizeRaceDuration(9), // 24.52
    checkpointCount: 25,
    checkpoints: generateLoopCheckpoints(25, 0, 14, 12, 9, 2.5),
    rewardKind: 'HpShard',
    rewardId: 'RaceReward_Swamp',
  },
  {
    id: 'Race_Sunken',
    displayName: 'Sunken Slalom',
    sceneId: 'Dungeon3',
    regionId: 'SunkenCity',
    musicLoopCount: 6,
    durationSeconds: quantizeRaceDuration(6), // 16.35
    checkpointCount: 14,
    checkpoints: generateLoopCheckpoints(14, 0, 14, 10, 8, 2.5),
    rewardKind: 'SuperCrystal',
    rewardId: 'RaceReward_Sunken',
  },
  {
    id: 'Race_Desert',
    displayName: 'Dune Sprint',
    sceneId: 'Temple3',
    regionId: 'Desert',
    musicLoopCount: 5,
    durationSeconds: quantizeRaceDuration(5), // 13.62
    checkpointCount: 11,
    checkpoints: generateLoopCheckpoints(11, 0, 14, 9.5, 7.5, 2.5),
    rewardKind: 'EnergyCore',
    rewardId: 'RaceReward_Desert',
  },
  {
    id: 'Race_Abyss',
    displayName: 'Abyssal Trial',
    sceneId: 'Temple3',
    regionId: 'Abyss',
    musicLoopCount: 4,
    durationSeconds: quantizeRaceDuration(4), // 10.90
    checkpointCount: 13,
    checkpoints: generateLoopCheckpoints(13, 0, 14, 10.5, 8.5, 2.4),
    rewardKind: 'Scarab',
    rewardId: 'RaceReward_Abyss',
  },
] as const;

export const RACE_BY_ID: Record<string, RaceCourseDef> = Object.fromEntries(
  RACE_COURSES.map((r) => [r.id, r]),
);

export function getRaceDef(raceId: string): RaceCourseDef | undefined {
  return RACE_BY_ID[raceId];
}

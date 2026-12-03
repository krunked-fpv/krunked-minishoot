import {
  ARENA_STAGE_COUNT,
  type SimEvent,
  type SimState,
} from '../contracts';
import { getArenaStage } from '../data/arena';
import { getBiomeProfile } from '../data/biomes';
import { UI_STRINGS } from '../data/localization';
import { spawnBossIntoState } from './bosses';
import { spawnEncounterWave } from './encounters';
import { clearPendingAllySpawns } from './powers';
import { checkAchievements, grantPickupReward } from './progression';

function spawnArenaWave(
  state: SimState,
  stageIndex: number,
  waveIndex: number,
  emit: (ev: SimEvent) => void,
): boolean {
  const stage = getArenaStage(stageIndex);
  const wave = stage?.waves[waveIndex];
  if (!stage || !wave) return false;

  if (wave.spawns.length > 0) {
    spawnEncounterWave(state, wave.spawns, emit);
  }
  if (wave.bossId) {
    spawnBossIntoState(state, wave.bossId, emit, { x: 0, y: 12 });
  }
  return true;
}

/**
 * Starts one of the 10 CaveArena stages (0..9), resetting hitless tracking and spawning Wave 0.
 */
export function startArenaStage(
  state: SimState,
  stageIndex: number,
  emit: (ev: SimEvent) => void = () => {},
): boolean {
  if (stageIndex < 0 || stageIndex >= ARENA_STAGE_COUNT) return false;
  const stage = getArenaStage(stageIndex);
  if (!stage) return false;

  // Mutually exclude any active Race & clear previous transient entities cleanly
  state.race.active = false;
  state.race.raceId = null;
  state.race.timeRemaining = 0;
  state.race.nextCheckpointIndex = 0;
  state.enemies = [];
  state.bullets = [];
  state.activeBoss = null;
  state.allies = [];
  state.activeBombs = [];
  clearPendingAllySpawns(state);

  state.arena.active = true;
  state.arena.stageIndex = stageIndex;
  state.arena.waveIndex = 0;
  state.arena.tookDamageThisStage = false;

  // Position player in south half of the CaveArena floor
  if (state.sceneId === 'CaveArena') {
    state.player.pos.x = 0;
    state.player.pos.y = -8;
    state.player.prevPos.x = 0;
    state.player.prevPos.y = -8;
    state.player.lastSafePos.x = 0;
    state.player.lastSafePos.y = -8;
    state.player.vel.x = 0;
    state.player.vel.y = 0;
  }

  state.activeMusicClip = 'Arena';
  emit({ type: 'arena_stage_started', stageIndex });
  emit({ type: 'music_change', clip: 'Arena', crossfadeSeconds: 0.4 });
  emit({ type: 'toast', text: stage.displayName, tone: 'boss' });

  spawnArenaWave(state, stageIndex, 0, emit);
  return true;
}

/**
 * Call whenever the player takes damage during an Arena run to invalidate the Hitless Medal.
 */
export function notifyArenaPlayerDamaged(state: SimState): void {
  if (state.arena.active) {
    state.arena.tookDamageThisStage = true;
  }
}

/**
 * Pure 50Hz CaveArena wave & stage progression runner (2 Medals per stage: Clear + Hitless).
 */
export function stepArena(
  state: SimState,
  _dt: number,
  emit: (ev: SimEvent) => void = () => {},
): void {
  if (!state.arena.active) return;

  const stage = getArenaStage(state.arena.stageIndex);
  if (!stage) {
    state.arena.active = false;
    return;
  }

  // Wait until all non-blocker enemies and active boss in current wave are defeated
  const liveHostiles = state.enemies.some((e) => !e.invincibleBlocker);
  if (liveHostiles || state.activeBoss !== null) {
    return;
  }

  // Clear stray hostile bullets cleanly between waves / on stage clear
  state.bullets = state.bullets.filter((b) => b.fromPlayer);

  // Advance to next wave if available
  const nextWaveIndex = state.arena.waveIndex + 1;
  if (nextWaveIndex < stage.waves.length) {
    state.arena.waveIndex = nextWaveIndex;
    emit({
      type: 'toast',
      text: `${stage.displayName} — Wave ${nextWaveIndex + 1}/${stage.waves.length}`,
      tone: 'info',
    });
    spawnArenaWave(state, stage.stageIndex, nextWaveIndex, emit);
    return;
  }

  // Stage complete! Award Standard Clear + Hitless Perfect Medals
  const idx = stage.stageIndex;
  const hitless = !state.arena.tookDamageThisStage;
  const firstClear = !state.arena.stageCleared[idx];
  state.arena.stageCleared[idx] = true;
  if (hitless) {
    state.arena.stageHitless[idx] = true;
  }
  state.arena.active = false;

  emit({ type: 'arena_stage_cleared', stageIndex: idx, hitless });
  emit({
    type: 'sfx',
    sfx: hitless ? 'ArenaPerfect' : 'ArenaComplete',
    pos: { ...state.player.pos },
  });
  emit({
    type: 'toast',
    text: hitless ? UI_STRINGS.arenaStageHitless : UI_STRINGS.arenaStageClear,
    tone: 'reward',
  });

  if (firstClear) {
    grantPickupReward(state, 'SuperCrystal', `arena_stage_${idx}`, 6 + idx, state.player.pos, emit);
  } else {
    checkAchievements(state, emit);
  }

  const biomeClip = getBiomeProfile(state.biome).musicClip;
  state.activeMusicClip = biomeClip;
  emit({ type: 'music_change', clip: biomeClip, crossfadeSeconds: 0.8 });
}

export function getArenaMedalSummary(state: SimState): {
  readonly stagesCleared: number;
  readonly stagesHitless: number;
  readonly totalMedalsEarned: number;
  readonly maxMedals: number;
} {
  const stagesCleared = state.arena.stageCleared.filter(Boolean).length;
  const stagesHitless = state.arena.stageHitless.filter(Boolean).length;
  return {
    stagesCleared,
    stagesHitless,
    totalMedalsEarned: stagesCleared + stagesHitless,
    maxMedals: ARENA_STAGE_COUNT * 2,
  };
}

import {
  RACE_MUSIC_LOOP_SECONDS,
  type RaceCourseDef,
  type SimEvent,
  type SimState,
} from '../contracts';
import { getBiomeProfile } from '../data/biomes';
import { UI_STRINGS } from '../data/localization';
import { getRaceDef } from '../data/races';
import { checkAchievements, grantPickupReward } from './progression';

/**
 * Starts one of the 5 quantized checkpoint races (duration = musicLoopCount * 2.7247s).
 */
export function startRace(
  state: SimState,
  raceId: string,
  emit: (ev: SimEvent) => void = () => {},
): boolean {
  const course = getRaceDef(raceId);
  if (!course) return false;

  state.race.active = true;
  state.race.raceId = course.id;
  state.race.durationSeconds = course.durationSeconds;
  state.race.timeRemaining = course.durationSeconds;
  state.race.nextCheckpointIndex = 0;
  state.race.totalCheckpoints = course.checkpointCount;

  // Position player cleanly at the first checkpoint lead-in if in matching scene
  const firstCp = course.checkpoints[0];
  if (firstCp && state.sceneId === course.sceneId) {
    state.player.pos.x = firstCp.pos.x;
    state.player.pos.y = firstCp.pos.y - 3.0;
    state.player.prevPos.x = state.player.pos.x;
    state.player.prevPos.y = state.player.pos.y;
    state.player.vel.x = 0;
    state.player.vel.y = 0;
  }

  state.activeMusicClip = 'Race';
  emit({ type: 'race_started', raceId: course.id, durationSeconds: course.durationSeconds });
  emit({ type: 'sfx', sfx: 'RaceTimerStart', pos: { ...state.player.pos } });
  emit({ type: 'music_change', clip: 'Race', crossfadeSeconds: 0.25 });
  emit({ type: 'toast', text: `${course.displayName}: ${UI_STRINGS.raceStart}`, tone: 'info' });
  return true;
}

export function abortRace(
  state: SimState,
  emit: (ev: SimEvent) => void = () => {},
): void {
  if (!state.race.active) return;
  const raceId = state.race.raceId ?? 'unknown';
  state.race.active = false;
  state.race.raceId = null;
  state.race.timeRemaining = 0;
  state.race.nextCheckpointIndex = 0;

  const biomeClip = getBiomeProfile(state.biome).musicClip;
  state.activeMusicClip = biomeClip;
  emit({ type: 'race_finished', raceId, won: false, timeRemaining: 0 });
  emit({ type: 'music_change', clip: biomeClip, crossfadeSeconds: 0.6 });
}

export function getActiveRaceCourse(state: SimState): RaceCourseDef | undefined {
  if (!state.race.active || !state.race.raceId) return undefined;
  return getRaceDef(state.race.raceId);
}

/**
 * Pure 50Hz checkpoint race step with quantized 2.7247s loop ticks and win/loss resolution.
 */
export function stepRace(
  state: SimState,
  dt: number,
  emit: (ev: SimEvent) => void = () => {},
): void {
  if (!state.race.active || !state.race.raceId) return;
  const course = getRaceDef(state.race.raceId);
  if (!course) {
    abortRace(state, emit);
    return;
  }

  const prevTime = state.race.timeRemaining;
  state.race.timeRemaining = Math.max(0, state.race.timeRemaining - dt);

  // Rhythmic tick on quantized music-loop boundaries
  const prevLoopBucket = Math.floor(prevTime / RACE_MUSIC_LOOP_SECONDS);
  const currLoopBucket = Math.floor(state.race.timeRemaining / RACE_MUSIC_LOOP_SECONDS);
  if (currLoopBucket < prevLoopBucket && state.race.timeRemaining > 0) {
    emit({ type: 'sfx', sfx: 'RaceTime', volume: 0.65 });
  }

  // Check active checkpoint proximity
  const targetCp = course.checkpoints[state.race.nextCheckpointIndex];
  if (targetCp) {
    const dist = Math.hypot(
      state.player.pos.x - targetCp.pos.x,
      state.player.pos.y - targetCp.pos.y,
    );
    if (dist <= targetCp.radius + 0.65) {
      const hitIndex = state.race.nextCheckpointIndex;
      state.race.nextCheckpointIndex += 1;
      emit({
        type: 'race_checkpoint',
        raceId: course.id,
        index: hitIndex + 1,
        total: course.checkpointCount,
      });
      emit({ type: 'sfx', sfx: 'PickupCollect', pos: { ...targetCp.pos }, pitch: 1 + hitIndex * 0.015 });

      if (state.race.nextCheckpointIndex >= course.checkpointCount) {
        // Race Victory!
        const remaining = Number(state.race.timeRemaining.toFixed(2));
        const firstWin = !state.race.completedRaces[course.id];
        state.race.completedRaces[course.id] = true;
        state.race.active = false;
        state.race.raceId = null;

        emit({ type: 'race_finished', raceId: course.id, won: true, timeRemaining: remaining });
        emit({ type: 'sfx', sfx: 'RaceTimeVictory', pos: { ...state.player.pos } });
        emit({ type: 'toast', text: `${course.displayName} — ${UI_STRINGS.raceWin}`, tone: 'reward' });

        if (firstWin) {
          grantPickupReward(
            state,
            course.rewardKind,
            course.rewardId,
            course.rewardKind === 'SuperCrystal' ? 8 : 1,
            state.player.pos,
            emit,
          );
        } else {
          checkAchievements(state, emit);
        }

        const biomeClip = getBiomeProfile(state.biome).musicClip;
        state.activeMusicClip = biomeClip;
        emit({ type: 'music_change', clip: biomeClip, crossfadeSeconds: 0.8 });
        return;
      }
    }
  }

  // Timeout defeat
  if (state.race.timeRemaining <= 0) {
    const failedId = course.id;
    state.race.active = false;
    state.race.raceId = null;

    emit({ type: 'race_finished', raceId: failedId, won: false, timeRemaining: 0 });
    emit({ type: 'sfx', sfx: 'RaceTimeDefeat', pos: { ...state.player.pos } });
    emit({ type: 'toast', text: UI_STRINGS.raceLose, tone: 'warning' });

    const biomeClip = getBiomeProfile(state.biome).musicClip;
    state.activeMusicClip = biomeClip;
    emit({ type: 'music_change', clip: biomeClip, crossfadeSeconds: 0.6 });
  }
}

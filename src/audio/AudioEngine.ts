import {
  LOCAL_PACK_MOUNT_PREFIX,
  type AssetManifest,
  type BossRuntimeState,
  type MusicClipId,
  type RaceRuntimeState,
  type SfxId,
  type SimEvent,
  type SimState,
  type Vec2,
} from '../contracts';
import {
  ProceduralMusic,
  computeTownStemStates,
  countActiveTownStems,
} from './ProceduralMusic';
import { getSharedNoiseBank, playProceduralSfx } from './ProceduralSfx';
import {
  BIOME_MUSIC_CLIP_MAP,
  MUSIC_MANIFEST,
  SFX_MANIFEST,
  createManifestAudioResolver,
  type CustomAudioResolver,
  type TownStemStates,
} from './soundManifest';

export interface PlaySfxOptions {
  readonly pos?: Vec2;
  readonly cameraX?: number;
  readonly pitch?: number;
  readonly volume?: number;
}

export interface AudioVolumes {
  readonly master: number;
  readonly music: number;
  readonly sfx: number;
}

export interface AudioEngineOptions {
  readonly masterVolume?: number;
  readonly musicVolume?: number;
  readonly sfxVolume?: number;
  readonly autoBindUnlockListeners?: boolean;
}

interface CustomMusicVoice {
  readonly clip: MusicClipId;
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
}

interface EngineLoopNodes {
  readonly boostGain: GainNode;
  readonly boostOscMain: OscillatorNode;
  readonly boostOscSub: OscillatorNode;
  readonly boostFilter: BiquadFilterNode;
  readonly boostNoise: AudioBufferSourceNode;
  readonly boostNoiseFilter: BiquadFilterNode;
  readonly hoverGain: GainNode;
  readonly hoverOscMain: OscillatorNode;
  readonly hoverOscHarm: OscillatorNode;
  readonly hoverLfo: OscillatorNode;
  readonly hoverLfoGain: GainNode;
  readonly hoverNoise: AudioBufferSourceNode;
  readonly hoverNoiseFilter: BiquadFilterNode;
}

type AudioContextCtor = new () => AudioContext;

const MAX_GLOBAL_SFX_POLYPHONY = 32;
const STEREO_PAN_DIVISOR = 14;
const STEREO_PAN_MAX = 0.85;
const NORMAL_LOWPASS_HZ = 20000;
const SLOWMO_LOWPASS_HZ = 650;
const HITSTOP_LOWPASS_HZ = 1150;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function clampPan(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-STEREO_PAN_MAX, Math.min(STEREO_PAN_MAX, v));
}

/**
 * Computes stereo pan in [-0.85, 0.85] from world X relative to camera X.
 */
export function computeStereoPan(posX: number, cameraX: number): number {
  return clampPan((posX - cameraX) / STEREO_PAN_DIVISOR);
}

/**
 * Maps rescued NPC count (0..20) and optional Bard rescue state to Town dynamic layer count (1..6).
 * Thresholds: TownA (always), TownB (>=2), TownC (>=5), TownD (>=9), TownE (>=14), TownSing (Bard).
 */
export function computeTownLayersFromFreedNpcs(
  freedNpcCount: number,
  bardFreed?: boolean,
): number {
  const safe = Number.isFinite(freedNpcCount) ? Math.max(0, Math.floor(freedNpcCount)) : 0;
  const resolvedBard = bardFreed !== undefined ? Boolean(bardFreed) : safe >= 20;
  return countActiveTownStems(computeTownStemStates(safe, resolvedBard));
}

export type MusicSyncState = Pick<
  SimState,
  'mode' | 'biome' | 'activeBoss' | 'race' | 'arena' | 'freedNpcs'
> &
  Partial<Pick<SimState, 'defeatedBosses' | 'achievements' | 'activeMusicClip'>>;

/**
 * Computes normalized Race progress ratio in [0, 1] from checkpoint progress and elapsed clock.
 */
export function computeRaceProgressRatio(
  race: Pick<
    RaceRuntimeState,
    'active' | 'timeRemaining' | 'durationSeconds' | 'nextCheckpointIndex' | 'totalCheckpoints'
  >,
): number {
  if (!race.active) return 0;
  const cpRatio =
    race.totalCheckpoints > 0 ? clamp01(race.nextCheckpointIndex / race.totalCheckpoints) : 0;
  const timeRatio =
    race.durationSeconds > 0
      ? clamp01((race.durationSeconds - Math.max(0, race.timeRemaining)) / race.durationSeconds)
      : 0;
  return clamp01(Math.max(cpRatio, timeRatio));
}

/**
 * Selects the canonical boss MusicClipId from active boss identity & form:
 * - Snow Peak True Last Boss -> `BossTrueLast`
 * - Dungeon 5 Boss4 Form 1 / Form 2 -> `BossFinalA` / `BossFinalB`
 * - Dungeon 5 Darker sentinels -> `BossDarker`
 * - Temple Scarab guardians -> `BossTemple`
 * - Overworld / Cave / Hardcore minibosses -> `BossMini`
 * - Main Dungeon bosses -> `Boss`
 */
export function resolveBossMusicClip(
  boss: Pick<BossRuntimeState, 'bossId' | 'form' | 'fakeDeathTriggered'>,
): MusicClipId {
  const id = boss.bossId ?? '';
  if (/TrueLast/i.test(id)) return 'BossTrueLast';
  if (/Boss4|BossFinal|FinalBoss/i.test(id)) {
    return boss.form === 2 || boss.fakeDeathTriggered ? 'BossFinalB' : 'BossFinalA';
  }
  if (boss.form === 2) return 'BossFinalB';
  if (/Darker/i.test(id)) return 'BossDarker';
  if (/Temple|Scarab/i.test(id)) return 'BossTemple';
  if (/Miniboss|MiniBoss|Blober|Busher|Sheller|Snaker/i.test(id)) return 'BossMini';
  return 'Boss';
}

/**
 * Resolves the canonical MusicClipId directly from simulation state:
 * Title/Credits/Victory -> Active Boss -> Active Race -> Active Arena -> Shop -> Biome.
 */
export function resolveMusicClipFromState(state: MusicSyncState): MusicClipId {
  if (state.mode === 'Title') return 'TitleScreen';
  if (state.mode === 'Credits') return 'Credits';
  if (state.mode === 'Victory') {
    const trueEnding = Boolean(
      state.defeatedBosses?.Snow_BossTrueLast || state.achievements?.BeatBossTrueLast,
    );
    return trueEnding ? 'EndingTrue' : 'Ending';
  }

  if (state.activeBoss && !state.activeBoss.defeated) {
    return resolveBossMusicClip(state.activeBoss);
  }

  if (state.race?.active) {
    return 'Race';
  }

  if (state.arena?.active) {
    return 'Arena';
  }

  if (state.mode === 'Shop') {
    return 'Shop';
  }

  return BIOME_MUSIC_CLIP_MAP[state.biome] ?? state.activeMusicClip ?? 'Overworld';
}

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private slowMoFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;
  private worldSfxGain: GainNode | null = null;
  private uiSfxGain: GainNode | null = null;

  private readonly proceduralMusic = new ProceduralMusic();
  private customMusicVoice: CustomMusicVoice | null = null;
  private engineLoops: EngineLoopNodes | null = null;

  private customResolver: CustomAudioResolver | null = null;
  private readonly decodedCache = new Map<string, AudioBuffer | null>();
  private readonly pendingDecodes = new Map<string, Promise<AudioBuffer | null>>();

  private masterVolume: number;
  private musicVolume: number;
  private sfxVolume: number;

  private unlocked = false;
  private disposed = false;
  private activeMusicClip: MusicClipId | null = null;
  private activeMusicCrossfade = 1.0;
  private slowMotionActive = false;
  private slowMotionIntensity = 0;

  private gunAlternate = false;
  private xpComboCount = 0;
  private lastXpCollectMs = 0;

  private readonly lastPlayedMs = new Map<SfxId, number>();
  private readonly activeVoiceExpiries = new Map<SfxId, number[]>();
  private globalVoiceExpiries: number[] = [];

  private unlockListenersBound = false;
  private gamepadUnlockRafId: number | null = null;
  private readonly onGestureUnlock = (): void => {
    void this.unlock();
  };

  constructor(options?: AudioEngineOptions) {
    this.masterVolume = clamp01(options?.masterVolume ?? 0.8);
    this.musicVolume = clamp01(options?.musicVolume ?? 0.7);
    this.sfxVolume = clamp01(options?.sfxVolume ?? 0.85);

    if (options?.autoBindUnlockListeners !== false) {
      this.bindAutoplayUnlockListeners();
    }
  }

  // =========================================================================
  // Autoplay Unlock & Audio Graph Lifecycle
  // =========================================================================

  public isUnlocked(): boolean {
    return this.unlocked && this.ctx !== null && this.ctx.state === 'running';
  }

  public isHeadless(): boolean {
    return getAudioContextCtor() === null;
  }

  private bindAutoplayUnlockListeners(): void {
    if (this.unlockListenersBound || this.disposed) return;
    if (typeof window === 'undefined' || !getAudioContextCtor()) return;

    this.unlockListenersBound = true;
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    window.addEventListener('pointerdown', this.onGestureUnlock, opts);
    window.addEventListener('keydown', this.onGestureUnlock, opts);
    window.addEventListener('touchstart', this.onGestureUnlock, opts);
    window.addEventListener('gamepadconnected', this.onGestureUnlock, opts);

    this.startGamepadUnlockWatch();
  }

  private unbindAutoplayUnlockListeners(): void {
    if (!this.unlockListenersBound) return;
    this.unlockListenersBound = false;

    if (typeof window !== 'undefined') {
      const opts: AddEventListenerOptions = { capture: true };
      window.removeEventListener('pointerdown', this.onGestureUnlock, opts);
      window.removeEventListener('keydown', this.onGestureUnlock, opts);
      window.removeEventListener('touchstart', this.onGestureUnlock, opts);
      window.removeEventListener('gamepadconnected', this.onGestureUnlock, opts);
    }
    this.stopGamepadUnlockWatch();
  }

  private startGamepadUnlockWatch(): void {
    if (
      this.gamepadUnlockRafId !== null ||
      this.disposed ||
      typeof requestAnimationFrame !== 'function' ||
      typeof navigator === 'undefined' ||
      typeof navigator.getGamepads !== 'function'
    ) {
      return;
    }

    const tick = (): void => {
      this.gamepadUnlockRafId = null;
      if (this.disposed || this.isUnlocked()) return;
      if (this.hasActiveGamepadPress()) {
        void this.unlock();
        return;
      }
      this.gamepadUnlockRafId = requestAnimationFrame(tick);
    };
    this.gamepadUnlockRafId = requestAnimationFrame(tick);
  }

  private stopGamepadUnlockWatch(): void {
    if (this.gamepadUnlockRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.gamepadUnlockRafId);
    }
    this.gamepadUnlockRafId = null;
  }

  private hasActiveGamepadPress(): boolean {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return false;
    }
    try {
      const pads = navigator.getGamepads();
      if (!pads) return false;
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (!pad || !pad.connected) continue;
        for (let b = 0; b < pad.buttons.length; b++) {
          const btn = pad.buttons[b];
          if (btn && (btn.pressed || btn.value > 0.35)) {
            return true;
          }
        }
      }
    } catch {
      return false;
    }
    return false;
  }

  /**
   * Creates/resumes the Web Audio graph safely.
   * Never throws or rejects in headless Node environments or locked browsers.
   */
  public async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    if (!this.ensureGraph()) return false;
    const ctx = this.ctx;
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Still locked pending user gesture; keep listeners attached
        return false;
      }
    }

    const running = ctx.state === 'running';
    if (running) {
      this.unlocked = true;
      this.unbindAutoplayUnlockListeners();
      this.ensureEngineLoops();
      this.syncActiveMusicAfterUnlock();
    }
    return running;
  }

  private ensureGraph(): boolean {
    if (this.ctx) return true;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return false;

    try {
      const ctx = new Ctor();
      const masterGain = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();
      const slowMoFilter = ctx.createBiquadFilter();
      const musicGain = ctx.createGain();
      const worldSfxGain = ctx.createGain();
      const uiSfxGain = ctx.createGain();

      // Soft dynamics compression for clean bullet-hell headroom (zero clipping)
      compressor.threshold.setValueAtTime(-14, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      // Dynamic slow-motion / hitstop lowpass filter
      slowMoFilter.type = 'lowpass';
      slowMoFilter.frequency.setValueAtTime(this.computeSlowMoCutoff(), ctx.currentTime);
      slowMoFilter.Q.setValueAtTime(0.7 + this.slowMotionIntensity * 1.1, ctx.currentTime);

      masterGain.gain.setValueAtTime(this.masterVolume, ctx.currentTime);
      musicGain.gain.setValueAtTime(this.musicVolume, ctx.currentTime);
      worldSfxGain.gain.setValueAtTime(this.sfxVolume, ctx.currentTime);
      uiSfxGain.gain.setValueAtTime(this.sfxVolume, ctx.currentTime);

      // Signal Routing:
      // musicGain + worldSfxGain -> slowMoFilter -> compressor -> masterGain -> destination
      // uiSfxGain                -----------------> compressor -> masterGain -> destination
      musicGain.connect(slowMoFilter);
      worldSfxGain.connect(slowMoFilter);
      slowMoFilter.connect(compressor);
      uiSfxGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.compressor = compressor;
      this.slowMoFilter = slowMoFilter;
      this.musicGain = musicGain;
      this.worldSfxGain = worldSfxGain;
      this.uiSfxGain = uiSfxGain;

      this.proceduralMusic.attachContext(ctx, musicGain);
      return true;
    } catch {
      return false;
    }
  }

  private syncActiveMusicAfterUnlock(): void {
    if (!this.activeMusicClip || !this.ctx || !this.musicGain) return;
    if (this.customMusicVoice?.clip === this.activeMusicClip) return;
    const clip = this.activeMusicClip;
    const fade = this.activeMusicCrossfade;
    if (this.proceduralMusic.getCurrentClip() === clip && !this.customResolver) {
      this.proceduralMusic.attachContext(this.ctx, this.musicGain);
      return;
    }
    this.activeMusicClip = null;
    this.playMusic(clip, fade);
  }

  // =========================================================================
  // Volume, Slow-Mo, Layers & Custom Pack Resolver
  // =========================================================================

  public setVolumes(master: number, music: number, sfx: number): void {
    this.masterVolume = clamp01(master);
    this.musicVolume = clamp01(music);
    this.sfxVolume = clamp01(sfx);

    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      this.masterGain?.gain.setTargetAtTime(this.masterVolume, now, 0.025);
      this.musicGain?.gain.setTargetAtTime(this.musicVolume, now, 0.025);
      this.worldSfxGain?.gain.setTargetAtTime(this.sfxVolume, now, 0.025);
      this.uiSfxGain?.gain.setTargetAtTime(this.sfxVolume, now, 0.025);
    } catch {
      // ignore on closed context
    }
  }

  public getVolumes(): AudioVolumes {
    return {
      master: this.masterVolume,
      music: this.musicVolume,
      sfx: this.sfxVolume,
    };
  }

  public setCustomAudioResolver(fn: CustomAudioResolver | null): void {
    this.customResolver = fn;
    // If custom resolver was cleared while a custom music buffer is active, fall back cleanly to procedural
    if (!fn && this.customMusicVoice && this.activeMusicClip) {
      this.stopCustomMusicVoice(0.35);
      this.proceduralMusic.play(this.activeMusicClip, 0.35);
    }
  }

  /** Convenience helper wiring an extracted AssetManifest (decoded entries only; FSB5 stays procedural). */
  public loadCustomPackFromManifest(
    manifest: Pick<AssetManifest, 'audio'> | null | undefined,
    mountPrefix: string = LOCAL_PACK_MOUNT_PREFIX,
  ): void {
    if (!manifest) {
      this.setCustomAudioResolver(null);
      return;
    }
    this.setCustomAudioResolver(createManifestAudioResolver(manifest, mountPrefix));
  }

  /**
   * Wave 2 6-stem Town progression: smoothly crossfades individual stems (0.6s ramp)
   * without resetting loop phase (`TownA..TownE` by rescued count + `TownSing` for Bard).
   */
  public setTownProgression(freedNpcCount: number, bardFreed: boolean): void {
    this.proceduralMusic.setTownProgression(freedNpcCount, bardFreed);
  }

  public getTownStemStates(): TownStemStates {
    return this.proceduralMusic.getTownStemStates();
  }

  /** Backward-compatible 1..6 Town layer setter. */
  public setTownLayerCount(count: number): void {
    this.proceduralMusic.setTownLayerCount(count);
  }

  public getTownLayerCount(): number {
    return this.proceduralMusic.getTownLayerCount();
  }

  /**
   * Wave 2 5-tier Race music escalation from progress ratio `0..1`:
   * `[0..0.2) -> 1`, `[0.2..0.4) -> 2`, `[0.4..0.6) -> 3`, `[0.6..0.8) -> 4`, `>=0.8 -> 5`.
   */
  public setRaceProgress(progressRatio: number): void {
    this.proceduralMusic.setRaceProgress(progressRatio);
  }

  public getRaceProgress(): number {
    return this.proceduralMusic.getRaceProgress();
  }

  public setRaceIntensity(intensity: number): void {
    this.proceduralMusic.setRaceIntensity(intensity);
  }

  public getRaceIntensity(): number {
    return this.proceduralMusic.getRaceIntensity();
  }

  /**
   * Synchronizes adaptive music selection, 6-layer Town progression, and 5-tier Race
   * intensity directly from the live `SimState`.
   */
  public syncMusicFromState(
    state: MusicSyncState,
    crossfadeSeconds?: number,
  ): MusicClipId {
    if (this.disposed) return this.activeMusicClip ?? 'TitleScreen';

    // 1. Always keep 6-stem Town symphony synced to freed NPCs + Bard
    let freedNpcCount = 0;
    if (state.freedNpcs) {
      for (const freed of Object.values(state.freedNpcs)) {
        if (freed) freedNpcCount++;
      }
    }
    const bardFreed = Boolean(state.freedNpcs?.Bard);
    this.setTownProgression(freedNpcCount, bardFreed);

    // 2. Always keep 5-tier Race escalation synced to live race progress
    if (state.race?.active) {
      this.setRaceProgress(computeRaceProgressRatio(state.race));
    }

    // 3. Resolve & play target clip (with punchy fast transition on BossFinalA -> BossFinalB)
    const targetClip = resolveMusicClipFromState(state);
    const defaultFade =
      this.activeMusicClip === 'BossFinalA' && targetClip === 'BossFinalB'
        ? 0.35
        : MUSIC_MANIFEST[targetClip].crossfadeSeconds;
    const fadeSec = crossfadeSeconds ?? defaultFade;

    if (targetClip !== this.activeMusicClip) {
      this.playMusic(targetClip, fadeSec);
    }

    return targetClip;
  }

  public setSlowMotion(active: boolean, intensity = 1): void {
    this.slowMotionActive = active;
    this.slowMotionIntensity = active ? clamp01(intensity) : 0;
    this.proceduralMusic.setSlowMotionFactor(this.slowMotionIntensity);

    if (!this.ctx || !this.slowMoFilter) return;
    const now = this.ctx.currentTime;
    const cutoff = this.computeSlowMoCutoff();
    const q = 0.7 + this.slowMotionIntensity * 1.1;
    try {
      this.slowMoFilter.frequency.cancelScheduledValues(now);
      this.slowMoFilter.frequency.setTargetAtTime(cutoff, now, active ? 0.075 : 0.11);
      this.slowMoFilter.Q.setTargetAtTime(q, now, 0.08);
    } catch {
      // ignore
    }
  }

  public triggerHitstopDuck(durationSeconds: number): void {
    if (!this.ctx || !this.slowMoFilter || this.slowMotionActive) return;
    const dur = Math.max(0.04, Math.min(1.0, durationSeconds));
    const now = this.ctx.currentTime;
    try {
      this.slowMoFilter.frequency.cancelScheduledValues(now);
      this.slowMoFilter.frequency.setTargetAtTime(HITSTOP_LOWPASS_HZ, now, 0.02);
      this.slowMoFilter.frequency.setTargetAtTime(this.computeSlowMoCutoff(), now + dur, 0.065);
    } catch {
      // ignore
    }
  }

  private computeSlowMoCutoff(): number {
    if (!this.slowMotionActive || this.slowMotionIntensity <= 0) {
      return NORMAL_LOWPASS_HZ;
    }
    return (
      NORMAL_LOWPASS_HZ *
      Math.pow(SLOWMO_LOWPASS_HZ / NORMAL_LOWPASS_HZ, this.slowMotionIntensity)
    );
  }

  // =========================================================================
  // Continuous Pitch-Modulated Engine Hum Loops (Boost & Hover)
  // =========================================================================

  private ensureEngineLoops(): void {
    if (this.engineLoops || !this.ctx || !this.worldSfxGain || this.disposed) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const noiseBank = getSharedNoiseBank(ctx);

    // --- Boost Engine Loop ---
    const boostGain = ctx.createGain();
    boostGain.gain.setValueAtTime(0.0001, now);

    const boostOscMain = ctx.createOscillator();
    boostOscMain.type = 'sawtooth';
    boostOscMain.frequency.setValueAtTime(125, now);

    const boostOscSub = ctx.createOscillator();
    boostOscSub.type = 'triangle';
    boostOscSub.frequency.setValueAtTime(62.5, now);

    const boostFilter = ctx.createBiquadFilter();
    boostFilter.type = 'lowpass';
    boostFilter.frequency.setValueAtTime(420, now);
    boostFilter.Q.setValueAtTime(2.0, now);

    const boostOscMix = ctx.createGain();
    boostOscMix.gain.setValueAtTime(0.42, now);

    const boostNoise = ctx.createBufferSource();
    boostNoise.buffer = noiseBank.pink;
    boostNoise.loop = true;

    const boostNoiseFilter = ctx.createBiquadFilter();
    boostNoiseFilter.type = 'bandpass';
    boostNoiseFilter.frequency.setValueAtTime(680, now);
    boostNoiseFilter.Q.setValueAtTime(1.4, now);

    const boostNoiseMix = ctx.createGain();
    boostNoiseMix.gain.setValueAtTime(0.55, now);

    boostOscMain.connect(boostFilter);
    boostOscSub.connect(boostFilter);
    boostFilter.connect(boostOscMix);
    boostOscMix.connect(boostGain);

    boostNoise.connect(boostNoiseFilter);
    boostNoiseFilter.connect(boostNoiseMix);
    boostNoiseMix.connect(boostGain);
    boostGain.connect(this.worldSfxGain);

    boostOscMain.start(now);
    boostOscSub.start(now);
    boostNoise.start(now);

    // --- Hover / Water Surf Loop ---
    const hoverGain = ctx.createGain();
    hoverGain.gain.setValueAtTime(0.0001, now);

    const hoverOscMain = ctx.createOscillator();
    hoverOscMain.type = 'sine';
    hoverOscMain.frequency.setValueAtTime(185, now);

    const hoverOscHarm = ctx.createOscillator();
    hoverOscHarm.type = 'triangle';
    hoverOscHarm.frequency.setValueAtTime(370, now);

    const hoverHarmMix = ctx.createGain();
    hoverHarmMix.gain.setValueAtTime(0.24, now);

    const hoverLfo = ctx.createOscillator();
    hoverLfo.type = 'sine';
    hoverLfo.frequency.setValueAtTime(7.5, now);

    const hoverLfoGain = ctx.createGain();
    hoverLfoGain.gain.setValueAtTime(9.0, now);
    hoverLfo.connect(hoverLfoGain);
    hoverLfoGain.connect(hoverOscMain.frequency);

    const hoverNoise = ctx.createBufferSource();
    hoverNoise.buffer = noiseBank.pink;
    hoverNoise.loop = true;

    const hoverNoiseFilter = ctx.createBiquadFilter();
    hoverNoiseFilter.type = 'bandpass';
    hoverNoiseFilter.frequency.setValueAtTime(620, now);
    hoverNoiseFilter.Q.setValueAtTime(2.6, now);

    const hoverNoiseMix = ctx.createGain();
    hoverNoiseMix.gain.setValueAtTime(0.38, now);

    hoverOscMain.connect(hoverGain);
    hoverOscHarm.connect(hoverHarmMix);
    hoverHarmMix.connect(hoverGain);
    hoverNoise.connect(hoverNoiseFilter);
    hoverNoiseFilter.connect(hoverNoiseMix);
    hoverNoiseMix.connect(hoverGain);
    hoverGain.connect(this.worldSfxGain);

    hoverOscMain.start(now);
    hoverOscHarm.start(now);
    hoverLfo.start(now);
    hoverNoise.start(now);

    this.engineLoops = {
      boostGain,
      boostOscMain,
      boostOscSub,
      boostFilter,
      boostNoise,
      boostNoiseFilter,
      hoverGain,
      hoverOscMain,
      hoverOscHarm,
      hoverLfo,
      hoverLfoGain,
      hoverNoise,
      hoverNoiseFilter,
    };
  }

  /**
   * Smoothly updates pitch, filter brightness, and gain of continuous Boost and Hover loops.
   */
  public updateEngineLoops(
    isBoosting: boolean,
    isHovering: boolean,
    speedRatio: number,
  ): void {
    if (this.disposed) return;
    if (!this.ctx || !this.isUnlocked()) return;
    if (!this.engineLoops && (isBoosting || isHovering)) {
      this.ensureEngineLoops();
    }
    const loops = this.engineLoops;
    if (!loops) return;

    const now = this.ctx.currentTime;
    const speed = Number.isFinite(speedRatio) ? Math.max(0, Math.min(1.5, speedRatio)) : 0;

    try {
      const boostTargetGain = isBoosting ? SFX_MANIFEST.BoostLoop.volume * (0.45 + 0.35 * speed) : 0.0001;
      const boostBaseFreq = 115 + speed * 85;
      loops.boostGain.gain.setTargetAtTime(boostTargetGain, now, isBoosting ? 0.045 : 0.06);
      loops.boostOscMain.frequency.setTargetAtTime(boostBaseFreq, now, 0.05);
      loops.boostOscSub.frequency.setTargetAtTime(boostBaseFreq * 0.5, now, 0.05);
      loops.boostFilter.frequency.setTargetAtTime(420 + speed * 1150, now, 0.05);
      loops.boostNoiseFilter.frequency.setTargetAtTime(580 + speed * 1000, now, 0.05);

      const hoverTargetGain = isHovering ? SFX_MANIFEST.HoverLoop.volume * (0.42 + 0.32 * speed) : 0.0001;
      const hoverBaseFreq = 175 + speed * 78;
      loops.hoverGain.gain.setTargetAtTime(hoverTargetGain, now, isHovering ? 0.055 : 0.07);
      loops.hoverOscMain.frequency.setTargetAtTime(hoverBaseFreq, now, 0.06);
      loops.hoverOscHarm.frequency.setTargetAtTime(hoverBaseFreq * 2, now, 0.06);
      loops.hoverNoiseFilter.frequency.setTargetAtTime(520 + speed * 650, now, 0.06);
    } catch {
      // ignore on closed context
    }
  }

  private disposeEngineLoops(): void {
    const loops = this.engineLoops;
    if (!loops) return;
    this.engineLoops = null;

    const stopSafely = (node: AudioScheduledSourceNode): void => {
      try {
        node.stop();
      } catch {
        // already stopped
      }
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    };

    stopSafely(loops.boostOscMain);
    stopSafely(loops.boostOscSub);
    stopSafely(loops.boostNoise);
    stopSafely(loops.hoverOscMain);
    stopSafely(loops.hoverOscHarm);
    stopSafely(loops.hoverLfo);
    stopSafely(loops.hoverNoise);

    try {
      loops.boostGain.disconnect();
      loops.hoverGain.disconnect();
    } catch {
      // ignore
    }
  }

  // =========================================================================
  // SFX Playback (Cooldowns, Polyphony, Stereo Pan, Custom Pack + Procedural)
  // =========================================================================

  public playSfx(id: SfxId, options?: PlaySfxOptions): boolean {
    if (this.disposed) return false;
    const entry = SFX_MANIFEST[id];
    if (!entry) return false;

    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.worldSfxGain || !this.uiSfxGain) {
      return false;
    }

    const nowSec = ctx.currentTime;
    const nowMs = nowSec * 1000;

    // 1. Micro-cooldown check
    const lastMs = this.lastPlayedMs.get(id);
    if (lastMs !== undefined && nowMs - lastMs < entry.cooldownMs) {
      return false;
    }

    // 2. Prune expired voices & enforce per-SFX and global polyphony caps
    this.globalVoiceExpiries = this.globalVoiceExpiries.filter((t) => t > nowSec);
    if (this.globalVoiceExpiries.length >= MAX_GLOBAL_SFX_POLYPHONY) {
      return false;
    }

    const idExpiries = (this.activeVoiceExpiries.get(id) ?? []).filter((t) => t > nowSec);
    if (idExpiries.length >= entry.maxPolyphony) {
      this.activeVoiceExpiries.set(id, idExpiries);
      return false;
    }

    // 3. Compute pitch jitter & gain
    const jitter =
      entry.pitchMin === entry.pitchMax
        ? entry.pitchMin
        : entry.pitchMin + Math.random() * (entry.pitchMax - entry.pitchMin);
    const pitch = Math.max(0.25, Math.min(4.0, jitter * (options?.pitch ?? 1.0)));
    const volume = Math.max(0.001, Math.min(1.5, entry.volume * (options?.volume ?? 1.0)));

    // 4. Route through StereoPannerNode for spatial world SFX
    const baseBus = entry.category === 'ui' ? this.uiSfxGain : this.worldSfxGain;
    let voiceDest: AudioNode = baseBus;
    let panner: StereoPannerNode | null = null;
    if (
      entry.spatial &&
      options?.pos &&
      options.cameraX !== undefined &&
      typeof ctx.createStereoPanner === 'function'
    ) {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(computeStereoPan(options.pos.x, options.cameraX), nowSec);
      panner.connect(baseBus);
      voiceDest = panner;
    }

    // 5. Optional Custom Pack decoded AudioBuffer playback with immediate procedural fallback
    let durationSec = 0.25;
    const customUrl = this.customResolver?.(id, 'sfx', entry.retailAliases) ?? null;
    const cachedBuffer = customUrl ? this.decodedCache.get(customUrl) : undefined;

    if (customUrl && cachedBuffer) {
      durationSec = this.playDecodedSfxBuffer(ctx, voiceDest, cachedBuffer, pitch, volume, panner);
    } else {
      if (customUrl && cachedBuffer === undefined) {
        void this.preloadCustomBuffer(customUrl);
      }
      durationSec = playProceduralSfx(ctx, voiceDest, id, {
        pitch,
        volume,
        when: nowSec,
      });
      if (panner) {
        // Schedule clean panner disconnect once synth completes via silent keepalive timerless cleanup
        const disconnectAt = nowSec + durationSec + 0.08;
        this.schedulePannerCleanup(ctx, panner, baseBus, disconnectAt);
      }
    }

    const expiry = nowSec + Math.max(0.03, durationSec);
    idExpiries.push(expiry);
    this.activeVoiceExpiries.set(id, idExpiries);
    this.globalVoiceExpiries.push(expiry);
    this.lastPlayedMs.set(id, nowMs);
    return true;
  }

  private playDecodedSfxBuffer(
    ctx: AudioContext,
    dest: AudioNode,
    buffer: AudioBuffer,
    pitch: number,
    volume: number,
    panner: StereoPannerNode | null,
  ): number {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(pitch, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);

    src.connect(gain);
    gain.connect(dest);
    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
        panner?.disconnect();
      } catch {
        // ignore
      }
    };
    src.start(ctx.currentTime);
    return buffer.duration / Math.max(0.25, pitch);
  }

  /**
   * Disconnects transient per-voice StereoPannerNode cleanly using an AudioBufferSource
   * callback or silent oscillator stop so zero JS setTimeout handles are created.
   */
  private schedulePannerCleanup(
    ctx: AudioContext,
    panner: StereoPannerNode,
    sink: AudioNode,
    endTime: number,
  ): void {
    try {
      const marker = ctx.createBufferSource();
      marker.buffer = getSharedNoiseBank(ctx).white;
      const silent = ctx.createGain();
      silent.gain.setValueAtTime(0, ctx.currentTime);
      marker.connect(silent);
      silent.connect(sink);
      marker.onended = () => {
        try {
          marker.disconnect();
          silent.disconnect();
          panner.disconnect();
        } catch {
          // ignore
        }
      };
      marker.start(endTime);
      marker.stop(endTime + 0.005);
    } catch {
      // ignore on mocked or closing contexts
    }
  }

  // =========================================================================
  // Music Playback (Procedural + Optional Custom Decoded Track Crossfade)
  // =========================================================================

  public getActiveMusicClip(): MusicClipId | null {
    return this.activeMusicClip;
  }

  public playMusic(clip: MusicClipId, crossfadeSeconds?: number): void {
    if (this.disposed) return;
    const entry = MUSIC_MANIFEST[clip];
    if (!entry) return;

    const fadeSec = Math.max(0.05, crossfadeSeconds ?? entry.crossfadeSeconds);
    if (this.activeMusicClip === clip) {
      if (this.customMusicVoice?.clip === clip) return;
      if (this.proceduralMusic.getCurrentClip() === clip && this.isUnlocked()) return;
    }

    this.activeMusicClip = clip;
    this.activeMusicCrossfade = fadeSec;

    // Remember desired clip while headless or awaiting autoplay unlock
    if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') {
      this.proceduralMusic.play(clip, fadeSec);
      return;
    }

    const customUrl = this.customResolver?.(clip, 'music', entry.retailAliases) ?? null;
    if (customUrl) {
      const cached = this.decodedCache.get(customUrl);
      if (cached) {
        this.proceduralMusic.stop(fadeSec);
        this.startCustomMusicVoice(clip, cached, entry.volume, fadeSec);
        return;
      }
      if (cached === undefined) {
        // Start procedural immediately so there's zero silence while decoding custom audio
        this.stopCustomMusicVoice(fadeSec);
        this.proceduralMusic.play(clip, fadeSec);
        void this.preloadCustomBuffer(customUrl).then((buffer) => {
          if (buffer && !this.disposed && this.activeMusicClip === clip) {
            this.proceduralMusic.stop(0.6);
            this.startCustomMusicVoice(clip, buffer, entry.volume, 0.6);
          }
        });
        return;
      }
    }

    this.stopCustomMusicVoice(fadeSec);
    this.proceduralMusic.play(clip, fadeSec);
  }

  public stopMusic(fadeOutSeconds = 0.6): void {
    this.activeMusicClip = null;
    this.stopCustomMusicVoice(fadeOutSeconds);
    this.proceduralMusic.stop(fadeOutSeconds);
  }

  private startCustomMusicVoice(
    clip: MusicClipId,
    buffer: AudioBuffer,
    volume: number,
    fadeSec: number,
  ): void {
    if (!this.ctx || !this.musicGain) return;
    this.stopCustomMusicVoice(fadeSec);

    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, volume), now + fadeSec);

    source.connect(gain);
    gain.connect(this.musicGain);
    source.start(now);

    this.customMusicVoice = { clip, source, gain };
  }

  private stopCustomMusicVoice(fadeSec: number): void {
    const voice = this.customMusicVoice;
    if (!voice) return;
    this.customMusicVoice = null;

    if (!this.ctx) {
      try {
        voice.source.stop();
        voice.source.disconnect();
        voice.gain.disconnect();
      } catch {
        // ignore
      }
      return;
    }

    const now = this.ctx.currentTime;
    const dur = Math.max(0.03, fadeSec);
    try {
      const cur = Math.max(0.0001, voice.gain.gain.value);
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(cur, now);
      voice.gain.gain.linearRampToValueAtTime(0.0001, now + dur);
      voice.source.onended = () => {
        try {
          voice.source.disconnect();
          voice.gain.disconnect();
        } catch {
          // ignore
        }
      };
      voice.source.stop(now + dur + 0.04);
    } catch {
      try {
        voice.source.disconnect();
        voice.gain.disconnect();
      } catch {
        // ignore
      }
    }
  }

  private async preloadCustomBuffer(url: string): Promise<AudioBuffer | null> {
    if (this.decodedCache.has(url)) {
      return this.decodedCache.get(url) ?? null;
    }
    const inFlight = this.pendingDecodes.get(url);
    if (inFlight) return inFlight;

    if (!this.ctx || typeof fetch !== 'function') {
      return null;
    }

    const ctx = this.ctx;
    const task = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          this.decodedCache.set(url, null);
          return null;
        }
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.decodedCache.set(url, decoded);
        return decoded;
      } catch {
        this.decodedCache.set(url, null);
        return null;
      } finally {
        this.pendingDecodes.delete(url);
      }
    })();

    this.pendingDecodes.set(url, task);
    return task;
  }

  // =========================================================================
  // SimEvent Convenience Dispatchers
  // =========================================================================

  /**
   * Primary simulation event dispatcher: translates immutable SimEvent[] emitted
   * during each 50 Hz step into spatial SFX, music crossfades, slow-mo filters,
   * Town NPC layers, and Race intensity escalations.
   */
  public handleSimEvents(
    events: readonly SimEvent[],
    cameraPos: Vec2,
    freedNpcCount?: number,
    bardFreed?: boolean,
  ): void {
    if (this.disposed) return;

    if (freedNpcCount !== undefined) {
      const resolvedBard =
        bardFreed !== undefined ? bardFreed : this.proceduralMusic.getTownStemStates().TownSing;
      this.setTownProgression(freedNpcCount, resolvedBard);
    }

    if (events.length === 0) return;

    // Collect explicit SFX and music changes emitted in this tick so semantic handlers do not double-trigger
    const explicitSfxInBatch = new Set<SfxId>();
    let hasExplicitMusicChange = false;
    for (const ev of events) {
      if (ev.type === 'sfx') {
        explicitSfxInBatch.add(ev.sfx);
      } else if (ev.type === 'music_change') {
        hasExplicitMusicChange = true;
      }
    }

    const playSemantic = (id: SfxId, opts?: PlaySfxOptions): void => {
      if (explicitSfxInBatch.has(id)) return;
      this.playSfx(id, opts);
    };

    const cameraX = cameraPos.x;

    for (const ev of events) {
      switch (ev.type) {
        case 'sfx': {
          this.playSfx(ev.sfx, {
            pos: ev.pos,
            cameraX,
            pitch: ev.pitch,
            volume: ev.volume,
          });
          if (ev.sfx === 'SlowMotionIn') {
            this.setSlowMotion(true, 1.0);
          } else if (ev.sfx === 'SlowMotionOut') {
            this.setSlowMotion(false, 0);
          }
          break;
        }

        case 'music_change': {
          this.playMusic(ev.clip, ev.crossfadeSeconds);
          break;
        }

        case 'hitstop': {
          this.triggerHitstopDuck(ev.duration);
          break;
        }

        case 'player_fired': {
          if (ev.emission === 'PlayerEmission') {
            const id: SfxId = this.gunAlternate ? 'PlayerGunB' : 'PlayerGunA';
            this.gunAlternate = !this.gunAlternate;
            if (!explicitSfxInBatch.has('PlayerGunA') && !explicitSfxInBatch.has('PlayerGunB')) {
              this.playSfx(id, { pos: ev.pos, cameraX });
            }
          } else if (ev.emission === 'PlayerEmissionSuper') {
            playSemantic('PlayerGunSupershot', { pos: ev.pos, cameraX });
          } else if (ev.emission === 'PlayerPrimordial') {
            playSemantic('PlayerGunPrimordial', { pos: ev.pos, cameraX });
          } else if (ev.emission === 'PlayerBomb') {
            playSemantic('PlayerBomb', { pos: ev.pos, cameraX });
          } else if (ev.emission === 'PlayerBurst') {
            playSemantic('PlayerGunSupershot', { pos: ev.pos, cameraX, pitch: 0.86, volume: 0.9 });
          } else if (ev.emission === 'PlayerAlly') {
            playSemantic('PlayerGunB', { pos: ev.pos, cameraX, pitch: 1.24, volume: 0.48 });
          }
          break;
        }

        case 'player_dashed': {
          if (ev.spiritDash) {
            playSemantic('PlayerDashSpirit', { pos: ev.pos, cameraX });
          } else {
            playSemantic('PlayerDashRoll', { pos: ev.pos, cameraX });
            playSemantic('PlayerDashSwoosh', { pos: ev.pos, cameraX, volume: 0.65 });
          }
          break;
        }

        case 'player_damaged': {
          playSemantic(ev.lethal ? 'PlayerDie' : 'PlayerGetHit');
          break;
        }

        case 'module_proc': {
          playSemantic(ev.module === 'Rage' ? 'Rage' : 'ModuleProc', {
            pos: ev.pos,
            cameraX,
          });
          break;
        }

        case 'enemy_hit': {
          if (ev.crit) {
            playSemantic('ImpactCritic', { pos: ev.pos, cameraX });
          } else {
            playSemantic('ImpactDamageEnemy', { pos: ev.pos, cameraX });
          }
          if (ev.stunned) {
            playSemantic('Stun', { pos: ev.pos, cameraX });
          }
          break;
        }

        case 'enemy_killed': {
          const sizePitch = ev.size === 'Small' ? 1.14 : ev.size === 'Big' ? 0.82 : 1.0;
          playSemantic('ExplosionEnemy', {
            pos: ev.pos,
            cameraX,
            pitch: sizePitch,
          });
          break;
        }

        case 'boss_started': {
          playSemantic('BossAppear');
          break;
        }

        case 'boss_phase_changed': {
          playSemantic(ev.fakeDeath ? 'BossTransformB' : 'ExplosionCrystal');
          if (ev.fakeDeath && !hasExplicitMusicChange && this.activeMusicClip === 'BossFinalA') {
            this.playMusic('BossFinalB', 0.35);
          }
          break;
        }

        case 'boss_defeated': {
          playSemantic('ExplosionBoss', { pos: ev.pos, cameraX });
          break;
        }

        case 'pickup_collected': {
          if (ev.kind === 'XpCrystal') {
            const nowMs = (this.ctx?.currentTime ?? 0) * 1000;
            if (nowMs - this.lastXpCollectMs < 420) {
              this.xpComboCount = Math.min(10, this.xpComboCount + 1);
            } else {
              this.xpComboCount = 0;
            }
            this.lastXpCollectMs = nowMs;
            const streakPitch = 1.0 + this.xpComboCount * 0.045;
            playSemantic('DropXpCollect', { pos: ev.pos, cameraX, pitch: streakPitch });
          } else if (ev.kind === 'SuperCrystal') {
            playSemantic('DropSuperCrystalCollect', { pos: ev.pos, cameraX });
          } else if (ev.kind === 'HpDrop') {
            playSemantic('DropHPCollect', { pos: ev.pos, cameraX });
          } else if (ev.kind === 'EnergyDrop') {
            playSemantic('DropEnergyCollect', { pos: ev.pos, cameraX });
          } else if (ev.kind === 'Scarab') {
            playSemantic('ScarabCaught', { pos: ev.pos, cameraX });
          } else if (
            ev.kind === 'Skill' ||
            ev.kind === 'Power' ||
            ev.kind === 'Module' ||
            ev.kind === 'BulletNumber' ||
            ev.kind === 'CrystalBoss' ||
            ev.kind === 'BossKey'
          ) {
            playSemantic('PickupMajor', { pos: ev.pos, cameraX });
          } else {
            playSemantic('PickupCollect', { pos: ev.pos, cameraX });
          }
          break;
        }

        case 'level_up': {
          playSemantic('LevelUp');
          break;
        }

        case 'npc_freed': {
          playSemantic('NpcFreeJingle', { pos: ev.pos, cameraX });
          break;
        }

        case 'shop_purchased': {
          playSemantic('PickupBuy');
          break;
        }

        case 'race_started': {
          this.setRaceProgress(0);
          playSemantic('RaceTimerStart');
          break;
        }

        case 'race_checkpoint': {
          const ratio = ev.total > 0 ? clamp01(ev.index / ev.total) : 0;
          this.setRaceProgress(ratio);
          playSemantic('RaceTime', { pitch: 0.96 + ratio * 0.34 });
          break;
        }

        case 'race_finished': {
          this.setRaceProgress(0);
          playSemantic(ev.won ? 'RaceTimeVictory' : 'RaceTimeDefeat');
          break;
        }

        case 'arena_stage_started': {
          playSemantic('BossDoorOpen', { volume: 0.72 });
          break;
        }

        case 'arena_stage_cleared': {
          playSemantic(ev.hitless ? 'ArenaPerfect' : 'ArenaComplete');
          break;
        }

        case 'achievement_unlocked': {
          playSemantic('Secret');
          break;
        }

        case 'dialog_opened': {
          playSemantic('NpcGreet');
          break;
        }

        case 'scene_transition':
        case 'rumble':
        case 'camera_shake':
        case 'camera_zoom_punch':
        case 'toast':
          break;
      }
    }
  }

  /**
   * Full-state convenience wrapper (mirrors ARCHITECTURE.md loop callsite):
   * syncs active music, engine loops, slow-mo state, 6-layer Town progression,
   * 5-tier Race escalation, and events.
   */
  public consumeEvents(
    events: readonly SimEvent[],
    state: Pick<
      SimState,
      'camera' | 'freedNpcs' | 'player' | 'activeMusicClip' | 'slowMoTimeScale'
    > &
      Partial<
        Pick<
          SimState,
          'mode' | 'biome' | 'activeBoss' | 'race' | 'arena' | 'defeatedBosses' | 'achievements'
        >
      >,
  ): void {
    if (this.disposed) return;

    let freedCount = 0;
    for (const freed of Object.values(state.freedNpcs)) {
      if (freed) freedCount++;
    }
    const bardFreed = Boolean(state.freedNpcs.Bard);

    const hasExplicitMusicChange = events.some((ev) => ev.type === 'music_change');
    const hasFullSyncFields =
      state.mode !== undefined &&
      state.biome !== undefined &&
      state.race !== undefined &&
      state.arena !== undefined &&
      state.activeBoss !== undefined;

    if (hasFullSyncFields) {
      if (hasExplicitMusicChange) {
        this.setTownProgression(freedCount, bardFreed);
        if (state.race?.active) {
          this.setRaceProgress(computeRaceProgressRatio(state.race));
        }
      } else {
        this.syncMusicFromState(state as MusicSyncState);
      }
    } else {
      this.setTownProgression(freedCount, bardFreed);
      if (state.race?.active) {
        this.setRaceProgress(computeRaceProgressRatio(state.race));
      }
      if (
        !hasExplicitMusicChange &&
        state.activeMusicClip &&
        state.activeMusicClip !== this.activeMusicClip
      ) {
        this.playMusic(state.activeMusicClip);
      }
    }

    const slowActive = state.player.slowMoTimer > 0 || state.slowMoTimeScale < 0.92;
    if (slowActive !== this.slowMotionActive) {
      const intensity = slowActive ? clamp01(1 - state.slowMoTimeScale + 0.35) : 0;
      this.setSlowMotion(slowActive, intensity);
    }

    const speed = Math.hypot(state.player.vel.x, state.player.vel.y);
    const speedRatio = Math.min(1.5, speed / 18);
    this.updateEngineLoops(state.player.isBoosting, state.player.isHoveringWater, speedRatio);

    this.handleSimEvents(events, state.camera.pos, freedCount, bardFreed);
  }

  // =========================================================================
  // Teardown
  // =========================================================================

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.unbindAutoplayUnlockListeners();
    this.stopCustomMusicVoice(0.01);
    this.proceduralMusic.dispose();
    this.disposeEngineLoops();

    this.decodedCache.clear();
    this.pendingDecodes.clear();
    this.lastPlayedMs.clear();
    this.activeVoiceExpiries.clear();
    this.globalVoiceExpiries = [];

    const ctx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.slowMoFilter = null;
    this.musicGain = null;
    this.worldSfxGain = null;
    this.uiSfxGain = null;
    this.unlocked = false;

    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => undefined);
    }
  }
}

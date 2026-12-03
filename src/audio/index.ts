export {
  ALL_MUSIC_CLIP_IDS,
  ALL_SFX_IDS,
  MUSIC_MANIFEST,
  SFX_MANIFEST,
  TOWN_MUSIC_LOOP_SECONDS,
  createManifestAudioResolver,
  getMusicManifestEntry,
  getSfxManifestEntry,
  type CustomAudioResolver,
  type MusicManifestEntry,
  type MusicMood,
  type SfxCategory,
  type SfxManifestEntry,
} from './soundManifest';

export {
  PROCEDURAL_SFX_SYNTHS,
  getSharedNoiseBank,
  hasProceduralSfx,
  midiToHz,
  playProceduralSfx,
  type ProceduralSfxParams,
  type SfxSynthFn,
} from './ProceduralSfx';

export {
  PROCEDURAL_MUSIC_TRACKS,
  ProceduralMusic,
  getTrackStepDurationSeconds,
  hasProceduralMusic,
  type DrumVoice,
  type MusicInstrument,
  type ProceduralMusicDrumLayer,
  type ProceduralMusicTrackDef,
  type ProceduralMusicVoiceLayer,
} from './ProceduralMusic';

export {
  AudioEngine,
  computeStereoPan,
  computeTownLayersFromFreedNpcs,
  type AudioEngineOptions,
  type AudioVolumes,
  type PlaySfxOptions,
} from './AudioEngine';

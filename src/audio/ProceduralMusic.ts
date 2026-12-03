import { RACE_MUSIC_LOOP_SECONDS, type MusicClipId } from '../contracts';
import { getSharedNoiseBank, midiToHz } from './ProceduralSfx';
import {
  MUSIC_MANIFEST,
  RACE_TIER_CROSSFADE_SECONDS,
  TOWN_LAYER_CROSSFADE_SECONDS,
  TOWN_LOOP_SECONDS,
  TOWN_STEM_IDS,
  type TownStemId,
  type TownStemStates,
} from './soundManifest';

export type MusicInstrument =
  | 'harp'
  | 'celesta'
  | 'marimba'
  | 'flute'
  | 'pad'
  | 'bass'
  | 'brass'
  | 'arp'
  | 'strings'
  | 'choir'
  | 'bell'
  | 'oud'
  | 'pizzicato'
  | 'kalimba'
  | 'glass_harp'
  | 'organ'
  | 'sub_drone'
  | 'drip'
  | 'lead_synth';

export type DrumVoice =
  | 'kick'
  | 'snare'
  | 'hat'
  | 'shaker'
  | 'hand_drum'
  | 'clank'
  | 'war_drum';

export interface ProceduralMusicVoiceLayer {
  readonly instrument: MusicInstrument;
  /** Stem index (1..6 for Town, 1..5 for Race, default 1). */
  readonly minLayer?: number;
  /** Optional explicit Town stem identifier (`TownA..TownE`, `TownSing`). */
  readonly stemId?: TownStemId;
  /** Gain scalar (0..1) relative to track volume. */
  readonly gain: number;
  /** Semitone/MIDI notes indexed by step % pattern.length (null = rest). */
  readonly pattern: readonly (number | null)[];
  /** Note length in steps. */
  readonly gateSteps?: number;
  /** Optional subtle echo repeat delay in steps (great for Cave/Temple/TownSing/SunkenCity). */
  readonly echoSteps?: number;
  readonly echoGain?: number;
}

export interface ProceduralMusicDrumLayer {
  readonly voice: DrumVoice;
  readonly minLayer?: number;
  readonly stemId?: TownStemId;
  readonly gain: number;
  /** 0 = rest, 0..1 = velocity */
  readonly pattern: readonly number[];
}

export interface ProceduralMusicTrackDef {
  readonly id: MusicClipId;
  readonly bpm: number;
  /** Steps per beat (2 = 8th notes, 4 = 16th notes). */
  readonly stepsPerBeat: number;
  /** Total steps in a full musical loop. */
  readonly loopSteps: number;
  /** Optional exact loop duration override (e.g. Town 36.09s, Race 2.7247s). */
  readonly exactLoopSeconds?: number;
  /** Warm chord progression played every `chordSteps` steps. */
  readonly chordSteps: number;
  readonly chords: readonly (readonly number[])[];
  readonly padInstrument?: MusicInstrument;
  readonly padGain?: number;
  readonly padMinLayer?: number;
  readonly padStemId?: TownStemId;
  readonly layers: readonly ProceduralMusicVoiceLayer[];
  readonly drums?: readonly ProceduralMusicDrumLayer[];
}

function clampFreq(hz: number): number {
  return Math.max(20, Math.min(18000, hz));
}

function clampGain(g: number): number {
  return Math.max(0.0001, Math.min(1.5, g));
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

/** Convenience helper to transpose a relative MIDI pattern cleanly. */
function transpose(notes: readonly (number | null)[], offset: number): readonly (number | null)[] {
  return notes.map((n) => (n === null ? null : n + offset));
}

/** Expand chord triads/sevenths/ninths across an array of roots & intervals. */
function makeChords(specs: readonly [number, readonly number[]][]): readonly (readonly number[])[] {
  return specs.map(([root, intervals]) => intervals.map((i) => root + i));
}

// ============================================================================
// Pure Town 6-Stem & Race 5-Tier Escalation Math
// ============================================================================

/**
 * Exact Wave 2 6-stem Town progression thresholds:
 * - TownA (Layer 1): always active
 * - TownB (Layer 2): >= 2 freed NPCs
 * - TownC (Layer 3): >= 5 freed NPCs
 * - TownD (Layer 4): >= 9 freed NPCs
 * - TownE (Layer 5): >= 14 freed NPCs
 * - TownSing (Layer 6): freedNpcs.Bard === true
 */
export function computeTownStemStates(freedNpcCount: number, bardFreed: boolean): TownStemStates {
  const safe = Number.isFinite(freedNpcCount) ? Math.max(0, Math.floor(freedNpcCount)) : 0;
  return {
    TownA: true,
    TownB: safe >= 2,
    TownC: safe >= 5,
    TownD: safe >= 9,
    TownE: safe >= 14,
    TownSing: Boolean(bardFreed),
  };
}

export function computeTownStemStatesFromLayerCount(layerCount: number): TownStemStates {
  const clamped = Number.isFinite(layerCount) ? Math.max(1, Math.min(6, Math.round(layerCount))) : 1;
  return {
    TownA: true,
    TownB: clamped >= 2,
    TownC: clamped >= 3,
    TownD: clamped >= 4,
    TownE: clamped >= 5,
    TownSing: clamped >= 6,
  };
}

export function countActiveTownStems(states: TownStemStates): number {
  let count = 0;
  for (const stem of TOWN_STEM_IDS) {
    if (states[stem]) count++;
  }
  return Math.max(1, count);
}

/**
 * Exact Wave 2 5-tier Race progression thresholds:
 * - [0.0, 0.2) -> Tier 1
 * - [0.2, 0.4) -> Tier 2
 * - [0.4, 0.6) -> Tier 3
 * - [0.6, 0.8) -> Tier 4
 * - >= 0.8     -> Tier 5
 */
export function computeRaceTierFromProgress(progressRatio: number): number {
  const ratio = clamp01(progressRatio);
  if (ratio >= 0.8) return 5;
  if (ratio >= 0.6) return 4;
  if (ratio >= 0.4) return 3;
  if (ratio >= 0.2) return 2;
  return 1;
}

// ============================================================================
// Shared Signature Motifs (Town & Overworld themes reprised in Ending/Credits)
// ============================================================================

/** Signature Town flute motif (first 32 steps in C major). */
const TOWN_MOTIF_C_32: readonly (number | null)[] = [
  72, null, 76, null, 79, null, 76, 74,
  74, null, 71, null, 67, null, 71, 74,
  72, null, 76, null, 81, null, 79, 76,
  77, null, 72, null, 69, null, 72, null,
];

/** Signature Overworld flute motif (first 32 steps in G major). */
const OVERWORLD_MOTIF_G_32: readonly (number | null)[] = [
  74, null, 79, null, 81, 83, 81, 79,
  78, null, 74, null, 78, null, 81, null,
  79, null, 76, null, 79, 81, 79, 76,
  72, null, 76, null, 79, null, 83, null,
];

// ============================================================================
// All 35 Bespoke Procedural Music Tracks (100% MusicClipId Coverage)
// ============================================================================

export const PROCEDURAL_MUSIC_TRACKS: Record<MusicClipId, ProceduralMusicTrackDef> = {
  // 1. TitleScreen — Dreamy storybook overture in F Major / Lydian
  TitleScreen: {
    id: 'TitleScreen',
    bpm: 88,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [53, [0, 4, 7, 11]], // Fmaj7
      [55, [0, 4, 7, 11]], // G6/maj7 glow
      [57, [0, 3, 7, 10]], // Am7
      [53, [0, 4, 7, 11]], // Fmaj7
      [58, [0, 4, 7, 11]], // Bbmaj7
      [57, [0, 3, 7, 10]], // Am7
      [55, [0, 3, 7, 10]], // Gm7
      [60, [0, 4, 7, 10]], // C7sus
    ]),
    padInstrument: 'strings',
    padGain: 0.18,
    layers: [
      {
        instrument: 'harp',
        gain: 0.27,
        gateSteps: 2.2,
        pattern: [
          65, 69, 72, 76, 72, 69, 72, 77,
          67, 71, 74, 79, 74, 71, 74, 76,
          69, 72, 76, 81, 76, 72, 76, 79,
          65, 69, 72, 76, 77, 76, 72, 69,
          70, 74, 77, 81, 77, 74, 77, 81,
          69, 72, 76, 79, 76, 72, 74, 72,
          67, 70, 74, 77, 74, 70, 74, 77,
          67, 72, 76, 79, 76, 74, 72, 71,
        ],
      },
      {
        instrument: 'celesta',
        gain: 0.29,
        gateSteps: 3.0,
        echoSteps: 3,
        echoGain: 0.36,
        pattern: [
          81, null, null, 84, null, null, 81, null,
          79, null, null, 83, null, null, 79, null,
          84, null, 81, null, 79, null, 76, null,
          77, null, null, null, 81, null, null, null,
          86, null, null, 84, null, null, 81, null,
          84, null, 81, null, 79, null, null, null,
          77, null, 79, null, 81, null, 84, null,
          79, null, null, null, 76, null, null, null,
        ],
      },
      {
        instrument: 'flute',
        gain: 0.2,
        gateSteps: 3.2,
        pattern: [
          null, null, null, null, 77, null, 81, null,
          79, null, null, null, null, null, 76, null,
          72, null, null, null, 76, null, 79, null,
          77, null, null, null, null, null, null, null,
          81, null, null, 84, 86, null, 81, null,
          79, null, 76, null, 72, null, null, null,
          74, null, null, 77, 79, null, 77, null,
          76, null, null, null, 72, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.22,
        gateSteps: 6,
        pattern: [
          41, null, null, null, null, null, null, null,
          43, null, null, null, null, null, null, null,
          45, null, null, null, null, null, null, null,
          41, null, null, null, null, null, null, null,
          46, null, null, null, null, null, null, null,
          45, null, null, null, null, null, null, null,
          43, null, null, null, null, null, null, null,
          48, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 2. Town — Exact 36.09s 6-Stem Phase-Locked Storybook Symphony
  //    TownA (1, always): gentle warm marimba & bass pulse
  //    TownB (2, >=2 NPCs): plucked harp arpeggios
  //    TownC (3, >=5 NPCs): lyrical wooden flute melody
  //    TownD (4, >=9 NPCs): rich warm string pad harmonies
  //    TownE (5, >=14 NPCs): buoyant celesta sparkles & light hand-percussion
  //    TownSing (6, Bard freed): uplifting vocal-formant choir & bell counter-melody
  Town: {
    id: 'Town',
    bpm: 106.4,
    stepsPerBeat: 2,
    loopSteps: 128,
    exactLoopSeconds: TOWN_LOOP_SECONDS, // Exact 36.09s cycle (0.281953125s/step)
    chordSteps: 8,
    chords: makeChords([
      [60, [0, 4, 7, 11]], // 1. Cmaj7
      [59, [0, 3, 8, 10]], // 2. G6/B (warm voice-led inversion)
      [57, [0, 3, 7, 10]], // 3. Am7
      [53, [0, 4, 7, 11]], // 4. Fmaj7
      [60, [0, 4, 7, 11]], // 5. Cmaj7
      [53, [0, 4, 7, 11]], // 6. Fmaj7
      [50, [0, 3, 7, 10]], // 7. Dm7
      [55, [0, 4, 7, 10]], // 8. G7
      [60, [0, 4, 7, 11]], // 9. Cmaj7
      [52, [0, 3, 7, 10]], // 10. Em7
      [53, [0, 4, 7, 11]], // 11. Fmaj7
      [55, [0, 4, 7, 9]],  // 12. G6
      [57, [0, 3, 7, 10]], // 13. Am7
      [50, [0, 3, 7, 10]], // 14. Dm7
      [55, [0, 4, 7, 10]], // 15. G7
      [60, [0, 4, 7, 14]], // 16. Cadd9
    ]),
    // Layer 4 (TownD, >= 9 freed NPCs): Rich warm string pad harmonies
    padInstrument: 'strings',
    padGain: 0.22,
    padMinLayer: 4,
    padStemId: 'TownD',
    layers: [
      // Layer 1 (TownA, always active): Gentle warm bass & marimba pulse
      {
        instrument: 'bass',
        minLayer: 1,
        stemId: 'TownA',
        gain: 0.27,
        gateSteps: 1.9,
        pattern: [
          48, null, 55, null, 48, null, 52, null,
          47, null, 50, null, 43, null, 47, null,
          45, null, 52, null, 45, null, 48, null,
          41, null, 48, null, 41, null, 45, null,
          48, null, 55, null, 48, null, 52, null,
          41, null, 48, null, 45, null, 48, null,
          50, null, 45, null, 50, null, 53, null,
          43, null, 47, null, 50, null, 47, null,
          48, null, 55, null, 48, null, 52, null,
          40, null, 47, null, 40, null, 43, null,
          41, null, 48, null, 41, null, 45, null,
          43, null, 50, null, 43, null, 47, null,
          45, null, 52, null, 45, null, 48, null,
          50, null, 45, null, 50, null, 45, null,
          43, null, 50, null, 47, null, 50, null,
          48, null, 52, null, 55, null, 52, null,
        ],
      },
      {
        instrument: 'marimba',
        minLayer: 1,
        stemId: 'TownA',
        gain: 0.23,
        gateSteps: 1.05,
        pattern: [
          null, 64, null, 67, null, 64, null, 67,
          null, 62, null, 67, null, 62, null, 67,
          null, 64, null, 69, null, 64, null, 69,
          null, 65, null, 69, null, 65, null, 69,
          null, 64, null, 67, null, 64, null, 67,
          null, 65, null, 69, null, 65, null, 69,
          null, 62, null, 65, null, 62, null, 65,
          null, 62, null, 67, null, 62, null, 67,
          null, 64, null, 67, null, 64, null, 67,
          null, 64, null, 67, null, 62, null, 67,
          null, 65, null, 69, null, 65, null, 69,
          null, 62, null, 67, null, 64, null, 67,
          null, 64, null, 69, null, 64, null, 69,
          null, 62, null, 65, null, 62, null, 69,
          null, 62, null, 67, null, 65, null, 62,
          null, 64, null, 67, null, 72, null, 67,
        ],
      },
      // Layer 2 (TownB, >= 2 freed NPCs): Plucked harp arpeggios
      {
        instrument: 'harp',
        minLayer: 2,
        stemId: 'TownB',
        gain: 0.21,
        gateSteps: 1.7,
        pattern: [
          67, 72, 76, 72, 67, 72, 76, 79,
          67, 71, 74, 71, 67, 71, 74, 79,
          69, 72, 76, 72, 69, 72, 76, 81,
          69, 72, 77, 72, 69, 72, 77, 81,
          67, 72, 76, 79, 76, 72, 76, 79,
          65, 69, 72, 77, 72, 69, 72, 77,
          62, 65, 69, 74, 69, 65, 69, 72,
          67, 71, 74, 79, 74, 71, 74, 71,
          67, 72, 76, 79, 83, 79, 76, 72,
          64, 67, 71, 76, 71, 67, 71, 74,
          65, 69, 72, 76, 77, 76, 72, 69,
          67, 71, 74, 79, 76, 74, 71, 67,
          69, 72, 76, 81, 76, 72, 76, 79,
          62, 65, 69, 72, 74, 72, 69, 65,
          67, 71, 74, 77, 79, 77, 74, 71,
          67, 72, 76, 79, 84, 79, 76, 72,
        ],
      },
      // Layer 3 (TownC, >= 5 freed NPCs): Lyrical wooden flute melody
      {
        instrument: 'flute',
        minLayer: 3,
        stemId: 'TownC',
        gain: 0.27,
        gateSteps: 2.3,
        pattern: [
          ...TOWN_MOTIF_C_32,
          76, null, 79, null, 84, null, 81, 79,
          77, null, 81, null, 77, null, 76, null,
          74, null, 77, null, 76, null, 74, null,
          79, null, null, null, 74, null, 71, null,
          76, null, 79, null, 84, null, 83, 79,
          79, null, 76, null, 71, null, 74, null,
          72, null, 77, null, 81, null, 79, 77,
          79, null, 74, null, 71, null, 74, null,
          72, null, 76, null, 81, null, 84, null,
          81, null, 77, null, 74, null, 76, null,
          79, null, 76, null, 74, null, 71, null,
          72, null, null, null, null, null, null, null,
        ],
      },
      // Layer 4 (TownD, >= 9 freed NPCs): Warm cello-string inner voice complementing string pad
      {
        instrument: 'strings',
        minLayer: 4,
        stemId: 'TownD',
        gain: 0.14,
        gateSteps: 6.0,
        pattern: [
          64, null, null, null, null, null, null, null,
          62, null, null, null, null, null, null, null,
          60, null, null, null, null, null, null, null,
          60, null, null, null, null, null, null, null,
          64, null, null, null, null, null, null, null,
          65, null, null, null, null, null, null, null,
          62, null, null, null, null, null, null, null,
          62, null, null, null, 67, null, null, null,
          64, null, null, null, null, null, null, null,
          67, null, null, null, null, null, null, null,
          69, null, null, null, null, null, null, null,
          67, null, null, null, null, null, null, null,
          64, null, null, null, null, null, null, null,
          65, null, null, null, null, null, null, null,
          62, null, null, null, 65, null, null, null,
          64, null, null, null, null, null, null, null,
        ],
      },
      // Layer 5 (TownE, >= 14 freed NPCs): Buoyant celesta sparkles
      {
        instrument: 'celesta',
        minLayer: 5,
        stemId: 'TownE',
        gain: 0.2,
        gateSteps: 2.4,
        echoSteps: 2,
        echoGain: 0.36,
        pattern: [
          null, null, 84, null, null, null, 88, null,
          null, null, 86, null, null, null, 83, null,
          null, null, 84, null, null, null, 88, null,
          null, null, 89, null, null, null, 84, null,
          null, null, 88, null, null, null, 91, null,
          null, null, 89, null, null, null, 84, null,
          null, null, 86, null, null, null, 81, null,
          null, null, 83, null, null, null, 86, null,
          null, null, 88, null, null, null, 91, null,
          null, null, 86, null, null, null, 83, null,
          null, null, 84, null, null, null, 89, null,
          null, null, 86, null, null, null, 91, null,
          null, null, 88, null, null, null, 93, null,
          null, null, 89, null, null, null, 86, null,
          null, null, 83, null, null, null, 86, null,
          null, null, 84, null, null, null, 96, null,
        ],
      },
      // Layer 6 (TownSing, Bard freed): Uplifting vocal-formant choir counter-melody
      {
        instrument: 'choir',
        minLayer: 6,
        stemId: 'TownSing',
        gain: 0.25,
        gateSteps: 4.5,
        pattern: [
          76, null, null, null, 84, null, null, null,
          83, null, null, null, 79, null, null, null,
          81, null, null, null, 84, null, null, null,
          81, null, null, null, 77, null, null, null,
          79, null, null, null, 88, null, null, null,
          86, null, null, null, 81, null, null, null,
          81, null, null, null, 77, null, null, null,
          83, null, null, null, 79, null, null, null,
          84, null, null, null, 88, null, null, null,
          83, null, null, null, 79, null, null, null,
          81, null, null, null, 84, null, null, null,
          86, null, null, null, 83, null, null, null,
          84, null, null, null, 88, null, null, null,
          86, null, null, null, 81, null, null, null,
          83, null, null, null, 86, null, null, null,
          84, null, null, null, null, null, null, null,
        ],
      },
      // Layer 6 (TownSing, Bard freed): Shimmering sacred bell counter-melody
      {
        instrument: 'bell',
        minLayer: 6,
        stemId: 'TownSing',
        gain: 0.14,
        gateSteps: 3.2,
        echoSteps: 3,
        echoGain: 0.42,
        pattern: [
          null, null, null, 88, null, null, null, null,
          null, null, null, 86, null, null, null, null,
          null, null, null, 88, null, null, null, null,
          null, null, null, 84, null, null, null, null,
          null, null, null, 91, null, null, null, null,
          null, null, null, 89, null, null, null, null,
          null, null, null, 86, null, null, null, null,
          null, null, null, 83, null, null, null, null,
        ],
      },
    ],
    drums: [
      // Layer 5 (TownE, >= 14 freed NPCs): Light hand-percussion & cozy shaker
      {
        voice: 'hand_drum',
        minLayer: 5,
        stemId: 'TownE',
        gain: 0.17,
        pattern: [0.65, 0, 0.35, 0, 0.5, 0, 0.45, 0.25],
      },
      {
        voice: 'shaker',
        minLayer: 5,
        stemId: 'TownE',
        gain: 0.12,
        pattern: [0.35, 0.2, 0.7, 0.2, 0.4, 0.2, 0.75, 0.25],
      },
    ],
  },

  // 3. Overworld — Adventurous Green meadow flute, marimba, pizzicato & bouncy bass
  Overworld: {
    id: 'Overworld',
    bpm: 118,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [55, [0, 4, 7]], // G
      [50, [0, 4, 7]], // D
      [52, [0, 3, 7]], // Em
      [48, [0, 4, 7]], // C
      [55, [0, 4, 7]], // G
      [48, [0, 4, 7]], // C
      [57, [0, 3, 7]], // Am
      [50, [0, 4, 7]], // D
    ]),
    padInstrument: 'strings',
    padGain: 0.13,
    layers: [
      {
        instrument: 'flute',
        gain: 0.3,
        gateSteps: 2.1,
        pattern: [
          ...OVERWORLD_MOTIF_G_32,
          74, null, 79, null, 83, null, 86, 83,
          84, null, 79, null, 76, null, 79, null,
          81, null, 79, 76, 74, null, 76, null,
          78, null, 81, null, 74, null, null, null,
        ],
      },
      {
        instrument: 'marimba',
        gain: 0.24,
        gateSteps: 1.0,
        pattern: [
          67, 71, 74, 71, 67, 71, 74, 71,
          66, 69, 74, 69, 66, 69, 74, 69,
          64, 67, 71, 67, 64, 67, 71, 67,
          60, 64, 67, 64, 60, 64, 67, 72,
        ],
      },
      {
        instrument: 'pizzicato',
        gain: 0.18,
        gateSteps: 0.9,
        pattern: [
          null, 74, null, 71, null, 74, null, 79,
          null, 74, null, 69, null, 74, null, 78,
          null, 71, null, 67, null, 71, null, 76,
          null, 72, null, 67, null, 72, null, 76,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.3,
        gateSteps: 1.6,
        pattern: [
          43, null, 50, null, 43, null, 47, null,
          50, null, 45, null, 50, null, 45, null,
          40, null, 47, null, 40, null, 43, null,
          48, null, 43, null, 48, null, 43, null,
          43, null, 50, null, 43, null, 47, null,
          48, null, 43, null, 48, null, 43, null,
          45, null, 48, null, 45, null, 48, null,
          50, null, 45, null, 50, null, 45, null,
        ],
      },
    ],
    drums: [
      { voice: 'kick', gain: 0.22, pattern: [0.8, 0, 0, 0, 0.6, 0, 0.4, 0] },
      { voice: 'shaker', gain: 0.15, pattern: [0.3, 0.6, 0.4, 0.7, 0.3, 0.6, 0.4, 0.7] },
    ],
  },

  // 4. Cave — Crystalline echoing subterranean pads, celesta & water droplets in D Dorian
  Cave: {
    id: 'Cave',
    bpm: 78,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 16,
    chords: makeChords([
      [50, [0, 3, 7, 10]], // Dm7
      [48, [0, 4, 7, 11]], // Cmaj7
      [53, [0, 4, 7, 11]], // Fmaj7
      [45, [0, 3, 7, 10]], // Am7
    ]),
    padInstrument: 'pad',
    padGain: 0.22,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.29,
        gateSteps: 3.5,
        echoSteps: 3,
        echoGain: 0.48,
        pattern: [
          74, null, null, null, 81, null, null, 77,
          null, null, 76, null, null, null, null, null,
          72, null, null, null, 79, null, null, 76,
          null, null, 74, null, null, null, null, null,
          77, null, null, null, 84, null, null, 81,
          null, null, 79, null, null, null, null, null,
          76, null, null, 79, null, null, 74, null,
          null, null, 69, null, null, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.2,
        gateSteps: 2.8,
        echoSteps: 4,
        echoGain: 0.35,
        pattern: [
          null, null, 62, null, null, 65, null, null,
          null, null, 69, null, null, null, null, null,
          null, null, 60, null, null, 64, null, null,
          null, null, 67, null, null, null, null, null,
        ],
      },
      {
        instrument: 'drip',
        gain: 0.14,
        gateSteps: 0.6,
        echoSteps: 3,
        echoGain: 0.4,
        pattern: [
          null, null, null, null, null, null, null, 86,
          null, null, null, null, null, null, null, null,
          null, null, null, null, null, 84, null, null,
          null, null, null, null, null, null, null, 81,
        ],
      },
      {
        instrument: 'sub_drone',
        gain: 0.24,
        gateSteps: 12,
        pattern: [
          38, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
          36, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
          41, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
          45, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 5. Dungeon — Driving rhythmic percussion + mysterious minor arpeggios in E minor
  Dungeon: {
    id: 'Dungeon',
    bpm: 126,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [52, [0, 3, 7]], // Em
      [52, [0, 3, 7]], // Em
      [48, [0, 4, 7]], // C
      [50, [0, 4, 7]], // D
      [52, [0, 3, 7]], // Em
      [55, [0, 4, 7]], // G
      [57, [0, 3, 7]], // Am
      [47, [0, 4, 7]], // B
    ]),
    padInstrument: 'strings',
    padGain: 0.14,
    layers: [
      {
        instrument: 'arp',
        gain: 0.25,
        gateSteps: 0.9,
        pattern: [
          64, 67, 71, 76, 71, 67, 71, 67,
          64, 67, 71, 79, 76, 71, 67, 71,
          60, 64, 67, 72, 67, 64, 67, 64,
          62, 66, 69, 74, 69, 66, 69, 66,
          64, 67, 71, 76, 71, 67, 71, 67,
          67, 71, 74, 79, 74, 71, 74, 71,
          69, 72, 76, 81, 76, 72, 76, 72,
          59, 63, 66, 71, 75, 71, 66, 63,
        ],
      },
      {
        instrument: 'flute',
        gain: 0.26,
        gateSteps: 2.5,
        pattern: [
          76, null, null, 79, 78, null, 76, null,
          71, null, null, null, null, null, null, null,
          72, null, null, 76, 74, null, 72, null,
          74, null, null, null, 78, null, null, null,
          76, null, null, 79, 83, null, 79, null,
          79, null, 78, null, 74, null, null, null,
          76, null, 72, null, 76, null, 81, null,
          75, null, null, null, 71, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.34,
        gateSteps: 1.5,
        pattern: [
          40, null, 40, 47, 40, null, 43, null,
          40, null, 40, 47, 40, null, 42, null,
          36, null, 36, 43, 36, null, 40, null,
          38, null, 38, 45, 38, null, 42, null,
          40, null, 40, 47, 40, null, 43, null,
          43, null, 43, 50, 43, null, 47, null,
          45, null, 45, 52, 45, null, 48, null,
          47, null, 47, 42, 47, null, 35, null,
        ],
      },
    ],
    drums: [
      { voice: 'kick', gain: 0.32, pattern: [0.9, 0, 0, 0.5, 0.85, 0, 0.4, 0] },
      { voice: 'snare', gain: 0.2, pattern: [0, 0, 0.65, 0, 0, 0, 0.7, 0.25] },
      { voice: 'hat', gain: 0.14, pattern: [0.5, 0.3, 0.6, 0.3, 0.5, 0.3, 0.6, 0.4] },
    ],
  },

  // 6. Temple — Radiant sacred bells, harp & cathedral organ in A Lydian
  Temple: {
    id: 'Temple',
    bpm: 92,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [57, [0, 4, 7, 11]], // Amaj7
      [59, [0, 4, 7, 11]], // Bmaj7 (Lydian glow)
      [57, [0, 4, 7, 11]], // Amaj7
      [52, [0, 4, 7, 11]], // Emaj7
      [54, [0, 3, 7, 10]], // F#m7
      [59, [0, 4, 7]],     // B
      [56, [0, 3, 7, 10]], // G#m7
      [57, [0, 4, 7, 11]], // Amaj7
    ]),
    padInstrument: 'organ',
    padGain: 0.18,
    layers: [
      {
        instrument: 'bell',
        gain: 0.24,
        gateSteps: 3.6,
        echoSteps: 3,
        echoGain: 0.44,
        pattern: [
          81, null, 85, null, 88, null, 87, null,
          83, null, null, null, 87, null, null, null,
          88, null, 85, null, 81, null, 83, null,
          76, null, null, null, 83, null, null, null,
          81, null, 85, null, 88, null, 93, null,
          91, null, 87, null, 83, null, null, null,
          88, null, 87, null, 83, null, 80, null,
          81, null, null, null, null, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.24,
        gateSteps: 2.2,
        pattern: [
          69, 73, 76, 80, 76, 73, 76, 81,
          71, 75, 78, 83, 78, 75, 78, 83,
          69, 73, 76, 81, 76, 73, 76, 80,
          64, 68, 71, 76, 71, 68, 71, 76,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.22,
        gateSteps: 7,
        pattern: [
          45, null, null, null, null, null, null, null,
          47, null, null, null, null, null, null, null,
          45, null, null, null, null, null, null, null,
          40, null, null, null, null, null, null, null,
          42, null, null, null, null, null, null, null,
          47, null, null, null, null, null, null, null,
          44, null, null, null, null, null, null, null,
          45, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 7. BossMini — High-energy bullet-hell syncopated synth-brass & bassline in C minor
  BossMini: {
    id: 'BossMini',
    bpm: 142,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [48, [0, 3, 7]], // Cm
      [56, [0, 4, 7]], // Ab
      [53, [0, 3, 7]], // Fm
      [55, [0, 4, 7]], // G
    ]),
    layers: [
      {
        instrument: 'brass',
        gain: 0.3,
        gateSteps: 1.5,
        pattern: [
          72, null, 75, 72, null, 79, null, 78,
          75, null, 72, null, 74, null, null, null,
          77, null, 75, 72, null, 80, null, 79,
          74, null, 79, null, 83, null, 79, null,
        ],
      },
      {
        instrument: 'arp',
        gain: 0.22,
        gateSteps: 0.8,
        pattern: [
          60, 63, 67, 72, 67, 63, 67, 72,
          56, 60, 63, 68, 63, 60, 63, 68,
          53, 56, 60, 65, 60, 56, 60, 65,
          55, 59, 62, 67, 62, 59, 67, 71,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.38,
        gateSteps: 0.85,
        pattern: [
          36, 48, 36, 36, 48, 36, 43, 36,
          44, 56, 44, 44, 56, 44, 51, 44,
          41, 53, 41, 41, 53, 41, 48, 41,
          43, 55, 43, 43, 55, 43, 47, 43,
        ],
      },
    ],
    drums: [
      { voice: 'kick', gain: 0.4, pattern: [1.0, 0, 0.5, 0.75, 0.9, 0, 0.5, 0] },
      { voice: 'snare', gain: 0.32, pattern: [0, 0, 0.85, 0, 0, 0.35, 0.9, 0] },
      { voice: 'hat', gain: 0.2, pattern: [0.6, 0.4, 0.7, 0.4, 0.6, 0.4, 0.8, 0.5] },
    ],
  },

  // 8. Boss — Grand bullet-hell syncopated synth-brass anthem in D minor
  Boss: {
    id: 'Boss',
    bpm: 150,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [50, [0, 3, 7]], // Dm
      [46, [0, 4, 7]], // Bb
      [48, [0, 4, 7]], // C
      [45, [0, 4, 7]], // A
      [50, [0, 3, 7]], // Dm
      [55, [0, 3, 7]], // Gm
      [46, [0, 4, 7]], // Bb
      [45, [0, 4, 7]], // A
    ]),
    layers: [
      {
        instrument: 'brass',
        gain: 0.32,
        gateSteps: 1.8,
        pattern: [
          74, null, 77, 74, null, 81, null, 79,
          77, null, 74, null, 70, null, null, null,
          72, null, 76, 79, null, 84, null, 81,
          81, null, 79, 76, 73, null, null, null,
          74, null, 81, null, 86, null, 84, 81,
          82, null, 79, null, 74, null, 79, null,
          82, null, 81, 77, 74, null, 77, null,
          81, null, 76, null, 73, null, 76, null,
        ],
      },
      {
        instrument: 'arp',
        gain: 0.22,
        gateSteps: 0.8,
        pattern: [
          62, 65, 69, 74, 69, 65, 69, 74,
          58, 62, 65, 70, 65, 62, 65, 70,
          60, 64, 67, 72, 67, 64, 67, 72,
          57, 61, 64, 69, 64, 61, 69, 73,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.4,
        gateSteps: 0.85,
        pattern: [
          38, 50, 38, 38, 50, 38, 45, 38,
          34, 46, 34, 34, 46, 34, 41, 34,
          36, 48, 36, 36, 48, 36, 43, 36,
          33, 45, 33, 33, 45, 33, 40, 33,
          38, 50, 38, 38, 50, 38, 45, 38,
          43, 55, 43, 43, 55, 43, 50, 43,
          34, 46, 34, 34, 46, 34, 41, 34,
          33, 45, 33, 45, 37, 45, 40, 45,
        ],
      },
    ],
    drums: [
      { voice: 'war_drum', gain: 0.28, pattern: [0.9, 0, 0, 0, 0, 0, 0.55, 0] },
      { voice: 'kick', gain: 0.42, pattern: [1.0, 0, 0.55, 0.8, 1.0, 0, 0.65, 0.35] },
      { voice: 'snare', gain: 0.34, pattern: [0, 0, 0.9, 0, 0, 0.35, 0.95, 0] },
      { voice: 'hat', gain: 0.22, pattern: [0.7, 0.45, 0.8, 0.45, 0.7, 0.5, 0.9, 0.6] },
    ],
  },

  // 9. Race — Exact 2.7247s Quantized 5-Tier Sprint Escalation
  //    4 beats @ 88.083 BPM = 16 sixteenth-steps of 0.17029375s
  //    Tier 1 (0.0..0.2): Foundation kick + bouncy bass + pulse arp
  //    Tier 2 (0.2..0.4): Driving 16th hi-hats + crisp snare + octave bass pulses
  //    Tier 3 (0.4..0.6): Energetic lead marimba/arp arpeggios
  //    Tier 4 (0.6..0.8): Syncopated punchy brass hits
  //    Tier 5 (>= 0.8):   Final-lap harmonic lift (lifted strings + soaring lead_synth + celesta)
  Race: {
    id: 'Race',
    bpm: 88.083,
    stepsPerBeat: 4,
    loopSteps: 16,
    exactLoopSeconds: RACE_MUSIC_LOOP_SECONDS, // Exact 2.7247s retail quantization
    chordSteps: 4,
    chords: makeChords([
      [65, [0, 4, 7, 14]], // Fadd9 (final-lap harmonic lift)
      [67, [0, 4, 7, 14]], // Gadd9
      [69, [0, 3, 7, 14]], // Am9
      [72, [0, 4, 7, 11]], // Cmaj7
    ]),
    // Tier 5: Final-lap harmonic lift string-chord swell
    padInstrument: 'strings',
    padGain: 0.22,
    padMinLayer: 5,
    layers: [
      // Tier 1 (0.0..0.2): Grounded rhythmic sprint bass + crisp pulse
      {
        instrument: 'bass',
        minLayer: 1,
        gain: 0.36,
        gateSteps: 0.85,
        pattern: [41, null, 41, 48, 43, null, 43, 50, 45, null, 45, 52, 48, null, 55, 52],
      },
      {
        instrument: 'arp',
        minLayer: 1,
        gain: 0.16,
        gateSteps: 0.75,
        pattern: [65, null, 69, null, 67, null, 71, null, 69, null, 72, null, 72, null, 76, null],
      },
      // Tier 2 (0.2..0.4): Octave bass offbeat pumps
      {
        instrument: 'bass',
        minLayer: 2,
        gain: 0.28,
        gateSteps: 0.75,
        pattern: [null, 53, null, 53, null, 55, null, 55, null, 57, null, 57, null, 60, null, 60],
      },
      // Tier 3 (0.4..0.6): Energetic lead arpeggios
      {
        instrument: 'marimba',
        minLayer: 3,
        gain: 0.3,
        gateSteps: 0.9,
        pattern: [77, 81, 84, 81, 79, 83, 86, 83, 81, 84, 88, 84, 84, 86, 88, 91],
      },
      // Tier 4 (0.6..0.8): Syncopated punchy brass hits
      {
        instrument: 'brass',
        minLayer: 4,
        gain: 0.28,
        gateSteps: 1.2,
        pattern: [77, null, null, 81, 79, null, null, 83, 81, null, 84, null, 88, null, 86, 84],
      },
      // Tier 5 (>= 0.8): Final-lap harmonic lift soaring lead + upper celesta sparkle
      {
        instrument: 'lead_synth',
        minLayer: 5,
        gain: 0.22,
        gateSteps: 1.4,
        pattern: [89, null, 93, 96, 91, null, 95, 98, 93, null, 96, 100, 96, null, 100, 103],
      },
      {
        instrument: 'celesta',
        minLayer: 5,
        gain: 0.22,
        gateSteps: 1.1,
        pattern: [89, 93, null, 96, 91, 95, null, 98, 93, 96, null, 100, 96, 98, 100, 103],
      },
    ],
    drums: [
      {
        voice: 'kick',
        minLayer: 1,
        gain: 0.38,
        pattern: [0.95, 0, 0, 0.4, 0.95, 0, 0, 0.4, 0.95, 0, 0, 0.4, 0.95, 0, 0.55, 0],
      },
      {
        voice: 'hat',
        minLayer: 2,
        gain: 0.2,
        pattern: [0.55, 0.35, 0.78, 0.4, 0.55, 0.35, 0.78, 0.4, 0.55, 0.35, 0.78, 0.4, 0.65, 0.45, 0.9, 0.55],
      },
      {
        voice: 'snare',
        minLayer: 2,
        gain: 0.3,
        pattern: [0, 0, 0.8, 0, 0, 0, 0.85, 0, 0, 0, 0.8, 0, 0, 0.4, 0.9, 0.3],
      },
    ],
  },

  // 10. Shop — Jaunty mercantile marimba, bouncy pizzicato & playful flute in Bb Major
  Shop: {
    id: 'Shop',
    bpm: 112,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [58, [0, 4, 7]], // Bb
      [53, [0, 4, 7]], // F
      [55, [0, 3, 7]], // Gm
      [51, [0, 4, 7]], // Eb
    ]),
    layers: [
      {
        instrument: 'marimba',
        gain: 0.3,
        gateSteps: 1.1,
        pattern: [
          74, null, 77, 82, 79, null, 77, null,
          72, null, 77, 81, 77, null, 74, null,
          74, null, 79, 82, 81, null, 79, null,
          75, null, 79, 75, 74, null, 70, null,
        ],
      },
      {
        instrument: 'pizzicato',
        gain: 0.23,
        gateSteps: 0.9,
        pattern: [
          null, 70, null, 74, null, 70, null, 74,
          null, 69, null, 72, null, 69, null, 72,
          null, 70, null, 74, null, 70, null, 74,
          null, 70, null, 75, null, 70, null, 75,
        ],
      },
      {
        instrument: 'flute',
        gain: 0.18,
        gateSteps: 1.6,
        pattern: [
          null, null, null, null, 86, null, 82, null,
          null, null, null, null, 81, null, 77, null,
          null, null, null, null, 86, 84, 82, null,
          null, null, 79, null, 82, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.28,
        gateSteps: 1.2,
        pattern: [
          46, null, 53, null, 46, null, 50, null,
          41, null, 48, null, 41, null, 45, null,
          43, null, 50, null, 43, null, 46, null,
          39, null, 46, null, 41, null, 48, null,
        ],
      },
    ],
    drums: [
      { voice: 'hand_drum', gain: 0.16, pattern: [0.6, 0, 0.3, 0.4, 0.55, 0, 0.4, 0] },
      { voice: 'shaker', gain: 0.13, pattern: [0.3, 0.65, 0.35, 0.7, 0.3, 0.65, 0.35, 0.7] },
    ],
  },

  // 11. Desert — Sunlit E Phrygian Dominant oud + sandy shakers + sultry desert flute
  Desert: {
    id: 'Desert',
    bpm: 106,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [52, [0, 4, 7]], // E
      [53, [0, 4, 7]], // F
      [55, [0, 3, 7]], // Gm
      [52, [0, 4, 7]], // E
      [52, [0, 4, 7]], // E
      [53, [0, 4, 7]], // F
      [50, [0, 3, 7]], // Dm
      [52, [0, 4, 7]], // E
    ]),
    padInstrument: 'pad',
    padGain: 0.14,
    layers: [
      {
        instrument: 'oud',
        gain: 0.32,
        gateSteps: 1.4,
        pattern: [
          76, null, 77, 80, 83, null, 80, 77,
          77, null, 80, 81, 80, null, 77, 76,
          79, null, 82, 83, 80, null, 77, null,
          76, 77, 80, 77, 76, null, 71, null,
          76, 80, 83, 84, 83, 80, 77, 76,
          77, 81, 84, 83, 81, 80, 77, null,
          74, 77, 80, 83, 80, 77, 74, 77,
          76, null, 80, 77, 76, null, null, null,
        ],
      },
      {
        instrument: 'oud',
        gain: 0.16,
        gateSteps: 1.0,
        pattern: [
          64, 71, 64, 65, 64, 71, 68, 65,
          65, 72, 65, 68, 65, 72, 69, 65,
          67, 74, 67, 70, 67, 74, 70, 67,
          64, 71, 68, 65, 64, 71, 68, 64,
        ],
      },
      {
        instrument: 'flute',
        gain: 0.22,
        gateSteps: 3.2,
        pattern: [
          88, null, null, 89, null, 86, null, null,
          89, null, null, 88, null, 85, null, null,
          86, null, null, 82, null, 80, null, null,
          83, null, null, null, 76, null, null, null,
          null, null, 88, null, 92, null, 89, null,
          88, null, null, 84, null, 81, null, null,
          86, null, 83, null, 80, null, 77, null,
          76, null, null, null, null, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.28,
        gateSteps: 2.0,
        pattern: [
          40, null, null, 47, 40, null, 41, null,
          41, null, null, 48, 41, null, 40, null,
          43, null, null, 50, 43, null, 41, null,
          40, null, null, 47, 40, null, 44, null,
          40, null, null, 47, 40, null, 41, null,
          41, null, null, 48, 41, null, 45, null,
          38, null, null, 45, 38, null, 41, null,
          40, null, null, 47, 40, null, null, null,
        ],
      },
    ],
    drums: [
      { voice: 'shaker', gain: 0.2, pattern: [0.65, 0.3, 0.45, 0.8, 0.55, 0.3, 0.75, 0.4] },
      { voice: 'hand_drum', gain: 0.24, pattern: [0.85, 0, 0.35, 0.55, 0, 0.4, 0.7, 0] },
    ],
  },

  // 12. Forest — Breezy woodland flute & bouncy pizzicato in D Mixolydian
  Forest: {
    id: 'Forest',
    bpm: 108,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [50, [0, 4, 7]], // D
      [48, [0, 4, 7]], // C
      [55, [0, 4, 7]], // G
      [50, [0, 4, 7]], // D
      [57, [0, 3, 7]], // Am
      [55, [0, 4, 7]], // G
      [48, [0, 4, 7]], // C
      [50, [0, 4, 7]], // D
    ]),
    padInstrument: 'strings',
    padGain: 0.12,
    layers: [
      {
        instrument: 'flute',
        gain: 0.3,
        gateSteps: 2.3,
        pattern: [
          74, null, 78, 81, 84, null, 81, 78,
          79, null, 76, null, 72, null, 76, null,
          79, null, 83, 86, 83, null, 79, 78,
          74, null, 76, 78, 74, null, null, null,
          81, null, 84, 88, 84, null, 81, 79,
          79, null, 83, null, 86, null, 83, null,
          84, null, 79, 76, 79, null, 81, null,
          78, null, 74, null, 74, null, null, null,
        ],
      },
      {
        instrument: 'pizzicato',
        gain: 0.26,
        gateSteps: 0.9,
        pattern: [
          62, 69, 66, 69, 62, 69, 66, 74,
          60, 67, 64, 67, 60, 67, 64, 72,
          67, 74, 71, 74, 67, 74, 71, 79,
          62, 69, 66, 69, 62, 69, 66, 74,
          69, 72, 76, 72, 69, 72, 76, 72,
          67, 71, 74, 71, 67, 71, 74, 71,
          60, 64, 67, 64, 60, 64, 67, 72,
          62, 66, 69, 66, 62, 69, 66, 74,
        ],
      },
      {
        instrument: 'marimba',
        gain: 0.16,
        gateSteps: 1.0,
        pattern: [
          null, 74, null, null, null, 78, null, null,
          null, 72, null, null, null, 76, null, null,
          null, 79, null, null, null, 74, null, null,
          null, 74, null, null, null, 69, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.26,
        gateSteps: 2.2,
        pattern: [
          38, null, null, 45, 38, null, 42, null,
          36, null, null, 43, 36, null, 40, null,
          43, null, null, 50, 43, null, 47, null,
          38, null, null, 45, 38, null, 42, null,
          45, null, null, 52, 45, null, 48, null,
          43, null, null, 50, 43, null, 47, null,
          36, null, null, 43, 36, null, 40, null,
          38, null, null, 45, 38, null, null, null,
        ],
      },
    ],
    drums: [
      { voice: 'hand_drum', gain: 0.16, pattern: [0.6, 0, 0, 0.35, 0.5, 0, 0.3, 0] },
      { voice: 'shaker', gain: 0.14, pattern: [0.35, 0.2, 0.65, 0.2, 0.4, 0.2, 0.7, 0.25] },
    ],
  },

  // 13. Swamp — Murky kalimba + atmospheric low woodwind in G Dorian
  Swamp: {
    id: 'Swamp',
    bpm: 86,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [55, [0, 3, 7, 10]], // Gm7
      [53, [0, 4, 7]],     // F
      [51, [0, 4, 7]],     // Eb
      [50, [0, 3, 7]],     // Dm
      [55, [0, 3, 7, 10]], // Gm7
      [48, [0, 4, 7]],     // C (Dorian IV)
      [51, [0, 4, 7]],     // Eb
      [50, [0, 3, 7]],     // Dm
    ]),
    padInstrument: 'pad',
    padGain: 0.17,
    layers: [
      {
        instrument: 'kalimba',
        gain: 0.32,
        gateSteps: 1.5,
        echoSteps: 2,
        echoGain: 0.34,
        pattern: [
          67, null, 70, null, 74, 72, null, 70,
          69, null, 72, null, 77, null, 72, null,
          67, null, 70, 75, 74, null, 70, null,
          69, null, 65, null, 62, null, 65, null,
          67, null, 74, 72, 70, null, 67, null,
          72, null, 76, null, 79, null, 76, null,
          75, null, 70, 74, 72, null, 70, null,
          69, null, 65, null, 62, null, null, null,
        ],
      },
      {
        instrument: 'flute',
        gain: 0.23,
        gateSteps: 3.4,
        pattern: [
          null, null, null, null, 67, null, 70, null,
          69, null, null, null, null, null, 65, null,
          63, null, null, 67, 70, null, null, null,
          62, null, null, null, null, null, null, null,
          null, null, 67, null, 74, null, 72, null,
          76, null, null, null, 72, null, null, null,
          70, null, null, 67, 65, null, null, null,
          62, null, null, null, null, null, null, null,
        ],
      },
      {
        instrument: 'drip',
        gain: 0.14,
        gateSteps: 0.6,
        pattern: [
          null, null, null, 79, null, null, null, null,
          null, null, null, null, null, null, 77, null,
          null, null, null, null, null, 75, null, null,
          null, null, null, null, null, null, null, 74,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.3,
        gateSteps: 2.4,
        pattern: [
          43, null, null, 46, 43, null, 50, null,
          41, null, null, 45, 41, null, 48, null,
          39, null, null, 43, 39, null, 46, null,
          38, null, null, 41, 38, null, 45, null,
          43, null, null, 46, 43, null, 50, null,
          36, null, null, 40, 36, null, 43, null,
          39, null, null, 43, 39, null, 46, null,
          38, null, null, 41, 38, null, 45, null,
        ],
      },
    ],
    drums: [
      { voice: 'hand_drum', gain: 0.2, pattern: [0.65, 0, 0, 0.35, 0, 0.5, 0, 0.25] },
    ],
  },

  // 14. SunkenCity — Shimmering watery glass harp + sonar bells in Eb Major7
  SunkenCity: {
    id: 'SunkenCity',
    bpm: 82,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [51, [0, 4, 7, 11]], // Ebmaj7
      [48, [0, 3, 7, 10]], // Cm7
      [56, [0, 4, 7, 11]], // Abmaj7
      [58, [0, 4, 7, 10]], // Bb7sus
      [51, [0, 4, 7, 11]], // Ebmaj7
      [55, [0, 3, 7, 10]], // Gm7
      [56, [0, 4, 7, 11]], // Abmaj7
      [58, [0, 4, 7, 10]], // Bb7
    ]),
    padInstrument: 'pad',
    padGain: 0.22,
    layers: [
      {
        instrument: 'glass_harp',
        gain: 0.3,
        gateSteps: 3.4,
        echoSteps: 3,
        echoGain: 0.52,
        pattern: [
          75, null, 79, null, 82, null, 86, null,
          84, null, 79, null, 75, null, null, null,
          80, null, 84, null, 87, null, 84, null,
          82, null, 79, null, 77, null, null, null,
          79, null, 82, null, 87, null, 86, null,
          82, null, 79, null, 74, null, null, null,
          80, null, 84, null, 87, null, 91, null,
          89, null, 86, null, 82, null, null, null,
        ],
      },
      {
        instrument: 'bell',
        gain: 0.2,
        gateSteps: 4.5,
        echoSteps: 4,
        echoGain: 0.48,
        pattern: [
          87, null, null, null, null, null, null, null,
          null, null, null, null, 84, null, null, null,
          92, null, null, null, null, null, null, null,
          null, null, null, null, 82, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.2,
        gateSteps: 2.2,
        pattern: [
          63, 67, 70, 74, 70, 67, 70, 74,
          60, 63, 67, 70, 67, 63, 67, 70,
          68, 72, 75, 79, 75, 72, 75, 79,
          70, 74, 77, 82, 77, 74, 70, 65,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.24,
        gateSteps: 6,
        pattern: [
          39, null, null, null, null, null, null, null,
          36, null, null, null, null, null, null, null,
          44, null, null, null, null, null, null, null,
          46, null, null, null, null, null, null, null,
          39, null, null, null, null, null, null, null,
          43, null, null, null, null, null, null, null,
          44, null, null, null, null, null, null, null,
          46, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 15. Junkyard — Funky metallic percussion + brassy bass groove in A Mixolydian
  Junkyard: {
    id: 'Junkyard',
    bpm: 122,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [57, [0, 4, 7]], // A
      [55, [0, 4, 7]], // G
      [50, [0, 4, 7]], // D
      [57, [0, 4, 7]], // A
      [57, [0, 4, 7]], // A
      [53, [0, 4, 7]], // F
      [55, [0, 4, 7]], // G
      [57, [0, 4, 7]], // A
    ]),
    layers: [
      {
        instrument: 'brass',
        gain: 0.26,
        gateSteps: 1.0,
        pattern: [
          69, null, 73, 76, null, 79, 76, null,
          67, null, 71, 74, null, 76, 74, null,
          74, null, 78, 81, null, 78, 74, null,
          76, null, 73, null, 69, null, null, null,
          69, null, 76, 79, null, 81, 79, null,
          77, null, 72, 77, null, 81, 77, null,
          79, null, 74, 79, null, 83, 79, null,
          81, null, 76, null, 69, null, null, null,
        ],
      },
      {
        instrument: 'brass',
        gain: 0.22,
        gateSteps: 0.9,
        pattern: [
          45, null, 45, 52, 45, null, 48, 45,
          43, null, 43, 50, 43, null, 47, 43,
          38, null, 38, 45, 38, null, 42, 38,
          45, null, 43, null, 45, null, 52, null,
          45, null, 45, 52, 45, null, 48, 45,
          41, null, 41, 48, 41, null, 45, 41,
          43, null, 43, 50, 43, null, 47, 43,
          45, null, 48, 50, 45, null, 52, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.34,
        gateSteps: 1.1,
        pattern: [
          45, null, 45, 52, 45, null, 48, 45,
          43, null, 43, 50, 43, null, 47, 43,
          38, null, 38, 45, 38, null, 42, 38,
          45, null, 43, null, 45, null, 52, null,
          45, null, 45, 52, 45, null, 48, 45,
          41, null, 41, 48, 41, null, 45, 41,
          43, null, 43, 50, 43, null, 47, 43,
          45, null, 48, 50, 45, null, 52, null,
        ],
      },
    ],
    drums: [
      { voice: 'clank', gain: 0.24, pattern: [0, 0.45, 0.85, 0, 0.35, 0, 0.9, 0.5] },
      { voice: 'kick', gain: 0.34, pattern: [0.95, 0, 0, 0.55, 0.85, 0, 0.5, 0] },
      { voice: 'snare', gain: 0.25, pattern: [0, 0, 0.8, 0, 0, 0.3, 0.85, 0.2] },
      { voice: 'hat', gain: 0.18, pattern: [0.6, 0.4, 0.7, 0.4, 0.6, 0.4, 0.75, 0.5] },
    ],
  },

  // 16. Sewer — Echoing water drips + tense subterranean ostinato in F# minor
  Sewer: {
    id: 'Sewer',
    bpm: 98,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [54, [0, 3, 7]], // F#m
      [52, [0, 4, 7]], // E
      [50, [0, 4, 7]], // D
      [49, [0, 4, 7]], // C#
      [54, [0, 3, 7]], // F#m
      [57, [0, 4, 7]], // A
      [50, [0, 4, 7]], // D
      [49, [0, 4, 7]], // C#
    ]),
    padInstrument: 'pad',
    padGain: 0.15,
    layers: [
      {
        instrument: 'drip',
        gain: 0.24,
        gateSteps: 0.7,
        echoSteps: 3,
        echoGain: 0.5,
        pattern: [
          78, null, null, 81, null, null, 76, null,
          null, null, 73, null, null, null, null, null,
          74, null, null, 78, null, null, 73, null,
          null, null, 71, null, null, null, null, null,
        ],
      },
      {
        instrument: 'pizzicato',
        gain: 0.26,
        gateSteps: 0.85,
        pattern: [
          54, 57, 61, 57, 54, 57, 61, 59,
          52, 56, 59, 56, 52, 56, 59, 57,
          50, 54, 57, 54, 50, 54, 57, 56,
          49, 53, 56, 53, 49, 53, 56, 59,
        ],
      },
      {
        instrument: 'kalimba',
        gain: 0.2,
        gateSteps: 1.6,
        echoSteps: 2,
        echoGain: 0.35,
        pattern: [
          null, null, 73, null, null, 78, null, null,
          null, null, 76, null, null, 71, null, null,
          null, null, 74, null, null, 69, null, null,
          null, null, 73, null, null, 68, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.32,
        gateSteps: 1.5,
        pattern: [
          42, null, 42, 49, 42, null, 45, null,
          40, null, 40, 47, 40, null, 43, null,
          38, null, 38, 45, 38, null, 42, null,
          37, null, 37, 44, 37, null, 40, null,
          42, null, 42, 49, 42, null, 45, null,
          45, null, 45, 52, 45, null, 49, null,
          38, null, 38, 45, 38, null, 42, null,
          37, null, 37, 44, 41, null, 44, null,
        ],
      },
    ],
    drums: [
      { voice: 'shaker', gain: 0.12, pattern: [0.4, 0, 0.25, 0, 0.5, 0, 0.3, 0] },
      { voice: 'kick', gain: 0.2, pattern: [0.7, 0, 0, 0, 0, 0, 0.45, 0] },
    ],
  },

  // 17. Abyss — Deep sub-drones + eerie crystalline chimes in C# Phrygian
  Abyss: {
    id: 'Abyss',
    bpm: 70,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 16,
    chords: makeChords([
      [49, [0, 3, 7]], // C#m
      [50, [0, 4, 7]], // D (Phrygian bII)
      [49, [0, 3, 7]], // C#m
      [47, [0, 3, 7]], // Bm
    ]),
    padInstrument: 'pad',
    padGain: 0.24,
    layers: [
      {
        instrument: 'sub_drone',
        gain: 0.34,
        gateSteps: 14,
        pattern: [
          37, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
          38, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
          37, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
          35, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
        ],
      },
      {
        instrument: 'celesta',
        gain: 0.25,
        gateSteps: 4.0,
        echoSteps: 4,
        echoGain: 0.52,
        pattern: [
          85, null, null, null, null, null, 86, null,
          null, null, null, null, 80, null, null, null,
          83, null, null, null, null, null, 80, null,
          null, null, 76, null, null, null, null, null,
          85, null, null, null, 88, null, null, null,
          86, null, null, null, null, null, 81, null,
          80, null, null, null, 76, null, null, null,
          75, null, null, null, null, null, null, null,
        ],
      },
      {
        instrument: 'glass_harp',
        gain: 0.18,
        gateSteps: 5.0,
        echoSteps: 3,
        echoGain: 0.4,
        pattern: [
          null, null, null, 73, null, null, null, null,
          null, null, null, null, null, null, 74, null,
          null, null, null, 73, null, null, null, null,
          null, null, null, null, null, null, 71, null,
        ],
      },
    ],
  },

  // 18. Sanctuary — Serene radiant C Lydian harp waves, soft choir & golden chimes
  Sanctuary: {
    id: 'Sanctuary',
    bpm: 80,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [60, [0, 4, 7, 11]], // Cmaj7
      [62, [0, 4, 7, 11]], // Dmaj7 (Lydian)
      [57, [0, 3, 7, 10]], // Am7
      [55, [0, 4, 7, 11]], // Gmaj7
      [60, [0, 4, 7, 11]], // Cmaj7
      [62, [0, 4, 7, 11]], // Dmaj7
      [59, [0, 3, 7, 10]], // Bm7
      [60, [0, 4, 7, 11]], // Cmaj7
    ]),
    padInstrument: 'strings',
    padGain: 0.2,
    layers: [
      {
        instrument: 'harp',
        gain: 0.26,
        gateSteps: 2.5,
        pattern: [
          72, 76, 79, 83, 86, 83, 79, 76,
          74, 78, 81, 86, 81, 78, 74, 78,
          69, 72, 76, 79, 84, 79, 76, 72,
          67, 71, 74, 78, 83, 78, 74, 71,
        ],
      },
      {
        instrument: 'choir',
        gain: 0.2,
        gateSteps: 6.5,
        pattern: [
          76, null, null, null, null, null, null, null,
          78, null, null, null, null, null, null, null,
          76, null, null, null, null, null, null, null,
          74, null, null, null, null, null, null, null,
          79, null, null, null, null, null, null, null,
          81, null, null, null, null, null, null, null,
          78, null, null, null, null, null, null, null,
          79, null, null, null, null, null, null, null,
        ],
      },
      {
        instrument: 'celesta',
        gain: 0.26,
        gateSteps: 3.5,
        echoSteps: 3,
        echoGain: 0.42,
        pattern: [
          88, null, null, 91, null, null, 90, null,
          86, null, null, null, 83, null, null, null,
          84, null, null, 88, null, null, 86, null,
          83, null, null, null, 79, null, null, null,
          88, null, null, 91, null, null, 95, null,
          93, null, null, null, 90, null, null, null,
          86, null, null, 83, null, null, 79, null,
          84, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 19. Tower — Ascending cathedral organ + cascading harp in B minor
  Tower: {
    id: 'Tower',
    bpm: 118,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [47, [0, 3, 7]], // Bm
      [55, [0, 4, 7]], // G
      [50, [0, 4, 7]], // D
      [54, [0, 4, 7]], // F#
      [47, [0, 3, 7]], // Bm
      [52, [0, 3, 7]], // Em
      [55, [0, 4, 7]], // G
      [54, [0, 4, 7]], // F#
    ]),
    padInstrument: 'organ',
    padGain: 0.22,
    layers: [
      {
        instrument: 'harp',
        gain: 0.26,
        gateSteps: 1.4,
        pattern: [
          59, 62, 66, 71, 74, 78, 83, 78,
          55, 59, 62, 67, 71, 74, 79, 74,
          62, 66, 69, 74, 78, 81, 86, 81,
          54, 58, 61, 66, 70, 73, 78, 73,
          59, 62, 66, 71, 74, 78, 83, 78,
          64, 67, 71, 76, 79, 83, 88, 83,
          55, 59, 62, 67, 71, 74, 79, 74,
          54, 58, 61, 66, 70, 73, 78, 73,
        ],
      },
      {
        instrument: 'organ',
        gain: 0.24,
        gateSteps: 2.2,
        pattern: [
          83, null, 81, 78, 74, null, 78, null,
          79, null, 83, null, 86, null, 83, null,
          86, null, 81, 78, 74, null, 78, 81,
          82, null, 78, null, 73, null, null, null,
          83, null, 86, 90, 86, null, 83, null,
          88, null, 83, 79, 76, null, 79, null,
          83, null, 79, 74, 71, null, 74, null,
          78, null, 82, null, 85, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.3,
        gateSteps: 1.5,
        pattern: [
          47, null, 47, 54, 47, null, 50, null,
          43, null, 43, 50, 43, null, 47, null,
          38, null, 38, 45, 38, null, 42, null,
          42, null, 42, 49, 42, null, 46, null,
          47, null, 47, 54, 47, null, 50, null,
          40, null, 40, 47, 40, null, 43, null,
          43, null, 43, 50, 43, null, 47, null,
          42, null, 42, 49, 46, null, 49, null,
        ],
      },
    ],
    drums: [
      { voice: 'kick', gain: 0.26, pattern: [0.85, 0, 0, 0.4, 0.8, 0, 0, 0.4] },
      { voice: 'hat', gain: 0.15, pattern: [0.5, 0.3, 0.65, 0.3, 0.5, 0.3, 0.7, 0.35] },
    ],
  },

  // 20. TowerSpirit — Ascending ethereal cathedral organ + harp + spirit choir in B Dorian
  TowerSpirit: {
    id: 'TowerSpirit',
    bpm: 96,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [59, [0, 3, 7, 10]], // Bm7
      [52, [0, 4, 7, 10]], // E7
      [57, [0, 4, 7, 11]], // Amaj7
      [54, [0, 3, 7, 10]], // F#m7
      [55, [0, 4, 7, 11]], // Gmaj7
      [52, [0, 4, 7, 10]], // E7
      [54, [0, 3, 7, 10]], // F#m7
      [59, [0, 3, 7, 10]], // Bm7
    ]),
    padInstrument: 'organ',
    padGain: 0.22,
    layers: [
      {
        instrument: 'harp',
        gain: 0.26,
        gateSteps: 2.2,
        echoSteps: 2,
        echoGain: 0.32,
        pattern: [
          71, 74, 78, 83, 86, 83, 78, 74,
          68, 71, 76, 80, 83, 80, 76, 71,
          69, 73, 76, 81, 85, 81, 76, 73,
          66, 69, 73, 78, 81, 78, 73, 69,
        ],
      },
      {
        instrument: 'choir',
        gain: 0.24,
        gateSteps: 4.0,
        echoSteps: 3,
        echoGain: 0.4,
        pattern: [
          83, null, null, 86, null, 88, null, null,
          86, null, null, 83, null, 80, null, null,
          81, null, null, 85, null, 88, null, null,
          85, null, null, 81, null, 78, null, null,
          83, null, null, 86, null, 90, null, null,
          88, null, null, 83, null, 80, null, null,
          81, null, null, 85, null, 81, null, null,
          83, null, null, null, null, null, null, null,
        ],
      },
      {
        instrument: 'bell',
        gain: 0.18,
        gateSteps: 3.4,
        echoSteps: 3,
        echoGain: 0.42,
        pattern: [
          null, null, 90, null, null, null, 86, null,
          null, null, 88, null, null, null, 83, null,
          null, null, 85, null, null, null, 88, null,
          null, null, 81, null, null, null, 85, null,
        ],
      },
    ],
  },

  // 21. Snow — Sparkling alpine celesta + warm lush strings in Ab Major
  Snow: {
    id: 'Snow',
    bpm: 84,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [56, [0, 4, 7, 11]], // Abmaj7
      [51, [0, 4, 7]],     // Eb
      [53, [0, 3, 7, 10]], // Fm7
      [49, [0, 4, 7, 11]], // Dbmaj7
      [56, [0, 4, 7, 11]], // Abmaj7
      [58, [0, 3, 7, 10]], // Bbm7
      [51, [0, 4, 7, 10]], // Eb7
      [56, [0, 4, 7, 11]], // Abmaj7
    ]),
    padInstrument: 'strings',
    padGain: 0.24,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.32,
        gateSteps: 2.8,
        echoSteps: 2,
        echoGain: 0.4,
        pattern: [
          87, null, 92, 91, 87, null, 84, null,
          82, null, 87, 84, 82, null, null, null,
          84, null, 87, 92, 96, null, 92, null,
          89, null, 87, 84, 80, null, null, null,
          87, null, 92, 94, 96, null, 92, 91,
          89, null, 85, null, 82, null, 85, null,
          87, null, 91, null, 94, null, 91, null,
          92, null, null, null, 87, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.22,
        gateSteps: 2.1,
        pattern: [
          68, 72, 75, 80, 75, 72, 75, 80,
          63, 67, 70, 75, 70, 67, 70, 75,
          65, 68, 72, 77, 72, 68, 72, 77,
          61, 65, 68, 73, 68, 65, 68, 73,
        ],
      },
      {
        instrument: 'strings',
        gain: 0.18,
        gateSteps: 4.5,
        pattern: [
          75, null, null, null, 80, null, null, null,
          79, null, null, null, 75, null, null, null,
          77, null, null, null, 80, null, null, null,
          73, null, null, null, 77, null, null, null,
          75, null, null, null, 80, null, null, null,
          77, null, null, null, 73, null, null, null,
          75, null, null, null, 79, null, null, null,
          80, null, null, null, null, null, null, null,
        ],
      },
    ],
    drums: [{ voice: 'shaker', gain: 0.11, pattern: [0.45, 0.2, 0.3, 0.2, 0.45, 0.2, 0.35, 0.2] }],
  },

  // 22. Void — Deep cosmic sub-drones + eerie crystalline chimes in F Locrian
  Void: {
    id: 'Void',
    bpm: 66,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 16,
    chords: makeChords([
      [41, [0, 3, 6, 10]], // Fm7b5
      [44, [0, 3, 7]],     // Abm
      [42, [0, 4, 7, 11]], // Gbmaj7
      [41, [0, 3, 7]],     // Fm
    ]),
    padInstrument: 'pad',
    padGain: 0.24,
    layers: [
      {
        instrument: 'sub_drone',
        gain: 0.36,
        gateSteps: 14,
        pattern: [
          29, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
          32, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
          30, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
          29, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
        ],
      },
      {
        instrument: 'glass_harp',
        gain: 0.24,
        gateSteps: 5.0,
        echoSteps: 5,
        echoGain: 0.52,
        pattern: [
          89, null, null, null, null, 87, null, null,
          null, null, 83, null, null, null, null, null,
          82, null, null, null, null, 85, null, null,
          null, null, 80, null, null, null, null, null,
          89, null, null, null, null, 90, null, null,
          null, null, 87, null, null, null, null, null,
          84, null, null, null, null, 80, null, null,
          null, null, 77, null, null, null, null, null,
        ],
      },
      {
        instrument: 'bell',
        gain: 0.16,
        gateSteps: 6.0,
        echoSteps: 4,
        echoGain: 0.45,
        pattern: [
          null, null, null, null, null, null, null, null,
          77, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
          75, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 23. Cemetery — Melancholic music-box celesta & gothic organ in G harmonic minor
  Cemetery: {
    id: 'Cemetery',
    bpm: 76,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [55, [0, 3, 7]], // Gm
      [51, [0, 4, 7]], // Eb
      [48, [0, 3, 7]], // Cm
      [50, [0, 4, 7]], // D
      [55, [0, 3, 7]], // Gm
      [53, [0, 4, 7]], // F
      [51, [0, 4, 7]], // Eb
      [50, [0, 4, 7]], // D
    ]),
    padInstrument: 'organ',
    padGain: 0.16,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.3,
        gateSteps: 2.5,
        echoSteps: 3,
        echoGain: 0.38,
        pattern: [
          79, null, 82, null, 86, null, 85, null,
          82, null, 79, null, 75, null, null, null,
          72, null, 75, null, 79, null, 75, null,
          78, null, 74, null, 69, null, null, null,
          79, null, 82, null, 86, null, 91, null,
          89, null, 86, null, 81, null, null, null,
          82, null, 79, null, 75, null, 74, null,
          78, null, 74, null, 79, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.2,
        gateSteps: 2.0,
        pattern: [
          55, 62, 67, 62, 55, 62, 67, 62,
          51, 58, 63, 58, 51, 58, 63, 58,
          48, 55, 60, 55, 48, 55, 60, 55,
          50, 57, 62, 57, 50, 57, 66, 57,
        ],
      },
      {
        instrument: 'strings',
        gain: 0.16,
        gateSteps: 6.0,
        pattern: [
          67, null, null, null, null, null, null, null,
          63, null, null, null, null, null, null, null,
          60, null, null, null, null, null, null, null,
          62, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 24. DeadVillage — Wistful lonely flute over solemn E natural minor harp & grieving strings
  DeadVillage: {
    id: 'DeadVillage',
    bpm: 74,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [52, [0, 3, 7]], // Em
      [48, [0, 4, 7]], // C
      [57, [0, 3, 7]], // Am
      [47, [0, 3, 7]], // Bm
      [52, [0, 3, 7]], // Em
      [50, [0, 4, 7]], // D
      [48, [0, 4, 7]], // C
      [47, [0, 3, 7]], // Bm
    ]),
    padInstrument: 'strings',
    padGain: 0.2,
    layers: [
      {
        instrument: 'flute',
        gain: 0.28,
        gateSteps: 3.5,
        pattern: [
          76, null, null, 79, 78, null, 74, null,
          76, null, null, null, 72, null, null, null,
          74, null, null, 76, 72, null, 69, null,
          71, null, null, null, 67, null, null, null,
          76, null, null, 79, 83, null, 79, null,
          78, null, null, null, 74, null, null, null,
          76, null, null, 72, 71, null, 67, null,
          71, null, null, null, 64, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.22,
        gateSteps: 2.5,
        pattern: [
          52, null, 59, null, 64, null, 59, null,
          48, null, 55, null, 60, null, 55, null,
          45, null, 52, null, 57, null, 52, null,
          47, null, 54, null, 59, null, 54, null,
        ],
      },
      {
        instrument: 'bell',
        gain: 0.13,
        gateSteps: 4.5,
        echoSteps: 3,
        echoGain: 0.35,
        pattern: [
          null, null, null, null, null, null, null, null,
          84, null, null, null, null, null, null, null,
          null, null, null, null, null, null, null, null,
          83, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 25. Primordial — Awe-inspiring ancient bells, choir & low sub-drone in D Lydian
  Primordial: {
    id: 'Primordial',
    bpm: 88,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [50, [0, 4, 7, 11]], // Dmaj7
      [52, [0, 4, 7]],     // E (Lydian II)
      [54, [0, 3, 7, 10]], // F#m7
      [50, [0, 4, 7, 11]], // Dmaj7
      [55, [0, 4, 7, 11]], // Gmaj7
      [52, [0, 4, 7]],     // E
      [57, [0, 4, 7, 11]], // Amaj7
      [50, [0, 4, 7, 11]], // Dmaj7
    ]),
    padInstrument: 'pad',
    padGain: 0.22,
    layers: [
      {
        instrument: 'bell',
        gain: 0.3,
        gateSteps: 4.5,
        echoSteps: 3,
        echoGain: 0.48,
        pattern: [
          74, null, null, 81, null, null, 86, null,
          88, null, null, 83, null, null, 80, null,
          81, null, null, 85, null, null, 90, null,
          86, null, null, null, 81, null, null, null,
          83, null, null, 86, null, null, 91, null,
          88, null, null, 83, null, null, 80, null,
          85, null, null, 88, null, null, 93, null,
          86, null, null, null, 74, null, null, null,
        ],
      },
      {
        instrument: 'choir',
        gain: 0.2,
        gateSteps: 6.0,
        pattern: [
          69, null, null, null, null, null, null, null,
          71, null, null, null, null, null, null, null,
          73, null, null, null, null, null, null, null,
          74, null, null, null, null, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.22,
        gateSteps: 2.0,
        pattern: [
          62, 66, 69, 73, 74, 73, 69, 66,
          64, 68, 71, 76, 71, 68, 64, 68,
          66, 69, 73, 78, 73, 69, 66, 69,
          62, 66, 69, 74, 78, 74, 69, 66,
        ],
      },
      {
        instrument: 'sub_drone',
        gain: 0.3,
        gateSteps: 8,
        pattern: [
          38, null, null, null, null, null, null, null,
          40, null, null, null, null, null, null, null,
          42, null, null, null, null, null, null, null,
          38, null, null, null, null, null, null, null,
          43, null, null, null, null, null, null, null,
          40, null, null, null, null, null, null, null,
          45, null, null, null, null, null, null, null,
          38, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 26. Arena — Colosseum war-drums + heroic brass anthem in F minor
  Arena: {
    id: 'Arena',
    bpm: 138,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [53, [0, 3, 7]], // Fm
      [49, [0, 4, 7]], // Db
      [51, [0, 4, 7]], // Eb
      [48, [0, 4, 7]], // C
      [53, [0, 3, 7]], // Fm
      [56, [0, 4, 7]], // Ab
      [51, [0, 4, 7]], // Eb
      [48, [0, 4, 7]], // C
    ]),
    padInstrument: 'strings',
    padGain: 0.16,
    layers: [
      {
        instrument: 'brass',
        gain: 0.35,
        gateSteps: 1.7,
        pattern: [
          77, null, 80, 77, null, 84, null, 80,
          73, null, 77, 80, null, 85, null, 84,
          75, null, 79, 82, null, 87, null, 82,
          84, null, 79, null, 76, null, 79, null,
          77, null, 84, null, 89, null, 87, 84,
          84, null, 80, null, 75, null, 80, null,
          82, null, 79, 75, 79, null, 82, null,
          84, null, 79, null, 76, null, 84, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.38,
        gateSteps: 0.9,
        pattern: [
          41, 41, 53, 41, 41, 48, 53, 48,
          37, 37, 49, 37, 37, 44, 49, 44,
          39, 39, 51, 39, 39, 46, 51, 46,
          36, 36, 48, 36, 40, 43, 48, 43,
        ],
      },
    ],
    drums: [
      { voice: 'war_drum', gain: 0.42, pattern: [1.0, 0, 0, 0.7, 0.95, 0, 0.65, 0.4] },
      { voice: 'kick', gain: 0.36, pattern: [1.0, 0, 0.5, 0.7, 0.95, 0, 0.5, 0.3] },
      { voice: 'snare', gain: 0.32, pattern: [0, 0, 0.9, 0, 0, 0.3, 0.9, 0] },
      { voice: 'hat', gain: 0.2, pattern: [0.65, 0.4, 0.75, 0.4, 0.65, 0.4, 0.85, 0.5] },
    ],
  },

  // 27. Battle — Brisk G minor combat groove with punchy bass & urgent arp
  Battle: {
    id: 'Battle',
    bpm: 134,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [55, [0, 3, 7]], // Gm
      [51, [0, 4, 7]], // Eb
      [53, [0, 4, 7]], // F
      [50, [0, 4, 7]], // D
      [55, [0, 3, 7]], // Gm
      [48, [0, 3, 7]], // Cm
      [51, [0, 4, 7]], // Eb
      [50, [0, 4, 7]], // D
    ]),
    layers: [
      {
        instrument: 'arp',
        gain: 0.28,
        gateSteps: 0.85,
        pattern: [
          67, 70, 74, 79, 74, 70, 74, 79,
          63, 67, 70, 75, 70, 67, 70, 75,
          65, 69, 72, 77, 72, 69, 72, 77,
          62, 66, 69, 74, 78, 74, 69, 66,
        ],
      },
      {
        instrument: 'brass',
        gain: 0.26,
        gateSteps: 1.4,
        pattern: [
          79, null, null, 82, 79, null, 74, null,
          75, null, null, 79, 75, null, 70, null,
          77, null, null, 81, 84, null, 81, null,
          78, null, 74, null, 78, null, 81, null,
          79, null, 82, 86, 82, null, 79, null,
          84, null, 79, 75, 72, null, 75, null,
          79, null, 75, 70, 75, null, 79, null,
          81, null, 78, null, 74, null, 78, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.36,
        gateSteps: 0.9,
        pattern: [
          43, null, 43, 50, 43, null, 46, 43,
          39, null, 39, 46, 39, null, 43, 39,
          41, null, 41, 48, 41, null, 45, 41,
          38, null, 38, 45, 38, null, 42, 45,
        ],
      },
    ],
    drums: [
      { voice: 'kick', gain: 0.38, pattern: [0.95, 0, 0.4, 0.7, 0.9, 0, 0.45, 0] },
      { voice: 'snare', gain: 0.3, pattern: [0, 0, 0.85, 0, 0, 0.25, 0.85, 0] },
      { voice: 'hat', gain: 0.18, pattern: [0.6, 0.35, 0.7, 0.35, 0.6, 0.35, 0.8, 0.45] },
    ],
  },

  // 28. BossDarker — Twin ominous driving synths & abyssal brass in C# Phrygian/minor
  BossDarker: {
    id: 'BossDarker',
    bpm: 148,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [49, [0, 3, 7]], // C#m
      [50, [0, 4, 7]], // D
      [45, [0, 4, 7]], // A
      [44, [0, 4, 7]], // G#
      [49, [0, 3, 7]], // C#m
      [47, [0, 3, 7]], // Bm
      [50, [0, 4, 7]], // D
      [44, [0, 4, 7]], // G#
    ]),
    layers: [
      // Twin Synth Voice A: Driving menacing lead_synth
      {
        instrument: 'lead_synth',
        gain: 0.28,
        gateSteps: 1.4,
        pattern: [
          73, null, 74, 73, null, 68, null, 71,
          74, null, 77, 74, null, 73, null, null,
          69, null, 73, 76, null, 81, null, 80,
          75, null, 80, null, 79, null, 75, null,
          73, null, 76, 80, null, 85, null, 80,
          83, null, 78, 74, null, 78, null, null,
          81, null, 77, 74, null, 77, null, 81,
          80, null, 75, null, 72, null, 75, null,
        ],
      },
      // Twin Synth Voice B: Interlocking descending dark arp
      {
        instrument: 'arp',
        gain: 0.24,
        gateSteps: 0.75,
        pattern: [
          73, 68, 64, 61, 73, 68, 64, 61,
          74, 69, 66, 62, 74, 69, 66, 62,
          69, 64, 61, 57, 69, 64, 61, 57,
          68, 63, 60, 56, 68, 63, 60, 56,
        ],
      },
      {
        instrument: 'brass',
        gain: 0.26,
        gateSteps: 2.2,
        pattern: [
          61, null, null, null, 62, null, null, null,
          62, null, null, null, 61, null, null, null,
          57, null, null, null, 61, null, null, null,
          56, null, null, null, 60, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.42,
        gateSteps: 0.9,
        pattern: [
          37, 37, 49, 37, 37, 44, 37, 40,
          38, 38, 50, 38, 38, 45, 38, 41,
          33, 33, 45, 33, 33, 40, 33, 37,
          32, 32, 44, 32, 36, 39, 44, 39,
        ],
      },
    ],
    drums: [
      { voice: 'war_drum', gain: 0.34, pattern: [1.0, 0, 0, 0.75, 0, 0.5, 0.7, 0] },
      { voice: 'kick', gain: 0.42, pattern: [1.0, 0.4, 0, 0.85, 1.0, 0, 0.7, 0.4] },
      { voice: 'snare', gain: 0.34, pattern: [0, 0, 0.9, 0, 0, 0.4, 0.95, 0] },
      { voice: 'hat', gain: 0.2, pattern: [0.65, 0.5, 0.75, 0.5, 0.65, 0.5, 0.85, 0.6] },
    ],
  },

  // 29. BossTemple — Sacred golden bells & organ colliding with fierce brass in A harmonic minor
  BossTemple: {
    id: 'BossTemple',
    bpm: 136,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [57, [0, 3, 7]], // Am
      [53, [0, 4, 7]], // F
      [50, [0, 3, 7]], // Dm
      [52, [0, 4, 7]], // E
      [57, [0, 3, 7]], // Am
      [55, [0, 4, 7]], // G
      [53, [0, 4, 7]], // F
      [52, [0, 4, 7]], // E
    ]),
    padInstrument: 'organ',
    padGain: 0.16,
    layers: [
      {
        instrument: 'bell',
        gain: 0.26,
        gateSteps: 2.0,
        echoSteps: 2,
        echoGain: 0.35,
        pattern: [
          81, null, 84, 88, 93, null, 88, 84,
          81, null, 84, 89, 88, null, 84, null,
          86, null, 81, 86, 89, null, 86, 81,
          80, null, 83, 88, 92, null, 88, null,
          81, null, 88, 93, 96, null, 93, 88,
          91, null, 86, 83, 79, null, 83, null,
          84, null, 89, 84, 81, null, 84, null,
          83, null, 80, 76, 80, null, 83, null,
        ],
      },
      {
        instrument: 'brass',
        gain: 0.28,
        gateSteps: 1.5,
        pattern: [
          69, null, null, 72, 76, null, 72, null,
          65, null, null, 69, 72, null, 69, null,
          62, null, null, 65, 69, null, 65, null,
          64, null, 68, null, 71, null, 76, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.36,
        gateSteps: 0.9,
        pattern: [
          45, 57, 45, 45, 52, 45, 48, 45,
          41, 53, 41, 41, 48, 41, 45, 41,
          38, 50, 38, 38, 45, 38, 41, 38,
          40, 52, 40, 44, 47, 52, 47, 44,
        ],
      },
    ],
    drums: [
      { voice: 'war_drum', gain: 0.3, pattern: [0.95, 0, 0, 0, 0.85, 0, 0.5, 0] },
      { voice: 'kick', gain: 0.36, pattern: [0.95, 0, 0.45, 0.75, 0.95, 0, 0.5, 0] },
      { voice: 'snare', gain: 0.3, pattern: [0, 0, 0.85, 0, 0, 0.3, 0.9, 0] },
      { voice: 'hat', gain: 0.18, pattern: [0.6, 0.4, 0.7, 0.4, 0.6, 0.4, 0.8, 0.5] },
    ],
  },

  // 30. BossFinalA — Dungeon 5 Boss4 Form 1 Fortress: Heavy majestic march in E minor (138 BPM)
  BossFinalA: {
    id: 'BossFinalA',
    bpm: 138,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [52, [0, 3, 7]], // Em
      [48, [0, 4, 7]], // C
      [50, [0, 4, 7]], // D
      [47, [0, 4, 7]], // B
      [52, [0, 3, 7]], // Em
      [55, [0, 4, 7]], // G
      [57, [0, 3, 7]], // Am
      [47, [0, 4, 7]], // B
    ]),
    padInstrument: 'organ',
    padGain: 0.24,
    layers: [
      // Heavy commanding imperial brass march
      {
        instrument: 'brass',
        gain: 0.36,
        gateSteps: 2.2,
        pattern: [
          76, null, null, 79, 83, null, 79, null,
          84, null, null, 79, 76, null, null, null,
          74, null, null, 78, 81, null, 78, null,
          83, null, 78, null, 75, null, null, null,
          76, null, 83, null, 88, null, 86, 83,
          86, null, 83, null, 79, null, 83, null,
          81, null, 84, 88, 84, null, 81, null,
          83, null, 78, null, 75, null, 78, null,
        ],
      },
      // Majestic string counter-march
      {
        instrument: 'strings',
        gain: 0.22,
        gateSteps: 3.6,
        pattern: [
          64, null, null, null, 67, null, null, null,
          60, null, null, null, 64, null, null, null,
          62, null, null, null, 66, null, null, null,
          59, null, null, null, 63, null, null, null,
          64, null, null, null, 71, null, null, null,
          67, null, null, null, 71, null, null, null,
          69, null, null, null, 72, null, null, null,
          71, null, null, null, 66, null, null, null,
        ],
      },
      // Heavy marching fortress bass
      {
        instrument: 'bass',
        gain: 0.42,
        gateSteps: 1.5,
        pattern: [
          40, null, 40, 47, 40, null, 43, null,
          36, null, 36, 43, 36, null, 40, null,
          38, null, 38, 45, 38, null, 42, null,
          35, null, 35, 42, 35, null, 39, null,
          40, null, 40, 47, 40, null, 43, null,
          43, null, 43, 50, 43, null, 47, null,
          45, null, 45, 52, 45, null, 48, null,
          35, null, 47, null, 39, null, 42, null,
        ],
      },
    ],
    drums: [
      { voice: 'war_drum', gain: 0.46, pattern: [1.0, 0, 0, 0.6, 0.95, 0, 0.75, 0] },
      { voice: 'kick', gain: 0.4, pattern: [1.0, 0, 0, 0.5, 1.0, 0, 0.6, 0] },
      { voice: 'snare', gain: 0.34, pattern: [0, 0, 0.9, 0.25, 0, 0, 0.95, 0.3] },
      { voice: 'hat', gain: 0.18, pattern: [0.6, 0.35, 0.75, 0.35, 0.6, 0.4, 0.8, 0.5] },
    ],
  },

  // 31. BossFinalB — Dungeon 5 Boss4 Form 2 Overdrive (after fakeDeathAt=3)!
  //     Sudden explosive tempo/intensity shift: 138 BPM -> blazing 168 BPM in F# minor!
  BossFinalB: {
    id: 'BossFinalB',
    bpm: 168,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [54, [0, 3, 7]], // F#m
      [50, [0, 4, 7]], // D
      [52, [0, 4, 7]], // E
      [49, [0, 4, 7]], // C#
      [54, [0, 3, 7]], // F#m
      [57, [0, 4, 7]], // A
      [59, [0, 3, 7]], // Bm
      [49, [0, 4, 7]], // C#
    ]),
    layers: [
      // Explosive screaming Form-2 overdrive lead_synth (transposed +2 & hyper-ornamented!)
      {
        instrument: 'lead_synth',
        gain: 0.34,
        gateSteps: 1.5,
        pattern: transpose(
          [
            76, null, 79, 83, 88, 86, 83, 88,
            84, null, 79, 84, 76, null, 79, 84,
            74, null, 78, 81, 86, 83, 81, 86,
            83, null, 78, 75, 83, 87, 90, null,
            76, 83, 88, 91, 88, 91, 95, 91,
            86, null, 83, 86, 79, null, 86, 83,
            81, 84, 88, 93, 93, null, 88, 84,
            87, null, 83, 78, 83, 87, 90, 87,
          ],
          2,
        ),
      },
      {
        instrument: 'brass',
        gain: 0.3,
        gateSteps: 1.6,
        pattern: transpose(
          [
            64, null, null, 67, 71, null, 67, null,
            60, null, null, 64, 67, null, 64, null,
            62, null, null, 66, 69, null, 66, null,
            59, null, 63, null, 66, null, 71, null,
          ],
          2,
        ),
      },
      {
        instrument: 'celesta',
        gain: 0.24,
        gateSteps: 0.9,
        pattern: [
          90, 93, 97, 102, 97, 93, 97, 102,
          86, 90, 93, 98, 93, 90, 93, 98,
          88, 92, 95, 100, 95, 92, 95, 100,
          85, 89, 92, 97, 101, 97, 92, 89,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.44,
        gateSteps: 0.8,
        pattern: [
          42, 54, 42, 42, 54, 42, 49, 42,
          38, 50, 38, 38, 50, 38, 45, 38,
          40, 52, 40, 40, 52, 40, 47, 40,
          37, 49, 37, 37, 49, 37, 44, 37,
          42, 54, 42, 42, 54, 42, 49, 42,
          45, 57, 45, 45, 57, 45, 52, 45,
          47, 59, 47, 47, 59, 47, 54, 47,
          37, 49, 37, 49, 41, 49, 44, 49,
        ],
      },
    ],
    drums: [
      { voice: 'war_drum', gain: 0.36, pattern: [1.0, 0, 0.7, 0, 1.0, 0, 0.8, 0.5] },
      { voice: 'kick', gain: 0.46, pattern: [1.0, 0.5, 0.7, 0.85, 1.0, 0.5, 0.8, 0.6] },
      { voice: 'snare', gain: 0.38, pattern: [0, 0, 0.95, 0.25, 0, 0.5, 1.0, 0.3] },
      { voice: 'hat', gain: 0.24, pattern: [0.85, 0.65, 0.95, 0.65, 0.85, 0.65, 1.0, 0.75] },
    ],
  },

  // 32. BossTrueLast — Snow Peak 8-phase climactic orchestral synth anthem with soaring lead!
  BossTrueLast: {
    id: 'BossTrueLast',
    bpm: 160,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [50, [0, 3, 7]], // Dm
      [46, [0, 4, 7]], // Bb
      [48, [0, 4, 7]], // C
      [50, [0, 4, 7]], // D (transcendental Picardy lift!)
      [55, [0, 4, 7]], // G
      [50, [0, 4, 7]], // D
      [57, [0, 4, 7]], // A
      [50, [0, 4, 7]], // D
    ]),
    padInstrument: 'strings',
    padGain: 0.22,
    layers: [
      // Soaring climactic orchestral synth anthem lead
      {
        instrument: 'lead_synth',
        gain: 0.34,
        gateSteps: 2.2,
        pattern: [
          74, null, 77, 81, null, 86, null, 84,
          82, null, 77, null, 74, null, 77, 81,
          79, null, 84, null, 88, null, 84, null,
          86, null, 81, null, 78, null, 81, 86,
          83, null, 86, 91, null, 95, null, 91,
          86, null, 90, null, 93, null, 86, null,
          85, null, 88, 93, null, 97, null, 93,
          98, null, 93, null, 90, null, 86, null,
        ],
      },
      // Epic vocal choir swells
      {
        instrument: 'choir',
        gain: 0.24,
        gateSteps: 5.5,
        pattern: [
          74, null, null, null, null, null, null, null,
          70, null, null, null, null, null, null, null,
          72, null, null, null, null, null, null, null,
          74, null, null, null, null, null, null, null,
          79, null, null, null, null, null, null, null,
          78, null, null, null, null, null, null, null,
          81, null, null, null, null, null, null, null,
          86, null, null, null, null, null, null, null,
        ],
      },
      // Heroic orchestral brass punch
      {
        instrument: 'brass',
        gain: 0.26,
        gateSteps: 1.8,
        pattern: [
          62, null, 65, 69, null, 65, null, 62,
          58, null, 62, 65, null, 62, null, 58,
          60, null, 64, 67, null, 72, null, 67,
          62, null, 66, 69, null, 74, null, 69,
        ],
      },
      // Radiant snow-peak bells & crystal shimmer
      {
        instrument: 'bell',
        gain: 0.2,
        gateSteps: 1.8,
        echoSteps: 2,
        echoGain: 0.34,
        pattern: [
          86, 89, 93, 98, 93, 89, 93, 98,
          82, 86, 89, 94, 89, 86, 89, 94,
          84, 88, 91, 96, 91, 88, 91, 96,
          86, 90, 93, 98, 93, 90, 93, 98,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.42,
        gateSteps: 0.85,
        pattern: [
          38, 50, 38, 38, 50, 38, 45, 38,
          34, 46, 34, 34, 46, 34, 41, 34,
          36, 48, 36, 36, 48, 36, 43, 36,
          38, 50, 38, 38, 50, 38, 42, 38,
          43, 55, 43, 43, 55, 43, 50, 43,
          38, 50, 38, 38, 50, 38, 45, 38,
          45, 57, 45, 45, 57, 45, 52, 45,
          38, 50, 38, 45, 50, 45, 42, 38,
        ],
      },
    ],
    drums: [
      { voice: 'war_drum', gain: 0.42, pattern: [1.0, 0, 0.5, 0.75, 1.0, 0, 0.65, 0.45] },
      { voice: 'kick', gain: 0.44, pattern: [1.0, 0.35, 0.6, 0.8, 1.0, 0.35, 0.7, 0.5] },
      { voice: 'snare', gain: 0.34, pattern: [0, 0, 0.9, 0, 0, 0.4, 0.95, 0.2] },
      { voice: 'hat', gain: 0.22, pattern: [0.75, 0.5, 0.85, 0.5, 0.75, 0.55, 0.9, 0.65] },
    ],
  },

  // 33. Ending — Nostalgic warm F Major reprise of the Town & Overworld motifs
  Ending: {
    id: 'Ending',
    bpm: 84,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [53, [0, 4, 7, 11]], // Fmaj7
      [60, [0, 4, 7]],     // C
      [50, [0, 3, 7, 10]], // Dm7
      [58, [0, 4, 7, 11]], // Bbmaj7
      [53, [0, 4, 7, 11]], // Fmaj7
      [57, [0, 3, 7, 10]], // Am7
      [55, [0, 3, 7, 10]], // Gm7
      [60, [0, 4, 7]],     // C
    ]),
    padInstrument: 'strings',
    padGain: 0.22,
    layers: [
      {
        // Reprises Town motif (+5 semitones into F major) then Overworld cadence (-2 into F major)!
        instrument: 'flute',
        gain: 0.3,
        gateSteps: 3.0,
        pattern: [
          ...transpose(TOWN_MOTIF_C_32, 5),
          ...transpose(OVERWORLD_MOTIF_G_32, -2),
        ],
      },
      {
        instrument: 'harp',
        gain: 0.24,
        gateSteps: 2.3,
        pattern: [
          65, 69, 72, 76, 72, 69, 72, 77,
          60, 64, 67, 72, 67, 64, 67, 72,
          62, 65, 69, 74, 69, 65, 69, 72,
          70, 74, 77, 81, 77, 74, 77, 81,
        ],
      },
      {
        instrument: 'celesta',
        gain: 0.18,
        gateSteps: 3.2,
        echoSteps: 3,
        echoGain: 0.4,
        pattern: [
          89, null, null, null, 84, null, null, null,
          88, null, null, null, 84, null, null, null,
          86, null, null, null, 81, null, null, null,
          86, null, null, null, 89, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.22,
        gateSteps: 6,
        pattern: [
          41, null, null, null, null, null, null, null,
          48, null, null, null, null, null, null, null,
          38, null, null, null, null, null, null, null,
          46, null, null, null, null, null, null, null,
          41, null, null, null, null, null, null, null,
          45, null, null, null, null, null, null, null,
          43, null, null, null, null, null, null, null,
          48, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 34. EndingTrue — Radiant triumphant G Major sunrise uniting Overworld + Town motifs & choir
  EndingTrue: {
    id: 'EndingTrue',
    bpm: 92,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [55, [0, 4, 7, 11]], // Gmaj7
      [50, [0, 4, 7]],     // D
      [52, [0, 3, 7, 10]], // Em7
      [60, [0, 4, 7, 11]], // Cmaj7
      [55, [0, 4, 7, 11]], // Gmaj7
      [59, [0, 3, 7, 10]], // Bm7
      [60, [0, 4, 7, 11]], // Cmaj7
      [50, [0, 4, 7]],     // D
    ]),
    padInstrument: 'strings',
    padGain: 0.24,
    layers: [
      {
        // Unites Overworld motif (in home G major) + Town motif (+7 semitones into G major)!
        instrument: 'flute',
        gain: 0.3,
        gateSteps: 3.0,
        pattern: [
          ...OVERWORLD_MOTIF_G_32,
          ...transpose(TOWN_MOTIF_C_32, 7),
        ],
      },
      {
        instrument: 'choir',
        gain: 0.22,
        gateSteps: 6.0,
        pattern: [
          79, null, null, null, null, null, null, null,
          78, null, null, null, null, null, null, null,
          76, null, null, null, null, null, null, null,
          79, null, null, null, null, null, null, null,
          83, null, null, null, null, null, null, null,
          81, null, null, null, null, null, null, null,
          84, null, null, null, null, null, null, null,
          86, null, null, null, null, null, null, null,
        ],
      },
      {
        instrument: 'celesta',
        gain: 0.26,
        gateSteps: 3.0,
        echoSteps: 3,
        echoGain: 0.38,
        pattern: [
          91, null, null, 95, null, null, 93, null,
          90, null, null, 86, null, null, null, null,
          88, null, null, 91, null, null, 95, null,
          93, null, null, 98, null, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.24,
        gateSteps: 2.2,
        pattern: [
          67, 71, 74, 78, 74, 71, 74, 79,
          62, 66, 69, 74, 69, 66, 69, 74,
          64, 67, 71, 76, 71, 67, 71, 76,
          60, 64, 67, 72, 67, 64, 67, 72,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.24,
        gateSteps: 6,
        pattern: [
          43, null, null, null, null, null, null, null,
          50, null, null, null, null, null, null, null,
          40, null, null, null, null, null, null, null,
          48, null, null, null, null, null, null, null,
          43, null, null, null, null, null, null, null,
          47, null, null, null, null, null, null, null,
          48, null, null, null, null, null, null, null,
          50, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 35. Credits — Joyful celebratory C Major parade weaving Town + Overworld motifs!
  Credits: {
    id: 'Credits',
    bpm: 116,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [60, [0, 4, 7]], // C
      [55, [0, 4, 7]], // G
      [57, [0, 3, 7]], // Am
      [53, [0, 4, 7]], // F
      [60, [0, 4, 7]], // C
      [55, [0, 4, 7]], // G
      [57, [0, 3, 7]], // Am
      [55, [0, 4, 7]], // G
    ]),
    padInstrument: 'strings',
    padGain: 0.16,
    layers: [
      {
        // First half: beloved Town motif in C; Second half: Overworld adventure motif in C (+5)!
        instrument: 'flute',
        gain: 0.28,
        gateSteps: 2.0,
        pattern: [
          ...TOWN_MOTIF_C_32,
          ...transpose(OVERWORLD_MOTIF_G_32, 5),
        ],
      },
      {
        instrument: 'marimba',
        gain: 0.24,
        gateSteps: 1.3,
        pattern: [
          72, null, 76, 79, 84, null, 79, 76,
          74, null, 79, 83, 79, null, 74, null,
          76, null, 81, 84, 81, null, 76, null,
          77, null, 81, 84, 86, null, 81, null,
          79, null, 84, 88, 84, null, 79, null,
          83, null, 79, 74, 79, null, 83, null,
          81, null, 84, 88, 84, null, 81, null,
          79, null, 83, 86, 84, null, null, null,
        ],
      },
      {
        instrument: 'celesta',
        gain: 0.22,
        gateSteps: 2.2,
        echoSteps: 2,
        echoGain: 0.34,
        pattern: [
          84, null, null, null, 88, null, null, null,
          86, null, null, null, 83, null, null, null,
          84, null, null, null, 88, null, null, null,
          89, null, null, null, 84, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.28,
        gateSteps: 1.8,
        pattern: [
          48, null, 55, null, 48, null, 52, null,
          43, null, 50, null, 43, null, 47, null,
          45, null, 52, null, 45, null, 48, null,
          41, null, 48, null, 41, null, 45, null,
          48, null, 55, null, 48, null, 52, null,
          43, null, 50, null, 43, null, 47, null,
          45, null, 52, null, 45, null, 48, null,
          43, null, 50, null, 47, null, 50, null,
        ],
      },
    ],
    drums: [
      { voice: 'hand_drum', gain: 0.18, pattern: [0.7, 0, 0.35, 0, 0.6, 0, 0.45, 0.2] },
      { voice: 'kick', gain: 0.24, pattern: [0.8, 0, 0, 0, 0.65, 0, 0.4, 0] },
      { voice: 'shaker', gain: 0.16, pattern: [0.35, 0.6, 0.45, 0.7, 0.35, 0.6, 0.45, 0.7] },
    ],
  },
};

export function hasProceduralMusic(clip: MusicClipId): boolean {
  return Boolean(PROCEDURAL_MUSIC_TRACKS[clip]);
}

export function getTrackStepDurationSeconds(track: ProceduralMusicTrackDef): number {
  if (track.exactLoopSeconds && track.exactLoopSeconds > 0) {
    return track.exactLoopSeconds / track.loopSteps;
  }
  return 60 / (track.bpm * track.stepsPerBeat);
}

export function getTrackLoopDurationSeconds(track: ProceduralMusicTrackDef): number {
  return getTrackStepDurationSeconds(track) * track.loopSteps;
}

// ============================================================================
// Melodic Instrument Voice Synthesizers (Bespoke Storybook & Orchestral Synth)
// ============================================================================

function playMusicVoice(
  ctx: BaseAudioContext,
  dest: AudioNode,
  instrument: MusicInstrument,
  midi: number,
  when: number,
  durSec: number,
  gain: number,
): void {
  const freq = clampFreq(midiToHz(midi));
  const safeDur = Math.max(0.04, durSec);
  const peak = clampGain(gain);

  if (instrument === 'celesta') {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    osc1.type = 'sine';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, when);
    osc2.frequency.setValueAtTime(clampFreq(freq * 2), when);

    g1.gain.setValueAtTime(0.0001, when);
    g1.gain.linearRampToValueAtTime(peak, when + 0.006);
    g1.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);

    g2.gain.setValueAtTime(0.0001, when);
    g2.gain.linearRampToValueAtTime(peak * 0.24, when + 0.004);
    g2.gain.exponentialRampToValueAtTime(0.0001, when + safeDur * 0.55);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(dest);
    g2.connect(dest);

    osc1.onended = () => {
      try {
        osc1.disconnect();
        osc2.disconnect();
        g1.disconnect();
        g2.disconnect();
      } catch {
        // ignore
      }
    };
    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + safeDur + 0.03);
    osc2.stop(when + safeDur * 0.6 + 0.03);
    return;
  }

  if (instrument === 'bell') {
    // Resonant metallic bell: fundamental + classic 2.756 inharmonic partial
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    osc1.type = 'sine';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, when);
    osc2.frequency.setValueAtTime(clampFreq(freq * 2.756), when);

    const bellDur = Math.max(0.28, safeDur);
    g1.gain.setValueAtTime(0.0001, when);
    g1.gain.linearRampToValueAtTime(peak * 0.9, when + 0.004);
    g1.gain.exponentialRampToValueAtTime(0.0001, when + bellDur);

    g2.gain.setValueAtTime(0.0001, when);
    g2.gain.linearRampToValueAtTime(peak * 0.34, when + 0.003);
    g2.gain.exponentialRampToValueAtTime(0.0001, when + bellDur * 0.42);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(dest);
    g2.connect(dest);

    osc1.onended = () => {
      try {
        osc1.disconnect();
        osc2.disconnect();
        g1.disconnect();
        g2.disconnect();
      } catch {
        // ignore
      }
    };
    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + bellDur + 0.03);
    osc2.stop(when + bellDur * 0.45 + 0.03);
    return;
  }

  if (instrument === 'marimba' || instrument === 'kalimba') {
    const isKalimba = instrument === 'kalimba';
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const g = ctx.createGain();
    const gOver = ctx.createGain();
    osc.type = 'sine';
    overtone.type = isKalimba ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, when);
    overtone.frequency.setValueAtTime(clampFreq(freq * (isKalimba ? 2.92 : 3.98)), when);

    const bodyDur = Math.min(safeDur, isKalimba ? 0.62 : 0.45);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + bodyDur);

    gOver.gain.setValueAtTime(0.0001, when);
    gOver.gain.linearRampToValueAtTime(peak * (isKalimba ? 0.24 : 0.18), when + 0.002);
    gOver.gain.exponentialRampToValueAtTime(0.0001, when + (isKalimba ? 0.09 : 0.055));

    osc.connect(g);
    overtone.connect(gOver);
    g.connect(dest);
    gOver.connect(dest);

    osc.onended = () => {
      try {
        osc.disconnect();
        overtone.disconnect();
        g.disconnect();
        gOver.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start(when);
    overtone.start(when);
    osc.stop(when + bodyDur + 0.03);
    overtone.stop(when + (isKalimba ? 0.12 : 0.08));
    return;
  }

  if (instrument === 'choir') {
    // Vocal-formant choir: warm sawtooth carrier + gentle vibrato -> parallel vowel formants
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const f1 = ctx.createBiquadFilter();
    const f2 = ctx.createBiquadFilter();
    const mix = ctx.createGain();
    const g = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, when);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.2, when);
    lfoGain.gain.setValueAtTime(Math.max(1.2, freq * 0.006), when);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    // Warm "Ah / Ooh" vocal formant resonances
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(clampFreq(Math.max(480, Math.min(820, freq * 1.15))), when);
    f1.Q.setValueAtTime(3.6, when);

    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(clampFreq(Math.max(1050, Math.min(1650, freq * 2.2))), when);
    f2.Q.setValueAtTime(4.8, when);

    mix.gain.setValueAtTime(0.85, when);

    const attack = Math.min(0.24, safeDur * 0.32);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + attack);
    g.gain.setValueAtTime(peak * 0.88, when + Math.max(attack + 0.02, safeDur * 0.72));
    g.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);

    osc.connect(f1);
    osc.connect(f2);
    f1.connect(mix);
    f2.connect(mix);
    mix.connect(g);
    g.connect(dest);

    osc.onended = () => {
      try {
        osc.disconnect();
        lfo.disconnect();
        lfoGain.disconnect();
        f1.disconnect();
        f2.disconnect();
        mix.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start(when);
    lfo.start(when);
    osc.stop(when + safeDur + 0.04);
    lfo.stop(when + safeDur + 0.04);
    return;
  }

  if (instrument === 'strings' || instrument === 'organ') {
    const isOrgan = instrument === 'organ';
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc1.type = isOrgan ? 'sine' : 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, when);
    osc2.frequency.setValueAtTime(clampFreq(isOrgan ? freq * 2.0 : freq), when);
    if (!isOrgan) {
      osc1.detune.setValueAtTime(-7, when);
      osc2.detune.setValueAtTime(7, when);
    }

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(isOrgan ? 0.9 : 1.0, when);
    filter.frequency.setValueAtTime(
      clampFreq(isOrgan ? Math.min(2600, freq * 3.8) : Math.min(1650, freq * 2.8)),
      when,
    );

    const attack = isOrgan ? Math.min(0.06, safeDur * 0.2) : Math.min(0.32, safeDur * 0.36);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak * (isOrgan ? 0.78 : 0.62), when + attack);
    g.gain.setValueAtTime(
      peak * (isOrgan ? 0.72 : 0.56),
      when + Math.max(attack + 0.02, safeDur * 0.76),
    );
    g.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(dest);

    osc1.onended = () => {
      try {
        osc1.disconnect();
        osc2.disconnect();
        filter.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + safeDur + 0.04);
    osc2.stop(when + safeDur + 0.04);
    return;
  }

  if (instrument === 'brass' || instrument === 'lead_synth') {
    const isLead = instrument === 'lead_synth';
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc1.type = 'sawtooth';
    osc2.type = isLead ? 'square' : 'sawtooth';
    osc1.frequency.setValueAtTime(freq, when);
    osc2.frequency.setValueAtTime(freq, when);
    osc1.detune.setValueAtTime(isLead ? -5 : -6, when);
    osc2.detune.setValueAtTime(isLead ? 5 : 6, when);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(isLead ? 2.4 : 1.8, when);
    filter.frequency.setValueAtTime(clampFreq(freq * (isLead ? 2.0 : 1.4)), when);
    filter.frequency.exponentialRampToValueAtTime(
      clampFreq(freq * (isLead ? 6.0 : 5.2)),
      when + 0.032,
    );
    filter.frequency.exponentialRampToValueAtTime(
      clampFreq(freq * (isLead ? 2.8 : 2.0)),
      when + safeDur,
    );

    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak * (isLead ? 0.56 : 0.65), when + (isLead ? 0.012 : 0.018));
    g.gain.setValueAtTime(
      peak * (isLead ? 0.48 : 0.55),
      when + Math.max(0.025, safeDur * 0.72),
    );
    g.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(dest);

    osc1.onended = () => {
      try {
        osc1.disconnect();
        osc2.disconnect();
        filter.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + safeDur + 0.03);
    osc2.stop(when + safeDur + 0.03);
    return;
  }

  if (instrument === 'glass_harp' || instrument === 'sub_drone') {
    const isSub = instrument === 'sub_drone';
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc1.type = 'sine';
    osc2.type = isSub ? 'triangle' : 'sine';
    osc1.frequency.setValueAtTime(freq, when);
    osc2.frequency.setValueAtTime(clampFreq(isSub ? freq : freq * 2.0), when);
    osc1.detune.setValueAtTime(isSub ? -4 : -3, when);
    osc2.detune.setValueAtTime(isSub ? 4 : 3, when);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(clampFreq(isSub ? 280 : freq * 3.5), when);

    const attack = Math.min(isSub ? 0.45 : 0.16, safeDur * 0.35);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak * (isSub ? 0.85 : 0.7), when + attack);
    g.gain.setValueAtTime(peak * (isSub ? 0.72 : 0.55), when + Math.max(attack + 0.02, safeDur * 0.7));
    g.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(dest);

    osc1.onended = () => {
      try {
        osc1.disconnect();
        osc2.disconnect();
        filter.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + safeDur + 0.04);
    osc2.stop(when + safeDur + 0.04);
    return;
  }

  if (instrument === 'drip') {
    // Subterranean water droplet upward pitch chirp
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const dropDur = Math.min(0.11, safeDur);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(clampFreq(freq * 0.72), when);
    osc.frequency.exponentialRampToValueAtTime(clampFreq(freq * 1.48), when + dropDur);

    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dropDur);

    osc.connect(g);
    g.connect(dest);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start(when);
    osc.stop(when + dropDur + 0.02);
    return;
  }

  // Harp, Oud, Pizzicato, Flute, Pad, Bass, Arp
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const g = ctx.createGain();
  filter.type = 'lowpass';

  if (instrument === 'oud') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(clampFreq(freq * 1.008), when);
    osc.frequency.exponentialRampToValueAtTime(freq, when + 0.025);
    filter.Q.setValueAtTime(2.6, when);
    filter.frequency.setValueAtTime(clampFreq(freq * 6.0), when);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(freq * 1.5), when + Math.min(safeDur, 0.36));
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak * 0.72, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);
  } else if (instrument === 'pizzicato') {
    const pluckDur = Math.min(safeDur, 0.24);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(clampFreq(freq * 1.015), when);
    osc.frequency.exponentialRampToValueAtTime(freq, when + 0.018);
    filter.frequency.setValueAtTime(clampFreq(freq * 4.2), when);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(freq * 1.3), when + pluckDur);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, when + pluckDur);
  } else if (instrument === 'harp') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, when);
    filter.frequency.setValueAtTime(clampFreq(freq * 4.5), when);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(freq * 1.4), when + safeDur);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);
  } else if (instrument === 'flute') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, when);
    filter.frequency.setValueAtTime(clampFreq(freq * 3.0), when);
    const attack = Math.min(0.055, safeDur * 0.3);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + attack);
    g.gain.setValueAtTime(peak * 0.88, when + Math.max(attack + 0.01, safeDur * 0.75));
    g.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);
  } else if (instrument === 'pad') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, when);
    filter.frequency.setValueAtTime(clampFreq(Math.min(1300, freq * 2.5)), when);
    const attack = Math.min(0.32, safeDur * 0.35);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + attack);
    g.gain.setValueAtTime(peak * 0.85, when + Math.max(attack + 0.02, safeDur * 0.72));
    g.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);
  } else if (instrument === 'bass') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, when);
    filter.frequency.setValueAtTime(clampFreq(freq * 4.2), when);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(freq * 1.6), when + safeDur);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);
  } else {
    // arp
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, when);
    filter.frequency.setValueAtTime(clampFreq(freq * 5.0), when);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(freq * 1.5), when + safeDur);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + safeDur);
  }

  osc.connect(filter);
  filter.connect(g);
  g.connect(dest);

  osc.onended = () => {
    try {
      osc.disconnect();
      filter.disconnect();
      g.disconnect();
    } catch {
      // ignore
    }
  };

  osc.start(when);
  osc.stop(when + safeDur + 0.035);
}

function playDrumVoice(
  ctx: BaseAudioContext,
  dest: AudioNode,
  voice: DrumVoice,
  when: number,
  gain: number,
): void {
  const peak = clampGain(gain);

  if (voice === 'kick') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.11);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.14);
    osc.connect(g);
    g.connect(dest);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start(when);
    osc.stop(when + 0.16);
    return;
  }

  if (voice === 'hand_drum') {
    // Warm wooden conga/bongo hand-percussion
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(245, when);
    osc.frequency.exponentialRampToValueAtTime(138, when + 0.075);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.11);
    osc.connect(g);
    g.connect(dest);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start(when);
    osc.stop(when + 0.13);
    return;
  }

  if (voice === 'war_drum') {
    // Deep booming taiko / colosseum war-drum
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(112, when);
    osc.frequency.exponentialRampToValueAtTime(40, when + 0.24);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.3);
    osc.connect(g);
    g.connect(dest);

    const bank = getSharedNoiseBank(ctx);
    const skin = ctx.createBufferSource();
    skin.buffer = bank.pink;
    skin.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, when);
    filter.frequency.exponentialRampToValueAtTime(140, when + 0.16);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, when);
    ng.gain.linearRampToValueAtTime(peak * 0.45, when + 0.004);
    ng.gain.exponentialRampToValueAtTime(0.0001, when + 0.18);
    skin.connect(filter);
    filter.connect(ng);
    ng.connect(dest);

    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
        skin.disconnect();
        filter.disconnect();
        ng.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start(when);
    skin.start(when);
    osc.stop(when + 0.32);
    skin.stop(when + 0.2);
    return;
  }

  if (voice === 'clank') {
    // Funky Junkyard metallic scrap clang
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g = ctx.createGain();
    osc1.type = 'square';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(680, when);
    osc2.frequency.setValueAtTime(1145, when);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1950, when);
    filter.Q.setValueAtTime(3.2, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak * 0.65, when + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(dest);
    osc1.onended = () => {
      try {
        osc1.disconnect();
        osc2.disconnect();
        filter.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + 0.11);
    osc2.stop(when + 0.11);
    return;
  }

  const bank = getSharedNoiseBank(ctx);
  const src = ctx.createBufferSource();
  src.buffer = voice === 'snare' ? bank.pink : bank.white;
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  const g = ctx.createGain();

  if (voice === 'snare') {
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, when);
    filter.Q.setValueAtTime(0.9, when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.11);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
    src.start(when);
    src.stop(when + 0.13);
    return;
  }

  // hat / shaker
  filter.type = voice === 'hat' ? 'highpass' : 'bandpass';
  filter.frequency.setValueAtTime(voice === 'hat' ? 6800 : 4800, when);
  filter.Q.setValueAtTime(voice === 'hat' ? 0.8 : 2.2, when);
  const dur = voice === 'hat' ? 0.045 : 0.055;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(peak, when + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(dest);
  src.onended = () => {
    try {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
    } catch {
      // ignore
    }
  };
  src.start(when);
  src.stop(when + dur + 0.02);
}

// ============================================================================
// ProceduralMusic Scheduler & Phase-Locked Multi-Stem Crossfade Controller
// ============================================================================

interface ActiveTrackRunner {
  readonly clip: MusicClipId;
  readonly track: ProceduralMusicTrackDef;
  readonly gainNode: GainNode;
  readonly stemGains: Map<number, GainNode>;
  readonly stemTargets: Map<number, number>;
  stepIndex: number;
  nextStepTime: number;
  fadingOut: boolean;
  fadeEndTime: number;
}

const SCHEDULER_INTERVAL_MS = 40;
const LOOKAHEAD_SECONDS = 0.14;

export class ProceduralMusic {
  private ctx: BaseAudioContext | null = null;
  private outputNode: AudioNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;

  private activeRunner: ActiveTrackRunner | null = null;
  private fadingRunners: ActiveTrackRunner[] = [];
  private timerId: ReturnType<typeof setInterval> | null = null;

  private currentClip: MusicClipId | null = null;
  private townStems: TownStemStates = computeTownStemStates(0, false);
  private raceProgress = 0;
  private raceIntensity = 1;
  private slowMotionFactor = 0; // 0 = normal, 1 = full slow-mo
  private lastStemRampSeconds = 0;
  private disposed = false;

  /** Attach a live Web Audio context & destination node once AudioEngine unlocks. */
  public attachContext(ctx: BaseAudioContext, destination: AudioNode): void {
    if (this.disposed) return;
    if (this.ctx === ctx && this.outputNode === destination) return;

    this.stopAllImmediate();
    this.ctx = ctx;
    this.outputNode = destination;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(this.computeFilterCutoff(), ctx.currentTime);
    filter.Q.setValueAtTime(0.7, ctx.currentTime);
    filter.connect(destination);
    this.musicFilter = filter;

    if (this.currentClip) {
      const clipToResume = this.currentClip;
      this.currentClip = null;
      this.play(clipToResume, 0.35);
    }
  }

  public getCurrentClip(): MusicClipId | null {
    return this.currentClip;
  }

  public getTownStemStates(): TownStemStates {
    return { ...this.townStems };
  }

  public getTownLayerCount(): number {
    return countActiveTownStems(this.townStems);
  }

  public getRaceProgress(): number {
    return this.raceProgress;
  }

  public getRaceIntensity(): number {
    return this.raceIntensity;
  }

  public getActiveStepIndex(): number {
    return this.activeRunner?.stepIndex ?? 0;
  }

  public getLastStemRampSeconds(): number {
    return this.lastStemRampSeconds;
  }

  public getActiveStemGainTargets(): Readonly<Record<number, number>> {
    const out: Record<number, number> = {};
    if (this.activeRunner) {
      for (const [stemIdx, target] of this.activeRunner.stemTargets) {
        out[stemIdx] = target;
      }
      return out;
    }
    if (this.currentClip === 'Town') {
      for (let i = 1; i <= 6; i++) {
        out[i] = this.isStemActive('Town', i) ? 1.0 : 0.0001;
      }
    } else if (this.currentClip === 'Race') {
      for (let i = 1; i <= 5; i++) {
        out[i] = this.isStemActive('Race', i) ? 1.0 : 0.0001;
      }
    }
    return out;
  }

  /**
   * Wave 2 6-stem Town progression: smoothly ramps individual stem gains over 0.6s
   * without resetting loop phase (`TownA`..`TownE` + independent `TownSing` for Bard).
   */
  public setTownProgression(freedNpcCount: number, bardFreed: boolean): void {
    this.townStems = computeTownStemStates(freedNpcCount, bardFreed);
    if (this.activeRunner && this.activeRunner.clip === 'Town' && !this.activeRunner.fadingOut) {
      this.rampActiveStems(TOWN_LAYER_CROSSFADE_SECONDS);
    }
  }

  /** Backward-compatible 1..6 Town layer count setter (smooth 0.6s phase-locked stem ramp). */
  public setTownLayerCount(count: number): void {
    this.townStems = computeTownStemStatesFromLayerCount(count);
    if (this.activeRunner && this.activeRunner.clip === 'Town' && !this.activeRunner.fadingOut) {
      this.rampActiveStems(TOWN_LAYER_CROSSFADE_SECONDS);
    }
  }

  /**
   * Wave 2 5-tier Race progression from normalized progress ratio `0..1`:
   * `0.0..0.2 -> 1`, `0.2..0.4 -> 2`, `0.4..0.6 -> 3`, `0.6..0.8 -> 4`, `>=0.8 -> 5`.
   * Smoothly ramps Race tier stems without breaking the exact `2.7247s` quantization!
   */
  public setRaceProgress(progressRatio: number): void {
    this.raceProgress = clamp01(progressRatio);
    this.raceIntensity = computeRaceTierFromProgress(this.raceProgress);
    if (this.activeRunner && this.activeRunner.clip === 'Race' && !this.activeRunner.fadingOut) {
      this.rampActiveStems(RACE_TIER_CROSSFADE_SECONDS);
    }
  }

  /** Dynamically scales quantized 2.7247s Race loop intensity from 1 to 5. */
  public setRaceIntensity(intensity: number): void {
    const clamped = Math.max(1, Math.min(5, Math.round(intensity)));
    this.raceIntensity = clamped;
    this.raceProgress = clamped <= 1 ? 0 : (clamped - 1) * 0.2;
    if (this.activeRunner && this.activeRunner.clip === 'Race' && !this.activeRunner.fadingOut) {
      this.rampActiveStems(RACE_TIER_CROSSFADE_SECONDS);
    }
  }

  /** Smoothly sweeps the music lowpass filter for Slow-Mo / hitstop atmosphere. */
  public setSlowMotionFactor(factor: number): void {
    this.slowMotionFactor = Math.max(0, Math.min(1, factor));
    if (!this.ctx || !this.musicFilter) return;
    const now = this.ctx.currentTime;
    try {
      this.musicFilter.frequency.setTargetAtTime(this.computeFilterCutoff(), now, 0.08);
      this.musicFilter.Q.setTargetAtTime(0.7 + this.slowMotionFactor * 1.1, now, 0.08);
    } catch {
      // ignore on closed contexts
    }
  }

  private computeFilterCutoff(): number {
    // 18000 Hz at normal speed -> ~720 Hz during full slow-mo
    return 18000 * Math.pow(720 / 18000, this.slowMotionFactor);
  }

  private getStemCountForClip(clip: MusicClipId): number {
    if (clip === 'Town') return 6;
    if (clip === 'Race') return 5;
    return 1;
  }

  private isStemActive(clip: MusicClipId, stemIndex: number): boolean {
    if (clip === 'Town') {
      const stemId = TOWN_STEM_IDS[stemIndex - 1];
      return stemId ? this.townStems[stemId] : false;
    }
    if (clip === 'Race') {
      return stemIndex <= this.raceIntensity;
    }
    return true;
  }

  private rampActiveStems(rampSeconds: number): void {
    const runner = this.activeRunner;
    if (!runner || !this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = Math.max(0.02, rampSeconds);
    let rampedAny = false;

    for (const [stemIdx, stemGain] of runner.stemGains) {
      const target = this.isStemActive(runner.clip, stemIdx) ? 1.0 : 0.0001;
      const prevTarget = runner.stemTargets.get(stemIdx);
      if (prevTarget === target) continue;
      runner.stemTargets.set(stemIdx, target);
      rampedAny = true;

      try {
        const cur = Math.max(0.0001, Math.min(1.0, stemGain.gain.value));
        stemGain.gain.cancelScheduledValues(now);
        stemGain.gain.setValueAtTime(cur, now);
        stemGain.gain.linearRampToValueAtTime(target, now + dur);
      } catch {
        // ignore on closed/mocked contexts
      }
    }

    if (rampedAny) {
      this.lastStemRampSeconds = dur;
    }
  }

  public play(clip: MusicClipId, crossfadeSeconds?: number): void {
    if (this.disposed) return;
    const manifestEntry = MUSIC_MANIFEST[clip];
    const fadeSec = Math.max(0.05, crossfadeSeconds ?? manifestEntry.crossfadeSeconds);

    if (this.currentClip === clip && this.activeRunner && !this.activeRunner.fadingOut) {
      return;
    }

    this.currentClip = clip;

    // Headless / pre-unlock mode: remember clip without creating timers
    if (!this.ctx || !this.musicFilter) {
      return;
    }

    const now = this.ctx.currentTime;
    if (this.activeRunner) {
      this.fadeOutRunner(this.activeRunner, now, fadeSec);
      this.fadingRunners.push(this.activeRunner);
      this.activeRunner = null;
    }

    const track = PROCEDURAL_MUSIC_TRACKS[clip];
    const gainNode = this.ctx.createGain();
    const targetVol = manifestEntry.volume;
    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.linearRampToValueAtTime(clampGain(targetVol), now + fadeSec);
    gainNode.connect(this.musicFilter);

    const stemCount = this.getStemCountForClip(clip);
    const stemGains = new Map<number, GainNode>();
    const stemTargets = new Map<number, number>();
    for (let stemIdx = 1; stemIdx <= stemCount; stemIdx++) {
      const stemGain = this.ctx.createGain();
      const target = this.isStemActive(clip, stemIdx) ? 1.0 : 0.0001;
      stemGain.gain.setValueAtTime(target, now);
      stemGain.connect(gainNode);
      stemGains.set(stemIdx, stemGain);
      stemTargets.set(stemIdx, target);
    }

    this.activeRunner = {
      clip,
      track,
      gainNode,
      stemGains,
      stemTargets,
      stepIndex: 0,
      nextStepTime: now + 0.04,
      fadingOut: false,
      fadeEndTime: 0,
    };

    this.ensureSchedulerRunning();
  }

  public stop(fadeOutSeconds = 0.6): void {
    this.currentClip = null;
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const fadeSec = Math.max(0.03, fadeOutSeconds);
    if (this.activeRunner) {
      this.fadeOutRunner(this.activeRunner, now, fadeSec);
      this.fadingRunners.push(this.activeRunner);
      this.activeRunner = null;
    }
  }

  private fadeOutRunner(runner: ActiveTrackRunner, now: number, fadeSec: number): void {
    runner.fadingOut = true;
    runner.fadeEndTime = now + fadeSec + 0.05;
    try {
      const currentVal = Math.max(0.0001, runner.gainNode.gain.value);
      runner.gainNode.gain.cancelScheduledValues(now);
      runner.gainNode.gain.setValueAtTime(currentVal, now);
      runner.gainNode.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
    } catch {
      // ignore
    }
  }

  private disconnectRunner(runner: ActiveTrackRunner): void {
    for (const stemGain of runner.stemGains.values()) {
      try {
        stemGain.disconnect();
      } catch {
        // ignore
      }
    }
    try {
      runner.gainNode.disconnect();
    } catch {
      // ignore
    }
  }

  private ensureSchedulerRunning(): void {
    if (this.timerId !== null || this.disposed || !this.ctx) return;
    this.timerId = setInterval(() => {
      this.tickScheduler();
    }, SCHEDULER_INTERVAL_MS);
    this.tickScheduler();
  }

  private stopScheduler(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private tickScheduler(): void {
    if (!this.ctx || this.disposed) {
      this.stopScheduler();
      return;
    }
    const now = this.ctx.currentTime;

    // Clean up finished fading runners
    if (this.fadingRunners.length > 0) {
      const remaining: ActiveTrackRunner[] = [];
      for (const runner of this.fadingRunners) {
        if (now >= runner.fadeEndTime) {
          this.disconnectRunner(runner);
        } else {
          this.scheduleRunnerSteps(runner, now);
          remaining.push(runner);
        }
      }
      this.fadingRunners = remaining;
    }

    if (this.activeRunner) {
      this.scheduleRunnerSteps(this.activeRunner, now);
    }

    if (!this.activeRunner && this.fadingRunners.length === 0) {
      this.stopScheduler();
    }
  }

  private scheduleRunnerSteps(runner: ActiveTrackRunner, now: number): void {
    if (!this.ctx) return;
    const stepSec = getTrackStepDurationSeconds(runner.track);

    // Prevent runaway catch-up if tab was backgrounded
    if (runner.nextStepTime < now - 0.35) {
      runner.nextStepTime = now + 0.03;
    }

    const horizon = now + LOOKAHEAD_SECONDS;
    let safetySteps = 0;
    while (runner.nextStepTime < horizon && safetySteps < 8) {
      this.scheduleStep(runner, runner.stepIndex, runner.nextStepTime, stepSec);
      runner.stepIndex = (runner.stepIndex + 1) % runner.track.loopSteps;
      runner.nextStepTime += stepSec;
      safetySteps++;
    }
  }

  private getStemDestination(runner: ActiveTrackRunner, stemIndex: number): AudioNode {
    return runner.stemGains.get(stemIndex) ?? runner.stemGains.get(1) ?? runner.gainNode;
  }

  private scheduleStep(
    runner: ActiveTrackRunner,
    step: number,
    when: number,
    stepSec: number,
  ): void {
    if (!this.ctx) return;
    const { track } = runner;

    // 1. Harmonic chord pad / accompaniment (routed into its phase-locked stem GainNode)
    if (track.chords.length > 0 && step % track.chordSteps === 0) {
      const padStem = track.padMinLayer ?? 1;
      const padDest = this.getStemDestination(runner, padStem);
      const chordIdx = Math.floor(step / track.chordSteps) % track.chords.length;
      const chord = track.chords[chordIdx];
      const padInst = track.padInstrument ?? 'pad';
      const padVol = (track.padGain ?? 0.14) / Math.max(1, Math.sqrt(chord.length));
      const padDur = stepSec * track.chordSteps * 0.96;
      for (const midi of chord) {
        playMusicVoice(this.ctx, padDest, padInst, midi, when, padDur, padVol);
      }
    }

    // 2. Melodic & bass layers (each routed into its phase-locked stem GainNode)
    for (const layer of track.layers) {
      if (layer.pattern.length === 0) continue;
      const midi = layer.pattern[step % layer.pattern.length];
      if (midi === null || midi === undefined) continue;

      const stemIdx = layer.minLayer ?? 1;
      const dest = this.getStemDestination(runner, stemIdx);
      const noteDur = stepSec * (layer.gateSteps ?? 1.5);
      playMusicVoice(this.ctx, dest, layer.instrument, midi, when, noteDur, layer.gain);

      if (layer.echoSteps && layer.echoGain && layer.echoGain > 0) {
        const echoWhen = when + layer.echoSteps * stepSec;
        playMusicVoice(
          this.ctx,
          dest,
          layer.instrument,
          midi,
          echoWhen,
          noteDur * 0.85,
          layer.gain * layer.echoGain,
        );
      }
    }

    // 3. Rhythmic percussion layers
    if (track.drums) {
      for (const drum of track.drums) {
        if (drum.pattern.length === 0) continue;
        const velocity = drum.pattern[step % drum.pattern.length];
        if (!velocity || velocity <= 0) continue;

        const stemIdx = drum.minLayer ?? 1;
        const dest = this.getStemDestination(runner, stemIdx);
        playDrumVoice(this.ctx, dest, drum.voice, when, drum.gain * velocity);
      }
    }
  }

  private stopAllImmediate(): void {
    this.stopScheduler();
    if (this.activeRunner) {
      this.disconnectRunner(this.activeRunner);
      this.activeRunner = null;
    }
    for (const runner of this.fadingRunners) {
      this.disconnectRunner(runner);
    }
    this.fadingRunners = [];
    if (this.musicFilter) {
      try {
        this.musicFilter.disconnect();
      } catch {
        // ignore
      }
      this.musicFilter = null;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.currentClip = null;
    this.stopAllImmediate();
    this.ctx = null;
    this.outputNode = null;
  }
}

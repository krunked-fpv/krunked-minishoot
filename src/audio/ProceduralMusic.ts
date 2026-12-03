import { RACE_MUSIC_LOOP_SECONDS, type MusicClipId } from '../contracts';
import { getSharedNoiseBank, midiToHz } from './ProceduralSfx';
import { MUSIC_MANIFEST, TOWN_MUSIC_LOOP_SECONDS } from './soundManifest';

export type MusicInstrument =
  | 'harp'
  | 'celesta'
  | 'marimba'
  | 'flute'
  | 'pad'
  | 'bass'
  | 'brass'
  | 'arp';

export type DrumVoice = 'kick' | 'snare' | 'hat' | 'shaker';

export interface ProceduralMusicVoiceLayer {
  readonly instrument: MusicInstrument;
  /** Minimum dynamic layer count required for this lane to play (used by Town 1..6 and Race 1..5). */
  readonly minLayer?: number;
  /** Gain scalar (0..1) relative to track volume. */
  readonly gain: number;
  /** Semitone/MIDI notes indexed by step % pattern.length (null = rest). */
  readonly pattern: readonly (number | null)[];
  /** Note length in steps. */
  readonly gateSteps?: number;
  /** Optional subtle echo repeat delay in steps (great for Cave/Temple/Town Sing Echoes). */
  readonly echoSteps?: number;
  readonly echoGain?: number;
}

export interface ProceduralMusicDrumLayer {
  readonly voice: DrumVoice;
  readonly minLayer?: number;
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
  /** Warm chord progression played on pad/harp every `chordSteps` steps. */
  readonly chordSteps: number;
  readonly chords: readonly (readonly number[])[];
  readonly padInstrument?: 'pad' | 'harp' | 'celesta';
  readonly padGain?: number;
  readonly padMinLayer?: number;
  readonly layers: readonly ProceduralMusicVoiceLayer[];
  readonly drums?: readonly ProceduralMusicDrumLayer[];
}

function clampFreq(hz: number): number {
  return Math.max(20, Math.min(18000, hz));
}

function clampGain(g: number): number {
  return Math.max(0.0001, Math.min(1.5, g));
}

/** Convenience helper to transpose a relative scale-step pattern cleanly. */
function transpose(notes: readonly (number | null)[], offset: number): readonly (number | null)[] {
  return notes.map((n) => (n === null ? null : n + offset));
}

/** Expand chord triads/sevenths across an array of roots & intervals. */
function makeChords(specs: readonly [number, readonly number[]][]): readonly (readonly number[])[] {
  return specs.map(([root, intervals]) => intervals.map((i) => root + i));
}

// ============================================================================
// All 35 Distinct Procedural Music Tracks (100% MusicClipId Coverage)
// ============================================================================

export const PROCEDURAL_MUSIC_TRACKS: Record<MusicClipId, ProceduralMusicTrackDef> = {
  // 1. TitleScreen — Dreamy harp & celesta in F Major / Lydian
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
    padInstrument: 'pad',
    padGain: 0.16,
    layers: [
      {
        instrument: 'harp',
        gain: 0.28,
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
        gain: 0.3,
        gateSteps: 3.0,
        echoSteps: 3,
        echoGain: 0.35,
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

  // 2. Town — Exact 36.09s buoyant storybook melody with 1..6 NPC rescue layers!
  Town: {
    id: 'Town',
    bpm: 106.4,
    stepsPerBeat: 2,
    loopSteps: 128,
    exactLoopSeconds: TOWN_MUSIC_LOOP_SECONDS, // 36.09s exact retail cycle
    chordSteps: 8,
    chords: makeChords([
      [60, [0, 4, 7]], // C
      [55, [0, 4, 7]], // G
      [57, [0, 3, 7]], // Am
      [53, [0, 4, 7]], // F
      [60, [0, 4, 7]], // C
      [53, [0, 4, 7]], // F
      [50, [0, 3, 7]], // Dm
      [55, [0, 4, 7]], // G
      [60, [0, 4, 7]], // C
      [52, [0, 3, 7]], // Em
      [53, [0, 4, 7]], // F
      [55, [0, 4, 7]], // G
      [57, [0, 3, 7]], // Am
      [53, [0, 4, 7]], // F
      [55, [0, 4, 7]], // G
      [60, [0, 4, 7]], // C
    ]),
    padInstrument: 'pad',
    padGain: 0.14,
    padMinLayer: 6,
    layers: [
      // Layer 1 (Town A): Cozy walking bass & warm marimba pulse
      {
        instrument: 'bass',
        minLayer: 1,
        gain: 0.28,
        gateSteps: 1.8,
        pattern: [
          48, null, 55, null, 48, null, 52, null,
          43, null, 50, null, 43, null, 47, null,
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
          41, null, 48, null, 41, null, 45, null,
          43, null, 50, null, 47, null, 50, null,
          48, null, 52, null, 48, null, null, null,
        ],
      },
      {
        instrument: 'marimba',
        minLayer: 1,
        gain: 0.24,
        gateSteps: 1.0,
        pattern: [
          null, 64, null, 67, null, 64, null, 67,
          null, 62, null, 67, null, 62, null, 67,
          null, 64, null, 69, null, 64, null, 69,
          null, 65, null, 69, null, 65, null, 69,
          null, 64, null, 67, null, 64, null, 67,
          null, 65, null, 69, null, 65, null, 69,
          null, 62, null, 65, null, 62, null, 65,
          null, 62, null, 67, null, 62, null, 67,
        ],
      },
      // Layer 2 (Town B): Buoyant storybook main melody
      {
        instrument: 'flute',
        minLayer: 2,
        gain: 0.28,
        gateSteps: 2.2,
        pattern: [
          72, null, 76, null, 79, null, 76, 74,
          74, null, 71, null, 67, null, null, null,
          72, null, 76, null, 81, null, 79, 76,
          77, null, 72, null, 69, null, null, null,
          76, null, 79, null, 84, null, 81, 79,
          77, null, 81, null, 77, null, 76, null,
          74, null, 77, null, 76, null, 74, null,
          79, null, null, null, 74, null, null, null,
          76, null, 79, null, 84, null, 83, 79,
          79, null, 76, null, 71, null, null, null,
          72, null, 77, null, 81, null, 79, 77,
          79, null, 74, null, 71, null, null, null,
          72, null, 76, null, 81, null, 84, null,
          81, null, 77, null, 72, null, 74, null,
          76, null, 79, null, 74, null, 71, null,
          72, null, null, null, null, null, null, null,
        ],
      },
      // Layer 3 (Town C): Plucked harp counter-arpeggio
      {
        instrument: 'harp',
        minLayer: 3,
        gain: 0.22,
        gateSteps: 1.5,
        pattern: [
          67, 72, 76, 72, 67, 72, 76, 79,
          67, 71, 74, 71, 67, 71, 74, 79,
          69, 72, 76, 72, 69, 72, 76, 81,
          69, 72, 77, 72, 69, 72, 77, 81,
        ],
      },
      // Layer 5 (Town Sing): Expressive warm harmony line
      {
        instrument: 'flute',
        minLayer: 5,
        gain: 0.2,
        gateSteps: 3.0,
        pattern: [
          76, null, null, null, 84, null, null, null,
          83, null, null, null, 79, null, null, null,
          81, null, null, null, 84, null, null, null,
          81, null, null, null, 77, null, null, null,
          79, null, null, null, 88, null, null, null,
          86, null, null, null, 81, null, null, null,
          81, null, null, null, 77, null, null, null,
          83, null, null, null, 79, null, null, null,
        ],
      },
      // Layer 6 (Town Sing Echoes): Shimmering celesta echo harmonies
      {
        instrument: 'celesta',
        minLayer: 6,
        gain: 0.22,
        gateSteps: 2.5,
        echoSteps: 2,
        echoGain: 0.42,
        pattern: [
          null, null, 84, null, null, null, 88, null,
          null, null, 86, null, null, null, 83, null,
          null, null, 84, null, null, null, 88, null,
          null, null, 89, null, null, null, 84, null,
        ],
      },
    ],
    drums: [
      // Layer 4 (Town D): Cozy light shaker & soft wooden pulse
      {
        voice: 'shaker',
        minLayer: 4,
        gain: 0.14,
        pattern: [0.4, 0.25, 0.75, 0.25, 0.45, 0.25, 0.8, 0.3],
      },
      {
        voice: 'kick',
        minLayer: 4,
        gain: 0.16,
        pattern: [0.65, 0, 0, 0, 0.45, 0, 0, 0],
      },
    ],
  },

  // 3. Overworld — Adventurous Green meadow flute, marimba & bouncy bass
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
    padInstrument: 'pad',
    padGain: 0.11,
    layers: [
      {
        instrument: 'flute',
        gain: 0.3,
        gateSteps: 2.0,
        pattern: [
          74, null, 79, null, 81, 83, 81, 79,
          78, null, 74, null, 78, null, 81, null,
          79, null, 76, null, 79, 81, 79, 76,
          72, null, 76, null, 79, null, null, null,
          74, null, 79, null, 83, null, 86, 83,
          84, null, 79, null, 76, null, 79, null,
          81, null, 79, 76, 74, null, 76, null,
          78, null, 81, null, 74, null, null, null,
        ],
      },
      {
        instrument: 'marimba',
        gain: 0.26,
        gateSteps: 1.0,
        pattern: [
          67, 71, 74, 71, 67, 71, 74, 71,
          66, 69, 74, 69, 66, 69, 74, 69,
          64, 67, 71, 67, 64, 67, 71, 67,
          60, 64, 67, 64, 60, 64, 67, 72,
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
      { voice: 'kick', gain: 0.24, pattern: [0.8, 0, 0, 0, 0.6, 0, 0.4, 0] },
      { voice: 'shaker', gain: 0.16, pattern: [0.3, 0.6, 0.4, 0.7, 0.3, 0.6, 0.4, 0.7] },
    ],
  },

  // 4. Cave — Crystalline echoing subterranean pads & droplets in D Dorian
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
    padGain: 0.24,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.3,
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
        instrument: 'bass',
        gain: 0.24,
        gateSteps: 8,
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
    padInstrument: 'pad',
    padGain: 0.13,
    layers: [
      {
        instrument: 'arp',
        gain: 0.26,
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
        gain: 0.25,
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

  // 6. Temple — Radiant sacred chimes in A Lydian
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
      [59, [0, 4, 7]], // B
      [56, [0, 3, 7, 10]], // G#m7
      [57, [0, 4, 7, 11]], // Amaj7
    ]),
    padInstrument: 'pad',
    padGain: 0.22,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.32,
        gateSteps: 3.5,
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
        gain: 0.34,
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
        gain: 0.24,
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
      { voice: 'kick', gain: 0.44, pattern: [1.0, 0, 0.55, 0.8, 1.0, 0, 0.65, 0.35] },
      { voice: 'snare', gain: 0.34, pattern: [0, 0, 0.9, 0, 0, 0.35, 0.95, 0] },
      { voice: 'hat', gain: 0.22, pattern: [0.7, 0.45, 0.8, 0.45, 0.7, 0.5, 0.9, 0.6] },
    ],
  },

  // 9. Race — Quantized 2.7247s energetic sprint loop with setRaceIntensity(1..5)!
  Race: {
    id: 'Race',
    bpm: 88.083,
    stepsPerBeat: 4,
    loopSteps: 16,
    exactLoopSeconds: RACE_MUSIC_LOOP_SECONDS, // Exact 2.7247s retail quantization
    chordSteps: 4,
    chords: makeChords([
      [53, [0, 4, 7]], // F
      [55, [0, 4, 7]], // G
      [57, [0, 3, 7]], // Am
      [60, [0, 4, 7]], // C
    ]),
    layers: [
      // Intensity 1+: Energetic bass sprint
      {
        instrument: 'bass',
        minLayer: 1,
        gain: 0.38,
        gateSteps: 0.85,
        pattern: [41, 53, 41, 48, 43, 55, 43, 50, 45, 57, 45, 52, 48, 60, 55, 52],
      },
      // Intensity 3+: Driving marimba/arp riff
      {
        instrument: 'marimba',
        minLayer: 3,
        gain: 0.3,
        gateSteps: 0.9,
        pattern: [77, 81, 84, 81, 79, 83, 86, 83, 81, 84, 88, 84, 84, 86, 88, 91],
      },
      // Intensity 4+: Punchy synth-brass sprint stabs
      {
        instrument: 'brass',
        minLayer: 4,
        gain: 0.28,
        gateSteps: 1.2,
        pattern: [77, null, null, 81, 79, null, null, 83, 81, null, 84, null, 88, null, 86, null],
      },
      // Intensity 5: Full-throttle harmonic sparkle
      {
        instrument: 'celesta',
        minLayer: 5,
        gain: 0.26,
        gateSteps: 1.1,
        pattern: [89, null, 93, 96, 91, null, 95, 98, 93, null, 96, 100, 96, 98, 100, 103],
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
        voice: 'snare',
        minLayer: 2,
        gain: 0.3,
        pattern: [0, 0, 0.8, 0, 0, 0, 0.85, 0, 0, 0, 0.8, 0, 0, 0.4, 0.9, 0.3],
      },
      {
        voice: 'hat',
        minLayer: 2,
        gain: 0.18,
        pattern: [0.5, 0.35, 0.7, 0.35, 0.5, 0.35, 0.7, 0.35, 0.5, 0.35, 0.7, 0.35, 0.6, 0.45, 0.85, 0.5],
      },
    ],
  },

  // =========================================================================
  // Remaining 26 Distinct Musical Palettes (35 / 35 Complete)
  // =========================================================================

  // 10. Shop — Jaunty marimba & pizzicato bass in Bb Major
  Shop: {
    id: 'Shop',
    bpm: 110,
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
        gain: 0.32,
        gateSteps: 1.1,
        pattern: [
          74, null, 77, 82, 79, null, 77, null,
          72, null, 77, 81, 77, null, 74, null,
          74, null, 79, 82, 81, null, 79, null,
          75, null, 79, 75, 74, null, 70, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.2,
        gateSteps: 1.0,
        pattern: [
          null, 70, null, 74, null, 70, null, 74,
          null, 69, null, 72, null, 69, null, 72,
          null, 70, null, 74, null, 70, null, 74,
          null, 70, null, 75, null, 70, null, 75,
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
    drums: [{ voice: 'shaker', gain: 0.14, pattern: [0.3, 0.65, 0.35, 0.7, 0.3, 0.65, 0.35, 0.7] }],
  },

  // 11. Desert — Sunlit E Phrygian Dominant oud-harp & sandy shaker
  Desert: {
    id: 'Desert',
    bpm: 104,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [52, [0, 4, 7]], // E
      [53, [0, 4, 7]], // F
      [55, [0, 3, 7]], // Gm
      [52, [0, 4, 7]], // E
    ]),
    padInstrument: 'pad',
    padGain: 0.14,
    layers: [
      {
        instrument: 'harp',
        gain: 0.32,
        gateSteps: 1.6,
        pattern: [
          76, null, 77, 80, 83, null, 80, 77,
          77, null, 80, 81, 80, null, 77, 76,
          79, null, 82, 83, 80, null, 77, null,
          76, 77, 80, 77, 76, null, 71, null,
        ],
      },
      {
        instrument: 'flute',
        gain: 0.22,
        gateSteps: 3.0,
        pattern: [
          88, null, null, 89, null, 86, null, null,
          89, null, null, 88, null, 85, null, null,
          86, null, null, 82, null, 80, null, null,
          83, null, null, null, 76, null, null, null,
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
          40, null, null, 47, 40, null, null, null,
        ],
      },
    ],
    drums: [
      { voice: 'shaker', gain: 0.18, pattern: [0.6, 0.3, 0.4, 0.75, 0.5, 0.3, 0.7, 0.35] },
      { voice: 'kick', gain: 0.22, pattern: [0.8, 0, 0, 0.45, 0, 0, 0.65, 0] },
    ],
  },

  // 12. Forest — Dappled woodland flute & mossy marimba in D Mixolydian
  Forest: {
    id: 'Forest',
    bpm: 108,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [50, [0, 4, 7]], // D
      [48, [0, 4, 7]], // C
      [55, [0, 4, 7]], // G
      [50, [0, 4, 7]], // D
    ]),
    padInstrument: 'pad',
    padGain: 0.12,
    layers: [
      {
        instrument: 'flute',
        gain: 0.3,
        gateSteps: 2.2,
        pattern: [
          74, null, 78, 81, 84, null, 81, 78,
          79, null, 76, null, 72, null, 76, null,
          79, null, 83, 86, 83, null, 79, 78,
          74, null, 76, 78, 74, null, null, null,
        ],
      },
      {
        instrument: 'marimba',
        gain: 0.24,
        gateSteps: 1.0,
        pattern: [
          62, 69, 66, 69, 62, 69, 66, 69,
          60, 67, 64, 67, 60, 67, 64, 67,
          67, 74, 71, 74, 67, 74, 71, 74,
          62, 69, 66, 69, 62, 69, 66, 74,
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
          38, null, null, 45, 38, null, null, null,
        ],
      },
    ],
    drums: [{ voice: 'shaker', gain: 0.13, pattern: [0.35, 0.2, 0.65, 0.2, 0.4, 0.2, 0.7, 0.25] }],
  },

  // 13. Swamp — Murky rubbery bass & bubbling marimba in G Dorian
  Swamp: {
    id: 'Swamp',
    bpm: 86,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [55, [0, 3, 7, 10]], // Gm7
      [53, [0, 4, 7]], // F
      [51, [0, 4, 7]], // Eb
      [50, [0, 3, 7]], // Dm
    ]),
    padInstrument: 'pad',
    padGain: 0.18,
    layers: [
      {
        instrument: 'marimba',
        gain: 0.28,
        gateSteps: 1.1,
        echoSteps: 2,
        echoGain: 0.3,
        pattern: [
          67, null, 70, null, 74, 72, null, 70,
          69, null, 72, null, 77, null, 72, null,
          67, null, 70, 75, 74, null, 70, null,
          69, null, 65, null, 62, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.32,
        gateSteps: 2.4,
        pattern: [
          43, null, null, 46, 43, null, 50, null,
          41, null, null, 45, 41, null, 48, null,
          39, null, null, 43, 39, null, 46, null,
          38, null, null, 41, 38, null, 45, null,
        ],
      },
    ],
    drums: [{ voice: 'kick', gain: 0.22, pattern: [0.7, 0, 0, 0, 0, 0.45, 0, 0] }],
  },

  // 14. SunkenCity — Submerged shimmering celesta ripples in Eb Major7
  SunkenCity: {
    id: 'SunkenCity',
    bpm: 82,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [51, [0, 4, 7, 11]], // Ebmaj7
      [48, [0, 3, 7, 10]], // Cm7
      [56, [0, 4, 7, 11]], // Abmaj7
      [58, [0, 4, 7, 10]], // Bb7sus
    ]),
    padInstrument: 'pad',
    padGain: 0.22,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.3,
        gateSteps: 3.0,
        echoSteps: 3,
        echoGain: 0.5,
        pattern: [
          75, null, 79, null, 82, null, 86, null,
          84, null, 79, null, 75, null, null, null,
          80, null, 84, null, 87, null, 84, null,
          82, null, 79, null, 77, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.22,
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
        ],
      },
    ],
  },

  // 15. Junkyard — Clanky upbeat percussive rhythm in A Mixolydian
  Junkyard: {
    id: 'Junkyard',
    bpm: 122,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [57, [0, 4, 7]], // A
      [55, [0, 4, 7]], // G
      [50, [0, 4, 7]], // D
      [57, [0, 4, 7]], // A
    ]),
    layers: [
      {
        instrument: 'brass',
        gain: 0.24,
        gateSteps: 1.0,
        pattern: [
          69, null, 73, 76, null, 79, 76, null,
          67, null, 71, 74, null, 76, 74, null,
          74, null, 78, 81, null, 78, 74, null,
          76, null, 73, null, 69, null, null, null,
        ],
      },
      {
        instrument: 'marimba',
        gain: 0.24,
        gateSteps: 0.8,
        pattern: [
          57, 64, 61, 64, 57, 64, 67, 64,
          55, 62, 59, 62, 55, 62, 64, 62,
          62, 69, 66, 69, 62, 69, 71, 69,
          57, 64, 61, 64, 57, 61, 64, 67,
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
        ],
      },
    ],
    drums: [
      { voice: 'kick', gain: 0.32, pattern: [0.9, 0, 0, 0.55, 0.85, 0, 0.5, 0] },
      { voice: 'snare', gain: 0.26, pattern: [0, 0, 0.8, 0, 0, 0.3, 0.85, 0.2] },
      { voice: 'hat', gain: 0.18, pattern: [0.6, 0.4, 0.7, 0.4, 0.6, 0.4, 0.75, 0.5] },
    ],
  },

  // 16. Sewer — Dripping echoes & damp low pulse in F# minor
  Sewer: {
    id: 'Sewer',
    bpm: 96,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [54, [0, 3, 7]], // F#m
      [52, [0, 4, 7]], // E
      [50, [0, 4, 7]], // D
      [49, [0, 4, 7]], // C#
    ]),
    padInstrument: 'pad',
    padGain: 0.16,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.25,
        gateSteps: 1.8,
        echoSteps: 3,
        echoGain: 0.45,
        pattern: [
          78, null, null, 81, null, null, 76, null,
          null, null, 73, null, null, null, null, null,
          74, null, null, 78, null, null, 73, null,
          null, null, 71, null, null, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.3,
        gateSteps: 1.8,
        pattern: [
          42, null, null, 42, null, 45, null, null,
          40, null, null, 40, null, 43, null, null,
          38, null, null, 38, null, 42, null, null,
          37, null, null, 37, null, 40, null, null,
        ],
      },
    ],
    drums: [{ voice: 'shaker', gain: 0.12, pattern: [0.4, 0, 0.2, 0, 0.5, 0, 0.25, 0] }],
  },

  // 17. Abyss — Deep fathomless C# Phrygian sub-drones & haunting celesta
  Abyss: {
    id: 'Abyss',
    bpm: 72,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [49, [0, 3, 7]], // C#m
      [50, [0, 4, 7]], // D (Phrygian bII)
      [49, [0, 3, 7]], // C#m
      [47, [0, 3, 7]], // Bm
    ]),
    padInstrument: 'pad',
    padGain: 0.25,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.26,
        gateSteps: 4.0,
        echoSteps: 4,
        echoGain: 0.5,
        pattern: [
          85, null, null, null, null, null, 86, null,
          null, null, null, null, 80, null, null, null,
          83, null, null, null, null, null, 80, null,
          null, null, 76, null, null, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.3,
        gateSteps: 8,
        pattern: [
          37, null, null, null, null, null, null, null,
          38, null, null, null, null, null, null, null,
          37, null, null, null, null, null, null, null,
          35, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 18. Sanctuary — Heavenly radiant C Lydian harp waves & serene golden chimes
  Sanctuary: {
    id: 'Sanctuary',
    bpm: 80,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [60, [0, 4, 7, 11]], // Cmaj7
      [62, [0, 4, 7, 11]], // Dmaj7 (Lydian)
      [57, [0, 3, 7, 10]], // Am7
      [55, [0, 4, 7, 11]], // Gmaj7
    ]),
    padInstrument: 'pad',
    padGain: 0.22,
    layers: [
      {
        instrument: 'harp',
        gain: 0.28,
        gateSteps: 2.5,
        pattern: [
          72, 76, 79, 83, 86, 83, 79, 76,
          74, 78, 81, 86, 81, 78, 74, 78,
          69, 72, 76, 79, 84, 79, 76, 72,
          67, 71, 74, 78, 83, 78, 74, 71,
        ],
      },
      {
        instrument: 'celesta',
        gain: 0.28,
        gateSteps: 3.5,
        echoSteps: 3,
        echoGain: 0.42,
        pattern: [
          88, null, null, 91, null, null, 90, null,
          86, null, null, null, 83, null, null, null,
          84, null, null, 88, null, null, 86, null,
          83, null, null, null, 79, null, null, null,
        ],
      },
    ],
  },

  // 19. Tower — Climbing baroque arpeggios & determined flute in B minor
  Tower: {
    id: 'Tower',
    bpm: 116,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [47, [0, 3, 7]], // Bm
      [55, [0, 4, 7]], // G
      [50, [0, 4, 7]], // D
      [54, [0, 4, 7]], // F#
    ]),
    layers: [
      {
        instrument: 'arp',
        gain: 0.26,
        gateSteps: 0.9,
        pattern: [
          59, 62, 66, 71, 74, 71, 66, 62,
          55, 59, 62, 67, 71, 67, 62, 59,
          62, 66, 69, 74, 78, 74, 69, 66,
          54, 58, 61, 66, 70, 66, 61, 58,
        ],
      },
      {
        instrument: 'flute',
        gain: 0.28,
        gateSteps: 2.2,
        pattern: [
          83, null, 81, 78, 74, null, 78, null,
          79, null, 83, null, 86, null, 83, null,
          86, null, 81, 78, 74, null, 78, 81,
          82, null, 78, null, 73, null, null, null,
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
        ],
      },
    ],
    drums: [
      { voice: 'kick', gain: 0.28, pattern: [0.85, 0, 0, 0.4, 0.8, 0, 0, 0.4] },
      { voice: 'hat', gain: 0.16, pattern: [0.5, 0.3, 0.65, 0.3, 0.5, 0.3, 0.7, 0.35] },
    ],
  },

  // 20. TowerSpirit — Ethereal ghost-choir flute & shimmering bells in B Dorian
  TowerSpirit: {
    id: 'TowerSpirit',
    bpm: 98,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [59, [0, 3, 7, 10]], // Bm7
      [52, [0, 4, 7, 10]], // E7
      [57, [0, 4, 7, 11]], // Amaj7
      [54, [0, 3, 7, 10]], // F#m7
    ]),
    padInstrument: 'pad',
    padGain: 0.22,
    layers: [
      {
        instrument: 'flute',
        gain: 0.26,
        gateSteps: 3.5,
        echoSteps: 3,
        echoGain: 0.45,
        pattern: [
          83, null, null, 86, null, 88, null, null,
          86, null, null, 83, null, 80, null, null,
          81, null, null, 85, null, 88, null, null,
          85, null, null, 81, null, 78, null, null,
        ],
      },
      {
        instrument: 'celesta',
        gain: 0.24,
        gateSteps: 2.8,
        echoSteps: 2,
        echoGain: 0.4,
        pattern: [
          null, 74, null, 78, null, 83, null, null,
          null, 76, null, 80, null, 83, null, null,
          null, 73, null, 76, null, 81, null, null,
          null, 73, null, 78, null, 81, null, null,
        ],
      },
    ],
  },

  // 21. Snow — Frosty sparkling celesta snowflakes & gentle harp in Ab Major
  Snow: {
    id: 'Snow',
    bpm: 84,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [56, [0, 4, 7, 11]], // Abmaj7
      [51, [0, 4, 7]], // Eb
      [53, [0, 3, 7, 10]], // Fm7
      [49, [0, 4, 7, 11]], // Dbmaj7
    ]),
    padInstrument: 'pad',
    padGain: 0.18,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.32,
        gateSteps: 2.8,
        echoSteps: 2,
        echoGain: 0.38,
        pattern: [
          87, null, 92, 91, 87, null, 84, null,
          82, null, 87, 84, 82, null, null, null,
          84, null, 87, 92, 96, null, 92, null,
          89, null, 87, 84, 80, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.22,
        gateSteps: 2.0,
        pattern: [
          68, 72, 75, 80, 75, 72, 75, 80,
          63, 67, 70, 75, 70, 67, 70, 75,
          65, 68, 72, 77, 72, 68, 72, 77,
          61, 65, 68, 73, 68, 65, 68, 73,
        ],
      },
    ],
    drums: [{ voice: 'shaker', gain: 0.11, pattern: [0.45, 0.2, 0.3, 0.2, 0.45, 0.2, 0.35, 0.2] }],
  },

  // 22. Void — Vast cosmic dark F minor/Locrian pad & distant crystal pings
  Void: {
    id: 'Void',
    bpm: 68,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [41, [0, 3, 6, 10]], // Fm7b5
      [44, [0, 3, 7]], // Abm
      [42, [0, 4, 7, 11]], // Gbmaj7
      [41, [0, 3, 7]], // Fm
    ]),
    padInstrument: 'pad',
    padGain: 0.26,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.24,
        gateSteps: 4.5,
        echoSteps: 5,
        echoGain: 0.5,
        pattern: [
          89, null, null, null, null, 87, null, null,
          null, null, 83, null, null, null, null, null,
          82, null, null, null, null, 85, null, null,
          null, null, 80, null, null, null, null, null,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.28,
        gateSteps: 8,
        pattern: [
          29, null, null, null, null, null, null, null,
          32, null, null, null, null, null, null, null,
          30, null, null, null, null, null, null, null,
          29, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 23. Cemetery — Melancholic music-box celesta in G harmonic minor
  Cemetery: {
    id: 'Cemetery',
    bpm: 76,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [55, [0, 3, 7]], // Gm
      [51, [0, 4, 7]], // Eb
      [48, [0, 3, 7]], // Cm
      [50, [0, 4, 7]], // D
    ]),
    padInstrument: 'pad',
    padGain: 0.18,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.3,
        gateSteps: 2.4,
        echoSteps: 3,
        echoGain: 0.36,
        pattern: [
          79, null, 82, null, 86, null, 85, null,
          82, null, 79, null, 75, null, null, null,
          72, null, 75, null, 79, null, 75, null,
          78, null, 74, null, 69, null, null, null,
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
    ],
  },

  // 24. DeadVillage — Wistful lonely flute over solemn E natural minor harp
  DeadVillage: {
    id: 'DeadVillage',
    bpm: 74,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [52, [0, 3, 7]], // Em
      [48, [0, 4, 7]], // C
      [57, [0, 3, 7]], // Am
      [47, [0, 3, 7]], // Bm
    ]),
    padInstrument: 'pad',
    padGain: 0.17,
    layers: [
      {
        instrument: 'flute',
        gain: 0.28,
        gateSteps: 3.4,
        pattern: [
          76, null, null, 79, 78, null, 74, null,
          76, null, null, null, 72, null, null, null,
          74, null, null, 76, 72, null, 69, null,
          71, null, null, null, 67, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.22,
        gateSteps: 2.4,
        pattern: [
          52, null, 59, null, 64, null, 59, null,
          48, null, 55, null, 60, null, 55, null,
          45, null, 52, null, 57, null, 52, null,
          47, null, 54, null, 59, null, 54, null,
        ],
      },
    ],
  },

  // 25. Primordial — Awe-inspiring ancient bells & low drone in D Lydian
  Primordial: {
    id: 'Primordial',
    bpm: 90,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [50, [0, 4, 7, 11]], // Dmaj7
      [52, [0, 4, 7]], // E (Lydian II)
      [54, [0, 3, 7, 10]], // F#m7
      [50, [0, 4, 7, 11]], // Dmaj7
    ]),
    padInstrument: 'pad',
    padGain: 0.24,
    layers: [
      {
        instrument: 'celesta',
        gain: 0.34,
        gateSteps: 4.0,
        echoSteps: 3,
        echoGain: 0.45,
        pattern: [
          74, null, null, 81, null, null, 86, null,
          88, null, null, 83, null, null, 80, null,
          81, null, null, 85, null, null, 90, null,
          86, null, null, null, 81, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.24,
        gateSteps: 2.0,
        pattern: [
          62, 66, 69, 73, 74, 73, 69, 66,
          64, 68, 71, 76, 71, 68, 64, 68,
          66, 69, 73, 78, 73, 69, 66, 69,
          62, 66, 69, 74, 78, 74, 69, 66,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.28,
        gateSteps: 8,
        pattern: [
          38, null, null, null, null, null, null, null,
          40, null, null, null, null, null, null, null,
          42, null, null, null, null, null, null, null,
          38, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 26. Arena — Gladiatorial F minor percussion & bold synth-brass loop
  Arena: {
    id: 'Arena',
    bpm: 138,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [53, [0, 3, 7]], // Fm
      [49, [0, 4, 7]], // Db
      [51, [0, 4, 7]], // Eb
      [48, [0, 4, 7]], // C
    ]),
    layers: [
      {
        instrument: 'brass',
        gain: 0.34,
        gateSteps: 1.5,
        pattern: [
          77, null, 80, 77, null, 84, null, 80,
          73, null, 77, 80, null, 85, null, 84,
          75, null, 79, 82, null, 87, null, 82,
          84, null, 79, null, 76, null, 79, null,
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
      { voice: 'kick', gain: 0.42, pattern: [1.0, 0, 0.5, 0.7, 0.95, 0, 0.5, 0.3] },
      { voice: 'snare', gain: 0.34, pattern: [0, 0, 0.9, 0, 0, 0.3, 0.9, 0] },
      { voice: 'hat', gain: 0.2, pattern: [0.65, 0.4, 0.75, 0.4, 0.65, 0.4, 0.85, 0.5] },
    ],
  },

  // 27. Battle — Brisk G minor combat groove with punchy bass & urgent arp
  Battle: {
    id: 'Battle',
    bpm: 134,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [55, [0, 3, 7]], // Gm
      [51, [0, 4, 7]], // Eb
      [53, [0, 4, 7]], // F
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

  // 28. BossDarker — Sinister abyssal brass & stomping drums in C# minor
  BossDarker: {
    id: 'BossDarker',
    bpm: 146,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [49, [0, 3, 7]], // C#m
      [50, [0, 4, 7]], // D
      [45, [0, 4, 7]], // A
      [44, [0, 4, 7]], // G#
    ]),
    layers: [
      {
        instrument: 'brass',
        gain: 0.35,
        gateSteps: 1.8,
        pattern: [
          73, null, 74, 73, null, 68, null, 71,
          74, null, 77, 74, null, 73, null, null,
          69, null, 73, 76, null, 81, null, 80,
          75, null, 80, null, 79, null, 75, null,
        ],
      },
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
      { voice: 'kick', gain: 0.45, pattern: [1.0, 0.4, 0, 0.85, 1.0, 0, 0.7, 0.4] },
      { voice: 'snare', gain: 0.34, pattern: [0, 0, 0.9, 0, 0, 0.4, 0.95, 0] },
      { voice: 'hat', gain: 0.2, pattern: [0.65, 0.5, 0.75, 0.5, 0.65, 0.5, 0.85, 0.6] },
    ],
  },

  // 29. BossTemple — Sacred golden chimes colliding with fierce percussion in A harmonic minor
  BossTemple: {
    id: 'BossTemple',
    bpm: 136,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [57, [0, 3, 7]], // Am
      [53, [0, 4, 7]], // F
      [50, [0, 3, 7]], // Dm
      [52, [0, 4, 7]], // E
    ]),
    layers: [
      {
        instrument: 'celesta',
        gain: 0.3,
        gateSteps: 1.8,
        echoSteps: 2,
        echoGain: 0.35,
        pattern: [
          81, null, 84, 88, 93, null, 88, 84,
          81, null, 84, 89, 88, null, 84, null,
          86, null, 81, 86, 89, null, 86, 81,
          80, null, 83, 88, 92, null, 88, null,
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
      { voice: 'kick', gain: 0.38, pattern: [0.95, 0, 0.45, 0.75, 0.95, 0, 0.5, 0] },
      { voice: 'snare', gain: 0.3, pattern: [0, 0, 0.85, 0, 0, 0.3, 0.9, 0] },
      { voice: 'hat', gain: 0.18, pattern: [0.6, 0.4, 0.7, 0.4, 0.6, 0.4, 0.8, 0.5] },
    ],
  },

  // 30. BossFinalA — Climactic Form-1 showdown in E minor
  BossFinalA: {
    id: 'BossFinalA',
    bpm: 154,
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
    layers: [
      {
        instrument: 'brass',
        gain: 0.35,
        gateSteps: 1.8,
        pattern: [
          76, null, 79, 83, null, 88, null, 86,
          84, null, 79, null, 76, null, null, null,
          74, null, 78, 81, null, 86, null, 83,
          83, null, 78, null, 75, null, null, null,
          76, null, 83, null, 88, null, 91, 88,
          86, null, 83, null, 79, null, 83, null,
          81, null, 84, 88, 84, null, 81, null,
          83, null, 78, null, 75, null, 78, null,
        ],
      },
      {
        instrument: 'arp',
        gain: 0.25,
        gateSteps: 0.75,
        pattern: [
          64, 67, 71, 76, 79, 76, 71, 67,
          60, 64, 67, 72, 76, 72, 67, 64,
          62, 66, 69, 74, 78, 74, 69, 66,
          59, 63, 66, 71, 75, 71, 66, 63,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.42,
        gateSteps: 0.8,
        pattern: [
          40, 52, 40, 40, 52, 40, 47, 40,
          36, 48, 36, 36, 48, 36, 43, 36,
          38, 50, 38, 38, 50, 38, 45, 38,
          35, 47, 35, 35, 47, 35, 42, 35,
          40, 52, 40, 40, 52, 40, 47, 40,
          43, 55, 43, 43, 55, 43, 50, 43,
          45, 57, 45, 45, 57, 45, 52, 45,
          35, 47, 35, 47, 39, 47, 42, 47,
        ],
      },
    ],
    drums: [
      { voice: 'kick', gain: 0.45, pattern: [1.0, 0, 0.6, 0.85, 1.0, 0, 0.7, 0.45] },
      { voice: 'snare', gain: 0.36, pattern: [0, 0, 0.95, 0, 0, 0.4, 0.95, 0] },
      { voice: 'hat', gain: 0.22, pattern: [0.75, 0.5, 0.85, 0.5, 0.75, 0.55, 0.9, 0.65] },
    ],
  },

  // 31. BossFinalB — Form-2 Overdrive! Blazing 162 BPM F# minor + starlight celesta
  BossFinalB: {
    id: 'BossFinalB',
    bpm: 162,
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
      {
        instrument: 'brass',
        gain: 0.36,
        gateSteps: 1.7,
        pattern: transpose(
          [
            76, null, 79, 83, null, 88, null, 86,
            84, null, 79, null, 76, null, 79, null,
            74, null, 78, 81, null, 86, null, 83,
            83, null, 78, 75, 83, null, 87, null,
            76, null, 83, null, 88, 91, 88, 83,
            86, null, 83, null, 79, null, 86, null,
            81, null, 84, 88, 93, null, 88, 84,
            87, null, 83, null, 78, null, 83, null,
          ],
          2,
        ),
      },
      {
        instrument: 'celesta',
        gain: 0.26,
        gateSteps: 1.0,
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
      { voice: 'kick', gain: 0.46, pattern: [1.0, 0.45, 0.65, 0.85, 1.0, 0.45, 0.75, 0.55] },
      { voice: 'snare', gain: 0.36, pattern: [0, 0, 0.95, 0, 0, 0.45, 1.0, 0.25] },
      { voice: 'hat', gain: 0.24, pattern: [0.8, 0.6, 0.9, 0.6, 0.8, 0.6, 0.95, 0.7] },
    ],
  },

  // 32. BossTrueLast — Transcendental final showdown blending sacred chimes, brass & harp
  BossTrueLast: {
    id: 'BossTrueLast',
    bpm: 158,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [50, [0, 3, 7]], // Dm
      [46, [0, 4, 7]], // Bb
      [48, [0, 4, 7]], // C
      [50, [0, 4, 7]], // D (hopeful Picardy lift!)
      [55, [0, 4, 7]], // G
      [50, [0, 4, 7]], // D
      [57, [0, 4, 7]], // A
      [50, [0, 4, 7]], // D
    ]),
    padInstrument: 'pad',
    padGain: 0.16,
    layers: [
      {
        instrument: 'brass',
        gain: 0.34,
        gateSteps: 2.0,
        pattern: [
          74, null, 77, 81, null, 86, null, 84,
          82, null, 77, null, 74, null, 77, null,
          79, null, 84, null, 88, null, 84, null,
          86, null, 81, null, 78, null, 81, null,
          83, null, 86, 91, null, 86, null, 83,
          86, null, 81, null, 78, null, 81, null,
          85, null, 88, 93, null, 88, null, 85,
          86, null, 90, null, 93, null, 86, null,
        ],
      },
      {
        instrument: 'celesta',
        gain: 0.3,
        gateSteps: 1.5,
        echoSteps: 2,
        echoGain: 0.32,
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
      { voice: 'kick', gain: 0.44, pattern: [1.0, 0.35, 0.6, 0.8, 1.0, 0.35, 0.7, 0.5] },
      { voice: 'snare', gain: 0.34, pattern: [0, 0, 0.9, 0, 0, 0.4, 0.95, 0.2] },
      { voice: 'hat', gain: 0.22, pattern: [0.75, 0.5, 0.85, 0.5, 0.75, 0.55, 0.9, 0.65] },
    ],
  },

  // 33. Ending — Bittersweet warm F Major resolution reprise
  Ending: {
    id: 'Ending',
    bpm: 84,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [53, [0, 4, 7, 11]], // Fmaj7
      [57, [0, 3, 7, 10]], // Am7
      [58, [0, 4, 7, 11]], // Bbmaj7
      [60, [0, 4, 7]], // C
    ]),
    padInstrument: 'pad',
    padGain: 0.2,
    layers: [
      {
        instrument: 'flute',
        gain: 0.3,
        gateSteps: 3.2,
        pattern: [
          77, null, null, 81, 84, null, 81, null,
          79, null, null, 76, 72, null, null, null,
          74, null, null, 77, 81, null, 77, null,
          79, null, null, null, 76, null, null, null,
        ],
      },
      {
        instrument: 'harp',
        gain: 0.24,
        gateSteps: 2.2,
        pattern: [
          65, 69, 72, 76, 72, 69, 72, 77,
          69, 72, 76, 79, 76, 72, 76, 79,
          70, 74, 77, 81, 77, 74, 77, 81,
          67, 72, 76, 79, 76, 72, 74, 72,
        ],
      },
    ],
  },

  // 34. EndingTrue — Radiant triumphant sunrise reprise in G Major
  EndingTrue: {
    id: 'EndingTrue',
    bpm: 92,
    stepsPerBeat: 2,
    loopSteps: 32,
    chordSteps: 8,
    chords: makeChords([
      [55, [0, 4, 7, 11]], // Gmaj7
      [59, [0, 3, 7, 10]], // Bm7
      [60, [0, 4, 7, 11]], // Cmaj7
      [50, [0, 4, 7]], // D
    ]),
    padInstrument: 'pad',
    padGain: 0.22,
    layers: [
      {
        instrument: 'flute',
        gain: 0.3,
        gateSteps: 3.0,
        pattern: [
          79, null, 83, null, 86, null, 83, 81,
          83, null, 78, null, 74, null, null, null,
          76, null, 79, null, 84, null, 83, 79,
          81, null, 86, null, 83, null, null, null,
        ],
      },
      {
        instrument: 'celesta',
        gain: 0.28,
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
          71, 74, 78, 81, 78, 74, 78, 81,
          72, 76, 79, 83, 79, 76, 79, 84,
          62, 66, 69, 74, 78, 74, 69, 66,
        ],
      },
      {
        instrument: 'bass',
        gain: 0.24,
        gateSteps: 6,
        pattern: [
          43, null, null, null, null, null, null, null,
          47, null, null, null, null, null, null, null,
          48, null, null, null, null, null, null, null,
          50, null, null, null, null, null, null, null,
        ],
      },
    ],
  },

  // 35. Credits — Joyful upbeat celebratory C Major stroll
  Credits: {
    id: 'Credits',
    bpm: 114,
    stepsPerBeat: 2,
    loopSteps: 64,
    chordSteps: 8,
    chords: makeChords([
      [60, [0, 4, 7]], // C
      [55, [0, 4, 7]], // G
      [57, [0, 3, 7]], // Am
      [53, [0, 4, 7]], // F
      [60, [0, 4, 7]], // C
      [53, [0, 4, 7]], // F
      [55, [0, 4, 7]], // G
      [60, [0, 4, 7]], // C
    ]),
    padInstrument: 'pad',
    padGain: 0.14,
    layers: [
      {
        instrument: 'marimba',
        gain: 0.28,
        gateSteps: 1.4,
        pattern: [
          72, null, 76, 79, 84, null, 79, 76,
          74, null, 79, 83, 79, null, 74, null,
          76, null, 81, 84, 81, null, 76, null,
          77, null, 81, 84, 86, null, 81, null,
          79, null, 84, 88, 84, null, 79, null,
          81, null, 84, 89, 84, null, 81, null,
          79, null, 83, 86, 83, null, 79, 74,
          76, null, 79, null, 84, null, null, null,
        ],
      },
      {
        instrument: 'celesta',
        gain: 0.24,
        gateSteps: 2.2,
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
          41, null, 48, null, 41, null, 45, null,
          43, null, 50, null, 47, null, 50, null,
          48, null, 52, null, 48, null, null, null,
        ],
      },
    ],
    drums: [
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

// ============================================================================
// Melodic Instrument Voice Synthesizers (Warm Storybook Timbres)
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
    // Glassy crystal bell: sine fundamental + soft 2nd & 3rd shimmer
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

  if (instrument === 'marimba') {
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const g = ctx.createGain();
    const gOver = ctx.createGain();
    osc.type = 'sine';
    overtone.type = 'triangle';
    osc.frequency.setValueAtTime(freq, when);
    overtone.frequency.setValueAtTime(clampFreq(freq * 3.98), when);

    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + Math.min(safeDur, 0.45));

    gOver.gain.setValueAtTime(0.0001, when);
    gOver.gain.linearRampToValueAtTime(peak * 0.18, when + 0.002);
    gOver.gain.exponentialRampToValueAtTime(0.0001, when + 0.055);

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
    const end = when + Math.min(safeDur, 0.45) + 0.03;
    osc.start(when);
    overtone.start(when);
    osc.stop(end);
    overtone.stop(when + 0.08);
    return;
  }

  if (instrument === 'brass') {
    // Rich punchy bullet-hell synth-brass (detuned dual sawtooth + dynamic filter sweep)
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, when);
    osc2.frequency.setValueAtTime(freq, when);
    osc1.detune.setValueAtTime(-6, when);
    osc2.detune.setValueAtTime(6, when);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.8, when);
    filter.frequency.setValueAtTime(clampFreq(freq * 1.4), when);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(freq * 5.2), when + 0.035);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(freq * 2.0), when + safeDur);

    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak * 0.65, when + 0.018);
    g.gain.setValueAtTime(peak * 0.55, when + Math.max(0.025, safeDur * 0.72));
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

  // Harp, Flute, Pad, Bass, Arp
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const g = ctx.createGain();
  filter.type = 'lowpass';

  if (instrument === 'harp') {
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
// ProceduralMusic Scheduler & Crossfade Controller
// ============================================================================

interface ActiveTrackRunner {
  readonly clip: MusicClipId;
  readonly track: ProceduralMusicTrackDef;
  readonly gainNode: GainNode;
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
  private townLayerCount = 2;
  private raceIntensity = 1;
  private slowMotionFactor = 0; // 0 = normal, 1 = full slow-mo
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

  public getTownLayerCount(): number {
    return this.townLayerCount;
  }

  public getRaceIntensity(): number {
    return this.raceIntensity;
  }

  /** Wave 2 hook: dynamically scales Town orchestration from 1 (sparse) to 6 (full town chorus). */
  public setTownLayerCount(count: number): void {
    const clamped = Math.max(1, Math.min(6, Math.round(count)));
    this.townLayerCount = clamped;
  }

  /** Dynamically scales quantized 2.7247s Race loop intensity from 1 to 5. */
  public setRaceIntensity(intensity: number): void {
    const clamped = Math.max(1, Math.min(5, Math.round(intensity)));
    this.raceIntensity = clamped;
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

    this.activeRunner = {
      clip,
      track,
      gainNode,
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
          try {
            runner.gainNode.disconnect();
          } catch {
            // ignore
          }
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

  private getEffectiveLayerBudget(clip: MusicClipId): number {
    if (clip === 'Town') return this.townLayerCount;
    if (clip === 'Race') return this.raceIntensity;
    return 99;
  }

  private scheduleStep(
    runner: ActiveTrackRunner,
    step: number,
    when: number,
    stepSec: number,
  ): void {
    if (!this.ctx) return;
    const { track, gainNode } = runner;
    const layerBudget = this.getEffectiveLayerBudget(runner.clip);

    // 1. Harmonic chord pad / accompaniment
    if (
      track.chords.length > 0 &&
      step % track.chordSteps === 0 &&
      (track.padMinLayer ?? 1) <= layerBudget
    ) {
      const chordIdx = Math.floor(step / track.chordSteps) % track.chords.length;
      const chord = track.chords[chordIdx];
      const padInst = track.padInstrument ?? 'pad';
      const padVol = (track.padGain ?? 0.14) / Math.max(1, Math.sqrt(chord.length));
      const padDur = stepSec * track.chordSteps * 0.96;
      for (const midi of chord) {
        playMusicVoice(this.ctx, gainNode, padInst, midi, when, padDur, padVol);
      }
    }

    // 2. Melodic & bass layers
    for (const layer of track.layers) {
      if ((layer.minLayer ?? 1) > layerBudget) continue;
      if (layer.pattern.length === 0) continue;
      const midi = layer.pattern[step % layer.pattern.length];
      if (midi === null || midi === undefined) continue;

      const noteDur = stepSec * (layer.gateSteps ?? 1.5);
      playMusicVoice(this.ctx, gainNode, layer.instrument, midi, when, noteDur, layer.gain);

      if (layer.echoSteps && layer.echoGain && layer.echoGain > 0) {
        const echoWhen = when + layer.echoSteps * stepSec;
        playMusicVoice(
          this.ctx,
          gainNode,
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
        if ((drum.minLayer ?? 1) > layerBudget) continue;
        if (drum.pattern.length === 0) continue;
        const velocity = drum.pattern[step % drum.pattern.length];
        if (!velocity || velocity <= 0) continue;
        playDrumVoice(this.ctx, gainNode, drum.voice, when, drum.gain * velocity);
      }
    }
  }

  private stopAllImmediate(): void {
    this.stopScheduler();
    if (this.activeRunner) {
      try {
        this.activeRunner.gainNode.disconnect();
      } catch {
        // ignore
      }
      this.activeRunner = null;
    }
    for (const runner of this.fadingRunners) {
      try {
        runner.gainNode.disconnect();
      } catch {
        // ignore
      }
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

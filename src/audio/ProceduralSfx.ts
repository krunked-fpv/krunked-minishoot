import type { SfxId } from '../contracts';

export interface ProceduralSfxParams {
  /** Base pitch multiplier (already includes manifest jitter * caller pitch). */
  readonly pitch: number;
  /** Output gain multiplier (manifest volume * caller volume). */
  readonly volume: number;
  /** Optional audio time offset in seconds. */
  readonly when?: number;
}

export type SfxSynthFn = (
  ctx: BaseAudioContext,
  dest: AudioNode,
  now: number,
  pitch: number,
  vol: number,
) => number;

interface NoiseBank {
  readonly white: AudioBuffer;
  readonly pink: AudioBuffer;
}

const NOISE_CACHE = new WeakMap<BaseAudioContext, NoiseBank>();

function clampFreq(hz: number): number {
  return Math.max(20, Math.min(18000, hz));
}

function clampGain(g: number): number {
  return Math.max(0.0001, Math.min(1.5, g));
}

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Deterministic PRNG for procedural noise buffers so noise textures are
 * warm, consistent, and never depend on external assets.
 */
function createDeterministicNoiseBuffer(
  ctx: BaseAudioContext,
  durationSec: number,
  pink: boolean,
  seed: number,
): AudioBuffer {
  const sampleRate = Math.max(8000, ctx.sampleRate || 44100);
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  let s = seed >>> 0;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let i = 0; i < length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const white = (s / 0xffffffff) * 2 - 1;
    if (!pink) {
      data[i] = white;
    } else {
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.18;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, sample));
    }
  }
  return buffer;
}

export function getSharedNoiseBank(ctx: BaseAudioContext): NoiseBank {
  let bank = NOISE_CACHE.get(ctx);
  if (!bank) {
    bank = {
      white: createDeterministicNoiseBuffer(ctx, 1.5, false, 0x51a7c93d),
      pink: createDeterministicNoiseBuffer(ctx, 1.5, true, 0x9f3b1e77),
    };
    NOISE_CACHE.set(ctx, bank);
  }
  return bank;
}

interface ToneOpts {
  type?: OscillatorType;
  freqStart: number;
  freqEnd?: number;
  freqMid?: number;
  midRatio?: number;
  duration: number;
  attack?: number;
  gain: number;
  detune?: number;
  filterType?: BiquadFilterType;
  filterFreqStart?: number;
  filterFreqEnd?: number;
  filterQ?: number;
  vibratoHz?: number;
  vibratoDepthHz?: number;
}

function playTone(
  ctx: BaseAudioContext,
  dest: AudioNode,
  start: number,
  opts: ToneOpts,
): number {
  const dur = Math.max(0.015, opts.duration);
  const attack = Math.min(dur * 0.45, Math.max(0.002, opts.attack ?? 0.005));
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = opts.type ?? 'triangle';
  if (opts.detune) {
    osc.detune.setValueAtTime(opts.detune, start);
  }

  const f0 = clampFreq(opts.freqStart);
  osc.frequency.setValueAtTime(f0, start);
  if (opts.freqMid !== undefined) {
    const tMid = start + dur * Math.max(0.08, Math.min(0.9, opts.midRatio ?? 0.4));
    osc.frequency.exponentialRampToValueAtTime(clampFreq(opts.freqMid), tMid);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(clampFreq(opts.freqEnd), start + dur);
    }
  } else if (opts.freqEnd !== undefined && Math.abs(opts.freqEnd - opts.freqStart) > 0.5) {
    osc.frequency.exponentialRampToValueAtTime(clampFreq(opts.freqEnd), start + dur);
  }

  let lfo: OscillatorNode | null = null;
  let lfoGain: GainNode | null = null;
  if (opts.vibratoHz && opts.vibratoDepthHz) {
    lfo = ctx.createOscillator();
    lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(opts.vibratoHz, start);
    lfoGain.gain.setValueAtTime(opts.vibratoDepthHz, start);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    lfo.start(start);
    lfo.stop(start + dur + 0.03);
  }

  const peak = clampGain(opts.gain);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

  let filter: BiquadFilterNode | null = null;
  if (opts.filterType && opts.filterFreqStart !== undefined) {
    filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.Q.setValueAtTime(opts.filterQ ?? 1.0, start);
    filter.frequency.setValueAtTime(clampFreq(opts.filterFreqStart), start);
    if (opts.filterFreqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        clampFreq(opts.filterFreqEnd),
        start + dur,
      );
    }
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(dest);

  osc.onended = () => {
    try {
      osc.disconnect();
      filter?.disconnect();
      gain.disconnect();
      lfo?.disconnect();
      lfoGain?.disconnect();
    } catch {
      // ignore disconnect errors during teardown
    }
  };

  osc.start(start);
  osc.stop(start + dur + 0.025);
  return dur + 0.025;
}

interface NoiseOpts {
  kind?: 'white' | 'pink';
  duration: number;
  attack?: number;
  gain: number;
  filterType?: BiquadFilterType;
  filterFreqStart: number;
  filterFreqMid?: number;
  filterFreqEnd?: number;
  filterQ?: number;
  playbackRate?: number;
}

function playNoise(
  ctx: BaseAudioContext,
  dest: AudioNode,
  start: number,
  opts: NoiseOpts,
): number {
  const dur = Math.max(0.015, opts.duration);
  const attack = Math.min(dur * 0.45, Math.max(0.002, opts.attack ?? 0.005));
  const bank = getSharedNoiseBank(ctx);
  const src = ctx.createBufferSource();
  src.buffer = opts.kind === 'white' ? bank.white : bank.pink;
  src.loop = true;
  if (opts.playbackRate) {
    src.playbackRate.setValueAtTime(Math.max(0.25, Math.min(4, opts.playbackRate)), start);
  }

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType ?? 'bandpass';
  filter.Q.setValueAtTime(opts.filterQ ?? 1.2, start);
  filter.frequency.setValueAtTime(clampFreq(opts.filterFreqStart), start);
  if (opts.filterFreqMid !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(
      clampFreq(opts.filterFreqMid),
      start + dur * 0.42,
    );
    if (opts.filterFreqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        clampFreq(opts.filterFreqEnd),
        start + dur,
      );
    }
  } else if (opts.filterFreqEnd !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(
      clampFreq(opts.filterFreqEnd),
      start + dur,
    );
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(clampGain(opts.gain), start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  src.onended = () => {
    try {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    } catch {
      // ignore disconnect errors
    }
  };

  src.start(start);
  src.stop(start + dur + 0.025);
  return dur + 0.025;
}

/** Warm wooden marimba hit (fundamental sine + resonant 4th-partial woody overtone) */
function playMarimbaNote(
  ctx: BaseAudioContext,
  dest: AudioNode,
  start: number,
  freq: number,
  duration: number,
  vol: number,
): number {
  playTone(ctx, dest, start, {
    type: 'sine',
    freqStart: freq,
    freqEnd: freq * 0.996,
    duration,
    attack: 0.003,
    gain: vol,
  });
  playTone(ctx, dest, start, {
    type: 'triangle',
    freqStart: freq * 3.98,
    freqEnd: freq * 3.92,
    duration: Math.min(0.055, duration * 0.35),
    attack: 0.0015,
    gain: vol * 0.24,
    filterType: 'lowpass',
    filterFreqStart: clampFreq(freq * 6),
  });
  return duration + 0.025;
}

/** Shimmering storybook celesta/crystal chime */
function playCelestaNote(
  ctx: BaseAudioContext,
  dest: AudioNode,
  start: number,
  freq: number,
  duration: number,
  vol: number,
): number {
  playTone(ctx, dest, start, {
    type: 'sine',
    freqStart: freq,
    duration,
    attack: 0.004,
    gain: vol * 0.85,
  });
  playTone(ctx, dest, start, {
    type: 'sine',
    freqStart: freq * 2.0,
    duration: duration * 0.65,
    attack: 0.003,
    gain: vol * 0.28,
  });
  playTone(ctx, dest, start, {
    type: 'triangle',
    freqStart: freq * 3.005,
    duration: duration * 0.32,
    attack: 0.002,
    gain: vol * 0.14,
  });
  return duration + 0.025;
}

function playArpeggio(
  ctx: BaseAudioContext,
  dest: AudioNode,
  start: number,
  midiNotes: readonly number[],
  stepSec: number,
  noteDur: number,
  pitch: number,
  vol: number,
  timbre: 'celesta' | 'marimba' | 'triangle' = 'celesta',
): number {
  let maxEnd = 0;
  for (let i = 0; i < midiNotes.length; i++) {
    const t = start + i * stepSec;
    const freq = midiToHz(midiNotes[i]) * pitch;
    const noteGain = vol * (0.85 + 0.15 * (i / Math.max(1, midiNotes.length - 1)));
    let d: number;
    if (timbre === 'marimba') {
      d = playMarimbaNote(ctx, dest, t, freq, noteDur, noteGain);
    } else if (timbre === 'triangle') {
      d = playTone(ctx, dest, t, {
        type: 'triangle',
        freqStart: freq,
        duration: noteDur,
        attack: 0.006,
        gain: noteGain,
        filterType: 'lowpass',
        filterFreqStart: clampFreq(freq * 4),
        filterFreqEnd: clampFreq(freq * 1.6),
      });
    } else {
      d = playCelestaNote(ctx, dest, t, freq, noteDur, noteGain);
    }
    maxEnd = Math.max(maxEnd, i * stepSec + d);
  }
  return maxEnd;
}

export const PROCEDURAL_SFX_SYNTHS: Record<SfxId, SfxSynthFn> = {
  // =========================================================================
  // Weapons (4)
  // =========================================================================
  PlayerGunA: (ctx, dest, now, pitch, vol) => {
    // Tactile punchy toy-blaster pop
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 940 * pitch,
      freqEnd: 235 * pitch,
      duration: 0.075,
      attack: 0.002,
      gain: vol * 0.78,
    });
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 470 * pitch,
      freqEnd: 165 * pitch,
      duration: 0.085,
      attack: 0.002,
      gain: vol * 0.45,
      filterType: 'lowpass',
      filterFreqStart: 2400 * pitch,
      filterFreqEnd: 700,
    });
    playNoise(ctx, dest, now, {
      kind: 'white',
      duration: 0.022,
      attack: 0.001,
      gain: vol * 0.28,
      filterType: 'bandpass',
      filterFreqStart: 2600 * pitch,
      filterQ: 1.4,
    });
    return 0.1;
  },

  PlayerGunB: (ctx, dest, now, pitch, vol) => {
    // Bright harmonic complement for alternating twin-blaster feel
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 1060 * pitch,
      freqEnd: 270 * pitch,
      duration: 0.072,
      attack: 0.002,
      gain: vol * 0.76,
    });
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 700 * pitch,
      freqEnd: 220 * pitch,
      duration: 0.08,
      attack: 0.002,
      gain: vol * 0.42,
      filterType: 'lowpass',
      filterFreqStart: 2900 * pitch,
      filterFreqEnd: 900,
    });
    playNoise(ctx, dest, now, {
      kind: 'white',
      duration: 0.02,
      attack: 0.001,
      gain: vol * 0.24,
      filterType: 'bandpass',
      filterFreqStart: 3100 * pitch,
      filterQ: 1.5,
    });
    return 0.095;
  },

  PlayerGunSupershot: (ctx, dest, now, pitch, vol) => {
    // Rich multi-oscillator Supershot chord + punchy sub thump
    const chord = [330, 495, 660];
    for (let i = 0; i < chord.length; i++) {
      playTone(ctx, dest, now, {
        type: i === 0 ? 'sawtooth' : 'triangle',
        freqStart: chord[i] * 1.35 * pitch,
        freqEnd: chord[i] * 0.72 * pitch,
        duration: 0.16,
        attack: 0.004,
        gain: vol * (i === 0 ? 0.34 : 0.28),
        detune: (i - 1) * 7,
        filterType: 'lowpass',
        filterFreqStart: 3800 * pitch,
        filterFreqEnd: 850,
        filterQ: 2.0,
      });
    }
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 175 * pitch,
      freqEnd: 62 * pitch,
      duration: 0.13,
      attack: 0.002,
      gain: vol * 0.65,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.09,
      attack: 0.002,
      gain: vol * 0.28,
      filterType: 'highpass',
      filterFreqStart: 2200,
      filterFreqEnd: 4600,
    });
    return 0.18;
  },

  PlayerGunPrimordial: (ctx, dest, now, pitch, vol) => {
    // Deep resonant Primordial cannon + radiant crystalline ring
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 155 * pitch,
      freqEnd: 38 * pitch,
      duration: 0.34,
      attack: 0.003,
      gain: vol * 0.85,
    });
    playTone(ctx, dest, now, {
      type: 'sawtooth',
      freqStart: 220 * pitch,
      freqEnd: 74 * pitch,
      duration: 0.28,
      attack: 0.005,
      gain: vol * 0.42,
      filterType: 'lowpass',
      filterFreqStart: 2100 * pitch,
      filterFreqEnd: 260,
      filterQ: 2.8,
    });
    playCelestaNote(ctx, dest, now + 0.01, 880 * pitch, 0.32, vol * 0.3);
    playCelestaNote(ctx, dest, now + 0.025, 1320 * pitch, 0.26, vol * 0.22);
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.2,
      attack: 0.003,
      gain: vol * 0.42,
      filterType: 'lowpass',
      filterFreqStart: 1800,
      filterFreqEnd: 240,
    });
    return 0.36;
  },

  // =========================================================================
  // Movement & Surfaces (9)
  // =========================================================================
  PlayerDashRoll: (ctx, dest, now, pitch, vol) => {
    // Silky barrel-roll swoosh
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.24,
      attack: 0.025,
      gain: vol * 0.65,
      filterType: 'bandpass',
      filterFreqStart: 420 * pitch,
      filterFreqMid: 2100 * pitch,
      filterFreqEnd: 580 * pitch,
      filterQ: 2.3,
    });
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 230 * pitch,
      freqMid: 490 * pitch,
      freqEnd: 270 * pitch,
      midRatio: 0.38,
      duration: 0.22,
      attack: 0.012,
      gain: vol * 0.42,
    });
    return 0.26;
  },

  PlayerDashSwoosh: (ctx, dest, now, pitch, vol) => {
    // Airy wind-cut dash complement
    playNoise(ctx, dest, now, {
      kind: 'white',
      duration: 0.19,
      attack: 0.015,
      gain: vol * 0.45,
      filterType: 'bandpass',
      filterFreqStart: 700 * pitch,
      filterFreqMid: 2900 * pitch,
      filterFreqEnd: 950 * pitch,
      filterQ: 1.9,
    });
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 560 * pitch,
      freqEnd: 310 * pitch,
      duration: 0.14,
      attack: 0.01,
      gain: vol * 0.22,
    });
    return 0.21;
  },

  PlayerDashSpirit: (ctx, dest, now, pitch, vol) => {
    // Ethereal shimmering cyan SpiritDash chime + silky swoosh
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.28,
      attack: 0.02,
      gain: vol * 0.46,
      filterType: 'highpass',
      filterFreqStart: 1200 * pitch,
      filterFreqEnd: 3400 * pitch,
    });
    playArpeggio(ctx, dest, now, [84, 91, 98], 0.032, 0.26, pitch, vol * 0.48, 'celesta');
    return 0.36;
  },

  BoostStart: (ctx, dest, now, pitch, vol) => {
    // Energetic thruster turbine ignition
    playTone(ctx, dest, now, {
      type: 'sawtooth',
      freqStart: 110 * pitch,
      freqEnd: 340 * pitch,
      duration: 0.22,
      attack: 0.015,
      gain: vol * 0.38,
      filterType: 'lowpass',
      filterFreqStart: 380,
      filterFreqEnd: 2200,
      filterQ: 2.2,
    });
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 165 * pitch,
      freqEnd: 440 * pitch,
      duration: 0.18,
      attack: 0.006,
      gain: vol * 0.36,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.24,
      attack: 0.02,
      gain: vol * 0.45,
      filterType: 'bandpass',
      filterFreqStart: 360,
      filterFreqEnd: 1900,
      filterQ: 1.3,
    });
    return 0.26;
  },

  BoostLoop: (ctx, dest, now, pitch, vol) => {
    // One-shot warm thruster pulse (AudioEngine also maintains continuous BoostLoop)
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 145 * pitch,
      freqEnd: 155 * pitch,
      duration: 0.22,
      attack: 0.04,
      gain: vol * 0.45,
      filterType: 'lowpass',
      filterFreqStart: 620,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.22,
      attack: 0.04,
      gain: vol * 0.3,
      filterType: 'bandpass',
      filterFreqStart: 780 * pitch,
      filterQ: 1.5,
    });
    return 0.24;
  },

  HoverLoop: (ctx, dest, now, pitch, vol) => {
    // One-shot aquatic hover pulse (AudioEngine also maintains continuous HoverLoop)
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 220 * pitch,
      freqEnd: 232 * pitch,
      duration: 0.24,
      attack: 0.05,
      gain: vol * 0.4,
      vibratoHz: 9,
      vibratoDepthHz: 8,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.24,
      attack: 0.05,
      gain: vol * 0.26,
      filterType: 'bandpass',
      filterFreqStart: 680 * pitch,
      filterQ: 2.2,
    });
    return 0.26;
  },

  JumpOff: (ctx, dest, now, pitch, vol) => {
    // Bouncy toy-diorama springboard boing
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 175 * pitch,
      freqMid: 580 * pitch,
      freqEnd: 410 * pitch,
      midRatio: 0.32,
      duration: 0.3,
      attack: 0.004,
      gain: vol * 0.68,
      vibratoHz: 22,
      vibratoDepthHz: 28,
    });
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 260 * pitch,
      freqEnd: 740 * pitch,
      duration: 0.14,
      attack: 0.003,
      gain: vol * 0.35,
    });
    return 0.32;
  },

  JumpLand: (ctx, dest, now, pitch, vol) => {
    // Soft cushioned springboard landing thud
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 165 * pitch,
      freqEnd: 54 * pitch,
      duration: 0.14,
      attack: 0.003,
      gain: vol * 0.72,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.09,
      attack: 0.003,
      gain: vol * 0.38,
      filterType: 'lowpass',
      filterFreqStart: 560,
      filterFreqEnd: 160,
    });
    return 0.16;
  },

  WaterSplash: (ctx, dest, now, pitch, vol) => {
    // Layered storybook water plop + splash spray + droplet pings
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 250 * pitch,
      freqMid: 98 * pitch,
      freqEnd: 220 * pitch,
      midRatio: 0.45,
      duration: 0.16,
      attack: 0.003,
      gain: vol * 0.56,
    });
    playNoise(ctx, dest, now + 0.015, {
      kind: 'white',
      duration: 0.28,
      attack: 0.012,
      gain: vol * 0.48,
      filterType: 'bandpass',
      filterFreqStart: 950 * pitch,
      filterFreqMid: 3100 * pitch,
      filterFreqEnd: 720 * pitch,
      filterQ: 1.1,
    });
    playTone(ctx, dest, now + 0.08, {
      type: 'sine',
      freqStart: 920 * pitch,
      freqEnd: 1380 * pitch,
      duration: 0.07,
      attack: 0.003,
      gain: vol * 0.24,
    });
    playTone(ctx, dest, now + 0.14, {
      type: 'sine',
      freqStart: 1180 * pitch,
      freqEnd: 1620 * pitch,
      duration: 0.06,
      attack: 0.003,
      gain: vol * 0.18,
    });
    return 0.32;
  },

  // =========================================================================
  // Player Status & Powers (8)
  // =========================================================================
  PlayerGetHit: (ctx, dest, now, pitch, vol) => {
    // Punchy, unmistakable hurt cue
    playTone(ctx, dest, now, {
      type: 'sawtooth',
      freqStart: 210 * pitch,
      freqEnd: 58 * pitch,
      duration: 0.22,
      attack: 0.003,
      gain: vol * 0.58,
      filterType: 'lowpass',
      filterFreqStart: 1400,
      filterFreqEnd: 220,
    });
    playTone(ctx, dest, now + 0.015, {
      type: 'triangle',
      freqStart: 440 * pitch,
      freqEnd: 295 * pitch,
      duration: 0.18,
      attack: 0.003,
      gain: vol * 0.48,
    });
    playNoise(ctx, dest, now, {
      kind: 'white',
      duration: 0.11,
      attack: 0.002,
      gain: vol * 0.5,
      filterType: 'bandpass',
      filterFreqStart: 1200,
      filterFreqEnd: 350,
      filterQ: 1.0,
    });
    return 0.25;
  },

  PlayerDie: (ctx, dest, now, pitch, vol) => {
    // Dramatic descending ship power-down + crystal shatter burst
    playTone(ctx, dest, now, {
      type: 'sawtooth',
      freqStart: 520 * pitch,
      freqEnd: 62 * pitch,
      duration: 0.65,
      attack: 0.005,
      gain: vol * 0.48,
      filterType: 'lowpass',
      filterFreqStart: 2400,
      filterFreqEnd: 180,
      filterQ: 2.0,
    });
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 140 * pitch,
      freqEnd: 32 * pitch,
      duration: 0.55,
      attack: 0.004,
      gain: vol * 0.72,
    });
    playNoise(ctx, dest, now + 0.02, {
      kind: 'pink',
      duration: 0.52,
      attack: 0.008,
      gain: vol * 0.55,
      filterType: 'lowpass',
      filterFreqStart: 2000,
      filterFreqEnd: 150,
    });
    // Descending crystal shards
    playArpeggio(ctx, dest, now + 0.06, [88, 83, 79, 74, 67], 0.055, 0.28, pitch, vol * 0.34, 'celesta');
    return 0.72;
  },

  PlayerSpawn: (ctx, dest, now, pitch, vol) => {
    // Warm hopeful ascending chime-bloom
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.35,
      attack: 0.12,
      gain: vol * 0.25,
      filterType: 'bandpass',
      filterFreqStart: 420,
      filterFreqEnd: 2400,
      filterQ: 1.5,
    });
    return Math.max(
      0.42,
      playArpeggio(ctx, dest, now + 0.02, [72, 76, 79, 84], 0.055, 0.34, pitch, vol * 0.52, 'celesta'),
    );
  },

  PlayerBomb: (ctx, dest, now, pitch, vol) => {
    // Massive Bomb: deep sub-drop + warm shockwave boom + crystalline harmonic bloom
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 145 * pitch,
      freqEnd: 28 * pitch,
      duration: 0.56,
      attack: 0.004,
      gain: vol * 0.9,
    });
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 240 * pitch,
      freqEnd: 46 * pitch,
      duration: 0.42,
      attack: 0.005,
      gain: vol * 0.52,
      filterType: 'lowpass',
      filterFreqStart: 1400,
      filterFreqEnd: 120,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.62,
      attack: 0.006,
      gain: vol * 0.64,
      filterType: 'lowpass',
      filterFreqStart: 3200,
      filterFreqEnd: 160,
      filterQ: 1.3,
    });
    playArpeggio(ctx, dest, now + 0.03, [72, 84, 91, 96], 0.038, 0.42, pitch, vol * 0.42, 'celesta');
    return 0.68;
  },

  SlowMotionIn: (ctx, dest, now, pitch, vol) => {
    // Smooth time-dilation filter dive
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 440 * pitch,
      freqEnd: 92 * pitch,
      duration: 0.42,
      attack: 0.01,
      gain: vol * 0.62,
    });
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 660 * pitch,
      freqEnd: 138 * pitch,
      duration: 0.38,
      attack: 0.015,
      gain: vol * 0.34,
      filterType: 'lowpass',
      filterFreqStart: 2800,
      filterFreqEnd: 180,
      filterQ: 2.5,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.4,
      attack: 0.02,
      gain: vol * 0.36,
      filterType: 'lowpass',
      filterFreqStart: 3000,
      filterFreqEnd: 190,
      filterQ: 3.0,
    });
    return 0.45;
  },

  SlowMotionOut: (ctx, dest, now, pitch, vol) => {
    // Crisp time-snap recovery
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 140 * pitch,
      freqEnd: 520 * pitch,
      duration: 0.28,
      attack: 0.012,
      gain: vol * 0.54,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.26,
      attack: 0.02,
      gain: vol * 0.32,
      filterType: 'bandpass',
      filterFreqStart: 240,
      filterFreqEnd: 3200,
      filterQ: 2.0,
    });
    playCelestaNote(ctx, dest, now + 0.14, 660 * pitch, 0.22, vol * 0.38);
    return 0.38;
  },

  EnergyEmpty: (ctx, dest, now, pitch, vol) => {
    // Gentle muted double-blip indicating empty energy
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 350 * pitch,
      freqEnd: 260 * pitch,
      duration: 0.075,
      attack: 0.004,
      gain: vol * 0.52,
      filterType: 'lowpass',
      filterFreqStart: 900,
    });
    playTone(ctx, dest, now + 0.085, {
      type: 'triangle',
      freqStart: 255 * pitch,
      freqEnd: 185 * pitch,
      duration: 0.095,
      attack: 0.004,
      gain: vol * 0.5,
      filterType: 'lowpass',
      filterFreqStart: 760,
    });
    return 0.2;
  },

  EnergyRecharged: (ctx, dest, now, pitch, vol) => {
    // Bubbly cyan recharge ding
    return playArpeggio(ctx, dest, now, [79, 86], 0.055, 0.24, pitch, vol * 0.54, 'celesta');
  },

  // =========================================================================
  // Combat Impacts & Procs (8)
  // =========================================================================
  ImpactDamageEnemy: (ctx, dest, now, pitch, vol) => {
    // Crisp tactile hit-marker pop
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 420 * pitch,
      freqEnd: 135 * pitch,
      duration: 0.055,
      attack: 0.0015,
      gain: vol * 0.68,
    });
    playNoise(ctx, dest, now, {
      kind: 'white',
      duration: 0.032,
      attack: 0.001,
      gain: vol * 0.42,
      filterType: 'bandpass',
      filterFreqStart: 1850 * pitch,
      filterFreqEnd: 950,
      filterQ: 1.5,
    });
    return 0.075;
  },

  ImpactCritic: (ctx, dest, now, pitch, vol) => {
    // Sparkling critical hit chime + punchy thump
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 260 * pitch,
      freqEnd: 88 * pitch,
      duration: 0.09,
      attack: 0.002,
      gain: vol * 0.62,
    });
    playArpeggio(ctx, dest, now, [81, 88, 95], 0.022, 0.26, pitch, vol * 0.54, 'celesta');
    playNoise(ctx, dest, now, {
      kind: 'white',
      duration: 0.04,
      attack: 0.001,
      gain: vol * 0.35,
      filterType: 'highpass',
      filterFreqStart: 3200,
    });
    return 0.32;
  },

  ImpactSupershot: (ctx, dest, now, pitch, vol) => {
    // Heavy resonant supershot crunch
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 310 * pitch,
      freqEnd: 86 * pitch,
      duration: 0.1,
      attack: 0.002,
      gain: vol * 0.72,
    });
    playCelestaNote(ctx, dest, now + 0.005, 1180 * pitch, 0.12, vol * 0.25);
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.075,
      attack: 0.002,
      gain: vol * 0.46,
      filterType: 'bandpass',
      filterFreqStart: 1500 * pitch,
      filterFreqEnd: 620,
      filterQ: 1.3,
    });
    return 0.14;
  },

  ImpactPrimordial: (ctx, dest, now, pitch, vol) => {
    // Earth-shaking heavy primordial blast impact
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 135 * pitch,
      freqEnd: 34 * pitch,
      duration: 0.28,
      attack: 0.002,
      gain: vol * 0.85,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.22,
      attack: 0.003,
      gain: vol * 0.56,
      filterType: 'lowpass',
      filterFreqStart: 1600,
      filterFreqEnd: 210,
    });
    playCelestaNote(ctx, dest, now + 0.01, 587 * pitch, 0.26, vol * 0.32);
    return 0.3;
  },

  BulletBlocked: (ctx, dest, now, pitch, vol) => {
    // Crisp metallic shield clink & ricochet
    const partials = [1140, 1790, 2680];
    for (let i = 0; i < partials.length; i++) {
      playTone(ctx, dest, now, {
        type: 'sine',
        freqStart: partials[i] * pitch,
        freqEnd: partials[i] * 1.08 * pitch,
        duration: 0.085 - i * 0.015,
        attack: 0.001,
        gain: vol * (0.42 - i * 0.1),
      });
    }
    playNoise(ctx, dest, now, {
      kind: 'white',
      duration: 0.025,
      attack: 0.001,
      gain: vol * 0.3,
      filterType: 'highpass',
      filterFreqStart: 3800,
    });
    return 0.11;
  },

  Stun: (ctx, dest, now, pitch, vol) => {
    // Electric crystalline zap
    playTone(ctx, dest, now, {
      type: 'sawtooth',
      freqStart: 960 * pitch,
      freqEnd: 480 * pitch,
      duration: 0.22,
      attack: 0.003,
      gain: vol * 0.34,
      filterType: 'bandpass',
      filterFreqStart: 2200 * pitch,
      filterFreqEnd: 1100,
      filterQ: 2.5,
      vibratoHz: 36,
      vibratoDepthHz: 110,
    });
    playCelestaNote(ctx, dest, now, 1568 * pitch, 0.2, vol * 0.34);
    playNoise(ctx, dest, now, {
      kind: 'white',
      duration: 0.14,
      attack: 0.002,
      gain: vol * 0.34,
      filterType: 'bandpass',
      filterFreqStart: 3600,
      filterFreqEnd: 1600,
      filterQ: 3.0,
    });
    return 0.25;
  },

  ModuleProc: (ctx, dest, now, pitch, vol) => {
    // Magical relic shimmer chime (Lydian sparkle)
    return playArpeggio(ctx, dest, now, [77, 81, 83, 88], 0.036, 0.28, pitch, vol * 0.52, 'celesta');
  },

  Rage: (ctx, dest, now, pitch, vol) => {
    // Fiery empowering low fifth surge
    playTone(ctx, dest, now, {
      type: 'sawtooth',
      freqStart: 146.8 * pitch,
      freqEnd: 174.6 * pitch,
      duration: 0.36,
      attack: 0.02,
      gain: vol * 0.38,
      filterType: 'lowpass',
      filterFreqStart: 420,
      filterFreqEnd: 1900,
      filterQ: 2.4,
    });
    playTone(ctx, dest, now, {
      type: 'sawtooth',
      freqStart: 220 * pitch,
      freqEnd: 261.6 * pitch,
      duration: 0.34,
      attack: 0.025,
      gain: vol * 0.32,
      detune: 8,
      filterType: 'lowpass',
      filterFreqStart: 500,
      filterFreqEnd: 2200,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.28,
      attack: 0.02,
      gain: vol * 0.34,
      filterType: 'bandpass',
      filterFreqStart: 700,
      filterFreqEnd: 2400,
    });
    return 0.39;
  },

  // =========================================================================
  // Explosions (3)
  // =========================================================================
  ExplosionEnemy: (ctx, dest, now, pitch, vol) => {
    // Punchy storybook pop-boom
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 185 * pitch,
      freqEnd: 44 * pitch,
      duration: 0.24,
      attack: 0.002,
      gain: vol * 0.78,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.26,
      attack: 0.003,
      gain: vol * 0.58,
      filterType: 'lowpass',
      filterFreqStart: 1650 * pitch,
      filterFreqEnd: 170,
      filterQ: 1.2,
    });
    playTone(ctx, dest, now + 0.02, {
      type: 'triangle',
      freqStart: 520 * pitch,
      freqEnd: 180 * pitch,
      duration: 0.09,
      attack: 0.002,
      gain: vol * 0.28,
    });
    return 0.29;
  },

  ExplosionBoss: (ctx, dest, now, pitch, vol) => {
    // Multi-stage triumphant boss detonation
    const offsets = [0, 0.16, 0.34];
    for (let i = 0; i < offsets.length; i++) {
      const t = now + offsets[i];
      const scale = i === 2 ? 1.0 : 0.72;
      playTone(ctx, dest, t, {
        type: 'sine',
        freqStart: (125 - i * 14) * pitch,
        freqEnd: 26 * pitch,
        duration: 0.45 + i * 0.1,
        attack: 0.004,
        gain: vol * 0.78 * scale,
      });
      playNoise(ctx, dest, t, {
        kind: 'pink',
        duration: 0.48 + i * 0.12,
        attack: 0.006,
        gain: vol * 0.58 * scale,
        filterType: 'lowpass',
        filterFreqStart: 2400 - i * 300,
        filterFreqEnd: 140,
      });
    }
    playArpeggio(ctx, dest, now + 0.36, [72, 79, 84, 91, 96], 0.045, 0.42, pitch, vol * 0.38, 'celesta');
    return 1.05;
  },

  ExplosionCrystal: (ctx, dest, now, pitch, vol) => {
    // Sparkling crystal shatter cluster
    const freqs = [1680, 2140, 2560, 3120, 3780];
    for (let i = 0; i < freqs.length; i++) {
      playCelestaNote(ctx, dest, now + i * 0.016, freqs[i] * pitch, 0.18 - i * 0.015, vol * 0.3);
    }
    playNoise(ctx, dest, now, {
      kind: 'white',
      duration: 0.16,
      attack: 0.002,
      gain: vol * 0.42,
      filterType: 'highpass',
      filterFreqStart: 2600,
      filterFreqEnd: 5200,
    });
    return 0.26;
  },

  // =========================================================================
  // Pickups & Currency (8)
  // =========================================================================
  DropXpCollect: (ctx, dest, now, pitch, vol) => {
    // Musical crystal droplet chime
    playCelestaNote(ctx, dest, now, 987.77 * pitch, 0.16, vol * 0.65);
    playTone(ctx, dest, now + 0.025, {
      type: 'sine',
      freqStart: 1318.5 * pitch,
      duration: 0.14,
      attack: 0.003,
      gain: vol * 0.42,
    });
    return 0.19;
  },

  DropSuperCrystalCollect: (ctx, dest, now, pitch, vol) => {
    // Sparkling super-crystal triad arpeggio
    return playArpeggio(ctx, dest, now, [84, 88, 91], 0.036, 0.24, pitch, vol * 0.56, 'celesta');
  },

  DropHPCollect: (ctx, dest, now, pitch, vol) => {
    // Warm affectionate heart-restore chime
    return playArpeggio(ctx, dest, now, [77, 82, 89], 0.048, 0.28, pitch, vol * 0.56, 'celesta');
  },

  DropEnergyCollect: (ctx, dest, now, pitch, vol) => {
    // Crisp cyan energy sip
    return playArpeggio(ctx, dest, now, [76, 83, 88], 0.04, 0.22, pitch, vol * 0.52, 'celesta');
  },

  PickupCollect: (ctx, dest, now, pitch, vol) => {
    // Cheerful storybook pickup ding
    return playArpeggio(ctx, dest, now, [79, 83, 86], 0.048, 0.26, pitch, vol * 0.58, 'celesta');
  },

  PickupBuy: (ctx, dest, now, pitch, vol) => {
    // Wooden marimba register tap + golden gem double-chime
    playMarimbaNote(ctx, dest, now, 523.25 * pitch, 0.1, vol * 0.48);
    playCelestaNote(ctx, dest, now + 0.05, 880 * pitch, 0.22, vol * 0.52);
    playCelestaNote(ctx, dest, now + 0.11, 1318.5 * pitch, 0.3, vol * 0.58);
    return 0.43;
  },

  PickupMajor: (ctx, dest, now, pitch, vol) => {
    // Celebratory major-upgrade fanfare
    const padNotes = [60, 64, 67, 71];
    for (const midi of padNotes) {
      playTone(ctx, dest, now + 0.12, {
        type: 'triangle',
        freqStart: midiToHz(midi) * pitch,
        duration: 0.85,
        attack: 0.08,
        gain: vol * 0.22,
        filterType: 'lowpass',
        filterFreqStart: 1500,
        filterFreqEnd: 700,
      });
    }
    return Math.max(
      0.98,
      playArpeggio(ctx, dest, now, [72, 76, 79, 83, 86, 91], 0.072, 0.48, pitch, vol * 0.54, 'celesta'),
    );
  },

  ScarabCaught: (ctx, dest, now, pitch, vol) => {
    // Playful scurrying marimba trill -> radiant golden Scarab chime
    playArpeggio(ctx, dest, now, [74, 78, 81], 0.036, 0.12, pitch, vol * 0.5, 'marimba');
    return Math.max(
      0.65,
      0.11 + playArpeggio(ctx, dest, now + 0.11, [74, 78, 81, 86, 93], 0.055, 0.38, pitch, vol * 0.56, 'celesta'),
    );
  },

  // =========================================================================
  // Progression & Stats (4)
  // =========================================================================
  LevelUp: (ctx, dest, now, pitch, vol) => {
    // Warm heroic level-up fanfare
    const chord = [60, 67, 72];
    for (const midi of chord) {
      playTone(ctx, dest, now + 0.18, {
        type: 'triangle',
        freqStart: midiToHz(midi) * pitch,
        duration: 0.75,
        attack: 0.06,
        gain: vol * 0.26,
        filterType: 'lowpass',
        filterFreqStart: 1600,
      });
    }
    return Math.max(
      0.96,
      playArpeggio(ctx, dest, now, [72, 76, 79, 84, 88, 91], 0.068, 0.46, pitch, vol * 0.58, 'celesta'),
    );
  },

  StatsUp: (ctx, dest, now, pitch, vol) => {
    // Tactile rising fifth upgrade chime + subtle wood click
    playMarimbaNote(ctx, dest, now, 523.25 * pitch, 0.12, vol * 0.46);
    playCelestaNote(ctx, dest, now + 0.055, 783.99 * pitch, 0.24, vol * 0.54);
    return 0.32;
  },

  StatsDown: (ctx, dest, now, pitch, vol) => {
    // Gentle polite descending fifth refund tap
    playMarimbaNote(ctx, dest, now, 659.25 * pitch, 0.11, vol * 0.44);
    playMarimbaNote(ctx, dest, now + 0.06, 440 * pitch, 0.16, vol * 0.42);
    return 0.25;
  },

  StatsMaxed: (ctx, dest, now, pitch, vol) => {
    // Radiant gilded stat-max chord flourish
    return playArpeggio(ctx, dest, now, [72, 79, 86, 88, 96], 0.048, 0.44, pitch, vol * 0.56, 'celesta');
  },

  // =========================================================================
  // World, NPCs & Bosses (6)
  // =========================================================================
  CheckpointActivation: (ctx, dest, now, pitch, vol) => {
    // Resonant shrine bell gong + crystalline halo
    const partials = [220, 330, 440, 660];
    for (let i = 0; i < partials.length; i++) {
      playTone(ctx, dest, now, {
        type: i === 0 ? 'sine' : 'triangle',
        freqStart: partials[i] * pitch,
        duration: 0.85 - i * 0.08,
        attack: 0.015 + i * 0.01,
        gain: vol * (0.44 - i * 0.08),
        filterType: 'lowpass',
        filterFreqStart: 2200,
        filterFreqEnd: 650,
      });
    }
    playArpeggio(ctx, dest, now + 0.08, [81, 88, 93], 0.075, 0.48, pitch, vol * 0.4, 'celesta');
    return 0.9;
  },

  NpcFreeJingle: (ctx, dest, now, pitch, vol) => {
    // Joyful storybook NPC rescue melody
    playArpeggio(ctx, dest, now, [67, 71, 74], 0.09, 0.24, pitch, vol * 0.36, 'marimba');
    return Math.max(
      0.85,
      playArpeggio(ctx, dest, now, [79, 81, 83, 86, 88, 91], 0.075, 0.36, pitch, vol * 0.54, 'celesta'),
    );
  },

  NpcGreet: (ctx, dest, now, pitch, vol) => {
    // Cute expressive two-syllable storybook chirp
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 510 * pitch,
      freqEnd: 690 * pitch,
      duration: 0.09,
      attack: 0.01,
      gain: vol * 0.58,
    });
    playTone(ctx, dest, now + 0.1, {
      type: 'sine',
      freqStart: 620 * pitch,
      freqMid: 780 * pitch,
      freqEnd: 710 * pitch,
      midRatio: 0.6,
      duration: 0.12,
      attack: 0.01,
      gain: vol * 0.55,
    });
    return 0.24;
  },

  BossDoorOpen: (ctx, dest, now, pitch, vol) => {
    // Heavy ancient stone gate unsealing rumble + lock clunk
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 78 * pitch,
      freqEnd: 40 * pitch,
      duration: 0.72,
      attack: 0.04,
      gain: vol * 0.72,
    });
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.75,
      attack: 0.05,
      gain: vol * 0.56,
      filterType: 'lowpass',
      filterFreqStart: 380,
      filterFreqMid: 620,
      filterFreqEnd: 160,
      filterQ: 1.8,
    });
    playMarimbaNote(ctx, dest, now + 0.12, 196 * pitch, 0.22, vol * 0.45);
    playMarimbaNote(ctx, dest, now + 0.45, 293.66 * pitch, 0.28, vol * 0.48);
    return 0.8;
  },

  BossAppear: (ctx, dest, now, pitch, vol) => {
    // Dramatic orchestral timpani boom + ominous brass swell
    playTone(ctx, dest, now, {
      type: 'sine',
      freqStart: 105 * pitch,
      freqEnd: 42 * pitch,
      duration: 0.52,
      attack: 0.005,
      gain: vol * 0.8,
    });
    const brassNotes = [50, 56, 62]; // D3, Ab3, D4 dramatic tritone/octave
    for (const midi of brassNotes) {
      playTone(ctx, dest, now + 0.05, {
        type: 'sawtooth',
        freqStart: midiToHz(midi) * pitch,
        duration: 0.78,
        attack: 0.14,
        gain: vol * 0.26,
        filterType: 'lowpass',
        filterFreqStart: 360,
        filterFreqEnd: 1450,
        filterQ: 2.0,
      });
    }
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.45,
      attack: 0.02,
      gain: vol * 0.36,
      filterType: 'lowpass',
      filterFreqStart: 750,
      filterFreqEnd: 180,
    });
    return 0.86;
  },

  BossTransformB: (ctx, dest, now, pitch, vol) => {
    // Form-2 metamorphosis: rising energy surge + deep drop + jagged crystal swell
    playTone(ctx, dest, now, {
      type: 'sawtooth',
      freqStart: 110 * pitch,
      freqEnd: 640 * pitch,
      duration: 0.52,
      attack: 0.04,
      gain: vol * 0.4,
      filterType: 'bandpass',
      filterFreqStart: 320,
      filterFreqEnd: 2800,
      filterQ: 2.5,
    });
    playTone(ctx, dest, now + 0.42, {
      type: 'sine',
      freqStart: 145 * pitch,
      freqEnd: 30 * pitch,
      duration: 0.55,
      attack: 0.005,
      gain: vol * 0.85,
    });
    playNoise(ctx, dest, now + 0.4, {
      kind: 'white',
      duration: 0.48,
      attack: 0.01,
      gain: vol * 0.48,
      filterType: 'lowpass',
      filterFreqStart: 3400,
      filterFreqEnd: 220,
    });
    playArpeggio(ctx, dest, now + 0.44, [74, 77, 80, 86], 0.045, 0.36, pitch, vol * 0.4, 'celesta');
    return 1.02;
  },

  // =========================================================================
  // Races, Arena & Secrets (8)
  // =========================================================================
  RaceTimerStart: (ctx, dest, now, pitch, vol) => {
    // Energetic race launch horn/chime
    return playArpeggio(ctx, dest, now, [76, 81, 88], 0.07, 0.32, pitch, vol * 0.6, 'celesta');
  },

  RaceTime: (ctx, dest, now, pitch, vol) => {
    // Crisp checkpoint gate ping
    playCelestaNote(ctx, dest, now, 880 * pitch, 0.2, vol * 0.62);
    playCelestaNote(ctx, dest, now + 0.03, 1318.5 * pitch, 0.18, vol * 0.44);
    return 0.24;
  },

  RaceTimeVictory: (ctx, dest, now, pitch, vol) => {
    // Exuberant victory fanfare
    const notes = [72, 76, 79, 84, 79, 84];
    const times = [0, 0.08, 0.16, 0.24, 0.38, 0.48];
    for (let i = 0; i < notes.length; i++) {
      const dur = i === notes.length - 1 ? 0.5 : 0.18;
      playCelestaNote(ctx, dest, now + times[i], midiToHz(notes[i]) * pitch, dur, vol * 0.56);
      playMarimbaNote(ctx, dest, now + times[i], midiToHz(notes[i] - 12) * pitch, dur * 0.7, vol * 0.32);
    }
    return 1.02;
  },

  RaceTimeDefeat: (ctx, dest, now, pitch, vol) => {
    // Sympathetic descending cadence
    return playArpeggio(ctx, dest, now, [76, 75, 74, 72], 0.13, 0.34, pitch, vol * 0.52, 'triangle');
  },

  ArenaComplete: (ctx, dest, now, pitch, vol) => {
    // Triumphant arena stage clear fanfare
    playArpeggio(ctx, dest, now, [62, 66, 69, 74], 0.065, 0.35, pitch, vol * 0.4, 'marimba');
    return Math.max(
      0.78,
      playArpeggio(ctx, dest, now + 0.04, [74, 78, 81, 86], 0.075, 0.45, pitch, vol * 0.56, 'celesta'),
    );
  },

  ArenaPerfect: (ctx, dest, now, pitch, vol) => {
    // Dazzling hitless-medal cascade + majestic major-9th sustain
    playArpeggio(ctx, dest, now, [74, 78, 81, 85, 88, 93, 98], 0.052, 0.48, pitch, vol * 0.52, 'celesta');
    for (const midi of [62, 69, 74, 78]) {
      playTone(ctx, dest, now + 0.22, {
        type: 'triangle',
        freqStart: midiToHz(midi) * pitch,
        duration: 0.85,
        attack: 0.08,
        gain: vol * 0.22,
        filterType: 'lowpass',
        filterFreqStart: 1900,
      });
    }
    return 1.1;
  },

  Teleport: (ctx, dest, now, pitch, vol) => {
    // Swirling magical warp vortex
    playNoise(ctx, dest, now, {
      kind: 'pink',
      duration: 0.58,
      attack: 0.08,
      gain: vol * 0.42,
      filterType: 'bandpass',
      filterFreqStart: 320,
      filterFreqMid: 3100,
      filterFreqEnd: 780,
      filterQ: 2.8,
    });
    playArpeggio(ctx, dest, now, [72, 76, 79, 84, 88, 91, 96], 0.055, 0.26, pitch, vol * 0.42, 'celesta');
    return 0.66;
  },

  Secret: (ctx, dest, now, pitch, vol) => {
    // Classic nostalgic secret-discovery celesta cadence
    return playArpeggio(
      ctx,
      dest,
      now,
      [79, 78, 75, 69, 68, 76, 80, 84],
      0.072,
      0.34,
      pitch,
      vol * 0.55,
      'celesta',
    );
  },

  // =========================================================================
  // UI & Menu (4)
  // =========================================================================
  MenuNavigation: (ctx, dest, now, pitch, vol) => {
    // Warm wooden-marimba click
    return playMarimbaNote(ctx, dest, now, 587.33 * pitch, 0.055, vol * 0.65);
  },

  MenuSubmit: (ctx, dest, now, pitch, vol) => {
    // Tactile bright wooden-marimba + celesta confirm double-chime
    playMarimbaNote(ctx, dest, now, 523.25 * pitch, 0.09, vol * 0.52);
    playCelestaNote(ctx, dest, now + 0.042, 783.99 * pitch, 0.16, vol * 0.54);
    return 0.22;
  },

  MenuCancel: (ctx, dest, now, pitch, vol) => {
    // Soft descending wooden-marimba cancel tap
    playMarimbaNote(ctx, dest, now, 523.25 * pitch, 0.07, vol * 0.48);
    playMarimbaNote(ctx, dest, now + 0.045, 392 * pitch, 0.1, vol * 0.44);
    return 0.17;
  },

  Failure: (ctx, dest, now, pitch, vol) => {
    // Gentle muted double-bonk
    playTone(ctx, dest, now, {
      type: 'triangle',
      freqStart: 225 * pitch,
      freqEnd: 175 * pitch,
      duration: 0.095,
      attack: 0.004,
      gain: vol * 0.55,
      filterType: 'lowpass',
      filterFreqStart: 700,
    });
    playTone(ctx, dest, now + 0.1, {
      type: 'triangle',
      freqStart: 185 * pitch,
      freqEnd: 138 * pitch,
      duration: 0.12,
      attack: 0.004,
      gain: vol * 0.55,
      filterType: 'lowpass',
      filterFreqStart: 620,
    });
    return 0.24;
  },
};

export function hasProceduralSfx(id: SfxId): boolean {
  return typeof PROCEDURAL_SFX_SYNTHS[id] === 'function';
}

export function playProceduralSfx(
  ctx: BaseAudioContext,
  dest: AudioNode,
  id: SfxId,
  params: ProceduralSfxParams,
): number {
  const synth = PROCEDURAL_SFX_SYNTHS[id];
  const start = Math.max(ctx.currentTime, params.when ?? ctx.currentTime);
  const safePitch = Math.max(0.25, Math.min(4.0, params.pitch));
  const safeVol = Math.max(0.001, Math.min(1.5, params.volume));
  return synth(ctx, dest, start, safePitch, safeVol);
}

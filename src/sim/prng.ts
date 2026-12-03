/**
 * Deterministic 32-bit PRNG for Headless 50 Hz Simulation
 *
 * Pure, DOM-free, zero Math.random(). All randomness mutates `state.rngState`
 * using a full-period Mulberry32 step so replays with the same seed and inputs
 * are bit-identical across Node and browsers.
 */

export const DEFAULT_RNG_SEED = 0x9e3779b9 >>> 0;

export interface RngStateContainer {
  rngState: number;
}

export interface UidStateContainer {
  nextEntityUid: number;
}

/** Normalize any numeric seed into an unsigned 32-bit integer. */
export function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) {
    return DEFAULT_RNG_SEED;
  }
  return (seed >>> 0) || DEFAULT_RNG_SEED;
}

/** Advance Mulberry32 state by one step and return an unsigned 32-bit integer in [0, 2^32 - 1]. */
export function nextUint32(state: RngStateContainer): number {
  const s = (state.rngState + 0x6d2b79f5) >>> 0;
  state.rngState = s;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

/** Return a deterministic float uniformly distributed in [0, 1). */
export function nextFloat(state: RngStateContainer): number {
  return nextUint32(state) / 4294967296;
}

/** Return a deterministic float uniformly distributed in [min, max). */
export function nextRange(state: RngStateContainer, min: number, max: number): number {
  return min + (max - min) * nextFloat(state);
}

/** Return a deterministic signed float uniformly distributed in [-1, 1). */
export function nextSigned(state: RngStateContainer): number {
  return nextFloat(state) * 2 - 1;
}

/** Return a deterministic integer in [minInclusive, maxExclusive). */
export function nextInt(
  state: RngStateContainer,
  minInclusive: number,
  maxExclusive: number,
): number {
  const span = Math.floor(maxExclusive) - Math.floor(minInclusive);
  if (span <= 1) {
    return Math.floor(minInclusive);
  }
  return Math.floor(minInclusive) + (nextUint32(state) % span);
}

/** Deterministic Bernoulli trial with probability in [0, 1]. */
export function nextChance(state: RngStateContainer, probability: number): boolean {
  if (probability <= 0) return false;
  if (probability >= 1) return true;
  return nextFloat(state) < probability;
}

/** Deterministically pick an element from a non-empty readonly array. */
export function pickRandom<T>(state: RngStateContainer, items: readonly T[]): T | undefined {
  if (items.length === 0) return undefined;
  return items[nextUint32(state) % items.length];
}

/** Allocate the next deterministic monotonically increasing entity UID. */
export function allocateUid(state: UidStateContainer): number {
  const uid = state.nextEntityUid;
  state.nextEntityUid = uid + 1;
  return uid;
}

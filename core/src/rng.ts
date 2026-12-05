import { C } from "./data"

/** Seed a xorshift32 state. 0 is not a valid state, so it maps to a fixed constant. */
export function seedRng(seed: number): number {
  const s = seed >>> 0
  return s === 0 ? C.rng.zeroSeedReplacement : s
}

/** One xorshift32 step (13, 17, 5) on an unsigned 32-bit state. */
export function xorshift32(x: number): number {
  x = (x ^ (x << 13)) >>> 0
  x = (x ^ (x >>> 17)) >>> 0
  x = (x ^ (x << 5)) >>> 0
  return x
}

/** Advance the state held in `s.rng` and return a draw in [0, 1): u32 / 2^32. */
export function draw(s: { rng: number }): number {
  s.rng = xorshift32(s.rng)
  return s.rng / 4294967296
}

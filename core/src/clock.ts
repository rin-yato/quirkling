import { C } from "./data"

export const HZ = C.clock.hz
/** Seconds per tick. */
export const H = 1 / HZ

/** Delay in whole ticks for an integer number of ms: the first tick whose time is >= the due time. ceil(3·ms/25). */
export function ticks(ms: number): number {
  return Math.ceil((ms * 3) / 25)
}

/** Elapsed ms for a tick count: n·25/3. */
export function msOf(n: number): number {
  return (n * 25) / 3
}

/** Conformance harness: runs scenarios and vectors exactly as the runner protocol defines (spec §15). */
import { C, CHANNELS } from "./data"
import { SPEC_VERSION } from "./name"
import { create, step, type QuirklingEvent, type Options, type State } from "./engine"
import { pose, flattenPose, POSE_KEYS, blinkFactor } from "./pose"
import { resolve, type QuirklingConfig } from "./resolve"
import { geometry, bodyOutline, eyeRects, shapeN } from "./geometry"
import { favicon } from "./favicon"
import { seedRng, xorshift32 } from "./rng"
import { ticks } from "./clock"

export interface Scenario {
  id: string
  title?: string
  level?: string
  features?: string[]
  config?: QuirklingConfig
  options?: Options
  /** Number of steps to run. */ ticks: number
  /** Sample every n ticks (default 4). */ sample?: number
  events: (QuirklingEvent & { tick: number })[]
  /** Ticks to render in the informative strip. */ strip?: number[]
}

/** Round to 6 decimals for golden files (the comparison tolerance is 1e-4). */
export const r6 = (v: number) => {
  const r = Math.round(v * 1e6) / 1e6
  return Object.is(r, -0) ? 0 : r
}

export interface TraceLine { t: number; mood: string; c: number[]; p: number[] }
export interface TraceHeader { type: "header"; spec: string; scenario: string; hz: number; sample: number; ticks: number; channels: string[]; pose: string[] }

export function traceLine(s: State): TraceLine {
  const p = pose(s)
  return { t: s.tick, mood: p.mood, c: CHANNELS.map((k) => r6(s.ch[k].x)), p: flattenPose(p).map(r6) }
}

/** Run a scenario; calls `onSample` at every sampled tick (state after `t` steps). */
export function runScenario(sc: Scenario, onSample?: (s: State) => void): { header: TraceHeader; lines: TraceLine[] } {
  const sample = sc.sample ?? 4
  const s = create(sc.config ?? {}, sc.options ?? {})
  const byTick = new Map<number, QuirklingEvent[]>()
  for (const e of sc.events) {
    const { tick, ...ev } = e
    if (!byTick.has(tick)) byTick.set(tick, [])
    byTick.get(tick)!.push(ev as QuirklingEvent)
  }
  const lines: TraceLine[] = []
  const take = () => { lines.push(traceLine(s)); onSample?.(s) }
  take()
  while (s.tick < sc.ticks) {
    step(s, byTick.get(s.tick) ?? [])
    if (s.tick % sample === 0 || s.tick === sc.ticks) take()
  }
  return { header: { type: "header", spec: SPEC_VERSION, scenario: sc.id, hz: C.clock.hz, sample, ticks: sc.ticks, channels: CHANNELS, pose: POSE_KEYS }, lines }
}

export function traceJSONL(sc: Scenario): string {
  const { header, lines } = runScenario(sc)
  return [header, ...lines].map((l) => JSON.stringify(l)).join("\n") + "\n"
}

/** Round every number in a JSON value. */
export function roundDeep(v: unknown): unknown {
  if (typeof v === "number") return r6(v)
  if (Array.isArray(v)) return v.map(roundDeep)
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, roundDeep(x)]))
  return v
}

export type VectorInput = { kind: string; input: any }

/** Compute a vector's expected output. */
export function runVector({ kind, input }: VectorInput): unknown {
  switch (kind) {
    case "rng": {
      let x = seedRng(input.seed)
      const u32: number[] = [], u: number[] = []
      for (let i = 0; i < input.draws; i++) { x = xorshift32(x); u32.push(x); u.push(x / 4294967296) }
      return { u32, u }
    }
    case "ticks": return { ticks: (input.ms as number[]).map(ticks) }
    case "shapeN": return { n: (input.s as number[]).map(shapeN) }
    case "blink": return { factor: (input.ms as number[]).map(blinkFactor) }
    case "springs": {
      const { k, c } = (C.springs.sets as Record<string, { k: number; c: number }>)[input.set]
      let x = input.x as number, v = input.v as number
      const t = input.t as number, h = 1 / C.clock.hz, eps = C.springs.restEpsilon
      const want = new Set<number>(input.sample), rows: { tick: number; x: number; v: number }[] = []
      for (let i = 1; i <= input.steps; i++) {
        v += (-k * (x - t) - c * v) * h
        x += v * h
        if (Math.abs(v) < eps && Math.abs(x - t) < eps) { x = t; v = 0 }
        if (want.has(i)) rows.push({ tick: i, x, v })
      }
      return { rows }
    }
    case "geometry": {
      const cfg = resolve(input.config ?? {}).resolved, G = geometry(cfg)
      const { ring, pupils, ...nums } = G
      return { ...nums, ring, pupils, eyes: eyeRects(G), ...(input.omitBody ? {} : { body: bodyOutline(cfg) }) }
    }
    case "resolve": {
      const r = resolve(input.config)
      return { resolved: r.resolved, adjusted: r.adjusted, warnings: r.warnings, errors: r.errors }
    }
    case "trace": {
      // input: { scenario, at: number[], fields: string[] } → rows of the named channel/pose fields at the given ticks
      const sc = { ...input.scenario, sample: 1 } as Scenario
      const want = new Set<number>(input.at)
      const rows: Record<string, unknown>[] = []
      runScenario(sc, (s) => {
        if (!want.has(s.tick)) return
        const line = traceLine(s), row: Record<string, unknown> = { t: s.tick, mood: line.mood }
        for (const f of input.fields as string[]) {
          const ci = CHANNELS.indexOf(f), pi = POSE_KEYS.indexOf(f)
          if (ci >= 0) row[f] = s.ch[f].x
          else if (pi >= 0) row[f] = flattenPose(pose(s))[pi]
          else throw new Error("unknown field " + f)
        }
        rows.push(row)
      })
      return { rows }
    }
    case "favicon": {
      const F = favicon(resolve(input.config ?? {}).resolved)
      return F
    }
    default: throw new Error("unknown vector kind " + kind)
  }
}

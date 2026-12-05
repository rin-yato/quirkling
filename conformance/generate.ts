#!/usr/bin/env bun
/**
 * Regenerates every golden from the reference core: T2 traces for each scenario, and T0/T1 vectors
 * (generated sets below + the `example` blocks in spec/src). Never edit the outputs by hand.
 */
import { Glob } from "bun"
import { traceJSONL, runVector, roundDeep, formatJSON, type Scenario } from "../core/src"
import { extractExamples } from "../spec/examples"

const ROOT = new URL("..", import.meta.url).pathname
const LEVEL: Record<string, string> = { resolve: "L0", geometry: "L0", favicon: "L0", shapeN: "L0", ticks: "L1", springs: "L1", blink: "L2", rng: "L2", trace: "L2" }

const looks: Record<string, object> = {
  default: {},
  "eyes-dot": { eyes: { shape: "dot" } }, "eyes-vpill": { eyes: { shape: "vpill" } }, "eyes-hpill": { eyes: { shape: "hpill" } },
  "eyes-ring": { eyes: { shape: "ring" } }, "eyes-ring-small": { eyes: { shape: "ring", size: 0.08 } }, "pupils": { eyes: { pupils: true, spacing: 0.5 } },
  "aspect-tall": { body: { aspect: -0.6 } }, "aspect-wide": { body: { aspect: 0.6 } },
  "roundness-0": { body: { roundness: 0 } }, "roundness-0.005-wobble": { body: { roundness: 0.005, wobble: 0.3 } }, "roundness-0.25": { body: { roundness: 0.25 } }, "roundness-1": { body: { roundness: 1 } },
  "hand-drawn": { body: { wobble: 0.7, roundness: 0.62 } }, "dim-wide": { eyes: { spacing: 0.66, size: 0.13, height: 0.44 } },
  "big-eyes": { eyes: { size: 0.22 } }, "tall-up": { body: { aspect: -0.6 }, eyes: { height: 0.3, shape: "vpill", size: 0.13 } },
  "edge-eyes": { eyes: { size: 0.3, spacing: 0.8, height: 0.75 } },
}
const resolves: Record<string, unknown> = {
  empty: {}, "full-default": { spec: "0.1", name: "Quirkling", body: { roundness: 0.5 }, eyes: { shape: "tall" } },
  "range-high": { body: { roundness: 2, aspect: 3, wobble: 9 }, eyes: { size: 1, spacing: 1, height: 1 } },
  "range-low": { body: { roundness: -1, aspect: -3, wobble: -1 }, eyes: { size: 0, spacing: 0, height: 0 } },
  "enum-bad": { eyes: { shape: "star" } }, "type-bad": { body: { roundness: "0.5" }, eyes: { pupils: 1 }, behavior: "yes" },
  "unknown-keys": { hat: true, body: { tail: 1 } }, "spec-major": { spec: "1.0" }, "spec-malformed": { spec: "v0" }, "spec-minor": { spec: "0.9" },
  "color-bad": { color: { body: "blue", eye: "#fff", glint: "#FFB80080" } }, "idle-float": { behavior: { idleMs: 1234.5 } },
  "idle-low": { behavior: { idleMs: 10 } }, "not-object": [1, 2],
  "nan": { body: { aspect: null } },
}

async function writeVector(dir: string, v: { id: string; kind: string; features: string[]; input: unknown; source?: string }) {
  const expected = roundDeep(runVector({ kind: v.kind, input: v.input }))
  await Bun.write(`${ROOT}conformance/vectors/${dir}/${v.id}.json`, formatJSON({ id: v.id, kind: v.kind, level: LEVEL[v.kind], features: v.features, ...(v.source ? { source: v.source } : {}), input: v.input, expected }))
}

await Bun.$`rm -rf ${ROOT}conformance/vectors ${ROOT}conformance/traces`.quiet()
let nv = 0, nt = 0
for (const [id, config] of Object.entries(looks)) {
  await writeVector("geometry", { id: "geometry-" + id, kind: "geometry", features: ["geometry"], input: { config } }); nv++
  await writeVector("favicon", { id: "favicon-" + id, kind: "favicon", features: ["favicon"], input: { config } }); nv++
}
for (const [id, config] of Object.entries(resolves)) { await writeVector("resolve", { id: "resolve-" + id, kind: "resolve", features: ["resolve"], input: { config } }); nv++ }
for (const seed of [1, 0, 7, 42, 4294967295]) { await writeVector("rng", { id: "rng-seed-" + seed, kind: "rng", features: ["rng"], input: { seed, draws: 16 } }); nv++ }
await writeVector("clock", { id: "ticks-table", kind: "ticks", features: ["clock"], input: { ms: [0, 1, 8, 9, 25, 50, 60, 70, 90, 95, 100, 110, 120, 200, 260, 420, 520, 600, 900, 1100, 1300, 1400, 1500, 1600, 1700, 1800, 2050, 2200, 2600, 2720, 4000, 20000] } }); nv++
await writeVector("geometry", { id: "shapeN-table", kind: "shapeN", features: ["geometry"], input: { s: [0, 0.01, 0.1, 0.25, 0.45, 0.5, 0.62, 0.75, 0.86, 1] } }); nv++
await writeVector("dynamics", { id: "blink-curve", kind: "blink", features: ["blink"], input: { ms: [-5, 0, 10, 35, 69, 70, 80, 94.9, 95, 120, 150, 199, 200, 300] } }); nv++
for (const set of ["body", "eye", "gaze", "soft"]) { await writeVector("dynamics", { id: "springs-step-" + set, kind: "springs", features: ["springs"], input: { set, x: 0, v: 0, t: 1, steps: 240, sample: [1, 2, 3, 6, 12, 24, 36, 48, 60, 90, 120, 180, 240] } }); nv++ }
for (const ex of await extractExamples(ROOT + "spec/src")) {
  await writeVector("examples", { id: ex.id, kind: ex.kind, features: ex.features, input: ex.input, source: ex.file }); nv++
}
for await (const f of new Glob("*.json").scan(ROOT + "conformance/scenarios")) {
  const sc = (await Bun.file(ROOT + "conformance/scenarios/" + f).json()) as Scenario
  await Bun.write(`${ROOT}conformance/traces/${sc.id}.jsonl`, traceJSONL(sc)); nt++
}
console.log(`wrote ${nv} vectors and ${nt} traces`)

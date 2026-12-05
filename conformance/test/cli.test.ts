import { describe, expect, test } from "bun:test"
import { compareTrace, compareValue } from "../cli/compare"
import { levelNote } from "../cli/run"

const ROOT = new URL("../../", import.meta.url).pathname

describe("compare", () => {
  test("values within tolerance pass, outside fail", () => {
    expect(compareValue({ a: [1, 2] }, { a: [1.00005, 2] }, 1e-4).ok).toBe(true)
    expect(compareValue({ a: [1, 2] }, { a: [1.0002, 2] }, 1e-4)).toEqual({ ok: false, detail: "$.a[0]: expected 1, got 1.0002" })
    expect(compareValue({ a: 1 }, { a: 1, b: 2 }, 1e-4).ok).toBe(false)
    expect(compareValue("x", "y", 1e-4).ok).toBe(false)
  })
  test("trace diff reports the tick and field", async () => {
    const golden = await Bun.file(ROOT + "conformance/traces/act-hop.jsonl").text()
    expect(compareTrace(golden, golden, 1e-4).ok).toBe(true)
    const lines = golden.trim().split("\n")
    const l = JSON.parse(lines[5]); l.p[1] += 0.01; lines[5] = JSON.stringify(l)
    const r = compareTrace(golden, lines.join("\n"), 1e-4)
    expect(r.ok).toBe(false)
    expect(!r.ok && r.detail).toContain("root.ty")
    const m = JSON.parse(lines[6]); m.mood = "happy"; lines[6] = JSON.stringify(m)
    expect(compareTrace(golden, lines.slice(0, 4).join("\n"), 1e-4).ok).toBe(false)
  })
})

describe("cli", () => {
  test("a runner with a wrong constant fails", async () => {
    // a broken port: same engine, but the hop gravity is 2% off
    const runner = `bun -e 'import C from "${ROOT}spec/data/constants.json"; C.hop.gravity = 2652; await import("${ROOT}core/runner.ts")'`
    const p = Bun.spawn(["bun", ROOT + "conformance/cli/index.ts", "--runner", runner, "--only", "act-hop,click,ticks-table", "--report", "/dev/null"], { stdout: "pipe", stderr: "pipe" })
    const out = await new Response(p.stdout).text()
    expect(await p.exited).toBe(1)
    expect(out).toContain("FAIL  L2  scenario act-hop")
    expect(out).toContain("PASS  L1  vector   ticks-table")
  }, 30000)
})

describe("summary", () => {
  const lv = (fails: Record<string, number>) => Object.fromEntries(["L0", "L1", "L2", "L3", "L4"].map((l) => [l, { pass: 10 - (fails[l] ?? 0), total: 10 }]))
  test("explains a failing low level", () => {
    expect(levelNote(lv({}))).toBe("")
    expect(levelNote(lv({ L0: 2 }))).toBe(" (L0 failing: 2; L1–L4 all pass)")
    expect(levelNote(lv({ L1: 1, L3: 4 }))).toBe(" (L1 failing: 1, L3 failing: 4; L2, L4 pass)")
    expect(levelNote(lv({ L3: 1 }))).toBe(" (L3 failing: 1; L4 passes)")
    expect(levelNote(lv({ L4: 1 }))).toBe(" (L4 failing: 1)")
  })
})

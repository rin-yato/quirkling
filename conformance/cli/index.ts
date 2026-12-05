#!/usr/bin/env bun
/**
 * quirkling-conformance: feeds every scenario and vector to a runner and diffs its output with the goldens.
 *   bun conformance/cli/index.ts --runner "<command>" [--level L0..L4] [--only id,id] [--tol 1e-4] [--report file] [--jobs 8]
 * Runner protocol (spec §15.4): stdin = one JSON document (a scenario, or a vector input {kind, input});
 * stdout = JSONL trace (scenario) or one JSON line (vector).
 */
import { Glob } from "bun"
import { compareTrace, compareValue } from "./compare"

const ROOT = new URL("../../", import.meta.url).pathname
const args = new Map<string, string>()
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1])
const runner = args.get("runner")
if (!runner) { console.error('usage: quirkling-conformance --runner "<command>" [--level L3] [--only ids] [--tol 1e-4] [--report conformance-report.json]'); process.exit(2) }
const maxLevel = Number((args.get("level") ?? "L4").slice(1))
const only = args.get("only")?.split(",")
const tol = Number(args.get("tol") ?? 1e-4)
const jobs = Number(args.get("jobs") ?? 8)
const reportPath = args.get("report") ?? "conformance-report.json"

interface Item { id: string; type: "scenario" | "vector"; level: number; features: string[]; stdin: string; golden: string; tol: number }
const items: Item[] = []
for await (const f of new Glob("*.json").scan(ROOT + "conformance/scenarios")) {
  const sc = await Bun.file(ROOT + "conformance/scenarios/" + f).json()
  items.push({ id: sc.id, type: "scenario", level: Number((sc.level ?? "L2").slice(1)), features: sc.features ?? [], stdin: JSON.stringify(sc), golden: ROOT + `conformance/traces/${sc.id}.jsonl`, tol: sc.tolerance ?? tol })
}
for await (const f of new Glob("**/*.json").scan(ROOT + "conformance/vectors")) {
  const v = await Bun.file(ROOT + "conformance/vectors/" + f).json()
  items.push({ id: v.id, type: "vector", level: Number(v.level.slice(1)), features: v.features ?? [], stdin: JSON.stringify({ kind: v.kind, input: v.input }), golden: ROOT + "conformance/vectors/" + f, tol: v.kind === "resolve" ? 1e-6 : tol })
}
const todo = items.filter((i) => i.level <= maxLevel && (!only || only.includes(i.id))).sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))

async function runOne(it: Item) {
  const p = Bun.spawn(["sh", "-c", runner!], { stdin: new TextEncoder().encode(it.stdin), stdout: "pipe", stderr: "pipe" })
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited])
  if (code !== 0) return { ok: false, detail: `runner exited ${code}: ${err.trim().split("\n").slice(-3).join(" | ")}` }
  try {
    if (it.type === "scenario") return compareTrace(await Bun.file(it.golden).text(), out, it.tol)
    const want = (await Bun.file(it.golden).json()).expected
    const got = JSON.parse(out.trim().split("\n").pop()!)
    return compareValue(want, got, it.tol)
  } catch (e) { return { ok: false, detail: "bad runner output: " + (e as Error).message } }
}

const results: { id: string; type: string; level: string; ok: boolean; detail?: string }[] = []
let next = 0
await Promise.all(Array.from({ length: jobs }, async () => {
  while (next < todo.length) {
    const it = todo[next++]
    const r = await runOne(it)
    results.push({ id: it.id, type: it.type, level: "L" + it.level, ok: r.ok, ...(r.ok ? {} : { detail: r.detail }) })
  }
}))
results.sort((a, b) => a.level.localeCompare(b.level) || a.id.localeCompare(b.id))
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.level}  ${r.type.padEnd(8)} ${r.id}${r.ok ? "" : "\n      " + r.detail}`)
const byLevel: Record<string, { pass: number; total: number }> = {}
for (const r of results) { const b = (byLevel[r.level] ??= { pass: 0, total: 0 }); b.total++; if (r.ok) b.pass++ }
const passed = results.filter((r) => r.ok).length
const levelOk = Object.entries(byLevel).sort().filter(([, b]) => b.pass === b.total).map(([l]) => l)
let highest = "none"
for (const l of ["L0", "L1", "L2", "L3", "L4"]) { if (!byLevel[l] || levelOk.includes(l)) { if (byLevel[l]) highest = l } else break }
console.log(`\n${passed}/${results.length} passed · ` + Object.entries(byLevel).sort().map(([l, b]) => `${l} ${b.pass}/${b.total}`).join(" · ") + ` · highest level passed: ${highest}`)
await Bun.write(reportPath, JSON.stringify({ spec: "0.1", runner, tolerance: tol, passed, total: results.length, levels: byLevel, highestLevel: highest, results }, null, 2) + "\n")
process.exit(passed === results.length ? 0 : 1)

/**
 * quirkling-conformance: feeds every scenario and vector to a runner and diffs its output with the goldens.
 * Runner protocol (spec §15.4): stdin = one JSON document (a scenario, or a vector input {kind, input});
 * stdout = JSONL trace (scenario) or one JSON line (vector). Node-compatible, so it also ships as one bundled file.
 */
import { spawn } from "node:child_process"
import { writeFileSync } from "node:fs"
import { compareTrace, compareValue } from "./compare"

/** One check. `golden` is the trace JSONL (scenario) or the expected value as JSON (vector). `tol` overrides --tol. */
export interface Item { id: string; type: "scenario" | "vector"; level: number; stdin: string; golden: string; tol?: number }

const USAGE = 'usage: quirkling-conformance --runner "<command>" [--level L0..L4] [--only id,id] [--tol 1e-4] [--report conformance-report.json] [--jobs 8]'

function exec(cmd: string, stdin: string): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((res) => {
    const p = spawn(cmd, { shell: true, stdio: ["pipe", "pipe", "pipe"] })
    let out = "", err = ""
    p.stdout.setEncoding("utf8").on("data", (d) => (out += d))
    p.stderr.setEncoding("utf8").on("data", (d) => (err += d))
    p.on("error", (e) => res({ code: 127, out, err: String(e) }))
    p.on("close", (code) => res({ code, out, err }))
    p.stdin.on("error", () => {}) // the runner may exit without reading stdin
    p.stdin.end(stdin)
  })
}

export async function main(argv: string[], items: Item[]): Promise<number> {
  const args = new Map<string, string>()
  for (let i = 0; i < argv.length; i += 2) args.set(argv[i].replace(/^--/, ""), argv[i + 1])
  const runner = args.get("runner")
  if (!runner) { console.error(USAGE); return 2 }
  const maxLevel = Number((args.get("level") ?? "L4").slice(1))
  const only = args.get("only")?.split(",")
  const tol = Number(args.get("tol") ?? 1e-4)
  const jobs = Number(args.get("jobs") ?? 8)
  const reportPath = args.get("report") ?? "conformance-report.json"
  const todo = items.filter((i) => i.level <= maxLevel && (!only || only.includes(i.id)))

  async function runOne(it: Item) {
    const { code, out, err } = await exec(runner!, it.stdin)
    if (code !== 0) return { ok: false, detail: `runner exited ${code}: ${err.trim().split("\n").slice(-3).join(" | ")}` }
    try {
      if (it.type === "scenario") return compareTrace(it.golden, out, it.tol ?? tol)
      return compareValue(JSON.parse(it.golden), JSON.parse(out.trim().split("\n").pop()!), it.tol ?? tol)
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
  let highest = "none"
  for (const l of ["L0", "L1", "L2", "L3", "L4"]) { const b = byLevel[l]; if (!b) continue; if (b.pass !== b.total) break; highest = l }
  console.log(`\n${passed}/${results.length} passed · ` + Object.entries(byLevel).sort().map(([l, b]) => `${l} ${b.pass}/${b.total}`).join(" · ") + ` · highest level passed: ${highest === "L4" ? "L4 (traces; §12 is a checklist)" : highest}${levelNote(byLevel)}`)
  writeFileSync(reportPath, JSON.stringify({ spec: "0.1", runner, tolerance: tol, passed, total: results.length, levels: byLevel, highestLevel: highest, results }, null, 2) + "\n")
  return passed === results.length ? 0 : 1
}

/**
 * Explains "highest level passed" when a level fails: which levels fail, and which levels above the first
 * failure pass anyway, e.g. " (L0 failing: 2; L1–L4 all pass)". Empty when everything passes.
 */
export function levelNote(byLevel: Record<string, { pass: number; total: number }>): string {
  const levels = Object.keys(byLevel).sort()
  const failing = levels.filter((l) => byLevel[l].pass !== byLevel[l].total)
  if (!failing.length) return ""
  const above = levels.filter((l) => l > failing[0] && !failing.includes(l))
  const n = (l: string) => Number(l.slice(1))
  const contiguous = above.every((l, i) => i === 0 || n(l) === n(above[i - 1]) + 1)
  const pass = !above.length ? "" : above.length === 1 ? `; ${above[0]} passes` : contiguous ? `; ${above[0]}–${above.at(-1)} all pass` : `; ${above.join(", ")} pass`
  return ` (${failing.map((l) => `${l} failing: ${byLevel[l].total - byLevel[l].pass}`).join(", ")}${pass})`
}

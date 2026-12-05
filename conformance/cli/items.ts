/** Loads every scenario and vector with its golden from a checkout of the repo. Node-compatible (no Bun APIs). */
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import type { Item } from "./run"

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".json") ? [join(dir, e.name)] : []))

export function loadItems(root: string): Item[] {
  const items: Item[] = []
  for (const f of walk(join(root, "conformance/scenarios"))) {
    const sc = JSON.parse(readFileSync(f, "utf8"))
    items.push({ id: sc.id, type: "scenario", level: Number((sc.level ?? "L2").slice(1)), stdin: JSON.stringify(sc), golden: readFileSync(join(root, `conformance/traces/${sc.id}.jsonl`), "utf8"), tol: sc.tolerance })
  }
  for (const f of walk(join(root, "conformance/vectors"))) {
    const v = JSON.parse(readFileSync(f, "utf8"))
    items.push({ id: v.id, type: "vector", level: Number(v.level.slice(1)), stdin: JSON.stringify({ kind: v.kind, input: v.input }), golden: JSON.stringify(v.expected), tol: v.kind === "resolve" ? 1e-6 : undefined })
  }
  return items.sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))
}
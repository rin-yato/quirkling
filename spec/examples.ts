/** Extracts CommonMark-style `example` blocks from the spec chapters. */
import { Glob } from "bun"

export interface Example { id: string; kind: string; features: string[]; input: unknown; file: string; start: number; end: number; raw: string }

/**
 * Block syntax (info string): ```example id=<id> kind=<kind> features=[a,b]
 * Body: input JSON, then a line `---`, then the expected output (generated; may be empty in the source).
 */
export const EXAMPLE_RE = /^```example ([^\n]*)\n([\s\S]*?)\n---\n([\s\S]*?)^```$/gm

export function parseInfo(info: string) {
  const out: Record<string, string> = {}
  for (const m of info.matchAll(/(\w+)=(\[[^\]]*\]|\S+)/g)) out[m[1]] = m[2]
  return { id: out.id, kind: out.kind, features: (out.features ?? "[]").replace(/[\[\]]/g, "").split(",").filter(Boolean) }
}

export async function extractExamples(dir: string): Promise<Example[]> {
  const files = [...new Glob("*.md").scanSync(dir)].sort()
  const all: Example[] = []
  for (const f of files) {
    const text = await Bun.file(dir + "/" + f).text()
    for (const m of text.matchAll(EXAMPLE_RE)) {
      const info = parseInfo(m[1])
      if (!info.id || !info.kind) throw new Error(`${f}: example without id/kind`)
      all.push({ ...info, input: JSON.parse(m[2]), file: "spec/src/" + f, start: m.index!, end: m.index! + m[0].length, raw: m[0] })
    }
  }
  const ids = new Set<string>()
  for (const e of all) { if (ids.has(e.id)) throw new Error("duplicate example id " + e.id); ids.add(e.id) }
  return all
}

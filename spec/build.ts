#!/usr/bin/env bun
/**
 * Builds spec/SPEC.md from spec/src/*.md:
 *  - renders <!-- table:NAME [arg] --> markers from spec/data (the tables are never typed by hand),
 *  - fills the output half of every `example` block from the reference core (in the chapters too),
 *  - prepends a title and a table of contents.
 */
import { Glob } from "bun"
import { C, EXPR, ACTS, CONFIG, CHANNELS, POSE_KEYS, runVector, roundDeep, formatJSON, SPEC_VERSION, type Scenario } from "../core/src"
import { EXAMPLE_RE, parseInfo } from "./examples"

const ROOT = new URL("..", import.meta.url).pathname
const SRC = ROOT + "spec/src/"
const n = (v: unknown) => (typeof v === "number" ? String(Math.round(v * 1e6) / 1e6) : v === null ? "–" : typeof v === "object" ? "`" + JSON.stringify(v) + "`" : String(v))
const table = (head: string[], rows: unknown[][]) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.map(n).join(" | ")} |`)].join("\n")
const flat = (o: unknown, pre = ""): [string, unknown][] =>
  o && typeof o === "object" && !Array.isArray(o) ? Object.entries(o).flatMap(([k, v]) => flat(v, pre ? pre + "." + k : k)) : [[pre, o]]

async function scenarios(): Promise<Scenario[]> {
  const out: Scenario[] = []
  for await (const f of new Glob("*.json").scan(ROOT + "conformance/scenarios")) out.push(await Bun.file(ROOT + "conformance/scenarios/" + f).json())
  return out.sort((a, b) => (a.level ?? "").localeCompare(b.level ?? "") || a.id.localeCompare(b.id))
}

const TABLES: Record<string, (arg?: string) => string | Promise<string>> = {
  springs: () => {
    const by: Record<string, string[]> = {}
    for (const [name, set] of C.springs.channels) (by[set as string] ??= []).push(`\`${name}\``)
    return table(["set", "k", "c", "ζ = c/(2√k)", "response 2π/√k (s)", "channels"], Object.entries(C.springs.sets).map(([s, { k, c }]) => [s, k, c, (c / (2 * Math.sqrt(k))).toFixed(3), ((2 * Math.PI) / Math.sqrt(k)).toFixed(3), by[s].join(" ")]))
  },
  channels: () => table(["#", "channel", "set", "rest value"], C.springs.channels.map((c, i) => [i, "`" + c[0] + "`", c[1], c[2]])),
  expressions: () => {
    const fmt = (o?: Record<string, number>) => (o ? Object.entries(o).map(([k, v]) => `${k} ${v}`).join(", ") : "")
    return table(["expression", "left eye", "right eye", "body", "gaze (x, y)"], Object.entries(EXPR.expressions).map(([k, e]: [string, any]) => ["`" + k + "`", fmt(e.L), fmt(e.R), fmt(e.body), e.gaze ? `${e.gaze.x}, ${e.gaze.y}` : ""]))
  },
  priority: () => EXPR.priority.map((p, i) => `${i + 1}. \`${p}\``).join("\n"),
  rest: () => table(["part", "rest values"], [["eye", n(EXPR.eyeRest)], ["body", n(EXPR.bodyRest)]]),
  acts: () => {
    const op = (o: any) => { const { t, op: name, ...rest } = o; return `${t} ms \`${name}\`${Object.keys(rest).length ? " " + JSON.stringify(rest) : ""}` }
    return table(["act", "ops (t, op, args)", "reduced-motion ops"], ACTS.order.map((a) => { const d = (ACTS.acts as any)[a]; return ["`" + a + "`", d.ops.map(op).join("<br>"), d.reduced ? d.reduced.map(op).join("<br>") : ""] }))
  },
  constants: (group) => table(["constant", "value"], flat((C as any)[group!], group).map(([k, v]) => ["`" + k + "`", v])),
  config: () => table(["key", "default", "range / values"], flat(CONFIG.defaults).map(([k, v]) => ["`" + k + "`", v, (CONFIG.ranges as any)[k] ? `${(CONFIG.ranges as any)[k][0]} … ${(CONFIG.ranges as any)[k][1]}` : (CONFIG.enums as any)[k] ? (CONFIG.enums as any)[k].join(", ") : ""])),
  resolveOrder: () => [
    `- integers (step 4): ${CONFIG.integers.map((p) => "`" + p + "`").join(", ")}`,
    `- ranges (step 5): ${Object.keys(CONFIG.ranges).map((p) => "`" + p + "`").join(", ")}`,
    `- enums (step 6): ${Object.keys(CONFIG.enums).map((p) => "`" + p + "`").join(", ")}`,
    `- colours (step 7): ${Object.keys(CONFIG.defaults.color).map((p) => "`color." + p + "`").join(", ")}`,
  ].join("\n"),
  terminal: () => table(["expression", "face"], Object.entries(EXPR.terminal).map(([k, v]) => ["`" + k + "`", "`" + v + "`"])),
  pose: () => table(["#", "pose key"], POSE_KEYS.map((k, i) => [i, "`" + k + "`"])),
  channelOrder: () => "`" + CHANNELS.join(" ") + "`",
  scenarios: async () => table(["id", "level", "ticks", "what it covers"], (await scenarios()).map((s) => ["`" + s.id + "`", s.level, s.ticks, s.title ?? ""])),
}

const files = [...new Glob("*.md").scanSync(SRC)].sort()
const chapters: string[] = []
for (const f of files) {
  let text = await Bun.file(SRC + f).text()
  // examples: regenerate the output half in the chapter source
  text = text.replace(EXAMPLE_RE, (_all, info: string, input: string) => {
    const { kind } = parseInfo(info)
    const out = formatJSON(roundDeep(runVector({ kind, input: JSON.parse(input) }))).trimEnd()
    return "```example " + info + "\n" + input + "\n---\n" + out + "\n```"
  })
  await Bun.write(SRC + f, text)
  // tables: rendered only into SPEC.md, the source keeps the marker
  const parts: string[] = []
  let last = 0
  for (const m of text.matchAll(/<!-- table:(\w+)(?: ([\w.-]+))? -->/g)) {
    parts.push(text.slice(last, m.index), await TABLES[m[1]](m[2]))
    last = m.index! + m[0].length
  }
  parts.push(text.slice(last))
  chapters.push(parts.join(""))
}
const body = chapters.join("\n\n")
const toc = [...body.matchAll(/^(##|###) (.+?)(?: \{#([\w-]+)\})?$/gm)].map((m) => `${m[1] === "###" ? "  " : ""}- ${m[2]}${m[3] ? ` (#${m[3]})` : ""}`).join("\n")
const head = `# Quirkling specification, version ${SPEC_VERSION} (draft)

> Generated by \`bun run spec\` from \`spec/src/*.md\` and \`spec/data/*.json\`. Do not edit.
> The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are to be read as described in RFC 2119.

## Contents

${toc}
`
await Bun.write(ROOT + "spec/SPEC.md", head + "\n" + body.trimEnd() + "\n")
console.log(`spec/SPEC.md: ${files.length} chapters, ${(head.length + body.length) / 1000 | 0} kB`)

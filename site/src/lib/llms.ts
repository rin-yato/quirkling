import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { GITHUB } from "./site"

/** /llms.txt (llmstxt.org format). The placement rules come from spec §A.6, for agents, not the homepage. */
export function llms(origin: string): string {
  return `# Quirkling

> A small, slightly silly mascot (a rounded square with two eyes) delivered as a spec. Any stack can reproduce it frame for frame, and a conformance suite checks it.

The engine is pure and deterministic: damped springs stepped at a fixed 120 Hz, a seeded xorshift32, no wall clock. A port implements resolve, geometry, step and pose, draws the pose in its own view, and passes the conformance suite (levels L0–L4). No animation libraries. A React template is coming.

## Docs

- [Spec](${origin}/spec.md): the whole spec in one Markdown file. Normative; follow it exactly.
- Data files: ${DATA_FILES.map((n) => `[${n}.json](${origin}/data/${n}.json)`).join(", ")}. The normative constants, expressions, acts and config ranges as JSON; every value in them is also in the spec.
- JSON Schemas: ${SCHEMA_FILES.map((n) => `[${n}.json](${origin}/schema/${n}.json)`).join(", ")}. Configs, conformance scenarios, traces and vector files.
- [Agent prompt](${origin}/prompt.txt): paste into a coding agent to add Quirkling to a project.
- [Conformance suite](${origin}/conformance.mjs): the checker with every golden embedded, one file. Run \`node conformance.mjs --runner "<command>"\`.
- [Full text](${origin}/llms-full.txt): this file followed by the spec.

## Placement rules

${placementRules()}

## Optional

- [Source](${GITHUB})
`
}

/** The normative data files, served at /data/<name>.json next to /spec.md. */
export const DATA_FILES = ["constants", "expressions", "acts", "config"] as const
export const dataText = (name: string) => readFileSync(resolve(process.cwd(), `../spec/data/${name}.json`), "utf8")

/** The JSON Schemas, served at /schema/<name>.json; their `$id`s point there. */
export const SCHEMA_FILES = ["config.v1", "scenario.v1", "trace.v1", "vector.v1"] as const
export const schemaText = (name: string) => readFileSync(resolve(process.cwd(), `../spec/schema/${name}.json`), "utf8")

export const specText = () => readFileSync(resolve(process.cwd(), "../spec/SPEC.md"), "utf8")

/** The body of spec §A.6 (Placement): the one source for the placement rules in llms.txt. */
export function placementRules(): string {
  const spec = specText(), i = spec.indexOf("### A.6 Placement")
  if (i < 0) throw new Error("spec §A.6 Placement not found")
  const rest = spec.slice(spec.indexOf("\n", i) + 1), j = rest.search(/^#{2,3} /m)
  return (j < 0 ? rest : rest.slice(0, j)).trim()
}

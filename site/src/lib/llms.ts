import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { GITHUB } from "./site"

/** /llms.txt (llmstxt.org format). The placement rules live here, for agents, not on the homepage. */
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

- One logo, one guest: the header logo is the only mascot that is always there. A screen gets at most one more, only while it is waiting, empty, done or broken. When content arrives, the guest leaves.
- Never in the reading: no mascot inside content people read. A shared page may end with a 16 px "made with" badge.
- One-shot reactions: a reaction plays once and settles. Only loading loops repeat, and only after 400 ms.
- Mood lives in the eyes: never recolour the body per state. Toasts keep their own colour coding.
- It reacts to the user (copying, saving, finishing a task); it doesn't perform on its own.
- Sizes: 16 (toast, footer), 20 (back button), 24 (header logo), 40 (panel states), 56 (page states), 72 (404 peek). Below 24 px it only blinks and changes expression.
- Favicon: the square fills the tile; eyes on whole pixels (§14). No mouth, ears, floor or shadow.
- Pause off-screen mascots and honour reduced motion (§11). Interactive mascots are buttons (§12).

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

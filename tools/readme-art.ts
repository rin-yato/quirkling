/**
 * README art, recorded from the reference engine: bun run readme-art → .github/readme/*.svg
 * GitHub shows SVGs in <img> without scripts, so each animation is a flipbook: real engine frames toggled with CSS steps.
 * Headings come in -light and -dark files for GitHub's themes; small labels use one mid-grey. Text embeds a tiny font subset.
 */
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { create, pose, renderSVG, step, type QuirklingConfig } from "../core/src"

const root = new URL("..", import.meta.url).pathname
const OUT = join(root, ".github/readme")
/** Heading ink per GitHub theme (README picks one with <picture>), plus one muted grey that reads on both. */
const THEMES = { light: { ink: "#1F2328", soft: "#59636E" }, dark: { ink: "#F0F6FC", soft: "#9198A1" } } as const
const INK_SOFT = "#9A958E"
const SERIF = join(root, "site/public/fonts/geist-serif/GeistSerif-Regular-latin.woff2")
const SANS = join(root, "site/node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2")

type Ev = { tick: number; type: string; [k: string]: unknown }

/** A subset of `file` with only the glyphs in `text`, as a base64 woff2 @font-face. */
function face(family: string, file: string, text: string) {
  const dir = mkdtempSync(join(tmpdir(), "qk-font-")), out = join(dir, "f.woff2")
  const r = spawnSync("pyftsubset", [file, `--text=${text}`, "--flavor=woff2", `--output-file=${out}`, "--layout-features=kern,liga"], { encoding: "utf8" })
  if (r.status !== 0) throw new Error("pyftsubset failed (brew install fonttools): " + r.stderr)
  const b64 = readFileSync(out).toString("base64"); rmSync(dir, { recursive: true, force: true })
  return `@font-face{font-family:${family};src:url(data:font/woff2;base64,${b64}) format("woff2")}`
}

/** Engine frames for a timeline, every `every` ticks, with identical neighbours merged. */
function record(events: Ev[], ticks: number, o: { config?: QuirklingConfig; seed?: number; every?: number; from?: number } = {}) {
  const every = o.every ?? 6, s = create(o.config ?? {}, { seed: o.seed ?? 1, hostSize: 200, interactive: true })
  const by = new Map<number, object[]>(); for (const { tick, ...e } of events) by.set(tick, [...(by.get(tick) ?? []), e])
  const runs: { body: string; n: number }[] = []
  const from = o.from ?? 0
  for (let t = 0; t < from + ticks; t++) {
    step(s, (by.get(t) ?? []) as never)
    if (t < from || (t - from) % every) continue
    const body = renderSVG(s.cfg, pose(s), { id: "c" }).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "").replace(/<defs>.*?<\/defs>/, "")
      .replace(/ class="[^"]*"/g, "").replace(/ (aria-hidden|focusable)="[^"]*"/g, "").replace(/fill="var\(--[^,]+, ([^)]+)\)"/g, 'fill="$1"').replace(/stroke="var\(--[^,]+, ([^)]+)\)"/g, 'stroke="$1"')
    const last = runs.at(-1); if (last && last.body === body) last.n++; else runs.push({ body, n: 1 })
  }
  return { runs, frames: Math.ceil(ticks / every), dur: ticks / 120 }
}

/** A flipbook <g> placed at (x, y) with size `w` (engine box is 100 u). `id` keeps CSS names unique per file. */
function mascot(id: string, rec: ReturnType<typeof record>, x: number, y: number, w: number) {
  const paths = new Map<string, string>()
  let at = 0, css = `.${id}{visibility:hidden;animation:${rec.dur.toFixed(2)}s step-end infinite}`, g = ""
  rec.runs.forEach((r, i) => {
    const a = (at / rec.frames) * 100, b = ((at + r.n) / rec.frames) * 100; at += r.n
    const body = r.body.replace(/<path d="(M[^"]{200,})"([^>]*)\/>/g, (_, d, rest) => { if (!paths.has(d)) paths.set(d, `${id}p${paths.size}`); return `<use href="#${paths.get(d)}"${rest}/>` })
    css += `@keyframes ${id}${i}{0%,${b.toFixed(2)}%{visibility:hidden}${a.toFixed(2)}%{visibility:visible}}.${id}${i}{animation-name:${id}${i}}`
    g += `<g class="${id} ${id}${i}">${body}</g>`
  })
  css += `@media (prefers-reduced-motion:reduce){.${id}{animation:none}.${id}0{visibility:visible}}`
  const defs = [...paths].map(([d, pid]) => `<path id="${pid}" d="${d}"/>`).join("") + `<clipPath id="c"><rect x="-300" y="-400" width="700" height="500"/></clipPath>`
  return { css, defs, g: `<g transform="translate(${x} ${y}) scale(${w / 100})">${g}</g>` }
}

const svg = (w: number, h: number, css: string, defs: string, body: string, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label}"><style>${css}</style><defs>${defs}</defs>${body}</svg>\n`

const files: Record<string, string> = {}

// Hero: idles, looks around, hops, cheers, winks.
{
  const m = mascot("h", record([
    { tick: 80, type: "react", name: "lookAround" }, { tick: 340, type: "react", name: "hop" },
    { tick: 430, type: "react", name: "success" }, { tick: 640, type: "react", name: "wink" },
  ], 800), 30, 44, 160)
  files["hero.svg"] = svg(220, 216, m.css, m.defs, m.g, "Quirkling looking around, hopping, cheering and winking")
}

// Title and tagline, light serif.
for (const [theme, c] of Object.entries(THEMES)) {
  const t = "Quirkling", tag = "A tiny face that pays attention."
  const css = face("S", SERIF, t) + face("I", SANS, tag) + `text{fill:${c.ink};text-anchor:middle}.t{font:400 64px S}.g{font:400 19px I;fill:${c.soft};letter-spacing:.01em}`
  files[`title-${theme}.svg`] = svg(520, 120, css, "", `<text class="t" x="260" y="66">${t}</text><text class="g" x="260" y="108">${tag}</text>`, `${t}. ${tag}`)
}

// Section headings: a small mascot in a matching mood next to a light serif label.
const SECTIONS: [string, string, Ev[]][] = [
  ["does", "What it gets up to", [{ tick: 30, type: "react", name: "lookAround" }]],
  ["get", "Get your own", [{ tick: 40, type: "react", name: "success" }]],
  ["spec", "Wait, a spec?", [{ tick: 0, type: "setLoop", name: "thinking" }]],
  ["hack", "For tinkerers", [{ tick: 0, type: "setExpr", expr: "focused" }]],
]
for (const [key, label, ev] of SECTIONS) {
  const m = mascot("s", record(ev, 360, { every: 8 }), 4, 14, 34), font = face("S", SERIF, label)
  for (const [theme, c] of Object.entries(THEMES))
    files[`h-${key}-${theme}.svg`] = svg(520, 56, m.css + font + `text{font:400 30px S;fill:${c.ink}}`, m.defs, m.g + `<text x="54" y="45">${label}</text>`, label)
}

// Mood strip: eight favourites, each looping its act, labelled underneath.
{
  const moods = ["hop", "curious", "success", "wink", "skeptical", "scared", "thinking", "sleepy"]
  let css = "", defs = "", g = ""
  moods.forEach((a, i) => {
    const loop = a === "thinking"
    const m = mascot("m" + i, record(loop ? [{ tick: 0, type: "setLoop", name: a }] : [{ tick: 24, type: "react", name: a }], 288, { seed: i + 1, every: 8 }), 14 + i * 88, 26, 60)
    css += m.css; defs += m.defs.replace(/<clipPath id="c">.*<\/clipPath>/, ""); g += m.g + `<text x="${44 + i * 88}" y="124">${a}</text>`
  })
  css += face("I", SANS, moods.join("")) + `text{font:400 14px I;fill:${INK_SOFT};text-anchor:middle}`
  files["moods.svg"] = svg(720, 136, css, defs + `<clipPath id="c"><rect x="-300" y="-400" width="700" height="500"/></clipPath>`, g, "Eight of the 17 moods: hop, curious, success, wink, skeptical, scared, thinking, sleepy")
}

// Footer: it fell asleep.
{
  const line = "you read the whole thing. it fell asleep."
  const m = mascot("z", record([], 480, { every: 8, from: 360, config: { behavior: { sleepy: true, idleMs: 2000 } } }), 220, 38, 80)
  const css = m.css + face("I", SANS, line) + `text{font:400 15px I;fill:${INK_SOFT};text-anchor:middle}`
  files["footer.svg"] = svg(520, 150, css, m.defs, m.g + `<text x="260" y="142">${line}</text>`, "A sleepy Quirkling: you read the whole thing. it fell asleep.")
}

mkdirSync(OUT, { recursive: true })
for (const [f, s] of Object.entries(files)) writeFileSync(join(OUT, f), s)
console.log(Object.entries(files).map(([f, s]) => `${f} ${(s.length / 1024).toFixed(0)} KB`).join("\n"))
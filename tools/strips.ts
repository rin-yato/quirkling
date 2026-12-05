#!/usr/bin/env bun
/**
 * Deterministic golden strips (T3, informative). Runs each scenario through the reference engine with no wall clock,
 * renders the frames listed in `strip` with the reference SVG mapping, and rasterises with resvg.
 * Usage: bun tools/strips.ts [outDir] [id,id,...]
 */
import { Resvg } from "@resvg/resvg-js"
import { Glob } from "bun"
import { create, step, pose, renderSVG, msOf, type Scenario, type QuirklingEvent } from "../core/src"

const ROOT = new URL("..", import.meta.url).pathname
const OUT = process.argv[2] ?? ROOT + "conformance/strips"
const ONLY = process.argv[3]?.split(",")
const CELL = 150, CAP = 22, PAD = 16, HEAD = 30

export function stripSVG(sc: Scenario, ticks = sc.strip ?? []): string {
  const s = create(sc.config ?? {}, sc.options ?? {})
  const byTick = new Map<number, QuirklingEvent[]>()
  for (const { tick, ...e } of sc.events) byTick.set(tick, [...(byTick.get(tick) ?? []), e as QuirklingEvent])
  const frames: string[] = []
  const want = [...ticks].sort((a, b) => a - b)
  const cols = Math.min(8, want.length), rows = Math.ceil(want.length / cols)
  const W = PAD * 2 + cols * CELL + (cols - 1) * 8, H = HEAD + PAD + rows * (CELL + CAP + 8)
  let i = 0
  const grab = () => {
    while (i < want.length && want[i] === s.tick) {
      const p = pose(s), col = i % cols, row = Math.floor(i / cols)
      const x = PAD + col * (CELL + 8), y = HEAD + row * (CELL + CAP + 8)
      frames.push(`<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="10" fill="#FFFFFF"/>`)
      frames.push(renderSVG(s.cfg, p, { cssVars: false, id: "c" + i, viewBox: "-25 -32 150 150", x, y, width: CELL }).replace(/ xmlns="[^"]+"/, ""))
      frames.push(`<text x="${x + 2}" y="${y + CELL + 15}" font-family="Helvetica, Arial, sans-serif" font-size="11" fill="#666">${Math.round(msOf(s.tick))} ms · ${p.mood}${s.loop ? " · " + s.loop : ""}${s.sleeping ? " · zzz" : ""}</text>`)
      i++
    }
  }
  grab()
  const end = want[want.length - 1] ?? 0
  while (s.tick < end) { step(s, byTick.get(s.tick) ?? []); grab() }
  const title = (sc.title ?? sc.id).replace(/&/g, "&amp;").replace(/</g, "&lt;")
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#F6F5F2"/><text x="${PAD + 2}" y="21" font-family="Helvetica, Arial, sans-serif" font-size="13" font-weight="600" fill="#222">${title}</text>${frames.join("")}</svg>`
}

if (import.meta.main) {
  await Bun.$`mkdir -p ${OUT}`
  let n = 0
  for await (const f of new Glob("*.json").scan(ROOT + "conformance/scenarios")) {
    const sc = (await Bun.file(ROOT + "conformance/scenarios/" + f).json()) as Scenario
    if (!sc.strip?.length || (ONLY && !ONLY.includes(sc.id))) continue
    const png = new Resvg(stripSVG(sc), { fitTo: { mode: "zoom", value: 1.5 }, font: { loadSystemFonts: true } }).render().asPng()
    await Bun.write(`${OUT}/${sc.id}.png`, png)
    n++
  }
  console.log(`wrote ${n} strips to ${OUT}`)
}

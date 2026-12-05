import { C, EXPR } from "./data"
import { geometry } from "./geometry"
import { bodyPath, f2 } from "./render-svg"
import type { Resolved } from "./resolve"
import type { Rect } from "./geometry"

/** Round half up: floor(v + 0.5). */
const roundHalfUp = (v: number) => Math.floor(v + 0.5)

/**
 * Favicon on the 32 grid, derived from the config (spec §14): the body fills the grid on its long axis,
 * eye sizes round up to even units (whole pixels at 16 px), positions snap to even units, eyes stay symmetric.
 * Pupils, glint and wobble are dropped.
 */
export function favicon(cfg: Resolved) {
  const N = C.favicon.grid, G = geometry(cfg), s = N / Math.max(G.w, G.h)
  const bw = G.w * s, bh = G.h * s, bcy = G.bottom - G.h / 2
  const even = (v: number) => Math.max(C.favicon.minEye, 2 * Math.ceil(v / 2 - 1e-9))
  const w = even(G.ew * s), h = even(G.eh * s)
  const cxL = N / 2 + (G.cx - G.ex - G.cx) * s, cy = N / 2 + (G.ey - bcy) * s
  const x = 2 * roundHalfUp((cxL - w / 2) / 2), y = 2 * roundHalfUp((cy - h / 2) / 2)
  const rx = Math.min(w, h) / 2
  const eyes: Rect[] = [{ x, y, w, h, rx }, { x: N - x - w, y, w, h, rx }]
  const body = { x: (N - bw) / 2, y: (N - bh) / 2, w: bw, h: bh, roundness: cfg.body.roundness }
  return { grid: N, body, eyes, ring: G.ring ? Math.max(2, 2 * Math.round(G.stroke * s / 2)) : 0 }
}

export function faviconSVG(cfg: Resolved): string {
  const F = favicon(cfg), b = F.body
  const d = bodyPath({ body: { roundness: b.roundness, aspect: 0, wobble: 0 }, eyes: cfg.eyes }, { ...geometry(cfg), cx: 16, bottom: b.y + b.h, w: b.w, h: b.h })
  const eyes = F.eyes.map((e) => F.ring
    ? `<rect x="${e.x + F.ring / 2}" y="${e.y + F.ring / 2}" width="${e.w - F.ring}" height="${e.h - F.ring}" rx="${f2((Math.min(e.w, e.h) - F.ring) / 2)}" fill="none" stroke="${cfg.color.eye}" stroke-width="${F.ring}"/>`
    : `<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" rx="${e.rx}" fill="${cfg.color.eye}"/>`).join("")
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${cfg.color.body}" d="${d}"/>${eyes}</svg>`
}

/** Terminal face: two characters per mood (spec §14.3). */
export const TERMINAL: Record<string, string> = EXPR.terminal

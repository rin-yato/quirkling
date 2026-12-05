import { C } from "./data"
import type { Resolved } from "./resolve"

const GC = C.geometry

/** Roundness 0..1 → superellipse exponent n. Log-linear: 0 → 40, 0.5 → 4.6, 1 → 2.3. */
export function shapeN(s: number): number {
  const { at0, at05, at1 } = GC.shapeN
  const L = Math.log
  if (s < 0.5) return Math.exp(L(at0) + (L(at05) - L(at0)) * (s / 0.5))
  return Math.exp(L(at05) + (L(at1) - L(at05)) * ((s - 0.5) / 0.5))
}

export type Point = [number, number]

/** Body outline as a closed polygon (no curves), centred on (cx, cy). */
export function bodyPoints(cx: number, cy: number, w: number, h: number, roundness: number, wobble = 0): Point[] {
  if (roundness <= GC.rectBelow && !wobble) {
    return [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]]
  }
  const e = 2 / shapeN(roundness), N = GC.polylineN
  const pts: Point[] = []
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t)
    let x = Math.sign(c) * Math.abs(c) ** e * (w / 2)
    let y = Math.sign(s) * Math.abs(s) ** e * (h / 2)
    if (wobble) {
      let sum = 0
      for (const [a, f, p] of GC.wobble.terms) sum += a * Math.sin(f * t + p)
      const k = 1 + wobble * GC.wobble.amp * sum
      x *= k
      y *= k
    }
    pts.push([cx + x, cy + y])
  }
  return pts
}

export interface Geometry {
  cx: number; bottom: number; w: number; h: number; top: number
  /** eye base size d = size·w */ d: number
  ew: number; eh: number; stroke: number
  /** half the distance between the eye centres */ ex: number
  ey: number; mgx: number; mgy: number
  ring: boolean; pupils: boolean
}

export function geometry(cfg: Pick<Resolved, "body" | "eyes">): Geometry {
  const { base, cx, bottom, aspectK } = GC
  const b = cfg.body, e = cfg.eyes
  const w = base * (1 + aspectK * b.aspect), h = base * (1 - aspectK * b.aspect)
  const top = bottom - h, d = e.size * w
  const v = (GC.eyes as unknown as Record<string, { w: number; h: number }>)[e.shape] ?? GC.eyes.dot
  let ew = d * v.w, eh = d * v.h, stroke = 0
  if (e.shape === "ring") stroke = Math.max(GC.eyes.ringStroke.min, d * GC.eyes.ringStroke.k)
  if (e.pupils) { ew = eh = d * GC.eyes.pupils.size; stroke = 0 }
  const ex = (e.spacing * w) / 2, ey = top + e.height * h
  const M = GC.margins
  const mgx = Math.max(0, Math.min(M.maxX, w / 2 - ex - ew / 2 - w * M.padX))
  const mgy = Math.max(0, Math.min(M.maxY, Math.min(ey - top - eh / 2, bottom - ey - eh / 2) - h * M.padY))
  return { cx, bottom, w, h, top, d, ew, eh, stroke, ex, ey, mgx, mgy, ring: e.shape === "ring" && !e.pupils, pupils: e.pupils }
}

/** Body outline for a resolved config, in the 100-box. */
export function bodyOutline(cfg: Pick<Resolved, "body" | "eyes">): Point[] {
  const G = geometry(cfg)
  return bodyPoints(G.cx, G.bottom - G.h / 2, G.w, G.h, cfg.body.roundness, cfg.body.wobble)
}

export interface Rect { x: number; y: number; w: number; h: number; rx: number }

/** Eye rects at rest, in the 100-box (stadiums; for rings this is the outer edge). */
export function eyeRects(G: Geometry): Rect[] {
  return [-1, 1].map((m) => ({ x: G.cx + m * G.ex - G.ew / 2, y: G.ey - G.eh / 2, w: G.ew, h: G.eh, rx: Math.min(G.ew, G.eh) / 2 }))
}

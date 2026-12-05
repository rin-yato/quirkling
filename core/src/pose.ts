import { C } from "./data"
import { msOf } from "./clock"
import { current, type State } from "./engine"

export interface EyePose {
  x: number; y: number; rot: number; sx: number; sy: number; opacity: number
  pupilX: number; pupilY: number; arcScale: number; arcOpacity: number
}
/** A loop dot, centre in body coordinates. */
export interface DotPose { opacity: number; x: number; y: number }
export interface ZPose { opacity: number; x: number; y: number; scale: number }
export interface Pose {
  tick: number
  mood: string
  /** translate(tx ty) rotate(rot, cx, bottom) translate(cx bottom) scale(sx sy) translate(-cx -bottom) */
  root: { tx: number; ty: number; rot: number; sx: number; sy: number }
  eyes: [EyePose, EyePose]
  glint: { opacity: number; scale: number }
  dots: [DotPose, DotPose, DotPose]
  zs: [ZPose, ZPose]
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const frac = (v: number) => ((v % 1) + 1) % 1
const P = C.pose

/** Blink factor (1 = open) for ms since the blink started. */
export function blinkFactor(t: number): number {
  const B = C.blink
  if (t < 0) return 1
  if (t < B.closeMs) { const u = t / B.closeMs; return 1 - (1 - B.closed) * u * u }
  if (t < B.closeMs + B.holdMs) return B.closed
  if (t < B.closeMs + B.holdMs + B.openMs) { const u = (t - B.closeMs - B.holdMs) / B.openMs; return B.closed + (1 - B.closed) * (1 - (1 - u) * (1 - u)) }
  return 1
}

/** Pure: the pose at time state.tick. */
export function pose(s: State): Pose {
  const c = s.ch, G = s.G, now = s.tick, R = s.reduced
  let ox = 0, oy = 0
  if (s.shake) {
    const el = msOf(now - s.shake.t0), p = el / s.shake.ms
    if (p < 1) ox = s.shake.amp * Math.sin(el * C.shake.freq) * (1 - p) ** C.shake.decay
  }
  if (s.tremble && now < s.tremble.until) {
    const el = msOf(now - s.tremble.t0), T = C.tremble
    ox += Math.sin(el * T.fx) * T.ax
    oy += Math.sin(el * T.fy) * T.ay
  }
  const pad = C.geometry.margins.clampPad
  const gx = clamp(c.gx.x, -G.mgx - pad, G.mgx + pad), gy = clamp(c.gy.x, -G.mgy - pad, G.mgy + pad)
  const root = { tx: c.x.x + ox, ty: c.y.x + s.jy + oy, rot: c.r.x + gx * P.lean + ox * P.shakeLean, sx: c.sx.x, sy: Math.max(P.minBodySy, c.sy.x) }
  const bf = s.blinkT0 >= 0 ? blinkFactor(msOf(now - s.blinkT0)) : 1
  const PU = C.geometry.eyes.pupils
  const eyes = (["L", "R"] as const).map((side) => {
    const m = side === "L" ? -1 : 1
    const sc = c[side + "sc"].x, hap = clamp(c[side + "hap"].x, 0, 1)
    const sy = Math.max(P.minEyeSy, c[side + "sy"].x * bf * (1 - P.happySquint * hap))
    return {
      x: G.cx + m * G.ex + gx + c[side + "dx"].x,
      y: G.ey + gy + c[side + "dy"].x,
      rot: c[side + "r"].x * -m,
      sx: c[side + "sx"].x * sc,
      sy: sy * sc,
      opacity: clamp(1 - hap * P.happyFade, 0, 1),
      pupilX: G.pupils ? (gx / (G.mgx || 1)) * G.ew * PU.travel : 0,
      pupilY: G.pupils ? (gy / (G.mgy || 1)) * G.eh * PU.travel : 0,
      arcScale: sc,
      arcOpacity: clamp((hap - P.arcFrom) / P.arcSpan, 0, 1),
    }
  }) as [EyePose, EyePose]
  const D = C.dots, DG = C.geometry.dots, SP = D.spin, SG = DG.spin
  const dO = clamp(c.do.x, 0, 1), lm = msOf(now - s.loopT0), sp = R ? 0 : clamp(c.ds.x, 0, 1)
  const scx = G.cx + G.w / 2 + SG.dx, scy = G.top + SG.dy, turn = 2 * Math.PI * (lm / SP.periodMs)
  const dots = [0, 1, 2].map((i) => {
    const rx = G.cx + G.w / 2 + DG.dx + i * DG.step, ry = G.top + DG.dy + i * DG.rise
    if (R) return { opacity: dO, x: rx, y: ry }
    const pulse = D.floor + D.pulse * Math.max(0, Math.sin(frac(lm / D.periodMs - i * D.stagger) * Math.PI))
    const a = turn - (i * SP.lagDeg * Math.PI) / 180
    const sx = scx + SG.radius * Math.sin(a), sy = scy - SG.radius * Math.cos(a)
    return { opacity: dO * (pulse + sp * (SP.tail[i] - pulse)), x: rx + sp * (sx - rx), y: ry + sp * (sy - ry) }
  }) as [DotPose, DotPose, DotPose]
  const Z = C.zs, ZG = C.geometry.z, zx = G.cx + G.w / 2 + ZG.dx, zy = G.top + ZG.dy
  const zs = [0, 1].map((i) => {
    if (!s.sleeping) return { opacity: 0, x: zx, y: zy, scale: 1 }
    if (R) return { opacity: i ? 0 : Z.reducedOpacity, x: zx, y: zy, scale: 1 }
    const ph = frac(msOf(now - s.sleepT0) / Z.periodMs + i * Z.stagger)
    return { opacity: Math.sin(ph * Math.PI) * Z.peak, x: zx + ph * ZG.driftX, y: zy + ph * ZG.driftY, scale: ZG.scale0 + ph * ZG.scaleK }
  }) as [ZPose, ZPose]
  return { tick: now, mood: current(s), root, eyes, glint: { opacity: clamp(c.go.x, 0, 1), scale: Math.max(0, c.gs.x) }, dots, zs }
}

export const POSE_KEYS = [
  "root.tx", "root.ty", "root.rot", "root.sx", "root.sy",
  ...["L", "R"].flatMap((s) => ["x", "y", "rot", "sx", "sy", "opacity", "pupilX", "pupilY", "arcScale", "arcOpacity"].map((k) => s + "." + k)),
  "glint.opacity", "glint.scale",
  ...[0, 1, 2].flatMap((i) => ["opacity", "x", "y"].map((k) => `dot${i}.${k}`)),
  ...[0, 1].flatMap((i) => ["opacity", "x", "y", "scale"].map((k) => `z${i}.${k}`)),
]

/** Pose as numbers in POSE_KEYS order. */
export function flattenPose(p: Pose): number[] {
  const e = (q: EyePose) => [q.x, q.y, q.rot, q.sx, q.sy, q.opacity, q.pupilX, q.pupilY, q.arcScale, q.arcOpacity]
  const d = (q: DotPose) => [q.opacity, q.x, q.y]
  const z = (q: ZPose) => [q.opacity, q.x, q.y, q.scale]
  return [p.root.tx, p.root.ty, p.root.rot, p.root.sx, p.root.sy, ...e(p.eyes[0]), ...e(p.eyes[1]), p.glint.opacity, p.glint.scale, ...p.dots.flatMap(d), ...z(p.zs[0]), ...z(p.zs[1])]
}

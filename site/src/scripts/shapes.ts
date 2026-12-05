/**
 * "Any shape": one live mascot that morphs between bodies. Every body is the same number of points
 * (arc-length resampled from a dense outline, starting top-centre, clockwise), so a switch is a
 * spring between two point arrays. The face is the reference engine; only the body is ours.
 * Skins (mesh gradient, cosmic, holo, shadow, flame) are cheap SVG layers clipped to the live outline.
 * Pure helpers (outlines, SSR markup) are safe to import at build time; mountShapes() touches the DOM.
 */
import { create, step, pose, H, staticAttrs, poseAttrs, resolve, bodyOutline, type State, type QuirklingConfig, type QuirklingEvent } from "../../../core/src"

type P = [number, number]
type Extra = "glasses" | "beard" | "bubbles" | "blush" | "jelly" | "embers"
type Skin = "mesh" | "cosmic" | "holo" | "shadow" | "flame"
type Layer = Extra | Skin

const N = 144
const CONFIG: QuirklingConfig = { behavior: { scare: false } }
const CFG = resolve(CONFIG).resolved
const S = staticAttrs(CFG)
const G = S.G
const STAGE_PX = 220
const VIEW = "-18 -18 136 136" // 100 units = STAGE_PX in a 300px box
const EXTRAS: Extra[] = ["jelly", "glasses", "beard", "bubbles", "blush", "embers"]
const SKINS: Skin[] = ["mesh", "cosmic", "holo", "shadow", "flame"]
const LAYERS: Layer[] = [...EXTRAS, ...SKINS]
/** Time used for static thumbnails, so animated skins show a pretty moment. */
const THUMB_T = 1.7

export interface Look {
  id: string
  label: string
  /** Dense closed outline in the 100-box at time τ (seconds). */
  outline: (τ: number) => P[]
  animated?: boolean
  /** Gradient stops (equal = solid). */
  body: [string, string]
  dark?: [string, string]
  eye: string
  /** Thin outline colour (rim light). */
  stroke?: string
  strokeW?: number
  /** Soft 3D shading, 0..1. */
  shade?: number
  /** Face transform: translate, then scale about the resting eye line. */
  face?: { dx?: number; dy?: number; k?: number }
  extras?: Extra[]
  skin?: Skin
  /** Floating bob amplitude (box units). */
  bob?: number
  act: string
}

// ---------------------------------------------------------------- geometry helpers

const TAU = Math.PI * 2
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const frac = (v: number) => ((v % 1) + 1) % 1

function chaikin(pts: P[], iters = 4): P[] {
  let p = pts
  for (let k = 0; k < iters; k++) {
    const out: P[] = []
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length]
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75])
    }
    p = out
  }
  return p
}

function superellipse(cx: number, cy: number, w: number, h: number, n: number, count = 240): P[] {
  const e = 2 / n, pts: P[] = []
  for (let i = 0; i < count; i++) {
    const t = (i / count) * TAU, c = Math.cos(t), s = Math.sin(t)
    pts.push([cx + Math.sign(c) * Math.abs(c) ** e * (w / 2), cy + Math.sign(s) * Math.abs(s) ** e * (h / 2)])
  }
  return pts
}

const polar = (cx: number, cy: number, r: (θ: number) => number, count = 240): P[] =>
  Array.from({ length: count }, (_, i) => { const θ = (i / count) * TAU; const R = r(θ); return [cx + Math.cos(θ) * R, cy + Math.sin(θ) * R] as P })

/** N points by arc length, starting where the vertical centre line first hits the top, going clockwise. */
export function resample(src: P[], n = N): P[] {
  let pts = src.slice()
  let area = 0
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1] }
  if (area < 0) pts.reverse()
  let minX = Infinity, maxX = -Infinity
  for (const [x] of pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x) }
  const cx = (minX + maxX) / 2
  let best = -1, bestY = Infinity, bestP: P = pts[0]
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length]
    if ((a[0] - cx) * (b[0] - cx) > 0 || a[0] === b[0]) continue
    const t = (cx - a[0]) / (b[0] - a[0]), y = a[1] + (b[1] - a[1]) * t
    if (y < bestY) { bestY = y; best = i; bestP = [cx, y] }
  }
  if (best >= 0) pts = [bestP, ...pts.slice(best + 1), ...pts.slice(0, best + 1)]
  const L = [0]
  for (let i = 1; i <= pts.length; i++) { const a = pts[i - 1], b = pts[i % pts.length]; L.push(L[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])) }
  const total = L[pts.length], out: P[] = []
  let j = 0
  for (let k = 0; k < n; k++) {
    const d = (k / n) * total
    while (L[j + 1] < d) j++
    const a = pts[j], b = pts[(j + 1) % pts.length], t = (d - L[j]) / (L[j + 1] - L[j] || 1)
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  return out
}

const r1 = (v: number) => Math.round(v * 10) / 10
const r3 = (v: number) => Math.round(v * 1000) / 1000
/** Smooth closed path through the points (quadratic through midpoints). */
export function pathOf(p: P[]): string {
  const m = (i: number): P => { const a = p[i % p.length], b = p[(i + 1) % p.length]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }
  let d = `M${r1(m(0)[0])} ${r1(m(0)[1])}`
  for (let i = 1; i <= p.length; i++) { const c = p[i % p.length], e = m(i); d += `Q${r1(c[0])} ${r1(c[1])} ${r1(e[0])} ${r1(e[1])}` }
  return d + "Z"
}

// ---------------------------------------------------------------- the bodies

const ellipseArc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, count: number): P[] =>
  Array.from({ length: count + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / count; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as P })

function octopus(τ: number): P[] {
  const cx = 50, cy = 42, rx = 36, ry = 32, y0 = 62
  const t0 = Math.asin((y0 - cy) / ry)
  const pts = ellipseArc(cx, cy, rx, ry, Math.PI - t0, TAU + t0, 120)
  const xR = cx + Math.cos(t0) * rx, xL = cx - Math.cos(t0) * rx, K = 5, hw = (xR - xL) / (2 * K)
  for (let j = 0; j < K; j++) {
    const xc = xR - (j + 0.5) * 2 * hw, L = 27 - Math.abs(j - 2) * 2.5
    const bend = (2 - j) * 3.6 + Math.sin(τ * 2.2 + j * 1.4) * 2.6 // outer legs curl out, all of them sway
    const leg: P[] = []
    const tw = (y: number) => hw * (1 - 0.3 * ((y - y0) / L))
    const yt = y0 + L - hw * 0.7
    for (let i = 0; i <= 12; i++) { const y = y0 + ((yt - y0) * i) / 12; leg.push([xc + tw(y), y]) }
    const r = tw(yt)
    for (let i = 1; i < 16; i++) { const φ = (Math.PI * i) / 16; leg.push([xc + r * Math.cos(φ), yt + r * Math.sin(φ)]) }
    for (let i = 12; i >= 0; i--) { const y = y0 + ((yt - y0) * i) / 12; leg.push([xc - tw(y), y]) }
    for (const [x, y] of leg) { const u = Math.max(0, (y - y0) / L); pts.push([x + bend * u * u, y]) }
  }
  return pts
}

function ghost(τ: number): P[] {
  const cx = 50, cy = 44, r = 34, y0 = 82
  const pts = ellipseArc(cx, cy, r, r * 1.02, Math.PI, TAU, 100)
  pts.push([cx + r, y0 - 6])
  const K = 4
  for (let j = 0; j < K; j++) {
    const amp = 9 + Math.sin(τ * 3.2 - j * 1.1) * 2.5
    for (let i = 1; i <= 30; i++) {
      const s = i / 30, u = (j + s) / K
      pts.push([cx + r - 2 * r * u, y0 + Math.sin(Math.PI * s) ** 0.6 * amp])
    }
  }
  pts.push([cx - r, y0 - 6])
  return pts
}

const FISH_S = chaikin([
  [24, 40], [36, 34], [46, 32], [50, 21], [60, 21], [64, 33], [72, 38], [78, 48], [84, 50], [94, 34], [98, 38], [90, 58],
  [98, 78], [94, 82], [84, 66], [78, 68], [70, 78], [56, 85], [40, 86], [26, 81], [15, 72], [10, 60], [14, 48],
], 4)
function fish(τ: number): P[] {
  const a = (Math.sin(τ * 4.2) * 9 * Math.PI) / 180
  return FISH_S.map(([x, y]) => {
    const w = smooth(70, 92, x) * a, dx = x - 76, dy = y - 58
    return [76 + dx * Math.cos(w) - dy * Math.sin(w), 58 + dx * Math.sin(w) + dy * Math.cos(w)] as P
  })
}

/** Round squircle body with two big soft ears. Nothing else. */
const CAT_S = chaikin([
  [50, 33], [60, 32], [64, 31], [78, 6], [83, 7], [88, 34], [90, 46], [90, 72], [87, 86], [78, 93],
  [22, 93], [13, 86], [10, 72], [10, 46], [12, 34], [17, 7], [22, 6], [36, 31], [40, 32],
], 4)

/** A low jelly dome: wide, soft, flat-ish bottom, no peak. */
const SLIME_S = chaikin([
  [50, 33], [70, 35], [85, 46], [93, 66], [93, 84], [84, 92], [16, 92], [7, 84], [7, 66], [15, 46], [30, 35],
], 4)
function slime(τ: number): P[] {
  const a = 0.04 * Math.sin(τ * 3.4), lean = 1.6 * Math.sin(τ * 1.7)
  return SLIME_S.map(([x, y]) => {
    const up = (92 - y) / 59
    return [50 + (x - 50) * (1 + a) + lean * up * up, 92 - (92 - y) * (1 - a * 1.1)] as P
  })
}

/** Fast, uneven flicker in 0..1. */
const flick = (τ: number) => 0.5 + 0.3 * Math.sin(τ * 9.1) + 0.2 * Math.sin(τ * 13.7 + 1)
/** A teardrop of fire: round belly, one tall tongue, a lick either side. */
const FLAME_S = chaikin([
  [50, 4], [55, 14], [60, 24], [65, 31], [70, 28], [75, 20], [80, 12], [83, 24], [86, 36], [89, 50], [90, 64], [87, 78], [79, 88],
  [66, 93], [50, 94], [34, 93], [21, 88], [13, 78], [10, 64], [11, 50], [14, 37], [18, 26], [22, 16], [27, 25], [31, 32], [35, 34],
  [38, 27], [42, 17], [46, 9],
], 3)
/** The flame flickers: a sway wave travels up the tongues and the tips stretch and shrink. */
function flame(τ: number): P[] {
  const breathe = 0.018 * Math.sin(τ * 4.3)
  return FLAME_S.map(([x, y]) => {
    const h = Math.max(0, (72 - y) / 66)
    const dx = h ** 1.5 * (3.2 * Math.sin(τ * 2.6 - y * 0.08) + 1.3 * Math.sin(τ * 5.3 - y * 0.16 + x * 0.05))
    const dy = -(h ** 2) * 4.5 * (0.5 + 0.5 * Math.sin(τ * 4.4 + x * 0.12))
    return [50 + (x - 50) * (1 + breathe * (1 - h)) + dx, 94 - (94 - y) * (1 - breathe * 0.6) + dy] as P
  })
}
/** The bright inner flame: the outline a beat later, shrunk towards the base. */
const innerFlame = (τ: number) => pathOf(resample(flame(τ + 0.35), 96).map(([x, y]) => [50 + (x - 50) * 0.5, 92 - (92 - y) * 0.52] as P))
const ember = (i: number, τ: number) => {
  const ph = frac(τ * (0.42 + (i % 3) * 0.11) + i * 0.29), x0 = 28 + ((i * 17) % 6) * 9
  return { cx: x0 + Math.sin(τ * 2.1 + i * 1.7) * 3 * ph, cy: 34 - ph * 42, r: 0.5 + 1.3 * (1 - ph), o: Math.sin(ph * Math.PI) * (0.6 + 0.4 * flick(τ + i)) }
}

const BEARD: P[] = [
  [14, 52], [24, 59], [36, 57], [44, 62], [50, 59], [56, 62], [64, 57], [76, 59], [86, 52], [87, 72], [81, 88], [72, 99],
  [64, 94], [57, 103], [50, 97], [43, 103], [36, 94], [28, 99], [19, 88], [13, 72],
]

const square = bodyOutline(CFG)
const sq = () => square
const restEyeY = G.ey

export const LOOKS: Look[] = [
  { id: "square", label: "Square", outline: sq, body: ["#2256F2", "#2256F2"], eye: "#FFFFFF", act: "hop" },
  { id: "round", label: "Round", outline: () => polar(50, 54, () => 38), body: ["#F0533A", "#F0533A"], eye: "#FFFFFF", face: { dy: 3 }, act: "success" },
  {
    id: "blob", label: "Blob", animated: true,
    outline: (τ) => polar(50, 55, (θ) => 36 * (1 + 0.07 * Math.sin(3 * θ + τ * 1.1) + 0.045 * Math.sin(5 * θ - τ * 1.6 + 1) + 0.03 * Math.sin(2 * θ + τ * 0.7 + 2))),
    body: ["#14B8A6", "#0EA5A0"], eye: "#FFFFFF", face: { dy: 4 }, act: "surprised",
  },
  { id: "gradient", label: "Gradient", outline: sq, body: ["#8F6BFF", "#6C4DF5"], eye: "#FFFFFF", skin: "mesh", act: "success" },
  { id: "cat", label: "Cat", outline: () => CAT_S, body: ["#1C1B1F", "#1C1B1F"], dark: ["#5A5663", "#5A5663"], eye: "#FFFFFF", face: { dy: 12, k: 0.92 }, act: "curious" },
  { id: "fish", label: "Fish", animated: true, outline: fish, body: ["#FFB347", "#FF7A1F"], eye: "#1D1C1A", face: { dx: -12, dy: 8, k: 0.82 }, extras: ["bubbles"], bob: 2, act: "wink" },
  { id: "octopus", label: "Octopus", animated: true, outline: octopus, body: ["#FF7EB3", "#B45FE0"], eye: "#1D1C1A", face: { k: 0.95 }, extras: ["blush"], act: "success" },
  { id: "ghost", label: "Ghost", animated: true, outline: ghost, body: ["#FFFFFF", "#ECE8F4"], eye: "#1D1C1A", bob: 4, act: "surprised" },
  { id: "slime", label: "Slime", animated: true, outline: slime, body: ["#9BDCF7", "#4FA3D9"], eye: "#173A5C", stroke: "#3A88C2", face: { dy: 16, k: 0.86 }, extras: ["jelly", "blush"], act: "hop" },
  { id: "glasses", label: "Glasses", outline: () => superellipse(50, 54, 82, 76, 4.5), body: ["#F9C23C", "#F5A50B"], eye: "#1D1C1A", face: { dy: 2 }, extras: ["glasses"], act: "lookAround" },
  { id: "beard", label: "Beard", outline: () => superellipse(50, 50, 70, 84, 5), body: ["#FFD2B0", "#F7AE86"], eye: "#1D1C1A", face: { dy: -8, k: 0.9 }, extras: ["beard"], act: "hop" },
  { id: "shaded", label: "Shaded", outline: () => superellipse(50, 53, 80, 78, 3.2), body: ["#3B70FF", "#2256F2"], eye: "#FFFFFF", shade: 1, act: "curious" },
  { id: "cosmic", label: "Cosmic", animated: true, outline: sq, body: ["#24135C", "#0B0A26"], eye: "#FFFFFF", skin: "cosmic", act: "surprised" },
  { id: "holo", label: "Holo", animated: true, outline: () => superellipse(50, 53, 80, 78, 3.6), body: ["#EEF0FA", "#CDD3EA"], eye: "#1D1C1A", skin: "holo", shade: 0.35, act: "wink" },
  { id: "shadow", label: "Shadow", animated: true, outline: () => superellipse(50, 53, 76, 78, 2.8), body: ["#1A1522", "#07050B"], eye: "#D2B8FF", skin: "shadow", face: { dy: 3, k: 0.9 }, bob: 3, act: "surprised" },
  { id: "flame", label: "Flame", animated: true, outline: flame, body: ["#FFC247", "#FF5A1F"], eye: "#4A1606", shade: 0.4, skin: "flame", face: { dy: 20, k: 0.88 }, extras: ["blush", "embers"], bob: 2.5, act: "hop" },
]

const cache = new Map<string, P[]>()
function shapeOf(l: Look, τ: number): P[] {
  if (l.animated && l.outline.length > 0) return resample(l.outline(τ))
  let p = cache.get(l.id)
  if (!p) { p = resample(l.outline(0)); cache.set(l.id, p) }
  return p
}

// ---------------------------------------------------------------- skins: formulas shared by markup and animation

const meshPos = (i: number, τ: number): P => {
  const base: P[] = [[18, 16], [86, 88], [86, 18]]
  return [base[i][0] + Math.sin(τ * 0.5 + i * 2.1) * 10, base[i][1] + Math.cos(τ * 0.42 + i * 1.7) * 10]
}
const NEB = ["#A855F7", "#F472B6", "#22D3EE"]
const nebPos = (i: number, τ: number): P => [50 + Math.cos(τ * 0.35 + i * 2.1) * 20, 52 + Math.sin(τ * 0.28 + i * 2.1) * 18]
const STARS: [number, number, number][] = [[24, 25, 6], [73, 22, 4.6], [81, 47, 5.4], [28, 79, 4.2], [60, 83, 5.6], [18, 55, 3.6], [67, 66, 4], [45, 18, 3.4]]
const twinkle = (i: number, τ: number) => { const s = Math.max(0, Math.sin(τ * (1.3 + (i % 3) * 0.5) + i * 1.9)); return 0.25 + 0.75 * s * s }
const flare = (i: number, τ: number) => { const t = twinkle(i, τ); return { o: 0.35 + 0.65 * t, k: 0.45 + 0.75 * t ** 1.5, rot: Math.sin(τ * 0.6 + i) * 12 } }
/** Thin 4-point glint. */
const glint = (s: number) => { const q = s * 0.16; return `M0 ${-s}L${q} ${-q}L${s} 0L${q} ${q}L0 ${s}L${-q} ${q}L${-s} 0L${-q} ${-q}Z` }
const SPARKS: [number, number][] = [[6, 0.21], [94, 0.17], [12, 0.26], [88, 0.23], [30, 0.19], [70, 0.24], [50, 0.15]]
const spark = (i: number, τ: number) => {
  const [x, sp] = SPARKS[i], ph = frac(τ * sp + i * 0.37), edge = i < 4
  return { cx: x + Math.sin(τ * 1.7 + i * 2) * 2.5, cy: edge ? 92 - ph * 96 : 18 - ph * 36, r: 1.1 + 0.8 * (1 - ph), o: Math.sin(ph * Math.PI) }
}
const auraPulse = (τ: number) => 0.5 + 0.5 * Math.sin(τ * 3.1)
const holoOff = (τ: number, px: number) => τ * 9 + px * 18
const sheenX = (τ: number) => frac(τ * 0.28) * 220 - 110
const smokeFreq = (τ: number) => `${r3(0.055 + 0.01 * Math.sin(τ * 1.3))} ${r3(0.08 + 0.014 * Math.sin(τ * 0.9 + 1))}`

/** Skin layers (defs and content) at time τ. Ids are prefixed so thumbnails don't collide. */
function skinSVG(k: Skin, id: string, τ: number, px = 0): string {
  const fade = (gid: string, c: string, o = 1) => `<radialGradient id="${gid}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`
  switch (k) {
    case "mesh": {
      const C = ["#FF8FC7", "#3D7BFF", "#FFC46B"]
      return `<defs>${C.map((c, i) => { const [x, y] = meshPos(i, τ); return `<radialGradient id="${id}-m${i}" data-k="m" gradientUnits="userSpaceOnUse" cx="${r1(x)}" cy="${r1(y)}" r="${i === 2 ? 46 : 58}"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>` }).join("")}` +
        `<filter id="${id}-grain" filterUnits="userSpaceOnUse" x="-10" y="-10" width="120" height="120"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1.4 1.05"/></filter></defs>` +
        `<rect x="-10" y="-10" width="120" height="120" fill="url(#${id}-m1)"/><rect x="-10" y="-10" width="120" height="120" fill="url(#${id}-m0)"/><rect x="-10" y="-10" width="120" height="120" fill="url(#${id}-m2)" opacity="0.85"/>` +
        `<rect x="-10" y="-10" width="120" height="120" filter="url(#${id}-grain)" opacity="0.2"/>`
    }
    case "cosmic":
      return `<defs>${NEB.map((c, i) => fade(`${id}-n${i}`, c, 0.85)).join("")}` +
        `<filter id="${id}-wisp" filterUnits="userSpaceOnUse" x="-30" y="-30" width="160" height="160"><feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="3" seed="4"/><feColorMatrix type="matrix" values="0 0 0 0 0.93  0 0 0 0 0.82  0 0 0 0 1  0 0 0 2.4 -1.05"/></filter></defs>` +
        NEB.map((_, i) => { const [x, y] = nebPos(i, τ); return `<circle data-k="n" cx="${r1(x)}" cy="${r1(y)}" r="${34 - i * 3}" fill="url(#${id}-n${i})"/>` }).join("") +
        `<rect data-k="w" x="-30" y="-30" width="160" height="160" filter="url(#${id}-wisp)" opacity="0.55" transform="translate(${r1(Math.sin(τ * 0.2) * 12)} ${r1(Math.cos(τ * 0.16) * 10)})"/>` +
        `<radialGradient id="${id}-glow"><stop offset="0" stop-color="#fff" stop-opacity="0.9"/><stop offset="0.25" stop-color="#E9D8FF" stop-opacity="0.45"/><stop offset="1" stop-color="#C4A2FF" stop-opacity="0"/></radialGradient>` +
        STARS.map(([x, y, s], i) => { const F = flare(i, τ); return `<g data-k="s" transform="translate(${x} ${y}) rotate(${r1(F.rot)}) scale(${r3(F.k)})" opacity="${r3(F.o)}"><circle r="${r1(s * 1.5)}" fill="url(#${id}-glow)"/><path d="${glint(s)}" fill="#fff"/><path d="${glint(s * 0.55)}" fill="#fff" transform="rotate(45)"/></g>` }).join("")
    case "holo": {
      const o = holoOff(τ, px)
      return `<defs><linearGradient id="${id}-h" data-k="h" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="64" y2="40" spreadMethod="reflect" gradientTransform="translate(${r1(o)} ${r1(o * 0.6)})">` +
        ["#FF9AD5", "#FFE58A", "#8CFFE1", "#8FB8FF", "#D69CFF"].map((c, i) => `<stop offset="${i / 4}" stop-color="${c}"/>`).join("") + `</linearGradient>` +
        `<linearGradient id="${id}-sh"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>` +
        `<rect x="-10" y="-10" width="120" height="120" fill="url(#${id}-h)" opacity="0.72"/>` +
        `<g transform="rotate(28 50 50)"><rect data-k="sh" x="-14" y="-60" width="28" height="220" fill="url(#${id}-sh)" transform="translate(${r1(sheenX(τ))} 0)"/></g>`
    }
    case "shadow":
      return `<defs>${fade(`${id}-c`, "#4B2490", 0.75)}<filter id="${id}-sw" filterUnits="userSpaceOnUse" x="-30" y="-30" width="160" height="160"><feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="9"/><feColorMatrix type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.25  0 0 0 0 0.85  0 0 0 2.2 -1"/></filter></defs>` +
        `<circle cx="50" cy="66" r="44" fill="url(#${id}-c)"/>` +
        `<rect data-k="w" x="-30" y="-30" width="160" height="160" filter="url(#${id}-sw)" opacity="0.38" transform="translate(${r1(Math.sin(τ * 0.3) * 10)} ${r1(-frac(τ * 0.05) * 30 + 15)})"/>`
    case "flame":
      return `<defs><linearGradient id="${id}-tip" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D81E1E" stop-opacity="0.75"/><stop offset="0.45" stop-color="#FF3D1F" stop-opacity="0"/></linearGradient>` +
        `<linearGradient id="${id}-in" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FFF4C4"/><stop offset="0.5" stop-color="#FFD860"/><stop offset="1" stop-color="#FFB13B" stop-opacity="0.6"/></linearGradient>${fade(`${id}-core`, "#FFF6D8", 0.7)}</defs>` +
        `<rect x="-10" y="-10" width="120" height="120" fill="url(#${id}-tip)"/>` +
        `<path data-k="in" d="${innerFlame(τ)}" fill="url(#${id}-in)"/>` +
        `<ellipse data-k="core" cx="50" cy="84" rx="16" ry="10" fill="url(#${id}-core)" opacity="${r3(0.5 + 0.4 * flick(τ))}"/>`
  }
}

/** Filters and gradients for the aura, the smoke edge and the eye glow. */
const AURA = { cosmic: ["#B06BFF", "#3FE0FF"], shadow: ["#6A35C9", "#2B1A6E"], flame: ["#FFC15A", "#FF6A2B"] } as const
/** Aura opacity, blended by how much of each glowing skin is showing. */
const auraO = (τ: number, wc: number, wsm: number, wfl: number) =>
  Math.max(wc, wsm, wfl) * (wc * (0.55 + 0.4 * auraPulse(τ)) + wsm * 0.7 + wfl * (0.45 + 0.2 * flick(τ))) / (wc + wsm + wfl || 1)
function fxDefs(id: string, τ: number, aura: readonly [string, string] = AURA.cosmic) {
  return `<linearGradient id="${id}-ag" x1="0" y1="0" x2="1" y2="1"><stop class="shape-a0" offset="0" stop-color="${aura[0]}"/><stop class="shape-a1" offset="1" stop-color="${aura[1]}"/></linearGradient>` +
    `<filter id="${id}-blur" filterUnits="userSpaceOnUse" x="-40" y="-40" width="180" height="180"><feGaussianBlur stdDeviation="4.5"/></filter>` +
    `<filter id="${id}-smoke" filterUnits="userSpaceOnUse" x="-30" y="-30" width="160" height="160"><feTurbulence class="shape-smoke-n" type="fractalNoise" baseFrequency="${smokeFreq(τ)}" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="11" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="0.5"/></filter>` +
    `<filter id="${id}-eg" filterUnits="userSpaceOnUse" x="-40" y="-40" width="180" height="180"><feGaussianBlur in="SourceGraphic" stdDeviation="2.6" result="b"/><feColorMatrix class="shape-eg-k" in="b" type="matrix" values="0 0 0 0 0.64  0 0 0 0 0.4  0 0 0 0 1  0 0 0 2.2 0" result="g"/><feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
}
const auraT = (τ: number, shadow: number) => { const k = 1.02 + (1 - shadow) * 0.025 * Math.sin(τ * 3.1); return scaleAbout([50, 54], k) }
/** Behind the body: the glow halo, cosmic sparks, the smoky edge. */
function auraSVG(id: string, d: string, τ: number, cosmic: number, shadow: number, fire = 0) {
  const ao = auraO(τ, cosmic, shadow, fire)
  return `<g class="shape-aura-g" opacity="${r3(ao)}" transform="${auraT(τ, shadow)}"${ao < 0.01 ? ` style="display:none"` : ""}><path class="shape-aura" d="${d}" fill="url(#${id}-ag)" fill-opacity="0.35" stroke="url(#${id}-ag)" stroke-width="7" filter="url(#${id}-blur)"/></g>` +
    `<g class="shape-sparks" opacity="${r3(cosmic)}"${cosmic < 0.01 ? ` style="display:none"` : ""}>` +
    SPARKS.map((_, i) => { const p = spark(i, τ); return `<circle cx="${r1(p.cx)}" cy="${r1(p.cy)}" r="${r1(p.r)}" opacity="${r3(p.o)}" fill="#E4D2FF"/>` }).join("") + `</g>` +
    ""
}

/** Over the body edge: a smoky stroke that hides the crisp outline. */
const smokeEdgeSVG = (id: string, d: string, shadow: number) =>
  `<path class="shape-smoke-edge" d="${d}" fill="none" stroke="#0C0812" stroke-width="13" opacity="${r3(shadow)}" filter="url(#${id}-smoke)"${shadow < 0.01 ? ` style="display:none"` : ""}/>`

// ---------------------------------------------------------------- markup (SSR-safe)

const attr = (a: Record<string, string | number>) => Object.entries(a).map(([k, v]) => ` ${k}="${v}"`).join("")
const faceT = (f: Look["face"] = {}) => {
  const dx = f.dx ?? 0, dy = f.dy ?? 0, k = f.k ?? 1
  return `translate(${r1(dx)} ${r1(dy)}) translate(${G.cx} ${r1(restEyeY)}) scale(${r3(k)}) translate(${-G.cx} ${r1(-restEyeY)})`
}
const anchor: Record<Extra, P> = { glasses: [G.cx, restEyeY], beard: [50, 58], bubbles: [6, 50], blush: [50, 58], jelly: [50, 66], embers: [50, 30] }
const scaleAbout = ([x, y]: P, k: number) => `translate(${r1(x)} ${r1(y)}) scale(${r3(k)}) translate(${r1(-x)} ${r1(-y)})`

/** Accessory markup, in box (body) or face space. */
function extraSVG(e: Extra): string {
  const lx = G.cx - G.ex, rx = G.cx + G.ex, y = restEyeY, R = 14.5
  switch (e) {
    case "glasses":
      return `<g fill="none" stroke="#1D1C1A" stroke-width="3.4" stroke-linecap="round">` +
        `<circle cx="${r1(lx)}" cy="${r1(y)}" r="${R}" fill="rgb(255 255 255 / 0.22)"/><circle cx="${r1(rx)}" cy="${r1(y)}" r="${R}" fill="rgb(255 255 255 / 0.22)"/>` +
        `<path d="M${r1(lx + R)} ${r1(y - 1)}Q50 ${r1(y - 6)} ${r1(rx - R)} ${r1(y - 1)}"/>` +
        `<path d="M${r1(lx - R)} ${r1(y - 2)}L${r1(lx - R - 6)} ${r1(y - 5)}M${r1(rx + R)} ${r1(y - 2)}L${r1(rx + R + 6)} ${r1(y - 5)}"/></g>`
    case "beard":
      return `<path d="${pathOf(resample(chaikin(BEARD, 3), 96))}" fill="#7B4A2B"/>` +
        `<path d="M40 62Q45 58 50 61Q55 58 60 62" fill="none" stroke="#5E3720" stroke-width="2.4" stroke-linecap="round"/>`
    case "bubbles":
      return `<g class="shape-bubbles" fill="none" stroke-width="1.6">` +
        [0, 1, 2].map((i) => `<circle class="shape-bubble" cx="${8 - i * 2}" cy="${50 - i * 12}" r="${1.6 + i * 0.8}"/>`).join("") + `</g>`
    case "blush":
      return `<g fill="#FF4F8B" opacity="0.4"><ellipse cx="${r1(lx - 6)}" cy="${r1(y + 13)}" rx="6" ry="3.4"/><ellipse cx="${r1(rx + 6)}" cy="${r1(y + 13)}" rx="6" ry="3.4"/></g>`
    case "jelly":
      return `<ellipse cx="60" cy="80" rx="27" ry="9" fill="#2F7DBF" opacity="0.35"/>` +
        `<g fill="#fff"><ellipse cx="27" cy="49" rx="9" ry="5" transform="rotate(-32 27 49)" opacity="0.9"/><circle cx="40" cy="41.5" r="2.6" opacity="0.85"/><ellipse cx="82" cy="70" rx="1.6" ry="4" opacity="0.5"/></g>`
    case "embers":
      return `<g fill="#FFC54D">` + [0, 1, 2, 3, 4, 5].map((i) => { const p = ember(i, THUMB_T); return `<circle class="shape-ember" cx="${r1(p.cx)}" cy="${r1(p.cy)}" r="${r1(p.r)}" opacity="${r3(p.o)}"/>` }).join("") + `</g>`
  }
}
const FACE_EXTRAS = new Set<Extra>(["glasses", "blush"])

function defs(id: string, l: Look, d: string) {
  return `<defs><linearGradient id="${id}-g" x1="0" y1="0" x2="1" y2="1"><stop class="shape-s0" offset="0" stop-color="${l.body[0]}"/><stop class="shape-s1" offset="1" stop-color="${l.body[1]}"/></linearGradient>` +
    `<radialGradient id="${id}-s" cx="0.34" cy="0.28" r="0.85"><stop offset="0" stop-color="#fff" stop-opacity="0.6"/><stop offset="0.4" stop-color="#fff" stop-opacity="0"/><stop offset="0.62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.34"/></radialGradient>` +
    `<clipPath id="${id}-clip"><path class="shape-clip" d="${d}"/></clipPath>${fxDefs(id, l.skin ? THUMB_T : 0, l.skin === "flame" ? AURA.flame : l.skin === "shadow" ? AURA.shadow : AURA.cosmic)}</defs>`
}

function eyesSVG(fill: string) {
  let s = ""
  for (const m of [-1, 1]) {
    s += `<g class="shape-eye" transform="translate(${r1(G.cx + m * G.ex)} ${r1(restEyeY)})"><rect${attr(S.eye)} fill="${fill}"/></g>`
    s += `<g class="shape-arc" opacity="0"><path${attr(S.arc)} fill="none" stroke="${fill}" stroke-linecap="round" stroke-linejoin="round"/></g>`
  }
  return s
}

/** Static tile thumbnail for a look. */
export function thumbSVG(l: Look): string {
  const id = "shp-t-" + l.id, d = pathOf(shapeOf(l, l.skin ? THUMB_T : 0))
  const body = EXTRAS.filter((e) => l.extras?.includes(e) && !FACE_EXTRAS.has(e)).map(extraSVG).join("")
  const face = EXTRAS.filter((e) => l.extras?.includes(e) && FACE_EXTRAS.has(e)).map(extraSVG).join("")
  return `<svg viewBox="-6 -6 112 112" aria-hidden="true" focusable="false">${defs(id, l, d)}` +
    (l.skin === "cosmic" || l.skin === "shadow" || l.skin === "flame" ? auraSVG(id, d, THUMB_T, l.skin === "cosmic" ? 1 : 0, l.skin === "shadow" ? 1 : 0, l.skin === "flame" ? 1 : 0) : "") +
    `<path d="${d}" fill="url(#${id}-g)"${l.stroke ? ` stroke="${l.stroke}" stroke-width="${l.strokeW ?? 1.6}"` : ""}/>` + (l.skin ? `<g clip-path="url(#${id}-clip)">${skinSVG(l.skin, id + "-k", THUMB_T)}</g>` : "") +
    (l.shade ? `<path d="${d}" fill="url(#${id}-s)" opacity="${l.shade}"/>` : "") + (l.skin === "shadow" ? smokeEdgeSVG(id, d, 1) : "") + body +
    `<g transform="${faceT(l.face)}"${l.skin === "shadow" ? ` filter="url(#${id}-eg)"` : ""}>${eyesSVG(l.eye)}${face}</g></svg>`
}

/** The stage SVG at rest on the first look (server-rendered; mountShapes brings it to life). */
export function stageSVG(): string {
  const l = LOOKS[0], d = pathOf(shapeOf(l, 0)), id = "shp"
  const ex = (face: boolean) => EXTRAS.filter((e) => FACE_EXTRAS.has(e) === face)
    .map((e) => `<g class="shape-x" data-x="${e}" opacity="0" style="display:none">${extraSVG(e)}</g>`).join("")
  const skins = SKINS.map((k) => `<g class="shape-x" data-x="${k}" opacity="0" style="display:none">${skinSVG(k, id + "-" + k, 0)}</g>`).join("")
  return `<svg class="shape-svg" viewBox="${VIEW}" aria-hidden="true" focusable="false">${defs(id, l, d)}` +
    `<ellipse class="shape-ground" cx="50" cy="96" rx="33" ry="3.6"/>` +
    `<g class="shape-float"><g class="shape-root">` + auraSVG(id, d, 0, 0, 0) +
    `<path class="shape-body" d="${d}" fill="url(#${id}-g)"/><g clip-path="url(#${id}-clip)">${skins}</g>` +
    `<path class="shape-shade" d="${d}" fill="url(#${id}-s)" opacity="0"/>` + smokeEdgeSVG(id, d, 0) +
    ex(false) + `<g class="shape-face" transform="${faceT(l.face)}">${eyesSVG(l.eye)}${ex(true)}</g>` +
    `</g></g></svg>`
}

// ---------------------------------------------------------------- colour

type RGB = [number, number, number]
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const css = (c: RGB) => `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])})`

// ---------------------------------------------------------------- live

interface Visual { pts: P[]; b0: RGB; b1: RGB; eye: RGB; stroke: RGB; sw: number; shade: number; dx: number; dy: number; k: number; bob: number; w: Record<Layer, number>; ground: number }

export interface ShapesHandle {
  /** Switch to look i (stops the auto-cycle). */ go(i: number): void
  destroy(): void
}

/** Bring a server-rendered Shapes section to life. */
export function mountShapes(root: HTMLElement): ShapesHandle {
  const html = document.documentElement
  const mq = matchMedia("(prefers-reduced-motion: reduce)")
  const isReduced = () => html.classList.contains("reduced") || mq.matches
  const isDark = () => html.classList.contains("dark")
  let reduced = isReduced(), dark = isDark()

  const svg = root.querySelector<SVGSVGElement>(".shape-svg")!
  const poke = root.querySelector<HTMLButtonElement>(".shape-poke")!
  const tiles = [...root.querySelectorAll<HTMLButtonElement>(".shape-tile")]
  const shuffle = root.querySelector<HTMLButtonElement>(".shape-shuffle")
  const nameEl = root.querySelector<HTMLElement>("[data-shape-name]")
  const $ = <T extends Element>(sel: string) => svg.querySelector<T>(sel)!
  const bodyEl = $<SVGPathElement>(".shape-body"), shadeEl = $<SVGPathElement>(".shape-shade"), clipEl = $<SVGPathElement>(".shape-clip")
  const s0 = $<SVGStopElement>(".shape-s0"), s1 = $<SVGStopElement>(".shape-s1")
  const rootEl = $<SVGGElement>(".shape-root"), floatEl = $<SVGGElement>(".shape-float"), faceEl = $<SVGGElement>(".shape-face")
  const ground = $<SVGEllipseElement>(".shape-ground")
  const eyeEls = [...svg.querySelectorAll<SVGGElement>(".shape-eye")], arcEls = [...svg.querySelectorAll<SVGGElement>(".shape-arc")]
  const eyeRects = eyeEls.map((g) => g.firstElementChild as SVGRectElement), arcPaths = arcEls.map((g) => g.firstElementChild as SVGPathElement)
  const xEls = Object.fromEntries(LAYERS.map((e) => [e, svg.querySelector<SVGGElement>(`[data-x="${e}"]`)!])) as Record<Layer, SVGGElement>
  const bubbles = [...svg.querySelectorAll<SVGCircleElement>(".shape-bubble")], embers = [...svg.querySelectorAll<SVGCircleElement>(".shape-ember")]
  const auraG = $<SVGGElement>(".shape-aura-g"), auraEl = $<SVGPathElement>(".shape-aura"), sparksG = $<SVGGElement>(".shape-sparks"), smokeEdge = $<SVGPathElement>(".shape-smoke-edge")
  const sparkEls = [...sparksG.querySelectorAll<SVGCircleElement>("circle")]
  const a0 = $<SVGStopElement>(".shape-a0"), a1 = $<SVGStopElement>(".shape-a1"), smokeN = $<SVGElement>(".shape-smoke-n"), egK = $<SVGElement>(".shape-eg-k")
  const kids = (skin: Skin, k: string) => [...xEls[skin].querySelectorAll<SVGElement>(`[data-k="${k}"]`)]
  const K = {
    mesh: kids("mesh", "m"), neb: kids("cosmic", "n"), wisp: kids("cosmic", "w")[0], stars: kids("cosmic", "s"),
    holo: kids("holo", "h")[0], sheen: kids("holo", "sh")[0], shadowW: kids("shadow", "w")[0], flameIn: kids("flame", "in")[0], flameCore: kids("flame", "core")[0],
  }

  const s: State = create(CONFIG, { interactive: false, hostSize: STAGE_PX, reducedMotion: reduced })
  const queue: QuirklingEvent[] = []

  const target = (l: Look, τ: number): Visual => {
    const pts = shapeOf(l, τ)
    let minX = Infinity, maxX = -Infinity
    for (const [x] of pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x) }
    const b = dark && l.dark ? l.dark : l.body
    return {
      pts, b0: hex(b[0]), b1: hex(b[1]), eye: hex(l.eye), stroke: hex(l.stroke ?? b[1]), sw: l.stroke ? l.strokeW ?? 1.6 : 0, shade: l.shade ?? 0,
      dx: l.face?.dx ?? 0, dy: l.face?.dy ?? 0, k: l.face?.k ?? 1, bob: l.bob ?? 0,
      w: Object.fromEntries(LAYERS.map((e) => [e, l.extras?.includes(e as Extra) || l.skin === e ? 1 : 0])) as Record<Layer, number>,
      ground: ((maxX - minX) / 2) * 0.82,
    }
  }

  let cur = 0
  let from: Visual = target(LOOKS[0], 0)
  let shown: Visual = from
  let x = 1, v = 0 // morph progress, sprung towards 1
  let tick = 0, visible = false, raf = 0, last = 0, acc = 0
  let auto = !reduced, lastInput = 0, lastSwitch = 0

  const setPressed = () => {
    tiles.forEach((t, i) => t.setAttribute("aria-pressed", String(i === cur)))
    if (nameEl) nameEl.textContent = LOOKS[cur].label
    poke.setAttribute("aria-label", `Quirkling as ${LOOKS[cur].label}. Press for the next shape.`)
    shuffle?.setAttribute("aria-pressed", String(auto))
  }

  const go = (i: number) => {
    i = ((i % LOOKS.length) + LOOKS.length) % LOOKS.length
    queue.push({ type: "activity" }, { type: "react", name: LOOKS[i].act })
    lastSwitch = performance.now()
    if (i !== cur) {
      from = { ...shown, pts: shown.pts.map((p) => [p[0], p[1]] as P), w: { ...shown.w } }
      cur = i
      x = reduced ? 1 : 0; v = 0
      setPressed()
    }
    if (!visible) draw()
    wake()
  }

  const set = (el: Element, a: Record<string, string | number>) => { for (const k in a) el.setAttribute(k, String(a[k])) }

  /** Move the live parts of a visible skin. */
  const animateSkin = (k: Skin, τ: number) => {
    switch (k) {
      case "mesh": K.mesh.forEach((g, i) => { const [px, py] = meshPos(i, τ); set(g, { cx: r1(px), cy: r1(py) }) }); break
      case "cosmic":
        K.neb.forEach((c, i) => { const [px, py] = nebPos(i, τ); set(c, { cx: r1(px), cy: r1(py) }) })
        set(K.wisp, { transform: `translate(${r1(Math.sin(τ * 0.2) * 12)} ${r1(Math.cos(τ * 0.16) * 10)})` })
        K.stars.forEach((p, i) => { const F = flare(i, τ); set(p, { opacity: r3(F.o), transform: `translate(${STARS[i][0]} ${STARS[i][1]}) rotate(${r1(F.rot)}) scale(${r3(F.k)})` }) })
        break
      case "holo": {
        const o = holoOff(τ, s.pointer.fx)
        set(K.holo, { gradientTransform: `translate(${r1(o)} ${r1(o * 0.6)})` })
        set(K.sheen, { transform: `translate(${r1(sheenX(τ))} 0)` })
        break
      }
      case "flame": K.flameIn.setAttribute("d", innerFlame(τ)); K.flameCore.setAttribute("opacity", String(r3(0.5 + 0.4 * flick(τ)))); break
      case "shadow": set(K.shadowW, { transform: `translate(${r1(Math.sin(τ * 0.3) * 10)} ${r1(-frac(τ * 0.05) * 30 + 15)})` }); break
    }
  }

  const draw = () => {
    const τ = reduced ? THUMB_T : tick * H
    const to = target(LOOKS[cur], τ)
    const t = Math.min(1, Math.max(0, x)), e = x
    const lerp = (a: number, b: number, k = t) => a + (b - a) * k
    const pts = from.pts.map((p, i) => [lerp(p[0], to.pts[i][0], e), lerp(p[1], to.pts[i][1], e)] as P)
    shown = {
      pts, b0: mixRGB(from.b0, to.b0, t), b1: mixRGB(from.b1, to.b1, t), eye: mixRGB(from.eye, to.eye, t),
      stroke: mixRGB(from.stroke, to.stroke, t), sw: lerp(from.sw, to.sw),
      shade: lerp(from.shade, to.shade), dx: lerp(from.dx, to.dx, e), dy: lerp(from.dy, to.dy, e), k: lerp(from.k, to.k, e),
      bob: lerp(from.bob, to.bob), ground: lerp(from.ground, to.ground),
      w: Object.fromEntries(LAYERS.map((k) => [k, lerp(from.w[k], to.w[k])])) as Record<Layer, number>,
    }
    const d = pathOf(pts)
    bodyEl.setAttribute("d", d)
    if (shown.sw > 0.02) set(bodyEl, { stroke: css(shown.stroke), "stroke-width": r3(shown.sw) })
    else bodyEl.setAttribute("stroke-width", "0")
    shadeEl.setAttribute("d", d)
    clipEl.setAttribute("d", d)
    shadeEl.setAttribute("opacity", String(r3(shown.shade)))
    s0.setAttribute("stop-color", css(shown.b0))
    s1.setAttribute("stop-color", css(shown.b1))
    const eye = css(shown.eye)
    for (const r of eyeRects) r.setAttribute("fill", eye)
    for (const p of arcPaths) p.setAttribute("stroke", eye)

    const ps = pose(s), A = poseAttrs(G, ps)
    rootEl.setAttribute("transform", A.root.transform)
    A.eyes.forEach((a, i) => {
      eyeEls[i].setAttribute("transform", a.g.transform); eyeEls[i].setAttribute("opacity", String(a.g.opacity))
      arcEls[i].setAttribute("transform", a.arc.transform); arcEls[i].setAttribute("opacity", String(a.arc.opacity))
    })
    faceEl.setAttribute("transform", faceT({ dx: shown.dx, dy: shown.dy, k: shown.k }))
    const bob = reduced ? 0 : Math.sin(τ * 2.4) * shown.bob - shown.bob
    floatEl.setAttribute("transform", `translate(0 ${r1(bob)})`)
    const lift = Math.max(0, -ps.root.ty - bob)
    const gk = Math.max(0.45, 1 - lift / 40)
    ground.setAttribute("rx", String(r1(shown.ground * gk)))
    ground.setAttribute("opacity", String(r3(gk)))
    for (const k of LAYERS) {
      const w = shown.w[k], el = xEls[k]
      if (w < 0.01) { if (el.style.display !== "none") el.style.display = "none"; continue }
      el.style.display = ""
      el.setAttribute("opacity", String(r3(w)))
      if ((EXTRAS as string[]).includes(k)) el.setAttribute("transform", scaleAbout(anchor[k as Extra], 0.4 + 0.6 * (1 - (1 - w) ** 2)))
      else animateSkin(k as Skin, τ)
    }
    const wc = shown.w.cosmic, wsm = shown.w.shadow, wfl = shown.w.flame, aw = Math.max(wc, wsm, wfl)
    const glow = wsm
    if (glow >= 0.01) { egK.setAttribute("values", `0 0 0 0 0.64  0 0 0 0 0.4  0 0 0 0 1  0 0 0 ${r3(2.2 * glow)} 0`); faceEl.setAttribute("filter", "url(#shp-eg)") }
    else faceEl.removeAttribute("filter")
    if (aw < 0.01) { auraG.style.display = "none"; sparksG.style.display = "none"; smokeEdge.style.display = "none" }
    else {
      const sum = wc + wsm + wfl || 1
      const blend = (j: 0 | 1) => { const c = (k: keyof typeof AURA) => hex(AURA[k][j]); return css(mixRGB(mixRGB(c("cosmic"), c("shadow"), wsm / Math.max(1e-6, wc + wsm)), c("flame"), wfl / sum)) }
      auraG.style.display = ""
      set(auraG, { opacity: r3(auraO(τ, wc, wsm, wfl)), transform: auraT(τ, wsm / sum) })
      auraEl.setAttribute("d", d)
      a0.setAttribute("stop-color", blend(0))
      a1.setAttribute("stop-color", blend(1))
      sparksG.style.display = wc < 0.01 ? "none" : ""
      if (wc >= 0.01) { sparksG.setAttribute("opacity", String(r3(wc))); sparkEls.forEach((c, i) => { const p = spark(i, τ); set(c, { cx: r1(p.cx), cy: r1(p.cy), r: r1(p.r), opacity: r3(p.o) }) }) }
      smokeEdge.style.display = wsm < 0.01 ? "none" : ""
      if (wsm >= 0.01) {
        set(smokeEdge, { d, opacity: r3(wsm) })
        if (!reduced) smokeN.setAttribute("baseFrequency", smokeFreq(τ))
      }
    }
    if (shown.w.embers > 0.01) embers.forEach((c, i) => { const p = ember(i, τ); set(c, { cx: r1(p.cx), cy: r1(p.cy), r: r1(p.r), opacity: r3(p.o) }) })
    if (shown.w.bubbles > 0.01) bubbles.forEach((b, i) => {
      const ph = reduced ? 0.25 + i * 0.25 : (τ * 0.45 + i / 3) % 1
      b.setAttribute("cy", String(r1(56 - ph * 40)))
      b.setAttribute("cx", String(r1(8 - ph * 5 + Math.sin(ph * 9 + i) * 1.5)))
      b.setAttribute("opacity", String(r3(Math.sin(ph * Math.PI))))
    })
  }

  const frame = (now: number) => {
    raf = 0
    if (!last) last = now
    acc += Math.min(0.25, (now - last) / 1000); last = now
    let n = 0
    while (acc >= H && n < 8) {
      step(s, n === 0 ? queue.splice(0) : [])
      if (x !== 1 || v !== 0) {
        const a = 230 * (1 - x) - 21 * v // slightly under-damped: a little jelly overshoot
        v += a * H; x += v * H
        if (Math.abs(1 - x) < 0.0005 && Math.abs(v) < 0.005) { x = 1; v = 0 }
      }
      acc -= H; n++; tick++
    }
    if (n === 8) acc = 0
    if (auto && !reduced && now - lastInput > 3000 && now - lastSwitch > 2400) go(cur + 1)
    draw()
    if (visible) raf = requestAnimationFrame(frame)
    else last = 0
  }
  const wake = () => { if (visible && !raf) raf = requestAnimationFrame(frame) }

  const touch = () => { lastInput = performance.now() }
  const stopAuto = () => { auto = false; setPressed() }
  tiles.forEach((t, i) => t.addEventListener("click", () => { stopAuto(); go(i) }))
  poke.addEventListener("click", () => { stopAuto(); go(cur + 1) })
  shuffle?.addEventListener("click", () => {
    let j = cur
    while (j === cur) j = Math.floor(Math.random() * LOOKS.length)
    auto = !reduced
    lastInput = 0 // keep cycling on schedule from here
    go(j)
    setPressed()
  })
  const onDown = (e: Event) => { if (!(e.target as Element).closest(".shape-shuffle")) touch() }
  root.addEventListener("pointerdown", onDown)
  root.addEventListener("keydown", onDown)

  const onMove = (e: PointerEvent) => {
    if (!visible) return
    const r = svg.getBoundingClientRect()
    queue.push({ type: "pointer", x: e.clientX - (r.left + r.width / 2), y: e.clientY - (r.top + r.height / 2) })
    if (queue.length > 32) queue.splice(0, queue.length - 32)
  }
  addEventListener("pointermove", onMove, { passive: true })

  const io = new IntersectionObserver((es) => {
    for (const en of es) {
      const was = visible
      visible = en.isIntersecting
      if (visible && !was) { touch(); lastSwitch = performance.now() }
    }
    wake()
  }, { rootMargin: "60px" })
  io.observe(svg)

  const syncPrefs = () => {
    const r = isReduced(), dk = isDark()
    if (r !== reduced) {
      reduced = r
      queue.push({ type: "setReduced", value: r })
      if (r) { auto = false; x = 1; v = 0 }
      setPressed()
    }
    if (dk !== dark) { dark = dk; from = { ...shown, w: { ...shown.w } }; x = reduced ? 1 : 0; v = 0 }
    if (!visible) draw()
    wake()
  }
  const mo = new MutationObserver(syncPrefs)
  mo.observe(html, { attributes: true, attributeFilter: ["class"] })
  mq.addEventListener("change", syncPrefs)

  if (dark) { from = target(LOOKS[0], 0); shown = from } // the server rendered light colours
  setPressed()
  draw()

  return {
    go: (i: number) => { stopAuto(); go(i) },
    destroy() {
      cancelAnimationFrame(raf); raf = 0; visible = false
      io.disconnect(); mo.disconnect(); mq.removeEventListener("change", syncPrefs)
      removeEventListener("pointermove", onMove)
      root.removeEventListener("pointerdown", onDown); root.removeEventListener("keydown", onDown)
    },
  }
}
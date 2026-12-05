import { C } from "./data"
import { NAME } from "./name"
import { geometry, bodyPoints, type Geometry } from "./geometry"
import type { Resolved } from "./resolve"
import type { Pose } from "./pose"

/** Rendering quantisation (informative): 2 decimals. */
export const f2 = (v: number) => {
  const r = Math.round(v * 100) / 100
  return Object.is(r, -0) ? 0 : r
}
type Attrs = Record<string, string | number>

/** Body path d: a closed polyline. */
export function bodyPath(cfg: Pick<Resolved, "body" | "eyes">, G: Geometry = geometry(cfg)): string {
  const pts = bodyPoints(G.cx, G.bottom - G.h / 2, G.w, G.h, cfg.body.roundness, cfg.body.wobble)
  return pts.map(([x, y], i) => (i ? "L" : "M") + f2(x) + " " + f2(y)).join("") + "Z"
}

/** Attributes that only change with the config. */
export function staticAttrs(cfg: Pick<Resolved, "body" | "eyes">) {
  const G = geometry(cfg)
  const eye: Attrs = G.ring
    ? { x: -G.ew / 2 + G.stroke / 2, y: -G.eh / 2 + G.stroke / 2, width: G.ew - G.stroke, height: G.eh - G.stroke, rx: (Math.min(G.ew, G.eh) - G.stroke) / 2, "stroke-width": G.stroke }
    : { x: -G.ew / 2, y: -G.eh / 2, width: G.ew, height: G.eh, rx: Math.min(G.ew, G.eh) / 2 }
  const pr = G.ew * C.geometry.eyes.pupils.pupil
  const A = C.geometry.arc
  const aw = Math.max(G.ew, G.eh * A.ehK) * A.widthK, sw = Math.max(A.strokeMin, Math.min(G.ew, G.eh) * A.strokeK)
  const GL = C.geometry.glint, D = C.geometry.dots
  return {
    G,
    body: { d: bodyPath(cfg, G) },
    eye: q(eye),
    pupil: q({ x: -pr / 2, y: -pr / 2, width: pr, height: pr, rx: pr / 2 }),
    arc: { d: `M${f2(-aw / 2)} ${f2(aw * A.endY)}Q0 ${f2(aw * A.ctrlY)} ${f2(aw / 2)} ${f2(aw * A.endY)}`, "stroke-width": f2(sw) },
    glint: q({ cx: G.cx + G.w / 2 + GL.dx, cy: G.top + GL.dy, r: GL.r }),
    dot: q({ r: D.r }),
    z: { d: C.geometry.z.glyph.map(([x, y], i) => (i ? "L" : "M") + x + " " + y).join(""), "stroke-width": C.geometry.z.stroke },
  }
}
const q = (a: Attrs): Attrs => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === "number" ? f2(v) : v]))

/** Attributes that change every frame, keyed by part. */
export function poseAttrs(G: Geometry, p: Pose) {
  const r = p.root
  const gx = G.cx + G.w / 2 + C.geometry.glint.dx, gy = G.top + C.geometry.glint.dy
  return {
    root: { transform: `translate(${f2(r.tx)} ${f2(r.ty)}) rotate(${f2(r.rot)} ${G.cx} ${G.bottom}) translate(${G.cx} ${G.bottom}) scale(${f2(r.sx)} ${f2(r.sy)}) translate(${-G.cx} ${-G.bottom})` },
    eyes: p.eyes.map((e) => ({
      g: { transform: `translate(${f2(e.x)} ${f2(e.y)}) rotate(${f2(e.rot)}) scale(${f2(e.sx)} ${f2(e.sy)})`, opacity: f2(e.opacity) },
      pupil: { transform: `translate(${f2(e.pupilX)} ${f2(e.pupilY)})` },
      arc: { transform: `translate(${f2(e.x)} ${f2(e.y)}) scale(${f2(e.arcScale)})`, opacity: f2(e.arcOpacity) },
    })),
    glint: { opacity: f2(p.glint.opacity), transform: `translate(${f2(gx)} ${f2(gy)}) scale(${f2(p.glint.scale)}) translate(${f2(-gx)} ${f2(-gy)})` },
    dots: p.dots.map((d) => ({ cx: f2(d.x), cy: f2(d.y), opacity: f2(d.opacity) })),
    zs: p.zs.map((z) => ({ opacity: f2(z.opacity), transform: `translate(${f2(z.x)} ${f2(z.y)}) scale(${f2(z.scale)})` })),
  }
}

const attr = (a: Attrs) => Object.entries(a).map(([k, v]) => ` ${k}="${v}"`).join("")

export interface RenderOptions {
  /** Unique id prefix for the clip path. */ id?: string
  /** Use CSS custom properties with the config colours as fallbacks (for the web). Default true. */ cssVars?: boolean
  /** Outer width/height attributes. */ size?: number
  /** Extra content inside <svg>, painted first (e.g. a background rect). */ background?: string
  /** Override the viewBox, e.g. to show content above the box. Default "0 0 100 100". */ viewBox?: string
  /** Position attributes for nesting this <svg> inside another. */ x?: number; y?: number; width?: number; height?: number
}

/** Full SVG document for a pose. The reference rendering mapping (spec §10). */
export function renderSVG(cfg: Resolved, p: Pose, o: RenderOptions = {}): string {
  const S = staticAttrs(cfg), A = poseAttrs(S.G, p), id = o.id ?? NAME + "-clip"
  const col = (role: keyof Resolved["color"]) => (o.cssVars === false ? cfg.color[role] : `var(--${NAME}-${role}, ${cfg.color[role]})`)
  const pupils = S.G.pupils, ring = S.G.ring
  let eyes = ""
  for (let i = 0; i < 2; i++) {
    const e = A.eyes[i]
    const shape = ring ? `<rect class="${NAME}-eye"${attr(S.eye)} fill="none" stroke="${col("eye")}"/>` : `<rect class="${NAME}-eye"${attr(S.eye)} fill="${col("eye")}"/>`
    const pupil = pupils ? `<rect class="${NAME}-pupil"${attr(S.pupil)}${attr(e.pupil)} fill="${col("body")}"/>` : ""
    eyes += `<g${attr(e.g)}>${shape}${pupil}</g>`
    eyes += `<g${attr(e.arc)}><path class="${NAME}-arc"${attr(S.arc)} fill="none" stroke="${col("eye")}" stroke-linecap="round" stroke-linejoin="round"/></g>`
  }
  const dots = A.dots.map(({ cx, cy, opacity }) => `<circle class="${NAME}-dot"${attr({ cx, cy, ...S.dot, opacity })} fill="${col("accent")}"/>`).join("")
  const zs = A.zs.map((z) => `<g${attr(z)}><path class="${NAME}-z"${attr(S.z)} fill="none" stroke="${col("accent")}" stroke-linecap="round" stroke-linejoin="round"/></g>`).join("")
  const size = o.size ? ` width="${o.size}" height="${o.size}"` : ""
  const pos = o.width != null ? ` x="${o.x ?? 0}" y="${o.y ?? 0}" width="${o.width}" height="${o.height ?? o.width}"` : ""
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${o.viewBox ?? "0 0 100 100"}"${size}${pos} overflow="visible" aria-hidden="true" focusable="false">` +
    (o.background ?? "") +
    `<defs><clipPath id="${id}"><rect x="-300" y="-400" width="700" height="500"/></clipPath></defs>` +
    `<g clip-path="url(#${id})"><g${attr(A.root)}>` +
    `<path class="${NAME}-body"${attr(S.body)} fill="${col("body")}"/>` +
    eyes +
    `<circle class="${NAME}-glint"${attr(S.glint)}${attr(A.glint)} fill="${col("glint")}"/>` +
    dots +
    `</g></g>` +
    zs +
    `</svg>`
  )
}

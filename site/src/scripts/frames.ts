/**
 * Spec section: one scenario replayed by the reference engine and drawn by two renderers (SVG and canvas),
 * with the golden strip frames underneath and a playhead. Scenarios are the real conformance inputs.
 */
import { create, step, pose, renderSVG, staticAttrs, H, type State, type Pose, type QuirklingEvent, type Scenario } from "../../../core/src"
import success from "../../../conformance/scenarios/act-success.json"
import clicks from "../../../conformance/scenarios/click-x5.json"
import hide from "../../../conformance/scenarios/act-hide.json"

const SCENARIOS = [success, clicks, hide] as unknown as Scenario[]
const HOLD = 90 // ticks to rest after the last strip frame before looping

function byTick(sc: Scenario) {
  const m = new Map<number, QuirklingEvent[]>()
  for (const e of sc.events) {
    const { tick, ...ev } = e
    if (!m.has(tick)) m.set(tick, [])
    m.get(tick)!.push(ev as QuirklingEvent)
  }
  return m
}
const fresh = (sc: Scenario) => create(sc.config ?? {}, sc.options ?? {})

/** Canvas 2D renderer for a pose: the same mapping as renderSVG (spec §10), written against a different API. */
function drawCanvas(ctx: CanvasRenderingContext2D, s: State, p: Pose, px: number) {
  const S = staticAttrs(s.cfg), G = S.G, col = s.cfg.color
  // The canvas covers -50…150 in view units, so hops and glints can leave the 100×100 box like SVG overflow.
  const k = px / 200
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, px, px)
  ctx.setTransform(k, 0, 0, k, 50 * k, 50 * k)
  ctx.save()
  ctx.beginPath(); ctx.rect(-300, -400, 700, 500); ctx.clip()
  const r = p.root
  ctx.translate(r.tx, r.ty)
  ctx.translate(G.cx, G.bottom); ctx.rotate((r.rot * Math.PI) / 180); ctx.scale(r.sx, r.sy); ctx.translate(-G.cx, -G.bottom)
  ctx.fillStyle = col.body
  ctx.fill(new Path2D(S.body.d as string))
  const eye = S.eye as Record<string, number>, pu = S.pupil as Record<string, number>
  const arc = new Path2D(S.arc.d as string), aw = Number(S.arc["stroke-width"])
  for (const e of p.eyes) {
    ctx.save()
    ctx.translate(e.x, e.y); ctx.rotate((e.rot * Math.PI) / 180); ctx.scale(e.sx, e.sy)
    ctx.globalAlpha = e.opacity
    ctx.beginPath(); ctx.roundRect(eye.x, eye.y, eye.width, eye.height, eye.rx)
    if (G.ring) { ctx.lineWidth = eye["stroke-width"]; ctx.strokeStyle = col.eye; ctx.stroke() } else { ctx.fillStyle = col.eye; ctx.fill() }
    if (G.pupils) { ctx.translate(e.pupilX, e.pupilY); ctx.beginPath(); ctx.roundRect(pu.x, pu.y, pu.width, pu.height, pu.rx); ctx.fillStyle = col.body; ctx.fill() }
    ctx.restore()
    if (e.arcOpacity > 0) {
      ctx.save()
      ctx.translate(e.x, e.y); ctx.scale(e.arcScale, e.arcScale)
      ctx.globalAlpha = e.arcOpacity; ctx.lineWidth = aw; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = col.eye
      ctx.stroke(arc)
      ctx.restore()
    }
  }
  const gl = S.glint as Record<string, number>
  if (p.glint.opacity > 0) {
    ctx.save(); ctx.globalAlpha = p.glint.opacity
    ctx.translate(gl.cx, gl.cy); ctx.scale(p.glint.scale, p.glint.scale)
    ctx.beginPath(); ctx.arc(0, 0, gl.r, 0, Math.PI * 2); ctx.fillStyle = col.glint; ctx.fill(); ctx.restore()
  }
  for (const d of p.dots) {
    if (!(d.opacity > 0)) continue
    ctx.save(); ctx.globalAlpha = d.opacity; ctx.beginPath(); ctx.arc(d.x, d.y, Number(S.dot.r), 0, Math.PI * 2); ctx.fillStyle = col.accent; ctx.fill(); ctx.restore()
  }
  ctx.restore()
  const z = new Path2D(S.z.d as string)
  for (const zz of p.zs) {
    if (!(zz.opacity > 0)) continue
    ctx.save(); ctx.globalAlpha = zz.opacity; ctx.translate(zz.x, zz.y); ctx.scale(zz.scale, zz.scale)
    ctx.lineWidth = Number(S.z["stroke-width"]); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = col.accent; ctx.stroke(z); ctx.restore()
  }
}

export function mountFrames(root: HTMLElement, isReduced: () => boolean) {
  const svgEl = root.querySelector<HTMLElement>("#fr-svg")!
  const canvas = root.querySelector<HTMLCanvasElement>("#fr-canvas")!
  const film = root.querySelector<HTMLElement>("#film")!
  const msEl = root.querySelector<HTMLElement>("#fr-ms")!
  const ctx = canvas.getContext("2d")!
  const px = canvas.width

  let sc = SCENARIOS[0], events = byTick(sc), s = fresh(sc), end = sc.strip!.at(-1)! + HOLD
  let thumbs: HTMLElement[] = []

  function buildFilm() {
    // Golden frames: run the scenario once and render the strip ticks.
    const t = fresh(sc), want = new Set(sc.strip)
    const out: string[] = []
    while (t.tick <= sc.strip!.at(-1)!) {
      if (want.has(t.tick)) {
        const ms = Math.round(t.tick * H * 1000)
        out.push(`<button type="button" class="frame" data-tick="${t.tick}" aria-label="Frame at ${ms} ms">${renderSVG(t.cfg, pose(t), { id: "film-" + t.tick })}<span>${ms} ms</span></button>`)
      }
      step(t, events.get(t.tick) ?? [])
    }
    film.innerHTML = out.join("")
    thumbs = [...film.querySelectorAll<HTMLElement>(".frame")]
    for (const b of thumbs) b.addEventListener("click", () => seek(Number(b.dataset.tick)))
  }
  let lastSvg = ""
  function draw() {
    const p = pose(s)
    const svg = renderSVG(s.cfg, p, { id: "fr-clip" })
    if (svg !== lastSvg) { svgEl.innerHTML = svg; lastSvg = svg }
    drawCanvas(ctx, s, p, px)
    msEl.textContent = String(Math.round(s.tick * H * 1000))
    let cur = -1
    sc.strip!.forEach((t, i) => { if (s.tick >= t) cur = i })
    thumbs.forEach((b, i) => { b.classList.toggle("on", i === cur); b.classList.toggle("past", i < cur) })
  }
  function seek(tick: number) {
    s = fresh(sc)
    while (s.tick < tick) step(s, events.get(s.tick) ?? [])
    paused = isReduced()
    hold = isReduced() ? 0 : 70
    draw()
    wake()
  }
  function load(i: number) {
    sc = SCENARIOS[i]; events = byTick(sc); end = sc.strip!.at(-1)! + HOLD
    for (const b of root.querySelectorAll<HTMLElement>("[data-sc]")) b.setAttribute("aria-pressed", String(b.dataset.sc === String(i)))
    buildFilm()
    seek(isReduced() ? sc.strip![3] : 0)
  }
  for (const b of root.querySelectorAll<HTMLElement>("[data-sc]")) b.addEventListener("click", () => load(Number(b.dataset.sc)))

  let raf = 0, last = 0, acc = 0, visible = false, paused = false, hold = 0
  function frame(now: number) {
    raf = 0
    if (!visible || paused) { last = 0; return }
    if (!last) last = now
    acc += Math.min(0.25, (now - last) / 1000); last = now
    let n = 0
    while (acc >= H && n < 6) {
      acc -= H; n++
      if (hold > 0) { hold--; continue }
      if (s.tick >= end) { s = fresh(sc); continue }
      step(s, events.get(s.tick) ?? [])
    }
    if (n) draw()
    raf = requestAnimationFrame(frame)
  }
  const wake = () => { if (!raf && visible && !paused) raf = requestAnimationFrame(frame) }
  new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); wake() }).observe(root)
  new MutationObserver(() => { paused = isReduced(); if (!paused) wake() }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
  load(0)
}

/**
 * DOM host for every mascot on the page (spec §A.1): one shared 120 Hz ticker, input mapping,
 * IntersectionObserver pause, reduced motion. Each mascot is the reference core, untouched.
 */
import { create, step, pose, renderSVG, H, type State, type QuirklingEvent } from "../../../core/src"
import type { MascotSpec } from "../lib/mascot"
import { observe, play } from "./sound"

export interface MoodDetail { mood: string; loop: string | null; sleeping: boolean }

export class Mascot {
  s: State
  q: QuirklingEvent[] = []
  visible = false
  private last = ""
  private label = ""
  private replayT = 0
  /** `seed` is the default when the spec sets none: each mascot on the page gets its own (§A.1). */
  constructor(readonly el: HTMLElement, readonly spec: MascotSpec, reduced: boolean, seed = 1) {
    this.s = create(spec.config ?? {}, {
      seed: spec.seed ?? seed, expr: spec.expr, loop: spec.loop ?? null, interactive: !!spec.interactive,
      peek: spec.peek, reducedMotion: reduced, hostSize: el.clientWidth || 100,
    })
    if (spec.interactive) this.bind()
  }
  /** Queue an event for the next step. Pointer moves coalesce: only the latest one since the last step is kept (§A.1). */
  send(e: QuirklingEvent) {
    if (e.type === "pointer") { const i = this.q.findIndex((x) => x.type === "pointer"); if (i >= 0) this.q.splice(i, 1) }
    this.q.push(e)
  }
  react(name: string) { this.send({ type: "react", name }) }
  private bind() {
    const el = this.el, q = (e: QuirklingEvent) => this.send(e)
    el.addEventListener("pointerenter", () => q({ type: "enter" }))
    el.addEventListener("pointerleave", () => q({ type: "leave" }))
    el.addEventListener("pointerdown", (e) => { if (e.button === 0) play("press"); q({ type: "down", button: e.button }) })
    el.addEventListener("pointerup", () => q({ type: "up" }))
    el.addEventListener("pointercancel", () => q({ type: "cancel" }))
    el.addEventListener("contextmenu", (e) => e.preventDefault())
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault()
        if (!e.repeat) play("press")
        q({ type: "key", key: e.key, phase: "down", repeat: e.repeat })
      }
    })
    el.addEventListener("keyup", (e) => { if (e.key === " ") q({ type: "key", key: " ", phase: "up" }) })
  }
  /** Advance n ticks (events go into the first) and draw. */
  advance(n: number) {
    for (let i = 0; i < n; i++) step(this.s, i === 0 ? this.q.splice(0) : [])
    const r = this.spec.replay
    if (r && (this.replayT += n) >= Math.round(r.every / 1000 / H)) { this.replayT = 0; this.react(r.act) }
    const p = pose(this.s)
    const html = renderSVG(this.s.cfg, p, { id: this.el.id + "-clip" })
    if (html !== this.last) { this.el.innerHTML = html; this.last = html }
    observe(this)
    const label = p.mood + (this.s.loop ? " · " + this.s.loop : "") + (this.s.sleeping ? " · zzz" : "")
    if (label !== this.label) {
      this.label = label
      for (const b of document.querySelectorAll<HTMLElement>(`[data-mood-for="${this.el.id}"] b`)) b.textContent = label
      this.el.dispatchEvent(new CustomEvent<MoodDetail>("quirkling:mood", { detail: { mood: p.mood, loop: this.s.loop, sleeping: this.s.sleeping } }))
    }
  }
}

const all: Mascot[] = []
const byId = new Map<string, Mascot>()
let reduced = false
let acc = 0, last = 0, raf = 0

function frame(now: number) {
  raf = 0
  if (!last) last = now
  acc += Math.min(0.25, (now - last) / 1000)
  last = now
  let n = 0
  while (acc >= H && n < 6) { acc -= H; n++ }
  if (n === 6) acc = 0
  let any = false
  for (const m of all) if (m.visible) { any = true; if (n) m.advance(n) }
  if (any) raf = requestAnimationFrame(frame)
  else last = 0
}
const wake = () => { if (!raf) raf = requestAnimationFrame(frame) }

export function mountAll(isReduced: boolean) {
  reduced = isReduced
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const m = byId.get((e.target as HTMLElement).id)
      if (m) m.visible = e.isIntersecting
    }
    wake()
  }, { rootMargin: "80px" })
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) byId.get((e.target as HTMLElement).id)?.send({ type: "setHostSize", size: (e.target as HTMLElement).clientWidth })
  })
  for (const el of document.querySelectorAll<HTMLElement>("[data-q]")) {
    const m = new Mascot(el, JSON.parse(el.dataset.q!), reduced, all.length + 1)
    all.push(m)
    byId.set(el.id, m)
    io.observe(el)
    ro.observe(el)
  }
  addEventListener("pointermove", (e: PointerEvent) => {
    for (const m of all) {
      if (!m.visible) continue
      const r = m.el.getBoundingClientRect()
      m.send({ type: "pointer", x: e.clientX - (r.left + r.width / 2), y: e.clientY - (r.top + r.height / 2) })
    }
  }, { passive: true })
  for (const ev of ["wheel", "keydown", "pointerdown"]) addEventListener(ev, () => { for (const m of all) if (m.visible) m.send({ type: "activity" }) }, { passive: true })
}

export const mascot = (id: string) => byId.get(id)
export function setReduced(v: boolean) {
  reduced = v
  for (const m of all) m.send({ type: "setReduced", value: v })
}
export const isReduced = () => reduced

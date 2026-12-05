import { C, EXPR, ACTS, CHANNELS, isAct, isExpr, type ExprName } from "./data"
import { H, ticks, msOf } from "./clock"
import { seedRng, draw } from "./rng"
import { geometry, type Geometry } from "./geometry"
import { resolve, deepMerge, type Resolved, type QuirklingConfig } from "./resolve"

export type LoopName = "loading" | "thinking"
export interface Channel { x: number; v: number; t: number }
export interface Op { op: string; t?: number; motion?: boolean; [k: string]: unknown }
export interface Timer { due: number; seq: number; group: string; op: Op }

export interface Options {
  /** PRNG seed (u32). Default 1. */ seed?: number
  /** Base expression. Default "neutral". */ expr?: string
  /** Start in a loop. */ loop?: LoopName | null
  /** Accept enter/leave/down/up/cancel events, key clicks and scares. Default false (passive, decorative). */ interactive?: boolean
  /** Duck shallower when scared (for a mascot peeking from an edge). */ peek?: boolean
  /** Reduced motion. Default false. */ reducedMotion?: boolean
  /** Host size in px (the rendered width of the 100-box). Default 100. */ hostSize?: number
}

export type QuirklingEvent =
  | { type: "pointer"; x: number; y: number }
  | { type: "enter" } | { type: "leave" }
  | { type: "down"; button?: number } | { type: "up" } | { type: "cancel" }
  | { type: "key"; key: string; phase: "down" | "up"; repeat?: boolean }
  | { type: "activity" }
  | { type: "react"; name: string }
  | { type: "setExpr"; expr: string }
  | { type: "setLoop"; loop: LoopName | null }
  | { type: "setReduced"; value: boolean }
  | { type: "setHostSize"; size: number }
  | { type: "setConfig"; config: QuirklingConfig }

export interface State {
  tick: number
  rng: number
  sparse: QuirklingConfig
  cfg: Resolved
  G: Geometry
  interactive: boolean
  peek: boolean
  reduced: boolean
  hostSize: number
  ch: Record<string, Channel>
  layers: Record<string, string>
  act: Record<string, number>
  gazeOverride: { x: number; y: number } | null
  air: { vy: number; v0: number } | null
  jy: number
  shake: { amp: number; t0: number; ms: number } | null
  tremble: { t0: number; until: number } | null
  blinkT0: number
  sleeping: boolean
  sleepT0: number
  loop: LoopName | null
  loopT0: number
  hovering: boolean
  pressed: boolean
  squeezed: boolean
  suppressClick: boolean
  clicks: number[]
  glintOn: boolean
  scareCD: number
  lastAct: number
  pointer: { has: boolean; x: number; y: number; vx: number; vy: number; lastTick: number; fx: number; fy: number; prevD: number }
  timers: Timer[]
  seq: number
}

const SET_OF: Record<string, "body" | "eye" | "gaze" | "soft"> = Object.fromEntries(C.springs.channels.map((c) => [c[0], c[1]])) as never
const REST_OF: Record<string, number> = Object.fromEntries(C.springs.channels.map((c) => [c[0], c[2]])) as never
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const I = C.interaction

// ---------------------------------------------------------------- creation

export function create(config: QuirklingConfig = {}, o: Options = {}): State {
  const { resolved, errors } = resolve(config)
  if (errors.length) throw new Error("invalid config: " + errors.join("; "))
  const ch: Record<string, Channel> = {}
  for (const k of CHANNELS) ch[k] = { x: REST_OF[k], v: 0, t: REST_OF[k] }
  const s: State = {
    tick: 0, rng: seedRng(o.seed ?? C.rng.defaultSeed), sparse: JSON.parse(JSON.stringify(config)), cfg: resolved, G: geometry(resolved),
    interactive: o.interactive ?? false, peek: o.peek ?? false, reduced: o.reducedMotion ?? false, hostSize: o.hostSize ?? 100,
    ch, layers: { base: isExpr(o.expr) ? o.expr : "neutral" }, act: {}, gazeOverride: null,
    air: null, jy: 0, shake: null, tremble: null, blinkT0: -1, sleeping: false, sleepT0: 0, loop: null, loopT0: 0,
    hovering: false, pressed: false, squeezed: false, suppressClick: false, clicks: [], glintOn: false, scareCD: 0, lastAct: 0,
    pointer: { has: false, x: 0, y: 0, vx: 0, vy: 0, lastTick: 0, fx: 0, fy: 0, prevD: 1e9 },
    timers: [], seq: 0,
  }
  if (s.cfg.behavior.blink) scheduleBlink(s)
  if (o.loop === "loading" || o.loop === "thinking") startLoop(s, o.loop)
  targets(s)
  for (const k of CHANNELS) { ch[k].x = ch[k].t; ch[k].v = 0 }
  return s
}

// ---------------------------------------------------------------- step

/** Advance one tick (1/120 s). Events are applied first, in order. Mutates and returns `s`. */
export function step(s: State, events: readonly QuirklingEvent[] = []): State {
  for (const e of events) applyEvent(s, e) // 1. input
  fireTimers(s) // 2. timers
  checkIdle(s)
  expire(s)
  const body = targets(s) // 3. targets
  ballistics(s, body) // 4. hop
  integrate(s) // 5 + 6. springs and rest
  s.tick += 1 // 7.
  return s
}

// ---------------------------------------------------------------- timers

function schedule(s: State, delay: number, group: string, op: Op) {
  s.timers.push({ due: s.tick + delay, seq: s.seq++, group, op })
}
function cancel(s: State, group: string) {
  s.timers = s.timers.filter((t) => t.group !== group)
}
function fireTimers(s: State) {
  for (;;) {
    let bi = -1
    for (let i = 0; i < s.timers.length; i++) {
      const t = s.timers[i]
      if (t.due > s.tick) continue
      if (bi < 0 || t.due < s.timers[bi].due || (t.due === s.timers[bi].due && t.seq < s.timers[bi].seq)) bi = i
    }
    if (bi < 0) return
    const [t] = s.timers.splice(bi, 1)
    runOp(s, t.op)
  }
}

/** Earliest tick at which something scheduled happens (a timer or the idle deadline), or Infinity. */
export function nextDue(s: State): number {
  let n = Infinity
  for (const t of s.timers) n = Math.min(n, t.due)
  if (canSleep(s)) n = Math.min(n, s.lastAct + ticks(s.cfg.behavior.idleMs))
  return n
}

/** True when stepping changes nothing but the tick until nextDue(s). Hosts MAY skip ahead to it. */
export function isSettled(s: State): boolean {
  if (s.air || s.shake || s.tremble || s.loop || s.sleeping || s.blinkT0 >= 0) return false
  for (const k of CHANNELS) { const c = s.ch[k]; if (c.v !== 0 || c.x !== c.t) return false }
  return true
}

// ---------------------------------------------------------------- expressions and layers

export function current(s: State): ExprName {
  for (const n of EXPR.priority) {
    if (n === "loop") {
      if (s.loop === "thinking") return C.loops.thinking.expr as ExprName
      if (s.loop === "loading" && s.reduced) return C.loops.loading.reducedExpr as ExprName
      continue
    }
    const e = s.layers[n]
    if (e) return e as ExprName
  }
  return "neutral"
}

function setLayer(s: State, name: string, expr: string | null, ms = 0) {
  cancel(s, "layer:" + name)
  if (expr == null) delete s.layers[name]
  else s.layers[name] = expr
  if (ms && expr != null) schedule(s, ticks(ms), "layer:" + name, { op: "layerClear", name })
}

// ---------------------------------------------------------------- acts and ops

export function runAct(s: State, name: string) {
  if (!isAct(name)) return
  const def = ACTS.acts[name] as { ops: Op[]; reduced?: Op[] }
  const ops = s.reduced && def.reduced ? def.reduced : def.ops
  for (const op of ops) {
    if (op.motion && s.reduced) continue
    if (!op.t) runOp(s, op)
    else schedule(s, ticks(op.t), "seq", op)
  }
}

function react(s: State, name: string) {
  activity(s)
  if (isAct(name)) runAct(s, name)
  else if (isExpr(name)) setLayer(s, "show", name, ACTS.showDefaultMs)
}

function runOp(s: State, op: Op) {
  const ch = s.ch
  switch (op.op) {
    case "hop": return hop(s, op.power as number)
    case "hopLaunch": {
      delete s.act.sx; delete s.act.sy
      if (s.reduced || s.air) return
      const v0 = Math.sqrt(2 * C.hop.gravity * C.hop.apex * (op.power as number))
      s.air = { vy: -v0, v0 }
      ch.sy.v += C.hop.launchImpulse.sy; ch.sx.v += C.hop.launchImpulse.sx
      return
    }
    case "cancelSeq": return cancelSeq(s)
    case "actSet": Object.assign(s.act, op.values as Record<string, number>); return
    case "actClear": {
      const keys = op.keys as string[] | undefined
      if (keys) for (const k of keys) delete s.act[k]
      else s.act = {}
      return
    }
    case "duck": s.act.y = s.peek ? C.scare.duckPeek : C.scare.duck; return
    case "show": if (isExpr(op.expr)) setLayer(s, "show", op.expr, op.ms as number); return
    case "layer": if (isExpr(op.expr)) setLayer(s, op.name as string, op.expr, op.ms as number); return
    case "layerClear": setLayer(s, op.name as string, null); return
    case "gaze": s.gazeOverride = op.clear ? null : { x: op.x as number, y: op.y as number }; return
    case "blink": return blink(s, !!op.double)
    case "blinkDouble": if (!s.reduced && !s.sleeping) s.blinkT0 = s.tick; return
    case "blinkTick": {
      if (!s.squeezed && current(s) !== "happy") blink(s, draw(s) < C.blink.doubleChance)
      scheduleBlink(s)
      return
    }
    case "twinkle": {
      cancel(s, "glint")
      s.glintOn = true
      ch.gs.x = C.twinkle.gs; ch.gs.v = C.twinkle.gsVelocity
      schedule(s, ticks(C.twinkle.holdMs), "glint", { op: "glintOff" })
      return
    }
    case "glintOff": s.glintOn = false; return
    case "shake": if (!s.reduced) s.shake = { amp: op.amp as number, t0: s.tick, ms: op.ms as number }; return
    case "tremble": if (!s.reduced) s.tremble = { t0: s.tick, until: s.tick + ticks(op.ms as number) }; return
    case "scareCooldown": s.scareCD = s.tick + ticks(op.ms as number); return
    case "press": return press(s, !!op.forced)
    case "longPress": return press(s, false)
    case "release": return release(s)
    case "loopToggle": { const l = op.loop as LoopName; if (s.loop === l) stopLoop(s); else startLoop(s, l); return }
    case "sleep": return sleep(s)
    case "hoverHappy": if (s.hovering) setLayer(s, "hover", I.hoverHappyExpr); return
    default: throw new Error("unknown op " + op.op)
  }
}

function hop(s: State, power: number) {
  if (s.reduced || s.air) return
  Object.assign(s.act, C.hop.squat)
  schedule(s, ticks(C.hop.windupMs), "seq", { op: "hopLaunch", power })
}
function cancelSeq(s: State) {
  cancel(s, "seq")
  s.act = {}
  s.gazeOverride = null
}
function blink(s: State, double: boolean) {
  if (s.reduced || s.sleeping) return
  s.blinkT0 = s.tick
  if (double) schedule(s, ticks(C.blink.doubleDelayMs), "blink", { op: "blinkDouble" })
}
function scheduleBlink(s: State) {
  const u = draw(s)
  schedule(s, ticks(C.blink.intervalMs) + Math.floor(u * ticks(C.blink.jitterMs)), "blink", { op: "blinkTick" })
}
function startLoop(s: State, l: LoopName) { s.loop = l; s.loopT0 = s.tick }
function stopLoop(s: State) { s.loop = null; s.gazeOverride = null }
function sleep(s: State) {
  if (s.sleeping) return
  s.sleeping = true
  s.sleepT0 = s.tick
  setLayer(s, "sleep", "sleepy")
}
function wakeUp(s: State) {
  if (!s.sleeping) return
  s.sleeping = false
  setLayer(s, "sleep", null)
  setLayer(s, "wake", I.wakeExpr, I.wakeMs)
  schedule(s, ticks(I.wakeHopMs), "seq", { op: "hop", power: I.wakeHop })
}
function activity(s: State) {
  s.lastAct = s.tick
  if (s.sleeping) wakeUp(s)
}
function press(s: State, forced: boolean) {
  delete s.act.sx; delete s.act.sy
  s.squeezed = true
  setLayer(s, "press", "squeezed")
  if (!forced) s.suppressClick = true
}
function release(s: State) {
  if (!s.squeezed) return
  s.squeezed = false
  setLayer(s, "press", null)
  if (s.reduced) return
  s.ch.sy.v += I.releaseImpulse.sy; s.ch.sx.v += I.releaseImpulse.sx
  schedule(s, ticks(I.releaseHopMs), "seq", { op: "hop", power: I.releaseHop })
}
function cancelPress(s: State) {
  cancel(s, "press")
  if (!s.pressed) return
  s.pressed = false
  if (s.squeezed) release(s)
  else if (!s.air) { delete s.act.sx; delete s.act.sy }
}
function click(s: State) {
  activity(s)
  const win = ticks(I.clickWindowMs)
  s.clicks = s.clicks.filter((t) => s.tick - t < win)
  s.clicks.push(s.tick)
  const n = s.clicks.length
  if (n >= I.annoyAt) {
    cancelSeq(s)
    setLayer(s, "angry", "angry", I.annoyMs)
    const A = I.annoyShake
    runOp(s, { op: "shake", amp: A.amp + Math.min(A.maxExtra, n - I.annoyAt) * A.perClick, ms: A.ms })
    return
  }
  hop(s, n > 1 ? I.clickHop.repeat : I.clickHop.first)
  if (s.hovering) { cancel(s, "hover"); setLayer(s, "hover", I.hoverHappyExpr) }
}

function canSleep(s: State) {
  return s.cfg.behavior.sleepy && !s.sleeping && !s.loop && !s.squeezed && !s.layers.show && !s.timers.some((t) => t.group === "seq")
}
function checkIdle(s: State) {
  if (canSleep(s) && s.tick - s.lastAct >= ticks(s.cfg.behavior.idleMs)) sleep(s)
}
function expire(s: State) {
  if (s.blinkT0 >= 0 && msOf(s.tick - s.blinkT0) >= C.blink.closeMs + C.blink.holdMs + C.blink.openMs) s.blinkT0 = -1
  if (s.shake && msOf(s.tick - s.shake.t0) >= s.shake.ms) s.shake = null
  if (s.tremble && s.tick >= s.tremble.until) s.tremble = null
}

// ---------------------------------------------------------------- events

function applyEvent(s: State, e: QuirklingEvent) {
  switch (e.type) {
    case "pointer": return pointer(s, e.x, e.y)
    case "activity": return activity(s)
    case "react": return react(s, e.name)
    case "setExpr": if (isExpr(e.expr)) s.layers.base = e.expr; return
    case "setLoop":
      if (e.loop == null) stopLoop(s)
      else if ((e.loop === "loading" || e.loop === "thinking") && s.loop !== e.loop) startLoop(s, e.loop)
      return
    case "setReduced": {
      s.reduced = !!e.value
      if (s.reduced) { s.air = null; s.jy = 0; s.shake = null; s.tremble = null; s.blinkT0 = -1 }
      return
    }
    case "setHostSize": s.hostSize = e.size; return
    case "setConfig": {
      const hadBlink = s.cfg.behavior.blink
      const sparse = deepMerge(s.sparse, e.config), r = resolve(sparse)
      if (r.errors.length) return
      s.sparse = sparse
      s.cfg = r.resolved
      s.G = geometry(s.cfg)
      if (hadBlink && !s.cfg.behavior.blink) cancel(s, "blink")
      if (!hadBlink && s.cfg.behavior.blink) scheduleBlink(s)
      return
    }
  }
  if (e.type === "key") {
    activity(s)
    if (!s.interactive || e.repeat) return
    if ((e.key === "Enter" && e.phase === "down") || (e.key === " " && e.phase === "up")) click(s)
    return
  }
  if (!s.interactive) return
  switch (e.type) {
    case "enter":
      s.hovering = true
      activity(s)
      setLayer(s, "hover", I.hoverExpr)
      cancel(s, "hover")
      schedule(s, ticks(I.hoverHappyMs), "hover", { op: "hoverHappy" })
      return
    case "leave":
      s.hovering = false
      cancel(s, "hover")
      setLayer(s, "hover", null)
      cancelPress(s)
      return
    case "down":
      if ((e.button ?? 0) !== 0) return
      activity(s)
      s.pressed = true
      s.suppressClick = false
      if (!s.reduced) Object.assign(s.act, I.pressSquat)
      cancel(s, "press")
      schedule(s, ticks(I.pressMs), "press", { op: "longPress" })
      return
    case "up":
      cancel(s, "press")
      if (!s.pressed) return
      s.pressed = false
      if (s.squeezed) { release(s); return }
      delete s.act.sx; delete s.act.sy
      if (!s.suppressClick) click(s)
      return
    case "cancel": return cancelPress(s)
  }
}

function pointer(s: State, x: number, y: number) {
  activity(s)
  const P = s.pointer, k = C.pointer.ema
  if (P.has) {
    const dt = Math.max(C.pointer.minDtMs, msOf(s.tick - P.lastTick))
    P.vx = P.vx * k + ((x - P.x) / dt) * (1 - k)
    P.vy = P.vy * k + ((y - P.y) / dt) * (1 - k)
  }
  P.x = x; P.y = y; P.lastTick = s.tick; P.has = true
  const W = s.hostSize, d = Math.sqrt(x * x + y * y) || 1
  if (s.cfg.behavior.follow) {
    const kk = Math.min(1, d / Math.max(C.gaze.follow.minPx, W * C.gaze.follow.sizeK)), ease = 1 - (1 - kk) * (1 - kk)
    P.fx = (x / d) * ease
    P.fy = (y / d) * ease
  }
  const S = C.scare
  if (s.interactive && s.cfg.behavior.scare && !s.reduced && s.tick > s.scareCD && !s.squeezed) {
    const near = Math.max(S.near.minPx, W * S.near.sizeK)
    const v = Math.sqrt(P.vx * P.vx + P.vy * P.vy) || 1
    const toward = -(P.vx * x + P.vy * y) / (v * d)
    if (v > S.minSpeed && toward > S.minToward && d < near && P.prevD > W * S.from.sizeK && d < P.prevD - S.closingPx) runAct(s, "scared")
  }
  P.prevD = d
}

// ---------------------------------------------------------------- targets, hop, springs

/** Phase 3. Writes every channel target. Returns the body targets before hop overrides. */
function targets(s: State): Record<string, number> {
  const ch = s.ch, R = s.reduced, G = s.G, now = s.tick
  const E = (EXPR.expressions as Record<string, any>)[current(s)] ?? {}
  for (const side of ["L", "R"]) {
    const e = E[side] ?? {}
    for (const [k, rest] of Object.entries(EXPR.eyeRest)) ch[side + k].t = e[k] ?? rest
  }
  const b: Record<string, number> = R ? { ...EXPR.bodyRest } : { ...EXPR.bodyRest, ...(E.body ?? {}), ...s.act }
  if (s.sleeping && !R) {
    const w = Math.sin((msOf(now - s.sleepT0) / C.breathing.periodMs) * Math.PI * 2)
    b.sy = 1 + C.breathing.sy * w
    b.sx = 1 + C.breathing.sx * w
  }
  for (const k of ["x", "y", "sx", "sy", "r"]) ch[k].t = b[k]
  ch.gs.t = 1
  ch.go.t = s.cfg.extras.glint || s.glintOn ? 1 : 0
  ch.do.t = s.loop ? 1 : 0
  if (s.loop) ch.ds.t = s.loop === "loading" ? 1 : 0
  // gaze
  let lg: { x: number; y: number } | null = null
  const lm = msOf(now - s.loopT0)
  if (s.loop === "loading") {
    const L = C.loops.loading, a = (lm / L.periodMs) * Math.PI * 2
    lg = R ? null : { x: Math.cos(a) * L.ax, y: Math.sin(a) * L.ay }
  } else if (s.loop === "thinking") {
    const T = C.loops.thinking
    lg = { x: T.x + (R ? 0 : Math.sin(lm / T.divMs) * T.ax), y: T.y }
  }
  const eg = E.gaze ? { x: E.gaze.x ?? 0, y: E.gaze.y ?? 0 } : null
  const g = s.gazeOverride ?? lg ?? eg
  const follow = s.cfg.behavior.follow && !R && s.pointer.has
  let tx = 0, ty = 0
  if (g) {
    const mix = follow && !s.gazeOverride && !lg ? C.gaze.exprFollowMix : 0
    tx = g.x + mix * s.pointer.fx
    ty = g.y + mix * s.pointer.fy
  } else if (follow) { tx = s.pointer.fx; ty = s.pointer.fy }
  ch.gx.t = clamp(tx, -1, 1) * G.mgx
  ch.gy.t = clamp(ty, -1, 1) * G.mgy
  return b
}

function ballistics(s: State, b: Record<string, number>) {
  const A = s.air
  if (!A) return
  if (s.reduced) { s.air = null; s.jy = 0; return }
  const ch = s.ch, P = C.hop
  A.vy += P.gravity * H
  s.jy += A.vy * H
  const k = Math.min(1, Math.abs(A.vy) / A.v0)
  ch.sy.t = 1 + P.stretch.sy * k
  ch.sx.t = 1 + P.stretch.sx * k
  if (s.jy >= 0 && A.vy > 0) {
    s.jy = 0
    s.air = null
    ch.sy.t = b.sy; ch.sx.t = b.sx
    ch.sy.v += P.landingImpulse.sy * k
    ch.sx.v += P.landingImpulse.sx * k
  }
}

function integrate(s: State) {
  const eps = C.springs.restEpsilon
  for (const name of CHANNELS) {
    const c = s.ch[name]
    if (s.reduced) { c.x = c.t; c.v = 0; continue }
    const { k, c: damp } = s.cfg.springs[SET_OF[name]]
    c.v += (-k * (c.x - c.t) - damp * c.v) * H
    c.x += c.v * H
    if (Math.abs(c.v) < eps && Math.abs(c.x - c.t) < eps) { c.x = c.t; c.v = 0 }
  }
}

// ---------------------------------------------------------------- helpers for hosts and tests

export function mood(s: State): string { return current(s) }
export function clone(s: State): State { return structuredClone(s) }
export { ticks, msOf }

import { describe, expect, test } from "bun:test"
import { C, create, step, pose, resolve, geometry, favicon, xorshift32, seedRng, ticks, msOf, shapeN, current, runVector, isSettled, nextDue, type State, type QuirklingEvent } from "../src"

const run = (s: State, n: number, at: Record<number, QuirklingEvent[]> = {}) => { for (let i = 0; i < n; i++) step(s, at[s.tick] ?? []); return s }
const noBlink = { behavior: { blink: false } }

describe("rng", () => {
  test("xorshift32 known values", () => {
    expect(xorshift32(1)).toBe(270369)
    expect(xorshift32(270369)).toBe(67634689)
    expect(xorshift32(67634689)).toBe(2647435461)
  })
  test("seed 0 is replaced", () => expect(seedRng(0)).toBe(1831565813))
})

describe("clock", () => {
  test("ticks = ceil(3ms/25)", () => {
    expect([0, 1, 8, 9, 90, 100, 420, 1100, 2200, 4000].map(ticks)).toEqual([0, 1, 1, 2, 11, 12, 51, 132, 264, 480])
    expect(msOf(120)).toBe(1000)
  })
})

describe("springs", () => {
  test("matches the springs-001 sample; the rest snap fires before tick 120", () => {
    const out = runVector({ kind: "springs", input: { set: "body", x: 0, v: 0, t: 1, steps: 120, sample: [1, 2, 12, 24, 60, 120] } }) as { rows: { tick: number; x: number; v: number }[] }
    const want = [[1, 0.026389, 3.166667], [2, 0.074072, 5.721991], [12, 0.873237, 8.022354], [24, 1.125068, -0.817083], [60, 1.001278, 0.073776], [120, 1, 0]]
    out.rows.forEach((r, i) => { expect(r.x).toBeCloseTo(want[i][1], 5); expect(r.v).toBeCloseTo(want[i][2], 5) })
  })
})

describe("geometry", () => {
  test("defaults", () => {
    const G = geometry(resolve().resolved)
    expect([G.w, G.h, G.top, G.ex, G.ey, G.mgx, G.mgy]).toEqual([80, 80, 12, 17.6, 46.4, 7, 6])
    expect(G.ew).toBeCloseTo(13.072, 9)
    expect(G.eh).toBeCloseTo(17.48, 9)
  })
  test("shapeN anchors", () => {
    expect(shapeN(0)).toBeCloseTo(40, 9); expect(shapeN(0.5)).toBeCloseTo(4.6, 9); expect(shapeN(1)).toBeCloseTo(2.3, 9)
  })
  test("default favicon is the a2 pick", () => {
    expect(favicon(resolve().resolved).eyes).toEqual([{ x: 6, y: 10, w: 6, h: 8, rx: 3 }, { x: 20, y: 10, w: 6, h: 8, rx: 3 }])
  })
})

describe("resolve", () => {
  test("clamps and records adjustments", () => {
    const r = resolve({ body: { aspect: 3 }, eyes: { shape: "star" }, nope: 1 } as never)
    expect(r.resolved.body.aspect).toBe(1)
    expect(r.resolved.eyes.shape).toBe("tall")
    expect(r.adjusted.map((a) => a.rule)).toEqual(["range", "enum"])
    expect(r.warnings).toEqual(["unknown key: nope"])
  })
  test("rejects another major version", () => expect(resolve({ spec: "1.0" }).errors.length).toBe(1))
})

describe("acts", () => {
  test("hop: squat, launch at 90 ms, apex just under 22 u, lands near 260 ms after launch", () => {
    const s = create(noBlink)
    step(s, [{ type: "react", name: "hop" }])
    expect(s.act).toEqual({ sy: 0.86, sx: 1.09 })
    run(s, ticks(90) - 1)
    expect(s.air).toBeNull()
    step(s)
    expect(s.air).not.toBeNull()
    const launch = s.tick
    let min = 0
    while (s.air) { step(s); min = Math.min(min, s.jy) }
    // semi-implicit Euler at 120 Hz loses about v0·h/2 ≈ 1.4 u of the analytic 22 u apex (glim at 60 fps lost ≈ 2.8 u)
    expect(min).toBeLessThan(-20.5); expect(min).toBeGreaterThan(-22)
    expect(Math.abs(msOf(s.tick - launch) - 260)).toBeLessThanOrEqual(12)
  })
  test("every act runs and settles back to neutral", () => {
    for (const a of ["hop", "hide", "scared", "curious", "focused", "surprised", "wink", "skeptical", "lookUp", "lookDown", "lookAround", "success", "error", "angry", "squeeze"]) {
      const s = create(noBlink)
      step(s, [{ type: "react", name: a }])
      run(s, 1200)
      expect([a, current(s)]).toEqual([a, "neutral"])
      expect([a, isSettled(s)]).toEqual([a, true])
      expect(s.act).toEqual({})
    }
  })
  test("hide reaches y = 98 then peeks at 44", () => {
    const s = create(noBlink)
    step(s, [{ type: "react", name: "hide" }])
    run(s, ticks(1000))
    expect(s.ch.y.x).toBeCloseTo(98, 1)
    run(s, ticks(400))
    expect(s.ch.y.t).toBe(44)
    expect(current(s)).toBe("curious")
  })
  test("loops toggle", () => {
    const s = create(noBlink)
    step(s, [{ type: "react", name: "loading" }]); expect(s.loop).toBe("loading")
    step(s, [{ type: "react", name: "loading" }]); expect(s.loop).toBeNull()
  })
  test("unknown names are ignored", () => {
    const s = create(noBlink)
    step(s, [{ type: "react", name: "lookRight" }, { type: "setExpr", expr: "nope" }])
    expect(current(s)).toBe("neutral")
    expect(s.timers.length).toBe(0)
  })
})

describe("rulings", () => {
  test("R2: lookAround right after scared does not leave the body ducked", () => {
    const s = create(noBlink)
    run(s, 300, { 0: [{ type: "react", name: "scared" }], 30: [{ type: "react", name: "lookAround" }] })
    expect(s.ch.y.x).toBe(0)
  })
  test("R3: a cancelled wind-up does not leave the squat", () => {
    const s = create(noBlink)
    run(s, 120, { 0: [{ type: "react", name: "hop" }], 4: [{ type: "react", name: "lookAround" }] })
    expect(s.act).toEqual({})
  })
  test("R4: annoyed mid-hop lets the hop land", () => {
    const s = create(noBlink, { hostSize: 200, interactive: true })
    const at: Record<number, QuirklingEvent[]> = { 0: [{ type: "pointer", x: 0, y: 0 }] }
    ;[0, 1, 2].forEach((i) => { at[4 + i * 6] = [{ type: "down" }]; at[5 + i * 6] = [{ type: "up" }] })
    at[40] = [{ type: "down" }]; at[41] = [{ type: "up" }]
    run(s, 41, at)
    expect(s.air).not.toBeNull()
    step(s, at[41])
    expect(current(s)).toBe("angry")
    run(s, 60)
    expect(s.air).toBeNull(); expect(s.jy).toBe(0)
  })
  test("R5: success during thinking returns to thinking", () => {
    const s = create(noBlink)
    run(s, 400, { 0: [{ type: "react", name: "thinking" }], 60: [{ type: "react", name: "success" }] })
    expect(current(s)).toBe("thinking")
    expect(s.loop).toBe("thinking")
  })
  test("R6: hop during hide keeps the hidden y", () => {
    const s = create(noBlink)
    run(s, 60, { 0: [{ type: "react", name: "hide" }], 30: [{ type: "react", name: "hop" }] })
    expect(s.act.y).toBe(98)
  })
  test("R7: no hop while airborne", () => {
    const s = create(noBlink)
    run(s, 30, { 0: [{ type: "react", name: "hop" }] })
    expect(s.air).not.toBeNull()
    const vy = s.air!.vy
    step(s, [{ type: "react", name: "hop" }])
    expect(s.air!.vy).toBeGreaterThan(vy)
    expect(s.timers.filter((t) => t.group === "seq").length).toBe(0)
  })
  test("R8: pointer up without a down on the host does not click", () => {
    const s = create(noBlink, { interactive: true })
    step(s, [{ type: "up" }])
    expect(s.act).toEqual({}); expect(s.timers.length).toBe(0)
  })
  test("R9: key repeat ignored, Space clicks on keyup", () => {
    const s = create(noBlink, { interactive: true })
    step(s, [{ type: "key", key: " ", phase: "down" }]); expect(s.timers.length).toBe(0)
    step(s, [{ type: "key", key: " ", phase: "up" }]); expect(s.act.sy).toBe(0.86)
    const s2 = create(noBlink, { interactive: true })
    step(s2, [{ type: "key", key: "Enter", phase: "down", repeat: true }]); expect(s2.timers.length).toBe(0)
  })
  test("R1: the double blink is skipped once asleep", () => {
    // find a seed whose first blink is a double
    for (let seed = 1; seed < 200; seed++) {
      const s = create({}, { seed })
      const first = s.timers[0].due
      run(s, first + 1)
      const dbl = s.timers.find((t) => t.op.op === "blinkDouble")
      if (!dbl) continue
      step(s, [{ type: "react", name: "sleepy" }])
      run(s, dbl.due - s.tick + 1)
      expect(s.blinkT0).toBe(-1)
      return
    }
    throw new Error("no double blink found")
  })
  test("R19: a long press shows the squeezed body, and release leaves no squat", () => {
    const s = create(noBlink, { hostSize: 200, interactive: true })
    run(s, 140, { 0: [{ type: "enter" }], 12: [{ type: "down" }], 110: [{ type: "up" }] })
    expect(s.act).toEqual({})
    const s2 = create(noBlink, { interactive: true })
    run(s2, 80, { 0: [{ type: "down" }] })
    expect([s2.ch.sx.t, s2.ch.sy.t]).toEqual([1.32, 0.56])
  })
  test("R18: thinking dots hold still under reduced motion", () => {
    const s = create(noBlink, { reducedMotion: true, loop: "thinking" })
    const a = pose(run(s, 10)).dots, b = pose(run(s, 50)).dots
    expect(a.map((d) => d.opacity)).toEqual([1, 1, 1]); expect(b).toEqual(a)
  })
  test("R21: loading spins its dots on a circle; reduced holds them in a row at full opacity", () => {
    const SP = C.dots.spin, SG = C.geometry.dots.spin
    const s = create(noBlink, { loop: "loading" })
    const G = s.G, scx = G.cx + G.w / 2 + SG.dx, scy = G.top + SG.dy
    run(s, 240)
    const a = pose(s).dots
    for (const d of a) expect(Math.hypot(d.x - scx, d.y - scy)).toBeCloseTo(SG.radius, 6)
    a.forEach((d, i) => expect(d.opacity).toBeCloseTo(SP.tail[i], 6))
    // one full period later the dots are back where they were; a quarter later they have moved
    const per = ticks(SP.periodMs)
    expect(SP.periodMs * 120 % 1000).toBe(0)
    const b = pose(run(s, per)).dots
    b.forEach((d, i) => { expect(d.x).toBeCloseTo(a[i].x, 6); expect(d.y).toBeCloseTo(a[i].y, 6) })
    const c = pose(run(s, per / 4)).dots
    expect(Math.hypot(c[0].x - a[0].x, c[0].y - a[0].y)).toBeGreaterThan(SG.radius)
    // the lead dot (0) is ahead clockwise of the trailing dots by lagDeg
    const ang = (d: { x: number; y: number }) => Math.atan2(d.x - scx, -(d.y - scy))
    const lag = (((ang(c[0]) - ang(c[1])) * 180) / Math.PI + 360) % 360
    expect(lag).toBeCloseTo(SP.lagDeg, 6)
    const r = create(noBlink, { reducedMotion: true, loop: "loading" })
    const ra = pose(run(r, 10)).dots, rb = pose(run(r, 77)).dots
    expect(ra.map((d) => d.opacity)).toEqual([1, 1, 1]); expect(rb).toEqual(ra)
    expect(ra[1].x - ra[0].x).toBeCloseTo(C.geometry.dots.step, 6)
  })
  test("R21: thinking keeps the row; stopping loading fades the dots out still spinning", () => {
    const s = create(noBlink, { loop: "thinking" })
    run(s, 240)
    const t = pose(s).dots, G = s.G, DG = C.geometry.dots
    t.forEach((d, i) => { expect(d.x).toBeCloseTo(G.cx + G.w / 2 + DG.dx + i * DG.step, 6); expect(d.y).toBeCloseTo(G.top + DG.dy + i * DG.rise, 6) })
    const l = create(noBlink, { loop: "loading" })
    run(l, 240); step(l, [{ type: "setLoop", loop: null }])
    expect(l.ch.ds.t).toBe(1)
    const SG = C.geometry.dots.spin, scx = G.cx + G.w / 2 + SG.dx, scy = G.top + SG.dy
    const mid = pose(run(l, 20)).dots
    expect(mid[0].opacity).toBeGreaterThan(0); expect(mid[0].opacity).toBeLessThan(1)
    for (const d of mid) expect(Math.hypot(d.x - scx, d.y - scy)).toBeCloseTo(SG.radius, 6)
  })
  test("invalid configs: create throws, setConfig is ignored", () => {
    expect(() => create({ spec: "2.0" })).toThrow()
    const s = create(noBlink)
    step(s, [{ type: "setConfig", config: { spec: "2.0", body: { aspect: 0.5 } } }])
    expect(s.cfg.body.aspect).toBe(0)
  })
  test("idle sleep fires at exactly lastAct + idleMs", () => {
    const s = create({ behavior: { sleepy: true, idleMs: 2000, blink: false } })
    expect(nextDue(s)).toBe(ticks(2000))
    run(s, ticks(2000))
    expect(s.sleeping).toBe(false)
    step(s)
    expect(s.sleeping).toBe(true)
  })
})

describe("reduced motion", () => {
  test("nothing moves: hop and shake are no-ops, springs snap", () => {
    const s = create(noBlink, { reducedMotion: true })
    run(s, 200, { 0: [{ type: "react", name: "hop" }], 10: [{ type: "react", name: "error" }] })
    const p = pose(s)
    expect([p.root.tx, p.root.ty, p.root.rot, p.root.sx, p.root.sy]).toEqual([0, 0, 0, 1, 1])
    expect(current(s)).toBe("worried")
    expect(s.ch.Lr.x).toBe(-24)
  })
  test("loading shows focused", () => {
    const s = create(noBlink, { reducedMotion: true, loop: "loading" })
    expect(current(s)).toBe("focused")
  })
})

describe("determinism", () => {
  test("same seed and events give identical state", () => {
    const go = () => run(create({}, { seed: 9, hostSize: 200, interactive: true }), 2000, { 3: [{ type: "pointer", x: 50, y: -20 }], 40: [{ type: "react", name: "success" }], 400: [{ type: "enter" }] })
    expect(JSON.stringify(go())).toBe(JSON.stringify(go()))
  })
})

describe("invalid input", () => {
  test("setLoop with an unknown loop is ignored", () => {
    const s = create(noBlink, { loop: "thinking" })
    step(s, [{ type: "setLoop", loop: "spinning" as never }])
    expect(s.loop).toBe("thinking")
    const p = create(noBlink)
    step(p, [{ type: "setLoop", loop: "spinning" as never }])
    expect(p.loop).toBeNull()
  })
  test("an invalid seed converts like seed >>> 0", () => {
    expect(seedRng(-1)).toBe(4294967295)
    expect(seedRng(7.9)).toBe(7)
    expect(seedRng(NaN)).toBe(C.rng.zeroSeedReplacement)
  })
  test("passive mascots follow but never get scared", () => {
    const rush = (interactive: boolean) => {
      const s = create(noBlink, { hostSize: 200, interactive })
      const xs = [510, 425, 340, 255, 170, 85, 0]
      run(s, 80, Object.fromEntries(xs.map((x, i) => [i ? 60 + i * 2 : 10, [{ type: "pointer", x, y: -x * 0.47 } as QuirklingEvent]])))
      return current(s)
    }
    expect(rush(true)).toBe("scared")
    expect(rush(false)).toBe("neutral")
  })
})

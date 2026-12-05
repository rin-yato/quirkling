## 6. Dynamics {#dynamics}

### 6.1 step() {#step}

`step(state, events)` advances one tick. Let `now = state.tick` at the start. It MUST do exactly this, in this order:

1. **Input.** Apply each event in `events`, in order (§9).
2. **Timers.** Fire due timers (§2.3).
3. **Idle.** Check idle sleep (§9.7).
4. **Expiry.** If `blinkT0 ≥ 0` and `msOf(now − blinkT0) ≥ 200`: `blinkT0 = −1`. If `shake` and `msOf(now − shake.t0) ≥ shake.ms`: `shake = null`. If `tremble` and `now ≥ tremble.until`: `tremble = null`.
5. **Targets.** Set every channel target (§6.3, §6.4).
6. **Hop.** Advance the hop ballistics (§6.5).
7. **Springs.** For each channel in channel order: integrate it and apply its rest snap (§6.2), or, if `reduced`, set `x = t, v = 0`.
8. `tick = now + 1`.

The pose (§10) is read after a step, at time `state.tick`. Events stamped with tick n are applied by the step that starts at tick n.

Expiry (phase 4) only tidies state up; the pose formulas already give the finished values at those times.

### 6.2 Springs {#springs}

Every channel is a damped spring with unit mass. The stiffness `k` and damping `c` come from the channel's set (`resolved.springs`):

<!-- table:springs -->

Rest snapping uses `restEpsilon = 0.002` for every channel, whatever its unit.

**Integration.** With `h = 1.0/120.0` (the binary64 value), for each channel in channel order (§5.2), semi-implicit Euler, exactly:

```
v = v + (−k·(x − t) − c·v) · h
x = x + v · h
if |v| < 0.002 and |x − t| < 0.002:  x = t ;  v = 0
```

Implementations MUST NOT substitute a platform spring (SwiftUI `spring`, Flutter `SpringSimulation`, Framer Motion) or a closed-form solution. Their transients differ and fail the traces.

**Retargeting** changes only `t`; it never changes `x` or `v`. **Impulses** (hop, landing, release, twinkle) add directly to `v` or set `x` and `v`, as stated where they occur.

**Reduced motion.** While `reduced` is true, phase 7 instead sets `x = t, v = 0` for every channel (§11).

```example id=springs-001 kind=springs features=[springs]
{"set": "body", "x": 0, "v": 0, "t": 1, "steps": 120, "sample": [1, 2, 12, 24, 60, 90, 120]}
---
{
  "rows": [
    {"tick":1,"x":0.026389,"v":3.166667},
    {"tick":2,"x":0.074072,"v":5.721991},
    {"tick":12,"x":0.873237,"v":8.022354},
    {"tick":24,"x":1.125068,"v":-0.817083},
    {"tick":60,"x":1.001278,"v":0.073776},
    {"tick":90,"x":1,"v":0},
    {"tick":120,"x":1,"v":0}
  ]
}
```

### 6.3 Body, eye and accessory targets {#targets}

Phase 5, part 1. Let `E = expressions[current()]` (§7.1, §7.2).

- **Eyes.** For each eye s ∈ {L, R} and each key k of `sx sy r dx dy hap sc`: `ch[s+k].t = E[s][k]` if present, else the eye rest value (§7.1).
- **Body.** Build a map `b`:
  - if `reduced`: `b = {x: 0, y: 0, sx: 1, sy: 1, r: 0}`;
  - else `b` = the body rest values, overlaid with `E.body`, overlaid with `act` (act wins).
  - **Breathing.** If `sleeping` and not `reduced`: with `w = sin(2π · msOf(now − sleepT0) / 3400)`, set `b.sy = 1 + 0.018·w` and `b.sx = 1 − 0.01·w` (replacing the values above).
  - Set `ch.x.t, ch.y.t, ch.sx.t, ch.sy.t, ch.r.t` from `b`.
- **Accessories.** `ch.gs.t = 1`. `ch.go.t = 1` if `cfg.extras.glint` or `glintOn`, else 0. `ch.do.t = 1` if `loop` is not null, else 0. `ch.ds.t = 1` if `loop = "loading"`, 0 if `loop = "thinking"`; with no loop `ch.ds.t` keeps its value.

### 6.4 Gaze {#gaze}

Phase 5, part 2. Let `lm = msOf(now − loopT0)`.

1. **Loop gaze `lg`.**
   - `loop = "loading"`: if `reduced`, `lg = null`; else with `a = 2π · lm / 1500`, `lg = (0.9·cos a, 0.8·sin a)`.
   - `loop = "thinking"`: `lg = (0.75 + (reduced ? 0 : 0.25·sin(lm / 700)), −0.9)`.
   - otherwise `lg = null`.
2. **Expression gaze `eg`** = `(E.gaze.x, E.gaze.y)` if `E` has a gaze (missing components are 0), else null.
3. `g` = the first of `gazeOverride`, `lg`, `eg` that is not null. A gaze of (0, 0) is not null.
4. `follow = cfg.behavior.follow and not reduced and pointer.has`.
5. Target direction `(tx, ty)`:
   - if `g` is not null: `mix = 0.25` if `follow` and `gazeOverride` is null and `lg` is null, else 0; `(tx, ty) = (g.x + mix·pointer.fx, g.y + mix·pointer.fy)`;
   - else if `follow`: `(tx, ty) = (pointer.fx, pointer.fy)`;
   - else `(0, 0)`.
6. `ch.gx.t = clamp(tx, −1, 1) · G.mgx`, `ch.gy.t = clamp(ty, −1, 1) · G.mgy`.

`pointer.fx` and `pointer.fy` are computed when pointer events arrive (§9.4).

### 6.5 Hop {#hop}

<!-- table:constants hop -->

**hop(power)** (an op, §8.3):

1. If `reduced` or `air` is not null: do nothing.
2. Wind-up: `act.sy = 0.86`, `act.sx = 1.09` (other act keys stay).
3. Schedule `hopLaunch(power)` in group `seq` after 90 ms.

**hopLaunch(power):**

1. Remove `sx` and `sy` from `act`.
2. If `reduced` or `air` is not null: stop here.
3. `v0 = sqrt(2 · 2600 · 22 · power)`; `air = {vy: −v0, v0}`; `ch.sy.v += 4`; `ch.sx.v += −3`.

**Ballistics** (step phase 6), with `h = 1/120`. If `air` is null, skip. If `reduced`: `air = null, jy = 0`, stop. Otherwise:

```
air.vy = air.vy + 2600·h
jy     = jy + air.vy·h
s      = min(1, |air.vy| / air.v0)
ch.sy.t = 1 + 0.1·s ;  ch.sx.t = 1 − 0.07·s           (stretch while airborne)
if jy ≥ 0 and air.vy > 0:                             (landing)
    jy = 0 ;  air = null
    ch.sy.t = b.sy ;  ch.sx.t = b.sx                  (b from §6.3)
    ch.sy.v += −5.5·s ;  ch.sx.v += 4·s
```

The nominal apex is `22·power` u. Because of the discrete step it comes out about `v0·h/2` lower (about 20.6 u at power 1).

### 6.6 Blink {#blink}

<!-- table:constants blink -->

**Schedule.** `scheduleBlink`: `u = draw()`; schedule `blinkTick` in group `blink` after `ticks(2200) + floor(u · ticks(4000))` ticks. (This is the only timer whose delay is given in ticks rather than ms.)

**blinkTick:** if not `squeezed` and `current() ≠ "happy"`: `double = draw() < 0.2`, then `blink(double)`. In all cases, `scheduleBlink` afterwards.

**blink(double):** if `reduced` or `sleeping`, do nothing. Else `blinkT0 = now`; if `double`, schedule `blinkDouble` in group `blink` after 260 ms.

**blinkDouble:** if not `reduced` and not `sleeping`: `blinkT0 = now`.

**Blink factor** for `t = msOf(tick − blinkT0)` (1 = open; 1 when `blinkT0 = −1`):

```
t < 0          1
t < 70         1 − 0.94·u²               u = t/70
t < 95         0.06
t < 200        0.06 + 0.94·(1 − (1 − u)²)  u = (t − 95)/105
otherwise      1
```

```example id=blink-001 kind=blink features=[blink]
{"ms": [0, 35, 70, 94, 95, 150, 200]}
---
{"factor":[1,0.765,0.06,0.06,0.06,0.786848,1]}
```

### 6.7 Shake {#shake}

**shake(amp, ms)**: if not `reduced`, `shake = {amp, t0: now, ms}` (replacing any running shake). In the pose, with `el = msOf(tick − t0)` and `p = el/ms`, for `p < 1`:

```
ox = amp · sin(0.0817·el) · (1 − p)^1.4
```

### 6.8 Tremble {#tremble}

**tremble(ms)**: if not `reduced`, `tremble = {t0: now, until: now + ticks(ms)}`. In the pose, while `tick < until`, with `el = msOf(tick − t0)`:

```
ox += 0.9 · sin(0.11·el) ;  oy += 0.5 · sin(0.077·el)
```

### 6.9 Loops {#loops}

A loop runs until it is stopped.

- **startLoop(name):** `loop = name`, `loopT0 = now`. Any running loop is replaced.
- **stopLoop:** `loop = null`, `gazeOverride = null`. `loopT0` keeps its value, and so does `ch.ds.t`, so the dots fade out in phase and in place.

While a loop runs, its gaze comes from §6.4 and its expression from the loop layer (§7.2). The loop dots fade in through the `do` channel. Thinking pulses them in a row; loading spins them on a circle, and the `ds` channel morphs between the two (§10.1).

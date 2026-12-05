## 9. Input and interaction {#input}

### 9.1 Events {#events}

Events are applied in phase 1 of the step whose start tick they carry. Schema: `schema/scenario.v1.json`, served next to this document (§1.1).

| event | fields | needs `interactive` |
|---|---|---|
| `pointer` | `x, y`: pointer position in host px, relative to the centre of the 100 u box (see below) | no (but only an interactive mascot gets scared, §9.5) |
| `enter`, `leave` | pointer entered or left the host | yes |
| `down` | `button` (default 0) | yes |
| `up`, `cancel` | | yes |
| `key` | `key` (`"Enter"` or `" "`), `phase` (`"down"`/`"up"`), `repeat` | for the click only (§9.6) |
| `activity` | | no |
| `react` | `name` | no |
| `setExpr` | `expr`: new base expression (ignored if unknown) | no |
| `setLoop` | `loop`: `"loading"`, `"thinking"` or null | no |
| `setReduced` | `value` | no |
| `setHostSize` | `size` in px | no |
| `setConfig` | `config`: a sparse config merged onto the current one | no |

When `interactive` is false, `enter`, `leave`, `down`, `up` and `cancel` are ignored entirely, and a `key` event still counts as activity but never clicks, and a `pointer` event still drives follow but never scares (§9.5). Events with an unknown `type` are ignored.

The **host** owns the platform: it turns pointer, keyboard and media-query input into these events (appendix A.1). Pointer events are global: a host SHOULD send `pointer` for pointer moves anywhere in its window, not only over the mascot, because follow and scare work at a distance. The origin of `x, y` is the centre of the 100 u box, the box whose rendered width is `hostSize`. If the host reserves the §10.4 margins as padding or otherwise makes its element larger than the box, it still measures from the box's centre, not the element's. A host SHOULD send `activity` for key presses, wheel and pointer-down anywhere.

### 9.2 Activity {#activity}

**activity:** `lastAct = now`; if `sleeping`, wake up (§9.7).

The `pointer`, `enter`, `down`, `key`, `activity` and `react` events and every click (§9.6) count as activity.

### 9.3 Hover and press {#hover-press}

**enter:** `hovering = true`; activity; `setLayer("hover", "curious")`; cancel group `hover`; schedule `hoverHappy` in group `hover` after 1100 ms.

**leave:** `hovering = false`; cancel group `hover`; `setLayer("hover", null)`; cancelPress.

**down:** if `button ≠ 0`, ignore. Activity; `pressed = true`; `suppressClick = false`; if not `reduced`, `act.sy = 0.94, act.sx = 1.03`; cancel group `press`; schedule `longPress` in group `press` after 420 ms.

**up:** cancel group `press`. If not `pressed`, stop (an `up` without a `down` on the host does nothing). `pressed = false`. If `squeezed`: release, stop. Else remove `sx` and `sy` from `act`; if not `suppressClick`, click (§9.6).

**cancel** = cancelPress: cancel group `press`; if not `pressed`, stop; `pressed = false`; if `squeezed`, release; else if `air` is null, remove `sx` and `sy` from `act`.

**press(forced):** remove `sx` and `sy` from `act` (so the squeezed body shows, not the press squat); `squeezed = true`; `setLayer("press", "squeezed")`; if not `forced`, `suppressClick = true` (so the `up` that ends a long press is not a click).

**release:** if not `squeezed`, do nothing. `squeezed = false`; `setLayer("press", null)`; if `reduced`, stop; `ch.sy.v += 7`; `ch.sx.v += −4`; schedule `hop(0.45)` in group `seq` after 50 ms.

### 9.4 Pointer and follow {#pointer}

**pointer(x, y):**

1. Activity.
2. **Velocity.** If `pointer.has`: `dt = max(4, msOf(now − pointer.lastTick))`, then `vx = 0.5·vx + 0.5·(x − pointer.x)/dt` and the same for `vy`.
3. `pointer.x = x`, `pointer.y = y`, `pointer.lastTick = now`, `pointer.has = true`.
4. `W = hostSize`, `d = sqrt(x² + y²)`, or 1 if that is 0.
5. **Follow.** If `cfg.behavior.follow`: `k = min(1, d / max(180, 1.6·W))`, `e = 1 − (1 − k)²`, `fx = (x/d)·e`, `fy = (y/d)·e`. If follow is off, `fx` and `fy` keep their old values (they are unused until follow is on again). Steps 2, 3 and 7 run either way.
6. **Scare check** (§9.5).
7. `pointer.prevD = d`.

Implementations SHOULD compute `d` as `sqrt(x·x + y·y)` rather than a library `hypot`, so thresholds agree bit for bit.

### 9.5 Scare {#scare}

In `pointer`, after follow: if `interactive`, `cfg.behavior.scare`, not `reduced`, `now > scareCD` and not `squeezed`, then with

```
near   = max(80, 0.95·W)
v      = sqrt(vx² + vy²), or 1 if that is 0
toward = −(vx·x + vy·y) / (v·d)
```

run act `scared` when **all** hold: `v > 2.2`, `toward > 0.8`, `d < near`, `prevD > 0.55·W`, `d < prevD − 6`. In words: the pointer moves fast, straight at the mascot, has just crossed into the near zone from outside, and is closing in.

A passive mascot (`interactive` false, the default) is decorative and never gets scared by the pointer; it still follows it. `react("scared")` runs the act on any mascot.

### 9.6 Click {#click}

**click** (from `up` or a key):

1. Activity.
2. Drop entries of `clicks` with `now − t ≥ ticks(1100)`; append `now`; `n` = the number of entries.
3. If `n ≥ 4` (**annoyed**): `cancelSeq` (§8.3); `setLayer("angry", "angry", 1700)`; `shake(4 + min(4, n − 4)·1.2, 460)`. Stop. A hop already in the air keeps going and lands normally.
4. Else: `hop(n > 1 ? 0.8 : 1)`. If `hovering`: cancel group `hover` and `setLayer("hover", "happy")`.

**Keyboard.** Every `key` event is activity. Then, if `interactive` and not `repeat`: `Enter` with phase `down` clicks, and Space (`" "`) with phase `up` clicks, as native buttons do. Other keys and phases do nothing more. The host SHOULD prevent the page from scrolling on Space keydown.

### 9.7 Idle, sleep and wake {#idle}

**Idle sleep** (step phase 3): if `cfg.behavior.sleepy`, not `sleeping`, `loop` is null, not `squeezed`, the `show` layer is empty, no timer of group `seq` is pending, and `now − lastAct ≥ ticks(cfg.behavior.idleMs)`: sleep.

**sleep:** if `sleeping`, do nothing. `sleeping = true`; `sleepT0 = now`; `setLayer("sleep", "sleepy")`.

**Wake up** (from activity): if not `sleeping`, do nothing. `sleeping = false`; `setLayer("sleep", null)`; `setLayer("wake", "surprised", 600)`; schedule `hop(0.3)` in group `seq` after 60 ms.

While asleep the body breathes (§6.3) and two z's drift up (§10.1). Blinks are skipped.

### 9.8 Other events {#other-events}

- **react(name):** activity, then runAct(name) if it is an act, else `setLayer("show", name, 1800)` if it is an expression, else nothing (§8.2).
- **setExpr(expr):** if `expr` is a known expression, `layers.base = expr`.
- **setLoop(loop):** null → stopLoop; `"loading"` or `"thinking"` → startLoop(loop) unless that loop is already running. Any other value is ignored (no state change).
- **setReduced(value):** `reduced = value`. If `value` is true, also set `air = null`, `jy = 0`, `shake = null`, `tremble = null`, `blinkT0 = −1`, whether or not `reduced` was already on. (None of these can start while `reduced` is on, so this is the same as clearing them only on the off → on change.) Turning it off clears nothing.
- **setHostSize(size):** `hostSize = size`.
- **setConfig(config):** `merged = deepMerge(sparse, config)` (objects merge key by key; every other value, including null and arrays, replaces). If `resolve(merged).errors` is not empty, ignore the event. Else `sparse = merged`, `cfg = resolve(merged).resolved`, recompute `G`. If blinking was on and is now off, cancel group `blink`. If it was off and is now on, scheduleBlink (one draw).

## 8. Acts {#acts}

An **act** is a named reaction, started by a `react` event (§9.8) or by the engine itself (scare, §9.5). Acts are data: the data file `acts.json` (§1.1) lists each act as ops at times in ms.

### 8.1 Running an act {#run-act}

**runAct(name)**, for a known act name:

1. Use `reduced` ops if `reduced` is true and the act has them, else `ops`.
2. For each op **in list order**:
   - if the op has `motion: true` and `reduced` is true, skip it;
   - if `t = 0`, run it now;
   - else schedule it in group `seq` after `t` ms.

The `motion` check happens once, when the act starts. A skipped op never runs, even if `reduced` turns off later; a `motion` op already scheduled still runs if `reduced` turns on later, because `setReduced` doesn't cancel group `seq` (§9.8).

All delays count from the act's start tick, not from earlier ops. Ops at the same time run in list order (FIFO by `seq`).

### 8.2 Act table {#act-table}

<!-- table:acts -->

`react(name)` for a name that is not an act but is an expression shows it: `setLayer("show", name, 1800)`. Any other name is ignored.

### 8.3 Ops {#ops}

| op | effect |
|---|---|
| `hop {power}` | §6.5 |
| `hopLaunch {power}` | §6.5 (internal) |
| `cancelSeq` | cancel group `seq`; `act = {}`; `gazeOverride = null` |
| `actSet {values}` | set each key of `values` in `act` |
| `actClear {keys?}` | remove the listed keys from `act`; with no `keys`, empty it |
| `duck` | `act.y = peek ? 62 : 24` |
| `show {expr, ms}` | `setLayer("show", expr, ms)` |
| `layer {name, expr, ms}` | `setLayer(name, expr, ms)` |
| `layerClear {name}` | `setLayer(name, null)` (internal) |
| `gaze {x, y}` / `gaze {clear}` | `gazeOverride = (x, y)` / `gazeOverride = null` |
| `blink {double}` | §6.6 |
| `blinkTick`, `blinkDouble` | §6.6 (internal) |
| `twinkle` | cancel group `glint`; `glintOn = true`; `ch.gs.x = 0.2`; `ch.gs.v = 14`; schedule `glintOff` in group `glint` after 1500 ms |
| `glintOff` | `glintOn = false` (internal) |
| `shake {amp, ms}` | §6.7 |
| `tremble {ms}` | §6.8 |
| `scareCooldown {ms}` | `scareCD = now + ticks(ms)` |
| `press {forced}` / `longPress` | §9.3 (`longPress` = `press` with `forced = false`) |
| `release` | §9.3 |
| `loopToggle {loop}` | if `loop` is already running, stopLoop; else startLoop(loop) (§6.9) |
| `sleep` | §9.7 |
| `hoverHappy` | if `hovering`: `setLayer("hover", "happy")` (internal) |

"Internal" ops are only scheduled by the engine; they don't appear in `acts.json`. `now` is the tick of the step that runs the op.

### 8.4 Notes on specific acts {#act-notes}

- **hide** sinks the body out of view (`y = 98` puts it below the clip at 100), peeks back at `y = 44` looking curious, looks left and right, then hops back up. The reduced-motion version only shows `worried`.
- **scared** shrinks the body (from the expression), ducks it (`duck`) and trembles. With `peek` the duck is shallower, for a mascot that peeks from an edge. It also starts the scare cooldown (§9.5), so a pointer rush right after a scripted scare doesn't scare it again.
- **skeptical** shows the skeptical face (one eye narrowed, the other raised: a raised eyebrow, for a face with no brows) and side-eyes hard left, gives one deadpan blink at 1500 ms, then lets the gaze go at 2400 ms as the face clears. Under reduced motion it plays the same ops; only the blink is skipped (§6.6).
- **loading** and **thinking** toggle: reacting with the running loop's name stops it.
- **squeeze** is a scripted long press: squeezed for 900 ms, then released with a boing and a small hop.
- **sleepy** falls asleep; any activity wakes it (§9.7). Note that `react` itself is activity, so `react("sleepy")` while asleep wakes first and then sleeps again; the wake-up's hop (60 ms later, group `seq`) still fires, and its pending timer holds off idle sleep until then.

```example id=trace-hop-001 kind=trace features=[acts,hop]
{"scenario": {"id": "hop-example", "ticks": 60, "options": {"seed": 1}, "config": {"behavior": {"blink": false}}, "events": [{"tick": 0, "type": "react", "name": "hop"}]}, "at": [1, 11, 12, 20, 36, 44, 60], "fields": ["sy", "sx", "root.ty"]}
---
{
  "rows": [
    {"t":1,"mood":"neutral","sy":0.996306,"sx":1.002375,"root.ty":0},
    {"t":11,"mood":"neutral","sy":0.887106,"sx":1.072575,"root.ty":0},
    {"t":12,"mood":"neutral","sy":0.911689,"sx":1.053654,"root.ty":-2.638034},
    {"t":20,"mood":"neutral","sy":1.069712,"sx":0.942856,"root.ty":-17.242302},
    {"t":36,"mood":"neutral","sy":1.034225,"sx":0.977431,"root.ty":-11.784172},
    {"t":44,"mood":"neutral","sy":0.951789,"sx":1.037118,"root.ty":0},
    {"t":60,"mood":"neutral","sy":0.976005,"sx":1.01716,"root.ty":0}
  ]
}
```

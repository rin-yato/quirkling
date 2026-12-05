## 99. Changes from the glim.js study {#changes}

This spec describes a cleaned-up version of the original study engine (glim.js, an earlier prototype of the same mascot), not a bug-compatible copy. Each ruling below is deliberate. "glim" means the study's behaviour. Rulings marked **(visible)** change what a viewer sees; the others only remove nondeterminism or edge-case bugs.

### 99.1 Determinism {#changes-determinism}

| id | glim | this spec |
|---|---|---|
| D1 | Variable frame `dt` (1–50 ms) with spring substeps; the hop integrated once per frame | Fixed 1/120 s step for everything (§6.1). **(visible)** The hop apex is about 20.6 u instead of about 19 u at 60 fps, closer to the designed 22 u. |
| D2 | `setTimeout` for timers, `requestAnimationFrame` for frames: two clocks | One integer tick clock and one timer queue with cancel groups (§2.3) |
| D3 | `Math.random` for blinks | xorshift32 with a fixed draw order (§2.4) |
| D4 | Tremble, breathing and z drift phased from page uptime | Phased from their own start tick (§6.3, §6.8, §10.1). **(visible)** They start at phase 0. |
| D5 | Idle sleep polled every 500 ms (up to 500 ms late) | Exact deadline `lastAct + idleMs` (§9.7) |
| D6 | The blink delay drawn in ms | Drawn in ticks: `264 + floor(u·480)` (§6.6); the same 2.2–6.2 s range |
| D7 | Off-screen mascots froze physics while timers kept running | No visibility concept: a host that stops stepping freezes everything, timers included (appendix A.1) |
| D8 | Global pointer in page px, cached host rects | Host-local px relative to the host centre, with an explicit host size (§9.1) |
| D9 | Mood callback fired on every expression update | Mood is `current()`; hosts compare after each step (§7.2) |
| D10 | The z drawn as text in a web font | A stroked path (§4.3) |
| D11 | `prefers-reduced-motion` read globally | A per-instance flag and event (§11) |

### 99.2 Behaviour {#changes-behaviour}

| id | glim | this spec |
|---|---|---|
| R1 | The second blink of a double blink was a raw `setTimeout`. It wasn't cancellable and blinked even after falling asleep or switching to reduced motion | It is a `blink`-group timer and re-checks `reduced` and `sleeping` (§6.6) |
| R2 | `cancelSeq` cleared act timers but not the body pose: `lookAround` or `hide` within 1.3 s of `scared` left the body **ducked forever** | `cancelSeq` also clears `act` and the gaze override (§8.3). **(visible)** |
| R3 | Cancelling during a hop's 90 ms wind-up (and the release/wake hops) left the squat squash on | Same fix as R2 |
| R4 | The fourth rapid click killed the hop mid-air without resetting its height: the body **hung in the air** until the next hop | Annoyed lets an airborne hop land normally and cancels pending hop launches (§9.6). **(visible)** |
| R5 | Loops and transient shows shared one layer: `success` during `thinking` lost the thinking face for good; starting `loading` cleared any show; `stopLoop` cleared a show it didn't own | A separate, derived `loop` layer below `show` (§7.2). Loops don't touch `show`. **(visible)** |
| R6 | `setAct` replaced the whole body pose: a hop during `hide` popped the body up from its hiding place, and pointer-up cleared every act key | `act` is a map of keys; ops set or clear only their keys (§8.3). **(visible)** |
| R7 | A hop while airborne reset the vertical speed: rapid clicks stacked jumps far above the box | A hop requested while airborne is ignored (§6.5). **(visible)** |
| R8 | A pointer-up on the host without a pointer-down there (dragging onto it) clicked | Ignored; only an `up` after a `down` on the host clicks (§9.3) |
| R9 | Space clicked on keydown; held keys auto-repeated into the annoyed path | Enter on keydown, Space on keyup, repeats ignored (§9.6) |
| R10 | `cancelPress` on pointer-leave cleared the act even with no press in progress (cutting a hop's wind-up) | Only acts when a press is in progress (§9.3) |
| R11 | Unknown expression names (e.g. `lookRight`) were reported as the mood but drawn as neutral | Ignored: no state change (§7.2) |
| R12 | Turning on reduced motion didn't stop a running tremble | It clears the tremble too (§9.8) |
| R13 | Hop requests, shakes and loops all wrote body targets on events; breathing and the hop overwrote them per frame | Body targets are recomputed each step from expression, act, breathing and hop, in a fixed order (§6.3, §6.5) |
| R14 | Favicon roundness 0.45, mascot 0.5 | One default, 0.5, for both (§3.1, §14.1) |
| R15 | The favicon was hand-picked from a list of candidates | Derived from the config; the default reproduces the pick a2 exactly (§14.1) |
| R16 | The page copy said the body leans 0.35° per unit of gaze | The code's 0.14° per unit is normative (§10.1) |
| R17 | Pointer distance used `Math.hypot` | `sqrt(x² + y²)` (§9.4) |
| R18 | Under reduced motion the thinking dots kept pulsing | They hold at full opacity (§10.1, §11) |
| R19 | The pointer-down squat (`sy 0.94`) overrode the squeezed body during a long press and outlived the release | A long press clears the squat, so the body flattens to 0.56 as designed (§9.3). **(visible)** |
| R20 | `setParams` accepted anything | `create` refuses configs with errors; `setConfig` ignores them (§3.3, §9.8) |
| R21 | The loading loop showed no dots; only thinking pulsed its three dots in a row | Loading shows the dots too and spins them as a spinner: three dots on a circle, 900 ms a turn, leading dot brightest (tail 1, 0.6, 0.3). A `ds` channel morphs row ↔ spinner, and the pose carries each dot's position (§5.2, §6.3, §10.1). Under reduced motion they sit in the row at full opacity. **(visible)** |
| R22 | `interactive` defaulted to true (so did the first 0.1 draft) | It defaults to false: a mascot is passive and decorative unless the host opts in (§3.2, §12) |
| R23 | Any mascot could be scared by a pointer rush, including a small decorative logo | Only interactive mascots get scared; a passive one ignores the rush and keeps following (§9.5). **(visible)** |

### 99.3 Kept on purpose {#changes-kept}

- The scare cooldown is set by the scared act itself, so `react("scared")` bypasses the cooldown check but restarts it.
- Under reduced motion, expressions drop their body pose (the squeezed flat body, the scared shrink); only the eyes change.
- The rest threshold 0.002 applies to every channel regardless of unit.
- Hovering keeps priority over sleeping: a sleeping mascot under the pointer shows the hover expression.

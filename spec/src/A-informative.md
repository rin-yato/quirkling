## A. Informative notes {#informative}

### A.1 Host loop {#host-loop}

A host drives the engine from its frame callback:

```
acc += min(0.25 s, frame_dt)
n = 0
while acc ≥ 1/120 and n < 6:
    step(state, n == 0 ? queued_events : [])
    acc −= 1/120 ;  n += 1
if n == 6: acc = 0            (drop the excess after a long frame)
draw(pose(state))
```

- **One ticker** for all mascots on a page; pause it when every mascot is off-screen or settled.
- **Settled.** When every channel is at rest and there is no hop, shake, tremble, loop, sleep or blink, stepping changes nothing but the clock until the next timer or the idle deadline. A host MAY stop its frame loop and fast-forward `tick` to that point (the reference core exposes `isSettled` and `nextDue`), or simply keep stepping. Fast-forwarding must still fire timers at their due ticks, in order.
- **Off-screen.** A host MAY stop stepping while the mascot is hidden. The state then freezes as a whole, timers included.
- **Input mapping.** Global pointer moves → `pointer` (relative to the centre of the 100 u box, §9.1). Pointer enter/leave/down/up/cancel on the host → the matching events. Key events on the focused host → `key`. Key presses, wheel and pointer-down anywhere → `activity`. The platform's reduced-motion setting → `setReduced`. Size changes → `setHostSize`.
- **Coalesce pointer moves.** Deliver at most one `pointer` event per step: keep only the latest move since the last step and drop the earlier ones. Browsers can fire several moves per frame; applied on the same tick, each is measured against the 4 ms minimum `dt` (§9.4), so the pointer looks faster than it is and scares (§9.5) become too easy.
- **Seeds.** Give each mascot on a page its own seed unless the user sets one (for example its mount order, starting at 1). With the default seed 1 everywhere, mascots created together blink in lockstep.

### A.2 Performance {#performance}

The step is a few hundred floating-point operations. For the web: write SVG attributes directly (no virtual DOM re-render per frame), share one `requestAnimationFrame` loop, and use an IntersectionObserver to pause off-screen mascots.

### A.3 Other renderers {#renderers}

- **Canvas 2D:** `translate(tx, ty)`, `translate(50, 92)`, `rotate(rot·π/180)`, `scale(sx, sy)`, `translate(−50, −92)` for the body; clip to `y < 100` before drawing it. Draw the stadiums with `roundRect`.
- **SwiftUI / Flutter:** draw in a 100 × 100 coordinate space scaled to the view. Use the pose numbers directly. Don't wrap them in implicit animations: the engine already animates.

### A.4 Spring sets in platform terms {#spring-mapping}

For reference only (implementations MUST still integrate §6.2 exactly): a set with `k, c` has response `2π/√k` seconds and damping ratio `c/(2√k)`, the parameters SwiftUI's `spring(response:dampingFraction:)` takes.

### A.5 Porting checklist {#porting}

1. Load the data files (`data/<name>.json` next to `spec.md`, or `spec/data/` in the repo); don't retype constants. If you can't load them at run time, generate code from them rather than copying numbers from the tables by hand.
2. Implement `ticks`, xorshift32, `shapeN` and geometry. Pass L0 (resolve, geometry, favicon vectors).
3. Implement channels, springs, expressions and layers. Pass L1.
4. Implement the timer queue, ops and acts, hop, blink, shake, tremble and loops. Pass L2.
5. Implement the input events. Pass L3.
6. Implement reduced motion and the §12 checklist. Pass L4.
7. Write a renderer from §10.3 and compare it with the golden strips.

### A.6 Placement {#placement}

How the reference site and the agent prompt place mascots in an app. None of this changes the engine; it is host and design guidance.

- **One logo, one guest.** The header logo is the only mascot that is always there. A screen gets at most one more, the guest, and only while it is waiting, empty, done or broken. When content arrives, the host removes the guest.
- **Never in the reading.** No mascot inside content people read. A shared page may end with a 16 px "made with" badge.
- **One-shot reactions.** A reaction plays once and settles. Only loading loops repeat, and a host starts one (`setLoop`, §9.1) only after the wait has lasted 400 ms, so quick loads show nothing.
- **Mood lives in the eyes.** Never recolour the body per state. Toasts keep their own colour coding.
- **It reacts to the user** (copying, saving, finishing a task); it doesn't perform on its own.
- **Sizes**, as the rendered width of the 100 u box (`hostSize`): 16 px for toasts and footers, 20 for a back button, 24 for the header logo, 40 for states inside a panel, 56 for whole-page states, 72 for the 404 peek.
- **Below 24 px it only blinks and changes expression.** Create such a mascot with `interactive: false` (§3.2) and the config `behavior: {follow: false, scare: false, sleepy: false}`, give it no loop, and change its mood only with `setExpr` or a `react` on an expression name (§8.2), not on an act. Acts hop, shake and move the gaze, which reads as noise at that size.
- **Favicon.** The square fills the tile, with the eyes on whole pixels (§14). No mouth, ears, floor or shadow.
- Pause off-screen mascots (§A.1), honour reduced motion (§11), and make interactive mascots buttons (§12).

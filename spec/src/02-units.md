## 2. Units, clock and randomness {#units}

### 2.1 Units {#unit-table}

| quantity | unit | notes |
|---|---|---|
| length (geometry, pose) | **u** | one hundredth of the mascot's box: the box is 100 × 100 u, origin top-left, y down |
| angle | degrees | positive = clockwise on screen (SVG convention) |
| time (engine) | **tick** | 1 tick = 1/120 s |
| time (data files) | ms | converted to ticks with `ticks()` (§2.2) |
| pointer position | host px | relative to the centre of the 100 u box, y down (§9.1) |
| pointer velocity | px/ms | |

All arithmetic uses IEEE 754 binary64 (double precision). Implementations MUST NOT use single-precision floats for state.

### 2.2 Clock {#clock}

The engine has one clock: the integer tick counter `tick`, starting at 0 when the state is created. There is no wall clock in the engine. A host maps real time to ticks (appendix A.1).

Two conversions are used everywhere:

```
ticks(ms) = ⌈3·ms / 25⌉        for integer ms ≥ 0; in integers: (3·ms + 24) div 25
msOf(n)   = n·25 / 3           elapsed ms for n ticks, a double, computed as (n·25)/3
```

`ticks(ms)` is the number of ticks until the first tick whose time is ≥ ms. Every ms value in the data files is an integer.

```example id=ticks-001 kind=ticks features=[clock]
{"ms": [0, 8, 9, 90, 420, 1100, 2200, 4000]}
---
{"ticks":[0,1,2,11,51,132,264,480]}
```

### 2.3 Timers {#timers}

All delayed work goes through **one timer queue** in the state. A timer is `{due, seq, group, op}`:

- `due` is a tick: `state.tick + ticks(delay_ms)` at the moment it is scheduled.
- `seq` is a counter in the state, incremented on every schedule. It breaks ties.
- `group` is a **cancel group** (table below). Cancelling a group removes every pending timer in it.
- `op` is the operation to run (§8.3).

| group | holds | cancelled by |
|---|---|---|
| `seq` | act timelines (§8), hop launches, the release hop, the wake hop | `cancelSeq` (§8.3), the annoyed path of a click (§9.6) |
| `layer:<name>` | the expiry of layer `<name>` (§7.2) | setting layer `<name>` again |
| `blink` | the blink schedule and the second blink of a double blink | `setConfig` turning blinking off |
| `hover` | the hover → happy switch | `leave`, a click while hovering, `enter` (restarts it) |
| `press` | the long-press detector | `up`, `cancel`, `leave`, `down` (restarts it) |
| `glint` | the end of a twinkle | a new twinkle |

**Firing (step phase 2).** Repeat: among timers with `due ≤ tick`, take the one with the smallest `(due, seq)`, remove it from the queue, run its op. Stop when no timer is due. A timer scheduled while firing with a delay of 0 ticks fires in the same pass. Implementations MUST fire timers in exactly this order.

### 2.4 Randomness {#rng}

The only source of randomness is **xorshift32** with shifts (13, 17, 5) on an unsigned 32-bit state:

```
x = x XOR (x << 13)   (mod 2^32)
x = x XOR (x >> 17)   (logical shift)
x = x XOR (x << 5)    (mod 2^32)
draw = x / 2^32       (a double in [0, 1))
```

The state is seeded from the instance option `seed`, an integer in 0…2^32 − 1 (default 1; other values are invalid). Hosts SHOULD pass only valid seeds. An engine given any other value MUST convert it as JavaScript `seed >>> 0` does (ToUint32): a fraction is truncated toward zero, then the value wraps modulo 2^32, and NaN or ±Infinity becomes 0. Seed 0 is not a valid xorshift state and MUST be replaced by 1831565813.

Draws happen **only** at these points, in this order of occurrence:

1. At `create()`, if blinking is on: one draw for the first blink delay (§6.6).
2. Each time a blink timer fires and its guard passes: one draw for "double blink?", then one draw for the next delay. If the guard fails: only the delay draw.
3. When `setConfig` turns blinking on: one draw for the next delay.

An implementation MUST NOT draw at any other time.

```example id=rng-001 kind=rng features=[rng]
{"seed": 1, "draws": 4}
---
{"u32":[270369,67634689,2647435461,307599695],"u":[0.000063,0.015747,0.616404,0.071619]}
```

*Rationale (informative):* xorshift32 needs only 32-bit shifts and xor, so it runs unchanged in languages without 64-bit integers or `imul`.

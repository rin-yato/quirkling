## 5. State model {#state}

### 5.1 State {#state-fields}

A state holds exactly the following. Implementations MAY store it differently but MUST behave as if it held these values.

| field | type | initial | meaning |
|---|---|---|---|
| `tick` | integer | 0 | the clock (§2.2) |
| `rng` | u32 | from `seed` | PRNG state (§2.4) |
| `sparse` | sparse config | the `config` argument | the config as given, merged by `setConfig` (§9.8) |
| `cfg` | ResolvedConfig | `resolve(config)` | §3 |
| `G` | geometry | `geometry(cfg)` | §4 |
| `interactive`, `peek`, `reduced`, `hostSize` | | options | §3.2 |
| `ch` | 25 channels | at rest (§5.3) | springs `{x, v, t}` (§5.2) |
| `layers` | map name → expression | `{base: expr}` | §7.2 |
| `act` | map key → number | empty | body pose overrides set by acts, keys `x y sx sy r` (§6.3) |
| `gazeOverride` | (x, y) or null | null | set by acts (§6.4) |
| `air` | `{vy, v0}` or null | null | hop ballistics (§6.5) |
| `jy` | number | 0 | hop height offset, u, negative = up |
| `shake` | `{amp, t0, ms}` or null | null | §6.7 |
| `tremble` | `{t0, until}` or null | null | §6.8 |
| `blinkT0` | tick or −1 | −1 | start of the current blink (§6.6) |
| `sleeping`, `sleepT0` | bool, tick | false, 0 | §9.7 |
| `loop`, `loopT0` | name or null, tick | null, 0 | §6.9 |
| `hovering`, `pressed`, `squeezed`, `suppressClick` | bool | false | §9 |
| `clicks` | list of ticks | empty | §9.6 |
| `glintOn` | bool | false | a twinkle is showing the glint (§8.3) |
| `scareCD` | tick | 0 | scare cooldown end (§9.5) |
| `lastAct` | tick | 0 | last activity (§9.7) |
| `pointer` | `{has, x, y, vx, vy, lastTick, fx, fy, prevD}` | `has = false`, `prevD = 10^9`, rest 0 | §9.1 |
| `timers`, `seq` | queue, integer | empty, 0 | §2.3 |

### 5.2 Channels {#channels}

A channel is a damped spring `{x, v, t}`: position, velocity, target. There are 25, always processed in this order:

<!-- table:channels -->

`gs` is the glint scale and `go` the glint opacity; `do` is the loop-dots opacity and `ds` blends them from the thinking row (0) to the loading spinner (1). The eye channels are per eye: scale x/y (`sx sy`), tilt `r`, offset `dx dy`, happy squint `hap` and overall scale `sc`.

### 5.3 create() {#create}

`create(config, options)` fails (throws, or the platform's equivalent) if `resolve(config).errors` is not empty. Otherwise:

1. Build the state as in §5.1, every channel `{x: rest, v: 0, t: rest}`. If `options.expr` is a known expression it is the base layer, else `"neutral"`.
2. If `cfg.behavior.blink`: schedule the first blink (§6.6), which draws once.
3. If `options.loop` is `"loading"` or `"thinking"`: start that loop (§6.9) at tick 0.
4. Compute all targets exactly as step phase 5 does (§6.3, §6.4), with `now = 0`.
5. Snap: every channel `x = t, v = 0`.

So a mascot created with `expr: "lookDown"` starts already looking down, with no motion.

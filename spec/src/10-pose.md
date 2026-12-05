## 10. Pose and rendering {#pose}

### 10.1 pose() {#pose-formulas}

`pose(state)` is pure. It reads the state at time `tick` (after the last step). Let `c` be the channels, `G` the geometry, `msOf` as in §2.2.

**Offsets.** `ox = oy = 0`; add the shake (§6.7) and the tremble (§6.8).

**Clamped gaze.** `gx = clamp(c.gx.x, −(G.mgx + 0.5), G.mgx + 0.5)`, `gy` likewise with `mgy`.

**Root (body group).**

```
tx  = c.x.x + ox
ty  = c.y.x + jy + oy
rot = c.r.x + 0.14·gx + 0.7·ox          (the body leans 0.14° per u of gaze)
sx  = c.sx.x
sy  = max(0.05, c.sy.x)
```

**Eyes.** Blink factor `bf` from §6.6 (1 when no blink). For eye s with `m = −1` (L) or `+1` (R):

```
sc   = c[s.sc].x ;  hap = clamp(c[s.hap].x, 0, 1)
x    = G.cx + m·G.ex + gx + c[s.dx].x
y    = G.ey + gy + c[s.dy].x
rot  = −m · c[s.r].x
sx   = c[s.sx].x · sc
sy   = max(0.02, c[s.sy].x · bf · (1 − 0.85·hap)) · sc
opacity    = clamp(1 − 2.2·hap, 0, 1)
pupilX     = G.pupils ? (gx / (G.mgx or 1)) · G.ew · 0.2 : 0
pupilY     = G.pupils ? (gy / (G.mgy or 1)) · G.eh · 0.2 : 0
arcScale   = sc
arcOpacity = clamp((hap − 0.4) / 0.6, 0, 1)
```

(`G.mgx or 1` means 1 when `mgx = 0`.) As `hap` goes to 1 the eye squints and fades out while the happy arc fades in.

**Glint.** `opacity = clamp(c.go.x, 0, 1)`, `scale = max(0, c.gs.x)`.

**Dots.** Each dot is `{opacity, x, y}`, in body coordinates. Let `o = clamp(c.do.x, 0, 1)`, `lm = msOf(tick − loopT0)`, `frac(v) = v − floor(v)`, and for i = 0, 1, 2 the row centre `(rx_i, ry_i) = (G.cx + G.w/2 − 8 + 7.5·i, G.top − 9 − 2·i)` (§4.3).

If `reduced`: `dot_i = {o, rx_i, ry_i}` (no pulse, no spin). Otherwise, with `s = clamp(c.ds.x, 0, 1)` and `tail = (1, 0.6, 0.3)`:

```
pulse_i = 0.3 + 0.7·max(0, sin(π · frac(lm/1300 − 0.2·i)))     (thinking)
a_i     = 2π·lm/900 − i·60°                                    (loading: clockwise from 12 o'clock)
sx_i    = G.cx + G.w/2 − 2 + 8·sin(a_i)
sy_i    = G.top − 12 − 8·cos(a_i)
opacity = o · (pulse_i + s·(tail_i − pulse_i))
x       = rx_i + s·(sx_i − rx_i)
y       = ry_i + s·(sy_i − ry_i)
```

Dot 0 leads the spin and is the brightest; one turn takes 900 ms (108 ticks). With `s = 0` this is the thinking row; with `s = 1` it is the loading spinner.

**Zs.** Anchor `(zx, zy) = (G.cx + G.w/2 − 6, G.top − 2)`. For i = 0, 1:

- not `sleeping`: `{opacity: 0, x: zx, y: zy, scale: 1}`;
- `sleeping` and `reduced`: z0 `{0.8, zx, zy, 1}`, z1 `{0, zx, zy, 1}`;
- `sleeping`: with `ph = frac(msOf(tick − sleepT0)/2400 + 0.5·i)`: `{opacity: 0.85·sin(π·ph), x: zx + 8·ph, y: zy − 16·ph, scale: 0.7 + 0.5·ph}`.

**Mood** = `current()` (§7.2).

### 10.2 Pose order {#pose-order}

Traces (§15.2) list the pose as 44 numbers in this order:

<!-- table:pose -->

### 10.3 SVG reference mapping {#svg}

The reference renderer (`core/src/render-svg.ts`) draws one `<svg viewBox="0 0 100 100" overflow="visible">`. Paint order and transforms:

```
<defs><clipPath id=K><rect x=-300 y=-400 width=700 height=500/></clipPath></defs>
<g clip-path=url(#K)>                         — clips only below y = 100
  <g transform="translate(tx ty) rotate(rot 50 92) translate(50 92) scale(sx sy) translate(-50 -92)">
    body polygon (§4.1)                                   fill: body
    for L, R:
      <g transform="translate(x y) rotate(rot) scale(sx sy)" opacity=opacity>
        eye stadium (§4.2)                                 fill: eye  (ring: stroke eye, no fill)
        pupil circle, translate(pupilX pupilY)             fill: body (only with pupils)
      </g>
      <g transform="translate(x y) scale(arcScale)" opacity=arcOpacity>
        happy arc (§4.3)                                   stroke: eye
      </g>
    glint circle, scaled by glint.scale about its centre, opacity glint.opacity     fill: glint
    3 dots, circle r = 2.6 at (dot_i.x, dot_i.y), opacity dot_i.opacity   fill: accent
  </g>
</g>
for each z: <g transform="translate(x y) scale(scale)" opacity=opacity> z polyline </g>   stroke: accent
```

The body group rotates and scales about the bottom centre (50, 92). The zs sit outside the clip and outside the body group. Rendered numbers MAY be rounded (the reference rounds to 0.01); rounding MUST NOT feed back into the state.

Other renderers (Canvas, SwiftUI, Flutter) MUST apply the same transforms in the same order. Appendix A.3 has notes.

### 10.4 Extent and reserved space {#extent}

The drawing is not confined to the 100 u box. The loop dots, the glint and the sleep z's sit above the body's top-right corner, and expressions lean the body by a few degrees. Nothing is ever drawn below y = 100 (the clip in §10.3).

**Resting margins.** Without a hop, shake, tremble or press, everything the mascot draws stays inside the box grown by these margins, in u (over every expression, loop and sleep, with the gaze at its extremes):

| side | margin | default config | what reaches it |
|---|---|---|---|
| top | `max(0, 28.3 − G.top)` | 16.3 | the sleep z's at the end of their drift; the loading dots reach 10.6 |
| right | `max(0, G.w/2 − 33)` | 7 | the thinking dots on a leaning body, the z's |
| left | `max(0, (G.w − 85)/2)` | 0 | a wide, square, leaning body |
| bottom | 0 | 0 | (clipped) |

A host MUST NOT clip the drawing to the 100 u box: draw with overflow visible, or enlarge the viewport by the margins. A host SHOULD keep the resting margins free of other content (padding, a gap, or surrounding space), so a decoration doesn't run into text or get cut off by a container. In host px a margin is `margin · hostSize / 100`: a 24 px logo with the default config needs about 4 px above it and 2 px to its right.

**Motion.** A hop lifts the body group, dots and glint included, by up to about 21 u (power 1, §6.5). Shakes move it sideways by up to 8.8 u (annoyed, §9.6), and a press squashes it to 1.32 times its width (§9.3). At the default config motion reaches about 28 u above the box, 15 u past its right side and 5 u past its left. Motion MAY overflow the margins; a host that must contain it too reserves these larger margins.

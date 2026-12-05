## 4. Geometry {#geometry}

Geometry is a pure function of the ResolvedConfig. Constants come from `constants.json#geometry`.

<!-- table:constants geometry -->

### 4.1 Body {#body}

```
w   = 80 · (1 + 0.17 · aspect)
h   = 80 · (1 − 0.17 · aspect)
cx  = 50                      bottom = 92          top = bottom − h
body centre = (cx, bottom − h/2)
```

The body stands on y = 92. Everything inside the body group is clipped below y = 100 (§10.3), so a body moved down by more than 8 u sinks out of sight.

**Superellipse exponent.** `roundness` (0…1) maps to an exponent n, log-linearly between three anchors:

```
shapeN(s) = exp( ln 40  + (ln 4.6 − ln 40)  · s/0.5 )          if s < 0.5
          = exp( ln 4.6 + (ln 2.3 − ln 4.6) · (s − 0.5)/0.5 )  otherwise
```

```example id=shapen-001 kind=shapeN features=[geometry]
{"s": [0, 0.25, 0.5, 0.75, 1]}
---
{"n":[40,13.56466,4.6,3.252691,2.3]}
```

**Outline.** The body is a closed polygon, never a curve:

- If `roundness ≤ 0.01` and `wobble = 0`: the 4 corners of the w × h rectangle, starting top-left, clockwise.
- Otherwise 144 points. With `e = 2/shapeN(roundness)`, for i = 0…143, `θ = 2π·i/144`:

```
x = sgn(cos θ) · |cos θ|^e · w/2
y = sgn(sin θ) · |sin θ|^e · h/2
if wobble > 0:
  k = 1 + wobble · 0.032 · ( sin(3θ + 1.1) + 0.55·sin(5θ + 0.3) + 0.35·sin(9θ + 2.2) )
  x = x·k ;  y = y·k
point_i = (cx + x, (bottom − h/2) + y)
```

Point 0 is the middle of the right edge. Points go clockwise on screen. `sgn(0) = 0` and `0^e = 0`.

### 4.2 Eyes {#eyes}

```
d = eyes.size · w
(ew, eh) = (kw·d, kh·d)  with (kw, kh) from the eye shape:
    tall (0.86, 1.15)   dot (1, 1)   vpill (0.72, 1.5)   hpill (1.55, 0.62)   ring (1.12, 1.12)
stroke = max(2, 0.27·d)  for ring, else 0
if eyes.pupils: ew = eh = 1.35·d, stroke = 0   (pupils override the shape; the eye is a filled circle)
ex = eyes.spacing · w / 2            half the distance between the eye centres
ey = top + eyes.height · h
eye centres at rest: (cx − ex, ey) and (cx + ex, ey)
```

An eye is a **stadium**: a rect `ew × eh` centred on the eye centre, corner radius `min(ew, eh)/2`. A ring eye (shape `ring` without pupils) is drawn as a stroke: the rect is inset by `stroke/2` on each side, radius `(min(ew, eh) − stroke)/2`, no fill. A pupil is a circle of diameter `0.48·ew`, filled with the body colour (§10.3).

**Gaze margins**, the furthest the eyes travel when looking around:

```
mgx = clamp( w/2 − ex − ew/2 − 0.07·w,                          0, 7 )
mgy = clamp( min(ey − top − eh/2, bottom − ey − eh/2) − 0.08·h,  0, 6 )
```

```example id=geometry-001 kind=geometry features=[geometry]
{"config": {}, "omitBody": true}
---
{
  "cx": 50,
  "bottom": 92,
  "w": 80,
  "h": 80,
  "top": 12,
  "d": 15.2,
  "ew": 13.072,
  "eh": 17.48,
  "stroke": 0,
  "ex": 17.6,
  "ey": 46.4,
  "mgx": 7,
  "mgy": 6,
  "ring": false,
  "pupils": false,
  "eyes": [
    {"x":25.864,"y":37.66,"w":13.072,"h":17.48,"rx":6.536},
    {"x":61.064,"y":37.66,"w":13.072,"h":17.48,"rx":6.536}
  ]
}
```

### 4.3 Accessories {#accessories}

| part | geometry |
|---|---|
| happy arc | quadratic curve `M −aw/2, 0.2·aw  Q 0, −0.42·aw  aw/2, 0.2·aw` with `aw = 1.15 · max(ew, 0.9·eh)`, stroke width `max(2.4, 0.42·min(ew, eh))`, round caps and joins, no fill, in eye-local coordinates |
| glint | circle, r = 4.4, centre `(cx + w/2 + 2, top − 2)` |
| loop dots | 3 circles, r = 2.6. Row (thinking, rest): centres `(cx + w/2 − 8 + 7.5·i, top − 9 − 2·i)`, i = 0, 1, 2. Spinner (loading): on the circle of radius 8 about `(cx + w/2 − 2, top − 12)`. The pose places them (§10.1). |
| z | the polyline `(0.4, −7.6) → (6.8, −7.6) → (0.4, 0) → (6.8, 0)`, stroke 1.9, round caps and joins, origin at its baseline-left; anchored at `(cx + w/2 − 6, top − 2)` |

The z is a path, not text, so it doesn't depend on fonts.

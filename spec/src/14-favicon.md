## 14. Favicon, app icon and terminal face {#favicon}

### 14.1 Favicon {#favicon-derivation}

The favicon is derived from the ResolvedConfig on a 32-unit grid (each unit is half a pixel at 16 px, so even units are whole pixels):

1. Scale `s = 32 / max(G.w, G.h)`. The body is `G.w·s × G.h·s`, centred in the grid, with the config's roundness and **no wobble**.
2. Eye size: `w = max(4, 2·⌈(G.ew·s)/2 − 10⁻⁹⌉)`, `h` likewise from `G.eh`: rounded **up** to even units. The 10⁻⁹ keeps a value that is even up to float noise from rounding up by 2.
3. Left eye centre: `cxL = 16 − G.ex·s`, `cy = 16 + (G.ey − (G.bottom − G.h/2))·s`.
4. Left eye: `x = 2·round((cxL − w/2)/2)`, `y = 2·round((cy − h/2)/2)`, with `round(v) = floor(v + 0.5)`. Right eye: `x' = 32 − x − w`, same y. Corner radius `min(w, h)/2`.
Evaluate in binary64 exactly as written, left to right: `s = 32/max(G.w, G.h)` first.

5. Ring eyes stay rings with stroke `ring = max(2, 2·round(G.stroke·s/2))` (JavaScript `Math.round`); pupils and the glint are dropped. `ring` is 0 for other shapes.
6. **Drawing.** On a 32 × 32 viewBox with a transparent background:
   - the body: the §4.1 outline of the body rect from step 1 (centre x 16, the config's roundness, wobble 0), filled with `color.body`;
   - each eye, filled: a rounded rect `(x, y, w, h)` with corner radius `rx`, filled with `color.eye`;
   - each eye, ring: an unfilled rounded rect inset by half the stroke, `(x + ring/2, y + ring/2, w − ring, h − ring)` with corner radius `(min(w, h) − ring)/2`, stroked with `color.eye` at width `ring`, so the stroke's outer edge is the eye rect.

   Colours are the literal ResolvedConfig values, not the §13 CSS variables (a favicon can't read page styles). `color.glint` and `color.accent` are not used.

The default config MUST give exactly the eyes `(6, 10, 6, 8)` and `(20, 10, 6, 8)`:

```example id=favicon-001 kind=favicon features=[favicon]
{"config": {}}
---
{
  "grid": 32,
  "body": {"x":0,"y":0,"w":32,"h":32,"roundness":0.5},
  "eyes": [{"x":6,"y":10,"w":6,"h":8,"rx":3},{"x":20,"y":10,"w":6,"h":8,"rx":3}],
  "ring": 0
}
```

### 14.2 App icon (informative) {#app-icon}

The "peek" app icon, on a 180 grid with full bleed: a tile in the body colour; the mascot body in the eye colour, `108 × 150` centred at `(90, 153)` (so it rises from the bottom edge to y = 78); two eyes in the body colour at `(68, 92)` and `(108, 92)`, `18 × 24`, radius 9; a glint circle at `(144, 52)`, r = 9. Roundness follows the config.

### 14.3 Terminal face {#terminal}

A two-character face for terminals, drawn on the body colour (24-bit background escape `ESC[48;2;R;G;Bm`), with the fallback `[••]` when colour is unavailable:

<!-- table:terminal -->

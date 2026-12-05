## 11. Reduced motion {#reduced}

`reduced` is a per-instance flag: the `reducedMotion` option and the `setReduced` event. A host SHOULD drive it from the platform setting (`prefers-reduced-motion`, UIAccessibility, etc.).

While `reduced` is true:

- Springs snap: every channel `x = t, v = 0` each step (§6.2), so expressions switch instantly.
- Body targets are neutral (§6.3): expressions change the eyes only.
- No hop (§6.5), no shake (§6.7), no tremble (§6.8), no blink (§6.6), no follow (§6.4), no scare (§9.5), no breathing (§6.3), no release boing (§9.3).
- The loading loop doesn't move the eyes; the loop layer shows `focused` instead (§7.2). Thinking holds its gaze at (0.75, −0.9). In both loops the dots sit still in the row at full opacity: no pulse, no spin (§10.1).
- `hide` runs its reduced ops: `worried` for 1500 ms (§8.2).
- Sleep shows one still z (§10.1).
- Acts still run their timelines: layers, gaze overrides and the glint behave as usual, without motion.

Turning `reduced` on mid-motion clears the hop, shake, tremble and blink at once (§9.8).

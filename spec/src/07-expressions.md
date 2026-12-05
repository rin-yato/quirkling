## 7. Expressions and layers {#expressions}

### 7.1 Expression table {#expression-table}

Each expression gives per-eye targets (left `L`, right `R`), body targets and a gaze direction in −1…1 of the eye travel. Missing keys take the rest values. An eye's `r` is mirrored in the pose (§10.1): a positive `r` lowers the inner corner of either eye.

<!-- table:rest -->

<!-- table:expressions -->

### 7.2 Layers {#layers}

The expression shown is chosen from **layers**. Each layer holds one expression name or nothing. `current()` returns the first non-empty layer, in this priority order:

<!-- table:priority -->

- `press`: held long press (§9.3). `scare`: scared (§8). `angry`: annoyed (§8, §9.6). `show`: transient expressions from acts. `wake`: waking up (§9.7). `hover`: pointer over the mascot. `sleep`: sleeping. `base`: the instance's base expression.
- `loop` is **derived**, not stored: it is `"thinking"` while `loop = "thinking"`, `"focused"` while `loop = "loading"` and `reduced`, and empty otherwise.
- If every layer is empty, `current()` is `"neutral"`.

**setLayer(name, expr, ms = 0):**

1. Cancel timer group `layer:<name>`.
2. If `expr` is null, empty the layer; else set it.
3. If `ms > 0` and `expr` is not null: schedule `layerClear(name)` in group `layer:<name>` after `ms`.

Only expression names from §7.1 are valid. An op or event naming an unknown expression MUST be ignored (no state change). In detail:

- `setExpr` with an unknown name changes nothing.
- `react` with a name that is neither an act nor an expression still counts as activity (§9.8), and does nothing else.
- A `show` or `layer` op with an unknown name changes nothing, not even the layer's pending clear timer: check the name before calling setLayer. (The ops in `acts.json` only name valid expressions.)
- The `expr` instance option falls back to `"neutral"` (§3.2, §5.3).

The **mood** reported to hosts is `current()`. A host that needs change notifications compares the mood after each step.

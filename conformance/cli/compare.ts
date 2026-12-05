/** Tolerance comparison for traces and vectors. */
export type Result = { ok: true } | { ok: false; detail: string }

export function compareValue(want: unknown, got: unknown, tol: number, path = "$"): Result {
  if (typeof want === "number") {
    if (typeof got !== "number" || !Number.isFinite(got) || Math.abs(got - want) > tol) return { ok: false, detail: `${path}: expected ${want}, got ${JSON.stringify(got)}` }
    return { ok: true }
  }
  if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length !== want.length) return { ok: false, detail: `${path}: expected array of ${want.length}, got ${Array.isArray(got) ? got.length : typeof got}` }
    for (let i = 0; i < want.length; i++) { const r = compareValue(want[i], got[i], tol, `${path}[${i}]`); if (!r.ok) return r }
    return { ok: true }
  }
  if (want && typeof want === "object") {
    if (!got || typeof got !== "object" || Array.isArray(got)) return { ok: false, detail: `${path}: expected object` }
    for (const k of Object.keys(want)) { const r = compareValue((want as any)[k], (got as any)[k], tol, `${path}.${k}`); if (!r.ok) return r }
    for (const k of Object.keys(got)) if (!(k in (want as object))) return { ok: false, detail: `${path}.${k}: unexpected key` }
    return { ok: true }
  }
  return want === got ? { ok: true } : { ok: false, detail: `${path}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}` }
}

export function compareTrace(golden: string, output: string, tol: number): Result {
  const W = golden.trim().split("\n").map((l) => JSON.parse(l)), G = output.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))
  const [wh, gh] = [W[0], G[0]]
  if (!gh || gh.type !== "header") return { ok: false, detail: "first line must be the header" }
  for (const k of ["channels", "pose"]) if (JSON.stringify(wh[k]) !== JSON.stringify(gh[k])) return { ok: false, detail: `header.${k} differs` }
  if (W.length !== G.length) return { ok: false, detail: `expected ${W.length - 1} samples, got ${G.length - 1}` }
  for (let i = 1; i < W.length; i++) {
    const w = W[i], g = G[i]
    if (w.t !== g.t) return { ok: false, detail: `sample ${i}: expected t=${w.t}, got ${g.t}` }
    if (w.mood !== g.mood) return { ok: false, detail: `t=${w.t}: mood expected ${w.mood}, got ${g.mood}` }
    for (const [arr, names] of [["c", wh.channels], ["p", wh.pose]] as const) {
      for (let j = 0; j < w[arr].length; j++) {
        const a = w[arr][j], b = g[arr]?.[j]
        if (typeof b !== "number" || Math.abs(a - b) > tol) return { ok: false, detail: `t=${w.t} (${(w.t * 25 / 3).toFixed(1)} ms): ${names[j]} expected ${a}, got ${b}` }
      }
    }
  }
  return { ok: true }
}

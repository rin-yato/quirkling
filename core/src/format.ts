/** Pretty JSON with short leaf arrays/objects kept on one line. Used for every generated or authored JSON file. */
export function formatJSON(v: unknown, indent = 2, width = 100): string {
  const one = (x: unknown) => JSON.stringify(x)
  const go = (x: unknown, pad: string): string => {
    const s = one(x)
    if (x === null || typeof x !== "object" || pad.length + s.length <= width) return s
    const inner = pad + " ".repeat(indent)
    if (Array.isArray(x)) {
      if (x.every((e) => e === null || typeof e !== "object")) {
        // wrap primitives to the width
        const lines: string[] = []; let cur = ""
        for (const e of x.map(one)) { if (cur && inner.length + cur.length + e.length + 2 > width) { lines.push(cur); cur = "" } cur += (cur ? ", " : "") + e }
        if (cur) lines.push(cur)
        return "[\n" + lines.map((l) => inner + l).join(",\n") + "\n" + pad + "]"
      }
      return "[\n" + x.map((e) => inner + go(e, inner)).join(",\n") + "\n" + pad + "]"
    }
    return "{\n" + Object.entries(x as Record<string, unknown>).map(([k, e]) => inner + one(k) + ": " + go(e, inner)).join(",\n") + "\n" + pad + "}"
  }
  return go(v, "") + "\n"
}

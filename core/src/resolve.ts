import { CONFIG, C } from "./data"
import { SPEC_VERSION } from "./name"

export type EyeShape = "tall" | "dot" | "vpill" | "hpill" | "ring"
export interface Resolved {
  spec: string
  name: string
  body: { roundness: number; aspect: number; wobble: number }
  eyes: { shape: EyeShape; size: number; spacing: number; height: number; pupils: boolean }
  color: { body: string; eye: string; glint: string; accent: string }
  extras: { glint: boolean }
  behavior: { follow: boolean; blink: boolean; scare: boolean; sleepy: boolean; idleMs: number }
  springs: Record<"body" | "eye" | "gaze" | "soft", { k: number; c: number }>
}
export interface Adjustment { path: string; from: unknown; to: unknown; rule: string }
export interface ResolveResult { resolved: Resolved; adjusted: Adjustment[]; warnings: string[]; errors: string[] }
export type QuirklingConfig = Record<string, unknown>

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))
const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/

/** Deep merge: objects merge, everything else replaces. Returns a new object. */
export function deepMerge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = clone(a)
  for (const [k, v] of Object.entries(b)) out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k] as Record<string, unknown>, v) : clone(v)
  return out
}

/**
 * defaults → user overrides → type checks → range clamps. Never throws.
 * Unknown keys are dropped with a warning; wrong types fall back to the default and are listed in `adjusted`.
 */
export function resolve(sparse: QuirklingConfig = {}): ResolveResult {
  const D = CONFIG.defaults as unknown as Record<string, unknown>
  const adjusted: Adjustment[] = [], warnings: string[] = [], errors: string[] = []
  const out = clone(D) as Record<string, Record<string, unknown> | string>
  if (!isObj(sparse)) { errors.push("config must be an object"); sparse = {} }
  const specV = (sparse as Record<string, unknown>).spec
  if (specV !== undefined) {
    const major = String(specV).split(".")[0], ours = SPEC_VERSION.split(".")[0]
    if (typeof specV !== "string" || !/^\d+\.\d+$/.test(specV)) errors.push("spec must be a 'major.minor' string")
    else if (major !== ours) errors.push(`spec ${specV} has a different major version than ${SPEC_VERSION}`)
  }
  for (const [k, v] of Object.entries(sparse)) {
    if (k === "$schema" || k === "spec") continue
    if (!(k in D)) { warnings.push(`unknown key: ${k}`); continue }
    const dv = D[k]
    if (isObj(dv)) {
      if (!isObj(v)) { adjusted.push({ path: k, from: v, to: dv, rule: "type" }); continue }
      for (const [k2, v2] of Object.entries(v)) {
        const path = k + "." + k2
        if (!(k2 in dv)) { warnings.push(`unknown key: ${path}`); continue }
        const d2 = dv[k2]
        if (typeof v2 !== typeof d2) { adjusted.push({ path, from: v2, to: d2, rule: "type" }); continue }
        if (typeof v2 === "number" && !Number.isFinite(v2)) { adjusted.push({ path, from: v2, to: d2, rule: "type" }); continue }
        ;(out[k] as Record<string, unknown>)[k2] = v2
      }
    } else if (typeof v !== typeof dv) adjusted.push({ path: k, from: v, to: dv, rule: "type" })
    else out[k] = v as string
  }
  const get = (p: string) => { const [a, b] = p.split("."); return (out[a] as Record<string, unknown>)[b] }
  const set = (p: string, v: unknown) => { const [a, b] = p.split("."); (out[a] as Record<string, unknown>)[b] = v }
  for (const p of CONFIG.integers) {
    const v = get(p) as number
    if (!Number.isInteger(v)) { const to = Math.round(v); adjusted.push({ path: p, from: v, to, rule: "integer" }); set(p, to) }
  }
  for (const [p, [lo, hi]] of Object.entries(CONFIG.ranges)) {
    const v = get(p) as number
    const to = Math.min(hi, Math.max(lo, v))
    if (to !== v) { adjusted.push({ path: p, from: v, to, rule: "range" }); set(p, to) }
  }
  for (const [p, allowed] of Object.entries(CONFIG.enums)) {
    const v = get(p)
    if (!allowed.includes(v as string)) { const to = (CONFIG.defaults as any)[p.split(".")[0]][p.split(".")[1]]; adjusted.push({ path: p, from: v, to, rule: "enum" }); set(p, to) }
  }
  for (const role of Object.keys((out.color as Record<string, unknown>))) {
    const v = get("color." + role) as string
    if (!HEX.test(v)) { const to = (CONFIG.defaults.color as Record<string, string>)[role]; adjusted.push({ path: "color." + role, from: v, to, rule: "color" }); set("color." + role, to) }
  }
  const resolved = { ...(out as unknown as Omit<Resolved, "springs" | "spec">), spec: SPEC_VERSION, springs: clone(C.springs.sets) } as Resolved
  return { resolved, adjusted, warnings, errors }
}

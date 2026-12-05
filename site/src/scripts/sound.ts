/**
 * Playful sound effects for the homepage. Site-only: not part of the spec, the engine or the prompt.
 * Everything is synthesized with the Web Audio API (oscillators, noise, filters, a generated reverb); no files.
 *
 * Sounds are direct: each control's handler calls `play(name)` with a fixed name, so the same click
 * always makes the same sound. `observe` only covers what no single click maps to: anger from rapid
 * clicks, a scare from rushing the pointer, a squeeze from press-and-hold, and waking up.
 * At unlock every sound is rendered once into a buffer, so clicks play instantly and identically; a
 * near-silent keep-alive stops USB and Bluetooth outputs from sleeping (and eating the next short sound).
 * Debug: `localStorage.quirklingSoundDebug = "1"` logs every played or dropped sound and the keep-alive with console.debug.
 */
import type { State } from "../../../core/src"

const KEY = "quirkling-sound"
/** Level of everything except the boom. */
const LEVEL = 0.5
/** The boom's own output level: it bypasses the main compressor and is the loudest thing on the page. */
const BOOM_LEVEL = 0.9
/** The same sound restarting faster than this is a double fire, not a click. */
const REPEAT_MS = 30
const MAX_VOICES = 24
/** How far ahead each sound is scheduled, so its attack is never clipped. */
const LEAD = 0.01
/** A sound queued while audio unlocks is dropped if the unlock takes longer than this. */
const PENDING_MS = 1500
/** Keep-alive level: about -80 dBFS, a couple of 16-bit steps, far below hearing but not digital silence. */
const KEEP_LEVEL = 1e-4
/** Stop the keep-alive and suspend audio after this long with no interaction. */
const IDLE_MS = 60_000

interface Graph { c: BaseAudioContext; master: AudioNode; boom: AudioNode; noise: AudioBuffer }
interface Voice { name: string; bus: GainNode; t: number; end: number }

let ctx: AudioContext | null = null
let graph: Graph | null = null
let muted = readMuted()
let voices: Voice[] = []
const lastStart = new Map<string, number>()
let pending: { name: string; t: number }[] = []
/** Pre-rendered sounds, by name (palette variants included). */
const buffers = new Map<string, AudioBuffer>()
let bufOut: AudioNode | null = null
let prerendered = false
let keep: AudioBufferSourceNode | null = null
let lastActivity = 0

function readMuted() { try { return localStorage.getItem(KEY) === "off" } catch { return false } }
const debugOn = () => { try { return localStorage.getItem("quirklingSoundDebug") === "1" } catch { return false } }
const log = (...a: unknown[]) => { if (debugOn()) console.debug("[sound]", ...a) }
const now = () => performance.now()

export const isMuted = () => muted
export function setMuted(v: boolean) {
  muted = v
  try { localStorage.setItem(KEY, v ? "off" : "on") } catch {}
  if (v) { pending = []; for (const x of voices) fade(x); keepAliveStop("muted", true) }
  else unlock()
}

// ---------------------------------------------------------------- the graph

function makeGraph(c: BaseAudioContext): Graph {
  // Main path: a soft clip instead of a compressor, so levels are exactly what each sound asks for
  // (Chrome's compressor adds makeup gain that changes with the material) and overlaps never hard-clip.
  const lim = c.createWaveShaper()
  lim.curve = softClip(1, 0)
  const master = c.createGain()
  master.gain.value = LEVEL
  master.connect(lim).connect(c.destination)
  // Boom path: its own reverb and a soft brick-wall that lets the hit punch through.
  const boom = c.createGain()
  const out = c.createGain()
  out.gain.value = BOOM_LEVEL
  const verb = c.createConvolver()
  verb.buffer = cached("ir", c, () => impulse(c, 2.4, 2.8))
  const wetLp = c.createBiquadFilter()
  wetLp.type = "lowpass"; wetLp.frequency.value = 2200
  const wet = c.createGain()
  wet.gain.value = 0.45
  boom.connect(out)
  boom.connect(verb).connect(wetLp).connect(wet).connect(out)
  const clip = c.createWaveShaper()
  clip.curve = softClip(1.2, 0)
  out.connect(clip).connect(c.destination)
  const noise = cached("noise", c, () => {
    const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0)
    let seed = 12345
    for (let i = 0; i < d.length; i++) { seed = (seed * 1103515245 + 12345) >>> 0; d[i] = (seed / 2 ** 31) - 1 }
    return b
  })
  return { c, master, boom, noise }
}

/** Noise and the room impulse are deterministic; AudioBuffers work in any context, so build each once per rate. */
const bufCache = new Map<string, AudioBuffer>()
function cached(key: string, c: BaseAudioContext, make: () => AudioBuffer) {
  const k = key + c.sampleRate
  let b = bufCache.get(k)
  if (!b) { b = make(); bufCache.set(k, b) }
  return b
}

/** A stereo room: decaying noise, a little denser at the start. */
function impulse(c: BaseAudioContext, secs: number, decay: number) {
  const n = Math.floor(c.sampleRate * secs), b = c.createBuffer(2, n, c.sampleRate)
  let seed = 777
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch)
    for (let i = 0; i < n; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0
      const t = i / c.sampleRate
      d[i] = ((seed / 2 ** 31) - 1) * Math.exp(-t * decay) * Math.min(1, t / 0.008)
    }
  }
  return b
}

/** tanh soft clip; `bias` adds even harmonics. */
function softClip(drive: number, bias: number) {
  const n = 2048, curve = new Float32Array(n), off = Math.tanh(drive * bias), norm = Math.tanh(drive * (1 + Math.abs(bias))) || 1
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = (Math.tanh(drive * (x + bias)) - off) / norm }
  return curve
}

// ---------------------------------------------------------------- synth helpers (write into the current voice)

let G: Graph, bus: AudioNode, T0 = 0, PITCH = 1

interface ToneOpts {
  type?: OscillatorType
  gain?: number
  attack?: number
  hold?: number
  delay?: number
  glideTo?: number
  glideAt?: number
  detune?: number
  pan?: number
  vibrato?: { rate: number; depth: number }
  tremolo?: { rate: number; depth: number }
  filter?: { type?: BiquadFilterType; freq: number; q?: number; to?: number; at?: number }
  to?: AudioNode
}

function env(g: GainNode, t0: number, peak: number, attack: number, hold: number, end: number) {
  g.gain.setValueAtTime(0, t0)
  g.gain.linearRampToValueAtTime(peak, t0 + attack)
  if (hold) g.gain.setValueAtTime(peak, t0 + attack + hold)
  g.gain.exponentialRampToValueAtTime(0.0001, end)
  g.gain.linearRampToValueAtTime(0, end + 0.02)
}

function outFor(o: { pan?: number; to?: AudioNode }) {
  const dest = o.to ?? bus
  if (o.pan == null || !G.c.createStereoPanner) return dest
  const p = G.c.createStereoPanner()
  p.pan.value = o.pan
  p.connect(dest)
  return p
}

function tone(freq: number, dur: number, o: ToneOpts = {}) {
  const c = G.c, t0 = T0 + (o.delay ?? 0), end = t0 + dur
  const osc = c.createOscillator()
  osc.type = o.type ?? "sine"
  osc.frequency.setValueAtTime(freq * PITCH, t0)
  if (o.glideTo) osc.frequency.exponentialRampToValueAtTime(o.glideTo * PITCH, t0 + dur * (o.glideAt ?? 1))
  if (o.detune) osc.detune.value = o.detune
  const g = c.createGain()
  env(g, t0, o.gain ?? 0.4, Math.max(0.004, o.attack ?? 0.005), o.hold ?? 0, end)
  let src: AudioNode = osc
  if (o.filter) {
    const f = c.createBiquadFilter()
    f.type = o.filter.type ?? "lowpass"
    f.frequency.setValueAtTime(o.filter.freq, t0)
    if (o.filter.to) f.frequency.exponentialRampToValueAtTime(o.filter.to, t0 + dur * (o.filter.at ?? 1))
    f.Q.value = o.filter.q ?? 0.7
    src.connect(f); src = f
  }
  let tail: AudioNode = g
  const extra: OscillatorNode[] = []
  if (o.tremolo) {
    const l = c.createOscillator(), lg = c.createGain(), tg = c.createGain()
    l.frequency.value = o.tremolo.rate; lg.gain.value = o.tremolo.depth / 2; tg.gain.value = 1 - o.tremolo.depth / 2
    l.connect(lg).connect(tg.gain); g.connect(tg); tail = tg; extra.push(l)
  }
  src.connect(g)
  tail.connect(outFor(o))
  if (o.vibrato) {
    const l = c.createOscillator(), lg = c.createGain()
    l.frequency.value = o.vibrato.rate; lg.gain.value = o.vibrato.depth
    l.connect(lg).connect(osc.frequency); extra.push(l)
  }
  for (const n of [osc, ...extra]) { n.start(t0); n.stop(end + 0.05) }
}

interface NoiseOpts { gain?: number; delay?: number; attack?: number; type?: BiquadFilterType; freq?: number; to?: number; q?: number; pan?: number; to2?: AudioNode; offset?: number }

function noise(dur: number, o: NoiseOpts = {}) {
  const c = G.c, t0 = T0 + (o.delay ?? 0), end = t0 + dur
  const src = c.createBufferSource()
  src.buffer = G.noise
  const f = c.createBiquadFilter()
  f.type = o.type ?? "lowpass"
  f.frequency.setValueAtTime(o.freq ?? 1000, t0)
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, end)
  f.Q.value = o.q ?? 0.7
  const g = c.createGain()
  env(g, t0, o.gain ?? 0.3, Math.max(0.003, o.attack ?? 0.003), 0, end)
  src.connect(f).connect(g).connect(outFor({ pan: o.pan, to: o.to2 }))
  src.start(t0, o.offset ?? 0.25)
  src.stop(end + 0.05)
}

/** The raised-eyebrow reveal: a deep cinematic impact with a big-room tail. */
function boom() {
  const c = G.c, t0 = T0
  // Low layers go through a saturator so their harmonics (80–250 Hz) carry on small speakers.
  const sat = c.createWaveShaper()
  sat.curve = softClip(5, 0.15)
  sat.oversample = "4x"
  const pre = c.createGain(); pre.gain.value = 0.9
  const dc = c.createBiquadFilter(); dc.type = "highpass"; dc.frequency.value = 28
  const tame = c.createBiquadFilter(); tame.type = "lowpass"; tame.frequency.value = 1400
  pre.connect(sat).connect(dc).connect(tame).connect(bus)
  // Sub: a fast pitch drop into a slow sag, long decay.
  const sub = c.createOscillator()
  sub.frequency.setValueAtTime(150, t0)
  sub.frequency.exponentialRampToValueAtTime(45, t0 + 0.08)
  sub.frequency.exponentialRampToValueAtTime(35, t0 + 1.8)
  const sg = c.createGain()
  env(sg, t0, 1, 0.004, 0.06, t0 + 1.9)
  sub.connect(sg).connect(pre)
  sub.start(t0); sub.stop(t0 + 2)
  // A second, an octave up, decaying faster: the "chest" of the hit.
  const body = c.createOscillator()
  body.type = "triangle"
  body.frequency.setValueAtTime(220, t0)
  body.frequency.exponentialRampToValueAtTime(90, t0 + 0.07)
  body.frequency.exponentialRampToValueAtTime(70, t0 + 0.8)
  const bg = c.createGain()
  env(bg, t0, 0.7, 0.004, 0.03, t0 + 0.9)
  body.connect(bg).connect(pre)
  body.start(t0); body.stop(t0 + 1)
  // Punch: a mid-low knock (~120→80 Hz) that laptop speakers can actually play.
  const knock = c.createOscillator()
  knock.frequency.setValueAtTime(160, t0)
  knock.frequency.exponentialRampToValueAtTime(82, t0 + 0.06)
  knock.frequency.exponentialRampToValueAtTime(68, t0 + 0.6)
  const kg = c.createGain()
  env(kg, t0, 0.6, 0.004, 0.04, t0 + 0.6)
  knock.connect(kg).connect(pre)
  knock.start(t0); knock.stop(t0 + 0.7)
  // Thump: a closing low-passed noise burst, saturated with the sub.
  noise(0.45, { type: "lowpass", freq: 380, to: 90, q: 1.1, gain: 1.1, attack: 0.003, to2: pre, offset: 0.1 })
  // Air: filtered noise that blooms into the reverb.
  noise(0.9, { type: "bandpass", freq: 900, to: 220, q: 0.8, gain: 0.16, attack: 0.006, offset: 0.7 })
  // Crack: a tiny dull transient so the attack reads.
  noise(0.04, { type: "lowpass", freq: 2500, to: 800, gain: 0.25, attack: 0.003, offset: 1.3 })
}

// ---------------------------------------------------------------- the palette: [tail seconds, voice, bus]

type Def = [number, () => void, ("boom")?]

const offBlip = () => tone(720, 0.09, { glideTo: 380, gain: 0.42, filter: { freq: 2400 } })

const SOUNDS: Record<string, Def> = {
  // ---- acts
  hop: [0.26, () => {
    tone(300, 0.22, { glideTo: 720, glideAt: 0.7, gain: 0.48, vibrato: { rate: 18, depth: 22 } })
    tone(600, 0.16, { type: "triangle", glideTo: 1400, gain: 0.07 })
  }],
  hide: [0.4, () => {
    tone(820, 0.26, { type: "triangle", glideTo: 180, gain: 0.4, filter: { freq: 2200, to: 700 } })
    noise(0.22, { type: "bandpass", freq: 1800, to: 400, q: 1.2, gain: 0.12, attack: 0.02 })
    tone(130, 0.12, { delay: 0.24, glideTo: 80, gain: 0.4 })
  }],
  scared: [0.4, () => {
    tone(1050, 0.36, { glideTo: 1350, attack: 0.008, hold: 0.1, gain: 0.18, vibrato: { rate: 28, depth: 110 } })
    tone(1580, 0.3, { glideTo: 1900, gain: 0.05, vibrato: { rate: 31, depth: 160 } })
  }],
  curious: [0.36, () => {
    tone(440, 0.13, { type: "triangle", glideTo: 460, gain: 0.4, filter: { freq: 1600 } })
    tone(540, 0.22, { delay: 0.13, type: "triangle", glideTo: 740, glideAt: 0.8, gain: 0.4, filter: { freq: 1900 }, vibrato: { rate: 7, depth: 6 } })
  }],
  focused: [0.16, () => {
    tone(620, 0.07, { type: "triangle", glideTo: 980, gain: 0.5, filter: { freq: 2600 } })
    tone(1240, 0.06, { delay: 0.07, gain: 0.35 })
  }],
  surprised: [0.26, () => {
    tone(520, 0.08, { glideTo: 720, gain: 0.42 })
    tone(760, 0.15, { delay: 0.09, glideTo: 1080, glideAt: 0.6, gain: 0.42 })
  }],
  wink: [0.34, () => {
    tone(1760, 0.3, { gain: 0.3 })
    tone(2637, 0.24, { delay: 0.04, gain: 0.13 })
    tone(3520, 0.2, { delay: 0.08, gain: 0.08 })
  }],
  skeptical: [2.6, boom, "boom"],
  lookUp: [0.1, () => { tone(900, 0.08, { glideTo: 1500, gain: 0.55 }) }],
  lookDown: [0.1, () => { tone(1250, 0.08, { glideTo: 700, gain: 0.55 }) }],
  lookAround: [0.4, () => {
    tone(1000, 0.07, { glideTo: 1150, gain: 0.5, pan: -0.6 })
    tone(1000, 0.07, { delay: 0.14, glideTo: 1150, gain: 0.5, pan: 0.6 })
    tone(1150, 0.08, { delay: 0.28, glideTo: 900, gain: 0.45 })
  }],
  loading: [0.22, () => {
    tone(600, 0.07, { glideTo: 900, gain: 0.52 })
    tone(720, 0.08, { delay: 0.1, glideTo: 1120, gain: 0.5 })
  }],
  thinking: [0.36, () => {
    tone(520, 0.08, { glideTo: 640, gain: 0.45 })
    tone(620, 0.08, { delay: 0.11, glideTo: 760, gain: 0.45 })
    tone(740, 0.1, { delay: 0.22, glideTo: 900, gain: 0.45 })
  }],
  loopOff: [0.1, offBlip],
  success: [0.6, () => {
    const notes = [1046.5, 1318.5, 1568]
    notes.forEach((f, i) => {
      const last = i === notes.length - 1
      tone(f, last ? 0.45 : 0.22, { delay: i * 0.07, gain: 0.28 })
      tone(f * 2, last ? 0.3 : 0.14, { delay: i * 0.07, type: "triangle", gain: 0.04 })
    })
  }],
  error: [0.45, () => {
    tone(466, 0.15, { type: "triangle", gain: 0.42, filter: { freq: 1500 } })
    tone(392, 0.28, { delay: 0.16, type: "triangle", glideTo: 370, gain: 0.42, filter: { freq: 1300 } })
  }],
  angry: [0.4, () => {
    tone(150, 0.36, { type: "sawtooth", attack: 0.015, hold: 0.12, glideTo: 120, gain: 0.36, tremolo: { rate: 24, depth: 0.7 }, filter: { freq: 900, q: 3, to: 450 } })
    tone(300, 0.32, { type: "triangle", attack: 0.015, glideTo: 240, gain: 0.18, tremolo: { rate: 24, depth: 0.7 } })
  }],
  squeeze: [1.05, () => {
    tone(620, 0.4, { type: "triangle", glideTo: 1050, attack: 0.03, hold: 0.15, gain: 0.22, vibrato: { rate: 21, depth: 55 }, filter: { freq: 2600, q: 3 } })
    tone(1240, 0.32, { glideTo: 2100, attack: 0.03, gain: 0.06, vibrato: { rate: 21, depth: 110 } })
    // The act lets go after 0.9 s: its pop is part of the same fixed sound.
    tone(380, 0.1, { delay: 0.9, glideTo: 950, glideAt: 0.6, gain: 0.42 })
  }],
  sleepy: [0.9, () => {
    tone(520, 0.8, { type: "triangle", attack: 0.1, hold: 0.2, glideTo: 210, gain: 0.24, vibrato: { rate: 5, depth: 7 }, filter: { freq: 2200, to: 450 } })
  }],
  // ---- the mascot itself
  press: [0.17, () => {
    tone(540, 0.16, { glideTo: 240, gain: 0.46, filter: { freq: 1800 } })
    tone(270, 0.12, { type: "triangle", glideTo: 150, gain: 0.16, filter: { freq: 900 } })
  }],
  hold: [0.42, () => {
    tone(620, 0.4, { type: "triangle", glideTo: 1050, attack: 0.03, hold: 0.15, gain: 0.22, vibrato: { rate: 21, depth: 55 }, filter: { freq: 2600, q: 3 } })
    tone(1240, 0.32, { glideTo: 2100, attack: 0.03, gain: 0.06, vibrato: { rate: 21, depth: 110 } })
  }],
  release: [0.12, () => { tone(380, 0.1, { glideTo: 950, glideAt: 0.6, gain: 0.42 }) }],
  wake: [0.24, () => {
    tone(420, 0.12, { glideTo: 920, gain: 0.38 })
    tone(900, 0.09, { delay: 0.1, glideTo: 1250, gain: 0.24 })
  }],
  // ---- page controls
  preset: [0.26, () => {
    tone(260, 0.18, { type: "triangle", glideTo: 620, gain: 0.4, vibrato: { rate: 30, depth: 40 }, filter: { freq: 2000 } })
    tone(980, 0.06, { delay: 0.17, gain: 0.3 })
  }],
  palette: [0.14, () => {
    tone(1500, 0.09, { glideTo: 520, glideAt: 0.7, gain: 0.44 })
    tone(3000, 0.04, { gain: 0.06 })
  }],
  switchDark: [0.07, () => {
    noise(0.025, { type: "highpass", freq: 2600, gain: 0.5 })
    tone(520, 0.05, { type: "triangle", gain: 0.45, filter: { freq: 1800 } })
  }],
  switchLight: [0.07, () => {
    noise(0.025, { type: "highpass", freq: 3400, gain: 0.5 })
    tone(880, 0.05, { type: "triangle", gain: 0.45, filter: { freq: 2600 } })
  }],
  send: [0.3, () => {
    noise(0.2, { type: "bandpass", freq: 400, to: 3200, q: 1.4, attack: 0.06, gain: 0.4 })
    tone(500, 0.08, { delay: 0.17, glideTo: 1150, gain: 0.5 })
  }],
  reply: [0.12, () => {
    tone(340, 0.09, { glideTo: 820, glideAt: 0.6, gain: 0.44 })
    noise(0.02, { type: "highpass", freq: 2500, gain: 0.08 })
  }],
  on: [0.26, () => {
    tone(660, 0.08, { glideTo: 990, gain: 0.38 })
    tone(990, 0.15, { delay: 0.08, glideTo: 1320, glideAt: 0.5, gain: 0.36 })
  }],
  off: [0.2, () => {
    tone(990, 0.08, { glideTo: 700, gain: 0.36 })
    tone(660, 0.12, { delay: 0.08, glideTo: 440, gain: 0.34 })
  }],
}
/** Each palette swatch is the same plip at its own fixed pitch. */
const PALETTE_PITCH: Record<string, number> = { cobalt: 1, ink: 0.8, paper: 1.26, tomato: 1.12, moss: 0.9 }
export const paletteSound = (v: string) => "palette:" + v

// ---------------------------------------------------------------- unlocking, keep-alive, pre-rendering

function unlock() {
  if (muted) return
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    try { ctx = new AC({ latencyHint: "interactive" }) } catch { return }
    graph = makeGraph(ctx)
    // Buffers are already limited; this only catches several overlapping at once.
    const pre = ctx.createGain(), knee = ctx.createWaveShaper()
    pre.gain.value = 0.5
    knee.curve = kneeClip()
    pre.connect(knee).connect(ctx.destination)
    bufOut = pre
  }
  lastActivity = now()
  wake()
}

/** Resume if needed, then flush queued sounds, start the keep-alive and pre-render once. */
function wake() {
  if (!ctx || muted || document.hidden) return
  if (ctx.state === "running") return running()
  ctx.resume().then(running, () => {})
}
function running() {
  if (!ctx || ctx.state !== "running") return
  flush()
  keepAliveStart()
  if (!prerendered) { prerendered = true; prerender() }
}

function keepAliveStart() {
  if (!ctx || keep || muted || document.hidden || ctx.state !== "running") return
  const n = ctx.sampleRate, b = ctx.createBuffer(1, n, n), d = b.getChannelData(0)
  let seed = 4242
  for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) >>> 0; d[i] = ((seed / 2 ** 31) - 1) * KEEP_LEVEL }
  keep = ctx.createBufferSource()
  keep.buffer = b
  keep.loop = true
  keep.connect(ctx.destination)
  keep.start()
  log("keep-alive start")
}
function keepAliveStop(why: string, suspend: boolean) {
  if (keep) {
    try { keep.stop() } catch {}
    keep.disconnect()
    keep = null
    log("keep-alive stop", `(${why})`)
  }
  if (suspend && ctx && ctx.state === "running") ctx.suspend().catch(() => {})
}

/** Render every sound (and every palette pitch) once, so clicks play a ready buffer. */
async function prerender() {
  if (!ctx) return
  const t = now(), rate = ctx.sampleRate
  const names = [...Object.keys(SOUNDS).filter((n) => n !== "palette"), ...Object.keys(PALETTE_PITCH).map(paletteSound)]
  for (const name of names) {
    const [def, pitch] = lookup(name)!
    const secs = def[0] + (def[2] === "boom" ? 0.8 : 0.15)
    try {
      const c = new OfflineAudioContext(2, Math.ceil(secs * rate), rate)
      render(makeGraph(c), def, pitch, 0.002)
      buffers.set(name, await c.startRendering())
    } catch (e) { log("prerender failed", name, e) }
  }
  log("prerendered", buffers.size, "sounds in", Math.round(now() - t), "ms")
}

/** Identity up to 0.8 of full scale, then a soft knee; input is pre-scaled by 0.5 so the curve spans ±2. */
function kneeClip() {
  const n = 4096, c = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * 2, ax = Math.abs(x)
    c[i] = Math.sign(x) * (ax <= 0.8 ? ax : 0.8 + 0.2 * Math.tanh((ax - 0.8) / 0.2))
  }
  return c
}

if (typeof window !== "undefined") {
  // Anything a browser accepts as user activation unlocks (and wakes the output device) as early as possible.
  for (const ev of ["pointerdown", "keydown", "touchend", "click"]) addEventListener(ev, unlock, { capture: true, passive: true })
  // Any interaction keeps audio awake; after an idle stretch it sleeps again.
  const active = () => { lastActivity = now(); if (ctx) wake() }
  for (const ev of ["pointerdown", "keydown", "touchstart", "wheel", "scroll"]) addEventListener(ev, active, { capture: true, passive: true })
  setInterval(() => { if (keep && now() - lastActivity > IDLE_MS) keepAliveStop("idle", true) }, 5000)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) keepAliveStop("hidden", true)
    else if (ctx) { lastActivity = now(); wake() }
  })
}

function flush() {
  const q = pending
  pending = []
  const t = now()
  for (const p of q) {
    if (t - p.t > PENDING_MS) log("dropped", p.name, "(stale: unlock took too long)")
    else start(p.name, "after resume")
  }
}

function fade(v: Voice) {
  const g = v.bus.gain, t = (v.bus.context as BaseAudioContext).currentTime
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + 0.03)
  v.end = 0
}

function lookup(name: string): [Def, number] | null {
  if (name.startsWith("palette:")) return [SOUNDS.palette, PALETTE_PITCH[name.slice(8)] ?? 1]
  const d = SOUNDS[name]
  return d ? [d, 1] : null
}

/** Run a sound into a fresh voice on graph `g` at time `t0`. */
function render(g: Graph, def: Def, pitch: number, t0: number) {
  const v = g.c.createGain()
  v.connect(def[2] === "boom" ? g.boom : g.master)
  G = g; bus = v; T0 = t0
  PITCH = pitch
  try { def[1]() } finally { PITCH = 1 }
  return v
}

function start(name: string, why = "") {
  const hit = lookup(name)
  if (!hit || !ctx || !graph) return false
  const t = now()
  voices = voices.filter((v) => v.end > t)
  while (voices.length >= MAX_VOICES) { const old = voices.shift()!; fade(old); log("stole voice", old.name, "for", name) }
  const [def, pitch] = hit
  const buf = buffers.get(name)
  let bus: GainNode
  try {
    if (buf && bufOut) {
      bus = ctx.createGain()
      bus.connect(bufOut)
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.connect(bus)
      src.start(ctx.currentTime + LEAD)
    } else bus = render(graph, def, pitch, ctx.currentTime + LEAD)
  } catch (e) { log("dropped", name, "(error)", e); return false }
  voices.push({ name, bus, t, end: t + def[0] * 1000 + 50 })
  log(name, `(${buf ? "buffer" : "live"}${why ? ", " + why : ""})`)
  return true
}

/** Play a named sound now. Never silently drops: every drop is logged with its reason in debug mode. */
export function play(name: string): boolean {
  if (!lookup(name)) { log("dropped", name, "(unknown)"); return false }
  if (muted) { log("dropped", name, "(muted)"); return false }
  const t = now()
  if (t - (lastStart.get(name) ?? -Infinity) < REPEAT_MS) { log("dropped", name, "(double fire <30 ms)"); return false }
  lastStart.set(name, t)
  if (!ctx) unlock()
  if (!ctx || !graph) { log("dropped", name, "(no audio yet: no gesture)"); return false }
  if (ctx.state !== "running") {
    pending.push({ name, t })
    ctx.resume().then(running, () => {})
    log("queued", name, "(waiting for audio to resume)")
    return true
  }
  return start(name)
}

/** Render one sound offline (debug): `(await import("/src/scripts/sound.ts")).renderOffline("skeptical")`. */
export async function renderOffline(name: string, secs = 3, rate = 48000) {
  const hit = lookup(name)
  if (!hit) throw new Error("unknown sound " + name)
  const c = new OfflineAudioContext(2, Math.ceil(secs * rate), rate)
  render(makeGraph(c), hit[0], hit[1], 0.002)
  return c.startRendering()
}
// ---------------------------------------------------------------- derived sounds (no click maps to these)

interface Prev { pressed: boolean; squeezed: boolean; shake: number; tremble: number; sleeping: boolean; angry: boolean; scare: boolean }
const prevs = new WeakMap<object, Prev>()
const directUntil = new WeakMap<object, number>()

/** A control just drove this mascot with its own sound: don't add derived sounds on top for `ms`. */
export function direct(m: object, ms = 1500) { directUntil.set(m, now() + ms) }

/** Called by the host after each advance. Only for anger, scares, press-and-hold and waking. */
export function observe(m: { s: State }) {
  const s = m.s, p = prevs.get(m), L = s.layers
  const cur: Prev = {
    pressed: s.pressed, squeezed: s.squeezed, shake: s.shake?.t0 ?? -1, tremble: s.tremble?.t0 ?? -1,
    sleeping: s.sleeping, angry: !!L.angry, scare: !!L.scare,
  }
  prevs.set(m, cur)
  if (!p || muted || now() < (directUntil.get(m) ?? 0)) return
  // Waking only sounds for mascots that doze off on their own (the sleepy act has its own sound).
  if (p.sleeping && !s.sleeping && s.cfg.behavior.sleepy) play("wake")
  // Anger from rapid clicks: on the first angry click and every extra click that re-shakes it.
  if ((cur.angry && !p.angry) || (cur.angry && cur.shake !== -1 && cur.shake !== p.shake)) play("angry")
  if ((cur.scare && !p.scare) || (cur.tremble !== -1 && cur.tremble !== p.tremble && !p.scare)) play("scared")
  // Press-and-hold: the press itself already booped from the pointerdown.
  if (s.squeezed && !p.squeezed && s.pressed) play("hold")
  if (!s.squeezed && p.squeezed && p.pressed) play("release")
}
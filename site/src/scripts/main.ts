import { CONFIG, create, step, pose, renderSVG, isSettled, H, type State } from "../../../core/src"
import { mountAll, mascot, setReduced, type MoodDetail } from "./host"
import { prompt } from "../lib/prompt"
import { mountFrames } from "./frames"
import { play, direct, paletteSound, isMuted, setMuted } from "./sound"

const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)
const $$ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)]
const root = document.documentElement

// ---------------------------------------------------------------- motion + theme
// Motion follows the OS setting; there is no site toggle.
const mql = matchMedia("(prefers-reduced-motion: reduce)")
let reduced = mql.matches
root.classList.toggle("reduced", reduced)
mql.addEventListener("change", (e) => {
  reduced = e.matches
  root.classList.toggle("reduced", reduced)
  setReduced(reduced)
})

$("#theme-toggle")!.addEventListener("click", () => {
  const dark = !root.classList.contains("dark")
  root.classList.toggle("dark", dark)
  localStorage.setItem("quirkling-theme", dark ? "dark" : "light")
  play(dark ? "switchDark" : "switchLight")
  mascot("logo")?.react("surprised")
})

// Sound is a site-only extra, on by default; the header button mutes it.
const soundBtn = $("#sound-toggle")
const syncSound = () => {
  const off = isMuted()
  soundBtn?.setAttribute("aria-pressed", String(off))
}
syncSound()
soundBtn?.addEventListener("click", () => {
  const off = !isMuted()
  if (off) { play("off"); setMuted(true) }
  else { setMuted(false); play("on"); mascot("logo")?.react("hop") }
  syncSound()
})

// ---------------------------------------------------------------- mascots
mountAll(reduced)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Try chips light up once the visitor has done each thing to the hero.
const hero = $("#hero")
const tried = (k: string) => $(`[data-try="${k}"]`)?.classList.add("hit")
if (hero) {
  addEventListener("pointermove", () => tried("move"), { once: true, passive: true })
  hero.addEventListener("pointerenter", () => tried("hover"))
  hero.addEventListener("click", () => tried("click"))
  hero.addEventListener("keydown", (e) => { if (e.key === "Enter") tried("click") })
  hero.addEventListener("quirkling:mood", (e) => {
    const d = (e as CustomEvent<MoodDetail>).detail
    if (d.mood === "angry") tried("fast")
    if (d.mood === "squeezed") tried("hold")
    if (d.mood === "scared") tried("rush")
    if (d.sleeping) tried("leave")
  })
}

// Acts. Loops toggle.
for (const b of $$("[data-act]")) b.addEventListener("click", () => {
  const m = mascot(b.dataset.for!)
  if (!m) return
  const a = b.dataset.act!
  direct(m)
  if ((a === "loading" || a === "thinking") && m.s.loop === a) { play("loopOff"); m.send({ type: "setLoop", loop: null }) }
  else { play(a); m.react(a) }
})
$("#play")?.addEventListener("quirkling:mood", (e) => {
  const { loop } = (e as CustomEvent<MoodDetail>).detail
  for (const b of $$("[data-act=loading],[data-act=thinking]")) b.setAttribute("aria-pressed", String(loop === b.dataset.act))
})

// Looks: presets reset the shape; swatches set the colour.
const D = CONFIG.defaults
const PALETTES: Record<string, { body: string; eye: string }> = {
  cobalt: { body: D.color.body, eye: D.color.eye },
  ink: { body: "#1D1C1A", eye: "#FFFFFF" },
  paper: { body: "#FFFFFF", eye: "#1D1C1A" },
  tomato: { body: "#F0533A", eye: "#FFFFFF" },
  moss: { body: "#3F9A5B", eye: "#FFFFFF" },
}
for (const b of $$("[data-preset]")) b.addEventListener("click", () => {
  const p = JSON.parse(b.dataset.preset!)
  const m = mascot("play")
  if (!m) return
  m.send({ type: "setConfig", config: { body: { ...D.body, ...p.body }, eyes: { ...D.eyes, ...p.eyes }, extras: { ...D.extras, ...p.extras } } })
  play("preset"); direct(m)
  m.react("hop")
  for (const x of $$("[data-preset]")) x.setAttribute("aria-pressed", String(x === b))
})
for (const b of $$("[data-palette]")) b.addEventListener("click", () => {
  const m = mascot("play")
  if (!m) return
  const v = b.dataset.palette!
  m.send({ type: "setConfig", config: { color: PALETTES[v] } })
  m.el.dataset.pal = v
  play(paletteSound(v)); direct(m)
  m.react("surprised")
  for (const x of $$("[data-palette]")) x.setAttribute("aria-pressed", String(x === b))
})

// ---------------------------------------------------------------- the real favicon, alive
const favLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
const FAV_STATIC = favLink?.href ?? "/favicon.svg"
let fav: State | null = null, favRaf = 0, favLast = 0, favAcc = 0, favDraw = 0, favUntil = 0, favPrev = ""
function favFrame(now: number) {
  const s = fav!
  if (!favLast) favLast = now
  favAcc += Math.min(0.25, (now - favLast) / 1000); favLast = now
  let n = 0
  while (favAcc >= H && n < 6) { step(s, []); favAcc -= H; n++ }
  if (now - favDraw > 40) {
    favDraw = now
    const G = s.G, side = Math.max(G.w, G.h) + 6
    const svg = renderSVG(s.cfg, pose(s), { cssVars: false, id: "fav", viewBox: `${G.cx - side / 2} ${G.bottom + 3 - side} ${side} ${side}` })
    if (svg !== favPrev && favLink) { favPrev = svg; favLink.href = "data:image/svg+xml," + encodeURIComponent(svg) }
  }
  if (s.tick > favUntil && isSettled(s)) { if (favLink) favLink.href = FAV_STATIC; favRaf = 0; favLast = 0; return }
  favRaf = requestAnimationFrame(favFrame)
}
function favPlay(act: string) {
  if (!fav) fav = create({ behavior: { follow: false, scare: false, blink: false } }, { interactive: false, hostSize: 32, reducedMotion: reduced })
  step(fav, [{ type: "setReduced", value: reduced }, { type: "react", name: act }])
  favUntil = fav.tick + Math.round(2.4 / H)
  if (!favRaf) favRaf = requestAnimationFrame(favFrame)
}
const tabHint = $("#tab-hint")
let hintT = 0
for (const b of $$("[data-fav]")) b.addEventListener("click", () => {
  play(b.dataset.fav!)
  mascot("tabq")?.react(b.dataset.fav!)
  mascot("tablens")?.react(b.dataset.fav!)
  favPlay(b.dataset.fav!)
  tabHint?.classList.add("show")
  clearTimeout(hintT)
  hintT = window.setTimeout(() => tabHint?.classList.remove("show"), 2600)
})

// ---------------------------------------------------------------- with vs without
// Load / Fail drive both columns at once, so the difference is the only thing that changes.
const loaders = $$(".loader")
let loadRun = 0
/** `loud` is false for the automatic first run: sounds come from clicks only. */
async function runLoad(ok: boolean, loud = true) {
  const m = mascot("loadq")
  const run = ++loadRun
  if (loud) play("loading")
  m?.send({ type: "setLoop", loop: "loading" })
  for (const l of loaders) { l.dataset.phase = "loading"; $(".state-text", l)!.textContent = "Loading dashboard…" }
  await sleep(1600)
  if (run !== loadRun) return
  m?.send({ type: "setLoop", loop: null })
  m?.react(ok ? "success" : "error")
  if (loud) play(ok ? "success" : "error")
  for (const l of loaders) {
    l.dataset.phase = ok ? "done" : "failed"
    $(".state-text", l)!.textContent = ok ? "All loaded. 3 projects." : "Couldn't reach the server."
  }
}
for (const b of $$("[data-load]")) b.addEventListener("click", () => runLoad(b.dataset.load === "ok"))
// Play one load the first time the demo scrolls into view.
const appDemo = $("#app-demo")
if (appDemo) new IntersectionObserver((es, io) => {
  if (es.some((e) => e.isIntersecting)) { io.disconnect(); setTimeout(() => runLoad(true, false), 600) }
}, { threshold: 0.5 }).observe(appDemo)

// ---------------------------------------------------------------- chat
const REPLIES = [
  "Three projects are on track. Billing retries ship Friday.",
  "The Q4 plan has 3 goals: faster onboarding, fewer failed invoices, a calmer dashboard.",
  "Nobody has commented on Design decisions yet. Want me to nudge the team?",
  "Done! I moved the launch checklist to Thursday.",
]
let replyN = 0
const chat = $("#chat")
const avatar = $("#bot-av")
$("#chat-form")?.addEventListener("submit", async (e) => {
  e.preventDefault()
  const input = $<HTMLInputElement>("#chat-text")!
  const text = input.value.trim() || "What's new?"
  input.value = ""
  play("send")
  const me = document.createElement("div")
  me.className = "msg me"
  me.textContent = text
  chat!.append(me)
  const typing = document.createElement("div")
  typing.className = "msg bot typing-row"
  typing.innerHTML = '<div class="typing" aria-label="typing"><i></i><i></i><i></i></div>'
  typing.prepend(avatar!)
  chat!.append(typing)
  chat!.scrollTop = chat!.scrollHeight
  const m = mascot("chatq")
  m?.send({ type: "setLoop", loop: "thinking" })
  const status = $("#chat-status")!
  status.textContent = "thinking…"
  await sleep(1500)
  status.textContent = "online"
  m?.send({ type: "setLoop", loop: null })
  m?.react(replyN % 4 === 3 ? "success" : "lookDown")
  typing.remove()
  const r = document.createElement("div")
  r.className = "msg bot"
  r.innerHTML = '<div class="bubble"></div>'
  r.querySelector(".bubble")!.textContent = REPLIES[replyN++ % REPLIES.length]
  r.prepend(avatar!)
  chat!.append(r)
  play("reply")
  while (chat!.children.length > 6 && !chat!.children[0].contains(avatar)) chat!.children[0].remove()
  chat!.scrollTop = chat!.scrollHeight
})

// App icon: tap to hop. pointerdown, not click: the SVG re-renders mid-hop, so a click can lose its target.
$("#appicon")?.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return
  const el = $("#appicon .q") as HTMLElement | null
  play("hop")
  if (el) mascot(el.id)?.react("hop")
})

// ---------------------------------------------------------------- copy prompt
async function copy(text: string, btn: HTMLElement) {
  try { await navigator.clipboard.writeText(text) } catch {
    const t = document.createElement("textarea")
    t.value = text; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove()
  }
  btn.classList.add("done")
  setTimeout(() => btn.classList.remove("done"), 1800)
  dispatchEvent(new CustomEvent("quirkling:notify", { detail: { kind: "success", title: "Prompt copied" } }))
  play("success")
  for (const id of ["hero", "logo"]) { const m = mascot(id); if (m) { direct(m); m.react("success") } }
}
const PROMPT = prompt(location.origin)
const preview = $("#prompt-preview")
if (preview) preview.textContent = PROMPT
for (const b of $$("[data-copy-prompt]")) b.addEventListener("click", () => copy(PROMPT, b))

const framesEl = $("#frames")
if (framesEl) mountFrames(framesEl, () => reduced)

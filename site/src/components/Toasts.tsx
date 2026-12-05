/** Sonner toasts with a live Quirkling as the icon. One <Toaster /> for the page; notify() works from any script. */
import { useEffect, useRef, useState } from "react"
import { Toaster, toast } from "sonner"
import { create, step, pose, renderSVG, H, type LoopName } from "../../../core/src"

let n = 0

/** A small self-driven mascot for React (toast icons): its own 120 Hz accumulator, stopped on unmount. */
export function Mascot({ size = 26, act, expr, loop }: { size?: number; act?: string; expr?: string; loop?: LoopName }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current!
    const id = "tq" + ++n
    const reduced = document.documentElement.classList.contains("reduced")
    const s = create({ behavior: { follow: false, scare: false } }, { interactive: false, hostSize: size, expr, loop: loop ?? null, reducedMotion: reduced })
    if (act) step(s, [{ type: "react", name: act }])
    let raf = 0, last = 0, acc = 0, prev = ""
    const frame = (now: number) => {
      if (!last) last = now
      acc += Math.min(0.25, (now - last) / 1000); last = now
      let k = 0
      while (acc >= H && k < 6) { step(s, []); acc -= H; k++ }
      const svg = renderSVG(s.cfg, pose(s), { id })
      if (svg !== prev) { el.innerHTML = svg; prev = svg }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <span ref={ref} className="q" aria-hidden="true" style={{ ["--s" as string]: size + "px" }} />
}

export type Kind = "success" | "error" | "info" | "saving"

export function notify(kind: Kind, title: string, description?: string, toasterId = "demo") {
  if (kind === "saving") {
    const id = toast.loading(title, { description, toasterId, icon: <Mascot key="l" loop="loading" /> })
    setTimeout(() => toast.success("Saved", { id, description, toasterId, icon: <Mascot key="s" act="success" /> }), 1500)
    return
  }
  const act = kind === "success" ? "success" : kind === "error" ? "error" : "curious"
  toast[kind](title, { description, toasterId, icon: <Mascot key={kind + Date.now()} act={act} /> })
}

function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">("light")
  useEffect(() => {
    const read = () => setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light")
    read()
    const mo = new MutationObserver(read)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    return () => mo.disconnect()
  }, [])
  return theme
}

/** The page-level toaster (bottom right). Other scripts raise toasts with a "quirkling:notify" event. */
export function PageToaster() {
  const theme = useTheme()
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent).detail; notify(d.kind, d.title, d.description, "page") }
    addEventListener("quirkling:notify", on)
    return () => removeEventListener("quirkling:notify", on)
  }, [])
  return <Toaster id="page" theme={theme} position="bottom-right" toastOptions={{ className: "q-toast" }} />
}

const DEMO: Record<Kind, [string]> = {
  success: ["Link copied"],
  error: ["Couldn't save"],
  info: ["New version available"],
  saving: ["Saving…"],
}

/** The toaster plus the demo buttons. */
export default function Toasts() {
  const theme = useTheme()
  return (
    <>
      <div className="toaster-box"><Toaster id="demo" theme={theme} position="bottom-center" offset={{ bottom: 16 }} gap={8} toastOptions={{ className: "q-toast" }} /></div>
      <div className="toast-buttons">
        {(Object.keys(DEMO) as Kind[]).map((k) => (
          <button key={k} type="button" className="btn sm" onClick={() => { document.querySelector(".toast-card")?.classList.add("used"); notify(k, ...DEMO[k]) }}>
            <i className={"dot " + k} />
            {k[0].toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>
    </>
  )
}

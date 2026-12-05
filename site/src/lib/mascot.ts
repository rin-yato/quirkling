import type { QuirklingConfig, LoopName } from "../../../core/src"

/** What a mascot on the page is: the config plus instance options (spec §3.2), and site-only extras. */
export interface MascotSpec {
  config?: QuirklingConfig
  expr?: string
  loop?: LoopName | null
  /** Default false on this site: most mascots are decorative. */
  interactive?: boolean
  peek?: boolean
  seed?: number
  /** Replay an act every `every` ms of visible time (toasts). */
  replay?: { act: string; every: number }
}

let n = 0
export const nextId = () => "q" + ++n

/** Behaviour for a quiet decorative mascot: blinks, nothing else. */
export const QUIET = { behavior: { follow: false, scare: false } }

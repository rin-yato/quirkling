/**
 * The copy-a-prompt for agents. One source for the "Copy prompt" buttons, the preview on the page and /prompt.txt.
 * `origin` is where the site is served, so the spec link always points at a file that exists.
 */
export function prompt(origin: string): string {
  return `Add Quirkling to this project: a small mascot (a rounded square with two eyes) driven by springs.

Spec, the source of truth: ${origin}/spec.md
Follow it exactly. Don't invent motion. If the spec is silent or ambiguous, ask me.

A React template is coming. For now, on every stack (React included), implement it from the spec:
1. Core, pure and deterministic (no DOM, no timers, no platform randomness):
   resolve (§3), geometry (§4), step (§5–9), pose (§10).
2. A view for this stack that draws the pose (§10.3 has the SVG mapping).
   Step at a fixed 120 Hz from the frame callback (§A.1). No animation libraries.
3. A runner (§15.4), then run the conformance suite until it passes. It's one file with
   every golden inside (Node 18+); keep it outside the source tree or gitignore it:
   curl -fsSLO ${origin}/conformance.mjs
   node conformance.mjs --runner "<command that starts your runner>"
   Aim for L4 and tell me the level you reach.
4. Reduced motion (§11): follow the OS setting; a still mascot, instant expressions.
5. Accessibility (§12): decorative when passive, a real button when interactive.
6. One ticker for every mascot on the page; stop stepping when one is off-screen.
7. The favicon (§14), derived from the same config.

Placement: one logo per screen, plus at most one guest while a screen is waiting, empty, done or broken.
Never inside content people read. Mood lives in the eyes; never recolour the body.
Sizes per context, when the guest comes and goes, and what a mascot under 24 px may do: §A.6.

My config (spec 0.1; unlisted fields use defaults):
{ "spec": "0.1" }

When it passes, show me one usage example: the header logo at 24 px.
`
}

# Changelog

## 0.1.0 (unreleased)
- Spec v0.1 draft (chapters 1–15) with normative data in `spec/data/`, generated into `spec/SPEC.md`.
- Reference core: a deterministic 120 Hz engine (seeded PRNG, one timer queue, fixed-step hop), pose, SVG renderer, `resolve()` and favicon derivation.
- Conformance v0.1: scenarios, vectors, golden traces, the runner protocol and the `quirkling-conformance` CLI.
- Rulings that differ from the original glim.js prototype: `spec/src/99-changes-from-glim.md`.
- Homepage in `site/`: 18 live moods, an "Any shape" morpher, in-app demos (favicon, loading and empty states, toasts, chat), the agent prompt, and `/spec.md`, `/prompt.txt`, `/llms.txt`, `/llms-full.txt`.
- **Behaviour change:** the `interactive` option defaults to false, so a mascot is passive and decorative unless the host opts in (ruling R22). Scenarios that need input now set `"interactive": true`; no golden changed.
- **Behaviour change:** only interactive mascots get scared by a pointer rush (ruling R23). New scenario `scare-passive`.
- The conformance checker ships as one file, `/conformance.mjs`, with every golden inside (Node 18+ or Bun), so a port can be checked without the repo.
- **Behaviour change:** new `skeptical` expression (one eye narrowed, the other raised, a side-eye and a tilt) and `skeptical` act (side-eye glance, a deadpan blink, 2.4 s). New scenario `act-skeptical`; acts after `wink` in `acts.json` order shift.
- Homepage: the motion toggle is gone (motion follows the OS setting), and the header fade is shorter.
- Homepage: playful sound effects, with a mute toggle in the header; site-only, not part of the spec.

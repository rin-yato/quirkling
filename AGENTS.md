# Contributing (humans and agents)

## Layout
- `spec/data/*.json` is **normative**. The engine imports it, and the spec renders its tables from it. Change a number here, never in code.
- `spec/src/*.md` holds the chapters. `bun run spec` builds `spec/SPEC.md` and fills every `example` block's output from `core/`.
- `core/src` is the reference engine: pure, deterministic, with no runtime deps.
- `site/` is the homepage (Astro, static, plain CSS). It imports `core/` directly; never copy engine code into it. The agent prompt lives in one place, `site/src/lib/prompt.ts`.
- `conformance/scenarios/*.json` are hand-written inputs. `conformance/traces/` and `conformance/vectors/` are **generated**.

## Commands
```sh
bun test                 # unit tests (core/test)
bun run typecheck
bun run goldens          # regenerate conformance/traces + conformance/vectors from core
bun run spec             # regenerate spec/SPEC.md (and the vectors extracted from its examples)
bun run conformance      # diff the reference runner against the goldens
bun run strips           # informative PNG strips → conformance/strips (needs tools deps)
bun run site:dev         # homepage on :4321 (site:build → site/dist)
bun run check            # typecheck, tests, regenerate goldens + spec, fail on drift, conformance
```

Run `bun run check` before every commit. There is no hosted CI; this script is the gate.

## Rules
- **Never hand-edit** traces, vectors, `spec/SPEC.md` or the outputs of `example` blocks. Change the engine or the data, then regenerate.
- A change that alters any golden is a behaviour change. Say so in the commit body, add a line to `CHANGELOG.md`, and if it departs from the original glim.js prototype, add a ruling to `spec/src/99-changes-from-glim.md`.
- Example ids and scenario ids are stable. Never renumber them; retire an id instead of reusing it.
- Keep `core/` free of DOM, timers, `Math.random` and wall-clock reads.
- Commits are small and conventional (`feat:`, `fix:`, `docs:`, `test:`, `chore:`), in the imperative.
- The project is **Quirkling**: `quirkling` in identifiers (`core/src/name.ts`, `--quirkling-*` CSS vars, `quirkling.json`, `quirkling-*` packages), "Quirkling" in prose that names the project. The plain noun "mascot" still means the character.

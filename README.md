# Quirkling

**A tiny face that pays attention.**

Two eyes, a few springs and strong opinions. Quirkling is a little mascot you drop into your app. It blinks, follows your cursor, hops when you poke it, dozes off when you leave it alone, and looks a bit worried when something breaks.

👉 **[quirkling.rinyato.com](https://quirkling.rinyato.com)**: go poke it.

## What it gets up to

- **18 moods.** Happy hop, sleepy, curious, thinking, scared, wink, a skeptical side-eye, a proud little "done!" and a sad "oops".
- **Shows up where apps get boring.** Loading screens, empty states, 404s, toasts, chat bots, even the icon in your browser tab.
- **Any shape.** Squircle, blob, cat, slime, a flickering flame. Same face, same personality.
- **Polite.** It calms right down for people who prefer reduced motion.

## Get your own

Copy the prompt from [the site](https://quirkling.rinyato.com), paste it into your coding agent, and let it cook. The agent reads the spec and builds Quirkling for your stack (React, SwiftUI, Flutter, a terminal, whatever) and keeps going until every check passes.

## Wait, a spec?

Quirkling isn't a library. It's a recipe plus a taste test.

- **The recipe** ([`spec/SPEC.md`](spec/SPEC.md)) says exactly how it moves: every blink, wobble and hop.
- **The taste test** is a bunch of recorded frames. A port passes only when it lands on every one of them.

So a Quirkling in Swift and a Quirkling in your browser twitch at exactly the same moment. Frame for frame.

<details>
<summary><b>For tinkerers</b></summary>

You need [Bun](https://bun.sh).

```sh
bun install
bun run site:dev     # the homepage on http://localhost:4321
bun run check        # typecheck, tests, regenerate everything, run the checks
bun run deploy       # check, build, then ship it to Cloudflare
```

Porting it yourself? Read `spec/SPEC.md`, write a small runner (§15.4), then:

```sh
bun conformance/cli/index.ts --runner "<your command>" --level L3
```

Repo map: `spec/` is the recipe, `core/` is the reference engine, `conformance/` is the taste test, `site/` is the homepage. Contributing rules live in [`AGENTS.md`](AGENTS.md).

</details>

## License

MIT. Made with too much love for one little face by [Yato](https://github.com/rin-yato).

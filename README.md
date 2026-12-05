<p align="center">
  <a href="https://quirkling.rinyato.com"><img src=".github/readme/hero.svg" width="200" alt="Quirkling looking around, hopping, cheering and winking"></a>
</p>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/title-dark.svg"><img src=".github/readme/title-light.svg" width="420" alt="Quirkling. A tiny face that pays attention."></picture>
</p>

<p align="center">
  <a href="https://quirkling.rinyato.com">Poke it live</a> &nbsp;·&nbsp; <a href="spec/SPEC.md">Read the spec</a> &nbsp;·&nbsp; <a href="https://quirkling.rinyato.com/prompt.txt">Agent prompt</a>
</p>

<br>

A little mascot for your app. Two eyes, a few springs and some opinions. It blinks, follows your cursor, hops when you poke it and dozes off if you leave it alone.

It's a bit shy on GitHub, though. It only really wakes up [on the site](https://quirkling.rinyato.com).

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/h-does-dark.svg"><img src=".github/readme/h-does-light.svg" height="56" alt="What it gets up to"></picture>

<p align="center"><img src=".github/readme/moods.svg" width="720" alt="Eight of the 17 moods: hop, curious, success, wink, skeptical, scared, thinking, sleepy"></p>

- 17 moods, from a happy hop to a sad little oops
- Shows up where apps get dull: loading, empty states, 404s, toasts, chat, even the tab icon
- Any shape you like. Squircle, cat, slime, a flickering flame
- Calms right down for people who prefer reduced motion

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/h-get-dark.svg"><img src=".github/readme/h-get-light.svg" height="56" alt="Get your own"></picture>

Copy [the prompt](https://quirkling.rinyato.com/prompt.txt) into your coding agent. It reads the spec, builds Quirkling for your stack (React, SwiftUI, Flutter, a terminal, whatever) and keeps going until every check passes.

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/h-spec-dark.svg"><img src=".github/readme/h-spec-light.svg" height="56" alt="Wait, a spec?"></picture>

Quirkling isn't a library. It's a recipe plus a taste test.

- [The recipe](spec/SPEC.md) says exactly how it moves, down to every blink and wobble
- [The taste test](https://quirkling.rinyato.com/conformance.mjs) replays 115 recorded scenarios against your port, frame by frame

So a Quirkling in Swift and one in your browser blink on the same tick.

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/h-hack-dark.svg"><img src=".github/readme/h-hack-light.svg" height="56" alt="For tinkerers"></picture>

You need [Bun](https://bun.sh).

```sh
bun install
bun run site:dev     # the homepage on localhost:4321
bun run check        # typecheck, tests, regenerate everything, run the checks
bun run deploy       # check, build, ship it to Cloudflare
```

Porting it yourself? Write a small runner (§15.4 of the spec), then:

```sh
curl -fsSLO https://quirkling.rinyato.com/conformance.mjs
node conformance.mjs --runner "<your runner command>"
```

`spec/` is the recipe, `core/` the reference engine, `conformance/` the taste test, `site/` the homepage. House rules for contributors are in [AGENTS.md](AGENTS.md).

<br>

<p align="center">
  <img src=".github/readme/footer.svg" width="420" alt="A sleepy Quirkling: you read the whole thing. it fell asleep.">
</p>

<p align="center"><sub>MIT · made by <a href="https://github.com/rin-yato">Yato</a></sub></p>
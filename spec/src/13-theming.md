## 13. Theming {#theming}

The renderer uses five colour roles. The role names are normative; the values come from the config (§3.1).

| role | paints | default |
|---|---|---|
| `body` | the body | `#2256F2` |
| `eye` | eyes, ring strokes, happy arcs | `#FFFFFF` |
| `glint` | the glint | `#FFB800` |
| `accent` | loop dots and z's | `#8D8A84` |
| `pupil` | pupils (an alias of `body`) | = body |

- **Web:** CSS custom properties `--quirkling-body`, `--quirkling-eye`, `--quirkling-glint`, `--quirkling-accent`, with the config values as fallbacks. A page can switch them for dark mode or a theme without touching the engine.
- **Native:** constants with the same role names.
- The eye colour SHOULD contrast with the body colour by at least 3:1 (WCAG 1.4.11). (`resolve()` will enforce this from spec 0.2.)

*v0.1 note:* light and dark values per role, DTCG colour tokens and palette presets are planned for spec 0.2.

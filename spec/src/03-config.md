## 3. Config and resolve() {#config}

### 3.1 Config {#config-file}

A config is a **sparse** JSON object (file name `quirkling.json`). Every key is optional; a missing key takes its default. Schema: `schema/config.v1.json`, served next to this document (§1.1).

<!-- table:config -->

- `spec`: the spec version the config targets, `"major.minor"`.
- `name`: used in the accessible label (§12) and export file names.
- `behavior`: switches for follow (§9.4), blinking (§6.6), scare (§9.5) and idle sleep (§9.7). *v0.1 note: this group is a stand-in for the `personality` group planned for spec 0.2.*

### 3.2 Instance options {#options}

These belong to one mascot instance, not to the shared config:

| option | default | meaning |
|---|---|---|
| `seed` | 1 | PRNG seed (§2.4) |
| `expr` | `"neutral"` | base expression (§7.2); an unknown name means `"neutral"` |
| `loop` | null | start in a loop: `"loading"` or `"thinking"` (§6.9) |
| `interactive` | false | accept `enter`, `leave`, `down`, `up` and `cancel` events and key clicks (§9.1, §9.6). Off by default: a mascot is passive and decorative (§12) unless the host opts in |
| `peek` | false | duck less when scared (the mascot peeks from an edge, §8.4) |
| `reducedMotion` | false | §11 |
| `hostSize` | 100 | the rendered width of the 100 u box, in host px (§9.1) |

### 3.3 resolve() {#resolve}

`resolve(config) → {resolved, adjusted, warnings, errors}` turns a sparse config into a **ResolvedConfig**: fully populated, with every value valid. It never throws. Every formula in this spec reads the ResolvedConfig only. `create` MUST refuse a config whose `errors` is not empty (§5.3); `setConfig` ignores such a change (§9.8).

JSON types here are null, boolean, number, string, array and object; integers and fractions are both number. Each adjustment is `{path, from, to, rule}`: `from` is the value before the rule and `to` the value after it. A path can appear twice (for example "integer", then "range"). Colours are matched case-insensitively and kept verbatim. If `config` itself is not an object, `resolve` adds the error `config must be an object` and resolves `{}`.

1. **Version.** If `spec` is present (any value, including null) and is not a string matching `^\d+\.\d+$`, add the error `spec must be a 'major.minor' string`. Else, if its major (the digits before the dot) differs from the engine's, compared as text rather than as a number (so `00.1` has major `00`, which differs from `0`), add the error `spec <v> has a different major version than <engine>`, with `<v>` the config's string verbatim and `<engine>` the engine's version, for example `spec 1.0 has a different major version than 0.1`. Errors are reported; the result is still produced.
2. **Start** from the defaults (§3.1).
3. **Overlay** the config. For each top-level key except `$schema` and `spec`, in the order the keys appear in the config:
   - unknown key → warning `unknown key: <key>`, skip;
   - the default is an object but the value isn't (null and arrays included) → adjustment `{path, from, to: default, rule: "type"}`, where `to` is the whole default object for that key, for example `{"glint": false}` for `extras`; skip, so none of its nested keys are checked;
   - otherwise, for each nested key in order: unknown → warning `unknown key: <key>.<sub>`; a different JSON type than the default, or a non-finite number → adjustment with rule `"type"`, keep the default; else take the value.
   - a top-level scalar with the wrong type → adjustment with rule `"type"`.

   "Order" is the order of the keys in the config's JSON text, at both levels. One exception follows JavaScript, whose objects list integer-like keys (`"0"`, `"7"`, `"42"`: canonical integers below 2³² − 1) first, in ascending numeric order, and the other keys in text order; the reference engine walks keys that way. No key defined in §3.1 is integer-like, so the exception only changes the order of `unknown key` warnings, and no vector depends on it.
4. **Integers.** `behavior.idleMs` that is not an integer is rounded (JavaScript `Math.round`: half up) with rule `"integer"`.
5. **Ranges.** Each number in the ranges table is clamped into its range, with rule `"range"`.
6. **Enums.** `eyes.shape` outside its values becomes the default, with rule `"enum"`.
7. **Colours.** A colour that is not `#rgb`, `#rrggbb` or `#rrggbbaa` becomes the default, with rule `"color"`.
8. **Derived values.** `resolved.spec` is the engine's version; `resolved.springs` copies the spring sets from `constants.json` (§6.2).

`adjusted` lists adjustments in the order the steps above produce them: step 3 in config order, then steps 4–7, each walking its paths in this order:

<!-- table:resolveOrder -->

**Messages.** Implementations MUST produce these strings exactly (conformance compares them):

| list | message | when |
|---|---|---|
| errors | `config must be an object` | `config` is not a JSON object (null and arrays included) |
| errors | `spec must be a 'major.minor' string` | step 1 |
| errors | `spec <v> has a different major version than <engine>` | step 1 |
| warnings | `unknown key: <key>` | step 3, unknown top-level key |
| warnings | `unknown key: <key>.<sub>` | step 3, unknown nested key |

There are no other messages. `errors` holds at most one entry (a non-object config resolves `{}`, which has no `spec`); `warnings` follow config order.

```example id=resolve-001 kind=resolve features=[resolve]
{"config": {"body": {"aspect": 3}, "eyes": {"shape": "star", "size": "big"}, "hat": true}}
---
{
  "resolved": {
    "spec": "0.1",
    "name": "Quirkling",
    "body": {"roundness":0.5,"aspect":1,"wobble":0},
    "eyes": {"shape":"tall","size":0.19,"spacing":0.44,"height":0.43,"pupils":false},
    "color": {"body":"#2256F2","eye":"#FFFFFF","glint":"#FFB800","accent":"#8D8A84"},
    "extras": {"glint":false},
    "behavior": {"follow":true,"blink":true,"scare":true,"sleepy":false,"idleMs":20000},
    "springs": {"body":{"k":380,"c":20},"eye":{"k":620,"c":34},"gaze":{"k":200,"c":24},"soft":{"k":140,"c":18}}
  },
  "adjusted": [
    {"path":"eyes.size","from":"big","to":0.19,"rule":"type"},
    {"path":"body.aspect","from":3,"to":1,"rule":"range"},
    {"path":"eyes.shape","from":"star","to":"tall","rule":"enum"}
  ],
  "warnings": ["unknown key: hat"],
  "errors": []
}
```

*v0.1 note:* containment, eye-separation and favicon-legibility clamps, `extends` and presets are planned for spec 0.2. Until then, configs at the edge of the ranges can place the eyes outside the body.

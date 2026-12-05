## 12. Accessibility {#a11y}

This chapter is a checklist; it is not tested by traces. An implementation claiming L4 MUST meet every item.

1. A non-interactive mascot (the default, §3.2) is **decorative**: hidden from assistive technology (`aria-hidden="true"`, or the platform equivalent).
2. An interactive mascot is a **button**: focusable, with role button and an accessible name. The default name is `"<name>. Press to make it hop."` with `name` from the config; the host MUST allow overriding it.
3. Enter activates on keydown and Space on keyup, and key repeat is ignored (§9.6). The host prevents the page from scrolling on Space.
4. Focus is visible: the host shows a focus ring around the mascot.
5. The mascot doesn't announce its mood. Announcing state (loading, error) is the host app's job, for example with `aria-busy` or a live region next to the mascot.
6. Reduced motion is respected (§11), following the platform setting unless the user overrides it.
7. No information is conveyed by the mascot alone; its moods decorate states the app already shows.
8. Pointer interactions have keyboard equivalents for the click. The long press has none in v0.1 (it is decorative).

**One click per press (web).** The engine decides clicks (§9.6), so a host takes them only from the engine and never also from the platform's `click` event. Forward `pointerdown`/`pointerup` as `down`/`up`, and Enter and Space as `key` events (Enter on keydown, Space on keydown and keyup), calling `preventDefault()` on those key events. That also stops the page scrolling on Space and, if the host element is a native `<button>`, stops it synthesising a `click` from the key. Then ignore `click` entirely. The reference site does this on an element with `role="button"` and `tabindex="0"`.

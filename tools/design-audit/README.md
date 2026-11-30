# design-audit

Rendered design measurements for this site, run in headless Chrome against a local HTTP server.

    python3 tools/design-audit/audit.py            # 19 states -> $TMPDIR/design-audit-out/report.json
    python3 tools/design-audit/audit.py --shots    # 12 states -> $TMPDIR/design-audit-out/shots/*.png

Run from anywhere; paths are resolved relative to the repo. Env overrides: `CHROME_BIN` (default `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`), `AUDIT_PORT` (default 8765), `AUDIT_OUT`.

What each mode gives you:

- **measure (default)** — for every viewport and open-window state: viewport/env facts, base typography and colour, per-role contrast ratios, the CSSOM scan (rule count, `:hover` selectors, `iconHover`, defined and undefined custom properties), an affordance probe (which `:hover` rules actually match a desktop icon — `iconHoverRules` — plus that icon's cursor and computed transition), type-scale census, colour census, icon raster sizes, window geometry and content clipping, title-bar control sizes, mobile hit targets under 44 px, contact-form field inventory, font metrics (`document.fonts` + canvas `actualBoundingBox*`), and heading/alt-text counts. One JSON object per state.
- **--shots** — PNGs only (12 states), with the report harness left out so no `<pre>` payload appears in the image. Phone and landscape states render inside a same-origin iframe at device DPR 2, because desktop Chrome will not open a window narrower than ~500 px; desktop states are captured directly at their exact size.

Notes:

- The CSSOM scan can only read same-origin rules (203 of them from `styles.css`); cross-origin sheets such as 98.css are listed under `css.blocked`. Read those by downloading the file.
- A `#open=<name>` hash in the driven URL asks `inject-helpers.js` to click the matching `data-window` icon (or the Start button for `start`) 120 ms after `load`, so states open through the site's own handlers; the applied hash is echoed in `stateApplied`, and it happens once, on load, in both modes (a second click would toggle the window shut).
- A `#hover=<selector>` hash reproduces a hover state that headless Chrome cannot produce without a pointer: `syntheticHover()` takes the matched `:hover` rule’s own declarations out of the CSSOM and re-applies them inline as `!important`, so the site’s CSS stays the only source of values. No pointer event occurs; the report records what was applied in `hoverRow` — resolved foreground/background, ratio, rect and the inline declaration text.
- Measurement mode frames every state in a same-origin iframe sized to the target viewport, not only the phones: `--window-size` sets the outer window and `--dump-dom` keeps ~87 px of it for window chrome, so unframed desktop states laid out ~87 px shorter than the same state under `--screenshot`. `env.vw`/`env.vh` are therefore the layout viewport, and report and screenshots agree.
- Temporary `_audit*` pages are PID-suffixed and removed in a `finally` block; concurrent runs on different `AUDIT_PORT`s do not collide.

Findings and their evidence: see `DESIGN_AUDIT.md` in the repo root.

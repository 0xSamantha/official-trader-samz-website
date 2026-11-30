# Design audit — November 29, 2026

Rendered design QA of the retro desktop, measured rather than eyeballed. Every number below comes from the live page in headless Chrome at a real HTTP origin: computed styles, CSSOM rules, element rectangles, canvas font metrics and screenshots. Nothing here is inferred from reading the source alone, and no site file was changed to produce it. PROJECT_AUDIT.md recorded that rendered visual QA was not possible at the time; this audit closes that gap for the current checkout.

Three findings — P1, P2 and P9 — were fixed in `styles.css` after this audit was measured. Each carries a **Fixed** note with the post-fix reading from a second run of the same harness, and its main text is kept as the pre-fix record, so `styles.css` line references cite the pre-fix file.

## How it was measured, and how to re-run it

The harness lives in `tools/design-audit/` and is repo-relative, so it runs from a clean clone:

    python3 tools/design-audit/audit.py            # 19 states -> $TMPDIR/design-audit-out/report.json
    python3 tools/design-audit/audit.py --shots    # 12 states -> $TMPDIR/design-audit-out/shots/*.png

`audit.py` serves the repo over HTTP (CSSOM and font measurement need an origin), writes a PID-suffixed copy of `index.html` with `inject-helpers.js` / `inject-report.js` appended, drives `--headless=new` Chrome with `--virtual-time-budget`, and deletes the temporary pages on exit. `CHROME_BIN`, `AUDIT_PORT` and `AUDIT_OUT` override the defaults. Screenshot mode omits `inject-report.js`, so the report payload never appears in a shot. Every state — not only the phone widths, which desktop Chrome refuses to open below ~500 px — is measured inside a same-origin iframe sized exactly to the viewport under test, because `--window-size` sets the *outer* window and `--dump-dom` mode reserves ~87 px of it for window chrome: an unframed 1440×900 state laid out at 1440×813 while `--screenshot` laid the same state out at the full 900, so report and screenshots disagreed on every height-derived number. With the frame, `env.vw`/`env.vh` in the report *are* the layout viewport (1440×900, 1024×768, 390×844 …) and the two modes agree; the figures below come from that corrected run.

Coverage: 1440×900, 1280×800, 1024×768, 768×1024, 390×844, 320×568, 844×390, plus open-window states for Start menu, About, Contact and User-Ready Projects at 1440, 1024 and 390, and one Start menu with its About Me row in the site's own `:hover` declarations (`#open=start&hover=…`). Session states are produced by dispatching a real click on the site's own Start button or on the `data-window` icon (index.html:37, 103, 317), so every measurement runs the visitor's code path rather than a hand-built DOM. `inject-helpers.js` applies the hash for both modes and records it in `stateApplied`, so a shot shows the same state the report measured. The type and colour censuses are sums over the 19 state objects in `report.json`, not single-state readings.

## What holds up (measured)

- Text contrast passes AA everywhere it was sampled. Lowest of ten resolved roles is 4.77:1 (white desktop labels on teal); window body and project copy 8.74–15.91:1; the Start button 11.54:1.
- No horizontal scrolling at any tested viewport — `document.scrollWidth` equals the viewport width at 1440, 1280, 1024, 768, 390, 320 and 844×390.
- All 17 desktop labels fit their 80×100 cells in the 3-column grid; zero overflow across every state.
- All eight window controls rendered at 1440 across the three open windows carry `aria-label` (Minimize, Maximize, Close, Help) — 21 across all states, none unlabelled; 49 images, none missing `alt`, 20 correctly decorative with empty `alt`.
- The Start menu fits every viewport: 200 px wide, 18 items at 34 px, 625 px tall at 390×844 without scrolling. It only becomes a scroll area in 844×390 landscape, where it is capped at 340 px.
- `prefers-reduced-motion` is honoured, a visible `:focus-visible` ring is declared, and the contact form uses real `<label for>` pairs (index.html:508, 512, 525) with no placeholder-only fields.

## P1. Start-menu hover and Shut Down hover render white-on-silver (invisible)

**Fixed.** `--window-header: #000080` is now declared in `:root` (styles.css:12) — the value `.window-header` had hard-coded. Re-measured with the same harness, `desktop-1440-start-hover` reports `hoverRow` `#ffffff` on `#000080`, ratio **16.01**, and `css.undefinedVars` is empty. The text below is the pre-fix reading.

`.start-menu a:hover` (styles.css:638-641) and `.shut-down-option:hover` (styles.css:669-672) both declare `background-color: var(--window-header); color: white;`. `--window-header` was never defined: `:root` (styles.css:8-13) declared four tokens, none of them this one, and 98.css declares none at all — checked by fetching `98.css@0.1.21/dist/98.css` directly (26,848 bytes, zero `--*` declarations, zero `var()` references), which the page cannot do itself because the sheet is cross-origin. The scan of the same-origin CSSOM listed it as the only reference without a declaration: `css.undefinedVars: [{name: "--window-header", usedIn: ".shut-down-dialog .window-header"}]`.

Proven in-page rather than assumed: a probe element with `background-color: var(--probe-never-defined)` computes to `rgba(0, 0, 0, 0)` while its `color` still applies, because an invalid-at-computed-value-time custom property leaves the declaration unset and the `color` declaration untouched. So the hovered row keeps the menu's silver (`--window-bg` #c0c0c0) and turns its text white: 1.82:1. The `desktop-1440-start-hover` state puts that row into the rule and reads it back: `hoverRow` resolves foreground `#ffffff` on background `#c0c0c0`, ratio 1.82, with the copied declaration still reading `background-color: var(--window-header) !important`. Its screenshot agrees pixel for pixel — across the row’s 120×24 label band (x 40–160, y 380–404, inside the rect x2 y373 w196 h34 that the report records) the background stays #c0c0c0 (2687 plain, 2698 hovered out of 2880 sampled pixels; the difference is glyph antialiasing) while the ink flips from 110 black pixels to 105 white ones, leaving none black. `.shut-down-dialog .window-header` (styles.css:699) references the same token but matches nothing — the dialog uses a 98.css `.title-bar` (index.html:581) — so a third consumer is dead code as well.

The intended value was recorded in the codebase: `.window-header` (then styles.css:225-226) was navy #000080 — the value now declared in `:root`, and the one the re-measurement reads back at 16.01:1 for white text.

Fix (one line, applied):

    :root {
        --windows-bg: #008080;
        --window-bg: #c0c0c0;
        --text-color: #000000;
        --window-header: #000080;   /* .start-menu a:hover, .shut-down-option:hover */
        --start-menu-width: 200px;
    }

## P2. The Shut Down dialog ships a red debug outline

**Fixed.** The `outline` declaration is deleted (was styles.css:695). The dialog now declares border, shadow, size and `max-height` only, and the report's `affordance.focusRule` is unchanged — still `a:focus-visible, button:focus-visible`, `#000080`, 3.35:1 — so keyboard focus never depended on the red ring.

styles.css:695 sets `outline: 3px solid red` on `.shut-down-dialog`, inside the rule that also declares its border, shadow, size and `max-height`. A 300 px box with a 3 px red ring around it is visible the moment the Start menu's Shut Down option is used. The only other `outline` declarations in the stylesheet are `outline: none` at styles.css:516 and the focus ring at styles.css:1277.

Fix: delete line 695. If the ring was meant to be a focus indicator, reuse the existing pattern — `a:focus-visible, button:focus-visible { outline: 2px dotted #000080; outline-offset: 3px }` already exists and measures 3.35:1 against the teal desktop, above the 3:1 non-text minimum.

## P3. 98.css is loaded last and silently overrules three site declarations

index.html:26-27 loads `styles.css` and then `https://unpkg.com/98.css`. That order is deliberate (DESIGN.md:5), but three of its side effects are measurable and unrecorded:

1. Base typography. styles.css:21-24 sets `body { font-family: 'VT323', monospace; color: var(--text-color) }`; 98.css sets `body { font-family: Arial; color: #222; font-size: 12px }` in a sheet that loads afterwards, so the computed body is Arial 12px / #222222. `--text-color` (#000) therefore only controls the 28 elements that re-declare it: the desktop-1440 colour census counts 137 elements computing #222222 and 28 computing #000000. Two blacks and two base fonts on one surface, with the token appearing to work because nothing errors.
2. Field height. `.form-group input { height: 30px }` (styles.css:414-416) is beaten by 98.css `input[type=text], input[type=email], … { height: 21px }` — equal specificity, later sheet. The contact fields measure 1047×21 at 1440 and 344×21 at 390, not 30 tall.
3. Label size. `.form-group label` (styles.css:398-402) never sets a size, so 98.css `label, legend, …, textarea { font-size: 11px }` supplies it: all four labels measure 11 px VT323, whose canvas ascent is 6.2 px (P7).

A fourth, quieter edge: the version is not pinned. The header comment in styles.css:2 documents "98.css v0.1.20", while the unversioned URL in index.html:27 resolved to `98.css@0.1.21/dist/98.css` when this audit was taken. The CSS being delivered is already not the CSS the comment claims.

Fix — pick one and write it down:

- Keep the order and re-assert with higher specificity: `html body { font-family: 'VT323', monospace; color: var(--text-color) }` and `.form-group input[type=text], .form-group input[type=email] { height: 30px }`; or
- Move the 98.css `<link>` above styles.css so the site's own base rules win — smaller diff, but it also changes what 98.css currently wins on purpose (title-bar text metrics, control chrome), so it needs a visual pass.

Then pin the URL (`https://unpkg.com/98.css@0.1.21/dist/98.css`) and update the styles.css:2 comment to match.

## P4. Nineteen About links fall back to browser blue

The About window's learning resources (CryptoZombies, sol.pg, freeCodeCamp Web3, OpenZeppelin, Solana, Alchemy University, ethereum.org, …) are `<a>` elements with no author `color`, so they compute to the UA default `rgb(0, 0, 255)` — nineteen of them, in every state. Against silver that is 4.72:1: legible, but it is hyperlink blue sitting next to the site's #000080 navy accents and its measured 12-colour palette.

Fix: decide link colour once, and let the existing magenta do the visited work:

    a { color: #000080; }
    a:visited { color: #6d2060; }

## P5. Hit targets are sized for a 1998 mouse, including on phones

Measured at 390×844 with a window open: title-bar buttons 16×14 with 9 px glyphs (styles.css:167-170), About tab links 36×12 and 53×12 inside 48×26 `li` rows, "Open Project" links 100×28, "← Projects" 75×23, taskbar buttons 160×28, Start 75×32. The same 16×14 controls measure identically at 1440×900 — the phone inherits the desktop's mouse geometry exactly. WCAG 2.2 SC 2.5.8 (AA) asks for 24×24 CSS px; the window controls and the tab links miss even that, and nothing except the desktop icons reaches 44 px.

Fix, scoped so the desktop keeps its proportions:

    @media (max-width: 768px) {
        .title-bar-controls button { min-width: 32px; min-height: 28px; }
        menu[role="tablist"] li[role="tab"] a { display: flex; align-items: center; min-height: 32px; padding: 0 8px; }
        .taskbar-button, .start-menu a { min-height: 40px; }
    }

## P6. One window hides a fifth of its content behind an inner scrollbar, and widths are unshared

At 1440×900, User-Ready Projects opens at 600×810 with `content.clientHeight` 780 against `scrollHeight` 983 — 203 px, a fifth of the window’s content, sits behind an inner scrollbar inside a window that already fits the viewport. It is the only window that clips in any of the 19 measured states: Contact reads 560/560 at 1440, 581/581 at 1024×768 and 623/623 at 390, and About has no scroll area at all.

Contact’s escape at 1024×768 is zero-slack rather than comfortable. `.window-content` is capped by `max-height: calc(100vh - 120px) !important` (styles.css:212), so its 581 px of content only fits while the layout viewport stays 701 px or taller — below that the same inner scrollbar appears with no markup change.

Widths are ad hoc per window — About 400, User-Ready 600, Contact 1077 at 1440 and 1004 at 1024 — with no shared token, so each breakpoint is a separate coincidence.

At 390 the same window’s content box measures 1100 px inside a 772 px window with no inner scrollbar at all (1100 client / 1100 scroll in the report); what the phone does with that overflow was recorded but not scored.

Fix: one width token, and let the tall windows breathe:

    :root { --window-w: min(760px, calc(100vw - 32px)); }
    .window { width: var(--window-w); }
    .window .window-content { max-height: calc(100dvh - 140px); }

The existing `.window.large` / `.window.compact` modifiers (styles.css:215-223) already express this intent; they are simply not what the windows use.

## P7. Sixteen type specs across three families, and the pixel voice is optically too small

Census over all states, counting visible text-bearing elements: VT323 at 11/12/14/15/16 px (14 px dominating at 318 instances), Arial at 12/14/16/18/32/40 px plus bold 16/32/40, Pixelated MS Sans Serif at 11 px and bold 11/16 px. Sixteen distinct specs. In the Contact window an Arial 40 px bold `h2` sits under an 11 px bold title bar; project headings are Arial 16 px bold; requirements are Arial 12 px.

Why the shell reads smaller than it measures: VT323's ink is fractionally Arial's at the same nominal size. Canvas `actualBoundingBoxAscent` gives 7.8 px for 14 px VT323 against 10.0 px for 14 px Arial (6.2 vs 7.9 at 11 px, 6.7 vs 8.6 at 12 px). A 14 px desktop label is optically about an 11 px Arial label, so the shell's own voice is 3–4 px smaller than the copy it frames.

Fix: keep the three families but rebalance by ink, not by number — VT323 up one step where it labels (12→14, 14→16 on `.icon span`), and cap in-window headings at 24 px so the frame stays the loudest element. DESIGN.md:5 already assigns VT323 to labels and headings and Arial to long copy; the two were matched by font-size instead of optical size.

## P8. Six icons are upscaled 1.5× and one is downscaled 25×

17 desktop icons, all rendered into a 48 px box (styles.css:62-67). Ten are exact — SVG or 48 px PNG at 48 px. Six are 32 px PNGs stretched to 48 (`mail-sent.png`, `audio-visualizer.png`, `terminal.png` and others), so they are bilinear-smoothed while their neighbours stay crisp. One (`dbd-toolkit-lossless.png`, 1254 px natural) is squeezed to 0.04× — a 1254 px source doing a 48 px job. No `image-rendering` is declared, so the six get browser smoothing rather than the pixel-grid alignment the rest of the desktop has.

Fix: ship 96 px (or 192 px @2x) sources for those six, export `dbd-toolkit-lossless.png` at 96 px, then add

    .icon img, .project-card img { image-rendering: pixelated; }

only once the sources are integer multiples — before that it would turn blur into aliasing.

## P9. Dead class vocabulary: the desktop icons have no hover state at all

**Fixed, and so was the probe that found it.** `.icon:hover` and `.icon:focus-visible` now fill with `var(--window-header)` (styles.css:82-93); the hover half sits behind `@media (hover: hover)` so a tap on a touch screen cannot leave an icon stuck in its fill, and no new outline was added: the icons are `<a class="icon">` (index.html:34), so the global `a:focus-visible` ring already matches them and the fill is the only thing being added. Re-measured: `css.iconHover` is `true`, `css.hoverSelectors` reads `.icon:hover, .subject-btn:hover, .submit-btn:hover, .start-menu a:hover, .shut-down-option:hover`, `affordance.iconHoverRules` resolves to `[{selector: ".icon:hover", css: "background-color: var(--window-header);"}]`, and `rulesTotal` drops 203 → 197 after the dead rules were deleted. **Correction:** the original `affordance.iconHasHoverRule` probe was `!!document.querySelector('.folder-icon')` — an element-existence test, not a hover-rule test. It reached the right conclusion for the wrong reason and could never have detected a real `.icon:hover`; it now strips `:hover` from each selector and matches the remainder against the live icon, and agrees with `css.iconHover`.

The stylesheet carries a second, unused set of names: `.window-header` (styles.css:225-241), `.subwindow-header` (260-268, 279-299) and `.folder-icon` / `.folder-icon:hover` / `.folder-icon img` (338-351). None of them appears in index.html — the live markup uses `.window`, `.title-bar` and `.icon` — so the icon hover rule targets a class that does not exist. The consequences are visible: the CSSOM scan finds five `:hover` rules in 203 same-origin rules and not one of them applies to `.icon`; the probe confirms `iconHasHoverRule === false` while `cursor` is `pointer`, and the computed `transition` is still the initial `all 0s ease 0s` because nothing ever changes to animate. The desktop's primary control shows a pointer but gives no feedback, and only keyboard users get the `:focus-visible` ring.

Fix (applied): retarget the rule that was meant to do this. The dotted `outline` in the first draft was dropped on purpose — an outline on `.icon` would have hijacked the `focusRule` reading (it resolves to the global `a:focus-visible` ring, 3.35:1), and the audit would then have been measuring its own suggestion:

    @media (hover: hover) {
        .icon:hover {
            background-color: var(--window-header);
        }
    }

    .icon:focus-visible {
        background-color: var(--window-header);
    }

The `@media` gate keeps a tap on a touch screen from leaving an icon in its hover fill. `.window-header` / `.subwindow-header` / `.folder-icon*` and the dead `.shut-down-dialog .window-header` are deleted, and `var(--window-header)` survives at four use sites: the two menu hover rules above plus these two.

## Two signals investigated and dismissed

- "The pixel font 404s, so 98.css falls back to Arial." False. 98.css loads from `https://unpkg.com/98.css`, which redirects to `…/98.css@0.1.21/dist/98.css`, and the `@font-face` URLs resolve against that redirected base, where both `ms_sans_serif.woff2` and `ms_sans_serif_bold.woff2` return 200 (they 404 only if resolved against the pre-redirect URL). In-page: `document.fonts` reports the bold face `loaded`, and canvas `measureText('Shut Down Windows')` at 11 px gives 94.29 px for the pixel family against 101.49 px for Arial — different widths, so the pixel face is what renders. Only the 400 weight is `unloaded`, simply because nothing on the page asks for it.
- "Title bars have 1.82:1 contrast." Withdrawn. `.title-bar` paints a 98.css gradient (`rgb(0,0,128)` → `rgb(16,132,208)`) with `background-color: transparent`, so a flat ratio computed from `backgroundColor` is meaningless. White title text on that gradient passes; the measurement is recorded as `ratio: null` with the gradient noted instead.

## Appendix: the numbers behind the findings

Contrast (desktop-1440, resolved colours, ten roles with a resolvable background): white desktop label on #008080 4.77 · window body #222222 on #c0c0c0 8.74 · taskbar clock 8.74 · Start button 11.54 · Start-menu item 11.54 · project card heading/body/requirements on #ffffff 15.91 · card link 11.54 · form label 8.74. Focus ring #000080 on teal 3.35. The eleventh sampled role, title-bar text, sits on the 98.css gradient and is recorded as `ratio: null`.

Window geometry (x = an inner scrollbar is present): About 400×563 at 1440 and at 1024 · Contact 1077×590 at 1440 (560/560), 1004×611 at 1024 (581/581), 374×653 at 390 (623/623) · User-Ready Projects 600×810 at 1440 (780/983 x), 374×772 at 390 (1100/1100, no inner scrollbar).

Colour census (desktop-1440): 12 foreground colours, 6 backgrounds. #222222 ×137, #ffffff ×32, #000000 ×28, #6d2060 ×21, #0000ff ×19 (UA link blue), #800080 ×10, #ff2d92 ×7, #000080 ×3, #808080 ×3. Backgrounds: #c0c0c0 ×77, #ffffff ×13, #fff0f8 ×5, #000000 ×2.

Start menu: 200 px wide, 18 items, rows 34 px, 12 px VT323, 24 px icons — 625 px tall at 390×844, 340 px (scrolling) at 844×390.

Post-fix run (all 19 states, same harness, `css` block from `desktop-1440`): hover row 1.82 → **16.01** · `css.undefinedVars` `[--window-header]` → `[]` · `css.iconHover` `false` → `true` · `css.rulesTotal` 203 → 197 · `definedVars` 4 → 5. Nothing regressed: no horizontal scroll in any state, the lowest role contrast is still the white desktop label on teal at 4.77, and the one clipped window is unchanged — User-Ready Projects at 600×810, 983 px of content in 780 px.

## Limits of this audit

Headless Chrome only — no Firefox, Safari, real devices, or real pointer input; the hover state in P1 was reproduced by copying the site's own matched `:hover` declaration text onto the row as inline `!important` (`#hover=`), because headless Chrome cannot be given a pointer position over CSS `:hover` — the pixels are the site's declarations, but no pointer event ever occurred, and the screenshots use `--hide-scrollbars`, so scrollbar rendering itself was not judged. The CSSOM scan can only read same-origin rules (203 from styles.css), so every 98.css declaration quoted here was verified by downloading that file rather than read from the live sheet. Deep-link states cover Start menu, About, Contact and User-Ready Projects; window dragging, minimise/maximise behaviour, the visit counter backend, the Formspree endpoint and the production host were not exercised. Contrast figures are computed from resolved colours, not sampled from pixels. No site file was modified for this audit, and no deployment was performed.

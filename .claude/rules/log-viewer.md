---
paths:
  - 'log-viewer/**'
---

# log-viewer rules

Webview UI.

## Boundary

- Never import `vscode` or anything from `lana/`. Message passing only.

## Performance

- Parse + render: `<5MB` in `<1s`, `10MB` in `<3s`, `20MB+` in `<5s`. Benchmark on `sample-app/` logs.
- Nothing synchronous over 50ms. Show progress over 100ms.
- Be fast and never block.
- Keep memory low, even at the cost of speed.
- Weigh that trade in every change, and measure it.

## Components

Lit. Public API is `@property`, internal state is `@state`, styles are `static styles`.

- Behaviour that needs setup and teardown — a `window` or `document` listener, a `ResizeObserver`,
  a media query, a timer — goes in a reactive controller. Do not copy a
  `connectedCallback`/`disconnectedCallback` pair between components.
  `components/categoryTime.ts` is the example.
- An object or array `@property` takes a `hasChanged`. Without one, a new reference renders again
  for the same data.
- A switch between two complex subtrees takes `cache()`, so the tab you return to keeps its DOM.
- `title` is tooltip text only: `features/app/TooltipController.ts` shows every `title` on hover.
  Name a data property `heading` or `label`.
- An event is `composed` only when it must leave the component. A grid event bubbles in one shadow
  root and is heard on `renderRoot`; `show-tab` and `lv-find*` are app-wide and go through
  `document`. `composed` on the first kind leaks an internal event.

## Theme

- The panel is never re-created, so a theme switch is observed at runtime. HTML re-themes through
  `--vscode-*`; canvas does not — read colours via `themeObserver.on(…)` and repaint, never
  re-initialise the renderer.
- Check every change in a light and a dark theme.

## Appearance

- Write no literal colour, radius, space, shadow or border width. Use a `--lana-*` token, or the
  `--vscode-*` var the value comes from, and convert the literals in the code you touch.
- Make it a token when the role is in three or more files, is ours (`--lana-space-*`,
  `--lana-pane-min`), is a chain, `calc` or `color-mix`, or the var ships in no stable VS Code
  (`cornerRadius-*`, `spacing-size*`, `strokeThickness`). Otherwise use the var directly.
- New tokens go in `styles/tokens.css` as `var(--vscode-…, <literal>)`; the literal is what a host
  outside VS Code gets. Never end a chain in `transparent` — the value is then defined but invisible,
  and no consumer fallback can fire.
- Never define or override a `--vscode-*` name — an override is global to the webview. Exception:
  skinning a `vscode-elements` component; scope it to that element, never `:host` or `:root`.
- Write no literal font size or family. Take a step from the ramp in `styles/tokens.css`
  (`--lana-text-*`, `--lana-text-meta` for header metadata) and a family from `--lana-font-mono` or
  `--lana-font-ui`. Code-shaped text takes no size of its own: it inherits the surface that holds
  it, so nothing in the webview follows the reader's `editor.fontSize`.
- Mono is for text whose alignment carries meaning — stacks, code, log text. Prose takes the UI font.
- An all-caps run takes `--lana-text-caps` and `--lana-text-caps-tracking`, one step down: every
  glyph reaches cap height, so caps read a size larger.
- Two type exemptions: a PIXI `fontSize` is a number and cannot read a var, and the codicon rules in
  `components/grid/AppGrid.ts` size a glyph box, not text.
- Data palettes stay literal: they show meaning, not chrome (`timeline/themes/Themes.ts`,
  `metric-strip/metric-strip-colors.ts`).
- A component naming a token must carry the tokens: `globalStyles`, or `tokenStyles`
  (`styles/tokens.styles.ts`) without it. The document copy is only a fallback it inherits.

## Key paths

`features/timeline/` (the pixi.js chart is `optimised/`, which carries its own `AGENTS.md`) ·
`core/messaging/VSCodeExtensionMessenger.ts` · `core/theme/ThemeObserver.ts` · `styles/tokens.css` ·
`components/` · `components/grid/` · `grid/`

The parser is the `@apexdevtools/apex-log-parser` package, pinned in `log-viewer/package.json`,
`lana/package.json` and the root. A bump must change all three.

## Testing

- Features and fixes ship with tests. Log format coverage lives in the parser's own suite.
- A test that needs a DOM is named `*.dom.test.ts`. It runs in jsdom; the other tests run in Node.
- Node tests share one module cache across files (`isolate: false`). A module keeps the
  dependencies it loaded with, so a `vi.mock` in one node test can miss, or leak into, another.
  Mock only modules that no other node test loads.

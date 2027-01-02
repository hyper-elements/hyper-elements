# AGENTS.md: Hyper Elements

Guidance for contributors and coding agents working in this repository. `CONTRIBUTING.md` covers setup and the
pull request process; `packages/internal/core/README.md` explains the writers and how to add an element.

## What this project is

A pnpm monorepo of React components that render to email-safe HTML (tables for Outlook and Gmail), responsive web
HTML, print HTML, PDFs and images. A design is written once in JSX; its root decides the output.

## Commands

```bash
pnpm install          # Install all dependencies
pnpm build            # Build the packages in packages/ (core, then react, then migrate, email-clients, cli and lint)
pnpm test             # Run every package's unit tests (Vitest)
pnpm test:coverage    # The same, with coverage
```

Per package:

```bash
cd packages/react && pnpm test -- --watch                 # Watch mode
cd packages/react && pnpm storybook                       # Storybook dev server
pnpm --filter @hyper-elements/react typecheck             # Type contract (also core's and migrate's `typecheck`)
UPDATE_REFERENCE=1 pnpm --filter @hyper-elements/react test reference   # Rewrite GUIDE.md, REFERENCE.md and the skill
pnpm --filter @hyper-elements/website generate            # Re-render the website's examples (needs `pnpm build`)
```

Local development uses the Node version in `.nvmrc`; CI runs Node 20.

## Pull requests

The rules are in `CONTRIBUTING.md`, under "Pull Requests", and the code is held to its "Code Standards". In short:

- A PR for each template merges soonest: one that's ready doesn't wait on one that needs changes.
- A new element, prop, output or package, or a change to the API or the builder design, needs an issue that a
  maintainer agreed to before the code.
- A fix comes with a test that fails without it. Run `pnpm build && pnpm test`, and for a template the commands in
  `CONTRIBUTING.md`.
- Regenerate generated files instead of editing them. A change users will notice gets an entry under "Unreleased" in
  the package's `CHANGELOG.md` (core's in `packages/react/CHANGELOG.md`).
- Write the description under the headings of `.github/PULL_REQUEST_TEMPLATE.md` (What and why, Kind, How I checked
  it, Checklist), and fill them in. `gh pr create --body` doesn't add the template for you.

## Commits

- Don't add a `Co-Authored-By:` trailer for an AI agent or tool (Claude Code, Codex, Cursor, Copilot and the like) to
  a commit, a merge commit or a squash-merge message, even where the tool adds one by default. Say that an AI agent
  helped in the pull request, with the last box of the template's checklist.

## Layout

`packages/` holds what's published to npm. `packages/internal/` holds workspace packages that never are: they're bundled
into the published ones (tsup's `noExternal`), so nobody installs them.

| Path | Package | Published | Purpose |
|------|---------|-----------|---------|
| `packages/react` | `@hyper-elements/react` | Yes | The elements and `render()` (main entry); the builder adapter (`/builder`); what each root takes and what a design holds, as data (`/inspect`: `describeElements({ root })`, `inspect()`); a `Document` as a PDF with react-pdf (`/pdf`: `renderPdf()`) and a `Canvas` as PNG or SVG with Satori and resvg (`/image`: `renderImage()`; `/image/browser` the same in a browser, an ES module only, with resvg's WebAssembly build in place of its Node addon, `loadResvg()`, in `src/image/browser/`, built by its own tsup entry so Node's bundles don't change); templates, reusable designs with guardrails (`/template`: `template()`, `field.image()`, `check()`, values files; `src/template/`), which a design uses as its root (`<Newsletter … />`, handed to the template by the collecting render, `collectTemplate()` in `src/primitives/collect.tsx`). The PDF and image engines are optional peer dependencies, imported only by their own entries: `dist/primitives.js` imports neither. |
| `packages/migrate` | `@hyper-elements/migrate` | Yes | The `npx @hyper-elements/migrate` CLI: converts React Email templates (`src/react-email/`, API at `@hyper-elements/migrate/react-email`) and Unlayer Elements templates (`--from unlayer-elements`: the command in `src/legacy/`, the codemod in `src/convert/elements/`, API at `@hyper-elements/migrate/elements`), checks each against its original and writes a report; `compare` checks a template migrated by hand. What the converters share is in `src/convert/` (the Elements tree, the report, the TSX printer, the content check). Fidelity benchmark in `bench/`, results in `FIDELITY.md`. |
| `packages/email-clients` | `@hyper-elements/email-clients` | Yes | The email client checks, as a plugin (`emailClients()`, `src/plugin.ts`; the checks from caniemail's tables in `src/checks.ts`, `src/html.ts` and `src/limits.ts`, held to the tables by `test/caniemail.test.ts`), and `renderInEmailClients()`: an Email as classic Outlook, Outlook.com, Gmail and Apple Mail draw it, one self-contained HTML preview file per email client. `renderInEmailClients()` also takes any HTML email as a string (`src/html-input.ts`), which loads neither core nor React: core is loaded only for a design (`loadCore()` in `src/core.ts`, `require()` in the CommonJS build and `import()` in the ES module one, so a caller's `ElementsError` is its own core's), and the peers are optional (`test/node-import.test.ts` and `scripts/pack-check.mjs` hold it to that). Previews of HTML are approximate where the models are weak on HTML Elements didn't write (`APPROXIMATE_FOR_HTML`). Their `diagnostics` are `documentNotes()` (`src/html.ts`, each finding with its line), and the models' captured checks on HTML (`check({ html })`, models 1.8.0) where the installed models have them, over the HTML with its comments and scripts blanked (`blankUnread()`); the plugin and `renderInEmailClients(html)` load the models for their checks with `src/load-models.ts`. Designs and HTML write previews with `src/previews.ts`. Builds on core's public API only (the plugin API and `render()`'s `blockMap`), loaded as a namespace with a version check (`src/core.ts`); core is a peer, left external. The models of the clients, and the checks only captures found, are `@hyper-elements/email-client-models` (a dependency, closed, loaded with a dynamic `import()`): its WebAssembly runs the captured checks in Node and, as a script of its own, the previews. None of the models, their calibration or captured rules go in this repository. |
| `packages/lint` | `@hyper-elements/lint` | Yes | The lint plugin (`lint()`, `src/index.ts`): what makes an Email or a Page hard to read (links, alternate text, contrast, text size, headings, language, merge syntax), as diagnostics `email/lint-<rule>` and `page/lint-<rule>`. `lintHtml()` (`@hyper-elements/lint/html`, `src/html.ts`) runs the rules HTML can show on any HTML email, as `lint/<rule>` with a line and column; an `Html` block's markup gets them too. HTML is read by the package's own tokenizer (`src/tokenize.ts`: linear, never throws, Outlook's conditional comments skipped). One registry of rules (`src/rules.ts`), from which `/docs/lint`'s sections are written (`test/docs.test.ts`). It reads the laid-out tree a plugin is handed in one pass (`src/tree.ts`): what's shown, the text's size and what's behind it at desktop and phone width, as the writers write them. It imports nothing at run time (Elements' types only), so any copy of it runs with any 0.4 Elements; `test/__baseline__/` records its findings on the gallery and stress designs (`UPDATE_LINT_BASELINE=1` rewrites them). |
| `packages/cli` | `@hyper-elements/cli` | Yes | The `hyper-elements` command: `render`, `check`, `outline`, `preview`, `inspect` and `describe` of designs, `design new` and `design set` of values files, `template extract` of a design into a template (`src/commands/extract.ts`, a codemod on the design's source with TypeScript's API, in the parent) (and `migrate`, which runs `@hyper-elements/migrate`), with exit codes 0/1/2 and `--json` lines. Templates: a values file is checked and expanded into one input per format by the parent (`src/values-files.ts`); the child reads it against its template, checks it, and runs the command on the snapshot `check()` returns, measuring a Canvas with `layoutImage()` and `checkLayout()` (`src/commands/template.ts`); `design` runs in the parent (`src/commands/design.ts`), which alone writes the file. Agent code (slot modules, TSX template designs) runs only in capture children (`src/capture.ts`, `runCapture()` in `src/run.ts`), which reply only with captures; a template child loads only the template, and with `hyperElements.templates` (`src/trust.ts`) its load guard (`src/guard.ts`, `src/guard-hooks.ts`, `src/guard-rules.ts`) refuses any file outside the list and installed packages. `preview`'s browser is `src/preview/browser.ts`, the only module that imports `playwright-core` (its own entry, loaded only for `--findings`, `--screenshots` and `--install-browser`), and `--serve`'s server `src/preview/serve.ts`. `src/bin.ts` checks the runtime (Node 20.6+, Bun 1.3+); `src/run.ts` (the parent) finds the inputs, groups them by package and tsconfig, runs each group in a child process (`src/child.ts`, `child_process.fork()`) and alone writes files and stdout. A child loads each design through a loader module written beside it (`src/loader-module.ts`), so Elements, React, email-clients and lint come from where the design's own imports do (lint falls back to the CLI's own copy, `src/lint.ts`, with a `cli/lint-copy` note; its options, `hyperElements.lint` in the nearest package.json, are shape-checked by `src/lint-config.ts`); it counts React copies (`src/react-copies.ts`), and a watchdog thread (`src/watchdog.ts`) ends it if the parent dies. Destinations are checked before anything runs (`src/destinations.ts`). It bundles nothing of Elements or React: they're the project's. Its tests (`test/`) run the built CLI as a child process on Node and again on Bun. |
| `packages/internal/template-loader` | `@hyper-elements/template-loader` | No (bundled into migrate and cli) | What loading a design needs with no resolution policy of its own: `projectTsconfig()`, `walk()`, `defaultExport()`, `templateComponent()`, `guard()`. The CLI reaches it by path (`tsconfig.json` paths, tsup and Vitest aliases), so its published manifest names no private package. |
| `packages/internal/core` | `@hyper-elements/core` | No (bundled into react) | The design tree (internal), element definitions, value kinds, validation, custom elements, layout, and the writers: `src/writers/` (web HTML, email HTML, print HTML, plain text), `src/pdf/` and `src/image/` (a Document or Canvas as data to draw, with one adapter file per engine; entries `./pdf` and `./image`). Framework-neutral apart from those two. |
| `apps/website` | `@hyper-elements/website` | No | hyperelements.dev, an Astro site. Its previews are real output from `scripts/generate.mjs`, committed; see `apps/website/README.md`. Its `/playground` runs the engine in the visitor's browser, bundled from `packages/*/src` (`scripts/playground-runtime.mjs`): a Node-only import added to the main, PDF, image, email-clients or lint entries needs a stand-in in `apps/website/playground/sandbox/shims/`. The code runs in a sandbox; `apps/website/playground/README.md` says how. Its `/tools/open-graph-image-generator` draws the Canvas templates in `apps/website/examples/og-image/` in a worker bundled the same way (`apps/website/README.md`). `/templates` draws the image templates' designs (`templates/images/`) in the visitor's browser the same way (`src/gallery/worker.ts`). |
| `templates/` | `@hyper-elements/templates-folder` | No | The website's templates: each a `template()` (`/template`) in a folder for its output, `<emails|pages|documents|images>/<name>/template.tsx`, with two or more designs made from it in `designs/` (`<Newsletter … />`, written for the template's default brand, its links on that brand's site). A template is made from a brand: it exports `<name>(brand)` (camel case), which returns the `template()`, and that template in its default brand as its default export (a sample brand, or a recreation's company's, from `_brands/` or `_companies/`). What's the same every send is locked and what changes is a field, with lengths that fit and patterns (no years in dates); a newsletter's header and footer are fields and its body a `field.slot` of allowed elements styled with the brand's tokens. Rules: lint's (emails and pages), the root's core checks, and links on `brand.links.domains`. `meta` in `template.tsx` holds `author` and a recreation's `recreates` (the company, what it rebuilds, the original). `_brand.ts` is the `Brand` type and the token contract; the sample brands are `_brands/` (invented only, one declaration of literals each), their fonts and images `_assets/`. `_test/render.test.tsx` checks each template's example and designs by its rules in every sample brand (and a recreation's company's), each design's links moved to that brand's site (`_scripts/links.ts`), and renders them; `_scripts/single-file.ts` writes a template's copyable files for a brand (one file, or the template beside its `brand.ts` and designs), which `_test/single-file.test.tsx` typechecks and renders. `hyperElements.templates` in `templates/package.json` lets the CLI check and describe them. Tested against the built packages (`pnpm build` first); `README.md` is generated (`pnpm --filter ./templates readme`). |
| `benchmark/` | `@hyper-elements/agent-benchmark` | No | The agent benchmark: how long a coding agent takes to write a correct email or image with Hyper Elements and with other tools. Its own npm package, outside the pnpm workspace; see `benchmark/README.md`. |
| `examples/` | | No | `demo` (`@hyper-elements/example-demo`, the showcase app), `content-workflows` (email, JSON and PDF recipes; tested in CI), `react-email-in-editor`, `nextjs-app-router` |
| `skills/hyper-elements/SKILL.md` | | | The agent skill for writing designs, generated from the element definitions like `GUIDE.md` |
| `skills/brand-templates/` | | | The agent skill for designs made from templates, and for writing templates: hand-written, its commands and its `example.tsx` held to the CLI by `packages/cli/test/skill.test.ts` |
| `tests/` | | No | Consumer apps that install the packed package (see Testing) |

## Design structure

```
Email / Page / Document / Canvas   (the root: which output render() writes)
  └─ Section                       (a band across the window, optional)
      └─ Row                       (its Columns side by side, stacked on phones)
          └─ Column                (its children stacked)
              └─ Heading / Text / Button / Image / …   (text runs inside: Span, Link, LineBreak, MergeTag)
```

A root, a `Section` and a `Column` stack what they hold. Styles go in `style` (typed; a number is px), phone styles
in its `mobile` block and hover styles in its `hover` block: `style={{ padding: 24, mobile: { padding: 16 } }}`. The
conditions are one list in `packages/internal/core/src/conditions.ts`, each with its support per output. A Page's phone width is
its `breakpoints={{ mobile }}` (480px where it isn't set); an Email's is its width + 20px. There are no margins: space
between blocks is the parent's `gap`. On a Page, `Box` (any element, from an allowlist) and the page styles (Decision 5
of the themes and pages plan: display, grid, flex, position, backgrounds, effects; `roots: ["Page"]` in `styles.ts`)
write CSS's own layout, and length styles also take rem, em, viewport units and calc() (a style's `pageKind`). A page
style is written after its writer's declarations; the resolver models flex rows and grids at the Page's base window
and leaves a size that depends on content unknown (`null`). Every
element and prop is listed in `packages/react/GUIDE.md` and `REFERENCE.md`, which `src/primitives/reference.ts`
writes from the definitions. Don't edit them by hand.

A root's `theme` (`defineTheme()`) is merged into each node when the design is read (`packages/internal/core/src/theme.ts`):
roles (the tokens a definition's `roles` names), its element's defaults (by one prop's value with `by`), its
`variant`s, the named styles in `style.apply`, then its own style, and tokens resolved where they're used, against the
theme with each enclosing scope's `tokens` (Section, Row, Column, Grid) over it. The first read moves the theme to
`ElementsDocument.theme` with `merged: true`; a document with it isn't merged again (a top-level `theme` without it is
a design's, read as its root's), and expansion reads what a custom element
renders against the environment where it is.

## Elements

Elements aren't hand-written. Each is a definition in `packages/internal/core/src/components.ts` (props, styles, children,
targets, support per output, editors), and `packages/react/src/primitives/components.tsx` makes a React component of
each, so its prop types come from the same definition that validates them. `defineElement()`
(`packages/react/src/primitives/custom.tsx`) makes a custom element from them.

## Rendering pipeline

```
JSX
  → one React render collects the design (packages/react/src/primitives/collect.tsx): each element records its
    props and renders markers around its children; React renders everything else (user components, hooks, Context,
    Fragments)
  → packages/internal/core validates it (expanding custom elements) and lays it out (each block's width)
  → the writers in packages/internal/core/src/writers write the root's output: email, page or print HTML, and plain text
```

- `render(design, { blockMap: true })` also returns `blocks`, each block's UTF-8 offset in the HTML, for tools that
  preview a design, whatever its root (`packages/internal/core/src/writers/shared/block-map.ts`, used by the email and
  page writers): marks written in as the HTML is, then taken out, so the HTML is the same bytes (`block-map.test.tsx`
  checks it over the examples and generated designs of every root). A Document's header and footer have an entry on
  each page.
- `snapshot(element, { fragments, bind, preflight })` (`src/primitives/snapshot.ts`) collects a design once and captures
  it as inert plain data, which every entry point takes in place of an element without collecting again; slots' content
  is captured on its own (`captureFragment()`), spliced in at `slotMark()`, and seen by a preflight before anything is
  read. Templates' `check()` returns its snapshots. Kinds and `defineElement()` definitions are frozen, and own their data.
- `render()` is async and rejects with an `ElementsError` listing the design's problems. `validate()` checks
  without rendering, `outline()` prints the laid-out design. A component that is async or suspends is an error
  (`jsx/async`).
- The collecting render uses a react-dom module that isn't currently rendering (`src/utils/server-renderer.ts`), so
  an app's own server render can render a design and keep calling hooks afterwards.
- The stack of collecting renders and the render counter behind each render's nonce are shared by every copy of
  Elements in a process through `Symbol.for` (`src/utils/collect.ts`), not React context, so rendering works in
  Server Components.

## Dependencies

- The published package has no dependencies. React and react-dom are peers; react-pdf, Satori and resvg are optional
  peers; `packages/internal/core` is bundled in (tsup's `noExternal`).
- Don't add `@unlayer/exporters` back. HTML comes from `packages/internal/core/src/writers` and each builder tool's defaults
  from `packages/react/src/builder/tool-defaults.ts`. CI fails if a bundle imports it.

## Key files

| File | Purpose |
|------|---------|
| `packages/react/src/primitives/index.ts` | The main entry: the elements, `defineElement()`, `render()`, `validate()`, `outline()`, `prepare()` |
| `packages/internal/core/src/components.ts` | Element definitions |
| `packages/internal/core/src/plugins.ts` | Plugins: what a package outside core adds to `validate()` and `render()` (`check` on a frozen copy of the laid-out tree, `checkOutput` on the written HTML), and how core checks, maps and merges what they return. Email client checks are a plugin, `@hyper-elements/email-clients`; core has none of its own |
| `packages/internal/core/src/writers/{email,page}/` | One writer per element per output (`Button.tsx`, `Row.tsx`, …), in a JSX that writes strings (`packages/internal/core/src/writers/jsx.ts`, no React); each output's document shell is its `index.tsx` |
| `packages/internal/core/src/resolve.ts` | Layout: the width of every block, which every output reads |
| `packages/internal/core/src/theme.ts` | Themes: reading one, token environments and scopes, and merging a theme into a node's style |
| `packages/internal/core/src/css-kinds.ts` | A Page's CSS values: the kinds of its page styles (lengths in rem, em and calc(), grid tracks, gradients, shadows, transforms, filters), each read into terms and checked, and lengths evaluated to px for layout |
| `packages/internal/core/src/css-serialize.ts` | Writing page styles: after each writer's own declarations (`withPageStyles()` in `writers/page/index.tsx`), values as written |
| `packages/react/src/utils/` | The collecting render: `collect.ts`, `server-renderer.ts`, `render-scope.ts` |
| `packages/react/src/builder/` | `/builder`. `toDesign()` writes a design as a builder design, the Unlayer builder's design JSON (`raise.ts` and `tools.ts` build rows, columns and blocks; `design.ts` writes them over each tool's defaults, matching what Unlayer Elements 0.2's `renderToJson()` wrote). `fromDesign()` reads one back (`read.ts`, `rows.ts`, `blocks.ts`, `read-values.ts`, `read-runs.ts`, `lexical.ts`). It imports only its own files, the main entry's and React (`imports.test.ts`). `manifest.ts` lists every hidden property (a style or prop with no field in its tool) and the builder's own keys; a test holds `toDesign()` to it. |
| `packages/react/src/builder/tool-defaults.ts` | Each tool's default values and the design's schema version, in the editor's key order |

## Testing

Unit tests are Vitest files next to the code (`name.test.ts(x)`), plus `packages/react/test/` and
`packages/*/test/`. Notable suites:

- **Elements**: `packages/react/src/primitives/` (`template`, `custom`, `content`, `reference` tests);
  `types.test-d.tsx` is the type contract that `pnpm typecheck` checks.
- **Generated docs**: `reference.test.tsx` fails if `GUIDE.md`, `REFERENCE.md` or `skills/hyper-elements/SKILL.md`
  differ from what the definitions write, or if the README's design is out of date. It also checks REFERENCE.md says the same roots as `describeElements()`.
- **Support per output**: `packages/internal/core/test/writers/support.test.ts`. Every style and prop declares how each
  output shows it, must change the output or give a diagnostic (nothing dropped silently), and every declared limit
  is reported by `validate()`.
- **Hostile inputs**: `src/regression/hostile-input.test.tsx`. Markup in every user-facing value, in every root,
  must add no element or attribute (including inside Outlook's conditional comments), and the builder design no
  markup where the builder reads HTML.
- **Compatibility baseline**: `src/regression/cross-format-compatibility.test.tsx`. What existing designs give, recorded
  in `src/regression/__compat__/`: every gallery and stress design (the screen ones as an Email and a Page) and
  designs with their own elements, as HTML, plain text, class names, diagnostics, outline, builder design, and a
  Document's PDF or a Canvas's image as drawn; each saved builder design read back; each entry's exports. A change
  meant to change one rewrites it on purpose (`UPDATE_COMPAT=1 pnpm --filter @hyper-elements/react test cross-format`)
  and says why.
- **Render isolation**: `src/regression/render-isolation.test.tsx`. No render leaks into the next, the same input
  gives the same output, and a render reads no random numbers or the date (Next.js Cache Components fail a build on
  one).
- **Renders inside renders**: `src/utils/nested-renders.test.tsx`, `src/regression/edge-cases.test.tsx`,
  `src/regression/client-render.test.tsx`, `src/utils/react-server-react.test.tsx`; `src/regression/node-exit.test.ts`
  checks the built entries exit Node on React 18 and 19, load only react-dom/server, and use no `import.meta` or
  computed `require`.
- **Node environment**: `packages/react/src/node-import.test.ts`. The main entry and `/builder` import and render with
  no browser API, and each entry's types resolve under every `moduleResolution`.
- **PDF and image**: `packages/react/test/pdf/` and `test/image/` run in Node (the PDF read back with pdf.js, the
  image's size and bytes, determinism, diagnostics, one engine import per file). `pnpm --filter @hyper-elements/react
  test:browser` runs `test/*/browser/`: each PDF line starts within a point of Chromium's layout of the same HTML,
  and the image matches Chromium's drawing pixel by pixel, edges aside; `/image/browser`, bundled with the built entries
  for Chromium, draws Node's pixels exactly (`test/image/browser/browser-entry.test.ts`).
- **Consumer apps** (`tests/`, install the packed package): `nextjs-integration` (Next.js 15, Turbopack; a route
  handler, a Server Component and an edge route, checked by `verify.mjs`), `next14-integration` (Next.js 14,
  React 18), `next16-integration` (Next.js 16 with Cache Components, prerendered at build), `jest-integration`
  (Jest 30's jsdom environment, React 19), `cli-integration` (the packed CLI and packed react in an app of a pnpm
  workspace, run with `npx` and `bunx --bun`; `CLI_TARBALL=… REACT_TARBALL=… LINT_TARBALL=… node tests/cli-integration/verify.mjs`).
- **Lint** (`packages/lint/test/`): each rule fires on a design and not on a near miss; `tree.test.tsx` holds the
  tree read at both widths to the cases in `cases.tsx`, which `test:browser` checks against Chromium with every run of
  the gallery and stress designs; the baseline of findings in `test/__baseline__/`; `docs.test.ts` keeps
  `/docs/lint`'s rule sections written from the rules.
- **The CLI** (`packages/cli/test/`): every case runs the built CLI as a child process on Node and again on Bun
  (`--project node`, `--project bun`; Bun is required where `CI` is set), against projects in the temporary folder
  whose `node_modules` link to this repository's packages; `parity.test.ts` renders the compatibility baseline's
  designs on both runtimes and compares the bytes. `pnpm --filter @hyper-elements/cli test:browser`
  (`test/browser/`, needs Playwright's Chromium) runs `preview --findings` in each browser the CLI finds.

Browser gates (need `pnpm build` and `playwright install chromium`):

- **Browser E2E** (`pnpm --filter @hyper-elements/react test:e2e`, `scripts/browser-e2e.mjs`): renders an Email, a
  Page and a Document of the same content from `dist/primitives.js` and checks fourteen things in Chromium, listed at
  the top of the script (zero `<p>` margins, one `<body>`, stacking on phones, hover, RTL, a computed-style baseline,
  overflow, preheader, accessibility, image sizes, CSS parsing, print, row padding, phone settings, locked blocks).
  Includes a negative control. Regenerate the baseline on purpose with `UPDATE_E2E_BASELINE=1 pnpm test:e2e`.
- **Browser runtime** (`test:browser-runtime`): bundles the entries and renders inside Chromium with no `process`
  global.
- **Layout** (`pnpm --filter @hyper-elements/core test:browser`, `packages/internal/core/test/browser/`): every
  box's width in Chromium equals the resolver's, as a Page and as an Email (also with its `<style>` removed, as
  Gmail sometimes does), and Rows stack and hidden content hides at phone width.
- **Storybook smoke** (`test-storybook`, or `test-storybook:ci` against the static build): every story paints with no
  console or page errors. Storybook bundles from `src/`.
- **Storybook visual drift** (`test:visual`, after `pnpm build-storybook`): computed styles and text of every story
  at desktop and phone widths against `scripts/storybook-visual-baseline.json`. Regenerate with
  `UPDATE_VISUAL_BASELINE=1 pnpm test:visual`.
- **CSP** (`test:csp`, `scripts/csp-probe.mjs`): imports and renders `dist/primitives.js` and `dist/builder.js` under
  `--disallow-code-generation-from-strings`. Fails if the package evaluates a string.
- **Migration fidelity** (`pnpm --filter @hyper-elements/migrate test:fidelity`, `bench/smoke.ts`): converts
  `test/react-email/fixtures` both ways (codemod and runtime) and compares them with their React Email originals in
  Chromium at 700px and 375px, offline. Fails on lost or added words, links or images, words at another size on
  desktop, or moved words on desktop (and on phones for the fixtures in `PHONE_EXACT`).
- **Migration differential** (`test:differential`): mutates documents with fixed seeds and requires the check to
  fail every pair Chromium shows differently. A false pass is committed as a fixture under
  `test/react-email/differential/`, which the unit tests replay.

The full migration benchmark (`pnpm --filter @hyper-elements/migrate bench`) runs a local, uncommitted 106-template
corpus; results are in `packages/migrate/FIDELITY.md`.

### The migration content check

`packages/migrate/src/convert/cascade.ts` (tests in `test/convert/cascade.test.ts`) reads both documents with a small
CSS cascade and compares each word's size, weight, italics, case, underline, color, background and link target, at
desktop width, at 375px, at any wider breakpoint either side uses (`widerScreens`) and in dark mode where either side
has a `prefers-color-scheme: dark` rule. `geometry.ts` places each word at desktop width without a browser; a word
more than `MOVED_PX` (120px) away fails.

It fails closed:

- A property, visibility or position known on one side only is `unverified`, naming the rule that caused it, and
  the check fails. Unknown on both sides for the same reason (markup kept as it was) passes; a position unknown on
  both sides doesn't.
- CSS it doesn't model is carried as each word's `look` (`StyledDocument.look`): any property not in `MODELED` or
  `INERT` that changes something. Both sides must carry the same. `INERT` lists, with reasons, what can't change the
  words; a property in neither list is in doubt.
- `unmodeled()` in `geometry.ts` makes layouts it doesn't place unknown (grid, multicol, absolute or fixed position,
  wrapping flex, vertical writing, and others).

`checkFails` in `verify.ts` says whether the check found anything. The CLI's policy: `contentProblems()` (words,
links or images lost or added on any screen, preview text shown in the email, blocks the editor wouldn't get,
flipped boolean props that fail, content the original shows or hides by its props that the codemod drops, and
words added or hidden by CSS the check doesn't read) marks a template `✗` and exits 2. `lookProblems()` (styles,
positions, the look, what it can't read, phone styles applied at another breakpoint than Elements' 480px) lists it
as "looks different". Every template is written either way; `--strict` refuses to write one with any difference
(`--force` overrides).

## CI gates

`.github/workflows/test.yml` runs five jobs on pull requests to `main` (changes only under `apps/` or `benchmark/`
skip it):

- **Tests** (Node 20 and Bun 1.3): `pnpm build`; typechecks of react, core, migrate, email-clients, cli, lint and the
  template loader; the release script's tests
  (`node --test scripts/release.test.mjs`); bundle budgets (`dist/primitives.js` 569,400 bytes, `dist/builder.js`
  869,200 bytes, `dist/template.js` 108,200 bytes, `dist/inspect.js` 363,900 bytes, email-clients' `dist/index.js` 65,500 bytes, lint's `dist/index.js` 41,500 bytes and `dist/html.js` 22,700 bytes, unminified ESM; raise one on purpose and say what grew);
  no bundle imports `@unlayer/exporters`; `/inspect` loads without React (`test:inspect-without-react`); unit tests
  with coverage; the CSP gates (react and email-clients);
  email-clients packed and installed beside the packed core and the models package from npm (`test:pack`); the CLI's
  tests on Node and Bun, and its consumer app (`tests/cli-integration`).
- **CLI on Windows**: the CLI's tests on `windows-latest` with Node 20.
- **Codemod**: `@hyper-elements/migrate`'s tests.
- **Storybook**: smoke test and visual drift.
- **Browser**: the content-workflows example's typecheck and tests; the demo app builds; browser runtime; browser
  E2E; the layout gate; PDF and image against Chromium; the email client previews in Chromium; lint's tree as Chromium shows it; the CLI's previews
  drawn in browsers (on Node and Bun); migration fidelity; migration differential; the Next.js 15, 14 and 16 and
  Jest 30 consumer apps.

`.github/workflows/website.yml` runs on every pull request, one only under `apps/` too: it builds the website and draws
every design of its Open Graph image generator in Chromium (`check:og-image`).

## Review bar for the migration tool

The tool's goal is an editable design with the same content, not pixel parity: every template is written,
content that differs is flagged (`✗`, exit 2), and how it looks is listed ("looks different"). These block a merge
of the converter, the check or the CLI (`packages/migrate`), and of Elements changes made for them:

1. **Elements regressions**: code that rendered with the last release gives a reader something else (words, links,
   images, layout, plain text) or another builder design, and the change isn't a documented difference.
2. **Content the check misses**: it passes a migration whose content a reader gets differently: a word, link, image
   or alt text lost, added or out of order, or shown where the original hides it (or the reverse), on desktop,
   phones, wider screens or in dark mode.
3. **Broken or destructive writes**: the CLI changes a file it wasn't asked to, or one git can't restore (`--write`
   refuses those unless `--allow-dirty`), or writes a migrated template that doesn't compile where the original did.
4. **Wrong exit codes**: a run that skipped a real template, failed, or checked nothing exits `0`.

Not blockers: how a migration looks (a look difference the check misses is a gap worth fixing), a template the
converter can't map (it's kept as HTML that renders as before), a false fail, polish. Each blocker fix comes with a
test that fails without it. A false pass found by `test:differential` is committed as a fixture it replays.

## Common gotchas

- Diagnostic codes starting `email/lint-` and `page/lint-` are `@hyper-elements/lint`'s: nothing else writes one
  (`packages/lint/test/guards.test.tsx` scans core, email-clients and the CLI, and validates the gallery and stress
  designs).
- Styles go in `style={{ … }}`, never as props, and a number is px. There are no margins; use the parent's `gap`.
- An `Image` takes its file's size, `src={{ src, width, height }}`; `style.width` is the size shown.
- `render()` is async (`await render(element)`); `validate()`, `outline()`, `toDesign()` and `fromDesign()` aren't.
- Text goes in `Heading` or `Text`. Markup outside an `Html` block is an error (`jsx/markup`), and so is a component
  that's async or suspends (`jsx/async`).
- `packages/internal/core` is private and bundled into react through tsup's `noExternal`; it's never installed on its own.
- `GUIDE.md`, `REFERENCE.md`, `skills/hyper-elements/SKILL.md` and the website's `src/generated/` are generated.
  Change the source and regenerate.

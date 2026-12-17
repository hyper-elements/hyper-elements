# Contributing to Hyper Elements

Thanks for your interest in contributing! This guide will help you get set up and understand how the project works.

## Prerequisites

- **Node.js** v20+ (CI runs Node 20; `.nvmrc` pins v22 for local dev)
- **pnpm** v9.7+

## Getting Started

```bash
# Clone the repo
git clone https://github.com/hyper-elements/hyper-elements.git
cd hyper-elements

# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test
```

## Project Structure

```
packages/
  react/                 → @hyper-elements/react: the elements and render(), with a Document written as a PDF (/pdf)
                           and a Canvas as PNG or SVG (/image) as entries of their own
  cli/                   → @hyper-elements/cli: the hyper-elements command, which renders, checks and previews designs
  email-clients/         → @hyper-elements/email-clients: the email client checks, and previews of an email as classic
                           Outlook, Outlook.com, Gmail and Apple Mail draw it
  lint/                  → @hyper-elements/lint: the lint plugin, for what makes an email or a page hard to read
  migrate/               → @hyper-elements/migrate: the migration CLI, with the React Email converter (src/react-email/)
                           and what converters share (src/convert/)
  internal/              → Not published: bundled into the packages above
    core/                → Element definitions, validation, layout, and the writers (src/writers/: email, page and
                           print HTML, plain text; src/pdf/ and src/image/: the PDF and image writers, with their own
                           entries); bundled into react
    template-loader/     → What loading a template needs; bundled into migrate and cli
templates/               → The templates, <emails|pages|documents|images>/<name>/, each with its designs
apps/website/            → hyperelements.dev
skills/                  → The agent skills
examples/                → The demo application (demo/) and runnable examples
tests/
  nextjs-integration/    → Integration test with Next.js 15 + Server Components (next14-, next16-, jest-integration/:
                           more consumers)
```

`AGENTS.md`'s "Layout" table says more about each.

## Development Workflow

### Making Changes

1. Create a branch from `main`
2. Make your changes in the appropriate package
3. Run `pnpm build` to verify the build succeeds
4. Run `pnpm test` to ensure tests pass
5. Open a pull request against `main`

### Running Tests

```bash
# Run all tests
pnpm test

# Run tests with coverage
pnpm test:coverage

# Run tests for a single package (faster on low-memory / WSL2 machines)
pnpm --filter @hyper-elements/react test

# Build packages with limited concurrency (prevents resource exhaustion on constrained environments)
pnpm -r --workspace-concurrency=2 build

# Run tests in watch mode (from packages/react)
cd packages/react && pnpm test -- --watch
```

### Storybook

```bash
# Launch Storybook for the React package
cd packages/react && pnpm storybook

# Build and serve the aggregated Storybook hub
pnpm storybook:hub
```

## Architecture Overview

### Elements

The elements are made from their definitions in `packages/internal/core/src/components.ts` (props, styles, children, support
per output, editors): `packages/react/src/primitives/components.tsx` turns each into a React component whose props'
types come from the same definition that validates them. To add an element, define it in core and give each output
a writer (`packages/internal/core/src/writers/{email,page}/`); see `packages/internal/core/README.md`.

### Rendering Pipeline

```
JSX → one React render collects the design (packages/react/src/primitives/collect.tsx)
  → packages/internal/core checks it and lays it out (each block's width)
  → its writers (packages/internal/core/src/writers) write the email, page or print HTML and the plain text
```

`render()` writes the output its root says (`<Email>`, `<Page>`, `<Document>`, `<Canvas>`); `toDesign()` and
`fromDesign()` (`@hyper-elements/react/builder`) take a design to a builder design (the Unlayer builder's design JSON) and back.

### Key Dependencies

The published package has no dependencies of its own: React and react-dom are peers, and the private workspace
package (`packages/internal/core`) is bundled into it. The HTML is written in this repository (`packages/internal/core/src/writers`),
and each builder tool's default values are in `packages/react/src/builder/tool-defaults.ts`.

## Pull Requests

### Before You Start

| What you're sending | What to do first |
|---------------------|------------------|
| A template | Open the PR. |
| A bug fix, a docs fix or another small change | Open the PR, and link the issue if there is one. |
| A new element, prop, output or package, or a change to the API or to the builder design | Open an issue and agree on the shape with a maintainer before you write the code. Say why a custom element (`defineElement()`) or an `Html` block won't do. |

Templates are the fast lane, since they don't change the library. A PR for each template merges soonest: one that's
ready doesn't wait on one that needs changes. Bigger changes need more thought, so expect more than one round of
review.

### What Every PR Needs

- **A description:** what changed, why, and how you checked it. Add a screenshot for anything you can see.
- **Tests.** A fix comes with a test that fails without it, and new behavior with tests of its own.
- **Passing checks:** `pnpm build && pnpm test`.
- **Generated files regenerated, never edited by hand:** `packages/react/GUIDE.md`, `packages/react/REFERENCE.md`,
  `skills/hyper-elements/SKILL.md` and `templates/README.md`. `AGENTS.md` lists the commands.
- **A changelog entry** under "Unreleased" in the package's `CHANGELOG.md`, for a change users will notice. A change
  to core goes in `packages/react/CHANGELOG.md`; `packages/migrate` has none.
- **Nothing extra:** no reformatting, lockfile or CI changes the PR doesn't need. If you raise a bundle budget or
  rewrite a test baseline, say why in the description.

### Templates

A template is a folder, `templates/<emails|pages|documents|images>/<name>/`, with a `template.tsx` and a `designs/`
folder of two or more designs made from it. `templates/README.md` and the templates already there show the shape.

- Export `<name>(brand)`, in camel case, which makes the template from a brand, and make the default export that
  template in a sample brand. Take every color, font, logo and link domain from the brand.
- Lock what stays the same. Make what changes a field, with limits.
- Build it from elements, not `Html` blocks.
- Don't read today's date, and leave years out of dates, so a design reads the same in any year.
- Put your GitHub username in `meta.author` to be credited.
- Make it look finished, something you would send as it is.

Then run these. The last one draws every design in every sample brand, side by side in
`templates/.preview/index.html`: look at each one.

```bash
pnpm build
pnpm --filter ./templates typecheck
pnpm --filter ./templates test
pnpm --filter ./templates readme
pnpm --filter ./templates preview <emails|pages|documents|images>/<name>
```

A PDF template shows there as print HTML. To see its PDFs, run this from `templates/`:

```bash
node ../packages/cli/dist/bin.js render documents/<name>/designs --out .preview/pdf
```

Leave `apps/website/` out of the PR. We update the website's gallery after merging.

### New Elements and Other Bigger Changes

Once the issue is agreed, follow "Adding a component" in `packages/internal/core/README.md`. A new element needs:

- its definition in `packages/internal/core/src/components.ts` (one made of existing elements goes in
  `composites.ts`, as `Menu` and `Social` do);
- for one with markup of its own, a writer for each output it supports, and its plain text;
- its support declared for every output, which `packages/internal/core/test/writers/support.test.ts` checks in the
  HTML outputs (the PDF's and the image's tests are in `packages/react/test/pdf/` and `packages/react/test/image/`);
- where the editor has a matching tool, a builder design that opens as that tool, written over the editor's own
  defaults in `packages/react/src/builder/tool-defaults.ts`;
- tests, stories and the regenerated docs.

### How Review Works

1. Until you've had a PR merged here, CI on a PR from your fork waits until a maintainer approves each run.
2. A maintainer is assigned to the PR and stays with it until it's merged. They review it, and approve it or ask for
   changes.
3. Once they approve it, it goes through QA. We comment on the PR when it reaches QA, and pass on there anything QA
   finds.
4. The maintainer merges it and picks the release with a label: `release:patch` (the default) for fixes,
   `release:minor` for new features, `release:major` for breaking changes.

CI runs the type checks, the tests, the bundle budgets and the browser checks that `AGENTS.md` lists under "CI gates".

## Code Standards

What review holds every change to. Where a test already checks a rule, it's named, and a PR that breaks the rule
fails CI. `AGENTS.md` explains the architecture behind them.

### Architecture

- **Core stays framework-neutral.** `packages/internal/core` imports no React, apart from the PDF and image adapters
  (`src/pdf/react-pdf.tsx`, `src/image/satori.ts`). Its writers write strings, with the JSX in `src/writers/jsx.ts`.
- **Elements come from their definitions** in `packages/internal/core/src/components.ts`. Each element's React
  component, prop types, validation and docs are made from its definition, so none is written by hand.
- **Core writes the HTML,** in `packages/internal/core/src/writers/`. Don't add `@unlayer/exporters` back: CI fails
  if a bundle imports it.
- **`@hyper-elements/react` and `@hyper-elements/lint` have no dependencies.** React and react-dom are Elements'
  peers, and lint's only peer is Elements. The PDF and image engines are optional peers, each imported by one adapter
  file and only from its own entry (`/pdf`, `/image`). The CLI, `@hyper-elements/email-clients` and
  `@hyper-elements/migrate` have dependencies of their own.
- **Packages use each other only as documented:**
  - `/builder` imports only its own files, the main entry's and React (`imports.test.ts`).
  - `@hyper-elements/email-clients` uses only core's public API: the plugin API and `render()`.
  - `@hyper-elements/lint` imports nothing of Elements at run time, only its types. Diagnostic codes starting
    `email/lint-` and `page/lint-` are lint's alone (`guards.test.tsx`).
- **In the CLI,** designs run in child processes, and the parent (`src/run.ts`) alone writes files and stdout. Only
  `src/preview/browser.ts` imports `playwright-core`.
- **The website's playground runs the main, PDF, image, email-clients and lint entries in the browser,** so a
  Node-only import added to one needs a stand-in in `apps/website/playground/sandbox/shims/`.

### Rendering

- **A render is deterministic.** The same input gives the same output. A render reads no date or random number, and
  nothing carries over to the next render (`render-isolation.test.tsx`).
- **It runs anywhere.** No browser API in the main entry or `/builder` (`node-import.test.ts`), no code evaluated from
  strings (the CSP gates), and no `import.meta` or computed `require` in the built entries (`node-exit.test.ts`).
- **A user's values can't add markup.** Markup in a name, a link, an image's text or a language adds no element or
  attribute, in every root, Outlook's conditional comments included (`hostile-input.test.tsx`).
- **Nothing is dropped silently.** Every style and prop declares how each output shows it, and either changes the
  output or gives a diagnostic (`support.test.ts`).
- **A problem a user can hit is a diagnostic:** a stable code (`area/name`), a message that says what's wrong, where
  it is, and a fix where there is one.
- **Existing designs render as before.** A change meant to change the output rewrites the compatibility baseline on
  purpose (`UPDATE_COMPAT=1`), and the PR says why (`cross-format-compatibility.test.tsx`).
- **The builder design matches the editor.** `toDesign()` writes over the editor's own defaults (`tool-defaults.ts`)
  and lists every hidden property in `manifest.ts`. `fromDesign()` reads back what it wrote, and its `report` says
  what it can't.

### Code

- TypeScript in strict mode. The public types are a contract, checked by `types.test-d.tsx` (`pnpm typecheck`).
- Files are `name.ts`, with tests beside them as `name.test.ts(x)` and stories in `*.stories.tsx`.
- New props follow the API's conventions: styles go in `style`, a number is px, phone styles go in its `mobile` block
  and hover styles in its `hover` block, and there are no margins (space comes from the parent's `gap`).
- The bundle budgets in `.github/workflows/test.yml` are raised only on purpose, with what grew.

### Where to Start

| To add | Start with |
|--------|------------|
| An element | "Adding a component" in `packages/internal/core/README.md` |
| A template | "Templates", under "Pull Requests" above |
| A lint rule | `packages/lint/src/rules.ts`, the registry `/docs/lint` is written from. A rule needs a design it fires on and a near miss it doesn't. |
| An email client check | `packages/email-clients/src/checks.ts`, held to caniemail's tables by `test/caniemail.test.ts` |
| A change to the migration tool | `packages/migrate`, and "Review bar for the migration tool" in `AGENTS.md` |

## Questions?

Open an issue or start a discussion on GitHub. To report a security issue, follow [SECURITY.md](SECURITY.md)
instead, so it stays private until there's a fix.

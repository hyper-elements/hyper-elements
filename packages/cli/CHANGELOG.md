# @hyper-elements/cli

## Unreleased

- **A design with errors is checked past them.** With an Elements that leaves out each element with an error and
  checks the rest, `check` lists lint's findings on what's left too, with the `cli/lint-copy` note where the CLI's own
  copy of lint found them. Each diagnostic in `--json` has the `location` and `cause` Elements gives it.
- **An Email's pictures.** A Canvas in an Email (or an `Svg` on its own) is a PNG file the email links to.
  `render --assets-url <url>` links each under the URL and writes it in `<out>/assets/` (or `--assets-dir <dir>`), to
  upload there; without `--assets-url`, such an Email fails with `email/canvas-assets`, one for each picture, at its
  place. `check --rendered` draws them
  (under `--assets-url`, or a stand-in), `preview` writes them in `assets/` beside the previews, which link them there
  (or under its own `--assets-url`), and `dev` serves them. A template's image domains hold `--assets-url`'s host, not
  a stand-in's. They're drawn with the project's `@hyper-elements/react/image`, `satori` and `@resvg/resvg-js`. A
  values file's images, however it writes them (a URL alone, `{ src }`, or with a size), are loaded only from inside
  its project or from the public internet, up to 50 MB each, as sent and decompressed.
- **`describe` lists elements.** ⚠️ With `--json` its list is `elements`, not `components`, whichever Elements the
  project has: a script that reads `components` from it reads `elements` now. An Elements from before
  `describeElements()` is asked with `describeComponents()`, and its list given under the new name in its place. The
  usage and messages say "element" (`hyper-elements describe [Element]`).
- **A design its template refuses isn't told to install the email client checks.** Neither is `design new` or
  `design set`. The note saying where those checks come from (`email/more-checks`) was printed there even with
  `@hyper-elements/email-clients` installed, though nothing in those runs makes the checks.

## 0.2.0

- **Lint**: `check`, `render` and `dev` run `@hyper-elements/lint` on each Email and Page, and `check` runs its HTML
  rules on an HTML email. Its findings are warnings and notes (`email/lint-…`, `page/lint-…`, `lint/…` with a line), so
  exit codes change only past `--max-warnings`. `--no-lint` leaves them out.
- Lint's options are `"hyperElements": { "lint": { … } }` in the nearest `package.json`. A shape lint can't take, or a
  rule, severity or kind the copy of lint that runs doesn't know, exits 2.
- Lint is the project's copy where the template resolves one, else the CLI's own (a dependency), with an `info` note,
  `cli/lint-copy`.
- `dev`'s page links each diagnostic's docs.

## 0.1.0

- `render`, `check`, `outline`, `preview`, `inspect`, `describe`, `dev` and `migrate`, on Node 20.6+ and Bun 1.3+.

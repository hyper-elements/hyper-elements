# @hyper-elements/lint

## Unreleased

- **`lint(options).rules`**: the plugin describes each rule under its options, in the registry's order and frozen: its
  id, the roots it reports under, whether it's `enabled` (false where it's `"off"`, and for `unsubscribe` without
  `kind: "marketing"`), its summary and its fix. `enabled` and the checks read the same settings, so a rule reports
  only where it's enabled. Findings, codes and options are unchanged.
- **`video-title`** reports a Video whose title is empty too (no characters, or only ones that draw nothing), with a
  message of its own.
- Text of only characters with nothing to read is blank by Unicode's own lists: its white space, the characters it
  says to draw nothing for (a zero-width space, a Hangul filler, a variation selector) and the braille pattern of no
  dots. The list was shorter. In HTML, `image-alt`, `heading-empty` and `title` now report a link, a heading and a
  `<title>` of only such characters, as they did one of only zero-width spaces.
- Works with `@hyper-elements/react` 0.4 and 0.5.

## 0.1.0

- **`lint()`**, a plugin for `validate()` and `render()`: 17 rules for what makes an Email or a Page hard to read,
  reported as `email/lint-<rule>` and `page/lint-<rule>` warnings and notes, each with a fix and a link to its docs.
  It reads the laid-out template at desktop and at phone width, as each output writes it.
- **Options**: each rule's severity or `off`, and `kind: "marketing"` for `unsubscribe`. An unknown rule, severity or
  kind throws a `TypeError`.
- **`rules`**: every rule's id, default severity, roots, summary, fix and docs link.
- **`lintHtml()`** (`@hyper-elements/lint/html`): the rules HTML can show, on any HTML email, as `lint/<rule>` with a
  line and column; on a whole document, heading order, one `<h1>`, `lang` and `<title>` too. HTML is read by the
  package's own tokenizer, linear in its length; Outlook's conditional comments are skipped, and a `javascript:` link
  is found however its scheme is disguised with character references. An `Html` block's markup gets the same rules.

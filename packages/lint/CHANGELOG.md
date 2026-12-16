# @hyper-elements/lint

## Unreleased

- **`lint(options).rules`**: the plugin describes each rule under its options, in the registry's order and frozen: its
  id, the roots it reports under, whether it's `enabled` (false where it's `"off"`, and for `unsubscribe` without
  `kind: "marketing"`), its summary and its fix. `enabled` and the checks read the same settings, so a rule reports
  only where it's enabled. Findings, codes and options are unchanged.
- `unsubscribe` counts a `MergeTag` whose `tag` is the service's link to unsubscribe (`[unsubscribe]`, `*|UNSUB|*`),
  as it counts one whose name is, and a tag's words are its text where a rule reads a block's words.
- `text-size` reads a `Span` sized in `em` or `%` of its text's size at that text's size on phones too, as Elements
  writes it there, and a phone size in `em` or `%` of the text's phone size.
- A `TableCell`'s `Text`, `Heading` and `List` blocks are read as blocks of their own, each at its own size and
  color, not as runs of the cell's text, and `merge-syntax` checks their words.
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

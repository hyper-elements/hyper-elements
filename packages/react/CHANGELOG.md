# @hyper-elements/react

Versions before 0.3.0 were published as `@unlayer/react-elements`.

## Unreleased

### Pages: Box and page styles

A `Page` takes CSS's own layout, with typed styles. Templates that use none of it render as they did, byte for byte.

```tsx
<Page width={1200}>
  <Box as="header" style={{ flexDirection: "row", gap: 16, padding: "1rem 2rem", position: "sticky", top: 0 }}>…</Box>
  <Box as="main" style={{ maxWidth: 1200, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(16rem, 1fr))", gap: "1.5rem" }}>…</Box>
</Page>
```

- New: `Box`, a Page's general element, written as the element its `as` names (div, section, header, footer, nav,
  main, article, aside, figure, figcaption, blockquote, address, ul, ol, li). A flex column with its `gap` until its
  styles say otherwise; directly in a Page it spans the window, as a Section does. On a Page only.
- New: page styles, on a Page only, each checked against CSS's syntax for it: layout (`display`, `flexDirection`,
  `flexWrap`, `gridTemplateColumns`, `gridTemplateRows`, `gridTemplateAreas`, `gridAutoFlow`, `rowGap`, `columnGap`,
  `alignContent`, `justifyItems`), place in a flex box or grid (`alignSelf`, `justifySelf`, `order`, `flexGrow`,
  `flexShrink`, `flexBasis`, `gridColumn`, `gridRow`, `gridArea`), size (`minHeight`, `maxHeight`, `aspectRatio`, and
  an Image's `objectFit` and `objectPosition`), position (`position`, `top`, `right`, `bottom`, `left`, `inset`,
  `zIndex`), padding by side, text wrapping (`whiteSpace`, `textOverflow`, `lineClamp`), backgrounds
  (`backgroundImage` with url()s and gradients, `backgroundSize`, `backgroundPosition`, `backgroundRepeat`), borders by
  part and `outline`, and effects (`opacity`, `boxShadow`, `transform`, `transformOrigin`, `transition`, `filter`,
  `backdropFilter`, `mixBlendMode`, `maskImage`, `cursor`, `pointerEvents`). A Box takes every one; Section, Row and
  Column their layout and how they're drawn; Text and Heading their wrapping and how they're drawn; every block its
  place in a flex box or a grid. Under another root a page style is `style/not-supported`.
  A value takes a quote only around a url (`url("…")`), nests functions at most 32 deep, and a grid's lines and
  spans are at most 1000 and its tracks at most 1000: past those it's `style/invalid`. A value read back reads as
  itself.
- New: on a Page, a length style also takes rem, em, %, viewport units and calc(), min(), max() and clamp()
  (`fontSize: "clamp(2rem, 5vw, 3.5rem)"`, `padding: "4rem 1.5rem"`). A value accepted before keeps its meaning and
  output.
- New: `Span as` (strong, em, code, kbd, time, mark, abbr, sup, sub, small, cite, q), on a Page.
  On a Page a Span's `whiteSpace` takes every value CSS has (`nowrap`, `pre`, `pre-line`, `break-spaces`), beside
  `normal` and `pre-wrap`, which every root takes.
- New: a Box takes `tokens`, as a Section, Row, Column and Grid do.
- `prepare()` and `outline()` work out widths in flex rows and grids at the Page's base window (its width, or one
  more than its phone width where that's wider), and `outline()` says "fits its content" where a width depends on the content. `ResolvedText` may hold
  the text metrics as written (`authored`), its numbers being what they come to.
- The builder (`toDesign()`) draws a Box as an HTML block of its own markup, and says which page styles its tools have
  no place for.

### For editors: every problem in one call, where each one is, and an id on every box

- `validate()` checks every stage and returns everything wrong. Before, it stopped at the first stage with an error,
  so a design with a wrong prop had its layout unchecked. An element with an error is left out of the later stages,
  with what's inside it, and a problem that comes only from leaving it out says so in its new `cause`
  (`{ code, path }`, the error it follows from), whichever stage finds it: an email `Layer` without the `Image` whose
  prop is wrong. Plugins' checks (lint's, the email clients') run on what's left, where before they didn't run on a
  design with errors; an error on the root still stops them, and their findings have no `cause`.
- `render()` returns every diagnostic `validate()` gives, in the same order, so one call is enough. A Document's and
  a Canvas's `pdf/unsupported` and `image/unsupported`, which only `validate()` gave, are in `render()`'s too.
- `render(design, { errors: "omit" })` draws a design that has errors: each element with an error is left out, with
  what's inside it, and `omitted` lists them (`path`, `type`, `id`, and the error that left it out as `cause`). The
  errors are in `diagnostics`. On the root, only the value that has an error is left out. Text where an element goes
  (straight in a `Section`) is left out alone too, and isn't in `omitted`, which lists elements. `omitted` has the
  outermost elements only: one with an error inside another that's left out goes with it, its error in `diagnostics`
  (where leaving one out is what gives the one around it its error, both are listed).
  HTML in an element's text (`<Text>Hello <b>you</b></Text>`) leaves out that element, and two custom elements made with
  one type leave out every element of that type; a `snapshot()` of either is written the same way. A design that is a
  template (`template()`) is still rejected whole, for an error in what fills its slots too: its rules are
  checked on the whole design, and one written without a part of it hasn't passed them. Without the option
  (`errors: "throw"`), `render()` still rejects a design with errors.
- Each diagnostic has a `location` beside `path`: the element's `indexes`, counting children as the design gives
  them, the custom elements' renders it's in (`within`), and the `key` and `property` it's about (a style key with a
  dot in it, `"a.b"`, is one step). Paths count children as given in every stage, as reading did: a blank or a `null`
  before an element no longer moves the paths of its layout's or its output's diagnostics. In JSX a `null`, `false` or
  blank, and each text beside another, counts too, as does what's in a list or a Fragment, each in its place; what a
  component of your own renders counts as rendered, nothing where it renders nothing. `renderPdf()`'s and `renderImage()`'s findings are at the same
  places, with a `location`. HTML in an element's text (`jsx/markup`) is at the element, no longer at `jsx`.
- A diagnostic is at the entry its author wrote. A token a root's format sets that doesn't resolve is at
  `root.theme.formats.page.colors.muted`, not `root.theme.colors.muted`, and a style that uses it has a `cause`
  pointing there; so does a token that refers to it, and a style that uses one whose own value
  isn't one a theme takes. An attribute a `Link` can't write is at its own key,
  `props.attrs.href`.
- `captureFragment()` also takes data, `{ type, props, children }` or a list of them, as an editor holds a design,
  and gives the capture JSX gives: text joined, blanks dropped, `id`, `style` and `hidden` out of props, an `Html`
  block's text as its markup, `Document.Page` as a `DocumentPage`. A node may have its own keys (`id`, `style`, …) beside its
  type, as a capture's nodes do, so those can be captured again. Where joining or dropping moved a child, the capture
  keeps where it was given (`given`), so diagnostics, their `location` and `inspect()` count children as the data gave
  them, in the content and in what follows it in the design. JSX inside data (`[<Text>a</Text>]`) is a `TypeError` that
  says where it is and to put the elements in a Fragment, and so is a node whose `type` isn't text.
- A fragment deeper than 64 levels is `fragment/too-deep` and one over 8 MiB is `fragment/too-large`, where both
  were `jsx/fragment`. The depth's message names the fragment, not the whole path to the limit. `readFragment()` throws
  them; `captureFragment()` of data past a limit captures nothing (`aborted`) and has the error in its `diagnostics`.
- Every element that draws a box writes its `id` there. The root's goes on its own box, not on `<body>`, which some
  email clients drop: an Email's on the article that holds it, a Page's, a Document's and a Canvas's on their
  `<main>`. A `MergeTag` and a `PageNumber` with an id are in a span that has it (without one they're written as
  before), and an email `Layer`'s `Image` has its id on the cell it's the background of. A custom element's render
  gets its `id` (`context.id`), which goes on the outer box of what it renders; before, it was left out. **Breaking**
  for CSS and links that use an id the render gives that box, where the element has one too: the render's is left out,
  with an `id/dropped` note, so they go to the element's id. In an Email, a `Canvas` and an `Svg` are pictures: their own
  id is written, and what's inside them has none in the HTML.
- `render()`'s `blockMap` has an entry for each of those, at the element its id is on: the root, merge tags and page
  numbers with ids, an `Svg`'s shapes and groups, and an email `Layer`'s `Image`. An Email `Section`'s entry is at its
  cell, which has its id, rather than its row.
- `toDesign()` writes the root's id as the builder body's, and `fromDesign()` reads it back. Before, `report` said the
  body's id was left out. The root's id is one no row, column or tool is numbered as, and where an element has the id
  every builder body has (`u_body`), the body takes `u_body_2`. A body's id that a row, column or block has too stays
  theirs, and `report` says so. `fromDesign()` gives the root that id only where
  something refers to it and nothing else in the design has it, so a link to `#u_body` still goes to the element an
  author gave it to, in a design saved before too.
- `describeElements()` says more of what the library does, as data: `limits` (a fragment's depth and size, each with
  its code), `names` (what an `id` and a custom element's type accept), `tags` and `rootTags` (`Document.Page` is a
  `DocumentPage`, and which tag is which root), `papers` (each size's physical size and its pixels), `phones` (an
  Email's phone styles end at its width plus 20, a Page's breakpoint is 480), and each length property's `units` and
  what a bare number is (`bare`). Each element says whether it draws a `box`: a `LineBreak` and a `PageBreak` don't.
- `describeElements()` and the `/inspect` entry load without React, and under the `react-server` condition: a bundle
  that imports only `describeElements()` holds no React. `inspect()` of JSX uses the main entry's collecting render,
  where the main entry is loaded; a snapshot needs nothing else.

### More of a builder design, in Elements

- A `List` takes a `marker`, as CSS's `list-style-type`: `disc`, `circle`, `square`, `decimal`, `lower-alpha`,
  `upper-alpha`, `lower-roman`, `upper-roman` or `lower-greek` (its type's, disc or decimal, where it isn't set). It
  takes a `dir` too: an `rtl` List has its markers on the right, in every root. An Email writes each marker as text
  (a symbol, or a number in its style), which every client draws, classic Outlook included, and puts an rtl List's
  markers on the right in a table that runs left to right, so a client that ignores a table's direction draws them
  there too. Plain text numbers in the marker's style ("iv. ") and dashes a symbol. `fromDesign()` reads a list's
  marker style and direction into them, where it made the tool an `Html` block, and `toDesign()` writes them back. A
  list or an item that's `ltr` inside `rtl` text keeps its direction, and each item its alignment, which `toDesign()`
  left out. It says an item's `id` and phone styles, and a nested list's, are left out, where `report` said nothing.
- A `MergeTag` takes a `tag`, in place of a `name`: the tag in the sending service's own syntax, with its fallback or
  filters (`{{ name | default: "friend" }}`, `*|FNAME|*`, `%%name%%`, `[unsubscribe]`). An Email writes it as it is,
  whatever the render's `mergeTag` syntax, and so does its plain text; a Page, a Document and an image write it as
  text. A tag can't hold markup: a `<` that starts a tag (`<b`, `</`, `<!`, `<?`), a `<` last, or a NUL character is
  `prop/invalid`, so a design can't add an element through one (`{% if x < 5 %}` and `x<5` are fine). A `MergeTag`
  takes a `name` or a `tag`: neither is `prop/required`, both `prop/invalid`. `fromDesign()` reads the editor's merge
  tag in another syntax, or with a fallback or filters, and a `{{ … }}` with them typed as text, into a `tag`, where it
  read the first as its text and made the tool an `Html` block for the second (`report` said "an email service's tag,
  kept as written"). `toDesign()` writes a tag back as the editor's merge tag. Only a tag in a text's words is read
  so: a text with one with quotes in a link's URL, or one longer than a `MergeTag` takes, is still an `Html` block that
  keeps it as written, and the same characters typed beside an editor's merge tag are text. `report` says where a
  button's, an image's, a menu item's or a table cell's link has a tag Elements writes escaped.
- A block, a `Row` and a `Section` take a `displayCondition`, `{ before, after, label?, description?, type? }`: in an
  Email, the sending service's tags around it (`{% if vip %}` and `{% endif %}`), written as they are around
  everything the Email writes for it, in its HTML and its plain text, and never read. A Section's go around a table
  of its own and a Row's columns' around Outlook's cell, so a browser keeps them where they're written. They can't
  hold markup (`displayCondition/invalid`, as a `MergeTag`'s tag can't). `label`, `description` and `type` are an
  editor's, never written. A Page, a Document and a Canvas leave it out, with a `displayCondition/not-written`
  warning; in text, on a list item or on a root it's `displayCondition/not-here`. A custom element takes one, around
  what it renders and that one's own. `outline()` shows an Email's by its label, else its tag, and a `MergeTag`'s tag
  as it's written. `fromDesign()` reads a row's and a tool's display condition onto what it reads them as (a row's on
  its Section or Row, else on a `Section` around its blocks; a tool's on its block, else on a `Column` around its
  paragraphs), where `report` said it was shown to everyone; one holding markup is still left out, and said.
  `toDesign()` writes them back on the row and the tool, one inside another nested. The builder has none on a column, so
  a `Column`'s goes on each of its blocks, and `report` says where its box is still shown. Two nested are one condition
  in the builder where `fromDesign()` reads it back, with at most 2,000 characters before and after. Longer ones stay
  apart: one on the row and one on the block, or, where the builder has no place for both, the inner one in the markup
  of an `Html` block, which `report` names.
- A `Span` takes `textShadow`, `whiteSpace` (`"normal"` or `"pre-wrap"`), more attributes in `attrs` (a class, a
  `data-` attribute, as a `Link` does), and a `fontSize` in `em` or `%` of the text around it (`"1.5em"`, `"150%"`),
  on phones too. A Page writes the size as it's given, so it follows its text's size on phones; an Email writes it in
  px, worked out from its text's size and its text's phone size, which every client draws. `toDesign()` writes one
  inside another as the two multiplied, as the editor has no run in a run. An Email writes pre-wrap's
  spaces as non-breaking ones and its line breaks as `<br>` (classic Outlook reads no `white-space`), and a tab as
  itself, which a client that reads `white-space` shows. A PDF draws no text shadow and says so
  (`pdf/unsupported`); an image draws it. `fromDesign()` reads them from a run's style and from the editor's node of
  a pasted element with a class or `data-` attributes (`custom_node`), where it made the tool an `Html` block, and
  `toDesign()` writes them back as the editor saves them.
- `fromDesign()` reads a paragraph holding only a link drawn as a button (its padding, or `display: inline-block`,
  with its background, border and corners) as a `Button`, placed where the paragraph aligns it, where it made the
  tool an `Html` block: a link in text can't hold a box in classic Outlook, so a `Link` takes no such styles. A
  gradient is the `Button`'s first color, and what a `Button` doesn't hold (a shadow, a transition, a margin) is left
  out; `report` says both. A paragraph with words beside such a link, or with one that shows no words, that isn't seen,
  or that a `Button` would draw otherwise (a size of its own, as `width: 100%`, a side's border, padding in em, a
  color as `hsl()`, a direction other than the design's), is still an `Html` block of its own.
- `fromDesign(design, { language: "fr" })` reads the design in one of its languages: each tool's text in that
  language (the builder keeps it in the tool's `_languages`, as text, rich text or both), and whatever else the tool
  translates. A tool with words
  and none in that language keeps the design's own, and `report` says so. A language none of its tools has text in
  throws a `TypeError` naming those it has. A template is one language, so each language is a template of its own.
  Without `language`, nothing changes: the design's own text is read, and `report` says a tool's translations aren't.
- A custom element takes `data-version`, the version an editor saved it at, and leaves it out: what it renders isn't
  given it, and a saved design renders as it is. A built-in element with it is still `prop/unknown`.
  `defineElement()` throws on a prop named `data-version`, or `displayCondition`, which is every block's own.
- A `TableCell` holds `Text`, `Heading` and `List` blocks in place of its text, stacked with its `gap` (a new style),
  each in its own alignment, size and direction, in every root: an Email stacks them in a table in the cell, which
  classic Outlook draws. A cell holds text and inline elements, or blocks, never both: in one that mixes them,
  text is `children/text-not-allowed` and an inline element `children/not-allowed`, each saying to put it in a `Text`
  (0.5.19 gave the second code for both). An `Image` goes beside either, and a `gap` on a cell of
  text is `style/ignored`. Plain text writes a cell's blocks on its line, with a space between them.
  `describeElements()` lists them in each description's `children.blocks`, so `INSPECT_VERSION` is 3.
  `fromDesign()` reads a table cell's paragraphs, lists and headings into them, where it read them as lines of the
  cell and left out their alignment, spacing and direction; paragraphs alike, with no spacing of their own, are still
  its lines, and a color they share is the cell's, where it was left out with nothing in `report`. A paragraph with a
  background is a `Text`. The space the builder draws above a cell's first list and below its last is the cell's padding.
  `toDesign()` writes them back as the editor's paragraphs, headings and lists. A cell spaced as the editor draws its
  lists and headings (a list at 40px with its font size above and below it, a heading with the browser's margins for its
  level) is written with no gap, its padding less that space, so a table read from the builder goes back as it was. Any
  other gap is a hidden property. In an Email or a Page, one above 0 makes the table an `Html` block, as the builder's
  table doesn't draw it, and so do a list's indent the editor doesn't draw, a font size or a line height of the cell's
  own around a list, and an `id` and phone styles on a block in a cell, which its text doesn't hold.
- The plain text of what `toDesign()` writes as an HTML block (a table with a column of a fixed width, a `Layer`, a
  custom element) is as it was once the design is read back, with each link's URL and each image's alternate text:
  it's kept on the block, with which HTML it's of. Before, it was the markup's words only, so an unsubscribe link lost
  its URL there. Where the block's HTML was edited in the builder, its plain text is the new HTML's words and links,
  and `report` says so. Text `fromDesign()` keeps as an `Html` block has its links' URLs in its plain text too.
- What a design says and who it's for is kept, or said, where it was lost with nothing in `report`:
  - A display condition stays on an image whose link Elements doesn't write (a `javascript:` URL is left out, and the
    condition went with it, so it was shown to everyone), and so do its id and where it's hidden.
  - An Email's `Svg` or `Canvas` with a `displayCondition` has it around its image the first time it's rendered, not
    only once it was saved and read back.
  - `toDesign()` says a condition on a `Layer`'s `Image` is left out: the block's markup draws it as a background.
  - A link `toSafeHtml` changes in an HTML block is changed in the block's plain text too.
  - A tag with a fallback in double quotes, as a button's, an image's or a menu item's link, is said to be written
    escaped, as one in single quotes was.
  - A tag typed as `%%name%%` or `[[name]]` keeps its case in a large heading's plain text, and any tag the spaces in it.
  - A `{{ name }}` typed as text is said to come back as a `MergeTag`, as it's one in the builder.
    So is a `MergeTag` whose `tag` is one (`tag="{{ name }}"`), which comes back with that `name`.
  - `fromDesign(design, { language })` says a tool's words aren't in the language wherever none of them are: a color or a
    padding of its own there no longer hides it. It says so of an image's alternate text too.
  - An attribute with a number in its name (`data-level2`) is kept on a `Span` or a `Link`.
  - A PDF says a list's marker (a square, a circle, Greek letters) or a `MergeTag`'s tag its standard font can't draw
    (`pdf/font`), as it does words.
- A `Button` and an `Image` with an `alignSelf` are where they were once they're saved, and a `Button`'s on phones is saved
  too. `fromDesign()` reads a button's alignment on phones as its `mobile.alignSelf`, where it was left out and said.
  A paragraph read as a `Button` keeps the tool's size and alignment on phones. In a `Page` or a `Document` whose text
  runs right to left, `start` is the right, as it's drawn there: `alignItems` too, which was saved as the left.
  A right-to-left design read back draws its buttons, images and videos on the side the builder has them: a block on
  the left was drawn on the right, and in a `Page` or a `Document` one on the right was drawn on the left.
- A table cell's blocks spaced apart differently are each as far apart as they were: the cell's `gap` is the least of
  the spaces, and the rest of a larger one is the padding of the block below it. Before, each was the first one's, and
  the table was an `Html` block once it was saved. `report` says where a block's background leaves no place for it.

### The builder reads designs as its editor shows them

- `fromDesign()` fills in a link made with the editor's email, phone, SMS or anchor link type from its values, as the
  editor does. Before, a button's, an image's or a menu item's link came back as its template
  (`mailto:{{email}}?subject={{subject}}&body={{body}}`) with nothing in `report`, an anchor without its `#`, and a
  link saved with its values and no `attrs` as `#`. Where the link's URL field has no value (`{{href}}`, `{{url}}` or
  `{{custom}}`, in the editor's own link types and an embedder's), a button's or a menu item's link is `#`, and
  `report` says it's empty. An image has no link, with nothing in `report`. Before, all three came back as that
  placeholder. Any other merge tag as a link's URL, such as `{{unsubscribe_url}}`, is kept, as the editor keeps it. A
  field of the editor's own email, phone or SMS type the design has no value for (an email's subject) is empty, and a
  link with none of its fields filled in is no link. A link type an embedder names `constructor` or `toString` is read
  as any other. Half an emoji in one of these values (text cut short) is `\ufffd`.
- Where a heading's, a button's or a table cell's `text` holds other words than its rich text (`textJson`), links that
  go elsewhere, are on other words or have other attributes (a target, a title, a rel), or line breaks elsewhere, it
  reads `text`, which the editor shows. Before, it read the rich text, with nothing in `report`.
- Rich text saved before the editor's list migration (`bulletlist`, `numberedlist`) is read as Lists. Before, the tool
  was an `Html` block holding bare `<li>`s.
- `fromDesign()` returns `issues` beside `report`: the same lines, in the same order, as data. Each has a `code`
  (`builder/left-out`, `builder/block-left-out`, `builder/link-unset`, `builder/written-otherwise` or
  `builder/markup`), its `path` in the design or in the element read, the `id` of the row, column or tool it's about,
  and its `message`. More codes may come in a minor release: treat one you don't know as `builder/left-out`. A line
  about one value has its `field`, the value's name where the design holds it: a key of the tool's, column's or row's
  values (`letterSpacing`, `_override.mobile.letterSpacing` for its value on phones), the CSS property where it's one
  style in a text (`filter`), or, in the element read, the node's part and name (`style.letterSpacing`,
  `props.href`). Two values of one block are two issues with the same code and path and fields of their own, and one
  value in each of two columns is at each column's path (`rows[0].columns[1]`), where a line about a column's value
  was at its row's. The values a text kept as an `Html` block loses (its size on phones) are a line each, where one line
  listed them, and its background, border, padding or other box styles on phones are said too.
- A tab is a tab character, a run in the code format is its words, and a line break last in a paragraph, heading or
  list item is an empty line, as the editor's export draws them. Before, the tab or the code run made the tool an
  `Html` block, and that line break drew nothing. `toDesign()` writes a `LineBreak` last in a `Text`, cell or list item
  as none, for the same reason.
- `report` says what the editor keeps that Elements doesn't hold, where it said nothing: a checklist's checked items,
  and the label and sample of a merge tag it doesn't read as a `MergeTag` (one holding markup). A tool's translations (`_languages`) are said by their languages ("its
  translations (fr, pt-BR) aren't read"), where the line quoted each language's text whole.
- What the editor draws that Elements already holds is read into it, where it made the tool an `Html` block or was
  left out: a paragraph's own background (the `Text`'s `backgroundColor`, behind its words only); a text tool's link
  hover (each `Link`'s `hover`); a link's class, `data-` attributes, `download` and `rel` (the `Link`'s `attrs`), but
  the noopener and noreferrer Elements writes itself on a link opening a new window, and a noopener alone on any
  other; an underline and a strike in one run's style (a `Span` of each); an image in a legacy text tool's paragraph
  (an `Image` in its `Text`). White space between a legacy text tool's paragraphs is nothing, as the editor draws it.
- `fromDesign()` reads a text or heading tool of several paragraphs (or a paragraph beside a list or a heading) as one
  `Column` with the tool's `id`, its padding, its phone padding and where it's hidden, each paragraph in it with only
  its own spacing, as it reads an HTML or a table tool. Before, each paragraph was a block of its own, the id on the
  first and the tool's padding split between them. What's drawn is the same.
- A paragraph of it that a `Text` doesn't hold (a `filter`, a class of its own) is an `Html` block of that
  paragraph's markup only, and `report` says which one, with the code `builder/markup`. Before, the whole tool was one
  `Html` block. Where no paragraph of it is read, it still is. An element with paragraphs in it (a table's cells, a
  styled box) is kept whole. A background, a border, padding or corners the tool's paragraphs share are drawn on that
  markup too, where they were left out, and not on a list, a heading or a line beside them.
- Ids come back where something can use them. `fromDesign()` keeps an id the builder numbered (`u_content_text_1`,
  `u_row_1`, a Document's `u_header_1`) where the design refers to it, in a link, a selector or a script, and leaves
  out the rest, as the editor writes none in an email. Before, it left out every id that looked numbered, so a link to
  one went nowhere, but kept a Document's header and footer rows', written again on every page. A row's or a tool's
  anchor is its id where it has none of its own; beside one, the design's links to the anchor go to that id. A copy
  of a block that kept its id, with an anchor of its own, has the anchor as its id, so links to it go to the copy (where
  the blocks before it with that id are empty, it has the id, and links to both go to it). Before, an anchor was left
  out. An id a template doesn't take (`9intro`, `my intro`) becomes one it does (`id-9intro`,
  `my-intro`) that the design doesn't have already, on a table's rows and cells too, and the design's links to it
  change with it, in an `Html` block's markup too: `report` says so. Before, `9intro` was left out and `my intro`
  became `myintro`, its links unchanged. One with nothing a template takes (`登録`) is `id`, and those that differ only
  by the spaces around them are each their own. A link goes where a browser takes it in the design: to the first row,
  column, tool or tag in an `Html` block's markup with that very id or anchor. Where nothing written holds an id or an anchor (an empty paragraph's),
  `report` says links to it go nowhere. A block's id is on the box its padding is in (a `Column` around an `Image` or
  a `Button`), where the editor writes it, so a selector on it matches that box. Before, it was on the block, inside
  that padding. The body's own id is the root's, which every output now writes (see above).
- A paragraph or a heading in a text tool keeps the line height, the alignment and the size it sets itself on phones,
  where the tool has others there, as the editor draws it. A heading that sets none has its share of the text's phone
  size, and its line height too where that's a percentage; one without a unit (`1.5`) goes by its own size. Before,
  the tool's phone styles went over them. A `line-height` without a unit (`1.5`) on one is a multiple.
  Before, it was read as px, and its lines were drawn over each other.
- `toDesign()` numbers the builder's rows, columns and tools past the ids a template has (a `u_content_text_1` a design
  refers to), and the design's counters from there, so no two of its items have one id, nor an item the editor adds.
  Before, a block it numbered could have the id of one further on, and a link to it went to the first.
- `toDesign()` gives a plain `Column`'s `id` to the first block it's written as, where that block has no id of its own.
  Before, the id was left out, with nothing in `report`. A plain `Column` with `hidden` and an `id`, or a phone padding
  of its own, is written as its blocks, each hidden there, in the row of what's beside it. Before, it was an HTML block
  in a `Column`, and at the top a row of its own, as one still is whose first block can't take the `id` (it has one of its
  own, shows on no device the `Column` does, or isn't one block, as a custom element), so links to its `id` go where they did.
- A tool's `text` is split into its paragraphs, headings and lists as a browser reads its markup: a comment, an element
  with `hidden` or `display:none`, a `>` in a quoted value and a `<style>`'s content are never taken for its blocks.
  Before, a button's label or a table cell showed the words of a comment, and what was hidden could show. A comment
  between a list's items no longer keeps the list from being a `List`, and what's straight between two items is kept. A
  list with an item for Outlook alone (`<!--[if mso]><li>`) is an `Html` block of its markup, and the rest of the text is
  read. Before, everyone saw the item where it had no attributes, as they still do where the list has a merge tag or a
  link. `fromDesign()` no longer runs out of stack on text of 100,000 lines.

### More of what the builder's editor holds

- A link's `href.target` takes `"_parent"` and `"_top"`, beside `"_blank"` and `"_self"`: from a page shown in a
  frame, the link opens in the frame's parent or the whole window. Outside a frame they open where `"_self"` does.
  `fromDesign()` reads a link with either target into its `href`, where it made the tool an `Html` block (in rich text)
  or left the link out (a button's, an image's or a menu item's), and `toDesign()` writes it back.
- A `MergeTag` takes a `label` (what an editor shows in its place, "First name") and a `sample` (an example of its
  value, "Ana"). Neither is ever written: every output writes the tag. `fromDesign()` reads an editor's merge tag's
  label and sample into them, where `report` said they were left out, and `toDesign()` writes them back in a text tool,
  a list or a table cell. A heading's or a button's text is markup, which holds the tag's name only, and the editor's
  merge tag can't be raised or lowered, so a raised or lowered one is written as its text: `report` says so.
- A `Span` takes a `lineHeight` (and `style.mobile.lineHeight`), in an Email in px with `mso-line-height-rule: exactly`.
  A raised or lowered one (`verticalAlign`) keeps one it sets; with none it still has no line height of its own, as
  before; its line is as tall in a Page and a Document as in an Email (a multiple of the `Span`'s font size, in px).
  In an Email its line grows with its font size on phones, its own or its text's there. A `lineHeight` of `"normal"` on phones is written over
  another (any text's), where it was left out.
  `fromDesign()` reads a run's own line height into its `Span`, where it made the tool an `Html` block, and
  `toDesign()` writes it back.

### Padding that leaves no room is reported

- Where a box's padding and border take all of its width on desktop, `render()` and `validate()` give a
  `layout/overflow` warning. Before, an image in it disappeared (it's written 0px wide) and text was squeezed, with no
  diagnostic. A template that requires `layout/overflow` now refuses such a design. Not checked yet: a Table's cells, a
  Canvas's own padding, a Document's margins, a List's indent, a Divider, a Button that takes its own size up to a
  `maxWidth`, a box given a `width` of 0, phone styles, a box hidden on desktop, one that fits only by a border whose
  style is `none`, and one in a Row that wraps its words. An Email's Button
  gives no warning, as it grows to its label.

### Text styles on phones, and images in text on a Page

- A text style set on something inside a `Text` or a box is its own on phones too, where it's the same as its parent's
  on desktop and only the parent has a phone style. A `Span` with `lineHeight: 1.5` in a `Text` of 1.5, whose phone
  line height is 1, stays 1.5 there. Before, a Page left the style out as already inherited, and an Email left out a
  run's size, weight, letter spacing and color, so on phones it took the parent's. Take the style off to have the
  parent's. A raised or lowered `Span` that sets the size its text has is drawn at that size, not smaller. Lint's
  `text-size` reads them the same way.
- An `Image` in a `Text` on a Page, or among the words of a `TableCell` or a `Link`, sits in its line and goes by the
  text's alignment, as it does in an Email. Before, it was a block at the start of a line of its own. An `Image` on its
  own, or alone in a `TableCell` or a `Link` (or both), is still a block.
- An `Image` with both a width and a height in px keeps its proportions where a phone, or what it's in, is narrower
  than it, on a Page and in an Email. Before, only its width shrank, which squashed it. One with a height alone keeps
  them too: in an Email it's as wide as its file's proportions make it where its `src` says its size, within its
  `maxWidth`. Where the file's size isn't known and the image may be wider than its room, it's no taller than its
  file. Before, a column, a cell or the file's own width stretched it, on desktop too. Its `maxWidth` holds on phones
  too, in a `Row`'s column that stacks there, and in a table's cell where the client reads CSS `min()` (elsewhere it
  fills it). In an Email's narrow windows an image has its file's proportions, unless its `src` says they're others
  than the ones it's given: that one keeps its height, as before. On a Page, one directly in a Row is no wider than
  it's given where the Row stacks on phones. Before, it was stretched across the phone.
- A raised or lowered `Span` with a `lineHeight` of its own goes by the text's phone size on a Page, as in an Email.
  Before, it kept its desktop line, which held the lines around it apart.
- A `List`'s markers in an Email take their item's text styles on phones. Before, they kept their desktop size and line
  there, and so did the height of each item.

### Lists on a Page keep their indent on phones

Setting `mobile.padding` on a `List` now leaves room for its numbers or bullets. Previously, setting it to zero
could put the markers outside the screen.

If you added phone padding to a `List` by hand to make that room, remove it: the indent is now added to it, so a left
padding of 36px on phones, on a list with a 36px indent, gives 72px.

### The builder keeps what's hidden on phones or desktops

- A `Grid` with `hidden` hides each of the builder's rows it's written as, there. Before, `toDesign()` wrote its rows
  shown everywhere, with nothing in `report`, and `fromDesign()` read them back shown.
- A `Text`, `Heading`, `List`, `Link` or `Button` with part of it hidden on phones or desktops (a `Span`, a `Link` or
  a `ListItem` with `hidden`) is an HTML block, which keeps those words hidden there, and `report` says why: the
  builder hides whole blocks only. Before, its words were written as plain text and showed everywhere, with nothing in
  `report`. An editor user can move the block, not edit it. A block hidden as a whole is still the builder's own.
- What's hidden on phones or desktops in a `Section`, in the root's content or in a Row's `Column` (a block, a `Row`,
  a `Grid`, part of a plain `Column`) leaves the space around what shows there as Elements draws it: the padding
  around what shows, and a gap only between children that show. A builder row or block whose space isn't the same on
  desktops and phones gets a phone padding of its own. Where everything in a Section is hidden on a device, a row of
  its own, shown there only, keeps its band. Before, a hidden first or last one took the Section's padding with it, so
  on that device the next one sat against the Section's edge, and a gap could show next to nothing.
- A `Section`'s or a plain `Column`'s own padding and gap on phones (`mobile.padding`, `mobile.gap`), and a `Row`'s
  phone padding, are held there, as their padding and gap are: the padding at its top and bottom. Before, they were
  left out, and `report` said so; it still says so for a `Row`'s or a `Section`'s phone padding that differs at the
  sides, which the builder's row has no place for on phones. A plain `Column`'s is held at its sides too, in its
  blocks' phone padding.
- `fromDesign()` reads a one-column row whose blocks include one hidden on a device, or one with a phone padding of its
  own, as a `Column` around them that holds the row's and the column's space. Before, it folded that space into the
  first and the last block, where a device that hid them, or their phone padding, dropped it.
- A `Column` with `hidden` inside another `Column`, with only a `padding` and a `gap` and only blocks in it, is
  written as its blocks, each hidden there. So a block hidden on a device comes back from `fromDesign()` and
  `toDesign()` as its own tool. Before, that Column was an HTML block, which an editor user could move but not edit.
  It still is when it has an `id`, an alignment, a text style or a phone value, or holds a `Column` or nothing.

Every HTML block `toDesign()` writes (a Table the builder's table can't hold, a Layer, an Svg, your own
`defineElement()`, and the blocks above) is now drawn closer to the way the design draws it, wherever it sits:

- It's on a phone where its root is, an `Email`'s width and 20px or a `Page`'s breakpoint: its phone styles apply and
  what it hides on phones or desktops switches there, and, narrower than that (in a column), it fills its column
  there, as the column does when the columns stack. Before, an HTML block in a 300px column of a 600px Email switched
  below 320px instead of 620px, so on most phones it showed what the Email hides there, kept its desktop styles, and
  stayed 300px wide.
- It's drawn as wide as the stack it's in gives it (its Section's or Column's width inside their padding), and placed
  across it by the stack's `alignItems`, as Elements places it. A Row's own child fills its column, as it fills its
  cell in Elements (a Button too, and what your own element renders): its width and flex, and a limit that's a share
  of the Row, are the Row's, taken already. Where its Row stays side by side on phones, so is its phone width, which a
  builder column has none of: `report` says it's left out. Its phone `maxWidth` is its own there too and stays, but in
  a Page, where it's its cell, one that's a share of the Row is the Row's: left out, and said. Before, it was drawn at
  its own width and centered: a 320px Svg in a Section that starts what it holds was in the middle, and a Text half as
  wide as its Email or its Row was a quarter as wide. One case still differs: in a Page, a Row's child with a share of
  the Row as its `maxWidth`, which Elements keeps on phones and the HTML block doesn't.
- It runs in the direction its place gives it, as in Elements: its root's (in an Email or a Page with `dir="rtl"`, its
  text is aligned and ordered right to left), or the nearest ancestor's that sets one (a Row with `dir="ltr"` in it).
  Before, it was drawn left to right.
- Where what it's drawn from is hidden on phones or desktops, the builder's block is hidden there too, with its own
  space; the Section's padding and gaps stay around what shows, as above. Before, only its markup was hidden, and its
  space showed.

This changes the builder design of an HTML block in a column, narrower than the stack it's in, hidden on a device, or
in a right-to-left design; of what's hidden on a device in a Section; and of a Section, a Row or a plain Column with a
phone padding or gap. It changes what `fromDesign()` reads from a one-column row with a block hidden on a device or a
phone padding of its own. What Elements renders from a design is the same.

### toDesign(): `report` says what the builder changes when it loads a design

The lines describe editor 1.521.0 and later; earlier editors draw a `Document`'s page differently.

- An `Email` wider than 900px: the builder makes it 900px wide.
- A `Document`'s page, where the builder doesn't draw it as it is: the line says what plans with page format controls
  draw and what other plans change it to, which a save there keeps for every plan. The builder has one margin for every
  side, the widest, and draws it at most a quarter of the page's shorter side wide and 250px at most (198px on A4).
  Plans without page format controls change the page to A4 portrait, with a 96px margin unless its margin is 0. A
  `Document` that sets no margin has 48px, so it gets this line too.
- A `Document`'s `PageHeader` and `PageFooter`: the builder draws them, and puts them in its PDF, only on plans with
  headers and footers.

The builder design `toDesign()` writes is the same as before; only `report` has the new lines.

### Merge tags and line breaks respect `hidden`

In an `Email` or a `Page`, `MergeTag` and `LineBreak` now hide on phones or desktop as requested. Previously,
a personalized greeting and its fallback could appear together unless you wrapped the tag in a `Span`.

In an `Email`, a `Link` with a class of its own (`attrs={{ class: "promo" }}`) keeps it beside the class that hides it.
Before, its class replaced that one: a link hidden on desktop never showed on phones, and one hidden on phones showed
there.

What a `Page` hides on desktop is hidden from just past its phone width. Before, that started a whole pixel wider, so in
a window between the two (480.5px, on a scaled screen) what's hidden on phones and what's hidden on desktop both showed.
The page's stylesheet now says `@media (min-width: 480.02px)` for desktops, where it said `@media (min-width: 481px)`.

### A block map for every root

`render(design, { blockMap: true })` now returns `blocks` for a Page, a Document (its print HTML) and a Canvas (as HTML),
as it did for an Email: each block's place in the design and the UTF-8 byte offset in `html` just after its outermost
element's tag name, with the HTML the same bytes as without the option. A Document's `PageHeader` and `PageFooter`,
written on every page, have an entry on each page, with the same `path`; a `Document.Page`'s entry is its page's box. A `PageNumber`, like a `LineBreak` and a
`MergeTag`, has none. The format is the same, so `BLOCK_MAP_VERSION` stays 2. Before, `blocks` was undefined for a root
other than an Email.

`@hyper-elements/email-clients` 0.5.3 and earlier read a missing map as "not an Email": with this core, they'd preview a
Page, a Document or a Canvas instead of refusing it. Update it with this release, whose `renderInEmailClients()` reads
the root from the map's first entry.

### Templates: a tagged link's host is checked, and images can be held to the brand's hosts

- `links.domains` checks a link with a sending service's tag (`{{…}}`) too, wherever its host is written out:
  `https://evil.example/landing?id={{contact.id}}` is `template/link-domain`, where it was only a note for review.
  Only a host that is itself a tag (`{{unsubscribe_url}}`, `https://{{host}}/`) can't be checked: it stays a note
  (`template/link-tag`), or is refused with `tags: "deny"`. What's written of the rest is checked the same way: a
  relative `/path/{{id}}` is `template/link-relative`, and `tel:{{phone}}` is `template/link-scheme` unless
  `links.schemes` lists it.
- `rules.images.domains` is a new rule: every image a design loads (an Image, a Video's thumbnail, a Social's icons, in
  fixed parts, slots and blocks) comes from one of the hosts listed, or it's `template/image-domain`. So is an image
  whose host is a tag, an inline `data:` image and a relative one. It's off unless given, so templates without it
  check as before. `describe()` lists it in `rules.images`.

### An Email's pictures in an editor's preview

`assets` takes `url` in place of `baseUrl`: a function that gives each picture's address. `draw` is optional with it.
With no `draw`, `render()` draws nothing and returns every picture, in `pictures`, in place of `files`. An editor can
show a placeholder of each one's size, draw those it hasn't yet with the new `drawPicture()`, and render again with a
`blob:` URL of each drawing:

```tsx
import type { ReactElement } from "react";
import { drawPicture, render, type EmailPicture } from "@hyper-elements/react";
import { emailImages, loadHarfBuzz, loadResvg } from "@hyper-elements/react/image/browser";

const draw = emailImages({ fonts });
// Each drawing's blob: URL, by what draws it and what it draws: other fonts draw the same picture again.
const drawn = new Map<string, string>();
const key = (picture: EmailPicture) => `${draw.key}:${picture.hash}`;
// Until it's drawn, an empty picture of its size, so nothing moves when the drawing comes.
const placeholder = ({ width, height }: EmailPicture) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`)}`;

let started = 0; // calls made
let shown = 0; // the newest of them that rendered

/** Call it on each change, with the design and what puts HTML in your preview. */
async function updatePreview(design: ReactElement, show: (html: string) => void) {
  const run = ++started;
  const preview = () => render(design, { assets: { url: (picture) => drawn.get(key(picture)) ?? placeholder(picture) } });

  // A placeholder for each picture not drawn yet. Where render() rejects the design (a color half typed), so does this
  // call, and the one before it goes on drawing the design that shows.
  const { html, pictures = [] } = await preview();
  if (run < shown) return; // a newer design shows already
  shown = run;
  show(html);

  // The two WebAssembly files it draws with: loaded once, a later call waits for the first.
  await Promise.all([loadResvg(resvgWasmUrl), loadHarfBuzz(hbWasmUrl)]);
  if (run !== shown) return;
  for (const picture of pictures) {
    if (drawn.has(key(picture))) continue;
    try {
      const { bytes, contentType } = await drawPicture(picture, draw);
      // A newer call may have drawn it meanwhile: keep that one, which its HTML may link.
      if (!drawn.has(key(picture))) drawn.set(key(picture), URL.createObjectURL(new Blob([bytes as BlobPart], { type: contentType })));
    } catch (error) {
      console.error(error); // this picture keeps its placeholder, and the others are still drawn
    }
    if (run !== shown) return;
  }
  const { html: complete } = await preview(); // each picture drawn
  if (run !== shown) return;
  if (complete !== html) show(complete);

  // Let go of the drawings this HTML doesn't use: a blob: URL keeps its file in memory. Only the latest call does, as
  // an older one doesn't know what a newer one uses.
  if (run !== started) return;
  const used = new Set(pictures.map(key));
  for (const [name, url] of drawn) {
    if (used.has(name)) continue;
    URL.revokeObjectURL(url);
    drawn.delete(name);
  }
}
```

- `url` is called as the HTML is written, once for each picture, with its `hash`, `width`, `height`, `path`, `nodeId`
  and `document` (what it draws). It returns an http or https URL, a `blob:` URL, a path or a `data:image` URI.
  Anything else is a `render/assets` error at that picture, and so is an http or https address without `//` after its
  scheme: a browser reads `https:/cdn.example.com/a.png` as a path on the page's own host if the page is https, and on
  `cdn.example.com` if it's http. A template's image domains check the host of each address on one, as a browser reads
  it (`//cdn.example.com/a.png` too), and a sending service's tag may be in its path or query. A path, a `blob:` URL and
  a `data:` image pass.
- `hash` is the SHA-256 of what the picture draws, with nothing of what draws it: the same picture has the same hash
  in every render, on Node and in a browser. What isn't drawn (an `id`, an `alt`, where a link in it goes) isn't in
  it. A picture with text follows the Email's text styles, `lang` and `fonts`;
  one with none doesn't, and a theme's token counts only where the picture uses it. Each file `render()` returns has
  its picture's `hash` too (its `name` isn't made from it). Cache drawings by it and the drawer's `key`.
- `pictures` is plain data, each picture once, so it can be posted to a Worker and drawn there. Each picture, and what
  `url` gets, is frozen all the way down: it's what's drawn. `drawPicture()` refuses a copy whose document no longer
  matches its hash (`render/assets`), and draws it at its document's size. It says what drawing found at the
  picture's place in the design, and the drawer's notes (`image/engine-version`) with it.
- With `url` and `draw`, `render()` draws the files as with `baseUrl`, to host where `url` says. With `baseUrl` and
  `draw`, the HTML and files are the same as before.
- `EmailAssetsOption` is the type it was (`{ baseUrl, draw }`). The `url` form is `EmailAssetsUrlOption`, and either is
  `EmailAssets`.
- **⚠️ Breaking, in types only:** `RenderOptions["assets"]` is `EmailAssets` now, so its `baseUrl` and `draw` can be
  undefined. Type what you read them from as `EmailAssetsOption` where it's always `{ baseUrl, draw }`.
- `toDesign(element, { assets: { url } })` links each picture where `url` says: a hosted file's address or a `data:`
  URI. The Unlayer builder can't load your page's `blob:` URLs, as it runs in a frame on another site.
- Without `assets`, `email/canvas-assets` names every picture, each at its place, and says how to pass `url`.

### `/image` in a browser

`@hyper-elements/react/image/browser` is `/image` for a browser: `renderImage()`, `layoutImage()`,
`templateAssets()` and `emailImages()`, drawn with resvg's WebAssembly build (`@resvg/resvg-wasm`, a new optional
peer) in place of its Node addon. It draws the same pixels as Node. Node's bundles hold none of it.

```tsx
import { loadHarfBuzz, loadResvg, renderImage } from "@hyper-elements/react/image/browser";

async function drawBanner() {
  // Loaded once: a later call waits for the first.
  await loadResvg(resvgWasmUrl); // @resvg/resvg-wasm/index_bg.wasm, served by your app
  await loadHarfBuzz(hbWasmUrl); // harfbuzzjs/hb.wasm, served by your app
  const { image } = await renderImage(<Banner />, { fonts });
  return image;
}
```

- Call `loadResvg()` once before drawing; a PNG drawn before it is an `image/engine` error.
- Call `loadHarfBuzz()` with the file Satori shapes text with (`hb.wasm`, of the `harfbuzzjs` version Satori
  installs): its URL, a `fetch()` of it or its bytes. Without it, the first drawing fetches `hb.wasm` from beside the
  page, or the worker's script, which finds nothing on a single-page app's nested route or in a Worker made from a
  `blob:` URL. A file that doesn't load is an `image/engine` error with its address, and the next call or drawing tries
  again, with no reload. This entry has to run before `satori` and `harfbuzzjs`: import it first where your app imports
  `satori` itself, and keep the three in one chunk where you split them.
- A bundler that doesn't leave out Node's modules for a browser needs `fs` left out (esbuild: `external: ["fs"]`;
  webpack: `resolve.fallback: { fs: false }`; Next.js 16's Turbopack: `resolveAlias: { fs: { browser: "./empty.js" } }`,
  an empty file, with `satori` in `serverExternalPackages`). Vite does it for you.
- It's an ES module only. The engines' versions can't be read in a browser, so `emailImages()` says so there with an
  `image/engine-version` note: draw the files you host on a server.
- What resvg holds for each drawing (each renderer, box and image) is let go of once it's read, so a page that draws
  again as a design is edited doesn't grow.

### An SVG of a Canvas needs no resvg

- `renderImage()` with `format: "svg"`, and `layoutImage()`, no longer use resvg for a drawing with see-through shapes,
  so they work in a browser before `loadResvg()`. Before, they were an `image/engine` error there. The SVG has every
  shape of the drawing, one wholly outside it too, where it isn't seen. PNGs are the same.

### A Canvas in an Email

A `Canvas` goes in an Email now, as a picture: a banner, a chart or a badge, laid out as any Canvas is and drawn as a
PNG file the email links to. An `Svg` on its own in an Email is a picture too (it was an error before). Email clients
drop inline SVG and `data:` images, and classic Outlook shows a hosted SVG as a broken image, so every client gets the
same PNG, at twice its size. `render()`'s new `assets` option says where the files are hosted and what draws them, and
`render()` returns them in `files` to upload there.

```tsx
import { emailImages } from "@hyper-elements/react/image";

const { html, files } = await render(<Launch />, {
  assets: { baseUrl: "https://cdn.example.com/email/", draw: emailImages({ fonts: [{ family: "Inter", src: inter }] }) },
});
```

- The email gets an ordinary `<img>` of each picture, at its size and fluid on phones, with its `alt`. Where images
  don't load, it shows the alt on the picture's background color, in a color that reads on it: `Image` takes a
  `backgroundColor` for this too.
- A picture is drawn as a Canvas, its text in the text styles and fonts of where it is in the email. In a themed
  Email too: the theme's background and body text are the Email's, not a picture's.
  `emailImages()` draws with Satori and resvg (the image entry's optional peers). A web font the email loads that a
  picture's text is in, without its file there, or a character no font given has, is an error; text in another family
  whose file isn't given is drawn in the first font given, with a warning (`image/font-family`). Text in a script
  written right to left (Hebrew, Arabic) is an error too (`image/direction`), which `validate()` gives as well: an
  image draws it left to right. Its digits aren't: they run left to right.
- `templateAssets()` of `@hyper-elements/react/image` takes an Email too: the fonts and images its pictures are drawn
  with, each once, to load and pass to `emailImages()`. The CLI draws them with it.
- Each file is named by the SHA-256 of what's drawn and what draws it (the scale, the fonts' and images' bytes, the
  template's theme, and the versions of this package, Satori and resvg), so the same picture is the same HTML and the
  same file everywhere, on Node and Bun, and a name never changes what it shows. Where a version can't be read (in an
  app bundled into one file, for example), that's a warning (`image/engine-version`). The hash is written in: the
  package still has no dependencies.
- `render()` rejects an Email with a picture and no `assets` (`email/canvas-assets`), saying what to pass, and an
  `assets` it can't use (`render/assets`). A picture that can't be drawn rejects it too: no HTML is returned that links
  to a file that isn't there. `validate()` doesn't need `assets`.
- It says what a picture can't do, where it is: a `MergeTag` in one (an error: it's drawn as written), text that reads
  as a merge tag, a link in one (it can't be clicked: put the picture in a `Link`), text with no `alt` or no
  background, one wider than its column (classic Outlook shows it at its width), and body copy that's best as `Text`.
- A `Link` takes a `Canvas` in an Email, and a `Canvas` takes `alt`. A Canvas's width and height can be any px from
  1, drawn on whole pixels (300.5 is drawn as 301), and it has no phone styles. A `Grid` in one is laid out as in any
  Canvas.
- A template's slot in an Email takes a `Canvas` as content, as it takes an `Svg`.
- A `Canvas` inside a `Page`, a `Document` or another `Canvas` is now `element/not-supported`, which names the roots
  that take one; it was `children/not-allowed`. Code that matched the old code needs the new one.
- `toDesign(element, { assets })` takes the same `assets`: each picture goes to the Unlayer builder as an image of its
  file, linking the file `render()` returns, sized as a share of the column the builder puts it in. `toDesign()` takes
  options typed `ToDesignOptions | undefined` too.

### Groups and transforms in an Svg

A shape takes a `transform`, as SVG's (`"translate(40 0) rotate(45 20 20)"`), and `G` groups shapes (and groups) to
move, turn or scale them together. A transform SVG doesn't take is an error, saying the forms it takes. They're drawn
on a page, in an image, in a PDF and in an Email's pictures. On a page, a shape's or group's `id` is written as its
element's id, so CSS can find it (to animate it) rather than matching its path data.

### A Canvas's Svg is drawn as a page draws it

An `Svg` whose `viewBox` is another shape than its box is drawn at one scale, centered, as a browser draws it, in an
image (`renderImage()`) too. It was stretched to fill its box before.

### GUIDE.md: where an image comes from, and an id to compare

- The guide says an image's `src` is a public URL the reader's email client can fetch, never a made-up one
  (`example.com`, a guessed path, a local file), and where there's no image yet, to use a placeholder that loads at
  the image's size and say which images to replace.
- Its first lines carry `hyper-elements guide <id>`, an id made from the guide's text. The `hyper-elements` agent skill
  carries the same id, so an agent compares the two to know whether the skill it has is the guide for the version
  installed, and reads `GUIDE.md` where they differ. The skill also has the agent install `@hyper-elements/react`
  where the project doesn't have it.

### Elements, not components

What a design is made of is called an element now, as the library's name says: the built-in ones (`Button`,
`Text`, `Row`…) and custom ones. The names before keep working, deprecated, so nothing has to change:

| Now | Before (deprecated) |
|-----|---------------------|
| `defineElement()` | `component()` |
| `CustomElement`, `ElementSpec`, `ElementTheme` | `CustomComponent`, `ComponentSpec`, `ComponentTheme` |
| `defineTheme({ elements: { Button: … } })` | `defineTheme({ components: { Button: … } })` |
| `describeElements()`, `describeElement()` (`/inspect`) | `describeComponents()`, `describeComponent()` |
| `ElementDescription`, `ElementsDescription` | `ComponentDescription`, `ComponentsDescription` |
| `describeElements({ elements: [Card] })` | `describeComponents({ components: [Card] })` |

- `describeElements()` gives its list as `elements`. `describeComponents()` gives the same list as `components`, as
  before.
- A theme may give an element's defaults under either key, or both: an element given under both is merged key by key,
  `elements` winning. A theme's `formats` and `extendTheme()` merge across the two names key by key too, so a shared
  theme written with `components` can be extended with `elements` (`extendTheme()` keeps each name as it's written).
  A problem in a theme is said at the key it's written under (`root.theme.components.Button`), and for an element
  given under both, under `elements`.
- `VariantName` reads an element's variants under either key.
- `inspect()`'s theme lists each element's variants as `elements`, and as `components` too, the same list.
- Messages say "element". One diagnostic code changes with them: `component/not-supported` is now
  `element/not-supported`. Code that matches on the old code needs the new one. The other codes are unchanged.

### A Table is the builder's table

`toDesign()` writes a `Table` as the Unlayer builder's table instead of an HTML block. The table's header and footer
rows, each cell's words and each column's share go in, with what its rows share (text styles, background, padding) as
the table's fields and each cell's own styles. A table with an image in a cell, or a row, a cell or words in a cell
hidden on phones or desktops, is still an HTML block.

- A table's lines are the builder's: the same lines around every cell are its border, a line between rows
  (`rowBorder`) the builder's line between rows, and any other line a cell has is that cell's own border. Cells side
  by side keep a line each unless the Table collapses them (`borderCollapse`).
- A cell across columns (`colSpan`) is one merged cell of the builder's, as wide as its columns. A border around the
  table, its `width` and its `maxWidth` are the builder's, and a row's and a cell's `id` are kept. The builder writes
  no id that starts with `u_`, as its own do, so `report` says where one is kept and not written.
- These need an Unlayer editor whose table has them. An older one ignores the fields it doesn't know.
- In a `Document`, the builder's document mode keeps an HTML block but doesn't draw or export it, so a Document's
  tables were missing from the builder's page and its PDF. A Document's `Table` is the builder's table all the same,
  and `report` says what it draws otherwise: a header row below the table's first rows is a row in bold, a row with
  fewer cells than the table's columns has empty cells, a table narrower than its place sits at its left, one wider
  than its place stops at its edge, and a border around it that collapses with its cells' lines is drawn outside them.
- In an `Email` or a `Page`, an HTML block draws a table exactly, so a `Table` is the builder's table only where the
  builder draws it as it is. One it would draw otherwise (a column of a fixed width, a row with fewer cells than its
  columns, phone values, a half-transparent background, a width away from the left of its place or wider than it, in a
  `Page` a px width with no `maxWidth`, which the builder's shrinks in a narrow window, or a border that collapses with
  its cells' lines) stays an HTML block, as before, and `report` says why.

`fromDesign()` reads the builder's table back as a `Table`, one made in the builder too, where it was left out before;
a cell's paragraphs are its lines. Its lines are what the builder draws, and a px width keeps the builder's `maxWidth`
of 100%. A row's or a cell's id that starts with `u_` is left out, as a block's is.

### An HTML block shows what's behind it

An HTML block `toDesign()` writes for what no tool shows (a `Layer`, a `Table` the builder doesn't draw as it is, your
own `defineElement()`…) no longer paints the root's background in an `Email`. The builder draws the email's color,
and a `Section`'s own, behind the block, so a block in a white `Section` of a grey email was a grey band there. Its
markup is otherwise the same.

### What a PDF or an image looks for

`@hyper-elements/react/pdf` and `@hyper-elements/react/image` export `templateAssets(element)`: the fonts and images
`renderPdf()` and `renderImage()` look for in a template, so a tool can load them and give them in `fonts` and
`images`. It returns `{ fonts, images }`: the root's own `fonts` faces as the template gives them (family, `src`,
weight or weight range, style), and each image's URL once, in the order it's drawn: an Image's `src`, and in a
Document a Video's thumbnail (its own, or a YouTube video's). It reads the template with the walks the renderers make,
so the two can't differ, and rejects a template as they do (with errors, or another root). `renderPdf()` and
`renderImage()` are unchanged.

### Fixed

- **A `>` in a quoted attribute, in markup Elements reads.** The tag was read as ending there, so the rest of it
  became words: the plain text of an `Html` block holding `<a title="Special > Deal" href="…">View offer</a>` had
  `Deal" href="…">` in it, and so did its words in a PDF or an image. `fromDesign()` read a tool's text the same way: a
  button or a table cell showed that piece of markup to readers, the cell's link lost its URL, and a text or a heading
  became an `Html` block. A tag now ends where a browser ends it, in single or double quotes. An `Html` block with a
  `<div>` or `</div>` in an attribute no longer gains a `<div>` around it each time a design is saved and reopened.
  Where a quote never closes, the tag still ends at its first `>`, so the words after it are kept.
- **A shape or a group in an `Svg` with `hidden`.** It was still drawn on a Page, where `validate()` warned `hidden/everywhere`
  and a `Text` hidden the same way isn't. It's now hidden there, as any other element.
- **A fragment `readFragment()` read, given to `snapshot()`.** `snapshot()` checked it again, as it checks one from
  anywhere else (about 0.7 ms of a 12 ms frame in an editor). It now takes it as read, as it takes one
  `captureFragment()` made.
- **A fragment changed after `snapshot()` took it.** The snapshot kept the fragment's diagnostics as they were given,
  so changing one afterwards (a warning made an error) changed a snapshot already taken, and `render()` threw on it.
  A snapshot now keeps its own copy.
- **An `Html` block's markup left open at its end.** It was written as it is, so a `<b>`, a `<div>` or a `<table>` left
  open took in what followed the block (on a Page, the rest of the page), and a comment, a `<style>` or a tag left
  unfinished swallowed it. What's left open at the block's end is now closed there, and a tag left unfinished is left
  out, as a browser reads it on its own. What a browser closes itself (a paragraph, a list item, a cell, a button in a
  button, an HTML tag in an SVG) isn't closed again. A link or bold closed with what holds it, which a browser opens
  again around what follows (`<p><a href="…">Offer</p>`), is closed too. Markup with nothing left open is written as
  it is, and so is markup with a stray end tag that closes what holds the block, or with what may be an email
  service's logic in it (`{% if vip %}<table>{% else %}…`), where what's left open depends on the parts the service
  keeps: a brace, a tag HTML doesn't have, or a word such as `if` right after a sign.
- **Editing an item schema.** Changing the `required` fields in a `Menu` or `Social` schema from `describeElement()`
  no longer changes which fields later calls to `inspect()` accept or what the next description lists.
- **An image in a Row, in the builder.** `toDesign()` sized an `Image` in a Row's `Column`, in an Email or a Page, as
  a share of the whole Row, and the builder drew it at that share of its own column: a 260px image filling a column
  half the Row's width came back from `fromDesign()` 130px wide. It's now sized against its own column.
- **A Page's images hold their place while they load.** An Image with its file's size (`src={{ src, width, height }}`)
  and a width in px was written with its `width` attribute alone, so a browser gave it no height until the file
  arrived, and what's under it moved down then. A Page now writes its `height` attribute too, in proportion, as an
  Email does. So do the HTML blocks `toDesign()` writes for what the builder's tools don't hold (a Layer, a custom
  element, a Table with an image in a cell), a Document's included, as they're drawn as a page's. `render()` writes no
  `height` attribute for a Document's or a Canvas's images, as before.
  - Some images can still move what's under them, on phones most of all: one with a height of its own or covering a
    Layer, which gets no `height` attribute, as before; a linked one whose width is in %, on phones too; and one
    directly in a Row that wraps on phones, or with its own `alignSelf` there, which holds its place if it's put in a
    Column.
  - With the file loaded, most pages are laid out as before. An SVG with no proportion of its own now takes the one the
    design gives: one with neither a `viewBox` nor both a width and a height, or one stretched with
    `preserveAspectRatio="none"` and not both, such as a wave divider. A `Link` around an image, outside a Row, is now
    no wider than what it's in, so a very long word in it wraps where it ran past the edge; around an image with a
    `maxWidth` in px it's as wide as before.
  - An image that fails to load now keeps its box in most layouts, in a `Link` as well. It can still grow where its
    alternate text wraps to more lines than a small box holds, in Safari where it has alternate text, and on phones in
    a Table directly in a Row, or beside another image in the same `Link` that has a `maxWidth` in px on phones, where
    it can still run off the screen.
- **A Link with a class of its own keeps its hover and phone styles**, in a Page, a Document and a Canvas.
  `attrs={{ class }}` replaced the class they're written with. It now has both, as a Button does.
- **A block's font weight in the builder.** A font from the root's `fonts` went to the builder with its stylesheet
  but no list of weights, so the builder's font weight field offered only 400 and 700 (from the builder's 1.547.0,
  the block's own weight too), and before 1.547.0, selecting a block at another weight, such as a `Text` at 600,
  saved it at 400. `toDesign()` now lists on each of those fonts the weights its faces have and its blocks are at,
  with the 400 and 700 the builder offered before, as plain numbers the builder names ("Semi Bold"): the field offers
  them, and a selected block keeps its weight. A Table's header, content and footer fonts get the list too, which the
  builder reads from 1.547.0 on. Before, it reads a table's weight fields from a font of the table's own, so a table
  in a web font also gets a `fontFamily` holding every part's weights and an empty stylesheet (the builder only
  checks it has one; a copy of the font's own would make the design bigger): it names no font, so it draws
  nothing and the builder's text toolbar and export leave it alone, and selecting the table no longer puts its header
  and footer at 700 and its content at 400. `fromDesign()` reads a
  design the same with these or without them. A font that isn't in the root's `fonts`, a system font such as Arial or
  an `Inter` the page loads itself, has no stylesheet: the builder offers it 400 and 700 whatever its design says
  (and from 1.547.0 the block's own weight), and before 1.547.0, selecting a block at 600 in it saves 400.
- **Lists in a custom element's object prop.** When an optional `prop.list()` or `prop.blocks()` field is left out
  of a `prop.object()`, the element's render function now gets an empty array, as its type promises. The same
  minimum length applies as when you pass `[]` yourself, so a design that leaves out a list with a `min` or an exact
  count is now refused. An element's own fallback for a missing list (`product.tags ?? ["Classic"]`) no longer runs:
  check the list's `length` instead. An element that draws one row per field gets a row for the empty list, and one
  that passes the whole object on to an element without that field is refused.
- **A root's font named in another case, or with an apostrophe, in the builder.** `toDesign()` gave a font from the
  root's `fonts` its stylesheet and weights only where a stack named it exactly, so a block in `geist` for a root's
  Geist, or in `"Brother's Hand"` (whose label lost its apostrophe), was shown and exported in the stack's next
  font, unless another block named it exactly. It now matches the name ignoring case, as CSS does, and keeps an
  apostrophe in a quoted name, so the builder shows the block in that font; `fromDesign()` reads such a
  font back as the root's, not as a web font it leaves out, and no longer leaves out a root's own stack with an
  apostrophe (`style={{ fontFamily: "\"Brother's Hand\", Arial" }}`). The builder's HTML export still loses the font
  of a block whose stack is in double quotes, as `"Brother's Hand"` is, and the styles written after it, such as its
  size and weight: it writes the stack into a style attribute that is in double quotes too.
- **A Table's free column in classic Outlook.** Beside columns with their own px, an Email wrote the column with no
  width as `width: auto`, for every client to give it what's left. Word reads `width: auto` as no width, leaves the
  cell's `width` attribute unused and gives the column the widest column's width, so its text wrapped in a narrow
  column. Classic Outlook now gets its own `<col>` and opening tag for that column, with the width attribute alone,
  which Word scales to the table with the others; every other client reads `width: auto` as before.
- **Plugin warnings in emails with pictures.** Drawing an `Svg` or `Canvas` no longer drops a warning from
  `render().diagnostics` when a plugin also reports an info message with the same code, path and text.

## 0.4.1

### Fixed

- **A Layer's picture in Gmail and Outlook.com.** An Email wrote the picture as `background-image:url("…")`, and Gmail
  and Outlook.com on the web drop a whole `style` attribute that has a quoted `url()` in it: the picture showed at its
  own size from its top left corner, uncropped, with square corners. The URL is now unquoted, with the characters an
  unquoted URL can't hold (quotes, parentheses, a backslash, whitespace) percent-encoded. Classic Outlook (VML) and the
  cell's `background` attribute are unchanged.

## 0.4.0

### ⚠️ Breaking (0.4.0): email client checks move to `@hyper-elements/email-clients`

This package now checks the template, and what its own writers can't write. What each email client removes or changes
in the HTML (classic Outlook's square corners and missing widths, Gmail's clip, caniemail's tables, the checks on an
Html block's CSS) comes from `@hyper-elements/email-clients`, through a plugin:

```tsx
import { emailClients } from "@hyper-elements/email-clients";

validate(<Welcome />, { plugins: [await emailClients()] });
render(<Welcome />, { plugins: [await emailClients({ clients: ["gmail", "outlook"] })] });
```

- **Removed:** the `emailClients` option of `validate()`, `render()` and `prepare()`; `EMAIL_CLIENTS`,
  `DEFAULT_EMAIL_CLIENTS` and the types `EmailClient`, `EmailClientInfo` and `EmailClientMeasurement`. Code that still
  passes `emailClients` gets an `email/clients-moved` note with the replacement, until 0.5.
- **New:** `plugins` on `validate()` and `render()`, with `PLUGIN_API` and the types `ElementsPlugin`, `PluginInput`,
  `PluginNode`, `PluginOutput` and `PluginDiagnostic`. A plugin's `check` sees a frozen copy of the laid-out template,
  its `checkOutput` the written HTML and which root wrote it. Core checks what a plugin returns (`plugin/invalid`, `plugin/unsupported`,
  `plugin/duplicate`, `plugin/failed`), and a plugin can't make a render fail.
- **Without the plugin,** an Email gets one note, `email/more-checks`, saying where the client checks are;
  `plugins: []` leaves it out. Pages, Documents and Canvases are unchanged.
- **The codes that moved** keep their codes and messages, through the plugin: `email/outlook-degraded`,
  `email/width`, `email/image-width`, `email/phone-styles`, `email/image-format`, `email/font-fallback`,
  `email/html-css`, `email/size`, `email/style-size`, and the client notes that were `email/degraded`.
- **Unchanged:** every template's HTML, text, layout, design and PDF. `prepare()` takes no options, and
  `Diagnostic.clients` is `readonly string[]`.
- `overflow: "hidden"` on a Column or a Grid without a box of its own gets an `email/degraded` note: the Email writer
  cuts content off on a box, which it writes only for a background, padding, a border, a width or a height.
- `@hyper-elements/migrate` 0.3.0 needs 0.4: its peer range is `^0.4.0`. Projects on Elements 0.3 keep migrate 0.2.

### Themes

A theme is the brand, written once and given to any root: `<Email theme={brand}>`, `<Page theme={brand}>`. Templates
without one render as they did.

- New: `defineTheme({ colors, spacing, fontSizes, lineHeights, fonts, radii, components, styles, formats })`, frozen data. Tokens
  are grouped, may nest (`colors.gray.900`) and refer to each other as `"{colors.primary}"`, the W3C Design Tokens
  format's alias. A token, a group, a named style or a variant can't be named `__proto__`, `constructor` or
  `prototype`. `extendTheme(base, overrides)` merges one over another, objects key by key, and its type is the merged
  theme's (an overridden value too), so it can be registered.
- New: `token("colors.primary")` in a template, for a style's value or part of one
  (`border: { width: 1, style: "solid", color: token("colors.border") }`), and for a `component()`'s color, length
  and font props (its types take a token there only). `brand.tokens.colors.primary` is the same, typed.
- New: roles. With the theme defining them, `colors.background` is the root's background, and `colors.foreground`,
  `fonts.body`, `fontSizes.body` and `lineHeights.body` its body text's color, font, size and line height, which Text,
  table cells and list items inherit; `fonts.heading` is a Heading's font; `colors.primary` and
  `colors.primaryForeground` a Button's colors and `fontSizes.body` its size (a theme that defines it makes Buttons
  that size, not 14px); `colors.primary` a Link's; `colors.border` a Divider's.
- New: `components.X` gives every X its default style; `by: { level: { 1: { … } } }` by one prop's value (a type
  scale); `variants`, picked with the new `variant` prop on each built-in component but the roots
  (`variant={["outline", "small"]}` merges in order).
- New: named styles, `styles: { card: { … } }`, applied with `style={{ apply: ["card"] }}`; a named style, a variant or
  a default may apply others. A key an element sets in its own style also replaces that key's phone and hover values
  from the theme.
- New: `tokens` on a Section, Row, Column or Grid overrides tokens for what it holds, and sets the roles it names on
  itself: an inverted band is `<Section tokens={{ colors: { background: "#111827", foreground: "#ffffff" } }}>`.
- New: `formats: { email, page, document, canvas }` overrides the theme for one kind of root. What a root doesn't take
  is left out (a theme's phone styles in a Document).
- New: `component()`'s render gets a second argument, `{ theme }`, the tokens' values where the instance is.
- New: a Page writes its tokens as CSS custom properties (`--colors-primary`; a scope's where they differ), for its own
  CSS and `Html` blocks. Elements' own styles are written as values, as in every output.
- New: `interface Register { theme: typeof brand }` (in `declare module "@hyper-elements/react"`) types every token's
  path, variant and named style; without it they're strings, checked when the template is read.
- New: `theme/schema`, `theme/missing-token`, `theme/value`, `theme/cycle`, `variant/unknown`, `style/unknown-name` and
  `style/apply-place` errors, and the `theme/inherited` warning (a theme's default for a component replaces the body
  text's color, font, size or line height a box sets for what it holds). A `className`, `class`, `sx` or `variants` prop's error points to `variant`
  and `apply`.
- New: `inspect()` lists the theme (its tokens, the roles it defines, its named styles and variants), so
  `INSPECT_VERSION` is 2. `toDesign()` writes a theme's values and says it keeps no theme.
- Docs: `GUIDE.md` and the agent skill have a Themes section, and the README's template uses a theme.

### Where each block is in an Email's HTML

Each entry of `render(email, { blockMap: true })`'s `blocks` now also says its block's component, as laid out
(`type`: `Heading`, `Button`, a Grid's `Row`), so a tool can tell blocks apart without the template.
`BLOCK_MAP_VERSION` is 2; 0.3.1 wrote format 1, without `type`.

### Fixes

- **PDF:** a PDF's text (what's copied, searched and read aloud) no longer loses letters after another PDF in the
  same process. Once a PDF drew a letter only with an accent ("Café", no plain "e"), every later PDF drawn with that
  font wrote that letter as nothing or a control character in its text: "Peter Jones" was copied as "tr Jons". The
  pages looked right. react-pdf keeps one font for the process, and the plain letter's glyph, made as part of the
  accented one, kept no character; it now gets its character the first time it's drawn.
- **Image:** content that overflows a Canvas by more than the Canvas's own size (an image or a box twice its height
  down) no longer ends the process. resvg panicked on it, which nothing could catch, so one card took a server down.
  What lies that far out is cut off as before, and the PNG is the same; the SVG is unchanged.
- **Email:** an image URL written into CSS can't add CSS. A line break or form feed in a Layer's image URL ended its
  `url("…")` and let what followed style the cell (in a browser, a box over the whole window, and a request to another
  site); a form feed in a font's URL did the same to the stylesheet, in every root. Both are encoded now.
- **Plain text:** a service's tag typed into a large heading (`{{first_name}}`, `{% if vip %}`, `<%= name %>`,
  `*|FNAME|*`) is written as typed, as the HTML has it, instead of in capitals that its service doesn't read.
- **TypeScript:** a CommonJS project (`"module": "node16"` or `"nodenext"`) gets the CommonJS declarations each entry
  ships (`.d.cts`), instead of the ES module ones, which TypeScript refused to `require` (TS1479).

### Docs

- Image output: name satori's range when installing (pnpm and yarn otherwise add a newer satori than `/image` is built
  for, with only a warning, and it draws some Canvases wrong); in Next.js, list the engines in
  `serverExternalPackages`; and limit the length of text from users, as Satori lays out all of it.

## 0.3.1

### ⚠️ Breaking: phone and hover styles go in `style`

A component's phone and hover styles are blocks of its `style`, typed to what the component takes there. They replace
0.3.0's separate `mobile` and `hover` props, which are gone: a template that still has them fails with `prop/unknown`,
whose message says where each goes. To upgrade, move each prop's object into the component's `style`:

```tsx
// 0.3.0
<Heading style={{ fontSize: 32 }} mobile={{ fontSize: 24 }}>Title</Heading>
// 0.3.1
<Heading style={{ fontSize: 32, mobile: { fontSize: 24 } }}>Title</Heading>
<Button href="…" style={{ backgroundColor: "#111827", hover: { backgroundColor: "#374151" } }}>Go</Button>
```

Templates written by `@hyper-elements/migrate` 0.2.0 have the props too: migrate them again with 0.2.1, which writes
the new form.

### What's new

- `<Page breakpoints={{ mobile: 600 }}>` sets where a Page's phone styles start (480px where it isn't set).
- Hover styles apply on keyboard focus too. Each hover rule's class name changes.
- More is said about what an output doesn't show: hover in an email (a note: classic Outlook and some apps don't show
  it), and phone styles that were silently ignored (a Page root's phone text styles, a stacking Grid's phone `rowGap`,
  an email Image's or TableCell's phone `border`, an email phone `lineHeight: "normal"`).
- A warning inside a `component()`'s render is said at the component's place, instead of failing the render.

### Email clients in diagnostics

- New: a diagnostic about an Email's problems with particular email clients names them in `clients`, says what to
  change in `fix`, and, where it's known from caniemail.com's tables, links to its page there in `see`. All three are
  optional.
- New: 26 email clients. Four were measured, from captures of the real clients showing 0.3.0 emails (`"outlook"`,
  classic Outlook for Windows; `"outlook-com"`; `"gmail"`; `"apple-mail"`); what's known of the rest is from
  caniemail's tables (`"outlook-mac"`, `"outlook-app"`, `"gmail-app"`, `"gmail-app-other"`, `"yahoo"`, `"aol"`,
  `"samsung-email"`, `"thunderbird"`, `"protonmail"`, `"fastmail"`, `"hey"`, `"gmx"`, `"web-de"`, `"orange"`,
  `"sfr"`, `"laposte"`, `"free-fr"`, `"t-online-de"`, `"mail-ru"`, `"ionos"`, `"wp-pl"`, `"rainloop"`). A problem is
  reported at its own severity for either; only one Elements assumes, unchecked, is a note.
- New: `validate(element, { emailClients })`, `render(element, { emailClients })` and
  `prepare(element, { emailClients })` report problems for the clients named. The default is the clients most email is
  read in: the four measured, Outlook for Mac, the Outlook and Gmail apps, Yahoo, AOL and Samsung Email. `[]` leaves out every email client problem, not the email's own (`email/width`,
  `email/layer`). For a root that isn't an Email the option is ignored, with an `email/clients-ignored` note. An
  unknown client throws a `TypeError`.
- New: `EMAIL_CLIENTS`, what's known of each client, with how closely the four were measured on 0.3.0 emails
  (classic Outlook 0.85 of words within 4px; Outlook.com, Gmail and Apple Mail about 1), and the types
  `EmailClient`, `EmailClientInfo`, `EmailClientMeasurement` and `ValidateOptions`. `DEFAULT_EMAIL_CLIENTS` lists the
  default ones, to report for them and more (`[...DEFAULT_EMAIL_CLIENTS, "gmx"]`).
- Docs: `GUIDE.md` and the agent skill say what an email's warnings name (`clients`, `fix`, `see`) and how to check
  more clients, with a script that renders an email and prints its problems with `formatDiagnostics()`.
- New: `email/phone-styles`, said once for an Email with phone styles or hidden content, for the clients that don't
  apply them on phones (the Gmail app with another account, some webmail): a note, or a warning where something hidden
  on desktop would then show nowhere. What a built-in component hides itself (a Menu's separators) doesn't count.
- New: `email/image-format`, a warning on an Image or a Video's thumbnail whose file is WebP (classic Outlook), AVIF
  or SVG, by its data: type, the format an image CDN is asked for (`?fm=webp`, `f_avif`, which wins over the file's
  extension) or its extension.
- New: `email/html-css`, a note on an Html block whose markup may have CSS or HTML an email client removes
  (`position`, CSS variables, gradients, box and text shadows, flex and grid, opacity, `object-fit`,
  `aspect-ratio`, a `<style>` in the body, newer color syntax, negative margins, `!IMPORTANT` in capitals, rgb()
  with spaces).
- New notes from caniemail's tables: `fontWeight` under 600 (other than 400) and `textTransform: "lowercase"` in
  classic Outlook; `borderRadius` in GMX, WEB.DE and Orange; `textDecoration` lines in the Gmail app with another
  account and some others; a root's `lang` and `dir` where webmail removes them.
- Changed: the note on hover in an email names the clients that don't show it (`clients`), and its message no longer
  does. `email/outlook-degraded` has `clients: ["outlook"]`; `email/font-fallback` names every client that loads no
  web font, and its advice moves from the message to `fix`; the web fonts note (`email/degraded` on `fonts`) names them
  too; `email/size` and `email/style-size` name Gmail and its apps, with a `fix`.
- Changed: `formatDiagnostics()` adds a diagnostic's clients, fix and where to see it to its line, so lines about
  email clients are longer.

### Where each block is in an Email's HTML

`render(email, { blockMap: true })` also returns `blocks`, for tools that preview an email: each block's place in the
template and the UTF-8 byte offset in `html` just after its outermost element's tag name
(`{ version, unit: "utf8", entries: [{ path, nodeId?, type, offset }] }`). The HTML is the same bytes as without the option.
`BLOCK_MAP_VERSION` says the format: 2, since each entry now says its component (`type`); 0.3.1's map, format 1, had
no `type`. With `pretty` it's an error (`render/block-map-pretty`). The types `BlockMap` and
`BlockMapEntry` are exported. Documented in REFERENCE.md.

### Which roots take each component, prop and style

Every component, prop and style now says which roots (`Email`, `Page`, `Document`, `Canvas`) take it. Templates that
validated before still validate, and render the same.

- New: `component/not-supported`, `prop/not-supported` and `style/not-supported`, errors for a component, prop or
  style under a root that doesn't take it, naming the roots that do. They're checked inside your own components too,
  against the root they're rendered in. A component no output of the root can draw is still `target/unsupported`, and
  a `PageNumber` outside a Document still `document/page-number`.
- New: a `component()`'s prop can be for some roots only: `prop.text({ label: "Motto", roots: ["Page"] })`.
- New: `@hyper-elements/react/inspect`, what each root takes and what a template holds, as data, without rendering.
  `describeComponents({ root })` lists the components a root takes, each prop and style with its kind, group
  (`Typography`, `Spacing`, …), default and roots, and the style blocks (`mobile`, `hover`) the root takes;
  `describeComponent(type, { root })` gives one. `inspect(element)` lists each component in a template with the roots
  that take it, whether its root does (`allowed`), what it's given and its problems, and every diagnostic `validate()`
  finds. Each result has a `version` (`INSPECT_VERSION`) that changes only with its shape.
- Docs: `REFERENCE.md` says where a component, prop or style isn't in every root ("Not in an Email.", "only in a
  Page"), and each style's group; `GUIDE.md` and the agent skill say it for Svg and PageNumber.

### Fixes

- **Email:** a `Button` narrower than its padding no longer draws its label a letter a line in Gmail and browsers. The
  email's `word-break: break-word`, there so a long link in text breaks rather than widen the email on phones, let the
  button size itself to one letter; its label now keeps its words whole (`word-break: normal` on the button's link) and
  the button grows to its longest word, as classic Outlook and Apple Mail already drew it. Found in captures of 0.3.0
  emails in Gmail on the web. Each button's link gains `word-break:normal` in its `style`; nothing else in the HTML
  changes.

## 0.3.0

### ⚠️ Breaking: every template written with Unlayer Elements has to migrate

Hyper Elements is a new package, `@hyper-elements/react`. The old syntax isn't in it, and there's no compatibility mode.
A name in both doesn't mean the code still works: `<Email>` is still there, but `<Email containerPadding={20}>` isn't,
and neither is `renderToHtml()`. `@unlayer/react-elements` stays at 0.2, so nothing changes until you move.

**To upgrade:** run `npx @hyper-elements/migrate src/emails --from unlayer-elements`. It lists what it would change; `--write`
replaces the templates (only those git can restore). It rewrites the imports and the JSX and keeps props, loops and
conditions; what it can't move is listed, and that file is left as it was to rewrite by hand.

| 0.2 | 0.3 |
|---|---|
| `renderToHtml(element)` | `const { html } = await render(element)` |
| `renderToPlainText(element)` | `const { text } = await render(element)` |
| `renderToJson(element)` | `const { design } = toDesign(element)`, from `@hyper-elements/react/builder` |
| `<Row layout="TwoEqual">`, `ColumnLayouts` | A `Row` of `Column`s |
| Styles as props (`backgroundColor="#000"`, `containerPadding`) | `style={{ backgroundColor: "#000" }}`, on the component they belong to |
| `headingType`, `altText` | `level`, `alt` |
| `<Paragraph>`, `ParagraphProps` | `<Text>`, `TextProps` (`ParagraphProps` stays as a deprecated alias) |

Also gone: `Body`, `UnlayerProvider`, `renderToHtmlParts` and the `values` prop. Designs saved in the builder aren't
affected: `fromDesign()` reads them, the older text tool's blocks included.

### What's new

A template has one root (`Email`, `Page`, `Document` or `Canvas`), its styles go in `style={{ }}`, and
`await render(element)` writes its HTML and plain text.

- New: the components, each with typed props and styles: `Section`, `Row`, `Column`, `Grid`, `Heading`, `Text`,
  `Span`, `Link`, `List`, `Button`, `Image`, `Divider`, `Menu`, `Social`, `Video`, `Table`, `Html`, page
  headers, footers and numbers for a `Document`, and shapes for a `Canvas`. `component()` and `prop()` make your own.
- New: `validate()` and `outline()` check a template without rendering it; `render()` returns its diagnostics.
- New: `Html`, markup written as it is (the builder's HTML block), given as `html` or as JSX in it.
- New: `@hyper-elements/react/builder`, `toDesign()` and `fromDesign()`, a template to the Unlayer builder's design
  JSON and back. What a text block's tool has no field for is drawn in the style of its own paragraph, and what else
  a tool has no field for is kept in the design as a hidden property of it; what the builder can't arrange comes back
  with the same look, flatter. `fromDesign()` takes a `toSafeHtml` for a
  design's markup.
- PDF and images: `@hyper-elements/react/pdf` and `@hyper-elements/react/image` write a `Document` as a PDF and
  a `Canvas` as a PNG or SVG, on the server, without a browser. Their engines (`@react-pdf/renderer`; `satori` and
  `@resvg/resvg-js`) are optional peer dependencies: install the ones you use. The main entry loads none.
- The package has no dependencies of its own (React is a peer): `@unlayer/exporters` and `@unlayer/types` are gone.
- Types for the main entry and `/builder` resolve under `moduleResolution: "node"` too.
- Docs: the READMEs, guides, examples and Storybook show the new components.

## 0.1.0

- Initial release
- React components for building emails, pages, and documents
- Server-side rendering support (Node.js, Next.js Server Components)
- Dependencies: @unlayer/exporters, @unlayer/types

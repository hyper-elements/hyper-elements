# @hyper-elements/react

Versions before 0.3.0 were published as `@unlayer/react-elements`.

## Unreleased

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
  left out, and `report` said so; it still says so for a phone padding that differs at the sides, which the builder
  has no place for on phones.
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

### Added

- **Your own elements as tools of Unlayer's builder.** An element made with `defineElement()` can be a custom tool there,
  edited by its props and drawn by Elements, with no tool written by hand. `registerTools(unlayer, elements)`
  (`@hyper-elements/react/builder`) registers each as a tool in the builder's custom JavaScript and returns their
  names. A tool's name is from its type (`acme.ProductCard` is `acme_product_card`, as `toolName()` gives it for an
  element or its type). It has a field for each prop, with the builder's editor for its kind: a whole number in its
  counter between the prop's `min` and `max`, one that isn't whole as text, a length in px in the counter, a font
  weight in a dropdown. It's drawn in the canvas and in what the builder exports. `toDesign(element, { customTools:
  true })` writes each of a template's own elements as its tool's block, where it was an HTML block of its markup;
  `fromDesign(design, { elements })` reads those blocks back as the elements, its code writing each by the name its
  type ends with (`<ProductCard />`), or with its namespace where that's another's too (`AcmeCard`), and listing their
  types to import. Without the options, both do what they did. `registerTools()`'s `tools` takes the builder's own settings for a tool: `properties` that aren't the
  element's props (a picker), and what the builder's `registerTool()` takes (`transformer`, `usageLimit`…). Each
  field keeps only a value its prop takes: one it doesn't (a price below its `min`) stays in the field with why under
  it, and the block keeps the value it had. One put back as the block has it holds nothing, and a saved value its prop
  doesn't take (the number `123` for a text), typed again as one it does, is kept as that. A link its user empties is a link to
  nothing (`{ href: "" }`, with its target), in a list, an object or a list of blocks too, not the prop left out: an element that falls
  back to a link of its own (`p.href ?? "…"`) does so only where none was given, as in a block just dragged in. One that's
  needed and has no `default` is asked for. A text, and a number or a length the builder keeps as text, is edited in a
  text field of `registerTools()`'s own, which gives a tool the text as it's typed whether the builder's `safeHtml` is
  on or off, and keeps what an input method composes once its user is done. A text of more than one line is typed in
  a box of lines, which keeps its line breaks. A list, an object or a list of blocks
  (`prop.list()`, `prop.object()`, `prop.blocks()`) is edited in a field of `registerTools()`'s own: a box for each item,
  with a field for each of its parts, to move, remove or add, its value given to the block once its user leaves a text
  and kept only where its prop takes it. A yes or no an item needs, with no default, is answered Yes or No, picked
  from a list that starts with neither, so No is told apart from not answered. Each field `registerTools()` draws itself, and a team's control where the
  builder keeps the prop's value or its text, gives the builder's AI the schema of what's kept. A color that can't be see-through gives the builder's picker `allowTransparent: false`. The
  tools are a document builder's too: there, the canvas and the export draw an element as a Page's markup, which the
  builder prints with its own page size and margins (`displayMode: "document"`). A block saved with a value its prop doesn't take, or with none for a prop its element needs, says what's
  wrong in the canvas and is an error in the builder's audit; its export fails, naming the block and why, as does an
  export while a field holds a value that isn't kept. What a failed export says is plain text, with `<`, `>` and `&`
  written as JSON escapes them (`\u003c`), as the builder writes it in place of the HTML. `fromDesign()` leaves such a block out and says so, as it does a block its element can't render with its values (two that don't go together); a saved number is read as it's written in decimal, as its field reads it, and a choice from its dropdown's text alone (the number `123` isn't the choice `"123"`). `toDesign()` refuses two elements that are one tool in the builder, as `registerTools()` does. An element
  its tool can't draw on its own, at the room the builder gives its block (one with a theme's token in its `render`),
  stays an HTML block, and `toDesign()`'s report says why. So does an element with a prop named as one of the
  builder's own values for a block, or as what React or Elements take from an element written in JSX (`id`, `key`,
  `ref`, `children`, `style`, `hidden`, `compat`), with a prop or a part of one named as what every object has
  (`toString`, `valueOf`), which wouldn't come back from a block, or with two choices of one text (`1` and `"1"`),
  which the builder's dropdown keeps as one: `registerTools()` refuses it. A block starts with values it can be drawn with: a prop its
  root doesn't take has no field there, one its element can go without starts unset where its empty value isn't one
  it takes (a list of at least one item), and one it needs that has no field (`editable: false`) starts with its
  `default`. `registerTools()` refuses a `default` its prop doesn't take (`min: 1, default: 0`), and a prop its
  element needs with no field and no `default`. It refuses one its element needs that a root of its tool's doesn't take
  too (a Document's, of an element that goes in an Email as well), as no block could be drawn there: the element's
  `roots` say where it goes. An image or a link saved with something in it in another shape than the builder's (an
  image's `{ src }`, a link's `{ values: { url } }`, or its address beside an empty `url`) is a value its prop doesn't
  take, not one emptied. A field holding a value that isn't kept is an error in its block's audit too: a builder that can be told
  its audit is out of date (`unlayer.invalidateAudits()`) is told as that changes, and as the field closes, as it
  keeps its audit till the design changes. A team's control gives each change with `{ typing: true }` as its user types, which holds it
  without a word until they're done. A block's text runs the way the design's does (right to left, where it's set so).
- **`checkValue()`: a field checked as its prop checks it.** `checkValue(spec, held)` checks what a field holds against
  the prop it edits (an element's `definition.props.price`): `{ ok: true, value }`, or `{ ok: false, message }` with why
  (`"expected a number from 0, not -5"`). An empty field is the prop not given, and a number's field holds its digits
  as text. An empty text that an item of a list or an object needs is none too (`"item 1, Name: is needed"`). It
  imports no React, so any editing app checks a field the same way, with the same words.
- **A property of your own, for an editor of your own.** `defineProperty()` defines a property once, as data: a name,
  the helper of `prop` it's made on, and the options its editor takes, each made with a helper too (`const currency =
  defineProperty({ name: "acme.currency", base: prop.number, options: { symbol: prop.text({ enum: ["$", "€", "£"],
  default: "$" }) } })`). Called, it's a prop, which takes what its base takes and its own options: `price: currency({
  label: "Price", min: 0, symbol: "€" })`. The value is its base's, with the prop's own limits; an option the property
  doesn't have, or a value that isn't the option's, is a type error, and refused where it's written. Any other prop is
  edited with its kind's editor, from what the prop says (a number's `min` and `max`): there's no editor to name.
  `describeElements()` gives a property's prop as `property` (its name, and its options as the prop has them),
  beside `editor` (its kind's), which an editor with no control by that name shows. The name stays in the types as
  it's written, in the property's, each prop's it makes and an element's with one (`price.editor.name` is
  `"acme.currency"`), with the prop's options as its editor is given them, so an editing app can tell from an
  element's type which properties it needs editors for. In Unlayer's builder you give your
  property's control to `registerTools()` in `editors`, under the property's name, as it's written
  (`{ render, mount }`): `EditorWidget<typeof currency>` types its value and options from the property, and it's given
  the prop's value as the prop has it, or none where the block has one the prop doesn't take. What it gives back is
  kept only where the prop takes it. An option named as what its prop takes, `editor`, `editorOptions`, or a name
  every object has (`toString`) is refused where the property is defined.
- **A text that's one of a few.** `prop.text({ label: "Tone", enum: ["calm", "loud"] })` takes one of the texts its
  `enum` lists: typed as those in `render`'s props and in JSX, checked as a `prop.choice()` is, and edited in a
  dropdown in Unlayer's builder.
- **A color that's opaque alone.** `prop.color({ label: "Text", transparency: false })` refuses a color that lets what's
  under it show (an rgba, an 8-digit hex, `transparent`). A color may be see-through by default, as before.
- **An element's prop with no label is refused** where the element is defined, and is a type error. `label` was
  already required by `prop`'s types.
- **An option a prop's helper doesn't take is refused** where it's written (`prop.number({ label: "Stars", mn: 1 })`),
  as it was a type error already: a JavaScript caller's mistyped option was dropped without a word.
- **The formats an element is for.** `defineElement({ …, roots: ["Email", "Page"] })` names the roots an element goes
  in; without `roots`, it goes in every one, as before. Under another root, `validate()` and `render()` give an
  `element/not-supported` error at its place (`A acme.InvoiceLine goes in a Document, not in an Email`), inside
  another element too, and `describeElements()` lists it under those roots alone. A list with no root, one that isn't
  a root's name, or a root twice is refused where the element is defined. In Unlayer's builder, its tool is offered in
  the display modes of its roots (`email` for an Email, `web` for a Page, `document` for a Document), and
  `registerTools()` refuses an element that goes only in a Canvas. In a document builder, which draws a block as a
  page's, an element's `roots` and its props' are checked as a Document's. `RootName` is exported from the main entry.

### Fixed

- **A font weight prop's type.** `render` got a `prop.fontWeight()`'s value typed as any number, which a style's
  `fontWeight` doesn't take. It's typed as the weights it can be (100 to 900), so `style={{ fontWeight: weight }}`
  compiles.
- **An image in a Row, in the builder.** `toDesign()` sized an `Image` in a Row's `Column`, in an Email or a Page, as
  a share of the whole Row, and the builder drew it at that share of its own column: a 260px image filling a column
  half the Row's width came back from `fromDesign()` 130px wide. It's now sized against its own column.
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

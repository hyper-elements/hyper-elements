---
title: "Visual editing"
description: "Turn a design into Unlayer design JSON for its builder with toDesign(), and read an edited builder design back as a design with fromDesign()."
---

You or an agent writes the design in code. Someone else changes the copy in a visual editor. You don't maintain two versions, and you don't hand-build the builder's design JSON.

`@hyper-elements/react/builder` connects your designs to Unlayer's builder, the drag-and-drop email and page editor:

- `toDesign(element)` writes a design as a builder design, the builder's design JSON, for its `loadDesign()`.
- `fromDesign(design, options)` reads a builder design back as a design: an element to render, and its JSX source.

Rendering needs no Unlayer account or API key. The builder is Unlayer's product, with its own project setup.

## Design to builder design

```tsx
import { mkdir, writeFile } from "node:fs/promises";
import { toDesign } from "@hyper-elements/react/builder";
import { Email, Text } from "@hyper-elements/react";

const { design, report } = toDesign(
  <Email width={600}>
    <Text>Welcome to your new workspace.</Text>
  </Email>
);
for (const line of report) console.warn(line);
await mkdir("output", { recursive: true });
await writeFile("output/design.json", JSON.stringify(design, null, 2));
```

`design` is a serializable object with `body`, `counters` and `schemaVersion`. It holds the builder's structure, not HTML, and no Elements data. Keep the schema version and counters it writes.

`toDesign()` is synchronous. It takes an `Email`, a `Page` or a `Document`. A `Canvas` has no builder design. It renders the design once with React, as `render()` does, so hooks, Context, Fragments and your own components work, at the root too.

## The report

`report` lists what the builder can't hold as it is, and what it changes when it loads the design, one line each, with the path to the block. It's empty when everything maps to a builder tool and the builder draws the design as it is on every plan, apart from what the builder adds itself, such as a watermark. A `Table` in an `Email` with a column of a fixed width, where the builder's columns are shares of the table, for example:

```text
root.children[1]: the builder's table doesn't draw it as it is (a column of a fixed width): it's an HTML block of its own markup in the builder (it can be moved, not edited)
```

Read the report before you promise an editor user that a block is editable.

## What the builder holds

The builder holds what its tools can. This happens to the rest:

- **Hidden properties.** A style or prop a tool has no field for is a hidden property of that tool. It's kept in the builder design under its own name and drawn by Elements, but the builder shows no control for it yet.
- **An Email's pictures.** A `Canvas` in an Email, or an `Svg` on its own there, is a picture (see [Email](/docs/outputs/email#a-canvas)): it goes to the builder as an image of its file. Pass `toDesign()` the same `assets` as `render()` (but no `blob:` URLs, see below), and upload the files `render()` returns: each image links to the same file, so what the editor exports shows what `render()` sends. On phones the editor scales an image with its column (a 200px picture in a 552px column is about 36% of it), where `render()` keeps it at its own width until the column is narrower. An editor user can swap the image, not edit the drawing. It comes back from `fromDesign()` as an `Image`. Without `assets`, an Email with a picture can't go to the builder, and the error says what to pass.

```tsx
const assets = { baseUrl: "https://cdn.example.com/email/", draw: emailImages({ fonts }) };
const { files } = await render(<Launch />, { assets }); // upload these
const { design } = toDesign(<Launch />, { assets });
```

`toDesign()` takes `assets: { url }` too, as `render()` does: each image links where `url` says. Give it a hosted file's address or a `data:` URI, not the `blob:` URLs an [editor's preview](/docs/outputs/email#in-an-editors-preview) uses: the builder runs in a frame on another site, where a browser loads no `blob:` URL of your page, so every picture would be broken. A design you keep or send needs hosted files: Gmail drops `data:` images.

- **HTML blocks.** What no tool shows (a `Layer`, a page's `Svg`, a box nested in a column, your own `defineElement()`) goes in as an HTML block of its rendered markup. An editor user can move it, not edit it. Its plain text is kept with it, link URLs included. If someone edits the HTML in the builder, `fromDesign()` writes the plain text from the new HTML, and its report says so. In a `Document`, the builder keeps an HTML block but doesn't draw or export it, so it isn't in the builder's PDF. The report names each one.
- **Part of a text hidden on phones or desktops.** The builder's text has no hiding for part of a text, only for a whole block. A `Text`, `Heading`, `List`, `Link` or `Button` with a `Span`, a `Link` or a `ListItem` in it that has `hidden` goes in as an HTML block, so those words stay hidden where they were. The report says so. A block hidden as a whole stays the builder's own.
- **A `Column`'s display condition.** The builder has display conditions on rows and blocks, not on columns, so each of the `Column`'s blocks gets it, around one of its own. A background or a border on the `Column` shows whatever the condition says. The report says so. Conditions nested in each other are joined where the builder has one place for them. `fromDesign()` reads at most 2,000 characters before and after a block, so where they'd be longer together, the inner one stays in the markup of an HTML block, and the report says so.
- **Tables.** A `Table` is the builder's table: its header and footer rows, each cell's words and each column's share, what its rows share (text styles, background, padding) and each cell's own. Its lines are the builder's too: the same lines around every cell are its border, a line between rows (`rowBorder`) its line between rows, and any other line a cell has is that cell's own border. Cells side by side keep a line each unless the Table collapses them. A cell across columns is one merged cell, the border around the table and its width are the builder's, and a row's and a cell's `id` are kept. These need an Unlayer editor whose table has them; an older one ignores the fields it doesn't know. In an `Email` or a `Page`, a table the builder would still draw otherwise stays an HTML block, which draws it exactly: one with a column of a fixed width, a row with fewer cells than its columns, a header row below its first rows, phone values, an `id` on a block or a list item in a cell, space between a cell's blocks or a list's indent that isn't what the builder draws itself (a list at 40px, with the browser's margins around it and around a heading), a list in a cell with a font size or a line height of its own, a half-transparent background, a width that isn't at the left of its place or is wider than it, or, in a `Page`, a px width with no `maxWidth` (the builder's table shrinks in a narrow window) or a border around it that collapses with its cells' lines. In a `Document`, where the builder doesn't draw an HTML block, it's the builder's table all the same, and the report says what it draws otherwise. A table with an image in a cell, or a row, a cell or words in a cell hidden on phones or desktops, stays an HTML block. The report says each. `fromDesign()` reads a table back as a `Table`, one made in the builder too, with the lines the builder draws; a row's or a cell's id that starts with `u_` is left out.

Two smaller details: a line height goes into the builder's field as a whole percentage, as browsers draw it, so `24px` at 13px becomes `185%`, a twentieth of a pixel taller there. The builder has no page numbers yet, so a `PageNumber` goes in as its token, which the editor's PDF prints as it is. The report says so.

The report also says where the builder draws a design differently, and on which plans:

- **An email's width.** An `Email` wider than 900px becomes 900px wide.
- **A document's page.** The builder has one margin for every side, the widest of the `Document`'s, and draws it at most a quarter of the page's shorter side wide, and 250px at most: 198px on A4. On a plan without page format controls, the page also becomes A4 portrait with the builder's 96px margin, and a save there keeps that page for every plan. A margin of 0 is kept. The report says what each kind of plan draws. A `Document` that sets no margin has 48px, so this happens to it too: `margin={96}` or `margin={0}` on an A4 portrait `Document` keeps its page the same on every plan.
- **A document's header and footer.** The builder draws a `Document`'s `PageHeader` and `PageFooter`, and puts them in its PDF, only on plans with headers and footers. Its HTML export leaves them out on every plan. Those aren't the same plans as the ones with page format controls.

This is how editor 1.521.0 and later draw a design. Earlier editors draw a document's page differently.

## Load it in the builder

Create the editor, load the builder design when it's ready, and export when the user is done:

```html
<div id="editor" style="height: 80vh"></div>
<script src="https://editor.unlayer.com/embed.js"></script>
<script>
  const editor = unlayer.createEditor({
    id: "editor",
    displayMode: "email",
    // Add your projectId and allowed domain for your deployed integration.
  });
  editor.addEventListener("editor:ready", async () => {
    const response = await fetch("./output/design.json");
    editor.loadDesign(await response.json());
  });
  function save() {
    editor.exportHtml(({ design, html }) => {
      // Store `design` in your application. Load it next time to keep the edits.
    });
  }
</script>
```

Match the editor's `displayMode` to the design's root: `email` for an `Email`, `web` for a `Page`, `document` for a `Document`. Which tools and features the editor offers depends on its version and your project's configuration. Unlayer's docs cover [installing the editor](https://docs.unlayer.com/builder/installation) and [loading and saving designs](https://docs.unlayer.com/builder/load-and-save-designs).

> **Warning:** Once an editor user has changed a builder design, store their latest JSON and load that. Regenerating the builder design from your React source and reloading it overwrites their changes. Keep the design's source and the saved builder designs as separate records.

## Builder design back to a design

```tsx
import { readFile } from "node:fs/promises";
import { fromDesign } from "@hyper-elements/react/builder";
import { render } from "@hyper-elements/react";

const saved = JSON.parse(await readFile("edited.design.json", "utf8"));
const { element, code, report } = fromDesign(saved, { displayMode: "email" });
const { html, text } = await render(element);
```

- `element` renders the builder design. `render(element)` gives HTML and a plain-text body that match the edits, ready to [send](/docs/guides/sending).
- `code` is the same design as JSX in the new elements.
- `report` lists what the design can't hold.
- `issues` holds the same lines as data, in the same order, so an app can sort them without reading them: each one's `code`, its `path` (in the builder design, `rows[0].columns[1].contents[2]`) and the `id` of the row, column or tool it's about. A line about one value has its `field`: the key in the tool's or row's values (`letterSpacing`, or `_override.mobile.letterSpacing` for its value on phones), the CSS property where it's one style in a text (`text-shadow`), or, for what's read but not taken, the element's part and name (`style.letterSpacing`, `props.href`). Two values of one block are two issues with the same `code` and `path`, told apart by their `field`. A line about a whole block, several values or the whole design has none. The codes are `builder/left-out` (a value or setting is left out), `builder/block-left-out` (a whole block is), `builder/link-unset` (a link is `"#"` until one is set), `builder/written-otherwise` (kept, written another way) and `builder/markup` (a tool's text is an `Html` block). Treat a code you don't know as `builder/left-out`.

Pass the `displayMode` the builder design was made in: `email` gives an `Email`, `web` a `Page`, `document` a `Document`. Without one, a builder design with a header, a footer or a page break becomes a `Document`, any other an `Email`. `name` sets the component's name in `code`. `fromDesign()` reads builder designs made by `toDesign()`, edited in the builder, or made there from scratch. The builder's own HTML blocks come back as `Html` blocks. A builder design with translations is read in its own language, and `report` says a tool's translations aren't read; `fromDesign(saved, { language: "fr" })` reads it in one of them, each language a template of its own.

### What comes back

The builder design as it stands, with its sample values. A builder design holds content and settings, not code, so the original's props, loops, conditions, hooks and event handlers don't come back.

What the builder can't arrange comes back with the same look, but flatter:

- a `Section` around several `Row`s comes back as a `Section` each;
- a box's padding comes back on its blocks;
- a `Grid` comes back as `Row`s of `Column`s.

The space between blocks comes back as padding too. A `Column` with `gap: 16` comes back like this, drawn the same:

```tsx
<Column style={{ padding: 32, backgroundColor: "#ffffff" }}>
  <Heading style={{ fontSize: 24 }}>{"Welcome, "}<MergeTag name="first_name" /></Heading>
  <Text style={{ padding: [16, 0, 0, 0] }}>Your Pro workspace is ready.</Text>
</Column>
```

Ids come back where something can use them. An id the builder numbers itself (`u_content_text_1`) comes back only where the builder design refers to it, in a link, a selector or a script. A row's or a tool's anchor is its id where it has none of its own. An id a template doesn't take, such as `9intro`, becomes one it does (`id-9intro`), and the design's links to it change with it. The report says so.

### Untrusted builder designs: `toSafeHtml`

A builder design's markup comes back as it is. If your builder designs can hold content you don't trust, pass your sanitizer as `toSafeHtml`, a function from an HTML string to a safe one. Every builder HTML block's markup, and every text's before it's read, goes through it:

```tsx
const { element } = fromDesign(saved, { displayMode: "email", toSafeHtml });
```

## Limits

- A component that is async or suspends makes `toDesign()` throw, as it makes `render()` reject. Fetch data before you build the tree.
- Plain markup among the elements (a `<div>`, a `<b>`) makes `toDesign()` throw too. Use the elements, or an `Html` block for raw HTML, which the editor edits as HTML.
- Don't construct or guess a builder design's JSON by hand. Generate it with `toDesign()`.

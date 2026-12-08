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

`design` is a serializable object with `body`, `counters` and `schemaVersion`. It holds the builder's structure, not HTML. What Elements adds for itself, the builder keeps without showing: hidden properties, and the values a `Document`'s `Menu` and `Video` carry (both below). Keep the schema version and counters it writes, and store the design whole: every key, the ones your own schema doesn't know too.

`toDesign()` is synchronous. It takes an `Email`, a `Page` or a `Document`. A `Canvas` has no builder design. It renders the design once with React, as `render()` does, so hooks, Context, Fragments and your own components work, at the root too.

## The report

`report` lists what the builder can't hold as it is, and what it changes when it loads the design, one line each, with the path to the block. It's empty when everything maps to a builder tool and the builder draws the design as it is on every plan, apart from what the builder adds itself, such as a watermark. A `Table` in an `Email` with a column of a fixed width, where the builder's columns are shares of the table, for example:

```text
root.children[1]: the builder's table doesn't draw it as it is (a column of a fixed width): it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)
```

Read the report before you promise an editor user that a block is editable.

## What the builder holds

The builder holds what its tools can. Four things happen to the rest:

- **Hidden properties.** A style or prop a tool has no field for is a hidden property of that tool. It's kept in the builder design under its own name and drawn by Elements, but the builder shows no control for it yet.
- **HTML blocks.** What no tool shows (a `Layer`, an `Svg`, a box nested in a column, your own `defineElement()`) goes in as an HTML block of its rendered markup. An editor user can move it, and no tool edits it, as the report says. The builder's HTML field shows its markup, and what's typed there is saved. The editor's document mode has no menu or video, so in a `Document` a `Menu` and a `Video` are HTML blocks too. A PDF can't play a video, so a `Document`'s `Video` is its thumbnail linked to it with a play icon over it, or a link with its title where it has no thumbnail. Elements' own PDF draws the thumbnail without the icon. A `Video` inside another HTML block (a `Layer`, a box in a column) is its thumbnail there too, and so is one your own `defineElement()` renders; the report names that block, not the `Video`. A `Document`'s `Menu` or `Video` fills its column in the builder, unless a `Column` around it has a width or a limit of its own, which it keeps. It's drawn as Elements draws it, in the text styles and the theme it inherits. Of those, `fromDesign()` returns what the builder holds (the `Document`'s color, font and weight, and the block's own), so a line height, a size or a case it only inherits isn't in the code that comes back. A `Document` has no phone layout, so its HTML blocks have no phone rules, and they carry its `dir` (`"auto"` too), so what's inside a block runs in the `Document`'s direction. A row's columns run in the editor's own direction, which your page sets: for a right-to-left `Document`, pass `textDirection: "rtl"` when you create the editor, or call `setTextDirection("rtl")` on it. Without it the builder keeps a row's columns left to right, with each block right to left inside. The editor's document mode draws and exports HTML blocks from version 1.544.0. Earlier versions keep them but don't draw them, so they're missing from the page and the PDF. The report names each one.
- **Part of a text hidden on phones or desktops.** The builder's text has no hiding for part of a text, only for a whole block. A `Text`, `Heading`, `List`, `Link` or `Button` with a `Span`, a `Link` or a `ListItem` in it that has `hidden` goes in as an HTML block, so those words stay hidden where they were. The report says so. A block hidden as a whole stays the builder's own.
- **Tables.** A `Table` is the builder's table: its header and footer rows, each cell's words and each column's share, what its rows share (text styles, background, padding) and each cell's own. Its lines are the builder's too: the same lines around every cell are its border, a line between rows (`rowBorder`) its line between rows, and any other line a cell has is that cell's own border. Cells side by side keep a line each unless the Table collapses them. A cell across columns is one merged cell, the border around the table and its width are the builder's, and a row's and a cell's `id` are kept. These need an Unlayer editor whose table has them; an older one ignores the fields it doesn't know. In an `Email` or a `Page`, a table the builder would still draw otherwise stays an HTML block, which draws it exactly: one with a column of a fixed width, a row with fewer cells than its columns, a header row below its first rows, phone values, a half-transparent background, a width that isn't at the left of its place or is wider than it, or, in a `Page`, a px width with no `maxWidth` (the builder's table shrinks in a narrow window) or a border around it that collapses with its cells' lines. In a `Document`, it's the builder's table all the same, and the report says what it draws otherwise, but for three it has no line for: a column of a fixed width (the builder's columns are shares of the table), a half-transparent background, and a width or a max width of 0. A table with an image in a cell, or a row, a cell or words in a cell hidden on phones or desktops, stays an HTML block. The report says each. `fromDesign()` reads a table back as a `Table`, one made in the builder too, with the lines the builder draws; a row's or a cell's id that starts with `u_` is left out.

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
    // A Document with HTML blocks needs editor 1.544.0 or later; without a version this loads the stable release.
    // version: "latest",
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

Match the editor's `displayMode` to the design's root: `email` for an `Email`, `web` for a `Page`, `document` for a `Document`. Which tools and features the editor offers depends on its version and your project's configuration. For a `Document` with HTML blocks, load editor 1.544.0 or later: without a `version`, `createEditor()` loads the editor's stable release, which can be older, so pass `version: "latest"` or a version number. Unlayer's docs cover [installing the editor](https://docs.unlayer.com/builder/installation) and [loading and saving designs](https://docs.unlayer.com/builder/load-and-save-designs).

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

Pass the `displayMode` the builder design was made in: `email` gives an `Email`, `web` a `Page`, `document` a `Document`. Without one, a builder design with a header, a footer or a page break becomes a `Document`, any other an `Email`. `name` sets the component's name in `code`. `fromDesign()` reads builder designs made by `toDesign()`, edited in the builder, or made there from scratch. The builder's own HTML blocks come back as `Html` blocks. A `Document`'s `Menu` and `Video` come back as themselves: their HTML block holds the values the builder's menu or video tool would, and `fromDesign()` reads it by them while its markup and those values are as `toDesign()` wrote them. White space at the markup's ends doesn't count: a key in the builder's HTML field adds it, and nothing is drawn for it. Nor do the usual things a store does to a value: an empty one (`""`, an empty list) saved as `null` or left out, a string's ends trimmed, a line break saved another way, keys in another order. A string comes back as your store kept it, so a trimmed separator or item is the trimmed one. Once its markup is edited, or those values are changed any other way (a number saved as a string, `false` left out), it comes back as an `Html` block of the markup the builder shows, and the report says so. A store that leaves `_drawnFrom` out altogether gives an `Html` block too, with no line in the report: nothing in the design says what the block was. So does a version of Elements from before these blocks: read a design with the version that wrote it or a later one, or an earlier one returns `Html` blocks and says `_drawnFrom` isn't read. What a block carries tells a change from none; it doesn't stop one made by hand. A design changed outside the builder, with its hashes made to match, comes back from the values the block carries, not from the markup the builder draws, and `toSafeHtml` isn't called for that block. Its links and its video's address are still checked as any `Menu`'s and `Video`'s are. An `Html` block gives a PDF and the plain-text body its plain text only, so an edited `Menu` keeps its words there without their links, and an edited `Video` drawn as its thumbnail shows nothing.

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

### Untrusted builder designs: `toSafeHtml`

A builder design's markup comes back as it is. If your builder designs can hold content you don't trust, pass your sanitizer as `toSafeHtml`, a function from an HTML string to a safe one. Every builder HTML block's markup, and every text's before it's read, goes through it. A `Document`'s `Menu` or `Video` that comes back as itself is read from the builder's values, as a menu or video block is, not from its markup:

```tsx
const { element } = fromDesign(saved, { displayMode: "email", toSafeHtml });
```

## Limits

- A component that is async or suspends makes `toDesign()` throw, as it makes `render()` reject. Fetch data before you build the tree.
- Plain markup among the elements (a `<div>`, a `<b>`) makes `toDesign()` throw too. Use the elements, or an `Html` block for raw HTML, which the editor edits as HTML.
- Don't construct or guess a builder design's JSON by hand. Generate it with `toDesign()`.

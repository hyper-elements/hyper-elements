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

`report` lists what the builder can't hold as it is, and what it changes when it loads the design, one line each, with the path to the block. It's empty when everything maps to a builder tool and the builder draws the design as it is on every plan, apart from what the builder adds itself, such as a watermark, and from the room in a Row on phones (below). A `Table` in an `Email` with a column of a fixed width, where the builder's columns are shares of the table, for example:

```text
root.children[1]: the builder's table doesn't draw it as it is (a column of a fixed width): it's an HTML block of its own markup in the builder (it can be moved, not edited)
```

Read the report before you promise an editor user that a block is editable.

## What the builder holds

The builder holds what its tools can. Two things happen to the rest:

- **Hidden properties.** A style or prop a tool has no field for is a hidden property of that tool. It's kept in the builder design under its own name and drawn by Elements, but the builder shows no control for it yet.
- **HTML blocks.** What no tool shows (a `Layer`, an `Svg`, a box nested in a column, your own `defineElement()`) goes in as an HTML block of its rendered markup. An editor user can move it, not edit it. In a `Document`, the builder keeps an HTML block but doesn't draw or export it, so it isn't in the builder's PDF. The report names each one.
- **Room in a Row.** The builder's columns always fill their row. Where a `Row`'s children leave room, the room goes in as columns of space where the Row's `justifyContent` puts it, so each child keeps the width Elements draws it at. A column of space holds a block with no height: where the Row's columns stack it takes no room on any screen, with nothing to hide, and a block an editor user puts in it is drawn on phones like any other. Where none of the Row's children shows on phones, its room is hidden there too, and where none shows on desktops, the Row has no room there. A child that isn't a `Column` fills its column where the Row sizes it: by its `width`, its `flex`, or a `minWidth` or `maxWidth` in %. A block of text does that with no width of its own, so its padding and its border stay inside the column. With none of them, a `Button` stays as wide as its label and an `Image` no wider than its file. A `Divider` with padding in a `Page` or a `Document` keeps its own `width` inside its padding. The builder's columns are shares of the row, so in a `Page`, and on phones in a `Row` with `stackOnMobile={false}`, one of a px width narrows on a screen narrower than the root, as any px `Column` does. Two kinds of child keep a px width in a `Row` with `stackOnMobile={false}`, as Elements does. A child alone in the Row that fits a 320px screen with the Row's sides goes in one whole column at its own width, at the side the room leaves it, with no column of space: a `Button` or a `Divider` with no padding at any side, and at the left a `Text` or a `Heading` with no padding or border. In a `Page` or a `Document`, a `Button` alone does at any width: the builder narrows it with the screen, as Elements does. A `Table` alone at the left keeps its own sizes there, whatever its width (in an `Email`, a `Table` whose only size is a px `width`). The Row's padding, and the space above and below the Row, are then the child's block's (its `containerPadding`), on phones too. Any other wider child, one hidden on phones or on desktops, one the builder holds as an HTML block, a `List`, and a child in a Row that runs right to left keep their columns of space, and narrow with them. And in an `Email`, children that are each a `Button`, a `Divider`, a `Text` or a `Heading` with no padding or border, each of a px width, and together fit a 320px screen, keep their widths: the columns of space give way first. For the same reason, in a `Row` with `stackOnMobile={false}` the width on phones (`mobile.width`) of a child that isn't a `Column` is left out, and `report` says so; a `Divider` with padding keeps its phone width, which is its line's length. In a `Page` and a `Document`, a limit on phones that's a share of the Row (`mobile.maxWidth: "50%"`) is left out and said too.
- **A Row's border beside its room, on phones.** A Row's border is its columns' in the builder, so a column of space has the Row's lines on it. Where the Row stacks, that column is hidden on phones and the child beside it takes the Row's side line there. Those are the builder's phone values: they need a plan with Mobile Design Mode and an editor that hides a column on a device (1.553.0 and later), and for the side line in a `Page`, an editor that draws a column's phone border there. In an `Email` they start at 480px, and the builder stacks its columns from the email's width + 20px down. Where the columns stack and the phone values don't apply, the Row's border is split: the column of space's lines are drawn above or below the Row's children. The report doesn't say so. A Row with no border needs none of this.
- **Right to left.** The builder's rows run the way its editor is set, not the way the design says. For a root with `dir="rtl"`, call `unlayer.setTextDirection("rtl")` when you load the design: the room in a Row, and the Row's side padding and side lines, are placed for rows that run right to left, so without the call a Row's children sit at the other side, and its sides at the other end of the row. A `Row` with a `dir` of its own has its children at its own side of the row, in the root's order: the builder's row has no direction, and the report says its `dir` is left out. In an `Email`, a Row that wraps (`flexWrap`) starts its children at the left whatever its direction, as Elements draws it.
- **Part of a text hidden on phones or desktops.** The builder's text has no hiding for part of a text, only for a whole block. A `Text`, `Heading`, `List`, `Link` or `Button` with a `Span`, a `Link` or a `ListItem` in it that has `hidden` goes in as an HTML block, so those words stay hidden where they were. The report says so. A block hidden as a whole stays the builder's own.
- **Tables.** A `Table` is the builder's table: its header and footer rows, each cell's words and each column's share, what its rows share (text styles, background, padding) and each cell's own. Its lines are the builder's too: the same lines around every cell are its border, a line between rows (`rowBorder`) its line between rows, and any other line a cell has is that cell's own border. Cells side by side keep a line each unless the Table collapses them. A cell across columns is one merged cell, the border around the table and its width are the builder's, and a row's and a cell's `id` are kept. These need an Unlayer editor whose table has them; an older one ignores the fields it doesn't know. In an `Email` or a `Page`, a table the builder would still draw otherwise stays an HTML block, which draws it exactly: one with a column of a fixed width, a row with fewer cells than its columns, a header row below its first rows, phone values, a half-transparent background, a width that isn't at the left of its place (in a `Row`, columns of space place it) or is wider than it, or, in a `Page`, a px width with no `maxWidth` (the builder's table shrinks in a narrow window) or a border around it that collapses with its cells' lines. In a `Document`, where the builder doesn't draw an HTML block, it's the builder's table all the same, and the report says what it draws otherwise. A table with an image in a cell, or a row, a cell or words in a cell hidden on phones or desktops, stays an HTML block. The report says each. `fromDesign()` reads a table back as a `Table`, one made in the builder too, with the lines the builder draws; a row's or a cell's id that starts with `u_` is left out.

Two smaller details: a line height goes into the builder's field as a whole percentage, as browsers draw it, so `24px` at 13px becomes `185%`, a twentieth of a pixel taller there. The builder has no page numbers yet, so a `PageNumber` goes in as its token, which the editor's PDF prints as it is. The report says so.

The report also says where the builder draws a design differently, and on which plans:

- **An email's width.** An `Email` wider than 900px becomes 900px wide.
- **A document's page.** The builder has one margin for every side, the widest of the `Document`'s, and draws it at most a quarter of the page's shorter side wide, and 250px at most: 198px on A4. On a plan without page format controls, the page also becomes A4 portrait with the builder's 96px margin, and a save there keeps that page for every plan. A margin of 0 is kept. The report says what each kind of plan draws. A `Document` that sets no margin has 48px, so this happens to it too: `margin={96}` or `margin={0}` on an A4 portrait `Document` keeps its page the same on every plan.
- **A document's header and footer.** The builder draws a `Document`'s `PageHeader` and `PageFooter`, and puts them in its PDF, only on plans with headers and footers. Its HTML export leaves them out on every plan. Those aren't the same plans as the ones with page format controls.

This is how editor 1.521.0 and later draw a design, apart from the room in a Row on phones (above). Earlier editors draw a document's page differently.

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

Pass the `displayMode` the builder design was made in: `email` gives an `Email`, `web` a `Page`, `document` a `Document`. Without one, a builder design with a header, a footer or a page break becomes a `Document`, any other an `Email`. `name` sets the component's name in `code`. `fromDesign()` reads builder designs made by `toDesign()`, edited in the builder, or made there from scratch. The builder's own HTML blocks come back as `Html` blocks.

### What comes back

The builder design as it stands, with its sample values. A builder design holds content and settings, not code, so the original's props, loops, conditions, hooks and event handlers don't come back.

What the builder can't arrange comes back with the same look, but flatter:

- a `Section` around several `Row`s comes back as a `Section` each;
- a box's padding comes back on its blocks;
- a `Grid` comes back as `Row`s of `Column`s;
- a `Row`'s columns of space come back as `Column`s holding an invisible `Divider`.

The space between blocks comes back as padding too. A `Column` with `gap: 16` comes back like this, drawn the same:

```tsx
<Column style={{ padding: 32, backgroundColor: "#ffffff" }}>
  <Heading style={{ fontSize: 24 }}>{"Welcome, "}<MergeTag name="first_name" /></Heading>
  <Text style={{ padding: [16, 0, 0, 0] }}>Your Pro workspace is ready.</Text>
</Column>
```

### Untrusted builder designs: `toSafeHtml`

A builder design's markup comes back as it is. If your builder designs can hold content you don't trust, pass your sanitizer as `toSafeHtml`, a function from an HTML string to a safe one. Every builder HTML block's markup, and every text's before it's read, goes through it:

```tsx
const { element } = fromDesign(saved, { displayMode: "email", toSafeHtml });
```

## Limits

- A component that is async or suspends makes `toDesign()` throw, as it makes `render()` reject. Fetch data before you build the tree.
- Plain markup among the elements (a `<div>`, a `<b>`) makes `toDesign()` throw too. Use the elements, or an `Html` block for raw HTML, which the editor edits as HTML.
- Don't construct or guess a builder design's JSON by hand. Generate it with `toDesign()`.

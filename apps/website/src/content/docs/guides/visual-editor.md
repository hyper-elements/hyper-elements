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

The builder holds what its tools can. Two things happen to the rest:

- **Hidden properties.** A style or prop a tool has no field for is a hidden property of that tool. It's kept in the builder design under its own name and drawn by Elements, but the builder shows no control for it yet.
- **HTML blocks.** What no tool shows (a `Layer`, an `Svg`, a box nested in a column, your own `defineElement()`) goes in as an HTML block of its rendered markup. An editor user can move it, not edit it. In a `Document`, the builder keeps an HTML block but doesn't draw or export it, so it isn't in the builder's PDF. The report names each one.
- **Room in a Row.** The builder's columns always fill their row. Where the children of a plain `Row` leave room (one `Column` at 50%, two at 25%), the room goes in as columns of space where the Row's `justifyContent` puts it, so each child keeps the place and the width Elements draws it at. A column of space holds an `Html` block with no height, has no padding and no border, and is hidden on no device: where the Row's columns stack on phones it takes no room. A child that isn't a `Column` fills its column where the Row sizes it: by its `width`, its `flex`, or a `minWidth` or `maxWidth` in %. A block of text does that with no width of its own, so its padding and its border stay inside the column. A `Button` or an `Image` fills its column whatever sized it, a `maxWidth` in px alone too, as Elements draws it as wide as its cell. Where the columns stack on phones, an `Image` whose width is a share of its column (`width: "100%"` in a 50% `Column`, or a plain Row's child that's a share of the Row) has that share as its phone value (or the smaller share its `maxWidth` gives), so it fills the stacked column as Elements draws it, in a Row its `Column`s fill too; one with a width or a limit in px keeps it, and so does one in a `Column` with a phone `width` or `maxWidth` of its own. In an `Email`, the builder's columns stack from its width + 20px but its phone values start at 480px, so between those widths such an image is still as wide as on desktop. The Row's side padding stays on its first and its last child's columns, so a painted or bordered `Column` at the Row's end is painted over that padding too, as in a Row its children fill. A Row of one child needs no phone values to keep its room (a `Column`'s own phone values are still written). A Row of two or more has its gap and its side padding on phones from its columns' phone values, exactly as a Row its children fill has. With widths, gaps and padding in whole px, each child is within 1px of Elements' place and width at the design's width. In a `Page` drawn narrower than its design width, the Row's side padding, which is in px, is part of its columns' shares, so a child is narrower than Elements draws it by up to that padding times how much the window shrank. The ids the builder numbers (`u_column_3`, `u_content_html_2`) move on by each column of space.
- **Any other Row with room.** A `Row` is plain when all of these hold: each child is 1px wide or more; no `dir` of `rtl` or `auto` is on it, around it or on the root; it has no border at its sides (lines above and below only are fine) and none on phones; it has no `width`, `minWidth` or `maxWidth`, and nothing around it, such as a `Section`'s side border, makes it narrower than the root; its `Email` is no wider than 900px, the widest the builder makes one; in an `Email` and a `Page` it stacks on phones (no `stackOnMobile={false}`); its `Page` has no `breakpoints.mobile` other than 480, the width the builder's page stacks at; no child is hidden on phones or desktops; in a `Page`, every child's `width` is a `%`, with no `minWidth` or `maxWidth` in px, and so is every child that isn't a `Column` in a `Document`, whose page the builder draws narrower on some plans; in a `Page` or a `Document`, no child is a `Divider` with a `width`; and no child of it is a `Text`, `Heading` or `List` with a phone `width` or `maxWidth` other than 100%, which the builder's text has no field for. In any other Row the builder's columns fill the row, so its children are drawn wider than Elements draws them, and a child that isn't a `Column` goes in with its own sizes. The report has one line for each such Row, with the first of those that doesn't hold:

  ```text
  root.children[2]: the builder's row has no room beside its columns here (a Row with a border): its columns fill the row
  ```

  The reasons are `a child with no width`, `a Row that runs right to left`, `a Row with a border`, `a Row narrower than the builder's row`, `an email wider than the builder's 900px`, `a Row that stays side by side on phones`, `a Page with its own phone breakpoint`, `a child hidden on a device`, `a width that isn't a share, in a Page` (or `in a Document`), `a Divider placed by its text's alignment` and `a block of text with its own width on phones`. A `Divider` with a `width` alone in its Row, in a `Page` or a `Document`, gets no line where only that keeps the Row from being plain: the builder draws it in its whole column where Elements does.
- **Part of a text hidden on phones or desktops.** The builder's text has no hiding for part of a text, only for a whole block. A `Text`, `Heading`, `List`, `Link` or `Button` with a `Span`, a `Link` or a `ListItem` in it that has `hidden` goes in as an HTML block, so those words stay hidden where they were. The report says so. A block hidden as a whole stays the builder's own.
- **Tables.** A `Table` is the builder's table: its header and footer rows, each cell's words and each column's share, what its rows share (text styles, background, padding) and each cell's own. Its lines are the builder's too: the same lines around every cell are its border, a line between rows (`rowBorder`) its line between rows, and any other line a cell has is that cell's own border. Cells side by side keep a line each unless the Table collapses them. A cell across columns is one merged cell, the border around the table and its width are the builder's, and a row's and a cell's `id` are kept. These need an Unlayer editor whose table has them; an older one ignores the fields it doesn't know. In an `Email` or a `Page`, a table the builder would still draw otherwise stays an HTML block, which draws it exactly: one with a column of a fixed width, a row with fewer cells than its columns, a header row below its first rows, phone values, a half-transparent background, a width that isn't at the left of its place (in a plain `Row`, columns of space place it) or is wider than it, or, in a `Page`, a px width with no `maxWidth` (the builder's table shrinks in a narrow window) or a border around it that collapses with its cells' lines. In a `Document`, where the builder doesn't draw an HTML block, it's the builder's table all the same, and the report says what it draws otherwise. A table with an image in a cell, or a row, a cell or words in a cell hidden on phones or desktops, stays an HTML block. The report says each. `fromDesign()` reads a table back as a `Table`, one made in the builder too, with the lines the builder draws; a row's or a cell's id that starts with `u_` is left out.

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

Pass the `displayMode` the builder design was made in: `email` gives an `Email`, `web` a `Page`, `document` a `Document`. Without one, a builder design with a header, a footer or a page break becomes a `Document`, any other an `Email`. `name` sets the component's name in `code`. `fromDesign()` reads builder designs made by `toDesign()`, edited in the builder, or made there from scratch. The builder's own HTML blocks come back as `Html` blocks.

### What comes back

The builder design as it stands, with its sample values. A builder design holds content and settings, not code, so the original's props, loops, conditions, hooks and event handlers don't come back.

What the builder can't arrange comes back with the same look, but flatter:

- a `Section` around several `Row`s comes back as a `Section` each;
- a box's padding comes back on its blocks;
- a `Grid` comes back as `Row`s of `Column`s;
- a plain `Row`'s columns of space come back as `Column`s holding an `Html` block with no height.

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

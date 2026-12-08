# Make React and AI-generated emails visually editable with toDesign

Use `@hyper-elements/react` when a developer or AI agent writes a design in React and another person needs to edit its content in Unlayer's visual editor. Templates already written with React Email open the same way: see [Open React Email templates in the Unlayer editor](./migrate-from-react-email.md#open-react-email-templates-in-the-unlayer-editor). `toDesign()` from `@hyper-elements/react/builder` creates a builder design from a design written with the elements from `@hyper-elements/react`; `loadDesign()` opens it; the editor's `exportHtml()` callback returns the updated builder design and HTML; `fromDesign()` reads the saved builder design back as a design.

## Generate Unlayer design JSON from React

```bash
npm install @hyper-elements/react react react-dom
npm install --save-dev tsx typescript @types/node @types/react @types/react-dom
npm pkg set type=module
```

This complete `src/export-design.tsx` can be run in a TypeScript project with `npx tsx src/export-design.tsx` (set `"jsx": "react-jsx"` in `tsconfig.json`):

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

Expected: `design` is a serializable object with `body.rows`, `body.values`, `counters`, and `schemaVersion`, saved as `output/design.json`. It contains the builder design's structure, not HTML. `report` lists what the editor can't hold as it is or changes when it loads the design, one line each, and is empty here. For the full invoice used in the other guides, [render-email.ts](../../../examples/content-workflows/src/render-email.ts) writes `output/invoice.design.json`.

## Load and edit the invoice

Run the complete example from the repository root:

```bash
pnpm install
pnpm build
pnpm --filter @hyper-elements/example-content-workflows render:email
pnpm --filter @hyper-elements/example-content-workflows preview
```

Open <http://127.0.0.1:3001/editor.html>. This is the full [editor.html](../../../examples/content-workflows/editor.html):

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Edit an Elements invoice</title>
</head>
<body>
  <button id="save" disabled>Download edited design and HTML</button>
  <p id="status" role="status">Loading editor…</p>
  <div id="editor" style="height: 80vh"></div>
  <script src="https://editor.unlayer.com/embed.js"></script>
  <script>
    const status = document.getElementById("status");
    const save = document.getElementById("save");
    const editor = unlayer.createEditor({
      id: "editor",
      displayMode: "email",
      // Add your projectId and allowed domain for your deployed integration.
      // A Document with HTML blocks needs editor 1.544.0 or later; without a version this loads the stable release.
      // version: "latest",
    });
    editor.addEventListener("design:loaded", () => {
      save.disabled = false;
      status.textContent = "Design loaded. Edit it, then download your changes.";
    });
    editor.addEventListener("editor:ready", async () => {
      try {
        const response = await fetch("./output/invoice.design.json");
        if (!response.ok) throw new Error(`Design request failed: ${response.status}`);
        editor.loadDesign(await response.json());
      } catch (error) {
        status.textContent = error.message;
      }
    });
    function download(name, contents, type) {
      const url = URL.createObjectURL(new Blob([contents], { type }));
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    save.addEventListener("click", () => {
      editor.exportHtml(({ design, html }) => {
        download("edited.design.json", JSON.stringify(design, null, 2), "application/json");
        download("edited.html", html, "text/html");
        status.textContent = "Exported design JSON and HTML. Allow multiple downloads if prompted.";
      });
    });
  </script>
</body>
</html>
```

Expected: the editor loads the invoice after `editor:ready`; after `design:loaded`, the download button becomes enabled. Change a paragraph and export. The browser downloads `edited.design.json` and `edited.html`. Save the JSON in your application and pass it to `loadDesign()` next time to preserve edits. The sample downloads files instead of assuming an application backend. See [editor installation](https://docs.unlayer.com/builder/installation) and [loading/saving designs](https://docs.unlayer.com/builder/load-and-save-designs) for hosted integration setup.

## Read an edited builder design back

`fromDesign()` turns a saved builder design, edited in the editor or not, back into a design: an element to render, and its source.

```tsx
import { readFile } from "node:fs/promises";
import { fromDesign } from "@hyper-elements/react/builder";
import { render } from "@hyper-elements/react";

const saved = JSON.parse(await readFile("edited.design.json", "utf8"));
const { element, code, report } = fromDesign(saved, { displayMode: "email" });
const { html, text } = await render(element);
```

`element` renders the edited builder design; `code` is the same design as JSX in the new elements; `report` lists what the design can't hold. Pass the `displayMode` the builder design was made in: `email` gives an `Email`, `web` a `Page`, `document` a `Document`. A builder design's markup is kept as it is, so where builder designs can hold untrusted content, pass your sanitizer: `fromDesign(saved, { toSafeHtml })`.

## Constraints

- `toDesign()` is synchronous, and takes an `Email`, a `Page` or a `Document`; a `Canvas` has no builder design. It renders the design once with React, as `render()` does, so hooks, Context, Fragments and your own components work, at the root too.
- A component that is async or suspends makes `toDesign()` throw, as it makes `render()` reject: fetch data before building the tree, as in the [shared invoice factory](../../../examples/content-workflows/src/invoice.tsx). So does plain markup (a `<div>`, a `<b>`) among the elements: use the elements, or an `Html` block for raw HTML, which the editor edits as HTML.
- The editor holds what its tools can. A style or prop a tool has no field for is a hidden property of that tool: kept in the builder design and drawn by Elements, with no control for it in the editor. What no tool shows (a `Layer`, an `Svg`, a box nested in a column, your own `defineElement()`) goes as an HTML block of its rendered markup, which an editor user can move and no tool edits (its markup shows in the editor's HTML field), and `report` says so. The editor's document mode has no menu or video, so a `Document`'s `Menu` and `Video` are HTML blocks too: a `Menu` its links, a `Video` its thumbnail linked to it with a play icon over it (a link with its title where it has no thumbnail). They hold the editor's values for them (`_drawnFrom`), and `fromDesign()` reads them back as a `Menu` and a `Video` while their markup and those values aren't changed; white space at the markup's ends, and the usual things a store does to a value (an empty one kept as `null` or left out, a string's ends trimmed, a line break saved another way), don't count; a string comes back as the store kept it. The editor's document mode draws and exports HTML blocks from version 1.544.0: earlier versions keep a `Document`'s but don't draw them, and `report` says so for each. Without a `version`, `createEditor()` loads the editor's stable release, which can be older: pass `version: "latest"` or a version number. A `Table` is the editor's table, and `fromDesign()` reads it back as a `Table`. In an `Email` or a `Page`, a table the editor's table would draw otherwise (a line between rows only, a cell spanning columns, a border around it, a width) stays an HTML block, which draws it exactly, and `report` says why. So does a `Text`, `Heading`, `List`, `Link` or `Button` with part of it hidden on phones or desktops (a `Span`, a `Link` or a `ListItem` with `hidden`): the editor hides whole blocks only, and the HTML block keeps those words hidden where they were.
- `report` also says where the editor draws a builder design differently, and on which plans, as editor 1.521.0 and later draw it (earlier editors draw a document's page differently). An `Email` wider than 900px becomes 900px wide. A `Document`'s page has one margin for every side, the widest, at most a quarter of the page's shorter side and 250px (198px on A4), and on a plan without page format controls it becomes A4 portrait with a 96px margin (a margin of 0 is kept), which a save there keeps for every plan. A `Document` that sets no margin has 48px, so `margin={96}` or `margin={0}` on an A4 portrait `Document` keeps its page the same on every plan. And the editor draws a `Document`'s `PageHeader` and `PageFooter`, and puts them in its PDF, only on plans with headers and footers, which aren't the same plans as the ones with page format controls. Its HTML export leaves them out on every plan.
- Match the editor's `displayMode` to the builder design (`email` in this example). Preserve the generated schema version and counters rather than constructing guessed design JSON, and store the builder design whole, with the keys your own schema doesn't know. Editor support for individual tools/features depends on its version and project configuration.
- Exported JSON preserves the builder design's content and settings; it does not preserve React functions, business logic, hooks, or event handlers. What `fromDesign()` gives back is the builder design as it stands, with the sample values in it and none of the original's props, loops or conditions. What the editor can't arrange comes back with the same look, flatter: a `Section` around several `Row`s as a `Section` each, a box's padding on its blocks, a `Grid` as `Row`s of `Column`s.
- After handing a builder design to an editor user, persist their latest JSON. Regenerating it from the original React source and reloading it would overwrite visual changes. Keep the design's source and saved edited builder designs as separate application records.

For agent-authored designs, start with the [task selection guide](./README.md) and validate generated code with the same runnable example checks. For delivery, pass the edited HTML to your [email provider](./email-providers.md), with a plain-text alternative that matches those edits: `render(element)` on what `fromDesign()` returns gives both.

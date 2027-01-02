/**
 * What a builder design says and who it's for, once it's read, saved and read again: its display conditions, its links,
 * its merge tags, its languages, and where its buttons and table blocks sit. What can't be kept is in `report`.
 */
import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { Button, Canvas, Column, Document, Email, Grid, Heading, Html, Image, Layer, Link, List, ListItem, MergeTag, Page, Rect, render, Row, Section, Span, Svg, Table, TableCell, TableRow, Text } from "../primitives";
import { collectTemplate } from "../primitives/collect";
import { fromDesign, toDesign } from "./index";

type Tool = { type: string; values: Record<string, any> };
const holding = (...contents: Tool[]) => ({ body: { values: {}, rows: [{ cells: [1], values: {}, columns: [{ values: {}, contents }] }] } });
const tools = (design: any): Tool[] => design.body.rows.flatMap((row: any) => row.columns.flatMap((column: any) => column.contents));
const tree = (element: ReactElement): any => collectTemplate(element).document!.root;
const members = { type: "", label: "Members", description: "", before: "{% if member %}", after: "{% endif %}" };
const AT = "rows[0].columns[0].contents[0]";
const go = (url: string) => ({ name: "web", values: { href: url, target: "_self" } });

describe("a display condition", () => {
  const image = (values = {}) => ({ type: "image", values: { src: { url: "https://x.test/a.png", width: 40, height: 40 }, altText: "Secret", action: go("javascript:alert(1)"), displayCondition: members, ...values } });

  it("stays on what a link Elements doesn't write held, with the link's id and where it's hidden", async () => {
    for (const containerPadding of ["0px", "10px"]) {
      const { element } = fromDesign(holding(image({ containerPadding, textAlign: "left" })));
      const { html, text } = await render(element);
      expect(html.indexOf("{% if member %}")).toBeGreaterThan(-1);
      expect(html.indexOf("{% if member %}")).toBeLessThan(html.indexOf("Secret"));
      expect(text).toBe("{% if member %}[Secret]{% endif %}");
    }
    const { element } = fromDesign(holding(image({ containerPadding: "0px", textAlign: "left", _override: { mobile: { hideMobile: true } }, displayCondition: undefined })));
    expect(tree(element).children).toEqual([expect.objectContaining({ type: "Image", hidden: { mobile: true } })]);
  });

  // A drawer that draws nothing: the image's place in the email is what's looked at.
  const draw = { key: "k", suffix: "2x", extension: "png" as const, contentType: "image/png" as const, draw: async () => ({ bytes: Uint8Array.of(1), diagnostics: [] }) };
  const svg = (
    <Svg displayCondition={members} width={40} height={20} title="Secret">
      <Rect width={40} height={20} style={{ fill: "#1e1b4b" }} />
    </Svg>
  );
  const canvas = (
    <Canvas displayCondition={members} width={40} height={20} alt="Secret">
      <Text>Secret</Text>
    </Canvas>
  );
  for (const [name, picture] of [["Svg", svg], ["Canvas", canvas]] as const) {
    it.each([
      ["the Email", picture],
      ["a Section", <Section>{picture}</Section>],
      ["a Row", <Row>{picture}</Row>],
      ["a Column", <Column>{picture}</Column>],
      ["a Grid", <Grid columns={1}>{picture}</Grid>],
    ])(`of ${name} goes around its image in %s, the first time it's rendered`, async (_, body) => {
      const { html, text } = await render(<Email>{body}</Email>, { assets: { baseUrl: "https://cdn.test/", draw } });
      const at = [html.indexOf("{% if member %}"), html.search(/<img[^>]*cdn\.test/), html.indexOf("{% endif %}")];
      expect(at[0]).toBeGreaterThan(-1);
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(html.match(/\{% if member %\}/g)).toHaveLength(1);
      expect(text).toContain("{% if member %}");
    });
  }

  it("on a Layer's Image is said to be lost when it's saved, as its markup draws the Image as a background", () => {
    const layer = (on: object, inner: object) => (
      <Email>
        <Layer style={{ width: 300, height: 100 }} {...on}>
          <Image src={{ src: "https://x.test/a.png", width: 300, height: 100 }} alt="A" {...inner} />
          <Text>Over</Text>
        </Layer>
      </Email>
    );
    const said = (element: ReactElement) => toDesign(element).report.filter((line) => line.includes("shown to everyone"));
    expect(said(layer({}, { displayCondition: members }))).toEqual([expect.stringMatching(/^root\.children\[0\]\.children\[0\]: a Layer's Image .*put the condition on the Layer$/)]);
    expect(said(layer({ displayCondition: members }, {}))).toEqual([]);
  });
});

describe("a link", () => {
  it("toSafeHtml changes in an Html block is the same in its plain text", async () => {
    const { design } = toDesign(
      <Email>
        <Html html={'<p>Bye <a href="https://old.test/u">Unsubscribe</a></p>'} text="Bye, unsubscribe at https://old.test/u" />
      </Email>
    );
    const text = async (options?: object) => (await render(fromDesign(design, options).element)).text;
    expect(await text({ toSafeHtml: (html: string) => html.replaceAll("old.test", "new.test") })).toBe("Bye Unsubscribe (https://new.test/u)");
    // Its own plain text where nothing it says is changed.
    expect(await text({ toSafeHtml: (html: string) => html })).toBe("Bye, unsubscribe at https://old.test/u");
    expect(await text()).toBe("Bye, unsubscribe at https://old.test/u");
  });

  it("with a service's tag that has a fallback in quotes is said to be written escaped, whichever quotes", () => {
    for (const quote of ["'", '"']) {
      const url = go(`{{ url | default: ${quote}https://x.test${quote} }}`);
      const { report } = fromDesign(
        holding({ type: "button", values: { text: "Go", href: url } }, { type: "image", values: { src: { url: "https://x.test/a.png" }, action: url } }, { type: "menu", values: { menu: { items: [{ text: "A", link: url }] } } })
      );
      expect(report.filter((line) => line.includes("the service won't fill it in")).map((line) => line.split(":")[0])).toEqual([0, 1, 2].map((i) => `rows[0].columns[0].contents[${i}]`));
    }
    expect(fromDesign(holding({ type: "button", values: { text: "Go", href: go("{{ url }}") } })).report).toEqual([]);
  });

  it("keeps data attributes with a number in their name, on its words too", async () => {
    const html = '<p><span data-level2="a" data-level="b">One</span> <a href="https://x.test" data-id2="7" data-id="8">Two</a></p>';
    const back = fromDesign(holding({ type: "text", values: { text: html } }));
    // Still a Span and a Link, to edit: an Html block would have the attributes as they're written, whatever was read.
    expect(back.code).toMatch(/<Span\b/);
    expect(back.code).toMatch(/<Link\b/);
    expect(back.code).not.toMatch(/<Html\b/);
    expect(back.report).toEqual([]);
    const link = await render(fromDesign(holding({ type: "text", values: { text: '<p><a href="https://x.test" data-id2="7">Two</a></p>' } })).element);
    expect(link.html).toMatch(/<a [^>]*data-id2="7"/);
    const out = await render(back.element);
    for (const attribute of ['data-level2="a"', 'data-level="b"', 'data-id2="7"', 'data-id="8"']) expect(out.html).toContain(attribute);
  });
});

describe("a merge tag", () => {
  const reopened = (element: ReactElement) => fromDesign(toDesign(element).design).element;

  it("keeps its case in a large heading's plain text, once it's reopened too", async () => {
    const heading = (
      <Email>
        <Heading level={1}>
          Hi %%firstName%% [[lastName]] <MergeTag tag="%%lastName%%" />
        </Heading>
      </Email>
    );
    for (const element of [heading, reopened(heading)]) expect((await render(element)).text).toBe("HI %%firstName%% [[lastName]] %%lastName%%");
  });

  it("given as a `tag` that's a name's (`{{ first_name }}`) is said to come back by its name, in any block's text", async () => {
    const tag = <MergeTag tag="{{ first_name }}" />;
    const options = { mergeTag: (name: string) => `%%${name}%%` };
    for (const [block, path] of [
      [<Text>Hi {tag}</Text>, ""],
      [<Text>Hi <Span style={{ color: "#ff0000" }}>{tag}</Span></Text>, ""],
      [<Text>Hi <Span style={{ verticalAlign: "super" }}>{tag}</Span></Text>, ""],
      [<Heading level={2}>Hi {tag}</Heading>, ""],
      [<Button href="https://x.test">Hi {tag}</Button>, ""],
      [<List><ListItem>Hi {tag}</ListItem></List>, ""],
      [<Table><TableRow><TableCell>Hi {tag}</TableCell></TableRow></Table>, ".children[0].children[0]"],
    ] as Array<[ReactElement, string]>) {
      const element = <Email>{block}</Email>;
      const { design, report } = toDesign(element);
      // (Raised, it's also said to be its text there.)
      expect(report.filter((line) => !line.includes("in a superscript"))).toEqual([`root.children[0]${path}: a MergeTag's tag "{{ first_name }}" is a merge tag by its name in the builder: it comes back as a MergeTag with that \`name\`, which render() writes in its \`mergeTag\` syntax`]);
      expect((await render(element, options)).html).toContain("{{ first_name }}");
      expect((await render(fromDesign(design).element, options)).html).toContain("%%first_name%%");
    }
    // One in another syntax, or with a fallback, comes back as it is: nothing to say.
    for (const kept of ["%%first_name%%", '{{ first_name | default: "you" }}']) {
      const element = <Email><Text>Hi <MergeTag tag={kept} /></Text></Email>;
      const { design, report } = toDesign(element);
      expect(report).toEqual([]);
      expect((await render(fromDesign(design).element, options)).text).toBe((await render(element, options)).text);
    }
  });

  it("typed as text is said to come back as a MergeTag of its name", () => {
    const said = (element: ReactElement) => toDesign(element).report.filter((line) => line.includes("typed in its text"));
    const typed = "Type {{ first_name }}";
    expect(said(<Email><Text>{typed}</Text></Email>)).toEqual([expect.stringMatching(/^root\.children\[0\]: "\{\{ first_name \}\}" typed in its text is a merge tag in the builder/)]);
    expect(said(<Email><Button href="https://x.test">{typed}</Button></Email>)).toHaveLength(1);
    expect(said(<Email><Table><TableRow><TableCell>{typed}</TableCell></TableRow></Table></Email>)).toHaveLength(1);
    expect(said(<Email><Text>Hi <MergeTag name="first_name" /></Text></Email>)).toEqual([]);
  });
});

describe("a design in one of its languages", () => {
  const french = (type: string, values: object, fr: object) => fromDesign(holding({ type, values: { ...values, _languages: { fr } } }), { language: "fr" }).report.filter((line) => line.includes(`isn't in "fr"`));

  it("says a tool's words aren't in it, whatever else is", () => {
    const src = { url: "https://x.test/a.png", width: 10, height: 10 };
    expect(french("text", { text: "<p>Hello</p>" }, { color: "#ff0000" })).toEqual([expect.stringContaining(`${AT}: its text isn't in "fr"`)]);
    expect(french("button", { text: "Hello", href: go("https://x.test") }, { padding: "5px" })).toHaveLength(1);
    expect(french("image", { src, altText: "Hello" }, { containerPadding: "5px" })).toEqual([expect.stringContaining(`${AT}: its alternate text isn't in "fr"`)]);
    // Its words are in it, or it has none.
    expect(french("text", { text: "<p>Hello</p>" }, { text: "<p>Salut</p>" })).toEqual([]);
    expect(french("image", { src, altText: "Hello" }, { altText: "Salut" })).toEqual([]);
    expect(french("image", { src, altText: "" }, { containerPadding: "5px" })).toEqual([]);
  });
});

describe("a paragraph read as a Button", () => {
  const link = (align: string) => `<p style="text-align:${align}"><a href="https://x.test" style="display:inline-block;padding:10px 20px;background-color:#0000ff;color:#ffffff">Go</a></p>`;

  it("is where it was once it's saved", () => {
    for (const align of ["center", "right"]) {
      for (const containerPadding of ["0px", "10px"]) {
        const { design, report } = toDesign(fromDesign(holding({ type: "text", values: { text: link(align), containerPadding } })).element);
        expect(tools(design).map((tool) => [tool.type, tool.values.textAlign])).toEqual([["button", align]]);
        expect(report).toEqual([]);
      }
    }
  });

  it("keeps its size and its place on phones, and saves them", () => {
    const values = { text: `<p>Hi</p>${link("left").replace(' style="text-align:left"', "")}`, fontSize: "16px", _override: { mobile: { fontSize: "24px", textAlign: "right" } } };
    const { element } = fromDesign(holding({ type: "text", values }));
    expect(tree(element).children[0].children[1]).toMatchObject({ type: "Button", mobile: { fontSize: 24, alignSelf: "end" } });
    expect(tools(toDesign(element).design)[1]).toMatchObject({ type: "button", values: { _override: { mobile: { fontSize: "24px", textAlign: "right" } } } });
  });
});

describe("a Button's side where text runs right to left", () => {
  const button = (style: object, mobile?: object) => <Button href="https://x.test" style={{ ...style, ...(mobile ? { mobile } : {}) } as never}>Go</Button>;
  const alignments = (element: ReactElement) => tools(toDesign(element).design).map(({ values }) => [values.textAlign, values._override?.mobile?.textAlign]);

  it("is the one it's drawn on: a Page and a Document start on the right, an Email on the left", () => {
    for (const [Root, start, end] of [[Page, "right", "left"], [Document, "right", "left"], [Email, "left", "right"]] as const) {
      expect(alignments(<Root dir="rtl">{button({ alignSelf: "start" })}{button({ alignSelf: "end" })}{button({ alignSelf: "center" })}</Root>).map(([side]) => side), Root.name).toEqual([start, end, "center"]);
      expect(alignments(<Root dir="rtl"><Column style={{ alignItems: "start" }}>{button({})}</Column></Root>)[0][0]).toBe(start);
    }
    // The nearest direction around it, over the root's.
    expect(alignments(<Page dir="rtl"><Row dir="ltr"><Column>{button({ alignSelf: "start" })}</Column></Row></Page>)[0][0]).toBe("left");
    expect(alignments(<Page>{button({ alignSelf: "start" })}</Page>)[0][0]).toBe("left");
    expect(alignments(<Page dir="rtl">{button({ alignSelf: "center" }, { alignSelf: "end" })}</Page>)).toEqual([["center", "left"]]);
  });

  it("stays where the builder has it, on desktop and on phones", () => {
    const own = { type: "button", values: { text: "Go", href: go("https://x.test"), textAlign: "center", _override: { mobile: { textAlign: "left" } } } };
    const linked = (align: string) => ({ type: "text", values: { text: `<p style="text-align:${align}"><a href="https://x.test" style="display:inline-block;padding:10px 20px">Go</a></p>` } });
    for (const displayMode of ["email", "web", "document"] as const) {
      const design = holding(own, linked("left"), linked("center"), linked("right"));
      (design.body.values as Record<string, unknown>).textDirection = "rtl";
      const read = fromDesign(design, { displayMode }).element;
      expect(alignments(read).map(([side]) => side), displayMode).toEqual(["center", "left", "center", "right"]);
      if (displayMode !== "document") expect(alignments(read)[0][1], displayMode).toBe("left");
    }
  });

  it("is the builder's own, read, drawn and saved again as often as it is", () => {
    const image = (textAlign: string) => ({ type: "image", values: { src: { url: "https://x.test/a.png", width: 100, height: 50, autoWidth: false, maxWidth: "20%" }, altText: "A", textAlign } });
    const own = (textAlign: string) => ({ type: "button", values: { text: "Go", href: go("https://x.test"), textAlign } });
    const sides = ["left", "center", "right"];
    for (const displayMode of ["email", "web", "document"] as const) {
      for (const direction of ["ltr", "rtl"]) {
        let design: Parameters<typeof fromDesign>[0] = holding(...sides.map(own), ...sides.map(image));
        (design.body.values as Record<string, unknown>).textDirection = direction;
        for (let save = 1; save <= 3; save++) {
          const { element } = fromDesign(design, { displayMode });
          design = toDesign(element).design;
          expect(tools(design).map(({ values }) => values.textAlign), `${displayMode} ${direction}, save ${save}`).toEqual([...sides, ...sides]);
        }
      }
    }
  });

  it("is the one a paragraph of a link drawn as a button gives, not the side its direction starts on", () => {
    const linked = (values: object) => ({ type: "text", values: { text: '<p><a href="https://x.test" style="display:inline-block;padding:10px 20px">Go</a></p>', textDirection: "rtl", ...values } });
    const design = holding(linked({ textAlign: "left" }), linked({ textAlign: "right" }));
    // Its words' direction is the design's: in one that isn't, it's markup.
    expect(tools(toDesign(fromDesign(design, { displayMode: "web" }).element).design).map(({ type }) => type)).not.toContain("button");
    (design.body.values as Record<string, unknown>).textDirection = "rtl";
    expect(alignments(fromDesign(design, { displayMode: "web" }).element).map(([side]) => side)).toEqual(["left", "right"]);
  });
});

describe("a table cell's blocks spaced apart differently", () => {
  it("keep their row's height, where one of their spaces can't be kept", () => {
    const text = '<p style="background-color:#ff0000">One</p><p style="background-color:#00ff00">Two</p><p style="background-color:#0000ff;margin-top:100px">Three</p>';
    const read = fromDesign(holding({ type: "table", values: { columns: 1, rows: 1, table: { headers: [], footers: [], rows: [{ height: 120, cells: [{ width: 500, text }] }] } } }));
    expect(read.report).toEqual([expect.stringContaining("(0px, 100px)")]);
    expect(JSON.stringify(tree(read.element))).toContain('"height":120');
  });


  const run = (text: string) => ({ type: "text", version: 1, detail: 0, format: 0, mode: "normal", style: "", text });
  const block = (node: object) => ({ version: 1, format: "", indent: 0, direction: null, ...node });
  const paragraph = (text: string, style: string) => block({ type: "extended-paragraph", style, children: [run(text)] });
  const bullet = block({ type: "list", listType: "bullet", start: 1, tag: "ul", children: [block({ type: "listitem", value: 1, children: [run("Point")] })] });
  const cell = (...children: object[]) => ({ width: 500, textJson: JSON.stringify({ root: block({ type: "root", children }) }) });

  it.each(["email", "web", "document"] as const)("are as far apart as they were, and still the builder's table once saved (%s)", (displayMode) => {
    const design = holding({ type: "table", values: { columns: 1, rows: 1, table: { headers: [], footers: [], rows: [{ cells: [cell(paragraph("One", "line-height:1.2"), paragraph("Two", "line-height:2"), bullet)] }] } } });
    const read = fromDesign(design, { displayMode });
    expect(read.report).toEqual([]);
    const saved = toDesign(read.element);
    expect(saved.report).toEqual([]);
    expect(tools(saved.design).map((tool) => tool.type)).toEqual(["table"]);
    // Read again, it's what it was: the list 14px (its size) from the paragraph above it, indented 40px.
    const list = (element: ReactElement) => JSON.stringify(tree(element)).match(/\{"type":"List".*?"children"/)?.[0];
    expect(list(read.element)).toContain('"padding":{"top":14,');
    expect(list(read.element)).toContain('"indent":40');
    expect(list(fromDesign(saved.design, { displayMode }).element)).toBe(list(read.element));
  });
});

it("a Document's saved Layer says its conditions once, for all of them", () => {
  const { report } = toDesign(
    <Document>
      <Layer style={{ width: 300, height: 100 }}>
        <Image src={{ src: "https://x.test/a.png", width: 300, height: 100 }} alt="A" displayCondition={members} />
        <Text>Over</Text>
      </Layer>
    </Document>
  );
  expect(report.filter((line) => line.includes("condition"))).toHaveLength(1);
});

describe("what isn't shown stays that way, and a list its number", () => {
  const text = (html: string): unknown => {
    const { design } = toDesign(<Email><Text>x</Text></Email>);
    const tool = (design as unknown as { body: { rows: Array<{ columns: Array<{ contents: Array<{ values: Record<string, unknown> }> }> }> } }).body.rows[0]!.columns[0]!.contents[0]!;
    delete tool.values.textJson;
    tool.values.text = html;
    return design;
  };

  it("a link drawn as a box that isn't visible isn't a Button", async () => {
    const link = (style: string) => `<p><a href="https://shop.test/sale" style="display:inline-block;padding:8px;${style}">Draft sale</a></p>`;
    for (const style of ["visibility:hidden", "visibility:collapse", "opacity:0", "font-size:0px", "font-size:0", "max-height:0;overflow:hidden"]) {
      expect((await render(fromDesign(text(link(style)), { displayMode: "web" }).element)).html, style).toContain(style);
    }
    for (const style of ["visibility:visible", "opacity:0.9", ""]) expect(JSON.stringify(collectTemplate(fromDesign(text(link(style)), { displayMode: "web" }).element).document!.root), style).toContain('"Button"');
  });

  it("a link drawn as a box is a Button only where a Button draws it as it was", () => {
    const root = (html: string) => JSON.stringify(collectTemplate(fromDesign(text(html), { displayMode: "web" }).element).document!.root);
    const box = (style: string) => `<a href="https://shop.test" style="padding:12px 24px;background-color:#0879a1;${style}">Shop now</a>`;
    expect(root(`<p>${box("display:inline-block")}</p>`)).toContain('"Button"');
    // A direction that's its block's already (the editor writes one on each paragraph), and sizes that limit nothing.
    for (const html of [`<p dir="ltr">${box("display:inline-block")}</p>`, `<p>${box("display:inline-block;width:auto;min-width:0;max-width:100%;box-shadow:0 1px 2px #000")}</p>`]) expect(root(html), html).toContain('"Button"');
    for (const html of [
      `<p>${box("display:block;text-align:center")}</p>`,
      ...["flex", "inline-flex", "table"].map((display) => `<p>${box(`display:${display}`)}</p>`),
      ...["width:100%", "min-width:200px", "max-width:80px", "height:60px", "position:absolute", "float:right", "border-top:10px solid #0879a1", "border-width:10px", "padding:.8em 1.6em", "border-radius:50%", "line-height:3em 1", "transform:scale(2)", "background-image:url(https://x.test/a.png)", "font:700 20px Arial", "color:inherit"].map((style) => `<p>${box(`display:inline-block;${style}`)}</p>`),
      `<h2>${box("display:inline-block")}</h2>`,
      `<p style="background-color:#f4f4f4">${box("display:inline-block")}</p>`,
      `<p style="padding-inline-start:40px">${box("display:inline-block")}</p>`,
      `<p dir="rtl">${box("display:inline-block")}</p>`,
    ]) {
      expect(root(html), html).toContain('"Html"');
      expect(root(html), html).not.toContain('"Button"');
    }
  });

  it("a link whose color, edge or lines a Button would draw otherwise stays markup", () => {
    const button = (style: string, words = "Learn more", around = "") => {
      const html = `<p${around}><a href="https://shop.test" style="display:inline-block;padding:12px 24px;${style}">${words}</a></p>`;
      const block = (collectTemplate(fromDesign(text(html), { displayMode: "web" }).element).document!.root as unknown as { children: Array<{ type: string; style?: Record<string, unknown> }> }).children[0]!;
      return block.type === "Button" ? block.style : block.type;
    };
    for (const style of [
      // Colors a Button doesn't read: it would be drawn in its own.
      ...["hsl(220, 15%, 20%)", "rgb(20 30 40)", "var(--ink)", "inherit", "currentcolor", "initial"].flatMap((color) => [`background-color:#f3f4f6;color:${color}`, `color:#111111;background-color:${color}`]),
      "color:#111;border:2px solid #111;border-top:none",
      "color:#111;border:2px solid #111;border-width:0",
      "color:#111;box-shadow:inset 0 0 0 2px #111",
      "color:#111;outline:2px solid #111",
      "color:#111;box-shadow:0 0 0 2px #111",
      "color:#111;border:0;background-color:rgba(0,0,0,0);box-shadow:0 0 0 2px #111",
      "background-color:#0879a1;color:#fff;opacity:.5",
    ]) expect(button(style), style).toBe("Html");
    for (const words of ["Shop<br>today", "<strong>Shop<br></strong>today"]) expect(button("background-color:#0879a1;color:#fff", words), words).toBe("Html");
    expect(button("background-color:#0879a1", '<span style="color:rgb(255 255 255)">Shop</span>')).toBe("Html");
    expect(button("background-color:#0879a1", '<span style="color:#ffffff">Shop</span>')).toMatchObject({ backgroundColor: "#0879a1" });
    expect(button("background-color:#0879a1;color:#fff", "Shop<br>today", ' style="text-align:center"')).toMatchObject({ backgroundColor: "#0879a1" });
    expect(button("background-color:#0879a1;color:#fff", "Shop<br>")).toMatchObject({ backgroundColor: "#0879a1" });
    // Its background is the last one said, and prefixed or plain ways to say what it has are the same.
    expect(button("background:#ffffff;background-color:#000000;color:#ffffff")).toMatchObject({ backgroundColor: "#000000", color: "#ffffff" });
    expect(button("background-color:#000000;background:#ffffff;color:#111111")).toMatchObject({ backgroundColor: "#ffffff" });
    expect(button("background:#0879a1;color:#fff;-webkit-border-radius:4px;-moz-border-radius:4px;border-radius:4px;letter-spacing:normal;outline:none;text-shadow:none")).toMatchObject({ borderRadius: 4 });
  });

  it("a link drawn as a box keeps its own line height, and on phones what its paragraph says over the tool's", () => {
    const made = (html: string, phone?: object) => {
      const design = text(html) as { body: { rows: Array<{ columns: Array<{ contents: Array<{ values: Record<string, unknown> }> }> }> } };
      if (phone) design.body.rows[0]!.columns[0]!.contents[0]!.values._override = { mobile: phone };
      return (collectTemplate(fromDesign(design, { displayMode: "web" }).element).document!.root as unknown as { children: Array<{ type: string; style: object; mobile?: object }> }).children[0]!;
    };
    const link = '<a href="https://shop.test" style="display:inline-block;padding:0 24px;background-color:#0879a1;LINE">Shop now</a>';
    expect(made(`<p style="line-height:140%">${link.replace("LINE", "line-height:44px")}</p>`, { lineHeight: "200%" })).toMatchObject({ type: "Button", style: { lineHeight: "44px" } });
    const own = made(`<p style="line-height:140%;text-align:center">${link.replace("LINE", "")}</p>`, { lineHeight: "200%", textAlign: "left" });
    expect(own).toMatchObject({ type: "Button", style: { lineHeight: 1.4, alignSelf: "center" } });
    expect(own.mobile).toBeUndefined();
    expect(JSON.stringify(made(`<p>${link.replace("LINE", "font-family:inherit")}</p>`))).not.toContain("inherit");
    // A percentage is the text's size's, whatever size its link is; a multiple is the link's.
    for (const [line, height] of [["140%", "22.4px"], ["1.4", 1.4]]) expect(made(`<p style="line-height:${line}">${link.replace("LINE", "font-size:20px")}</p>`), String(line)).toMatchObject({ style: { fontSize: 20, lineHeight: height } });
  });

  it("an element with a class and nothing in it, as an icon's is, stays", async () => {
    for (const icon of ['<span class="fa fa-check" data-state="paid"></span>', '<i class="fa fa-check"></i>', '<b><span class="fa fa-check"></span></b>']) {
      for (const html of [`<p>Status: ${icon}</p>`, `<p>${icon}</p>`, `<ul><li>Status: ${icon}</li></ul>`]) {
        const { element, report } = fromDesign(text(html), { displayMode: "web" });
        expect((await render(element)).html, html).toContain('class="fa fa-check"');
        expect(report.join(), html).toContain("an element with attributes and nothing in it");
      }
    }
    // One with no attributes draws nothing: it's left out.
    expect(fromDesign(text("<p>Status<span></span></p>"), { displayMode: "web" }).report).toEqual([]);
  });

  it("a direction is read however it's quoted, and not from another attribute", async () => {
    const opened = async (html: string) => (await render(fromDesign(text(html), { displayMode: "web" }).element)).html;
    for (const dir of [`dir='rtl'`, `dir="rtl"`, "dir=rtl", "DIR = 'RTL'"]) {
      for (const html of [`<ol style='list-style-type:lower-alpha'><li ${dir}>x</li></ol>`, `<ul ${dir}><li>x</li></ul>`, `<p ${dir}>x</p>`]) expect(await opened(html), html).toMatch(/dir="rtl"/);
    }
    expect(await opened(`<ul><li data-dir="rtl">x</li></ul>`)).not.toMatch(/ dir="rtl"/);
  });

  it("the plain text has what a phone's stylesheet shows, however its rule is written, and no URL of a link that isn't seen", async () => {
    const plain = async (html: string) => (await render(fromDesign(text(html), { displayMode: "email" }).element)).text;
    const phone = (selector: string) => `<style>@media(max-width:600px){/* phones */${selector}{display:block!important}}</style><p>Receipt</p><div><a class="mobile" style="display:none" href="https://shop.test/u">Unsubscribe</a></div>`;
    for (const selector of [".mobile", ".mobile,.phone", ".phone, .mobile", "a.mobile", "div .mobile", 'a[class="mobile"]', "a[class~=mobile]", "div > a", ".wide, a", "a:not(.wide)", '[class*="mob"]', '[class^="mob"]']) expect(await plain(phone(selector)), selector).toContain("Unsubscribe (https://shop.test/u)");
    for (const selector of [".phone", ".phone, .wide", ".mobile .phone", "a.mobile.wide", "#m", "td", ".mobile td", ".wrap .mobile", '[class$="mob"]']) expect(await plain(phone(selector)), selector).not.toContain("Unsubscribe");
    expect(await plain(phone(".mobile").replace("(max-width:600px)", "(width <= 600px)"))).toContain("Unsubscribe (https://shop.test/u)");
    // Its own `!important` is over a stylesheet's.
    expect(await plain(phone(".mobile").replace("display:none", "display:none!important"))).not.toContain("Unsubscribe");
    // No room under an image, and a size of its own inside: both are seen. A hidden paragraph ends where the next starts.
    for (const inside of ['<img src="https://shop.test/a.png" alt="Buy">', '<span style="font-size:14px">Buy</span>']) expect(await plain(`<blockquote><a href="https://shop.test/buy" style="font-size:0">${inside}</a></blockquote>`), inside).toContain("(https://shop.test/buy)");
    expect(await plain('<blockquote><p style="visibility:hidden">a<p>b <a href="https://shop.test/go">Go</a></blockquote>')).toContain("Go (https://shop.test/go)");
    // So does a cell, an item or a row whose end isn't written; one with a table or a list in it ends after it.
    for (const html of [
      '<table><tr><td style="visibility:hidden">N/A<td>GO</tr></table>',
      '<table><tr><td style="visibility:hidden">N/A</tr><tr><td>GO</table>',
      '<table><tr><td style="visibility:hidden">N/A</table>GO',
      '<table><tr style="visibility:hidden"><td>N/A<tr><td>GO</table>',
      '<blockquote><ul><li style="visibility:hidden">N/A<li>GO</ul></blockquote>',
      '<blockquote><ul><li style="visibility:hidden">N/A</ul>GO</blockquote>',
      '<blockquote><a style="opacity:0" href="https://shop.test/no">No GO</blockquote>',
      '<blockquote><div><span style="opacity:0">N/A</div>GO</blockquote>',
      '<blockquote><div style="visibility:hidden"><div>HID</div><br>HID</div>GO</blockquote>',
      '<blockquote style="visibility:hidden">HID <a style="visibility:visible" href="https://shop.test/go">Go</a></blockquote>',
      '<table><tr><td style="visibility:hidden"><table><tr><td>HID</td></tr></table>HID</td><td>GO</td></tr></table>',
    ]) {
      const shown = await plain(html.replace("GO", '<a href="https://shop.test/go">Go</a>').replaceAll("HID", '<a href="https://shop.test/no">No</a>'));
      expect(shown, html).toContain("Go (https://shop.test/go)");
      expect(shown, html).not.toContain("shop.test/no");
    }
    const old = '<a href="https://shop.test/old" style="display:inline-block;padding:8px;';
    for (const html of [`<p>${old}visibility:hidden">Expired</a></p>`, `<p>${old}opacity:0">Expired</a></p>`, `<p>${old}font-size:0">Expired</a></p>`, `<blockquote style="visibility:hidden"><b>${old}">Expired</a></b></blockquote>`]) expect(await plain(html), html).not.toContain("shop.test/old");
    expect(await plain(`<blockquote><i style="opacity:0">x</i> ${old}">Current</a></blockquote>`)).toContain("Current (https://shop.test/old)");
  });

  it("a phone's stylesheet shows in the plain text what its whole selector is of, and no other hidden link", async () => {
    const plain = async (html: string) => (await render(fromDesign(text(html), { displayMode: "email" }).element)).text;
    const link = (name: string, attrs = "") => `<a ${attrs} style="display:none" href="https://shop.test/${name}">${name}</a>`;
    const html = (selector: string) =>
      `<style>@media(max-width:600px){${selector}{display:inline!important}}</style><p>Receipt</p><div class="promo" id="top">${link("child", 'class="m"')}<p>${link("deep", 'data-kind="sale"')}</p><b>x</b>${link("next", 'title="A &amp; B"')}<i>y</i>${link("later")}</div><div class="other" align="CENTER">${link("stray", 'class="m off"')}</div>`;
    const cases: Array<[selector: string, shown: string[]]> = [
      [".promo > a", ["child", "next", "later"]],
      [".promo a", ["child", "deep", "next", "later"]],
      ["#top p a", ["deep"]],
      [".promo > p > a", ["deep"]],
      [".other > .promo a", []],
      [".promo b + a", ["next"]],
      [".promo b ~ a", ["next", "later"]],
      [".promo + div a", ["stray"]],
      [".other ~ div a", []],
      ["a:not(.m)", ["deep", "next", "later"]],
      [".promo a:not(.m, [data-kind])", ["next", "later"]],
      ["div:not(.promo) > a", ["stray"]],
      [":is(.other, .none) a", ["stray"]],
      ["a:first-child", ["child", "deep", "stray"]],
      ['.promo [data-kind="sale"]', ["deep"]],
      ['.other [data-kind="sale"]', []],
      ['a[title="A & B"]', ["next"]],
      [".other > a, .promo p a", ["deep", "stray"]],
      [".promo > .m, .other .none", ["child"]],
      ["a::before", []],
      // What mail apps put around an email, and what Elements does.
      ["[data-ogsc] .off", ["stray"]],
      ["u ~ div .off", ["stray"]],
      ["body:not(.plain) .off", ["stray"]],
      ['[role="article"] .off', ["stray"]],
      ["html[dir=rtl] .off", ["stray"]],
      [".ExternalClass .off", []],
      // Values HTML has in any case, one that can't be read in a `:not()`, and an `@import` before the first rule.
      ["div[align=center] > .off", ["stray"]],
      ["a[data-kind=SALE]", []],
      ["div[align] > .off", ["stray"]],
      [".off:not([align])", ["stray"]],
      ["a[target]", []],
      ['.off:not([title="a\\"b"])', ["stray"]],
      ['@import url("https://fonts.test/a?w=4;7");.off', ["stray"]],
    ];
    for (const [selector, shown] of cases) {
      const out = await plain(html(selector));
      expect(["child", "deep", "next", "later", "stray"].filter((name) => out.includes(`https://shop.test/${name}`)), selector).toEqual(shown);
      expect(["child", "deep", "next", "later", "stray"].filter((name) => out.includes(name)), selector).toEqual(shown);
    }
    expect(await plain('<style>*{font-size:16px}.m{display:block!important}</style><div style="display:none"><svg/></div><p>Paid <a/class="m" style="display:none" href="https://shop.test/u">View</a></p>')).toContain("Paid View (https://shop.test/u)");
    // Nothing of how it's read is in the text, where a tag never ends either.
    for (const end of ['<a class="m', "<b", "<a/"]) expect(await plain(`<style>*{display:block!important}</style><p>Receipt</p>${end}`), end).not.toContain("\u0001");
    // What can't be told from the markup is taken as so: no words that a phone shows are lost.
    for (const selector of [".promo a:nth-of-type(7)", ".promo:hover a"]) expect(await plain(html(selector)), selector).toContain("https://shop.test/child");
    expect(await plain(html(".promo a:nth-of-type(7)"))).not.toContain("stray");
  });

  it("the plain text has the URL of each link that's seen, and of no other", async () => {
    const plain = async (html: string) => (await render(fromDesign(text(`<blockquote>${html}</blockquote>`), { displayMode: "web" }).element)).text;
    const link = (style = "", words = "Go") => `<a href="https://shop.test/u"${style && ` style="${style}"`}>${words}</a>`;
    const phones = (css: string) => `<style>@media (max-width:600px){.mobile{${css}}}</style>`;
    for (const html of [
      `${phones("display:block!important;visibility:visible!important")}<div class="mobile" style="display:none;visibility:hidden">${link()}</div>`,
      `<style>@media (max-width:600px){[class~="max-sm:block"]{display:block!important}}</style><div class="hidden max-sm:block" style="display:none">${link()}</div>`,
      `<style>@media (max-width:600px){[class~="max-[600px]:block"]{display:block!important}}</style><div class="max-[600px]:block" style="display:none">${link()}</div>`,
      `${phones("opacity:1!important")}<div class="mobile" style="opacity:0">${link()}</div>`,
      `<p style="visibility:hidden">Hidden<hr>${link()}`,
      `<table><thead style="visibility:hidden"><tr><th>Hidden<tbody><tr><td>${link()}</table>`,
      `<table><thead style="display:none"><tr><th>Hidden<tbody><tr><td>${link()}</table>`,
      `<div style="visibility:hidden">${link("", '<span style="visibility:visible">Go</span>')}</div>`,
      `<div style="font-size:0">${link("font-size:14px")}</div>`,
      `<p title="style='opacity:0'">${link()}</p>`,
      `<div style="font-size:0">${link("font:bold 14px Arial,sans-serif")}</div>`,
      `<div style="font-size:0"><font size="3">${link()}</font></div>`,
      `<style>.col{font-size:14px}</style><div style="font-size:0"><div class="col">${link()}</div></div>`,
      `<span style="opacity:0"><svg width="1"></svg></span> ${link()}`,
      link("", '<svg width="80" height="20"><text y="15">Go</text></svg>'),
      `<div style="font-size:0">${link("font:14px -apple-system")}</div>`,
      ...["display:none", "opacity:0", "visibility:hidden"].map((style) => `<a name="top" style="${style}"/><p>${link()}</p><p>Order total</p>`),
      `${phones("font-size:inherit!important")}<div>${link('font-size:0" class="mobile')}</div>`,
      `<svg style="visibility:hidden" width="0"><defs></defs></svg>${link()}`,
      `${phones("display:block!important;font-size:16px!important")}<div class="mobile" style="display:none;font-size:0;line-height:0">${link()}</div>`,
    ]) expect(await plain(html), html).toContain("Go (https://shop.test/u)");
    for (const html of [
      `${phones("display:block!important")}<div class="mobile" style="display:none;visibility:hidden">${link()}</div>`,
      `<p style="visibility:hidden"><del>$50</del> ${link()}</p>`,
      link("font-size:0", '<span style="font-size:0px">Go</span>'),
      link("font-size:0", '<span style="font-size:2em">Go</span>'),
      link("", '<span style="visibility:hidden">Go</span>'),
      `<div style="opacity:0"><span style="opacity:1;visibility:visible">${link()}</span></div>`,
      ...["visibility:hidden", "opacity:0", "font-size:0"].map((style) => `${phones("visibility:visible!important;opacity:1!important;font-size:16px!important")}<div class="mobile" style="${style}!important">${link()}</div>`),
      ...["font-size:inherit", "font-size:100%", "font-size:1em", "font:0/20px Arial"].map((size) => `<style>a{${size}}</style><div style="font-size:0">${link()}</div>`),
      `<style>a{font-size:0%!important}</style>${link("font-size:0")}`,
      `<style>a[x-apple-data-detectors]{font-size:inherit!important}p:first-child{font-size:16px}</style>${link("font-size:0")}<div style="font-size:0">${link()}</div>`,
      `<a name="top" style="display:none"><div style="display:none">Secret ${link()} more</div><p>Go</p>`,
      `<a name="top"><div style="display:none">Secret ${link()} more</div><p>Go</p>`,
    ]) {
      expect(await plain(html), html).toContain("Go");
      expect(await plain(html), html).not.toContain("shop.test");
    }
  });

  it("large, badly formed text opens in a moment", () => {
    const many = (piece: string) => piece.repeat(Math.ceil(100_000 / piece.length));
    for (const html of [
      `<p><span style="text-shadow:${many(",")}">x</span></p>`,
      `<p><span style="text-shadow:${many("a( ")}">x</span></p>`,
      many("<div>") + many("<td><tr>"),
      many("<div>") + many("<li></li><li>"),
      `<span>${many("<div>")}${many("</span>")}`,
      `<p>${many("<b>")}${many("</p>")}`,
      `<blockquote><a href="#x" style="opacity:${many("0")}x">x</a></blockquote>`,
      `<blockquote><style>${many(".a")}{display:block!important}</style>x</blockquote>`,
      `<blockquote><style>[${many("a")}{display:block!important}</style>x</blockquote>`,
      `<blockquote><style>${Array.from({ length: 4000 }, (_, i) => `[data-item-${i}]`).join()}{font-size:14px!important}</style><a href="#x">x</a>${"<br>".repeat(8000)}</blockquote>`,
      `<blockquote><style>${Array.from({ length: 4000 }, (_, i) => `[class*=a${i}]`).join()}{visibility:visible!important}</style>${'<b class="x">x</b>'.repeat(3000)}<a href="#x">x</a></blockquote>`,
      `<blockquote><style>.a.b{font-size:14px}</style><b class="${many("a ")}">x</b><a href="#x">x</a></blockquote>`,
      `<blockquote><style>${Array.from({ length: 50 }, (_, i) => `${".a".repeat(48)}.b${i}`).join()}{font-size:14px}</style>${"<b class=a>x</b>".repeat(6000)}<a href="#x">x</a></blockquote>`,
      `<blockquote><style>${many("a~")}a{display:block!important}</style>${'<a href="#x" hidden>x</a>'.repeat(4000)}</blockquote>`,
      `<blockquote><style>${many("div ")}a{display:block!important}</style>${"<div>".repeat(3000)}<a href="#x" hidden>x</a></blockquote>`,
      `<blockquote><style>${Array.from({ length: 3000 }, (_, i) => `.a .b${i},a+a:not(.x${i})`).join()}{display:block!important}</style>${'<a href="#x" class="a b1" hidden>x</a>'.repeat(3000)}</blockquote>`,
      `<blockquote><style>${"[x~=b]".repeat(10000)}{display:block!important}</style><i x="${"a ".repeat(17000)}b">x</i></blockquote>`,
      `<blockquote><style>${many(">")}{display:block!important}</style>x</blockquote>`,
      `<blockquote><style>a${many(":not(")}{display:block!important}</style><a href="#x" hidden>x</a></blockquote>`,
      `<blockquote><style>.a{${many(" font:")}}</style><a href="#x">x</a></blockquote>`,
      `<blockquote><a href="#x" style="font-size:${many("0")}5">x</a></blockquote>`,
      `<p><a href="#x" style="padding:1px;background:${many("gradient(")}">x</a></p>`,
      `<p><a href="#x" style="padding:1px;background:linear-gradient(${many("rgb(")})">x</a></p>`,
    ]) {
      const started = performance.now();
      fromDesign(text(html), { displayMode: "web" });
      expect(performance.now() - started, html.slice(0, 60)).toBeLessThan(1000);
    }
    // Each has its own limit: together, with coverage on a slow machine, they take more than a test's usual 5 s.
  }, 30_000);

  it("an unquoted attribute has its value", () => {
    expect(JSON.stringify(collectTemplate(fromDesign(text("<p><span data-step=2>Two</span></p>"), { displayMode: "web" }).element).document!.root)).toContain('"data-step":"2"');
  });

  it("the plain text of text kept as markup links where its markup does, an id renamed too", async () => {
    const design = text('<blockquote><a href="#9intro">Intro</a></blockquote>') as { body: { rows: Array<{ values: Record<string, unknown> }> } };
    design.body.rows[0]!.values.anchor = "9intro";
    const { html, text: plain } = await render(fromDesign(design, { displayMode: "email" }).element);
    const href = /href="(#[^"]+)"/.exec(html)![1]!;
    expect(href).not.toBe("#9intro");
    expect(plain).toContain(`Intro (${href})`);
  });

  it("words too small to show stay hidden, however their style is quoted", async () => {
    for (const style of ["font-size:0px", '"font-size:0px"']) {
      const { html } = await render(fromDesign(text(`<p>Receipt<span style=${style}>Draft sale</span></p>`), { displayMode: "email" }).element);
      expect(html, style).toMatch(/font-size:\s*0px/);
    }
  });

  it("the plain text has a link only phones show, and where a sanitizer sends it", async () => {
    const { design } = toDesign(<Email><Text>Receipt <Link hidden={{ desktop: true }} href="https://old.test/u">Unsubscribe</Link></Text></Email>);
    const plain = async (options: object) => (await render(fromDesign(design, options).element)).text;
    expect(await plain({})).toBe("Receipt Unsubscribe (https://old.test/u)");
    expect(await plain({ toSafeHtml: (html: string) => html.replaceAll("old.test", "new.test") })).toBe("Receipt Unsubscribe (https://new.test/u)");
  });

  it("a hidden link or image kept in markup isn't in the plain text", async () => {
    const hidden = '<a style="display:none" href="https://shop.test/old"><img alt="Expired offer" src="https://shop.test/sale.png"></a>';
    expect((await render(fromDesign(text(`<p>Receipt${hidden}</p>`), { displayMode: "email" }).element)).text.trim()).toBe("Receipt");
  });

  it("HTML that toSafeHtml replaces has the new words, not the ones saved with it", async () => {
    const { design } = toDesign(<Email><Text><Span hidden={{ mobile: true }}>Notice </Span><Link href="https://old.test/u">Unsubscribe</Link></Text></Email>);
    expect((await render(fromDesign(design, { displayMode: "email", toSafeHtml: () => "<p>Withdrawn</p>" }).element)).text.trim()).toBe("Withdrawn");
  });

  it("a Span with attributes and no words saves", () => {
    expect(toDesign(<Email><Text>Hello<Span attrs={{ class: "optional" }} /></Text></Email>).report).toEqual([]);
  });

  it("an ordered list starts where it says, however it's quoted", async () => {
    for (const start of ["start='4'", 'start="4"', "start=4", 'START = " 4"']) {
      expect((await render(fromDesign(text(`<ol ${start} style="list-style-type:lower-alpha"><li>Payment</li><li>Delivery</li></ol>`), { displayMode: "email" }).element)).text.trim(), start).toBe("d. Payment\ne. Delivery");
    }
    // One below 0, which a List doesn't take, stays markup.
    expect((await render(fromDesign(text('<ol start="-1"><li>Payment</li></ol>'), { displayMode: "web" }).element)).html).toContain('start="-1"');
  });
});

it("an issue about a display condition says which of its values", () => {
  const { design } = toDesign(<Email><Text>x</Text></Email>);
  const row = (design as unknown as { body: { rows: Array<{ values: Record<string, unknown> }> } }).body.rows[0]!;
  const fields = (displayCondition: unknown) => {
    row.values.displayCondition = displayCondition;
    return fromDesign(design, { displayMode: "email" }).issues.map(({ field }) => field);
  };
  expect(fields({ before: "<script>", after: "" })).toEqual(["displayCondition.before"]);
  expect(fields({ before: "{% if a %}", after: "{% endif %}", label: 1, other: 1 })).toEqual(["displayCondition.label", "displayCondition.other"]);
  expect(fields("vip")).toEqual(["displayCondition"]);
});

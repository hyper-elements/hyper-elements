import {
  buttonColors,
  checkDocument,
  COMPONENTS,
  describeComponent,
  describeComponents,
  escapeQuoted,
  htmlText,
  markupText,
  parseDocument,
  type AssetInput,
  type ComponentDefinition,
  type InsetsInput,
  type NodeInput,
  type PropsInput,
  type StyleInput,
} from "../src";
import type { Button, Heading, Image } from "../src/components";

describe("property discovery", () => {
  it("describes a component's props, styles, editors and children", () => {
    const button = describeComponent("Button")!;
    expect(button.targets).toEqual(["email", "web"]);
    const byPath = Object.fromEntries(button.properties.map((p) => [p.path, p]));
    expect(byPath["props.href"]).toMatchObject({ editor: "link", required: true, kind: "link" });
    expect(byPath["style.backgroundColor"]).toMatchObject({ editor: "color", default: "#0879a1" });
    expect(byPath["style.padding"]).toMatchObject({ editor: "insets", mobile: true });
    expect(byPath["style.fontSize"]).toMatchObject({ editor: "length", inherited: true });
    expect(byPath["hover.backgroundColor"]).toMatchObject({ editor: "color", label: "Background color on hover" });
    expect(byPath["style.textAlign"].schema).toEqual({ enum: ["left", "center", "right", "justify"] });
    expect(button.groups).toContainEqual({ title: "Colors", paths: buttonColors.covers, composite: "buttonColors" });
    expect(describeComponent("Nope")).toBeUndefined();
  });

  it("describes every component a template can use, Html among them", () => {
    expect(describeComponents().length).toBe(Object.keys(COMPONENTS).length);
    const html = describeComponent("Html")!;
    expect(describeComponents().map((d) => d.type)).toContain("Html");
    // Its props, and on a Page its place in a flex box or a grid (Decision 5's page styles).
    expect(html.properties.map((p) => [p.path, p.required])).toEqual([
      ["props.html", true],
      ["props.text", false],
      ...["alignSelf", "justifySelf", "order", "flexGrow", "flexShrink", "flexBasis", "gridColumn", "gridRow", "gridArea"].map((key) => [`style.${key}`, false]),
    ]);
    expect(html.properties.filter((p) => p.path.startsWith("style.")).every((p) => p.roots?.join() === "Page")).toBe(true);
    expect(html.categories).toEqual(["block"]);
  });

  it("reads markup's words for what can't show markup: blocks a line each, what a browser hides left out", () => {
    expect(markupText("<style>p{color:red}</style><p>Sale&nbsp;<b>today</b></p><!--[if mso]><p>Outlook</p><![endif]--><div>Ends &amp; soon</div>x<br>y")).toBe("Sale today\nEnds & soon\nx\ny");
    // A row a line, its cells' words a space apart (not run together); words inside a cell as written.
    expect(markupText("<table><tr><th>Item</th><TH>Price</TH></tr><tr><td>a</td><td>b<b>c</b></td></ tr><tr><td>d</td></tr></table>")).toBe("Item Price\na bc\nd");
    expect(markupText("&copy; &#8364;5 &unknown;")).toBe("© €5 &unknown;");
    expect(htmlText({ props: { html: "<b>Sale</b>", text: " Sale today " } })).toBe("Sale today");
    expect(htmlText({ props: { html: "<b>Sale</b>" } })).toBe("Sale");
  });

  it.each([
    ["double quotes", '<a title="Special > Deal" href="https://x.test/new">View offer</a> now', "View offer now"],
    ["single quotes", "<a title='Special > Deal' href='https://x.test/new'>View offer</a> now", "View offer now"],
    ["the other kind of quote in them", `<a title="it's > 5" href='a"b>c'>View offer</a> now`, "View offer now"],
    ["spaces and a line around its =", '<a title\n = "Special > Deal" >View offer</a> now', "View offer now"],
    ["an attribute straight after another", '<a href="u"title="Special > Deal">View offer</a> now', "View offer now"],
    ["a block and a cell in a value", '<a title="<p>One</p></td>">View offer</a> now', "View offer now"],
    ["a block's own", '<p data-when="a > b">View offer</p>now', "View offer\nnow"],
    ["a closing tag's", '<b>View offer</b title="a > b"> now', "View offer now"],
    ["a style sheet's and a script's", '<style media="a > b">p{}</style><script data-a="a > b">if (a > b) c()</script>View offer', "View offer"],
  ])("ends a tag after its quoted values, a > in them theirs: %s", (_, html, words) => {
    expect(markupText(html)).toBe(words);
  });

  it.each([
    // The first > ends it, as it did: nothing else does.
    ["a quote that never closes", '<a title="Special>View offer</a> and <b>the rest</b>', "View offer and the rest"],
    ["one after a value with a >", '<a title="a > b">One</a> <a title="Special>View offer</a> and the rest', "One View offer and the rest"],
    ["an apostrophe in a value without quotes", "<a href=/don't>It's here</a>, isn't it", "It's here, isn't it"],
    ["quotes between tags", 'x = "<b>bold</b>" and <i>y</i> = \'>\'', 'x = "bold" and y = \'>\''],
    ["a tag that never ends", 'Words <a title="Special', 'Words <a title="Special'],
  ])("keeps the words after malformed markup: %s", (_, html, words) => {
    expect(markupText(html)).toBe(words);
  });

  it("leaves markup with no < or > in a quoted value as it is, and keeps every position where it's asked to", () => {
    for (const html of ["", "a < b > c", '<p class=x><a href="/?a=1&amp;b=2" title=\'it is\'>x</a><br/></p>', "<!doctype html><!-- it's --><p>x</p>", '<a title="Special>x</a>']) expect(escapeQuoted(html)).toBe(html);
    expect(escapeQuoted('<a title="<b>" href=x>y</a>')).toBe('<a title="&lt;b&gt;" href=x>y</a>');
    expect(escapeQuoted('<a title="<b>" href=x>y</a>', " ", " ")).toBe('<a title=" b " href=x>y</a>');
  });

  it.each([
    ["quotes that never close", '<a title="'.repeat(40_000)],
    ["tags only a quoted > ends", '<a title=">"'.repeat(40_000)],
    ["a quote that never closes, and words", `<a title="Special>${"word <b>x</b> ".repeat(40_000)}`],
    ["a tag of many attributes that never ends", `<a ${'b="c" '.repeat(80_000)}`],
    ["a value of spaces", `<a b = ${" ".repeat(400_000)}`],
  ])("reads long malformed markup in one pass: %s", (_, html) => {
    const started = performance.now();
    markupText(html);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("names only paths each component has in its editor groups", () => {
    for (const description of describeComponents()) {
      const paths = new Set(description.properties.map((p) => p.path));
      for (const group of description.groups) for (const path of group.paths) expect([description.type, path, paths.has(path)]).toEqual([description.type, path, true]);
    }
  });

  it("gives every definition a description, a target and labeled properties", () => {
    for (const definition of Object.values(COMPONENTS) as ComponentDefinition[]) {
      expect(definition.description).toBeTruthy();
      expect(Object.keys(definition.targets).length).toBeGreaterThan(0);
      for (const spec of [...Object.values(definition.props), ...Object.values(definition.style)]) expect(spec.label).toBeTruthy();
    }
  });
});

describe("composite editors", () => {
  it("write one value to every prop they cover, and read it back", () => {
    const patch = buttonColors.write({ color: "#111111", backgroundColor: "#FFCC00", hoverColor: "#000", hoverBackgroundColor: "#ffaa00" });
    expect(patch).toEqual({ style: { color: "#111111", backgroundColor: "#FFCC00" }, hover: { color: "#000", backgroundColor: "#ffaa00" } });
    const node = parseDocument({ root: { type: "Email", children: [{ type: "Button", props: { href: "https://example.com" }, ...patch, children: ["Go"] }] } }).root.children![0];
    expect(buttonColors.read(node as never)).toEqual({ color: "#111111", backgroundColor: "#ffcc00", hoverColor: "#000000", hoverBackgroundColor: "#ffaa00" });
  });
});

describe("types from definitions", () => {
  it("derives props and styles authors write", () => {
    expectTypeOf<PropsInput<(typeof Button)["props"]>["href"]>().toEqualTypeOf<string | { href: string; target?: "_blank" | "_self" | "_parent" | "_top" }>();
    // href is required
    expectTypeOf<{}>().not.toMatchTypeOf<PropsInput<(typeof Button)["props"]>>();
    expectTypeOf<PropsInput<(typeof Heading)["props"]>["level"]>().toEqualTypeOf<1 | 2 | 3 | 4 | 5 | 6 | undefined>();
    expectTypeOf<StyleInput<(typeof Button)["style"]>["padding"]>().toEqualTypeOf<InsetsInput | undefined>();
    expectTypeOf<{ src: AssetInput }>().toMatchTypeOf<PropsInput<(typeof Image)["props"]>>();
    expectTypeOf<{ alt: string }>().not.toMatchTypeOf<PropsInput<(typeof Image)["props"]>>();
    expectTypeOf<StyleInput<(typeof Image)["style"]>>().not.toHaveProperty("color");
    const node: NodeInput<typeof Image> = { type: "Image", props: { src: "https://example.com/a.png" }, style: { width: "50%" } };
    expect(node.type).toBe("Image");
    // @ts-expect-error a width in em isn't a length Image takes
    const bad: NodeInput<typeof Image> = { type: "Image", props: { src: "x" }, style: { width: "2em" } };
    expect(bad).toBeTruthy();
  });
});

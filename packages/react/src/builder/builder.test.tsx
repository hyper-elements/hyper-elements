/** toDesign(): a template as the builder's design JSON, every block a tool where one shows it, and what it can't hold said. */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Button, Canvas, Column, component, defineTheme, Document, Email, Grid, Heading, Html, Image, Layer, LineBreak, Link, List, ListItem, Menu, Page, PageBreak, PageFooter, PageHeader, PageNumber, Text, prop, Rect, Row, Span, Section, Svg, Table, TableCell, TableRow, token, Video } from "../primitives";
import { airbnb, stripe } from "../primitives/testing/codemod-examples";
import { collectTemplate } from "../primitives/collect";
import { faceWeights } from "./fonts";
import { withParagraphMargin } from "./text";
import { fromDesign, toDesign } from "./index";
import { textJsonHtml } from "./text-json";
import { invoice, lineItems, menuAndVideos } from "./testing/templates";
import { TableDefaults } from "./tool-defaults";
import { CONTENT } from "./manifest";
import { drawnFrom } from "./drawn-from";

type Values = Record<string, any>;
type Design = any;
const blocks = (design: any): Array<{ type: string; values: Values }> => design.body.rows.flatMap((row: any) => row.columns.flatMap((column: any) => column.contents));
/** A design's blocks, its page header's and footer's too. */
const everyBlock = (design: any): Array<{ type: string; values: Values }> =>
  [...(design.body.headers ?? []), ...design.body.rows, ...(design.body.footers ?? [])].flatMap((row: any) => row.columns.flatMap((column: any) => column.contents));

/** Each `@media` rule's query and the display it gives elements of a class. */
function mediaDisplays(html: string, className: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const [, query, rules] of html.matchAll(/@media \(([^)]*)\)\{((?:[^{}]*\{[^{}]*\})*)\}/g)) {
    const display = new RegExp(`\\.${className}\\{display:([\\w-]+)!important\\}`).exec(rules)?.[1];
    if (display) out.push([query, display]);
  }
  return out;
}

/**
 * Whether markup hides some words on a device, as Elements writes it, with phones up to `phone` px wide: an element
 * they're in, by its class, is `display:none` up to that width, or `display:none` and shown up to it (or hidden above
 * it, in a Page).
 */
function hidesOn(html: string, words: string, device: "mobile" | "desktop", phone: number): boolean {
  const { document } = new JSDOM(html).window;
  // The innermost element holding them: in document order, the last of those whose text does.
  const holder = [...document.body.querySelectorAll("*")].filter((element) => element.textContent?.includes(words)).pop();
  const onPhones = ([query]: [string, string]) => query === `max-width: ${phone}px`;
  for (let element = holder; element; element = element.parentElement ?? undefined) {
    const hiddenFirst = /display:\s*none/.test(element.getAttribute("style") ?? "");
    for (const name of element.classList) {
      const rules = mediaDisplays(html, name);
      if (device === "mobile" && !hiddenFirst && rules.some((rule) => onPhones(rule) && rule[1] === "none")) return true;
      if (device === "desktop" && ((hiddenFirst && rules.some((rule) => onPhones(rule) && rule[1] !== "none")) || rules.some((rule) => rule[0] === `min-width: ${phone + 1}px` && rule[1] === "none"))) return true;
    }
  }
  return false;
}

describe("toDesign", () => {
  for (const [name, template] of [["StripeReceipt", <stripe.StripeReceipt key="s" />], ["AirbnbConfirmation", <airbnb.AirbnbConfirmation key="a" />]] as const) {
    it(`writes ${name} as the builder's design, every block a tool`, () => {
      const types = blocks(toDesign(template).design).map((content) => content.type);
      expect(types.length).toBeGreaterThan(3);
      expect(types).not.toContain("html");
    });
  }

  it("writes what no tool shows as an HTML block of the new engine's markup, and says so", () => {
    const Card = component({ type: "acme.Card", label: "Card", props: { title: prop.text({ label: "Title", required: true }) }, render: ({ title }) => <Text>{title}</Text> });
    const { design, report } = toDesign(
      <Page width={600}>
        <Heading>Summer sale</Heading>
        <Layer style={{ height: 200, alignItems: "center" }}>
          <Image src={{ src: "https://example.com/hero.png", width: 1200, height: 400 }} alt="Sea" style={{ width: "100%" }} />
          <Text>Up to 40% off</Text>
        </Layer>
        <Svg width={20} height={20}>
          <Rect width={20} height={20} />
        </Svg>
        <Row>
          <Column>
            <Column style={{ backgroundColor: "#eeeeee" }}>
              <Text>A box in a column</Text>
            </Column>
          </Column>
        </Row>
        <Card title="Mine" />
      </Page>
    );
    const contents = blocks(design);
    expect(contents.map((content) => content.type)).toEqual(["heading", "html", "html", "html", "html"]);
    expect(String(contents[1].values.html)).toContain("https://example.com/hero.png");
    expect(String(contents[2].values.html)).toContain("<svg");
    expect(String(contents[4].values.html)).toContain("Mine");
    expect(report.filter((line) => line.includes("it's an HTML block")).map((line) => line.split(":")[0])).toEqual(["root.children[1]", "root.children[2]", "root.children[3].children[0].children[0]", "root.children[4]"]);
  });

  it("writes an HTML block of the new engine's markup without the root's background, which the builder draws behind it", () => {
    for (const Root of [Email, Page]) {
      const { design } = toDesign(
        <Root style={{ backgroundColor: "#f3f4f6" }}>
          <Section style={{ backgroundColor: "#ffffff" }}>
            <Table style={{ rowBorder: "1px solid #e5e7eb", mobile: { fontSize: 12 } }}>
              <TableRow>
                <TableCell>Ships</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Carrier</TableCell>
              </TableRow>
            </Table>
          </Section>
        </Root>
      );
      const [html] = blocks(design).filter((content) => content.type === "html");
      expect(String(html.values.html)).toContain("Carrier");
      // The block's own markup paints none of it: the builder draws the body's and the Section's color behind it.
      expect(String(html.values.html)).not.toMatch(/f3f4f6/i);
      expect(design.body.values.backgroundColor).toBe("#f3f4f6");
    }
  });

  it("writes an Html block as the builder's own HTML block, its plain text hidden", () => {
    const [html] = blocks(toDesign(<Email><Html html="<b>Sale</b>" text="Sale now" /></Email>).design);
    expect(html).toMatchObject({ type: "html", values: { html: '<div style="line-height:1.5"><b>Sale</b></div>', text: "Sale now", containerPadding: "0px" } });
  });

  it("writes a Grid's rows as the builder's rows, its cells as their columns", () => {
    const { design } = toDesign(
      <Page width={600}>
        <Grid columns={3} style={{ gap: 20 }}>
          {["a", "b", "c", "d"].map((word) => (
            <Text key={word}>{word}</Text>
          ))}
        </Grid>
      </Page>
    );
    // Each cell its width and its share of the gap: 600px less two 20px gaps, in three.
    expect(design.body.rows.map((row) => row.cells)).toEqual([
      [197, 207, 196],
      [197, 207, 196],
    ]);
    expect(design.body.rows[1].columns.map((column) => column.contents.length)).toEqual([1, 0, 0]);
  });

  it("writes a Document's page settings, its header and footer, and a page break where each page ends", () => {
    const { design, report } = toDesign(invoice);
    const body = design.body as any;
    expect([body.values.documentSize, body.values.documentOrientation, body.values.documentMargin]).toEqual(["A5", "landscape", "40px"]);
    expect(design.schemaVersion).toBeGreaterThanOrEqual(28);
    expect([body.headers.length, body.footers.length]).toEqual([1, 1]);
    expect(body.headers[0].values._meta).toEqual({ htmlID: "u_header_1", htmlClassNames: "u_header" });
    expect(blocks(design).map((content) => content.type)).toEqual(["heading", "paragraph", "page_break", "paragraph", "page_break", "paragraph", "page_break", "paragraph"]);
    expect(textJsonHtml(blocks(design)[1].values.textJson).html).toContain(">Page {{page_number}} of {{page_count}}<");
    expect(report).toEqual([
      expect.stringContaining("the builder has no page numbers yet"),
      expect.stringContaining("root: the page (A5 landscape, margin 40px)"),
      expect.stringContaining("root: its header and footer:"),
    ]);
    // A margin that differs from side to side: the widest, the sides hidden.
    const sides = toDesign(<Document margin={[10, 20, 30, 40]}><Text>A</Text><PageBreak /><Text>B</Text></Document>).design.body.values;
    expect([sides.documentMargin, sides.margin]).toEqual(["40px", "10px 20px 30px 40px"]);
  });

  it("says an email wider than 900px becomes 900px in the builder; one 900px or narrower, and a wider Page, say nothing", () => {
    const wide = toDesign(<Email width={1000}><Text>a</Text></Email>);
    expect(wide.report).toEqual(["root: an email 1000px wide: the builder makes an email 900px wide at most, so it becomes 900px"]);
    // The design keeps the template's width: it's the builder that narrows it.
    expect(wide.design.body.values.contentWidth).toBe("1000px");
    // 900.001px is written as 900px, which the builder leaves as it is.
    for (const root of [<Email key="900" width={900}><Text>a</Text></Email>, <Email key="written" width={900.001}><Text>a</Text></Email>, <Email key="default"><Text>a</Text></Email>, <Page key="page" width={1200}><Text>a</Text></Page>]) {
      expect(toDesign(root).report).toEqual([]);
    }
  });

  it("says how the builder draws a Document's page with and without page format controls, where either isn't as the template has it", () => {
    const said = (root: Parameters<typeof toDesign>[0]) => toDesign(root).report;
    const asItIs = (other: string) => `the builder draws it as it is on plans with page format controls, and changes it to A4 portrait, margin ${other} on other plans, which a save there keeps for every plan`;
    // A Document's own margin, 48px, is not the builder's A4 margin, 96px.
    expect(said(<Document><Text>a</Text></Document>)).toEqual([`root: the page (A4 portrait, margin 48px): ${asItIs("96px")}`]);
    expect(said(<Document size="Letter" orientation="landscape"><Text>a</Text></Document>)).toEqual([`root: the page (Letter landscape, margin 48px): ${asItIs("96px")}`]);
    expect(said(<Document size="Letter" margin={0}><Text>a</Text></Document>)).toEqual([`root: the page (Letter portrait, margin 0px): ${asItIs("0px")}`]);
    expect(said(<Document orientation="landscape" margin={96}><Text>a</Text></Document>)).toEqual([`root: the page (A4 landscape, margin 96px): ${asItIs("96px")}`]);
    // One margin for every side, the widest, on every plan: only the plan's page differs.
    expect(said(<Document margin={[10, 20, 30, 40]}><Text>a</Text></Document>)).toEqual([
      "root: the page (A4 portrait, margin 10px 20px 30px 40px): the builder draws it as A4 portrait, margin 40px on plans with page format controls (one margin for every side: the widest), and changes it to A4 portrait, margin 96px on other plans, which a save there keeps for every plan",
    ]);
    expect(said(<Document margin={[0, 0, 0, 96]}><Text>a</Text></Document>)).toEqual([
      "root: the page (A4 portrait, margin 0px 0px 0px 96px): the builder draws it as A4 portrait, margin 96px on every plan (one margin for every side: the widest)",
    ]);
    // At most a quarter of the page's shorter side in whole px, and 250px.
    expect(said(<Document margin={200}><Text>a</Text></Document>)).toEqual([
      "root: the page (A4 portrait, margin 200px): the builder draws it as A4 portrait, margin 198px on plans with page format controls (198px at most on A4), and changes it to A4 portrait, margin 96px on other plans, which a save there keeps for every plan",
    ]);
    expect(said(<Document margin={[10, 10, 10, 300]}><Text>a</Text></Document>)).toEqual([
      "root: the page (A4 portrait, margin 10px 10px 10px 300px): the builder draws it as A4 portrait, margin 198px on plans with page format controls (one margin for every side: the widest; 198px at most on A4), and changes it to A4 portrait, margin 96px on other plans, which a save there keeps for every plan",
    ]);
    const most = (size: string, orientation: string, margin: number) => said(<Document size={size as "A4"} orientation={orientation as "portrait"} margin={margin}><Text>a</Text></Document>)[0];
    expect(most("A5", "landscape", 150)).toContain("as A5 landscape, margin 139px on plans with page format controls (139px at most on A5)");
    expect(most("Letter", "portrait", 210)).toContain("as Letter portrait, margin 204px on plans with page format controls (204px at most on Letter)");
    expect(most("A3", "portrait", 260)).toContain("as A3 portrait, margin 250px on plans with page format controls (250px at most on A3)");
    expect(most("Tabloid", "landscape", 260)).toContain("as Tabloid landscape, margin 250px on plans with page format controls (250px at most on Tabloid)");
    expect(most("Letter", "portrait", 204)).toBe(`root: the page (Letter portrait, margin 204px): ${asItIs("96px")}`);
    // A4 portrait with a margin the builder keeps on every plan.
    expect(said(<Document margin={96}><Text>a</Text></Document>)).toEqual([]);
    expect(said(<Document margin={0}><Text>a</Text></Document>)).toEqual([]);
    // The builder reads the margin written, to the hundredth, in whole px: 0.3px is 0, 96.4px and 95.5px are 96, and
    // 198.4px is 198, A4's widest, where 198.6px is 199.
    expect(said(<Document margin={0.3}><Text>a</Text></Document>)).toEqual([]);
    expect(said(<Document margin={96.4}><Text>a</Text></Document>)).toEqual([]);
    expect(said(<Document margin={95.496}><Text>a</Text></Document>)).toEqual([]);
    expect(said(<Document margin={[96, 96, 96, 96.4]}><Text>a</Text></Document>)).toEqual([]);
    expect(said(<Document margin={198.4}><Text>a</Text></Document>)).toEqual([`root: the page (A4 portrait, margin 198.4px): ${asItIs("96px")}`]);
    expect(said(<Document margin={198.6}><Text>a</Text></Document>)[0]).toContain("margin 198px on plans with page format controls (198px at most on A4)");
    // 0.496px is written as 0.5px, which it reads as 1px.
    expect(said(<Document margin={0.496}><Text>a</Text></Document>)).toEqual([`root: the page (A4 portrait, margin 0.5px): ${asItIs("96px")}`]);
  });

  it("says the builder draws a Document's header and footer, and puts them in its PDF, only on plans with headers and footers", () => {
    const said = (root: Parameters<typeof toDesign>[0]) => toDesign(root).report;
    const plans = "the builder draws a document's header and footer, and puts them in its PDF, only on plans with headers and footers";
    // margin={96}: A4 portrait, the page the same on every plan, so the header and footer are all it says.
    expect(said(<Document margin={96}><PageHeader><Text>Acme Ltd</Text></PageHeader><Text>Body</Text><PageFooter><Text>Paid within 30 days</Text></PageFooter></Document>)).toEqual([`root: its header and footer: ${plans}`]);
    expect(said(<Document margin={96}><PageHeader><Text>Acme Ltd</Text></PageHeader><Text>Body</Text></Document>)).toEqual([`root: its header: ${plans}`]);
    expect(said(<Document margin={96}><Text>Body</Text><PageFooter><Text>Paid within 30 days</Text></PageFooter></Document>)).toEqual([`root: its footer: ${plans}`]);
    expect(said(<Document margin={96}><Text>Body</Text></Document>)).toEqual([]);
  });

  it("writes a link's target only where the template gives one: a Button's, a link in text, an image's", () => {
    const { design } = toDesign(
      <Email>
        <Text>
          <Link href={{ href: "https://x.test/a", target: "_blank" }}>a</Link> <Link href="https://x.test/b">b</Link>
        </Text>
        <Link href={{ href: "https://x.test/image", target: "_blank" }}>
          <Image src={{ src: "https://example.com/a.png", width: 600, height: 300 }} alt="" />
        </Link>
      </Email>
    );
    const [text, image] = blocks(design).map((content) => content.values);
    expect(textJsonHtml(text.textJson).html).toMatch(/<a href="https:\/\/x\.test\/a" target="_blank">a<\/a> <a href="https:\/\/x\.test\/b">b<\/a>/);
    expect(image.action).toEqual({ name: "web", values: { href: "https://x.test/image", target: "_blank" } });
    expect(JSON.stringify(design)).not.toContain("[object Object]");
  });

  it("writes a template's ids as the builder's, and no background where the template has none", () => {
    const { design } = toDesign(
      <Email>
        <Section id="band" style={{ backgroundColor: "#eeeeee" }}>
          <Text id="intro">Hi</Text>
        </Section>
      </Email>
    );
    expect(blocks(design)[0].values._meta).toEqual({ htmlID: "intro", htmlClassNames: "u_content_paragraph" });
    expect(design.body.values.backgroundColor).toBe("");
  });

  it("says what has no place in the builder's design", () => {
    expect(
      toDesign(
        <Email>
          <Text>
            <Link href="https://x.test" style={{ hover: { color: "#ff0000" } }}>
              a
            </Link>
          </Text>
          <Image src="https://example.com/no-size.png" alt="" />
        </Email>
      ).report
    ).toEqual(["root.children[0]: the builder's text holds no a link's hover: left out", "root.children[1]: an image without its size (its src's width and height) takes its own size, and in the builder its column's width"]);
  });

  it("keeps a painted box in a Section in from its sides with columns of space, and moves the space into an unpainted box's column", () => {
    const template = (style: Record<string, string | number>) => (
      <Email width={480}>
        <Section style={{ padding: [0, 24] }}>
          <Text>above</Text>
          <Column style={style}>
            <Text>x</Text>
          </Column>
        </Section>
      </Email>
    );
    const painted = toDesign(template({ backgroundColor: "#eeeeee", padding: 20 }));
    expect(painted.report).toEqual([]);
    const row = painted.design.body.rows[1];
    expect(row.cells).toEqual([24, 432, 24]);
    expect(row.values._override.mobile.noStackMobile).toBe(true);
    expect(row.columns[1].values).toMatchObject({ padding: "20px", backgroundColor: "#eeeeee" });
    for (const side of [row.columns[0], row.columns[2]]) expect(side.contents.map((content: any) => [content.type, content.values.border.borderTopColor])).toEqual([["divider", "transparent"]]);
    const plain = toDesign(template({ height: 80, padding: 20 }));
    expect(plain.report).toEqual([]);
    expect(plain.design.body.rows[1].columns[0].values.padding).toBe("20px 44px");
  });

  it("gives each font the root has its stylesheet, as the builder loads one, and reads it back as that font", () => {
    const face = { family: "Geist", src: "https://fonts.example/geist.woff2", format: "woff2", weight: "100 900" } as const;
    const { design } = toDesign(
      <Email fonts={[face]} style={{ fontFamily: "Geist, Arial, sans-serif" }}>
        <Text>Words</Text>
        <Text style={{ fontFamily: "Georgia, serif" }}>More</Text>
      </Email>
    );
    const body = design.body.values.fontFamily as { label: string; url?: string };
    expect(body.label).toBe("Geist");
    expect(decodeURIComponent(body.url ?? "")).toBe("data:text/css;charset=utf-8,@font-face{font-family:'Geist';src:url(https://fonts.example/geist.woff2) format('woff2');font-weight:100 900;font-style:normal}");
    expect(JSON.stringify(blocks(design)[1].values.fontFamily)).not.toContain("url");
    const back = fromDesign(design);
    expect(back.report.join("\n")).not.toContain("web fonts");
    expect(back.code).toContain("geist.woff2");
    // One the template doesn't have is still said to be left out.
    const other = JSON.parse(JSON.stringify(design));
    other.body.values.fontFamily = { label: "Lora", value: "Lora, serif", url: "https://fonts.example/lora.css" };
    expect(fromDesign(other).report.join("\n")).toContain("Lora: web fonts the builder loads from a stylesheet");
  });

  it("matches a root's font in a stack in any case, and keeps an apostrophe in its name, as CSS does", () => {
    // A block in `GEIST`, or in "Brother's Hand" quoted, got no stylesheet: the builder showed and exported it in Arial.
    const faces = [
      { family: "Geist", src: "https://fonts.example/geist-400.woff2", weight: 400 },
      { family: "Brother's Hand", src: "https://fonts.example/brothers-hand.woff2", weight: 400 },
    ];
    const { design } = toDesign(
      <Email fonts={faces}>
        <Text style={{ fontFamily: "GEIST, Arial, sans-serif", fontWeight: 600 }}>Words</Text>
        <Text style={{ fontFamily: '"Brother\'s Hand", Arial, sans-serif' }}>More</Text>
      </Email>
    );
    const [geist, hand] = blocks(design).map((block) => block.values.fontFamily as { label: string; url?: string; weights?: number[] });
    // Labelled as the stack names it, with the root's Geist stylesheet, and the block's 600 in its list.
    expect(geist).toMatchObject({ label: "GEIST", weights: [400, 600, 700] });
    expect(decodeURIComponent(geist.url ?? "")).toContain("font-family:'Geist'");
    expect(hand).toMatchObject({ label: "Brother's Hand", weights: [400, 700] });
    expect(decodeURIComponent(hand.url ?? "")).toContain("font-family:'Brother\\'s Hand'");
    // Read back as the root's fonts, not as web fonts it leaves out.
    expect(fromDesign(design).report).toEqual([]);
  });

  it("labels a font by its stack's first family as CSS reads it, a comma in quotes kept", () => {
    const { design } = toDesign(
      <Email>
        <Text style={{ fontFamily: '"Foo, Bar", Arial, sans-serif' }}>Words</Text>
        <Text style={{ fontFamily: "'Brand Sans', Arial, sans-serif" }}>More</Text>
      </Email>
    );
    // Not `"Foo`, a family split at its comma with a quote left on it.
    expect(blocks(design).map((block) => (block.values.fontFamily as { label: string }).label)).toEqual(["Foo, Bar", "Brand Sans"]);
  });

  it("reads back a root's font with an apostrophe, which the body holds as the builder's exporters quote it", () => {
    const faces = [{ family: "Brother's Hand", src: "https://fonts.example/brothers-hand.woff2", weight: 400 }];
    const { design } = toDesign(
      <Email fonts={faces} style={{ fontFamily: '"Brother\'s Hand", Arial, sans-serif' }}>
        <Text>Words</Text>
      </Email>
    );
    // As the exporters quote it, which isn't a stack Elements takes: fromDesign() used to leave the root's font out.
    expect(design.body.values.fontFamily).toMatchObject({ value: "'Brother\\'s Hand', Arial, sans-serif" });
    const back = fromDesign(JSON.parse(JSON.stringify(design)));
    expect(back.report).toEqual([]);
    expect(back.code).toMatch(/<Email [^\n]*style=\{\{ fontFamily: "\\"Brother's Hand\\", Arial, sans-serif" \}\}/);
  });

  /** A design read back with its body's font set to a stack by hand. */
  const readWithBodyFont = (value: string) => {
    const { design } = toDesign(
      <Email>
        <Text>Words</Text>
      </Email>
    );
    const held = JSON.parse(JSON.stringify(design));
    held.body.values.fontFamily = { label: "Hand", value };
    return fromDesign(held);
  };

  it("leaves a root's font with a quote left open as it is, so it's reported and not read as a family", () => {
    // Only a family in a closed ' quote goes back in " quotes: one left open stays, and the stack isn't one Elements takes.
    for (const [value, kept] of [
      ["'Brother\\'s Hand", "'Brother\\'s Hand"],
      ["'Brother\\'s Hand\\", "'Brother\\'s Hand\\"],
      ["'Brother\\'s Hand', 'Other\\'s", "\"Brother's Hand\", 'Other\\'s"],
      // A backslash before a line break is a pair like any other, not where the quote stops and an apostrophe closes it.
      ["'Brother\\'s Own\\'s\\\n", "'Brother\\'s Own\\'s\\\n"],
    ]) {
      const back = readWithBodyFont(value);
      expect([value, back.code.match(/<Email[^\n]*/)?.[0]]).toEqual([value, "<Email>"]);
      expect(back.report).toEqual([expect.stringContaining(`not ${JSON.stringify(kept)})`)]);
    }
  });

  it("reads a root's font with a quote left open in time that grows with its length, not its square", () => {
    // Each escaped apostrophe after a quote left open used to start the search again from there: these 64,000 took 12
    // seconds, and now take a few milliseconds.
    // With a backslash at the stack's end too, which no quote or end follows unless it's matched apart.
    for (const end of ["", "\\"]) {
      const started = performance.now();
      const back = readWithBodyFont(`'${"\\'".repeat(64000)}${end}`);
      expect([end, performance.now() - started < 1000]).toEqual([end, true]);
      expect(back.report).toHaveLength(1);
    }
  }, 60_000);

  it("lists on each web font the weights its faces have and its blocks are at, as the builder offers them", () => {
    // The builder offers a web font's own weights only from its `weights`, and before its 1.547.0 put a selected block
    // at a weight the list hasn't got back to 400: the faces' 300 and 600, and a Button's 500 that no face has.
    const faces = [
      { family: "Geist", src: "https://fonts.example/geist-300.woff2", weight: 300 },
      { family: "Geist", src: "https://fonts.example/geist-600.woff2", weight: 600 },
    ];
    const { design } = toDesign(
      <Email fonts={faces} style={{ fontFamily: "Geist, Arial, sans-serif" }}>
        <Heading>Title</Heading>
        <Text style={{ fontWeight: 600 }}>Words</Text>
        <Button href="https://example.com" style={{ fontWeight: 500 }}>Go</Button>
        <Text style={{ fontFamily: "Georgia, serif", fontWeight: 600 }}>More</Text>
      </Email>
    );
    const [heading, text, button, georgia] = blocks(design) as Array<{ values: { fontFamily: { weights?: number[] }; fontWeight: number } }>;
    expect([heading, text, button].map((block) => block.values.fontWeight)).toEqual([700, 600, 500]);
    for (const font of [design.body.values.fontFamily, heading.values.fontFamily, text.values.fontFamily, button.values.fontFamily]) expect(font).toMatchObject({ label: "Geist", weights: [300, 400, 500, 600, 700] });
    // A system font has no `url`, so the builder wouldn't read a list on it.
    expect(georgia.values.fontFamily).not.toHaveProperty("weights");
    // The list changes nothing read back.
    const without = JSON.parse(JSON.stringify(design), (key, value) => (key === "weights" ? undefined : value));
    const back = fromDesign(design);
    expect(back.report).toEqual([]);
    expect(back.code).toBe(fromDesign(without).code);
    // Each font its own list: editing one in place leaves the others.
    text.values.fontFamily.weights?.push(800);
    expect(heading.values.fontFamily.weights).toEqual([300, 400, 500, 600, 700]);
  });

  it("keeps the 400 and 700 the builder offers without a list, so a font whose faces have neither offers no fewer", () => {
    const { design } = toDesign(
      <Email fonts={[{ family: "Geist", src: "https://fonts.example/geist-600.woff2", weight: 600 }]} style={{ fontFamily: "Geist, Arial, sans-serif" }}>
        <Text style={{ fontWeight: 600 }}>Words</Text>
      </Email>
    );
    // The body is at 400, which it holds as no weight at all.
    expect(design.body.values).not.toHaveProperty("fontWeight");
    for (const font of [design.body.values.fontFamily, blocks(design)[0].values.fontFamily]) expect(font).toMatchObject({ weights: [400, 600, 700] });
  });

  it("lists the body's own weight on its font, which no face or block has, so Body settings don't put it back to 400", () => {
    const { design } = toDesign(
      <Email fonts={[{ family: "Geist", src: "https://fonts.example/geist-600.woff2", weight: 600 }]} style={{ fontFamily: "Geist, Arial, sans-serif", fontWeight: 300 }}>
        <Text style={{ fontWeight: 600 }}>Words</Text>
      </Email>
    );
    // Only the body is at 300: the face is 600, and so is the block.
    expect(design.body.values.fontWeight).toBe(300);
    expect(blocks(design)[0].values.fontWeight).toBe(600);
    for (const font of [design.body.values.fontFamily, blocks(design)[0].values.fontFamily]) expect(font).toMatchObject({ weights: [300, 400, 600, 700] });
  });

  it("lists the weights of a Document's header and footer blocks on their font, as the page's blocks' are", () => {
    const { design } = toDesign(
      <Document fonts={[{ family: "Geist", src: "https://fonts.example/geist-600.woff2", weight: 600 }]} style={{ fontFamily: "Geist, Arial, sans-serif" }}>
        <PageHeader><Text style={{ fontWeight: 300 }}>Acme</Text></PageHeader>
        <Text>Words</Text>
        <PageFooter><Text style={{ fontWeight: 800 }}>Thanks</Text></PageFooter>
      </Document>
    );
    // Only the header is at 300 and the footer at 800.
    const [header, footer] = [design.body.headers, design.body.footers].map((rows) => blocks({ body: { rows } })[0]);
    expect([header.values.fontWeight, footer.values.fontWeight]).toEqual([300, 800]);
    for (const font of [design.body.values.fontFamily, blocks(design)[0].values.fontFamily, header.values.fontFamily, footer.values.fontFamily]) {
      expect(font).toMatchObject({ weights: [300, 400, 600, 700, 800] });
      expect((font as { url?: string }).url).toMatch(/^data:text\/css/);
    }
  });

  it("takes each hundred in a variable font's range, and a face's weight only where a block can be at it", () => {
    expect(faceWeights([150, 850])).toEqual([200, 300, 400, 500, 600, 700, 800]);
    expect(faceWeights("100 900")).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900]);
    expect(faceWeights([1, 1000])).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900]);
    expect(faceWeights(undefined)).toEqual([400]);
    expect(faceWeights("bold")).toEqual([700]);
    expect(faceWeights(450)).toEqual([]);
    const { design } = toDesign(
      <Email fonts={[{ family: "Geist", src: "https://fonts.example/geist.woff2", weight: [150, 850] }]} style={{ fontFamily: "Geist, Arial, sans-serif" }}>
        <Text style={{ fontWeight: 900 }}>Words</Text>
      </Email>
    );
    expect(blocks(design)[0].values.fontFamily).toMatchObject({ weights: [200, 300, 400, 500, 600, 700, 800, 900] });
  });

  it("says a Document's HTML blocks can be moved and that no tool edits them, and that editors before 1.544.0 don't draw them", () => {
    const locked = "it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)";
    const older = "editor versions before 1.544.0 keep it in a document but don't draw or export it";
    const layer = (
      <Layer>
        <Image src={{ src: "https://x.test/a.png", width: 600, height: 200 }} alt="" />
        <Text>Over</Text>
      </Layer>
    );
    // A Document's page gets a line of its own (what the builder draws of it on each plan), after its blocks'.
    const page = "root: the page (A4 portrait, margin 48px): the builder draws it as it is on plans with page format controls, and changes it to A4 portrait, margin 96px on other plans, which a save there keeps for every plan";
    expect(toDesign(<Document>{layer}</Document>).report).toEqual([`root.children[0]: a Layer isn't a tool of the builder's: ${locked}; ${older}`, page]);
    expect(toDesign(<Document><Html html="<p>Words</p>" /></Document>).report).toEqual([`root.children[0]: an Html block: ${older}`, page]);
    expect(toDesign(<Email>{layer}</Email>).report).toEqual([`root.children[0]: a Layer isn't a tool of the builder's: ${locked}`]);
    expect(toDesign(<Email><Html html="<p>Words</p>" /></Email>).report).toEqual([]);
  });

  it("writes a Document's Menu and Video, which the builder's document mode has no tool for, as HTML blocks of their own markup, and says so", () => {
    const menu = <Menu items={[{ text: "Pricing", href: "https://a.test/pricing" }, { text: "Docs", href: "https://a.test/docs" }]} />;
    const youtube = <Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" />;
    const vimeo = <Video src="https://vimeo.com/76979871" title="Tour" />;
    const { design, report } = toDesign(<Document>{menu}{youtube}{vimeo}</Document>);
    const [links, thumbnail, link] = blocks(design);
    expect(blocks(design).map((content) => content.type)).toEqual(["html", "html", "html"]);
    expect(links.values.html).toMatch(/<a href="https:\/\/a\.test\/pricing"[^>]*>Pricing<\/a>[\s\S]*<a href="https:\/\/a\.test\/docs"[^>]*>Docs<\/a>/);
    // A PDF can't play a video: its thumbnail linked to it, as Elements' PDF prints it, else a link with its title.
    expect(thumbnail.values.html).not.toContain("<iframe");
    expect(thumbnail.values.html).toMatch(/<a [^>]*href="https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ"[^>]*><img [^>]*src="https:\/\/img\.youtube\.com\/vi\/dQw4w9WgXcQ\/0\.jpg"[^>]*alt="Launch"/);
    // As wide as the Video: its link fills its place, not shrunk to the image's own size.
    expect(thumbnail.values.html).not.toMatch(/<a [^>]*align-self/);
    // A play icon over the thumbnail, in its middle: the link and the icon share a grid's one cell, centered in it. The
    // icon is 64px but no wider than a quarter of the thumbnail, so a small video isn't covered by it. It's only drawn:
    // no alternate text, and clicks go through it to the video's one link.
    expect(thumbnail.values.html).toMatch(/<div style="display:grid;[^"]*align-items:center;justify-items:center">/);
    expect(thumbnail.values.html).toMatch(/<\/a><\/div><img src="data:image\/svg\+xml,[^"]*" alt="" [^>]*style="pointer-events:none;grid-area:1 \/ 1;[^"]*max-width:25%;width:64px;/);
    expect(thumbnail.values.html.match(/<a /g)).toHaveLength(1);
    // A small video's icon too, of its own width (a quarter of 40px).
    const [small] = blocks(toDesign(<Document><Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" style={{ width: 40 }} /></Document>).design);
    expect(small.values.html).toMatch(/<img src="data:image\/svg\+xml,[^"]*" alt="" width="10" style="pointer-events:none;/);
    expect(link.values.html).not.toContain("<iframe");
    expect(link.values.html).toMatch(/<a [^>]*href="https:\/\/vimeo\.com\/76979871"[^>]*>Tour<\/a>/);
    // No thumbnail, no icon: a link with the title is all there is.
    expect(link.values.html).not.toContain("data:image/svg+xml");
    const said = ": it's an HTML block of its own markup in the builder (it can be moved; no tool edits it); editor versions before 1.544.0 keep it in a document but don't draw or export it";
    expect(report).toEqual([
      `root.children[0]: a Menu isn't a tool of the builder's document mode${said}`,
      `root.children[1]: a Video isn't a tool of the builder's document mode: its thumbnail with a play icon, linked to it${said}`,
      `root.children[2]: a Video isn't a tool of the builder's document mode: a link with its title (it has no thumbnail)${said}`,
      // And its page's own line (what the builder draws of it on each plan).
      "root: the page (A4 portrait, margin 48px): the builder draws it as it is on plans with page format controls, and changes it to A4 portrait, margin 96px on other plans, which a save there keeps for every plan",
    ]);
    // An Email's and a Page's are the builder's menu and video, as before.
    for (const root of [<Email key="e">{menu}{youtube}</Email>, <Page key="p">{menu}{youtube}</Page>]) {
      const out = toDesign(root);
      expect(blocks(out.design).map((content) => content.type)).toEqual(["menu", "video"]);
      expect(out.report).toEqual([]);
    }
  });

  it("reads a Document's Menu and Video back as a Menu and a Video, by the values their HTML block carries, while its markup is toDesign()'s", () => {
    const template = (
      <Document>
        <Column style={{ alignItems: "end" }}>
          <Video id="launch" src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" style={{ width: 300 }} />
        </Column>
        <Video src="https://vimeo.com/76979871" title="Tour" thumbnail="https://a.test/tour.png" />
        <Menu items={[{ text: "Pricing", href: "https://a.test/pricing" }, { text: "Docs", href: { href: "https://a.test/docs", target: "_blank" } }]} separator="|" style={{ color: "#ff0000", textTransform: "uppercase" }} />
      </Document>
    );
    const { design } = toDesign(template);
    // Through the builder, which keeps values its tools don't show (as it keeps hidden properties).
    const saved = () => JSON.parse(JSON.stringify(design));
    const expected = [
      `<Column style={{ alignItems: "end" }}>`,
      `<Video id="launch" src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" style={{ width: 300 }} />`,
      `<Video src="https://vimeo.com/76979871" thumbnail="https://a.test/tour.png" title="Tour" />`,
      `<Menu items={[{ text: "Pricing", href: "https://a.test/pricing" }, { text: "Docs", href: { href: "https://a.test/docs", target: "_blank" } }]} separator="|" style={{ color: "#ff0000", textTransform: "uppercase" }} />`,
    ];
    const back = fromDesign(saved(), { displayMode: "document" });
    expect(back.report).toEqual([]);
    for (const line of expected) expect(back.code).toContain(line);
    expect(back.code).not.toContain("<Html");
    // As an Email's menu and video blocks come back: what each carries is the builder's tool's values.
    const carried = blocks(design).map((content) => content.values._drawnFrom);
    const asEmail = blocks(toDesign(<Email>{template.props.children}</Email>).design);
    expect(carried.map((from) => from.tool)).toEqual(asEmail.map((content) => content.type));
    carried.forEach((from, i) => expect(from.values).toEqual(Object.fromEntries(Object.entries(asEmail[i].values).filter(([key]) => key === "_override" || !CONTENT.includes(key)))));
    // The id is the HTML block's own, so an edited block keeps it too, and its markup doesn't repeat it.
    expect(blocks(design)[0].values._meta).toEqual({ htmlID: "launch", htmlClassNames: "u_content_html" });
    expect(blocks(design)[0].values.html).not.toContain("launch");
    // A second trip writes the same design.
    expect(toDesign(back.element).design).toEqual(design);
    // Read from the builder's values, as a menu or video block is, not from its markup: a sanitizer has none to see.
    const sanitized: string[] = [];
    const safe = fromDesign(saved(), { displayMode: "document", toSafeHtml: (html) => (sanitized.push(html), "") });
    for (const line of expected) expect(safe.code).toContain(line);
    expect(sanitized).toEqual([]);

    // What the builder holds for the block itself is read from the block, not from what it carries: its spacing here.
    const spaced = saved();
    blocks(spaced)[1].values.containerPadding = "24px";
    blocks(spaced)[1].values._drawnFrom.values.containerPadding = "48px";
    blocks(spaced)[1].values._drawnFrom.values.displayCondition = { type: "Carried", before: "{% if a %}", after: "{% endif %}" };
    const spacedBack = fromDesign(spaced, { displayMode: "document" });
    expect(spacedBack.code).toContain(`<Column style={{ padding: 24 }}>`);
    expect(spacedBack.report).toEqual([]);

    // Its markup edited, it's that markup: an Html block, and said. So is a block carrying what toDesign() doesn't write.
    const edited = saved();
    blocks(edited)[1].values.html = blocks(edited)[1].values.html.replace(">Tour<", ">Our tour<");
    blocks(edited)[1].values.html = blocks(edited)[1].values.html.replace('alt="Tour"', 'alt="Our tour"');
    blocks(edited)[2].values._drawnFrom.tool = "html";
    const read = fromDesign(edited, { displayMode: "document" });
    expect(read.code.match(/<(Html|Menu|Video)\b/g)).toEqual(["<Video", "<Html", "<Html"]);
    expect(read.code).toContain("Our tour");
    expect(read.report).toEqual([
      "rows[0].columns[0].contents[1]: its markup, drawn for a Video, was edited: read as an Html block",
      "rows[0].columns[0].contents[2]: its _drawnFrom isn't one toDesign() writes: read as an Html block",
    ]);
    // Nor what a design made by hand carries that the tool can't be read by, its hashes made to match (as `forged`
    // does, by toDesign()'s own function) or not: its markup is all there is then.
    const intact = blocks(saved())[2].values._drawnFrom;
    const forgedAt = (at: number, tool: "menu" | "video", values: Values) => drawnFrom(tool, values, blocks(design)[at].values.html)._drawnFrom;
    const forged = (tool: "menu" | "video", values: Values) => forgedAt(2, tool, values);
    const asVideo = (video: unknown) => forged("video", { video });
    const items = (list: unknown) => forged("menu", { ...intact.values, menu: { items: list } });
    // A menu item as the builder holds it.
    const item = (text: string, href = "https://a.test") => ({ key: "1", text, link: { name: "web", values: { href, target: "_self" } } });
    // What `forged` makes of the values toDesign() wrote is what toDesign() wrote: it's read.
    expect(forged("menu", intact.values)).toEqual(intact);
    for (const given of [
      null, "video", [], { tool: "video", values: [], htmlHash: "0" }, { tool: "video", values: {} }, { ...intact, values: {} }, { ...intact, tool: "video" }, { ...intact, valuesHash: undefined },
      forged("video", {}), forged("video", intact.values), { ...forged("menu", intact.values), tool: "html" },
      // Another tool's name, or a name every object has, with a hash made for it: there's no reader for it.
      forged("button" as "menu", intact.values), forged("html" as "menu", intact.values), forged("constructor" as "menu", intact.values), forged("toString" as "menu", intact.values),
      forged("__proto__" as "menu", intact.values), forged("__defineGetter__" as "menu", intact.values), forged("hasOwnProperty" as "menu", intact.values),
      asVideo({ videoId: "76979871" }), asVideo({ type: "tiktok", videoId: "76979871" }), asVideo({ type: "vimeo", videoId: "" }), asVideo({ url: "" }), asVideo({ url: "https://a.test/launch.mp4" }),
      items([1, 2]), items([null]), items([item("x".repeat(201))]),
      // An item's link the reader can't read (it would be "#"), or none at all; a hidden property that doesn't parse.
      items([{ ...item("Pricing"), link: false }]), items([{ key: "1", text: "Pricing" }]), forged("menu", { ...intact.values, lineHeight: "tall" }),
    ]) {
      const odd = saved();
      blocks(odd)[2].values._drawnFrom = given;
      const oddBack = fromDesign(odd, { displayMode: "document" });
      expect(oddBack.code, JSON.stringify(given)).toMatch(/<Html\b[^]*<\/Document>/);
      expect(oddBack.code).toContain("Pricing");
      expect(oddBack.report, JSON.stringify(given)).toEqual(["rows[0].columns[0].contents[2]: its _drawnFrom isn't one toDesign() writes: read as an Html block"]);
    }
    // A menu holding nothing is a menu block's all the same, one with no items: a store can leave every empty value out.
    const bare = saved();
    blocks(bare)[2].values._drawnFrom = forged("menu", {});
    expect(fromDesign(bare, { displayMode: "document" }).code).toContain("<Menu items={[]} />");
    // What the Menu takes is read as it went: 200 characters of words, the most a menu item has.
    const long = saved();
    blocks(long)[2].values._drawnFrom = items([item("x".repeat(200))]);
    expect(fromDesign(long, { displayMode: "document" }).code).toContain(`<Menu items={[{ text: "${"x".repeat(200)}", href: "https://a.test" }]}`);
    // A link Elements won't write isn't read back: the markup toDesign() drew is, with its own links.
    const hostile = saved();
    blocks(hostile)[2].values._drawnFrom = items([item("Pricing", "javascript:alert(1)")]);
    const hostileBack = fromDesign(hostile, { displayMode: "document" });
    expect(hostileBack.code.match(/<(Html|Menu|Video)\b/g)).toEqual(["<Video", "<Video", "<Html"]);
    expect(hostileBack.code).toContain("https://a.test/pricing");
    expect(hostileBack.code).not.toContain("javascript:");
    expect(hostileBack.report).toEqual(["rows[0].columns[0].contents[2]: its _drawnFrom isn't one toDesign() writes: read as an Html block"]);
    // What the reader would say of values it isn't read by isn't said: only that its markup is read.
    const quiet = saved();
    blocks(quiet)[2].values._drawnFrom = items([item("x".repeat(201)), { ...item("Odd link"), link: false }]);
    expect(fromDesign(quiet, { displayMode: "document" }).report).toEqual(["rows[0].columns[0].contents[2]: its _drawnFrom isn't one toDesign() writes: read as an Html block"]);
    // An email service's tag in a menu item's words is read as it is, and noted, as in the builder's own menu block.
    const tagged = toDesign(<Document><Menu items={[{ text: "<%name%>", href: "https://a.test" }]} /></Document>).design;
    const taggedBack = fromDesign(JSON.parse(JSON.stringify(tagged)), { displayMode: "document" });
    expect(taggedBack.code).toContain(`<Menu items={[{ text: "<%name%>", href: "https://a.test" }]} />`);
    expect(taggedBack.report).toEqual([expect.stringMatching(/^rows\[0\]\.columns\[0\]\.contents\[0\]: a menu item's text has an email service's tag/)]);
    // So is a Menu with no items, noted as the builder's own menu block is.
    const empty = fromDesign(JSON.parse(JSON.stringify(toDesign(<Document><Menu items={[]} /></Document>).design)), { displayMode: "document" });
    expect(empty.code).toContain("<Menu items={[]} />");
    expect(empty.report).toEqual([`rows[0].columns[0].contents[0]: a menu item with no link in the builder: it's "#" until one is set`]);
    // What an editor user sets on the block itself (an anchor) isn't what it carries: it's read back as before, and said.
    const anchored = saved();
    blocks(anchored)[1].values.anchor = "tour";
    const anchoredBack = fromDesign(anchored, { displayMode: "document" });
    expect(anchoredBack.code).toContain(`<Video src="https://vimeo.com/76979871"`);
    expect(anchoredBack.report).toEqual(["rows[0].columns[0].contents[1]: its anchor isn't read: links to it go nowhere"]);
    // A hand-edited block's phone values that aren't an object don't stop the read.
    const nulled = saved();
    blocks(nulled)[1].values._override = null;
    blocks(nulled)[1].values._drawnFrom = forgedAt(1, "video", { ...blocks(nulled)[1].values._drawnFrom.values, _override: {} });
    expect(fromDesign(nulled, { displayMode: "document" }).code).toContain(`<Video src="https://vimeo.com/76979871"`);
  });

  it("reads a Document's Menu back as a Menu where an item's link isn't set yet, and says so, as an Email's", () => {
    const menu = <Menu items={[{ text: "Pricing", href: { href: "" } }, { text: "Docs", href: "https://a.test/docs" }]} />;
    const read = `<Menu items={[{ text: "Pricing", href: "#" }, { text: "Docs", href: "https://a.test/docs" }]} />`;
    const said = [`rows[0].columns[0].contents[0]: a menu item with no link in the builder: it's "#" until one is set`];
    const back = fromDesign(JSON.parse(JSON.stringify(toDesign(<Document>{menu}</Document>).design)), { displayMode: "document" });
    expect(back.code).toContain(read);
    expect(back.code).not.toContain("<Html");
    expect(back.report).toEqual(said);
    // As an Email's menu block comes back.
    const email = fromDesign(JSON.parse(JSON.stringify(toDesign(<Email>{menu}</Email>).design)), { displayMode: "email" });
    expect(email.code).toContain(read);
    expect(email.report).toEqual(said);
  });

  it("reads a Document's Menu or Video as an Html block once what its HTML block carries is changed, in every display mode, and says so", () => {
    const { design } = toDesign(
      <Document>
        <Menu items={[{ text: "Pricing", href: "https://a.test/pricing" }]} />
        <Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" />
      </Document>
    );
    const saved = () => JSON.parse(JSON.stringify(design));
    const kinds = (code: string) => code.match(/<(Html|Menu|Video)\b/g);
    for (const displayMode of ["document", "email", "web"] as const) {
      // As toDesign() wrote them, they're read in any mode, as the menu and video blocks they were before.
      const intact = fromDesign(saved(), { displayMode });
      expect(kinds(intact.code), displayMode).toEqual(["<Menu", "<Video"]);
      expect(intact.report, displayMode).toEqual([]);
      // Changed under the markup the builder shows, it's that markup that comes back, and said.
      const changed = saved();
      blocks(changed)[0].values._drawnFrom.values.menu.items[0].text = "Prices";
      blocks(changed)[1].values._drawnFrom.values.video.videoId = "aqz-KE-bpKQ";
      const back = fromDesign(changed, { displayMode });
      expect(kinds(back.code), displayMode).toEqual(["<Html", "<Html"]);
      expect(back.code).not.toContain("Prices");
      expect(back.code).not.toContain("aqz-KE-bpKQ");
      expect(back.report, displayMode).toEqual([0, 1].map((at) => `rows[0].columns[0].contents[${at}]: its _drawnFrom isn't one toDesign() writes: read as an Html block`));
    }
    // Values nested deeper than any tool's aren't walked: a design made by hand that holds them is read all the same,
    // its blocks as their markup, with or without a hash for them.
    const nested = (levels: number) => Array.from({ length: levels }).reduce<unknown>((held) => ({ held }), "x");
    for (const levels of [3000, 20000]) {
      for (const hashed of [true, false]) {
        const deep = saved();
        blocks(deep)[0].values._drawnFrom.values.menu.deep = nested(levels - 1);
        blocks(deep)[1].values._drawnFrom.values.video.deep = nested(levels - 1);
        if (!hashed) for (const content of blocks(deep)) delete content.values._drawnFrom.valuesHash;
        const back = fromDesign(deep, { displayMode: "document" });
        expect(kinds(back.code), String(levels)).toEqual(["<Html", "<Html"]);
        expect(back.report, String(levels)).toEqual([0, 1].map((at) => `rows[0].columns[0].contents[${at}]: its _drawnFrom isn't one toDesign() writes: read as an Html block`));
      }
    }
    // Unchanged values are read whatever order a store keeps their keys in (a database's JSON column sorts them).
    const reverse = (value: unknown): unknown =>
      Array.isArray(value) ? value.map(reverse) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([key, held]) => [key, reverse(held)])) : value;
    const reordered = saved();
    for (const content of blocks(reordered)) content.values._drawnFrom = reverse(content.values._drawnFrom);
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(design));
    const back = fromDesign(reordered, { displayMode: "document" });
    expect(kinds(back.code)).toEqual(["<Menu", "<Video"]);
    expect(back.report).toEqual([]);
  });

  it("reads a Document's Menu back as a Menu in a font the Document has: its stylesheet is in what the block carries when that's hashed", () => {
    const face = { family: "Geist", src: "https://fonts.example/geist.woff2", format: "woff2", weight: "100 900" } as const;
    const items = [{ text: "Pricing", href: "https://a.test/pricing" }];
    const geist = { fontFamily: "Geist, Arial, sans-serif" };
    for (const [name, root] of [
      ["the Menu's own font", <Document fonts={[face]}><Menu items={items} style={geist} /></Document>],
      ["the root's font", <Document fonts={[face]} style={geist}><Menu items={items} /></Document>],
      // After another block in its column, not its first.
      ["a Menu after another block", <Document fonts={[face]}><Text>Before</Text><Menu items={items} style={geist} /><Text>After</Text></Document>],
      // Wherever a block is: in the page header, in a Row's second Column, in the page footer.
      ["a font in the page header, a second Column and the page footer", <Document fonts={[face]}><PageHeader><Menu items={items} style={geist} /></PageHeader><Row><Column><Text>Beside</Text></Column><Column><Menu items={items} style={geist} /></Column></Row><PageFooter><Menu items={items} style={geist} /></PageFooter></Document>],
    ] as const) {
      const { design } = toDesign(root);
      const menus = everyBlock(design).filter((content) => content.values._drawnFrom);
      expect(menus, name).toHaveLength(name.startsWith("a font in") ? 3 : 1);
      // The builder loads a font from its stylesheet's URL, written on every font of the design once its blocks are:
      // on the one the HTML block carries too, as on an Email's menu block.
      for (const menu of menus) expect(menu.values._drawnFrom.values.fontFamily, name).toMatchObject({ label: "Geist", url: expect.stringMatching(/^data:text\/css/) });
      // And on the font the block itself names, which is where the builder finds the fonts to load: no other block
      // is in this one in the first case.
      for (const menu of menus) expect(menu.values.fontFamily, name).toEqual(menu.values._drawnFrom.values.fontFamily);
      if (name === "the Menu's own font") expect(JSON.stringify(design.body.values.fontFamily ?? null), name).not.toContain("Geist");
      const back = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: "document" });
      expect(back.code.match(/<(Html|Menu)\b/g), name).toEqual(menus.map(() => "<Menu"));
      expect(back.code, name).toContain("<Menu items={[{ text: \"Pricing\", href: \"https://a.test/pricing\" }]}");
      expect(back.report, name).toEqual([]);
    }
  });

  it("reads a Document's Menu and Video back as themselves where white space was added at the ends of their markup, which a key in the builder's HTML field adds and nothing is drawn for", () => {
    const template = (
      <Document>
        <Video id="film" src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Brand film" />
        <Menu id="links" items={[{ text: "Terms", href: "https://a.test/terms" }, { text: "Privacy", href: "https://a.test/privacy" }]} />
      </Document>
    );
    const { design } = toDesign(template);
    const untouched = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: "document" });
    expect(untouched.code.match(/<(Html|Menu|Video)\b/g)).toEqual(["<Video", "<Menu"]);
    expect(untouched.report).toEqual([]);
    const changed = (change: (html: string) => string) => {
      const saved = JSON.parse(JSON.stringify(design));
      for (const block of blocks(saved)) block.values.html = change(block.values.html);
      return fromDesign(saved, { displayMode: "document" });
    };
    // Enter at the end of the HTML field adds a line break after the last tag; other keys add a space or a tab, at
    // either end.
    for (const [before, after] of [["", "\n"], ["", "\r\n"], ["", " \t\n\f"], ["\n  ", ""], [" ", "\n\n"]]) {
      const back = changed((html) => before + html + after);
      expect(back.code, JSON.stringify([before, after])).toBe(untouched.code);
      expect(back.report, JSON.stringify([before, after])).toEqual([]);
    }
    // White space that's drawn (a non-breaking space), or anywhere else in the markup, is an edit like any other.
    for (const change of [(html: string) => `${html}\u00a0`, (html: string) => html.replace("><", ">\n<")]) {
      const back = changed(change);
      expect(back.code.match(/<(Html|Menu|Video)\b/g)).toEqual(["<Html", "<Html"]);
      expect(back.report).toEqual([
        "rows[0].columns[0].contents[0]: its markup, drawn for a Video, was edited: read as an Html block",
        "rows[0].columns[0].contents[1]: its markup, drawn for a Menu, was edited: read as an Html block",
      ]);
    }
  });

  it("reads a Document's Menu and Video back as themselves from a store that keeps an empty value as null or leaves it out, as an Email's menu and video blocks are", () => {
    const { design } = toDesign(
      <Document>
        <PageHeader>
          <Menu items={[{ text: "Home", href: "https://a.test" }]} />
        </PageHeader>
        <Menu id="nav" items={[{ text: "Pricing", href: { href: "" } }, { text: "", href: "https://a.test/docs" }]} layout="vertical" />
        <Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="" />
        <Row>
          <Column>
            <Menu items={[{ text: "Terms", href: "https://a.test/terms" }]} separator="|" />
          </Column>
          <Column>
            <Text>Beside</Text>
          </Column>
        </Row>
      </Document>
    );
    const drawn = (saved: unknown) => everyBlock(saved).filter((content) => content.values._drawnFrom);
    // What the first three carry holds empty values: a separator of none, a link not set yet, an item and a title of no words.
    expect(drawn(design).map((content) => JSON.stringify(content.values._drawnFrom.values).includes('""'))).toEqual([true, true, true, false]);
    const kinds = (code: string) => code.match(/<(Html|Menu|Video)\b/g);
    const own = (code: string) => code.split("\n").filter((line) => /<(Menu|Video)\b/.test(line));
    const written = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: "document" });
    expect(kinds(written.code)).toEqual(["<Menu", "<Menu", "<Video", "<Menu"]);
    // A store's own way with an empty value, all through the design: "" kept as null (a framework's default for what a
    // form sends), or left out.
    const emptyAs = (empty: null | undefined) => JSON.parse(JSON.stringify(design), (_key, value) => (value === "" ? empty : value));
    for (const empty of [null, undefined]) {
      const saved = emptyAs(empty);
      expect(JSON.stringify(saved), String(empty)).not.toContain('""');
      const back = fromDesign(saved, { displayMode: "document" });
      expect(kinds(back.code), String(empty)).toEqual(kinds(written.code));
      expect(own(back.code), String(empty)).toEqual(own(written.code));
      expect(back.report.filter((line) => line.includes("_drawnFrom")), String(empty)).toEqual([]);
    }
    // Kept as null, the design reads as it was written, to the word.
    const nulled = fromDesign(emptyAs(null), { displayMode: "document" });
    expect(nulled.code).toBe(written.code);
    expect(nulled.report).toEqual(written.report);
    // A value emptied, or an empty one filled in, is a change like any other: the block's markup then, and said.
    for (const [at, change] of [
      [3, (values: Values) => (values.separator = null)],
      [3, (values: Values) => delete values.separator],
      [0, (values: Values) => (values.separator = "|")],
      [1, (values: Values) => (values.menu.items[1].text = "Docs")],
      [1, (values: Values) => (values.menu.items[0].link.values.href = "https://a.test/pricing")],
      [2, (values: Values) => (values.title = "Launch")],
    ] as const) {
      for (const empty of [null, undefined]) {
        const saved = emptyAs(empty);
        change(drawn(saved)[at].values._drawnFrom.values);
        const back = fromDesign(saved, { displayMode: "document" });
        expect(kinds(back.code), `${at} ${String(change)}`).toEqual(kinds(written.code)!.map((kind, i) => (i === at ? "<Html" : kind)));
        expect(back.report.filter((line) => line.includes("_drawnFrom")), `${at} ${String(change)}`).toEqual([expect.stringMatching(/: its _drawnFrom isn't one toDesign\(\) writes: read as an Html block$/)]);
      }
    }
  });

  it("reads a Document's Menu and Video back as themselves whatever a store does to their values that an Email's menu and video blocks are read through", () => {
    // Values a store has its own way with: a space at an end of a separator, an item and a title, a Windows line break
    // in an item and a title, a Menu with no items, empty words, and the characters a framework's trim takes with
    // white space (a zero-width space, a left-to-right mark, a NUL) at the ends of an item, one of only a space.
    const edges = (
      <Document>
        <PageHeader>
          <Menu items={[{ text: "Home", href: "https://a.test" }]} />
        </PageHeader>
        <Menu id="empty" items={[]} />
        <Menu items={[{ text: "Pricing ", href: "https://a.test/pricing" }, { text: " Docs", href: { href: "" } }, { text: "", href: "https://a.test/blog" }]} separator=" | " />
        <Menu items={[{ text: "Two\r\nlines", href: "https://a.test/two" }, { text: "Plain\nbreak", href: "https://a.test/plain" }]} layout="vertical" />
        <Video src="https://vimeo.com/76979871" title="Launch " />
        <Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title={"Lau\r\nnch"} />
        <Video src="https://vimeo.com/76979871" title="" />
        <Menu items={[{ text: "\u200bZero\u200e", href: "https://a.test/zero" }, { text: "\0Nul\0", href: "https://a.test/nul" }, { text: " ", href: "https://a.test/space" }]} separator=" " />
      </Document>
    );
    // Every value of a design through a store's function, the deepest first.
    const through = (value: unknown, store: (value: unknown) => unknown): unknown =>
      store(Array.isArray(value) ? value.map((held) => through(held, store)) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, held]) => [key, through(held, store)])) : value);
    const keys = (value: unknown, kept: (entry: [string, unknown]) => boolean) => (value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).filter(kept)) : value);
    const words = (change: (text: string) => string) => (value: unknown) => (typeof value === "string" ? change(value) : value);
    const empty = (held: unknown) => held === "" || held === null || (!!held && typeof held === "object" && Object.keys(held).length === 0);
    // A block's own lists, which a design can't do without, aren't a store's to drop: only what a tool's values hold.
    const inValues = (store: (value: unknown) => unknown) => (design: Design) =>
      JSON.parse(JSON.stringify(design), function (this: unknown, key, value) { return key === "_drawnFrom" ? { ...value, values: through(value.values, store) } : value; });
    const everywhere = (store: (value: unknown) => unknown) => (design: Design) => through(JSON.parse(JSON.stringify(design)), store) as Design;
    const stores: Array<[string, (design: Design) => Design, boolean]> = [
      // [what the store does, the design through it, whether it changes words (what's read is then the words as stored)]
      [`"" kept as null`, everywhere((value) => (value === "" ? null : value)), false],
      [`"" left out`, everywhere((value) => keys(value, ([, held]) => held !== "")), false],
      ["null, empty lists and empty objects left out", inValues((value) => keys(value, ([, held]) => !empty(held))), false],
      ["its keys in another order", everywhere((value) => (value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? 1 : -1))) : value)), false],
      ["every string trimmed", everywhere(words((text) => text.trim())), true],
      ["every string trimmed of a zero-width space, a left-to-right mark and a NUL too, as Laravel does", everywhere(words((text) => text.replace(/^[\s\u200b\u200e\0]+|[\s\u200b\u200e\0]+$/g, ""))), true],
      ["a Windows line break as a plain one", everywhere(words((text) => text.replace(/\r\n/g, "\n"))), true],
      ["a plain line break as a Windows one", everywhere(words((text) => text.replace(/\r?\n/g, "\r\n"))), true],
      ["all of them", (design) => inValues((value) => keys(value, ([, held]) => !empty(held)))(everywhere(words((text) => text.trim().replace(/\r\n/g, "\n")))(design)), true],
    ];
    const kinds = (code: string) => code.match(/<(Html|Menu|Video)\b/g);
    const own = (code: string) => code.split("\n").filter((line) => /<(Menu|Video)\b/.test(line));
    const carrying = (design: Design) => everyBlock(design).filter((content) => content.values._drawnFrom).length;
    for (const [name, template, count] of [["edges", edges, 8], ["menuAndVideos", menuAndVideos, 6]] as const) {
      const { design } = toDesign(template);
      expect(carrying(design), name).toBe(count);
      const written = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: "document" });
      expect(kinds(written.code), name).toHaveLength(count);
      expect(written.code, name).not.toContain("<Html");
      for (const [does, store, changesWords] of stores) {
        const saved = store(design);
        expect(carrying(saved), `${name}: ${does}`).toBe(count);
        const back = fromDesign(saved, { displayMode: "document" });
        expect(kinds(back.code), `${name}: ${does}`).toEqual(kinds(written.code));
        expect(back.report.filter((line) => /_drawnFrom|was edited/.test(line)), `${name}: ${does}`).toEqual([]);
        if (!changesWords) expect(own(back.code), `${name}: ${does}`).toEqual(own(written.code));
      }
    }
    // What's read is the words as the design holds them: as written where no store touched them, as stored where one did.
    const untouched = fromDesign(JSON.parse(JSON.stringify(toDesign(edges).design)), { displayMode: "document" }).code;
    for (const held of ['"Pricing "', '" Docs"', 'separator=" | "', 'title="Launch "', String.raw`Two\r\nlines`]) expect(untouched, held).toContain(held);
    const trimmed = fromDesign(stores[4][1](toDesign(edges).design), { displayMode: "document" }).code;
    for (const held of ['"Pricing"', '"Docs"', 'separator="|"', 'title="Launch"']) expect(trimmed, held).toContain(held);
    for (const held of ['"Pricing "', '" Docs"', '" | "']) expect(trimmed, held).not.toContain(held);
    expect(fromDesign(stores[6][1](toDesign(edges).design), { displayMode: "document" }).code).toContain(String.raw`Two\nlines`);
    // The stores change what they're said to: the edges' design holds each kind of value.
    const { design } = toDesign(edges);
    const text = JSON.stringify(design);
    for (const held of ['""', '"items":[]', "Pricing \"", '" | "', "Two\\r\\nlines", "Plain\\nbreak"]) expect(text, held).toContain(held);
    for (const [does, store] of stores) expect(JSON.stringify(store(design)), does).not.toBe(text);
    // A word changed is a change still, through any of them.
    for (const [does, store] of stores) {
      const saved = store(design);
      const menu = everyBlock(saved).filter((content) => content.values._drawnFrom)[2];
      menu.values._drawnFrom.values.menu.items[0].text = "Prices";
      expect(kinds(fromDesign(saved, { displayMode: "document" }).code)![2], does).toBe("<Html");
    }
  });

  it("keeps a Document's Menu a Menu whatever its HTML block holds for itself, and says of it what's said of a menu block's", () => {
    const menu = <Menu items={[{ text: "Pricing", href: "https://a.test/pricing" }]} />;
    const at = "rows[0].columns[0].contents[0]";
    for (const [set, said] of [
      // What a template can't take is left out by its check, the Menu kept.
      [(values: Values) => (values._meta = { htmlID: "2nav", htmlClassNames: "u_content_html" }), [`root.children[0]: its id "2nav" isn't one a template takes: left out`]],
      [(values: Values) => (values.containerPadding = "-5px"), [`root.children[0]: its style padding {"top":-5,"right":-5,"bottom":-5,"left":-5} (top can't be less than 0, not -5) isn't one a Column takes: left out`]],
      // What isn't read is said: a value no reader knows, the settings of a device Elements has none for.
      [(values: Values) => Object.assign(values, { _languages: { fr: { text: "Tarifs" } }, hideTablet: true }), [`${at}: its _languages {"fr":{"text":"Tarifs"}} isn't read: left out`, `${at}: its hideTablet true isn't read: left out`]],
      [(values: Values) => (values._override = { tablet: { hideTablet: true } }), [`${at}: its settings for tablets aren't read: left out`]],
    ] as const) {
      // A Document's HTML block, and an Email's menu block, which says the same.
      for (const [root, displayMode] of [[<Document key="d">{menu}</Document>, "document"], [<Email key="e">{menu}</Email>, "email"]] as const) {
        const design = JSON.parse(JSON.stringify(toDesign(root).design));
        set(blocks(design)[0].values);
        const back = fromDesign(design, { displayMode });
        expect(back.code, displayMode).toContain(`<Menu items={[{ text: "Pricing", href: "https://a.test/pricing" }]} />`);
        expect(back.code, displayMode).not.toContain("<Html");
        expect(back.report, displayMode).toEqual(said);
      }
    }
  });

  it("writes a Document's Menu's and Video's id once, on its HTML block, and reads it back", () => {
    const youtube = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const { design } = toDesign(
      <Document>
        <Menu id="nav" items={[{ text: "Pricing", href: "https://a.test/pricing" }]} />
        <Video id="launch" src={youtube} title="Launch" />
        <Video id="tour" src="https://vimeo.com/76979871" title="Tour" />
        <Layer>
          <Image src={{ src: "https://x.test/a.png", width: 600, height: 200 }} alt="" />
          <Video id="inside" src={youtube} title="Inside" />
        </Layer>
      </Document>
    );
    const [menu, launch, tour, layer] = blocks(design);
    for (const [block, id] of [[menu, "nav"], [launch, "launch"], [tour, "tour"]] as const) {
      // The builder writes a block's id on the element around it: in its markup too, two elements would have it.
      expect(block.values._meta).toEqual({ htmlID: id, htmlClassNames: "u_content_html" });
      expect(block.values.html).not.toContain(` id="`);
    }
    // A Video inside another HTML block has no block of its own: its id is in that markup, once.
    expect(layer.values.html.match(/ id="[^"]*"/g)).toEqual([` id="inside"`]);
    const back = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: "document" });
    for (const element of [`<Menu id="nav" `, `<Video id="launch" `, `<Video id="tour" `]) expect(back.code).toContain(element);
    expect(back.report).toEqual([]);
  });

  it("writes a Document with no room between its margins: its Menu, Video and Layer are HTML blocks all the same", () => {
    const { design } = toDesign(
      <Document margin={400}>
        <Menu items={[{ text: "Pricing", href: "https://a.test/pricing" }]} />
        <Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" />
        <Layer>
          <Column>
            <Text>Over</Text>
          </Column>
        </Layer>
        <Text>Words</Text>
      </Document>
    );
    expect(blocks(design).map((content) => content.type)).toEqual(["html", "html", "html", "paragraph"]);
    // Drawn in the narrowest page, with no width of their own: the builder's own margin leaves them room. The Layer is
    // kept to that page's width; the Menu and the Video fill the builder's column, as they do once they're back.
    blocks(design).slice(0, 3).forEach((content, at) => {
      expect(content.values.html).toMatch(at < 2 ? /^(<style>[^]*?<\/style>)?<div style="width:100%;margin:0 auto;/ : /^(<style>[^]*?<\/style>)?<div style="width:100%;max-width:200px;/);
      expect(content.values.html).not.toMatch(/[;"]width:(0|-\d+(px)?)[;"]/);
    });
    expect(blocks(design)[0].values.html).toContain(">Pricing</a>");
  });

  it("draws an HTML block in a place with no room 0px wide, as Elements draws it there, not in the narrowest page", () => {
    const layer = (
      <Layer>
        <Image src={{ src: "https://x.test/a.png", width: 600, height: 200 }} alt="" />
        <Text>Over</Text>
      </Layer>
    );
    const html = (template: React.ReactElement): string => blocks(toDesign(template).design).find((content) => content.type === "html")!.values.html;
    // A Row's first Column, `wide`, leaves the second what's left of the root's width.
    const beside = (Root: typeof Email | typeof Page, wide: number) =>
      html(
        <Root>
          <Row>
            <Column style={{ width: wide }}>
              <Text>Wide</Text>
            </Column>
            <Column>{layer}</Column>
          </Row>
        </Root>
      );
    // In a Column 0px wide, its image 0px wide.
    const none = /<div( class="\w+")? style="[^"]*;width:0"><div style="display:grid;[^"]*"><img [^>]*? width="0"/;
    expect(beside(Page, 1200)).toMatch(none);
    // An Email's, in a table 0px wide at most, its image there no height.
    expect(beside(Email, 600)).toMatch(/<table [^>]*? style="max-width:0"><tr><td>/);
    expect(beside(Email, 600)).toMatch(/<td background="https:\/\/x\.test\/a\.png" height="0"/);
    // A Document's, its margins leaving exactly none (a Letter page is 816px wide): the same. Wider margins are the test above.
    expect(html(<Document size="Letter" margin={408}>{layer}</Document>)).toMatch(none);
    // With 1px of room, 1px wide.
    expect(beside(Page, 1199)).toMatch(/;width:1px"><div style="display:grid;[^"]*"><img [^>]*? width="1"/);
    expect(beside(Email, 599)).toMatch(/<table [^>]*? style="max-width:1px"><tr><td>/);
  });

  it("writes a Document's HTML blocks without phone rules, a Document being of one size whatever the window: a Menu's separators aren't hidden in a narrow one", () => {
    const menu = <Menu items={[{ text: "A", href: "https://a.test" }, { text: "B", href: "https://b.test" }]} separator="|" />;
    const box = (
      <Row>
        <Column>
          <Text>Beside</Text>
        </Column>
        <Column>
          <Column style={{ backgroundColor: "#eeeeee", padding: 8 }}>{menu}</Column>
        </Column>
      </Row>
    );
    const layer = (
      <Layer>
        <Image src={{ src: "https://x.test/a.png", width: 600, height: 200 }} alt="" />
        <Row>
          <Text>Left</Text>
          <Text>Right</Text>
        </Row>
      </Layer>
    );
    const htmls = (template: React.ReactElement): string[] => everyBlock(toDesign(template).design).filter((content) => content.type === "html").map((content) => content.values.html);
    // A Menu in the page header (463px of content on an A5 page), in the body, in a box, and a Layer with a Row.
    const document = htmls(<Document size="A5"><PageHeader>{menu}</PageHeader>{menu}{box}{layer}</Document>);
    expect(document).toHaveLength(4);
    for (const html of document) expect(html).not.toContain("@media");
    // Its separators are in its markup, and no rule hides them.
    for (const html of document.slice(0, 3)) {
      expect(html).toMatch(/>\|</);
      expect(html).not.toContain("display:none");
    }
    // An Email's and a Page's keep theirs: they have a phone layout.
    for (const html of htmls(<Page>{box}{layer}</Page>)) expect(html).toContain("@media (max-width: 480px){");
    for (const html of htmls(<Email>{box}{layer}</Email>)) expect(html).toContain("@media (max-width: 620px){");
  });

  it("writes what fromDesign() returns of a Document's Menu and Video as the same design again where nothing around them is lost, and draws them in what they inherit", () => {
    const items = [{ text: "Pricing", href: "https://a.test/pricing" }];
    const vimeo = "https://vimeo.com/76979871";
    const youtube = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const theme = defineTheme({
      colors: { background: "#ffffff", foreground: "#0b1020", primary: "#4f46e5", muted: "#5b6478" },
      fonts: { body: "Inter, Arial, sans-serif" },
      fontSizes: { body: 16, small: 13 },
      lineHeights: { body: 1.6 },
      components: { Menu: { separatorColor: "{colors.muted}" } },
    });
    const cases: Array<[string, React.ReactElement, number]> = [
      // And those it has one for.
      ["the root's color, font and weight", <Document style={{ color: "#ff0000", fontFamily: "Georgia, serif", fontWeight: 700 }}><Menu items={items} /><Video src={vimeo} title="Launch" /></Document>, 2],
      // Directly in a Row, where its width, its flex and a share it's limited to are its column's: it comes back in a
      // Column of that width, without them, and is drawn filling it both times.
      ...([{ width: "50%" }, { width: 120 }, { maxWidth: "50%" }, { maxWidth: 100 }, { flex: 2 }, {}] as const).map((style): [string, React.ReactElement, number] => [
        `a Video in a Row with ${JSON.stringify(style)}`,
        <Document><Row><Video src={youtube} style={style} /><Text>Beside</Text></Row></Document>,
        1,
      ]),
      // A stack that places its children at its start, where fromDesign() puts no Column around the Video.
      ...(["start", "stretch", "center", "end"] as const).map((alignItems): [string, React.ReactElement, number] => [`a stack's alignItems ${alignItems}`, <Document style={{ alignItems }}><Video src={youtube} style={{ width: 200 }} /></Document>, 1]),
    ];
    for (const [name, template, count] of cases) {
      const first = toDesign(template).design;
      const read = fromDesign(JSON.parse(JSON.stringify(first)), { displayMode: "document" });
      expect(read.code.match(/<(Html|Menu|Video)\b/g)?.filter((kind) => kind !== "<Html"), name).toHaveLength(count);
      expect(everyBlock(first).filter((content) => content.values._drawnFrom), name).toHaveLength(count);
      expect(read.report, name).toEqual([]);
      // What the builder draws of each block is what Elements draws of the template that comes back: the same markup.
      const second = toDesign(read.element).design;
      expect(everyBlock(second).map((content) => content.values.html), name).toEqual(everyBlock(first).map((content) => content.values.html));
      expect(second, name).toEqual(first);
    }
    // A Row's child comes back without the width its Row took: its Column has it.
    const inRow = toDesign(<Document><Row><Video src={youtube} style={{ width: "50%" }} /><Text>Beside</Text></Row></Document>).design;
    expect(blocks(inRow)[0].values._drawnFrom.values.width).toBeUndefined();
    // Nor is it drawn with a size its Row took: it fills its column, as Elements draws a Row's child in its cell.
    for (const style of [{ width: "50%" }, { maxWidth: "50%" }, { flex: 2 }]) {
      const [video] = blocks(toDesign(<Document><Row><Video src={youtube} style={style} /><Text>Beside</Text></Row></Document>).design);
      expect(video.values.html, JSON.stringify(style)).not.toMatch(/width:50%|flex:2/);
      expect(JSON.stringify(video.values._drawnFrom.values), JSON.stringify(style)).not.toMatch(/50%|"flex"/);
    }
    expect(fromDesign(inRow, { displayMode: "document" }).code).toMatch(/<Column style=\{\{ width: "50%" \}\}>\s*<Video src="[^"]+" \/>/);
    // It's drawn as Elements draws it in the template, in what it inherits there: the root's text styles and its
    // ancestors', and its theme's tokens.
    const drawnIn = (template: React.ReactElement) => blocks(toDesign(template).design).map((content) => String(content.values.html));
    const [inRoot] = drawnIn(<Document style={{ color: "#ff0000", fontFamily: "Georgia, serif", textTransform: "uppercase", lineHeight: 2 }}><Menu items={items} /></Document>);
    expect(inRoot).toMatch(/^<div style="[^"]*color:#f00;font-family:Georgia, serif;[^"]*line-height:2;[^"]*text-transform:uppercase"/);
    const [inSection] = drawnIn(<Document><Section style={{ textTransform: "uppercase", letterSpacing: 2 }}><Menu items={items} /></Section></Document>);
    expect(inSection).toContain("text-transform:uppercase");
    expect(inSection).toContain("letter-spacing:2px");
    const [inColumn] = drawnIn(<Document><Column style={{ textAlign: "center", color: "#333333" }}><Video src={vimeo} title="Launch" /></Column></Document>);
    expect(inColumn).toContain("text-align:center");
    const themed = drawnIn(<Document theme={theme}><Menu items={items} separator="|" /><Video src={vimeo} title="Launch" /></Document>);
    expect(themed).toHaveLength(2);
    // Its theme's stylesheet comes first, then the block in the theme's font and line height.
    for (const html of themed) expect(html).toMatch(/^<style>[^]*?<\/style><div[^>]*style="[^"]*line-height:(1\.6|var\()/);
    expect(themed[0]).toContain("#5b6478");
    // And it's still read back as itself, with nothing in the report.
    for (const template of [<Document theme={theme}><Menu items={items} /><Video src={vimeo} title="Launch" /></Document>, <Document><Section style={{ textTransform: "uppercase" }}><Menu items={items} /><Video src={youtube} /></Section></Document>]) {
      const read = fromDesign(JSON.parse(JSON.stringify(toDesign(template).design)), { displayMode: "document" });
      expect(read.code.match(/<(Html|Menu|Video)\b/g)).toEqual(["<Menu", "<Video"]);
      expect(read.report).toEqual([]);
    }
  });

  it("places a right-to-left Document's Video at its start, the right, as Elements draws it: no Column moves it to an end", () => {
    const youtube = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const html = (template: React.ReactElement) => String(blocks(toDesign(template).design)[0].values.html);
    const rtl = html(<Document dir="rtl"><Video src={youtube} style={{ width: 300 }} /></Document>);
    expect(rtl).toMatch(/^<div dir="rtl"/);
    expect(rtl).not.toMatch(/flex-end|align-items:end|align-self:end/);
    // One its stack places at its end has that Column, in either direction.
    expect(html(<Document dir="rtl" style={{ alignItems: "end" }}><Video src={youtube} style={{ width: 300 }} /></Document>)).toMatch(/flex-end/);
  });

  it("keeps a Document's Menu or Video as narrow as the template keeps it: a Column's width or limit around it, which no builder column holds", () => {
    const youtube = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const items = [{ text: "Pricing", href: "https://a.test/pricing" }];
    // The limit is on a box in the block (its third opening tag), which is as wide as its column.
    const opening = (template: React.ReactElement) => blocks(toDesign(template).design).filter((content) => content.values._drawnFrom).map((content) => /^(?:<style>[^]*?<\/style>)?(?:<div[^>]*>){1,3}/.exec(String(content.values.html))![0]);
    expect(opening(<Document><Column style={{ maxWidth: 300 }}><Video src={youtube} /><Menu items={items} /></Column></Document>)).toEqual([expect.stringContaining("max-width:300px"), expect.stringContaining("max-width:300px")]);
    expect(opening(<Document><Column style={{ width: 240 }}><Video src={youtube} /></Column></Document>)).toEqual([expect.stringContaining("max-width:240px")]);
    expect(opening(<Document><Column style={{ maxWidth: "50%" }}><Column><Video src={youtube} /></Column></Column></Document>)).toEqual([expect.stringContaining("max-width:349px")]);
    // A Row's Column is a builder column, which holds its width: the block fills it, there or where it's moved to.
    const inColumns = opening(<Document><Row><Column style={{ width: "33%" }}><Video src={youtube} /></Column><Column style={{ width: "67%" }}><Menu items={items} /></Column></Row></Document>);
    expect(inColumns).toHaveLength(2);
    // So is the place a Row gives a child of its own, whatever width the Row has.
    const inRow = opening(<Document><Row style={{ width: 400 }}><Video src={youtube} /><Menu items={items} /></Row></Document>);
    expect(inRow).toHaveLength(2);
    for (const main of [...inColumns, ...inRow, ...opening(<Document><Video src={youtube} /><Column style={{ padding: 40 }}><Menu items={items} /></Column></Document>)]) expect(main).not.toContain("max-width");
    // And both come back as themselves.
    const { design } = toDesign(<Document><Column style={{ maxWidth: 300 }}><Video src={youtube} /><Menu items={items} /></Column></Document>);
    expect(fromDesign(design, { displayMode: "document" }).code.match(/<(Html|Menu|Video)\b/g)).toEqual(["<Video", "<Menu"]);
  });

  it("places a Document's Menu or Video the template keeps narrow where its narrow Column sits, not in the middle of the builder's column", () => {
    const youtube = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const video = <Video src={youtube} />;
    const html = (template: React.ReactElement) => String(blocks(toDesign(template).design).find((content) => content.values._drawnFrom)!.values.html).replace(/^<style>[^]*?<\/style>/, "");
    // The block is as wide as its column, and the limit is on a box in it, placed by the stack the narrow Column is in.
    const start = html(<Document><Column style={{ maxWidth: 300 }}>{video}</Column></Document>);
    const box = (place: string, limit: number) => new RegExp(`^<div( dir="rtl")? style="width:100%;(?!max-width)[^"]*"><div style="display:flex;flex-direction:column"><div style="align-self:${place};[^"]*width:100%;max-width:${limit}px"`);
    expect(html(<Document><Column style={{ maxWidth: 300 }}>{video}</Column></Document>)).toMatch(box("flex-start", 300));
    expect(html(<Document style={{ alignItems: "center" }}><Column style={{ maxWidth: 300 }}>{video}</Column></Document>)).toMatch(box("center", 300));
    expect(html(<Document style={{ alignItems: "end" }}><Column style={{ width: 240 }}>{video}</Column></Document>)).toMatch(box("flex-end", 240));
    // Where no alignItems places it, its stack's text alignment does.
    expect(html(<Document style={{ textAlign: "center" }}><Column style={{ maxWidth: 300 }}>{video}</Column></Document>)).toMatch(box("center", 300));
    expect(html(<Document style={{ textAlign: "right" }}><Column style={{ maxWidth: 300 }}>{video}</Column></Document>)).toMatch(box("flex-end", 300));
    expect(html(<Document style={{ textAlign: "right", alignItems: "start" }}><Column style={{ maxWidth: 300 }}>{video}</Column></Document>)).toMatch(box("flex-start", 300));
    expect(html(<Document dir="rtl" style={{ textAlign: "left" }}><Column style={{ maxWidth: 300 }}>{video}</Column></Document>)).toMatch(box("flex-end", 300));
    // The limit may be a stack further out: it's still that one's place.
    expect(html(<Document style={{ alignItems: "center" }}><Column style={{ maxWidth: "50%" }}><Column>{video}</Column></Column></Document>)).toMatch(box("center", 349));
    // A right-to-left Document's start is its right: the block has its direction, and nothing places it by a side.
    const rightToLeft = html(<Document dir="rtl"><Column style={{ maxWidth: 300 }}>{video}</Column></Document>);
    expect(rightToLeft).toMatch(/^<div dir="rtl"/);
    expect(rightToLeft).toMatch(box("flex-start", 300));
    expect(rightToLeft).not.toMatch(/margin-(left|right)|flex-end/);
    // And it comes back as itself.
    const { design } = toDesign(<Document><Column style={{ maxWidth: 300 }}>{video}<Menu items={[{ text: "Pricing", href: "https://a.test/pricing" }]} /></Column></Document>);
    const read = fromDesign(design, { displayMode: "document" });
    expect(read.code.match(/<(Html|Menu|Video)\b/g)).toEqual(["<Video", "<Menu"]);
    expect(read.report).toEqual([]);
  });

  it("reads back a design whose carried text holds a long run of spaces in no more time than its length: a store's design isn't the library's own", () => {
    const { design } = toDesign(<Document><Menu items={[{ text: "AB", href: "https://a.test" }]} /><Video src="https://vimeo.com/76979871" title="Launch" /></Document>);
    const [menu, video] = blocks(design);
    // 60,000 spaces between two letters, at a text's start and at its end: minutes where each space is tried as an end.
    menu.values._drawnFrom.values.menu.items[0].text = `A${" ".repeat(60_000)}B`;
    video.values._drawnFrom.values.title = `${" ".repeat(30_000)}Launch${" ".repeat(30_000)}x${" ".repeat(30_000)}`;
    const started = performance.now();
    const read = fromDesign(design, { displayMode: "document" });
    expect(performance.now() - started).toBeLessThan(2000);
    // Changed values, so both are their markup.
    expect(read.code.match(/<(Html|Menu|Video)\b/g)).toEqual(["<Html", "<Html"]);
  });

  it("writes no HTML block as a page's main content: a design's blocks are parts of one page, which has one at most", () => {
    const layer = <Layer><Image src={{ src: "https://x.test/a.png", width: 600, height: 200 }} alt="" /><Text>Over</Text></Layer>;
    const children = [
      <Menu key="m" items={[{ text: "A", href: "https://a.test" }]} />,
      <Video key="v" src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" />,
      <Row key="r"><Column><Text>A</Text></Column><Column><Column style={{ backgroundColor: "#eeeeee", padding: 8 }}><Text>B</Text></Column></Column></Row>,
      layer,
    ];
    for (const [root, count] of [[<Document key="d">{children}</Document>, 4], [<Document key="t" theme={defineTheme({ colors: { primary: "#0055ff" } })}>{children}</Document>, 4], [<Page key="p">{children}{layer}</Page>, 3], [<Email key="e">{layer}{layer}</Email>, 2]] as const) {
      const written = blocks(toDesign(root).design).filter((content) => content.type === "html").map((content) => String(content.values.html));
      expect(written, String(root.key)).toHaveLength(count);
      for (const html of written) {
        // The exported page would hold a <main> for each (a screen reader names each "main"): a <div> each, closed as one.
        expect(html, String(root.key)).not.toMatch(/<\/?main\b/);
        if (root.type !== Email) expect(html, String(root.key)).toMatch(/^(?:<style>[^]*?<\/style>)?<div[^>]* style="width:100%;[^]*<\/div>$/);
      }
    }
  });

  it("writes a Document's direction on its HTML blocks' markup, so the builder draws a right-to-left one's Menu and Video where Elements does", () => {
    const children = [
      <Menu key="m" items={[{ text: "A", href: "https://a.test" }]} />,
      <Video key="v" src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" style={{ width: 300 }} />,
      <Layer key="l"><Image src={{ src: "https://x.test/a.png", width: 600, height: 200 }} alt="" /><Text>Over</Text></Layer>,
    ];
    const mains = (template: React.ReactElement): string[] => blocks(toDesign(template).design).map((content) => /^(?:<style>[^]*?<\/style>)?(<div[^>]*>)/.exec(String(content.values.html))![1]);
    // "auto" too: each block's direction is then its own text's.
    for (const dir of ["rtl", "ltr", "auto"] as const) {
      const written = mains(<Document dir={dir}>{children}</Document>);
      expect(written).toHaveLength(3);
      for (const main of written) expect(main, dir).toMatch(new RegExp(`^<div dir="${dir}"( class="\\w+")? style="width:100%;`));
    }
    // None where the Document says none: the builder's own direction is the block's.
    for (const main of mains(<Document>{children}</Document>)) expect(main).toMatch(/^<div( class="\w+")? style="width:100%;/);
    // A Page's blocks are as they were.
    const page = toDesign(<Page dir="rtl">{children[2]}</Page>).design;
    expect(String(blocks(page)[0].values.html)).toMatch(/^(?:<style>[^]*?<\/style>)?<div( class="\w+")? style="width:100%;/);
    // So are an Email's and a Page's with "auto": their blocks hold no direction of their own.
    for (const template of [<Email dir="auto">{children[2]}</Email>, <Page dir="auto">{children[2]}</Page>]) {
      const [block] = blocks(toDesign(template).design);
      expect(block.type).toBe("html");
      expect(String(block.values.html)).not.toContain(`dir="auto"`);
    }
    // And it comes back: the Menu and the Video as themselves.
    const { design } = toDesign(<Document dir="rtl">{children}</Document>);
    const back = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: "document" });
    expect(back.code.match(/<(Html|Menu|Video)\b/g)).toEqual(["<Menu", "<Video", "<Html"]);
    expect(back.code).toContain(`<Document dir="rtl"`);
  });

  it("lets clicks through a play icon in a Document's HTML block only: an Email's or a Page's own image is as it was", () => {
    // The icon toDesign() draws on a Document's Video.
    const [video] = blocks(toDesign(<Document><Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" /></Document>).design);
    const icon = /<img src="(data:image\/svg\+xml,[^"]*)" alt="" [^>]*style="pointer-events:none;/.exec(String(video.values.html))![1];
    // The same picture as a template's own image, in a box no tool shows.
    const own = (
      <Row>
        <Column>
          <Text>Beside</Text>
        </Column>
        <Column>
          <Column style={{ backgroundColor: "#eeeeee", padding: 8 }}>
            <Image src={{ src: icon, width: 64, height: 64 }} alt="" />
          </Column>
        </Column>
      </Row>
    );
    for (const Root of [Email, Page]) {
      const html = String(blocks(toDesign(<Root>{own}</Root>).design).find((content) => content.type === "html")!.values.html);
      expect(html).toContain(`<img src="${icon}" alt=""`);
      expect(html).not.toContain("pointer-events");
    }
  });

  it("leaves a Document's own markup that holds the play icon's address as it is, however much of it there is", () => {
    const [video] = blocks(toDesign(<Document><Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" /></Document>).design);
    const icon = /<img src="(data:image\/svg\+xml,[^"]*)" alt="" [^>]*style="pointer-events:none;/.exec(String(video.values.html))![1];
    // The start of the icon's tag, as the page writer writes it, in markup of the template's own (an Html in a Layer).
    // The page writer gives the icon its style: that markup is never read for it.
    const start = `<img src="${icon}" alt="" `;
    const written = (html: string) => String(blocks(toDesign(<Document><Layer><Text>Over</Text><Html html={html} /></Layer></Document>).design)[0].values.html);
    // In an attribute's words, before another element's style: that style is the element's own, and stays its own.
    const paragraph = written(`<p title='${start}' style="color:red"><a href="https://a.test">x</a></p>`);
    expect(paragraph).toContain(`<p title='${start}' style="margin-top:1em;margin-bottom:1em;color:red">`);
    expect(paragraph).not.toContain("pointer-events");
    // The same with a quote of each kind after it, which reads as one more attribute of the icon's.
    const quotes = written(`<p title='${start}data-x="'" style="color:red"><a href="https://a.test">x</a></p>`);
    expect(quotes).toContain(`${start}data-x="'"`);
    expect(quotes).not.toContain("pointer-events");
    // The whole tag, written by hand as the page writer writes the icon's, is as given.
    const whole = `${start}width="64" style="width:64px">`;
    expect(written(whole)).toContain(whole);
    // Thousands of the tag's start in one comment take what any markup takes: searching from each start to the
    // comment's end took seconds.
    const comment = `<!-- ${start.repeat(8000)} -->`;
    const started = performance.now();
    expect(written(`${comment}<p>x</p>`)).toContain(comment);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("names a Video with an empty title \"Video\" in a Document's HTML block, so its link has words a screen reader can say", () => {
    for (const [src, link] of [
      ["https://vimeo.com/76979871", /<a [^>]*href="https:\/\/vimeo\.com\/76979871"[^>]*>Video<\/a>/],
      ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", /<a [^>]*title="Video"[^>]*><img [^>]*alt="Video"/],
    ] as const) {
      for (const title of ["", "  "]) {
        const [video] = blocks(toDesign(<Document><Video src={src} title={title} /></Document>).design);
        expect(video.values.html).toMatch(link);
      }
    }
  });

  it("places a Document's Video of its own width as its parent aligns it, as the builder's video did, a link with its title too", () => {
    for (const src of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://vimeo.com/76979871"]) {
      const placedAt = (alignItems: "start" | "center" | "end") => {
        const [video] = blocks(toDesign(<Document><Column style={{ alignItems }}><Video src={src} style={{ width: 300 }} /></Column></Document>).design);
        // The block fills its column, the Video's place, and the Video's 300px in it, where its parent puts it.
        expect(video.values.html, src).toMatch(/^<div style="width:100%;margin:0 auto;/);
        return /<div style="align-self:([\w-]+);[^"]*width:300px">/.exec(video.values.html)?.[1];
      };
      expect([placedAt("start"), placedAt("center"), placedAt("end")], src).toEqual(["flex-start", "center", "flex-end"]);
    }
  });

  it("draws a Document's Video in a Row as its column, its width and share spent there", () => {
    const youtube = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    for (const row of [
      <Row key="p"><Video src={youtube} style={{ width: "50%" }} /><Text>Beside</Text></Row>,
      <Row key="w"><Video src={youtube} style={{ width: 600 }} /><Video src={youtube} style={{ width: 600 }} /></Row>,
    ]) {
      const videos = blocks(toDesign(<Document>{row}</Document>).design).filter((content) => content.type === "html");
      // Each Video is an HTML block: one beside the text, two side by side.
      expect(videos).toHaveLength(row.key === "p" ? 1 : 2);
      for (const video of videos) {
        // The block fills its column (349px of the 698px Row), and nothing in it sets the Video's width again.
        expect(video.values.html).toMatch(/^<div style="width:100%;margin:0 auto;/);
        expect(video.values.html).not.toMatch(/width:(50%|600px)/);
      }
    }
  });

  it("draws a Document's Menu or Video as wide as its column, the one it's written in or one it's moved to, as it fills its place once it's back", () => {
    const video = <Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" />;
    const menu = <Menu items={[{ text: "A", href: "https://a.test" }, { text: "B", href: "https://b.test" }]} />;
    // What a block's markup opens with: its page's element, and what's first in it.
    const opening = (content: { values: Values }) => /^(?:<style>[^]*?<\/style>)?(<div[^>]*><div[^>]*>)/.exec(String(content.values.html))![1];
    const htmls = (design: any) => blocks(design).filter((content) => content.type === "html");
    // A Row whose first Column is `first` wide: its second has what's left of the page's 698px (half of it, by default).
    const beside = (first: number | undefined, child: React.ReactElement) => (
      <Row>
        <Column style={first === undefined ? undefined : { width: first }}>
          <Text>Beside</Text>
        </Column>
        <Column>{child}</Column>
      </Row>
    );
    // In half the page, in 150px and in 1px of it (narrower than a page can be), and where there's no room: its page's element
    // fills its block, with no width limit, and nothing around it has its place's width.
    for (const first of [undefined, 548, 697, 698]) {
      const { design } = toDesign(<Document>{beside(first, video)}{beside(first, menu)}<Text>Across</Text></Document>);
      expect(htmls(design).map((content) => content.values._drawnFrom.tool), String(first)).toEqual(["video", "menu"]);
      for (const content of htmls(design)) {
        expect(opening(content), String(first)).toMatch(/^<div style="width:100%;margin:0 auto;/);
        expect(opening(content), String(first)).not.toMatch(/max-width|[;"]width:\d+(px)?[;"]/);
      }
      // Moved to the page's width in the editor (each block as it was, in the last row's one column), it comes back as
      // itself with no width of its own, so Elements draws it as wide as that column: as its block is drawn there.
      const moved = JSON.parse(JSON.stringify(design));
      for (const row of moved.body.rows.slice(0, 2)) moved.body.rows[2].columns[0].contents.push(...row.columns[1].contents.splice(0));
      const back = fromDesign(moved, { displayMode: "document" });
      expect(back.report, String(first)).toEqual([]);
      expect(back.code, String(first)).toContain('<Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" />');
      expect(back.code, String(first)).toContain('<Menu items={[{ text: "A", href: "https://a.test" }, { text: "B", href: "https://b.test" }]} />');
    }
    // What comes back as an Html block is the markup it went as, at the width it was drawn for: a Document's box (a
    // Video in it too) and its Layer keep their width limit, and in 150px the Column of their place's width.
    const box = <Column style={{ backgroundColor: "#eeeeee", padding: 8 }}>{video}</Column>;
    const layer = (
      <Layer>
        <Text>Over</Text>
        <Text>Under</Text>
      </Layer>
    );
    const kept = htmls(toDesign(<Document>{beside(undefined, box)}{beside(undefined, layer)}{beside(548, box)}</Document>).design);
    expect(kept.map((content) => content.values._drawnFrom)).toEqual([undefined, undefined, undefined]);
    expect(kept.map((content) => /^<div style="width:100%;(max-width:\d+px);/.exec(opening(content))?.[1])).toEqual(["max-width:349px", "max-width:349px", "max-width:200px"]);
    expect(opening(kept[2])).toMatch(/<div style="[^"]*;width:150px">$/);
    // So does a Page's box, as before.
    expect(opening(htmls(toDesign(<Page>{beside(undefined, box)}</Page>).design)[0])).toMatch(/^<div style="width:100%;max-width:600px;/);
  });

  it("draws a themed Document's Video, in the root's theme and a Section's tokens, at its variant's width", () => {
    const video = <Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" />;
    // A Video takes its size from a theme (it has no colors): here a maximum width, a token a Section can change.
    const theme = defineTheme({ spacing: { video: 320 }, components: { Video: { maxWidth: token("spacing.video") } } });
    for (const [element, maxWidth] of [
      [<Document key="t" theme={theme}>{video}</Document>, 320],
      [<Document key="s" theme={theme}><Section tokens={{ spacing: { video: 240 } }}><Text>A</Text>{video}</Section></Document>, 240],
    ] as const) {
      const block = blocks(toDesign(element).design).find((content) => content.type === "html")!;
      expect(block.values.html).toMatch(new RegExp(`<div style="[^"]*max-width:${maxWidth}px[^"]*"><div style="display:grid;[^"]*"><div [^>]*><a [^>]*href="https:\\/\\/www\\.youtube\\.com\\/watch\\?v=dQw4w9WgXcQ"[^>]*><img [^>]*alt="Launch"`));
      // And it comes back at that width.
      expect(block.values._drawnFrom.values.maxWidth).toBe(`${maxWidth}px`);
    }
    const small = defineTheme({ components: { Video: { variants: { small: { width: 200 } } } } } as never);
    const [sized] = blocks(toDesign(<Document theme={small}><Video variant={"small" as never} src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" /></Document>).design);
    // The variant's 200px holds the thumbnail and its icon (a grid), and the link in it.
    expect(sized.values.html).toMatch(/<div style="[^"]*width:200px"><div style="display:grid;[^"]*"><div [^>]*><a /);
  });

  it("draws the Video a Document's custom element renders as its thumbnail too, as the same Video written there is; a Page's stays its player", () => {
    const youtube = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const theme = defineTheme({ components: { Video: { width: "50%" }, Column: { backgroundColor: "#eeeeee" }, Link: { color: "#ff0000" } } });
    const Inner = component({ type: "acme.Inner", label: "Inner", props: {}, render: () => <Video src={youtube} title="Launch" /> });
    const Outer = component({ type: "acme.Outer", label: "Outer", props: {}, render: () => <Column style={{ padding: 8 }}><Inner /></Column> });
    const Tour = component({ type: "acme.Tour", label: "Tour", props: {}, render: () => <Video src="https://vimeo.com/76979871" title="Tour" /> });
    const htmlOf = (root: React.ReactElement) => blocks(toDesign(root).design).map((content) => String(content.values.html));
    const [nested, alone, tour] = htmlOf(<Document><Outer /><Inner /><Tour /></Document>);
    const thumbnail = /<a [^>]*href="https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ"[^>]*><img [^>]*src="https:\/\/img\.youtube\.com\/vi\/dQw4w9WgXcQ\/0\.jpg"[^>]*alt="Launch"/;
    for (const html of [nested, alone]) {
      // No player, which a PDF draws as an empty box: the thumbnail, linked, with the play icon letting clicks through.
      expect(html).not.toContain("<iframe");
      expect(html).toMatch(thumbnail);
      expect(html).toMatch(/<img src="data:image\/svg\+xml,[^"]*" alt="" [^>]*style="pointer-events:none;/);
    }
    // A Vimeo video's thumbnail can't be found: a link with its title.
    expect(tour).not.toContain("<iframe");
    expect(tour).toMatch(/<a [^>]*href="https:\/\/vimeo\.com\/76979871"[^>]*>Tour<\/a>/);
    // As the same Video written in the template is drawn in the same place, with the template's theme or none.
    const written = <Video src={youtube} title="Launch" />;
    const inBox = (child: React.ReactElement) => <Layer><Text>Under</Text><Column style={{ padding: 8 }}>{child}</Column></Layer>;
    for (const props of [{}, { theme }]) {
      const [rendered] = htmlOf(<Document {...props}>{inBox(<Inner />)}</Document>).filter((html) => html.includes("youtube"));
      const [direct] = htmlOf(<Document {...props}>{inBox(written)}</Document>).filter((html) => html.includes("youtube"));
      expect(rendered).toMatch(thumbnail);
      expect(rendered).toBe(direct);
      // The theme's Video is half its place's width, and so is its thumbnail.
      expect(rendered.includes("width:50%")).toBe("theme" in props);
    }
    // A Page plays it, in a custom element as anywhere.
    expect(htmlOf(<Page><Outer /><Inner /></Page>).join("").match(/<iframe/g)).toHaveLength(2);
  });

  it("draws a Document's Video inside another HTML block as its thumbnail too, not a player; a Page's stays its player", () => {
    const video = <Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Launch" />;
    const inside = [
      ["a box in a column", <Row key="r"><Column><Text>A</Text></Column><Column><Column style={{ backgroundColor: "#eeeeee", padding: 8 }}>{video}</Column></Column></Row>],
      ["a Layer", <Layer key="l"><Image src={{ src: "https://x.test/a.png", width: 600, height: 200 }} alt="" />{video}</Layer>],
    ] as const;
    const thumbnail = /<a [^>]*href="https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ"[^>]*><img [^>]*src="https:\/\/img\.youtube\.com\/vi\/dQw4w9WgXcQ\/0\.jpg"[^>]*alt="Launch"/;
    for (const [where, element] of inside) {
      const html = blocks(toDesign(<Document>{element}</Document>).design).filter((content) => content.type === "html").map((content) => content.values.html).join("");
      expect(html, where).not.toContain("<iframe");
      expect(html, where).toMatch(thumbnail);
      expect(html, where).toMatch(/<\/a><\/div><img src="data:image\/svg\+xml,[^"]*" alt="" [^>]*style="pointer-events:none;/);
      expect(blocks(toDesign(<Page>{element}</Page>).design).find((content) => content.type === "html")?.values.html, where).toContain("<iframe");
    }
  });

  it("writes a Text as the builder's paragraph, its rich text holding its runs: their styles, a link's target, title and label", () => {
    const { design, report } = toDesign(
      <Email>
        <Text>
          Plain <Span style={{ color: "#ff0000", fontSize: 20 }}>red</Span>
          <LineBreak />
          <Link href={{ href: "https://x.test/", target: "_blank" }} title="A title" aria-label="A label" style={{ color: "#00aa00" }}>
            there
          </Link>
        </Text>
      </Email>
    );
    expect(report).toEqual([]);
    const [block] = blocks(design);
    expect(block.type).toBe("paragraph");
    expect(block.values.text).toBeUndefined();
    const [{ children }] = JSON.parse(block.values.textJson).root.children;
    expect(children.map((child: any) => [child.type, child.text ?? child.url, child.style])).toEqual([
      ["extended-text", "Plain ", ""],
      ["extended-text", "red", "color:#ff0000;font-size:20px"],
      ["linebreak", undefined, undefined],
      ["extended-link", "https://x.test/", "color:#00aa00"],
    ]);
    const back = collectTemplate(fromDesign(JSON.parse(JSON.stringify(design))).element).document!.root.children![0] as any;
    expect(back.children[3]).toMatchObject({ type: "Link", props: { href: { href: "https://x.test/", target: "_blank" }, title: "A title", "aria-label": "A label" } });
  });
  it("keeps a link's own color over the Span around it", () => {
    const { design } = toDesign(
      <Email>
        <Text>
          <Span style={{ color: "#ffffff", fontWeight: 700 }}>
            <Link href="https://x.test/" style={{ color: "#000000" }}>
              Reset
            </Link>
          </Span>
        </Text>
      </Email>
    );
    const [{ children: [link] }] = JSON.parse(blocks(design)[0].values.textJson).root.children;
    expect(link.style).toBe("color:#000000");
    expect(link.children[0].style).toBe("color:#000000;font-weight:700");
    const back = collectTemplate(fromDesign(JSON.parse(JSON.stringify(design))).element).document!.root.children![0];
    expect(JSON.stringify(back)).not.toContain("#ffffff");
  });
  it("writes lines above and below a Row as Dividers in rows of their own, in from the space around it, level whatever its alignItems", () => {
    const row = (style: Record<string, unknown>) => (
      <Row style={{ border: { top: "1px solid #000000", bottom: "2px dashed #ff0000" }, padding: [14, 0], ...style }}>
        <Column><Text>a</Text></Column>
        <Column><Text>b</Text></Column>
      </Row>
    );
    const { design, report } = toDesign(<Email><Section style={{ backgroundColor: "#eeeeee", padding: [10, 48, 20] }}>{row({ alignItems: "end" })}</Section></Email>);
    expect(report).toEqual([]);
    const [above, middle, below] = design.body.rows;
    expect(design.body.rows).toHaveLength(3);
    expect(above.columns[0].contents[0]).toMatchObject({ type: "divider", values: { containerPadding: "10px 48px 0px", width: "100%", border: { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: "#000000" } } });
    expect(below.columns[0].contents[0]).toMatchObject({ type: "divider", values: { containerPadding: "0px 48px 20px", border: { borderTopWidth: "2px", borderTopStyle: "dashed", borderTopColor: "#ff0000" } } });
    expect(middle.values.padding).toBe("14px 0px 14px 0px");
    for (const column of middle.columns) expect(column.values.border).toEqual({});
    // Each row of it is in the Section's band.
    expect([above, middle, below].map((part) => part.values.backgroundColor)).toEqual(["#eeeeee", "#eeeeee", "#eeeeee"]);
    // Back and written again, it's the same rows, not more.
    expect(toDesign(fromDesign(JSON.parse(JSON.stringify(design))).element).design.body.rows).toHaveLength(3);
  });
  it("says where the builder can't draw a Row's border as it's written: sides of it on its columns, which fill the row and move with alignItems", () => {
    const row = (style: Record<string, unknown>) => (
      <Row style={{ border: { left: "1px solid #000000" }, ...style }}>
        <Column><Text>a</Text></Column>
        <Column><Text>b</Text></Column>
      </Row>
    );
    expect(toDesign(<Email>{row({})}</Email>).report).toEqual([]);
    expect(toDesign(<Email><Section style={{ padding: [0, 48] }}>{row({})}</Section></Email>).report).toEqual(["root.children[0].children[0]: the builder draws a Row's border on its columns, which fill the row: the 48px around the Row goes inside the line, so the line is as wide as the row"]);
    expect(toDesign(<Email>{row({ alignItems: "end" })}</Email>).report).toEqual(["root.children[0]: the builder draws a Row's border on its columns, which alignItems moves: each part of the line is at its column's height"]);
    expect(toDesign(<Email>{row({ alignItems: "stretch" })}</Email>).report).toEqual([]);
  });

  it("takes an Email, a Page or a Document, which the builder edits", () => {
    expect(() =>
      toDesign(
        <Canvas width={600} height={315}>
          <Text>Hi</Text>
        </Canvas>
      )
    ).toThrow("the builder edits an Email, a Page or a Document, not a Canvas");
    expect(() => toDesign(<Email><Row>{"text in a row" as never}</Row></Email>)).toThrow("This template can't go to the builder");
  });

  it("writes a Section of several Rows as rows in its band, its border the part around each", () => {
    const { design } = toDesign(
      <Email>
        <Section style={{ backgroundColor: "#eeeeee", border: "2px solid #000000", padding: 10 }} hidden={{ mobile: true }}>
          <Text>One</Text>
          <Row>
            <Column>
              <Text>Two</Text>
            </Column>
          </Row>
          <PageFooterless />
        </Section>
      </Email>
    );
    const rows = design.body.rows.map((row) => row.values);
    expect(rows.map((row) => row.backgroundColor)).toEqual(["#eeeeee", "#eeeeee", "#eeeeee"]);
    expect(rows.map((row) => Object.keys(row.sectionBorder ?? {}).filter((key) => key.endsWith("Width")).map((key) => key.slice(6, -5)).sort())).toEqual([["Left", "Right", "Top"], ["Left", "Right"], ["Bottom", "Left", "Right"]]);
    expect(rows.map((row) => row._override?.mobile?.hideMobile)).toEqual([true, true, true]);
  });
});

/** Another run of blocks after a Row. */
function PageFooterless() {
  return <Text>Three</Text>;
}

describe("a Table", () => {
  const tables = (design: any) => blocks(design).filter((content) => content.type === "table");
  /** A cell's words, as the builder's editor writes its rich text out. */
  const words = (cell: Values) => textJsonHtml(cell.textJson).html.replace(/<[^>]+>/g, "");
  /** What's said of the table: a Document's page has a line of its own, which "toDesign" holds. */
  const tableLines = (report: string[]) => report.filter((line) => !line.startsWith("root: the page ("));
  const table = (
    <Table>
      <TableRow>
        <TableCell>Words</TableCell>
      </TableRow>
    </Table>
  );

  it("is the builder's table in an Email, a Page and a Document", () => {
    for (const root of [<Email key="e">{table}</Email>, <Page key="p">{table}</Page>, <Document key="d">{table}</Document>]) {
      const { design, report } = toDesign(root);
      const [only] = tables(design);
      expect(blocks(design).map((content) => content.type)).toEqual(["table"]);
      expect(only.values.table.rows[0].cells.map(words)).toEqual(["Words"]);
      expect(tableLines(report)).toEqual([]);
    }
  });

  it("is the builder's table in an Email or a Page where it draws it as it is: lines all round collapsed, a full width, a column's share, cells' own styles", () => {
    const line = "1px solid #d1d5db";
    const exact = (
      <Table style={{ width: "100%", borderCollapse: "collapse", backgroundColor: "#ffffff", cellPadding: 6 }}>
        <TableRow header>
          <TableCell style={{ border: line, width: "60%" }}>Item</TableCell>
          <TableCell style={{ border: line, textAlign: "right" }}>Amount</TableCell>
        </TableRow>
        <TableRow>
          <TableCell style={{ border: line, color: "#6b7280" }}>Hosting</TableCell>
          <TableCell style={{ border: line, textAlign: "right", backgroundColor: "#fef3c7", padding: 8 }}>$49.00</TableCell>
        </TableRow>
        <TableRow footer>
          <TableCell style={{ border: line }}>Total</TableCell>
          <TableCell style={{ border: line, textAlign: "right" }}>$49.00</TableCell>
        </TableRow>
      </Table>
    );
    for (const root of [<Email key="e">{exact}</Email>, <Page key="p">{exact}</Page>]) {
      const { design, report } = toDesign(root);
      const [only] = tables(design);
      expect(report).toEqual([]);
      expect(blocks(design).map((content) => content.type)).toEqual(["table"]);
      expect(only.values.table.rows[0].cells).toMatchObject([{ color: "#6b7280", width: 60 }, { textAlign: "right", backgroundColor: "#fef3c7", padding: "8px", width: 40 }]);
    }
  });

  it("is the builder's table where every column has a width, which Elements draws as shares of the table", () => {
    const sized = (
      <Table>
        <TableRow>
          <TableCell style={{ width: 100 }}>A</TableCell>
          <TableCell style={{ width: 300 }}>B</TableCell>
        </TableRow>
      </Table>
    );
    for (const root of [<Email key="e" width={600}>{sized}</Email>, <Page key="p" width={600}>{sized}</Page>]) {
      const { design, report } = toDesign(root);
      expect(report).toEqual([]);
      expect(tables(design)[0].values.table.rows[0].cells.map((cell: Values) => cell.width)).toEqual([25, 75]);
    }
  });

  it("writes columns' percentages as their shares, as they're given, not as the whole pixels Elements lays them out in", () => {
    const shares = (template: React.ReactElement) => tables(toDesign(template).design)[0].values.table.rows[0].cells.map((cell: Values) => cell.width);
    const given = (...widths: Array<string | undefined>) => (
      <Table>
        <TableRow>
          {widths.map((width, i) => (
            <TableCell key={i} style={width ? { width } : {}}>
              {i}
            </TableCell>
          ))}
        </TableRow>
      </Table>
    );
    for (const [Root, mode] of [[Email, "email"], [Page, "web"], [Document, "document"]] as const) {
      for (const [widths, expected] of [[["60%", "20%", "20%"], [60, 20, 20]], [["30%", undefined, undefined], [30, 35, 35]], [["49.8%", undefined], [49.8, 50.2]], [["30%", "30%"], [50, 50]]] as const) {
        const template = <Root>{given(...widths)}</Root>;
        expect(shares(template)).toEqual(expected);
        // And again after a trip: a share comes back as its percentage, which is written as it is.
        expect(shares(fromDesign(toDesign(template).design, { displayMode: mode }).element)).toEqual(expected);
      }
    }
  });

  it("writes a column with no width beside wider ones as the least share the builder keeps, which takes a share of 0 for its default", () => {
    const narrow = (
      <Table>
        <TableRow>
          <TableCell style={{ width: "0%" }}>A</TableCell>
          <TableCell style={{ width: "100%" }}>B</TableCell>
        </TableRow>
      </Table>
    );
    for (const root of [<Email key="e">{narrow}</Email>, <Page key="p">{narrow}</Page>, <Document key="d">{narrow}</Document>]) {
      const { design, report } = toDesign(root);
      expect(tableLines(report)).toEqual([]);
      expect(tables(design)[0].values.table.rows[0].cells.map((cell: Values) => cell.width)).toEqual([0.01, 100]);
    }
  });

  it("writes a row's height of 0, which the builder takes for its default, as the least its words need", () => {
    const zero = (
      <Table>
        <TableRow>
          <TableCell>A</TableCell>
        </TableRow>
        <TableRow style={{ height: 0 }}>
          <TableCell>B</TableCell>
        </TableRow>
      </Table>
    );
    for (const root of [<Email key="e">{zero}</Email>, <Page key="p">{zero}</Page>, <Document key="d">{zero}</Document>]) {
      const { design, report } = toDesign(root);
      const [first, second] = tables(design)[0].values.table.rows;
      expect(tableLines(report)).toEqual([]);
      expect(second.height).toBeGreaterThan(0);
      expect(second.height).toBe(first.height);
    }
  });

  it("says a Document's empty cell is a line tall in the builder's table where that's taller than its row; one as tall as a line of its own isn't", () => {
    const blank = (
      <Table>
        <TableRow>
          <TableCell>A</TableCell>
        </TableRow>
        <TableRow>
          <TableCell />
        </TableRow>
        <TableRow style={{ height: 40 }}>
          <TableCell />
        </TableRow>
      </Table>
    );
    const { design, report } = toDesign(<Document>{blank}</Document>);
    expect(tables(design)).toHaveLength(1);
    // The empty row's height is the Table's (none, 1px: the builder takes 0 for its default), its own the other's.
    expect(tables(design)[0].values.table.rows.map((row: Values) => row.height)).toEqual([24, 1, 40]);
    // Read back, the row's own height comes back and the 1px given to the empty row doesn't.
    const { code } = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: "document" });
    expect(code).toContain("height: 40");
    expect(code).not.toMatch(/height: 1\b/);
    expect(tableLines(report)).toEqual(["root.children[0].children[1]: an empty cell is a line tall in the builder's table and as tall as its padding in the Table, so the row is taller in the builder's"]);
    // In an Email, the row as tall as a line of its own is drawn as it is: the one with no height is the HTML block's reason.
    expect(toDesign(<Email>{blank}</Email>).report).toEqual(["root.children[0]: the builder's table doesn't draw it as it is (an empty cell, a line tall in the builder's): it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)"]);
    // An empty cell of a larger size beside words is taller than they are in the builder.
    const beside = (
      <Table>
        <TableRow>
          <TableCell style={{ fontSize: 80, padding: 10 }} />
          <TableCell>A</TableCell>
        </TableRow>
      </Table>
    );
    expect(tableLines(toDesign(<Document>{beside}</Document>).report)).toEqual(["root.children[0].children[0]: an empty cell is a line tall in the builder's table and as tall as its padding in the Table, so the row is taller in the builder's"]);
    const tall = (
      <Table>
        <TableRow>
          <TableCell>A</TableCell>
        </TableRow>
        <TableRow style={{ height: 40 }}>
          <TableCell />
        </TableRow>
      </Table>
    );
    expect(toDesign(<Email>{tall}</Email>).report).toEqual([]);
    // A non-breaking space is a word: it doesn't collapse, so its cell is a line tall in the Table too, as in the
    // builder's (a space alone collapses to none).
    const nbsp = (
      <Table>
        <TableRow>
          <TableCell>{" "}</TableCell>
        </TableRow>
      </Table>
    );
    const spaced = toDesign(<Document>{nbsp}</Document>);
    expect(tableLines(spaced.report)).toEqual([]);
    expect(tables(spaced.design)[0].values.table.rows.map((row: Values) => row.height)).toEqual([24]);
    expect(toDesign(<Email>{nbsp}</Email>).report).toEqual([]);
    // Read back, a row a line tall is no taller than its words: it has no height of its own.
    expect(fromDesign(JSON.parse(JSON.stringify(spaced.design)), { displayMode: "document" }).code).not.toContain("height:");
  });

  it("is the builder's table in an Email or a Page with a line between rows only, which is its rowBorder and no border around its cells", () => {
    for (const Root of [Email, Page]) {
      const { design, report } = toDesign(
        <Root>
          <Table style={{ rowBorder: "1px solid #e5e7eb" }}>
            <TableRow>
              <TableCell>A</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>B</TableCell>
            </TableRow>
          </Table>
        </Root>
      );
      expect(report).toEqual([]);
      const [lined] = tables(design);
      expect(lined.values.rowBorder).toEqual({ borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: "#e5e7eb" });
      expect(Object.entries(lined.values.border).filter(([key]) => key.endsWith("Width"))).toEqual([["borderTopWidth", "0px"], ["borderLeftWidth", "0px"], ["borderRightWidth", "0px"], ["borderBottomWidth", "0px"]]);
      // The line is the table's, not each cell's: no cell has a border of its own, and the lines are drawn the same shared or not.
      expect(lined.values.table.rows.flatMap((row: Values) => row.cells).some((cell: Values) => "border" in cell)).toBe(false);
      expect(lined.values).not.toHaveProperty("borderCollapse");
    }
  });

  it("is the builder's table with lines on some sides of some cells: each cell's own border, and not the line between rows it sits on", () => {
    const line = "2px solid #111827";
    const between = "1px solid #e5e7eb";
    for (const Root of [Email, Page]) {
      const { design, report } = toDesign(
        <Root>
          <Table style={{ rowBorder: between, borderCollapse: "collapse" }}>
            <TableRow>
              <TableCell style={{ border: { top: line } }}>A</TableCell>
              <TableCell style={{ border: { bottom: "none" } }}>B</TableCell>
              <TableCell>C</TableCell>
            </TableRow>
            <TableRow>
              <TableCell style={{ border: { left: line, bottom: line } }}>D</TableCell>
              <TableCell>E</TableCell>
              <TableCell>F</TableCell>
            </TableRow>
          </Table>
        </Root>
      );
      expect(report).toEqual([]);
      const [lined] = tables(design);
      const side = (name: string, width = "2px", color = "#111827") => ({ [`border${name}Width`]: width, [`border${name}Style`]: "solid", [`border${name}Color`]: color });
      expect(lined.values.table.rows.map((row: Values) => row.cells.map((cell: Values) => cell.border))).toEqual([
        // A's bottom is the line between rows, the table's: not its own. B has none, which it says, or the builder would
        // draw that line under it.
        [side("Top"), side("Bottom", "0px", "#000000"), undefined],
        [{ ...side("Left"), ...side("Bottom") }, undefined, undefined],
      ]);
      expect(lined.values.rowBorder).toEqual({ borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: "#e5e7eb" });
      expect(lined.values.borderCollapse).toBe("collapse");
    }
  });

  it("gives every cell its own border where they all have the same lines and the line between rows is another: the builder draws that line over its border, a Table under its cells'", () => {
    const { design, report } = toDesign(
      <Email>
        <Table style={{ rowBorder: "3px solid #ff0000", borderCollapse: "collapse" }}>
          <TableRow>
            <TableCell style={{ border: "1px solid #000000" }}>A</TableCell>
          </TableRow>
          <TableRow>
            <TableCell style={{ border: "1px solid #000000" }}>B</TableCell>
          </TableRow>
        </Table>
      </Email>
    );
    expect(report).toEqual([]);
    const [lined] = tables(design);
    expect(lined.values.border.borderBottomWidth).toBe("0px");
    expect(lined.values.table.rows.map((row: Values) => row.cells[0].border.borderBottomWidth)).toEqual(["1px", "1px"]);
  });

  it("is the builder's table where cells side by side draw a line each: its cell borders are separate", () => {
    for (const Root of [Email, Page]) {
      const { design, report } = toDesign(
        <Root>
          <Table>
            <TableRow>
              <TableCell style={{ border: "1px solid #9ca3af" }}>A</TableCell>
              <TableCell style={{ border: "1px solid #9ca3af" }}>B</TableCell>
            </TableRow>
          </Table>
        </Root>
      );
      expect(report).toEqual([]);
      const [grid] = tables(design);
      expect(grid.values.border).toMatchObject({ borderTopWidth: "1px", borderLeftWidth: "1px", borderRightWidth: "1px", borderBottomWidth: "1px" });
      expect(grid.values.borderCollapse).toBe("separate");
    }
  });

  it("is the builder's table with a cell across columns: one cell with its colSpan, as wide as its columns, and each column's share kept", () => {
    for (const Root of [Email, Page]) {
      const { design, report } = toDesign(
        <Root>
          <Table>
            <TableRow>
              <TableCell style={{ width: "50%" }}>Item</TableCell>
              <TableCell style={{ width: "20%" }}>Qty</TableCell>
              <TableCell style={{ width: "30%" }}>Price</TableCell>
            </TableRow>
            <TableRow>
              <TableCell colSpan={2}>Total</TableCell>
              <TableCell>$20</TableCell>
            </TableRow>
          </Table>
        </Root>
      );
      expect(report).toEqual([]);
      const [wide] = tables(design);
      expect(wide.values.columns).toBe(3);
      expect(wide.values.table.columnWidths).toEqual([50, 20, 30]);
      expect(wide.values.table.rows.map((row: Values) => row.cells.map((cell: Values) => [words(cell), cell.colSpan, cell.width]))).toEqual([
        [["Item", undefined, 50], ["Qty", undefined, 20], ["Price", undefined, 30]],
        [["Total", 2, 70], ["$20", undefined, 30]],
      ]);
    }
    // The builder's table has no cell across more than 1000 columns.
    const endless = (
      <Table>
        <TableRow>
          <TableCell colSpan={1001}>Wide</TableCell>
        </TableRow>
      </Table>
    );
    expect(toDesign(<Page>{endless}</Page>).report).toEqual([
      "root.children[0]: the builder's table doesn't draw it as it is (a cell across more than 1000 columns): it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)",
    ]);
    expect(tableLines(toDesign(<Document>{endless}</Document>).report)).toEqual(["root.children[0].children[0].children[0]: a cell across more than 1000 columns is across 1000 in the builder's table, which has no more"]);
    // Without one, the builder's table keeps no widths but its cells'.
    expect(tables(toDesign(<Email>{table}</Email>).design)[0].values.table).not.toHaveProperty("columnWidths");
  });

  it("is the builder's table with a border around it and a width, which the builder draws: its tableBorder, width and maxWidth", () => {
    for (const Root of [Email, Page]) {
      const { design, report } = toDesign(
        <Root>
          <Table style={{ border: "2px solid #111827", width: 300, maxWidth: "80%" }}>
            <TableRow>
              <TableCell style={{ border: "1px solid #9ca3af" }}>A</TableCell>
            </TableRow>
          </Table>
        </Root>
      );
      expect(report).toEqual([]);
      const [framed] = tables(design);
      expect(framed.values.tableBorder).toMatchObject({ borderTopWidth: "2px", borderTopColor: "#111827", borderLeftWidth: "2px", borderRightWidth: "2px", borderBottomWidth: "2px" });
      expect(framed.values.width).toBe("300px");
      expect(framed.values.maxWidth).toBe("80%");
    }
  });

  it("is the builder's table where its width or max width fills its place, wherever its place puts it", () => {
    const lined = (style: Record<string, unknown>) => (
      <Table style={style}>
        <TableRow>
          <TableCell>A</TableCell>
        </TableRow>
      </Table>
    );
    for (const style of [{ maxWidth: 600 }, { width: 600 }, { width: "100%", maxWidth: 800 }]) {
      const { design, report } = toDesign(
        <Email width={600}>
          <Section style={{ alignItems: "center" }}>{lined(style)}</Section>
        </Email>,
      );
      expect(report, JSON.stringify(style)).toEqual([]);
      expect(blocks(design)[0].type, JSON.stringify(style)).toBe("table");
    }
    // One that fills its column only while the columns are side by side: on a phone they stack, and it doesn't.
    const stacked = toDesign(
      <Email width={600}>
        <Row>
          <Column style={{ alignItems: "center" }}>{lined({ maxWidth: 300 })}</Column>
          <Column>
            <Text>Beside</Text>
          </Column>
        </Row>
      </Email>,
    );
    expect(stacked.report).toHaveLength(1);
    expect(stacked.report[0]).toContain("a width, away from the left of its place");
    // One narrower than its place is still at its left in the builder's.
    expect(
      toDesign(
        <Email width={600}>
          <Section style={{ alignItems: "center" }}>{lined({ maxWidth: 300 })}</Section>
        </Email>,
      ).report,
    ).toEqual(["root.children[0].children[0]: the builder's table doesn't draw it as it is (a width, away from the left of its place): it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)"]);
  });

  it("counts a border of none around a Table as no border, which draws no line", () => {
    const table = (
      <Table style={{ border: "none", borderCollapse: "collapse" }}>
        <TableRow>
          <TableCell style={{ border: "1px solid #000000" }}>A</TableCell>
        </TableRow>
      </Table>
    );
    const page = toDesign(<Page>{table}</Page>);
    expect(page.report).toEqual([]);
    expect(blocks(page.design)[0].type).toBe("table");
    expect(tableLines(toDesign(<Document>{table}</Document>).report)).toEqual([]);
    // And back, with nothing to say about a border that isn't there.
    for (const [Root, displayMode] of [[Email, "email"], [Page, "web"], [Document, "document"]] as const) {
      const { design } = toDesign(<Root>{table}</Root>);
      expect(fromDesign(JSON.parse(JSON.stringify(design)), { displayMode }).report, displayMode).toEqual([]);
    }
  });

  it("leaves out a Table's own width in a Row, which is its column's share there as Elements draws it", () => {
    for (const Root of [Email, Page]) {
      const template = (
        <Root width={600}>
          <Row>
            <Table style={{ width: "50%" }}>
              <TableRow>
                <TableCell>A</TableCell>
              </TableRow>
            </Table>
            <Text>Beside</Text>
          </Row>
        </Root>
      );
      const { design, report } = toDesign(template);
      expect(report, Root.name).toEqual([]);
      const [table] = tables(design);
      // The column is half the row, and the table fills it.
      expect(design.body.rows[0].cells, Root.name).toEqual([300, 300]);
      expect(table.values.width, Root.name).toBe("100%");
      expect(table.values.maxWidth, Root.name).toBe("100%");
    }
  });

  it("gives a Table in a Row with a max width in % its column, which phones draw as Elements does, but in a Document", () => {
    const inRow = (Root: typeof Email | typeof Page | typeof Document, row: Record<string, unknown> = {}, stackOnMobile = true) => (
      <Root>
        <Row style={row} stackOnMobile={stackOnMobile}>
          <Table style={{ width: "50%", maxWidth: "50%" }}>
            <TableRow>
              <TableCell>A</TableCell>
            </TableRow>
          </Table>
          <Text>Beside</Text>
        </Row>
      </Root>
    );
    for (const Root of [Email, Page]) {
      const { design, report } = toDesign(inRow(Root));
      // The column is half the row, and the table fills it.
      const [table] = tables(design);
      expect(table.values.width, Root.name).toBe("100%");
      expect(table.values.maxWidth, Root.name).toBe("100%");
      // On phones, where the columns stack, Elements' table fills the screen as the builder's fills its column.
      expect(report, Root.name).toEqual([]);
      expect(toDesign(inRow(Root, {}, false)).report, Root.name).toEqual([]);
    }
    // A Document's row doesn't narrow: half of it, in px, of the row's own width.
    for (const [row, half] of [[{}, "349px"], [{ width: 1000 }, "500px"]] as const) {
      const { design, report } = toDesign(inRow(Document, row));
      expect(tableLines(report), JSON.stringify(row)).toEqual([]);
      expect(tables(design)[0].values.maxWidth, JSON.stringify(row)).toBe(half);
    }
  });

  describe("in a Row whose children leave room beside it, which the builder's columns share", () => {
    const PHONES = "a Table in a Row with room beside it keeps its width in the builder's table on phones, where the columns stack and Elements' fills the screen";
    const cells = (
      <TableRow>
        <TableCell>A</TableCell>
      </TableRow>
    );

    it("keeps the Table as wide as Elements draws it: px in an Email, its share of the column in a Page or a Document", () => {
      // Alone in its Row, the builder's column is the whole row, where Elements' is the Table's 300px.
      for (const [root, Root, width, written] of [
        ["Email", Email, "50%", "300px"],
        ["Email", Email, 300, "300px"],
        ["Page", Page, "50%", "50%"],
        ["Document", Document, "50%", "50%"],
      ] as const) {
        const { design, report } = toDesign(
          <Root {...(Root === Document ? {} : { width: 600 })}>
            <Row>
              <Table style={{ width }}>{cells}</Table>
            </Row>
          </Root>
        );
        const name = `${root} ${width}`;
        expect(design.body.rows[0].cells, name).toEqual([Root === Document ? 349 : 300]);
        expect(tables(design)[0].values.width, name).toBe(written);
        expect(tableLines(report), name).toEqual(Root === Document ? [] : [`root.children[0].children[0]: ${PHONES}`]);
      }
    });

    it("gives the Table its share of the column the builder widens, with the Row's padding and gap, and in a Section", () => {
      // 25% beside 25%: the builder's two columns are 300px, the table Elements' 150px.
      const beside = toDesign(
        <Email width={600}>
          <Row>
            <Table style={{ width: "25%" }}>{cells}</Table>
            <Text style={{ width: "25%" }}>Beside</Text>
          </Row>
        </Email>
      );
      expect(beside.design.body.rows[0].cells).toEqual([150, 150]);
      expect(tables(beside.design)[0].values.width).toBe("150px");
      // In a 20px Section padding, a Row of 10px padding and gap: half of the Row's 540px inside its padding.
      const padded = toDesign(
        <Page width={600}>
          <Section style={{ padding: 20 }}>
            <Row style={{ padding: 10, gap: 10 }}>
              <Table style={{ width: "50%" }}>{cells}</Table>
            </Row>
          </Section>
        </Page>
      );
      expect(tables(padded.design)[0].values.width).toBe("50%");
    });

    it("keeps each of a Page's sizes in its own unit, so a px cap still caps a % width as the window narrows", () => {
      const inRow = (style: Record<string, unknown>) =>
        tables(
          toDesign(
            <Page width={600}>
              <Row stackOnMobile={false}>
                <Table style={style}>{cells}</Table>
              </Row>
            </Page>
          ).design
        )[0].values;
      expect(inRow({ width: "50%", maxWidth: 200 })).toMatchObject({ width: "50%", maxWidth: "200px" });
      expect(inRow({ width: 300, maxWidth: "100%" })).toMatchObject({ width: "300px", maxWidth: "100%" });
      // A px width alone is never wider than its column, as in Elements' Row: not an HTML block for a narrow window.
      expect(inRow({ width: 300 })).toMatchObject({ width: "300px", maxWidth: "100%" });
    });

    it("never makes a % past its column, which a px cap keeps narrower: the builder's table, not one wider than its place", () => {
      // Beside 25%, the builder's column is 343px for Elements' 600px Row: 100% of the Row would be 175% of it.
      const { design, report } = toDesign(
        <Page width={600}>
          <Row stackOnMobile={false}>
            <Table style={{ width: "100%", maxWidth: 200 }}>{cells}</Table>
            <Text style={{ width: "25%" }}>Beside</Text>
          </Row>
        </Page>
      );
      expect(report).toEqual([]);
      expect(tables(design)[0].values).toMatchObject({ width: "100%", maxWidth: "200px" });
    });

    it("counts the least share the builder gives a column hidden on desktop in the room beside the Table", () => {
      // Five columns hidden on desktop have 1 each of the builder's 65: the table's column is 553.8px, where its 60px is
      // 10.83%, not the 10% of the Row's 600px.
      const { design } = toDesign(
        <Page width={600}>
          <Row stackOnMobile={false}>
            <Table style={{ width: "10%" }}>{cells}</Table>
            {[1, 2, 3, 4, 5].map((i) => (
              <Text key={i} hidden={{ desktop: true }}>
                Hidden
              </Text>
            ))}
          </Row>
        </Page>
      );
      expect(design.body.rows[0].cells).toEqual([60, 1, 1, 1, 1, 1]);
      expect(tables(design)[0].values.width).toBe("10.83%");
    });

    it("leaves the Row's lines at its sides out of the room, as they're its first and last columns' in the builder", () => {
      // A 100px line each side: the Row is 400px inside them, the table 100px of it, its column 200px with the line.
      const { design, report } = toDesign(
        <Page width={600}>
          <Row stackOnMobile={false} style={{ border: "100px solid #000" }}>
            <Table style={{ width: "25%" }}>{cells}</Table>
            <Text style={{ width: "50%" }}>Beside</Text>
          </Row>
        </Page>
      );
      expect(design.body.rows[0].cells).toEqual([100, 200]);
      expect(tables(design)[0].values.width).toBe("100%");
      expect(report.filter((line) => line.includes("phones"))).toEqual([]);
    });

    it("says nothing of a Page's phones where a px width fills them, as Elements' table does", () => {
      const inRow = (width: number) =>
        toDesign(
          <Page width={600}>
            <Row>
              <Table style={{ width }}>{cells}</Table>
            </Row>
          </Page>
        ).report;
      // 480px, a Page's phone width: at most as wide as any phone, as Elements' fills them.
      expect(inRow(480)).toEqual([]);
      expect(inRow(479)).toEqual([`root.children[0].children[0]: ${PHONES}`]);
    });

    it("says what phones draw from the width and the max width together", () => {
      const inRow = (style: Record<string, unknown>) =>
        toDesign(
          <Page width={600}>
            <Row>
              <Table style={style}>{cells}</Table>
              <Text style={{ width: "10%" }}>B</Text>
            </Row>
          </Page>
        ).report;
      // A % max width below 100% of the column keeps the table narrower than a phone, whatever its px width.
      expect(inRow({ width: 500, maxWidth: "50%" })).toEqual([`root.children[0].children[0]: ${PHONES}`]);
      // 100% of the column, at most 500px: as wide as any of a Page's phones.
      expect(inRow({ width: "100%", maxWidth: 500 })).toEqual([]);
    });

    it("is the builder's table in a Row that places its children up or down, which doesn't move them across", () => {
      for (const [root, Root, alignItems, written] of [
        ["Email", Email, "center", "300px"],
        ["Page", Page, "end", "50%"],
      ] as const) {
        const { design, report } = toDesign(
          <Root width={600}>
            <Row style={{ alignItems }}>
              <Table style={{ width: "50%" }}>{cells}</Table>
            </Row>
          </Root>
        );
        expect(tables(design)[0]?.values.width, root).toBe(written);
        expect(report, root).toEqual([`root.children[0].children[0]: ${PHONES}`]);
      }
    });

    it("says nothing of phones where the Row doesn't stack, which keeps the Table's width there in Elements too", () => {
      const { design, report } = toDesign(
        <Email width={600}>
          <Row stackOnMobile={false}>
            <Table style={{ width: "50%" }}>{cells}</Table>
          </Row>
        </Email>
      );
      expect(tables(design)[0].values.width).toBe("300px");
      expect(report).toEqual([]);
    });
  });

  it("leaves out a Table's max width in px in a Row, which is its column's there as Elements draws it, but in a Document", () => {
    const inRow = (Root: typeof Email | typeof Page | typeof Document) => (
      <Root {...(Root === Document ? {} : { width: 600 })}>
        <Row>
          <Table style={{ maxWidth: 200 }}>
            <TableRow>
              <TableCell>A</TableCell>
            </TableRow>
          </Table>
          <Text>Beside</Text>
        </Row>
      </Root>
    );
    for (const Root of [Email, Page]) {
      const { design, report } = toDesign(inRow(Root));
      // The column is 200px, and on phones, where the columns stack, the table fills it as Elements' fills the screen.
      expect(design.body.rows[0].cells, Root.name).toEqual([200, 400]);
      expect(tables(design)[0].values.maxWidth, Root.name).toBe("100%");
      expect(report, Root.name).toEqual([]);
    }
    // A Document's row doesn't narrow: its column's 200px either way.
    expect(tables(toDesign(inRow(Document)).design)[0].values.maxWidth).toBe("200px");
  });

  it("draws a Table in a Row that stays an HTML block at its column's width, without its own width again", () => {
    const { design, report } = toDesign(
      <Email width={600}>
        <Row>
          <Table style={{ width: "50%" }}>
            <TableRow>
              <TableCell style={{ backgroundColor: "rgba(0, 0, 255, 0.5)" }}>A</TableCell>
              <TableCell>B</TableCell>
            </TableRow>
          </Table>
          <Text>Beside</Text>
        </Row>
      </Email>
    );
    expect(report).toEqual([
      "root.children[0].children[0]: the builder's table doesn't draw it as it is (a half-transparent background): it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)",
    ]);
    expect(design.body.rows[0].cells).toEqual([300, 300]);
    const html = blocks(design).find((block) => block.type === "html")!.values.html as string;
    // Its two columns share the column's 300px, as in Elements, not half of it.
    expect(html.match(/<col width="(\d+)"/g)).toEqual(['<col width="150"', '<col width="150"']);
    // On phones, where the columns stack, the block fills its column, as Elements' table fills the screen: nothing to say.
    expect(html).toMatch(/@media \(max-width: 620px\)\{[^}]*\{width:100%!important;max-width:100%!important\}/);
  });

  it("says nothing of phones for a Table in a Row that stays an HTML block as wide as the Row, which fills them", () => {
    const { report } = toDesign(
      <Email width={600}>
        <Row>
          <Table>
            <TableRow>
              <TableCell style={{ backgroundColor: "rgba(0, 0, 255, 0.5)" }}>A</TableCell>
            </TableRow>
          </Table>
        </Row>
      </Email>
    );
    expect(report).toEqual([
      "root.children[0].children[0]: the builder's table doesn't draw it as it is (a half-transparent background): it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)",
    ]);
  });

  it("is the builder's table at its default width and max width of 100% where it has none, and comes back with none", () => {
    for (const Root of [Email, Page]) {
      const template = (
        <Root>
          <Table>
            <TableRow>
              <TableCell>A</TableCell>
            </TableRow>
          </Table>
        </Root>
      );
      const { design, report } = toDesign(template);
      expect(report).toEqual([]);
      // What the builder fills in itself when it opens a table: written here, so its save changes nothing.
      const [plain] = tables(design);
      expect(plain.values.width).toBe("100%");
      expect(plain.values.maxWidth).toBe("100%");
      const back = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: Root === Email ? "email" : "web" });
      expect(back.code).toContain("<Table>");
      expect(back.code).not.toContain("width");
      // One the builder narrowed keeps what it was given.
      plain.values.width = "60%";
      const narrowed = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: Root === Email ? "email" : "web" });
      expect(narrowed.code).toContain('<Table style={{ width: "60%" }}>');
    }
  });

  it("stays an HTML block in a Page where its border and its cells' lines at its edges collapse into one line: the builder draws the two, as an Email's Table does", () => {
    const framed = (
      <Table style={{ border: "3px solid #111827", borderCollapse: "collapse" }}>
        <TableRow>
          <TableCell style={{ border: "1px solid #9ca3af" }}>A</TableCell>
        </TableRow>
      </Table>
    );
    expect(toDesign(<Page>{framed}</Page>).report).toEqual([
      "root.children[0]: the builder's table doesn't draw it as it is (a border around it that collapses with its cells' lines): it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)",
    ]);
    const email = toDesign(<Email>{framed}</Email>);
    expect(email.report).toEqual([]);
    expect(blocks(email.design).map((content) => content.type)).toEqual(["table"]);
    // A Document's is the builder's table all the same, and says so.
    expect(tableLines(toDesign(<Document>{framed}</Document>).report)).toEqual([
      "root.children[0]: the border around it and the lines of its cells at its edges are one line where a Table's borders collapse, two in the builder's table, which draws its border outside its cells'",
    ]);
    // Cells with no line at the table's edge leave its border alone.
    const inner = (
      <Table style={{ border: "3px solid #111827", borderCollapse: "collapse", rowBorder: "1px solid #9ca3af" }}>
        <TableRow>
          <TableCell>A</TableCell>
        </TableRow>
        <TableRow>
          <TableCell>B</TableCell>
        </TableRow>
      </Table>
    );
    expect(toDesign(<Page>{inner}</Page>).report).toEqual([]);
  });

  it("stays an HTML block where a table narrower than its place isn't at its left, where the builder's sits", () => {
    // (A max width of 100%, so a Page's Table shrinks in a narrow window as the builder's does.)
    const narrow = (
      <Table style={{ width: 300, maxWidth: "100%" }}>
        <TableRow>
          <TableCell>A</TableCell>
        </TableRow>
      </Table>
    );
    for (const [style, where] of [[{ alignItems: "center" }, "in its middle"], [{ textAlign: "right" }, "at its right"]] as const) {
      for (const Root of [Email, Page]) {
        expect(toDesign(<Root><Column style={style}>{narrow}</Column></Root>).report, where).toEqual([
          "root.children[0].children[0]: the builder's table doesn't draw it as it is (a width, away from the left of its place): it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)",
        ]);
      }
      expect(tableLines(toDesign(<Document><Column style={style}>{narrow}</Column></Document>).report)).toEqual([`root.children[0].children[0]: a table narrower than its place is at its left in the builder's, not ${where}`]);
    }
    // One wider than its place runs out of it, where the builder's stops at its place's edge.
    const wide = (width: number | string, more: Record<string, unknown> = {}) => (
      <Table style={{ width, ...more }}>
        <TableRow>
          <TableCell>A</TableCell>
        </TableRow>
      </Table>
    );
    for (const width of [800, "120%"]) {
      expect(toDesign(<Page width={600}>{wide(width)}</Page>).report, String(width)).toEqual([
        "root.children[0]: the builder's table doesn't draw it as it is (a width wider than its place): it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)",
      ]);
    }
    expect(tableLines(toDesign(<Document>{wide("120%")}</Document>).report)).toEqual(["root.children[0]: a table wider than its place is as wide as its place in the builder's, which doesn't let it run out of it"]);
    expect(toDesign(<Page width={600}>{wide(600, { maxWidth: "100%" })}</Page>).report).toEqual([]);
    // At its left, and one that fills its place wherever it is, are drawn as they are.
    expect(toDesign(<Email><Column style={{ alignItems: "start" }}>{narrow}</Column></Email>).report).toEqual([]);
    expect(toDesign(<Email><Column style={{ alignItems: "center" }}>{table}</Column></Email>).report).toEqual([]);
  });

  it("stays an HTML block in a Page where its px width has no max width, which the builder's table shrinks in a narrow window", () => {
    const sized = (style: Record<string, unknown>) => (
      <Table style={style}>
        <TableRow>
          <TableCell>A</TableCell>
        </TableRow>
      </Table>
    );
    for (const width of [500, "500px"]) {
      const { design, report } = toDesign(<Page width={600}>{sized({ width })}</Page>);
      expect(report, String(width)).toEqual(["root.children[0]: the builder's table doesn't draw it as it is (a px width with no max width): it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)"]);
      expect(blocks(design)[0].type).toBe("html");
    }
    // With a max width, or a percentage, it shrinks as the builder's does.
    for (const style of [{ width: 500, maxWidth: "100%" }, { width: 500, maxWidth: "90%" }, { width: 500, maxWidth: 400 }, { width: "80%" }]) {
      const { design, report } = toDesign(<Page width={600}>{sized(style)}</Page>);
      expect(report, JSON.stringify(style)).toEqual([]);
      expect(blocks(design)[0].type).toBe("table");
    }
    // An Email writes its width as a max width, and a Document's page doesn't narrow.
    expect(toDesign(<Email>{sized({ width: 500 })}</Email>).report).toEqual([]);
    expect(tableLines(toDesign(<Document>{sized({ width: 500 })}</Document>).report)).toEqual([]);
  });

  it("stays an HTML block in an Email or a Page where the builder's table doesn't draw it as it is, and says why", () => {
    const line = "1px solid #e5e7eb";
    const row = (a: string, b: string, props: Record<string, unknown> = {}) => (
      <TableRow {...props}>
        <TableCell>{a}</TableCell>
        <TableCell>{b}</TableCell>
      </TableRow>
    );
    const cases: Array<[string, React.ReactElement]> = [
      ["its mobile.width", <Table style={{ mobile: { width: 300 } }}>{row("A", "1")}</Table>],
      ["its mobile.maxWidth", <Table style={{ mobile: { maxWidth: 300 } }}>{row("A", "1")}</Table>],
      ["its mobile.border", <Table style={{ mobile: { border: line } }}>{row("A", "1")}</Table>],
      ["a column of a fixed width", <Table><TableRow><TableCell style={{ width: 100 }}>A</TableCell><TableCell>1</TableCell></TableRow></Table>],
      ["a row with fewer cells than its columns", <Table>{row("A", "1")}<TableRow><TableCell>One</TableCell></TableRow></Table>],
      ["a header row below its first rows", <Table>{row("A", "1")}{row("Sub", "head", { header: true })}</Table>],
      ["a cell's mobile.padding", <Table><TableRow><TableCell style={{ mobile: { padding: 4 } }}>A</TableCell></TableRow></Table>],
      ["its mobile.fontSize", <Table style={{ mobile: { fontSize: 12 } }}>{row("A", "1")}</Table>],
      ["a link's hover", <Table><TableRow><TableCell><Link href="https://example.com" style={{ hover: { color: "#ff0000" } }}>Link</Link></TableCell></TableRow></Table>],
      ["a row's id the builder doesn't write", <Table><TableRow id="u_first">{[<TableCell key="a">A</TableCell>]}</TableRow></Table>],
      ["a cell's id the builder doesn't write", <Table><TableRow><TableCell id="u_total">A</TableCell></TableRow></Table>],
      ["an empty cell, a line tall in the builder's", <Table>{row("A", "1")}<TableRow><TableCell /><TableCell> </TableCell></TableRow></Table>],
      ["an empty cell, a line tall in the builder's", <Table><TableRow><TableCell style={{ fontSize: 80, padding: 10 }} /><TableCell>A</TableCell></TableRow></Table>],
      ["a half-transparent background", <Table style={{ backgroundColor: "#ffffff" }}>{row("A", "1", { style: { backgroundColor: "rgba(0, 0, 0, 0.05)" } })}</Table>],
      ["a half-transparent background", <Table style={{ backgroundColor: "#00000080" }}>{row("A", "1")}</Table>],
      ["a half-transparent background", <Table><TableRow><TableCell style={{ backgroundColor: "rgba(255, 0, 0, 0.5)" }}>A</TableCell></TableRow></Table>],
    ];
    for (const [why, table] of cases) {
      for (const root of [<Email key="e">{table}</Email>, <Page key="p">{table}</Page>]) {
        const { design, report } = toDesign(root);
        expect(blocks(design).map((content) => content.type), why).toEqual(["html"]);
        expect(report, why).toEqual([`root.children[0]: the builder's table doesn't draw it as it is (${why}): it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)`]);
      }
    }
  });

  it("stays an HTML block where a row, a cell or words in a cell are hidden on phones or on desktops, which the builder's table can't do", () => {
    const hiding = [
      <Table key="row">
        <TableRow>
          <TableCell>Shown</TableCell>
        </TableRow>
        <TableRow hidden={{ mobile: true }}>
          <TableCell>Desktops only</TableCell>
        </TableRow>
      </Table>,
      <Table key="cell">
        <TableRow>
          <TableCell>Shown</TableCell>
          <TableCell hidden={{ desktop: true }}>Phones only</TableCell>
        </TableRow>
      </Table>,
      <Table key="words">
        <TableRow>
          <TableCell>
            Shown <Span hidden={{ mobile: true }}>on desktops only</Span>
          </TableCell>
        </TableRow>
      </Table>,
    ];
    for (const hidden of hiding) {
      for (const root of [<Email key="e">{hidden}</Email>, <Page key="p">{hidden}</Page>]) {
        const { design, report } = toDesign(root);
        expect(blocks(design).map((content) => content.type)).toEqual(["html"]);
        expect(report).toEqual(["root.children[0]: a table row, cell or words in a cell hidden on phones or on desktops isn't something the builder's table holds: it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)"]);
      }
    }
  });

  it("writes its header, rows and footer, each cell's words, and each column's share of its width", () => {
    const [items] = tables(toDesign(lineItems).design);
    const { headers, rows, footers } = items.values.table;
    expect([headers.length, rows.length, footers.length]).toEqual([1, 2, 1]);
    expect(items.values).toMatchObject({ enableHeader: true, enableFooter: true, repeatHeaderOnEachPage: true, repeatFooterOnEachPage: true, columns: 3, rows: 2 });
    expect([...headers, ...rows, ...footers].map((row: Values) => row.cells.map(words))).toEqual([
      ["Item", "Qty", "Amount"],
      ["Design review", "2", "$200.00"],
      ["HostingMonthly", "1", "$49.00"],
      ["Total", "", "$249.00"],
    ]);
    // The first column is 60% of the table; the others share the rest.
    expect(headers[0].cells.map((cell: Values) => cell.width)).toEqual([60, 20, 20]);
  });

  it("writes what a part's rows share as the table's fields, and a cell's own styles where they differ", () => {
    const [items] = tables(toDesign(lineItems).design);
    const values = items.values;
    expect(values).toMatchObject({
      headerBackgroundColor: "#f3f4f6",
      headerColor: "#374151",
      headerFontWeight: 700,
      contentBackgroundColor: "#ffffff",
      contentColor: "#111827",
      contentFontSize: "13px",
      contentLineHeight: "150%",
      contentPadding: "6px 8px",
      contentVerticalAlign: "top",
      footerFontWeight: 700,
    });
    const [, hosting] = values.table.rows;
    expect(hosting.cells[1]).toMatchObject({ verticalAlign: "middle" });
    expect(hosting.cells[2]).toMatchObject({ textAlign: "right", color: "#b91c1c" });
    // A size its footer's field doesn't say is its paragraph's own (so its lines are its size's); a header's or footer's
    // line height is its own, a multiple as it's given, which each run's size multiplies.
    const total = values.table.footers[0].cells[2];
    expect(JSON.parse(total.textJson).root.children[0].style).toBe("font-size:15px;line-height:1.5");
    // Each row at least as tall as its words' line and padding: 19.5px and 12px.
    expect(values.table.rows.map((row: Values) => row.height)).toEqual([32, 32]);
  });

  it("shares a header's or a footer's background only where all its rows have it: a painted row's is its cells' own, and a clear one shows the table's", () => {
    const painted = (behind?: string) => (
      <Table style={behind ? { backgroundColor: behind } : {}}>
        <TableRow header style={{ backgroundColor: "#111111", color: "#ffffff" }}>
          <TableCell>Title</TableCell>
        </TableRow>
        <TableRow header style={{ color: "#111111" }}>
          <TableCell>Labels</TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Body</TableCell>
        </TableRow>
        <TableRow footer style={{ backgroundColor: "#111111", color: "#ffffff" }}>
          <TableCell>Total</TableCell>
        </TableRow>
        <TableRow footer style={{ color: "#111111" }}>
          <TableCell>Note</TableCell>
        </TableRow>
      </Table>
    );
    for (const behind of [undefined, "#eeeeee"]) {
      for (const [root, mode] of [[<Email key="e">{painted(behind)}</Email>, "email"], [<Page key="p">{painted(behind)}</Page>, "web"], [<Document key="d">{painted(behind)}</Document>, "document"]] as const) {
        const { design, report } = toDesign(root);
        expect(tableLines(report)).toEqual([]);
        const { values } = tables(design)[0];
        // The builder paints a part's field behind all its rows (its canvas on the <thead>, its HTML on each cell): the
        // table's, so the clear row shows it, the painted row its own on its cells.
        expect([values.headerBackgroundColor, values.footerBackgroundColor]).toEqual([behind ?? "", behind ?? ""]);
        for (const part of [values.table.headers, values.table.footers]) expect(part.map((row: Values) => row.cells[0].backgroundColor)).toEqual(["#111111", undefined]);
        // Read back, the clear rows are clear again: their words are on the table's background, not the dark one.
        const back = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: mode }).code;
        expect(back.match(/#111111/g)).toHaveLength(4);
        expect(back).not.toMatch(/<TableRow header style=\{\{ color: "#111111"[^}]*backgroundColor/);
      }
    }
  });

  it("gives a cell with a run of its own size its line height as a multiple, which the builder multiplies by each run's size as Elements does", () => {
    const { design } = toDesign(
      <Document>
        <Table>
          <TableRow>
            <TableCell>
              <Span style={{ fontSize: 24 }}>Large</Span> amount
            </TableCell>
            <TableCell>Plain</TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    const [large, plain] = tables(design)[0].values.table.rows[0].cells;
    // The content's 150% is a length its words inherit in the builder: 24px lines for 24px words, 36px in Elements.
    expect(JSON.parse(large.textJson).root.children[0].style).toBe("line-height:1.5");
    expect(JSON.parse(plain.textJson).root.children[0].style).toBeUndefined();
  });

  it("writes the line between rows as the builder's rowBorder, with no border around its cells", () => {
    const { design, report } = toDesign(lineItems);
    const [items] = tables(design);
    expect(items.values.rowBorder).toEqual({ borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: "#e5e7eb" });
    expect(items.values.border).toMatchObject({ borderTopWidth: "0px", borderBottomWidth: "0px", borderLeftWidth: "0px", borderRightWidth: "0px" });
    expect(report.filter((line) => line.includes("line between rows"))).toEqual([]);
  });

  it("writes cells with the same lines all round as the builder's border, their padding and background each cell's", () => {
    const [, due] = tables(toDesign(lineItems).design);
    expect(due.values.border).toEqual({ borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: "#9ca3af", borderRightWidth: "1px", borderRightStyle: "solid", borderRightColor: "#9ca3af", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: "#9ca3af", borderLeftWidth: "1px", borderLeftStyle: "solid", borderLeftColor: "#9ca3af" });
    expect(due.values.contentPadding).toBe("0px");
    expect(due.values.table.rows[0].cells).toMatchObject([{ padding: "4px" }, { padding: "4px", backgroundColor: "#fef3c7" }]);
  });

  it("keeps cells' lines side by side two in a Table that doesn't collapse them, as the builder's separate cell borders, and two read back", () => {
    const line = "1px solid #9ca3af";
    const { design, report } = toDesign(
      <Document>
        <Table>
          <TableRow>
            <TableCell style={{ border: line }}>A</TableCell>
            <TableCell style={{ border: line }}>B</TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    const [grid] = tables(design);
    expect(grid.values.border).toMatchObject({ borderTopWidth: "1px", borderLeftWidth: "1px", borderRightWidth: "1px", borderBottomWidth: "1px" });
    expect(grid.values.borderCollapse).toBe("separate");
    expect(tableLines(report)).toEqual([]);
    expect(fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: "document" }).code).toContain('borderCollapse: "separate"');
  });

  it("keeps a table of header rows only as the builder's header, with no rows of its own", () => {
    const { design, report } = toDesign(
      <Document>
        <Table>
          <TableRow header>
            <TableCell>Words</TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    const [only] = tables(design);
    expect(only.values).toMatchObject({ enableHeader: true, rows: 0, headerFontWeight: 700 });
    expect(only.values.table.headers[0].cells.map(words)).toEqual(["Words"]);
    expect(only.values.table.rows).toEqual([]);
    expect(tableLines(report)).toEqual([]);
  });

  it("says a row short of cells has empty cells in the builder's table; a cell across columns and lines on some cells only are held", () => {
    const { design, report } = toDesign(
      <Document>
        <Table>
          <TableRow>
            <TableCell colSpan={2} style={{ border: "1px solid #000000" }}>
              Wide
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell>A</TableCell>
            <TableCell>B</TableCell>
            <TableCell>C</TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    const [wide] = tables(design);
    expect(wide.values.table.rows.map((row: Values) => row.cells.map(words))).toEqual([
      ["Wide", ""],
      ["A", "B", "C"],
    ]);
    const [across, made] = wide.values.table.rows[0].cells;
    expect(across).toMatchObject({ colSpan: 2, border: { borderTopWidth: "1px", borderRightWidth: "1px", borderBottomWidth: "1px", borderLeftWidth: "1px" } });
    expect(made).not.toHaveProperty("colSpan");
    expect(made).not.toHaveProperty("border");
    expect(tableLines(report)).toEqual(["root.children[0]: a row with fewer cells than the table's columns has empty cells in the builder's table, to make up its columns"]);
  });

  it("keeps a table with an image in a cell, linked or not, as an HTML block, and says why", () => {
    const image = <Image src={{ src: "https://x.test/a.png", width: 20, height: 20 }} alt="A" />;
    for (const inCell of [image, <Link key="l" href="https://x.test">{image}</Link>]) {
      const { design, report } = toDesign(
        <Document>
          <Table>
            <TableRow>
              <TableCell>{inCell}</TableCell>
            </TableRow>
          </Table>
        </Document>
      );
      expect(blocks(design).map((content) => content.type)).toEqual(["html"]);
      expect(report[0]).toMatch(/^root\.children\[0\]: an Image in a table cell isn't something the builder's table holds: it's an HTML block/);
    }
  });

  it("says a header row below the table's first rows, in its rows or its footer, is a row of the builder's table, which has its header at its top", () => {
    const { design, report } = toDesign(
      <Document>
        <Table>
          <TableRow>
            <TableCell>Body</TableCell>
          </TableRow>
          <TableRow header>
            <TableCell>Subheading</TableCell>
          </TableRow>
          <TableRow header footer>
            <TableCell>Closing heading</TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    const [grouped] = tables(design);
    expect(grouped.values.table.rows.map((row: Values) => row.cells.map(words))).toEqual([["Body"], ["Subheading"]]);
    expect(tableLines(report)).toEqual([1, 2].map((row) => `root.children[0].children[${row}]: a header row below the table's first rows is a row of the builder's table, its words in bold: the builder's table has its header at its top only`));
  });

  it("says a row below a footer row is in the builder's footer, as it's in Elements', and comes back a footer row", () => {
    const ending = (
      <Table>
        <TableRow>
          <TableCell>Body</TableCell>
        </TableRow>
        <TableRow footer>
          <TableCell>Total</TableCell>
        </TableRow>
        <TableRow>
          <TableCell>Note</TableCell>
        </TableRow>
      </Table>
    );
    for (const [root, mode] of [[<Email key="e">{ending}</Email>, "email"], [<Page key="p">{ending}</Page>, "web"], [<Document key="d">{ending}</Document>, "document"]] as const) {
      const { design, report } = toDesign(root);
      // Drawn as it is (Elements' footer runs from its first footer row on too), so it's the builder's table everywhere.
      const [ended] = tables(design);
      expect(ended.values.table.footers.map((row: Values) => row.cells.map(words))).toEqual([["Total"], ["Note"]]);
      expect(tableLines(report)).toEqual(["root.children[0].children[2]: a row below a footer row is a row of the builder's footer, which runs from the first footer row on as Elements' does: it comes back a footer row"]);
      expect(fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: mode }).code.match(/<TableRow footer/g)).toHaveLength(2);
    }
  });

  it("writes a row's and a cell's id as the builder's row's and cell's, and reads them back", () => {
    const { design, report } = toDesign(
      <Document>
        <Table>
          <TableRow id="details">
            <TableCell id="first">Words</TableCell>
            <TableCell>More</TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    expect(tableLines(report)).toEqual([]);
    const [row] = tables(design)[0].values.table.rows;
    expect(row.id).toBe("details");
    expect(row.cells.map((cell: Values) => cell.id)).toEqual(["first", undefined]);
    const { code } = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: "document" });
    expect(code).toContain('<TableRow id="details"');
    expect(code).toContain('<TableCell id="first"');
  });

  it("says an id the builder keeps and doesn't write in its HTML: one that starts with u_, as its own do", () => {
    const { design, report } = toDesign(
      <Document>
        <Table>
          <TableRow id="u_details">
            <TableCell id="u_first">Words</TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    expect(tableLines(report)).toEqual([
      "root.children[0].children[0]: the builder's table writes no id that starts with u_, as its own ids do: a row's is kept in the design, and isn't in the builder's HTML",
      "root.children[0].children[0].children[0]: the builder's table writes no id that starts with u_, as its own ids do: a cell's is kept in the design, and isn't in the builder's HTML",
    ]);
    expect(tables(design)[0].values.table.rows[0]).toMatchObject({ id: "u_details", cells: [{ id: "u_first" }] });
  });

  it("gives a table's fonts the root has their stylesheet, as the builder loads one, and says one it hasn't", () => {
    const face = { family: "Geist", src: "https://fonts.example/geist.woff2", format: "woff2", weight: "100 900" } as const;
    const { design } = toDesign(<Document fonts={[face]}>{<Table style={{ fontFamily: "Geist, Arial, sans-serif" }}><TableRow><TableCell>Words</TableCell></TableRow></Table>}</Document>);
    const [held] = tables(design);
    expect(decodeURIComponent(held.values.contentFontFamily.url)).toContain("src:url(https://fonts.example/geist.woff2)");
    for (const part of ["header", "content", "footer"]) expect(held.values[`${part}FontFamily`].weights).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900]);
    // Each part's weight counts in its own font's list: the header's 600 though the only face is 400. The builder reads
    // a part's list from its 1.547.0 on; the table's own font, which builders before read, is checked below.
    const [plain] = tables(
      toDesign(
        <Document fonts={[{ ...face, weight: 400 }]}>
          <Table style={{ fontFamily: "Geist, Arial, sans-serif" }}>
            <TableRow header style={{ fontWeight: 600 }}><TableCell>Item</TableCell></TableRow>
            <TableRow><TableCell>Words</TableCell></TableRow>
          </Table>
        </Document>
      ).design
    );
    expect([plain.values.headerFontWeight, plain.values.contentFontWeight]).toEqual([600, 400]);
    for (const part of ["header", "content", "footer"]) expect(plain.values[`${part}FontFamily`].weights).toEqual([400, 600, 700]);
    expect(fromDesign(design, { displayMode: "document" }).report.join("\n")).not.toContain("web fonts");
    const other = JSON.parse(JSON.stringify(design));
    tables(other)[0].values.headerFontFamily = { label: "Lora", value: "Lora, serif", url: "https://fonts.example/lora.css" };
    expect(fromDesign(other, { displayMode: "document" }).report.join("\n")).toContain("Lora: web fonts the builder loads from a stylesheet");
  });

  it("gives a table every part's weights and an empty stylesheet, naming no font, as the fontFamily builders before 1.547.0 read", () => {
    // Before 1.547.0 the builder reads a table's header, content and footer weight fields from its `fontFamily`, which
    // the table tool has no field for and draws nothing with, and puts a part at a weight its list hasn't got back to
    // 400 or 700 when the table is selected.
    const faces = [
      { family: "Geist", src: "https://fonts.example/geist-300.woff2", weight: 300 },
      { family: "Lora", src: "https://fonts.example/lora-500.woff2", weight: 500 },
      { family: "Lora", src: "https://fonts.example/lora-800.woff2", weight: 800 },
    ];
    const rows = (
      <>
        <TableRow header style={{ fontFamily: "Lora, serif", fontWeight: 500 }}><TableCell>Item</TableCell></TableRow>
        <TableRow><TableCell>Words</TableCell></TableRow>
        <TableRow footer style={{ fontFamily: "Arial, sans-serif", fontWeight: 600 }}><TableCell>Total</TableCell></TableRow>
      </>
    );
    const { design } = toDesign(<Email fonts={faces}><Table style={{ fontFamily: "Geist, Arial, sans-serif", fontWeight: 300 }}>{rows}</Table></Email>);
    const [held] = tables(design);
    // The content's Geist list with the header's Lora list (its 800, which no part is at, too) and the footer's 600 in
    // Arial, which has no list. No font named: the builder's text toolbar wrote a named one onto a cell's words when one
    // word's font was changed (a Lora header turned Geist), and its export linked it. An empty stylesheet: the builder
    // only checks the font has one, and a copy of the content's would hold its faces again.
    expect(held.values.fontFamily).toEqual({ url: "data:text/css,", weights: [300, 400, 500, 600, 700, 800] });
    expect(held.values.fontFamily.weights).not.toBe(held.values.contentFontFamily.weights);
    // A table in no web font gets none, as a text block in one gets no list.
    const [plain] = tables(toDesign(<Email fonts={faces}><Table style={{ fontFamily: "Arial, sans-serif" }}><TableRow><TableCell>Words</TableCell></TableRow></Table></Email>).design);
    expect(plain.values.fontFamily).toBeUndefined();
    // fromDesign() reads the table the same with it or without it, and doesn't say it's left out.
    const back = fromDesign(JSON.parse(JSON.stringify(design)));
    expect(back.report.join("\n")).not.toContain("fontFamily");
    expect(back.report.join("\n")).not.toContain("web fonts");
    const without = JSON.parse(JSON.stringify(design));
    delete tables(without)[0].values.fontFamily;
    expect(back.code).toBe(fromDesign(without).code);
  });

  it("lists in a table's own font the weight of a part in a font with no list, whichever part it is", () => {
    // A part in a system font has no list of its own, so builders before 1.547.0 offer its weight only from the table's
    // own font: without it there, selecting the table saves that part at 400 or 700.
    const faces = [{ family: "Geist", src: "https://fonts.example/geist-300.woff2", weight: 300 }];
    const geist = { fontFamily: "Geist, Arial, sans-serif", fontWeight: 300 };
    const arial = { fontFamily: "Arial, sans-serif", fontWeight: 500 };
    for (const part of ["header", "content", "footer"]) {
      const style = (of: string) => (of === part ? arial : geist);
      // The content's font is the table's own.
      const { design } = toDesign(
        <Email fonts={faces}>
          <Table style={style("content")}>
            <TableRow header style={style("header")}><TableCell>Item</TableCell></TableRow>
            <TableRow><TableCell>Words</TableCell></TableRow>
            <TableRow footer style={style("footer")}><TableCell>Total</TableCell></TableRow>
          </Table>
        </Email>
      );
      const [held] = tables(design);
      // The part is at 500 in Arial, which gets no list, and no other part or face is at 500.
      expect([part, held.values[`${part}FontWeight`], held.values[`${part}FontFamily`].weights]).toEqual([part, 500, undefined]);
      expect([part, held.values.fontFamily.weights]).toEqual([part, [300, 400, 500, 700]]);
    }
  });

  it("comes back from the builder as the Table it was", () => {
    const { design } = toDesign(lineItems);
    const { code, report } = fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: "document" });
    expect(report).toEqual([]);
    expect(code).toContain("<TableRow header");
    expect(code).toContain("<TableRow footer");
    expect(code).toContain("cellPadding: [6, 8, 6, 8]");
    expect(code).toContain('width: "60%"');
    // Its background is the table's again, under the header's own.
    expect(code).toMatch(/<Table style=\{\{[^}]*backgroundColor: "#ffffff"/);
    expect(code).not.toContain("height:");
  });

  it("comes back with its line between rows, its cells' own lines, a cell across columns, its border and its width", () => {
    const template = (
      <Email>
        <Table style={{ rowBorder: "1px solid #e5e7eb", border: "2px solid #111827", width: 300, borderCollapse: "collapse" }}>
          <TableRow>
            <TableCell style={{ width: "50%" }}>Item</TableCell>
            <TableCell style={{ width: "20%" }}>Qty</TableCell>
            <TableCell style={{ width: "30%", border: { left: "1px dashed #9ca3af" } }}>Price</TableCell>
          </TableRow>
          <TableRow>
            <TableCell colSpan={2} style={{ border: { top: "2px solid #111827" } }}>
              Total
            </TableCell>
            <TableCell>$20</TableCell>
          </TableRow>
        </Table>
      </Email>
    );
    const first = toDesign(template);
    expect(first.report).toEqual([]);
    const back = fromDesign(JSON.parse(JSON.stringify(first.design)), { displayMode: "email" });
    expect(back.report).toEqual([]);
    expect(back.code).toContain('rowBorder: "1px solid #e5e7eb"');
    expect(back.code).toContain('border: "2px solid #111827"');
    expect(back.code).toContain("width: 300");
    expect(back.code).toContain('borderCollapse: "collapse"');
    expect(back.code).toContain("colSpan={2}");
    expect(back.code).toMatch(/<TableCell style=\{\{ border: \{ left: "1px dashed #9ca3af" \}, width: "30%" \}\}>Price/);
    expect(back.code).toMatch(/<TableCell colSpan=\{2\} style=\{\{ border: \{ top: "2px solid #111827" \} \}\}>\s*Total/);
    // The line between rows is the Table's again: no cell has it as a bottom line of its own.
    expect(back.code).not.toContain("bottom:");
  });

  it("reads the builder's own table: its border around every cell, its line between rows under all but the last, a cell's own border over both", () => {
    const design = JSON.parse(JSON.stringify(toDesign(<Email>{table}</Email>).design));
    const content = blocks(design)[0];
    const cellOf = (text: string, more: Values = {}) => ({ text: `<p>${text}</p>`, width: 50, ...more });
    const sides = (width: string, color: string) => Object.fromEntries(["Top", "Left", "Right", "Bottom"].flatMap((side) => [[`border${side}Width`, width], [`border${side}Style`, "solid"], [`border${side}Color`, color]]));
    content.values = {
      ...JSON.parse(JSON.stringify(TableDefaults)),
      _meta: content.values._meta,
      enableHeader: false,
      border: sides("1px", "#cccccc"),
      rowBorder: { borderTopWidth: "3px", borderTopStyle: "solid", borderTopColor: "#ff0000" },
      table: {
        headers: [],
        rows: [
          { id: "first", cells: [cellOf("A"), cellOf("B", { border: { borderBottomWidth: "0px", borderBottomStyle: "solid", borderBottomColor: "#000000" } })], height: 30 },
          { cells: [cellOf("Total", { colSpan: 2, width: 100, id: "total" })], height: 30 },
        ],
        footers: [],
        columnWidths: [70, 30],
      },
    };
    const { code, report } = fromDesign(design, { displayMode: "email" });
    expect(report).toEqual([]);
    expect(code).toContain('rowBorder: "3px solid #ff0000"');
    expect(code).toContain('borderCollapse: "collapse"');
    expect(code).toContain('<TableRow id="first"');
    // A: the table's border on three sides, the line between rows its bottom (the Table's own, so not said).
    expect(code).toMatch(/<TableCell style=\{\{[^}]*border: \{ top: "1px solid #cccccc", right: "1px solid #cccccc", left: "1px solid #cccccc" \}, width: "70%" \}\}>A/);
    // B: no bottom line of its own, which a Table has to say, or it would draw the line between rows there.
    expect(code).toMatch(/border: \{ top: "1px solid #cccccc", right: "1px solid #cccccc", left: "1px solid #cccccc", bottom: "0px none #000000" \}, width: "30%" \}\}>B/);
    // The last row: the table's border all round.
    expect(code).toMatch(/<TableCell id="total" colSpan=\{2\} style=\{\{[^}]*border: "1px solid #cccccc" \}\}>Total/);
  });

  /** The builder's own table with these rows, as a design. */
  const builders = (rowsOf: Values[], more: Values = {}) => {
    const design = JSON.parse(JSON.stringify(toDesign(<Email>{table}</Email>).design));
    const content = blocks(design)[0];
    content.values = { ...JSON.parse(JSON.stringify(TableDefaults)), _meta: content.values._meta, enableHeader: false, ...more, table: { headers: [], rows: rowsOf, footers: [], ...more.table } };
    return design;
  };
  const cellOf = (text: string, more: Values = {}) => ({ text: `<p>${text}</p>`, ...more });
  const widths = (code: string) => [...code.matchAll(/width: "([\d.]+)%"[^>]*>(\w+)/g)].map((match) => [match[2], Number(match[1])]);

  it("reads the columns of a table with a cell across columns as the builder draws them: a cell with no width takes what a cell across it leaves", () => {
    // The first row's middle cell has no width: the cell across the first two columns says they're 80 together.
    const design = builders([
      { cells: [cellOf("A", { width: 20 }), cellOf("B"), cellOf("C", { width: 20 })], height: 30 },
      { cells: [cellOf("Wide", { colSpan: 2, width: 80 }), cellOf("D", { width: 20 })], height: 30 },
    ]);
    // 20, an equal part of 80 (40), 20: shares of their total.
    expect(widths(fromDesign(design, { displayMode: "email" }).code)).toEqual([["A", 25], ["B", 50], ["C", 25]]);
  });

  it("reads the widths the builder keeps for a table with a cell across columns, and not ones it wouldn't use", () => {
    const rowsOf = [
      { cells: [cellOf("A", { width: 20 }), cellOf("B", { width: 30 }), cellOf("C", { width: 50 })], height: 30 },
      { cells: [cellOf("Wide", { colSpan: 3, width: 100 })], height: 30 },
    ];
    expect(widths(fromDesign(builders(rowsOf, { table: { columnWidths: [60, 30, 10] } }), { displayMode: "email" }).code)).toEqual([["A", 60], ["B", 30], ["C", 10]]);
    // Too few, not numbers, or past any width a table has: the cells' own, as the builder falls back to.
    for (const columnWidths of [[60, 40], [60, "30", 10], [1e308, 1e308, 20], [0, 0, 0]]) {
      expect(widths(fromDesign(builders(rowsOf, { table: { columnWidths } }), { displayMode: "email" }).code), JSON.stringify(columnWidths)).toEqual([["A", 20], ["B", 30], ["C", 50]]);
    }
  });

  it("reads the columns of a table with a cell across columns from every row the builder keeps, a header's that's off too", () => {
    const design = builders(
      [
        { cells: [cellOf("A", { width: 50 }), cellOf("B", { width: 50 })], height: 30 },
        { cells: [cellOf("Wide", { colSpan: 2, width: 100 })], height: 30 },
      ],
      // Its header is off, and still where the builder takes its columns from: rows that reach every column, in order.
      { enableHeader: false, table: { headers: [{ cells: [cellOf("H1", { width: 80 }), cellOf("H2", { width: 20 })], height: 30 }] } }
    );
    const { code } = fromDesign(design, { displayMode: "email" });
    expect(code).not.toContain("H1");
    expect(widths(code)).toEqual([["A", 80], ["B", 20]]);
  });

  it("reads a cell's own border as the builder draws it: a side with no color is the color of its words, a width it doesn't read leaves the line there, and 0 takes it away", () => {
    const sides = (width: string, color: string) => Object.fromEntries(["Top", "Left", "Right", "Bottom"].flatMap((side) => [[`border${side}Width`, width], [`border${side}Style`, "solid"], [`border${side}Color`, color]]));
    const line = { borderBottomWidth: "4px", borderBottomStyle: "solid", borderBottomColor: "#ff0000" };
    const design = builders(
      [
        {
          cells: [
            cellOf("Green", { width: 25, color: "#00aa00", border: { borderTopWidth: "2px", borderTopStyle: "solid" } }),
            cellOf("Taken", { width: 25, border: { borderTopWidth: "2px", borderTopStyle: "solid" } }),
            cellOf("Junk", { width: 25, border: { borderBottomWidth: "junk" } }),
            cellOf("Zero", { width: 25, border: { borderBottomWidth: "0px" } }),
          ],
          height: 30,
        },
      ],
      { border: { ...sides("0px", "#000000"), ...line }, contentColor: "#0000ff" }
    );
    const { code, report } = fromDesign(design, { displayMode: "email" });
    expect(report).toEqual([]);
    const border = (text: string) => new RegExp(`border: (\\{[^}]*\\}|"[^"]*")[^>]*>${text}<`).exec(code)?.[1];
    // Its own color, then the content's.
    expect(border("Green")).toBe('{ bottom: "4px solid #ff0000", top: "2px solid #00aa00" }');
    expect(border("Taken")).toBe('{ bottom: "4px solid #ff0000", top: "2px solid #0000ff" }');
    // A width that isn't one leaves the table's line; 0 takes it away.
    expect(border("Junk")).toBe('{ bottom: "4px solid #ff0000" }');
    expect(code).toMatch(/<TableCell style=\{\{[^}]*\}\}>Zero</);
    expect(border("Zero")).toBeUndefined();
  });

  it("reads the line between rows as the builder draws it: none at a width of 0 or one it doesn't read, and the color of the content's words where it has none", () => {
    const two = [{ cells: [cellOf("A", { width: 100 })], height: 30 }, { cells: [cellOf("B", { width: 100 })], height: 30 }];
    const noBorder = Object.fromEntries(["Top", "Left", "Right", "Bottom"].flatMap((side) => [[`border${side}Width`, "0px"], [`border${side}Style`, "solid"], [`border${side}Color`, "#000000"]]));
    const read = (rowBorder: unknown, more: Values = {}) => fromDesign(builders(two, { border: noBorder, rowBorder, ...more }), { displayMode: "email" });
    expect(read({ borderTopWidth: "3px", borderTopStyle: "solid", borderTopColor: "#ff0000" }).code).toContain('rowBorder: "3px solid #ff0000"');
    // No color: the content's words'.
    expect(read({ borderTopWidth: "3px", borderTopStyle: "solid" }, { contentColor: "#00aa00" }).code).toContain('rowBorder: "3px solid #00aa00"');
    for (const none of [{ borderTopWidth: "0px", borderTopStyle: "solid", borderTopColor: "#ff0000" }, { borderTopWidth: 3, borderTopStyle: "solid", borderTopColor: "#ff0000" }, { borderTopWidth: "thick" }]) {
      const { code, report } = read(none);
      expect(report, JSON.stringify(none)).toEqual([]);
      expect(code, JSON.stringify(none)).not.toContain("rowBorder");
    }
    // A Table with no line between its rows, said so ("none"), goes to the builder and back without a word.
    const first = toDesign(<Email><Table style={{ rowBorder: "none" }}><TableRow><TableCell>A</TableCell></TableRow><TableRow><TableCell>B</TableCell></TableRow></Table></Email>);
    expect(first.report).toEqual([]);
    expect(fromDesign(JSON.parse(JSON.stringify(first.design)), { displayMode: "email" }).report).toEqual([]);
  });

  it("reads a border above and below each row that is the line between rows as the builder draws it: above the first row and below the last too", () => {
    const sides = (top: string, side: string) => ({ ...Object.fromEntries(["Top", "Bottom"].flatMap((at) => [[`border${at}Width`, top], [`border${at}Style`, "solid"], [`border${at}Color`, "#cccccc"]])), ...Object.fromEntries(["Left", "Right"].flatMap((at) => [[`border${at}Width`, side], [`border${at}Style`, "solid"], [`border${at}Color`, "#cccccc"]])) });
    const rowBorder = { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: "#cccccc" };
    const border = (code: string, text: string) => new RegExp(`border: (\\{[^}]*\\}|"[^"]*")[^>]*>${text}<`).exec(code)?.[1];
    const three = ["A", "B", "C"].map((text) => ({ cells: [cellOf(text, { width: 100 })], height: 30 }));
    const { code, report } = fromDesign(builders(three, { border: sides("1px", "0px"), rowBorder }), { displayMode: "email" });
    expect(report).toEqual([]);
    expect(code).toContain('rowBorder: "1px solid #cccccc"');
    // The line between rows is the Table's; the first row's line above and the last's below are the cells'.
    expect(border(code, "A")).toBe('{ top: "1px solid #cccccc" }');
    expect(border(code, "B")).toBe('{ top: "1px solid #cccccc" }');
    expect(border(code, "C")).toBe('{ top: "1px solid #cccccc", bottom: "1px solid #cccccc" }');
    // One row: both lines.
    const one = fromDesign(builders(three.slice(0, 1), { border: sides("1px", "0px"), rowBorder }), { displayMode: "email" }).code;
    expect(border(one, "A")).toBe('{ top: "1px solid #cccccc", bottom: "1px solid #cccccc" }');
    // A line between rows with no color takes the content's words' color, and still leaves the cells their lines.
    const dark = { ...sides("1px", "0px"), borderTopColor: "#333333", borderBottomColor: "#333333" };
    const colored = fromDesign(builders(three, { border: dark, rowBorder: { borderTopWidth: "1px", borderTopStyle: "solid" }, contentColor: "#333333" }), { displayMode: "email" }).code;
    expect(border(colored, "A")).toBe('{ top: "1px solid #333333" }');
  });

  it("reads a px width with the builder's max width of 100% as both, which shrink in a narrower place, and drops what fills its place", () => {
    const one = [{ cells: [cellOf("A", { width: 100 })], height: 30 }];
    const tableStyle = (more: Values) => /<Table style=\{\{([^}]*)\}\}>/.exec(fromDesign(builders(one, more), { displayMode: "web" }).code)?.[1] ?? "";
    expect(tableStyle({ width: "500px", maxWidth: "100%" })).toContain('width: 500, maxWidth: "100%"');
    expect(tableStyle({ width: "80%", maxWidth: "100%" })).toContain('width: "80%"');
    expect(tableStyle({ width: "80%", maxWidth: "100%" })).not.toContain("maxWidth");
    expect(tableStyle({ width: "100%", maxWidth: "100%" })).not.toMatch(/width/i);
    // A Page's, so read, goes back to the builder as its table.
    const page = toDesign(<Page width={600}><Table style={{ width: 500, maxWidth: "100%" }}><TableRow><TableCell>A</TableCell></TableRow></Table></Page>);
    const back = fromDesign(JSON.parse(JSON.stringify(page.design)), { displayMode: "web" });
    expect(blocks(toDesign(back.element).design)[0].type).toBe("table");
  });

  it("reads a row's or a cell's id that starts with u_, as the builder's own do, as no id: the builder doesn't write it", () => {
    const { code, report } = fromDesign(builders([{ id: "u_row_9", cells: [cellOf("A", { width: 50, id: "u_content_x" }), cellOf("B", { width: 50, id: "total" })], height: 30 }]), { displayMode: "email" });
    expect(report).toEqual([]);
    expect(code).not.toContain("u_");
    expect(code).toContain('id="total"');
    const again = toDesign(fromDesign(builders([{ id: "u_row_9", cells: [cellOf("A", { width: 100, id: "u_content_x" })], height: 30 }]), { displayMode: "email" }).element);
    expect(again.report).toEqual([]);
    expect(blocks(again.design)[0].type).toBe("table");
  });

  it("says a Page's or a Document's Table draws the builder's border around the table and its edge cells' lines as one line, where its borders collapse", () => {
    const sides = (width: string, color: string) => Object.fromEntries(["Top", "Left", "Right", "Bottom"].flatMap((side) => [[`border${side}Width`, width], [`border${side}Style`, "solid"], [`border${side}Color`, color]]));
    const none = sides("0px", "#000000");
    const framed = (more: Values = {}) => builders([{ cells: [cellOf("A", { width: 100, border: { borderTopWidth: "2px", borderTopStyle: "solid", borderTopColor: "#ff0000" } })], height: 30 }], { border: none, tableBorder: sides("3px", "#000000"), ...more });
    const said = "rows[0].columns[0].contents[0]: the border around it and the lines of its cells at its edges are two lines in the builder's table, one in a Table whose borders collapse";
    expect(fromDesign(framed(), { displayMode: "web" }).report).toEqual([said]);
    expect(fromDesign(framed(), { displayMode: "document" }).report).toEqual([said]);
    // An Email's Table draws both, and so does one whose cells keep a line each.
    expect(fromDesign(framed(), { displayMode: "email" }).report).toEqual([]);
    expect(fromDesign(framed({ borderCollapse: "separate" }), { displayMode: "web" }).report).toEqual([]);
    // No line of a cell's at the table's edge: nothing to merge.
    expect(fromDesign(builders([{ cells: [cellOf("A", { width: 100 })], height: 30 }], { border: none, tableBorder: sides("3px", "#000000") }), { displayMode: "web" }).report).toEqual([]);
  });

  it("reads a header's or a footer's words with no line height of their own at the page's, as the builder draws them, not the content's", () => {
    // The builder's own table, from its palette: its header's and footer's cells have none (only its content has a field).
    const palette = (edit: (values: Values) => void = () => {}) => {
      const design = JSON.parse(JSON.stringify(toDesign(<Email>{table}</Email>).design));
      const content = blocks(design)[0];
      content.values = { ...JSON.parse(JSON.stringify(TableDefaults)), _meta: content.values._meta, enableFooter: true };
      content.values.table.footers[0].cells[0] = { ...content.values.table.rows[0].cells[0] };
      edit(content.values);
      return design;
    };
    // The builder's HTML draws them at its body's: 1.5 on a page, the browser's normal in an email and a document.
    for (const [mode, page] of [["email", '"normal"'], ["web", "1.5"], ["document", '"normal"']] as const) {
      const { code, report } = fromDesign(palette(), { displayMode: mode });
      expect(report).toEqual([]);
      expect(code.match(/<TableRow (header|footer) style=\{\{[^}]*lineHeight: ([^,}]+)/g)?.map((row) => row.replace(/.*lineHeight: /, ""))).toEqual([page, page]);
      expect(code).toContain("lineHeight: 1.4");
      expect(code.match(/lineHeight/g)).toHaveLength(3);
    }
    // A cell with one of its own beside one with none: each its own.
    const mixed = palette((values) => {
      const [first] = values.table.headers[0].cells;
      values.table.headers[0].cells[1] = { ...first, textJson: first.textJson.replace('"type":"extended-paragraph"', '"type":"extended-paragraph","style":"line-height:1.4"') };
    });
    expect(JSON.stringify(mixed)).toContain("line-height:1.4");
    const read = fromDesign(mixed, { displayMode: "email" }).code;
    expect(read).toMatch(/<TableRow header style=\{\{ backgroundColor: "#dddddd", height: 50 \}\}>\s*<TableCell style=\{\{[^}]*lineHeight: "normal" \}\}>Add header text<\/TableCell>\s*<TableCell style=\{\{ verticalAlign: "middle", border: "1px solid #cccccc" \}\}>Add header text/);
  });
});

describe("a link's window", () => {
  it("stays where a template gives no target, where the builder's default is a new one, and comes back with none", () => {
    const { design } = toDesign(<Email><Button href="https://example.com">Go</Button></Email>);
    expect(JSON.stringify(design)).toContain('"href":{"name":"web","values":{"href":"https://example.com","target":"_self"}}');
    expect(fromDesign(design, { displayMode: "email" }).code).toMatch(/href="https:\/\/example\.com"/);
  });
});

describe("a custom component that's a band of its own", () => {
  it("goes to the builder as an HTML block, where it's placed as it was", () => {
    const Hero = component({ type: "acme.Hero", label: "Hero", placement: "section", props: { title: prop.text({ label: "Title", required: true }) }, render: ({ title }) => <Section><Heading>{title}</Heading></Section> });
    const { design, report } = toDesign(<Email><Hero title="Launch" /></Email>);
    expect(JSON.stringify(design)).toContain("Launch");
    expect(report.join("\n")).toContain("HTML block");
  });

  it("goes as one in a root that places what it holds across it, which a band spans", () => {
    const Band = component({ type: "acme.Band", label: "Band", props: {}, render: () => <Section><Text>Band words</Text></Section> });
    for (const alignItems of ["start", "center", "end", "stretch"] as const) {
      for (const root of [<Email key="e" style={{ alignItems }}><Band /></Email>, <Page key="p" style={{ alignItems }}><Band /></Page>]) {
        const { design } = toDesign(root);
        expect(blocks(design).map((content) => content.type), alignItems).toEqual(["html"]);
        expect(String(blocks(design)[0].values.html), alignItems).toContain("Band words");
      }
    }
  });
});

describe("what the builder can't hold", () => {
  const said = (element: React.ReactElement) => toDesign(element).report.join("\n");

  it("keeps an Image in a run of text, as an HTML block of its own", () => {
    const { design, report } = toDesign(<Email><Text>Rated <Image src={{ src: "https://x.test/s.png", width: 80, height: 16 }} alt="five stars" /> by customers</Text></Email>);
    expect(report.join("\n")).toContain("an Image in a run of text");
    expect(JSON.stringify(design)).toContain("five stars");
  });

  it("keeps a text, a heading, a list, a link or a button with part of it hidden on phones or on desktops as an HTML block that still hides it, and says so", () => {
    const html = (design: any) => String(blocks(design)[0].values.html);
    const why = (tool: "text" | "button") => (tool === "button" ? "part of a button's label hidden on phones or on desktops isn't something the builder's button holds" : "part of a text hidden on phones or on desktops (words, a link, a list item) isn't something the builder's text holds");
    for (const [device, other] of [["mobile", "desktops"], ["desktop", "phones"]] as const) {
      const hidden = { [device]: true };
      const words = `on ${other} only`;
      const parts: Array<[string, React.ReactElement, "text" | "button"]> = [
        ["words in a Text", <Text key="t">Shown <Span hidden={hidden}>{words}</Span></Text>, "text"],
        ["a link in a Text", <Text key="t">Shown <Link href="https://x.test" hidden={hidden}>{words}</Link></Text>, "text"],
        ["words in a Heading", <Heading key="t">Shown <Span hidden={hidden}>{words}</Span></Heading>, "text"],
        ["a list item", <List key="t"><ListItem>Shown</ListItem><ListItem hidden={hidden}>{words}</ListItem></List>, "text"],
        ["words in a list item", <List key="t"><ListItem>Shown <Span hidden={hidden}>{words}</Span></ListItem></List>, "text"],
        ["words in a Link of its own", <Link key="t" href="https://x.test">Shown <Span hidden={hidden}>{words}</Span></Link>, "text"],
        ["words in a Button's label", <Button key="t" href="https://x.test">Shown <Span hidden={hidden}>{words}</Span></Button>, "button"],
      ];
      for (const [name, part, tool] of parts) {
        // On its own, and in a column narrower than its root (the first of two), where it's drawn at its own width:
        // it's hidden where its root hides things all the same, an Email's width and 20px (600px wide here), a Page's 480px.
        const places: Array<[string, (block: React.ReactElement) => React.ReactElement, string]> = [
          ["", (block) => block, "root.children[0]"],
          [" in a column", (block) => <Row><Column>{block}</Column><Column><Text>Beside it</Text></Column></Row>, "root.children[0].children[0].children[0]"],
        ];
        for (const [where, placed, path] of places) {
          for (const [root, rootName, phone] of [[<Email key="e">{placed(part)}</Email>, "Email", 620], [<Page key="p">{placed(part)}</Page>, "Page", 480]] as const) {
            const at = `${name} hidden on ${device}${where}, in a ${rootName}`;
            const { design, report } = toDesign(root);
            expect(blocks(design)[0].type, at).toEqual("html");
            expect(hidesOn(html(design), words, device, phone), at).toBe(true);
            expect(report, at).toEqual([`${path}: ${why(tool)}: it's an HTML block of its own markup in the builder (it can be moved; no tool edits it)`]);
          }
        }
      }
    }
    // The check reads where words are hidden: an HTML block's words shown everywhere aren't hidden anywhere.
    const shown = toDesign(<Email><Text>Rated <Image src={{ src: "https://x.test/s.png", width: 80, height: 16 }} alt="five stars" /> by customers</Text></Email>).design;
    expect([hidesOn(html(shown), "by customers", "mobile", 620), hidesOn(html(shown), "by customers", "desktop", 620)]).toEqual([false, false]);
    // And what's hidden is what holds them, not something before them.
    expect(hidesOn('<style>@media (max-width: 620px){.ehide1{display:none!important}}</style><p><span class="ehide1"></span>secret</p>', "secret", "mobile", 620)).toBe(false);
  });

  it("hides what a table holds where its Email does, in a column narrower than the Email", () => {
    const table = (
      <Table>
        <TableRow>
          <TableCell>Shown <Span hidden={{ mobile: true }}>on desktops only</Span></TableCell>
        </TableRow>
      </Table>
    );
    const { design } = toDesign(<Email width={640}><Row><Column>{table}</Column><Column><Text>Beside it</Text></Column></Row></Email>);
    expect(hidesOn(String(blocks(design)[0].values.html), "on desktops only", "mobile", 660)).toBe(true);
  });

  it("draws an HTML block as wide as its stack gives it, so a share of it the block takes is taken once", () => {
    for (const [root, name] of [[Email, "Email"], [Page, "Page"]] as const) {
      const Root = root as React.FC<{ width: number; children: React.ReactNode }>;
      const html = String(blocks(toDesign(<Root width={600}><Text style={{ width: "50%" }}>Shown <Span hidden={{ mobile: true }}>on desktops only</Span></Text></Root>).design)[0].values.html);
      // Half of the 600px the root gives it, as Elements draws it: in 600px, not in its own 300px.
      expect(html, name).toContain("max-width:600px");
      expect(html, name).toMatch(/width(="|:)50%/);
      expect(html, name).not.toContain("max-width:300px");
      // A Row's child is its cell, which it fills, as Elements draws it: its half is the Row's, taken already.
      const cell = String(blocks(toDesign(<Root width={600}><Row><Text style={{ width: "50%" }}>Shown <Span hidden={{ mobile: true }}>on desktops only</Span></Text><Text>Beside it</Text></Row></Root>).design)[0].values.html);
      expect(cell, name).toContain("max-width:300px");
      expect(cell, name).not.toContain("50%");
      // A Button there fills its cell too, as it does in a Row, not as wide as its label, as it would be in a stack.
      const button = String(blocks(toDesign(<Root width={600}><Row><Button href="https://x.test" style={{ width: "50%" }}>Buy <Span hidden={{ mobile: true }}>now</Span></Button><Text>Beside it</Text></Row></Root>).design)[0].values.html);
      expect(button, name).toMatch(name === "Email" ? /<table [^>]*width="100%"[^>]*><tr><td align="center" bgcolor/ : /<a [^>]*style="flex:1 1 0%;/);
      // Where its Row stays side by side on phones, its phone width is its cell's there, which a builder column has
      // none of: not taken again inside it, and said.
      const sideBySide = toDesign(<Root width={600}><Row stackOnMobile={false}><Text style={{ width: "50%", mobile: { width: "25%" } }}>Shown <Span hidden={{ mobile: true }}>on desktops only</Span></Text><Text>Beside it</Text></Row></Root>);
      const kept = String(blocks(sideBySide.design)[0].values.html);
      expect(kept, name).not.toMatch(/50%|25%/);
      expect(sideBySide.report, name).toContain("root.children[0].children[0]: the builder's column has no place for mobile.width: left out");
      // A phone limit is its own there, in its cell, as Elements draws it: kept, and not said.
      const limited = toDesign(<Root width={600}><Row stackOnMobile={false}><Text style={{ flex: 2, mobile: { maxWidth: 120 } }}>Shown <Span hidden={{ mobile: true }}>on desktops only</Span></Text><Text>Beside it</Text></Row></Root>);
      expect(String(blocks(limited.design)[0].values.html), name).toContain("max-width:120px!important");
      expect(limited.report.join("\n"), name).not.toContain("left out");
      // One that's a share: in an Email, of its cell, kept; in a Page, where it's its cell, of the Row: left out, and said.
      const share = toDesign(<Root width={600}><Row stackOnMobile={false}><Text style={{ mobile: { maxWidth: "50%" } }}>Shown <Span hidden={{ mobile: true }}>on desktops only</Span></Text><Text>Beside it</Text></Row></Root>);
      const shared = String(blocks(share.design)[0].values.html);
      if (name === "Email") {
        expect(shared).toContain("50%!important");
        expect(share.report.join("\n")).not.toContain("left out");
      } else {
        expect(shared).not.toContain("50%");
        expect(share.report).toContain("root.children[0].children[0]: the builder's column has no place for mobile.maxWidth: left out");
      }
      // Where its Row stacks on phones, they're its own there, in its full-width cell, as Elements draws it; a limit in
      // px is its own on desktop too, and one that's a share of the Row is the Row's.
      const stacking = toDesign(<Root width={600}><Row><Text style={{ maxWidth: "50%", mobile: { maxWidth: 80 } }}>Shown <Span hidden={{ mobile: true }}>on desktops only</Span></Text><Text>Beside it</Text></Row></Root>);
      const own = String(blocks(stacking.design)[0].values.html);
      expect(own, name).toContain("max-width:80px!important");
      expect(own, name).not.toContain("50%");
      expect(stacking.report.join("\n"), name).not.toContain("left out");
      // Your own element there is what it renders, which takes its share of the Row where it renders it: the Row's too,
      // and said where it's its phone width in a Row that stays side by side.
      const Half = component({ type: "acme.Half", label: "Half", props: {}, render: () => <Text style={{ width: "50%", mobile: { width: "25%" } }}>Half of the row</Text> });
      const custom = toDesign(<Root width={600}><Row stackOnMobile={false}><Half /><Text>Beside it</Text></Row></Root>);
      const drawn = String(blocks(custom.design)[0].values.html);
      expect(drawn, name).toContain("Half of the row");
      expect(drawn, name).toContain("max-width:300px");
      expect(drawn, name).not.toMatch(/50%|25%|max-width:150px/);
      expect(custom.report, name).toContain("root.children[0].children[0]: the builder's column has no place for mobile.width: left out");
    }
  });

  it("draws an HTML block in its root's direction", () => {
    const text = <Text>مرحبا <Span hidden={{ mobile: true }}>بالعالم</Span></Text>;
    const lockedHtml = (root: React.ReactElement) => String(blocks(toDesign(root).design)[0].values.html);
    const email = lockedHtml(<Email dir="rtl">{text}</Email>);
    expect(email).toMatch(/<div [^>]*dir="rtl"/);
    expect(email).toContain("text-align:right");
    expect(lockedHtml(<Page dir="rtl">{text}</Page>)).toContain("text-align:right");
  });

  it("switches an HTML block in a column to phones where its root does, and fills its column there", () => {
    const text = <Text style={{ mobile: { fontSize: 30 } }}>Shown <Span hidden={{ mobile: true }}>on desktops only</Span></Text>;
    const columns = <Row><Column>{text}</Column><Column><Text>Beside it</Text></Column></Row>;
    for (const [root, phone] of [[<Email key="e" width={600}>{columns}</Email>, 620], [<Page key="p" width={600}>{columns}</Page>, 480]] as const) {
      const html = String(blocks(toDesign(root).design)[0].values.html);
      const onPhones = [...html.matchAll(/@media \(([^)]*)\)\{((?:[^{}]*\{[^{}]*\})*)\}/g)].filter(([, query]) => query === `max-width: ${phone}px`).map(([, , rules]) => rules).join("");
      // Its phone size where its root's phone styles start, not at its own 300px.
      expect(onPhones, `${phone}`).toMatch(/\{font-size:30px!important/);
      expect(html, `${phone}`).not.toMatch(/@media \(max-width: 3\d\dpx\)/);
      // Its 300px content as wide as its column there, where the columns stack.
      const capped = /(?:<table|<div)[^>]*class="(\w+)"[^>]*style="(?:width:100%;)?max-width:300px/.exec(html)?.[1];
      expect(onPhones, `${phone}`).toContain(`.${capped}{max-width:none!important}`);
    }
    // In a column narrower than a page can be (100px), the box it's drawn in fills its column there too.
    for (const [Root, phone] of [[Email, 620], [Page, 480]] as const) {
      const R = Root as React.FC<{ width: number; children: React.ReactNode }>;
      const html = String(blocks(toDesign(<R width={600}><Row><Column style={{ width: 100 }}>{text}</Column><Column><Text>Beside it</Text></Column></Row></R>).design)[0].values.html);
      const onPhones = [...html.matchAll(/@media \(([^)]*)\)\{((?:[^{}]*\{[^{}]*\})*)\}/g)].filter(([, query]) => query === `max-width: ${phone}px`).map(([, , rules]) => rules).join("");
      const box = /class="(\w+)"[^>]*style="[^"]*width:100px/.exec(html)?.[1];
      expect(onPhones, `${phone}`).toMatch(new RegExp(`\\.${box}\\{width:100%!important`));
    }
  });

  it("places a block of its own width in its HTML block where its stack does, and not by a Row's alignItems, which is up and down", () => {
    const button = <Button href="https://x.test">Buy <Span hidden={{ mobile: true }}>now</Span></Button>;
    const lockedHtml = (root: React.ReactElement) => String(blocks(toDesign(root).design)[0].values.html);
    // As Elements places it: in an Email, a cell aligned to that side around it; in a Page, its align-self.
    expect(lockedHtml(<Email><Column style={{ alignItems: "end" }}>{button}</Column></Email>)).toContain('<td align="right">');
    expect(lockedHtml(<Page><Column style={{ alignItems: "center" }}>{button}</Column></Page>)).toMatch(/<a [^>]*style="align-self:center;/);
    expect(lockedHtml(<Page><Row style={{ alignItems: "center" }}>{button}<Text>Beside it</Text></Row></Page>)).not.toMatch(/align-self:center|align-items:center/);
    // A stack that starts what it holds, in a root that ends what it holds: its own place, not the root's.
    expect(lockedHtml(<Page style={{ alignItems: "end" }}><Column style={{ alignItems: "start" }}>{button}</Column></Page>)).toMatch(/<a [^>]*style="align-self:flex-start;/);
    expect(lockedHtml(<Email style={{ alignItems: "end" }}><Column style={{ alignItems: "start" }}>{button}</Column></Email>)).not.toContain('<td align="right">');
  });

  it("keeps a text hidden on phones or on desktops as a whole as the builder's text, hidden there", () => {
    const { design, report } = toDesign(<Email><Text hidden={{ mobile: true }}>Shown <Span style={{ fontWeight: 700 }}>on desktops</Span></Text></Email>);
    expect(blocks(design).map((content) => [content.type, content.values._override?.mobile?.hideMobile])).toEqual([["paragraph", true]]);
    expect(report).toEqual([]);
  });

  it("hides an HTML block where what it's drawn from is hidden, as the builder's block, so the space around it goes too", () => {
    for (const [name, hidden, key] of [["phones", { mobile: true }, "mobile.hideMobile"], ["desktops", { desktop: true }, "desktop.hideDesktop"]] as const) {
      const other = name === "phones" ? { desktop: true } : { mobile: true };
      // A custom element hidden where what it renders is.
      const Card = component({ type: "acme.HiddenCard", label: "Card", props: {}, render: () => <Text hidden={hidden}>A card</Text> });
      const parts: Array<[string, React.ReactElement]> = [
        ["Text", <Text key="t" hidden={hidden}>Shown <Span hidden={other}>at times</Span></Text>],
        ["Layer", <Layer key="l" hidden={hidden} style={{ height: 40 }}><Text>Over it</Text></Layer>],
        ["custom element", <Card key="c" />],
      ];
      for (const [what, part] of parts) {
        const { design } = toDesign(<Page style={{ gap: 24 }}><Text>Before</Text>{part}<Text>After</Text></Page>);
        const [, locked] = blocks(JSON.parse(JSON.stringify(design)));
        const [device, flag] = key.split(".");
        expect([locked.type, locked.values._override?.[device]?.[flag]], `${what} on ${name}`).toEqual(["html", true]);
        // Read back hidden there, the space before it with it.
        expect(JSON.stringify(collectTemplate(fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: "web" }).element).document!.root)).toContain(`"hidden":${JSON.stringify(hidden)}`);
      }
    }
  });

  it("says what it leaves out of text", () => {
    expect(said(<Email><List><ListItem style={{ color: "#654321" }}>a</ListItem></List></Email>)).toContain("list item");
    expect(said(<Email><Text>a <Span style={{ mobile: { fontSize: 20 } }}>b</Span></Text></Email>)).toContain("phone styles");
    expect(said(<Email><Text><Link href="#" attrs={{ "data-x": "1" }}>b</Link></Text></Email>)).toContain("other attributes");
    expect(said(<Email><Text><Link id="x" href="#">b</Link></Text></Email>)).toContain("id on part of its text");
  });

  it("says a Row's and a Section's border on phones, and a plain Column's phone values, are left out", () => {
    expect(said(<Email><Row style={{ mobile: { border: "1px solid #000" } }}><Column><Text>a</Text></Column></Row></Email>)).toContain("no border on phones");
    expect(said(<Email><Section style={{ mobile: { border: "1px solid #000" } }}><Text>a</Text></Section></Email>)).toContain("no border on phones");
    expect(said(<Email><Column><Column style={{ mobile: { padding: 4 } }}><Text>a</Text></Column></Column></Email>)).toContain("no phone values");
  });

  it("takes what it can: a header's background, a Column's corners and the ids of rows and columns", () => {
    const back = (element: React.ReactElement, displayMode: "email" | "document" = "email") => JSON.stringify(collectTemplate(fromDesign(JSON.parse(JSON.stringify(toDesign(element).design)), { displayMode }).element).document!.root);
    expect(back(<Document><PageHeader style={{ backgroundColor: "#123456" }}><Text>H</Text></PageHeader><Text>x</Text></Document>, "document")).toContain("#123456");
    expect(back(<Email><Column style={{ backgroundColor: "#eeeeee", borderRadius: { topLeft: 1, topRight: 2, bottomRight: 3, bottomLeft: 4 } }}><Text>a</Text></Column></Email>)).toContain('"topLeft":1');
    expect(back(<Email><Row id="plans"><Column id="left"><Text>a</Text></Column><Column><Text>b</Text></Column></Row></Email>)).toContain('"id":"left"');
    expect(back(<Email><Section id="pricing"><Text>a</Text></Section></Email>)).toContain('"id":"pricing"');
  });
});

describe("a design read back", () => {
  const read = (type: string, values: Record<string, unknown>, columnValues: Record<string, unknown> = {}) => {
    const { element, report } = fromDesign({ body: { values: {}, rows: [{ cells: [1], values: {}, columns: [{ values: columnValues, contents: [{ type, values }] }] }] } }, { displayMode: "email" });
    return { tree: JSON.stringify(collectTemplate(element).document!.root), report };
  };

  it("keeps a video's own picture", () => {
    expect(read("video", { video: { type: "vimeo", videoId: "12345", thumbnail: "https://i.vimeocdn.com/custom.jpg" } }).tree).toContain("custom.jpg");
  });

  it("keeps a social icon with no link, as Elements 0.2's components do", () => {
    expect(read("social", { icons: { iconType: "circle", icons: [{ name: "X", url: "" }, { name: "GitHub", url: "https://x.test" }] } }).tree).toContain('"name":"X"');
  });

  it("reads a button's corners, and says where it can't", () => {
    expect(read("button", { text: "Go", borderRadius: "21px 22px 23px 24px" }).tree).toContain('"topLeft":21');
    const percent = read("button", { text: "Go", borderRadius: "50%" });
    expect(percent.report.join("\n")).toContain("isn't one Elements draws");
  });

  it("reads a column's corners, its height, and what's hidden on phones", () => {
    expect(read("text", { text: "a" }, { backgroundColor: "#eeeeee", borderRadius: "1px 2px 3px 4px" }).tree).toContain('"bottomLeft":4');
    expect(read("text", { text: "a" }, { height: "120px" }).tree).toContain('"height":120');
    expect(read("text", { text: "a" }, { minWidth: "120px" }).tree).toContain('"minWidth":120');
    expect(read("text", { text: "a" }, { maxWidth: "200px", _override: { mobile: { maxWidth: "120px" } } }).tree).toContain('"mobile":{"maxWidth":120');
  });

  it("reads a document's margin of auto as its page size's, and a size it doesn't know as A4's, even one named like an object's own key", () => {
    const margin = (documentSize: string) => collectTemplate(fromDesign({ body: { values: { documentSize, documentMargin: "auto" }, rows: [] } }, { displayMode: "document" }).element).document!.root.props?.margin;
    // A5's margin is 48px, a Document's own: it sets none.
    expect(margin("A5")).toBeUndefined();
    for (const size of ["Letter", "B5", "constructor", "toString"]) expect(margin(size)).toEqual({ top: 96, right: 96, bottom: 96, left: 96 });
  });
});

describe("a page number", () => {
  it("says the editor's PDF prints its token, as the builder has no page numbers yet", () => {
    const { report } = toDesign(<Document><PageFooter><Text>Page <PageNumber /></Text></PageFooter><Text>x</Text></Document>);
    expect(report.join("\n")).toContain("the builder has no page numbers yet");
    expect(toDesign(<Document><Text>x</Text></Document>).report.join("\n")).not.toContain("page numbers");
  });
});

describe("a line height", () => {
  const field = (element: React.ReactElement) => blocks(toDesign(<Email>{element}</Email>).design)[0].values as { lineHeight: string; _override?: { mobile?: { lineHeight?: string } } };

  it("is a whole percentage in the builder's field, rounded up, as Chromium draws only a percentage's whole part", () => {
    expect(field(<Text style={{ fontSize: 13, lineHeight: "24px" }}>x</Text>).lineHeight).toBe("185%");
    expect(field(<Text style={{ fontSize: 14, lineHeight: 1.625 }}>x</Text>).lineHeight).toBe("163%");
    expect(field(<Text style={{ fontSize: 16, lineHeight: "24px" }}>x</Text>).lineHeight).toBe("150%");
  });

  it("is one on phones too", () => {
    expect(field(<Text style={{ mobile: { lineHeight: 1.625 } }}>x</Text>)._override?.mobile?.lineHeight).toBe("163%");
  });
});

describe("an Html block", () => {
  it("takes the text styles around it to the builder, whose HTML block has none", () => {
    const { design } = toDesign(<Email><Column style={{ textAlign: "center", color: "#123456", fontSize: 18 }}><Html html="<b>x</b>" /></Column></Email>);
    const html = blocks(design).find((block) => block.type === "html")!.values.html;
    expect(html).toContain("text-align:center");
    expect(html).toContain("color:#123456");
    expect(html).toContain("font-size:18px");
    expect(html).toContain("<b>x</b>");
  });

  it("says the default line height, which the builder's body doesn't give, and comes back without it", () => {
    const { design } = toDesign(<Email><Html html="<b>x</b>" /></Email>);
    expect(blocks(design).find((block) => block.type === "html")!.values.html).toBe('<div style="line-height:1.5"><b>x</b></div>');
    const back = collectTemplate(fromDesign(design, { displayMode: "email" }).element).document!.root;
    expect(JSON.stringify(back)).toContain('"html":"<b>x</b>"');
  });

  it("says a paragraph's margins going to the builder, whose stylesheet takes them away, and none coming from it", () => {
    const written = (html: string) => blocks(toDesign(<Email><Html html={html} /></Email>).design).find((block) => block.type === "html")!.values.html;
    expect(written('<p>a</p><p class="x">b</p>')).toContain('<p style=margin-top:1em;margin-bottom:1em>a</p><p style=margin-top:1em;margin-bottom:1em class="x">b</p>');
    expect(written('<p style="color:red">a</p>')).toContain('<p style="margin-top:1em;margin-bottom:1em;color:red">a</p>');
    expect(written('<p style="margin:5px">a</p><pre>b</pre><picture></picture>')).toContain('<p style="margin:5px">a</p><pre>b</pre><picture></picture>');
    const read = (html: string) => JSON.stringify(collectTemplate(fromDesign({ body: { rows: [{ cells: [1], columns: [{ contents: [{ type: "html", values: { html } }], values: {} }], values: {} }], values: {} } }, { displayMode: "email" }).element).document!.root);
    expect(read("<p>a</p><p/>")).toContain("<p style=margin:0>a</p><p style=margin:0 />");
    expect(read("<p style=\"margin-top:4px\">a</p>")).toContain('<p style=\\"margin:0;margin-top:4px\\">a</p>');
    expect(read("<p style=color:red>a</p>")).toContain("<p style=color:red>a</p>");
  });

  it("changes only a tag that is a paragraph, and adds nothing that ends a value", () => {
    // Text in an attribute, a comment, a script, or after a tag that never closes stays as it is.
    for (const html of [
      '<img src="x" title="<p onerror=alert(1)>">',
      "<img src='x' title='<p onerror=alert(1)>'>",
      "<img alt=<p/onerror=alert(1)>",
      '<img title="<p onerror=alert(1)>',
      "<!-- <p onerror=alert(1)> --><script>var p = '<p>';</script><style>p{}</style><textarea><p></textarea>",
    ]) {
      expect(withParagraphMargin(html, "margin:0")).toBe(html);
    }
    // A paragraph after them is still one.
    expect(withParagraphMargin('<img title="<p>"><!-- <p> --><p>x</p>', "margin:0")).toBe('<img title="<p>"><!-- <p> --><p style=margin:0>x</p>');
  });

  it("gives its margins before a design's markup is sanitized, so what's sanitized is what's drawn", () => {
    const markup = '<img src="x" title="<p onerror=alert(1)>"><p>a</p>';
    // An HTML block, and text kept as its markup (a paragraph with a class of its own).
    for (const block of [{ type: "html", values: { html: markup } }, { type: "text", values: { text: `<p class="c">b</p>${markup}` } }]) {
      const given: string[] = [];
      const toSafeHtml = (html: string) => (given.push(html), html.replace(/onerror=[^\s>]*/g, ""));
      const design = { body: { rows: [{ cells: [1], columns: [{ contents: [block], values: {} }], values: {} }], values: {} } };
      const root = JSON.stringify(collectTemplate(fromDesign(design, { displayMode: "email", toSafeHtml }).element).document!.root);
      expect(given.some((html) => html.includes("<p style=margin:0>a</p>"))).toBe(true);
      expect(root).toContain("<p style=margin:0>a</p>");
      expect(root).not.toContain("onerror");
    }
  });

  it("keeps markup that only starts and ends like that wrapper", () => {
    const markup = '<div style="line-height:1.5">a</div><div>b</div>';
    const design = { body: { rows: [{ cells: [1], columns: [{ contents: [{ type: "html", values: { html: markup } }], values: {} }], values: {} }], values: {} } };
    const back = collectTemplate(fromDesign(design, { displayMode: "email" }).element).document!.root;
    expect(JSON.stringify(back)).toContain(JSON.stringify(markup).slice(1, -1));
  });
});

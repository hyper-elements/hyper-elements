/** toDesign(): a template as the builder's design JSON, every block a tool where one shows it, and what it can't hold said. */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Button, Canvas, Column, component, defineElement, Document, Email, Grid, Heading, Html, Image, Layer, LineBreak, Link, List, ListItem, Page, PageBreak, PageFooter, PageHeader, PageNumber, Text, prop, Rect, Row, Span, Section, Svg, Table, TableCell, TableRow } from "../primitives";
import { airbnb, stripe } from "../primitives/testing/codemod-examples";
import { collectTemplate } from "../primitives/collect";
import { ZERO } from "./columns";
import { faceWeights } from "./fonts";
import { lockedHtml } from "./locked";
import { withParagraphMargin } from "./text";
import { fromDesign, toDesign } from "./index";
import { textJsonHtml } from "./text-json";
import { invoice, lineItems } from "./testing/templates";
import { TableDefaults } from "./tool-defaults";

type Values = Record<string, any>;
const blocks = (design: any): Array<{ type: string; values: Values }> => design.body.rows.flatMap((row: any) => row.columns.flatMap((column: any) => column.contents));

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

  describe("an Email's pictures", () => {
    // A drawer never called: toDesign() names each picture's file, render() draws it.
    const draw = { key: "k", suffix: "2x", extension: "png" as const, contentType: "image/png" as const, draw: async () => ({ bytes: Uint8Array.of(1), diagnostics: [] }) };
    const assets = { baseUrl: "https://cdn.example.com/email/", draw };
    const launch = (
      <Email>
        <Text>Tonight</Text>
        <Link href="https://example.com/launch">
          <Canvas width={300} height={100} alt="Launch night" style={{ backgroundColor: "#1e1b4b" }}>
            <Text>Launch night</Text>
          </Canvas>
        </Link>
        <Svg width={40} height={20} title="The moon">
          <Rect width={40} height={20} style={{ fill: "#1e1b4b" }} />
        </Svg>
      </Email>
    );

    it("go to the builder as images of the files render() returns, at their size, linked where they're in a Link", async () => {
      const { design, report } = toDesign(launch, { assets });
      const { files, html } = await (await import("../primitives")).render(launch, { assets });
      const images = blocks(design).filter((content) => content.type === "image");
      // The same files: the builder's images link to what render() wrote and returned.
      expect(images.map((image) => (image.values.src as { url: string }).url)).toEqual(files!.map((file) => `${assets.baseUrl}${file.name}`));
      for (const file of files!) expect(html).toContain(`${assets.baseUrl}${file.name}`);
      expect(images.map((image) => [(image.values.src as { width: number }).width, (image.values.src as { height: number }).height, image.values.altText])).toEqual([
        [300, 100, "Launch night"],
        [40, 20, "The moon"],
      ]);
      expect((images[0]!.values.action as { values: { href: string } }).values.href).toBe("https://example.com/launch");
      expect(report.filter((line) => line.includes("is a picture")).map((line) => line.split(":")[0])).toEqual(["root.children[1].children[0]", "root.children[2]"]);
    });

    it("are sized as a share of the column the builder puts them in", () => {
      const badge = (fill: string) => (
        <Svg width={24} height={24}>
          <Rect width={24} height={24} style={{ fill }} />
        </Svg>
      );
      const shares = (email: React.ReactElement) => blocks(toDesign(email, { assets }).design).filter((content) => content.type === "image").map((image) => (image.values.src as { maxWidth: string }).maxWidth);
      // A Row's child is its own column, 24px inside: all of it, not 24px of the Row's 600.
      expect(shares(<Email><Row style={{ gap: 8 }}>{badge("#00aa00")}<Text>Verified</Text></Row></Email>)).toEqual(["100%"]);
      // In a Column of the Row, its share of the Column (296px inside, the gap's half at its side).
      expect(shares(<Email><Row style={{ gap: 8 }}><Column>{badge("#0000aa")}</Column><Column><Text>Verified</Text></Column></Row></Email>)).toEqual(["8.11%"]);
      // A Row with room free: the builder's column fills it.
      expect(shares(<Email><Row>{badge("#00aa00")}</Row></Email>)).toEqual(["4%"]);
    });

    it("link the same files with a baseUrl written without its last slash", async () => {
      const bare = { ...assets, baseUrl: "https://cdn.example.com/email" };
      const { files } = await (await import("../primitives")).render(launch, { assets: bare });
      const images = blocks(toDesign(launch, { assets: bare }).design).filter((content) => content.type === "image");
      expect(images.map((image) => (image.values.src as { url: string }).url)).toEqual(files!.map((file) => `https://cdn.example.com/email/${file.name}`));
      // In a block kept as HTML (a box in a column), its Image links the file at the same URL.
      const boxed = (
        <Email>
          <Row>
            <Column>
              <Column style={{ backgroundColor: "#eeeeee" }}>
                <Svg width={40} height={20}>
                  <Rect width={40} height={20} style={{ fill: "#1e1b4b" }} />
                </Svg>
              </Column>
            </Column>
          </Row>
        </Email>
      );
      const [file] = (await (await import("../primitives")).render(boxed, { assets: bare })).files!;
      const html = blocks(toDesign(boxed, { assets: bare }).design).filter((content) => content.type === "html").map((content) => String(content.values.html));
      expect(html).toHaveLength(1);
      expect([...html[0]!.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1])).toEqual([`https://cdn.example.com/email/${file!.name}`]);
    });

    it("need the assets render() takes, and say so", () => {
      expect(() => toDesign(launch)).toThrow("toDesign(email, { assets }) with the assets render() takes");
      expect(() => toDesign(launch, { assets: { baseUrl: "cdn", draw } })).toThrow("assets.baseUrl");
      expect(() => toDesign(launch, { assets: { baseUrl: "https://999.999.999.999/a", draw } })).toThrow("assets.baseUrl");
    });

    it("in a block the builder holds as HTML (a custom element's) link the files render() returns", async () => {
      const Promo = defineElement({
        type: "acme.Promo",
        label: "Promo",
        props: { title: prop.text({ label: "Title", required: true }) },
        render: ({ title }) => (
          <Column>
            <Canvas width={300} height={100} alt={title} style={{ backgroundColor: "#1e1b4b" }}>
              <Text>{title}</Text>
            </Canvas>
            <Canvas width={200} height={50} alt="Second" style={{ backgroundColor: "#000000" }}>
              <Text>Second</Text>
            </Canvas>
          </Column>
        ),
      });
      // In a Section with its own text color and font, which the block drawn on its own has around it otherwise.
      const email = (
        <Email lang="fr">
          <Section style={{ color: "#ff0000", fontFamily: "Georgia, serif" }}>
            <Promo title="Sale" />
          </Section>
        </Email>
      );
      const { files } = await (await import("../primitives")).render(email, { assets });
      const { design } = toDesign(email, { assets });
      const html = blocks(design).filter((content) => content.type === "html").map((content) => String(content.values.html)).join("");
      const linked = [...html.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1]);
      expect(linked).toEqual(files!.map((file) => `${assets.baseUrl}${file.name}`));
    });

    it("in a block the builder draws as HTML for its own reasons (a Layer, a box in a column) link the files render() returns", async () => {
      const card = (
        <Canvas width={300} height={100} alt="Launch night" style={{ backgroundColor: "#1e1b4b" }}>
          <Text>Launch night</Text>
        </Canvas>
      );
      for (const email of [
        <Email>
          <Layer>
            <Image src={{ src: "https://img.example.com/bg.png", width: 600, height: 200 }} alt="" />
            {card}
          </Layer>
        </Email>,
        <Email>
          <Row>
            <Column>
              <Column style={{ backgroundColor: "#eeeeee", padding: 10 }}>{card}</Column>
            </Column>
            <Column>
              <Text>Beside</Text>
            </Column>
          </Row>
        </Email>,
      ]) {
        const { files } = await (await import("../primitives")).render(email, { assets });
        const html = blocks(toDesign(email, { assets }).design).filter((content) => content.type === "html").map((content) => String(content.values.html)).join("");
        expect([...html.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1]).filter((src) => src!.startsWith(assets.baseUrl))).toEqual(files!.map((file) => `${assets.baseUrl}${file.name}`));
      }
    });

    it("link the files render() returns under a baseUrl with an & in it, in a block drawn as HTML too", async () => {
      const Logo = defineElement({
        type: "acme.Logo",
        label: "Logo",
        props: {},
        render: () => (
          <Canvas width={20} height={20} alt="Acme">
            <Text>A</Text>
          </Canvas>
        ),
      });
      // (Its text's language is the picture's, which the block drawn on its own doesn't have: its file is named otherwise there.)
      const email = (
        <Email lang="en">
          <Logo />
        </Email>
      );
      const amp = { ...assets, baseUrl: "https://cdn.example.com/R&D/" };
      const { files, html } = await (await import("../primitives")).render(email, { assets: amp });
      // The HTML writes the & as &amp;: the builder's block links the same file.
      expect(html).toContain(`src="https://cdn.example.com/R&amp;D/${files![0]!.name}"`);
      expect(JSON.stringify(toDesign(email, { assets: amp }).design)).toContain(`https://cdn.example.com/R&amp;D/${files![0]!.name}`);
    });

    it("in a block drawn as HTML link each its own file, the one render() returns for it there", async () => {
      // Two pictures in a custom element, its block drawn on its own: each named otherwise there (no language for its text).
      const Badges = defineElement({
        type: "acme.Badges",
        label: "Badges",
        props: {},
        render: () => (
          <Column>
            <Canvas width={20} height={20} alt="A">
              <Text>A</Text>
            </Canvas>
            <Column style={{ padding: 4 }}>
              <Canvas width={30} height={20} alt="B">
                <Text>B</Text>
              </Canvas>
            </Column>
          </Column>
        ),
      });
      const email = (
        <Email lang="en">
          <Badges />
        </Email>
      );
      const { files } = await (await import("../primitives")).render(email, { assets });
      expect(files!.map((file) => file.width)).toEqual([20, 30]);
      const html = blocks(toDesign(email, { assets }).design).filter((content) => content.type === "html").map((content) => String(content.values.html)).join("");
      expect([...html.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1])).toEqual(files!.map((file) => `${assets.baseUrl}${file.name}`));
    });

    it("in a block drawn as HTML link each its own file where its Row's direction isn't its Email's", async () => {
      // One takes its Row's ltr, the other is rtl as the Email is (both centered, so only their direction differs): two
      // files, which the block, drawn in its place's direction, links each its own.
      const Arrows = defineElement({
        type: "acme.Arrows",
        label: "Arrows",
        props: {},
        render: () => (
          <Column>
            <Canvas width={120} height={40} alt="Previous" style={{ textAlign: "center" }}>
              <Text>Previous</Text>
            </Canvas>
            <Canvas width={120} height={40} dir="rtl" alt="Previous" style={{ textAlign: "center" }}>
              <Text>Previous</Text>
            </Canvas>
          </Column>
        ),
      });
      const email = (
        <Email dir="rtl">
          <Row dir="ltr">
            <Arrows />
            <Column>
              <Text>Beside</Text>
            </Column>
          </Row>
        </Email>
      );
      const { files } = await (await import("../primitives")).render(email, { assets });
      expect(files!.length).toBe(2);
      const html = blocks(toDesign(email, { assets }).design).filter((content) => content.type === "html").map((content) => String(content.values.html)).join("");
      expect([...html.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1])).toEqual(files!.map((file) => `${assets.baseUrl}${file.name}`));
    });

    it("in a block drawn as HTML link each its own file where its Row keeps the Email's alignment in its own direction", async () => {
      // An ltr Row that keeps the rtl Email's right alignment: one Canvas takes it, the other is left-aligned, two files.
      const Cards = defineElement({
        type: "acme.Cards",
        label: "Cards",
        props: {},
        render: () => (
          <Column>
            <Canvas width={120} height={40} alt="Previous">
              <Text>Previous</Text>
            </Canvas>
            <Canvas width={120} height={40} alt="Previous" style={{ textAlign: "left" }}>
              <Text>Previous</Text>
            </Canvas>
          </Column>
        ),
      });
      const email = (
        <Email dir="rtl">
          <Row dir="ltr" style={{ textAlign: "right" }}>
            <Cards />
            <Column>
              <Text>Beside</Text>
            </Column>
          </Row>
        </Email>
      );
      const { files } = await (await import("../primitives")).render(email, { assets });
      expect(files!.length).toBe(2);
      const html = blocks(toDesign(email, { assets }).design).filter((content) => content.type === "html").map((content) => String(content.values.html)).join("");
      expect([...html.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1])).toEqual(files!.map((file) => `${assets.baseUrl}${file.name}`));
    });

    it("in a block drawn as HTML link the template's file at each place, though drawn alike there", () => {
      // Two Canvases alike in the block drawn on its own, two files in the template's render: each links its place's.
      const canvas = { type: "Canvas", props: { width: 120, height: 40 }, children: [{ type: "Text", children: ["Previous"] }] };
      const pictures = ["one-2x.png", "two-2x.png"].map((name, i) => ({ name, laidOut: `root.children[0].children[${i}]`, width: 120, height: 40 }));
      const { values } = lockedHtml({ type: "Column", children: [canvas, canvas] }, 300, { type: "Email", children: [] }, undefined, ZERO, {}, { assets, at: "root.children[0]", pictures });
      expect([...String(values.html).matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1])).toEqual([`${assets.baseUrl}one-2x.png`, `${assets.baseUrl}two-2x.png`]);
    });

    it("in custom elements in a Grid link the files render() returns, each its own", async () => {
      // A Grid's cells are its Rows' as laid out: the builder finds each card's picture by its place there.
      const Card = defineElement({
        type: "acme.PictureCard",
        label: "Picture card",
        props: { title: prop.text({ label: "Title", required: true }) },
        render: ({ title }) => (
          <Column>
            <Canvas width={250} height={100} alt={title} style={{ backgroundColor: "#1e1b4b" }}>
              <Text>{title}</Text>
            </Canvas>
            <Text>Below</Text>
          </Column>
        ),
      });
      const email = (
        <Email lang="en">
          <Grid columns={2}>
            <Card title="One" />
            <Card title="Two" />
            <Card title="Three" />
          </Grid>
        </Email>
      );
      const { files } = await (await import("../primitives")).render(email, { assets });
      expect(files!.length).toBe(3);
      const html = blocks(toDesign(email, { assets }).design).filter((content) => content.type === "html").map((content) => String(content.values.html)).join("");
      expect([...html.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1])).toEqual(files!.map((file) => `${assets.baseUrl}${file.name}`));
    });

    it("of no size are nothing in the builder, where they are and in a Section", () => {
      const { design } = toDesign(
        <Email>
          <Svg width={0} height={20} />
          <Text>After</Text>
        </Email>
      );
      expect(blocks(design).map((content) => content.type)).toEqual(["paragraph"]);
      // In a Section, between two blocks: no row of its own, and the block after it is the Text it is.
      const inSection = toDesign(
        <Email>
          <Section>
            <Text>Before</Text>
            <Svg width={0} height={20} />
            <Text>After</Text>
          </Section>
        </Email>
      ).design;
      expect(inSection.body.rows.map((row: any) => row.columns.flatMap((c: any) => c.contents.map((x: any) => x.type)))).toEqual([["paragraph", "paragraph"]]);
      expect(JSON.stringify(inSection)).toContain("After");
    });

    it("come back from the builder as images", () => {
      const { design } = toDesign(launch, { assets });
      const { element } = fromDesign(design);
      const types: string[] = [];
      const walk = (node: { type: string; children?: unknown[] }) => {
        types.push(node.type);
        for (const child of node.children ?? []) if (child && typeof child === "object") walk(child as never);
      };
      walk(collectTemplate(element).document!.root as never);
      expect(types.filter((type) => type === "Image").length).toBe(2);
      expect(types).not.toContain("Canvas");
    });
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

  it("says what a Document's HTML blocks lose, which the builder's document mode doesn't draw", () => {
    const missing = "the builder's document mode keeps it but doesn't draw or export it, so what's in it isn't in the builder's PDF";
    const layer = (
      <Layer>
        <Image src={{ src: "https://x.test/a.png", width: 600, height: 200 }} alt="" />
        <Text>Over</Text>
      </Layer>
    );
    expect(toDesign(<Document>{layer}</Document>).report.join("\n")).toContain(missing);
    expect(toDesign(<Document><Html html="<p>Words</p>" /></Document>).report.join("\n")).toContain(missing);
    expect(toDesign(<Email>{layer}</Email>).report.join("\n")).toContain("it can be moved, not edited");
    expect(toDesign(<Email><Html html="<p>Words</p>" /></Email>).report).toEqual([]);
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
    expect(toDesign(<Email>{blank}</Email>).report).toEqual(["root.children[0]: the builder's table doesn't draw it as it is (an empty cell, a line tall in the builder's): it's an HTML block of its own markup in the builder (it can be moved, not edited)"]);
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
      "root.children[0]: the builder's table doesn't draw it as it is (a cell across more than 1000 columns): it's an HTML block of its own markup in the builder (it can be moved, not edited)",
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
    ).toEqual(["root.children[0].children[0]: the builder's table doesn't draw it as it is (a width, away from the left of its place): it's an HTML block of its own markup in the builder (it can be moved, not edited)"]);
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
      "root.children[0].children[0]: the builder's table doesn't draw it as it is (a half-transparent background): it's an HTML block of its own markup in the builder (it can be moved, not edited)",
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
      "root.children[0].children[0]: the builder's table doesn't draw it as it is (a half-transparent background): it's an HTML block of its own markup in the builder (it can be moved, not edited)",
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
      "root.children[0]: the builder's table doesn't draw it as it is (a border around it that collapses with its cells' lines): it's an HTML block of its own markup in the builder (it can be moved, not edited)",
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
          "root.children[0].children[0]: the builder's table doesn't draw it as it is (a width, away from the left of its place): it's an HTML block of its own markup in the builder (it can be moved, not edited)",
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
        "root.children[0]: the builder's table doesn't draw it as it is (a width wider than its place): it's an HTML block of its own markup in the builder (it can be moved, not edited)",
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
      expect(report, String(width)).toEqual(["root.children[0]: the builder's table doesn't draw it as it is (a px width with no max width): it's an HTML block of its own markup in the builder (it can be moved, not edited)"]);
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
        expect(report, why).toEqual([`root.children[0]: the builder's table doesn't draw it as it is (${why}): it's an HTML block of its own markup in the builder (it can be moved, not edited)`]);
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
        expect(report).toEqual(["root.children[0]: a table row, cell or words in a cell hidden on phones or on desktops isn't something the builder's table holds: it's an HTML block of its own markup in the builder (it can be moved, not edited)"]);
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
            expect(report, at).toEqual([`${path}: ${why(tool)}: it's an HTML block of its own markup in the builder (it can be moved, not edited)`]);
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

  it("draws an HTML block in the direction its place gives it, aligned as it is there", () => {
    // In an ltr Row of an rtl Email: left to right, its words at the left, or at the right where the Row keeps them there.
    const text = <Text>Hello <Span hidden={{ mobile: true }}>world</Span></Text>;
    const words = (row: React.ReactElement) => String(blocks(toDesign(<Email dir="rtl">{row}</Email>).design)[0].values.html);
    const ltr = words(
      <Row dir="ltr">
        {text}
        <Text>Beside it</Text>
      </Row>
    );
    expect(ltr).toMatch(/<div [^>]*dir="ltr"/);
    expect(ltr).toMatch(/<p [^>]*text-align:left/);
    const right = words(
      <Row dir="ltr" style={{ textAlign: "right" }}>
        {text}
        <Text>Beside it</Text>
      </Row>
    );
    expect(right).toMatch(/<p [^>]*text-align:right/);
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
      const capped = /(?:<table|<main)[^>]*class="(\w+)"[^>]*style="(?:width:100%;)?max-width:300px/.exec(html)?.[1];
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
  /** A Document's design with its footer's block the builder's Page Number block of these values. */
  const footed = (values: Values) => {
    const { design } = toDesign(<Document><PageFooter><Text>footer</Text></PageFooter><Text>x</Text></Document>);
    const copy = JSON.parse(JSON.stringify(design));
    copy.body.footers[0].columns[0].contents[0] = { type: "page_number", values };
    return copy;
  };

  it("goes to the builder as its tokens, which a document's PDF prints, with nothing to say about them", () => {
    const { design, report } = toDesign(<Document><PageFooter><Text>Page <PageNumber /> of <PageNumber total /></Text></PageFooter><Text>x</Text></Document>);
    // Only what the builder says of every Document's page and footer on some plans.
    expect(report).toEqual([expect.stringMatching(/^root: the page \(/), expect.stringMatching(/^root: its footer: /)]);
    expect(textJsonHtml((design.body as any).footers[0].columns[0].contents[0].values.textJson).html).toContain(">Page {{page_number}} of {{page_count}}<");
  });

  it("is read from the builder's Page Number block as a Text of PageNumbers, in the block's styles", () => {
    const { code, report } = fromDesign(footed({ text: "Page {{page_number}} of {{page_count}}", fontSize: "11px", textAlign: "right", color: "#666666", containerPadding: "4px" }), { displayMode: "document" });
    expect(report).toEqual([]);
    expect(code).toMatch(/<PageFooter>[\s\S]*\{"Page "\}<PageNumber \/>\{" of "\}<PageNumber total \/>[\s\S]*<\/PageFooter>/);
    expect(code).toContain("fontSize: 11");
    expect(code).toContain('textAlign: "right"');
    expect(code).toContain('color: "#666666"');
  });

  it("makes a design with no mode given a Document where its body has one, with no header, footer or page break", () => {
    const { design } = toDesign(<Document><Text>Report</Text><Text>x</Text></Document>);
    const copy = JSON.parse(JSON.stringify(design));
    delete copy.body.headers;
    delete copy.body.footers;
    copy.body.rows[0].columns[0].contents[0] = { type: "page_number", values: { text: "Page {{page_number}} of {{page_count}}" } };
    const { code, report } = fromDesign(copy);
    expect(report).toEqual([]);
    expect(code).toMatch(/<Document[ >]/);
    expect(code).toContain('{"Page "}<PageNumber />{" of "}<PageNumber total />');
    expect(code).not.toContain("MergeTag");
  });

  it("is read with the block's own line where it has no text, and its text kept as text", () => {
    expect(fromDesign(footed({}), { displayMode: "document" }).code).toContain('{"Page "}<PageNumber />{" of "}<PageNumber total />');
    const { code, report } = fromDesign(footed({ text: "<b>{{page_number}}</b> & co" }), { displayMode: "document" });
    expect(report).toEqual([]);
    expect(code).toContain('{"<b>"}<PageNumber />{"</b> & co"}');
  });
});

describe("the parts of a design read back", () => {
  /** A Document's design with a header, a band of two columns, a table, a page break and a footer. */
  const designed = () => {
    const { design } = toDesign(
      <Document>
        <PageHeader><Text>Acme</Text></PageHeader>
        <Heading>Report</Heading>
        <Text>Intro</Text>
        <Section style={{ backgroundColor: "#eeeeff" }}>
          <Row><Column><Text>Left</Text></Column><Column><Text>Right</Text></Column></Row>
        </Section>
        <Table>
          <TableRow header><TableCell>Name</TableCell></TableRow>
          <TableRow><TableCell>One</TableCell></TableRow>
          <TableRow><TableCell>Two</TableCell></TableRow>
        </Table>
        <PageBreak />
        <Text>After</Text>
        <PageFooter><Text>Thanks</Text></PageFooter>
      </Document>,
    );
    return JSON.parse(JSON.stringify(design));
  };
  /** Each node of the template read back, by its path, as its type: where a part's path points. */
  const types = (element: React.ReactElement) => {
    const out: Record<string, string> = {};
    const visit = (node: any, path: string) => {
      out[path] = node.type;
      node.children?.forEach((child: any, i: number) => typeof child !== "string" && visit(child, `${path}.children[${i}]`));
    };
    collectTemplate(element).document!.root.children?.forEach((child: any, i: number) => typeof child !== "string" && visit(child, `root.children[${i}]`));
    return out;
  };

  it("names each node's part of the design and its id there, by the node's path", () => {
    const { element, parts, report } = fromDesign(designed(), { displayMode: "document" });
    expect(report).toEqual([]);
    const at = types(element);
    const part = (path: string) => ({ type: at[path], ...parts[path] });
    expect(part("root.children[0]")).toEqual({ type: "PageHeader", at: "headers" });
    expect(part("root.children[0].children[0].children[0]")).toEqual({ type: "Text", at: "headers[0].columns[0].contents[0]", id: "u_content_paragraph_5" });
    expect(part("root.children[1]")).toEqual({ type: "Heading", at: "rows[0].columns[0].contents[0]", id: "u_content_heading_1" });
    expect(part("root.children[2]")).toEqual({ type: "Text", at: "rows[0].columns[0].contents[1]", id: "u_content_paragraph_1" });
    // The band and its Row are the row; each Column its column, each block in it its block.
    expect(part("root.children[3]")).toEqual({ type: "Section", at: "rows[1]", id: "u_row_2" });
    expect(part("root.children[3].children[0]")).toEqual({ type: "Row", at: "rows[1]", id: "u_row_2" });
    expect(part("root.children[3].children[0].children[1]")).toEqual({ type: "Column", at: "rows[1].columns[1]", id: "u_column_3" });
    expect(part("root.children[3].children[0].children[1].children[0]")).toEqual({ type: "Text", at: "rows[1].columns[1].contents[0]", id: "u_content_paragraph_3" });
    // A table's rows are its header's and its rows, as the design holds them; a cell is its row's.
    expect(part("root.children[4]")).toEqual({ type: "Table", at: "rows[2].columns[0].contents[0]", id: "u_content_table_1" });
    expect(part("root.children[4].children[0]")).toEqual({ type: "TableRow", at: "rows[2].columns[0].contents[0].values.table.headers[0]" });
    expect(part("root.children[4].children[2]")).toEqual({ type: "TableRow", at: "rows[2].columns[0].contents[0].values.table.rows[1]" });
    expect(part("root.children[4].children[2].children[0]")).toEqual({ type: "TableCell", at: "rows[2].columns[0].contents[0].values.table.rows[1]" });
    expect(part("root.children[5]")).toEqual({ type: "PageBreak", at: "rows[3].columns[0].contents[0]", id: "u_content_page_break_1" });
    expect(part("root.children[6]")).toEqual({ type: "Text", at: "rows[4].columns[0].contents[0]", id: "u_content_paragraph_4" });
    // Every node but the root's parts has one.
    expect(Object.keys(parts).sort()).toEqual(Object.keys(at).sort());
  });

  it("names the parts of the template as it's returned: a page break kept in its row, a row of only space, ids made unique", () => {
    const design = designed();
    // A column of a block, a page break and a block; and a row of nothing but its padding.
    design.body.rows[0].columns[0].contents.splice(1, 0, { type: "page_break", values: { _meta: { htmlID: "u_content_page_break_9" } } });
    design.body.rows.push({ cells: [1], values: { padding: "24px", _meta: { htmlID: "u_row_9" } }, columns: [{ values: {}, contents: [] }] });
    // Two blocks with the same id of their own: the second is made unique in the template, and keeps the design's.
    design.body.rows[0].columns[0].contents[0].values._meta.htmlID = "intro";
    design.body.rows[4].columns[0].contents[0].values._meta.htmlID = "intro";
    const { element, parts } = fromDesign(design, { displayMode: "document" });
    const root = collectTemplate(element).document!.root;
    const at = types(element);
    expect(parts["root.children[1]"]).toEqual({ at: "rows[0].columns[0].contents[0]", id: "intro" });
    expect(at["root.children[2]"]).toBe("PageBreak");
    expect(parts["root.children[2]"]).toEqual({ at: "rows[0].columns[0].contents[1]", id: "u_content_page_break_9" });
    expect(parts["root.children[3]"]).toEqual({ at: "rows[0].columns[0].contents[2]", id: "u_content_paragraph_1" });
    const after = root.children!.findIndex((child) => typeof child !== "string" && child.id === "intro-2");
    expect(parts[`root.children[${after}]`]).toEqual({ at: "rows[4].columns[0].contents[0]", id: "intro" });
    expect(at[`root.children[${after + 1}]`]).toBe("Column");
    expect(parts[`root.children[${after + 1}]`]).toEqual({ at: "rows[5]", id: "u_row_9" });
  });

  it("names a block's part on what's left of it where a link Elements won't write is taken off it", () => {
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const image = { type: "image", values: { _meta: { htmlID: "u_content_image_1" }, src: { url: png, width: 40, height: 40 }, action: { name: "web", values: { href: " ", target: "_self" } }, containerPadding: "0px", textAlign: "left" } };
    const { element, parts, report } = fromDesign({ body: { values: {}, rows: [{ cells: [1], values: {}, columns: [{ values: {}, contents: [image] }] }] } }, { displayMode: "document" });
    expect(report.join("\n")).toContain("what it holds without it");
    expect(types(element)["root.children[0]"]).toBe("Image");
    expect(parts["root.children[0]"]).toEqual({ at: "rows[0].columns[0].contents[0]", id: "u_content_image_1" });
  });

  it("names a table's rows as the builder loads it: a table saved without its table value has the table tool's rows", () => {
    const { parts } = fromDesign({ body: { values: {}, rows: [{ cells: [1], values: {}, columns: [{ values: {}, contents: [{ type: "table", values: { _meta: { htmlID: "u_content_table_1" } } }] }] }] } }, { displayMode: "document" });
    const rows = Object.values(parts).map((part) => part.at).filter((at) => at.includes(".values.table."));
    expect(new Set(rows).size).toBe((TableDefaults.table.headers?.length ?? 0) + TableDefaults.table.rows.length);
    expect(rows).toContain("rows[0].columns[0].contents[0].values.table.rows[0]");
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

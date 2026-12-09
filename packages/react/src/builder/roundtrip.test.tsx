/**
 * A template to the builder and back (toDesign, then fromDesign) draws what it drew: each block a reader sees in the
 * same place and width, with the same words and styles, images, links and targets, backgrounds, borders and spacing
 * (testing/reader.ts). The tree comes back flatter (a Section of several Rows as a Section each, a box's padding on its
 * blocks), and a second trip changes nothing. Over the adapter's templates, main's examples, the codemod's and
 * templates put together at random (ROUNDTRIP_SEEDS=1000 for a longer run).
 */
import type { Node } from "@hyper-elements/core";
import { JSDOM } from "jsdom";
import React from "react";
import { describe, expect, it } from "vitest";
import * as primitives from "../primitives";
import { collectTemplate } from "../primitives/collect";
import { generate, random, toElement, type Root, type Tree } from "../primitives/testing/templates";
import { airbnb, brew, digest, luma, menu, mercury, nike, notion, phone, social, spotify, stripe, video, warby } from "../primitives/testing/examples";
import {
  airbnb as codemodAirbnb,
  brew as codemodBrew,
  digest as codemodDigest,
  luma as codemodLuma,
  mercury as codemodMercury,
  nike as codemodNike,
  notion as codemodNotion,
  spotify as codemodSpotify,
  stripe as codemodStripe,
  warby as codemodWarby,
} from "../primitives/testing/codemod-examples";
import { NO_HEIGHT } from "./design";
import { fromDesign, toDesign, type DisplayMode } from "./index";
import { seen, type Seen } from "./testing/reader";
import { TEMPLATES } from "./testing/templates";

const SEEDS = Number(process.env.ROUNDTRIP_SEEDS ?? 60);
const tree = (element: React.ReactElement): Node => collectTemplate(element).document!.root;
const MODES: Record<string, DisplayMode> = { Email: "email", Page: "web", Document: "document" };
const modeOf = (element: React.ReactElement) => MODES[tree(element).type];
const trip = (element: React.ReactElement) => {
  const { design, report } = toDesign(element);
  return { ...fromDesign(JSON.parse(JSON.stringify(design)), { displayMode: modeOf(element) }), locked: lockedPaths(report) };
};
/** Where toDesign() wrote an HTML block of the new engine's markup (what no tool shows), by toDesign()'s report. */
const lockedPaths = (report: string[]) => new Set(report.flatMap((line) => /^(root[^:]*): .*it's an HTML block/.exec(line)?.[1] ?? []));

/** A column of the builder's that only keeps a plain Row's room (builder/room.ts), and what the report says of a Row it keeps none of. */
const isSpace = (column: { contents: Array<{ type: string; values: Record<string, unknown> }> }) => column.contents.length === 1 && column.contents[0].type === "html" && column.contents[0].values.html === NO_HEIGHT;
const NO_ROOM = "has no room beside its columns here";

/** Numbers within a px of each other (a width as a percentage of its column), anything else equal. */
function close(a: unknown, b: unknown): boolean {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1;
  if (a && b && typeof a === "object" && typeof b === "object") return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => close((a as never)[k], (b as never)[k]));
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Where what a reader gets differs: one line each, with the block. */
function differences(a: Seen[], b: Seen[]): string[] {
  const out: string[] = [];
  if (a.length !== b.length) out.push(`${a.length} blocks, then ${b.length}: ${a.map((s) => s.kind).join(", ")} | ${b.map((s) => s.kind).join(", ")}`);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    for (const key of new Set([...Object.keys(a[i]), ...Object.keys(b[i])]) as Set<keyof Seen>) {
      if (!close(a[i][key], b[i][key])) out.push(`block ${i} (${a[i].kind}) ${key}: ${JSON.stringify(a[i][key])} then ${JSON.stringify(b[i][key])}`);
    }
  }
  return out;
}

/** The template to the builder and back: what a reader gets is the same, and a second trip changes nothing. */
function expectRoundTrip(element: React.ReactElement) {
  const once = trip(element);
  expect(differences(seen(element, { markup: once.locked }), seen(once.element))).toEqual([]);
  const twice = trip(once.element);
  expect(tree(twice.element)).toEqual(tree(once.element));
  expect(twice.code).toBe(once.code);
}

describe("to the builder and back", () => {
  for (const [name, template] of Object.entries(TEMPLATES)) {
    it(`draws ${name} as it went`, () => expectRoundTrip(template));
  }

  const examples: Record<string, React.ReactElement> = {
    StripeReceipt: stripe,
    SpotifyWelcome: spotify,
    PhoneOverrides: phone,
    AirbnbConfirmation: airbnb,
    MercuryReceipt: mercury,
    LumaEventInvite: luma,
    WarbyOrderShipped: warby,
    NotionWelcome: notion,
    NikeDrop: nike,
    MorningBrewDigest: brew,
    ProductDigest: digest,
    SocialMediaBar: social.bar,
    SocialRounded: social.rounded,
    SocialSquared: social.squared,
    SocialEmailFooter: social.footer,
    MenuLinks: menu.links,
    MenuSeparatorColor: menu.separators,
    VideoInEmail: video.email,
    VideoOnPage: video.page,
  };
  for (const [name, template] of Object.entries(examples)) {
    it(`draws the ${name} example as it went`, () => expectRoundTrip(template));
  }

  const codemod = [codemodStripe.StripeReceipt, codemodSpotify.SpotifyPremiumWelcome, codemodAirbnb.AirbnbConfirmation, codemodMercury.MercuryReceipt, codemodLuma.LumaEventInvite, codemodWarby.WarbyOrderShipped, codemodNotion.NotionWelcome, codemodNike.NikeDrop, codemodBrew.MorningBrewDigest, codemodDigest.ProductDigest];
  for (const Example of codemod) {
    it(`draws the codemod's ${Example.name} as it went`, () => expectRoundTrip(<Example />));
  }

  it("brings the template back in the root of the builder's display mode, and a design made in the builder as an Email unless it has a document's parts", () => {
    const content = [<primitives.Heading key="h">Title</primitives.Heading>, <primitives.Text key="p">Words</primitives.Text>];
    for (const [root, Root] of [["Email", primitives.Email], ["Page", primitives.Page], ["Document", primitives.Document]] as const) {
      const template = React.createElement(Root as React.FC<{ children: React.ReactNode }>, null, content);
      expectRoundTrip(template);
      expect(tree(trip(template).element).type).toBe(root);
      expect(tree(fromDesign(toDesign(template).design).element).type).toBe("Email");
    }
    expect(tree(fromDesign(toDesign(TEMPLATES.invoice).design).element).type).toBe("Document");
    expect(tree(fromDesign(toDesign(TEMPLATES.sample).design, { displayMode: "web" }).element).type).toBe("Page");
  });

  it("is told by what a reader gets: a block moved, resized, restyled or relinked is a difference", () => {
    const template = TEMPLATES.sample;
    const before = seen(template);
    const changed = (edit: (design: any) => void) => {
      const design = JSON.parse(JSON.stringify(toDesign(template).design));
      edit(design);
      return differences(before, seen(fromDesign(design).element));
    };
    const text = (design: any) => design.body.rows[0].columns[0].contents[1].values;
    expect(changed(() => undefined)).toEqual([]);
    expect(changed((design) => (text(design).containerPadding = "30px 20px 0px"))).toEqual([expect.stringContaining("above")]);
    expect(changed((design) => (text(design).textJson = text(design).textJson.replace('"url":"https://x.test"', '"url":"https://y.test"')))).toEqual([expect.stringContaining("runs")]);
    expect(changed((design) => (text(design).fontSize = "17px"))).toEqual([expect.stringContaining("runs")]);
    expect(changed((design) => (design.body.rows[1].cells = [1, 1]))).not.toEqual([]);
    expect(changed((design) => (design.body.rows[0].values.backgroundColor = "#ff0000"))).toEqual(expect.arrayContaining([expect.stringContaining("behind")]));
  });

  it("draws a plain Row whose Columns leave room as it went, wherever its justifyContent puts the room", () => {
    const { Column, Document, Email, Page, Row, Section, Text } = primitives;
    for (const Root of [Email, Page, Document]) {
      // A share in a Page, whose builder columns are shares of the window; any width in an Email and a Document.
      const first = Root === Page ? "30%" : 160;
      for (const justifyContent of [undefined, "center", "end", "space-between"] as const) {
        for (const padding of [undefined, [0, 16]] as const) {
          const template = (
            <Root {...(Root === Document ? {} : { width: 600 })}>
              <Row style={{ gap: 20, padding, justifyContent }}>
                <Column style={{ width: first }}><Text>A</Text></Column>
                <Column style={{ width: "25%" }}><Text>B</Text></Column>
              </Row>
              {/* Painted where no side padding or gap is beside it, which the builder would paint over. */}
              <Row style={{ padding, justifyContent }}><Column style={{ width: "50%", ...(padding ? {} : { backgroundColor: "#eeeeee" }) }}><Text>C</Text></Column></Row>
              <Section style={{ padding: 24 }}>
                <Row style={{ padding, justifyContent }}><Column style={{ width: "50%" }}><Text>D</Text></Column></Row>
              </Section>
            </Root>
          );
          expectRoundTrip(template);
          // Each of the three Rows kept its room: a column of space in each, and nothing said of columns that fill the row.
          const { design, report } = toDesign(template);
          const spaces = justifyContent === "center" ? 2 : 1;
          expect(design.body.rows.map((row) => row.columns.filter(isSpace).length)).toEqual([spaces, spaces, spaces]);
          expect(report.filter((line) => line.includes(NO_ROOM))).toEqual([]);
        }
      }
    }
  });

  it("keeps the phone values the builder has fields for: a Divider's width in %, a Button's width and padding", () => {
    const template = (
      <primitives.Email>
        <primitives.Divider style={{ mobile: { width: "50%" } }} />
        <primitives.Button href="https://x.test" style={{ mobile: { width: "40%", padding: [4, 8, 4, 8] } }}>
          Go
        </primitives.Button>
      </primitives.Email>
    );
    const { design, report } = toDesign(template);
    expect(report).toEqual([]);
    const back = tree(fromDesign(JSON.parse(JSON.stringify(design))).element).children as Node[];
    expect(back[0].mobile).toEqual({ width: "50%" });
    const button = (back[1].type === "Button" ? back[1] : back[1].children![0]) as Node;
    expect(button.mobile).toEqual({ width: "40%", padding: { top: 4, right: 8, bottom: 4, left: 8 } });
  });

  it("draws a block locked as markup in the text styles every ancestor gives it, not only the root's", async () => {
    const template = (
      <primitives.Page width={600}>
        <primitives.Column style={{ color: "#b91c1c", fontSize: 30 }}>
          <primitives.Layer style={{ height: 100 }}>
            <primitives.Text>Locked label</primitives.Text>
          </primitives.Layer>
        </primitives.Column>
      </primitives.Page>
    );
    /** The locked words' color and size, as a browser draws them (jsdom computes no inherited size: the nearest declared). */
    const drawn = async (element: React.ReactElement) => {
      const { window } = new JSDOM((await primitives.render(element)).html);
      const words = [...window.document.querySelectorAll("p")].find((p) => p.textContent === "Locked label")!;
      let at: Element | null = words;
      let fontSize = "";
      while (at && !fontSize) [fontSize, at] = [window.getComputedStyle(at).fontSize, at.parentElement];
      return { color: window.getComputedStyle(words).color, fontSize };
    };
    const once = trip(template);
    expect(once.locked.size).toBe(1);
    expect(await drawn(once.element)).toEqual({ color: "rgb(185, 28, 28)", fontSize: "30px" });
  });

  it("fills its place with a block locked as markup in a Page, where a page's own margins would shrink it in a flex box", () => {
    const locked = (element: React.ReactElement) => JSON.stringify(toDesign(element).design).match(/\\"[^"]*max-width:600px[^"]*\\"/)?.[0];
    // A table with an image in a cell is an HTML block of its markup in the builder.
    const table = (
      <primitives.Table>
        <primitives.TableRow>
          <primitives.TableCell>
            <primitives.Image src={{ src: "https://example.com/icon.png", width: 20, height: 20 }} alt="" />
          </primitives.TableCell>
        </primitives.TableRow>
      </primitives.Table>
    );
    expect(locked(<primitives.Page width={600}>{table}</primitives.Page>)).toContain("width:100%;max-width:600px;margin:0 auto;");
    // Only there: an email's markup fills its place already, and a page written on its own keeps its markup.
    expect(locked(<primitives.Email width={600}>{table}</primitives.Email>)).not.toContain("width:100%;max-width:600px;margin:0 auto;");
  });

  for (const Root of [primitives.Email, primitives.Page, primitives.Document]) {
    it(`draws a table cell holding a line break alone, in a ${Root === primitives.Email ? "Email" : Root === primitives.Page ? "Page" : "Document"}, as the line it is`, () => {
      expectRoundTrip(
        <Root>
          <primitives.Table>
            <primitives.TableRow>
              <primitives.TableCell>
                <primitives.LineBreak />
              </primitives.TableCell>
            </primitives.TableRow>
          </primitives.Table>
        </Root>
      );
    });
  }

  it("keeps a Document's table row height of its own, and none toDesign() made up, beside empty cells", () => {
    const { Document, Span, Table, TableCell, TableRow, Text } = primitives;
    const cases = [
      // A made-up height from a line height the builder holds as a whole percentage, a px off.
      <Table key="rounded" style={{ lineHeight: "19px" }}>
        <TableRow>
          <TableCell />
        </TableRow>
      </Table>,
      // A cell whose only words are a space, in a Span of a larger size: it has none, and its made-up height is a line at
      // the cell's own size.
      <Table key="large-space">
        <TableRow>
          <TableCell>
            <Span style={{ fontSize: 30 }}> </Span>
          </TableCell>
        </TableRow>
      </Table>,
      // A row of its own height whose only words are a space, in a Span: it has none.
      <Table key="space">
        <TableRow style={{ height: 10 }}>
          <TableCell>
            <Span style={{ color: "#ff0000" }}> </Span>
          </TableCell>
        </TableRow>
      </Table>,
      // Empty rows of a line's height of their own, and a px more: the builder's line, and none made up.
      <Table key="line">
        <TableRow style={{ height: 24 }}>
          <TableCell />
        </TableRow>
        <TableRow style={{ height: 25 }}>
          <TableCell />
        </TableRow>
      </Table>,
      // An empty cell taller than its row's words, with the row's own height and without.
      <Table key="tall">
        <TableRow style={{ height: 50 }}>
          <TableCell style={{ fontSize: 80, padding: 10 }} />
          <TableCell>A</TableCell>
        </TableRow>
        <TableRow>
          <TableCell style={{ fontSize: 80, padding: 10 }} />
          <TableCell>B</TableCell>
        </TableRow>
      </Table>,
    ];
    for (const table of cases) {
      expectRoundTrip(
        <Document>
          {table}
          <Text>After</Text>
        </Document>
      );
    }
  });

  it("reads a table row with no words as tall as its padding, as a browser draws an empty cell", () => {
    const [table] = seen(
      <primitives.Document>
        <primitives.Table style={{ cellPadding: 5 }}>
          <primitives.TableRow>
            <primitives.TableCell>Words</primitives.TableCell>
          </primitives.TableRow>
          <primitives.TableRow>
            <primitives.TableCell />
          </primitives.TableRow>
        </primitives.Table>
      </primitives.Document>
    );
    const rows = (table.own as { rows: { rows: Array<{ height: number }> } }).rows.rows;
    expect(rows.map((row) => row.height)).toEqual([rows[0].height, 10]);
    expect(rows[0].height).toBeGreaterThan(10);
  });

  it("writes a page on its own without that width", async () => {
    const { body } = await primitives.render(<primitives.Page width={600}><primitives.Text>Words</primitives.Text></primitives.Page>);
    expect(body).toMatch(/^<main style="max-width:600px;margin:0 auto;/);
  });

  describe("templates put together at random", () => {
    /** Each seed's template to the builder and back, and again: the seeds a reader gets something else from, or that a second trip changes. */
    const failedOf = (template: (seed: number) => Tree) => {
      const failed: string[] = [];
      for (let seed = 1; seed <= SEEDS; seed++) {
        const element = toElement(template(seed), primitives, React.createElement) as React.ReactElement;
        try {
          const once = trip(element);
          const diffs = differences(seen(element, { markup: once.locked }), seen(once.element));
          const twice = trip(once.element);
          if (diffs.length || twice.code !== once.code) failed.push(`seed ${seed}: ${diffs.slice(0, 3).join("; ") || "a second trip changes it"}`);
        } catch (error) {
          failed.push(`seed ${seed}: ${(error as Error).message.split("\n")[0]}`);
        }
      }
      return failed;
    };

    for (const root of ["Email", "Page", "Document"] as Root[]) {
      it(`draws ${SEEDS} ${root}s as they went`, () => {
        expect(failedOf((seed) => generate(seed, root))).toEqual([]);
        // (A longer run, ROUNDTRIP_SEEDS=1000, takes its time: about 5ms a template.)
      }, Math.max(5000, SEEDS * 20));
    }

    /**
     * A root of Rows whose children leave room: one to three children of a width each, together narrower than the
     * Row, placed by any justifyContent, with a gap and side padding or none, each holding a block (a Grid of Images too). `plain` Rows are all the builder keeps
     * the room of (builder/room.ts): Columns holding a block, a share each in a Page, painted only with no side padding or gap
     * beside them. Any other may also have a border, stay side by side on phones, hide a child on them, hold a px width
     * in a Page, a block directly or a painted Column beside side padding or a gap, or be in a root that runs right to left.
     */
    const withRoom = (seed: number, root: Root, plain: boolean): Tree => {
      const r = random(seed);
      const block = (i: number, style: Record<string, unknown>, props: Record<string, unknown>): Tree => {
        switch (r.pick(["Text", "Text", "Button", "Divider", "Table", "Grid"] as const)) {
          case "Text":
            return { type: "Text", props, style, children: [`t${i}`] };
          case "Button":
            return { type: "Button", props: { ...props, href: "https://example.test" }, style, children: [`b${i}`] };
          case "Divider":
            return { type: "Divider", props, style };
          case "Table":
            return { type: "Table", props, style, children: [{ type: "TableRow", children: [{ type: "TableCell", children: [`a${i}`] }] }] };
          case "Grid": {
            // Elements' own markup in the builder, its Images too.
            const image = (name: string): Tree => ({ type: "Image", props: { src: { src: `https://example.test/${name}.png`, width: 120, height: 60 }, alt: "" } });
            return { type: "Grid", props: { ...props, columns: 2 }, style, children: [image(`g${i}`), image(`h${i}`)] };
          }
        }
      };
      const child = (i: number, beside: boolean): Tree => {
        const width = r.pick<number | string>(plain && root === "Page" ? ["15%", "20%", "25%"] : [90, 120, 150, "15%", "25%"]);
        const props = !plain && root !== "Document" && r.chance(0.1) ? { hidden: { mobile: true } } : {};
        if (!plain && r.chance(0.3)) return block(i, { width }, props);
        const painted = (!plain || !beside) && r.chance(0.3);
        return { type: "Column", props, style: { width, ...(painted ? { backgroundColor: "#eeeeee" } : {}) }, children: [block(i, {}, {})] };
      };
      const row = (): Tree => {
        const padding = r.chance(0.4) ? r.pick([[0, 16], [0, 16], [12, 16]] as const) : undefined;
        const gap = r.chance(0.4);
        const n = r.int(1, 3);
        return {
          type: "Row",
          props: r.chance(0.5) && (!plain || root === "Document") ? { stackOnMobile: false } : {},
          style: {
            ...(r.chance(0.7) ? { justifyContent: r.pick(["start", "center", "end", "space-between"] as const) } : {}),
            ...(gap ? { gap: 12 } : {}),
            ...(padding ? { padding } : {}),
            ...(!plain && r.chance(0.3) ? { border: { width: 2, style: "solid", color: "#333333" } } : {}),
          },
          // Side padding or a gap beside a child, which a painted one would take.
          children: Array.from({ length: n }, (_, i) => child(i, padding !== undefined || (gap && n > 1))),
        };
      };
      const text = (words: string): Tree => ({ type: "Text", children: [words] });
      return { type: root, props: { ...(root === "Document" ? {} : { width: 600 }), ...(!plain && r.chance(0.4) ? { dir: "rtl" } : {}) }, children: [text("before"), ...Array.from({ length: r.int(1, 3) }, row), text("after")] };
    };
    for (const root of ["Email", "Page", "Document"] as Root[]) {
      it(`draws ${SEEDS} ${root}s of plain Rows whose children leave room as they went`, () => {
        expect(failedOf((seed) => withRoom(seed, root, true))).toEqual([]);
      }, Math.max(5000, SEEDS * 20));

      it(`keeps the room of the plain Rows alone in ${SEEDS} ${root}s of any Rows whose children leave room, and says why of each other`, () => {
        // Why the builder's columns fill a Row of this template's, by the rules in their order (builder/room.ts), written
        // out again here from what the template was made with.
        const whyNot = (made: Tree, row: Tree): string | undefined => {
          const children = (row.children ?? []) as Tree[];
          if (made.props?.dir === "rtl") return "a Row that runs right to left";
          if (row.style?.border) return "a Row with a border";
          if (root !== "Document" && row.props?.stackOnMobile === false) return "a Row that stays side by side on phones";
          if (children.some((child) => (child.props?.hidden as { mobile?: boolean } | undefined)?.mobile)) return "a child hidden on a device";
          if (root === "Page" && children.some((child) => typeof child.style?.width !== "string")) return "a width that isn't a share, in a Page";
          if (children.some((child) => child.type !== "Column")) return "a block placed directly in the Row";
          if ((row.style?.padding || (row.style?.gap && children.length > 1)) && children.some((child) => child.style?.backgroundColor)) return "a Column with a background or a border in a Row with side padding or a gap";
          return undefined;
        };
        const failed: string[] = [];
        for (let seed = 1; seed <= SEEDS; seed++) {
          const made = withRoom(seed, root, false);
          const { design, report } = toDesign(toElement(made, primitives, React.createElement) as React.ReactElement);
          const whys = (made.children as Tree[]).map((row) => (row.type === "Row" ? whyNot(made, row) : ""));
          const said = whys.flatMap((why, i) => (why ? [`root.children[${i}]: the builder's row ${NO_ROOM} (${why}): its columns fill the row`] : []));
          const kept = design.body.rows.filter((row) => row.columns.some(isSpace)).length;
          if (JSON.stringify(report.filter((line) => line.includes(NO_ROOM))) !== JSON.stringify(said)) failed.push(`seed ${seed}: the report says ${JSON.stringify(report)}, not ${JSON.stringify(said)}`);
          if (kept !== whys.filter((why) => why === undefined).length) failed.push(`seed ${seed}: ${kept} rows with a column of space, of ${JSON.stringify(whys)}`);
        }
        expect(failed).toEqual([]);
      }, Math.max(5000, SEEDS * 20));
    }
  });
});

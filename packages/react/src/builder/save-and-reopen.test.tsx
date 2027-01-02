/**
 * Designs written in code, saved with toDesign() and opened again with fromDesign(): what a reader gets is the same,
 * in the HTML and in the plain text, or `report` says what isn't.
 */
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import type { ReactElement } from "react";
import { Button, Column, defineElement, Document, Email, Grid, Heading, Html, Image, Layer, Link, List, ListItem, MergeTag, Page, PageHeader, prop, Rect, render, Row, Section, Span, Svg, Table, TableCell, TableRow, Text } from "../primitives";
import { fromDesign, toDesign } from "./index";

type Tool = { type: string; values: Record<string, any> };
const contents = (design: unknown): Tool[] => (design as any).body.rows.flatMap((row: any) => row.columns.flatMap((column: any) => column.contents));
/** The words an HTML email shows. (An HTML block's stylesheet is in its body.) */
const words = (html: string) => new DOMParser().parseFromString(html.replace(/<style>[\s\S]*?<\/style>/g, ""), "text/html").body.textContent!.replace(/\s+/g, " ").trim();
const count = (text: string, part: string) => text.split(part).length - 1;

/** The design rendered, saved, reopened and rendered again. */
async function savedAndReopened(element: ReactElement, options?: Parameters<typeof toDesign>[1]) {
  const before = await render(element, options);
  const saved = toDesign(element, options);
  const opened = fromDesign(saved.design, element.type === Page ? { displayMode: "web" } : {});
  const after = await render(opened.element as ReactElement);
  return { before, saved, opened, after, tools: contents(saved.design) };
}

describe("a display condition", () => {
  const members = { before: "{{#member}}", after: "{{/member}}", label: "Members" };
  const vip = { before: "{% if vip %}", after: "{% endif %}", label: "VIP" };
  const both = { ...members, before: members.before + vip.before, after: vip.after + members.after };

  /** The HTML's words and the plain text as the email service sends them, the conditions met or not. */
  const sent = ({ html, text }: { html: string; text: string }, member: boolean, isVip: boolean) =>
    [words(html), text].map((written) =>
      written
        .replace(/\{% if vip %\}([\s\S]*?)\{% endif %\}/g, isVip ? "$1" : "")
        .replace(/\{\{#member\}\}([\s\S]*?)\{\{\/member\}\}/g, member ? "$1" : "")
        .replace(/\s+/g, " ")
        .trim()
    );
  /** Saved and reopened: each reader is sent the same words, in the HTML and in the plain text, and nobody the tags. */
  async function kept(element: ReactElement, options?: Parameters<typeof toDesign>[1]) {
    const out = await savedAndReopened(element, options);
    for (const member of [true, false]) {
      for (const isVip of [true, false]) {
        const readers = sent(out.after, member, isVip);
        expect(readers, `member: ${member}, vip: ${isVip}`).toEqual(sent(out.before, member, isVip));
        expect(readers.join(" ")).not.toMatch(/\{\{|\{%/);
      }
    }
    expect(out.opened.report).toEqual([]);
    return { ...out, conditions: out.tools.map((tool) => [tool.type, tool.values.displayCondition ?? null]) };
  }

  it.each([true, false])("a Column's in a Row is on each of its blocks, around one of their own (stackOnMobile: %s)", async (stackOnMobile) => {
    const out = await kept(
      <Email>
        <Row stackOnMobile={stackOnMobile}>
          <Column><Text>Everyone</Text></Column>
          <Column displayCondition={members}>
            <Heading>Members</Heading>
            <Text displayCondition={vip}>VIP members</Text>
            <Column><Button href="https://example.com">Join</Button></Column>
          </Column>
        </Row>
      </Email>
    );
    expect(out.conditions).toEqual([["paragraph", null], ["heading", members], ["paragraph", both], ["button", members]]);
    expect(out.saved.report).toEqual([]);
  });

  it("a Column's in a Grid and in a Row of a Section are too", async () => {
    const out = await kept(
      <Email>
        <Grid columns={2}>
          <Column displayCondition={members}><Text>Members</Text></Column>
          <Column><Text>Everyone</Text></Column>
        </Grid>
        <Section displayCondition={vip}>
          <Row>
            <Column displayCondition={members}><Text>VIP members</Text></Column>
            <Column><Text>VIP</Text></Column>
          </Row>
        </Section>
      </Email>
    );
    expect(out.conditions).toEqual([["paragraph", members], ["paragraph", null], ["paragraph", members], ["paragraph", null]]);
    expect(out.saved.report).toEqual([]);
  });

  it("a Column's in a Row says what its blocks can't hold of it: the box it draws, or all of it where it has none", () => {
    const report = (column: ReactElement) => toDesign(<Email><Row><Column><Text>Everyone</Text></Column>{column}</Row></Email>).report;
    const path = "root.children[0].children[1]";
    expect(report(<Column displayCondition={members} style={{ backgroundColor: "#fee", padding: 8 }}><Text>Members</Text></Column>)).toEqual([
      `${path}: the builder has no display condition for a column: its blocks have it, and its background and border show whatever it says`,
    ]);
    expect(report(<Column displayCondition={members} style={{ backgroundColor: "#fee", padding: 8 }} />)).toEqual([
      `${path}: the builder has no display condition for a column, and this one has no blocks to give it to: left out`,
    ]);
  });

  it("a plain Column's around Rows is on each row they make, inside its Section's and around a Row's own", async () => {
    const rows = (
      <Column displayCondition={members}>
        <Row displayCondition={vip}>
          <Column><Text>VIP members, one</Text></Column>
          <Column><Text>VIP members, two</Text></Column>
        </Row>
        <Text>Members</Text>
        <Grid columns={2}>
          <Text>Members, three</Text>
          <Text>Members, four</Text>
        </Grid>
      </Column>
    );
    const conditions = (design: unknown) => (design as any).body.rows.map((row: any) => row.values.displayCondition);
    const out = await kept(<Email><Text>Everyone</Text>{rows}</Email>);
    expect(conditions(out.saved.design)).toEqual([null, both, members, members]);
    expect(out.saved.report).toEqual([]);
    const section = await kept(<Email><Section displayCondition={vip}><Column displayCondition={members}><Row><Column><Text>One</Text></Column><Column><Text>Two</Text></Column></Row></Column><Text>VIP</Text></Section></Email>);
    expect(conditions(section.saved.design)).toEqual([{ ...vip, before: vip.before + members.before, after: members.after + vip.after }, vip]);
  });

  it("a Link's of words on its own is on its paragraph, directly in the root and in a Row", async () => {
    const link = <Link displayCondition={members} href="https://example.com/members">Members</Link>;
    const alone = await kept(<Email><Text>Everyone</Text>{link}</Email>);
    expect(alone.conditions).toEqual([["paragraph", null], ["paragraph", members]]);
    expect(alone.after.html).toMatch(/\{\{#member\}\}(?:(?!\{\{\/member)[\s\S])*href="https:\/\/example\.com\/members"[\s\S]*\{\{\/member\}\}/);
    const inRow = await kept(<Email><Row><Column><Text>Everyone</Text></Column>{link}</Row></Email>);
    expect(inRow.conditions).toEqual([["paragraph", null], ["paragraph", members]]);
  });

  it("is written once for what goes to the builder as an HTML block: on the block, not in its markup too", async () => {
    // A table the builder's table doesn't draw, a box in a column, and a Grid in one.
    const blocks: ReactElement[] = [
      <Table key="table" displayCondition={members}><TableRow><TableCell><Text style={{ border: "1px solid #ccc" }}>Members</Text></TableCell></TableRow></Table>,
      <Column key="column"><Column displayCondition={members} style={{ backgroundColor: "#fee" }}><Text>Members</Text></Column></Column>,
      <Column key="grid" style={{ padding: 8 }}><Column style={{ backgroundColor: "#eee" }} displayCondition={members}><Grid columns={2}><Text>Members</Text><Text>Only</Text></Grid></Column></Column>,
    ];
    for (const block of blocks) {
      for (const design of [<Email key="email">{block}</Email>, <Email key="row"><Row><Column><Text>Everyone</Text></Column><Column>{block}</Column></Row></Email>]) {
        const out = await kept(design);
        const html = out.tools.find((tool) => tool.type === "html")!;
        expect(html.values.displayCondition).toEqual(members);
        expect(html.values.html).not.toContain("member}}");
        expect(count(out.after.html, members.before)).toBe(1);
        expect(count(out.after.text, members.before)).toBe(1);
      }
    }
    // One inside it stays in its markup, inside the block's.
    const inside = await kept(
      <Email>
        <Column>
          <Column displayCondition={members} style={{ backgroundColor: "#fee" }}>
            <Text>Members</Text>
            <Text displayCondition={vip}>VIP members</Text>
          </Column>
        </Column>
      </Email>
    );
    expect(inside.conditions).toEqual([["html", members]]);
    expect(count(inside.tools[0].values.html, vip.before)).toBe(1);
  });

  /** A condition whose tags are `before` and `after` characters long, the audience it's for in them. */
  const long = (name: string, before: number, after = 20) => {
    const tag = (mark: string, length: number) => `{{${mark}${name} ${"x".repeat(length - name.length - 6)}}}`;
    return { before: tag("#", before), after: tag("/", after), label: name };
  };
  /** What a reader in `audiences` is sent, in the HTML and in the plain text. */
  const sentTo = ({ html, text }: { html: string; text: string }, audiences: string[]) =>
    [words(html), text].map((written) => {
      let out = written;
      for (const name of ["one", "two", "three"]) out = out.replace(new RegExp(`\\{\\{#${name} x*\\}\\}([\\s\\S]*?)\\{\\{/${name} x*\\}\\}`, "g"), audiences.includes(name) ? "$1" : "");
      // (A box's lines are Dividers in the builder, "---" in the plain text.)
      return out.replace(/---|\s+/g, " ").replace(/ +/g, " ").trim();
    });
  /** Saved and reopened, twice: each reader is sent the same words, and no condition written is one the reader drops. */
  async function keptFor(element: ReactElement) {
    const first = await savedAndReopened(element);
    const second = await savedAndReopened(first.opened.element as ReactElement);
    for (const { saved, opened, after } of [first, second]) {
      for (const audiences of [[], ["one"], ["two"], ["three"], ["one", "two"], ["one", "three"], ["two", "three"], ["one", "two", "three"]]) {
        const readers = sentTo(after, audiences);
        expect(readers, audiences.join()).toEqual(sentTo(first.before, audiences));
        expect(readers.join(" ")).not.toMatch(/\{\{/);
      }
      expect(opened.report).toEqual([]);
      const rows = (saved.design as any).body.rows;
      for (const { values } of [...rows, ...contents(saved.design)]) {
        for (const tag of ["before", "after"]) expect(values.displayCondition?.[tag].length ?? 0).toBeLessThanOrEqual(2000);
      }
    }
    const rows = (first.saved.design as any).body.rows;
    return { ...first, levels: rows.map((row: any) => [row.values.displayCondition?.label ?? null, ...row.columns.flatMap((column: any) => column.contents.map((tool: Tool) => [tool.type, tool.values.displayCondition?.label ?? null]))]) };
  }

  it("a builder's row's and its paragraph's stay apart where the row has a padding of its own on phones", async () => {
    for (const [outer, inner] of [[long("one", 1112), long("two", 1097)], [long("one", 30), long("two", 30)]]) {
      const { design } = toDesign(<Email><Text>Everyone</Text><Section displayCondition={outer}><Text displayCondition={inner}>Members only</Text></Section></Email>) as { design: any };
      design.body.rows[1].values._override = { mobile: { padding: "15px" } };
      const opened = fromDesign(design);
      expect(opened.report).toEqual([]);
      const out = await keptFor(opened.element as ReactElement);
      expect(out.levels).toEqual([[null, ["paragraph", null]], ["one", ["paragraph", "two"]]]);
      expect(out.saved.report).toEqual([]);
      const [, row] = (out.saved.design as any).body.rows;
      expect([row.values.displayCondition, row.columns[0].contents[0].values.displayCondition]).toEqual([outer, inner]);
    }
  });

  it("a plain Column's directly in the root, a Section, a header or a footer is its row's, where what's in it has its own", async () => {
    const column = (
      <Column displayCondition={long("one", 1500)} style={{ padding: 8, gap: 4 }}>
        <Text>One</Text>
        <Column><Text displayCondition={long("two", 1500)}>One and two</Text></Column>
      </Column>
    );
    const inRoot = await keptFor(<Email><Text>Before</Text>{column}<Text>After</Text></Email>);
    expect(inRoot.levels).toEqual([[null, ["paragraph", null]], ["one", ["paragraph", null], ["paragraph", "two"]], [null, ["paragraph", null]]]);
    const inSection = await keptFor(<Email><Section style={{ backgroundColor: "#eeeeee", padding: 20, border: "1px solid #cccccc" }}><Text>Before</Text>{column}</Section></Email>);
    expect(inSection.levels).toEqual([[null, ["paragraph", null]], ["one", ["paragraph", null], ["paragraph", "two"]]]);
    // The Section's border is around both its rows, as one.
    expect((inSection.saved.design as any).body.rows.map((row: any) => [row.values.sectionBorder.borderTopWidth, row.values.sectionBorder.borderBottomWidth])).toEqual([["1px", undefined], [undefined, "1px"]]);
    // With lines above and below it: its three rows are in it, its text's own is its own.
    const lines = await keptFor(<Email><Column displayCondition={long("one", 1500)} style={{ border: { top: "1px solid #ccc", bottom: "1px solid #ccc" } }}><Text displayCondition={long("two", 1500)}>One and two</Text></Column></Email>);
    expect(lines.levels).toEqual([["one", ["divider", null]], ["one", ["paragraph", "two"]], ["one", ["divider", null]]]);
    for (const out of [inRoot, inSection, lines]) expect(out.saved.report).toEqual([]);
    // In a Document's header, where fromDesign() reads a row's as a Column's.
    const header = (saved: unknown) => (saved as any).body.headers.map((row: any) => [row.values.displayCondition?.label, ...row.columns[0].contents.map((tool: Tool) => tool.values.displayCondition?.label)]);
    const document = toDesign(<Document><PageHeader>{column}</PageHeader><Text>Page</Text></Document>);
    expect(header(document.design)).toEqual([["one", undefined, "two"]]);
    const opened = fromDesign(document.design, { displayMode: "document" });
    expect(opened.report).toEqual([]);
    expect(header(toDesign(opened.element).design)).toEqual([["one", undefined, "two"]]);
  });

  describe("two that are one in the builder are one up to the 2000 characters the reader takes, and apart from 2001", () => {
    const why = "the display conditions on it and around it are longer together than Elements reads back (2000 characters): it's an HTML block of its own markup in the builder (it can be moved, not edited)";
    /** Places a condition goes around another with one place in the builder for both, and the levels they're on apart. */
    const places: Record<string, { design: (outer: object, inner: object) => ReactElement; one: unknown; apart: unknown; path: string }> = {
      "a Column's in a Row and its Text's": {
        design: (outer, inner) => <Email><Row><Column><Text>Everyone</Text></Column><Column displayCondition={outer as never}><Text>One</Text><Text displayCondition={inner as never}>One and two, <Link href="https://x.test/two">two</Link></Text></Column></Row></Email>,
        one: [[null, ["paragraph", null], ["paragraph", "one"], ["paragraph", "one"]]],
        apart: [[null, ["paragraph", null], ["paragraph", "one"], ["html", "one"]]],
        path: "root.children[0].children[1].children[1]",
      },
      "a Section's and its Row's": {
        design: (outer, inner) => <Email><Section displayCondition={outer as never}><Text>One</Text><Row displayCondition={inner as never}><Column><Text>One and two</Text></Column><Column><Text displayCondition={long("three", 30)}>All three</Text></Column></Row><Text>One again</Text></Section></Email>,
        one: [["one", ["paragraph", null]], ["one", ["paragraph", null], ["paragraph", "three"]], ["one", ["paragraph", null]]],
        apart: [["one", ["paragraph", null], ["html", "two"], ["paragraph", null]]],
        path: "root.children[0].children[1]",
      },
      "a Section's and its Grid's": {
        design: (outer, inner) => <Email><Section displayCondition={outer as never}><Grid columns={2} displayCondition={inner as never}><Text>One and two</Text><Text>Both</Text><Text>And both</Text></Grid></Section></Email>,
        one: [["one", ["paragraph", null], ["paragraph", null]], ["one", ["paragraph", null]]],
        apart: [["one", ["html", "two"]]],
        path: "root.children[0].children[0]",
      },
      "a Section's and its box's": {
        design: (outer, inner) => <Email><Section displayCondition={outer as never}><Column style={{ backgroundColor: "#eeeeee" }} displayCondition={inner as never}><Text displayCondition={long("three", 30)}>All three</Text></Column></Section></Email>,
        one: [["one", ["paragraph", "three"]]],
        apart: [["one", ["html", "two"]]],
        path: "root.children[0].children[0]",
      },
      "a plain Column's and its Row's": {
        design: (outer, inner) => <Email><Column displayCondition={outer as never}><Row displayCondition={inner as never}><Column><Text>One and two</Text></Column><Column><Text>Both</Text></Column></Row></Column></Email>,
        one: [["one", ["paragraph", null], ["paragraph", null]]],
        apart: [["one", ["html", "two"]]],
        path: "root.children[0].children[0]",
      },
    };
    for (const [name, { design, one, apart, path }] of Object.entries(places)) {
      it.each([
        ["opening", 2000, 1000, 1000, 20, 20],
        ["opening", 2001, 1001, 1000, 20, 20],
        ["closing", 2000, 30, 30, 1000, 1000],
        ["closing", 2001, 30, 30, 1000, 1001],
      ])(`${name}, the %s tags %i characters`, async (_, length, outerBefore, innerBefore, outerAfter, innerAfter) => {
        const out = await keptFor(design(long("one", outerBefore, outerAfter), long("two", innerBefore, innerAfter)));
        expect(out.levels).toEqual(length === 2000 ? one : apart);
        expect(out.saved.report).toEqual(length === 2000 ? [] : [`${path}: ${why}`]);
      });
    }

    it("three of 2000 each, one in another", async () => {
      const [one, two, three] = [long("one", 2000, 2000), long("two", 2000, 2000), long("three", 2000, 2000)];
      await keptFor(<Email><Section displayCondition={one}><Column displayCondition={two}><Text displayCondition={three}>All three</Text><Text>One and two</Text></Column></Section></Email>);
      await keptFor(<Email><Section displayCondition={one}><Column displayCondition={two}><Row><Column displayCondition={three}><Text>All three</Text></Column><Column><Text>One and two</Text></Column></Row></Column></Section></Email>);
      await keptFor(<Email><Row displayCondition={one}><Column displayCondition={two}><Column displayCondition={three}><Text>All three</Text></Column><Text>One and two</Text></Column></Row></Email>);
      await keptFor(<Email><Column displayCondition={one}><Column displayCondition={two}><Column displayCondition={three}><Text>All three</Text></Column><Text>One and two</Text></Column></Column></Email>);
    });

    it("in a Page, whose markup holds none, says the inner one is left out", () => {
      const { report } = toDesign(<Page><Row><Column displayCondition={long("one", 1500)}><Text displayCondition={long("two", 1500)}>One and two</Text></Column></Row></Page>);
      const path = "root.children[0].children[0].children[0]";
      expect(report).toEqual([`${path}: ${why}`, `${path}: the display conditions in it are left out: only an Email's markup holds them`]);
    });
  });

  it("an Svg's is on the image of its file", async () => {
    // A drawer never called: toDesign() names each picture's file, render() draws it.
    const draw = { key: "k", suffix: "2x", extension: "png" as const, contentType: "image/png" as const, draw: async () => ({ bytes: Uint8Array.of(1), diagnostics: [] }) };
    const assets = { baseUrl: "https://example.com/images", draw };
    const out = toDesign(
      <Email>
        <Svg displayCondition={members} width={40} height={20} title="The moon"><Rect width={40} height={20} style={{ fill: "#1e1b4b" }} /></Svg>
      </Email>,
      { assets }
    );
    expect(contents(out.design).map((tool) => [tool.type, tool.values.displayCondition])).toEqual([["image", members]]);
  });
});

/** Each word an HTML email or page shows (one a block), with what the elements around it say of it: the nearest one's. */
const drawn = (html: string, ...of: Array<"dir" | "text-align" | "font-size" | "color" | "background-color">) => {
  const { document } = new JSDOM(html).window;
  const shown: string[][] = [];
  const texts = document.createTreeWalker(document.body, 4 /* text */);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const text = node.textContent!.trim();
    if (!text || node.parentElement!.closest("style, [aria-hidden]")) continue;
    const nearest = (name: string) => {
      for (let at: Element | null = node.parentElement; at; at = at.parentElement) {
        const value = name === "dir" ? at.getAttribute("dir") : (at as HTMLElement).style.getPropertyValue(name);
        if (value) return value;
      }
      return "";
    };
    shown.push([text, ...of.map(nearest)]);
  }
  return shown;
};

describe("the plain text of what's an HTML block in the builder", () => {
  const url = "https://x.test/u?a=1&b=2";
  const unsubscribe = <Link href={url}>Unsubscribe</Link>;
  const offer = (props: object) => (
    <Table>
      <TableRow>
        <TableCell><Text {...props}>Offer</Text></TableCell>
        <TableCell>Bye {unsubscribe}</TableCell>
      </TableRow>
    </Table>
  );
  const picture = { src: "https://x.test/a.png", width: 100, height: 50 };
  const Card = defineElement({
    type: "acme.Card",
    label: "Card",
    props: { href: prop.link({ label: "Link", required: true }) },
    render: ({ href }) => (
      <Column style={{ padding: 12 }}>
        <Text>In a card</Text>
        <Link href={href}><Image src={picture} alt="A card" /></Link>
      </Column>
    ),
  });
  const cases: Array<[string, ReactElement, string]> = [
    ["a table with an id in a cell", offer({ id: "offer" }), "Offer | Bye Unsubscribe (https://x.test/u?a=1&b=2)"],
    ["a table with phone styles in a cell", offer({ style: { mobile: { fontSize: 30 } } }), "Offer | Bye Unsubscribe (https://x.test/u?a=1&b=2)"],
    ["a table with an image in a cell", <Table><TableRow><TableCell><Image src={picture} alt="A picture" /></TableCell><TableCell>{unsubscribe}</TableCell></TableRow></Table>, "[A picture] | Unsubscribe (https://x.test/u?a=1&b=2)"],
    ["an image in text", <Text>Look <Image src={picture} alt="A picture" style={{ width: 20 }} /> and {unsubscribe}</Text>, "Unsubscribe (https://x.test/u?a=1&b=2)"],
    ["words hidden on phones", <Text>Hello <Span hidden={{ mobile: true }}>there</Span> {unsubscribe}</Text>, "Unsubscribe (https://x.test/u?a=1&b=2)"],
    ["a Link around an image and words", <Link href={url}><Image src={picture} alt="A picture" /> Words</Link>, " Words (https://x.test/u?a=1&b=2)"],
    ["a Layer", <Layer style={{ width: 300, height: 120 }}><Image src={picture} alt="Behind" /><Column style={{ padding: 8 }}><Text>Over it {unsubscribe}</Text></Column></Layer>, "Unsubscribe (https://x.test/u?a=1&b=2)"],
    ["a custom element", <Card href={url} />, "[A card] (https://x.test/u?a=1&b=2)"],
    ["a merge tag and a link whose words are its URL", <Text>Hello <MergeTag name="first_name" />, <Link href="https://x.test">https://x.test</Link> <Span hidden={{ desktop: true }}>{unsubscribe}</Span></Text>, "Unsubscribe (https://x.test/u?a=1&b=2)"],
    ["a list in a table, with its own indent", <Table><TableRow><TableCell><List style={{ indent: 30 }}><ListItem>One</ListItem><ListItem>{unsubscribe}</ListItem></List></TableCell></TableRow></Table>, "Unsubscribe (https://x.test/u?a=1&b=2)"],
  ];
  const links = (html: string) => [...new JSDOM(html).window.document.querySelectorAll("a[href]")].map((link) => [link.getAttribute("href"), link.textContent!.trim()]);

  for (const [name, Root] of [["an Email", Email], ["a Page", Page]] as const) {
    it.each(cases)(`%s's is as it was in ${name}, opened again and again`, async (_, block, says) => {
      const design = <Root><Text>Before</Text>{block}<Text>After</Text></Root>;
      const out = await savedAndReopened(design);
      expect(out.tools.map((tool) => tool.type)).toContain("html");
      expect(out.before.text).toContain(says);
      let [saved, opened, after] = [out.saved.design as unknown, out.opened, out.after];
      for (let trip = 0; trip < 3; trip++) {
        expect(after.text).toBe(out.before.text);
        expect([words(after.html), links(after.html)]).toEqual([words(out.before.html), links(out.before.html)]);
        expect(opened.report).toEqual([]);
        // As a database keeps it.
        saved = JSON.parse(JSON.stringify(toDesign(opened.element).design));
        opened = fromDesign(saved as never, Root === Page ? { displayMode: "web" } : {});
        after = await render(opened.element as ReactElement);
      }
    });
  }

  /** The table's design, its HTML block edited in the builder. */
  const edited = (edit: (html: string) => string) => {
    const design = structuredClone(toDesign(<Email>{offer({ id: "offer" })}</Email>).design);
    const [tool] = contents(design);
    tool.values.html = edit(tool.values.html);
    return fromDesign(design);
  };

  it("is the new HTML's words and links where it's edited in the builder, never the old ones, and that's said", async () => {
    const back = edited((html) => html.replaceAll("https://x.test/u", "https://x.test/new").replace("Offer", "New offer"));
    expect(back.report).toEqual(["rows[0].columns[0].contents[0]: its HTML was edited in the builder, and its plain text was the old HTML's: it's the new one's words and links"]);
    const { html, text } = await render(back.element as ReactElement);
    for (const written of [html.replaceAll("&amp;", "&"), text]) {
      expect(written).toContain("https://x.test/new?a=1&b=2");
      expect(written).not.toContain("https://x.test/u");
    }
    expect(text).toContain("New offer");
    expect(text).toContain("Unsubscribe (https://x.test/new?a=1&b=2)");
    // Saved and opened again, it's that HTML's.
    const again = fromDesign(toDesign(back.element).design);
    expect(again.report).toEqual([]);
    expect((await render(again.element as ReactElement)).text).toBe(text);
  });

  it.each([
    ["double quotes", '<a title="Special > Deal" href="https://x.test/new">View offer</a>', "View offer (https://x.test/new)"],
    ["single quotes", "<a title='Special > Deal' href='https://x.test/new'>View offer</a>", "View offer (https://x.test/new)"],
    ["a link's URL", '<a href="https://x.test/new?when=a>b">View offer</a>', "View offer (https://x.test/new?when=a>b)"],
    ["an attribute of its own", '<a data-when="price > 5" href="https://x.test/new">View offer</a>', "View offer (https://x.test/new)"],
    ["a closing tag in it", '<a title="</a>" href="https://x.test/new">View offer</a>', "View offer (https://x.test/new)"],
    ["an image's alternate text", '<a href="https://x.test/new"><img alt="Was > now < soon" src="https://x.test/a.png"></a> <b>today</b>', "[Was > now < soon] (https://x.test/new) today"],
    ["a quote that never closes before it", '<a title="Special>View</a> <b>the rest</b>', "View the rest"],
  ])("edited in the builder to have a > in a quoted value, is its words and links, none of its markup: %s", async (_, html, says) => {
    const back = edited(() => `<p>Before</p><p>${html}</p><p>After</p>`);
    const { text } = await render(back.element as ReactElement);
    expect(text.trim()).toBe(`Before\n${says}\nAfter`);
    const again = fromDesign(toDesign(back.element).design);
    expect((await render(again.element as ReactElement)).text).toBe(text);
  });

  it("is nothing where all its words are taken out", async () => {
    const back = edited(() => '<img src="https://x.test/a.png">');
    expect((await render(back.element as ReactElement)).text.trim()).toBe("");
  });

  it("given by its author, is kept as given, and not over other HTML", async () => {
    const design = <Email><Html html={'<a href="https://x.test/u">Unsubscribe</a>'} text="Unsubscribe here: https://x.test/u" /></Email>;
    const out = await savedAndReopened(design);
    expect([out.saved.report, out.opened.report, out.after]).toEqual([[], [], out.before]);
    const other = structuredClone(out.saved.design);
    contents(other)[0].values.html = '<a href="https://x.test/new">Unsubscribe</a>';
    const back = fromDesign(other);
    expect(back.report).toEqual([expect.stringContaining("its HTML was edited in the builder")]);
    expect((await render(back.element as ReactElement)).text.trim()).toBe("Unsubscribe (https://x.test/new)");
    // A design saved before toDesign() wrote which HTML it's of has it as it is.
    const old = structuredClone(out.saved.design);
    delete contents(old)[0].values.textOf;
    expect((await render(fromDesign(old).element as ReactElement)).text).toBe(out.before.text);
  });

  it("isn't written where its markup's words are all of it, nor in a Document, whose PDF draws the block's words", () => {
    const layer = (children: ReactElement) => <Layer style={{ width: 300, height: 120 }}><Image src={picture} alt="" />{children}</Layer>;
    expect(contents(toDesign(<Email>{layer(<Text>Words</Text>)}</Email>).design)[0].values).not.toHaveProperty("text");
    expect(contents(toDesign(<Email>{layer(<Text>{unsubscribe}</Text>)}</Email>).design)[0].values).toMatchObject({ text: `Unsubscribe (${url})`, textOf: expect.stringMatching(/^[0-9a-f]{8}$/) });
    expect(contents(toDesign(<Document>{layer(<Text>{unsubscribe}</Text>)}</Document>).design)[0].values).not.toHaveProperty("text");
  });

  it("of the builder's text kept as markup on opening has its links' URLs and its images' alternate text too", async () => {
    const paragraph = (text: string) => {
      const design = structuredClone(toDesign(<Email><Text>Words</Text></Email>).design);
      const [tool] = contents(design);
      Object.assign(tool.values, { text, textJson: undefined });
      return fromDesign(design);
    };
    const markup = (inner: string) => `<p>Words</p><blockquote>${inner}</blockquote>`;
    for (const [inner, says] of [
      ['Bye <a href="https://x.test/u?a=1&amp;b=2">Unsubscribe</a>', `Bye Unsubscribe (${url})`],
      ["<a href='https://x.test'><b>https://x.test</b></a> <a href=\"https://x.test/empty\"></a>end", "https://x.test end"],
      ['<a href="https://x.test/u"><img src="https://x.test/a.png" alt="A &amp; B"></a>', "[A & B] (https://x.test/u)"],
    ]) {
      const back = paragraph(markup(inner));
      expect(back.code).toContain("<Html");
      const { text } = await render(back.element as ReactElement);
      expect(text.replace(/\s+/g, " ")).toContain(says);
      expect(text).not.toContain("x.test/empty");
      const again = fromDesign(toDesign(back.element).design);
      expect((await render(again.element as ReactElement)).text).toBe(text);
    }
  });
});

describe("a list's direction", () => {
  const item = (text: string, props: object = {}) => <ListItem {...props}>{text}</ListItem>;
  const cell = (list: ReactElement, props: object = {}) => (
    <Table>
      <TableRow>
        <TableCell {...props}>
          <Text>Words</Text>
          {list}
        </TableCell>
      </TableRow>
    </Table>
  );
  const around = { ltr: { dir: "ltr" }, rtl: { dir: "rtl" } } as const;
  const cases: Array<[string, "ltr" | "rtl", ReactElement, string[][]]> = [
    ["an ltr list in an rtl design", "rtl", <List dir="ltr">{item("One")}{item("Two")}</List>, [["One", "ltr", "left"], ["Two", "ltr", "left"]]],
    ["an ltr item of a list with no direction in an rtl design", "rtl", <List>{item("One", around.ltr)}{item("Two")}</List>, [["One", "ltr", "left"], ["Two", "rtl", "right"]]],
    ["an ltr item of an rtl list", "ltr", <List dir="rtl">{item("One", around.ltr)}{item("Two")}</List>, [["One", "ltr", "left"], ["Two", "rtl", "right"]]],
    ["an rtl item of an ltr list", "rtl", <List dir="ltr">{item("One", around.rtl)}{item("Two")}</List>, [["One", "rtl", "right"], ["Two", "ltr", "left"]]],
    ["an ltr list in an rtl one's item", "ltr", <List dir="rtl"><ListItem>One<List dir="ltr">{item("Two")}</List></ListItem></List>, [["One", "rtl", "right"], ["Two", "ltr", "left"]]],
    ["a list with no direction in an ltr item of an rtl one", "rtl", <List><ListItem dir="ltr">One<List>{item("Two")}</List></ListItem>{item("Three")}</List>, [["One", "ltr", "left"], ["Two", "ltr", "left"], ["Three", "rtl", "right"]]],
    ["items in a direction of their own in a centered list", "rtl", <List style={{ textAlign: "center" }}>{item("One", { dir: "ltr", style: { textAlign: "center" } })}{item("Two", around.ltr)}{item("Three")}</List>, [["One", "ltr", "center"], ["Two", "ltr", "left"], ["Three", "rtl", "center"]]],
    ["an ltr list in a table's cell in an rtl design", "rtl", cell(<List dir="ltr">{item("One")}{item("Two", around.rtl)}</List>), [["Words", "rtl", "right"], ["One", "ltr", "left"], ["Two", "rtl", "right"]]],
    ["an ltr list in an rtl cell", "ltr", cell(<List dir="ltr">{item("One")}</List>, around.rtl), [["Words", "rtl", "right"], ["One", "ltr", "left"]]],
  ];

  it.each(cases)("%s is kept, and each item's side, saved and reopened", async (_, dir, list, expected) => {
    for (const root of [<Email dir={dir}>{list}</Email>, <Page dir={dir}>{list}</Page>]) {
      const out = await savedAndReopened(root);
      expect(out.saved.report).toEqual([]);
      expect(out.opened.report).toEqual([]);
      expect(drawn(out.after.html, "dir", "text-align")).toEqual(drawn(out.before.html, "dir", "text-align"));
      // (As a browser reads the Page's lists. An Email's are tables.)
      if (root.type === Page) expect(drawn(out.after.html, "dir", "text-align")).toEqual(expected);
      expect(out.after.text).toBe(out.before.text);
    }
  });
});

describe("a size in em or % inside another", () => {
  const sizes = (html: string) => drawn(html, "font-size").map(([text, size]) => [text, parseFloat(size)]);
  const big = { fontSize: "2em" } as const;

  it("is of the one around it, not of the block's", async () => {
    const runs = (
      <>
        <Span style={big}>
          Twice<Span style={{ fontSize: "150%" }}>thrice</Span>
        </Span>
        <Span style={{ fontSize: 20 }}>
          twenty<Span style={{ fontSize: "1.5em" }}>thirty</Span>
        </Span>
        <Span style={{ fontSize: "50%" }}>
          half<Span style={{ fontSize: 18 }}>eighteen</Span>
        </Span>
        <Span style={big}>
          <Link href="https://example.com/a">
            link<Span style={{ fontSize: "150%" }}>bigger</Span>
          </Link>
          <Link href="https://example.com/b" style={{ fontSize: 10 }}>
            ten<Span style={{ fontSize: "120%" }}>twelve</Span>
          </Link>
        </Span>
      </>
    );
    const expected = [["Twice", 32], ["thrice", 48], ["twenty", 20], ["thirty", 30], ["half", 8], ["eighteen", 18], ["link", 32], ["bigger", 48], ["ten", 10], ["twelve", 12]];
    const blocks: ReactElement[] = [
      <Text>{runs}</Text>,
      <Heading level={5}>{runs}</Heading>,
      <List><ListItem>{runs}</ListItem></List>,
      <Table><TableRow><TableCell style={{ fontSize: 16 }}>{runs}</TableCell></TableRow></Table>,
    ];
    for (const block of blocks) {
      const out = await savedAndReopened(<Email>{block}</Email>);
      expect(out.saved.report).toEqual([]);
      expect(out.opened.report).toEqual([]);
      expect(sizes(out.before.html)).toEqual(expected);
      expect(sizes(out.after.html)).toEqual(expected);
      expect(out.after.text).toBe(out.before.text);
    }
  });

  it("follows its text's size on phones, saved and reopened", async () => {
    const out = await savedAndReopened(
      <Email>
        <Text style={{ mobile: { fontSize: 12 } }}>
          Text
          <Span style={big}>
            Twice<Span style={{ fontSize: "150%" }}>thrice</Span>
          </Span>
        </Text>
      </Email>
    );
    expect(out.opened.report).toEqual([]);
    for (const { html } of [out.before, out.after]) {
      const { document } = new JSDOM(html).window;
      const of = [...document.querySelectorAll("span")].find((span) => span.textContent === "thrice")!;
      const onPhones = [...of.classList].map((name) => new RegExp(`\\.${name}\\s*\\{[^}]*font-size:\\s*([\\d.]+)px`).exec(html.slice(html.indexOf("@media")))?.[1]).filter(Boolean);
      expect([of.style.fontSize, onPhones]).toEqual(["48px", ["36"]]);
    }
  });

  it("is saved in the unit of the one around it, worked out", () => {
    const saved = toDesign(
      <Email>
        <Text>
          <Span style={{ fontSize: "1.1em" }}><Span style={{ fontSize: "110%" }}>a</Span></Span>
          <Span style={{ fontSize: "150%" }}><Span style={{ fontSize: "0.333em" }}>b</Span></Span>
          <Span style={{ fontSize: 15 }}><Span style={{ fontSize: "33%" }}>c</Span></Span>
        </Text>
      </Email>
    );
    const nodes = JSON.parse(contents(saved.design)[0].values.textJson).root.children[0].children;
    expect(nodes.map((node: { text: string; style: string }) => [node.text, node.style])).toEqual([["a", "font-size:1.21em"], ["b", "font-size:49.95%"], ["c", "font-size:4.95px"]]);
  });
});

describe("an id and phone styles inside a table's cell or a list", () => {
  const phone = { mobile: { fontSize: 30 } };
  const inCell = (children: ReactElement) => (
    <Table>
      <TableRow>
        <TableCell>{children}</TableCell>
      </TableRow>
    </Table>
  );
  const item = <ListItem>Words</ListItem>;

  it.each([
    ["a Text", <Text id="terms" style={phone}>Words</Text>],
    ["a Heading", <Heading id="terms" style={phone}>Words</Heading>],
    ["a List", <List id="terms" style={phone}>{item}</List>],
    ["a list item", <List><ListItem id="terms" style={phone}>Words</ListItem></List>],
    ["a list in a list", <List><ListItem>Item<List id="terms" style={phone}>{item}</List></ListItem></List>],
  ])("%s's in a cell are kept, the table an HTML block of its markup, or said where it stays a table", async (what, block) => {
    const inTable = ["a Text", "a Heading", "a List"].includes(what) ? `${what} in a table cell` : what;
    for (const root of [<Email>{inCell(block)}</Email>, <Page>{inCell(block)}</Page>]) {
      const out = await savedAndReopened(root);
      expect(out.tools.map((tool) => tool.type)).toEqual(["html"]);
      expect(out.saved.report).toEqual([expect.stringContaining(`the builder's table doesn't draw it as it is (phone styles on ${inTable}, id on ${inTable})`)]);
      expect(out.opened.report).toEqual([]);
      for (const { html, text } of [out.before, out.after]) {
        const at = new JSDOM(html).window.document.querySelector("#terms")!;
        expect(at.textContent!.replace("•", "").trim()).toBe("Words");
        expect(html).toMatch(/@media[^{]*\{[\s\S]*font-size:\s*30px/);
        expect(text.toLowerCase()).toContain("words");
      }
    }
    // A Document's table is still the builder's table: its id is said. (A Document has no phone styles.)
    const given = block.props.id ? <block.type {...block.props} style={undefined} /> : <List>{what === "a list item" ? <ListItem id="terms">Words</ListItem> : <ListItem>Item<List id="terms">{item}</List></ListItem>}</List>;
    const saved = toDesign(<Document>{inCell(given)}</Document>);
    expect(contents(saved.design).map((tool) => tool.type)).toEqual(["table"]);
    expect(saved.report.filter((line) => !line.startsWith("root: the page"))).toEqual([`root.children[0]: the builder's text holds no id on ${inTable}: left out`]);
  });

  it("a list's items' and the lists in them, outside a table, are said", () => {
    const { report } = toDesign(
      <Email>
        <List>
          <ListItem id="one" style={phone}>
            One
            <List id="two" style={{ ...phone, color: "#ff0000" }}>{item}</List>
          </ListItem>
        </List>
      </Email>
    );
    expect(report).toEqual(["root.children[0]: the builder's text holds no phone styles on a list item, id on a list item, phone styles on a list in a list, id on a list in a list, style of a list in a list: left out"]);
  });

  it("with neither, the table is the builder's table, with nothing said", async () => {
    const out = await savedAndReopened(<Email>{inCell(<Text>Words</Text>)}</Email>);
    expect(out.tools.map((tool) => tool.type)).toEqual(["table"]);
    expect(out.saved.report).toEqual([]);
  });
});

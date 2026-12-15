/**
 * Designs written in code, saved with toDesign() and opened again with fromDesign(): what a reader gets is the same,
 * in the HTML and in the plain text, or `report` says what isn't.
 */
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import type { ReactElement } from "react";
import { Button, Column, Document, Email, Grid, Heading, Link, List, ListItem, Page, Rect, render, Row, Section, Span, Svg, Table, TableCell, TableRow, Text } from "../primitives";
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

/**
 * Designs written in code, saved with toDesign() and opened again with fromDesign(): what a reader gets is the same,
 * in the HTML and in the plain text, or `report` says what isn't.
 */
import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { Button, Column, Email, Grid, Heading, Link, Rect, render, Row, Section, Svg, Table, TableCell, TableRow, Text } from "../primitives";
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
  const opened = fromDesign(saved.design);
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

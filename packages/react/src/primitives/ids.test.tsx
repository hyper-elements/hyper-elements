/**
 * Every element that draws a box writes its id there, in every output: the root on its own box (not on <body>, which
 * some email clients drop), a merge tag and a page number in a span of their own, an email Layer's Image on the cell
 * it's the background of, and a custom element on the outer box of what it renders. The block map's entry for each is
 * at the element its id is on. What draws no box (a line break, a page break) has none, as describeElements() says.
 */
import React, { type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import * as primitives from "./index";
import { Canvas, Circle, Column, defineElement, Document, Email, G, Html, Image, Layer, LineBreak, Link, MergeTag, Page, PageNumber, Rect, render, Section, Span, Svg, Text, validate, type BlockMap } from "./index";
import { describeElements } from "../inspect";
import { generate, toElement, type Root, type Tree } from "./testing/templates";

const src = { src: "https://example.test/a.png", width: 100, height: 50 };
const contexts: unknown[] = [];
const Card = defineElement({
  type: "acme.Card",
  label: "Card",
  props: {},
  render: (_props, context) => {
    contexts.push(context.id);
    return <Text id="inner">Card</Text>;
  },
});

/** The ids written in `html`, in order. */
const idsIn = (html: string) => [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);

/** Each entry with an id that isn't just after the tag of the element that has it. */
function astray(html: string, blocks: BlockMap): string[] {
  const bytes = Buffer.from(html, "utf8");
  return blocks.entries
    .filter((entry) => entry.nodeId !== undefined)
    .filter((entry) => !new RegExp(`^ id="${entry.nodeId}"`).test(bytes.subarray(entry.offset, entry.offset + 200).toString()))
    .map((entry) => `${entry.path} (${entry.type}, ${entry.nodeId})`);
}

const design = (Root: typeof Email | typeof Page) => (
  <Root id="root">
    <Section id="sec">
      <Text id="words">
        hé<Span id="span">lo</Span>
        <LineBreak id="br" />
        <MergeTag id="merge" name="name" />
      </Text>
      <Card id="card" />
      <Html id="raw" html='<b id="inRaw">open</b>' />
      <Layer id="layer">
        <Image id="picture" src={src} alt="A" />
        <Text>Over</Text>
      </Layer>
    </Section>
  </Root>
);

describe("an id on every box", () => {
  for (const [name, Root] of [["Email", Email], ["Page", Page]] as const) {
    it(`writes each in ${name === "Email" ? "an" : "a"} ${name}, on the box its block is at`, async () => {
      const { html, blocks } = await render(design(Root), { blockMap: true });
      // A line break draws nothing of its own: it has none.
      expect(idsIn(html)).toEqual(["root", "sec", "words", "span", "merge", "card", "raw", "inRaw", "layer", "picture"]);
      expect(astray(html, blocks!)).toEqual([]);
      expect(blocks!.entries.filter((entry) => entry.nodeId).map((entry) => [entry.type, entry.nodeId, entry.path])).toEqual([
        [name, "root", "root"],
        ["Section", "sec", "root.children[0]"],
        ["Text", "words", "root.children[0].children[0]"],
        ["Span", "span", "root.children[0].children[0].children[1]"],
        ["MergeTag", "merge", "root.children[0].children[0].children[3]"],
        ["Text", "card", "root.children[0].children[1]"],
        ["Html", "raw", "root.children[0].children[2]"],
        ["Layer", "layer", "root.children[0].children[3]"],
        ["Image", "picture", "root.children[0].children[3].children[0]"],
      ]);
    });
  }

  it("puts an Email's id on its own box, not on <body>", async () => {
    const { html, body } = await render(
      <Email id="news" lang="en">
        <Text>Hi</Text>
      </Email>
    );
    expect(html).toMatch(/<body[^>]*><div id="news" role="article"/);
    expect(body.startsWith('<div id="news" role="article"')).toBe(true);
  });

  it("writes a Document's, its page numbers' and its shapes', and a Canvas's", async () => {
    const document = await render(
      <Document id="report">
        <Text>
          Page <PageNumber id="page" /> of <PageNumber total />
        </Text>
        <Svg id="drawing" width={20} height={20}>
          <G id="group">
            <Rect id="box" width={10} height={10} />
          </G>
          <Circle id="dot" cx={5} cy={5} r={3} />
        </Svg>
      </Document>,
      { blockMap: true }
    );
    expect(idsIn(document.html)).toEqual(["report", "page", "drawing", "group", "box", "dot"]);
    expect(document.html).toContain('<span id="page">1</span> of 1');
    expect(astray(document.html, document.blocks!)).toEqual([]);
    expect(document.blocks!.entries.filter((entry) => entry.nodeId).map((entry) => entry.type)).toEqual(["Document", "PageNumber", "Svg", "G", "Rect", "Circle"]);
    const canvas = await render(
      <Canvas id="card" width={300} height={200}>
        <Text>Hi</Text>
      </Canvas>
    );
    expect(canvas.html).toMatch(/<body[^>]*><main id="card"/);
  });

  it("writes a merge tag or a page number as it was where it has no id", async () => {
    const { html } = await render(
      <Email>
        <Text>
          Hi <MergeTag name="name" />
        </Text>
      </Email>,
      { mergeTag: (name) => `*|${name}|*` }
    );
    expect(html).toContain("Hi *|name|*</p>");
    const withId = await render(
      <Email>
        <Text>
          Hi <MergeTag id="who" name="name" />
        </Text>
      </Email>,
      { mergeTag: (name) => `*|${name}|*` }
    );
    expect(withId.html).toContain('Hi <span id="who">*|name|*</span></p>');
  });

  it("gives a custom element's render its id, and puts it on the outer box of what it renders", async () => {
    contexts.length = 0;
    const { diagnostics } = validate(
      <Page>
        <Card id="first" />
        <Card />
      </Page>
    );
    expect(contexts).toEqual(["first", undefined]);
    // The render's own id for that box is left out, said; inside an instance with no id, ids are left out as before.
    expect(diagnostics.map((d) => [d.code, d.severity, d.path])).toEqual([
      ["id/dropped", "info", "root.children[0](acme.Card).id"],
      ["id/dropped", "info", "root.children[1](acme.Card).id"],
    ]);
    const { html } = await render(
      <Page>
        <Card id="first" />
        <Card />
      </Page>
    );
    expect(idsIn(html)).toEqual(["first"]);
  });

  it("puts the ids in a nested custom element after the one the render around it gave", async () => {
    const Price = defineElement({ type: "acme.Price", label: "Price", props: {}, render: () => <Column><Text id="price">Sale</Text></Column> });
    const Offer = defineElement({ type: "acme.Offer", label: "Offer", props: {}, render: () => <Price id="card" /> });
    const Plain = defineElement({ type: "acme.Plain", label: "Plain", props: {}, render: () => <Price /> });
    const ids = async (offer: ReactElement) => idsIn((await render(<Page>{offer}<Text id="offer-price">Regular</Text></Page>)).html);
    expect(await ids(<Offer id="offer" />)).toEqual(["offer", "offer-card-price", "offer-price"]);
    // A link the render makes from its id goes to what it has inside, not to another element's.
    const Linked = defineElement({ type: "acme.Linked", label: "Linked", props: {}, render: (_, { id }) => <Column><Text><Link href={`#${id}-price`}>Price</Link> <Link href={`#${id}`}>Top</Link> <Link href={`#${id}-else`}>Else</Link></Text><Text id="price">Sale</Text></Column> });
    const Around = defineElement({ type: "acme.Around", label: "Around", props: {}, render: () => <Linked id="card" /> });
    const links = async (element: ReactElement) => [...(await render(<Page>{element}</Page>)).html.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
    expect(await links(<Around id="offer" />)).toEqual(["#offer-card-price", "#offer", "#offer-else"]);
    expect(await links(<Linked id="offer" />)).toEqual(["#offer-price", "#offer", "#offer-else"]);
    // One the render gives no id has none in it, as anywhere.
    expect(await ids(<Plain id="offer" />)).toEqual(["offer", "offer-price"]);
  });

  /** A tree with an id on every node, and each id's type. */
  const withIds = (tree: Tree, types: Map<string, string>): Tree => {
    const id = `n${types.size}`;
    types.set(id, tree.type);
    return { ...tree, props: { ...tree.props, id }, children: tree.children?.map((child) => (typeof child === "string" ? child : withIds(child, types))) };
  };

  it("writes every id but those of what describeElements() says draws no box, over designs put together at random", async () => {
    const boxless = new Set(describeElements().elements.filter((element) => !element.box).map((element) => element.type));
    expect([...boxless].sort()).toEqual(["LineBreak", "PageBreak"]);
    const failures: string[] = [];
    let mapped = 0;
    for (const root of ["Email", "Page", "Document", "Canvas"] as Root[]) {
      for (let seed = 1; seed <= 20; seed++) {
        const types = new Map<string, string>();
        const element = toElement(withIds(generate(seed, root), types), primitives, React.createElement) as ReactElement;
        const { html, blocks } = await render(element, { blockMap: true });
        const written = new Set(idsIn(html));
        for (const [id, type] of types) if (written.has(id) === boxless.has(type)) failures.push(`${root} ${seed}: ${type} ${id} ${boxless.has(type) ? "written" : "not written"}`);
        failures.push(...astray(html, blocks!).map((entry) => `${root} ${seed}: ${entry} isn't at its id`));
        mapped += blocks!.entries.filter((entry) => entry.nodeId).length;
      }
    }
    expect(failures).toEqual([]);
    expect(mapped).toBeGreaterThan(500);
  });
});

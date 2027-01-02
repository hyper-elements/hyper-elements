/**
 * What describeElements() says beside the elements (names, tags, limits, papers, phones, units) is what the library
 * does: each field held to the behavior it describes, so a release that changes one changes the other.
 */
import React from "react";
import * as Elements from "../primitives/index";
import { captureFragment, Column, defineElement, Document, Email, Page, readFragment, render, Section, Text, validate } from "../primitives/index";
import { describeElement, describeElements } from "./index";

const facts = describeElements();
const codes = (list: Array<{ code: string; path: string }>) => list.map((d) => [d.code, d.path]);
const PRIMITIVE = Symbol.for("@hyper-elements/react/primitive");

describe("describeElements(): names", () => {
  it("says what an id accepts, as validation reads one", () => {
    const pattern = new RegExp(facts.names.id);
    for (const id of ["a", "intro", "A-1", "x_y-z", "1a", "-a", "_a", "a b", "a.b", "é", ""]) {
      const found = validate(<Page><Text id={id}>x</Text></Page>).diagnostics.filter((d) => d.code === "id/invalid");
      expect(found.length === 0, id).toBe(pattern.test(id));
    }
  });

  it("says what a custom element's type accepts, as defineElement() reads one", () => {
    const pattern = new RegExp(facts.names.customType);
    for (const type of ["acme.Card", "my-co.Price2", "a.B", "Acme.Card", "acme.card", "acme", "acme.Card.Inner", "acme_x.Card", "9a.Card"]) {
      let made = true;
      try {
        defineElement({ type, label: "X", props: {}, render: () => <Text>x</Text> });
      } catch {
        made = false;
      }
      expect(made, type).toBe(pattern.test(type));
    }
  });
});

describe("describeElements(): tags", () => {
  it("maps each built-in element's JSX tag to the type it writes, as the main entry's elements record it", () => {
    expect(facts.tags["Document.Page"]).toBe("DocumentPage");
    expect(Object.values(facts.tags).sort()).toEqual(facts.elements.filter((element) => !element.type.includes(".")).map((element) => element.type).sort());
    for (const [tag, type] of Object.entries(facts.tags)) {
      const component = tag.split(".").reduce<unknown>((at, name) => (at as Record<string, unknown> | undefined)?.[name], Elements);
      expect((component as Record<symbol, unknown> | undefined)?.[PRIMITIVE], tag).toBe(type);
      expect(facts.elements.find((element) => element.type === type)?.tag).toBe(tag);
    }
    // A captured Document.Page is a DocumentPage; describeElement() finds it by either name.
    expect(captureFragment(<Document.Page><Text>x</Text></Document.Page>).nodes).toMatchObject([{ type: "DocumentPage" }]);
    expect(describeElement("Document.Page")?.type).toBe("DocumentPage");
    expect(describeElement("DocumentPage")?.tag).toBe("Document.Page");
  });

  it("says which element each root is", () => {
    expect(facts.rootTags).toEqual({ Email: "Email", Page: "Page", Document: "Document", Canvas: "Canvas" });
    for (const [root, tag] of Object.entries(facts.rootTags)) expect((Elements as unknown as Record<string, Record<symbol, unknown>>)[tag!]![PRIMITIVE]).toBe(root);
    expect(describeElements({ root: "Page" }).rootTags).toEqual({ Page: "Page" });
  });

  it("gives a custom element no tag: its type is what a design holds", () => {
    const Card = defineElement({ type: "acme.Card", label: "Card", props: {}, render: () => <Text>x</Text> });
    const described = describeElements({ elements: [Card] });
    expect(described.elements.find((element) => element.type === "acme.Card")).not.toHaveProperty("tag");
    expect(Object.values(described.tags)).not.toContain("acme.Card");
  });
});

describe("describeElements(): limits", () => {
  const fragment = (nodes: unknown[]) => ({ kind: "hyper-elements.fragment", version: 1, nodes, diagnostics: [], aborted: false });
  const nested = (levels: number) => {
    let node: unknown = { type: "Column", children: [] };
    for (let i = 1; i < levels; i++) node = { type: "Column", children: [node] };
    return node;
  };
  const refused = (json: unknown) => {
    try {
      readFragment(json);
      return undefined;
    } catch (error) {
      return (error as Elements.ElementsError).diagnostics.map((d) => d.code);
    }
  };

  it("refuses a fragment deeper than its depth, with its own code", () => {
    const { depth, tooDeep } = facts.limits.fragment;
    expect([depth, tooDeep]).toEqual([64, "fragment/too-deep"]);
    expect(refused(fragment([nested(depth)]))).toBeUndefined();
    expect(refused(fragment([nested(depth + 1)]))).toEqual([tooDeep]);
    // The lists and objects in a node's values count as levels too.
    let value: unknown = 1;
    for (let i = 0; i < depth; i++) value = [value];
    expect(refused(fragment([{ type: "Text", props: { x: value }, children: [] }]))).toEqual([tooDeep]);
  });

  it("refuses a fragment larger than its bytes, with its own code", () => {
    const { bytes, tooLarge } = facts.limits.fragment;
    expect([bytes, tooLarge]).toEqual([8 * 1024 * 1024, "fragment/too-large"]);
    const sized = (size: number) => {
      const empty = fragment([{ type: "Text", children: [""] }]);
      const room = size - new TextEncoder().encode(JSON.stringify(empty)).length;
      return fragment([{ type: "Text", children: ["x".repeat(room)] }]);
    };
    expect(new TextEncoder().encode(JSON.stringify(sized(bytes))).length).toBe(bytes);
    expect(refused(sized(bytes))).toBeUndefined();
    expect(refused(sized(bytes + 1))).toEqual([tooLarge]);
  });
});

describe("describeElements(): measures", () => {
  it("gives each paper's physical size, and its size in px as a Document lays it out", async () => {
    expect(facts.papers.A4).toEqual({ width: 210, height: 297, unit: "mm", px: { width: 793.7, height: 1122.52 } });
    expect(facts.papers.Letter).toEqual({ width: 8.5, height: 11, unit: "in", px: { width: 816, height: 1056 } });
    const sizes = describeElement("Document")!.properties.find((property) => property.path === "props.size")!.schema as { enum: string[] };
    expect(Object.keys(facts.papers).sort()).toEqual([...sizes.enum].sort());
    for (const [name, paper] of Object.entries(facts.papers)) {
      const { html } = await render(<Document size={name as "A4"}><Text>x</Text></Document>);
      expect(html, name).toContain(`width:${paper.px.width}px;height:${paper.px.height}px`);
      const landscape = (await render(<Document size={name as "A4"} orientation="landscape"><Text>x</Text></Document>)).html;
      expect(landscape, name).toContain(`width:${paper.px.height}px;height:${paper.px.width}px`);
    }
  });

  it("says where an Email's phone styles end: its width plus emailMargin", async () => {
    expect(facts.phones.emailMargin).toBe(20);
    for (const width of [600, 701]) {
      const { html } = await render(<Email width={width}><Section><Column><Text style={{ fontSize: 16, mobile: { fontSize: 14 } }}>x</Text></Column></Section></Email>);
      expect(html).toContain(`@media (max-width: ${width + facts.phones.emailMargin}px)`);
    }
  });

  it("says a Page's breakpoint where it sets none, and the narrowest it may set", async () => {
    expect([facts.phones.pageBreakpoint, facts.phones.pageMinimum]).toEqual([480, 240]);
    const page = (breakpoints?: { mobile: number }) => <Page breakpoints={breakpoints}><Text style={{ fontSize: 16, mobile: { fontSize: 14 } }}>x</Text></Page>;
    expect((await render(page())).html).toContain(`@media (max-width: ${facts.phones.pageBreakpoint}px)`);
    expect(validate(page({ mobile: facts.phones.pageMinimum })).valid).toBe(true);
    expect(codes(validate(page({ mobile: facts.phones.pageMinimum - 1 })).diagnostics)).toContainEqual(["prop/invalid", "root.props.breakpoints"]);
  });
});

describe("describeElements(): units", () => {
  const style = (type: string, key: string) => describeElement(type)!.properties.find((property) => property.path === `style.${key}`)!;

  it("gives each length's units and what a bare number is, as data", () => {
    expect(style("Text", "fontSize")).toMatchObject({ units: ["px"], bare: "px" });
    expect(style("Column", "width")).toMatchObject({ units: ["px", "%"], bare: "px" });
    expect(style("Text", "lineHeight")).toMatchObject({ units: ["px", "%"], bare: "multiple" });
    expect(style("Text", "padding")).toMatchObject({ units: ["px"], bare: "px" });
    expect(style("Text", "color")).not.toHaveProperty("units");
  });

  it("takes a length in each unit it gives, a bare number as it says, and no other unit", () => {
    // `units` are what every root takes: an Email takes no more. A Page takes more where `onPage` says so.
    const shown = (key: string, value: unknown, Root: typeof Email | typeof Page = Email) => validate(<Root><Column style={{ [key]: value }}><Text>x</Text></Column></Root>).diagnostics.filter((d) => d.code === "style/invalid");
    for (const key of ["width", "maxWidth", "padding", "borderRadius"]) {
      const { units, bare, onPage } = style("Column", key);
      for (const unit of units!) expect(shown(key, `12${unit}`), `${key} ${unit}`).toEqual([]);
      expect(shown(key, 12).length === 0, `${key} bare`).toBe(bare !== null);
      for (const other of ["em", "rem", "pt", "%", "px"].filter((unit) => !units!.includes(unit))) expect(shown(key, `12${other}`).length, `${key} ${other}`).toBeGreaterThan(0);
      expect(onPage, key).toBeDefined();
      expect(shown(key, "1.5rem", Page), `${key} rem on a Page`).toEqual([]);
    }
    // A line height's bare number is a multiple of the font size: written as it's given, unitless.
    expect(style("Text", "lineHeight").bare).toBe("multiple");
    expect(validate(<Page><Text style={{ lineHeight: "150%" }}>x</Text></Page>).valid).toBe(true);
  });

  it("agrees with each property's schema: a length in each unit matches it", () => {
    const matches = (schema: unknown, value: string): boolean => {
      const s = schema as { anyOf?: unknown[]; type?: string; pattern?: string; items?: unknown };
      if (s.anyOf) return s.anyOf.some((inner) => matches(inner, value));
      return s.type === "string" && !!s.pattern && new RegExp(s.pattern).test(value);
    };
    let checked = 0;
    for (const element of facts.elements) {
      for (const property of element.properties) {
        if (!property.units || !["length", "lineHeight", "radius"].includes(property.kind)) continue;
        for (const unit of property.units) expect(matches(property.schema, `12${unit}`), `${element.type} ${property.path} ${unit}`).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe("describeElements(): boxes", () => {
  it("says which types draw no node of their own", () => {
    expect(facts.elements.filter((element) => !element.box).map((element) => element.type).sort()).toEqual(["LineBreak", "PageBreak"]);
  });
});

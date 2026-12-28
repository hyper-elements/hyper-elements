/** What an editor reads of a design with problems: where each is as given, what's left out for it, and content captured again. */
import React, { useId } from "react";
import { describe, expect, it, vi } from "vitest";
import { captureFragment, defineElement, Document, Email, Image, Page, render, Section, slotMark, snapshot, Span, Text, token, validate } from "./index";
import { renderPdf } from "../pdf";
import { fromDesign } from "../builder";
import { field, template } from "../template";

const bad = { nope: 1 } as never;
const at = (design: React.ReactElement, code = "style/unknown") => validate(design).diagnostics.filter((d) => d.code === code).map((d) => d.location?.indexes);

describe("children are counted as given in JSX", () => {
  const Nothing = () => null;
  const Two = () => (
    <>
      <Text>1</Text>
      <Text>2</Text>
    </>
  );
  it.each<[string, React.ReactElement, number[]]>([
    ["a null before it", <Page><Text>A</Text>{null}<Text style={bad}>B</Text></Page>, [2]],
    ["false and an empty text", <Page>{false}{""}<Text style={bad}>B</Text></Page>, [2]],
    ["a blank in a list and in a Fragment", <Page>{[null, <Text key="a">A</Text>]}<>{undefined}<Text style={bad}>B</Text></></Page>, [3]],
    ["a component that renders nothing, as nothing, then a null", <Page><Nothing />{null}<Text style={bad}>B</Text></Page>, [1]],
    ["a component that renders nothing, with no blank beside it", <Page><Nothing /><Text style={bad}>B</Text></Page>, [0]],
    ["HTML elements side by side", <Page><div /><hr />{null}<Text style={bad}>B</Text></Page>, [3]],
    ["a component that renders two", <Page><Two />{null}<Text style={bad}>B</Text></Page>, [3]],
  ])("%s", (_, design, indexes) => {
    expect(at(design)).toEqual([indexes]);
  });

  it("a component's text beside others", () => {
    const Word = () => <>word</>;
    expect(at(<Page><Text>{"a"}<Word />{"b"}<Span style={bad}>bad</Span></Text></Page>)).toEqual([[0, 3]]);
    expect(at(<Page><Text>{"a"}<Word />{null}{"b"}<Span style={bad}>bad</Span></Text></Page>)).toEqual([[0, 4]]);
  });

  it("where texts are joined, and in a snapshot", () => {
    const design = (
      <Page>
        {null}
        <Section>
          {null}
          <Text style={bad}>{"a"}{1}{null}{"b"}</Text>
        </Section>
      </Page>
    );
    expect(at(design)).toEqual([[1, 1]]);
    expect(validate(snapshot(design)).diagnostics).toEqual(validate(design).diagnostics);
  });

  it("the words, the HTML and useId's ids stay as they were", async () => {
    const ids: string[] = [];
    const Ided = () => (ids.push(useId()), (<Text>x</Text>));
    const { text } = await render(<Page><Text>{"a "}{1}{null}{" b"}</Text>{null}{"" as string}<Ided /></Page>);
    expect(text.trim().replace(/\s+/g, " ")).toBe("a 1 b x");
    const seen = ids[0];
    ids.length = 0;
    await render(<Page><Text>a</Text>{false}{false}<Ided /></Page>);
    expect(ids[0]).toBe(seen);
    // A list of one the author froze is still a list.
    const one = Object.freeze([<Ided key="stable" />]) as unknown as React.ReactNode;
    ids.length = 0;
    await render(<Page><>{one}</><Text>a</Text></Page>);
    await render(<Page><>{one}</>{null}</Page>);
    expect(ids[1]).toBe(ids[0]);
  });

  it("asks for no keys the author didn't have to give", () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    validate(<Page><>{null}<Section>{false}<Text>k1 {1} k2</Text></Section><Section /></>{null}</Page>);
    const calls = said.mock.calls.length;
    validate(<Page><>{[<Text>a</Text>, <Section />]}</>{null}</Page>);
    const asked = said.mock.calls.length;
    said.mockRestore();
    expect(calls).toBe(0);
    // And for those they do.
    expect(asked).toBe(1);
  });

  it("a capture keeps them, as data's does, a list counting as what's in it", () => {
    const jsx = captureFragment(<>{null}<Text>{"a"}{null}{"b"}</Text>{false}</>);
    const data = captureFragment([null, { type: "Text", children: ["a", null, "b"] }, false]);
    expect(jsx.given).toEqual({ "fragment[0]": 1, "fragment[1]": 3 });
    expect(JSON.parse(JSON.stringify(jsx))).toEqual(JSON.parse(JSON.stringify(data)));
    expect(captureFragment([null, [null, { type: "Text", children: ["a"] }]]).given).toEqual({ "fragment[0]": 2 });
  });
});

describe('errors: "omit" leaves out exactly what an error of reading the JSX is on', () => {
  const stray = (<Page><Text id="s">Hello <b>bold</b> world</Text><Text>ok</Text></Page>);
  it.each([["JSX", stray], ["a snapshot", snapshot(stray)]])("markup in an element's text: the element, listed (%s)", async (_, design) => {
    const { text, omitted, diagnostics } = await render(design, { errors: "omit" });
    expect(text.trim()).toBe("ok");
    expect(omitted).toEqual([{ path: "root.children[0]", type: "Text", id: "s", cause: { code: "jsx/markup", path: "root.children[0]" } }]);
    expect(diagnostics.find((d) => d.code === "jsx/markup")).toMatchObject({ location: { indexes: [0] }, nodeId: "s" });
    await expect(render(design)).rejects.toThrow(/jsx\/markup/);
  });

  it("more than one piece of HTML in it, from a snapshot too", async () => {
    const design = <Page><Text><b>first</b>{null}<i>second</i>{null}<u>third</u></Text><Text>keep</Text></Page>;
    for (const each of [design, snapshot(design)]) {
      const { text, omitted, diagnostics } = await render(each, { errors: "omit" });
      expect(text.trim()).toBe("keep");
      expect(omitted).toHaveLength(1);
      expect(diagnostics.filter((d) => d.code === "jsx/markup").map((d) => d.path)).toEqual(Array(3).fill("root.children[0]"));
    }
  });

  it("past what a slot before it was given", async () => {
    const design = snapshot(<Page>{slotMark("body")}<Text id="bad"><b>bad</b></Text></Page>, { fragments: { body: <><Text>one</Text>{null}<Text>two</Text></> } });
    const { text, omitted, diagnostics } = await render(design, { errors: "omit" });
    expect(text.trim().split(/\s+/)).toEqual(["one", "two"]);
    expect(omitted).toMatchObject([{ path: "root.children[3]", id: "bad", cause: { path: "root.children[3]" } }]);
    expect(diagnostics.find((d) => d.code === "jsx/markup")!.location).toEqual({ indexes: [3] });
  });

  it("past a slot whose capture was changed", async () => {
    const body = captureFragment([null, { type: "Text", children: ["slot"] }]);
    delete body.given!["fragment[0]"];
    const design = snapshot(<Page>{slotMark("body")}<Text id="bad"><b>bad</b></Text><Text id="keep">KEEP</Text></Page>, { fragments: { body } });
    const { text, omitted } = await render(design, { errors: "omit" });
    expect(omitted!.map((o) => o.id)).toEqual(["bad"]);
    expect(text).toContain("KEEP");
  });

  it("one in an element left out later goes with it", async () => {
    const { omitted, diagnostics } = await render(<Page><Section style={bad}><Text><b>x</b></Text></Section><Text>ok</Text></Page>, { errors: "omit" });
    expect(omitted!.map((o) => o.path)).toEqual(["root.children[0]"]);
    expect(diagnostics.map((d) => d.code)).toEqual(expect.arrayContaining(["jsx/markup", "style/unknown"]));
  });

  const make = (words: string) => defineElement({ type: "acme.Twice", label: "Twice", props: {}, render: () => <Text>{words}</Text> });
  const [One, Other] = [make("first"), make("second")];
  const twice = (<Page><One /><Text>ok</Text><Other /></Page>);
  it.each([["JSX", twice], ["a snapshot", snapshot(twice)]])("a type two custom elements have: every one of them, listed (%s)", async (_, design) => {
    const { text, omitted } = await render(design, { errors: "omit" });
    expect(text.trim()).toBe("ok");
    expect(omitted!.map((o) => [o.path, o.type, o.cause.code])).toEqual([["root.children[0]", "acme.Twice", "custom/duplicate"], ["root.children[2]", "acme.Twice", "custom/duplicate"]]);
  });

  it("not of a template: its rules are checked on the whole design, what fills its slots included", async () => {
    const Letter = template({ id: "acme.Letter", version: "1.0.0", label: "Letter", root: "Page", fields: { body: field.slot({ label: "Body", allow: [Text] }) }, example: {}, render: (v) => <Page><Section field="body">{v.body}</Section></Page> });
    const design = <Letter body={<><Text style={bad}>x</Text><Text>ok</Text></>} />;
    await expect(render(design, { errors: "omit" })).rejects.toThrow(/style\/unknown/);
  });

  it("lists the outermost elements only", async () => {
    const { omitted, diagnostics } = await render(<Page><Section style={bad}><Text style={bad}>x</Text></Section><Text>ok</Text></Page>, { errors: "omit" });
    expect(omitted!.map((o) => o.path)).toEqual(["root.children[0]"]);
    expect(diagnostics.filter((d) => d.code === "style/unknown")).toHaveLength(2);
  });
});

it("what a capture holds is captured again as it is", () => {
  const capture = captureFragment(<Text id="x" style={{ color: "#ff0000" }} hidden={{ mobile: true }} variant="v" {...({ field: "f" } as object)}>a</Text>);
  expect(captureFragment(capture.nodes as never).nodes).toEqual(capture.nodes);
  expect(captureFragment({ type: "Text", id: "x", props: { id: "y" } }).nodes).toMatchObject([{ id: "y" }]);
});

it("a PDF's findings are at the template's places, with their location", async () => {
  const design = (<Document><Text>a</Text>{null}<Image src={{ src: "https://example.com/a.png", width: 10, height: 10 }} alt="A" /></Document>);
  const thrown = await renderPdf(design).catch((error) => error);
  const found = thrown.diagnostics.filter((d: { code: string }) => d.code === "pdf/image");
  expect(found).toMatchObject([{ path: "root.children[2].props.src", location: { indexes: [2], key: "props", property: ["src"] } }]);
});

it("a style of a token whose value isn't one follows from the token's error", () => {
  const { diagnostics } = validate(<Email theme={{ colors: { brand: "12px" } } as never}><Text style={{ color: token("colors.brand") }}>x</Text></Email>);
  const [own, uses] = diagnostics.filter((d) => d.severity === "error");
  expect(own.path).toBe("root.theme.colors.brand");
  expect(uses).toMatchObject({ code: "theme/missing-token", path: "root.children[0].style.color", cause: { code: own.code, path: own.path } });
  expect(uses.message).not.toMatch(/no theme/);
});

const snapshotRoot = (element: React.ReactElement) => captureFragment(element).nodes;

describe("a builder design's ids and fields", () => {
  const design = (contents: object[], body: object = {}) => ({ body: { rows: [{ cells: [1], values: {}, columns: [{ values: {}, contents }] }], values: { contentWidth: "600px", ...body } } }) as never;
  const href = (to: string) => ({ name: "web", values: { href: to, target: "_self" } });
  it("a block keeps the id its links go to where the body has it too", () => {
    const { element, issues } = fromDesign(design([{ type: "button", values: { text: "Up", href: href("#top") } }, { type: "text", values: { text: "<p>Target</p>", anchor: "top" } }], { _meta: { htmlID: "top" } }));
    const nodes = JSON.stringify(snapshotRoot(element));
    expect(nodes).toContain('"id":"top"');
    expect(nodes).not.toContain("top-2");
    expect((element.props as { id?: string }).id).toBeUndefined();
    expect(issues.find((i) => i.path === "body")).toMatchObject({ field: "_meta.htmlID" });
  });
  it("a block whose id holds nothing goes by its anchor", () => {
    const { element } = fromDesign(design([{ type: "button", values: { text: "Up", href: href("#top") } }, { type: "text", values: { text: "<p>x</p>", anchor: "top", _meta: { htmlID: "-" } } }], { _meta: { htmlID: "top" } }));
    expect((element.props as { id?: string }).id).toBeUndefined();
    expect(JSON.stringify(snapshotRoot(element))).toContain('"id":"top"');
  });
  it("the body keeps its id where the other isn't drawn: a header row that's off, or an anchor beside an id", () => {
    const row = { id: "top", cells: [{ text: "H" }] };
    const table = { type: "table", values: { enableHeader: false, table: { headers: [row], rows: [{ cells: [{ text: "A" }] }], footers: [] } } };
    const both = { type: "text", values: { text: "<p>x</p>", anchor: "top", _meta: { htmlID: "mine" } } };
    for (const other of [table, both]) {
      const { element } = fromDesign(design([{ type: "button", values: { text: "Up", href: href("#top") } }, other], { _meta: { htmlID: "top" } }));
      expect((element.props as { id?: string }).id).toBe("top");
    }
  });
  it("an element with no id has none, not the root's", () => {
    const { issues } = fromDesign(design([{ type: "button", values: { text: "Up", href: href("#page") } }, { type: "heading", values: { text: "Hi", _override: { mobile: { fontSize: "0px" } } } }], { _meta: { htmlID: "page" } }));
    const issue = issues.find((i) => i.path.startsWith("root.children"));
    expect(issue).toMatchObject({ field: "mobile.fontSize" });
    expect(issue).not.toHaveProperty("id");
  });
  it("a button's label and a menu item's text are named", () => {
    const { issues } = fromDesign(design([{ type: "button", values: { text: "<img src=x>Go {% if a %}", href: href("https://example.com") } }, { type: "menu", values: { menu: { items: [{ text: "A", link: href("https://example.com") }, { text: "B {% if a %}", link: href("https://example.com") }] } } }]));
    expect(issues.map((i) => i.field)).toEqual(["text", "text", "menu.items[1].text"]);
  });
});

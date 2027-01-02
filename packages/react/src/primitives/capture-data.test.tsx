/**
 * Content captured from data: the same capture as from JSX, its children counted as given.
 */
import React from "react";
import { describe, expect, it } from "vitest";
import { inspect } from "../inspect/index";
import { FRAGMENT_LIMITS } from "./limits";
import { captureFragment, Document, Html, Page, readFragment, Section, slotMark, snapshot, Text, validate, type FragmentCapture, type FragmentChild } from "./index";

const compat = { compat: true } as object;

describe("captureFragment() from data", () => {
  it("says where a problem is counting blanks before it, as JSX does", () => {
    const x = () => {};
    const paths = (capture: FragmentCapture) => capture.diagnostics.map((d) => d.path);
    expect(paths(captureFragment([null, { type: "Text", props: { x }, children: ["a"] }]))).toEqual(["fragment[1].props.x"]);
    expect(paths(captureFragment(<>{null}<Text {...({ x } as object)}>a</Text></>))).toEqual(["fragment[1].props.x"]);
    let deep: FragmentChild = "a";
    for (let level = 0; level < 70; level++) deep = { type: "Section", children: [deep] };
    expect(paths(captureFragment([null, deep]))).toEqual(["fragment[1]"]);
  });

  it("captures what JSX captures: text joined, blanks dropped, own keys, an Html block's text, Document.Page", () => {
    const fromJsx = captureFragment(
      <Document.Page>
        <Html>{"<&"}</Html>
        <Text id="words" {...compat}>
          {"a"}
          {"b"}
        </Text>
      </Document.Page>
    );
    const fromData = captureFragment({
      type: "Document.Page",
      props: {},
      children: [
        { type: "Html", children: ["<&"] },
        { type: "Text", props: { id: "words", compat: true }, children: ["a", null, "b", false, ""] },
      ],
    });
    // The same capture: no node moved from where it was given, so there's no `given`.
    expect(fromData).toEqual(fromJsx);
    expect(fromData.nodes[0]).toMatchObject({ type: "DocumentPage", children: [{ type: "Html", props: { html: "&lt;&amp;" } }, { type: "Text", id: "words", children: ["ab"] }] });
    expect(fromData.diagnostics.map((d) => d.code)).toEqual(["jsx/compat"]);
  });

  it("puts a built-in's variant, tokens, theme and field on it, and keeps a custom element's as props; numbers are text", () => {
    const capture = captureFragment([
      { type: "Section", props: { tokens: { colors: { brand: "#000000" } }, hidden: { mobile: true } }, children: [{ type: "Text", props: { variant: "lead", field: "headline" }, children: ["Day ", 3] }] },
      { type: "acme.Card", props: { variant: "big", style: { padding: 4 } } },
    ]);
    expect(capture.nodes).toEqual([
      { type: "Section", tokens: { colors: { brand: "#000000" } }, hidden: { mobile: true }, children: [{ type: "Text", variant: "lead", field: "headline", children: ["Day 3"] }] },
      { type: "acme.Card", props: { variant: "big" }, style: { padding: 4 }, children: [] },
    ]);
  });

  it("keeps a type it doesn't know, which reading says where it's used, and counts children as given there", () => {
    const capture = captureFragment([{ type: "Text", children: ["a", null, "b", { type: "Span", props: { style: { nope: 1 } }, children: ["x"] }] }, "", { type: "Nope" }]);
    expect(capture.given).toEqual({ "fragment[0].children[1]": 3, "fragment[1]": 2 });
    const design = snapshot(
      <Page>
        <Section>{slotMark("content")}</Section>
      </Page>,
      { fragments: { content: capture } }
    );
    const paths = validate(design).diagnostics.map((d) => [d.code, d.path]);
    expect(paths).toEqual([
      ["style/unknown", "root.children[0].children[0].children[3].style.nope"],
      ["node/unknown-type", "root.children[0].children[2].type"],
    ]);
    // Stored and read back, it counts the same.
    const stored = snapshot(
      <Page>
        <Section>{slotMark("content")}</Section>
      </Page>,
      { fragments: { content: readFragment(JSON.parse(JSON.stringify(capture))) } }
    );
    expect(validate(stored).diagnostics.map((d) => [d.code, d.path])).toEqual(paths);
  });

  it("refuses a given that isn't paths to indexes, and takes JSX or data only", () => {
    const capture = JSON.parse(JSON.stringify(captureFragment({ type: "Text", children: ["a"] })));
    expect(() => readFragment({ ...capture, given: { "fragment[0]": -1 } })).toThrow(/given maps a node's path/);
    expect(() => readFragment({ ...capture, given: { nope: 1 } })).toThrow(/given maps a node's path/);
    expect(() => captureFragment(42 as never)).toThrow(/takes JSX or data/);
    expect(() => captureFragment({ props: {} } as never)).toThrow(/takes JSX or data/);
  });
});

describe("what a capture dropped is counted", () => {
  const bad = (id: string) => ({ type: "Text", props: { id, nope: 1 }, children: ["x"] });
  const after = <Text id="after" {...({ nope: 1 } as object)}>x</Text>;
  /** Each problem's element, by its id, and the index it's said to be at in the Section. */
  const places = (children: React.ReactNode, fragments: Record<string, FragmentCapture>) => {
    const design = snapshot(<Page><Section>{children}</Section></Page>, { fragments });
    const { diagnostics, nodes } = inspect(design);
    const found = diagnostics.map((d) => [d.location!.indexes[1], d.path.replace(/^root\.children\[0\]\.children\[(\d+)\].*$/, "$1")]);
    for (const [index, inPath] of found) expect(String(index)).toBe(inPath);
    // inspect() lists each element at the same place, its own problem on it.
    const listed = nodes.slice(2).map((node) => [node.id, Number(/\[(\d+)\]$/.exec(node.path)![1]), node.problems.length]);
    expect(listed.map(([, index]) => index)).toEqual(found.map(([index]) => index));
    expect(listed.every(([, , problems]) => problems === 1)).toBe(true);
    return Object.fromEntries(listed.map(([id, index]) => [id, index]));
  };
  // As captured, and stored and read back.
  const ways: Array<[string, (data: FragmentChild[]) => FragmentCapture]> = [
    ["captured", (data) => captureFragment(data)],
    ["stored", (data) => readFragment(JSON.parse(JSON.stringify(captureFragment(data))))],
  ];

  it.each(ways)("for what follows the slot, wherever the blanks were (%s)", (_, capture) => {
    const at = (data: FragmentChild[]) => places([<React.Fragment key="slot">{slotMark("content")}</React.Fragment>, React.cloneElement(after, { key: "after" })], { content: capture(data) });
    expect(at([bad("a")])).toEqual({ a: 0, after: 1 });
    expect(at(["", bad("a")])).toEqual({ a: 1, after: 2 });
    expect(at([bad("a"), null])).toEqual({ a: 0, after: 2 });
    expect(at(["", bad("a"), null, bad("b"), false, ""])).toEqual({ a: 1, b: 3, after: 6 });
    expect(at([null, ""])).toEqual({ after: 2 });
    expect(at([])).toEqual({ after: 0 });
  });

  it.each(ways)("with more than one slot in an element (%s)", (_, capture) => {
    const children = [
      <React.Fragment key="1">{slotMark("one")}</React.Fragment>,
      React.cloneElement(after, { key: "between", id: "between" }),
      <React.Fragment key="2">{slotMark("two")}</React.Fragment>,
      React.cloneElement(after, { key: "after" }),
    ];
    expect(places(children, { one: capture(["", bad("a"), ""]), two: capture([null, bad("b"), bad("c"), null]) })).toEqual({ a: 1, between: 3, b: 5, c: 6, after: 8 });
  });

  it("only where it isn't what the nodes say", () => {
    expect(captureFragment([bad("a")])).not.toHaveProperty("given");
    expect(captureFragment([bad("a"), null]).given).toEqual({ "fragment[1]": 2 });
    expect(captureFragment([""]).given).toEqual({ "fragment[0]": 1 });
    expect(captureFragment(["a", "b"]).given).toEqual({ "fragment[1]": 2 });
  });

  it.each(ways)("for text too, where its place is said (%s)", (_, capture) => {
    const design = snapshot(<Page><Section>{slotMark("content")}</Section></Page>, { fragments: { content: capture(["", null, "oops", { type: "Text", children: ["fine"] }]) } });
    const { diagnostics } = validate(design);
    expect(diagnostics.map((d) => [d.code, d.path, d.location?.indexes])).toEqual([["children/text-not-allowed", "root.children[0].children[2]", [0, 2]]]);
  });
});

describe("content given as data is held to a fragment's limits", () => {
  const { depth, bytes, tooDeep, tooLarge } = FRAGMENT_LIMITS;
  const said = (capture: FragmentCapture) => capture.diagnostics.map((d) => [d.severity, d.code, d.path]);
  /** What reading the stored capture says: the same data refused, or read. */
  const read = (nodes: unknown[]) => {
    try {
      readFragment({ kind: "hyper-elements.fragment", version: 1, nodes, diagnostics: [], aborted: false });
      return undefined;
    } catch (error) {
      return (error as { diagnostics: Array<{ code: string }> }).diagnostics.map((d) => d.code);
    }
  };
  const columns = (levels: number, innermost: object = {}) => {
    let node: { type: string; children: unknown[] } = { type: "Column", children: [], ...innermost };
    for (let i = 1; i < levels; i++) node = { type: "Column", children: [node] };
    return node as never;
  };
  const lists = (levels: number) => {
    let value: unknown = 1;
    for (let i = 0; i < levels; i++) value = [value];
    return value;
  };

  it("in depth, its elements and its values, at the level readFragment() stops at", () => {
    const cases: Array<[data: object, deep: boolean]> = [
      [columns(depth), false],
      [columns(depth + 1), true],
      [columns(500), true],
      // A node's props are its first level of values.
      [{ type: "Text", props: { x: lists(depth - 2) }, children: [] }, false],
      [{ type: "Text", props: { x: lists(depth - 1) }, children: [] }, true],
      [columns(depth - 1, { props: { x: 1 } }), false],
      [columns(depth, { props: { x: 1 } }), true],
    ];
    for (const [data, deep] of cases) {
      const capture = captureFragment([{ type: "Text", children: ["first"] }, data] as never);
      expect(read([data])).toEqual(deep ? [tooDeep] : undefined);
      expect(said(capture)).toEqual(deep ? [["error", tooDeep, "fragment[1]"]] : []);
      expect([capture.aborted, capture.nodes.length]).toEqual(deep ? [true, 0] : [false, 2]);
      // Either way it's stored and read back.
      expect(readFragment(JSON.parse(JSON.stringify(capture)))).toEqual(capture);
    }
  });

  it("in size, at the byte readFragment() stops at", () => {
    const sized = (size: number) => {
      const room = size - new TextEncoder().encode(JSON.stringify(captureFragment([{ type: "Text", children: ["é"] }]))).length;
      return captureFragment([{ type: "Text", children: [`é${"x".repeat(room)}`] }]);
    };
    const most = sized(bytes);
    expect([said(most), most.nodes.length]).toEqual([[], 1]);
    expect(readFragment(JSON.parse(JSON.stringify(most))).nodes).toHaveLength(1);
    const over = sized(bytes + 1);
    expect([said(over), over.nodes, over.aborted]).toEqual([[["error", tooLarge, "fragment"]], [], true]);
    expect(over.diagnostics[0].message).toContain(`this one is ${bytes + 1}`);
  });

  it("and a design it's put in says so, without reading it", () => {
    const { valid, diagnostics } = validate(snapshot(<Page><Section>{slotMark("content")}</Section></Page>, { fragments: { content: captureFragment(columns(depth + 1)) } }));
    expect(valid).toBe(false);
    expect(diagnostics.map((d) => [d.code, d.path])).toEqual([[tooDeep, "values.content"]]);
  });
});

describe("data is text and nodes whose type is text", () => {
  const word = <Text>word</Text>;
  const node = { type: "Text", children: ["fine"] };
  /** What capturing it throws: a TypeError, with none of a component's source in what it says. */
  const refused = (data: unknown) => {
    let thrown: unknown;
    try {
      captureFragment(data as never);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(TypeError);
    const { message } = thrown as TypeError;
    expect(message).not.toMatch(/=>|function ?\w*\(|\[object/);
    return message;
  };

  // Each place is the data's own: the blanks before it are counted.
  it.each<[where: string, data: unknown, place: string]>([
    ["at the top of a list", [word, <Text key="b">b</Text>], "fragment[0]"],
    ["after blanks and a node", ["", node, null, word], "fragment[3]"],
    ["in a nested list", [node, [null, [word]]], "fragment[2]"],
    ["in a node's children", [{ type: "Column", children: [node, "", word] }], "fragment[0].children[2]"],
    ["in a node's props.children", [{ type: "Column", props: { children: [node, word] } }], "fragment[0].children[1]"],
    ["as a node's props.children", [{ type: "Column", props: { children: word } }], "fragment[0].children[0]"],
    ["in a single node's children", { type: "Column", children: ["", word] }, "fragment[0].children[1]"],
    ["as a single node's children", { type: "Column", children: word }, "fragment[0].children[0]"],
    ["deeper, past blanks at each level", [null, { type: "Section", children: ["", { type: "Column", children: [false, word] }] }], "fragment[1].children[1].children[1]"],
    ["in an Html block, which holds text", [{ type: "Html", children: ["<b>", word] }], "fragment[0].children[1]"],
    ["a tag, whose type is text", [<b key="b">b</b>], "fragment[0]"],
    ["a Fragment", [<React.Fragment key="f">{word}</React.Fragment>], "fragment[0]"],
  ])("refuses JSX %s, and says to write it all as JSX or all as data", (_, data, place) => {
    const message = refused(data);
    expect(message).toContain(`${place} is JSX inside data`);
    expect(message).toContain("in a Fragment (<>…</>)");
  });

  it.each<[what: string, data: unknown, said: string]>([
    ["a function", [node, { type: Text, children: ["a"] }], "fragment[1]'s type is function"],
    ["an object", [{ type: { name: "Text" } }], "fragment[0]'s type is object"],
    ["a list", [{ type: ["Text"] }], "fragment[0]'s type is object"],
    ["a symbol", [{ type: Symbol("Text") }], "fragment[0]'s type is symbol"],
    ["a number", [{ type: 1 }], "fragment[0]'s type is number"],
    ["null", [{ type: null }], "fragment[0]'s type is null"],
    ["missing", ["", { props: {} }], "fragment[1]'s type is undefined"],
    ["a function, in a node's children", { type: "Column", children: [null, { type: Text }] }, "fragment[0].children[1]'s type is function"],
    ["a function, in a node's props.children", [{ type: "Column", props: { children: { type: Text } } }], "fragment[0].children[0]'s type is function"],
    ["missing: the component itself is in the list", [Text], "fragment[0]'s type is undefined"],
  ])("refuses a node whose type is %s", (_, data, said) => {
    expect(refused(data)).toContain(said);
  });

  it("reads a type once: what is checked is what is kept", () => {
    let reads = 0;
    const data = { get type() { return reads++ ? Text : "Text"; }, children: ["a"] };
    expect(captureFragment([data] as never).nodes).toEqual([{ type: "Text", children: ["a"] }]);
    expect(reads).toBe(1);
  });

  it("takes the same elements in a Fragment, or each as data", () => {
    const fromJsx = captureFragment(<><Text>a</Text><Text id="b">b</Text></>);
    expect(fromJsx.nodes).toEqual([{ type: "Text", children: ["a"] }, { type: "Text", id: "b", children: ["b"] }]);
    expect(captureFragment([{ type: "Text", children: ["a"] }, { type: "Text", props: { id: "b" }, children: "b" }])).toEqual(fromJsx);
    expect(captureFragment(word)).toEqual(captureFragment({ type: "Text", children: "word" }));
  });
});

/**
 * Content captured from data: the same capture as from JSX, its children counted as given.
 */
import React from "react";
import { describe, expect, it } from "vitest";
import { inspect } from "../inspect/index";
import { captureFragment, Document, Html, Page, readFragment, Section, slotMark, snapshot, Text, validate, type FragmentCapture, type FragmentChild } from "./index";

const compat = { compat: true } as object;

describe("captureFragment() from data", () => {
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

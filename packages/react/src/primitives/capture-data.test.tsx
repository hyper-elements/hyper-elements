/**
 * Content captured from data: the same capture as from JSX, its children counted as given.
 */
import React from "react";
import { describe, expect, it } from "vitest";
import { captureFragment, Document, Html, Page, readFragment, Section, slotMark, snapshot, Text, validate } from "./index";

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

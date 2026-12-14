/**
 * Paths count children as given: text joined, blanks and what couldn't be read dropped move no element's path, in
 * any stage, and leaving an element out (validating past an error) moves no other's.
 */
import { describe, expect, it } from "vitest";
import { checkDocument } from "../src";
import { checkTemplate, renderTemplate, validateTemplate } from "../src/writers";

const image = (width: number) => ({ type: "Image", props: { src: { src: "https://example.com/a.png", width: 100, height: 50 }, alt: "" }, style: { width } });
const page = (children: unknown[]) => ({ root: { type: "Page", children } });
const paths = (list: Array<{ path: string; code: string }>, code: string) => list.filter((d) => d.code === code).map((d) => d.path);

describe("paths count children as given", () => {
  it("in reading: a Span after joined text and a blank", () => {
    const { diagnostics } = checkDocument(page([{ type: "Text", children: ["a", "", "b", { type: "Span", style: { nope: 1 }, children: ["c"] }] }]));
    expect(paths(diagnostics, "style/unknown")).toEqual(["root.children[0].children[3].style.nope"]);
  });

  it("in layout, past a blank and an element that couldn't be read", () => {
    const { diagnostics } = validateTemplate(page(["", { type: "Nope" }, image(9999)]));
    expect(paths(diagnostics, "node/unknown-type")).toEqual(["root.children[1].type"]);
    expect(paths(diagnostics, "layout/overflow")).toEqual(["root.children[2]"]);
  });

  it("in a document read already: the indexes it was first given", () => {
    const read = checkDocument(page(["", image(9999)])).document!;
    expect(paths(renderTemplate(read).diagnostics, "layout/overflow")).toEqual(["root.children[1]"]);
  });

  it("after an element left out for an error", () => {
    const checked = checkTemplate(page([{ type: "Text", props: { nope: 1 }, children: ["x"] }, "", image(9999)]));
    expect(checked.omitted.map((o) => o.path)).toEqual(["root.children[0]"]);
    expect(paths(checked.diagnostics, "layout/overflow")).toEqual(["root.children[2]"]);
    expect(checked.prepared.resolved?.root.children).toHaveLength(1);
  });
});

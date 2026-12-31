import { describe, expect, it } from "vitest";
import { attributesOf, closing, tangled, tokens, withoutHidden } from "./tokens";

const kinds = (html: string) => [...tokens(html)].map(({ kind, name, start, end }) => `${kind}${name && ` ${name}`}: ${html.slice(start, end)}`);

describe("tokens()", () => {
  it("tells tags, comments and text apart as a browser does", () => {
    expect(kinds('a < b<p title="x>y">c</p >')).toEqual(["text: a < b", 'open p: <p title="x>y">', "text: c", "close p: </p >"]);
    expect(kinds("< p>a< /p>")).toEqual(["text: < p>a< /p>"]);
    expect(kinds("<!-- <p> --><!--><?php x ?></ b><!x>a")).toEqual(["comment: <!-- <p> -->", "comment: <!-->", "comment: <?php x ?>", "comment: </ b>", "comment: <!x>", "text: a"]);
    expect(kinds("<style>/* </div> */</style><DIV/>")).toEqual(["open style: <style>/* </div> */</style>", "open div: <DIV/>"]);
  });

  it("closes an svg or math by a `/` of its tag's own, and no other element", () => {
    for (const svg of ["<svg/>", '<svg a="b"/>', "<svg a=b />", "<math a/>"]) expect(kinds(`${svg}<b>c</b>`)[0]).toBe(`open ${svg.slice(1, svg[1] === "s" ? 4 : 5)}: ${svg}`);
    for (const open of ["<svg a=b/>", "<style/>"]) expect(kinds(`${open}<b>c</b>`)).toHaveLength(1);
  });

  it("covers all of the markup, each part once, whatever it is", () => {
    for (const html of ["", "<", "<p", '<p title="a', "<!-- a", "</", "<style>a", "a<b/c=d>e</b", "<a href=x/>y"]) expect([...tokens(html)].map(({ start, end }) => html.slice(start, end)).join("")).toBe(html);
  });

  it("reads huge markup that never ends in a moment", () => {
    const start = Date.now();
    for (const part of ["<!--", "< p", '<a title="', "<style>", "<p"]) expect([...tokens(part.repeat(20_000))].length).toBeGreaterThan(0);
    expect(Date.now() - start).toBeLessThan(2_000);
  });
});

describe("attributesOf()", () => {
  it("takes the first of a name, quoted, bare or with no value", () => {
    expect([...attributesOf(` hidden STYLE=color:red title="a>b" title='c' /`)].sort()).toEqual([["hidden", ""], ["style", "color:red"], ["title", "a>b"]]);
  });
});

describe("closing()", () => {
  it("finds an element's end past those nested in it, commented out or in a value", () => {
    const html = '<div><div/></div><!-- </div> --><b title="</div>">a</b></div>z';
    expect(html.slice(closing(html, "div", 5)!.end)).toBe("z");
    expect(closing("<div>a", "div", 5)).toBeNull();
  });
});

describe("tangled()", () => {
  it("is what keeps markup from being read a block at a time, or undefined", () => {
    expect(tangled('<p>a <b>b</b><br></p><!-- <i> --><a href="#">c<a href="#">d</a></a>')).toBeUndefined();
    expect(tangled("<p>a <b>b</p><p>c</b></p>")).toBe("tags that end out of order");
    expect(tangled("<p>a</p><style>b</style>")).toBe("<style>");
    expect(tangled("<p>a</p><!-- b")).toBe("a comment that never ends");
  });
});

describe("withoutHidden()", () => {
  it("takes out what a browser doesn't show, and says each", () => {
    const left: string[] = [];
    expect(withoutHidden('a<b hidden>b<i>c</i></b>d<br hidden><p style="color:red;display:none">e<p>f</p>', left)).toBe("ad<p>f</p>");
    expect(left).toEqual(["<b>", "<p>"]);
    expect(withoutHidden('<p style="x-display:none">a</p>', [])).toBe('<p style="x-display:none">a</p>');
  });
});

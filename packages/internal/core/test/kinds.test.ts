import {
  video,
  videoParts, asset, attributes, border, color, enumOf, flex, fontFaces, fontFamily, fontStack, fontWeight, insets, length, lineHeight, link, number, radius, relativeSize, runFontSize, text, textShadow, type Kind } from "../src";

const value = (kind: Kind<any, any>, input: unknown) => {
  const parsed = kind.parse(input);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.value;
};
const rejects = (kind: Kind<any, any>, input: unknown) => expect(kind.parse(input).ok).toBe(false);

describe("color", () => {
  it("normalizes hex, rgb and names", () => {
    expect(value(color(), "#ABC")).toBe("#aabbcc");
    expect(value(color(), "#0879A1")).toBe("#0879a1");
    expect(value(color(), "#0879a1ff")).toBe("#0879a1");
    expect(value(color(), "#00000080")).toBe("rgba(0, 0, 0, 0.502)");
    expect(value(color(), "rgb(8, 121, 161)")).toBe("#0879a1");
    expect(value(color(), "rgba(0,0,0,0.5)")).toBe("rgba(0, 0, 0, 0.5)");
    expect(value(color(), "rgba(0, 0, 0, 1)")).toBe("#000000");
    expect(value(color(), "RebeccaPurple")).toBe("rebeccapurple");
  });
  it("rejects what isn't a color", () => {
    for (const input of ["#12", "blu", "rgb(300, 0, 0)", "rgba(0,0,0,2)", "url(x)", "red; background: url(x)", 3]) rejects(color(), input);
  });
});

describe("length", () => {
  it("takes px as numbers and other units as strings", () => {
    expect(value(length(), 12)).toBe(12);
    expect(value(length(), "12px")).toBe(12);
    expect(value(length(), "12")).toBe(12);
    expect(value(length(["px", "%"]), "50%")).toBe("50%");
  });
  it("rejects units the property doesn't take, and negatives", () => {
    rejects(length(), "50%");
    rejects(length(), -1);
    rejects(length(), "1em");
    rejects(length(), "calc(100% - 2px)");
    expect(value(length(["px"], { min: -100 }), -2)).toBe(-2);
  });
});

describe("a run's font size and text shadow", () => {
  it("takes a font size in px, or relative to the text around it in em or %", () => {
    expect(value(runFontSize(), 12)).toBe(12);
    expect(value(runFontSize(), "12px")).toBe(12);
    expect(value(runFontSize(), "1.5em")).toBe("1.5em");
    expect(value(runFontSize(), " 150% ")).toBe("150%");
    expect([relativeSize("1.5em"), relativeSize("150%"), relativeSize(".5em"), relativeSize(12), relativeSize("12px")]).toEqual([1.5, 1.5, 0.5, undefined, undefined]);
    for (const input of [0, "0em", "-1em", "0%", "1rem", "12pt", "large", "calc(1em + 2px)", "1.5em;color:red"]) rejects(runFontSize(), input);
  });
  it("takes a text shadow as CSS writes one, each length in px and its color as Elements holds one", () => {
    expect(value(textShadow(), "1px 1px 2px #000")).toBe("1px 1px 2px #000000");
    expect(value(textShadow(), "red 0 -1px")).toBe("0px -1px red");
    expect(value(textShadow(), "1 1 rgba(0, 0, 0, 0.5), 2px 2px 4px #FFF")).toBe("1px 1px rgba(0, 0, 0, 0.5), 2px 2px 4px #ffffff");
    expect(value(textShadow(), "none")).toBe("none");
    // Not a shadow, or one CSS reads as more than its look.
    for (const input of ["1px", "1px 1px 1px 1px #000", "1px red 1px", "1px 1px red blue", "1px 1px -2px #000", "1em 1em #000", "1px 1px url(x)", "1px 1px 2px #000; color: red", '1px 1px 2px #000"><b>', "", 3]) rejects(textShadow(), input);
  });
});

describe("insets", () => {
  it("reads every form into four sides", () => {
    const all = { top: 8, right: 8, bottom: 8, left: 8 };
    expect(value(insets(), 8)).toEqual(all);
    expect(value(insets(), "8px")).toEqual(all);
    expect(value(insets(), "8px 16px")).toEqual({ top: 8, right: 16, bottom: 8, left: 16 });
    expect(value(insets(), "1px 2px 3px")).toEqual({ top: 1, right: 2, bottom: 3, left: 2 });
    expect(value(insets(), [1, 2, 3, 4])).toEqual({ top: 1, right: 2, bottom: 3, left: 4 });
    expect(value(insets(), { top: 4 })).toEqual({ top: 4, right: 0, bottom: 0, left: 0 });
  });
  it("rejects percentages, extra sides and too many values", () => {
    rejects(insets(), "10%");
    rejects(insets(), [1, 2, 3, 4, 5]);
    rejects(insets(), { inline: 4 });
  });
});

describe("border", () => {
  const side = { width: 1, style: "solid", color: "#cccccc" };
  it("reads a CSS shorthand, a side for all sides, and sides", () => {
    expect(value(border(), "1px solid #ccc")).toEqual({ top: side, right: side, bottom: side, left: side });
    expect(value(border(), { color: "#ccc" })).toEqual({ top: side, right: side, bottom: side, left: side });
    expect(value(border(), { bottom: "2px dashed rgba(0, 0, 0, 0.5)" })).toEqual({ bottom: { width: 2, style: "dashed", color: "rgba(0, 0, 0, 0.5)" } });
  });
  it("rejects unknown words and mixed forms", () => {
    rejects(border(), "1px groove #ccc");
    rejects(border(), { top: "1px solid red", width: 2 });
  });
});

describe("radius", () => {
  it("is one number when every corner is the same", () => {
    expect(value(radius(), "4px")).toBe(4);
    expect(value(radius(), [4, 4, 4, 4])).toBe(4);
    expect(value(radius(), { topLeft: 4, topRight: 4 })).toEqual({ topLeft: 4, topRight: 4, bottomRight: 0, bottomLeft: 0 });
  });
});

describe("fonts", () => {
  it("takes a font stack, and points a web font to the root's fonts", () => {
    expect(value(fontFamily(), " Inter, Arial, sans-serif ")).toBe("Inter, Arial, sans-serif");
    expect(fontFamily().parse({ name: "Inter", src: "https://fonts.example.com/inter.woff2" })).toMatchObject({ ok: false, message: expect.stringContaining("root's fonts") });
    expect(fontStack(`'Brand Sans', "Other", Arial ,sans-serif`)).toEqual(["Brand Sans", "Other", "Arial", "sans-serif"]);
  });
  it("takes web fonts: a family's file for each weight and style", () => {
    expect(
      value(fontFaces(), [
        { family: " Inter ", src: "https://fonts.example.com/inter-400.woff2", weight: "normal" },
        { family: "Inter", src: "https://fonts.example.com/inter-700.woff2", weight: 700, style: "italic", format: "woff2" },
        { family: "Inter Variable", src: "data:font/woff2;base64,AAAA", weight: "100 900" },
      ])
    ).toEqual([
      { family: "Inter", src: "https://fonts.example.com/inter-400.woff2", weight: 400 },
      { family: "Inter", src: "https://fonts.example.com/inter-700.woff2", weight: 700, style: "italic", format: "woff2" },
      { family: "Inter Variable", src: "data:font/woff2;base64,AAAA", weight: [100, 900] },
    ]);
  });
  it("reads a variable font's weight range again as it read it (a template's fonts are checked more than once)", () => {
    const once = value(fontFaces(), [{ family: "Inter Variable", src: "https://fonts.example.com/inter.woff2", weight: "100 900" }]);
    expect(value(fontFaces(), once)).toEqual(once);
    rejects(fontFaces(), [{ family: "Inter", src: "https://x.test/a.woff2", weight: [900, 100] }]);
  });
  it("takes a variable font's weight range as two weights, as its type and its JSON schema say", () => {
    const face = { family: "Inter Variable", src: "https://fonts.example.com/inter.woff2", weight: [100, 900] as const };
    expect(value(fontFaces(), [face])).toEqual([{ ...face, weight: [100, 900] }]);
    const weight = (fontFaces().jsonSchema() as { items: { anyOf: Array<{ properties: { weight?: { anyOf: Array<Record<string, unknown>> } } }> } }).items.anyOf[0].properties.weight!;
    expect(weight.anyOf).toContainEqual({ type: "array", items: { type: "integer", minimum: 1, maximum: 1000 }, minItems: 2, maxItems: 2 });
    for (const range of [[100], [100, 400, 900], [100.5, 900], [0, 900]]) rejects(fontFaces(), [{ ...face, weight: range }]);
  });

  it("takes stylesheet web fonts with https URLs only, and rejects invalid entries", () => {
    expect(
      value(fontFaces(), [
        { family: " Sample ", stylesheet: " https://fonts.googleapis.com/css2?family=Sample:wght@300;400;700&display=swap ", weights: [700, 300, 400, 300] },
        { family: "Inter", src: "https://fonts.example.com/inter.woff2" },
      ])
    ).toEqual([
      { family: "Sample", stylesheet: "https://fonts.googleapis.com/css2?family=Sample:wght@300;400;700&display=swap", weights: [300, 400, 700] },
      { family: "Inter", src: "https://fonts.example.com/inter.woff2" },
    ]);
    for (const url of [
      "http://example.com/sample.css",
      "javascript:alert(1)",
      "data:text/css,@font-face{}",
      "//example.com/sample.css",
      "/sample.css",
      "https:example.com/sample.css",
      "https://",
      "https://example.com/a\n.css",
      "",
    ]) {
      rejects(fontFaces(), [{ family: "Sample", stylesheet: url }]);
    }
    rejects(fontFaces(), [{ family: "Sample, Arial", stylesheet: "https://example.com/sample.css" }]);
    rejects(fontFaces(), [{ family: "In</style>", stylesheet: "https://example.com/sample.css" }]);
    rejects(fontFaces(), [{ family: "Sample", stylesheet: "https://example.com/sample.css", src: "https://example.com/sample.woff2" }]);
    rejects(fontFaces(), [{ family: "Sample", stylesheet: "https://example.com/sample.css", weight: 400 }]);
    for (const weights of [400, ["400"], [0], [400.5], [1001]]) {
      rejects(fontFaces(), [{ family: "Sample", stylesheet: "https://example.com/sample.css", weights }]);
    }
  });
  it("rejects what would break out of CSS", () => {
    rejects(fontFamily(), "Arial; } body { color: red");
    rejects(fontFaces(), [{ family: "Inter", src: "javascript:alert(1)" }]);
    rejects(fontFaces(), [{ family: "Inter", src: "data:text/html,<script>x</script>" }]);
    rejects(fontFaces(), [{ family: "In</style>", src: "https://x.test/a.woff2" }]);
    rejects(fontFaces(), [{ family: "Inter, Arial", src: "https://x.test/a.woff2" }]);
    rejects(fontFaces(), [{ family: "Inter", src: "https://x.test/a.woff2", weight: "900 100" }]);
    rejects(fontFaces(), [{ family: "Inter", src: "https://x.test/a.woff2", format: "eot" }]);
    rejects(fontFaces(), [{ family: "Inter", src: "https://x.test/a.woff2", unicodeRange: "U+0000" }]);
  });
  it("reads weights and line heights", () => {
    expect(value(fontWeight(), "bold")).toBe(700);
    rejects(fontWeight(), 450);
    expect(value(lineHeight(), 1.5)).toBe(1.5);
    expect(value(lineHeight(), "150%")).toBe(1.5);
    expect(value(lineHeight(), "24px")).toBe("24px");
    expect(value(lineHeight(), "normal")).toBe("normal");
    rejects(lineHeight(), "1.5");
    rejects(lineHeight(), 0);
  });
});

describe("links and images", () => {
  it("reads a URL without an email service's tags, which its service may fill in with nothing", () => {
    for (const url of ["<%a%>javascript:alert(1)", "java<%a%>script:alert(1)", "{{a}}javascript:alert(1)", "{% if a %}javascript:alert(1)", "{{ a }}data:text/html,x", "\uFDD00\uFDD1javascript:alert(1)"]) {
      rejects(link(), url);
      rejects(asset(), url);
    }
    expect(value(link(), "{{base}}/path")).toBe("{{base}}/path");
    expect(value(link(), "<%unsubscribe%>")).toBe("<%unsubscribe%>");
    expect(value(asset(), "{{cdn}}/a.png")).toBe("{{cdn}}/a.png");
  });

  it("keeps safe URLs and merge tags", () => {
    expect(value(link(), "https://example.com")).toBe("https://example.com");
    expect(value(link(), "mailto:hi@example.com")).toBe("mailto:hi@example.com");
    expect(value(link(), "{{unsubscribe_url}}")).toBe("{{unsubscribe_url}}");
    expect(value(link(), { href: "/docs", target: "_blank" })).toEqual({ href: "/docs", target: "_blank" });
    // Opening in a frame's parent, or the whole window, from a page shown in a frame.
    expect(value(link(), { href: "/docs", target: "_parent" })).toEqual({ href: "/docs", target: "_parent" });
    expect(value(link(), { href: "/docs", target: "_top" })).toEqual({ href: "/docs", target: "_top" });
    expect(value(asset(), { src: "https://example.com/a.png", width: 120 })).toEqual({ src: "https://example.com/a.png", width: 120 });
    expect(value(asset(), "data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
  });
  it("rejects scripts, data and files, however they're written", () => {
    for (const input of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "java\nscript:alert(1)", "data:text/html,<b>", "vbscript:x", "file:///etc/passwd"]) rejects(link(), input);
    rejects(asset(), "data:text/html;base64,AAAA");
    rejects(asset(), "javascript:alert(1)");
    for (const badSize of [Infinity, -Infinity, NaN, 0, -10]) {
      rejects(asset(), { src: "https://example.com/a.png", width: badSize });
      rejects(asset(), { src: "https://example.com/a.png", height: badSize });
    }
    rejects(link(), { href: "https://example.com", target: "frame" });
  });
  it("takes a link to nothing only as { href: \"\" }: an empty string is a mistake", () => {
    expect(value(link(), { href: "" })).toEqual({ href: "" });
    expect(value(link(), { href: "", target: "_blank" })).toEqual({ href: "", target: "_blank" });
    rejects(link(), "");
    rejects(link(), "  ");
    rejects(link(), { href: "  " });
  });
  it("takes a link's other attributes, not its handlers, href or style, nor a name that could end the tag", () => {
    expect(value(attributes(), { class: "cta", "data-x": "1", target: "_top" })).toEqual({ class: "cta", "data-x": "1", target: "_top" });
    for (const input of [{ onclick: "x()" }, { ONCLICK: "x()" }, { href: "x" }, { style: "x" }, { 'a"b': "x" }, { "a b": "x" }, { class: 1 }, "class"]) rejects(attributes(), input);
  });
});

describe("the other kinds", () => {
  it("checks choices, numbers, text and flex", () => {
    expect(value(enumOf(["a", "b"]), "a")).toBe("a");
    rejects(enumOf(["a", "b"]), "c");
    expect(value(number({ min: 0, max: 1 }), 0.5)).toBe(0.5);
    rejects(number({ integer: true }), 0.5);
    rejects(text({ maxLength: 2 }), "abc");
    expect(value(flex(), "none")).toBe("none");
    rejects(flex(), -1);
  });
});

describe("video()", () => {
  it("takes a YouTube or Vimeo link and works out its player and, for YouTube, its thumbnail, without the network", () => {
    for (const url of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ", "https://www.youtube.com/watch?list=x&v=dQw4w9WgXcQ&t=1", "https://youtube.com/shorts/dQw4w9WgXcQ"]) {
      expect(video().parse(url)).toEqual({ ok: true, value: url });
      expect(videoParts(url)).toEqual({ provider: "youtube", id: "dQw4w9WgXcQ", embed: "https://www.youtube.com/embed/dQw4w9WgXcQ", thumbnail: "https://img.youtube.com/vi/dQw4w9WgXcQ/0.jpg" });
    }
    expect(videoParts("https://vimeo.com/76979871")).toEqual({ provider: "vimeo", id: "76979871", embed: "https://player.vimeo.com/video/76979871" });
    for (const url of ["http://youtu.be/dQw4w9WgXcQ", "https://example.com/v.mp4", "javascript:alert(1)", 42]) expect(video().parse(url).ok).toBe(false);
  });
});


/**
 * An Email's pictures: each Canvas in it, and each Svg on its own, cut out and written as an Image of a PNG file under
 * `assets.baseUrl` (writers/email/pictures.ts). What's drawn, and how, is the image entry's (@hyper-elements/react's
 * image tests); here, what core writes, names and says.
 */
import { JSDOM } from "jsdom";
import { ElementsError } from "../../src/diagnostics";
import { drawPicture, finishRender, pictureHash, prepareTemplate, renderTemplate, validateTemplate, type EmailPicture, type PictureDrawer, type PictureSource } from "../../src/writers";
import { drawingOf } from "../../src/writers/email/pictures";
import { stylesOfText, type ResolvedNode } from "../../src/resolve";
import { defineCustomComponent, PLUGIN_API } from "../../src";

const email = (children: unknown[], extra: Record<string, unknown> = {}) => ({ root: { type: "Email", props: { width: 600 }, children, ...extra } });

/** A drawer that draws nothing: what it was asked to draw is kept, and each file is a byte of the call's number. */
function drawer(key = "k"): PictureDrawer & { asked: PictureSource[] } {
  const asked: PictureSource[] = [];
  return { key, suffix: "2x", extension: "png", contentType: "image/png", asked, draw: async (picture) => (asked.push(picture), { bytes: new Uint8Array([asked.length]), diagnostics: [] }) };
}
const assets = (draw = drawer()) => ({ baseUrl: "https://cdn.example.com/email/", draw });

const card = (extra: Record<string, unknown> = {}, children: unknown[] = [{ type: "Text", children: ["Launch night"] }]) => ({
  type: "Canvas",
  props: { width: 300, height: 100, alt: "Launch night" },
  style: { backgroundColor: "#1e1b4b", color: "#ffffff" },
  children,
  ...extra,
});

const images = (html: string) => [...new JSDOM(html).window.document.querySelectorAll("img")];
/** Frozen all the way down: nothing in it can be changed. */
const deepFrozen = (value: unknown): boolean => typeof value !== "object" || value === null || (Object.isFrozen(value) && Object.values(value).every(deepFrozen));
const NAME = /^[0-9a-f]{32}-2x\.png$/;

describe("a Canvas in an Email", () => {
  it("is an Image of its PNG under assets.baseUrl, at its size, its alt and background where it doesn't load", async () => {
    const written = renderTemplate(email([{ type: "Text", children: ["Hi"] }, card()]), { assets: assets() });
    const [img] = images(written.html);
    const [, base, name] = /^(.*\/)([^/]*)$/.exec(img!.getAttribute("src")!)!;
    expect(base).toBe("https://cdn.example.com/email/");
    expect(name).toMatch(NAME);
    expect([img!.getAttribute("width"), img!.getAttribute("height"), img!.getAttribute("alt")]).toEqual(["300", "100", "Launch night"]);
    // Images off: its background, its alt text in the text's font, in a color that reads on it (the email's black
    // doesn't, on this dark blue: white does).
    const style = img!.getAttribute("style")!;
    // As wide as its column up to its own width, its height in proportion: phones shrink it.
    expect(style).toMatch(/(?:^|;)width:100%;max-width:300px;height:auto(?:;|$)/);
    expect(style).toContain("background-color:#1e1b4b");
    expect(style).toMatch(/[;"]color:#fff(fff)?;font-family:Arial, Helvetica, sans-serif;font-size:16px/);
    // On a light background, the text's own color.
    const light = images(renderTemplate(email([card({ style: { backgroundColor: "#fef3c7" } })]), { assets: assets() }).html)[0]!.getAttribute("style")!;
    expect(light).toMatch(/background-color:#fef3c7;color:#000(000)?;/);
    // One picture, its file not drawn yet: finishRender draws it.
    expect(written.pictures!.map((p) => [p.name, p.path, p.width, p.height])).toEqual([[name, "root.children[1]", 300, 100]]);
    expect(written.diagnostics).toEqual([]);
  });

  it("leaves a see-through or rounded background off its Image, where it would show twice", () => {
    // The background is in the picture: under a see-through one it shows again (darker), and under rounded corners,
    // square. An opaque color on square corners shows the same, and stays for where images don't load.
    const svg = (style: Record<string, unknown>) => ({ type: "Svg", props: { width: 80, height: 40, title: "Sale" }, style });
    const backgrounds = images(
      renderTemplate(email([svg({ backgroundColor: "#ff0000", borderRadius: 20 }), svg({ backgroundColor: "#ff0000", borderRadius: [0, 0, 8, 0] }), svg({ backgroundColor: "rgba(0, 0, 0, 0.5)" }), svg({ backgroundColor: "#ff0000" }), card({ style: { backgroundColor: "rgba(30, 27, 75, 0.9)" } })]), { assets: assets() }).html
    ).map((img) => /background-color:([^;]+)/.exec(img.getAttribute("style")!)?.[1]);
    expect(backgrounds).toEqual([undefined, undefined, undefined, "#f00", undefined]);
  });

  it("takes the picture a part drawn on its own gives its place (pictureAt), and its own where it gives none", () => {
    // Three alike: the first two named by their places, each its own file; the third by what it draws.
    const given = (name: string) => ({ name, hash: name.slice(0, -7), src: `https://cdn.example.com/email/${name}` });
    const names: Record<string, ReturnType<typeof given>> = { "root.children[0]": given("first-2x.png"), "root.children[1]": given("second-2x.png") };
    const written = renderTemplate(email([card(), card(), card()]), { assets: assets(), pictureAt: (laidOut) => names[laidOut] });
    const files = images(written.html).map((img) => img.getAttribute("src")!.replace("https://cdn.example.com/email/", ""));
    expect(files.slice(0, 2)).toEqual(["first-2x.png", "second-2x.png"]);
    expect(files[2]).toMatch(NAME);
    expect(written.pictures!.map((p) => p.name)).toEqual(files);
  });

  it("is drawn by finishRender as its own Canvas, with the text styles and fonts of where it is", async () => {
    const draw = drawer();
    const fonts = [{ family: "Inter", src: "https://fonts.example.com/inter.woff" }];
    const template = email([{ type: "Section", style: { color: "#ff0000", fontFamily: "Inter, sans-serif" }, children: [card({ style: { backgroundColor: "#1e1b4b" } })] }], { props: { width: 600, lang: "fr", fonts } });
    const result = await finishRender(renderTemplate(template, { assets: assets(draw) }), { assets: assets(draw) });
    // The file the HTML links to.
    expect(result.files!.map((f) => [`https://cdn.example.com/email/${f.name}`, f.contentType, [...f.bytes], f.width, f.height])).toEqual([[images(result.html)[0]!.getAttribute("src"), "image/png", [1], 300, 100]]);
    expect(result.files![0]!.name).toMatch(NAME);
    const [asked] = draw.asked;
    expect([asked!.width, asked!.height]).toEqual([300, 100]);
    const root = asked!.document.root;
    expect(root.type).toBe("Canvas");
    expect(root.style).toMatchObject({ color: "#ff0000", fontFamily: "Inter, sans-serif", backgroundColor: "#1e1b4b" });
    expect(root.props).toMatchObject({ width: 300, height: 100, lang: "fr", fonts });
    // What isn't drawn isn't in it: its alt, its place.
    expect(root.props!.alt).toBeUndefined();
    expect(root.id).toBeUndefined();
  });

  it("takes the text the layout gives its place in the Email, all of it, and not a Link's", () => {
    // Around it: the root's theme and text, a Row's direction, a Column's own text styles.
    const placed = email(
      [{ type: "Row", props: { dir: "rtl" }, children: [{ type: "Column", style: { fontSize: 20, letterSpacing: 1, textTransform: "uppercase" }, children: [{ type: "Canvas", props: { width: 300, height: 100, alt: "x" }, style: { backgroundColor: "#000000" }, children: [{ type: "Text", children: ["Hi"] }] }] }] }],
      { props: { width: 600 }, style: { color: "#333333", fontFamily: "Georgia, serif" }, theme: { lineHeights: { body: 1.4 } } }
    );
    const prepared = prepareTemplate(placed, { assets: assets() });
    expect(prepared.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const picture = prepared.pictures![0]!;
    const find = (node: ResolvedNode): ResolvedNode | undefined => (node.path === picture.laidOut ? node : node.children.flatMap((c) => (typeof c === "string" ? [] : [find(c)])).find(Boolean));
    // What the layout gives the Image in its place is the picture's text, every style of it (its own background over it).
    const { backgroundColor, ...text } = picture.document.root.style as Record<string, unknown>;
    expect(backgroundColor).toBe("#000000");
    expect(text).toEqual(stylesOfText(find(prepared.resolved!.root)!.text));
    expect(text).toMatchObject({ color: "#333333", fontFamily: "Georgia, serif", fontSize: 20, letterSpacing: 1, textTransform: "uppercase", textAlign: "right" });
    // In a Link: the Link's color is its words', not the picture's.
    const linked = renderTemplate(email([{ type: "Link", props: { href: "https://example.com" }, children: [card({ style: { backgroundColor: "#000000" } })] }]), { assets: assets() });
    expect((linked.pictures![0]!.document.root.style as Record<string, unknown>).color).toBe("#000000");
  });

  it("takes the text, direction and language of its place, wherever that is, as the Email gives them there", () => {
    // A value (not the root's) of each text style the layout passes down. One it passes that has no value here fails
    // this, so each is tried in every place below.
    const outer: Record<string, unknown> = { color: "#123456", fontFamily: "Georgia, serif", fontSize: 21, fontWeight: 700, fontStyle: "italic", lineHeight: 1.3, letterSpacing: 2, textAlign: "center", textTransform: "uppercase" };
    const passedDown = Object.keys(stylesOfText(prepareTemplate(email([{ type: "Text", children: ["x"] }])).resolved!.root.text));
    expect(Object.keys(outer).sort()).toEqual(passedDown.sort());
    const inner = { fontSize: 13, color: "#abcdef", textTransform: "lowercase" };
    const canvas = { type: "Canvas", props: { width: 300, height: 100, alt: "x" }, style: { backgroundColor: "#000000" }, children: [{ type: "Text", children: ["Hi"] }] };
    const svg = { type: "Svg", props: { width: 40, height: 20, title: "A moon" }, children: [{ type: "Circle", props: { cx: 20, cy: 10, r: 8 } }] };
    const photo = { type: "Image", props: { src: { src: "https://example.com/photo.png", width: 600, height: 300 }, alt: "" } };
    const holder = (picture: unknown) => defineCustomComponent({ type: "acme.Holder", label: "Holder", props: {}, expand: () => ({ type: "Column", style: inner, children: [picture] }) as never });
    const text = { type: "Text", children: ["y"] };
    // Each place: the Email's children around the picture, and what's on its root.
    const places: Record<string, (picture: unknown) => { children: unknown[]; root?: Record<string, unknown> }> = {
      "the Email": (p) => ({ children: [p], root: { style: outer } }),
      "a Section": (p) => ({ children: [{ type: "Section", style: outer, children: [p] }] }),
      "a Column in a Section": (p) => ({ children: [{ type: "Section", style: outer, children: [{ type: "Column", style: inner, children: [p] }] }] }),
      "a Row right to left": (p) => ({ children: [{ type: "Section", style: outer, children: [{ type: "Row", props: { dir: "rtl" }, children: [{ type: "Column", children: [p] }, { type: "Column", children: [text] }] }] }] }),
      "a Grid": (p) => ({ children: [{ type: "Section", style: outer, children: [{ type: "Grid", props: { columns: 2 }, children: [p, text] }] }] }),
      "a Layer": (p) => ({ children: [{ type: "Section", style: outer, children: [{ type: "Layer", children: [photo, p] }] }] }),
      "a Link": (p) => ({ children: [{ type: "Section", style: outer, children: [{ type: "Link", props: { href: "https://example.com" }, children: [p] }] }] }),
      "a custom element": () => ({ children: [{ type: "Section", style: outer, children: [{ type: "acme.Holder" }] }] }),
      "a theme and a scope": (p) => ({ children: [{ type: "Section", tokens: { colors: { foreground: "#00aa00" }, fontSizes: { body: 19 } }, children: [p] }], root: { theme: { colors: { foreground: "#222222" } } } }),
      "a themed Email": (p) => ({ children: [{ type: "Section", style: outer, children: [p] }], root: { theme: { colors: { background: "#0000ff", foreground: "#00ff00" }, fontSizes: { body: 31 } } } }),
      "an Email right to left, in Arabic": (p) => ({ children: [{ type: "Section", style: inner, children: [p] }], root: { props: { width: 600, dir: "rtl", lang: "ar" } } }),
    };
    const at = (node: ResolvedNode, path: string): ResolvedNode | undefined => (node.path === path ? node : node.children.flatMap((c) => (typeof c === "string" ? [] : [at(c, path)])).find(Boolean));
    const up = (path: string) => path.replace(/\.children\[\d+\]$/, "");
    for (const [where, place] of Object.entries(places)) {
      // An Svg goes in a Link in a Canvas (a Link takes a Canvas, not an Svg).
      for (const picture of where === "a Link" ? [canvas] : [canvas, svg]) {
        const label = `a ${picture.type} in ${where}`;
        const { children, root } = place(picture);
        const template = email(children, root);
        const options = { assets: assets(), components: [holder(picture)] };
        const prepared = prepareTemplate(template, options);
        expect(prepared.diagnostics.filter((d) => d.severity === "error"), label).toEqual([]);
        const cut = prepared.pictures![0]!;
        // What the layout gives its place: its Image's parent's text (a Link gives a picture what it's given).
        const given = where === "a Link" ? up(up(cut.laidOut)) : up(cut.laidOut);
        // An Svg draws no text: none of it, nor a direction or a language, so it's the same picture anywhere.
        if (picture === svg) {
          expect([cut.document.root.style, cut.document.root.props!.dir, cut.document.root.props!.lang, cut.document.root.props!.fonts], label).toEqual([undefined, undefined, undefined, undefined]);
          continue;
        }
        const drawn: Record<string, unknown> = { ...(cut.document.root.style as Record<string, unknown>) };
        delete drawn.backgroundColor;
        expect(drawn, label).toEqual(stylesOfText(at(prepared.resolved!.root, given)!.text));
        // Its direction and language: those the Email writes around its Image.
        const img = images(renderTemplate(template, options).html)[0]!;
        expect(cut.document.root.props!.dir ?? null, label).toBe(img.closest("[dir]")?.getAttribute("dir") ?? null);
        expect(cut.document.root.props!.lang ?? null, label).toBe(img.closest("[lang]")?.getAttribute("lang") ?? null);
      }
    }
  });

  it("names its file by what's drawn and what draws it, the same however it was written", () => {
    const src = (template: unknown, key = "k") => images(renderTemplate(template, { assets: assets(drawer(key)) }).html).map((img) => img.getAttribute("src"));
    const one = src(email([card()]));
    expect(src(email([card()]))).toEqual(one);
    // Its props in another order: the same picture.
    const reordered = { ...card(), props: { alt: "Launch night", height: 100, width: 300 } };
    expect(src(email([reordered]))).toEqual(one);
    // Its alt isn't drawn: the same file.
    expect(src(email([card({ props: { width: 300, height: 100, alt: "Other" } })]))).toEqual(one);
    // Another text, another size, another drawer: another file.
    expect(src(email([card({}, [{ type: "Text", children: ["Launch day"] }])]))).not.toEqual(one);
    expect(src(email([card({ props: { width: 301, height: 100, alt: "Launch night" } })]))).not.toEqual(one);
    expect(src(email([card()]), "other")).not.toEqual(one);
    // The same picture twice: one file.
    expect(new Set(src(email([card(), card()]))).size).toBe(1);
    // An Svg draws no text: the same file under another color, size, language or font, and with another title.
    const moon = (title: string) => ({ type: "Svg", props: { width: 40, height: 20, title }, children: [{ type: "Circle", props: { cx: 20, cy: 10, r: 8 } }] });
    const svgs = src(
      email([
        moon("A moon"),
        { type: "Section", style: { color: "#ff0000", fontSize: 30 }, children: [moon("The moon")] },
        { type: "Row", props: { dir: "rtl" }, children: [{ type: "Column", children: [moon("La lune")] }] },
      ], { props: { width: 600, lang: "de", fonts: [{ family: "Inter", src: "https://fonts.example.com/inter.woff" }] } })
    );
    expect(new Set([...svgs, ...src(email([moon("A moon")]))]).size).toBe(1);
  });

  it("draws each file once, and rejects with its errors at the Canvas's place where one can't be drawn", async () => {
    const draw = drawer();
    const twice = email([card(), card()]);
    const result = await finishRender(renderTemplate(twice, { assets: assets(draw) }), { assets: assets(draw) });
    expect(result.files!.length).toBe(1);
    expect(draw.asked.length).toBe(1);
    const failing: PictureDrawer = { ...drawer(), draw: async () => Promise.reject(new ElementsError([{ code: "image/font", severity: "error", message: "no font", path: "root.children[0]" }])) };
    const error = await finishRender(renderTemplate(email([{ type: "Text", children: ["x"] }, card()]), { assets: assets(failing as never) }), { assets: assets(failing as never) }).catch((e: unknown) => e);
    expect((error as ElementsError).diagnostics.map((d) => [d.code, d.path])).toEqual([["image/font", "root.children[1].children[0]"]]);
    // Another copy of Elements' ElementsError (the drawer's entry loaded as a second copy, as under Bun): the same.
    class OtherElementsError extends Error {
      override name = "ElementsError";
      constructor(readonly diagnostics: ElementsError["diagnostics"]) {
        super("no font");
      }
    }
    const otherCopy: PictureDrawer = { ...drawer(), draw: async () => Promise.reject(new OtherElementsError([{ code: "image/font", severity: "error", message: "no font", path: "root" }])) };
    const fromCopy = await finishRender(renderTemplate(email([card()]), { assets: assets(otherCopy as never) }), { assets: assets(otherCopy as never) }).catch((e: unknown) => e);
    expect(fromCopy).toBeInstanceOf(ElementsError);
    expect((fromCopy as ElementsError).diagnostics.map((d) => [d.code, d.path])).toEqual([["image/font", "root.children[0]"]]);
    const broken: PictureDrawer = { ...drawer(), draw: async () => Promise.reject(new Error("engine gone")) };
    const other = await finishRender(renderTemplate(email([card()]), { assets: assets(broken as never) }), { assets: assets(broken as never) }).catch((e: unknown) => e);
    expect((other as ElementsError).diagnostics.map((d) => [d.code, d.path, d.message])).toEqual([["email/canvas-draw", "root.children[0]", "This picture couldn't be drawn: engine gone"]]);
  });

  it("needs assets to render, not to validate, and says what to pass", () => {
    expect(() => renderTemplate(email([{ type: "Text", children: ["x"] }, card()]))).toThrow(ElementsError);
    const error = (() => {
      try {
        renderTemplate(email([{ type: "Text", children: ["x"] }, card()]));
      } catch (e) {
        return e as ElementsError;
      }
    })()!;
    expect(error.diagnostics.map((d) => [d.code, d.path])).toEqual([["email/canvas-assets", "root.children[1]"]]);
    expect(error.diagnostics[0]!.fix).toContain("emailImages from @hyper-elements/react/image");
    expect(error.diagnostics[0]!.fix).toContain("assets: { url: (picture) => … }");
    expect(validateTemplate(email([card()])).valid).toBe(true);
    // An Svg on its own is a picture too: an Email with only one needs them as well.
    const moon = { type: "Svg", props: { width: 40, height: 20, title: "A moon" }, children: [{ type: "Circle", props: { cx: 20, cy: 10, r: 8 } }] };
    expect(() => renderTemplate(email([moon]))).toThrow("email/canvas-assets at root.children[0]");
    expect(validateTemplate(email([moon])).valid).toBe(true);
    for (const bad of [{ baseUrl: "cdn/", draw: drawer() }, { baseUrl: "https://cdn.example.com/?v=2", draw: drawer() }, { baseUrl: "https://cdn.example.com/", draw: {} }, { baseUrl: "https://cdn.example.com/" }]) {
      expect(() => renderTemplate(email([card()]), { assets: bad as never })).toThrow("assets");
    }
    // A host no browser reaches, or an IPv4 address written short (another address, read): refused before any URL is written.
    for (const baseUrl of ["https://999.999.999.999/a", "http://256.0.0.1/assets/", "http://[:::1]:3000/e/", "https://cdn.example.com:65536/e/", "https://1.2.3/e/", "https://0x7f.0.0.1/e/"]) {
      expect(() => renderTemplate(email([card()]), { assets: { ...assets(), baseUrl } }), baseUrl).toThrow("assets.baseUrl");
    }
    // null is no assets: nothing to say where nothing needs them, and what to pass where a picture does.
    expect(renderTemplate(email([{ type: "Text", children: ["x"] }]), { assets: null as never }).diagnostics).toEqual([]);
    expect(renderTemplate({ root: { type: "Page", children: [{ type: "Text", children: ["x"] }] } }, { assets: null as never }).diagnostics).toEqual([]);
    expect(() => renderTemplate(email([card()]), { assets: null as never })).toThrow("email/canvas-assets");
  });

  it("links its file in the folder baseUrl names, with or without its last slash", () => {
    const src = (baseUrl: string) => images(renderTemplate(email([card()]), { assets: { ...assets(), baseUrl } }).html)[0]!.getAttribute("src")!;
    expect(src("https://cdn.example.com/assets")).toBe(src("https://cdn.example.com/assets/"));
    expect(src("https://cdn.example.com")).toMatch(/^https:\/\/cdn\.example\.com\/[0-9a-f]{32}-2x\.png$/);
    // An IPv4 address and an IPv6 one in brackets, with a port.
    expect(src("http://127.0.0.1:3000/e/")).toMatch(/^http:\/\/127\.0\.0\.1:3000\/e\/[0-9a-f]{32}-2x\.png$/);
    expect(src("http://[::1]:3000/e/")).toMatch(/^http:\/\/\[::1\]:3000\/e\/[0-9a-f]{32}-2x\.png$/);
  });

  it("is drawn in the direction and theme of where it is", () => {
    // A Row's direction, which what's in it takes.
    const rtl = renderTemplate(email([{ type: "Row", props: { dir: "rtl" }, children: [{ type: "Column", children: [card()] }] }]), { assets: assets() });
    expect(rtl.pictures![0]!.document.root.props!.dir).toBe("rtl");
    const own = renderTemplate(email([{ type: "Row", props: { dir: "rtl" }, children: [{ type: "Column", children: [card({ props: { width: 300, height: 100, alt: "x", dir: "ltr" } })] }] }]), { assets: assets() });
    expect(own.pictures![0]!.document.root.props!.dir).toBe("ltr");
    // The template's theme, which its named styles and tokens are read against when it's drawn.
    const theme = { colors: { brand: "#ff0000" }, styles: { loud: { color: "{colors.brand}" } } };
    const themed = email([card({}, [{ type: "Text", style: { apply: ["loud"] }, children: ["Loud"] }])], { theme });
    const written = renderTemplate(themed, { assets: assets() });
    expect(written.pictures![0]!.document.theme).toEqual(theme);
    expect(validateTemplate(written.pictures![0]!.document).valid).toBe(true);
    // A token a scope around it gives, as it gives it there.
    const scoped = renderTemplate(
      email([{ type: "Section", tokens: { colors: { brand: "#00ff00" } }, children: [card({ style: { backgroundColor: { $token: "colors.brand" } } })] }], { theme }),
      { assets: assets() }
    );
    expect(scoped.pictures![0]!.document.root.style).toMatchObject({ backgroundColor: "#00ff00" });
    // The theme's surface (its background and body text) is the Email's: a picture takes where it is's, and one with
    // no background of its own has none. A Canvas that's the root takes the theme's surface, as any root does.
    const surface = { colors: { background: "#0000ff", foreground: "#00ff00" } };
    const surfaced = renderTemplate(email([{ type: "Section", style: { color: "#ff0000" }, children: [card({ style: {} })] }], { theme: surface }), { assets: assets() });
    expect(surfaced.pictures![0]!.document.root.style).toMatchObject({ color: "#ff0000" });
    expect(surfaced.pictures![0]!.document.root.style!.backgroundColor).toBeUndefined();
    const alone = prepareTemplate({ root: { type: "Canvas", props: { width: 300, height: 100 }, theme: surface, children: [{ type: "Text", children: ["Hi"] }] } });
    expect([alone.resolved!.root.style.backgroundColor, alone.resolved!.root.text.color]).toEqual(["#0000ff", "#00ff00"]);
    // Another theme is another picture.
    const other = renderTemplate(email([card({}, [{ type: "Text", style: { apply: ["loud"] }, children: ["Loud"] }])], { theme: { ...theme, colors: { brand: "#00ff00" } } }), { assets: assets() });
    expect(other.pictures![0]!.name).not.toBe(written.pictures![0]!.name);
  });

  it("says a font the Email gives at its place among the Email's fonts", () => {
    const fonts = [{ family: "Brand", src: "https://fonts.example.com/brand.woff" }];
    const own = [{ family: "Own", src: "https://fonts.example.com/own.woff" }];
    const written = renderTemplate(email([card({ props: { width: 300, height: 100, alt: "x", fonts: own } })], { props: { width: 600, fonts } }), { assets: assets() });
    const picture = written.pictures![0]!;
    expect(picture.document.root.props!.fonts).toEqual([...own, ...fonts]);
    expect([picture.at("root.props.fonts[0]"), picture.at("root.props.fonts[1].src"), picture.at("root.children[0]")]).toEqual(["root.children[0].props.fonts[0]", "root.props.fonts[0].src", "root.children[0].children[0]"]);
  });

  it("is drawn a few at a time, and not without the assets it was written with", async () => {
    let now = 0;
    let most = 0;
    const slow: PictureDrawer = {
      ...drawer(),
      draw: async () => {
        most = Math.max(most, ++now);
        await new Promise((done) => setTimeout(done, 5));
        now--;
        return { bytes: Uint8Array.of(1), diagnostics: [] };
      },
    };
    const many = email(Array.from({ length: 9 }, (_, i) => card({}, [{ type: "Text", children: [`Card ${i}`] }])));
    const result = await finishRender(renderTemplate(many, { assets: assets(slow as never) }), { assets: assets(slow as never) });
    expect(result.files!.length).toBe(9);
    expect(most).toBe(4);
    await expect(finishRender(renderTemplate(many, { assets: assets() }))).rejects.toThrow("pass them to finishRender() too");
  });

  it("skips a repeated drawing note but keeps a warning with the same message", async () => {
    const note = { code: "image/note", severity: "info", message: "Limited support", path: "root" } as const;
    const draw: PictureDrawer = {
      ...drawer(),
      notes: [note],
      draw: async () => ({ bytes: Uint8Array.of(1), diagnostics: [note, { ...note, severity: "warning" }] }),
    };
    const options = { assets: { baseUrl: "https://example.com/", draw } };
    const result = await finishRender(renderTemplate(email([card()]), options), options);
    expect(result.diagnostics.map((d) => [d.path, d.severity])).toEqual([
      ["root.children[0]", "info"],
      ["root.children[0]", "warning"],
    ]);
  });

  it("says what each drawing found in the pictures' order, whichever is drawn first", async () => {
    // The first picture takes longest: its finding still comes first.
    const late: PictureDrawer = {
      ...drawer(),
      draw: async (picture) => {
        const words = JSON.stringify(picture.document.root.children);
        await new Promise((done) => setTimeout(done, words.includes("First") ? 20 : 1));
        return { bytes: Uint8Array.of(1), diagnostics: [{ code: "image/note", severity: "info", message: words.includes("First") ? "first" : "second", path: "root" }] };
      },
    };
    const two = email([card({}, [{ type: "Text", children: ["First"] }]), card({}, [{ type: "Text", children: ["Second"] }])]);
    const result = await finishRender(renderTemplate(two, { assets: assets(late as never) }), { assets: assets(late as never) });
    expect(result.diagnostics.filter((d) => d.code === "image/note").map((d) => [d.message, d.path])).toEqual([
      ["first", "root.children[0]"],
      ["second", "root.children[1]"],
    ]);
  });

  it("is a root or a picture in an Email, and nothing else", () => {
    const codes = (template: unknown) => validateTemplate(template).diagnostics.filter((d) => d.severity === "error").map((d) => [d.code, d.path]);
    expect(codes({ root: { type: "Page", children: [card()] } })).toEqual([["element/not-supported", "root.children[0]"]]);
    expect(codes({ root: { type: "Canvas", props: { width: 400, height: 200 }, children: [card()] } })).toEqual([["element/not-supported", "root.children[0]"]]);
    expect(codes({ root: { type: "Canvas", props: { width: 400, height: 200 }, children: [{ type: "Text", children: ["x"] }] } })).toEqual([]);
    // What's in it is a Canvas's: fit, which an Email's Text doesn't take.
    const fitted = card({}, [{ type: "Text", props: { fit: { sizes: [40, 32, 24] } }, children: ["Launch night"] }]);
    expect(codes(email([fitted]))).toEqual([]);
    // (What a page preview says of fit isn't said of a picture: it's measured where it's drawn.)
    expect(validateTemplate(email([fitted])).diagnostics).toEqual([]);
  });

  it("links where it's in a Link, and is left out where it's hidden, its file kept", () => {
    const linked = renderTemplate(email([{ type: "Link", props: { href: "https://example.com/launch" }, children: [card()] }]), { assets: assets() });
    expect(new JSDOM(linked.html).window.document.querySelector('a[href="https://example.com/launch"] img')).not.toBeNull();
    const hidden = renderTemplate(email([{ type: "Text", children: ["x"] }, card({ hidden: { mobile: true, desktop: true } })]), { assets: assets() });
    expect(images(hidden.html)).toEqual([]);
    expect(hidden.pictures!.length).toBe(1);
  });

  it("keeps a custom element's place in a Row (its flex) on its Image, not in its picture", () => {
    const banner = defineCustomComponent({ type: "acme.Banner", label: "Banner", props: {}, expand: () => card() as never });
    const row = (flex: unknown) => email([{ type: "Row", children: [{ type: "acme.Banner", style: { flex } }, { type: "Text", children: ["Beside it"] }] }]);
    const options = { assets: assets(), components: [banner] };
    const image = (node: ResolvedNode): ResolvedNode | undefined => (node.type === "Image" ? node : node.children.flatMap((c) => (typeof c === "string" ? [] : [image(c)])).find(Boolean));
    for (const flex of ["none", 2]) {
      const prepared = prepareTemplate(row(flex), options);
      expect(prepared.diagnostics.filter((d) => d.severity === "error"), String(flex)).toEqual([]);
      // Its picture is the Canvas alone, the same file wherever it's placed.
      expect(prepared.pictures![0]!.document.root.style, String(flex)).not.toHaveProperty("flex");
      expect(prepared.pictures![0]!.name).toBe(prepareTemplate(email([{ type: "Row", children: [{ type: "acme.Banner" }] }]), options).pictures![0]!.name);
      expect(image(prepared.resolved!.root)!.style.flex, String(flex)).toBe(flex);
    }
  });
});

describe("an Svg on its own in an Email", () => {
  const svg = (extra: Record<string, unknown> = {}) => ({ type: "Svg", props: { width: 40, height: 20, title: "A moon" }, children: [{ type: "Circle", props: { cx: 20, cy: 10, r: 8 } }], ...extra });

  it("keeps plugin findings in order when drawing the picture, even when their messages match", async () => {
    const finding = { code: "email/support", message: "Limited support", path: "root" };
    const info = { ...finding, severity: "info", clients: ["gmail"] } as const;
    const warning = { ...finding, severity: "warning", clients: ["outlook"] } as const;
    for (const diagnostics of [[info, warning], [warning, info]]) {
      const options = { assets: assets(), plugins: [{ name: "support", api: PLUGIN_API, check: () => diagnostics }] } as const;
      const written = renderTemplate(email([svg()]), options);
      expect(written.diagnostics).toEqual(diagnostics);
      expect((await finishRender(written, options)).diagnostics).toEqual(diagnostics);
    }
  });

  it("is a picture of its box: a Canvas that size, its padding and background drawn in, its title its alt", async () => {
    const draw = drawer();
    const template = email([{ type: "Row", children: [svg({ style: { padding: 4, backgroundColor: "#eeeeee", flex: "none" } })] }]);
    const result = await finishRender(renderTemplate(template, { assets: assets(draw) }), { assets: assets(draw) });
    const [img] = images(result.html);
    expect([img!.getAttribute("width"), img!.getAttribute("height"), img!.getAttribute("alt")]).toEqual(["48", "28", "A moon"]);
    const root = draw.asked[0]!.document.root;
    expect([root.type, root.props!.width, root.props!.height]).toEqual(["Canvas", 48, 28]);
    const drawn = root.children![0] as { type: string; style: Record<string, unknown> };
    expect(drawn.type).toBe("Svg");
    expect(drawn.style).toMatchObject({ backgroundColor: "#eeeeee" });
    // Its place in the Row is the Image's.
    expect(drawn.style.flex).toBeUndefined();
  });

  it("draws a fraction of a pixel on a whole one, and leaves out one of no size", () => {
    const fraction = renderTemplate(email([svg({ props: { width: 600, height: 20.51 } }), svg({ props: { width: 40, height: 0.4 } })]), { assets: assets() });
    expect(images(fraction.html).map((img) => img.getAttribute("height"))).toEqual(["21", "1"]);
    // A Canvas too: its file, its PNG and its Image say one size.
    const canvas = renderTemplate(email([card({ props: { width: 300.5, height: 120.25, alt: "Launch night" } })]), { assets: assets() });
    expect([canvas.pictures![0]!.width, canvas.pictures![0]!.height, canvas.pictures![0]!.document.root.props!.width, canvas.pictures![0]!.document.root.props!.height]).toEqual([301, 121, 301, 121]);
    expect(images(canvas.html).map((img) => [img.getAttribute("width"), img.getAttribute("height")])).toEqual([["301", "121"]]);
    const none = renderTemplate(email([{ type: "Text", children: ["x"] }, svg({ props: { width: 0, height: 20 } })]), { assets: assets() });
    expect(images(none.html)).toEqual([]);
    expect(none.pictures).toBeUndefined();
  });
});

describe("what a picture can't do, said where it is", () => {
  const codes = (children: unknown[]) => validateTemplate(email(children)).diagnostics.map((d) => [d.code, d.severity, d.path]);

  it("says a merge tag can't be filled in, and text that reads as one", () => {
    expect(codes([card({}, [{ type: "Text", children: ["Hi ", { type: "MergeTag", props: { name: "first_name" } }] }])])).toEqual([["email/canvas-merge-tag", "error", "root.children[0].children[0].children[1]"]]);
    expect(codes([card({}, [{ type: "Text", children: ["Hi {{first_name}}"] }])])).toEqual([["email/canvas-merge-tag", "warning", "root.children[0].children[0].children[0]"]]);
    expect(codes([card({}, [{ type: "Text", children: ["Hi *|FNAME|*"] }])]).map((c) => c[0])).toEqual(["email/canvas-merge-tag"]);
    // In the text it draws from props: an Html block's, a Video's title.
    expect(codes([card({}, [{ type: "Html", props: { html: "<p>Hi {{first_name}}</p>" } }])]).filter(([code]) => code === "email/canvas-merge-tag")).toEqual([["email/canvas-merge-tag", "warning", "root.children[0].children[0]"]]);
    expect(codes([card({}, [{ type: "Video", props: { src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "For *|FNAME|*" } }])]).filter(([code]) => code === "email/canvas-merge-tag")).toEqual([["email/canvas-merge-tag", "warning", "root.children[0].children[0]"]]);
  });

  it("refuses text in a script written right to left, which a picture draws left to right, but not its digits", () => {
    expect(codes([card({}, [{ type: "Text", children: ["Hello ", { type: "Span", children: ["שלום"] }] }])])).toEqual([["image/direction", "error", "root.children[0].children[0].children[1]"]]);
    expect(codes([card({}, [{ type: "Text", children: ["مرحبا"] }])])).toEqual([["image/direction", "error", "root.children[0].children[0]"]]);
    // Arabic-Indic and Persian digits run left to right, and so do the signs in their numbers: as Intl.NumberFormat
    // writes them (with the Arabic letter mark before a sign), and years with Arabic's comma between them.
    expect(codes([card({}, [{ type: "Text", children: ["Sale ٥٠ ۵۰ ٥٠٫٢٥ ١٬٠٠٠ ٪١٠"] }])])).toEqual([]);
    const numbers = [new Intl.NumberFormat("ar-EG", { style: "percent" }).format(0.5), new Intl.NumberFormat("ar-EG").format(-500), "2026\u060c 2027"];
    expect(numbers.slice(0, 2).every((n) => n.includes("\u061c"))).toBe(true);
    for (const number of numbers) expect(codes([card({}, [{ type: "Text", children: [`Sale ${number}`] }])]), number).toEqual([]);
    // Scripts written right to left past U+FFFF: Adlam, Phoenician.
    for (const word of ["\u{1e900}\u{1e923}\u{1e924}\u{1e922}\u{1e925}", "\u{10900}\u{10901}"]) {
      expect(codes([card({}, [{ type: "Text", children: [word] }])]), word).toEqual([["image/direction", "error", "root.children[0].children[0]"]]);
      expect(codes([card({}, [{ type: "Html", props: { html: `<p>${word}</p>` } }])]).filter(([code]) => code === "image/direction"), word).toEqual([["image/direction", "error", "root.children[0].children[0]"]]);
      expect(codes([card({}, [{ type: "Video", props: { src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: word } }])]).filter(([code]) => code === "image/direction"), word).toEqual([["image/direction", "error", "root.children[0].children[0]"]]);
    }
    // Text it draws from props too: an Html block's, a Video's title.
    expect(codes([card({}, [{ type: "Html", props: { html: "<b>&#x05e9;&#x05dc;&#x05d5;&#x05dd;</b>" } }])]).filter(([code]) => code === "image/direction")).toEqual([["image/direction", "error", "root.children[0].children[0]"]]);
    expect(codes([card({}, [{ type: "Video", props: { src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "שלום" } }])]).filter(([code]) => code === "image/direction")).toEqual([["image/direction", "error", "root.children[0].children[0]"]]);
  });

  it("says a link in it can't be clicked", () => {
    expect(codes([card({}, [{ type: "Text", children: ["Go to ", { type: "Link", props: { href: "https://example.com" }, children: ["the site"] }] }])])).toEqual([["email/canvas-link", "warning", "root.children[0].children[0].children[1]"]]);
  });

  it("says text needs an alt and a background, and that body copy is best as Text", () => {
    expect(codes([card({ props: { width: 300, height: 100 } })])).toEqual([["email/canvas-alt", "warning", "root.children[0]"]]);
    expect(codes([card({ style: {} })])).toEqual([["email/canvas-background", "warning", "root.children[0]"]]);
    // A blank alt is none, and a background that doesn't show is none.
    expect(codes([card({ props: { width: 300, height: 100, alt: "   " } })])).toEqual([["email/canvas-alt", "warning", "root.children[0]"]]);
    for (const backgroundColor of ["transparent", "rgba(30, 27, 75, 0)", "#1e1b4b00"]) expect(codes([card({ style: { backgroundColor } })]), backgroundColor).toEqual([["email/canvas-background", "warning", "root.children[0]"]]);
    expect(codes([card({ style: { backgroundColor: "rgba(30, 27, 75, 0.5)" } })])).toEqual([]);
    const long = Array.from({ length: 31 }, (_, i) => `word${i}`).join(" ");
    expect(codes([card({ props: { width: 600, height: 400, alt: "x" } }, [{ type: "Text", children: [long] }])])).toEqual([["email/canvas-text", "info", "root.children[0]"]]);
    // A drawing with no text needs neither.
    expect(codes([card({ props: { width: 300, height: 100 }, style: {} }, [{ type: "Svg", props: { width: 10, height: 10 }, children: [] }])])).toEqual([]);
    // Text it draws from props is text too: an Html block's (its markup's text, or the text given for it), a Video's
    // title, and "Video" where it has none. With neither an alt nor a background, both are said.
    const video = { type: "Video", props: { src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" } };
    for (const child of [{ type: "Html", props: { html: "<b>Offer</b>" } }, { type: "Html", props: { html: "<img src=x>", text: "Offer" } }, { ...video, props: { ...video.props, title: "Offer" } }, video]) {
      const found = codes([card({ props: { width: 300, height: 100 }, style: {} }, [child])]).filter(([code]) => code === "email/canvas-alt" || code === "email/canvas-background");
      expect(found, JSON.stringify(child)).toEqual([
        ["email/canvas-alt", "warning", "root.children[0]"],
        ["email/canvas-background", "warning", "root.children[0]"],
      ]);
    }
  });

  it("says one wider than its column shows past it in classic Outlook", () => {
    expect(codes([card({ props: { width: 700, height: 100, alt: "Wide" } })])).toEqual([["email/canvas-width", "warning", "root.children[0]"]]);
    expect(codes([{ type: "Section", style: { padding: 24 }, children: [card({ props: { width: 600, height: 100, alt: "x" } })] }])).toEqual([["email/canvas-width", "warning", "root.children[0].children[0]"]]);
  });

  it("says what's wrong inside it as a Canvas does, where it is in the Email", () => {
    // A Text past the Canvas's bottom is cut off.
    const tall = card({ props: { width: 300, height: 20, alt: "x" } }, [{ type: "Text", style: { fontSize: 40 }, children: ["Too tall"] }]);
    expect(codes([tall]).map(([code, , path]) => [code, path])).toEqual([["canvas/overflow", "root.children[0]"]]);
  });
});

const BASE = "https://cdn.example.com/email/";

/** What a render throws, or what it returns. */
const thrown = (run: () => unknown): ElementsError => {
  try {
    run();
  } catch (e) {
    return e as ElementsError;
  }
  throw new Error("it didn't throw");
};

describe("an Email's pictures, each named", () => {
  it("says every picture where there are no assets, each at its place, not only the first", async () => {
    const moon = { type: "Svg", id: "moon", props: { width: 40, height: 20, title: "A moon" }, children: [{ type: "Circle", props: { cx: 20, cy: 10, r: 8 } }] };
    const template = email([{ type: "Text", children: ["x"] }, card(), { type: "Section", children: [moon] }, card({ id: "doors" }, [{ type: "Text", children: ["Doors at 8"] }]), card()]);
    const error = thrown(() => renderTemplate(template));
    expect(error.diagnostics.map((d) => [d.code, d.path, d.nodeId])).toEqual([
      ["email/canvas-assets", "root.children[1]", undefined],
      ["email/canvas-assets", "root.children[2].children[0]", "moon"],
      ["email/canvas-assets", "root.children[3]", "doors"],
      // The same picture again is another place to say.
      ["email/canvas-assets", "root.children[4]", undefined],
    ]);
    // Drawing a written template without the assets it was written with: each named too.
    const finished = await finishRender(renderTemplate(template, { assets: assets() })).catch((e: unknown) => e as ElementsError);
    expect(finished.diagnostics.map((d) => [d.code, d.path])).toEqual(error.diagnostics.map((d) => [d.code, d.path]));
  });
});

describe("a picture linked where a host says (assets.url)", () => {
  const moon = { type: "Svg", props: { width: 40, height: 20, title: "A moon" }, children: [{ type: "Circle", props: { cx: 20, cy: 10, r: 8 } }] };
  /** assets.url, keeping what it was asked. */
  const linker = (address = (picture: EmailPicture) => `blob:https://editor.example.com/${picture.hash}`) => {
    const asked: EmailPicture[] = [];
    return { asked, url: (picture: EmailPicture) => (asked.push(picture), address(picture)) };
  };

  it("links each picture where url says, asking once for each, in the template's order, with its hash, size and place", () => {
    const { asked, url } = linker();
    const written = renderTemplate(email([{ type: "Text", children: ["Hi"] }, card({ id: "launch" }), moon, card()]), { assets: { url } });
    // The same picture twice is asked for once: both link one address.
    expect(asked.map((p) => [p.path, p.nodeId, p.width, p.height])).toEqual([
      ["root.children[1]", "launch", 300, 100],
      ["root.children[2]", undefined, 40, 20],
    ]);
    expect(asked.every((p) => /^[0-9a-f]{64}$/.test(p.hash) && Object.isFrozen(p))).toBe(true);
    // What it's given is the picture alone: no file's name (that's a drawer's), and its hash is of its document.
    expect(Object.keys(asked[1]!).sort()).toEqual(["document", "hash", "height", "path", "width"]);
    expect(asked.map((p) => p.hash)).toEqual(asked.map((p) => pictureHash(p.document)));
    expect(images(written.html).map((img) => img.getAttribute("src"))).toEqual([asked[0], asked[1], asked[0]].map((p) => `blob:https://editor.example.com/${p!.hash}`));
    expect(written.diagnostics).toEqual([]);
  });

  it("asks url once for each picture where elements with errors are left out, which checks the design again", () => {
    const { asked, url } = linker();
    let n = 0;
    const each = (picture: EmailPicture) => `${url(picture)}/${n++}`;
    // Found once the pictures are cut out: a Layer in an Email is an Image with one thing over it.
    const broken = { type: "Layer", children: [{ type: "Text", children: ["No image"] }] };
    const written = renderTemplate(email([broken, moon, card()]), { assets: { url: each }, errors: "omit" });
    expect(written.omitted?.map(({ path }) => path)).toEqual(["root.children[0]"]);
    expect(asked.map((p) => p.path)).toEqual(["root.children[1]", "root.children[2]"]);
    expect(images(written.html).map((img) => img.getAttribute("src"))).toEqual(asked.map((p, at) => `blob:https://editor.example.com/${p.hash}/${at}`));
  });

  it("gives a picture the same hash in every render, whatever draws it, and another picture another", () => {
    const hashes = (template: unknown, draw?: PictureDrawer) => {
      const { asked, url } = linker();
      renderTemplate(template, { assets: draw ? { url, draw } : { url } });
      return asked.map((p) => p.hash);
    };
    const one = hashes(email([card()]));
    expect(hashes(email([card()]))).toEqual(one);
    // Drawn or not, by one drawer or another: what draws it isn't in its hash (it is in its file's name).
    expect(hashes(email([card()]), drawer("k"))).toEqual(one);
    expect(hashes(email([card()]), drawer("other"))).toEqual(one);
    // Written in another order, or with another alt: the same picture.
    expect(hashes(email([{ ...card(), props: { alt: "Other", height: 100, width: 300 } }]))).toEqual(one);
    expect(hashes(email([card({}, [{ type: "Text", children: ["Launch day"] }])]))).not.toEqual(one);
    expect(hashes(email([card({ props: { width: 301, height: 100, alt: "x" } })]))).not.toEqual(one);
    // The files baseUrl and draw give carry it too.
    return finishRender(renderTemplate(email([card()]), { assets: assets() }), { assets: assets() }).then((result) => expect(result.files!.map((f) => f.hash)).toEqual(one));
  });

  describe("a picture's hash follows what the Email gives it only where it's drawn", () => {
    const box = (extra: Record<string, unknown> = {}) => ({
      type: "Canvas",
      props: { width: 300, height: 100, alt: "A pattern" },
      style: { backgroundColor: "#ff0000" },
      children: [
        { type: "Row", children: [{ type: "Column", children: [{ type: "Divider" }] }, { type: "Column", style: { backgroundColor: "#00ff00" }, children: [moon] }] },
        { type: "Section", style: { padding: 4 }, children: [{ type: "Link", props: { href: "https://example.com/" }, children: [{ type: "Image", props: { src: "https://example.com/a.png", alt: "" }, style: { width: 20 } }] }] },
      ],
      ...extra,
    });
    const hashOf = (picture: unknown, extra: Record<string, unknown> = {}, theme?: Record<string, unknown>) => {
      const { asked, url } = linker();
      renderTemplate({ ...email([picture], { props: { width: 600, ...(extra.props as object) }, style: extra.style }), ...(theme ? { theme } : {}) }, { assets: { url } });
      return asked[0]!.hash;
    };
    const inter = (weight: number) => ({ props: { fonts: [{ family: "Inter", src: `https://fonts.example.com/inter-${weight}.woff2`, weight }] } });
    const unused = { colors: { brand: "#123456" } };

    it("with no text: not its text styles, language, fonts or a theme it doesn't use, but where its blocks sit", () => {
      const one = hashOf(box());
      for (const [name, same] of Object.entries({
        "an unused theme color": hashOf(box(), {}, unused),
        "another language": hashOf(box(), { props: { lang: "fr" } }),
        "another text color": hashOf(box(), { style: { color: "#654321" } }),
        "another font, size and line": hashOf(box(), { style: { fontFamily: "Georgia, serif", fontSize: 22, fontWeight: 700, fontStyle: "italic", lineHeight: 2, letterSpacing: 1, textTransform: "uppercase" } }),
        "another fonts list": hashOf(box(), inter(400)),
      })) expect(same, name).toBe(one);
      for (const [name, other] of Object.entries({
        "its own background": hashOf(box({ style: { backgroundColor: "#ff0001" } })),
        "its size": hashOf(box({ props: { width: 301, height: 100, alt: "A pattern" } })),
        // It places a block narrower than its column too.
        "the Email's textAlign": hashOf(box(), { style: { textAlign: "center" } }),
        // It turns a Row around.
        "the Email's direction": hashOf(box(), { props: { dir: "rtl" } }),
      })) expect(other, name).not.toBe(one);
    });

    it("with text: its text styles, language and fonts, and a theme only where a style of it is a token", () => {
      const text = card({ style: { backgroundColor: "#1e1b4b" } });
      const one = hashOf(text);
      expect(hashOf(text, {}, unused)).toBe(one);
      expect(hashOf(text, {}, { colors: { brand: "#654321" } })).toBe(one);
      for (const [name, other] of Object.entries({
        "another text color": hashOf(text, { style: { color: "#654321" } }),
        "another language": hashOf(text, { props: { lang: "fr" } }),
        "another fonts list": hashOf(text, inter(400)),
      })) expect(other, name).not.toBe(one);
      const branded = card({ style: { backgroundColor: { $token: "colors.brand" } } });
      expect(hashOf(branded, {}, { colors: { brand: "#654321" } })).not.toBe(hashOf(branded, {}, unused));
      // Text anywhere in it, and whatever could hold some: a Button, a Video (its title), Html, a List.
      for (const child of [
        { type: "Section", children: [{ type: "Text", children: ["Hi"] }] },
        { type: "Button", props: { href: "https://example.com/" }, children: ["Go"] },
        { type: "Text", children: [{ type: "Link", props: { href: "https://example.com/" }, children: ["Go"] }] },
        { type: "Link", props: { href: "https://example.com/" }, children: ["Go"] },
        { type: "Html", props: { html: "<p>Hi</p>" } },
        { type: "List", children: [{ type: "ListItem", children: ["One"] }] },
      ]) expect(hashOf(box({ children: [child] }), { style: { color: "#654321" } }), child.type).not.toBe(hashOf(box({ children: [child] })));
    });

    /** A picture with everything in it no picture draws, each as `undrawn` gives it. */
    const labelled = (undrawn: { id?: string; words?: string; href?: unknown; hover?: Record<string, unknown>; style?: Record<string, unknown> }) => {
      const { id, words = "A", href = "https://example.com/", hover, style } = undrawn;
      const own = { ...(id ? { id } : {}), ...(style ? { style } : {}) };
      const named = { title: words, "aria-label": words, attrs: { "data-a": words } };
      return box({
        props: { width: 300, height: 100, alt: words, title: words },
        children: [
          { type: "Text", ...own, children: ["Go to ", { type: "Link", props: { href, ...named }, ...(hover ? { hover } : {}), children: ["the shop"] }] },
          { type: "Image", props: { src: "https://example.com/a.png", alt: words, title: words }, style: { width: 20 } },
          { type: "Button", props: { href, ...named }, children: ["Buy"] },
          { ...moon, props: { ...moon.props, title: words } },
        ],
      });
    };

    it("not what no picture draws: an id, an alt, a title, where a link goes, a hover style", () => {
      const one = hashOf(labelled({}));
      for (const [name, same] of Object.entries({
        "an id": labelled({ id: "headline" }),
        "each alt, title, label and attribute": labelled({ words: "Another" }),
        "where its links go": labelled({ href: "https://example.com/sale" }),
        "a link's target": labelled({ href: { href: "https://example.com/", target: "_blank" } }),
        "a link's style under a pointer": labelled({ hover: { color: "#123456" } }),
      })) expect(hashOf(same), name).toBe(one);
      expect(hashOf(labelled({ style: { fontSize: 30 } }))).not.toBe(one);
    });

    it("says what drawing finds with its node's id and template field, which its drawing is made without", async () => {
      const found = [
        { code: "image/font", severity: "warning" as const, message: "At a text", path: "root.children[1].children[0].props.x", nodeId: undefined, field: undefined },
        { code: "image/font", severity: "warning" as const, message: "At the picture", path: "root" },
        { code: "image/font", severity: "warning" as const, message: "At no place in it", path: "root.children[9].children[0]" },
        { code: "image/font", severity: "warning" as const, message: "At words", path: "root.children[0].children[0]" },
        { code: "image/font", severity: "warning" as const, message: "In words, no place either", path: "root.children[0].children[0].children[1]" },
      ];
      const draw = { ...drawer(), draw: async () => ({ bytes: new Uint8Array([1]), diagnostics: found }) };
      const picture = { ...card({}, [{ type: "Text", id: "first", children: ["Hi ", { type: "Span", id: "span", children: ["you"] }] }, { type: "Section", id: "second", children: [{ type: "Text", id: "third", field: "headline", children: ["Hi"] }] }]), id: "card" };
      const { url } = linker();
      const [own] = (await finishRender(renderTemplate(email([picture]), { assets: { url } }), { assets: { url } })).pictures!;
      const says = [["root.children[0].children[1].children[0].props.x", "third", "headline"], ["root.children[0]", undefined, undefined], ["root.children[0].children[9].children[0]", undefined, undefined], ["root.children[0].children[0].children[0]", "first", undefined], ["root.children[0].children[0].children[0].children[1]", undefined, undefined]];
      expect((await drawPicture(own!, draw)).diagnostics.map((d) => [d.path, d.nodeId, d.field])).toEqual(says);
      const refuses = { ...draw, draw: async () => Promise.reject(new ElementsError(found)) };
      const error = (await drawPicture(own!, refuses).catch((e: unknown) => e)) as ElementsError;
      expect(error.diagnostics.map((d) => [d.path, d.nodeId, d.field])).toEqual(says);
    });

    it("draws a copy, from what its hash covers, as the picture itself is drawn", async () => {
      for (const picture of [card({ style: { backgroundColor: "#1e1b4b" } }), card({ style: { backgroundColor: { $token: "colors.brand" } } })]) {
        const template = { ...email([picture], { props: { width: 600, lang: "fr" }, style: { color: "#654321" } }), theme: { ...unused, components: { Text: { fontSize: 22, color: { $token: "colors.brand" } } } } };
        const { url } = linker();
        const [own] = (await finishRender(renderTemplate(template, { assets: { url } }), { assets: { url } })).pictures!;
        const draw = drawer();
        const [first, copy] = [await drawPicture(own!, draw), await drawPicture(structuredClone(own!), draw)];
        expect([copy.name, copy.hash]).toEqual([first.name, first.hash]);
        const [a, b] = draw.asked as Array<PictureSource & { root: ResolvedNode }>;
        expect(b!.root).toEqual(a!.root);
      }
    });

    it("gives any drawer one drawing for one hash, whatever it reads: the picture, a copy of it, or the same under another setting", async () => {
      const given: string[] = [];
      for (const color of ["#ff0000", "#0000ff"]) {
        const template = email([box()], { props: { width: 600, lang: color === "#ff0000" ? "fr" : "de" }, style: { color } });
        const { url } = linker();
        const draw = drawer();
        await finishRender(renderTemplate(template, { assets: { url, draw } }), { assets: { url, draw } });
        const [own] = (await finishRender(renderTemplate(template, { assets: { url } }), { assets: { url } })).pictures!;
        await drawPicture(own!, draw);
        await drawPicture(structuredClone(own!), draw);
        // To send too: its file has the name the preview's has, so it's the same drawing.
        const sent = await finishRender(renderTemplate(template, { assets: assets(draw) }), { assets: assets(draw) });
        expect((await drawPicture(own!, drawer())).name).toBe(sent.files![0]!.name);
        for (const picture of draw.asked as Array<PictureSource & { root: ResolvedNode }>) given.push(JSON.stringify([picture.document, picture.root.text]));
      }
      expect([given.length, new Set(given).size]).toEqual([8, 1]);
    });

    it("draws one file for one hash where url links them, and one for each name where baseUrl does", async () => {
      // One pattern under two text colors: one drawing. Its files' names are what they were before there was a hash.
      const template = email([
        { type: "Section", style: { color: "#111111" }, children: [box()] },
        { type: "Section", style: { color: "#222222" }, children: [box()] },
      ]);
      const draw = drawer();
      const { asked, url } = linker((p) => `https://images.example.com/${p.hash}.png`);
      const linked = await finishRender(renderTemplate(template, { assets: { url, draw } }), { assets: { url, draw } });
      expect([asked.length, linked.files!.length, draw.asked.length, new Set(images(linked.html).map((img) => img.src)).size]).toEqual([1, 1, 1, 1]);
      const hosted = await finishRender(renderTemplate(template, { assets: assets() }), { assets: assets() });
      expect(new Set(hosted.files!.map((f) => f.name)).size).toBe(2);
      expect(images(hosted.html).map((img) => img.src.split("/").pop())).toEqual(hosted.files!.map((f) => f.name));
    });
  });

  it("without draw, returns the pictures to draw, once each, as plain data, instead of files", async () => {
    const { asked, url } = linker();
    const template = email([card(), moon, card(), card({}, [{ type: "Text", children: ["Doors at 8"] }])]);
    const result = await finishRender(renderTemplate(template, { assets: { url } }), { assets: { url } });
    expect(result.files).toBeUndefined();
    expect(result.pictures!.map((p) => [p.hash, p.path, p.width, p.height])).toEqual(asked.map((p) => [p.hash, p.path, p.width, p.height]));
    expect(result.pictures!.map((p) => p.path)).toEqual(["root.children[0]", "root.children[1]", "root.children[3]"]);
    // What a Worker posts: the same after a structured clone.
    expect(structuredClone(result.pictures)).toEqual(result.pictures);
    expect(result.pictures!.every((p) => deepFrozen(p) && !("name" in p) && !("at" in p))).toBe(true);
    // Each is the picture url was given, its document the same frozen data.
    expect(result.pictures!.every((p, i) => p.document === asked[i]!.document)).toBe(true);
    // Nothing was drawn.
    expect(result.diagnostics).toEqual([]);
  });

  it("with draw, links where url says and returns the files, each with its hash", async () => {
    const draw = drawer();
    const { asked, url } = linker((p) => `https://images.example.com/${p.hash}.png`);
    const result = await finishRender(renderTemplate(email([card(), moon]), { assets: { url, draw } }), { assets: { url, draw } });
    expect(images(result.html).map((img) => img.getAttribute("src"))).toEqual(asked.map((p) => `https://images.example.com/${p.hash}.png`));
    expect(result.files!.map((f) => [f.hash, f.width, f.height, [...f.bytes]])).toEqual([
      [asked[0]!.hash, 300, 100, [1]],
      [asked[1]!.hash, 40, 20, [2]],
    ]);
    // Each file is still named as draw names it (what baseUrl links).
    expect(result.files!.every((f) => NAME.test(f.name))).toBe(true);
    expect(result.pictures).toBeUndefined();
  });

  it("can't change what's drawn under a picture's hash: url gets it frozen, its document too, the one that's drawn", async () => {
    const draw = drawer();
    const tried: unknown[] = [];
    const url = (picture: EmailPicture) => {
      const style = picture.document.root.style as Record<string, unknown>;
      tried.push(Reflect.set(style, "backgroundColor", "#0000ff"));
      try {
        style.backgroundColor = "#0000ff";
      } catch (error) {
        tried.push(error);
      }
      return `blob:${picture.hash}`;
    };
    const result = await finishRender(renderTemplate(email([card()]), { assets: { url, draw } }), { assets: { url, draw } });
    expect(tried).toEqual([false, expect.any(TypeError)]);
    // The red picture drawn, under its own hash and name.
    expect((draw.asked[0]!.document.root.style as Record<string, unknown>).backgroundColor).toBe("#1e1b4b");
    expect(pictureHash(draw.asked[0]!.document)).toBe(result.files![0]!.hash);
    const sent = await finishRender(renderTemplate(email([card()]), { assets: assets() }), { assets: assets() });
    expect(result.files![0]!.name).toBe(sent.files![0]!.name);
  });

  it("says what it got where it isn't a string, and that it has to be one", () => {
    const cases: Array<[unknown, string]> = [
      [new URL("https://cdn.example.com/a.png"), "assets.url gave a URL object (return its href), not a string, for this picture"],
      [Promise.resolve("https://cdn.example.com/a.png"), "assets.url gave a promise (render() doesn't wait), not a string, for this picture"],
      [{ src: "https://cdn.example.com/a.png" }, 'assets.url gave {"src":"https://cdn.example.com/a.png"}, not a string, for this picture'],
      [undefined, "assets.url gave undefined, not a string, for this picture"],
      [null, "assets.url gave null, not a string, for this picture"],
      [42, "assets.url gave 42, not a string, for this picture"],
    ];
    for (const [given, message] of cases) {
      const error = thrown(() => renderTemplate(email([card()]), { assets: { url: () => given as never } }));
      expect(error.diagnostics.map((d) => [d.code, d.path, d.message])).toEqual([["render/assets", "root.children[0]", message]]);
    }
    // A string that isn't an address is still said as it was given.
    expect(thrown(() => renderTemplate(email([card()]), { assets: { url: () => "mailto:art@example.com" } })).diagnostics[0]!.message).toContain('assets.url gave "mailto:art@example.com" for this picture, which isn\'t an image URL');
  });

  it("refuses an address that isn't an image URL Elements writes, at the picture, and writes one that is as given, escaped", () => {
    for (const bad of [42, "", "   ", "javascript:alert(1)", "data:text/html,<script>alert(1)</script>", " VBScript:x", "file:///etc/passwd", "mailto:art@example.com", "tel:+15550100", "ftp://files.example.com/a.png", "https://", "http://", "//", "\\\\"]) {
      const error = thrown(() => renderTemplate(email([{ type: "Text", children: ["x"] }, card()]), { assets: { url: () => bad as never } }));
      expect(error.diagnostics.map((d) => [d.code, d.path]), String(bad)).toEqual([["render/assets", "root.children[1]"]]);
      expect(error.diagnostics[0]!.message).toContain("assets.url gave");
    }
    for (const good of ["blob:https://editor.example.com/0b7c", "/previews/card.png", "previews/card.png", "https://cdn.example.com/a.png?v=2", "//cdn.example.com/a.png", "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E"]) {
      expect(images(renderTemplate(email([card()]), { assets: { url: () => good } }).html)[0]!.getAttribute("src")).toBe(good);
    }
    // Markup in an address adds no element or attribute: it's the src, escaped.
    const hostile = 'https://x.example.com/a.png" onerror="alert(1)"><script>alert(1)</script>';
    const document = new JSDOM(renderTemplate(email([card()]), { assets: { url: () => hostile } }).html).window.document;
    expect([...document.querySelectorAll("img")].map((img) => [img.getAttribute("src"), img.getAttribute("onerror")])).toEqual([[hostile, null]]);
    expect(document.querySelectorAll("script").length).toBe(0);
  });

  it("refuses an http or https address without // after its scheme: a browser reads it on the page's own host, or on the one it names, by the page's scheme", () => {
    const on = (page: string, src: string) => new URL(src, page).hostname;
    for (const scheme of ["https", "http", "HTTPS", "Http"]) {
      for (const bad of [
        `${scheme}:/cdn.example.com/a.png`,
        `${scheme}:cdn.example.com/a.png`,
        `  ${scheme}:/cdn.example.com/a.png`,
        // What a browser drops before it reads an address: control characters in front, and tabs and line breaks anywhere.
        `\u0001 ${scheme}:/cdn.example.com/a.png`,
        `${scheme.slice(0, 2)}\n${scheme.slice(2)}:\t/cdn.example.com/a.png`,
      ]) {
        expect([on("https://editor.example.com/", bad), on("http://editor.example.com/", bad)].sort(), bad).toEqual(["cdn.example.com", "editor.example.com"]);
        const error = thrown(() => renderTemplate(email([{ type: "Text", children: ["x"] }, card()]), { assets: { url: () => bad } }));
        expect(error.diagnostics.map((d) => [d.code, d.path]), bad).toEqual([["render/assets", "root.children[1]"]]);
        expect(error.diagnostics[0]!.message).toContain("(with // after its scheme)");
      }
      // With both slashes it's one host on any page, and it's written as given.
      const good = `${scheme}://cdn.example.com/a.png`;
      expect([on("https://editor.example.com/", good), on("http://editor.example.com/", good)]).toEqual(["cdn.example.com", "cdn.example.com"]);
      expect(images(renderTemplate(email([card()]), { assets: { url: () => `  ${good} ` } }).html)[0]!.getAttribute("src")).toBe(good);
    }
    // A path that holds one is a path.
    for (const path of ["/proxy/https:/cdn.example.com/a.png", "proxy?src=https:/cdn.example.com/a.png", "./https:/a.png"]) {
      expect(images(renderTemplate(email([card()]), { assets: { url: () => path } }).html)[0]!.getAttribute("src")).toBe(path);
    }
  });

  it("drops from an address what a URL parser drops, and nothing else: tabs and line breaks anywhere, control characters and spaces at its ends", () => {
    const good = "https://cdn.example.com/a.png";
    const shown = (src: string) => images(renderTemplate(email([card()]), { assets: { url: () => src } }).html)[0]!.src;
    for (const control of ["\u0001", "\u0008", "\u000b", "\u000c", "\u001b", "\u001f"]) {
      // Inside it, a URL parser keeps it: there's no // after the scheme, or no host it reads.
      for (const bad of [`https:${control}//cdn.example.com/a.png`, `https:/${control}/cdn.example.com/a.png`, `https://${control}cdn.example.com/a.png`, `https://cdn.exa${control}mple.com/a.png`, `//cdn.exa${control}mple.com/a.png`]) {
        expect(() => new URL(bad, "http://editor.example.com/"), JSON.stringify(bad)).toThrow();
        const error = thrown(() => renderTemplate(email([{ type: "Text", children: ["x"] }, card()]), { assets: { url: () => bad } }));
        expect(error.diagnostics.map((d) => [d.code, d.path]), JSON.stringify(bad)).toEqual([["render/assets", "root.children[1]"]]);
      }
      // At either end it's dropped, spaces beside it too: the image shown is the one named.
      for (const src of [`${control}${good}`, `${good}${control}`, ` ${control} ${good} ${control} `]) {
        expect([new URL(src).href, shown(src)], JSON.stringify(src)).toEqual([good, good]);
      }
    }
    for (const dropped of ["\t", "\n", "\r", "\r\n"]) {
      for (const src of [`${dropped}${good}${dropped}`, `ht${dropped}tps://cdn.example.com/a.png`, `https:${dropped}//cdn.example.com/a.png`, `https:/${dropped}/cdn.example.com/a.png`, `https://cdn.exa${dropped}mple.com/a${dropped}.png`]) {
        expect([new URL(src).href, shown(src)], JSON.stringify(src)).toEqual([good, good]);
      }
    }
  });

  it("takes url or baseUrl, not both, url as a function, and a drawer render() can use", () => {
    const url = () => "https://x.example.com/a.png";
    for (const [bad, said] of [
      [{ url, baseUrl: BASE, draw: drawer() }, "not both"],
      [{ url: "https://x.example.com/" }, "assets.url gives each picture's address"],
      [{ url, draw: {} }, "assets.draw draws each Canvas"],
      [{ baseUrl: BASE }, "assets.baseUrl names each file by what draws it"],
    ] as const) {
      const error = thrown(() => renderTemplate(email([card()]), { assets: bad as never }));
      expect(error.diagnostics.map((d) => d.code), said).toEqual(["render/assets"]);
      expect(error.diagnostics.map((d) => d.message).join(" "), said).toContain(said);
    }
    // An Email with no picture asks nothing of url.
    let asked = 0;
    expect(renderTemplate(email([{ type: "Text", children: ["x"] }]), { assets: { url: () => (asked++, "a.png") } }).diagnostics).toEqual([]);
    expect(asked).toBe(0);
  });

  it("with baseUrl and draw, writes what it wrote before url: the same HTML and files' names", async () => {
    // What 0.5 wrote for these (origin/main at #307), byte for byte: the names are of what draws them and what's drawn.
    const template = email(
      [
        { type: "Text", children: ["Hi"] },
        card({ props: { width: 300, height: 100, alt: "Launch night" } }),
        { type: "Svg", id: "moon", props: { width: 40, height: 20, title: "A moon" }, style: { padding: 4, backgroundColor: "#000000" }, children: [{ type: "Circle", props: { cx: 20, cy: 10, r: 8 }, style: { fill: "#ffcc00" } }] },
        card({ props: { width: 300, height: 100, alt: "Launch night" } }),
        card({ props: { width: 300, height: 100, alt: "Doors at 8" } }, [{ type: "Text", children: ["Doors at 8"] }]),
      ],
      { props: { width: 600, lang: "fr" }, style: { fontFamily: "Inter, sans-serif" } }
    );
    const draw = { ...drawer("k"), draw: async () => ({ bytes: Uint8Array.of(7), diagnostics: [] }) };
    const result = await finishRender(renderTemplate(template, { assets: { baseUrl: BASE, draw } }), { assets: { baseUrl: BASE, draw } });
    const names = ["c0e96b7ba4b9298af913db9846babe27-2x.png", "9b11318f84912439153e1fc112549df0-2x.png", "a11e234bd259a28c3efc3ba230a04c57-2x.png"];
    expect(result.files!.map((f) => f.name)).toEqual(names);
    expect(images(result.html).map((img) => img.getAttribute("src"))).toEqual([names[0], names[1], names[0], names[2]].map((name) => `${BASE}${name}`));
  });
});

describe("drawPicture()", () => {
  const two = email([{ type: "Text", children: ["x"] }, card(), { type: "Section", children: [card({}, [{ type: "Text", children: ["Doors at 8"] }])] }]);
  const pending = async (template = two) => (await finishRender(renderTemplate(template, { assets: { url: (p) => `blob:${p.hash}` } }), { assets: { url: (p) => `blob:${p.hash}` } })).pictures!;

  it("draws one of the pictures render() returned: its file named as draw names it, with its hash", async () => {
    const [first] = await pending();
    const draw = drawer();
    const drawn = await drawPicture(first!, draw);
    expect([drawn.hash, drawn.contentType, [...drawn.bytes], drawn.width, drawn.height, drawn.diagnostics]).toEqual([first!.hash, "image/png", [1], 300, 100, []]);
    // The file baseUrl and the same drawer would have linked and returned.
    const sent = await finishRender(renderTemplate(two, { assets: assets(drawer()) }), { assets: assets(drawer()) });
    expect(drawn.name).toBe(sent.files![0]!.name);
    // What it drew is the picture's document, as its hash covers it, laid out.
    expect(draw.asked[0]!.document).toEqual(drawingOf(first!.document));
    expect(pictureHash(draw.asked[0]!.document)).toBe(first!.hash);
    expect((draw.asked[0] as PictureSource & { root: ResolvedNode }).root.type).toBe("Canvas");
  });

  it("says what drawing found where it is in the template, and at the picture for a copy of it", async () => {
    const [, second] = await pending();
    const finding: PictureDrawer = { ...drawer(), draw: async () => ({ bytes: Uint8Array.of(1), diagnostics: [{ code: "image/overflow", severity: "warning", message: "past its edge", path: "root.children[0]" }] }) };
    expect((await drawPicture(second!, finding)).diagnostics.map((d) => d.path)).toEqual(["root.children[2].children[0].children[0]"]);
    // Posted to a Worker and back: it's the same data, said at the picture.
    expect((await drawPicture(structuredClone(second!), finding)).diagnostics.map((d) => d.path)).toEqual(["root.children[2].children[0]"]);
    const failing: PictureDrawer = { ...drawer(), draw: async () => Promise.reject(new ElementsError([{ code: "image/font", severity: "error", message: "no font", path: "root.children[0]" }])) };
    const error = await drawPicture(second!, failing).catch((e: unknown) => e as ElementsError);
    expect(error.diagnostics.map((d) => [d.code, d.path])).toEqual([["image/font", "root.children[2].children[0].children[0]"]]);
  });

  it("says the drawer's notes with each picture, as a render says them once", async () => {
    const [, second] = await pending();
    const note = { code: "image/engine-version", severity: "warning" as const, message: "versions unknown", path: "root" };
    const noting = { ...drawer(), notes: [note] };
    expect((await drawPicture(second!, noting)).diagnostics).toEqual([{ ...note, path: "root.children[2].children[0]" }]);
    const sent = await finishRender(renderTemplate(two, { assets: assets(noting) }), { assets: assets(noting) });
    expect(sent.diagnostics.filter((d) => d.code === "image/engine-version")).toEqual([{ ...note, path: "root.children[1]" }]);
  });

  it("draws a copy as it is (posted to a Worker), and refuses one whose document changed, which isn't what its hash is of", async () => {
    const [first] = await pending();
    // One render() returned can't be changed: it's frozen all the way down.
    expect(deepFrozen(first)).toBe(true);
    const draw = drawer();
    const copy = structuredClone(first!);
    expect((await drawPicture(copy, draw)).hash).toBe(first!.hash);
    // Drawn from its own frozen copy, read once.
    expect(draw.asked[0]!.document).not.toBe(copy.document);
    expect(deepFrozen(draw.asked[0]!.document)).toBe(true);
    const changed = structuredClone(first!);
    (changed.document.root.style as Record<string, unknown>).backgroundColor = "#0000ff";
    const error = await drawPicture(changed, drawer()).catch((e: unknown) => e as ElementsError);
    expect(error.diagnostics.map((d) => [d.code, d.path])).toEqual([["render/assets", "root.children[1]"]]);
    expect(error.diagnostics[0]!.message).toContain("isn't the one its hash is of");
    // Changed where a plain copy wouldn't show it: in an own "__proto__", as JSON can hold, with other content in it;
    // or at the document's top.
    const withProto = (at: (copy: EmailPicture) => object) => {
      const copy = structuredClone(first!);
      Object.defineProperty(at(copy), "__proto__", { enumerable: true, configurable: true, writable: true, value: { children: [{ type: "Text", children: ["Other"] }], style: { backgroundColor: "#0000ff" } } });
      return JSON.parse(JSON.stringify(copy)) as EmailPicture;
    };
    const { merged: _merged, ...unmerged } = structuredClone(first!).document as unknown as Record<string, unknown>;
    for (const [name, other] of Object.entries({
      "the root's __proto__": withProto((copy) => copy.document.root),
      "a child's __proto__": withProto((copy) => copy.document.root.children![0] as object),
      "its style's __proto__": withProto((copy) => copy.document.root.style as object),
      "the document's __proto__": withProto((copy) => copy.document),
      "a key more": { ...structuredClone(first!), document: { ...structuredClone(first!).document, other: 1 } },
      "no merged": { ...structuredClone(first!), document: unmerged },
    })) {
      const draws = drawer();
      const refused = await drawPicture(other as EmailPicture, draws).catch((e: unknown) => e as ElementsError);
      expect((refused as ElementsError).diagnostics.map((d) => [d.code, d.path]), name).toEqual([["render/assets", "root.children[1]"]]);
      expect(draws.asked, name).toEqual([]);
    }
    // What's checked is what's drawn: a document read twice gives the drawer what it gave its hash.
    const tricky = structuredClone(first!);
    const style = tricky.document.root.style;
    let reads = 0;
    Object.defineProperty(tricky.document.root, "style", { enumerable: true, get: () => (reads++ ? { ...style, backgroundColor: "#0000ff" } : style) });
    const read = drawer();
    await drawPicture(tricky, read);
    expect([reads, (read.asked[0]!.document.root.style as Record<string, unknown>).backgroundColor]).toEqual([1, "#1e1b4b"]);
    // Its size is its document's: a copy that says another is drawn at its own.
    const sized = await drawPicture({ ...structuredClone(first!), width: 10, height: 10 }, drawer());
    expect([sized.width, sized.height]).toEqual([300, 100]);
  });

  it("refuses a drawer render() wouldn't take, and what isn't a picture render() returned", async () => {
    const [first] = await pending();
    await expect(drawPicture(first!, {} as never)).rejects.toThrow("render/assets");
    await expect(drawPicture({ hash: "x" } as never, drawer())).rejects.toThrow("drawPicture() draws one of the pictures render() returned");
  });
});

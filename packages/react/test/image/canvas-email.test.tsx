/**
 * An Email's pictures through render() and emailImages(): each Canvas in it, and each Svg on its own, drawn as a PNG
 * at twice its size, the HTML linking to it. What core writes and says is in core's pictures tests; this is the
 * drawing, its name and what render() returns.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Button, Canvas, Circle, Column, defineElement, defineTheme, Divider, drawPicture, ElementsError, Email, G, Grid, Html, Image, Link, Rect, Row, Section, Svg, Text, Video, render, validate, type EmailPicture } from "@hyper-elements/react";
import { cloneElement } from "react";
import { emailImages, renderImage, type ImageFont } from "../../src/image";
import { pixel, pngSize } from "./png";

const FONT = readFileSync(join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-Regular.ttf"));
const fonts = [{ family: "Liberation Sans", src: FONT }];
const BASE = "https://cdn.example.com/email/";

const launch = (
  <Email>
    <Section>
      <Text>Tonight</Text>
      <Canvas width={300} height={120} alt="Launch night: doors at 8" style={{ backgroundColor: "#1e1b4b", color: "#fde68a", fontFamily: "Liberation Sans", padding: 20 }}>
        <Text style={{ fontSize: 28 }}>Launch night</Text>
        <Svg width={40} height={40}>
          <Circle cx={20} cy={20} r={16} style={{ fill: "#fde68a" }} />
        </Svg>
      </Canvas>
    </Section>
  </Email>
);

describe("an Email's Canvas through render() and emailImages()", () => {
  it("returns its PNG at twice its size, the HTML linking to it, drawn with the fonts given", async () => {
    const { html, files } = await render(launch, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } });
    expect(files!.length).toBe(1);
    const [png] = files!;
    expect(png!.name).toMatch(/^[0-9a-f]{32}-2x\.png$/);
    expect(png!.contentType).toBe("image/png");
    expect(html).toContain(`src="${BASE}${png!.name}"`);
    expect([png!.width, png!.height]).toEqual([300, 120]);
    expect(pngSize(png!.bytes)).toEqual([600, 240]);
    // Its background at a corner; the moon below the heading (padding 20, then the heading's line: its center about
    // 40, 80 in px, 80, 160 at 2x); and the heading's text drawn in its color across its line.
    expect(await pixel(png!.bytes, 2, 2)).toEqual([0x1e, 0x1b, 0x4b, 255]);
    expect(await pixel(png!.bytes, 80, 160)).toEqual([0xfd, 0xe6, 0x8a, 255]);
    const row = await Promise.all(Array.from({ length: 300 }, (_, x) => pixel(png!.bytes, 40 + x, 85)));
    expect(row.filter(([r, g, b]) => r === 0xfd && g === 0xe6 && b === 0x8a).length).toBeGreaterThan(20);
  });

  it("draws the same file every time, and another at another scale or with other fonts", async () => {
    const one = await render(launch, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } });
    const two = await render(launch, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } });
    expect(two.files![0]!.name).toBe(one.files![0]!.name);
    expect(Buffer.from(two.files![0]!.bytes).equals(Buffer.from(one.files![0]!.bytes))).toBe(true);
    const three = await render(launch, { assets: { baseUrl: BASE, draw: emailImages({ fonts, scale: 3 }) } });
    expect(three.files![0]!.name).toMatch(/-3x\.png$/);
    expect(pngSize(three.files![0]!.bytes)).toEqual([900, 360]);
    // Another file of the same family, another image given: another key, so another name.
    const key = (options: Parameters<typeof emailImages>[0]) => emailImages(options).key;
    expect(key({ fonts })).toBe(key({ fonts: [{ family: "Liberation Sans", src: Uint8Array.from(FONT) }] }));
    expect(key({ fonts: [{ family: "Liberation Sans", src: Uint8Array.from(FONT.subarray(0, 100)) }] })).not.toBe(key({ fonts }));
    expect(key({ fonts, images: { "https://example.com/a.png": new Uint8Array([1]) } })).not.toBe(key({ fonts }));
    expect(() => emailImages({ scale: 1.5 })).toThrow("emailImages({ scale }) takes a whole number from 1 to 4");
  });

  it("names it by the engines it's drawn with, as installed", () => {
    // Read from satori's and resvg's own package.json: another version is another key, so another file.
    const require = createRequire(import.meta.url);
    const versions = [require("satori/package.json").version as string, require("@resvg/resvg-js/package.json").version as string];
    expect(versions.every((v) => /^\d+\.\d+\.\d+/.test(v))).toBe(true);
    expect(emailImages({ fonts }).key).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects where its text's font isn't given, at the Canvas's place in the Email", async () => {
    const error = await render(launch, { assets: { baseUrl: BASE, draw: emailImages() } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ElementsError);
    const found = (error as ElementsError).diagnostics.filter((d) => d.severity === "error");
    expect(found.map((d) => d.code)).toContain("image/font");
    expect(found.every((d) => d.path.startsWith("root.children[0].children[1]"))).toBe(true);
    // Said of emailImages()'s options, not renderImage()'s: with no font at all, and an image with no file.
    expect(found.map((d) => d.message).join("\n")).toContain("emailImages({ fonts })");
    const photo = (
      <Email>
        <Canvas width={20} height={20} alt="Logo">
          <Image src={{ src: "https://example.com/logo.png", width: 20, height: 20 }} alt="" />
        </Canvas>
      </Email>
    );
    const unloaded = (await render(photo, { assets: { baseUrl: BASE, draw: emailImages() } }).catch((e: unknown) => e)) as ElementsError;
    expect(unloaded.diagnostics.map((d) => d.code)).toContain("image/image");
    expect(unloaded.diagnostics.map((d) => d.message).join("\n")).toContain("emailImages({ images })");
    expect([...found, ...unloaded.diagnostics].map((d) => d.message).join("\n")).not.toContain("renderImage");
    // A family the Email loads as a web font, with another family's file given: an error too, not a warning and a
    // picture in another type than the email around it.
    const webFont = (
      <Email fonts={[{ family: "Liberation Sans", src: "https://fonts.example.com/liberation.woff" }]}>
        <Canvas width={300} height={120} alt="Launch night" style={{ backgroundColor: "#1e1b4b", fontFamily: "Liberation Sans" }}>
          <Text>Launch night</Text>
        </Canvas>
      </Email>
    );
    const other = await render(webFont, { assets: { baseUrl: BASE, draw: emailImages({ fonts: [{ family: "Other", src: FONT }] }) } }).catch((e: unknown) => e);
    expect(other).toBeInstanceOf(ElementsError);
    const errors = (other as ElementsError).diagnostics.filter((d) => d.severity === "error");
    // The family's file missing, where the Email gives its fonts, said with what to pass.
    expect(errors.map((d) => [d.code, d.path])).toEqual([["image/font", "root.props.fonts"]]);
    expect(errors[0]!.message).toContain("emailImages({ fonts })");
    // A family the Email doesn't load (a system font, as Georgia), with another's file given: drawn, with a warning
    // naming both.
    const georgia = (
      <Email>
        <Canvas width={300} height={120} alt="Launch night" style={{ backgroundColor: "#1e1b4b", fontFamily: "Georgia, serif" }}>
          <Text>Launch night</Text>
        </Canvas>
      </Email>
    );
    const drawn = await render(georgia, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } });
    expect(drawn.diagnostics.filter((d) => d.code === "image/font-family").map((d) => [d.severity, d.path, d.message])).toEqual([
      ["warning", "root.children[0].children[0]", "Text in Georgia, serif is drawn in Liberation Sans: none of its fonts is given. Give its file in emailImages({ fonts })"],
    ]);
    // The same of an Html block's text.
    const georgiaHtml = (
      <Email>
        <Canvas width={300} height={120} alt="Launch night" style={{ backgroundColor: "#1e1b4b", fontFamily: "Georgia, serif" }}>
          <Html html="<p>Launch night</p>" />
        </Canvas>
      </Email>
    );
    const html = await render(georgiaHtml, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } });
    expect(html.diagnostics.filter((d) => d.code === "image/font-family").map((d) => [d.severity, d.path])).toEqual([["warning", "root.children[0].children[0]"]]);
  });

  it("says what runs past it, and rejects a character its font doesn't have", async () => {
    const long = (
      <Email>
        <Canvas width={300} height={60} alt="A long line" style={{ backgroundColor: "#1e1b4b", fontFamily: "Liberation Sans" }}>
          <Text fit={{ sizes: [40, 30, 20] }}>A long line that can't fit on one line at any of these sizes</Text>
        </Canvas>
      </Email>
    );
    // Drawn, with a warning: as a Canvas of its own would be.
    const { files, diagnostics } = await render(long, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } });
    expect(files!.length).toBe(1);
    expect(diagnostics.filter((d) => d.code === "image/overflow").map((d) => [d.severity, d.path])).toEqual([["warning", "root.children[0].children[0]"]]);
    // A character the font doesn't have would be a box in the picture: an error.
    const japanese = (
      <Email lang="ja">
        <Canvas width={300} height={60} alt="こんにちは" style={{ backgroundColor: "#1e1b4b", fontFamily: "Liberation Sans" }}>
          <Text>こんにちは</Text>
        </Canvas>
      </Email>
    );
    const error = await render(japanese, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } }).catch((e: unknown) => e);
    expect((error as ElementsError).diagnostics.filter((d) => d.severity === "error").map((d) => [d.code, d.path])).toEqual([["image/glyph", "root.children[0].children[0]"]]);
    // And in the text it draws from props: an Html block's, a Video's title.
    for (const [kind, child] of [
      ["Html", <Html html="<p>東京</p>" />],
      ["Video", <Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="大阪" />],
    ] as const) {
      const city = (
        <Email lang="ja">
          <Canvas width={250} height={80} alt="City" style={{ backgroundColor: "#ffffff", color: "#000000", fontFamily: "Liberation Sans" }}>
            {child}
          </Canvas>
        </Email>
      );
      const refused = (await render(city, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } }).catch((e: unknown) => e)) as ElementsError;
      expect(refused, kind).toBeInstanceOf(ElementsError);
      expect(refused.diagnostics.filter((d) => d.severity === "error").map((d) => [d.code, d.path])).toEqual([["image/glyph", "root.children[0].children[0]"]]);
    }
  });

  it("rejects an Email with a Canvas and no assets, saying what to pass", async () => {
    const error = await render(launch).catch((e: unknown) => e);
    expect((error as ElementsError).diagnostics.map((d) => [d.code, d.path])).toEqual([["email/canvas-assets", "root.children[0].children[1]"]]);
    expect((error as ElementsError).diagnostics[0]!.fix).toContain("emailImages from @hyper-elements/react/image");
  });

  it("names every picture of an Email with no assets, each where it is", async () => {
    const two = (
      <Email>
        {launch.props.children}
        <Svg id="moon" width={40} height={40}>
          <Circle cx={20} cy={20} r={16} />
        </Svg>
      </Email>
    );
    const error = (await render(two).catch((e: unknown) => e)) as ElementsError;
    expect(error.diagnostics.map((d) => [d.code, d.path, d.nodeId])).toEqual([
      ["email/canvas-assets", "root.children[0].children[1]", undefined],
      ["email/canvas-assets", "root.children[1]", "moon"],
    ]);
  });
});

describe("an Email's pictures in an editor's preview: linked where the host says (assets.url), drawn after", () => {
  const preview = (
    <Email>
      {launch.props.children}
      <Svg width={40} height={40} title="The moon">
        <Circle cx={20} cy={20} r={16} style={{ fill: "#1e1b4b" }} />
      </Svg>
      {launch.props.children}
    </Email>
  );

  it("writes the HTML at once, each picture where url says, and returns the pictures to draw instead of files", async () => {
    const asked: EmailPicture[] = [];
    const placeholder = (picture: EmailPicture) => `data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22${picture.width}%22%20height%3D%22${picture.height}%22%2F%3E`;
    const result = await render(preview, { assets: { url: (picture) => (asked.push(picture), placeholder(picture)) } });
    expect(result.files).toBeUndefined();
    // Each once, in the template's order: the Canvas (twice in it) and the Svg.
    expect(result.pictures!.map((p) => [p.path, p.width, p.height])).toEqual([
      ["root.children[0].children[1]", 300, 120],
      ["root.children[1]", 40, 40],
    ]);
    expect(result.pictures!.map((p) => p.hash)).toEqual(asked.map((p) => p.hash));
    expect([...result.html.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1])).toEqual([asked[0], asked[1], asked[0]].map((p) => placeholder(p!).replace(/&/g, "&amp;")));
    // The same picture, the same hash, in the next render.
    const again = await render(preview, { assets: { url: placeholder } });
    expect(again.pictures!.map((p) => p.hash)).toEqual(result.pictures!.map((p) => p.hash));
  });

  it("draws each with drawPicture() as render() draws it to send: the same PNG, the same name", async () => {
    const { pictures } = await render(preview, { assets: { url: (picture) => `blob:https://editor.example.com/${picture.hash}` } });
    const draw = emailImages({ fonts });
    const drawn = await Promise.all(pictures!.map((picture) => drawPicture(picture, draw)));
    const sent = await render(preview, { assets: { baseUrl: BASE, draw } });
    expect(drawn.map((file) => [file.name, file.hash, file.width, file.height])).toEqual(sent.files!.map((file) => [file.name, file.hash, file.width, file.height]));
    for (const [i, file] of drawn.entries()) expect(Buffer.from(file.bytes).equals(Buffer.from(sent.files![i]!.bytes))).toBe(true);
    expect(drawn.map((file) => file.diagnostics)).toEqual([[], []]);
    // A copy posted to a Worker draws the same.
    const copy = await drawPicture(structuredClone(pictures![1]!), draw);
    expect(Buffer.from(copy.bytes).equals(Buffer.from(drawn[1]!.bytes))).toBe(true);
  });

  it("gives pictures with one hash the same pixels: the Email's settings that change none aren't in it", async () => {
    const draw = emailImages({ fonts });
    const pattern = (
      <Canvas width={120} height={60} alt="A pattern" style={{ backgroundColor: "#1e1b4b", padding: 6, gap: 4 }}>
        <Row style={{ gap: 8 }}>
          <Column>
            <Divider style={{ borderTop: "4px solid #fde68a" }} />
          </Column>
          <Column style={{ backgroundColor: "#be185d", padding: 4 }}>
            <Svg width={16} height={16}>
              <Circle cx={8} cy={8} r={8} style={{ fill: "#ffffff" }} />
            </Svg>
          </Column>
        </Row>
        <Section style={{ backgroundColor: "#0f766e", padding: 3, border: "1px solid #ffffff" }}>
          <Divider style={{ borderTop: "2px solid #ffffff" }} />
          <Link href="https://example.com/">
            <Image src={{ src: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#fde68a"/></svg>')}`, width: 8, height: 8 }} alt="" />
          </Link>
        </Section>
      </Canvas>
    );
    const words = (
      <Canvas width={120} height={60} alt="Sale" style={{ backgroundColor: "#ffffff", color: "#1e1b4b", fontFamily: "Liberation Sans" }}>
        <Text>Sale</Text>
      </Canvas>
    );
    const theme = defineTheme({ colors: { unused: "#123456" } });
    const drawn = async (picture: typeof pattern, props: Omit<Parameters<typeof Email>[0], "children"> = {}, themed = false) => {
      const { pictures } = await render(<Email {...props}>{picture}</Email>, { assets: { url: (p) => `blob:${p.hash}` }, ...(themed ? { theme } : {}) });
      const own = await drawPicture(pictures![0]!, draw);
      // A copy, as a Worker gets it: the same bytes.
      expect(Buffer.from((await drawPicture(structuredClone(pictures![0]!), draw)).bytes).equals(Buffer.from(own.bytes))).toBe(true);
      return { hash: own.hash, png: Buffer.from(own.bytes).toString("base64") };
    };
    const settings = [{ lang: "fr" }, { style: { color: "#be185d" } }, { style: { fontFamily: "Georgia, serif", fontSize: 24, lineHeight: 2 } }, { fonts: [{ family: "Inter", src: "https://fonts.example.com/inter.woff2", weight: 400 }] }];
    const one = await drawn(pattern);
    for (const props of settings) expect(await drawn(pattern, props), JSON.stringify(props)).toEqual(one);
    expect(await drawn(pattern, {}, true)).toEqual(one);
    expect(await drawn(words, {}, true)).toEqual(await drawn(words));
    // What does change its pixels changes its hash.
    const turned = await drawn(pattern, { dir: "rtl" });
    expect([turned.hash === one.hash, turned.png === one.png]).toEqual([false, false]);
  });

  it("gives a picture the same hash and pixels whatever is said in it that isn't drawn: ids, alts, where links go", async () => {
    const dot = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#be185d"/></svg>')}`;
    const card = (word: string, id?: string) => (
      <Email>
        <Canvas id={id && `${id}-card`} width={240} height={160} alt={word} style={{ backgroundColor: "#ffffff", color: "#1e1b4b", fontFamily: "Liberation Sans", padding: 8, gap: 6 }}>
          <Text id={id}>
            Read <Link href={`https://example.com/${word}`} title={word} aria-label={word}>more</Link>
          </Text>
          <Image src={{ src: dot, width: 20, height: 20 }} alt={word} title={word} />
          <Button href={`https://example.com/${word}`} title={word}>Buy</Button>
          <Row stackOnMobile={word === "One"} style={{ gap: 6 }}>
            <Svg width={16} height={16} title={word}>
              <Circle cx={8} cy={8} r={8} style={{ fill: "#0f766e" }} />
            </Svg>
            <Video src={`https://www.youtube.com/watch?v=${word.padEnd(11, "0")}`} title="A film" />
          </Row>
        </Canvas>
      </Email>
    );
    const draw = emailImages({ fonts });
    const drawn = async (email: ReturnType<typeof card>) => {
      const { pictures } = await render(email, { assets: { url: (p) => `blob:${p.hash}` } });
      // As render() draws the whole picture to send, its ids, alts and links in it.
      const { files } = await render(email, { assets: { baseUrl: BASE, draw } });
      const own = await drawPicture(pictures![0]!, draw);
      expect(Buffer.from(files![0]!.bytes).equals(Buffer.from(own.bytes))).toBe(true);
      return { hash: own.hash, png: Buffer.from(own.bytes).toString("base64") };
    };
    const one = await drawn(card("One"));
    expect(await drawn(card("Two", "headline"))).toEqual(one);
    // As renderImage() draws the same Canvas, which is given them all (its own alt is an Email's).
    const { image } = await renderImage(cloneElement(card("Two", "headline").props.children, { alt: undefined }), { fonts, scale: 2 });
    expect(Buffer.from(image).toString("base64")).toBe(one.png);
  });

  it("says what drawing a picture finds where it is in the Email", async () => {
    const { pictures } = await render(preview, { assets: { url: (picture) => `blob:${picture.hash}` } });
    // No font for its text: an error at the text, in the Email.
    const error = (await drawPicture(pictures![0]!, emailImages()).catch((e: unknown) => e)) as ElementsError;
    expect(error).toBeInstanceOf(ElementsError);
    expect(error.diagnostics.map((d) => [d.code, d.path])).toContainEqual(["image/font", "root.children[0].children[1]"]);
  });
});

describe("an Email's Svg on its own", () => {
  const moon = (
    <Email>
      <Svg width={120} height={60} title="The moon over the sea">
        <Rect width={120} height={60} style={{ fill: "#1e1b4b" }} />
        <Circle cx={90} cy={30} r={14} style={{ fill: "#fde68a" }} />
      </Svg>
    </Email>
  );

  it("is drawn in an Email that loads a web font for its text, that font's file not given", async () => {
    // The Email's web fonts are its pictures' too, but nothing in this one names it: its file isn't needed.
    const brand = [{ family: "Brand Sans", src: "https://fonts.example.com/brand.woff2" }];
    const receipt = (
      <Email fonts={brand} style={{ fontFamily: "'Brand Sans', Arial, sans-serif" }}>
        <Text>Your receipt</Text>
        <Svg width={40} height={40} title="Logo">
          <Circle cx={20} cy={20} r={16} style={{ fill: "#4f46e5" }} />
        </Svg>
      </Email>
    );
    const drawn = await render(receipt, { assets: { baseUrl: BASE, draw: emailImages() } });
    expect(drawn.files!.length).toBe(1);
    expect(drawn.diagnostics.filter((d) => d.code.startsWith("image/"))).toEqual([]);
    // A Canvas whose text names another family, whose file is given: drawn, the Email's web font not asked for.
    const card = (
      <Email fonts={brand} style={{ fontFamily: "'Brand Sans', Arial, sans-serif" }}>
        <Canvas width={200} height={60} alt="Hi" style={{ backgroundColor: "#1e1b4b", fontFamily: "Liberation Sans" }}>
          <Text>Hi</Text>
        </Canvas>
      </Email>
    );
    const other = await render(card, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } });
    expect(other.files!.length).toBe(1);
    expect(other.diagnostics.filter((d) => d.code === "image/font")).toEqual([]);
    // Text drawn from props (an Html's) in the Email's web font: its file is needed, as for a Text's.
    const markup = (
      <Email fonts={brand} style={{ fontFamily: "'Brand Sans', Arial, sans-serif" }}>
        <Canvas width={200} height={60} alt="Sale" style={{ backgroundColor: "#1e1b4b" }}>
          <Html html="<p>Sale</p>" />
        </Canvas>
      </Email>
    );
    const refused = await render(markup, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } }).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(ElementsError);
    expect((refused as ElementsError).diagnostics.filter((d) => d.severity === "error").map((d) => d.code)).toContain("image/font");
  });

  it("is drawn beside text in the Email's WOFF2 web font, that font's file given, where nothing in it is in that font", async () => {
    // templateAssets() lists the Email's fonts for its pictures, and a web font is often WOFF2, which an image can't draw.
    const woff2 = Uint8Array.from([0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0]);
    const given = emailImages({ fonts: [...fonts, { family: "Body", src: woff2 }] });
    const email = (inside: string) => (
      <Email fonts={[{ family: "Body", src: "https://fonts.example.com/body.woff2" }]}>
        <Text style={{ fontFamily: "Body" }}>Beside the picture</Text>
        <Canvas width={200} height={60} alt="Launch night" style={{ backgroundColor: "#1e1b4b", fontFamily: inside }}>
          <Text>Launch night</Text>
        </Canvas>
      </Email>
    );
    const drawn = await render(email("Liberation Sans"), { assets: { baseUrl: BASE, draw: given } });
    expect(drawn.files!.length).toBe(1);
    expect(drawn.diagnostics.filter((d) => d.code.startsWith("image/"))).toEqual([]);
    // Its text in that font: refused, the file being one an image can't draw.
    const refused = await render(email("Body"), { assets: { baseUrl: BASE, draw: given } }).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(ElementsError);
    expect((refused as ElementsError).diagnostics.filter((d) => d.severity === "error").map((d) => d.message.split(":")[0])).toContain("Body's file is WOFF2");
  });

  it("draws its groups' and shapes' transforms into its picture", async () => {
    const turned = (
      <Email>
        <Svg width={100} height={100} title="Turned" style={{ backgroundColor: "#ffffff" }}>
          <G transform="translate(50 50) rotate(90)">
            <Rect width={40} height={20} style={{ fill: "#ff0000" }} />
            <Rect width={10} height={10} transform="translate(0 -30)" style={{ fill: "#0000ff" }} />
          </G>
        </Svg>
      </Email>
    );
    const [png] = (await render(turned, { assets: { baseUrl: BASE, draw: emailImages() } })).files!;
    // At twice its size: the turned rect covers x 60 to 100, y 100 to 180; where it'd be unturned is empty.
    expect(await pixel(png!.bytes, 80, 140)).toEqual([255, 0, 0, 255]);
    expect(await pixel(png!.bytes, 120, 110)).toEqual([255, 255, 255, 255]);
    // The blue square moved by its own transform, then by its group's: x 140 to 160, y 100 to 120. Only both put it
    // there: without its own it'd lie on the red rect (x 80 to 100), without the group's above the picture.
    expect(await pixel(png!.bytes, 150, 110)).toEqual([0, 0, 255, 255]);
    expect(await pixel(png!.bytes, 90, 110)).toEqual([255, 0, 0, 255]);
  });

  it("keeps a line 1px thick, across or down, drawn by an Svg, a Canvas's background or an Svg in a Canvas", async () => {
    const red = "#ff0000";
    for (const [width, height] of [
      [600, 1],
      [1, 600],
      [1, 1],
    ] as const) {
      const rule = (
        <Svg width={width} height={height}>
          <Rect width={width} height={height} style={{ fill: red }} />
        </Svg>
      );
      const pictures = [
        rule,
        <Canvas width={width} height={height} style={{ backgroundColor: red }} />,
        <Canvas width={width} height={height}>
          {rule}
        </Canvas>,
      ];
      for (const picture of pictures) {
        const [png] = (await render(<Email>{picture}</Email>, { assets: { baseUrl: BASE, draw: emailImages() } })).files!;
        expect(pngSize(png!.bytes)).toEqual([width * 2, height * 2]);
        // Its corners and its middle, at twice its size.
        for (const [x, y] of [
          [0, 0],
          [width * 2 - 1, height * 2 - 1],
          [width, height],
        ]) {
          expect(await pixel(png!.bytes, x!, y!), `${width} x ${height} at ${x}, ${y}`).toEqual([255, 0, 0, 255]);
        }
      }
    }
  });

  it("is a PNG of its drawing at twice its size, with no font given", async () => {
    const { html, files } = await render(moon, { assets: { baseUrl: BASE, draw: emailImages() } });
    const [png] = files!;
    expect(html).toContain(`alt="The moon over the sea"`);
    expect(pngSize(png!.bytes)).toEqual([240, 120]);
    expect(await pixel(png!.bytes, 2, 2)).toEqual([0x1e, 0x1b, 0x4b, 255]);
    expect(await pixel(png!.bytes, 180, 60)).toEqual([0xfd, 0xe6, 0x8a, 255]);
  });

  it("keeps what shows in a fractional viewBox, and draws see-through shapes outside it without ending the process", () => {
    // resvg ends the process (SIGABRT) on a see-through layer far outside what it draws: run where that can't stop the
    // tests.
    const run = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "--eval",
        `
        import assert from "node:assert/strict";
        import { createElement as h } from "react";
        import { Canvas, Circle, Email, G, Rect, Svg, render } from "@hyper-elements/react";
        import { emailImages, renderImage } from "@hyper-elements/react/image";
        const assets = { baseUrl: "https://cdn.example.com/email/", draw: emailImages() };
        // A visible shape in the letterbox margin of a 600 x 20.51 drawing.
        const margin = await render(h(Email, null, h(Svg, { width: 600, height: 20.51, viewBox: "0 0 400 20.51" }, h(Rect, { x: 495, width: 2, height: 20.51, style: { fill: "#d40852" } }))), { assets });
        const bytes = margin.files[0].bytes;
        assert.ok(bytes.length > 0);
        // See-through shapes far outside a drawing: past it, moved there by their own transform or a group's, and
        // beside a near one in a group (kept, drawn).
        const svgs = [
          h(Svg, { width: 40, height: 40 }, h(Circle, { cx: 90, cy: 20, r: 5, style: { opacity: 0.5 } })),
          h(Svg, { width: 40, height: 20, viewBox: "0 0 40 20" }, h(Rect, { width: 40, height: 20 }), h(Rect, { x: 20000, width: 40, height: 20, style: { opacity: 0.5 } })),
          h(Svg, { width: 40, height: 40 }, h(Rect, { width: 10, height: 10, transform: "translate(-300 0)", style: { opacity: 0.5 } })),
          h(Svg, { width: 40, height: 40 }, h(G, { transform: "translate(0 300)" }, h(Rect, { width: 10, height: 10, style: { opacity: 0.5 } }))),
          h(Svg, { width: 40, height: 40, style: { backgroundColor: "#ffffff" } }, h(G, { transform: "scale(2)" }, h(Rect, { width: 10, height: 10, style: { fill: "#ff0000", opacity: 0.5 } }), h(Rect, { x: 200, width: 10, height: 10, style: { opacity: 0.5 } }))),
        ];
        const drawn = [];
        for (const svg of svgs) drawn.push((await render(h(Email, null, svg), { assets })).files[0].bytes);
        // In a Canvas of its own too.
        await renderImage(h(Canvas, { width: 40, height: 40 }, svgs[0]));
        process.stdout.write(JSON.stringify({ margin: Buffer.from(bytes).toString("base64"), near: Buffer.from(drawn[4]).toString("base64") }));
      `,
      ],
      { cwd: fileURLToPath(new URL("../..", import.meta.url)), encoding: "utf8", timeout: 20_000 }
    );
    expect(run.signal, run.stderr).toBeNull();
    expect(run.status, run.stderr).toBe(0);
    return (async () => {
      const out = JSON.parse(run.stdout) as { margin: string; near: string };
      const bytes = Uint8Array.from(Buffer.from(out.margin, "base64"));
      // The rect at x 495 of 400 units, centered in 600 px at 1.5 px a unit: shown at 2x, about x 1191.
      const found = await Promise.all(Array.from({ length: 12 }, (_, i) => pixel(bytes, 1186 + i, 20)));
      expect(found.some(([r, g, b, a]) => r === 0xd4 && g === 0x08 && b === 0x52 && a === 255)).toBe(true);
      // The near see-through square, scaled by its group: half red on white, 20 px at 2x is 40.
      const near = Uint8Array.from(Buffer.from(out.near, "base64"));
      expect(await pixel(near, 30, 30)).toEqual([255, 127, 127, 255]);
      expect(await pixel(near, 50, 50)).toEqual([255, 255, 255, 255]);
    })();
  });
});

describe("the engines' versions, in a drawer's key", () => {
  it("are read as installed, and unknown where a package isn't", async () => {
    const { installedVersion } = await import("../../src/image/engines");
    const require = createRequire(import.meta.url);
    expect(installedVersion("satori")).toBe(require("satori/package.json").version);
    expect(installedVersion("@resvg/resvg-js")).toBe(require("@resvg/resvg-js/package.json").version);
    expect(installedVersion("no-such-package-anywhere")).toBe("unknown");
  });
});

describe("an Email's picture, as the Canvas it is", () => {
  it("is drawn as the Canvas on its own is, a custom element's fitted text in it measured", async () => {
    const Title = defineElement({ type: "acme.Title", label: "Title", props: {}, render: () => <Text fit={{ sizes: [30, 20] }}>Promo</Text> });
    const canvas = (
      <Canvas width={120} height={60} style={{ fontFamily: "Liberation Sans", backgroundColor: "#ffffff" }}>
        <Title />
      </Canvas>
    );
    const alone = await renderImage(canvas, { fonts, scale: 2 });
    const { files } = await render(<Email>{canvas}</Email>, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } });
    expect(Buffer.from(files![0]!.bytes).equals(Buffer.from(alone.image))).toBe(true);
  });

  it("holds a Grid whose last row isn't full, drawn as the Canvas on its own is", async () => {
    // A Grid is its Rows of Columns, the last Row's empty cells hidden on phones: in a Canvas, nothing is for phones.
    for (const style of [{}, { gap: 8, rowGap: 4 }]) {
      const canvas = (
        <Canvas width={120} height={80} style={{ fontFamily: "Liberation Sans", backgroundColor: "#ffffff" }}>
          <Grid style={style}>
            <Text>a</Text>
            <Text>b</Text>
            <Text>c</Text>
          </Grid>
        </Canvas>
      );
      expect(validate(<Email>{canvas}</Email>).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      const alone = await renderImage(canvas, { fonts, scale: 2 });
      const { files } = await render(<Email>{canvas}</Email>, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } });
      expect(Buffer.from(files![0]!.bytes).equals(Buffer.from(alone.image))).toBe(true);
    }
  });

  it("takes the colors of where it is in a themed Email, not the theme's background and text color", async () => {
    // The theme's surface colors are the Email's; the Section sets its own. A Canvas with none of its own is
    // see-through, its text the Section's red, as with no theme.
    const theme = defineTheme({ colors: { background: "#0000ff", foreground: "#00ff00" } });
    const email = (themed: boolean) => (
      <Email theme={themed ? theme : undefined} style={{ fontFamily: "Liberation Sans" }}>
        <Section style={{ backgroundColor: "#ffffff", color: "#ff0000" }}>
          <Canvas width={200} height={60} alt="Hello">
            <Text style={{ fontSize: 40 }}>Hello</Text>
          </Canvas>
        </Section>
      </Email>
    );
    for (const themed of [false, true]) {
      const { files } = await render(email(themed), { assets: { baseUrl: BASE, draw: emailImages({ fonts, scale: 1 }) } });
      expect(await pixel(files![0]!.bytes, 196, 56)).toEqual([0, 0, 0, 0]);
      const line = await Promise.all(Array.from({ length: 120 }, (_, x) => pixel(files![0]!.bytes, x, 25)));
      expect(line.filter(([r, g, b, a]) => r! > 200 && g! < 60 && b! < 60 && a! > 200).length).toBeGreaterThan(5);
      expect(line.filter(([r, g, b, a]) => g! > 200 && r! < 60 && b! < 60 && a! > 200).length).toBe(0);
    }
  });

  it("starts its text on its own direction's side, in an Email of the other", async () => {
    const canvas = (
      <Canvas width={120} height={50} dir="rtl" style={{ fontFamily: "Liberation Sans", backgroundColor: "#ffffff" }}>
        <Text>Promo</Text>
      </Canvas>
    );
    // Where the first dark pixel of the text's line is, from the left.
    const ink = async (bytes: Uint8Array) => (await Promise.all(Array.from({ length: 120 }, (_, x) => pixel(bytes, x, 12)))).findIndex(([r, g, b]) => r! < 128 && g! < 128 && b! < 128);
    expect(await ink((await renderImage(canvas, { fonts })).image)).toBeGreaterThan(60);
    const { files } = await render(<Email dir="ltr">{canvas}</Email>, { assets: { baseUrl: BASE, draw: emailImages({ fonts, scale: 1 }) } });
    expect(await ink(files![0]!.bytes)).toBeGreaterThan(60);
  });

  it("refuses text in a script written right to left, which an image draws left to right", async () => {
    const picture = (text: string) => (
      <Email dir="rtl">
        <Canvas width={200} height={60} alt="Hello" style={{ backgroundColor: "#ffffff", fontFamily: "Liberation Sans" }}>
          <Text>{text}</Text>
        </Canvas>
      </Email>
    );
    const error = await render(picture("שלום"), { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ElementsError);
    expect((error as ElementsError).diagnostics.filter((d) => d.code === "image/direction").map((d) => [d.severity, d.path])).toEqual([["error", "root.children[0].children[0]"]]);
    // Its direction isn't refused: words in a left-to-right script are drawn, on its right.
    expect((await render(picture("Welcome"), { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } })).files!.length).toBe(1);
  });

  it("refuses text in a script written right to left in a picture given to its drawer directly, without render()", async () => {
    const drawer = emailImages({ fonts });
    type Picture = Parameters<typeof drawer.draw>[0];
    // A picture as render() gives it to the drawer, then its text in Hebrew: render()'s own check never sees it.
    let given: Picture | undefined;
    const keeping = { ...drawer, draw: (picture: Picture) => ((given = picture), drawer.draw(picture)) };
    const email = (
      <Email>
        <Canvas width={200} height={60} alt="Hello" style={{ backgroundColor: "#ffffff", fontFamily: "Liberation Sans" }}>
          <Text>Welcome</Text>
        </Canvas>
      </Email>
    );
    await render(email, { assets: { baseUrl: BASE, draw: keeping } });
    expect(JSON.stringify(given)).toContain("Welcome");
    // (Its text is in both the template it's cut out as and the tree it's drawn from.)
    const hebrew = JSON.parse(JSON.stringify(given).split("Welcome").join("שלום")) as Picture;
    const error = await drawer.draw(hebrew).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ElementsError);
    expect((error as ElementsError).diagnostics.filter((d) => d.code === "image/direction").map((d) => d.severity)).toEqual(["error"]);
  });

  it("is drawn with the files its drawer was given then, whatever is done with them after", async () => {
    const square = async (fill: string) =>
      (
        await renderImage(
          <Canvas width={20} height={20}>
            <Svg width={20} height={20}>
              <Rect width={20} height={20} style={{ fill }} />
            </Svg>
          </Canvas>
        )
      ).image;
    const url = "https://example.com/logo.png";
    const images: Record<string, Uint8Array> = { [url]: await square("#ff0000") };
    const draw = emailImages({ images });
    const email = (
      <Email>
        <Canvas width={20} height={20} alt="Logo">
          <Image src={{ src: url, width: 20, height: 20 }} alt="" />
        </Canvas>
      </Email>
    );
    const first = (await render(email, { assets: { baseUrl: BASE, draw } })).files![0]!;
    // The bytes given changed where they are, then another file under the same URL: the drawer made with the first
    // still draws the first, under the first's name.
    images[url]!.fill(0);
    images[url] = await square("#0000ff");
    const again = (await render(email, { assets: { baseUrl: BASE, draw } })).files![0]!;
    expect(again.name).toBe(first.name);
    expect(await pixel(again.bytes, 10, 10)).toEqual([255, 0, 0, 255]);
    // A drawer given the second draws it, under another name.
    const other = (await render(email, { assets: { baseUrl: BASE, draw: emailImages({ images }) } })).files![0]!;
    expect(other.name).not.toBe(first.name);
    expect(await pixel(other.bytes, 10, 10)).toEqual([0, 0, 255, 255]);
  });

  it("shows its alt in a color that reads on its background, written as a name or as hex", async () => {
    for (const backgroundColor of ["#000000", "black", "navy"]) {
      const { html } = await render(
        <Email>
          <Svg width={80} height={30} title="Concert tonight" style={{ backgroundColor }} />
        </Email>,
        { assets: { baseUrl: BASE, draw: emailImages() } }
      );
      const style = /<img[^>]*alt="Concert tonight"[^>]*style="([^"]+)"/.exec(html)?.[1];
      expect(style, backgroundColor).toMatch(/(?:^|;)color:#fff(?:fff)?(?:;|$)/);
    }
  });
});

describe("an Email's pictures' fonts, given as a class's", () => {
  const card = (
    <Canvas width={120} height={60} alt="Promo" style={{ fontFamily: "Liberation Sans" }}>
      <Text>Promo</Text>
    </Canvas>
  );

  it("are drawn as the same fonts given as plain objects, the same files", async () => {
    // A family, a weight and a style read through getters, as a class gives them.
    class Regular implements ImageFont {
      readonly src = FONT;
      get family() {
        return "Liberation Sans";
      }
    }
    const plain = (await render(<Email>{card}</Email>, { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } })).files![0]!;
    const fromClass = (await render(<Email>{card}</Email>, { assets: { baseUrl: BASE, draw: emailImages({ fonts: [new Regular()] }) } })).files![0]!;
    expect(fromClass.name).toBe(plain.name);
    expect(Buffer.from(fromClass.bytes).equals(Buffer.from(plain.bytes))).toBe(true);
    const boldItalic = readFileSync(join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-BoldItalic.ttf"));
    class BoldItalic implements ImageFont {
      readonly family = "Liberation Sans";
      readonly src = boldItalic;
      get weight() {
        return 700;
      }
      get style() {
        return "italic" as const;
      }
    }
    const loud = (
      <Email>
        <Canvas width={120} height={60} alt="Promo" style={{ fontFamily: "Liberation Sans" }}>
          <Text style={{ fontWeight: 700, fontStyle: "italic" }}>Promo</Text>
        </Canvas>
      </Email>
    );
    const draw = async (face: ImageFont) => (await render(loud, { assets: { baseUrl: BASE, draw: emailImages({ fonts: [...fonts, face] }) } })).files![0]!;
    const given = await draw({ family: "Liberation Sans", src: boldItalic, weight: 700, style: "italic" });
    const got = await draw(new BoldItalic());
    expect(got.name).toBe(given.name);
    expect(Buffer.from(got.bytes).equals(Buffer.from(given.bytes))).toBe(true);
  });

  it("leave the Email's rules for what's after a Canvas: a custom element there takes phone styles", async () => {
    const Title = defineElement({ type: "acme.FitTitle", label: "Title", props: {}, render: () => <Text fit={{ sizes: [30, 20] }}>Promo</Text> });
    const Caption = defineElement({ type: "acme.Caption", label: "Caption", props: {}, render: () => <Text style={{ mobile: { fontSize: 20 } }}>Caption</Text> });
    // Its own alignment over its direction's, and drawn as the Canvas on its own is.
    const canvas = (
      <Canvas width={120} height={60} dir="rtl" style={{ fontFamily: "Liberation Sans", textAlign: "left" }}>
        <Title />
      </Canvas>
    );
    const alone = await renderImage(canvas, { fonts, scale: 2 });
    const email = await render(
      <Email dir="ltr">
        {canvas}
        <Caption />
      </Email>,
      { assets: { baseUrl: BASE, draw: emailImages({ fonts }) } }
    );
    expect(Buffer.from(email.files![0]!.bytes).equals(Buffer.from(alone.image))).toBe(true);
    expect(email.html).toContain("font-size:20px!important");
  });
});

/**
 * Images written from a Canvas: their size, the same bytes for the same template, and what's needed and not fetched
 * (a font always, an image's file).
 */
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pixel, pngSize } from "./png";
import { fileURLToPath } from "node:url";
import { COMPONENTS, LAYOUT_VERSION } from "@hyper-elements/core";
import {
  Button,
  Canvas,
  Circle,
  Column,
  Divider,
  Email,
  G,
  Grid,
  Heading,
  Html,
  Image,
  Layer,
  Link,
  List,
  ListItem,
  Menu,
  Page,
  Text,
  prepare,
  Rect,
  render,
  Row,
  Section,
  Social,
  Span,
  Svg,
  Table,
  TableCell,
  TableRow,
  validate,
  Video,
} from "@hyper-elements/react";
import type { ReactElement, ReactNode } from "react";
import { writeCanvas } from "@hyper-elements/core/image";
import { emailImages, renderImage, templateAssets } from "../../src/image";

/** What prepare() gives, where a test gives another layout version (another copy of Elements, newer or older). */
const other = vi.hoisted(() => ({ prepared: undefined as { layout?: number } | undefined }));
vi.mock("@hyper-elements/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hyper-elements/react")>();
  return {
    ...actual,
    prepare: (element: ReactElement, options?: Record<string, never>) => {
      if (!other.prepared) return actual.prepare(element, options);
      const { layout: _, ...prepared } = actual.prepare(element, options);
      return { ...prepared, ...other.prepared };
    },
  };
});

/** Liberation Sans (Arial's metrics, SIL OFL), as pdf.js ships it. */
const FONT = readFileSync(join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-Regular.ttf"));
const fonts = [{ family: "Liberation Sans", src: FONT }];

/** A 1×1 PNG. */
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));

/** A PNG's size, from its IHDR chunk. */
const size = (png: Uint8Array) => [Buffer.from(png).readUInt32BE(16), Buffer.from(png).readUInt32BE(20)];

const card = (
  <Canvas width={600} height={315} style={{ backgroundColor: "#0f172a", padding: 40, gap: 16, color: "#ffffff", fontFamily: "Liberation Sans, sans-serif" }}>
    <Heading level={1} style={{ fontSize: 40 }}>
      Launch week
    </Heading>
    <Text style={{ fontSize: 18, color: "#cbd5e1" }}>Five days of new things, one a day.</Text>
    <Svg width={120} height={60} title="Logo">
      <Rect width={120} height={60} rx={8} style={{ fill: "#6366f1" }} />
      <Circle cx={30} cy={30} r={20} style={{ fill: "transparent", stroke: "#ffffff", strokeWidth: 4 }} />
    </Svg>
  </Canvas>
);

describe("renderImage", () => {
  it("draws an Svg whose viewBox is another shape at one scale, centered, what's beside it in the margins, as a page does", async () => {
    // A square viewBox in a wide drawing: shown at its height's scale in the middle, the rect beside it in the margin.
    const wide = (
      <Canvas width={400} height={20}>
        <Svg width={400} height={20} viewBox="0 0 20 20">
          <Rect x={60} width={20} height={20} style={{ fill: "#123456" }} />
        </Svg>
      </Canvas>
    );
    const { image } = await renderImage(wide);
    expect(pngSize(image)).toEqual([400, 20]);
    // The viewBox's 20 units at 1 px each, centered (190 to 210): its x 60 to 80 is 250 to 270.
    expect(await pixel(image, 260, 10)).toEqual([0x12, 0x34, 0x56, 255]);
    expect((await pixel(image, 300, 10))[3]).toBe(0);
  });

  it("draws a group's transform over what it holds, and a shape's own", async () => {
    // A 40x20 rect in a group moved to 50,50 and turned 90°: it covers x 30 to 50, y 50 to 90. A square moved to 85,5.
    const turned = (
      <Canvas width={100} height={100} style={{ backgroundColor: "#ffffff" }}>
        <Svg width={100} height={100}>
          <G transform="translate(50 50) rotate(90)">
            <Rect width={40} height={20} style={{ fill: "#ff0000" }} />
          </G>
          <Rect width={10} height={10} transform="translate(85 5)" style={{ fill: "#0000ff" }} />
        </Svg>
      </Canvas>
    );
    const { image } = await renderImage(turned);
    expect(await pixel(image, 40, 70)).toEqual([255, 0, 0, 255]);
    expect(await pixel(image, 60, 55)).toEqual([255, 255, 255, 255]);
    expect(await pixel(image, 90, 10)).toEqual([0, 0, 255, 255]);
    expect(await pixel(image, 5, 5)).toEqual([255, 255, 255, 255]);
  });

  it("writes a PNG of the Canvas's size, sharper at a scale", async () => {
    const { image, width, height, diagnostics } = await renderImage(card, { fonts });
    expect(Buffer.from(image.subarray(1, 4)).toString()).toBe("PNG");
    expect([width, height]).toEqual([600, 315]);
    expect(size(image)).toEqual([600, 315]);
    // The Heading is bold (its default), and only the regular file is given.
    expect(diagnostics.map((d) => [d.code, d.path, d.message])).toEqual([
      ["image/font-weight", "root.children[0]", "Text in Liberation Sans at 700, which is given at 400 only: it's drawn in the nearest. Give that file in renderImage's fonts option"],
    ]);
    expect(size((await renderImage(card, { fonts, scale: 2 })).image)).toEqual([1200, 630]);
  });

  it("writes an SVG, its text as paths (no font needed to show it)", async () => {
    const svg = new TextDecoder().decode((await renderImage(card, { fonts, format: "svg" })).image);
    expect(svg).toMatch(/^<svg width="600" height="315" viewBox="0 0 600 315"/);
    expect(svg).not.toContain("<text");
    expect(svg).toContain("6366f1");
  });

  it("places a Button by its own alignSelf, over its stack's alignItems", async () => {
    const buttons = (
      <Canvas width={600} height={315} style={{ padding: 40, gap: 16, alignItems: "start", fontFamily: "Liberation Sans" }}>
        <Button href="https://x.test" style={{ backgroundColor: "#fde68a" }}>Start</Button>
        <Button href="https://x.test" style={{ alignSelf: "center", backgroundColor: "#e0e7ff" }}>Center</Button>
        <Button href="https://x.test" style={{ alignSelf: "end", backgroundColor: "#bbf7d0" }}>End</Button>
      </Canvas>
    );
    const svg = new TextDecoder().decode((await renderImage(buttons, { fonts, format: "svg" })).image);
    const box = (fill: string) => {
      const [, x, width] = new RegExp(`<path x="([\\d.]+)" y="[\\d.]+" width="([\\d.]+)" height="[\\d.]+" fill="${fill}"`).exec(svg)!;
      return [Number(x), Number(x) + Number(width)];
    };
    // The content is 40px to 560px.
    expect(box("#fde68a")[0]).toBe(40);
    const [center, centerEnd] = box("#e0e7ff");
    expect(Math.abs((center + centerEnd) / 2 - 300)).toBeLessThan(1);
    expect(box("#bbf7d0")[1]).toBe(560);
  });

  it("writes the same file for the same template", async () => {
    const [a, b] = await Promise.all([renderImage(card, { fonts }), renderImage(card, { fonts })]);
    expect(Buffer.from(a.image).equals(Buffer.from(b.image))).toBe(true);
  });

  it("takes the Canvas's own fonts given as data: URIs", async () => {
    const own = (
      <Canvas width={200} height={100} fonts={[{ family: "Liberation Sans", src: `data:font/ttf;base64,${FONT.toString("base64")}` }]} style={{ fontFamily: "Liberation Sans" }}>
        <Text>Hi</Text>
      </Canvas>
    );
    expect((await renderImage(own)).diagnostics).toEqual([]);
  });

  it("says a font file that's WOFF2 isn't drawn (an image draws TTF, OTF and WOFF), given or the Canvas's own", async () => {
    const woff2 = Uint8Array.from([0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0]);
    const own = (
      <Canvas width={200} height={100} fonts={[{ family: "Packed", src: `data:font/woff2;base64,${Buffer.from(woff2).toString("base64")}` }]} style={{ fontFamily: "Liberation Sans" }}>
        <Text>Hi</Text>
      </Canvas>
    );
    const { diagnostics } = await renderImage(own, { fonts: [...fonts, { family: "Other", src: woff2 }] });
    expect(diagnostics.filter((d) => d.message.includes("WOFF2")).map((d) => [d.code, d.message.split(":")[0]])).toEqual([
      ["image/font", "Other's file is WOFF2"],
      ["image/font", "Packed's file is WOFF2"],
    ]);
  });

  it("says what an image can't show that its HTML can (a hover, a Video, markup), and content that can't fit the Canvas (and validate() says both)", async () => {
    const template = (
      <Canvas width={300} height={120} style={{ fontFamily: "Liberation Sans", gap: 8 }}>
        <Button href="https://x.test" style={{ hover: { backgroundColor: "#333333" } }}>
          Go
        </Button>
        <Video src="https://vimeo.com/76979871" title="Our launch" />
        <Html html="<b>Sale</b>" />
        {Array.from({ length: 12 }, (_, i) => (
          <Text key={i}>Line {i + 1} of more than a 120px Canvas can hold</Text>
        ))}
      </Canvas>
    );
    const said = (diagnostics: Array<{ code: string; message: string }>) => diagnostics.filter((d) => /^(image|canvas)\//.test(d.code) && d.code !== "image/font").map((d) => [d.code, d.message.split(":")[0].split(" (")[0]]);
    const expected = [
      ["canvas/overflow", "The Canvas's content looks about"],
      ["image/overflow", "Content runs past the Canvas"],
      ["image/unsupported", "A hover isn't possible in an image"],
      ["image/unsupported", "A Video isn't possible in an image"],
      ["image/unsupported", "Markup isn't possible in an image"],
    ];
    const tidy = (list: string[][]) => list.map(([code, message]) => [code, message.replace(/ \d+%.*/, "")]).sort();
    expect(tidy(said((await renderImage(template, { fonts })).diagnostics))).toEqual(tidy(expected));
    // validate() estimates; only the image entry measures (image/overflow).
    expect(tidy(said(validate(template).diagnostics))).toEqual(tidy(expected.filter(([code]) => code !== "image/overflow")));
  });

  it("cuts off content far past the Canvas's edge as any other (resvg would end the process for it), drawing the same image", async () => {
    // Content more than the Canvas's height below it (an image at 600px, a box and a line further down, in a 250px
    // Canvas): a layer resvg can't place, so it panics, which no catch stops.
    const src = { src: `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`, width: 600, height: 300 };
    const canvas = (children: ReactNode) => (
      <Canvas width={600} height={250} style={{ fontFamily: "Liberation Sans", backgroundColor: "#ffffff" }}>
        {children}
      </Canvas>
    );
    const far = canvas([
      <Image key={0} src={src} alt="" />,
      <Image key={1} src={src} alt="" />,
      <Image key={2} src={src} alt="" />,
      <Column key={3} style={{ height: 100, backgroundColor: "#cc0000", border: "2px solid #000000", borderRadius: 8 }} />,
      <Text key={4}>Far below</Text>,
    ]);
    const near = canvas([<Image key={0} src={src} alt="" />, <Image key={1} src={src} alt="" />]);
    const { image, diagnostics } = await renderImage(far, { fonts });
    expect(diagnostics.map((d) => d.code)).toContain("canvas/overflow");
    // Nothing past the edge shows, so the image is the one without it, byte for byte, at a scale too.
    expect(Buffer.from(image).equals(Buffer.from((await renderImage(near, { fonts })).image))).toBe(true);
    expect(Buffer.from((await renderImage(far, { fonts, scale: 2 })).image).equals(Buffer.from((await renderImage(near, { fonts, scale: 2 })).image))).toBe(true);
    // The SVG is Satori's as it is, all of it.
    expect(new TextDecoder().decode((await renderImage(far, { fonts, format: "svg" })).image).match(/<image /g)).toHaveLength(3);
  });

  it("needs a font, and fetches nothing: an image it isn't given is an error; given by its URL, it's drawn", async () => {
    await expect(renderImage(card)).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: "image/font", path: "root" })] });
    const photo = (
      <Canvas width={200} height={100}>
        <Image src={{ src: "https://cdn.acme.test/photo.png", width: 100, height: 50 }} alt="Photo" />
      </Canvas>
    );
    await expect(renderImage(photo, { fonts })).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: "image/image", path: "root.children[0].props.src" })] });
    expect(size((await renderImage(photo, { fonts, images: { "https://cdn.acme.test/photo.png": PNG } })).image)).toEqual([200, 100]);
  });

  it("reads the tree prepare() lays out at the layout version it's built for, and refuses another (Elements newer or older)", async () => {
    const template = (
      <Canvas width={200} height={100} style={{ fontFamily: "Liberation Sans" }}>
        <Text>Hi</Text>
      </Canvas>
    );
    expect(prepare(template).layout).toBe(LAYOUT_VERSION);
    await expect(renderImage(template, { fonts })).resolves.toMatchObject({ diagnostics: [] });
    const refused = async (prepared: { layout?: number }, message: string) => {
      other.prepared = prepared;
      try {
        await expect(renderImage(template, { fonts })).rejects.toMatchObject({ diagnostics: [{ code: "image/version", severity: "error", path: "root", message }] });
      } finally {
        other.prepared = undefined;
      }
    };
    const reads = `@hyper-elements/react/image reads layout version ${LAYOUT_VERSION}; the main entry writes`;
    await refused({ layout: LAYOUT_VERSION + 1 }, `${reads} ${LAYOUT_VERSION + 1}: update @hyper-elements/react`);
    await refused({ layout: LAYOUT_VERSION - 1 }, `${reads} ${LAYOUT_VERSION - 1}: update @hyper-elements/react`);
    await refused({}, `${reads} none: update @hyper-elements/react`);
  });

  it("depends on its engine in one file: the writer builds a canvas as plain data, which Satori's and resvg's adapter draws", () => {
    const src = join(dirname(fileURLToPath(import.meta.url)), "../../../internal/core/src/image");
    const importing = readdirSync(src).filter((file) => /from "(satori|@resvg\/)/.test(readFileSync(join(src, file), "utf8")));
    expect(importing).toEqual(["satori.ts"]);
    // What the writer builds is data: the same after a round trip through JSON.
    const { root } = prepare(card);
    const canvas = writeCanvas(root!, { families: new Set(["liberation sans"]), fallback: "Liberation Sans", fonts: [], image: (src) => src });
    expect(JSON.parse(JSON.stringify(canvas))).toEqual(canvas);
    expect([canvas.width, canvas.height, canvas.children.length]).toEqual([600, 315, 3]);
  });

  it("draws a run sized in em in px of its text's size, with its text shadow and pre-wrap; in fitted text, at the size it's fitted to", () => {
    const { root } = prepare(
      <Canvas width={600} height={200}>
        <Text style={{ fontSize: 20 }}>
          Base <Span style={{ fontSize: "1.5em", textShadow: "1px 1px 2px #000000", whiteSpace: "pre-wrap" }}>larger</Span>
        </Text>
      </Canvas>
    );
    /** The styled run's style, as drawn (the Text drawn at `fitted`, where it's given). */
    const run = (fitted?: number) => {
      const canvas = writeCanvas(root!, { families: new Set(["liberation sans"]), fallback: "Liberation Sans", fonts: [], image: (src) => src, ...(fitted ? { sizes: new Map([["root.children[0]", fitted]]) } : {}) });
      const spans: Array<Record<string, unknown>> = [];
      JSON.stringify(canvas, (_key, value) => (value?.kind === "span" && spans.push(value.style), value));
      return spans[0];
    };
    expect(run()).toMatchObject({ fontSize: "30px", textShadow: "1px 1px 2px #000000", whiteSpace: "pre-wrap" });
    expect(run(10)).toMatchObject({ fontSize: "15px" });
  });

  it("draws a TableCell's blocks in a column with its gap, each in the cell's text styles where it sets none", () => {
    const { root } = prepare(
      <Canvas width={600} height={200}>
        <Table>
          <TableRow>
            <TableCell style={{ gap: 8, fontSize: 14 }}>
              <Text>First</Text>
              <Text style={{ textAlign: "right" }}>Second</Text>
            </TableCell>
          </TableRow>
        </Table>
      </Canvas>
    );
    const canvas = writeCanvas(root!, { families: new Set(["liberation sans"]), fallback: "Liberation Sans", fonts: [], image: (src) => src });
    const cells: Array<{ style: Record<string, unknown>; children: Array<{ kind: string; style: Record<string, unknown> }> }> = [];
    JSON.stringify(canvas, (_key, value) => (value?.kind === "box" && value.key === "root.children[0].children[0].children[0]" && cells.push(value), value));
    expect(cells[0].style).toMatchObject({ display: "flex", flexDirection: "column", gap: "8px" });
    expect(cells[0].children.map((child) => [child.kind, child.style.fontSize, child.style.textAlign])).toEqual([
      ["text", "14px", "left"],
      ["text", "14px", "right"],
    ]);
  });

  describe("every block a Canvas takes", () => {
    /** A sample of each, with the words it draws. */
    const SAMPLES: Record<string, [ReactElement, string]> = {
      Section: [<Section key="s"><Text>In a section</Text></Section>, "In a section"],
      Row: [<Row key="r"><Column><Text>In a row</Text></Column></Row>, "In a row"],
      Column: [<Column key="c"><Text>In a column</Text></Column>, "In a column"],
      Grid: [<Grid key="g" columns={2}><Text>Left</Text><Text>Right</Text></Grid>, "LeftRight"],
      Layer: [<Layer key="l"><Text>Under</Text><Text>Over</Text></Layer>, "UnderOver"],
      Text: [<Text key="p">A paragraph</Text>, "A paragraph"],
      Heading: [<Heading key="h">A heading</Heading>, "A heading"],
      Link: [<Link key="a" href="https://acme.test">A link</Link>, "A link"],
      Button: [<Button key="b" href="https://acme.test">A button</Button>, "A button"],
      Image: [<Image key="i" src={{ src: `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`, width: 1, height: 1 }} alt="" />, ""],
      Divider: [<Divider key="d" />, ""],
      List: [
        <List key="ul" type="number">
          <ListItem>First</ListItem>
          <ListItem>
            Second
            <List>
              <ListItem>Inside</ListItem>
            </List>
            After
          </ListItem>
        </List>,
        "1.First2.Second•InsideAfter",
      ],
      Table: [
        <Table key="tb">
          <TableRow header style={{ backgroundColor: "#ff0000" }}>
            <TableCell>Plan</TableCell>
            <TableCell>Price</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Pro</TableCell>
            <TableCell>$20</TableCell>
          </TableRow>
        </Table>,
        "PlanPricePro$20",
      ],
      Video: [<Video key="v" src="https://vimeo.com/76979871" title="Our launch" />, "Our launch"],
      Svg: [<Svg key="svg" width={10} height={10}><Rect width={10} height={10} /></Svg>, ""],
      Social: [<Social key="so" icons={[{ name: "x", href: "https://x.com/acme" }]} />, ""],
      Menu: [<Menu key="m" items={[{ text: "Home", href: "/" }, { text: "Blog", href: "/blog" }]} separator="|" />, "Home|Blog"],
      // Markup it can't draw: its plain text, its own or its markup's words.
      Html: [<Html key="html" html="<p>Sale <b>today</b></p><style>p{color:red}</style>" />, "Sale today"],
    };
    const words = (item: unknown): string => {
      if (typeof item === "string") return item;
      if (Array.isArray(item)) return item.map(words).join("");
      if (!item || typeof item !== "object") return "";
      const { runs, children } = item as Record<string, unknown>;
      return words(runs ?? children ?? []);
    };
    const canvas = (children: ReactNode) => <Canvas width={600} height={600} style={{ fontFamily: "Liberation Sans" }}>{children}</Canvas>;

    it("has a sample of each (a new block needs its case in the writer, and one here)", () => {
      const takes = new Set(COMPONENTS.Canvas.children.categories);
      // A root isn't a block in it (a Canvas is one only in an Email, as a picture).
      const blocks = Object.values(COMPONENTS).filter((definition) => !definition.categories.includes("root") && definition.categories.some((category) => takes.has(category)));
      expect(Object.keys(SAMPLES).sort()).toEqual(blocks.map((definition) => definition.type).sort());
    });

    it.each(Object.entries(SAMPLES))("draws a %s with its words", (_, [sample, drawn]) => {
      const { root, diagnostics } = prepare(canvas(sample));
      expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(words(writeCanvas(root!, { families: new Set(["liberation sans"]), fallback: "Liberation Sans", fonts: [], image: (src) => src }))).toBe(drawn);
    });

    it("writes the text blocks as Satori draws them", async () => {
      const text = ["Link", "List", "Table", "Video", "Menu"].map((type) => SAMPLES[type][0]);
      const svg = new TextDecoder().decode((await renderImage(canvas(text), { fonts, format: "svg" })).image);
      // The Table's header row's background.
      expect(svg).toContain('fill="#ff0000"');
    });

    it("draws a List's marker in its style, and an rtl List's on the right", () => {
      const write = (sample: ReactNode) => writeCanvas(prepare(canvas(sample)).root!, { families: new Set(["liberation sans"]), fallback: "Liberation Sans", fonts: [], image: (src) => src });
      const greek = (
        <List type="number" marker="lower-greek" dir="rtl">
          <ListItem>a</ListItem>
          <ListItem>b</ListItem>
        </List>
      );
      expect(words(write(greek))).toBe("α.aβ.b");
      expect(JSON.stringify(write(greek))).toContain('"flexDirection":"row-reverse"');
      const circle = (
        <List marker="circle">
          <ListItem>a</ListItem>
        </List>
      );
      expect(words(write(circle))).toBe("◦a");
      expect(JSON.stringify(write(circle))).not.toContain("row-reverse");
    });
  });

  it("aligns a line of text that doesn't wrap as one that does: centered, right or at the left, set on it or inherited", async () => {
    /** Where a Canvas's text is drawn across it: the leftmost and rightmost points of its letters' paths. */
    const across = async (template: ReactElement) => {
      const svg = new TextDecoder().decode((await renderImage(template, { fonts, format: "svg" })).image);
      const xs = [...svg.matchAll(/<path[^>]* d="([^"]+)"/g)].flatMap((path) => [...path[1].matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((point) => Number(point[1])));
      return [Math.min(...xs), Math.max(...xs)];
    };
    const canvas = (align: "left" | "center" | "right" | undefined, children: ReactNode) => (
      <Canvas width={1080} height={400} style={{ textAlign: align, fontFamily: "Liberation Sans" }}>
        {children}
      </Canvas>
    );
    const centered = ([left, right]: number[]) => expect(Math.abs((left + right) / 2 - 540)).toBeLessThan(3);

    // The Canvas's alignment, a Column's, the block's own.
    centered(await across(canvas("center", <Text>EPISODE 42</Text>)));
    centered(await across(canvas(undefined, <Column style={{ textAlign: "center" }}><Heading>EPISODE 42</Heading></Column>)));
    centered(await across(canvas(undefined, <Text style={{ textAlign: "center" }}>EPISODE <Span style={{ color: "#ff0000" }}>42</Span></Text>)));
    const [, right] = await across(canvas("right", <Text>EPISODE 42</Text>));
    expect(right).toBeGreaterThan(1075);
    const [left] = await across(canvas("left", <Text>EPISODE 42</Text>));
    expect(left).toBeLessThan(5);
    // Lines that wrap, centered as they were.
    centered(await across(canvas("center", <Text style={{ fontSize: 48 }}>{"Five days of new things, one a day, all week long. ".repeat(3)}</Text>)));
  });

  it("writes a Canvas only", async () => {
    await expect(
      renderImage(
        <Email>
          <Column>
            <Text>Hi</Text>
          </Column>
        </Email>,
        { fonts }
      )
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: "image/root" })] });
  });
});

describe("templateAssets", () => {
  const liberation = (name: string) => readFileSync(join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts", name));
  const PNG_URI = `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`;
  const ITALIC_URI = `data:font/ttf;base64,${liberation("LiberationSans-Italic.ttf").toString("base64")}`;
  // Each source the template names, as a tool would load it: a font's file, or an image's (a data: URI, decoded).
  const files: Record<string, Uint8Array> = {
    "https://fonts.acme.test/brand.ttf": FONT,
    "fonts/brand-bold.ttf": liberation("LiberationSans-Bold.ttf"),
    "https://cdn.acme.test/photo.png": PNG,
    "/hero.png": PNG,
  };
  const load = (src: string) => (src.startsWith("data:") ? Uint8Array.from(Buffer.from(src.slice(src.indexOf(",") + 1), "base64")) : files[src]);
  const template = (
    <Canvas
      width={400}
      height={300}
      fonts={[
        { family: "Brand", src: "https://fonts.acme.test/brand.ttf", weight: 400 },
        { family: "Brand", src: "fonts/brand-bold.ttf", weight: 700 },
        { family: "Variable", src: ITALIC_URI, weight: [100, 900] },
      ]}
      style={{ fontFamily: "Brand", gap: 8 }}
    >
      <Text>Regular</Text>
      <Text style={{ fontWeight: 700 }}>Bold</Text>
      <Text style={{ fontFamily: "Variable", fontWeight: 100 }}>Variable</Text>
      <Row>
        <Column>
          <Image src={{ src: "https://cdn.acme.test/photo.png", width: 20, height: 20 }} alt="Photo" />
        </Column>
        <Column>
          <Image src={{ src: "/hero.png", width: 20, height: 20 }} alt="Hero" />
          <Image src={{ src: "https://cdn.acme.test/photo.png", width: 20, height: 20 }} alt="Photo again" />
          <Image src={{ src: PNG_URI, width: 20, height: 20 }} alt="Inline" />
        </Column>
      </Row>
      <Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Our launch" />
    </Canvas>
  );

  it("lists the sources renderImage() looks for: the Canvas's fonts and each Image once (a Video is drawn as its title, with no thumbnail)", () => {
    expect(templateAssets(template)).toEqual({
      fonts: [
        { family: "Brand", src: "https://fonts.acme.test/brand.ttf", weight: 400 },
        { family: "Brand", src: "fonts/brand-bold.ttf", weight: 700 },
        { family: "Variable", src: ITALIC_URI, weight: [100, 900] },
      ],
      images: ["https://cdn.acme.test/photo.png", "/hero.png", PNG_URI],
    });
    expect(
      templateAssets(
        <Canvas width={200} height={100}>
          <Text>Hi</Text>
        </Canvas>
      )
    ).toEqual({ fonts: [], images: [] });
  });

  it("is all renderImage() needs: given exactly what it lists, it says nothing of a font or an image", async () => {
    const { fonts: faces, images } = templateAssets(template);
    const { image, diagnostics } = await renderImage(template, {
      // A range's lower bound, as a font given for it.
      fonts: faces.map((face) => ({ family: face.family, src: load(face.src), weight: Array.isArray(face.weight) ? face.weight[0] : face.weight, style: face.style })),
      images: Object.fromEntries(images.filter((src) => !src.startsWith("data:")).map((src) => [src, load(src)])),
    });
    expect(diagnostics.filter((d) => ["image/font", "image/image", "image/font-weight"].includes(d.code))).toEqual([]);
    expect(size(image)).toEqual([400, 300]);
  });

  // An Email's pictures: each Canvas in it, with its own fonts, and an Svg on its own; text and an image outside them.
  const brand = { family: "Brand", src: "https://fonts.acme.test/brand.ttf", weight: 400 };
  const own = { family: "Brand", src: "fonts/brand-bold.ttf", weight: 700 };
  const email = (
    <Email fonts={[brand]} style={{ fontFamily: "Brand" }}>
      <Text>Beside the pictures</Text>
      <Image src={{ src: "/hero.png", width: 20, height: 20 }} alt="Outside" />
      <Canvas width={200} height={60} alt="Bold" fonts={[own]}>
        <Text style={{ fontWeight: 700 }}>Bold</Text>
        <Image src={{ src: "https://cdn.acme.test/photo.png", width: 20, height: 20 }} alt="Photo" />
      </Canvas>
      <Canvas width={200} height={60} alt="Regular" style={{ backgroundColor: "#ffffff" }}>
        <Text>Regular</Text>
      </Canvas>
      <Svg width={20} height={20} title="Box">
        <Rect width={20} height={20} style={{ fill: "#16a34a" }} />
      </Svg>
    </Email>
  );

  it("lists an Email's pictures' sources, for emailImages(): their own fonts, then the Email's, and the images in them, each once", () => {
    expect(templateAssets(email)).toEqual({ fonts: [own, brand], images: ["https://cdn.acme.test/photo.png"] });
    expect(templateAssets(<Email><Text>No pictures</Text></Email>)).toEqual({ fonts: [], images: [] });
  });

  it("is all emailImages() needs for an Email: given exactly what it lists, it says nothing of a font or an image", async () => {
    const { fonts: faces, images } = templateAssets(email);
    const draw = emailImages({ fonts: faces.map((face) => ({ family: face.family, src: load(face.src), weight: face.weight as number })), images: Object.fromEntries(images.map((src) => [src, load(src)])) });
    const { files, diagnostics } = await render(email, { assets: { baseUrl: "https://cdn.example.com/email/", draw } });
    expect(files!.length).toBe(3);
    expect(diagnostics.filter((d) => d.code.startsWith("image/"))).toEqual([]);
  });

  it("excludes stylesheet fonts from templateAssets() and names the stylesheet when renderImage() lacks its file", async () => {
    const stylesheet = "https://fonts.acme.test/sample.css";
    const canvas = (
      <Canvas width={200} height={60} fonts={[{ family: "Sample", stylesheet }]} style={{ fontFamily: "Sample, sans-serif" }}>
        <Text>Hello</Text>
      </Canvas>
    );
    expect(templateAssets(canvas)).toEqual({ fonts: [], images: [] });
    const mail = (
      <Email fonts={[{ family: "Sample", stylesheet }]} style={{ fontFamily: "Sample, sans-serif" }}>
        <Canvas width={200} height={60} alt="Card">
          <Text>Hello</Text>
        </Canvas>
      </Email>
    );
    expect(templateAssets(mail)).toEqual({ fonts: [], images: [] });
    const supplied = await renderImage(canvas, { fonts: [{ family: "Sample", src: load("https://fonts.acme.test/brand.ttf") }] });
    expect(supplied.diagnostics.filter((d) => d.code === "image/font")).toEqual([]);
    const missing = await renderImage(canvas, { fonts: [{ family: "Other", src: load("https://fonts.acme.test/brand.ttf") }] });
    expect(missing.diagnostics).toContainEqual(
      expect.objectContaining({
        code: "image/font",
        severity: "warning",
        message: expect.stringContaining(stylesheet),
      })
    );
  });

  it("rejects a template as renderImage() does", () => {
    const page = (
      <Page>
        <Column>
          <Text>Hi</Text>
        </Column>
      </Page>
    );
    expect(() => templateAssets(page)).toThrow(expect.objectContaining({ diagnostics: [expect.objectContaining({ code: "image/root" })] }));
  });
});

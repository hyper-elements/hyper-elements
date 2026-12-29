/**
 * What a PDF, its plan and its page view must draw the same: characters the engine doesn't draw, pictures with no size or
 * a damaged file, fonts and hyphenation as a project sets them, rounded corners, and clicks between columns.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { Font } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { ReactElement } from "react";
import { Column, Document, Image, Layer, Row, Section, Text } from "@hyper-elements/react";
import { caretAt, createPaginator, layoutDocument, paginate, renderPdf, type PdfOptions } from "../../src/pdf";
import { images } from "./operators";
import { png } from "./png";

const liberation = new Uint8Array(readFileSync(join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-Regular.ttf")));
const sentences = (count: number, what: string) => Array.from({ length: count }, (_, i) => `Sentence ${i + 1} of ${what}.`).join(" ");
const open = (pdf: Uint8Array) => getDocument({ data: pdf.slice(), useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;

/** A PDF's words with no space between them, and how many pages it has. */
async function read(pdf: Uint8Array) {
  const document = await open(pdf);
  let text = "";
  for (let n = 1; n <= document.numPages; n++) for (const item of (await (await document.getPage(n)).getTextContent()).items) if ("str" in item) text += item.str;
  return { pages: document.numPages, text: text.replace(/[\s\u2060]+/g, "") };
}

describe("a paragraph longer than a page", () => {
  it.each([
    ["a tab", "\t"],
    ["a line separator", "\u2028"],
    ["a paragraph separator", "\u2029"],
    ["a word joiner", "\u2060"],
  ])("keeps all its words with %s in it, one or several, in a standard font and in a file", async (_, character) => {
    const text = sentences(260, "one long paragraph");
    const several = text.replace(/ (?=Sentence \d*5 )/g, character === "\u2060" ? ` ${character}` : character);
    for (const [fontFamily, options] of [[undefined, {}], ["Liberation", { fonts: [{ family: "Liberation", src: liberation }] }]] as Array<[string | undefined, PdfOptions]>) {
      for (const written of [`${text}${character}The end.`, several]) {
        const design = (
          <Document style={{ fontFamily }}>
            <Text>{written}</Text>
          </Document>
        );
        const { pdf, plan, diagnostics } = await renderPdf(design, options);
        expect(diagnostics).toEqual([]);
        const { pages, text: drawn } = await read(pdf);
        expect(pages).toBeGreaterThan(1);
        expect(drawn).toBe(written.replace(/[\s\u2060]+/g, ""));
        expect((await paginate(design, options)).plan).toEqual(plan);
      }
    }
  });
});

describe("a paragraph of cells copied from a spreadsheet", () => {
  it.each([["tabs", "\t"], ["line separators", "\u2028"]])("keeps its lines inside its margins on each page, with %s between them", async (_, character) => {
    // Lines the engine makes a little wider than their room, for their spaces to be narrowed.
    const text = `${Array.from({ length: 10 }, (_, i) => String(i + 1).padStart(2, "0")).join(character)} `.repeat(110);
    const { pdf, plan } = await renderPdf(<Document size="A5" margin={[30, 53]}><Text>{text}</Text></Document>);
    expect(plan.pages.length).toBeGreaterThan(1);
    expect(plan.pages[0].parts[0].lines!.some(({ wordSpacing }) => wordSpacing < 0)).toBe(true);
    const document = await open(pdf);
    for (let n = 1; n <= document.numPages; n++) {
      const page = await document.getPage(n);
      const right = page.view[2] - 53 * 0.75;
      for (const item of (await page.getTextContent()).items) if ("str" in item && item.str.trim()) expect(item.transform[4] + item.width).toBeLessThan(right + 1);
    }
  });
});

describe("a picture with no size given", () => {
  const damaged = (() => {
    const file = Buffer.from(png(60, 40, true, true).split(",")[1], "base64");
    for (let i = 400; i < 420; i++) file[i] ^= 0xff;
    return `data:image/png;base64,${file.toString("base64")}`;
  })();

  it("whose see-through PNG is damaged is its alt text, with a warning, not the process's end: as a data URI or a file given", async () => {
    const url = "https://example.test/logo.png";
    const given = { images: { [url]: Buffer.from(damaged.split(",")[1], "base64") } };
    for (const [src, options] of [[damaged, {}], [url, given]] as Array<[string, PdfOptions]>) {
      for (const style of [{}, { width: 100 }]) {
        const design = (
          <Document>
            <Image src={src} alt="Acme logo" style={style} />
            <Text>After</Text>
          </Document>
        );
        const { pdf, diagnostics, plan } = await renderPdf(design, options);
        expect(diagnostics).toEqual([expect.objectContaining({ code: "pdf/image", severity: "warning", path: "root.children[0].props.src" })]);
        expect((await read(pdf)).text).toBe("AcmelogoAfter");
        const planned = await paginate(design, options);
        expect(planned.plan).toEqual(plan);
        expect(planned.diagnostics.map((d) => d.code)).toEqual(["pdf/image"]);
      }
    }
    // A whole one is drawn.
    const { pdf, diagnostics } = await renderPdf(
      <Document>
        <Image src={png(60, 40, true, true)} alt="" />
      </Document>
    );
    expect(diagnostics).toEqual([]);
    expect(await images(await (await open(pdf)).getPage(1))).toHaveLength(1);
  });

  it("keeps its shape where it's taller than its page, and is cut off there, with a warning", async () => {
    const src = png(1170, 2532);
    for (const style of [{}, { border: "2px solid #000000" }, { maxWidth: 650 }]) {
      const design = (
        <Document>
          <Image id="photo" src={src} alt="A screenshot" style={style} />
        </Document>
      );
      const { pdf, diagnostics } = await renderPdf(design);
      expect(diagnostics.map((d) => d.code)).toEqual(["document/overflow"]);
      const [drawn] = await images(await (await open(pdf)).getPage(1));
      expect(drawn.height / drawn.width, JSON.stringify(style)).toBeCloseTo(2532 / 1170, 2);
      const node = (await layoutDocument(design)).nodes.find(({ id }) => id === "photo")!;
      const seen = (await createPaginator()).paginate(design, { layout: true }).layout!.nodes.find(({ id }) => id === "photo")!;
      expect(seen.width).toBeCloseTo(node.width, 1);
      expect(seen.height).toBeCloseTo(node.height, 1);
    }
  });
});

describe("a project's fonts and hyphenation", () => {
  it("take a weight written as text, as CSS has it", async () => {
    for (const weight of ["700", "bold"] as unknown as number[]) {
      const options = { fonts: [{ family: "Liberation", src: liberation, weight }] };
      const design = (
        <Document style={{ fontFamily: "Liberation" }}>
          <Text style={{ fontWeight: 700 }}>In bold</Text>
        </Document>
      );
      const { pdf, plan } = await renderPdf(design, options);
      expect((await read(pdf)).text).toBe("Inbold");
      expect((await createPaginator(options)).paginate(design).plan).toEqual(plan);
    }
  });

  it("break lines as react-pdf's hyphenation callback does, set before a paginator is made or after", async () => {
    const design = (
      <Document size="A5">
        <Text>{Array.from({ length: 260 }, (_, i) => `internationalization${i} responsibilities `).join("")}</Text>
      </Document>
    );
    const before = await createPaginator();
    const hyphenated = before.paginate(design).plan;
    const own = Font.getHyphenationCallback();
    try {
      Font.registerHyphenationCallback((word) => [word]);
      const { plan } = await renderPdf(design);
      expect(plan).not.toEqual(hyphenated);
      expect(plan.pages.flatMap(({ parts }) => parts[0].lines!).some((line) => line.hyphenated)).toBe(false);
      expect(before.paginate(design).plan).toEqual(plan);
      expect((await createPaginator()).paginate(design).plan).toEqual(plan);
      expect((await paginate(design)).plan).toEqual(plan);
    } finally {
      Font.registerHyphenationCallback(own as never);
    }
    expect(before.paginate(design).plan).toEqual(hyphenated);
  });
});

describe("a page view", () => {
  const svgOf = async (design: ReactElement) => (await createPaginator()).paginate(design, { svg: true }).svg!;

  it("rounds a picture, a Layer and what a Column cuts off with their corners, each by an id of its own page's", async () => {
    const photo = png(100, 100);
    const pages = await svgOf(
      <Document>
        {[0, 1].map((i) => (
          <Document.Page key={i}>
            <Image src={photo} alt="" style={{ width: 100, height: 100, borderRadius: 50 }} />
            <Layer style={{ height: 80, borderRadius: 12 }}>
              <Image src={photo} alt="" />
              <Text>Over it</Text>
            </Layer>
            <Row>
              <Column style={{ borderRadius: 16, overflow: "hidden" }}>
                <Image src={photo} alt="" style={{ width: 300 }} />
              </Column>
            </Row>
          </Document.Page>
        ))}
      </Document>
    );
    const ids = pages.map((page) => [...page!.matchAll(/<clipPath id="([^"]+)"/g)].map(([, id]) => id));
    for (const [i, page] of pages.entries()) {
      expect(ids[i]).toHaveLength(3);
      for (const id of ids[i]) expect(page).toContain(`clip-path="url(#${id})"`);
    }
    expect(new Set(ids.flat()).size).toBe(6);
    // One with square corners is cut to none.
    const [square] = await svgOf(
      <Document>
        <Image src={photo} alt="" style={{ width: 100 }} />
      </Document>
    );
    expect(square).not.toContain("clipPath");
  });

  it("puts a click under or between a column's paragraphs, or on its picture, in that column", async () => {
    const design = (
      <Document>
        <Section>
          <Row style={{ gap: 24 }}>
            <Column id="short">
              <Text>First on the left</Text>
              <Image id="photo" src={png(100, 60)} alt="" style={{ width: 100 }} />
              <Text>Last on the left</Text>
            </Column>
            <Column id="tall">
              {Array.from({ length: 12 }, (_, i) => (
                <Text key={i}>Right {i + 1}</Text>
              ))}
            </Column>
          </Row>
        </Section>
        <Text>Below them</Text>
      </Document>
    );
    const layout = (await createPaginator()).paginate(design, { layout: true }).layout!;
    const at = (id: string) => layout.nodes.find((node) => node.id === id)!;
    const [short, tall, photo] = [at("short"), at("tall"), at("photo")];
    const lefts = layout.nodes.filter((node) => node.type === "Text" && node.path.startsWith(`${short.path}.`));
    const last = lefts[lefts.length - 1];
    for (let y = last.y + last.height + 1; y < tall.y + tall.height; y += 7) {
      expect(caretAt(layout, { page: 1, x: short.x + 20, y })!.path, `${y}`).toBe(last.path);
      expect(caretAt(layout, { page: 1, x: tall.x + 20, y })!.path.startsWith(tall.path)).toBe(true);
    }
    for (let y = photo.y + 1; y < photo.y + photo.height; y += 7) expect(lefts.map(({ path }) => path)).toContain(caretAt(layout, { page: 1, x: photo.x + 20, y })!.path);
  });
});

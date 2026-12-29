/**
 * A Document's content that doesn't fit its page goes on to the next: each PDF read back with pdf.js (the words on
 * each page) and laid out with layoutDocument() (where each block landed).
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { Button, Column, Document, Heading, Image, Layer, LineBreak, Link, List, ListItem, MergeTag, PageBreak, PageFooter, PageHeader, PageNumber, prepare, prop, render, Row, Section, Span, Table, TableCell, TableRow, Text, validate, Video } from "@hyper-elements/react";
import { Fragment, type ReactElement } from "react";
import type { PlannedPart } from "@hyper-elements/core";
import { reactPdf, writeDocument } from "@hyper-elements/core/pdf";
import { createPaginator, designPages, layoutDocument, paginate, renderPdf } from "../../src/pdf";
import { fromDesign, toDesign } from "../../src/builder";
import { template } from "../../src/template";
import { arabic, arabicFonts, arabicGiven, arabicSentences } from "./arabic";
import { firstInk, glyphs } from "./operators";
import { png } from "./png";

/** Each page's words, joined by spaces. */
async function words(pdf: Uint8Array): Promise<string[]> {
  const document = await getDocument({ data: pdf.slice(), useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= document.numPages; n++) {
    const items = (await (await document.getPage(n)).getTextContent()).items.filter((item): item is { str: string } & typeof item => "str" in item);
    pages.push(items.map((item) => item.str).join(" ").replace(/\s+/g, " ").trim());
  }
  return pages;
}

/** Liberation Sans, a font file with Latin, Greek and Hebrew letters. */
const liberation = new Uint8Array(readFileSync(join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-Regular.ttf")));

const sentences = (count: number, what: string) => Array.from({ length: count }, (_, i) => `Sentence ${i + 1} of ${what}.`).join(" ");

describe("a Document's content that doesn't fit its page", () => {
  it("goes on to the next pages: a paragraph split between its lines, going on where it stopped, two lines at least on each side", async () => {
    // 200 sentences: 75 lines of 18 points, for rooms of 769.89 (42 lines). Its parts are drawn line by line, as they were
    // laid out: the 42 on page 1 stay 42 (drawn as paragraphs, they'd break into 43).
    const text = sentences(200, "one long paragraph");
    const design = (
      <Document>
        <Text>{text}</Text>
      </Document>
    );
    const { pdf, diagnostics } = await renderPdf(design);
    expect(diagnostics).toEqual([]);
    const pages = await words(pdf);
    expect(pages).toHaveLength(2);
    expect(pages.join(" ")).toBe(text);
    const { nodes } = await layoutDocument(design);
    expect(nodes.map(({ page, part, lines, cut }) => ({ page, part, cut, lines: lines! >= 2 }))).toEqual([
      { page: 1, part: 0, cut: undefined, lines: true },
      { page: 2, part: 1, cut: undefined, lines: true },
    ]);
    // Each part's characters of the paragraph's text: the first from its start, the second from where it stopped.
    expect(nodes[0].chars!.start).toBe(0);
    expect(nodes[1].chars).toEqual({ start: nodes[0].chars!.end, end: text.length });
  });

  it("fills a page that a run of words broken by hyphens ends: it gives up three lines at most to end in a whole word", async () => {
    // A few lines of words, then one word as long as a page and a half (a token, a key): each of its lines ends in a hyphen.
    const design = (
      <Document>
        <Text>
          {sentences(8, "the paragraph before it")} {"abcdefghij".repeat(420)}
        </Text>
      </Document>
    );
    const { plan } = await renderPdf(design);
    expect(plan.pages).toHaveLength(2);
    // A4's room of 769.89 points: 42 lines of 18.
    expect(plan.pages[0].parts[0].lines!.filter((line) => line.hyphenated).length).toBeGreaterThan(30);
    expect(plan.pages[0].parts[0].lines).toHaveLength(42);
  });

  it("writes no width that can't shrink: react-pdf drew a flexShrink of 0 as 1 up to 4.9.0, and draws it as 0 since", async () => {
    const { root } = prepare(
      <Document>
        <Row style={{ gap: 16 }}>
          <Column style={{ width: "33%" }}>
            <Text>One</Text>
          </Column>
          <Column>
            <Image src={{ src: "https://example.test/photo.png", width: 40, height: 40 }} alt="" style={{ width: 40 }} />
          </Column>
        </Row>
        <Table>
          <TableRow>
            <TableCell>Two</TableCell>
            <TableCell>Three</TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    const written = JSON.stringify(writeDocument(root!, { families: new Set(), fonts: [], image: () => undefined, date: new Date(0) }));
    expect(written).toContain('"flexShrink":1');
    expect(written).not.toContain('"flexShrink":0');
  });

  /** Page 1's lines, by their baselines: their words, and where they start and end. */
  const lines = async (pdf: Uint8Array) => {
    const document = await getDocument({ data: pdf.slice(), useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
    const items = (await (await document.getPage(1)).getTextContent()).items.filter((item): item is { str: string; width: number; transform: number[] } & typeof item => "str" in item && item.str.trim() !== "");
    const rows = new Map<number, typeof items>();
    for (const item of items) rows.set(Math.round(item.transform[5] * 10) / 10, [...(rows.get(Math.round(item.transform[5] * 10) / 10) ?? []), item]);
    return [...rows.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([y, row]) => ({ y, words: row.map((item) => item.str).join("").replace(/\s+/g, ""), start: Math.min(...row.map((item) => item.transform[4])), end: Math.max(...row.map((item) => item.transform[4] + item.width)) }));
  };

  it("draws a split paragraph's lines where the paragraph set them, in every alignment: the same words, within 2 points", async () => {
    for (const textAlign of ["left", "center", "right", "justify"] as const) {
      // Bold runs among plain ones, and lines its engine squeezes, stretches (justified) or breaks a word in.
      const design = (
        <Document>
          <Text style={{ textAlign }}>
            {Array.from({ length: 200 }, (_, i) => (i % 7 === 3 ? <Span key={i} style={{ fontWeight: 700 }}>{`Sentence ${i + 1} in bold. `}</Span> : `Sentence ${i + 1} of one long paragraph. `))}
          </Text>
        </Document>
      );
      const { root } = prepare(design);
      // The paragraph drawn whole (cut at the page's end, as before it was flowed), and the PDF.
      const whole = await lines((await reactPdf(writeDocument(root!, { families: new Set(), fonts: [], image: () => undefined, date: new Date(0) }))).pdf);
      const { pdf, diagnostics } = await renderPdf(design);
      const painted = await lines(pdf);
      expect(diagnostics).toEqual([]);
      expect(painted.length).toBe(42);
      painted.forEach((line, i) => {
        expect(line.words, `${textAlign}, line ${i + 1}`).toBe(whole[i].words);
        expect(line.y).toBeCloseTo(whole[i].y, 1);
        expect(Math.abs(line.start - whole[i].start), `${textAlign}, line ${i + 1}'s start`).toBeLessThan(2);
        expect(Math.abs(line.end - whole[i].end), `${textAlign}, line ${i + 1}'s end`).toBeLessThan(2);
      });
    }
  });

  it("keeps a blank line in a split paragraph as tall as in a whole one: a letter's line between its greeting and its body", async () => {
    // A letter on A4 fits its page; on A5 it goes on to a second. Between two line breaks, nothing (or spaces only).
    const letter = (size: "A4" | "A5", blank: string) => (
      <Document size={size}>
        <Text>
          Dear Ms Rivera,
          <LineBreak />
          {blank}
          <LineBreak />
          Thank you for your order. {sentences(size === "A5" ? 90 : 30, "the letter")}
        </Text>
      </Document>
    );
    for (const blank of ["", "   "]) {
      const gap = async (size: "A4" | "A5") => {
        const { pdf, plan } = await renderPdf(letter(size, blank));
        expect(plan.pages, size).toHaveLength(size === "A4" ? 1 : 2);
        const page = await lines(pdf);
        return page.find((line) => line.words.startsWith("Dear"))!.y - page.find((line) => line.words.startsWith("Thank"))!.y;
      };
      // Two lines of 18 points: drawn with no text, the blank line was 0 tall, and the body 18 points higher.
      expect(await gap("A4"), JSON.stringify(blank)).toBeCloseTo(36, 1);
      expect(await gap("A5"), JSON.stringify(blank)).toBeCloseTo(36, 1);
    }
  });

  it("splits a paragraph written right to left between its lines, each drawn as the paragraph set it: the same words, within 2 points", async () => {
    // A line of it is reported as drawn, its words reordered: it's matched to the paragraph's characters all the same.
    for (const textAlign of ["right", "justify", "left"] as const) {
      const design = (
        <Document dir="rtl" style={{ fontFamily: "Noto Arabic" }}>
          <Text style={{ textAlign }}>
            {Array.from({ length: 90 }, (_, i) => (i % 5 === 2 ? <Span key={i} style={{ color: "#b91c1c" }}>{`ملف PDF رقم ${i + 1}، مع كلمة Elements هنا. `}</Span> : `${arabicSentences(1, i + 1)} `))}
          </Text>
        </Document>
      );
      const { root } = prepare(design);
      const whole = await lines((await reactPdf(writeDocument(root!, { families: new Set(["noto arabic"]), fonts: arabicFonts, image: () => undefined, date: new Date(0) }))).pdf);
      const { pdf, diagnostics, plan } = await renderPdf(design, { fonts: arabicGiven });
      const painted = await lines(pdf);
      expect(diagnostics).toEqual([]);
      expect(plan.pages).toHaveLength(2);
      expect(painted.length).toBeGreaterThan(30);
      painted.forEach((line, i) => {
        expect(line.words, `${textAlign}, line ${i + 1}`).toBe(whole[i].words);
        expect(line.y).toBeCloseTo(whole[i].y, 1);
        expect(Math.abs(line.start - whole[i].start), `${textAlign}, line ${i + 1}'s start`).toBeLessThan(2);
        expect(Math.abs(line.end - whole[i].end), `${textAlign}, line ${i + 1}'s end`).toBeLessThan(2);
      });
      // Planned the same without drawing.
      expect((await paginate(design, { fonts: arabicGiven })).plan).toEqual(plan);
    }
  });

  it("splits a paragraph with a word broken right before a hyphen of its own: a bold one, a link or a merge tag's, then \"-facing\"", async () => {
    // Every sentence of a different length, so some break there: the hyphen the engine adds, and the text's own after it.
    const design = (
      <Document>
        <Row>
          <Column style={{ width: "50%" }}>
            <Text style={{ textAlign: "justify" }}>
              {Array.from({ length: 160 }, (_, i) => [
                `${"abcdefghijklm".slice(0, 1 + (i % 13))} our `,
                <Span key={i} style={{ fontWeight: 700 }}>
                  customer
                </Span>,
                `-facing page ${i + 1}. `,
              ])}
            </Text>
          </Column>
          <Column style={{ width: "50%" }} />
        </Row>
      </Document>
    );
    const { pdf, diagnostics, plan } = await renderPdf(design);
    const broken = plan.pages.flatMap((page) => page.parts.flatMap(function lines(part): string[] {
      return [...(part.lines ?? []).filter((line) => line.hyphenated).map((line) => String(line.end)), ...(part.children ?? []).flatMap(lines)];
    }));
    expect(broken.length).toBeGreaterThan(0);
    expect(diagnostics).toEqual([]);
    const pages = await words(pdf);
    expect(pages.length).toBeGreaterThan(1);
    for (let i = 1; i <= 160; i++) expect(pages.join(" ")).toMatch(new RegExp(`page ${i}\\.`));
  });

  it("splits a paragraph with letters its engine takes apart (Bengali and Tamil vowel signs, Hindi letters typed as one character), a caret at each", async () => {
    for (const word of ["ক\u09cb", "க\u0bca", "\u0958"]) {
      const text = Array.from({ length: 1200 }, (_, i) => `${word}${word} ${i + 1}`).join(" ");
      const design = (
        <Document style={{ fontFamily: "Liberation" }}>
          <Text style={{ fontSize: 20 }}>{text}</Text>
        </Document>
      );
      const fonts = [{ family: "Liberation", src: liberation }];
      const { diagnostics, plan } = await renderPdf(design, { fonts });
      expect(diagnostics).toEqual([]);
      expect(plan.pages.length).toBeGreaterThan(1);
      const last = plan.pages[plan.pages.length - 1].parts[0].lines!;
      expect(last[last.length - 1].end).toBe(text.length);
      // Each line's carets, one a character of its text and one after, from left to right.
      const { nodes } = (await createPaginator({ fonts })).paginate(design, { layout: true }).layout!;
      for (const line of nodes.flatMap((node) => node.lineBoxes ?? [])) {
        const carets = line.runs.flatMap((run) => run.carets);
        expect(line.runs.reduce((sum, run) => sum + run.end - run.start, 0)).toBe(line.end - line.start);
        expect(carets).toEqual([...carets].sort((a, b) => a - b));
        expect(carets[carets.length - 1]).toBeLessThanOrEqual(line.x + line.width + 20);
      }
    }
  });

  it("keeps a split paragraph's lines inside its margins with pictures in them, and with its letters set closer or apart", async () => {
    const icon = { src: png(14, 14), width: 14, height: 14 };
    for (const textAlign of ["justify", "left"] as const) {
      for (const [pictures, letterSpacing] of [[true, 0], [false, -0.5], [false, 1], [true, 1]] as const) {
        const design = (
          <Document>
            <Text style={{ textAlign, letterSpacing }}>
              {Array.from({ length: 200 }, (_, i) => [`Sentence ${i + 1} of one long paragraph `, pictures && <Image key={i} src={icon} alt="" style={{ width: 14 }} />, ". "])}
            </Text>
          </Document>
        );
        const { pdf, plan } = await renderPdf(design);
        expect(plan.pages.length).toBeGreaterThan(1);
        // A4 less its margins of 27.. points each side: where the lines of the paragraph drawn whole end at most.
        const { root } = prepare(design);
        const image = () => icon.src;
        const whole = await lines((await reactPdf(writeDocument(root!, { families: new Set(), fonts: [], image, date: new Date(0) }))).pdf);
        const right = Math.max(...whole.map((line) => line.end));
        for (const line of await lines(pdf)) expect(line.end, `${textAlign}, ${pictures}, ${letterSpacing}: ${line.words}`).toBeLessThan(right + 2);
      }
    }
  });

  it("keeps every character of a text that a span's transform draws longer: an uppercase \"Straße\" (\"STRASSE\") before an amount", async () => {
    const design = (more: number) => (
      <Document>
        <Text>
          <Span style={{ textTransform: "uppercase" }}>Straße</Span>
          <LineBreak />
          100 EUR due
          {Array.from({ length: more }, (_, i) => [<LineBreak key={i} />, `Line ${i + 1} after the amount`])}
        </Text>
      </Document>
    );
    // On one page, the print HTML drawn from its plan.
    const { plan } = await paginate(design(0));
    const { html } = await render(design(0), { plan });
    expect(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain(" Straße 100 EUR due ");
    // Going on to a second page, the PDF: cut where its line ends in its own text, not one character on.
    const { pdf, diagnostics } = await renderPdf(design(47));
    expect(diagnostics).toEqual([]);
    const pages = await words(pdf);
    expect(pages).toHaveLength(2);
    expect(pages.join(" ")).toBe(["STRASSE 100 EUR due", ...Array.from({ length: 47 }, (_, i) => `Line ${i + 1} after the amount`)].join(" "));
  });

  it("splits a paragraph with a soft hyphen in it, and a lowercase one with \"Σ\" and \"İ\", as any other", async () => {
    const long = (word: string) => Array.from({ length: 160 }, (_, i) => `Sentence ${i + 1} has the word ${word} in it.`).join(" ");
    for (const [text, style, drawn] of [
      [long("donau\u00addampf\u00adschiff"), {}, long("donaudampfschiff")],
      // One only, in a long text.
      [`${long("plain")} co\u00adoperate.`, {}, `${long("plain")} cooperate.`],
      [long("ΟΔΟΣ İ"), { textTransform: "lowercase" }, long("ΟΔΟΣ İ").toLowerCase()],
    ] as const) {
      const design = (
        <Document style={{ fontFamily: "Liberation" }}>
          <Text style={style}>{text}</Text>
        </Document>
      );
      const fonts = [{ family: "Liberation", src: liberation }];
      const { pdf, diagnostics } = await renderPdf(design, { fonts });
      expect(diagnostics).toEqual([]);
      const pages = await words(pdf);
      expect(pages.length).toBeGreaterThan(1);
      // Every word, less the hyphens and spaces where lines break and the dot over an "i" (drawn as a glyph of its own).
      const bare = (value: string) => value.replace(/[\s\u0307-]/g, "");
      expect(bare(pages.join(""))).toBe(bare(drawn));
      // The print HTML drawn from its plan has them too, each once.
      const { plan } = await paginate(design, { fonts });
      const { html } = await render(design, { plan });
      expect(bare(html.slice(html.indexOf("<main")).replace(/<[^>]+>/g, "").replace(/\u00ad/g, ""))).toBe(bare(text.replace(/\u00ad/g, "")));
    }
  });

  it("plans a run of 130,000 characters that its transform draws longer", async () => {
    const { plan } = await paginate(
      <Document>
        <Text>
          <Span style={{ textTransform: "uppercase" }}>{`Straße ${"a".repeat(130000)}`}</Span>
        </Text>
      </Document>
    );
    const { lines } = plan.pages[0].parts[0];
    expect(lines![lines!.length - 1].end).toBe(130007);
  });

  it("is planned the same without drawing (paginate()) as from the PDF's own layout (renderPdf())", async () => {
    const designs = [
      <Document key="text">
        <Text style={{ textAlign: "justify" }}>{sentences(200, "one long paragraph")}</Text>
      </Document>,
      <Document key="table">
        <PageFooter>
          <Text>
            Page <PageNumber /> of <PageNumber total />
          </Text>
        </PageFooter>
        <Section style={{ padding: 24 }}>
          <Heading level={2}>Rows</Heading>
          <Table>
            <TableRow header>
              <TableCell>Item</TableCell>
              <TableCell>Amount</TableCell>
            </TableRow>
            {Array.from({ length: 70 }, (_, i) => (
              <TableRow key={i}>
                <TableCell>{`Row ${i + 1}`}</TableCell>
                <TableCell>$1.00</TableCell>
              </TableRow>
            ))}
          </Table>
        </Section>
      </Document>,
    ];
    for (const design of designs) {
      const drawn = await renderPdf(design);
      const planned = await paginate(design);
      expect(planned.plan.pages.length).toBeGreaterThan(1);
      expect(planned.plan).toEqual(drawn.plan);
      expect(planned.diagnostics).toEqual(drawn.diagnostics);
    }
  });

  it("is planned by a paginator as paginate() plans it, as it's typed into, and without diagnostics when asked", async () => {
    const report = (typed: string) => (
      <Document fonts={[{ family: "Inter", src: "https://example.com/inter.woff" }]}>
        <Heading level={2}>Report</Heading>
        {Array.from({ length: 30 }, (_, i) => (
          <Text key={i} style={{ textAlign: i % 2 ? "justify" : "left" }}>
            {sentences(10, `paragraph ${i}`)}
            {i === 3 ? typed : ""}
          </Text>
        ))}
      </Document>
    );
    const arabic = (
      <Document dir="rtl" style={{ fontFamily: "Noto Arabic" }}>
        <Text style={{ textAlign: "justify" }}>{arabicSentences(200)}</Text>
      </Document>
    );
    const paginator = await createPaginator({ fonts: arabicGiven });
    for (const design of [report(""), report(" and"), report(" and more"), arabic]) {
      const planned = await paginate(design, { fonts: arabicGiven });
      expect(planned.plan.pages.length).toBeGreaterThan(1);
      expect(paginator.paginate(design)).toEqual(planned);
      // Without diagnostics: the same plan, and nothing said.
      expect(paginator.paginate(design, { diagnostics: false })).toEqual({ plan: planned.plan, diagnostics: [] });
    }
    // The report says its font isn't given, with its diagnostics; a template with errors throws without them too.
    expect(paginator.paginate(report("")).diagnostics.map((d) => d.code)).toContain("pdf/font");
    const broken = (
      <Document>
        <Image src="https://example.com/photo.png" alt="A photo" />
      </Document>
    );
    expect(() => paginator.paginate(broken, { diagnostics: false })).toThrow(/images option/);
  });

  it("keeps a page view going where a paginator can't measure a block exactly: its best guess, and a warning from that block on", async () => {
    // Text laid over a Layer that wraps: react-pdf lays it out at a width of its own, which isn't followed.
    const design = (
      <Document>
        <Text>{sentences(20, "before")}</Text>
        <Row>
          <Column style={{ width: 160 }}>
            <Layer>
              <Text>Under it.</Text>
              <Text id="over">{sentences(3, "laid over")}</Text>
            </Layer>
          </Column>
          <Column>
            <Text>Beside it.</Text>
          </Column>
        </Row>
        <Text>{sentences(200, "after")}</Text>
      </Document>
    );
    const paginator = await createPaginator();
    const { plan, diagnostics, layout } = paginator.paginate(design, { layout: true });
    expect(plan.pages.length).toBeGreaterThan(1);
    const warning = diagnostics.find((d) => d.code === "pdf/measure")!;
    expect(warning).toMatchObject({ severity: "warning", path: "root.children[1].children[0].children[0].children[1]" });
    expect(layout!.nodes.some((node) => node.id === "over")).toBe(true);
    // paginate() and renderPdf() measure it by drawing: exact, nothing guessed.
    const drawn = await paginate(design);
    expect(drawn.diagnostics.map((d) => d.code)).not.toContain("pdf/measure");
    expect(drawn.plan).toEqual((await renderPdf(design)).plan);
  });

  it("draws each family a paginator is given as that family, where another is given the same font file as another family", async () => {
    const page = (family: string, words: string) => (
      <Document dir="rtl" style={{ fontFamily: family }}>
        <Text>{words}</Text>
      </Document>
    );
    const first = await createPaginator({ fonts: [{ family: "Primary", src: arabic }] });
    expect(first.paginate(page("Primary", arabicSentences(1)), { svg: true }).svg![0]).toContain(`font-family="'primary'"`);
    const second = await createPaginator({ fonts: [{ family: "Secondary", src: arabic }] });
    expect(second.paginate(page("Secondary", arabicSentences(1)), { svg: true }).svg![0]).toContain(`font-family="'secondary'"`);
    // Typed into after the other was made: what's laid out anew is still in its own family.
    const typed = first.paginate(page("Primary", arabicSentences(2)), { svg: true }).svg![0];
    expect(typed).toContain(`font-family="'primary'"`);
    expect(typed).not.toContain("secondary");
  });

  it("goes on between a table's rows, its header row on top of each page, each row once", async () => {
    const rows = Array.from({ length: 70 }, (_, i) => `Row ${i + 1}`);
    const { pdf } = await renderPdf(
      <Document>
        <Table>
          <TableRow header>
            <TableCell>Item</TableCell>
            <TableCell>Amount</TableCell>
          </TableRow>
          {rows.map((row) => (
            <TableRow key={row}>
              <TableCell>{row}</TableCell>
              <TableCell>$1.00</TableCell>
            </TableRow>
          ))}
        </Table>
        <Text>Total: $70.00</Text>
      </Document>
    );
    const pages = await words(pdf);
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) expect(page.startsWith("Item Amount")).toBe(true);
    expect(pages.join(" ").match(/Row \d+/g)).toEqual(rows);
    expect(pages[pages.length - 1].endsWith("Total: $70.00")).toBe(true);
  });

  it("draws a table's footer row at the foot of each page it goes on to, in the PDF and the print HTML, its ids on its last page only", async () => {
    const rows = Array.from({ length: 70 }, (_, i) => `Row ${i + 1}`);
    const design = (
      <Document>
        <Table>
          <TableRow header>
            <TableCell>Item</TableCell>
          </TableRow>
          {rows.map((row) => (
            <TableRow key={row}>
              <TableCell>{row}</TableCell>
            </TableRow>
          ))}
          <TableRow footer id="items-foot">
            <TableCell id="total">Total</TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    const { pdf, plan } = await renderPdf(design);
    const pages = await words(pdf);
    expect(pages.length).toBeGreaterThan(1);
    // Each page: the header row on top, the footer row at its foot, the rows between each once.
    for (const page of pages) expect([page.startsWith("Item"), page.endsWith("Total")]).toEqual([true, true]);
    expect(pages.join(" ").match(/Row \d+/g)).toEqual(rows);
    const { html } = await render(design, { plan });
    expect(html.match(/>Total</g)).toHaveLength(plan.pages.length);
    expect(html.match(/\bid="items-foot"/g)).toHaveLength(1);
    expect(html.match(/\bid="total"/g)).toHaveLength(1);
  });

  it("lays out a header and a footer taller together than their page as the PDF does: each squeezed, the content with no room", async () => {
    const lines = (what: string) => Array.from({ length: 16 }, (_, i) => `${what} line ${i + 1}`).join("\n");
    const design = (
      <Document size="A5">
        <PageHeader>
          <Text>{lines("Header")}</Text>
        </PageHeader>
        <Text>Body</Text>
        <PageFooter>
          <Text>{lines("Footer")}</Text>
        </PageFooter>
      </Document>
    );
    const drawn = await layoutDocument(design);
    const measured = (await createPaginator()).paginate(design, { layout: true, svg: true });
    const boxes = (layout: typeof drawn) => layout.nodes.filter((node) => node.type !== "Text" || !node.path.startsWith("root.children[1]")).map(({ path, y, height }) => ({ path, y: Math.round(y), height: Math.round(height) }));
    expect(drawn.pages[0].room.top).toBe(drawn.pages[0].room.bottom);
    expect(measured.layout!.pages[0].room).toEqual(drawn.pages[0].room);
    expect(boxes(measured.layout!)).toEqual(boxes(drawn));
    // Said, with no room to say it of; and where it's a guess.
    for (const diagnostics of [drawn.diagnostics, measured.diagnostics]) {
      const overflow = diagnostics.find(({ code }) => code === "document/overflow")!;
      expect(overflow.message).toMatch(/^Page 1's header and footer take all of its height/);
    }
    expect(measured.diagnostics.map(({ code }) => code)).toContain("pdf/measure");
    expect(measured.svg![0]).not.toMatch(/(height|width)="-/);
  });

  it("stays on its page where its header and its footer leave it no room, or next to none, and says so once: no page after it has any either", async () => {
    const body = Array.from({ length: 40 }, (_, i) => <Text key={i}>{sentences(6, `paragraph ${i + 1}`)}</Text>);
    // Inside A5's margins, 698px: taller than it, and 4px short of it.
    for (const height of [400, 347]) {
      const design = (
        <Document size="A5">
          <PageHeader style={{ padding: { bottom: height - 24 } }}>
            <Text>Header</Text>
          </PageHeader>
          {body}
          <PageFooter style={{ padding: { top: height - 24 } }}>
            <Text>
              Page <PageNumber /> of <PageNumber total />
            </Text>
          </PageFooter>
        </Document>
      );
      const { pdf, plan, diagnostics } = await renderPdf(design);
      expect(await words(pdf), `${height}px`).toHaveLength(1);
      expect(diagnostics.map(({ code }) => code), `${height}px`).toEqual(["document/overflow"]);
      expect(diagnostics[0].message).toMatch(/^Page 1's header and footer take all of its height, so its content has no room and is cut off/);
      expect((await paginate(design)).plan, `${height}px`).toEqual(plan);
      expect((await createPaginator()).paginate(design).plan.pages, `${height}px`).toHaveLength(1);
    }
  });

  it("says which fonts its text was measured in, whether it fits its pages or goes on to more", async () => {
    const fonts = [{ family: "Liberation", src: liberation }];
    for (const count of [2, 200]) {
      const design = (
        <Document style={{ fontFamily: "Verdana, Liberation" }}>
          <Text>{sentences(count, "the report")}</Text>
        </Document>
      );
      const { plan } = await renderPdf(design, { fonts });
      expect(plan.pages.length > 1, `${count} sentences`).toBe(count > 2);
      for (const { fonts: measured } of [plan, (await paginate(design, { fonts })).plan, (await createPaginator({ fonts })).paginate(design).plan]) expect(measured, `${count} sentences`).toEqual(["liberation"]);
      expect((await renderPdf(design)).plan.fonts, `${count} sentences, no file`).toEqual([]);
      // Its print HTML draws it in that font, not the one it names first.
      expect((await render(design, { plan })).html).toMatch(/font-family:Liberation, Verdana/);
    }
  });

  it("lays out each page's blocks in the same order with or without drawing it: each block before the blocks in it", async () => {
    const design = (
      <Document>
        <PageHeader>
          <Text>Header</Text>
        </PageHeader>
        <Section>
          <Row>
            <Column>
              <Text>In a column</Text>
            </Column>
            <Column>
              <Text>In the next</Text>
            </Column>
          </Row>
        </Section>
        <List>
          <ListItem>An item</ListItem>
        </List>
        <Table>
          <TableRow>
            <TableCell>A cell</TableCell>
            <TableCell>Another</TableCell>
          </TableRow>
        </Table>
        <PageFooter>
          <Text>Footer</Text>
        </PageFooter>
      </Document>
    );
    const drawn = (await layoutDocument(design)).nodes.map(({ path, type }) => `${type} ${path}`);
    const measured = (await createPaginator()).paginate(design, { layout: true }).layout!.nodes.map(({ path, type }) => `${type} ${path}`);
    expect(measured).toEqual(drawn);
    // Each node after the node it's in.
    drawn.forEach((node, i) => {
      const path = node.split(" ")[1];
      const parent = drawn.findIndex((other) => path.startsWith(`${other.split(" ")[1]}.`));
      expect(parent, node).toBeLessThan(i);
    });
  });

  it("lists a table cell's lines in its plan, so the print HTML draws its words where the PDF breaks them", async () => {
    const words = "A cell with words enough to wrap over three lines in its narrow column, so a browser could break them elsewhere.";
    const design = (
      <Document>
        <Table>
          <TableRow>
            <TableCell id="wrapping" style={{ width: 120 }}>{words}</TableCell>
            <TableCell>Short</TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    const { plan } = await paginate(design);
    const row = plan.pages[0].parts[0].children![0];
    const [cell, short] = row.children!;
    expect(cell.lines!.length).toBeGreaterThan(2);
    // Its lines are its text, in order (a word broken by a hyphen is broken between two).
    expect([cell.lines![0].start, cell.lines![cell.lines!.length - 1].end]).toEqual([0, words.length]);
    expect(cell.lines!.map((line) => words.slice(line.start, line.end)).join("").replace(/\s+/g, "")).toBe(words.replace(/\s+/g, ""));
    expect(short.lines).toHaveLength(1);
    const { html } = await render(design, { plan });
    const drawn = html.match(/<td id="wrapping"[^>]*>([\s\S]*?)<\/td>/)![1];
    expect(drawn.match(/<span style="display:block/g)).toHaveLength(cell.lines!.length);
  });

  it("lists the lines of the text in every block that stays whole, so the print HTML draws each where the PDF does", async () => {
    const prose = `${sentences(9, "a block that stays whole on its page")} {name} Its end.`;
    const link = "https://example.test";
    const image = { src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", width: 400, height: 300 };
    const blocks: Record<string, ReactElement> = {
      "a Text": <Text>{prose}</Text>,
      "a Row with its columns at its middle": <Row style={{ alignItems: "center" }}><Column><Text>{prose}</Text></Column></Row>,
      "a Row with its columns at its end": <Row style={{ alignItems: "end" }}><Column><Text>{prose}</Text></Column></Row>,
      "a Row that wraps": <Row style={{ flexWrap: "wrap" }}><Column><Text>{prose}</Text></Column></Row>,
      "a Row in a Row": <Row><Column><Row><Column><Text>{prose}</Text></Column></Row></Column></Row>,
      "a List in a Row at its middle": <Row style={{ alignItems: "center" }}><Column style={{ padding: 12 }}><Heading>Title</Heading><List><ListItem>{prose}</ListItem></List></Column></Row>,
      "a Link": <Link href={link}>{prose}</Link>,
      "a Link in a Row": <Row style={{ alignItems: "center" }}><Link href={link}>{prose}</Link></Row>,
      "a Button": <Button href={link} style={{ width: 300 }}>{prose}</Button>,
      "a Layer's first child": <Layer><Text>{prose}</Text></Layer>,
      "a Layer's child over it": <Layer style={{ height: 300 }}><Image src={image} alt="Under" /><Text>{prose}</Text></Layer>,
      "a ListItem": <List><ListItem>{prose}</ListItem></List>,
      "a ListItem with Lists in it": (
        <List>
          <ListItem>
            {prose}
            <List type="number"><ListItem>{prose}</ListItem><ListItem>Short</ListItem></List>
            On page <PageNumber />:<LineBreak />{prose}
            <List><ListItem>Last</ListItem></List>
          </ListItem>
        </List>
      ),
      "a TableCell": <Table><TableRow><TableCell>{prose}</TableCell></TableRow></Table>,
    };
    const around: Record<string, ReactElement> = {
      "a PageHeader": <PageHeader><Text>{prose}</Text></PageHeader>,
      "a PageFooter": <PageFooter><Row><Column><Text>{prose}</Text></Column></Row></PageFooter>,
    };
    for (const [name, block] of [...Object.entries(blocks), ...Object.entries(around)]) {
      const design = (
        <Document size="A5">
          {block}
          {name in around ? <Text>Content</Text> : null}
        </Document>
      );
      const { pdf, plan, diagnostics } = await renderPdf(design);
      expect(diagnostics, name).toEqual([]);
      // The PDF's lines, less their markers (which a browser draws, not in its HTML's text).
      const drawn = (await lines(pdf)).map((line) => line.words.replace(/^(•|\d\.)/, ""));
      expect(drawn.length, name).toBeGreaterThan(3);
      const { html } = await render(design, { plan });
      const printed = [...html.matchAll(/<span style="display:block[^"]*">([^<]*)<\/span>/g)].map((line) => line[1].replace(/\s+/g, ""));
      expect(printed, name).toEqual(drawn);
      // Nothing of it lost or added: the words it has as written.
      const text = (page: string) => page.slice(page.indexOf("<body")).replace(/<[^>]*>/g, "").replace(/\s+/g, "");
      expect(text(html), name).toBe(text((await render(design)).html));
      // An Image under a Layer's text stays there.
      expect(html.includes('alt="Under"'), name).toBe(name === "a Layer's child over it");
    }
  });

  it("gives each page's header and footer its lines, with its page numbers, wherever the plan is made", async () => {
    const design = (
      <Document size="A5">
        <PageHeader>
          <Text>
            Page <PageNumber /> of <PageNumber total />, {sentences(4, "a header that wraps")}
          </Text>
        </PageHeader>
        <PageFooter>
          <Link href="https://example.test">{sentences(4, "a footer that wraps")}</Link>
        </PageFooter>
        {Array.from({ length: 120 }, (_, i) => (
          <Text key={i}>{sentences(5, `paragraph ${i + 1}`)}</Text>
        ))}
      </Document>
    );
    const { plan, pdf } = await renderPdf(design);
    expect(plan.pages.length).toBeGreaterThan(10);
    const pages = await words(pdf);
    const header = (n: number) => `Page ${n} of ${plan.pages.length}, ${sentences(4, "a header that wraps")}`;
    plan.pages.forEach((page, i) => {
      const { lines } = page.header!.children![0];
      expect(lines!.length, `page ${i + 1}`).toBeGreaterThan(1);
      expect([lines![0].start, lines![lines!.length - 1].end], `page ${i + 1}`).toEqual([0, header(i + 1).length]);
      expect(page.footer!.children![0].lines!.length, `page ${i + 1}`).toBeGreaterThan(1);
      expect(pages[i].replace(/\s+/g, ""), `page ${i + 1}`).toContain(header(i + 1).replace(/\s+/g, ""));
    });
    expect((await paginate(design)).plan).toEqual(plan);
    const paginator = await createPaginator();
    expect(paginator.paginate(design).plan).toEqual(plan);
    // Without measuring what's on its pages, or for one of them only.
    expect(paginator.paginate(design, { diagnostics: false }).plan).toEqual(plan);
    expect(paginator.paginate(design, { diagnostics: false, layout: { pages: [2] } }).plan).toEqual(plan);
    // The print HTML draws them so on each sheet.
    const sheets = (await render(design, { plan })).html.split('class="elements-page"').slice(1);
    expect(sheets).toHaveLength(plan.pages.length);
    sheets.forEach((sheet, i) => {
      const [first] = plan.pages[i].header!.children![0].lines!;
      expect(sheet, `sheet ${i + 1}`).toMatch(new RegExp(`<span style="display:block[^"]*">${header(i + 1).slice(0, first.end)}</span>`));
    });
  });

  it("doesn't send a table's footer row on alone where its bottom border doesn't fit: its last row goes on with it", async () => {
    // On A5, 27 products leave room for the footer row but not the 4px border below it; 28 don't leave room for the row.
    for (const count of [27, 28]) {
      const design = (
        <Document size="A5">
          <Table style={{ border: { bottom: "4px solid #000000" } }}>
            <TableRow header>
              <TableCell>Name</TableCell>
            </TableRow>
            {Array.from({ length: count }, (_, i) => (
              <TableRow key={i}>
                <TableCell>{`Product ${i + 1}`}</TableCell>
              </TableRow>
            ))}
            <TableRow footer>
              <TableCell>Total</TableCell>
            </TableRow>
          </Table>
        </Document>
      );
      const { pdf, plan, diagnostics } = await renderPdf(design);
      expect(diagnostics, `${count} products`).toEqual([]);
      const pages = await words(pdf);
      expect(pages, `${count} products`).toHaveLength(2);
      // Each page: the header row, some products, the footer row.
      for (const page of pages) expect(page, `${count} products`).toMatch(/^Name Product \d+( Product \d+)* Total$/);
      expect(pages.join(" ").match(/Product \d+/g), `${count} products`).toEqual(Array.from({ length: count }, (_, i) => `Product ${i + 1}`));
      const { html } = await render(design, { plan });
      expect(html.match(/>Total</g), `${count} products`).toHaveLength(2);
    }
  });

  it("keeps a table's footer rows together, under a row of it, so no page has its header and footer rows only", async () => {
    const table = (products: number, footers: number, more: { tall?: number } = {}) => (
      <Table style={{ border: { bottom: "4px solid #000000" } }}>
        <TableRow header>
          <TableCell>Name</TableCell>
        </TableRow>
        {Array.from({ length: products }, (_, i) => (
          <TableRow key={i}>
            <TableCell>{Array.from({ length: i === 0 ? (more.tall ?? 1) : 1 }, () => `Product ${i + 1}`).join("\n")}</TableCell>
          </TableRow>
        ))}
        {Array.from({ length: footers }, (_, i) => (
          <TableRow key={`footer${i}`} footer>
            <TableCell>{`Total ${i + 1}`}</TableCell>
          </TableRow>
        ))}
      </Table>
    );
    const above = (count: number) => <Text>{Array.from({ length: count }, (_, i) => `Line ${i + 1}`).join("\n")}</Text>;
    const named = (what: string, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `${what} ${from + i}`).join(" ");
    const cases: Array<[string, ReactElement, string[]]> = [
      ["26 products and two footer rows", table(26, 2), [`Name ${named("Product", 1, 25)} Total 1 Total 2`, "Name Product 26 Total 1 Total 2"]],
      ["25 products and three footer rows", table(25, 3), [`Name ${named("Product", 1, 24)} Total 1 Total 2 Total 3`, "Name Product 25 Total 1 Total 2 Total 3"]],
      ["one product under 26 lines", <>{above(26)}{table(1, 1)}</>, [named("Line", 1, 26), "Name Product 1 Total 1"]],
      ["one product and two footer rows under 25 lines", <>{above(25)}{table(1, 2)}</>, [named("Line", 1, 25), "Name Product 1 Total 1 Total 2"]],
      // Both fit under the lines: they stay there.
      ["one product under 25 lines", <>{above(25)}{table(1, 1)}</>, [`${named("Line", 1, 25)} Name Product 1 Total 1`]],
      // A row too tall for the footer rows to go under it: it stays, and they go on together, with the rows after it…
      ["a tall product in a padded Section", <Section style={{ padding: { top: 54 } }}>{table(3, 2, { tall: 24 })}</Section>, [`Name${" Product 1".repeat(24)}`, "Name Product 2 Product 3 Total 1 Total 2"]],
      // …or, with none after it, on their own under the header row: there's no other row to go with them.
      ["a product as tall as a page", table(1, 2, { tall: 27 }), [`Name${" Product 1".repeat(27)}`, "Name Total 1 Total 2"]],
    ];
    for (const [name, content, expected] of cases) {
      const design = <Document size="A5">{content}</Document>;
      const { pdf, plan, diagnostics } = await renderPdf(design);
      expect(diagnostics, name).toEqual([]);
      expect(await words(pdf), name).toEqual(expected);
      // The print HTML's sheets hold the same.
      const sheets = (await render(design, { plan })).body.match(/<section [\s\S]*?<\/section>/g)!;
      expect(sheets.map((sheet) => sheet.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()), name).toEqual(expected);
    }
  });

  it("draws a table's header row again on each page of the print HTML, its ids on the first page only", async () => {
    const design = (
      <Document>
        <Table>
          <TableRow header id="items-head">
            <TableCell id="item-col">Item</TableCell>
          </TableRow>
          {Array.from({ length: 70 }, (_, i) => (
            <TableRow key={i}>
              <TableCell>Row {i + 1}</TableCell>
            </TableRow>
          ))}
        </Table>
      </Document>
    );
    const { plan } = await paginate(design);
    expect(plan.pages.length).toBeGreaterThan(1);
    const { html } = await render(design, { plan });
    expect(html.match(/<thead>/g)).toHaveLength(plan.pages.length);
    // An id names one element: the header row and its cell as first drawn.
    expect(html.match(/\bid="items-head"/g)).toHaveLength(1);
    expect(html.match(/\bid="item-col"/g)).toHaveLength(1);
  });

  it("names an element once in the print HTML drawn from a plan: a Link across lines and pages, and a page's sheets", async () => {
    const design = (
      <Document>
        <Document.Page id="mySheet">
          <Text>
            Read <Link id="terms" href="https://example.test/terms">{"the conditions of this agreement ".repeat(200)}</Link> before signing.
          </Text>
        </Document.Page>
      </Document>
    );
    const { plan } = await paginate(design);
    expect(plan.pages.length).toBeGreaterThan(1);
    for (const options of [{}, { plan }]) {
      const { html } = await render(design, options);
      const label = "plan" in options ? "planned" : "plain";
      expect(html.match(/\bid="terms"/g), label).toHaveLength(1);
      expect(html.match(/\bid="mySheet"/g), label).toHaveLength(1);
    }
    // Drawn from its plan: every line of the Link a link, the id on its first.
    const { html } = await render(design, { plan });
    expect(html.match(/href="https:\/\/example\.test\/terms"/g)!.length).toBeGreaterThan(plan.pages.length);
    expect(html.indexOf('id="terms"')).toBeLessThan(html.indexOf('href="https://example.test/terms"', html.indexOf('id="terms"') + 1));
  });

  it("keeps the id of a Link or a Span on the first line with something of it, in the print HTML drawn from a plan", async () => {
    const href = "https://example.test";
    const id = "terms";
    // Each text, and its lines as drawn: what's on each, less its styles.
    const cases: Array<[string, ReactElement, string[]]> = [
      ["a Link that starts with a line break", <Text>Before<Link id={id} href={href}><LineBreak />Policy</Link></Text>, ["Before", `<a id="terms" href="${href}">Policy</a>`]],
      ["a Span that does", <Text>Before<Span id={id}><LineBreak />Policy</Span></Text>, ["Before", '<span id="terms">Policy</span>']],
      ["a line break in its text", <Text>Before<Span id={id}>{"\nPolicy"}</Span></Text>, ["Before", '<span id="terms">Policy</span>']],
      ["two line breaks, a line between", <Text>Before<Span id={id}><LineBreak /><LineBreak />Policy</Span></Text>, ["Before", "", '<span id="terms">Policy</span>']],
      ["a line break, then another line of it", <Text>Before<Span id={id}><LineBreak />One<LineBreak />Two</Span></Text>, ["Before", '<span id="terms">One</span>', "<span>Two</span>"]],
      ["a Link in a Span", <Text>Before<Span id="around"><Link id={id} href={href}><LineBreak />Policy</Link></Span></Text>, ["Before", `<span id="around"><a id="terms" href="${href}">Policy</a></span>`]],
      ["a page number after one", <Text>Before<Span id={id}><LineBreak /><PageNumber /></Span></Text>, ["Before", '<span id="terms">1</span>']],
      // With nothing to draw, it's where it is, empty: a place for a link to it.
      ["line breaks only", <Text>Before<Span id={id}><LineBreak /></Span>Policy</Text>, ['Before<span id="terms"></span>', "Policy"]],
      ["nothing in it", <Text>Before<LineBreak /><Span id={id}></Span>Policy</Text>, ["Before", '<span id="terms"></span>Policy']],
      ["nothing in it, at the end", <Text>Before<LineBreak />Policy<Span id={id}></Span></Text>, ["Before", 'Policy<span id="terms"></span>']],
      ["nothing in it, after a line break the text ends in", <Text>Before<LineBreak /><Span id={id}></Span></Text>, ['Before<span id="terms"></span>']],
      ["an empty one first in a Link", <Text>Before<Link id="around" href={href}><Span id={id}></Span><LineBreak />Policy</Link></Text>, [`Before<a id="around" href="${href}"><span id="terms"></span></a>`, `<a href="${href}">Policy</a>`]],
    ];
    for (const [name, text, expected] of cases) {
      const design = <Document>{text}</Document>;
      expect((await render(design)).html.match(/\bid="terms"/g), name).toHaveLength(1);
      const { html } = await render(design, { plan: (await paginate(design)).plan });
      const bare = html.match(/<p [^>]*>([\s\S]*?)<\/p>/)![1].replace(/<span style="display:block;[^"]*">/g, "|").replace(/ (style|target|rel)="[^"]*"/g, "");
      const lines = bare.split("|").slice(1).map((line) => line.replace(/<\/span>$/, ""));
      expect(lines, name).toEqual(expected);
    }
    // Over pages too: an id on an empty Span in the middle of a text is on its page, once.
    const design = (
      <Document size="A5">
        <Text>
          {sentences(60, "the first half")}
          <Span id={id}></Span>
          {sentences(60, "the second half")}
        </Text>
      </Document>
    );
    const { plan } = await paginate(design);
    expect(plan.pages.length).toBeGreaterThan(1);
    expect((await render(design, { plan })).html.match(/\bid="terms"/g)).toHaveLength(1);
  });

  it("doesn't leave a heading last on a page: it goes on with what follows it", async () => {
    // 41 lines of 18 points (738) leave 31.89 of 769.89: the heading's 22.5 fit, the text after it doesn't.
    const design = (
      <Document>
        {Array.from({ length: 41 }, (_, i) => (
          <Text key={i}>Line {i + 1}</Text>
        ))}
        <Heading level={2}>Next section</Heading>
        <Text>Its first paragraph.</Text>
      </Document>
    );
    const { nodes } = await layoutDocument(design);
    const page = (path: string) => nodes.find((node) => node.path === path)?.page;
    expect([page("root.children[40]"), page("root.children[41]"), page("root.children[42]")]).toEqual([1, 2, 2]);
    // A heading that opens a Section: the Section goes on to the next page with it, rather than leave it last on this one.
    const opening = (
      <Document>
        {Array.from({ length: 41 }, (_, i) => (
          <Text key={i}>Line {i + 1}</Text>
        ))}
        <Section>
          <Heading level={2}>Next section</Heading>
          <Text>Its first paragraph.</Text>
        </Section>
      </Document>
    );
    const opened = (await layoutDocument(opening)).nodes;
    const at = (path: string) => opened.filter((node) => node.path === path).map((node) => node.page);
    expect([at("root.children[40]"), at("root.children[41].children[0]"), at("root.children[41].children[1]")]).toEqual([[1], [2], [2]]);
  });

  it("goes on between a list's items", async () => {
    const items = Array.from({ length: 60 }, (_, i) => `Item ${i + 1}`);
    const { pdf } = await renderPdf(
      <Document>
        <List>
          {items.map((item) => (
            <ListItem key={item}>{item}</ListItem>
          ))}
        </List>
      </Document>
    );
    const pages = await words(pdf);
    expect(pages.length).toBe(2);
    expect(pages.join(" ").match(/Item \d+/g)).toEqual(items);
  });

  it("cuts a Section where its page ends: its top padding on its first part only, its bottom padding on its last", async () => {
    const design = (
      <Document>
        <Section style={{ padding: 24, backgroundColor: "#f3f4f6" }}>
          {Array.from({ length: 60 }, (_, i) => (
            <Text key={i}>Line {i + 1}</Text>
          ))}
        </Section>
      </Document>
    );
    const { pages, nodes } = await layoutDocument(design);
    expect(pages).toHaveLength(2);
    const section = nodes.filter((node) => node.path === "root.children[0]");
    const first = (page: number) => nodes.find((node) => node.page === page && node.path.startsWith("root.children[0].children["))!;
    // Page 1: 24px of padding above its first line. Page 2: none, and the padding below its last line.
    expect(first(1).y - section[0].y).toBeCloseTo(24, 1);
    expect(first(2).y - section[1].y).toBeCloseTo(0, 1);
    const second = nodes.filter((node) => node.page === 2 && node.path.startsWith("root.children[0].children["));
    const last = second[second.length - 1];
    expect(section[1].y + section[1].height - (last.y + last.height)).toBeCloseTo(24, 1);
  });

  it("ends a Section or a Row with its bottom padding and border on its page: what's last goes on with them where they don't fit after it", async () => {
    const line = (i: number) => (
      <Text key={i} style={{ fontSize: 14, lineHeight: 1.5 }}>
        Line {i + 1}
      </Text>
    );
    const footer = (
      <PageFooter>
        <Text style={{ fontSize: 11 }}>
          Page <PageNumber /> of <PageNumber total />
        </Text>
      </PageFooter>
    );
    // As many lines as end anywhere in the last 60px of a page: some of them within its bottom padding and border.
    const sections = Array.from({ length: 11 }, (_, n) => (
      <Document size="A4" margin={48}>
        {footer}
        <Section style={{ padding: 40, border: "2px solid #336", backgroundColor: "#eef" }}>{Array.from({ length: 40 + n }, (_, i) => line(i))}</Section>
      </Document>
    ));
    const rows = Array.from({ length: 11 }, (_, n) => (
      <Document size="A4" margin={48}>
        <Row style={{ padding: 40, gap: 16, backgroundColor: "#eef" }}>
          <Column>{Array.from({ length: 88 + n }, (_, i) => line(i))}</Column>
          <Column>{Array.from({ length: 5 }, (_, i) => line(i))}</Column>
        </Row>
      </Document>
    ));
    for (const [i, design] of [...sections, ...rows].entries()) {
      const { pages, nodes, diagnostics } = await layoutDocument(design);
      const label = i < sections.length ? `a Section of ${40 + i} lines` : `a Row of ${88 + i - sections.length} lines`;
      expect(diagnostics.filter((d) => d.code === "document/overflow"), label).toEqual([]);
      const parts = nodes.filter((node) => node.path === "root.children[0]" || node.path === "root.children[1]").filter((node) => node.type === "Section" || node.type === "Row");
      for (const part of parts) {
        const { room } = pages.find((page) => page.page === part.page)!;
        expect(part.y + part.height, `${label}, page ${part.page}`).toBeLessThanOrEqual(room.bottom + 0.5);
      }
      // Its last part ends with its bottom padding below its last line.
      const last = parts[parts.length - 1];
      const lines = nodes.filter((node) => node.page === last.page && node.type === "Text" && node.path.startsWith(`${last.path}.children[`));
      const bottom = Math.max(...lines.map((node) => node.y + node.height));
      expect(last.y + last.height - bottom, label).toBeGreaterThanOrEqual(40 - 0.5);
    }
  });

  it("goes on with a table in a padded Column that ends past its page, its padding where the Column ends: each row once, without end", async () => {
    // A page's room is 1,026.5px; the header row is 24px. Rows from 950px to 1,010px tall: below the header row, some fit
    // a page only without the Column's bottom padding (12px), which goes where the Column ends, not where the table goes
    // on; others fit only without the header row.
    for (let height = 950; height <= 1010; height += 5) {
      const design = (
        <Document size="A4" margin={48}>
          <Column style={{ padding: 12, backgroundColor: "#eef" }}>
            <Table>
              <TableRow header>
                <TableCell>Item</TableCell>
              </TableRow>
              {Array.from({ length: 3 }, (_, i) => (
                <TableRow key={i} style={{ height }}>
                  <TableCell>{`Row ${i + 1}`}</TableCell>
                </TableRow>
              ))}
            </Table>
          </Column>
        </Document>
      );
      const { plan, diagnostics } = await paginate(design);
      const parts = plan.pages.flatMap((page) => page.parts).flatMap(function all(part: PlannedPart): PlannedPart[] {
        return [part, ...(part.children ?? []).flatMap(all)];
      });
      // Each row once, on a page of its own (with the header row again where it fits), on 4 pages at most.
      for (let i = 1; i <= 3; i++) expect(parts.filter((part) => part.path === `root.children[0].children[0].children[${i}]`), `row ${i}, rows ${height}px`).toHaveLength(1);
      expect(plan.pages.length, `rows ${height}px`).toBeLessThanOrEqual(4);
      // Nothing cut off where a row fits a page with the header row above it and the Column's padding below (past that,
      // its last page is a few pixels short, as it is on any page).
      if (24 + height + 12 <= 1026) expect(diagnostics.filter((d) => d.code === "document/overflow"), `rows ${height}px`).toEqual([]);
    }
  });

  it("goes on past a bordered table whose last row fits only without its border, and draws what follows it", async () => {
    // A header row and a body row fit the room (1,026.5px) together; with the table's bottom border below, they don't.
    const design = (
      <Document size="A4" margin={48}>
        <Table style={{ border: { bottom: "6px solid #333" } }}>
          <TableRow header style={{ height: 24 }}>
            <TableCell>Inventory column</TableCell>
          </TableRow>
          <TableRow style={{ height: 1000 }}>
            <TableCell>Inventory item</TableCell>
          </TableRow>
        </Table>
        <Column style={{ height: 700 }}>
          <Text>First following block</Text>
        </Column>
        <Column style={{ height: 700 }}>
          <Text>Second following block</Text>
        </Column>
      </Document>
    );
    const { plan, pdf } = await renderPdf(design);
    // The table ends on its first page (its border a few pixels past the room, as on any page), then a page each.
    expect(plan.pages.map((page) => page.parts.map((part) => part.path))).toEqual([["root.children[0]"], ["root.children[1]"], ["root.children[2]"]]);
    expect(await words(pdf)).toEqual(["Inventory column Inventory item", "First following block", "Second following block"]);
  });

  it("fills the rest of a page with a part that goes on to the next, as a browser does: its background to the room's foot", async () => {
    const { pages, nodes } = await layoutDocument(
      <Document>
        <Section style={{ padding: 24, backgroundColor: "#f3f4f6" }}>
          <Column style={{ padding: 12, backgroundColor: "#e5e7eb" }}>
            {Array.from({ length: 12 }, (_, i) => (
              <Text key={i}>{sentences(20, `paragraph ${i + 1}`)}</Text>
            ))}
          </Column>
        </Section>
      </Document>
    );
    expect(pages.length).toBeGreaterThan(1);
    const bottom = (path: string, page: number) => {
      const node = nodes.find((node) => node.path === path && node.page === page)!;
      return node.y + node.height;
    };
    for (const path of ["root.children[0]", "root.children[0].children[0]"]) {
      // Down to the room's foot on each page it goes on from, though its lines end above it (two at least stay together)…
      for (const page of pages.slice(0, -1)) expect(bottom(path, page.page), `${path} on page ${page.page}`).toBeCloseTo(page.room.bottom, 0);
      // …and on its last, where it ends.
      expect(bottom(path, pages.length)).toBeLessThan(pages[pages.length - 1].room.bottom - 100);
    }
    // A table that goes on ends with its last row on the page (its rows would be stretched with it in the print HTML).
    const table = await layoutDocument(
      <Document>
        <Table>
          {Array.from({ length: 80 }, (_, i) => (
            <TableRow key={i}>
              <TableCell>{`Row ${i + 1}`}</TableCell>
            </TableRow>
          ))}
        </Table>
      </Document>
    );
    const part = table.nodes.find((node) => node.path === "root.children[0]" && node.page === 1)!;
    const rows = table.nodes.filter((node) => node.page === 1 && /^root\.children\[0\]\.children\[\d+\]$/.test(node.path));
    expect(part.y + part.height).toBeCloseTo(Math.max(...rows.map((row) => row.y + row.height)), 1);
  });

  it("splits a Row of Columns taller than a page by its columns: each goes on in its own place, one that has ended keeps its room", async () => {
    // Centered: were a column that has ended left out, the one going on would move to the middle.
    const design = (
      <Document>
        <Row style={{ gap: 16, justifyContent: "center" }}>
          <Column style={{ width: 300, padding: 8, backgroundColor: "#f3f4f6" }}>
            {Array.from({ length: 16 }, (_, i) => (
              <Text key={i}>{sentences(12, `the long column's paragraph ${i + 1}`)}</Text>
            ))}
          </Column>
          <Column style={{ width: 200 }}>
            {Array.from({ length: 3 }, (_, i) => (
              <Text key={i}>{sentences(4, `the short column's paragraph ${i + 1}`)}</Text>
            ))}
          </Column>
        </Row>
      </Document>
    );
    const { pdf, plan, diagnostics } = await renderPdf(design);
    expect(diagnostics).toEqual([]);
    expect(plan.pages.length).toBeGreaterThan(2);
    // Every sentence of each column drawn once (a word broken across lines joined again).
    const all = (await words(pdf)).join(" ").replace(/(\w)- (\w)/g, "$1$2");
    expect(all.match(/of the long column's paragraph/g)).toHaveLength(16 * 12);
    expect(all.match(/of the short column's paragraph/g)).toHaveLength(3 * 4);
    const { nodes } = await layoutDocument(design);
    const column = (i: number, page: number) => nodes.find((node) => node.path === `root.children[0].children[${i}]` && node.page === page);
    for (let page = 2; page <= plan.pages.length; page++) {
      expect(column(0, page)!.x, `the long column on page ${page}`).toBeCloseTo(column(0, 1)!.x, 1);
      // The short one ended on page 1: its room is kept, with nothing drawn.
      expect(column(1, page)).toBeUndefined();
    }
    // The plan: each column's last part is one, on a page where it has something; an empty part is neither its first nor its last.
    const parts = plan.pages.flatMap((page) => page.parts).flatMap(function all(part: PlannedPart): PlannedPart[] {
      return [part, ...(part.children ?? []).flatMap(all)];
    });
    for (const i of [0, 1]) {
      const path = `root.children[0].children[${i}]`;
      expect(parts.filter((part) => part.path === path && part.last)).toHaveLength(1);
      expect(parts.filter((part) => part.path === path && part.first)).toHaveLength(1);
    }
    expect(parts.filter((part) => part.empty).length).toBe(plan.pages.length - 1);
    expect(parts.filter((part) => part.empty).every((part) => !part.first && !part.last && !part.children)).toBe(true);
  });

  const numbered = (word: string, count: number) => Array.from({ length: count }, (_, i) => `${word}${i}`).join(" ");
  const across: Record<string, ReactElement> = {
    "a Text in a Row": <Row>{<Text>{numbered("a", 1000)}</Text>}</Row>,
    "Texts side by side": (
      <Row style={{ gap: 20 }}>
        <Text>{numbered("a", 1000)}</Text>
        <Text>{numbered("b", 400)}</Text>
      </Row>
    ),
    "a Text beside an Image, which isn't drawn again": (
      <Row style={{ gap: 20 }}>
        <Image src={{ src: png(80, 60), width: 80, height: 60 }} alt="" />
        <Text>{numbered("a", 1000)}</Text>
      </Row>
    ),
    "a Column as wide as its text beside one that goes on": (
      <Row style={{ gap: 20 }}>
        <Column style={{ flex: "none", padding: 14 }}>
          <Text>{numbered("b", 3)}</Text>
        </Column>
        <Column>
          <Text>{numbered("a", 1000)}</Text>
        </Column>
      </Row>
    ),
    "a centered Text as wide as its longest line": (
      <Row style={{ gap: 20 }}>
        <Text style={{ flex: "none", textAlign: "center" }}>{numbered("a", 80).replace(/ /g, "\n")}</Text>
        <Text>{numbered("b", 700)}</Text>
      </Row>
    ),
    "a Table in a Row": (
      <Row style={{ gap: 20 }}>
        <Table>
          {Array.from({ length: 60 }, (_, i) => (
            <TableRow key={i}>
              <TableCell>{`a${i}`}</TableCell>
              <TableCell>{`b${i}`}</TableCell>
            </TableRow>
          ))}
        </Table>
        <Text>{numbered("c", 100)}</Text>
      </Row>
    ),
    "a Row in a Row's Column": (
      <Row style={{ gap: 16 }}>
        <Column style={{ width: 150 }}>
          <Text>{numbered("c", 40)}</Text>
        </Column>
        <Column style={{ padding: 10 }}>
          <Row style={{ gap: 12 }}>
            <Column>
              <Text>{numbered("a", 700)}</Text>
            </Column>
            <Column style={{ width: 100 }}>
              <Text>{numbered("b", 300)}</Text>
            </Column>
          </Row>
          <Text>{numbered("d", 30)}</Text>
        </Column>
      </Row>
    ),
    "a Row right in a Row": (
      <Row style={{ gap: 10 }}>
        <Row style={{ gap: 10 }}>
          <Text>{numbered("a", 600)}</Text>
          <Text>{numbered("b", 300)}</Text>
        </Row>
        <Text>{numbered("c", 50)}</Text>
      </Row>
    ),
    "a Link": <Link href="https://example.test">{numbered("a", 1500)}</Link>,
    "a Link as wide as its text, centered": (
      <Section style={{ alignItems: "center" }}>
        <Link href="https://example.test">{numbered("a", 80).replace(/ /g, "\n")}</Link>
      </Section>
    ),
  };
  for (const [name, block] of Object.entries(across)) {
    it(`goes on to the next page in its own place, all its words once, the same without drawing: ${name}`, async () => {
      const design = (
        <Document fonts={[{ family: "Liberation", src: `data:font/ttf;base64,${Buffer.from(liberation).toString("base64")}` }]} style={{ fontFamily: "Liberation" }}>
          <Text>ABOVE</Text>
          {block}
          <Text>END</Text>
        </Document>
      );
      const options = { fonts: [{ family: "Liberation", src: liberation }] };
      expect(validate(design).diagnostics).toEqual([]);
      const { pdf, plan, diagnostics } = await renderPdf(design, options);
      expect(diagnostics).toEqual([]);
      expect(plan.pages.length).toBeGreaterThan(1);
      const texts = (element: unknown): string[] =>
        typeof element === "string" ? element.split(/\s+/) : Array.isArray(element) ? element.flatMap(texts) : texts((element as ReactElement<{ children?: unknown }> | undefined)?.props?.children ?? []);
      expect((await words(pdf)).join(" ").split(" ").sort()).toEqual(["ABOVE", ...texts(block), "END"].sort());
      // Each block as far across, and as wide, on every page it's on.
      const places = new Map<string, { x: number; width: number }>();
      for (const { path, page, x, width } of (await layoutDocument(design, options)).nodes) {
        const first = places.get(path) ?? { x, width };
        places.set(path, first);
        expect(Math.abs(x - first.x) + Math.abs(width - first.width), `${path} on page ${page}`).toBeLessThan(0.2);
      }
      expect((await createPaginator(options)).paginate(design).plan).toEqual(plan);
    });
  }

  it("plans a Link's width the same with and without drawing, at the edge of how it's rounded", async () => {
    // 6.054 points a letter, which react-pdf's flexbox holds as a hair less.
    const design = (
      <Document style={{ fontFamily: "Courier" }}>
        <Link href="https://example.test" style={{ fontSize: 13.453333 }}>
          {Array.from({ length: 100 }, () => "A").join("\n")}
        </Link>
      </Document>
    );
    const { plan } = await renderPdf(design);
    expect(plan.pages[0].parts[0].width).toBeCloseTo(6.06, 1);
    expect((await paginate(design)).plan).toEqual(plan);
    expect((await createPaginator()).paginate(design).plan).toEqual(plan);
  });

  it("links every page of a Link that goes on, and keeps a Button whole", async () => {
    const { pdf } = await renderPdf(<Document><Link href="https://example.test/long">{numbered("a", 1500)}</Link></Document>);
    const read = await getDocument({ data: pdf.slice(), verbosity: 0 }).promise;
    expect(read.numPages).toBeGreaterThan(1);
    for (let n = 1; n <= read.numPages; n++) expect((await (await read.getPage(n)).getAnnotations()).map(({ url }) => url), `page ${n}`).toContain("https://example.test/long");
    const { plan } = await renderPdf(
      <Document>
        <Text>{numbered("line", 41).replace(/ /g, "\n")}</Text>
        <Button href="https://example.test">{"Two\nlines"}</Button>
      </Document>
    );
    expect(plan.pages[1].parts).toHaveLength(1);
    expect(plan.pages[1].parts[0]).toMatchObject({ path: "root.children[1]", first: true, last: true });
  });

  it("keeps a Row of Columns that fits on a page together: it goes on to the next page whole, with its heading", async () => {
    const { nodes } = await layoutDocument(
      <Document>
        {Array.from({ length: 30 }, (_, i) => (
          <Text key={i}>{`Paragraph ${i + 1}.`}</Text>
        ))}
        <Heading level={2}>Side by side</Heading>
        <Row style={{ gap: 16 }}>
          {[0, 1].map((n) => (
            <Column key={n}>
              {Array.from({ length: 10 }, (_, i) => (
                <Text key={i}>{sentences(3, `column ${n + 1}'s paragraph ${i + 1}`)}</Text>
              ))}
            </Column>
          ))}
        </Row>
      </Document>
    );
    const row = nodes.filter((node) => node.path === "root.children[31]");
    expect(row.map((node) => [node.page, node.part, node.cut])).toEqual([[2, 0, undefined]]);
    expect(nodes.find((node) => node.path === "root.children[30]")!.page).toBe(2);
  });

  it("goes on from a Document.Page to pages with its background, then the next page starts", async () => {
    const { pages, nodes } = await layoutDocument(
      <Document>
        <Document.Page style={{ backgroundColor: "#fef3c7" }}>
          {Array.from({ length: 60 }, (_, i) => (
            <Text key={i}>Line {i + 1}</Text>
          ))}
        </Document.Page>
        <Document.Page>
          <Text>Back page</Text>
        </Document.Page>
      </Document>
    );
    expect(pages).toHaveLength(3);
    expect(nodes.find((node) => node.path === "root.children[1].children[0]")?.page).toBe(3);
    const { pdf } = await renderPdf(
      <Document>
        <Document.Page style={{ backgroundColor: "#fef3c7" }}>
          {Array.from({ length: 60 }, (_, i) => (
            <Text key={i}>Line {i + 1}</Text>
          ))}
        </Document.Page>
      </Document>
    );
    // The page's background, as its fill color (0.996 0.953 0.78), on both pages it goes on.
    const document = await getDocument({ data: pdf.slice(), verbosity: 0 }).promise;
    for (let n = 1; n <= document.numPages; n++) {
      const { argsArray } = await (await document.getPage(n)).getOperatorList();
      expect(JSON.stringify(argsArray)).toMatch(/"#fef3c7"|\[254,243,199\]|0\.99[0-9]*,0\.95[0-9]*,0\.78/);
    }
  });

  it("numbers each page's footer for the pages there are", async () => {
    const { pdf } = await renderPdf(
      <Document>
        <PageFooter>
          <Text>
            Page <PageNumber /> of <PageNumber total />
          </Text>
        </PageFooter>
        <Text>{sentences(300, "a report")}</Text>
      </Document>
    );
    const pages = await words(pdf);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.map((page) => /Page (\d+) of (\d+)$/.exec(page)?.slice(1).join("/"))).toEqual(pages.map((_, i) => `${i + 1}/${pages.length}`));
  });

  it("draws a plan only for the Document it was made from: one made before an edit is set aside, with a warning", async () => {
    const report = (typed: string) => (
      <Document>
        {Array.from({ length: 40 }, (_, i) => (
          <Text key={i}>{sentences(10, `paragraph ${i}${i === 3 ? typed : ""}`)}</Text>
        ))}
      </Document>
    );
    const { plan } = await paginate(report(""));
    expect(plan.pages.length).toBeGreaterThan(1);
    expect(plan.design).toMatch(/^[0-9a-f]{16}$/);
    // The same Document: its plan's pages, nothing said.
    const same = await render(report(""), { plan });
    expect(same.diagnostics.map((d) => d.code)).not.toContain("render/plan");
    expect(same.body.match(/<section /g)).toHaveLength(plan.pages.length);
    // Edited since: its pages as written (one), and a warning.
    const edited = await render(report(" typed"), { plan });
    expect(edited.diagnostics.map((d) => [d.code, d.severity])).toContainEqual(["render/plan", "warning"]);
    expect(edited.body.match(/<section /g)).toHaveLength(1);
    // Its text styles changed from above (written right to left, then aligned left): another Document.
    const rtl = (style?: { textAlign: "left" }) => (
      <Document dir="rtl" style={style}>
        {Array.from({ length: 60 }, (_, i) => (
          <Text key={i}>Report entry {i + 1}</Text>
        ))}
      </Document>
    );
    const { plan: before } = await paginate(rtl());
    expect((await render(rtl({ textAlign: "left" }), { plan: before })).diagnostics.map((d) => d.code)).toContain("render/plan");
    // A plan that doesn't say which Document it was made from: set aside too, with a warning.
    const { design, ...older } = plan;
    expect(design).toBeDefined();
    const unsaid = await render(report(""), { plan: older });
    expect(unsaid.diagnostics.map((d) => [d.code, d.severity])).toContainEqual(["render/plan", "warning"]);
    expect(unsaid.body.match(/<section /g)).toHaveLength(1);
    // Something that isn't a plan: an error that says what to give.
    for (const wrong of [{}, { pages: [{}] }, { pages: [{ from: 0, parts: [{ path: "root.children[0]" }] }] }]) {
      await expect(render(report(""), { plan: wrong as never }), JSON.stringify(wrong)).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: "render/plan", severity: "error" })] });
    }
  });

  it("numbers a page number in the content on the page it goes on to, in the PDF and the print HTML alike", async () => {
    const design = (
      <Document size="A5">
        <PageFooter>
          <Text>
            Footer <PageNumber /> of <PageNumber total />
          </Text>
        </PageFooter>
        {Array.from({ length: 40 }, (_, i) => (
          <Text key={i}>Body row {i + 1}</Text>
        ))}
        <Text>
          Body page <PageNumber /> of <PageNumber total />
        </Text>
      </Document>
    );
    const { pdf, plan } = await renderPdf(design);
    expect(plan.pages).toHaveLength(2);
    const pages = await words(pdf);
    expect(pages[1]).toContain("Body page 2 of 2");
    expect(pages[1]).toContain("Footer 2 of 2");
    const { html } = await render(design, { plan });
    expect(html.replace(/<[^>]+>/g, "")).toContain("Body page 2 of 2");
  });

  it("measures a page number in the content as wide as it's drawn when its count grows a digit, so its line isn't cut off", async () => {
    // "Total 1" fits its width; "Total 10" wraps: a line more than it was measured with, under the room's foot.
    const design = (
      <Document size="A5" margin={{ top: 300, bottom: 300, left: 48, right: 48 }}>
        {Array.from({ length: 7 }, (_, i) => (
          <Text key={i}>Opening record {i + 1}</Text>
        ))}
        <Text id="total" style={{ width: 68, fontFamily: "Courier" }}>
          Total <PageNumber total />
        </Text>
        {Array.from({ length: 75 }, (_, i) => (
          <Text key={i}>Closing record {i + 1}</Text>
        ))}
      </Document>
    );
    const layout = await layoutDocument(design);
    expect(layout.pages.length).toBeGreaterThanOrEqual(10);
    const total = layout.nodes.find(({ id }) => id === "total")!;
    expect(total.lines).toBe(2);
    expect(layout.nodes.filter((node) => node.cut)).toEqual([]);
    const { pdf, plan } = await renderPdf(design);
    expect((await words(pdf))[total.page - 1]).toContain(`Total ${layout.pages.length}`);
    // Measured with the numbers it's drawn with (its page, and the count): the plan says so, for the print HTML to cut
    // its text by; the same without drawing.
    expect(plan.numbered).toEqual({ [total.path]: { number: total.page, total: plan.pages.length } });
    expect((await paginate(design)).plan).toEqual(plan);
  });

  it("measures a page number in the content as wide as it's drawn, its figure wider though its digits are as many", async () => {
    // In Inter, "Page 1" fits 50px; "Page 4", a wider figure, wraps: measured as drawn, it goes on whole, not cut off.
    const fonts = [{ family: "Inter", src: readFileSync(new URL("../../../../templates/_assets/fonts/Inter-400.ttf", import.meta.url)) }];
    const row = { fontSize: 16, lineHeight: 1.5 };
    const design = (
      <Document size="A5" margin={{ top: 300, bottom: 300, left: 48, right: 48 }}>
        {Array.from({ length: 31 }, (_, i) => (
          <Text key={i} style={row}>
            Record {i + 1}
          </Text>
        ))}
        <Text id="numbered" style={{ ...row, fontFamily: "Inter", width: 50 }}>
          Page <PageNumber />
        </Text>
      </Document>
    );
    const drawn = await layoutDocument(design, { fonts });
    expect(drawn.pages.length).toBeGreaterThan(3);
    expect(drawn.nodes.find((node) => node.id === "numbered")!.cut).toBeUndefined();
    expect((await paginate(design, { fonts })).plan).toEqual((await createPaginator({ fonts })).paginate(design).plan);
  });

  it("measures a page number in a list item beside a list in it as it's drawn, so the list goes on whole", async () => {
    const design = (
      <Document size="A5" margin={{ top: 300, bottom: 300, left: 48, right: 48 }}>
        {Array.from({ length: 6 }, (_, i) => (
          <Text key={i}>Opening record {i + 1}</Text>
        ))}
        <List id="numbered-list" style={{ width: 92, fontFamily: "Courier" }}>
          <ListItem>
            Total <PageNumber total />
            <List>
              <ListItem>OK</ListItem>
            </List>
          </ListItem>
        </List>
        {Array.from({ length: 75 }, (_, i) => (
          <Text key={i}>Closing record {i + 1}</Text>
        ))}
      </Document>
    );
    const layout = await layoutDocument(design);
    expect(layout.pages.length).toBeGreaterThanOrEqual(10);
    expect(layout.nodes.filter((node) => node.cut)).toEqual([]);
    expect(layout.nodes.find((node) => node.id === "numbered-list")?.page).toBe(2);
    const { plan } = await renderPdf(design);
    expect((await createPaginator()).paginate(design).plan).toEqual(plan);
    expect((await paginate(design)).plan).toEqual(plan);
  });

  it("plans the same pages and hashes from every entry point where page numbers grow a digit", async () => {
    const design = (
      <Document size="A5">
        <PageFooter>
          <Text style={{ width: 68, fontFamily: "Courier" }}>
            Total <PageNumber total />
          </Text>
        </PageFooter>
        {Array.from({ length: 270 }, (_, i) => (
          <Text key={i}>Record {i + 1}</Text>
        ))}
        <Text style={{ width: 68, fontFamily: "Courier" }}>
          Page <PageNumber /> of <PageNumber total />
        </Text>
      </Document>
    );
    const { plan } = await renderPdf(design);
    expect(plan.pages.length).toBeGreaterThanOrEqual(10);
    const paginator = await createPaginator();
    for (const other of [(await paginate(design)).plan, paginator.paginate(design).plan, paginator.paginate(design, { diagnostics: false }).plan, paginator.paginate(design, { diagnostics: false, layout: { pages: [3] }, svg: { pages: [3] } }).plan]) expect(other).toEqual(plan);
  });

  it("measures a footer as tall as it's drawn when its count of pages grows a digit, so nothing above it is cut off", async () => {
    // "Total 1" fits the footer's width; "Total 10" wraps, so every page's footer is a line taller than it was measured.
    const design = (
      <Document size="A5">
        <PageFooter>
          <Text style={{ width: 68, fontFamily: "Courier" }}>
            Total <PageNumber total />
          </Text>
        </PageFooter>
        {Array.from({ length: 270 }, (_, i) => (
          <Text key={i}>Record {i + 1}</Text>
        ))}
      </Document>
    );
    const layout = await layoutDocument(design);
    expect(layout.pages.length).toBeGreaterThanOrEqual(10);
    expect(layout.nodes.filter((node) => node.cut)).toEqual([]);
    // Every record on a page, once, and the same plan without drawing.
    const { plan } = await renderPdf(design);
    expect(plan.pages.flatMap((page) => page.parts.map((part) => part.path))).toHaveLength(270);
    expect((await paginate(design)).plan).toEqual(plan);
    const paginator = await createPaginator();
    expect(paginator.paginate(design, { diagnostics: false }).plan).toEqual(plan);
  });

  it("says a paginator's font file can't be read where a Document has text in it, and paginates one that hasn't", async () => {
    const paginator = await createPaginator({ fonts: [{ family: "Broken", src: new TextEncoder().encode("not a font file") }] });
    const page = (fontFamily?: string) => (
      <Document style={{ fontFamily }}>
        <Text>Hello</Text>
      </Document>
    );
    let found: unknown;
    try {
      paginator.paginate(page("Broken"));
    } catch (error) {
      found = error;
    }
    expect(found).toMatchObject({ name: "ElementsError", diagnostics: [{ code: "pdf/measure", severity: "error", message: expect.stringContaining("file can't be read") }] });
    expect(paginator.paginate(page()).plan.pages).toHaveLength(1);
  });

  it("plans the pages renderPdf() draws where paginate() has to draw to measure: its count of pages growing a digit, its footer a line taller for it", async () => {
    // Text that wraps over a Layer is measured by drawing. "Total 1" fits the footer's width; "Total 10" wraps.
    const design = (
      <Document size="A5">
        <PageFooter>
          <Text style={{ width: 68, fontFamily: "Courier" }}>
            Total <PageNumber total />
          </Text>
        </PageFooter>
        <Layer>
          <Text>Under the layer, a line that is long enough to wrap onto a second one on a page this narrow.</Text>
          <Text style={{ textAlign: "center" }}>Over the layer, a line that is long enough to wrap onto a second one on a page this narrow.</Text>
        </Layer>
        {Array.from({ length: 270 }, (_, i) => (
          <Text key={i}>Record {i + 1}</Text>
        ))}
        <Text>
          Page <PageNumber /> of <PageNumber total />
        </Text>
      </Document>
    );
    expect((await createPaginator()).paginate(design).diagnostics.map(({ code }) => code)).toContain("pdf/measure");
    const { plan, diagnostics } = await paginate(design);
    expect(plan.pages.length).toBeGreaterThanOrEqual(10);
    expect(diagnostics).toEqual([]);
    expect(plan).toEqual((await renderPdf(design)).plan);
    // Nothing above the taller footer is cut off.
    expect((await layoutDocument(design)).nodes.filter((node) => node.cut)).toEqual([]);
  });

  it("is planned the same without drawing where an image is sized by its file: a video's thumbnail", async () => {
    const thumbnail = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const design = (
      <Document size="A5">
        <Video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" thumbnail={{ src: thumbnail, width: 1, height: 1 }} style={{ width: 300 }} />
        {Array.from({ length: 24 }, (_, i) => (
          <Text key={i}>Details row {i + 1}</Text>
        ))}
      </Document>
    );
    const drawn = await renderPdf(design);
    expect(drawn.plan.pages).toHaveLength(2);
    expect((await paginate(design)).plan).toEqual(drawn.plan);
  });

  it("measures a table's footer row with its page number as drawn on each page it's on, so it isn't cut off where it grows a digit", async () => {
    // A footer row drawn at the foot of each page the table goes on to: "Page 1" fits its cell, "Page 10" wraps, a line
    // taller than the row measured with page 1's number, on a page full with it.
    const design = (
      <Document size="A5" margin={{ top: 300, bottom: 300, left: 48, right: 48 }}>
        <Table style={{ width: 62, fontFamily: "Courier" }}>
          {Array.from({ length: 11 }, (_, i) => (
            <TableRow key={i} style={{ height: i === 10 ? 120 : 168 }}>
              <TableCell>{`Row ${i + 1}`}</TableCell>
            </TableRow>
          ))}
          <TableRow footer>
            <TableCell id="numbered-footer">
              Page <PageNumber />
            </TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    const layout = await layoutDocument(design);
    expect(layout.pages.length).toBeGreaterThanOrEqual(10);
    expect(layout.nodes.filter((node) => node.cut)).toEqual([]);
    const { pdf, plan } = await renderPdf(design);
    expect((await words(pdf)).join(" ").match(/Row \d+/g)).toHaveLength(11);
    expect((await paginate(design)).plan).toEqual(plan);
  });

  it("draws every paragraph on a page in the print HTML on its PDF's lines, not only the one that splits: a browser can't wrap one to a line more", async () => {
    const design = (
      <Document size="A5">
        {Array.from({ length: 10 }, (_, i) => (
          <Text key={i}>{sentences(12, `paragraph ${i + 1}`)}</Text>
        ))}
      </Document>
    );
    const { pdf, plan } = await renderPdf(design);
    expect(plan.pages.length).toBeGreaterThan(1);
    // Each page's lines in the PDF, by their baselines, and in the print HTML, each on a line of its own that doesn't wrap.
    const document = await getDocument({ data: pdf.slice(), useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
    const pdfLines: string[][] = [];
    for (let n = 1; n <= document.numPages; n++) {
      const items = (await (await document.getPage(n)).getTextContent()).items.filter((item): item is { str: string; transform: number[] } & typeof item => "str" in item && item.str.trim() !== "");
      const rows = new Map<number, string>();
      for (const item of items) rows.set(Math.round(item.transform[5]), (rows.get(Math.round(item.transform[5])) ?? "") + item.str);
      pdfLines.push([...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, row]) => row.replace(/\s+/g, "")));
    }
    const { body } = await render(design, { plan });
    const htmlLines = body.match(/<section [\s\S]*?<\/section>/g)!.map((page) => [...page.matchAll(/<span style="display:block[^"]*">([\s\S]*?)<\/span>/g)].map((line) => line[1].replace(/<[^>]+>/g, "").replace(/\s+/g, "")));
    expect(htmlLines).toEqual(pdfLines);
  });

  it("draws a merge tag the PDF breaks between lines once in the print HTML, on the first of them, with no hyphen", async () => {
    const tag = "{{customer_account_reference_number}}";
    const design = (
      <Document>
        <Text style={{ width: 120 }}>
          Account <MergeTag name="customer_account_reference_number" /> verified.
        </Text>
      </Document>
    );
    const { plan } = await renderPdf(design);
    expect(plan.pages[0].parts[0].lines!.length).toBeGreaterThanOrEqual(3);
    const { body } = await render(design, { plan });
    expect(body.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()).toBe(`Account ${tag} verified.`);
  });

  it("keeps an SVG in a line of text one character of it, so the print HTML's pages have the PDF's words", async () => {
    const src = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==";
    const design = (
      <Document size="A5">
        <Text>
          <Image src={{ src, width: 16, height: 16 }} alt="An inline icon" /> {Array.from({ length: 115 }, (_, i) => `The report entry ${i + 1} continues onto another page. `).join("")}
          THE-END
        </Text>
      </Document>
    );
    const { plan, pdf } = await renderPdf(design);
    expect(plan.pages.length).toBeGreaterThan(1);
    const pdfPages = await words(pdf);
    const { body } = await render(design, { plan });
    const htmlPages = body.match(/<section [\s\S]*?<\/section>/g)!.map((page) => page.replace(/<[^>]+>/g, "").replace(/\s/g, ""));
    expect(htmlPages).toEqual(pdfPages.map((page) => page.replace(/\s/g, "")));
  });

  it("splits a paragraph of fewer than four lines taller than its page as it fits, and keeps one that fits a page whole", async () => {
    // Lines 330px tall (220px text at 1.5): two to a page of A5. Three don't fit on one, and four go on two and two.
    const tall = (count: number) => (
      <Document size="A5">
        <Text style={{ fontSize: 220, lineHeight: 1.5 }}>{Array.from({ length: count }, (_, i) => `N${i + 1}`).join("\n")}</Text>
      </Document>
    );
    for (const count of [2, 3, 4]) {
      const { pdf, diagnostics } = await renderPdf(tall(count));
      expect(diagnostics, `${count} lines`).toEqual([]);
      expect((await words(pdf)).join(" "), `${count} lines`).toBe(Array.from({ length: count }, (_, i) => `N${i + 1}`).join(" "));
    }
    // Three lines after 27 on A5: they don't all fit below them, and go on to the next page together, not one alone.
    const { pdf, diagnostics } = await renderPdf(
      <Document size="A5">
        <Text>{Array.from({ length: 27 }, (_, i) => `Line ${i + 1}`).join("\n")}</Text>
        <Text>{"Short one\nShort two\nShort three"}</Text>
      </Document>
    );
    expect(diagnostics).toEqual([]);
    const pages = await words(pdf);
    expect(pages).toHaveLength(2);
    expect(pages[1]).toBe("Short one Short two Short three");
  });

  it("splits a paragraph of fewer than four lines that fits a page but not below its Section's padding there", async () => {
    // Lines of 225px: three fit on A5 (698px of room), not below a Section's 215px of padding.
    for (const count of [1, 2, 3, 4]) {
      const { pdf, plan, diagnostics } = await renderPdf(
        <Document size="A5">
          <Section style={{ padding: { top: 215 } }}>
            <Text style={{ fontSize: 150, lineHeight: 1.5 }}>{Array.from({ length: count }, (_, i) => `N${i + 1}`).join("\n")}</Text>
          </Section>
        </Document>
      );
      expect(diagnostics, `${count} lines`).toEqual([]);
      expect(plan.pages, `${count} lines`).toHaveLength(count < 3 ? 1 : 2);
      expect((await words(pdf)).join(" "), `${count} lines`).toBe(Array.from({ length: count }, (_, i) => `N${i + 1}`).join(" "));
    }
    // Under something else on its page, it still goes on to the next whole.
    const { pdf } = await renderPdf(
      <Document size="A5">
        <Text style={{ fontSize: 100 }}>Above</Text>
        <Text style={{ fontSize: 150, lineHeight: 1.5 }}>{"N1\nN2\nN3"}</Text>
      </Document>
    );
    expect((await words(pdf))[1]).toBe("N1 N2 N3");
  });

  it("goes on with a line a page where not even one fits, and says what's cut off", async () => {
    const design = (
      <Document size="A5" margin={{ top: 390, bottom: 390, left: 48, right: 48 }}>
        <Text>{Array.from({ length: 5 }, (_, i) => `Record ${i + 1}`).join("\n")}</Text>
      </Document>
    );
    const { plan, diagnostics } = await renderPdf(design);
    expect(plan.pages).toHaveLength(5);
    expect(diagnostics.map(({ code }) => code)).toContain("document/overflow");
    expect((await paginate(design)).plan).toEqual(plan);
  });
});

describe("a Document longer than a page, checked without rendering it", () => {
  const codes = (diagnostics: Array<{ code: string }>) => diagnostics.map(({ code }) => code);
  const rows = (
    <Table>
      <TableRow header>
        <TableCell>Item</TableCell>
      </TableRow>
      {Array.from({ length: 120 }, (_, i) => (
        <TableRow key={i}>
          <TableCell>Row {i + 1}</TableCell>
        </TableRow>
      ))}
    </Table>
  );

  it("isn't said to be cut off where its PDF goes on with all of it: only by render() without a plan, whose HTML is", async () => {
    for (const body of [
      rows,
      <Text>{sentences(200, "one long paragraph")}</Text>,
      <List>
        {Array.from({ length: 80 }, (_, i) => (
          <ListItem key={i}>Item {i + 1}</ListItem>
        ))}
      </List>,
      <Row>
        <Column>
          <Text>{sentences(120, "the left column")}</Text>
        </Column>
        <Column>{rows}</Column>
      </Row>,
      <Section>{rows}</Section>,
    ]) {
      const design = <Document>{body}</Document>;
      const { plan, diagnostics } = await renderPdf(design);
      expect(plan.pages.length).toBeGreaterThan(1);
      expect(codes(diagnostics)).not.toContain("document/overflow");
      expect(validate(design)).toEqual({ valid: true, diagnostics: [] });
      const plain = (await render(design)).diagnostics.filter(({ code }) => code === "document/overflow");
      expect(plain).toHaveLength(1);
      expect(plain[0].message).toMatch(/^Page 1's content looks about \d+% as tall as its room \(an estimate: text isn't measured yet\), and print HTML drawn without a plan doesn't go on to the next page/);
      expect(codes((await render(design, { plan })).diagnostics)).not.toContain("document/overflow");
    }
  });

  it("is said to be cut off at a block that stays whole and looks taller than a page, as its PDF cuts it", async () => {
    const long = sentences(220, "a block that stays whole");
    for (const [design, path] of [
      [<List><ListItem>Short</ListItem><ListItem>{long}</ListItem></List>, "root.children[0].children[1]"],
      [<Table><TableRow><TableCell>{long}</TableCell></TableRow></Table>, "root.children[0].children[0]"],
      [<Row style={{ alignItems: "center" }}><Column><Text>{long}</Text></Column></Row>, "root.children[0]"],
      [<Row><Column><Row style={{ alignItems: "center" }}><Column><Text>{long}</Text></Column></Row></Column></Row>, "root.children[0].children[0].children[0]"],
    ] as const) {
      const document = <Document>{design}</Document>;
      const said = validate(document).diagnostics.filter(({ code }) => code === "document/overflow");
      expect(said.map((d) => d.path)).toEqual([path]);
      expect(said[0].message).toMatch(/^This \w+ looks about \d+% as tall as a page's room \(an estimate: text isn't measured yet\), and it stays whole: it can't go on to the next page\. What doesn't fit is cut off$/);
      expect(codes((await renderPdf(document)).diagnostics)).toContain("document/overflow");
    }
  });

  it("is said to be cut off where its header, its footer and its margins leave it no room, or next to none, as its PDF cuts it", async () => {
    // A5's 793.7px, less margins of 48: a header and a footer each a line of 24 and its padding. 4px left, then none.
    for (const padding of [322.85, 400]) {
      const design = (body: ReactElement | null) => (
        <Document size="A5">
          <PageHeader style={{ padding: { bottom: padding } }}>
            <Text>Header</Text>
          </PageHeader>
          {body}
          <PageFooter style={{ padding: { top: padding } }}>
            <Text>Footer</Text>
          </PageFooter>
        </Document>
      );
      const document = design(<Text>Amount due: $200</Text>);
      const said = (diagnostics: Array<{ code: string; path: string; message: string }>) => diagnostics.filter(({ code }) => code === "document/overflow");
      expect(codes((await renderPdf(document)).diagnostics), `${padding}px`).toEqual(["document/overflow"]);
      for (const found of [said(validate(document).diagnostics), said((await render(document)).diagnostics)]) {
        expect(found, `${padding}px`).toHaveLength(1);
        expect(found[0].path).toBe("root.children[1]");
        expect(found[0].message).toMatch(/^Page 1's margins, header and footer look as tall as the page \(an estimate: text isn't measured yet\), so its content has no room and is cut off/);
      }
      // Nothing is cut off where there's nothing between them.
      expect(codes(validate(design(null)).diagnostics), `${padding}px, no content`).not.toContain("document/overflow");
    }
  });

  it("isn't said to have no room where its header only looks tall: a word in many Spans, small text in large, pictures in a line", async () => {
    const picture = (width: number, height: number) => <Image src={{ src: png(width, height), width, height }} alt="" />;
    const headers: Record<string, ReactElement> = {
      "a Span for each letter": (
        <Text style={{ fontSize: 48, lineHeight: 1.5 }}>
          {Array.from("RAINBOW", (letter, i) => (
            <Span key={i} style={{ color: i % 2 ? "#dd2222" : "#2288dd" }}>
              {letter}
            </Span>
          ))}
        </Text>
      ),
      "small Spans in a large Text": (
        <Text style={{ fontSize: 48, lineHeight: 2 }}>
          <Span style={{ fontSize: 9 }}>{sentences(6, "the small print")}</Span>
        </Text>
      ),
      "narrow letters": <Text style={{ fontSize: 40 }}>{"illicit ill till ".repeat(20).trimEnd()}</Text>,
      "pictures in a line of text": (
        <Text>
          {picture(60, 100)} {picture(60, 100)} {picture(60, 100)} {picture(60, 100)} {picture(60, 100)}
        </Text>
      ),
    };
    for (const [name, header] of Object.entries(headers)) {
      const design = (bottom: number) => (
        <Document size="A5" orientation="landscape">
          <PageHeader style={{ padding: { bottom } }}>{header}</PageHeader>
          <Text>Amount due: $200</Text>
        </Document>
      );
      const room = async (bottom: number) => (({ top, bottom }) => bottom - top)((await layoutDocument(design(bottom))).pages[0].room);
      // As tall as leaves 30px for its line of 24: none of it is cut off.
      const tight = design(Math.floor((await room(0)) - 30));
      expect(codes((await renderPdf(tight)).diagnostics), name).not.toContain("document/overflow");
      expect(codes(validate(tight).diagnostics), name).not.toContain("document/overflow");
    }
    // So a template that requires it accepts one.
    const Statement = template({
      id: "acme.Statement",
      version: "1.0.0",
      label: "Statement",
      root: "Document",
      fields: { body: prop.text({ label: "Body" }) },
      rules: { require: { core: ["document/overflow"] } },
      example: { body: "Amount due: $200" },
      render: ({ body }) => (
        <Document size="A5" orientation="landscape">
          <PageHeader>{headers["a Span for each letter"]}</PageHeader>
          <Text field="body">{body}</Text>
        </Document>
      ),
    });
    expect(Statement.check({ body: "Amount due: $200" }).valid).toBe(true);
  });

  it("is accepted by a template that requires document/overflow, and drawn on the pages it takes; a block that can't go on is refused", async () => {
    const Report = template({
      id: "acme.Report",
      version: "1.0.0",
      label: "Report",
      root: "Document",
      fields: { body: prop.text({ label: "Body" }), note: prop.text({ label: "Note" }) },
      rules: { require: { core: ["document/overflow"] } },
      example: { body: "The report.", note: "A note." },
      render: (v) => (
        <Document>
          <Text field="body">{v.body}</Text>
          <List>
            <ListItem field="note">{v.note}</ListItem>
          </List>
        </Document>
      ),
    });
    const R = Report as unknown as (props: { body: string; note: string }) => ReactElement;
    const long = sentences(200, "the report");
    expect(Report.check({ body: long, note: "Short" })).toMatchObject({ valid: true });
    expect((await renderPdf(<R body={long} note="Short" />)).plan.pages.length).toBeGreaterThan(1);
    const refused = Report.check({ body: "Short", note: long });
    expect(refused.valid).toBe(false);
    expect(refused.diagnostics.find(({ code }) => code === "document/overflow")).toMatchObject({ severity: "error" });
  });
});

describe("a Document's content at a page's edge", () => {
  it("plans an empty box taller than a page: a stretched empty Column beside 80 lines, a Section of padding only", async () => {
    const stretched = (
      <Document>
        <Row style={{ alignItems: "stretch" }}>
          <Column style={{ width: 200 }} />
          <Column style={{ width: 300 }}>
            {Array.from({ length: 80 }, (_, i) => (
              <Text key={i}>Line {i + 1}</Text>
            ))}
          </Column>
        </Row>
      </Document>
    );
    const padded = (
      <Document>
        <Section style={{ padding: 600 }} />
      </Document>
    );
    // The Row goes on by its columns: the lines on two pages, the empty Column's background with them.
    const rows = await renderPdf(stretched);
    expect(rows.plan.pages).toHaveLength(2);
    expect((await words(rows.pdf)).join(" ").match(/Line \d+/g)).toHaveLength(80);
    expect((await paginate(stretched)).plan).toEqual(rows.plan);
    // A box with nothing in it can't split: one page, cut off, and said.
    const section = await renderPdf(padded);
    expect(section.plan.pages).toHaveLength(1);
    expect(section.diagnostics.map(({ code }) => code)).toContain("document/overflow");
    expect((await paginate(padded)).plan).toEqual(section.plan);
  });

  it("splits a paragraph with a top border inside its page: its lines below the border, none past the room", async () => {
    const text = sentences(200, "one long paragraph");
    const design = (
      <Document>
        <Text style={{ border: { top: { width: 60, style: "solid", color: "#000000" } } }}>{text}</Text>
      </Document>
    );
    const { pdf, diagnostics } = await renderPdf(design);
    expect(diagnostics).toEqual([]);
    expect((await words(pdf)).join(" ")).toBe(text);
    const { nodes, pages } = await layoutDocument(design);
    expect(nodes.map(({ page, cut }) => ({ page, cut }))).toEqual([
      { page: 1, cut: undefined },
      { page: 2, cut: undefined },
    ]);
    expect(nodes[0].y + nodes[0].height).toBeLessThanOrEqual(pages[0].room.bottom + 0.5);
  });

  it("says nothing is cut off where content ends under half a px past its page's room, and still says it past that", async () => {
    // An A4 page's room is 1026.52px tall (1122.52 less 48 on each side): a box of 1026.75 ends 0.23px past it, as a
    // template's whole px can (a certificate's).
    const box = (height: number) => (
      <Document>
        <Column style={{ height }} />
      </Document>
    );
    const over = async (height: number) => (await renderPdf(box(height))).diagnostics.filter(({ code }) => code === "document/overflow").length;
    expect(await over(1026.75)).toBe(0);
    expect(await over(1028)).toBe(1);
  });

  it("keeps a one-page Document on its page where only empty room is past its foot: a line's space, a Section's padding, an empty Text", async () => {
    // A4's room is 1,026.5px: 1,008.5px above the last block.
    const page = (last: ReactElement, before = 1008.5) => (
      <Document>
        <Column style={{ height: before }}>
          <Text>Above</Text>
        </Column>
        {last}
      </Document>
    );
    const kept: Array<[string, ReactElement]> = [
      // Its words end at the foot of the room, its line 6px past it.
      ["a line's space", page(<Text>The end</Text>)],
      ["a Section's padding", page(<Section style={{ padding: { bottom: 40 }, backgroundColor: "#eeeeee" }}><Text style={{ fontSize: 10, lineHeight: 1.2 }}>The end</Text></Section>)],
      ["an empty Text", page(<Text />)],
      ["a clear fill", page(<Text style={{ padding: { bottom: 40 }, backgroundColor: "transparent" }} />)],
      ["a see-through fill and border", page(<Text style={{ padding: { bottom: 40 }, backgroundColor: "#00000000", border: { left: { width: 2, style: "solid", color: "rgba(0, 0, 0, 0)" } } }} />)],
      ["a spacer", page(<Column style={{ height: 300 }} />)],
    ];
    for (const [what, design] of kept) {
      const { pdf, plan, diagnostics } = await renderPdf(design);
      expect(plan.pages, what).toHaveLength(1);
      expect((await words(pdf))[0], what).toMatch(what.includes("line") || what.includes("padding") ? /^Above The end$/ : /^Above$/);
      if (what !== "a spacer") expect(diagnostics, what).toEqual([]);
      expect((await paginate(design)).plan, what).toEqual(plan);
    }
    // What's seen past it still goes on: words, a border under them, a Button's fill, a Text's and a Heading's.
    for (const last of [
      <Text key="a" style={{ fontSize: 40 }}>The end</Text>,
      <Section key="b" style={{ padding: { bottom: 40 }, border: { bottom: { width: 2, style: "solid", color: "#000000" } } }}><Text style={{ fontSize: 10, lineHeight: 1.2 }}>The end</Text></Section>,
      <Button key="c" href="https://example.test" style={{ padding: { bottom: 40 }, backgroundColor: "#000000", fontSize: 10, lineHeight: 1.2 }}>The end</Button>,
      <Text key="d" style={{ padding: { bottom: 40 }, backgroundColor: "#eeeeee", fontSize: 10, lineHeight: 1.2 }}>The end</Text>,
      <Heading key="e" style={{ padding: { bottom: 40 }, backgroundColor: "#eeeeee", fontSize: 10, lineHeight: 1.2 }}>The end</Heading>,
      <Text key="f" style={{ padding: { bottom: 40 }, border: { left: { width: 2, style: "solid", color: "#000000" } }, fontSize: 10, lineHeight: 1.2 }}>The end</Text>,
    ])
      expect((await paginate(page(last))).plan.pages).toHaveLength(2);
  });

  it("adds no blank page for what's empty at the end of a Document that goes on", async () => {
    const lines = Array.from({ length: 84 }, (_, i) => <Text key={i}>{`Line ${i + 1}`}</Text>);
    for (const last of [<Text key="empty" />, <Column key="spacer" style={{ height: 200 }} />]) {
      const { plan, pdf } = await renderPdf(<Document>{[...lines, last]}</Document>);
      expect(plan.pages).toHaveLength(2);
      expect((await words(pdf)).every(Boolean)).toBe(true);
    }
  });

  it("keeps a full page that ends a hair past its room whole, whatever the pages after it do", async () => {
    // A cover of 823px and 300px on A4 (1,122.52px).
    const cover = (more: number) => (
      <Document margin={0}>
        <Column style={{ height: 823, backgroundColor: "#eeeeee" }}>
          <Text>Cover</Text>
        </Column>
        <Column style={{ height: 300, backgroundColor: "#333333" }}>
          <Text>Band</Text>
        </Column>
        <PageBreak />
        <Text>{sentences(more, "the body")}</Text>
      </Document>
    );
    for (const more of [5, 400]) {
      const { plan, pdf } = await renderPdf(cover(more));
      expect(plan.pages.length > 2).toBe(more === 400);
      expect((await words(pdf))[0]).toBe("Cover Band");
    }
  });

  it("fills its pages with a run of headings: one after another, in a Section, before a Text", async () => {
    const headings = Array.from({ length: 40 }, (_, i) => <Heading key={i} level={2}>{`Heading ${i + 1}`}</Heading>);
    for (const [content, after] of [
      [headings, false],
      [<Section key="s">{headings}</Section>, false],
      [[...headings, <Text key="t">After</Text>], true],
    ] as const) {
      const { pdf, plan } = await renderPdf(
        <Document>
          <Heading>Agenda</Heading>
          {content}
        </Document>
      );
      const pages = await words(pdf);
      expect(plan.pages.length).toBeLessThanOrEqual(3);
      expect(pages[0]).toMatch(/^Agenda Heading 1 .*Heading 15/);
      // The last heading still goes with the Text after it.
      if (after) expect(pages[pages.length - 1]).toMatch(/Heading 40 After$/);
    }
  });

  it("plans a Document that fits, give or take its engine's rounding, on the pages its PDF has", async () => {
    // Two Columns 0.23px taller together than an A4 page's room: the PDF draws both on its one page, as it always did.
    const design = (
      <Document>
        <Column style={{ height: 500 }}>
          <Text>First section</Text>
        </Column>
        <Column style={{ height: 526.75 }}>
          <Text>Second section</Text>
        </Column>
      </Document>
    );
    const { pdf, plan, diagnostics } = await renderPdf(design);
    expect(diagnostics).toEqual([]);
    expect(await words(pdf)).toEqual(["First section Second section"]);
    expect(plan.pages).toHaveLength(1);
    expect((await render(design, { plan })).html.match(/class="elements-page"/g)).toHaveLength(1);
  });
});

describe("a builder design's parts on each page", () => {
  /** A builder design of a Document that runs to several pages: a long text, a band of two columns, a long table. */
  const design = () =>
    JSON.parse(
      JSON.stringify(
        toDesign(
          <Document size="A5">
            <PageHeader><Text>Acme</Text></PageHeader>
            <Heading>Report</Heading>
            <Text>{sentences(60, "the introduction")}</Text>
            <Section style={{ backgroundColor: "#eeeeff" }}>
              <Row><Column><Text>Left</Text></Column><Column><Text>Right</Text></Column></Row>
            </Section>
            <Table>
              <TableRow header><TableCell>Item</TableCell><TableCell>Qty</TableCell></TableRow>
              {Array.from({ length: 40 }, (_, i) => (
                <TableRow key={i}><TableCell>Item {i + 1}</TableCell><TableCell>{i + 1}</TableCell></TableRow>
              ))}
            </Table>
            <PageBreak />
            <Text>After the break</Text>
            <PageFooter><Text>Thanks</Text></PageFooter>
          </Document>,
        ).design,
      ),
    );

  it("names a part of the design for every part of every page of the template read back", async () => {
    const { element, parts } = fromDesign(design(), { displayMode: "document" });
    const { plan } = await paginate(element);
    expect(plan.pages.length).toBeGreaterThan(3);
    const unnamed: string[] = [];
    const visit = (part: PlannedPart) => {
      if (!parts[part.path]) unnamed.push(part.path);
      part.children?.forEach(visit);
    };
    plan.pages.forEach((page) => page.parts.forEach(visit));
    expect(unnamed).toEqual([]);
  });

  it("lists each page's parts of the design in order, each once, and where each starts and ends", async () => {
    const { element, parts } = fromDesign(design(), { displayMode: "document" });
    const { plan } = await paginate(element);
    const pages = designPages(plan, parts);
    expect(pages).toHaveLength(plan.pages.length);
    const on = (at: string) => pages.flatMap((page, n) => page.filter((part) => part.at === at).map((part) => ({ n, first: part.first, last: part.last })));
    // The long text: its first part on one page, its last on the next.
    const text = on("rows[0].columns[0].contents[1]");
    expect(text).toEqual([{ n: 0, first: true, last: false }, { n: 1, first: false, last: true }]);
    expect(pages[0][1]).toEqual({ at: "rows[0].columns[0].contents[1]", id: "u_content_paragraph_1", first: true, last: false });
    // The band of two columns: the row, then each column, then its block.
    const band = pages.flatMap((page) => page.map((part) => part.at)).filter((at) => at.startsWith("rows[1]"));
    expect(band).toEqual(["rows[1]", "rows[1].columns[0]", "rows[1].columns[0].contents[0]", "rows[1].columns[1]", "rows[1].columns[1].contents[0]"]);
    // The table: started on its first page, ended on its last; its header on each; each row on one page, whole.
    const table = on("rows[2].columns[0].contents[0]");
    expect(table.length).toBeGreaterThan(1);
    expect(table.map(({ first, last }) => [first, last])).toEqual(table.map((_, i) => [i === 0, i === table.length - 1]));
    const header = on("rows[2].columns[0].contents[0].values.table.headers[0]");
    expect(header).toEqual(table.map(({ n }) => ({ n, first: true, last: true })));
    for (let i = 0; i < 40; i++) {
      const row = on(`rows[2].columns[0].contents[0].values.table.rows[${i}]`);
      expect(row).toHaveLength(1);
      expect(row[0]).toMatchObject({ first: true, last: true });
    }
    // After the page break, its own page; the header and footer are on every page, and listed on none.
    expect(pages[pages.length - 1]).toEqual([{ at: "rows[4].columns[0].contents[0]", id: "u_content_paragraph_4", first: true, last: true }]);
    expect(pages.flat().filter((part) => /^(headers|footers)/.test(part.at))).toEqual([]);
    pages.forEach((page) => expect(new Set(page.map((part) => part.at)).size).toBe(page.length));
  });

  it("starts and ends a part made of several nodes where its first starts and its last ends", async () => {
    const paragraphs = `<p>${sentences(160, "the first paragraph")}</p><p>${sentences(160, "the second paragraph")}</p>`;
    const single = (contents: Array<Record<string, unknown>>) => ({ body: { rows: [{ cells: [1], columns: [{ contents, values: {} }], values: {} }], values: {} } });
    // A text of two paragraphs, a node each, over three pages: it starts on the first and ends on the last.
    const text = fromDesign(single([{ type: "text", values: { _meta: { htmlID: "u_content_text_1" }, text: paragraphs } }]), { displayMode: "document" });
    const textPlan = (await paginate(text.element)).plan;
    const textPages = designPages(textPlan, text.parts);
    expect(textPages.length).toBeGreaterThan(2);
    expect(textPages.map((page) => page.map(({ first, last }) => ({ first, last })))).toEqual(textPages.map((_, i) => [{ first: i === 0, last: i === textPages.length - 1 }]));
    // The same with `parts` in another order (stored, or sent and sorted): each path's place says which comes first.
    const entries = Object.entries(text.parts);
    expect(designPages(textPlan, Object.fromEntries([...entries].reverse()))).toEqual(textPages);
    expect(designPages(textPlan, JSON.parse(JSON.stringify(Object.fromEntries([...entries].sort(([a], [b]) => (a < b ? -1 : 1))))))).toEqual(textPages);
    // A row with a band, split by a page break in its column: a band each side, the row's and its column's parts.
    const { design } = toDesign(<Document size="A5"><Text>Before</Text><Text>After</Text></Document>);
    const row = (design.body as any).rows[0];
    row.values.backgroundColor = "#eeeeff";
    row.columns[0].values.backgroundColor = "#ffeeee";
    row.columns[0].contents.splice(1, 0, { type: "page_break", values: {} });
    const band = fromDesign(design, { displayMode: "document" });
    const bandPages = designPages((await paginate(band.element)).plan, band.parts);
    expect(bandPages.map((page) => page.filter((part) => !part.at.includes("contents")).map(({ at, first, last }) => ({ at, first, last })))).toEqual([
      [{ at: "rows[0]", first: true, last: false }, { at: "rows[0].columns[0]", first: true, last: false }],
      [{ at: "rows[0]", first: false, last: true }, { at: "rows[0].columns[0]", first: false, last: true }],
    ]);
  });

  it("lists a row's column on the pages it has something on: not on one after it ends, as its row goes on", async () => {
    const { design } = toDesign(
      <Document size="A5">
        <Row>
          <Column><Text>Short</Text></Column>
          <Column><Text>{sentences(160, "the long column")}</Text></Column>
        </Row>
      </Document>,
    );
    const { element, parts } = fromDesign(design, { displayMode: "document" });
    const pages = designPages((await paginate(element)).plan, parts);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0].map((part) => part.at)).toEqual(["rows[0]", "rows[0].columns[0]", "rows[0].columns[0].contents[0]", "rows[0].columns[1]", "rows[0].columns[1].contents[0]"]);
    expect(pages[1]).toEqual([
      { at: "rows[0]", id: "u_row_1", first: false, last: pages.length === 2 },
      { at: "rows[0].columns[1]", id: "u_column_2", first: false, last: pages.length === 2 },
      { at: "rows[0].columns[1].contents[0]", id: "u_content_paragraph_2", first: false, last: pages.length === 2 },
    ]);
  });

  it("draws a raised mark whole on a page's first line, in the PDF and in its page view", async () => {
    const options = { fonts: [{ family: "Liberation", src: liberation }] };
    for (const margin of [48, 0]) {
      const design = (
        <Document size="A5" margin={margin} style={{ fontFamily: "Liberation", fontSize: 16, lineHeight: 1.5 }}>
          <PageHeader><Column style={{ height: 40 }} /></PageHeader>
          <Text>{Array.from({ length: 2400 }, (_, i) => <Fragment key={i}><Span style={{ fontSize: 12, verticalAlign: "super" }}>H</Span> </Fragment>)}</Text>
        </Document>
      );
      const { pdf } = await renderPdf(design, options);
      const document = await getDocument({ data: pdf.slice(), verbosity: 0 }).promise;
      expect(document.numPages).toBeGreaterThan(1);
      const { svg, layout } = (await createPaginator(options)).paginate(design, { svg: true, layout: true });
      for (let n = 1; n <= 2; n++) {
        const page = await document.getPage(n);
        // A capital's top in Liberation: 1409 of its 2048 units above its baseline.
        const top = Math.min(...(await glyphs(page)).map(({ baseline }) => baseline)) - 9 * (1409 / 2048);
        expect(top, "above its line").toBeLessThan(layout!.pages[n - 1].room.top * 0.75);
        expect(Math.abs((await firstInk(page)) - top), `margin ${margin}, page ${n}`).toBeLessThan(0.5);
        const clips = [...svg![n - 1]!.matchAll(/<svg x="[^"]*" y="([^"]*)"/g)].map(([, y]) => Number(y));
        expect(clips.length).toBeGreaterThan(0);
        for (const y of clips) expect(y, `margin ${margin}, page ${n}, its page view`).toBeLessThanOrEqual(top);
      }
    }
  });
});

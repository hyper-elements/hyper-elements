/**
 * The print HTML drawn from a Document's plan (`render(design, { plan })`) has its PDF's pages: as many sheets when
 * Chromium prints it, each with the same words, nothing cut off its content's room, and a part that goes on to the next
 * page down to the room's foot. Chromium lays out the HTML; pdf.js
 * reads the PDF. Arial, the HTML's font, has Helvetica's widths, the PDF's; or both draw the same font file.
 *
 * A sheet's words are those Chromium shows: each word drawn inside the room its content is clipped to (or inside the
 * sheet, a header's and a footer's), not its text, which holds a line clipped off the foot of the room too.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { chromium, type Browser } from "playwright";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { ReactElement } from "react";
import { Button, Column, Document, Heading, Image, Layer, LineBreak, Link, List, ListItem, PageFooter, PageHeader, PageNumber, Row, Section, Span, Table, TableCell, TableRow, Text, render } from "@hyper-elements/react";
import { renderPdf, type PdfOptions } from "../../../src/pdf";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => browser?.close());

const font = { fontFamily: "Arial, Helvetica, sans-serif" };
const words = (text: string) => text.replace(/\s+/g, "");

/** A font file both draw: the PDF given its bytes, the HTML its data URI. */
const liberation = new Uint8Array(readFileSync(join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-Regular.ttf")));
const liberationFace = { family: "Liberation", src: `data:font/ttf;base64,${Buffer.from(liberation).toString("base64")}` };

/** Ordinary prose, the same every run: sentences of common words of every length, some with commas. */
function prose(paragraphs: number, words: number): string[] {
  const vocabulary = "the a of and to in is that it was for on are with as his they be at one have this from or had by word but what some we can out other were all there when up use your how said an each she which do their time if will way about many then them write would like so these her long make thing see him two has look more day could go come did number sound no most people my over know water than call first who may down side been now find any new work part take get place made live where after back little only round man year came show every good me give our under name very through just form sentence great think say help low line differ turn cause much mean before move right boy old too same tell does set three want air well also play small end put home read hand port large spell add even land here must big high such follow act why ask men change went light kind off need house picture try us again animal point mother world near build self earth father".split(" ");
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  return Array.from({ length: paragraphs }, () => {
    const out: string[] = [];
    for (let i = 0; i < words; i++) {
      const word = vocabulary[Math.floor(next() * vocabulary.length)];
      out.push(i === 0 || out[i - 1].endsWith(".") ? word[0].toUpperCase() + word.slice(1) : word);
      if (i === words - 1 || next() < 0.08) out[i] += ".";
      else if (next() < 0.06) out[i] += ",";
    }
    return out.join(" ");
  });
}

/** Each PDF page's words. */
async function pdfPages(pdf: Uint8Array): Promise<string[]> {
  const document = await getDocument({ data: pdf.slice(), useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= document.numPages; n++) {
    const items = (await (await document.getPage(n)).getTextContent()).items.filter((item): item is { str: string } & typeof item => "str" in item);
    pages.push(words(items.map((item) => item.str).join("")));
  }
  return pages;
}

/** Prose that Chromium breaks into a line more than the PDF does, at the room inside Letter's margins. */
const wrapping = prose(40, 65)[21];
const onePixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

/**
 * That prose in each block that stays whole on its page, just above the footer: broken into a line more, its last line
 * is cut there. And in a header and a footer, which take that line from the content's room.
 */
const whole: Record<string, ReactElement> = {
  "a Row with its columns at its middle": <Row style={{ alignItems: "center" }}><Column><Text>{wrapping}</Text></Column></Row>,
  "a Row with its columns at its end": <Row style={{ alignItems: "end" }}><Column><Text>{wrapping}</Text></Column></Row>,
  "a Row that wraps": <Row style={{ flexWrap: "wrap" }}><Column><Text>{wrapping}</Text></Column></Row>,
  "a Row in a Row": <Row><Column><Row><Column><Text>{wrapping}</Text></Column></Row></Column></Row>,
  "a Link": <Link href="https://example.test">{wrapping}</Link>,
  "a Button": <Button href="https://example.test" style={{ width: "100%" }}>{wrapping}</Button>,
  "a Layer's first child": <Layer><Text>{wrapping}</Text></Layer>,
  "a Layer's child over it": <Layer><Image src={{ src: onePixel, width: 720, height: 72 }} alt="" style={{ height: 72 }} /><Text>{wrapping}</Text></Layer>,
  "a ListItem": <List style={{ indent: 0 }}><ListItem>{wrapping}</ListItem></List>,
  "a PageHeader": <PageHeader><Text>{wrapping}</Text></PageHeader>,
  "a PageFooter": <PageFooter><Text>{wrapping}</Text></PageFooter>,
};

const designs: Record<string, ReactElement> = {
  ...Object.fromEntries(
    Object.entries(whole).map(([name, block]) => [
      `${name}, its lines above a page's footer, on Letter in one font file`,
      <Document size="Letter" fonts={[liberationFace]} style={{ fontFamily: "Liberation" }}>
        {name === "a PageFooter" ? null : (
          <PageFooter>
            <Text>
              Page <PageNumber /> of <PageNumber total />
            </Text>
          </PageFooter>
        )}
        <Text>{Array.from({ length: 36 }, (_, i) => `Line ${i + 1}`).join("\n")}</Text>
        {block}
        <Text>LAST</Text>
        <Text>NEXT</Text>
      </Document>,
    ])
  ),
  "40 paragraphs of prose on Letter, in one font file": (
    <Document size="Letter" fonts={[liberationFace]} style={{ fontFamily: "Liberation" }}>
      {prose(40, 65).map((text, i) => (
        <Text key={i}>{text}</Text>
      ))}
    </Document>
  ),
  "a table cell's lines above a page's footer, on Letter in one font file": (
    <Document size="Letter" fonts={[liberationFace]} style={{ fontFamily: "Liberation" }}>
      <PageFooter>
        <Text style={{ fontSize: 10, textAlign: "right" }}>
          Page <PageNumber /> of <PageNumber total />
        </Text>
      </PageFooter>
      <Text>{Array.from({ length: 36 }, (_, i) => `Line ${i + 1} of the text above the table`).join("\n")}</Text>
      <Table>
        <TableRow>
          <TableCell>{wrapping}</TableCell>
        </TableRow>
        <TableRow>
          <TableCell>NEXT ROW</TableCell>
        </TableRow>
      </Table>
    </Document>
  ),
  "long text, a header and a footer": (
    <Document style={font}>
      <PageHeader>
        <Text style={{ fontSize: 10 }}>Quarterly report</Text>
      </PageHeader>
      <PageFooter>
        <Text style={{ fontSize: 10, textAlign: "right" }}>
          Page <PageNumber /> of <PageNumber total />
        </Text>
      </PageFooter>
      <Heading level={1}>Results</Heading>
      {Array.from({ length: 50 }, (_, i) => (
        <Text key={i}>{`Paragraph ${i + 1}: Elements writes the same design to email, the web, print and PDF, so this stands in for a section of a report.`}</Text>
      ))}
    </Document>
  ),
  "a justified paragraph with bold runs": (
    <Document style={font}>
      <Text style={{ textAlign: "justify" }}>
        {Array.from({ length: 200 }, (_, i) => (i % 7 === 3 ? <Span key={i} style={{ fontWeight: 700 }}>{`Sentence ${i + 1} in bold. `}</Span> : `Sentence ${i + 1} of one long paragraph. `))}
      </Text>
    </Document>
  ),
  "a table with a header row, in a padded Section": (
    <Document style={font}>
      <Section style={{ padding: 24, backgroundColor: "#f3f4f6" }}>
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
    </Document>
  ),
  "a Row of Columns taller than a page, centered": (
    <Document style={font}>
      <Row style={{ gap: 16, justifyContent: "center" }}>
        <Column style={{ width: 360, padding: 8, backgroundColor: "#f3f4f6" }}>
          {Array.from({ length: 30 }, (_, i) => (
            <Text key={i}>{`Paragraph ${i + 1} of the long column, which goes on to the next pages in its own place.`}</Text>
          ))}
        </Column>
        <Column style={{ width: 200 }}>
          <Text>A short column beside it, which ends on the first page.</Text>
        </Column>
      </Row>
    </Document>
  ),
};

/** What a design's PDF is drawn with: the font file its HTML loads. */
const given = (name: string): PdfOptions => (name.endsWith("in one font file") ? { fonts: [{ family: "Liberation", src: liberation }] } : {});

/** The designs whose pages end in a block that goes on to the next (a paragraph, a Section, a Row). */
const continuing = new Set(["a justified paragraph with bold runs", "a table with a header row, in a padded Section", "a Row of Columns taller than a page, centered"]);

describe("a Document's print HTML drawn from its plan", () => {
  for (const [name, design] of Object.entries(designs)) {
    it(`has its PDF's pages, each with the same words, nothing cut off: ${name}`, async () => {
      const { pdf, plan, diagnostics } = await renderPdf(design, given(name));
      expect(diagnostics).toEqual([]);
      // Its words, less a list's markers, which a browser draws itself.
      const expected = (await pdfPages(pdf)).map((page) => page.replace(/•/g, ""));
      expect(expected.length).toBeGreaterThan(1);
      const { html } = await render(design, { plan });
      const page = await browser.newPage();
      // Laid out as it's printed.
      await page.emulateMedia({ media: "print" });
      await page.setContent(html);
      await page.evaluate(() => document.fonts.ready);
      const sheets = await page.evaluate(() =>
        [...document.querySelectorAll(".elements-page")].map((sheet) => {
          // The room its content is clipped to (its header, if it has one, is before it).
          const room = [...sheet.children].find((child) => getComputedStyle(child).overflow === "hidden") as HTMLElement;
          const last = room.lastElementChild!;
          // Each word it shows: drawn whole inside the room (or the sheet, a header's and a footer's), not clipped off it.
          const shown: string[] = [];
          const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const clip = (room.contains(node) ? room : sheet).getBoundingClientRect();
            for (const match of node.textContent!.matchAll(/\S+/g)) {
              const range = document.createRange();
              range.setStart(node, match.index!);
              range.setEnd(node, match.index! + match[0].length);
              const rects = [...range.getClientRects()];
              if (rects.length && rects.every((rect) => rect.top >= clip.top - 0.5 && rect.bottom <= clip.bottom + 0.5)) shown.push(match[0]);
            }
          }
          // How far above the room's foot its last block ends.
          return { words: shown.join(""), overflow: room.scrollHeight - room.clientHeight, short: room.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom };
        })
      );
      const printed = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1").match(/\/Type\s*\/Page\b/g)?.length;
      await page.close();
      expect(sheets).toHaveLength(expected.length);
      expect(printed).toBe(expected.length);
      sheets.forEach((sheet, i) => {
        expect(words(sheet.words), `page ${i + 1}'s words`).toBe(expected[i]);
        expect(sheet.overflow, `page ${i + 1}'s content past its room`).toBeLessThanOrEqual(1);
        // A part that goes on to the next page fills the rest of its page, as its PDF's does.
        if (continuing.has(name) && i < sheets.length - 1) expect(sheet.short, `page ${i + 1}'s part that goes on, short of the room's foot`).toBeLessThanOrEqual(1);
      });
    });
  }

  it("is drawn as before without a plan: its content cut off its page, which says so", async () => {
    const design = designs["long text, a header and a footer"];
    const { html, diagnostics } = await render(design);
    expect(diagnostics.map((d) => d.code)).toContain("document/overflow");
    expect(html.match(/class="elements-page"/g)).toHaveLength(1);
  });

  it("keeps a split paragraph's blank line as tall as its PDF does: a letter's line between its greeting and its body", async () => {
    // Between two line breaks, nothing or spaces only (in a Link too): a line the browser would draw 0 tall.
    for (const blank of ["", "   ", <Link href="https://example.test/terms">{"   "}</Link>]) {
      const design = (
        <Document size="A5" style={font}>
          <Text id="letter">
            Dear Ms Rivera,
            <LineBreak />
            {blank}
            <LineBreak />
            Thank you for your order. {"Each clause sets out what each party agrees to. ".repeat(60).trimEnd()}
          </Text>
        </Document>
      );
      const what = typeof blank === "string" ? JSON.stringify(blank) : "spaces in a Link";
      const { pdf, plan } = await renderPdf(design);
      expect(plan.pages.length, what).toBeGreaterThan(1);
      // In the PDF, its greeting's baseline over its body's, in px: two lines of 24.
      const items = (await (await (await getDocument({ data: pdf.slice(), useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise).getPage(1)).getTextContent()).items;
      const baseline = (word: string) => (items.find((item) => "str" in item && item.str.startsWith(word)) as { transform: number[] }).transform[5];
      expect((baseline("Dear") - baseline("Thank")) / 0.75, what).toBeCloseTo(48, 1);
      const page = await browser.newPage();
      await page.setContent((await render(design, { plan })).html);
      const lines = await page.locator("#letter").evaluate((paragraph) => [...paragraph.children].slice(0, 3).map((line) => line.getBoundingClientRect().top));
      await page.close();
      expect(lines[2] - lines[0], what).toBeCloseTo(48, 1);
    }
  });
});

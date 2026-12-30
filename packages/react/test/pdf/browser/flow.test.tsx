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
import { Children, cloneElement, Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
import { Button, Column, Divider, Document, Heading, Html, Image, Layer, LineBreak, Link, List, ListItem, MergeTag, PageFooter, PageHeader, PageNumber, Row, Section, Span, Table, TableCell, TableRow, Text, render, type RenderOptions } from "@hyper-elements/react";
import { createPaginator, layoutDocument, renderPdf, type PdfOptions } from "../../../src/pdf";
import { png } from "../png";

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

/** A design's PDF and its print HTML drawn from its plan, printed: each page's words, and the words of the HTML that aren't seen whole. */
async function compared(design: ReactElement, pdfOptions: PdfOptions = {}, options: RenderOptions = {}) {
  const { pdf, plan } = await renderPdf(design, pdfOptions);
  const { html } = await render(design, { ...options, plan });
  const page = await browser.newPage();
  await page.emulateMedia({ media: "print" });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  // A word is hidden where a box of it isn't inside its page, and inside each box around it that cuts what leaves it.
  const hidden = await page.evaluate(() => {
    const out: string[] = [];
    for (const sheet of document.querySelectorAll(".elements-page")) {
      const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const clips = [sheet];
        for (let box = node.parentElement!; box !== sheet; box = box.parentElement!) if (getComputedStyle(box).overflow !== "visible") clips.push(box);
        for (const match of node.textContent!.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, match.index!);
          range.setEnd(node, match.index! + match[0].length);
          const inside = (rect: DOMRect) => clips.every((clip) => ((room) => rect.left >= room.left - 0.5 && rect.right <= room.right + 0.5 && rect.top >= room.top - 0.5 && rect.bottom <= room.bottom + 0.5)(clip.getBoundingClientRect()));
          if (![...range.getClientRects()].every(inside)) out.push(match[0]);
        }
      }
    }
    return out;
  });
  const printed = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  await page.close();
  return { hidden, pdf: await pdfPages(pdf), printed: await pdfPages(new Uint8Array(printed)), plan, html };
}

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
          // The room its content has: the box that fills what its header and its footer leave.
          const room = [...sheet.children].find((child) => getComputedStyle(child).flexGrow === "1") as HTMLElement;
          const last = room.lastElementChild!;
          // Each word it shows: drawn whole inside the room (or the sheet, a header's and a footer's), not past it.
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
          return { words: shown.join(""), grown: sheet.getBoundingClientRect().height - parseFloat(getComputedStyle(sheet).minHeight), pushed: 48 - sheet.lastElementChild!.getBoundingClientRect().height, short: room.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom };
        })
      );
      const printed = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1").match(/\/Type\s*\/Page\b/g)?.length;
      await page.close();
      expect(sheets).toHaveLength(expected.length);
      expect(printed).toBe(expected.length);
      sheets.forEach((sheet, i) => {
        expect(words(sheet.words), `page ${i + 1}'s words`).toBe(expected[i]);
        // As tall as its paper, its footer above the whole of its bottom margin: the content took no room but its own.
        expect(sheet.grown, `page ${i + 1} past its paper's foot`).toBeLessThanOrEqual(0.5);
        expect(sheet.pushed, `page ${i + 1}'s footer down into its margin`).toBeLessThanOrEqual(1);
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

  const numbered = (
    <PageFooter>
      <Text style={{ fontSize: 10, textAlign: "right" }}>
        Page <PageNumber /> of <PageNumber total />
      </Text>
    </PageFooter>
  );
  const filed: PdfOptions = { fonts: [{ family: "Liberation", src: liberation }] };
  const liberated = { fonts: [liberationFace], style: { fontFamily: "Liberation" } };
  const sentences = (count: number) => Array.from({ length: count }, (_, i) => `Sentence ${i + 1} of the paragraph runs on with several more ordinary words to fill out its line.`).join(" ");

  /** Texts a browser would draw wider or taller than the PDF, left to itself. */
  const otherwise: Record<string, [ReactElement, PdfOptions?]> = {
    ...Object.fromEntries(
      ["Verdana, sans-serif", "Georgia, serif", "Menlo, monospace", "'Helvetica Neue', Arial"].map((fontFamily) => [
        `a font with no file, drawn in a standard one: ${fontFamily}`,
        [
          <Document style={{ fontFamily }}>
            {numbered}
            <Text>{sentences(80)}</Text>
          </Document>,
        ],
      ])
    ),
    "a font whose file is given, named second": [
      <Document fonts={[liberationFace]} style={{ fontFamily: "Verdana, Liberation" }}>
        {numbered}
        <Text>{sentences(80)}</Text>
      </Document>,
      filed,
    ],
    "images in lines of text and of cells, no taller than their lines": [
      <Document {...liberated}>
        {numbered}
        <Table>
          {Array.from({ length: 60 }, (_, i) => (
            <TableRow key={i}>
              <TableCell>
                <Image src={{ src: png(24, 24), width: 24, height: 24 }} alt="" /> Product {i + 1}
              </TableCell>
              <TableCell>{i % 10 ? `${i + 1}` : <Image src={{ src: png(120, 60), width: 120, height: 60 }} alt="" style={{ width: 48 }} />}</TableCell>
            </TableRow>
          ))}
        </Table>
        <Text>
          {Array.from({ length: 24 }, (_, i) => [
            <Span key={i}>{`run ${i + 1} of the text `}</Span>,
            <Link key={`link ${i}`} href="https://example.test">
              <Image src={{ src: png(24, 24), width: 24, height: 24 }} alt="" />
            </Link>,
            " ",
          ])}
        </Text>
      </Document>,
      filed,
    ],
    "capitalized words after punctuation, some broken between lines": [
      <Document size="A5" {...liberated}>
        {numbered}
        <Text style={{ textTransform: "capitalize" }}>
          {Array.from({ length: 60 }, (_, i) => `¿qué? «hola» (nota) ¡vale! "cita" extraordinariamente${i + 1} y más. `).join("")}
        </Text>
      </Document>,
      filed,
    ],
    "an Html block's paragraphs, headings and lists": [
      <Document size="A5" margin={36} {...liberated}>
        {numbered}
        <Html html="<p>First paragraph</p><p>Second paragraph</p><ul><li>One</li><li>Two</li></ul>" />
        {Array.from({ length: 60 }, (_, i) => (
          <Text key={i}>After {i + 1}</Text>
        ))}
      </Document>,
      filed,
    ],
    "no margins, and no footer": [
      <Document margin={0} {...liberated}>
        <Text>{sentences(300)}</Text>
      </Document>,
      filed,
    ],
  };
  for (const [name, [design, options]] of Object.entries(otherwise)) {
    it(`prints its PDF's pages, each with the same words, none hidden, where a browser would draw it wider or taller: ${name}`, async () => {
      const { hidden, pdf, printed } = await compared(design, options);
      expect(pdf.length).toBeGreaterThan(1);
      expect(hidden).toEqual([]);
      const marked = (pages: string[]) => pages.map((page) => page.replace(/•/g, ""));
      expect(marked(printed)).toEqual(marked(pdf));
    });
  }

  it("prints a Document that fits its pages on as many sheets, in the font it was measured in: none of it goes on to another", async () => {
    const fitting: Record<string, [ReactElement, number, PdfOptions?]> = {
      ...Object.fromEntries(
        ["Verdana, sans-serif", "Georgia, serif"].map((fontFamily) => [
          fontFamily,
          [
            <Document style={{ fontFamily }}>
              {numbered}
              <Text>{sentences(34)}</Text>
            </Document>,
            1,
          ],
        ])
      ),
      "a font whose file is given, named second, on two pages of its own": [
        <Document fonts={[liberationFace]} style={{ fontFamily: "Verdana, Liberation" }}>
          {numbered}
          <Document.Page>
            <Text>{sentences(34)}</Text>
          </Document.Page>
          <Document.Page>
            <Text>{sentences(34)}</Text>
          </Document.Page>
        </Document>,
        2,
        filed,
      ],
    };
    for (const [name, [design, pages, options]] of Object.entries(fitting)) {
      const { hidden, pdf, printed } = await compared(design, options);
      expect(pdf, name).toHaveLength(pages);
      expect(hidden, name).toEqual([]);
      expect(printed, name).toEqual(pdf);
    }
  });

  it("hides nothing of what it can't fit on its PDF's pages: it goes down into the margin, then on to another sheet", async () => {
    const tagged = (
      <Document {...liberated}>
        {numbered}
        <Text>{Array.from({ length: 60 }, (_, i) => [`Dear customer number ${i + 1}, your account `, <MergeTag key={i} name="account_number" />, " is due on ", <MergeTag key={`due ${i}`} name="due_date" />, ". "])}</Text>
      </Document>
    );
    // The tag whole, once, though its PDF breaks it between lines; and as long as the sending service's is.
    for (const mergeTag of [undefined, (name: string) => `{{ customer.${name} | default: "not known" }}`]) {
      const { hidden, printed, plan, html } = await compared(tagged, filed, { mergeTag });
      expect(plan.pages.some(({ parts }) => parts[0].lines!.some((line) => line.hyphenated))).toBe(true);
      expect(hidden).toEqual([]);
      const written = words(mergeTag?.("account_number") ?? "{{account_number}}");
      expect(words(html.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"')).split(written)).toHaveLength(61);
      const read = printed.map((page) => page.replace(/Page\dof\d$/, "")).join("");
      for (let i = 1; i <= 60; i++) expect(read).toContain(`Dearcustomernumber${i},youraccount${written}isdueon`);
    }
    // What its PDF cuts off, a block that stays whole and is taller than a page, is all there too.
    const { hidden, pdf, printed } = await compared(
      <Document {...liberated}>
        {numbered}
        <Row style={{ alignItems: "center" }}>
          <Column>
            <Text>{sentences(120)}</Text>
          </Column>
        </Row>
        <Text>AFTER</Text>
      </Document>,
      filed
    );
    expect(hidden).toEqual([]);
    expect(pdf.join("")).not.toContain("Sentence120of");
    for (let i = 1; i <= 120; i++) expect(printed.join("")).toContain(`Sentence${i}of`);
    expect(printed.join("")).toContain("AFTER");
  });

  it("breaks a word the browser draws far wider than its PDF did (its font not loaded), rather than cut it at the paper's edge", async () => {
    // "PdfOnly" is a narrow-i font only the PDF is given: the browser draws Courier New, or its monospace.
    const word = `${"i".repeat(29)}l`;
    const design = (
      <Document size="A5" style={{ fontFamily: "PdfOnly, 'Courier New', monospace" }}>
        <Text style={{ fontSize: 36 }}>{word}</Text>
      </Document>
    );
    const { hidden } = await compared(design, { fonts: [{ family: "PdfOnly", src: liberation }] });
    expect(hidden).toEqual([]);
  });

  it("prints as many sheets as its PDF has pages where a table's words are wider than their cells, and lines are of other sizes and fonts", async () => {
    const codes = ["123456789012", "1234567890123", "INV-2026-1234", "Specifications", "WWWWWWWW", "A", "B", "C"];
    const designs: Record<string, ReactElement> = {
      "a table of codes": (
        <Table>
          {Array.from({ length: 40 }, (_, row) => (
            <TableRow key={row}>
              {codes.map((code, i) => (
                <TableCell key={i} style={{ fontSize: 14 }}>
                  {code}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </Table>
      ),
      "lines in a smaller Span": Array.from({ length: 60 }, (_, i) => (
        <Text key={i}>
          <Span style={{ fontSize: 12 }}>{`Small line ${i}`}</Span>
        </Text>
      )) as never,
      "lines of several sizes and fonts": Array.from({ length: 60 }, (_, i) => (
        <Text key={i}>
          Line <Span style={{ fontSize: 12 }}>{`small ${i}`}</Span> <Span style={{ fontFamily: "Courier New, monospace", fontSize: 28 }}>big</Span>
        </Text>
      )) as never,
    };
    for (const [name, content] of Object.entries(designs)) {
      const { hidden, pdf, printed } = await compared(<Document {...liberated}>{content}</Document>, filed);
      expect(printed, name).toEqual(pdf);
      expect(hidden, name).toEqual([]);
    }
  });

  it("prints the whole of a picture taller than its sheet, below something else, and nothing over it", async () => {
    const tall = <Image src={{ src: onePixel, width: 600, height: 1400 }} alt="" style={{ height: 1400 }} />;
    for (const [name, block] of Object.entries({
      "an Image": tall,
      "an Image in a Section": <Section>{tall}</Section>,
      "a Layer": (
        <Layer>
          {tall}
          <Text>OVER</Text>
        </Layer>
      ),
    })) {
      const { printed } = await compared(
        <Document {...liberated}>
          <Text>ABOVE</Text>
          {block}
          <Text>BELOW</Text>
        </Document>,
        filed
      );
      // The picture on two sheets of its own (1,400px on 1,122px of paper), and what's after it on the next.
      expect(printed, name).toEqual(["ABOVE", name === "a Layer" ? "OVER" : "", "", "BELOW"]);
    }
  });

  it("gives a picture taller than its line its own room, not the next line's: nothing is printed over it", async () => {
    // The PDF draws it over the lines around it; the HTML's page takes another sheet where it has to.
    const design = (
      <Document {...liberated}>
        <Text>BEFORE</Text>
        <Text>
          Its line <Image src={{ src: onePixel, width: 40, height: 90 }} alt="" style={{ height: 90 }} /> and what follows it. {sentences(3)}
        </Text>
        <Text id="after">AFTER</Text>
      </Document>
    );
    const { plan } = await renderPdf(design, filed);
    const page = await browser.newPage();
    await page.setContent((await render(design, { plan })).html);
    const over = await page.evaluate(() => {
      const picture = document.querySelector("img")!.getBoundingClientRect();
      const out: string[] = [];
      const walker = document.createTreeWalker(document.querySelector(".elements-page")!, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) if (rect.left < picture.right - 1 && rect.right > picture.left + 1 && rect.top < picture.bottom - 1 && rect.bottom > picture.top + 1) out.push(node.textContent!);
      }
      return { out, height: picture.height };
    });
    await page.close();
    expect(over).toEqual({ out: [], height: 90 });
    // A page full of them goes on to another sheet, with every word of it.
    const full = await compared(
      <Document {...liberated}>
        <Text>
          {Array.from({ length: 60 }, (_, i) => [`picture ${i + 1} `, <Image key={i} src={{ src: onePixel, width: 40, height: 40 }} alt="" />, " and more words "])}
        </Text>
        {numbered}
        <Text>{sentences(20)}</Text>
      </Document>,
      filed
    );
    expect(full.hidden).toEqual([]);
    expect(full.printed.length).toBeGreaterThan(full.pdf.length);
    const letters = (pages: string[]) => [...pages.join("")].filter((c) => /[a-z]/i.test(c)).sort().join("");
    expect(letters(full.printed)).toBe(letters(full.pdf));
  });

  it("keeps a wide picture shorter than its line on its PDF's sheet, its size given or only in its file", async () => {
    const src = png(90, 17);
    for (const given of [{ src, width: 90, height: 17 }, src]) {
      const { pdf, printed } = await compared(
        <Document size="Letter" fonts={[liberationFace]} style={{ fontFamily: "Liberation", lineHeight: 1.25, fontSize: 16 }}>
          {Array.from({ length: 50 }, (_, i) => (
            <Text key={i}>
              Row {i + 1} <Image alt="" src={given} style={{ width: 90 }} />
            </Text>
          ))}
        </Document>,
        filed
      );
      expect(printed).toEqual(pdf);
    }
  });

  it("gives a picture its own room by how tall a browser shows it: shrunk to its text's width, its border around it", async () => {
    // 1,200px by 120 in a text 180px wide: 18px tall, in a line of 20.
    for (const style of [{}, { width: 400 }, { width: "100%" }, { width: 400, maxWidth: "50%" }]) {
      const { pdf, printed } = await compared(
        <Document size="Letter" fonts={[liberationFace]} style={{ fontFamily: "Liberation", lineHeight: 1.25, fontSize: 16 }}>
          {Array.from({ length: 48 }, (_, i) => (
            <Text key={i} style={{ width: 180 }}>
              <Image src={png(1200, 120)} alt="" style={style as { width: number }} />
            </Text>
          ))}
          <Text>LAST</Text>
        </Document>,
        filed
      );
      expect(printed, JSON.stringify(style)).toEqual(pdf);
    }
    const design = (
      <Document style={{ fontSize: 16, lineHeight: 1.25 }}>
        <Text>
          <Image src={png(90, 17)} alt="" style={{ width: 90, border: "12px solid #000000" }} />
        </Text>
        <Text id="after">AFTER</Text>
      </Document>
    );
    const page = await browser.newPage();
    await page.setContent((await render(design, { plan: (await renderPdf(design)).plan })).html);
    expect(await page.evaluate(() => document.querySelector("#after")!.getBoundingClientRect().top - document.querySelector("img")!.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0);
    await page.close();
  });

  it("goes on with a Row's Texts, Rows and Links where the PDF does, each in its own place", async () => {
    const many = (word: string, count: number) => Array.from({ length: count }, (_, i) => `${word}${i}`).join(" ");
    const designs: Record<string, ReactElement> = {
      "Texts beside an Image and a Button": (
        <Row style={{ gap: 20 }}>
          <Image src={{ src: onePixel, width: 80, height: 60 }} alt="" />
          <Text>{many("a", 900)}</Text>
          <Button href="https://example.test">Go</Button>
        </Row>
      ),
      "a Row in a Row, beside a Column as wide as its text": (
        <Row style={{ gap: 20 }}>
          <Column style={{ flex: "none", padding: 14 }}>
            <Text>{many("b", 3)}</Text>
          </Column>
          <Column style={{ padding: 9 }}>
            <Row style={{ gap: 10 }}>
              <Text>{many("a", 600)}</Text>
              <Text>{many("c", 40)}</Text>
            </Row>
          </Column>
        </Row>
      ),
      "a Link": <Link href="https://example.test">{many("a", 1500)}</Link>,
      "a Link as wide as its text, centered": (
        <Section style={{ alignItems: "center" }}>
          <Link href="https://example.test">{many("a", 80).replace(/ /g, "\n")}</Link>
        </Section>
      ),
    };
    for (const [name, block] of Object.entries(designs)) {
      const design = <Document {...liberated}>{block}</Document>;
      const { hidden, pdf, printed, html } = await compared(design, filed);
      expect(pdf.length, name).toBeGreaterThan(1);
      const letters = (pages: string[]) => pages.map((text) => [...text].sort().join(""));
      expect(letters(printed), name).toEqual(letters(pdf));
      expect(hidden, name).toEqual([]);
      const page = await browser.newPage();
      await page.setContent(html);
      // How far across each run of words starts: the same on the first page and the next.
      const starts = await page.evaluate(() =>
        [...document.querySelectorAll(".elements-page")].slice(0, 2).map((sheet) => {
          const line = [...sheet.querySelectorAll("p, a")].find((block) => /^a\d/.test(block.textContent!))!;
          return Math.round(line.getBoundingClientRect().left - sheet.getBoundingClientRect().left);
        })
      );
      await page.close();
      expect(starts[1], name).toBe(starts[0]);
    }
  });

  it("leaves a box as wide as its text as wide as it is without a plan", async () => {
    const design = (
      <Document {...liberated}>
        <Row style={{ gap: 8 }}>
          <Column style={{ flex: "none" }}>
            <Text id="column">As wide as its text</Text>
          </Column>
          <Column>
            <Text>Beside it</Text>
          </Column>
        </Row>
        <Button id="button" href="https://example.test">
          As wide as its text
        </Button>
      </Document>
    );
    const { plan } = await renderPdf(design, filed);
    const widths = async (options: RenderOptions) => {
      const page = await browser.newPage();
      await page.setContent((await render(design, options)).html);
      // Drawn from a plan, its glyphs are at the font's own widths: without one, Chromium on Linux rounds each to a whole pixel.
      await page.addStyleTag({ content: "main { text-rendering: geometricPrecision; }" });
      await page.evaluate(() => document.fonts.ready);
      const out = await page.evaluate(() => ["column", "button"].map((id) => document.getElementById(id)!.getBoundingClientRect().width));
      await page.close();
      return out;
    };
    expect(await widths({ plan })).toEqual(await widths({}));
  });

  it("shows a numbered list's markers whole, in the margin too: from a plan or not, left to right or right to left", async () => {
    const design = (dir: "ltr" | "rtl") => (
      <Document dir={dir} {...liberated}>
        <List type="number" style={{ indent: 0 }}>
          {Array.from({ length: 12 }, (_, i) => (
            <ListItem key={i}>Item</ListItem>
          ))}
        </List>
      </Document>
    );
    for (const dir of ["ltr", "rtl"] as const) {
      const { plan } = await renderPdf(design(dir), filed);
      for (const options of [{}, { plan }]) {
        const page = await browser.newPage({ viewport: { width: 794, height: 600 } });
        await page.emulateMedia({ media: "print" });
        await page.setContent((await render(design(dir), options)).html);
        await page.evaluate(() => document.fonts.ready);
        // The margin beside the twelfth item, where its marker is: something is drawn in it.
        const { y, height } = (await page.locator("li").nth(11).boundingBox())!;
        const strip = { x: dir === "rtl" ? 794 - 48 : 0, y, width: 48, height };
        const marked = await page.screenshot({ clip: strip });
        await page.addStyleTag({ content: "li{list-style:none}" });
        const bare = await page.screenshot({ clip: strip });
        await page.close();
        expect(marked.equals(bare), `${dir}, ${options.plan ? "from a plan" : "as written"}`).toBe(false);
      }
    }
  });
});

describe("a Document's print HTML and its PDF, side by side", () => {
  const filed: PdfOptions = { fonts: [{ family: "Liberation", src: liberation }] };
  const liberated = { fonts: [liberationFace], style: { fontFamily: "Liberation" } };
  const paragraph = (count: number) => prose(1, count)[0];

  it("take as many sheets as pages where the empty room under the last line is more than the page's margin, at any length", async () => {
    const footer = (
      <PageFooter>
        <Text>FOOT</Text>
      </PageFooter>
    );
    const kinds: Record<string, [number, (length: number) => ReactElement]> = {
      "no margin, padding 40": [850, (length) => (
        <Document margin={0} {...liberated}>
          {footer}
          <Section style={{ padding: 40 }}>
            <Text>{paragraph(length)}</Text>
          </Section>
        </Document>
      )],
      "a spacer at its end": [745, (length) => (
        <Document {...liberated}>
          {footer}
          <Text>{paragraph(length)}</Text>
          <Section style={{ padding: [100, 0, 0, 0] }}>
            <Text style={{ fontSize: 1 }}> </Text>
          </Section>
        </Document>
      )],
      "no margin and no footer, padded Columns side by side": [390, (length) => (
        <Document margin={0} {...liberated}>
          <Row>
            <Column style={{ padding: 40, backgroundColor: "#f4f4f5" }}>
              <Text>{paragraph(length)}</Text>
            </Column>
            <Column style={{ padding: 40 }}>
              <Text>Beside it</Text>
            </Column>
          </Row>
        </Document>
      )],
      "no margin and no footer, a filled Column in a padded Section": [870, (length) => (
        <Document margin={0} {...liberated}>
          <Section style={{ padding: 20, backgroundColor: "#f4f4f5" }}>
            <Column style={{ padding: 20, backgroundColor: "#ffffff" }}>
              <Text>{paragraph(length)}</Text>
            </Column>
          </Section>
        </Document>
      )],
    };
    for (const [name, [from, design]] of Object.entries(kinds)) {
      for (let i = 0; i < 10; i++) {
        // About a page of words, and a few more each time: its last line is over the page's foot, with room under it past it.
        const { hidden, pdf, printed } = await compared(design(from + i * 6), filed);
        expect(printed, `${name}, ${i}`).toEqual(pdf);
        expect(hidden, `${name}, ${i}`).toEqual([]);
      }
    }
  });

  it('break the text beside a flex: "none" label at the same words: as many sheets as pages', async () => {
    for (const label of ["Payment terms", "Terms and conditions of the sale"]) {
      const design = (
        <Document {...liberated}>
          {prose(24, 30).map((text, i) => (
            <Row key={i} style={{ gap: 12 }}>
              <Column style={{ flex: "none" }}>
                <Text>{label}</Text>
              </Column>
              <Column>
                <Text>{text}</Text>
              </Column>
            </Row>
          ))}
        </Document>
      );
      const { hidden, pdf, printed } = await compared(design, filed);
      expect(pdf.length).toBeGreaterThan(1);
      expect(printed, label).toEqual(pdf);
      expect(hidden, label).toEqual([]);
    }
  });

  it("keep each line of prices and dates on one line, in a font that kerns digits: as many sheets as pages", async () => {
    const inter = new Uint8Array(readFileSync(new URL("../../../../../templates/_assets/fonts/Inter-400.ttf", import.meta.url)));
    const face = { family: "Inter", src: `data:font/ttf;base64,${Buffer.from(inter).toString("base64")}` };
    // A browser draws "$1,171.17" wider than the PDF, which kerns a word with no letter in it by the font's own default.
    const texts: Record<string, (p: number) => string> = {
      payments: (p) => `Payments received ${p + 1}: ${Array.from({ length: 24 }, (_, i) => `$${1 + ((i + p) % 7)},${171 + i * 31}.${17 + i} on ${i + 1} May 2026`).join(", ")}.`,
      prices: (p) => `Range ${p + 1}: ${Array.from({ length: 34 }, (_, i) => `$${4 + ((i * 3 + p) % 9)}.${10 + ((i * 17 + p * 5) % 90)}`).join(", ")}.`,
      "prices in Greek": (p) => `Τιμές ${p + 1}: ${Array.from({ length: 34 }, (_, i) => `€${4 + ((i * 3 + p) % 9)}.${10 + ((i * 17 + p * 5) % 90)}`).join(", ")}.`,
    };
    for (const [name, text] of Object.entries(texts)) {
      for (const textAlign of ["left", "justify"] as const) {
        const design = (
          <Document size="A4" margin={48} fonts={[face]} style={{ fontFamily: "Inter", fontSize: 14, gap: 10 }}>
            {Array.from({ length: 30 }, (_, p) => <Text key={p} style={{ textAlign }}>{text(p)}</Text>)}
          </Document>
        );
        const { hidden, pdf, printed, plan, html } = await compared(design, { fonts: [{ family: "Inter", src: inter }] });
        expect(printed.length, `${name}, ${textAlign}`).toBe(pdf.length);
        expect(hidden, `${name}, ${textAlign}`).toEqual([]);
        // Each line on one, none broken by the browser.
        const page = await browser.newPage();
        await page.setContent(html);
        await page.evaluate(() => document.fonts.ready);
        const tall = await page.evaluate(() => [...document.querySelectorAll("p > span")].map((line) => line.getBoundingClientRect().height));
        await page.close();
        expect(tall, name).toHaveLength(plan.pages.flatMap(({ parts }) => parts.flatMap(({ lines }) => lines ?? [])).length);
        expect(Math.max(...tall), `${name}, ${textAlign}`).toBeLessThan(25);
      }
    }
  });

  const nth = (i: number, by: number, to: number) => ((i * by) % to) + 3;
  const measures: Record<string, (i: number) => string> = {
    sizes: (i) => `${nth(i, 37, 190)} x ${nth(i, 23, 120)} x ${nth(i, 11, 60)} cm`,
    quantities: (i) => `${nth(i, 3, 14)} x ${nth(i, 17, 80)}.${10 + nth(i, 7, 80)}`,
    products: (i) => `${nth(i, 3, 14)} * ${nth(i, 17, 80)} = ${nth(i, 3, 14) * nth(i, 17, 80)}`,
    "sizes with their letters apart": (i) => `${nth(i, 37, 190)} x ${nth(i, 23, 120)}`,
  };
  it.each(Object.keys(measures))("keep each line of %s on one line, in a font that draws an x between numbers as a wider ×: as many sheets as pages", async (name) => {
    const inter = new Uint8Array(readFileSync(new URL("../../../../../templates/_assets/fonts/Inter-400.ttf", import.meta.url)));
    const face = { family: "Inter", src: `data:font/ttf;base64,${Buffer.from(inter).toString("base64")}` };
    const page = await browser.newPage();
    for (const textAlign of ["left", "justify"] as const) {
      const design = (
        <Document size="A4" margin={48} fonts={[face]} style={{ fontFamily: "Inter", fontSize: 9, lineHeight: 1.5, letterSpacing: name.includes("apart") ? 0.5 : undefined }}>
          {Array.from({ length: 18 }, (_, p) => <Text key={p} style={{ textAlign }}>{Array.from({ length: 70 }, (_, i) => measures[name](i + p * 9)).join(", ")}</Text>)}
        </Document>
      );
      const { hidden, pdf, printed, html } = await compared(design, { fonts: [{ family: "Inter", src: inter }] });
      expect(printed.length, textAlign).toBe(pdf.length);
      expect(hidden, textAlign).toEqual([]);
      await page.setContent(html.replace("</head>", "<style>main{text-rendering:geometricPrecision}</style></head>"));
      await page.evaluate(() => document.fonts.ready);
      const lines = await page.evaluate(() => [...document.querySelectorAll("p > span")].map((line) => {
        const range = document.createRange();
        range.selectNodeContents(line);
        return { height: line.getBoundingClientRect().height, past: range.getBoundingClientRect().right - line.parentElement!.getBoundingClientRect().right, last: line === line.parentElement!.lastElementChild };
      }));
      // Each on one line, none past the margin, and where justified each up to it.
      expect(Math.max(...lines.map(({ height }) => height)), textAlign).toBeLessThan(20);
      expect(Math.max(...lines.map(({ past }) => past)), textAlign).toBeLessThan(0.5);
      if (textAlign === "justify") expect(Math.min(...lines.filter(({ last }) => !last).map(({ past }) => past))).toBeGreaterThan(-0.5);
    }
    await page.close();
  });

  /** Beside a `flex: "none"` child of a Row: what has widths worked out from the room it leaves, or a List, with its indent. */
  const beside: Record<string, ReactElement> = {
    "a line across a Column": <Column id="next"><Text id="in">{paragraph(30)}</Text><Divider id="line" style={{ borderTop: "2px solid #dc2626" }} /></Column>,
    "an Image": <Column id="next"><Image id="in" src={png(600, 120)} alt="" style={{ width: 300 }} /><Text>{paragraph(30)}</Text></Column>,
    "a Table": <Column id="next"><Table id="in" style={{ cellPadding: 8 }}><TableRow><TableCell>{paragraph(12)}</TableCell><TableCell>{paragraph(20)}</TableCell></TableRow></Table></Column>,
    "a Row": <Column id="next"><Row id="in" style={{ gap: 8, alignItems: "start" }}><Column id="a"><Text>{paragraph(20)}</Text></Column><Column id="b"><Text>{paragraph(15)}</Text></Column></Row></Column>,
    "a share of its width": <Column id="next"><Text id="in" style={{ width: "60%" }}>{paragraph(20)}</Text></Column>,
    "a widest": <Column id="next" style={{ maxWidth: 300 }}><Text id="in">{paragraph(20)}</Text></Column>,
    "a width of its own, too wide": <Column id="next" style={{ width: "95%" }}><Text id="in">{paragraph(30)}</Text></Column>,
    "a label in it": <Column id="next"><Row style={{ alignItems: "start" }}><Column id="a" style={{ flex: "none" }}><Text>Net 30 days</Text></Column><Column id="b"><Divider id="in" /></Column></Row></Column>,
  };

  it('put a flex: "none" label and what is beside it at the same places, whatever that holds', async () => {
    const labels: Record<string, ReactElement> = {
      "a label": <Column id="label" style={{ flex: "none" }}><Text>Payment terms</Text></Column>,
      "a label with a widest": <Column id="label" style={{ flex: "none", maxWidth: 150 }}><Heading level={3} style={{ fontWeight: 400 }}>Payment terms and conditions</Heading></Column>,
      "a label of a Row": <Column id="label" style={{ flex: "none", padding: 4 }}><Row style={{ gap: 6, alignItems: "start" }}><Column style={{ flex: "none" }}><Text>Net</Text></Column><Column id="c"><Text>30 days after</Text></Column></Row><Divider id="d" /></Column>,
    };
    const paginator = await createPaginator(filed);
    for (const [label, first] of Object.entries(labels)) {
      for (const [name, second] of Object.entries(beside)) {
        const design = <Document {...liberated}><Row style={{ gap: 16, alignItems: "start" }}>{first}{second}</Row><Text>After</Text></Document>;
        const page = await browser.newPage();
        await page.setContent((await render(design)).html);
        // Chromium on Linux otherwise rounds each glyph's advance to a whole pixel, and a label is two pixels off.
        await page.addStyleTag({ content: "main { text-rendering: geometricPrecision; }" });
        await page.evaluate(() => document.fonts.ready);
        const sheet = (await page.locator(".elements-page").first().boundingBox())!;
        const paginated = paginator.paginate(design, { layout: true });
        // Without the plan, where a browser puts each; from it, their lines (the PDF fits a word more in some).
        const planned = await browser.newPage();
        await planned.setContent((await render(design, { plan: paginated.plan })).html);
        await planned.evaluate(() => document.fonts.ready);
        // Nothing of it is a guess: a page view's pages are the PDF's.
        expect(paginated.diagnostics, `${label}, ${name}`).toEqual([]);
        for (const layout of [await layoutDocument(design, filed), paginated.layout!]) {
          for (const node of layout.nodes.filter(({ id }) => id)) {
            const box = (await page.locator(`#${node.id}`).boundingBox())!;
            expect(Math.abs(node.x - (box.x - sheet.x)), `${label}, ${name}: #${node.id}'s left`).toBeLessThan(2);
            expect(Math.abs(node.width - box.width), `${label}, ${name}: #${node.id}'s width`).toBeLessThan(2);
            const { height } = (await planned.locator(`#${node.id}`).boundingBox())!;
            expect(Math.abs(node.height - height), `${label}, ${name}: #${node.id}'s height`).toBeLessThan(2);
          }
        }
        await planned.close();
        await page.close();
      }
    }
  });

  it('share what a flex: "none" label leaves of a Row as a browser does, each from its own edges and a List from its indent', async () => {
    const items = [<ListItem key="1">Installation on site</ListItem>, <ListItem key="2">Support by phone on working days, and in the evening</ListItem>];
    const inset = { padding: [4, 14, 4, 6] as [number, number, number, number], border: "3px solid #cccccc" };
    const shares: Record<string, ReactElement> = {
      "a List": <List id="next">{items}</List>,
      "a numbered List": <List id="next" type="number" style={{ indent: 60 }}>{items}</List>,
      "a List with no indent": <List id="next" style={{ indent: 0 }}>{items}</List>,
      "a List with edges": <List id="next" style={inset}>{items}</List>,
      "a List of two shares": <List id="next" style={{ flex: 2 }}>{items}</List>,
      "a List of less than a share": <List id="next" style={{ flex: 0.4 }}>{items}</List>,
      "a List with a border that isn't drawn": <List id="next" style={{ border: "60px none #000000" }}>{items}</List>,
      "a Text with a border that isn't drawn": <Text id="next" style={{ border: "60px none #000000" }}>{paragraph(30)}</Text>,
      "a Text with edges": <Text id="next" style={inset}>{paragraph(30)}</Text>,
      "a List in a Column with edges": <Column id="next" style={inset}><List>{items}</List></Column>,
      "a Row with a List": <Column id="next"><Row style={{ gap: 8, alignItems: "start" }}><Text style={{ flex: "none" }}>EUR</Text><Text id="a">{paragraph(12)}</Text><List id="b">{items}</List></Row></Column>,
    };
    const paginator = await createPaginator(filed);
    const page = await browser.newPage();
    for (const dir of ["ltr", "rtl"] as const) {
      for (const [name, share] of Object.entries(shares)) {
        const design = <Document {...liberated} dir={dir}><Row style={{ gap: 16, alignItems: "start" }}><Text id="label" style={{ flex: "none" }}>12 May 2026</Text><Text id="text">{paragraph(30)}</Text>{share}</Row></Document>;
        const paginated = paginator.paginate(design, { layout: true });
        await page.setContent((await render(design, { plan: paginated.plan })).html);
        await page.evaluate(() => document.fonts.ready);
        // As the engine lays it out (its PDF), and as the paginator measures it.
        for (const layout of [await layoutDocument(design, filed), paginated.layout!]) {
          const named = layout.nodes.filter(({ id }) => id);
          expect(named.length).toBeGreaterThan(2);
          for (const node of named) {
            const box = (await page.locator(`#${node.id}`).boundingBox())!;
            expect(Math.abs(node.width - box.width), `${dir}, ${name}: #${node.id}'s width`).toBeLessThan(1.5);
            expect(Math.abs(node.height - box.height), `${dir}, ${name}: #${node.id}'s height`).toBeLessThan(2);
          }
        }
      }
    }
    await page.close();
  });

  /** Rows of a kind, enough of them for several pages, print on as many sheets as their PDF has pages. */
  const sheeted = async (rows: Record<string, (i: number) => ReactElement>) => {
    const unnamed = (node: ReactElement): ReactElement => cloneElement(node, { id: undefined }, ...Children.toArray((node.props as { children?: ReactNode }).children).map((child) => (isValidElement(child) ? unnamed(child) : child)));
    for (const [name, row] of Object.entries(rows)) {
      for (const count of [47, 90]) {
        const design = <Document {...liberated}>{Array.from({ length: count }, (_, i) => <Fragment key={i}>{unnamed(row(i))}</Fragment>)}</Document>;
        const { hidden, pdf, printed } = await compared(design, filed);
        expect(pdf.length, name).toBeGreaterThan(1);
        expect(printed.length, `${name}, ${count}`).toBe(pdf.length);
        expect(hidden, `${name}, ${count}`).toEqual([]);
      }
    }
  };

  it('take as many sheets as pages with a flex: "none" label beside each of those', () =>
    sheeted(Object.fromEntries(Object.entries(beside).map(([name, second]) => [name, () => <Row style={{ gap: 16 }}><Column style={{ flex: "none" }}><Text>Payment terms</Text></Column>{second}</Row>]))));

  it('take as many sheets as pages with a List beside a text, and a flex: "none" label or price beside both', () => {
    const terms = (i: number) => <List><ListItem>{paragraph(6)}</ListItem><ListItem>{paragraph(9 + (i % 4))}</ListItem></List>;
    return sheeted({
      "a List beside a text": (i) => <Row style={{ gap: 16 }}><Text>{prose(12, 50 + i)[i % 12]}</Text><List type="number"><ListItem>{paragraph(12)}</ListItem><ListItem>{paragraph(14)}</ListItem></List></Row>,
      "a List beside a text and a label": (i) => <Row style={{ gap: 16 }}><Text style={{ flex: "none" }}>{`${1 + (i % 28)} May 2026`}</Text><Text>{prose(12, 50 + i)[i % 12]}</Text>{terms(i)}</Row>,
      "a List between a text and a price": (i) => <Row style={{ gap: 16 }}><Text>{prose(12, 50 + i)[i % 12]}</Text>{terms(i)}<Text style={{ flex: "none" }}>{`$${i},250.00`}</Text></Row>,
    });
  });

  it("have room for the widest page number in a flex: \"none\" label beside a logo", async () => {
    const design = (
      <Document {...liberated}>
        <PageHeader>
          <Row style={{ gap: 16 }}>
            <Image src={png(360, 120)} alt="" style={{ width: 120 }} />
            <Column><Divider /></Column>
            <Column style={{ flex: "none" }}><Text>Page <PageNumber /> of <PageNumber total /></Text></Column>
          </Row>
        </PageHeader>
        {prose(130, 65).map((text, i) => <Text key={i}>{text}</Text>)}
      </Document>
    );
    const { plan } = await renderPdf(design, filed);
    expect(plan.pages.length).toBeGreaterThan(10);
    const paginated = (await createPaginator(filed)).paginate(design);
    expect(paginated.plan.pages.map(({ parts }) => parts)).toEqual(plan.pages.map(({ parts }) => parts));
    // Its label on one line, on every page.
    const lines = JSON.stringify(plan.pages.map(({ header }) => header)).match(/"lines":\[[^\]]*\]/g)!;
    expect(lines).toHaveLength(plan.pages.length);
    for (const line of lines) expect(line.match(/"start"/g)).toHaveLength(1);
  });

  it("keep a merge tag typed in a text whole, at a line's end and at a page's", async () => {
    for (const margin of [48, 61, 74, 90]) {
      const design = (
        <Document size="A5" margin={margin} {...liberated}>
          <Text>{Array.from({ length: 48 }, (_, i) => `Dear customer number ${i + 1}, call us on {{customer_service_phone}} or write. `).join("")}</Text>
        </Document>
      );
      const { hidden, plan, html, printed } = await compared(design, filed);
      expect(plan.pages.length).toBeGreaterThan(1);
      expect(html.split("{{customer_service_phone}}"), `margin ${margin}`).toHaveLength(49);
      expect(hidden).toEqual([]);
      for (let i = 1; i <= 48; i++) expect(printed.join("")).toContain(`Dearcustomernumber${i},callus`);
    }
  });

  it("size an Image with only a width, only a maxWidth, or neither, the same", async () => {
    const src = png(1600, 800);
    const image = (style: object) => <Image id="photo" src={src} alt="" style={style} />;
    const places: Record<string, (child: ReactElement) => ReactElement> = {
      page: (child) => child,
      Section: (child) => <Section style={{ padding: 20 }}>{child}</Section>,
      Column: (child) => (
        <Row>
          <Column>{child}</Column>
          <Column>
            <Text>Beside</Text>
          </Column>
        </Row>
      ),
      Link: (child) => <Link href="https://example.test">{child}</Link>,
      header: (child) => <PageHeader>{child}</PageHeader>,
      footer: (child) => <PageFooter>{child}</PageFooter>,
    };
    for (const [place, around] of Object.entries(places)) {
      for (const style of [{ width: 200 }, { maxWidth: 300 }, { maxWidth: "50%" }, {}]) {
        const design = <Document>{around(image(style))}</Document>;
        const what = `${place}, ${JSON.stringify(style)}`;
        const node = (await layoutDocument(design)).nodes.find(({ id }) => id === "photo")!;
        const drawn = (await createPaginator()).paginate(design, { layout: true }).layout!.nodes.find(({ id }) => id === "photo")!;
        const page = await browser.newPage();
        await page.setContent((await render(design)).html);
        const box = (await page.locator("#photo").boundingBox())!;
        await page.close();
        for (const [name, { width, height }] of Object.entries({ node, drawn })) {
          expect(Math.abs(width - box.width), `${what}: ${name}'s width`).toBeLessThan(1);
          expect(Math.abs(height - box.height), `${what}: ${name}'s height`).toBeLessThan(1);
        }
      }
    }
  });

  it("fill a justified text's lines up to its margin, each on one line, whatever spaces are in it", async () => {
    const inter = new Uint8Array(readFileSync(new URL("../../../../../templates/_assets/fonts/Inter-400.ttf", import.meta.url)));
    const face = { family: "Inter", src: `data:font/ttf;base64,${Buffer.from(inter).toString("base64")}` };
    // A browser widens a no-break space too, draws a tab as a space and spaces in a row as one, and widens no narrow one.
    const spaces = { "a space": " ", "a no-break space": "\u00a0", "a narrow no-break space": "\u202f", "a tab": "\t", "two spaces": "  ", "a line separator": "\u2028" };
    const paginator = await createPaginator({ fonts: [{ family: "Inter", src: inter }] });
    const page = await browser.newPage();
    for (const [name, space] of Object.entries(spaces)) {
      const text = `Le prix total s’élève à 12_450,00_€ hors taxes_; il est payable sous 30 jours à compter de la réception de la facture. Le client peut résilier le contrat «_de plein droit_» en cas de manquement grave du prestataire, au § 4_bis. `.replace(/_/g, space).repeat(2);
      for (const columns of [2, 3, 4]) {
        const design = (
          <Document size="A4" margin={48} fonts={[face]} style={{ fontFamily: "Inter", fontSize: 13, textAlign: "justify" }}>
            <Row style={{ gap: 24 }}>{Array.from({ length: columns }, (_, i) => <Column key={i}><Text>{text}</Text></Column>)}</Row>
          </Document>
        );
        const { plan } = paginator.paginate(design);
        await page.setContent((await render(design, { plan })).html);
        await page.evaluate(() => document.fonts.ready);
        const lines = await page.evaluate(() =>
          [...document.querySelectorAll("p > span")].map((line) => {
            // Its last word's end (a line separator it ends in hangs past it).
            const words = [...line.textContent!.matchAll(/\S+/g)];
            const last = words[words.length - 1];
            const range = document.createRange();
            range.setStart(line.firstChild!, last.index!);
            range.setEnd(line.firstChild!, last.index! + last[0].length);
            return { height: line.getBoundingClientRect().height, short: line.parentElement!.getBoundingClientRect().right - range.getBoundingClientRect().right, last: !line.nextElementSibling };
          })
        );
        expect(lines.length).toBeGreaterThan(8 * columns);
        for (const line of lines) {
          expect(line.height, `${name}, ${columns}: on one line`).toBeLessThan(25);
          if (!line.last) expect(Math.abs(line.short), `${name}, ${columns}: line end`).toBeLessThan(1);
        }
      }
    }
    await page.close();
  });

  it("draw a justified paragraph's lines up to the margin in a font with kerning, split over pages or not", async () => {
    const inter = new Uint8Array(readFileSync(new URL("../../../../../templates/_assets/fonts/Inter-400.ttf", import.meta.url)));
    const face = { family: "Inter", src: `data:font/ttf;base64,${Buffer.from(inter).toString("base64")}` };
    for (const [count, pages] of [[200, 1], [500, 2]]) {
      const design = (
        <Document size="A5" fonts={[face]} style={{ fontFamily: "Inter" }}>
          <Text id="text" style={{ textAlign: "justify" }}>{`To Yvonne, AVATAR. ${paragraph(count)}`}</Text>
          <Text>After</Text>
        </Document>
      );
      const { pdf, plan } = await renderPdf(design, { fonts: [{ family: "Inter", src: inter }] });
      expect(plan.pages).toHaveLength(pages);
      const right = plan.pages.flatMap(({ parts }) => parts[0].lines ?? []).length;
      expect(right).toBeGreaterThan(5);
      // Each PDF line's last glyph's end, by its baseline: A5 is 419.53 points wide, its margin 36.
      const drawn = await (await getDocument({ data: pdf.slice(), useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise).getPage(1);
      const ends = new Map<number, number>();
      for (const item of (await drawn.getTextContent()).items)
        if ("str" in item && item.str.trim()) ends.set(Math.round(item.transform[5]), Math.max(ends.get(Math.round(item.transform[5])) ?? 0, item.transform[4] + item.width));
      const lines = [...ends.entries()].sort(([a], [b]) => b - a).map(([, end]) => end);
      // (All but its paragraph's last, and what's after it.)
      for (const end of pages === 1 ? lines.slice(0, -2) : lines) expect(Math.abs(end - 383.53), `${pages}: PDF line end`).toBeLessThan(0.5);
      const page = await browser.newPage();
      await page.setContent((await render(design, { plan })).html);
      // Chromium on Linux otherwise rounds each glyph's advance to a whole pixel on a screen, and a line ends a pixel or two off.
      await page.addStyleTag({ content: "#text { text-rendering: geometricPrecision; }" });
      await page.evaluate(() => document.fonts.ready);
      const short = await page.evaluate(() => {
        const text = document.querySelector("#text")!;
        const box = text.getBoundingClientRect();
        const range = document.createRange();
        const right = new Map<number, number>();
        const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode())
          for (const word of node.textContent!.matchAll(/\S+/g)) {
            range.setStart(node, word.index!);
            range.setEnd(node, word.index! + word[0].length);
            for (const rect of range.getClientRects()) right.set(Math.round(rect.top), Math.max(right.get(Math.round(rect.top)) ?? 0, rect.right));
          }
        return [...right.entries()].sort(([a], [b]) => a - b).map(([, end]) => box.right - end);
      });
      await page.close();
      for (const gap of pages === 1 ? short.slice(0, -1) : short) expect(Math.abs(gap), `${pages}: print line end`).toBeLessThan(1);
    }
  });
});

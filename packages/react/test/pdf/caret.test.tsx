/**
 * Where a caret goes on a Document's pages (caretAt(), caretBox()) and what a selection covers (selectionBoxes()), from
 * a paginator's layout with its lines: each line where its PDF draws it, read back with pdf.js, and each character
 * where it's drawn (the measuring test holds every character's edges to react-pdf's own, drawn).
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { ReactElement } from "react";
import { Button, Document, Image, LineBreak, Link, List, ListItem, PageFooter, PageHeader, PageNumber, Section, Span, Table, TableCell, TableRow, Text } from "@hyper-elements/react";
import { caretAt, caretBox, createPaginator, renderPdf, selectionBoxes, type DocumentLayout, type DocumentLine, type DocumentNode } from "../../src/pdf";
import { arabic, arabicSentences } from "./arabic";
import { glyphs } from "./operators";
import { png } from "./png";

const sentences = (count: number, what: string) => Array.from({ length: count }, (_, i) => `Sentence ${i + 1} of ${what}.`).join(" ");
const liberation = new Uint8Array(readFileSync(join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-Regular.ttf")));
const fonts = [
  { family: "Noto Arabic", src: arabic },
  { family: "Liberation", src: liberation },
];

/** A Document with text of each kind a caret goes in: every alignment, a paragraph across pages, a list, a table, a button. */
const report = (
  <Document>
    <PageHeader>
      <Text style={{ fontSize: 10 }}>Quarterly report</Text>
    </PageHeader>
    {(["left", "center", "right", "justify"] as const).map((textAlign) => (
      <Text key={textAlign} style={{ textAlign }}>
        {sentences(8, textAlign)} <Span style={{ fontWeight: 700 }}>In bold.</Span> {sentences(3, `${textAlign}, after`)}
      </Text>
    ))}
    <Text style={{ textAlign: "justify" }}>{sentences(200, "one long paragraph")}</Text>
    <List type="number">
      <ListItem>{sentences(6, "a list item")}</ListItem>
    </List>
    <Table>
      <TableRow>
        <TableCell>{sentences(3, "a cell")}</TableCell>
        <TableCell>$1.00</TableCell>
      </TableRow>
    </Table>
    <Section>
      <Button href="https://example.com">Read more</Button>
    </Section>
  </Document>
);

const laidOut = async (design: ReactElement): Promise<DocumentLayout> => (await (await createPaginator({ fonts })).paginate(design, { layout: true })).layout!;
const lined = (layout: DocumentLayout) => layout.nodes.filter((node): node is DocumentNode & { lineBoxes: DocumentLine[]; text: string } => !!node.lineBoxes);
/** px in PDF points. */
const pt = (px: number) => px * 0.75;

describe("a paginator's layout with its lines", () => {
  it("has each character where its PDF draws it: the caret before it where its glyph starts", async () => {
    const layout = await laidOut(report);
    const { pdf } = await renderPdf(report, { fonts });
    const document = await getDocument({ data: pdf.slice(), useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
    const nodes = lined(layout);
    // Each kind has its lines: the paragraphs, the one across pages on each, the list item's, the cell's, the button's.
    expect(new Set(nodes.map((node) => node.type))).toEqual(new Set(["Text", "ListItem", "TableCell", "Button"]));
    expect(nodes.some((node) => node.part > 0)).toBe(true);
    let checked = 0;
    for (let n = 1; n <= document.numPages; n++) {
      const drawn = await glyphs(await document.getPage(n));
      for (const node of nodes.filter((node) => node.page === n)) {
        for (const line of node.lineBoxes) {
          const words = node.text.slice(line.start, line.end).trimEnd();
          if (!words) continue;
          // The glyphs on its baseline, across it, left to right: its characters (a space it ends in, or a hyphen where a
          // word is broken, after them).
          const on = drawn.filter((glyph) => Math.abs(glyph.baseline - pt(line.baseline)) < 0.3 && glyph.x >= pt(line.x) - 0.5 && glyph.x <= pt(line.x + line.width) + 0.5).sort((a, b) => a.x - b.x);
          expect([words, `${words}-`], `${node.path} on page ${n}`).toContain(on.map((glyph) => glyph.text).join("").trimEnd());
          words.split("").forEach((_, i) => {
            const caret = caretBox(layout, { path: node.path, offset: line.start + i, page: n })!;
            expect(Math.abs(pt(caret.x) - on[i].x), `${node.path} on page ${n}, character ${line.start + i}`).toBeLessThan(0.05);
          });
          checked += words.length;
        }
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });

  it("puts a caret at a place back where it's drawn, at each offset of each line (caretAt() of caretBox())", async () => {
    const layout = await laidOut(report);
    for (const node of lined(layout)) {
      for (const line of node.lineBoxes) {
        for (let offset = line.start; offset <= line.end; offset++) {
          const box = caretBox(layout, { path: node.path, offset, page: node.page })!;
          const back = caretAt(layout, { page: box.page, x: box.x, y: box.y + box.height / 2 })!;
          expect(back.path).toBe(node.path);
          // The offset it's at, or one drawn in the same place (where a line's spaces end it, or a run meets the next),
          // on the side it was found: caretBox() of it is the same box, on the same line.
          expect(caretBox(layout, back), `${node.path} at ${offset}`).toEqual(box);
        }
      }
    }
  });

  it("puts the caret at the start of the next line after a line's last character, or (affinity before) at the end of its own", async () => {
    const layout = await laidOut(report);
    const node = lined(layout).find((node) => node.text.startsWith("Sentence 1 of left"))!;
    const [first, second] = node.lineBoxes;
    expect(first.end).toBe(second.start);
    const after = caretBox(layout, { path: node.path, offset: first.end })!;
    const before = caretBox(layout, { path: node.path, offset: first.end, affinity: "before" })!;
    expect(after).toEqual({ page: 1, x: second.x, y: second.y, height: second.height });
    expect(before.y).toBe(first.y);
    expect(before.x).toBeGreaterThan(second.x + 100);
    // On the next page, where a paragraph goes on: its first line there.
    const long = lined(layout).filter((node) => node.text.startsWith("Sentence 1 of one long"));
    expect(long.length).toBeGreaterThan(1);
    const [here, next] = long;
    const end = here.lineBoxes[here.lineBoxes.length - 1].end;
    expect(caretBox(layout, { path: here.path, offset: end })!.page).toBe(next.page);
    expect(caretBox(layout, { path: here.path, offset: end, affinity: "before" })!.page).toBe(here.page);
  });

  it("selects a stretch of text: a box on each line it's on, from caret to caret, across pages", async () => {
    const layout = await laidOut(report);
    const node = lined(layout).find((node) => node.text.startsWith("Sentence 1 of left"))!;
    const [first, second] = node.lineBoxes;
    // "Sentence 2" on the first line: from its caret to its caret.
    const from = node.text.indexOf("Sentence 2");
    const [box] = selectionBoxes(layout, { path: node.path, start: from, end: from + "Sentence 2".length });
    expect(box.x).toBe(caretBox(layout, { path: node.path, offset: from })!.x);
    expect(box.x + box.width).toBeCloseTo(caretBox(layout, { path: node.path, offset: from + "Sentence 2".length })!.x, 1);
    expect(box.y).toBe(first.y);
    // From the first line's middle into the second: two boxes.
    const across = selectionBoxes(layout, { path: node.path, start: from, end: second.start + 5 });
    expect(across.map(({ y }) => y)).toEqual([first.y, second.y]);
    // The long paragraph, all of it: a box on each of its lines on each page.
    const long = lined(layout).filter((node) => node.text.startsWith("Sentence 1 of one long"));
    const all = selectionBoxes(layout, { path: long[0].path, start: 0, end: long[0].text.length });
    expect(all.length).toBe(long.reduce((sum, node) => sum + node.lineBoxes.length, 0));
    expect(new Set(all.map((box) => box.page))).toEqual(new Set(long.map((node) => node.page)));
  });

  it("puts a caret in text written right to left from its right, English words in it left to right, each where it's drawn", async () => {
    const words = `${arabicSentences(1)} PDF ${arabicSentences(1, 2)}`;
    const design = (
      <Document dir="rtl" style={{ fontFamily: "Noto Arabic" }}>
        <Text>{words}</Text>
      </Document>
    );
    const layout = await laidOut(design);
    const [node] = lined(layout);
    const [line] = node.lineBoxes;
    expect(node.text).toBe(words);
    // The caret before its first character is at its right, after its last at its left.
    expect(caretBox(layout, { path: node.path, offset: 0 })!.x).toBeCloseTo(line.x + line.width, 1);
    expect(caretBox(layout, { path: node.path, offset: words.length })!.x).toBeCloseTo(line.x, 1);
    // "PDF", left to right: P, D and F each further right, in a run of its own.
    const p = words.indexOf("PDF");
    const xs = [0, 1, 2, 3].map((i) => caretBox(layout, { path: node.path, offset: p + i, affinity: i === 0 ? "after" : "before" })!.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    const run = line.runs.find((run) => run.start <= p && run.end >= p + 3 && !run.rtl)!;
    expect(run).toBeDefined();
    // A caret placed at P's left is before it.
    expect(caretAt(layout, { page: 1, x: xs[0] + 0.1, y: line.y + 1 })!.offset).toBe(p);
    // "PD": one box. "F" and the Arabic word after "PDF ", written on together: drawn apart, with "PD" between (the
    // word is left of "PDF", the F at its right), so two boxes.
    expect(selectionBoxes(layout, { path: node.path, start: p, end: p + 2 })).toHaveLength(1);
    const end = words.indexOf(" ", p + 4);
    const split = selectionBoxes(layout, { path: node.path, start: p + 2, end });
    expect(split).toHaveLength(2);
    expect(split.every((box) => box.y === line.y)).toBe(true);
    const pd = selectionBoxes(layout, { path: node.path, start: p, end: p + 2 })[0];
    expect(split.some((box) => box.x + box.width <= pd.x + 0.01) && split.some((box) => box.x >= pd.x + pd.width - 0.01)).toBe(true);
  });

  it("puts a caret in text with no right-to-left letter in a Document that runs right to left, its last mark drawn first", async () => {
    const texts = ["Acme Inc.", "Questions?", "Acme Inc", "Total (EUR): 100."];
    const layout = await laidOut(
      <Document dir="rtl" style={{ fontFamily: "Liberation" }}>
        {texts.map((text) => (
          <Text key={text}>{text}</Text>
        ))}
        <List>
          <ListItem>Paid in full.</ListItem>
        </List>
      </Document>
    );
    const nodes = lined(layout);
    expect(nodes.map((node) => node.text)).toEqual([...texts, "Paid in full."]);
    const [inc] = nodes;
    const [line] = inc.lineBoxes;
    expect([line.start, line.end]).toEqual([0, 9]);
    // Its words left to right; its full stop, which runs right to left, on their left: the caret after it furthest left.
    const at = (offset: number, affinity: "before" | "after" = "after") => caretBox(layout, { path: inc.path, offset, affinity })!.x;
    expect(at(1)).toBeGreaterThan(at(0));
    expect(at(9, "before")).toBeCloseTo(line.x, 1);
    expect(at(0)).toBeGreaterThan(line.x);
  });

  it("puts a caret in text with a soft hyphen, which isn't in its text as drawn: each character where it's drawn", async () => {
    const design = (text: string) => (
      <Document style={{ fontFamily: "Liberation" }}>
        <Text style={{ width: 160 }}>{text}</Text>
      </Document>
    );
    const layout = await laidOut(design("The co\u00adoperative meets on Monday in the donau\u00addampf\u00adschiff\u00adfahrt office."));
    const [node] = lined(layout);
    expect(node.text).toBe("The cooperative meets on Monday in the donaudampfschifffahrt office.");
    const { lineBoxes } = node;
    expect(lineBoxes[0].start).toBe(0);
    expect(lineBoxes[lineBoxes.length - 1].end).toBe(node.text.length);
    // Broken at one of them, in the word: the next line starts where that one ends.
    const broken = lineBoxes.findIndex((line, i) => i > 0 && /\S$/.test(node.text.slice(0, line.start)));
    expect(broken).toBeGreaterThan(0);
    expect(["donau", "donaudampf", "donaudampfschiff"].map((part) => node.text.indexOf("donau") + part.length)).toContain(lineBoxes[broken].start);
    // Its first line's characters are where the same words without one are.
    const [plain] = lined(await laidOut(design(node.text)));
    expect(lineBoxes[0].runs[0].carets.slice(0, 10)).toEqual(plain.lineBoxes[0].runs[0].carets.slice(0, 10));
  });

  it("finds a caret on the side it's placed: the end of a line broken inside a word, where right-to-left text meets left-to-right", async () => {
    // A word broken by a hyphen where its line ends (no space between): the end of a line is the next's start.
    const long = await laidOut(
      <Document style={{ fontFamily: "Liberation" }}>
        <Text style={{ width: 200 }}>{"Internationalization ".repeat(6)}</Text>
      </Document>
    );
    const [node] = lined(long);
    const [first, second] = node.lineBoxes;
    expect(first.end).toBe(second.start);
    expect(node.text[first.end - 1]).not.toBe(" ");
    // Right of its first line's last character: the end of that line, not the next's start.
    const end = caretAt(long, { page: 1, x: first.x + first.width + 2, y: first.y + first.height / 2 })!;
    expect(end).toMatchObject({ offset: first.end, affinity: "before" });
    expect(caretBox(long, end)!.y).toBe(first.y);
    // At the next line's start: that line's.
    const start = caretAt(long, { page: 1, x: second.x, y: second.y + second.height / 2 })!;
    expect(start).toMatchObject({ offset: second.start, affinity: "after" });
    expect(caretBox(long, start)!.y).toBe(second.y);
    // "PDF" in Arabic: its first offset at the Arabic word's end (before), and at P's left (after), drawn apart.
    const words = `${arabicSentences(1)} PDF ${arabicSentences(1, 2)}`;
    const bidi = await laidOut(
      <Document dir="rtl" style={{ fontFamily: "Noto Arabic" }}>
        <Text>{words}</Text>
      </Document>
    );
    const [text] = lined(bidi);
    const offset = words.indexOf("PDF");
    for (const affinity of ["before", "after"] as const) {
      const box = caretBox(bidi, { path: text.path, offset, affinity })!;
      const hit = caretAt(bidi, { page: box.page, x: box.x, y: box.y + box.height / 2 })!;
      expect(hit, affinity).toMatchObject({ offset, affinity });
      expect(caretBox(bidi, hit)).toEqual(box);
    }
    expect(Math.abs(caretBox(bidi, { path: text.path, offset, affinity: "before" })!.x - caretBox(bidi, { path: text.path, offset })!.x)).toBeGreaterThan(10);
  });

  it("puts a caret in a Link of words on its own, as in a Button: clicked, its words, not the block after it", async () => {
    const layout = await laidOut(
      <Document style={{ fontFamily: "Liberation" }}>
        <Link href="https://example.test">click me</Link>
        <Text>End</Text>
      </Document>
    );
    const link = layout.nodes.find((node) => node.type === "Link")!;
    expect(link.text).toBe("click me");
    expect(link.lineBoxes).toHaveLength(1);
    const [line] = link.lineBoxes!;
    const hit = caretAt(layout, { page: 1, x: line.x + line.width / 2, y: line.y + line.height / 2 })!;
    expect(hit.path).toBe(link.path);
    expect(hit.offset).toBeGreaterThan(0);
    expect(hit.offset).toBeLessThan(8);
    expect(caretBox(layout, { path: link.path, offset: 8 })).toMatchObject({ page: 1, y: line.y });
  });

  it("puts a caret in the block that starts where another ends: a paragraph's top, a cell's left", async () => {
    const layout = await laidOut(
      <Document style={{ fontFamily: "Liberation" }}>
        <Text>Above</Text>
        <Text id="below">Below</Text>
        <Table>
          <TableRow>
            <TableCell style={{ textAlign: "right" }}>1</TableCell>
            <TableCell id="cell">2</TableCell>
          </TableRow>
        </Table>
      </Document>
    );
    for (const id of ["below", "cell"]) {
      const { path, lineBoxes } = layout.nodes.find((node) => node.id === id)!;
      expect(caretAt(layout, { page: 1, x: lineBoxes![0].x, y: lineBoxes![0].y }), id).toMatchObject({ path, offset: 0 });
    }
  });

  it("puts a caret in an empty list item, and in one with only a List in it", async () => {
    const design = (
      <Document style={{ fontFamily: "Liberation" }}>
        <List>
          <ListItem>First</ListItem>
          <ListItem id="empty" />
          <ListItem id="outer">
            <List>
              <ListItem id="nested">Nested</ListItem>
            </List>
          </ListItem>
        </List>
      </Document>
    );
    const layout = await laidOut(design);
    const node = (id: string) => layout.nodes.find((node) => node.id === id)!;
    const empty = caretBox(layout, { path: node("empty").path, offset: 0 })!;
    expect(empty).toMatchObject({ page: 1, height: node("nested").lineBoxes![0].height });
    expect(empty.y).toBeCloseTo(node("empty").y, 1);
    for (const x of [empty.x, empty.x + 200]) expect(caretAt(layout, { page: 1, x, y: empty.y + empty.height / 2 })).toMatchObject({ path: node("empty").path, offset: 0 });
    expect(caretBox(layout, { path: node("outer").path, offset: 0 })).toMatchObject({ y: node("nested").lineBoxes![0].y });
    // Its text is the nested item's, whose start is there too.
    const nested = node("nested").lineBoxes![0];
    expect(caretAt(layout, { page: 1, x: nested.x, y: nested.y + 1 })!.path).toBe(node("nested").path);
    // As tall as it was, its marker's line.
    expect(node("empty").height).toBeCloseTo(node("nested").height, 1);
  });

  it("puts a caret in an empty text, and after a line break a text ends in, where its first character would go", async () => {
    const layout = await laidOut(
      <Document style={{ fontFamily: "Liberation" }}>
        <Text id="empty">{""}</Text>
        <Text id="centered" style={{ textAlign: "center" }}>{""}</Text>
        <Text id="broken">{"A line\n"}</Text>
        <Text id="next">Next</Text>
      </Document>
    );
    const node = (id: string) => layout.nodes.find((node) => node.id === id)!;
    const next = node("next").lineBoxes![0];
    // An empty text: a line as tall as one of its text, with no characters, at its start (its alignment's).
    for (const id of ["empty", "centered"]) {
      const [line] = node(id).lineBoxes!;
      expect(line, id).toMatchObject({ start: 0, end: 0, width: 0, height: next.height });
      expect(caretBox(layout, { path: node(id).path, offset: 0 }), id).toMatchObject({ x: line.x, y: line.y });
    }
    // It has no height, so its line lies over the text after it: a click at that text's start is that text's.
    const start = caretBox(layout, { path: node("broken").path, offset: 0 })!;
    expect(caretAt(layout, { page: 1, x: start.x, y: start.y + start.height / 2 })).toMatchObject({ path: node("broken").path, offset: 0 });
    // And in the left margin beside it.
    expect(caretAt(layout, { page: 1, x: start.x - 20, y: start.y + start.height / 2 })).toMatchObject({ path: node("broken").path, offset: 0 });
    const content = node("empty");
    expect(node("empty").lineBoxes![0].x).toBe(content.x);
    expect(node("centered").lineBoxes![0].x).toBeCloseTo(content.x + content.width / 2, 0);
    // After a line break it ends in: a line under its last, as tall.
    const [line, after] = node("broken").lineBoxes!;
    expect(node("broken").lineBoxes).toHaveLength(2);
    expect(after).toMatchObject({ start: 7, end: 7, width: 0, y: line.y + line.height, height: line.height });
    expect(caretBox(layout, { path: node("broken").path, offset: 7 })).toEqual({ page: 1, x: content.x, y: after.y, height: after.height });
  });

  it("puts a caret after the line break a text that goes on to another page ends in, and hashes its page with it", async () => {
    const design = (breaks: number) => (
      <Document>
        <Text>
          {Array.from({ length: 45 }, (_, i) => `Line ${i + 1}`).join("\n")}
          {Array.from({ length: breaks }, (_, i) => (
            <LineBreak key={i} />
          ))}
        </Text>
      </Document>
    );
    const paginator = await createPaginator({ fonts });
    const { layout, plan } = paginator.paginate(design(1), { layout: true });
    const parts = lined(layout!);
    expect(parts.map((node) => node.page)).toEqual([1, 2]);
    const last = parts[1];
    expect(last.text).toHaveLength(351);
    const [line, after] = last.lineBoxes.slice(-2);
    expect(after).toMatchObject({ start: 351, end: 351, width: 0, y: line.y + line.height, height: line.height });
    expect(caretBox(layout!, { path: last.path, offset: 351 })).toEqual({ page: 2, x: line.x, y: after.y, height: after.height });
    // Its page changed by the line break; the page before not.
    const without = paginator.paginate(design(0), { layout: true }).plan;
    expect(plan.pages[0].hash).toBe(without.pages[0].hash);
    expect(plan.pages[1].hash).not.toBe(without.pages[1].hash);
    // Broken again (Enter pressed twice, three times): each break's line under the last, its caret on it.
    for (const breaks of [2, 3]) {
      const { layout } = paginator.paginate(design(breaks), { layout: true });
      const again = lined(layout!)[1];
      expect(again.text).toHaveLength(350 + breaks);
      for (let i = 1; i <= breaks; i++) {
        const offset = 350 + i;
        expect(caretBox(layout!, { path: again.path, offset }), `${breaks} breaks, offset ${offset}`).toEqual({ page: 2, x: line.x, y: line.y + line.height * i, height: line.height });
      }
    }
  });

  it("puts a caret in a list item's own text where a list follows it in the item, each paragraph its own", async () => {
    const layout = await laidOut(
      <Document style={{ fontFamily: "Liberation" }}>
        <List>
          <ListItem>First item</ListItem>
          <ListItem>
            Own text of the second
            <List>
              <ListItem>Nested one</ListItem>
            </List>
          </ListItem>
        </List>
      </Document>
    );
    const second = layout.nodes.find((node) => node.path === "root.children[0].children[1]")!;
    expect(second.text).toBe("Own text of the second");
    const [line] = second.lineBoxes!;
    const hit = caretAt(layout, { page: 1, x: line.x + line.width / 2, y: line.y + line.height / 2 })!;
    expect(hit.path).toBe(second.path);
    expect(hit.offset).toBeGreaterThan(0);
    expect(hit.offset).toBeLessThan(second.text!.length);
    // The nested item's text is its own.
    const nested = layout.nodes.find((node) => node.path === "root.children[0].children[1].children[1].children[0]")!;
    expect(nested.text).toBe("Nested one");
  });

  it("has a split paragraph's blank line where the paragraph drawn whole has it, with its carets, in every alignment", async () => {
    // A letter that fits its page, or, with a deep bottom margin, goes on to a second, its first part drawn line by line.
    // Between its greeting's line break and its body's: nothing, spaces, or spaces in a larger size (a line 72px tall).
    const blanks = { nothing: "", spaces: "   ", large: <Span style={{ fontSize: 48 }}>{"   "}</Span> };
    const letter = (split: boolean, textAlign: "left" | "center" | "right", blank: ReactElement | string) => (
      <Document margin={{ top: 48, right: 48, bottom: split ? 900 : 48, left: 48 }} style={{ fontFamily: "Liberation" }}>
        <Text style={{ textAlign }}>
          Dear Ms Rivera,
          <LineBreak />
          {blank}
          <LineBreak />
          Thank you for your order. {sentences(20, "the letter")}
        </Text>
      </Document>
    );
    const paginator = await createPaginator({ fonts });
    const cases = [...Object.entries(blanks).map(([name, blank]) => ["left", name, blank] as const), ["center", "nothing", ""] as const, ["right", "nothing", ""] as const];
    for (const [textAlign, name, blank] of cases) {
      const what = `${textAlign}, ${name}`;
      const whole = paginator.paginate(letter(false, textAlign, blank), { layout: true }).layout!;
      const split = paginator.paginate(letter(true, textAlign, blank), { layout: true }).layout!;
      expect(split.nodes.filter((node) => node.path === "root.children[0]").length, what).toBeGreaterThan(1);
      // Its greeting, the blank line after its line break, and the top of the line its body starts on (drawn with the
      // room its spaces were given, it can sit a point or two across from where the paragraph whole sets it).
      const first = (layout: DocumentLayout) =>
        layout.nodes
          .find((node) => node.path === "root.children[0]" && node.page === 1)!
          .lineBoxes!.slice(0, 3)
          .map(({ start, end, x, y, height }, i) => (i < 2 ? { start, end, x, y, height } : { start, y }));
      expect(first(split), what).toEqual(first(whole));
      const [, line] = first(whole) as Array<{ start: number; end: number; height: number }>;
      expect(line.start, what).toBe(16);
      expect(line.height, what).toBe(name === "large" ? 72 : 24);
      for (let offset = 0; offset <= line.end; offset++) {
        const { x, ...at } = caretBox(whole, { path: "root.children[0]", offset })!;
        const { x: splitX, ...splitAt } = caretBox(split, { path: "root.children[0]", offset, page: 1 })!;
        expect(splitAt, `${what}: offset ${offset}`).toEqual(at);
        expect(splitX, `${what}: offset ${offset}`).toBeCloseTo(x, 1);
      }
    }
  });

  it("has a footer's text on each page as that page draws it, its page number in it, on pages its content went on to", async () => {
    const layout = await laidOut(
      <Document>
        <PageFooter>
          <Text>Page <PageNumber /> of <PageNumber total /></Text>
        </PageFooter>
        <Text>{sentences(150, "a text that goes on")}</Text>
      </Document>
    );
    const footers = lined(layout).filter((node) => node.text.startsWith("Page"));
    expect(footers.map(({ page, text }) => ({ page, text }))).toEqual([
      { page: 1, text: "Page 1 of 2" },
      { page: 2, text: "Page 2 of 2" },
    ]);
    const [, second] = footers;
    expect(caretBox(layout, { path: second.path, offset: 6, page: 2 })).toMatchObject({ page: 2, y: second.lineBoxes[0].y });
  });

  it("puts a footer's caret on its first page where no page is asked for, whatever its affinity: its number longer on a later page", async () => {
    const layout = await laidOut(
      <Document>
        <PageFooter>
          <Text>Page <PageNumber /> of <PageNumber total /></Text>
        </PageFooter>
        <Text>{sentences(1000, "a text that goes on")}</Text>
      </Document>
    );
    const footers = lined(layout).filter((node) => node.text.startsWith("Page"));
    expect(footers.map(({ text }) => text)).toEqual(Array.from({ length: 10 }, (_, i) => `Page ${i + 1} of 10`));
    for (const affinity of ["before", "after"] as const) {
      for (const offset of [0, 1, 12]) expect(caretBox(layout, { path: footers[0].path, offset, affinity })?.page, `${affinity} ${offset}`).toBe(1);
      // Asked for, its page's own.
      expect(caretBox(layout, { path: footers[0].path, offset: 13, affinity, page: 10 })?.page).toBe(10);
    }
  });

  it("has a page number's text in the content as the page it went on to draws it, with its lines", async () => {
    const layout = await laidOut(
      <Document size="A5">
        {Array.from({ length: 40 }, (_, i) => (
          <Text key={i}>Record {i + 1}</Text>
        ))}
        <Text id="number">
          Body page <PageNumber /> of <PageNumber total />
        </Text>
      </Document>
    );
    const node = layout.nodes.find(({ id }) => id === "number")!;
    expect(node.page).toBe(2);
    expect(node.text).toBe("Body page 2 of 2");
    expect(node.lineBoxes).toHaveLength(1);
    expect(caretBox(layout, { path: node.path, offset: 10, page: 2 })).toMatchObject({ page: 2, y: node.lineBoxes![0].y });
  });

  it("has a text that goes on to other pages with each page's numbers in it, as that page draws it, its carets on them", async () => {
    // Measured with the widest number (10) in each line; drawn with each page's own.
    const layout = await laidOut(
      <Document size="A5" margin={{ top: 300, bottom: 300, left: 48, right: 48 }}>
        <Text>
          {Array.from({ length: 78 }, (_, i) => (
            <Span key={i}>
              Row {i + 1} on <PageNumber /> end{i < 77 ? "\n" : ""}
            </Span>
          ))}
        </Text>
      </Document>
    );
    const parts = lined(layout);
    expect(parts.length).toBe(10);
    for (const node of parts) {
      expect(node.text.split("\n")[0], `page ${node.page}`).toBe(`Row 1 on ${node.page} end`);
      expect(node.chars).toEqual({ start: node.lineBoxes[0].start, end: node.lineBoxes[node.lineBoxes.length - 1].end });
      for (const line of node.lineBoxes) {
        expect(node.text.slice(line.start, line.end), `page ${node.page}`).toMatch(new RegExp(`^Row \\d+ on ${node.page} end$`));
        // Its last character selected, and found at its right edge.
        const [box] = selectionBoxes(layout, { path: node.path, start: line.end - 1, end: line.end }).filter((found) => found.page === node.page);
        expect(box?.width, `page ${node.page}`).toBeGreaterThan(0);
        expect(caretAt(layout, { page: node.page, x: line.x + line.width, y: line.y + line.height / 2 })).toMatchObject({ path: node.path, offset: line.end });
      }
    }
  });

  it("counts each image in a line as one character before a page's numbers: each line starts and ends where the page draws it", async () => {
    // Measured with the widest number (10), drawn with each page's own: each line after one starts a character sooner.
    const design = (image: boolean) => (
      <Document size="A5" margin={{ top: 300, bottom: 300, left: 48, right: 48 }}>
        <Text>
          {["a", "b", "c"].map((key) => (image ? <Image key={key} src={{ src: png(8, 8), width: 8, height: 8 }} alt="" /> : "#"))}
          {Array.from({ length: 39 }, (_, i) => (
            <Span key={i}>
              Row {i + 1} on{"\n"}
              <PageNumber /> end{i < 38 ? "\n" : ""}
            </Span>
          ))}
        </Text>
      </Document>
    );
    const rows = (layout: DocumentLayout) => lined(layout).map((node) => ({ page: node.page, chars: node.chars, rows: node.lineBoxes.map(({ start, end }) => [start, end, node.text.slice(start, end)]) }));
    const layout = await laidOut(design(true));
    const found = rows(layout);
    expect(found).toHaveLength(10);
    const texts = found.flatMap(({ page, rows }) => rows.map(([, , text]) => ({ page, text: String(text) })));
    expect(texts).toHaveLength(78);
    texts.forEach(({ page, text }, i) => expect(i ? text : text.slice(3), `line ${i}`).toBe(i % 2 ? `${page} end` : `Row ${i / 2 + 1} on`));
    // As with a character in each image's place.
    expect(found.map(({ rows, ...node }) => ({ ...node, rows: rows.map(([start, end]) => [start, end]) }))).toEqual(rows(await laidOut(design(false))).map(({ rows, ...node }) => ({ ...node, rows: rows.map(([start, end]) => [start, end]) })));
  });

  it("has each page's numbers in a text that goes on where they take as many digits as those it was measured with", async () => {
    // Measured on page 1, drawn on 1 and 2: every offset the same, the number not.
    const layout = await laidOut(
      <Document size="A5" margin={{ top: 300, bottom: 300, left: 48, right: 48 }}>
        <Text>
          {Array.from({ length: 14 }, (_, i) => (
            <Span key={i}>
              Row {i + 1} on <PageNumber /> end{i < 13 ? "\n" : ""}
            </Span>
          ))}
        </Text>
      </Document>
    );
    const parts = lined(layout);
    expect(parts.map((node) => node.page)).toEqual([1, 2]);
    const rows = parts.flatMap((node) => node.lineBoxes.map((line) => node.text.slice(line.start, line.end)));
    expect(rows).toEqual(Array.from({ length: 14 }, (_, i) => `Row ${i + 1} on ${i < parts[0].lineBoxes.length ? 1 : 2} end`));
  });

  it("puts a caret in a text a transform draws longer, its text as drawn: an uppercase \"Straße\" before an amount", async () => {
    const design = (more: number) => (
      <Document>
        <Text>
          <Span style={{ textTransform: "uppercase" }}>Straße</Span>
          <LineBreak />
          100 EUR due
          {Array.from({ length: more }, (_, i) => [<LineBreak key={i} />, `Line ${i + 1}`])}
        </Text>
        <Text>Next</Text>
      </Document>
    );
    const layout = await laidOut(design(0));
    const [node, next] = lined(layout);
    expect(node.text).toBe("STRASSE\n100 EUR due");
    expect(node.lineBoxes.map((line) => node.text.slice(line.start, line.end))).toEqual(["STRASSE", "100 EUR due"]);
    // Clicked on the amount: in it, not in the Text after it.
    expect(next.text).toBe("Next");
    expect(caretAt(layout, { page: 1, x: 55, y: 78 })).toMatchObject({ path: node.path, offset: 9 });
    const [, amount] = node.lineBoxes;
    expect(caretBox(layout, { path: node.path, offset: 8 })).toEqual({ page: 1, x: amount.x, y: amount.y, height: amount.height });
    // Going on to a second page: each part's lines in the text as drawn, which is a character longer than as written.
    const parts = lined(await laidOut(design(47))).slice(0, 2);
    expect(parts.map((part) => part.page)).toEqual([1, 2]);
    const lines = ["STRASSE", "100 EUR due", ...Array.from({ length: 47 }, (_, i) => `Line ${i + 1}`)];
    for (const part of parts) {
      expect(part.text).toBe(lines.join("\n"));
      expect(part.chars).toEqual({ start: part.lineBoxes[0].start, end: part.lineBoxes[part.lineBoxes.length - 1].end });
    }
    expect(parts.flatMap((part) => part.lineBoxes.map((line) => part.text.slice(line.start, line.end)))).toEqual(lines);
    // After a line break it ends in, too.
    const broken = await laidOut(
      <Document>
        <Text style={{ textTransform: "uppercase" }}>
          Straße
          <LineBreak />
        </Text>
      </Document>
    );
    expect(caretBox(broken, { path: "root.children[0]", offset: 8 })).toMatchObject({ page: 1, y: 72 });
  });

  it("lays out and draws the pages a view asks for only, each as it is in the whole layout, and says which pages changed", async () => {
    const report = (typed: string) => (
      <Document>
        <PageFooter>
          <Text>
            Page <PageNumber /> of <PageNumber total />
          </Text>
        </PageFooter>
        {Array.from({ length: 50 }, (_, i) => (
          <Text key={i}>{sentences(12, `paragraph ${i}${i === 45 ? typed : ""}`)}</Text>
        ))}
      </Document>
    );
    const paginator = await createPaginator({ fonts });
    const whole = paginator.paginate(report(""), { layout: true, svg: true });
    const pages = whole.plan.pages.length;
    expect(pages).toBeGreaterThan(3);
    const some = paginator.paginate(report(""), { layout: { pages: [2] }, svg: { pages: [2, 3] } });
    expect(some.plan).toEqual(whole.plan);
    // Its layout: page 2's nodes, each as in the whole layout; every page's paper and room.
    expect(some.layout!.only).toEqual([2]);
    expect(some.layout!.nodes).toEqual(whole.layout!.nodes.filter((node) => node.page === 2));
    expect(some.layout!.pages).toEqual(whole.layout!.pages);
    // Its SVG: pages 2 and 3, as in the whole; the others not drawn.
    expect(some.svg!.map((svg, i) => (svg === undefined ? undefined : svg === whole.svg![i]))).toEqual(whole.svg!.map((_, i) => (i === 1 || i === 2 ? true : undefined)));
    // Every page's room as the whole layout has it, a footer that grows a digit's too, asked for or not.
    const footed = (
      <Document size="A5">
        <PageFooter>
          <Text style={{ width: 68, fontFamily: "Courier" }}>
            Page# <PageNumber />
          </Text>
        </PageFooter>
        {Array.from({ length: 270 }, (_, i) => (
          <Text key={i}>Record {i + 1}</Text>
        ))}
      </Document>
    );
    const full = paginator.paginate(footed, { layout: true, diagnostics: false });
    expect(full.plan.pages.length).toBeGreaterThanOrEqual(10);
    expect(paginator.paginate(footed, { layout: { pages: [10] }, diagnostics: false }).layout!.pages).toEqual(full.layout!.pages);
    // A page it wasn't laid out for: said, not an empty answer.
    expect(() => caretAt(some.layout!, { page: 1, x: 100, y: 100 })).toThrow(/pages 2 only, not page 1/);
    // Each page's hash: the same where nothing on it changed. Typed into the paragraph on the last page, the pages before
    // it are as they were; the page it's on isn't.
    const typed = paginator.paginate(report(" and more"), { diagnostics: false });
    expect(typed.plan.pages).toHaveLength(pages);
    const last = typed.plan.pages.findIndex((page) => page.parts.some((part) => part.path === "root.children[46]"));
    expect(last).toBeGreaterThan(2);
    typed.plan.pages.forEach((page, i) => expect(page.hash === whole.plan.pages[i].hash, `page ${i + 1}`).toBe(i < last && !whole.plan.pages[i].parts.some((part) => part.path === "root.children[46]")));
    // Typed into a paragraph on page 1 that goes on to page 2: page 2 draws the same words, from further into the
    // paragraph's text, so its carets' offsets moved and its hash is another.
    const long = (typed: string) => (
      <Document>
        <Text>{typed + sentences(200, "one long paragraph")}</Text>
      </Document>
    );
    const before = paginator.paginate(long(""), { layout: true, diagnostics: false });
    const after = paginator.paginate(long("12345"), { layout: true, diagnostics: false });
    const second = (result: typeof before) => result.layout!.nodes.find((node) => node.page === 2)!.chars!;
    expect(second(after)).toEqual({ start: second(before).start + 5, end: second(before).end + 5 });
    expect(after.plan.pages[1].hash).not.toBe(before.plan.pages[1].hash);
  });

  it("moves the caret past each space typed at the end of a paragraph split between pages, as in one on a page of its own", async () => {
    const paginator = await createPaginator({ fonts });
    for (const textAlign of ["left", "center", "right", "justify"] as const) {
      for (const dir of ["ltr", "rtl"] as const) {
        // Its last words after a line break, so they're alike however long it is.
        const design = (count: number) => (
          <Document size="A5" style={{ fontFamily: dir === "rtl" ? "Noto Arabic" : "Liberation" }}>
            <Text id="text" dir={dir} style={{ textAlign }}>
              {`${dir === "rtl" ? arabicSentences(count) : sentences(count, "a paragraph")}\n${dir === "rtl" ? arabicSentences(1) : "A line"}  \n${dir === "rtl" ? arabicSentences(1, 2) : "The end"}  `}
            </Text>
          </Document>
        );
        const carets = (count: number) => {
          const { layout, plan } = paginator.paginate(design(count), { layout: true });
          const nodes = lined(layout!).filter(({ id }) => id === "text");
          const node = nodes[nodes.length - 1];
          const { text, path } = node;
          return { pages: plan.pages.length, xs: [text.length - 2, text.length - 1, text.length].map((offset) => caretBox(layout!, { path, offset })!.x), node, layout: layout! };
        };
        const [whole, split] = [carets(2), carets(120)];
        expect([whole.pages, split.pages > 1], `${textAlign}, ${dir}`).toEqual([1, true]);
        split.xs.forEach((x, i) => expect(x, `${textAlign}, ${dir}, ${i}`).toBeCloseTo(whole.xs[i], 1));
        expect(split.node.lineBoxes.filter(({ start, end }) => start === end), `${textAlign}, ${dir}: no line after it`).toEqual([]);
        if (dir === "ltr") {
          expect(split.xs[1]).toBeGreaterThan(split.xs[0] + 2);
          expect(split.xs[2]).toBeGreaterThan(split.xs[1] + 2);
          const line = split.node.lineBoxes[split.node.lineBoxes.length - 1];
          expect(caretAt(split.layout, { page: split.node.page, x: split.xs[2] + 40, y: line.y + line.height / 2 })!.offset).toBe(split.node.text.length);
        }
      }
    }
  });

  it("hashes a page by where each of its lines is in its text: a space at a line's end draws nothing but moves the lines after it", async () => {
    // A space after line 3 of a paragraph that goes on to page 2: page 1 draws the same, and line 4 on starts a
    // character further into the paragraph, so a page view that kept page 1's layout would put a caret a character off.
    const design = (trailing: string) => (
      <Document size="A5" margin={{ top: 300, bottom: 300, left: 48, right: 48 }}>
        <Text>{Array.from({ length: 16 }, (_, i) => `Line ${i + 1}${i === 2 ? trailing : ""}`).join("\n")}</Text>
      </Document>
    );
    const paginator = await createPaginator();
    const before = paginator.paginate(design(""), { layout: true, svg: true, diagnostics: false });
    const after = paginator.paginate(design(" "), { layout: true, svg: true, diagnostics: false });
    expect(after.plan.pages).toHaveLength(2);
    expect(after.svg![0]).toBe(before.svg![0]);
    const line = after.layout!.nodes.find((node) => node.page === 1)!.lineBoxes![3];
    const point = { page: 1, x: line.x + line.width / 2, y: line.y + line.height / 2 };
    expect(caretAt(after.layout!, point)!.offset).toBe(caretAt(before.layout!, point)!.offset + 1);
    expect(after.plan.pages[0].hash).not.toBe(before.plan.pages[0].hash);
  });

  it("hashes a page by what's drawn on it, in any process: its images' bytes and its fonts' files, not what was seen before", async () => {
    const uri = "https://example.test/logo.png";
    const design = (
      <Document>
        <Image src={{ src: uri, width: 10, height: 10 }} alt="Logo" />
      </Document>
    );
    // Each in a process of its own (two Workers, two servers), with the package as built: another logo at the same URL, another
    // hash; the same logo, the same hash.
    const script = `
      import { createElement as el } from "react";
      import { Document, Image } from "@hyper-elements/react";
      import { createPaginator } from "@hyper-elements/react/pdf";
      const paginator = await createPaginator({ images: { "${uri}": Buffer.from(process.argv[1], "base64") } });
      const { plan } = paginator.paginate(el(Document, null, el(Image, { src: { src: "${uri}", width: 10, height: 10 }, alt: "Logo" })), { diagnostics: false });
      console.log(plan.pages[0].hash);
    `;
    const inProcess = (image: string) => {
      const run = spawnSync(process.execPath, ["--input-type=module", "-e", script, image.split(",")[1]], { encoding: "utf8" });
      expect(run.status, run.stderr).toBe(0);
      return run.stdout.trim();
    };
    expect(inProcess(png(10, 10, true))).not.toBe(inProcess(png(10, 10)));
    expect(inProcess(png(10, 10))).toBe(inProcess(png(10, 10)));
    expect(inProcess(png(10, 10))).toBe((await createPaginator({ images: { [uri]: Buffer.from(png(10, 10).split(",")[1], "base64") } })).paginate(design, { diagnostics: false }).plan.pages[0].hash);
    // Another file under the same family: another page.
    const font = (name: string) => readFileSync(new URL(`../../../../templates/_assets/fonts/${name}.ttf`, import.meta.url));
    const branded = (
      <Document style={{ fontFamily: "Brand" }}>
        <Text>Every word has its place.</Text>
      </Document>
    );
    const inter = (await createPaginator({ fonts: [{ family: "Brand", src: font("Inter-400") }] })).paginate(branded).plan.pages[0].hash;
    const mono = (await createPaginator({ fonts: [{ family: "Brand", src: font("JetBrainsMono-500") }] })).paginate(branded).plan.pages[0].hash;
    expect(mono).not.toBe(inter);
  });

  it("reads an image or a font in the design once, not again with each edit, and still tells one from another", async () => {
    const paginator = await createPaginator();
    const image = (end: string) => `data:image/png;base64,${png(10, 10).split(",")[1].replace(/=*$/, "")}${"A".repeat(4_000_000)}${end}`;
    const [one, other] = [image("AAAA"), image("AAAB")];
    const design = (src: string, text: string) => (
      <Document>
        <Image src={{ src, width: 10, height: 10 }} alt="" />
        <Text>{text}</Text>
      </Document>
    );
    const plan = (src: string, text: string) => paginator.paginate(design(src, text), { diagnostics: false }).plan;
    const first = plan(one, "Text");
    expect(plan(other, "Text").design).not.toBe(first.design);
    expect(plan(one, "Text")).toEqual(first);
    // What's read of it: a string's characters, all of them by their place.
    const read = vi.spyOn(String.prototype, "charCodeAt");
    plan(one, "Text, edited");
    const calls = read.mock.calls.length;
    read.mockRestore();
    expect(calls).toBeLessThan(200_000);
  });

  it("puts a caret between characters, never inside one: a letter and its accent, a pair of UTF-16 units", async () => {
    // "é" as e and an acute accent, and "𝐀" (a pair of UTF-16 units), in a font with each.
    const words = "Café and 𝐀 bold";
    const design = (
      <Document style={{ fontFamily: "Liberation" }}>
        <Text>{words}</Text>
      </Document>
    );
    const layout = await laidOut(design);
    const [node] = lined(layout);
    const accent = words.indexOf("́");
    const pair = words.indexOf("𝐀") + 1;
    for (const inside of [accent, pair]) {
      // An offset inside a character has its caret before it, and a place there is before it or after it.
      expect(caretBox(layout, { path: node.path, offset: inside })!.x).toBe(caretBox(layout, { path: node.path, offset: inside - 1 })!.x);
      const box = caretBox(layout, { path: node.path, offset: inside })!;
      expect([inside - 1, inside + 1]).toContain(caretAt(layout, { page: 1, x: box.x, y: box.y + 1 })!.offset);
    }
    // No place puts a caret inside one.
    const [line] = node.lineBoxes;
    for (let x = line.x - 5; x < line.x + line.width + 5; x += 0.5) {
      const { offset } = caretAt(layout, { page: 1, x, y: line.y + 1 })!;
      expect([accent, pair]).not.toContain(offset);
    }
  });
});

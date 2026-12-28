/**
 * A node's text as its PDF draws it, line by line: each line's characters in the node's text, its box, and where a
 * caret goes between its characters (DocumentLine). Made from where the measurer (or the PDF engine) drew each line and
 * each of its characters (core's carets.ts), and from the node's text as the page model holds it.
 */
import { apartStarts, drawnOffsets, lineEnds, runsText, type Block, type DrawnDocument, type PlacedBlock, type PlacedLine, type Run } from "@hyper-elements/core/pdf";
import type { PlannedPart } from "@hyper-elements/core";

/** A run of a line's characters written one way, side by side: where a caret goes between them. */
export interface DocumentRun {
  /** Its characters in its node's text: from, and up to (in UTF-16 code units, as a JavaScript string counts them). */
  start: number;
  end: number;
  /** Written right to left: its first character on its right. */
  rtl?: true;
  /**
   * Where a caret goes before each of its characters and after its last, in px from its page's left: `end - start + 1`
   * of them. An offset inside a character (between a UTF-16 pair, or before a mark on a letter) has the caret before
   * that character.
   */
  carets: number[];
}

/** A line of a node's text, as its PDF draws it. Lengths are in px from its page's top left. */
export interface DocumentLine {
  /** Its characters in its node's text: from, and up to. */
  start: number;
  end: number;
  /** Where its characters are drawn: from the left of its leftmost to the right of its rightmost. */
  x: number;
  width: number;
  /** Its line's top and height (a caret's), and its baseline. */
  y: number;
  height: number;
  baseline: number;
  /** Its characters in runs each written one way, in the order they're written. */
  runs: DocumentRun[];
}

/** A PDF point in px: a point is 1/72 of an inch, a px 1/96. */
const px = (points: number) => Math.round((points / 0.75) * 100) / 100;

/**
 * A node's text on a page (from 0), or undefined; `whole`, where it's all on that page (not a part of it that goes on).
 * `at`: where an offset in its text as measured (a plan's) is in it, where they differ (its page numbers, a transform
 * that draws it longer, an uppercase "Straße", or a soft hyphen, which isn't drawn). `rtl`: it runs right to left.
 */
export type NodeTexts = (path: string, page: number, whole?: boolean) => NodeText | undefined;
interface NodeText {
  text: string;
  at?: (offset: number) => number;
  rtl?: boolean;
}

/**
 * A text's runs with the numbers a page draws in it (`page`: its number, of how many), and where each offset of its
 * text as written is in theirs: a number's characters at its start, as far as it goes. Undefined where it was written
 * with those numbers (or has none).
 */
function renumbered(runs: Run[], page: { number: number; total: number }): { runs: Run[]; at: (offset: number) => number } | undefined {
  const numbers: Array<{ from: number; written: number; drawn: number }> = [];
  let offset = 0;
  let changed = false;
  const visit = (list: Run[]): Run[] =>
    list.map((run): Run => {
      if (typeof run === "string") {
        offset += run.length;
        return run;
      }
      if (run.kind === "image") {
        offset += 1;
        return run;
      }
      if (run.kind === "span" && run.page) {
        const text = String(run.page === "total" ? page.total : page.number);
        const was = runsText(run.runs, {}) ?? "";
        numbers.push({ from: offset, written: was.length, drawn: text.length });
        offset += was.length;
        changed ||= text !== was;
        return { ...run, runs: [text] };
      }
      return { ...run, runs: visit(run.runs) };
    });
  const out = visit(runs);
  if (!changed) return undefined;
  return {
    runs: out,
    at: (at) => {
      let moved = 0;
      for (const { from, written, drawn } of numbers) {
        if (at >= from + written) moved += drawn - written;
        else if (at > from) return from + moved + Math.min(at - from, drawn);
        else break;
      }
      return at + moved;
    },
  };
}

/**
 * Each node's text, as the page model holds it: its block of text's, or the text that's `of` it (a list item's
 * paragraphs beside the Lists in it, one after another, a line break between). A page's header and footer, and a block
 * all on a page, as that page draws them (`drawn`: with that page's numbers); a part of a block of text that goes on, as
 * it was measured before it flowed (`written`: its lines are in all of its text).
 */
export function nodeTexts(written: DrawnDocument, drawn: DrawnDocument = written): NodeTexts {
  /** The texts in some blocks of a page, by their nodes' paths. */
  const textsIn = (blocks: Array<Block | undefined>): Map<string, NodeText> => {
    const out = new Map<string, NodeText>();
    const visit = (block: Block | undefined) => {
      if (!block) return;
      if (block.kind === "text") {
        const path = block.path ?? block.of;
        const own = drawnOffsets(block.runs, block.style);
        const rtl = block.style.direction === "rtl";
        if (path !== undefined && own) out.set(path, out.has(path) ? { text: `${out.get(path)!.text}\n${own.text}`, rtl } : { ...own, rtl });
      } else if (block.kind === "box" || block.kind === "link") block.children.forEach(visit);
    };
    blocks.forEach(visit);
    return out;
  };
  const content = new Map<string, NodeText>();
  for (const page of written.pages) for (const [path, text] of textsIn(page.content)) if (!content.has(path)) content.set(path, text);
  // Each block of text as written, by its path: a part of it on a page, with that page's numbers.
  const blocks = new Map<string, Extract<Block, { kind: "text" }>>();
  const visit = (block: Block) => {
    if (block.kind === "text" && block.path !== undefined && !blocks.has(block.path)) blocks.set(block.path, block);
    else if (block.kind === "box" || block.kind === "link") block.children.forEach(visit);
  };
  for (const page of written.pages) page.content.forEach(visit);
  const around = drawn.pages.map((page) => textsIn([page.header, page.footer]));
  const whole = drawn.pages.map((page) => textsIn(page.content));
  return (path, page, all) => {
    const own = around[page]?.get(path) ?? (all ? whole[page]?.get(path) : undefined);
    if (own) return own;
    const block = blocks.get(path);
    const numbered = block && renumbered(block.runs, { number: page + 1, total: drawn.pages.length });
    const text = numbered && drawnOffsets(numbered.runs, block.style);
    if (!numbered || !text) return content.get(path);
    return { text: text.text, rtl: block.style.direction === "rtl", at: (offset) => (text.at ?? ((same) => same))(numbered.at(offset)) };
  };
}

/** Whether the UTF-16 unit at `i` is inside a character: the second of a pair, a mark on a letter, or what a zero-width joiner joins. */
function inside(text: string, i: number): boolean {
  if (i <= 0 || i >= text.length) return false;
  const unit = text.charCodeAt(i);
  // Below U+0300 there's no mark, pair or joiner: most text, at once.
  if (unit < 0x300 && text.charCodeAt(i - 1) < 0x300) return false;
  if (unit >= 0xdc00 && unit <= 0xdfff && text.charCodeAt(i - 1) >= 0xd800 && text.charCodeAt(i - 1) <= 0xdbff) return true;
  const char = String.fromCodePoint(text.codePointAt(i)!);
  if (/\p{M}/u.test(char) || char === "‍") return true;
  // Before i, the code point that ends there (a pair's first unit is before its second).
  const before = text.charCodeAt(i - 1) >= 0xdc00 && text.charCodeAt(i - 1) <= 0xdfff && i >= 2 ? text.codePointAt(i - 2)! : text.codePointAt(i - 1)!;
  if (before === 0x200d) return true;
  const code = text.codePointAt(i)!;
  // A skin tone on the emoji before it.
  return code >= 0x1f3fb && code <= 0x1f3ff;
}

/**
 * A node's lines as drawn (`boxes`), each one's characters in its text: a part drawn line by line by its plan's
 * lines (`at`: where their offsets are in its text), else matched to its text (`rtl`: one that runs right to left).
 * Undefined where they can't be matched.
 */
export function documentLines({ text, at = (offset) => offset, rtl }: NodeText, block: PlacedBlock, part: PlannedPart | undefined): DocumentLine[] | undefined {
  const all = block.boxes ?? [];
  // A line with no characters (an empty block of text's, or the one after the line break it ends in): at its end (a
  // part's that goes on, at its last line's end).
  const boxes = all.filter((box) => !box.blank);
  const blank = all.find((box) => box.blank);
  const end = part?.lines?.length && !part.last ? at(part.lines[part.lines.length - 1].end) : text.length;
  const empty = blank && [{ start: end, end, x: px(blank.x), width: 0, y: px(blank.top), height: px(blank.height), baseline: px(blank.top + blank.ascent), runs: [] }];
  if (!boxes.length) return empty || undefined;
  let ranges: Array<{ start: number; end: number; hyphenated: boolean }>;
  if (part?.lines && part.lines.length === boxes.length) {
    ranges = part.lines.map((line) => ({ start: at(line.start), end: at(line.end), hyphenated: line.hyphenated }));
  } else {
    const ends = lineEnds(text, boxes.map((box) => box.text), rtl);
    if (!ends) return undefined;
    ranges = ends.map((end, j) => ({ start: j === 0 ? 0 : ends[j - 1].next, end: end.end, hyphenated: end.hyphenated }));
  }
  return [...boxes.map((box, j) => lineOf(text, box, ranges[j])), ...(empty || [])];
}

function lineOf(text: string, box: PlacedLine, range: { start: number; end: number; hyphenated: boolean }): DocumentLine {
  const { start, end } = range;
  const edges = box.edges;
  // Its characters drawn: those of its text it shows (a line drawn on its own has no space it ends in), not a hyphen.
  const length = edges ? edges.length - (range.hyphenated ? 1 : 0) : 0;
  // Where each of them is among those drawn, where the engine took some apart (a Bengali vowel sign, drawn as two).
  const starts = edges && apartStarts(text.slice(start, end), edges.text.slice(0, length));
  const drawn = starts ? starts.length : Math.min(length, end - start);
  const first = (u: number) => starts?.[u] ?? u;
  const final = (u: number) => (starts ? Math.max(starts[u], (starts[u + 1] ?? length) - 1) : u);
  const left = (u: number) => box.x + edges!.edges[first(u) * 2];
  const right = (u: number) => box.x + edges!.edges[final(u) * 2 + 1];
  const runs: Array<{ start: number; end: number; rtl: boolean; carets: number[] }> = [];
  for (let u = 0; u < drawn; u++) {
    const rtl = edges!.rtl[first(u)] === 1;
    const run = runs[runs.length - 1];
    const within = inside(text, start + u);
    // A character beside the one before it, written the same way: in its run.
    const same = run && run.rtl === rtl && (within || Math.abs((rtl ? right(u) : left(u)) - (rtl ? left(u - 1) : right(u - 1))) < 0.01);
    const lead = rtl ? right(u) : left(u);
    const trail = rtl ? left(u) : right(u);
    if (same) {
      run.carets[run.carets.length - 1] = within ? run.carets[run.carets.length - 2] : lead;
      run.carets.push(trail);
      run.end++;
    } else runs.push({ start: start + u, end: start + u + 1, rtl, carets: [lead, trail] });
  }
  // What's left of its characters (spaces it ends in, not drawn): after its last, where its last run ends.
  const last = runs[runs.length - 1];
  for (let at = start + drawn; at < end && last; at++) {
    last.carets.push(last.carets[last.carets.length - 1]);
    last.end++;
  }
  let from = drawn ? Infinity : box.x;
  let to = drawn ? -Infinity : box.x;
  for (let u = 0; u < drawn; u++) {
    from = Math.min(from, left(u), right(u));
    to = Math.max(to, left(u), right(u));
  }
  return {
    start,
    end,
    x: px(from),
    width: px(to - from),
    y: px(box.top),
    height: px(box.height),
    baseline: px(box.top + box.ascent),
    runs: runs.map((run) => ({ start: run.start, end: run.end, ...(run.rtl ? { rtl: true as const } : {}), carets: run.carets.map(px) })),
  };
}

/**
 * The builder's table read back as a Table: its header rows TableRows with `header`, its footer rows (where its footer
 * is on) TableRows with `footer`, the rest TableRows; each cell's rich text its words. Its content's fields are the
 * Table's text styles, background and cell padding, its header's and footer's their rows' (a style the row would take
 * anyway left out), a cell's own fields and rich text its TableCell's. Each column's width is its first row's cells'
 * share, where they aren't equal: with a cell across columns, each column's first cell of its own. A cell's lines are
 * what the builder draws around it: the table's border, the line between rows under every row but the last, and the
 * cell's own border over them. The line between rows is the Table's `rowBorder`; the rest is each cell's border, the
 * Table's borders collapsed unless the builder's are separate. Its stripes are every other row's background.
 */
import type { Json, Node } from "@hyper-elements/core";
import { readHidden } from "./hide";
import { tableItem } from "./ids";
import { append } from "./read-runs";
import { border as readBorderSides, color, font, fontWeight, hidden as hiddenOn, ESCAPED, keptTag, px, sides, tagChanged, tagInAttribute, type Sides, type Values } from "./read-values";
import { defined, lineHeight, make, obj, placed, same, str, textStyle, unless, ZERO, type Context } from "./reading";
import { holdsWords, opaque } from "./table";
import { oneStyle } from "./read-runs";
import { readText, shownOf } from "./text";
import { LONG_TAG, textJsonHtml, withoutMarked } from "./text-json";

type Text = { fontFamily: string; fontSize: number; fontWeight: number; color: string; textAlign: string; lineHeight: Json; letterSpacing: number };

/** A part of the table (its header, its rows, its footer): its rows' text styles, background, padding and vertical alignment. */
interface Part {
  text: Text;
  background: string | undefined;
  padding: Sides;
  verticalAlign: string;
  /** The line height words with none of their own are drawn at, where it isn't the table's: a header's and a footer's. */
  unset?: Json;
}

/** A line height in px at a font size: a multiple of it, px, a percentage of it, or normal (Elements' 1.2). */
const lineHeightPx = (value: Json, fontSize: number): number => {
  if (typeof value === "number") return value * fontSize;
  const text = String(value).trim();
  return text.endsWith("%") ? (parseFloat(text) / 100) * fontSize : text === "normal" ? 1.2 * fontSize : (px(text) ?? 1.5 * fontSize);
};
/** A design's list as its items (a copy: a hand-edited one's own methods may be anything). */
const rows = (value: unknown): Values[] => (Array.isArray(value) ? Array.from(value).map(obj) : []);
/** Whether rich text is one paragraph with nothing in it: the builder's empty cell (a line break is something). */
const emptyParagraph = (json: string): boolean => {
  try {
    const paragraphs = (JSON.parse(json) as { root?: { children?: Array<{ children?: unknown[] }> } }).root?.children ?? [];
    return paragraphs.length === 1 && Array.isArray(paragraphs[0].children) && paragraphs[0].children.length === 0;
  } catch {
    return false;
  }
};
/** How many columns a cell of the builder's is across. */
const spanOf = (cell: Values) => (typeof cell.colSpan === "number" && Number.isInteger(cell.colSpan) && cell.colSpan > 1 ? Math.min(cell.colSpan, 1000) : 1);
/** A text color: any given one, transparent too (words drawn invisible are still words drawn so). */
const textColor = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined);

export function readTable(values: Values, context: Context): Node[] {
  // The line between rows as the builder reads it: a width in px (0, or one it doesn't read, is no line), its color the
  // content's words' where it has none.
  const line = obj(values.rowBorder);
  const drawn = typeof line.borderTopWidth === "string" && /^\d+(\.\d+)?px$/.test(line.borderTopWidth) && parseFloat(line.borderTopWidth) > 0;
  const between = drawn ? { ...line, borderTopColor: str(line.borderTopColor) ?? textColor(values.contentColor) ?? context.inherited.color } : undefined;
  const hidden = readHidden("table", "Table", values.rowBorder === undefined ? values : { ...values, rowBorder: between }, context.say);
  const data = obj(values.table);
  const headers = values.enableHeader === false ? [] : rows(data.headers);
  const body = rows(data.rows);
  const footers = values.enableFooter === true ? rows(data.footers) : [];
  // Elements prints a Document's header and footer on every page a table runs to. (Only a document has pages: the
  // builder's email and web modes have no such field, and keep it on, so one left off in a document is no matter there.)
  if (context.document && headers.length && values.repeatHeaderOnEachPage === false) context.say("its header not repeated on each page isn't something a Table holds: it's printed on every page the table runs to", "builder/written-otherwise", "repeatHeaderOnEachPage");
  if (context.document && footers.length && values.repeatFooterOnEachPage === false) context.say("its footer not repeated on each page isn't something a Table holds: it's printed on every page the table runs to", "builder/written-otherwise", "repeatFooterOnEachPage");

  // The content's fields are the Table's text styles: what its cells take, unless their row or they say otherwise.
  const own = {
    ...textStyle(
      { fontFamily: values.contentFontFamily, fontSize: values.contentFontSize, fontWeight: values.contentFontWeight, textAlign: values.contentTextAlign, lineHeight: values.contentLineHeight, letterSpacing: values.contentLetterSpacing },
      {},
      context,
    ),
    ...defined({ color: unless(textColor(values.contentColor), context.inherited.color) }),
  };
  const table: Text = {
    fontFamily: (own.fontFamily as string | undefined) ?? context.inherited.fontFamily,
    fontSize: (own.fontSize as number | undefined) ?? 16,
    fontWeight: (own.fontWeight as number | undefined) ?? context.inherited.fontWeight,
    color: (own.color as string | undefined) ?? context.inherited.color,
    textAlign: (own.textAlign as string | undefined) ?? "left",
    lineHeight: own.lineHeight ?? 1.5,
    letterSpacing: (own.letterSpacing as number | undefined) ?? 0,
  };
  const padding = sides(values.contentPadding) ?? ZERO;
  /** A header's or a footer's fields: no field is the page's text (a header's in bold), as a browser draws a cell outside the content. */
  const partOf = (prefix: "header" | "footer" | "content"): Part => {
    const size = prefix === "content" ? table.fontSize : (px(values[`${prefix}FontSize`]) ?? table.fontSize);
    const text: Text =
      prefix === "content"
        ? table
        : {
            fontFamily: font(values[`${prefix}FontFamily`]) ?? context.inherited.fontFamily,
            fontSize: size,
            fontWeight: fontWeight(values[`${prefix}FontWeight`]) ?? (prefix === "header" ? 700 : context.inherited.fontWeight),
            color: textColor(values[`${prefix}Color`]) ?? context.inherited.color,
            textAlign: str(values[`${prefix}TextAlign`]) ?? "left",
            lineHeight: table.lineHeight,
            letterSpacing: 0,
          };
    // Only the content has a line height field: a header's or a footer's words with none of their own are at the page's,
    // the builder's HTML's body's (1.5 on a page, the browser's normal in an email and a document).
    const page = context.mode === "web" ? 1.5 : "normal";
    const unset = prefix === "content" || same(page, table.lineHeight) ? undefined : page;
    return { text, background: opaque(values[`${prefix}BackgroundColor`]), padding: sides(values[`${prefix}Padding`]) ?? ZERO, verticalAlign: str(values[`${prefix}VerticalAlign`]) ?? "middle", unset };
  };
  const content = partOf("content");
  const header = partOf("header");
  const footer = partOf("footer");
  // The content's background is the Table's where its header and footer have it or one of their own over it; a header
  // with none shows what's behind the table in the builder, so then each row has its own.
  const background = [...(headers.length ? [header] : []), ...(footers.length ? [footer] : [])].every((part) => part.background !== undefined || same(part.background, content.background)) ? content.background : undefined;

  const stripe = values.stripedRows === true ? opaque(values.stripedRowsBackgroundColor) : undefined;
  /** A row of a part as a TableRow: its styles where they aren't the Table's, its cells. */
  const rowOf = (row: Values, part: Part, kind: "header" | "body" | "footer", index: number, last: boolean): Node => {
    // The builder's stripes are on the first row of each two.
    const paint = (kind === "body" && stripe && index % 2 === 0 ? stripe : part.background) ?? undefined;
    const weightTaken = kind === "header" ? 700 : table.fontWeight;
    const style = defined({
      fontFamily: unless(part.text.fontFamily, table.fontFamily),
      fontSize: unless(part.text.fontSize, table.fontSize),
      fontWeight: unless(part.text.fontWeight, weightTaken),
      color: unless(part.text.color, table.color),
      textAlign: unless(part.text.textAlign, table.textAlign),
      // The content's letter spacing isn't a header's or a footer's in the builder.
      letterSpacing: unless(part.text.letterSpacing, table.letterSpacing),
      backgroundColor: unless(paint, background),
    });
    const rowLine = lineHeightPx(table.lineHeight, part.text.fontSize);
    const read = rows(row.cells).map((cell) => cellOf(cell, part, rowLine, last));
    // Words at the page's line height (`unset`): the row's, where it's all its worded cells', else each one's.
    const worded = read.filter((cell) => holdsWords(cell.node));
    const unset = worded.length > 0 && worded.every((cell) => cell.unset);
    if (unset) style.lineHeight = part.unset!;
    const cells = unset ? read : read.map((cell) => (cell.unset ? { ...cell, node: { ...cell.node, style: { ...cell.node.style, lineHeight: part.unset! } } } : cell));
    const pads = rows(row.cells).map((cell) => {
      const pad = sides(cell.padding) ?? part.padding;
      return pad.top + pad.bottom;
    });
    // The least the Table's row is: a line where a cell has words, its padding where it has none. toDesign() gives a row of
    // no height of its own that (1px at least), so a height above it is the row's own: one no taller is no matter.
    const least = Math.max(0, ...cells.map((cell, i) => (holdsWords(cell.node) ? cell.line : 0) + pads[i]));
    const height = px(row.height);
    if (height !== undefined && height > Math.max(1, Math.ceil(least))) style.height = height;
    return make("TableRow", { id: context.id(tableItem(row)), props: defined({ header: kind === "header" || undefined, footer: kind === "footer" || undefined }), style, children: cells.map((cell) => cell.node) });
  };

  /** A cell's padding with the space above its first block and below its last added, to hundredths of a px, as toDesign() takes it off. */
  const withEdges = (pad: Sides, edges: { top: number; bottom: number }): Sides => (edges.top || edges.bottom ? { ...pad, top: Math.round((pad.top + edges.top) * 100) / 100, bottom: Math.round((pad.bottom + edges.bottom) * 100) / 100 } : pad);

  /** A cell as a TableCell (its words, and its own fields and line height where they aren't its row's), and its line's height. */
  const cellOf = (cell: Values, part: Part, rowLine: number, last: boolean): { node: Node; line: number; unset: boolean } => {
    const json = str(cell.textJson);
    const text = str(cell.text);
    const rich = json === undefined ? undefined : textJsonHtml(json, context.dir);
    // A cell's text its rich text doesn't hold is what the editor shows: on loading a design it makes the cell's rich
    // text again from a `text` it isn't the export of.
    const read = rich === undefined || (text !== undefined && shownOf(text) !== shownOf(rich.html)) ? { html: text ?? "", marked: undefined, unread: [] as string[], lost: [] as string[], tags: {} } : rich;
    if (read.unread.length) context.say(`a table cell's rich text has nodes Elements doesn't read (${read.unread.join(", ")}): left out`);
    if (rich === read && rich.lost.length) context.say(`a table cell's rich text: ${rich.lost.join("; ")}: left out`);
    // Its gap, where toDesign() wrote its blocks.
    const writtenGap = px(cell.gap);
    const { parts, left } = readText(context.safe(read.marked ?? read.html), { weight: part.text.fontWeight, pages: context.document, fontSize: part.text.fontSize, lineHeight: part.text.lineHeight, cell: true, tags: read.tags, dir: context.dir, ...(writtenGap === undefined ? {} : { listIndent: 24 }) });
    if (left.length) context.say(`a table cell's text has what a TableCell doesn't hold (${[...new Set(left)].join(", ")}): left out`, undefined, oneStyle(left));
    // (A merge tag in its words is a MergeTag, written as it is; a cell holds no Html block for one that can't be.)
    if (tagInAttribute(read.html)) context.say(`a table cell's link ${ESCAPED}`, "builder/written-otherwise");
    if (tagChanged(withoutMarked(read.marked ?? read.html))) context.say(`a table cell's text ${ESCAPED}`, "builder/written-otherwise");
    if (keptTag(read.html)?.startsWith(LONG_TAG)) context.say(`a table cell's text has ${LONG_TAG}: it's written as its text, escaped`, "builder/written-otherwise");
    const children: NonNullable<Node["children"]> = [];
    // Its paragraphs, lists and headings are blocks, stacked with its gap, each in its own alignment, size and direction:
    // where toDesign() wrote them (its gap, a hidden property), where one is a list or a heading or has a background of
    // its own, and where its paragraphs differ (spacing, indent, alignment, size, color or direction). Paragraphs that
    // don't are lines of its words, as it reads in the builder, their size, color and alignment the cell's.
    const differs = (piece: (typeof parts)[number], i: number) => piece.margin.top || piece.margin.bottom || piece.indent || (i > 0 && (!same(piece.node.style ?? {}, parts[0].node.style ?? {}) || piece.node.props?.dir !== parts[0].node.props?.dir));
    const stacked = parts.length > 0 && (writtenGap !== undefined || parts.some((piece) => piece.node.type !== "Text" || piece.node.style?.backgroundColor !== undefined) || (parts.length > 1 && parts.some(differs)));
    const first = stacked ? {} : (parts[0]?.node.style ?? {});
    let dir = stacked ? undefined : (parts[0]?.node.props?.dir as string | undefined);
    let gap: number | undefined;
    let gaps: number[] = [];
    const blocks = parts.map(({ node }) => node);
    // The space the builder draws above its first block and below its last (a list's margins): the cell's padding.
    let edges = { top: 0, bottom: 0 };
    if (stacked) {
      if (writtenGap !== undefined) gap = writtenGap || undefined;
      else {
        // The space between two blocks is the larger of their margins, as a browser collapses them.
        // The cell's gap is the least of them, the rest of a larger one the padding of a block beside it (one with no
        // background, which its padding would paint).
        gaps = parts.slice(1).map((piece, i) => Math.max(parts[i].margin.bottom, piece.margin.top));
        const least = gaps.reduce((min, each) => Math.min(min, each), Infinity);
        gap = (gaps.length && least) || undefined;
        const plain = (i: number) => parts[i].node.style?.backgroundColor === undefined;
        const padded = gaps.map((each, i) => (each === least ? undefined : plain(i + 1) ? { at: i + 1, side: "top" } : plain(i) ? { at: i, side: "bottom" } : null));
        for (const [i, to] of padded.entries()) {
          if (!to) continue;
          const own = (blocks[to.at].style?.padding as Sides | undefined) ?? { top: 0, right: 0, bottom: 0, left: 0 };
          blocks[to.at] = { ...blocks[to.at], style: { ...blocks[to.at].style, padding: { ...own, [to.side]: gaps[i] - least } } };
        }
        // One whose rest is no block's padding is drawn as the least of them.
        const spaces = gaps.map((each) => `${each}px`).join(", ");
        gaps = gaps.map((each, i) => (padded[i] === null ? least : each));
        if (padded.includes(null)) context.say(`a table cell's blocks are spaced apart differently (${spaces}), and each side of one of those spaces has a background: that one is the least of them`, "builder/written-otherwise");
        edges = { top: parts[0].margin.top, bottom: parts[parts.length - 1].margin.bottom };
      }
      if (parts.some((piece) => piece.indent)) context.say("a table cell's paragraphs' indent: left out");
      // Its direction, where each block has one, is the first's: a block in another keeps its own.
      const dirOf = (node: Node) => node.props?.dir as string | undefined;
      const lifted = parts.every((piece) => dirOf(piece.node) !== undefined) ? dirOf(parts[0].node) : undefined;
      append(children, blocks.map((node) => (lifted !== undefined && dirOf(node) === lifted ? withoutDir(node) : node)));
      dir = lifted;
    } else {
      // An empty cell's paragraph (`<p><br></p>`, as the builder writes one) holds nothing: its line height and direction
      // are still the cell's. Its rich text, where it has one, says which: an empty paragraph, or a line break alone,
      // which is the LineBreak it was.
      const placeholder = parts.length === 1 && same(parts[0].node.children, ["​"]);
      if (placeholder && json !== undefined && !emptyParagraph(json)) children.push({ type: "LineBreak" });
      if (parts.length === 1 && (parts[0].margin.top || parts[0].margin.bottom || parts[0].indent)) context.say("a table cell's paragraph's own spacing and indent are left out");
      (placeholder ? [] : parts).forEach((piece, i) => {
        if (i) children.push({ type: "LineBreak" });
        append(children, piece.node.children ?? []);
      });
    }
    const line = first.lineHeight;
    // Words with no line height of their own in a header or a footer: at the page's (the row's or the cell's, as its row says).
    const unset = part.unset !== undefined && line === undefined && holdsWords({ type: "TableCell", children });
    const drawn = unset ? part.unset : line;
    // Its own size, its paragraph's; its line at its largest words' size (a multiple is each run's size's). Its blocks:
    // each one's lines (a list's, one an item), with the gap between them.
    const size = typeof first.fontSize === "number" ? first.fontSize : part.text.fontSize;
    const lineOf = (node: Node, height: Json | undefined, at: number) => Math.max(height === undefined && at === part.text.fontSize ? rowLine : lineHeightPx(height ?? table.lineHeight, at), lineHeightPx(height ?? table.lineHeight, largest(node.children ?? [], at)));
    const linePx = stacked
      ? parts.reduce((sum, piece) => {
          const own = piece.node.style ?? {};
          const at = typeof own.fontSize === "number" ? own.fontSize : size;
          const lines = piece.node.type === "List" ? Math.max(1, (piece.node.children ?? []).length) : 1;
          return sum + lines * lineOf(piece.node, (own.lineHeight as Json | undefined) ?? (unset ? part.unset : undefined), at);
        }, (gaps.length ? gaps.reduce((sum, each) => sum + each, 0) : (gap ?? 0) * (parts.length - 1)) + edges.top + edges.bottom)
      : lineOf({ type: "TableCell", children }, drawn, size);
    const style = defined({
      fontSize: unless(size, part.text.fontSize),
      color: unless((first.color as string | undefined) ?? textColor(cell.color), part.text.color),
      textAlign: unless((first.textAlign as string | undefined) ?? str(cell.textAlign), part.text.textAlign),
      gap,
      // Its line height where it isn't its row's (a multiple and px each as they're given).
      lineHeight: line !== undefined && !same(line, part.text.lineHeight) ? line : undefined,
      verticalAlign: unless(str(cell.verticalAlign) ?? part.verticalAlign, "top"),
      padding: unless(withEdges(sides(cell.padding) ?? part.padding, edges) as Json, padding as Json),
      backgroundColor: opaque(cell.backgroundColor),
      border: borderOf(cell, last, textColor(cell.color) ?? part.text.color),
    });
    return { node: make("TableCell", { id: context.id(tableItem(cell)), props: defined({ dir, colSpan: spanOf(cell) > 1 ? spanOf(cell) : undefined }), style, children }), line: linePx, unset };
  };

  // The table's border, around every cell, as the builder draws it with its line between rows. (A border above and
  // below each row that is the line between rows is drawn above the first row and below the last too, whoever wrote it.)
  const { rowBorder: rowLine, ...hiddenStyle } = hidden.style;
  // The builder's table fills its place unless told otherwise, and saves that as a width and a max width of 100% (its
  // defaults): no width of the Table's. A px width with a max width of 100% shrinks to fit a narrower place, so that
  // max width is kept with it.
  const fixed = typeof hiddenStyle.width === "number" || (typeof hiddenStyle.width === "string" && hiddenStyle.width.trim().endsWith("px"));
  if (hiddenStyle.width === "100%") delete hiddenStyle.width;
  if (hiddenStyle.maxWidth === "100%" && !fixed) delete hiddenStyle.maxWidth;
  const base = readBorderSides(obj(values.border), "#000000") as Record<string, Json> | undefined;
  /**
   * A cell's lines as the builder draws them: the table's border, the line rowLine rows, its own border over both. A
   * side of its own counts where its width is one the builder reads (px): 0 takes the line away, and one with no color
   * is the color of the cell's words (`color`).
   */
  const borderOf = (cell: Values, last: boolean, color: string): Json | undefined => {
    const mine = obj(cell.border);
    const lines: Record<string, Json> = { ...base };
    if (rowLine !== undefined && !last) lines.bottom = rowLine;
    let none = false;
    for (const side of ["top", "right", "bottom", "left"]) {
      const name = side[0].toUpperCase() + side.slice(1);
      const given = mine[`border${name}Width`];
      if (typeof given !== "string" || !/^\d+(\.\d+)?px$/.test(given)) continue;
      const line = (readBorderSides({ [`border${name}Width`]: given, [`border${name}Style`]: mine[`border${name}Style`], [`border${name}Color`]: mine[`border${name}Color`] }, color) as Record<string, Json> | undefined)?.[side];
      if (line !== undefined) lines[side] = line;
      else {
        delete lines[side];
        if (side === "bottom") none = true;
      }
    }
    if (rowLine !== undefined && !last) {
      // The line rowLine rows is the Table's: a cell's bottom line that's it is left to it, and none is said, or it
      // would be drawn there.
      if (same(lines.bottom, rowLine)) delete lines.bottom;
      else if (none) lines.bottom = { width: 0, style: "none", color: "#000000" };
    }
    return Object.keys(lines).length ? lines : undefined;
  };

  const all = [...headers.map((row, i) => [row, header, "header", i] as const), ...body.map((row, i) => [row, content, "body", i] as const), ...footers.map((row, i) => [row, footer, "footer", i] as const)];
  const children = all.map(([row, part, kind, i], at) => rowOf(row, part, kind, i, at === all.length - 1));
  // Each column's share, as the builder draws them. With no cell across columns, they're its first row's cells'. With
  // one, they're what the builder keeps for the table (`columnWidths`), else each column's first cell of one column's
  // (rows that reach every column first), else an equal part of the first cell across it, else the average of the rest.
  // A share is that first cell's width, where the shares aren't equal (the share a column without one takes) or are
  // all none.
  const share = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1_000_000;
  const across = (cells: Values[]) => cells.reduce((sum, cell) => sum + spanOf(cell), 0);
  const grid = all.map(([row]) => rows(row.cells));
  // (The builder works its columns out from every row it keeps, those of a header or a footer that's off too.)
  const kept = [...rows(data.headers), ...rows(data.rows), ...rows(data.footers)].map((row) => rows(row.cells));
  const shown = Math.max(0, ...grid.map(across));
  const count = Math.max(shown, ...kept.map(across));
  const firsts = new Array<[number, number] | undefined>(shown).fill(undefined);
  let columns: number[];
  if (!kept.some((cells) => cells.some((cell) => spanOf(cell) > 1))) {
    columns = (grid[0] ?? []).map((cell) => (typeof cell.width === "number" && Number.isFinite(cell.width) && cell.width >= 0 ? cell.width : 50));
    columns.forEach((_, column) => (firsts[column] = [0, column]));
  } else {
    grid.forEach((cells, r) => {
      let column = 0;
      cells.forEach((cell, c) => {
        if (spanOf(cell) === 1) firsts[column] ??= [r, c];
        column += spanOf(cell);
      });
    });
    const stored = Array.isArray(data.columnWidths) ? Array.from(data.columnWidths as unknown[]) : [];
    const given = new Array<number | undefined>(count).fill(undefined);
    if (stored.length === count && stored.every(share) && stored.some((w) => w > 0)) stored.forEach((w, column) => (given[column] = w));
    else {
      const full = (cells: Values[]) => across(cells) === count;
      const ordered = [...kept.filter(full), ...kept.filter((cells) => !full(cells))];
      for (const pass of ["one", "across"] as const) {
        for (const cells of ordered) {
          let column = 0;
          for (const cell of cells) {
            const span = spanOf(cell);
            if (share(cell.width) && (span === 1) === (pass === "one")) for (let i = column; i < column + span; i++) given[i] ??= cell.width / span;
            column += span;
          }
        }
      }
    }
    const known = given.filter((w): w is number => w !== undefined);
    const average = known.length ? known.reduce((sum, w) => sum + w, 0) / known.length : 1;
    // (Shares with no usable total are equal ones. Only the columns its shown rows reach are a Table's.)
    const whole = given.map((w) => w ?? average);
    const sum = whole.reduce((all, w) => all + w, 0);
    columns = (!Number.isFinite(sum) || sum <= 0 ? whole.map(() => 1) : whole).slice(0, shown);
  }
  const total = columns.reduce((sum, w) => sum + w, 0) || 1;
  // (Shares are written to a hundredth: any larger difference is a column's own width.)
  if (columns.some((w) => Math.abs(w - columns[0]) > 0.01) || (columns.length > 0 && columns.every((w) => w === 0))) {
    if (firsts.some((first) => !first)) context.say("a column with no cell of its own (every cell in it is across columns) has no width of its own in a Table: it shares what's left", "builder/written-otherwise");
    firsts.forEach((first, column) => {
      if (!first) return;
      const [r, c] = first;
      if (!children[r]) return;
      const cells = [...(children[r].children ?? [])];
      const cell = cells[c];
      if (cell === undefined || typeof cell === "string") return;
      cells[c] = { ...cell, style: { ...cell.style, width: `${Math.round((columns[column] / total) * 10000) / 100}%` } };
      children[r] = { ...children[r], children: cells };
    });
  }
  // Cells side by side share their lines in the builder's table unless it's told they're separate (a hidden style then,
  // below). A line rowLine rows only is drawn the same either way, and is left as a Table has it.
  const lined = base !== undefined || grid.some((cells) => cells.some((cell) => readBorderSides(obj(cell.border), "#000000") !== undefined));
  // The builder draws the border around a table outside its cells' lines. A Page's or a Document's Table whose borders
  // collapse draws the two as one line (an Email's draws both, as the builder does).
  const frame = obj(hiddenStyle.border);
  const edge = (cells: Node["children"], side: string) => (cells ?? []).some((cell) => typeof cell !== "string" && obj(cell.style?.border)[side] !== undefined);
  const edges: Record<string, Node["children"]> = { top: children[0]?.children, bottom: children[children.length - 1]?.children, left: children.flatMap((row) => (row.children ?? []).slice(0, 1)), right: children.flatMap((row) => (row.children ?? []).slice(-1)) };
  if (context.mode !== "email" && lined && hiddenStyle.borderCollapse !== "separate" && Object.keys(edges).some((side) => frame[side] !== undefined && edge(edges[side], side))) {
    context.say("the border around it and the lines of its cells at its edges are two lines in the builder's table, one in a Table whose borders collapse", "builder/written-otherwise");
  }
  const style = defined({
    ...own,
    backgroundColor: background,
    cellPadding: unless(padding as Json, ZERO as Json),
    rowBorder: rowLine,
    borderCollapse: lined ? "collapse" : undefined,
    ...hiddenStyle,
  });
  const node = make("Table", { id: context.id(values), props: hidden.props, style, mobile: hidden.mobile, children });
  return [placed(node, sides(values.containerPadding ?? "10px"), undefined, sides(obj(obj(values._override).mobile).containerPadding), { ...hiddenOn(values), ...hidden.hidden }, context)];
}

/** A node without its direction. */
function withoutDir(node: Node): Node {
  const { dir: _dir, ...props } = node.props ?? {};
  const { props: _props, ...rest } = node;
  return Object.keys(props).length ? { ...rest, props } : rest;
}

/** The largest font size of these runs and what's in them, `size` where none has its own. */
function largest(children: Node["children"], size: number): number {
  return (children ?? []).reduce<number>((most, child) => (typeof child === "string" ? most : Math.max(most, largest(child.children, typeof child.style?.fontSize === "number" ? child.style.fontSize : size))), size);
}

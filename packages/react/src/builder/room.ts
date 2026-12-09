/**
 * The room a plain Row's Columns leave, kept in its builder row as columns of space. The builder's columns always fill
 * their row, so any other Row's columns share that room (columns.ts `rowOf`), and the report says so.
 */
import type { Json, Node, ResolvedNode } from "@hyper-elements/core";
import { COLUMN_HELD, columnOf, gapOf, halvesOf, withoutPadding, ZERO, type RowSizes, type Sides, type Writer } from "./columns";
import { block, columnWith, NO_HEIGHT, type Column } from "./design";
import { MAX_EMAIL_WIDTH } from "./tool-defaults";
import { imageWidth } from "./tools";

const SIZES = ["width", "minWidth", "maxWidth"];
const isShare = (value: Json | undefined) => typeof value === "string" && value.trim().endsWith("%");

/**
 * The least room a column of space keeps. Less is what a Row's children leave by a width a few px short of it (a 598px
 * Column in a 600px Email, three 33% Columns): a column of it would be a sliver in the editor that nothing fits in.
 */
const LEAST_ROOM = 10;

/**
 * What a Row's children leave of its builder row on desktop, as Elements lays them out (core's email Row writer,
 * `sideBySide`), in whole px: the row (`whole`, the Row's content with its sides) less each child's share of it, its
 * width with its share of the gap and of the Row's sides, at least the least share the builder gives a column (one
 * hidden on desktop takes that much). None where a child's width isn't known.
 */
function roomLeft(whole: number | null, shares: Array<number | null>): number {
  if (whole === null || !shares.length || shares.some((share) => share === null)) return 0;
  const room = whole - (shares as number[]).reduce((sum, share) => sum + Math.max(1, share), 0);
  // A px or less is what rounding widths leaves (a flexible child's, laid out in whole px), not room.
  return room <= 1 ? 0 : Math.round(room);
}

/** Whether a `dir` on the Row at `path`, on anything around it or on the root runs it right to left, or leaves it to its words. */
function runsRightToLeft(at: Writer["at"], path: string): boolean {
  for (let here = path; ; here = here.slice(0, here.lastIndexOf(".children["))) {
    const dir = at(here)?.props.dir;
    if (dir === "rtl" || dir === "auto") return true;
    if (!here.includes(".children[")) return false;
  }
}

/** Whether the Row at `path` is in a Document's page header or footer. */
function inHeaderOrFooter(at: Writer["at"], path: string): boolean {
  for (let here = path; here.includes(".children["); here = here.slice(0, here.lastIndexOf(".children["))) {
    const type = at(here)?.type;
    if (type === "PageHeader" || type === "PageFooter") return true;
  }
  return false;
}

/** A child whose width is written as a share of its Row: a `%`, with no limit in px. */
const aShare = (child: Node) => isShare(child.style?.width) && ["minWidth", "maxWidth"].every((key) => child.style?.[key] === undefined || isShare(child.style[key]));

/** A Column the builder paints: a background or a border, on desktop or on phones. */
const painted = (child: Node) => [child.style?.backgroundColor, child.style?.border, child.mobile?.backgroundColor, child.mobile?.border].some((value) => value !== undefined);

/** An image's own width, from its src, where the template gives it. */
function fileWidth(image: ResolvedNode): number | undefined {
  const src = image.props.src as string | { width?: number } | undefined;
  return typeof src === "object" && src !== null && typeof src.width === "number" && src.width > 0 ? src.width : undefined;
}

/**
 * Whether the builder draws an Image in a stacking Row's Column on phones as Elements does, where the Column is as
 * wide as the row (`stacked`, the width the image has there) and narrower on desktop (`own.available`). The builder
 * keeps an image with no phone value no wider on phones than on desktop, in px, but where its editor stretches it to
 * fill a stacked column: an image of no width, or of 100%, whose file is at least as wide as that column (editor
 * 1.502.0 and later, on every plan, from the width the columns stack at). So:
 * - an image of a px width is that wide on phones in both (Elements' no wider than the screen), but where it's the
 *   whole Column and the editor stretches it. On a phone narrower than its desktop Column, the builder draws it as its
 *   share of the screen, narrower than Elements; but no narrower than in a Row its Columns fill, where its share is
 *   less, so the Row keeps its room;
 * - one of no width is its file's width in both where that fits its desktop column, and fills a phone in both where
 *   the file is as wide as the stacked column; with no size given, it fills its column in the builder on every screen;
 * - one of 100% fills a phone in both only where its file is that wide;
 * - a share with a limit in px that's just that share of its Column on desktop is that limit wide on phones in both,
 *   but where it's the whole Column and the editor stretches it;
 * - any other share, a limit or a phone size of its own is drawn at another width on phones.
 * One hidden on phones isn't drawn there.
 */
function drawnOnPhones(image: Node, own: ResolvedNode, stacked: number): boolean {
  if (image.hidden?.mobile) return true;
  if (SIZES.some((key) => image.mobile?.[key] !== undefined) || image.style?.minWidth !== undefined) return false;
  const width = image.style?.width;
  const limit = image.style?.maxWidth;
  const file = fileWidth(own);
  const fills = file !== undefined && file >= Math.ceil(stacked);
  const available = own.available ?? 0;
  // The builder writes its width as its share of its Column, and the editor stretches one it writes as all of it
  // (`100%`) across a phone where its file is that wide: Elements' stays its px there, where it's narrower than the
  // stacked column.
  const whole = fills && imageWidth(own).maxWidth === "100%";
  const stretched = (px: number) => whole && px < stacked - 0.5;
  // A limit in px that's just its share of its Column on desktop is its width on every screen in both, as the builder
  // keeps its desktop px on phones. That's how fromDesign() reads an image the builder sizes in px. (The builder
  // writes the share alone, so a limit that's less is its width in Elements only.)
  // A px apart is what laying out in whole px leaves: fromDesign() reads its limit from the builder's whole-px columns.
  if (limit !== undefined) return typeof limit === "number" && isShare(width) && Math.abs(limit - (parseFloat(String(width)) / 100) * available) <= 1 && !stretched(limit);
  if (width === undefined) return file === undefined || file <= available || fills;
  if (width === "100%") return fills;
  return !isShare(width) && !(typeof width === "number" && stretched(width));
}

/** The window width up to which the builder's page stacks a row's columns, which a design has no field for. */
const PHONE = 480;

/**
 * The room a Row's children leave, for `rowOf`: `spaces` where the Row is plain, the room before each child and after
 * the last, which the builder's row keeps as columns of space; else `why` it doesn't, for the report. Neither where the
 * children leave no room.
 *
 * A Row is plain where the builder draws each of its Columns, and what's in it, at Elements' place and width with a
 * column of space beside it, on every screen. `why` is the first of these that isn't so:
 * 1. each child is 1px wide or more (the least share a column has in the builder);
 * 2. it runs left to right: the builder's rows run the way its editor is set, not the way the design says;
 * 3. it has no border the builder draws on its columns (one of lines above and below only is rows of their own,
 *    raise.ts), and none on phones: a column of space would draw its part of it, also where the columns stack;
 * 4. with the space around it (`rowPad`), it's as wide as the builder's row, which is always as wide as the root:
 *    no size of its own, and nothing around it (a Section's side border, a box it's in) makes it narrower; and the
 *    root is no wider than the builder makes an email, which would make each px width a share of a narrower row;
 * 5. it stacks on phones, where its room is gone as Elements' is (a Document has no phones);
 * 6. in a Page, phones start where the builder's do (`PHONE`): with a `breakpoints.mobile` of its own, Elements
 *    stacks the Row at one width and the builder at another, and between them the room would still be there;
 * 7. each child shows on every device: a hidden one's column takes no room where it's hidden;
 * 8. in a Page, each child's width is written as a share of the Row (a `%`, with no limit in px): a builder column
 *    is a share of the window, where a px width or a child with no width isn't;
 * 9. each child is a Column: Elements draws a block placed directly in a Row in its cell, which a builder column
 *    doesn't place or size it as on phones;
 * 10. it isn't in a Document's page header or footer, whose PDF draws a row's columns in equal shares;
 * 11. with side padding or a gap, no Column is painted: the builder paints a column over the Row's padding and its
 *    share of the gap beside it, which a column of space would make wider than Elements' Column;
 * 12. where it stacks, each Image in its Columns is drawn on phones as Elements draws it (`drawnOnPhones`);
 * 13. it leaves at least `LEAST_ROOM`.
 *
 * 2 to 8 are scope limits, wider than the builder needs: a Page's Row of % Columns that stays side by side could keep
 * its room. Narrow one only with its drawing checked against Elements'.
 */
export function roomOf({ at, childrenOf }: Writer, node: Node, path: string, rowPad: Sides, rowBorder: Record<string, Json>): { spaces?: number[]; why?: string } {
  const own = at(path);
  const all = childrenOf(node, path);
  const sized: RowSizes = { node, own, rowPad, n: all.length };
  // A child hidden on desktop takes no room there.
  const shares = all.map(({ child, path: childPath }, i) => {
    const width = child.hidden?.desktop ? 0 : (at(childPath)?.width ?? null);
    return width === null ? null : width + halvesOf(sized, i).left + halvesOf(sized, i).right;
  });
  const whole = own.contentWidth === null ? null : own.contentWidth + rowPad.left + rowPad.right;
  const room = all.some(({ child }) => !child.hidden?.desktop) ? roomLeft(whole, shares) : 0;
  if (!room) return {};
  const root = at("root").type;
  // A px apart is what laying out in whole px leaves.
  const narrower = SIZES.some((key) => node.style?.[key] !== undefined) || Math.abs(whole! - Number(at("root").width)) > 1;
  const some = (is: (child: Node) => unknown) => all.some(({ child }) => is(child));
  // What a child is hidden on, its own or, for an element of yours, what its markup is.
  const hiddenOn = ({ child, path: childPath }: (typeof all)[number]) => ({ ...at(childPath)?.hidden, ...child.hidden });
  const stacks = root !== "Document" && node.props?.stackOnMobile !== false;
  // A gap between its children, on desktop or where they stack.
  const gapped = all.length > 1 && (gapOf(own) > 0 || (typeof own.mobile?.gap === "number" && own.mobile.gap > 0));
  // Each Image in a Column with the width it has where the Column is the whole row: its place on desktop, with the rest
  // of the row beside its Column (the builder's stacked column keeps the Column's desktop padding).
  const imagesIn = (node: Node, path: string, beside: number): Array<{ image: Node; own: ResolvedNode; stacked: number }> =>
    childrenOf(node, path).flatMap(({ child, path: childPath }) =>
      // What's hidden on phones isn't drawn there, nor anything in it (an Image in the Column fromDesign() places it in).
      // A Grid goes in as Elements' own markup, an HTML block that draws its images as Elements does.
      child.hidden?.mobile || child.type === "Grid" || !at(childPath) || at(childPath).hidden?.mobile
        ? []
        : [...(child.type === "Image" ? [{ image: child, own: at(childPath), stacked: (at(childPath).available ?? 0) + beside }] : []), ...imagesIn(child, childPath, beside)]
    );
  const drawnAsElements = () => all.every(({ child, path: childPath }, i) => imagesIn(child, childPath, whole! - shares[i]!).every(({ image, own, stacked }) => drawnOnPhones(image, own, stacked)));
  // The first that applies, in order: the checks after it don't run.
  const checks: Array<() => string | false> = [
    () => all.some(({ path: childPath }) => (at(childPath)?.width ?? 0) < 1) && "a child with no width",
    () => runsRightToLeft(at, path) && "a Row that runs right to left",
    () => (Object.keys(rowBorder).length > 0 || node.mobile?.border !== undefined) && "a Row with a border",
    () => narrower && "a Row narrower than the builder's row",
    () => root === "Email" && Number(at("root").width) > MAX_EMAIL_WIDTH && `an email wider than the builder's ${MAX_EMAIL_WIDTH}px`,
    () => root !== "Document" && node.props?.stackOnMobile === false && "a Row that stays side by side on phones",
    () => root === "Page" && ((at("root").props.breakpoints as { mobile?: number } | undefined)?.mobile ?? PHONE) !== PHONE && "a Page with its own phone breakpoint",
    () => all.some((one) => hiddenOn(one).mobile || hiddenOn(one).desktop) && "a child hidden on a device",
    () => root === "Page" && some((child) => !aShare(child)) && "a width that isn't a share, in a Page",
    () => some((child) => child.type !== "Column") && "a block placed directly in the Row",
    () => inHeaderOrFooter(at, path) && "a Row in a page header or footer",
    () => (rowPad.left > 0 || rowPad.right > 0 || gapped) && some(painted) && "a Column with a background or a border in a Row with side padding or a gap",
    () => stacks && !drawnAsElements() && "an Image the builder draws at another width on phones",
    () => room < LEAST_ROOM && `less than ${LEAST_ROOM}px of room`,
  ];
  for (const check of checks) {
    const why = check();
    if (why) return { why };
  }
  return { spaces: roomAround(own.style.justifyContent, root === "Email", all.length, room) };
}

/**
 * Where a Row puts the room its children leave, as its justifyContent does: the space before each child (`[i]`) and
 * after the last (`[n]`), in whole px. Between them for space-between, but in an Email, whose Row writer starts them at
 * its left.
 */
function roomAround(justify: unknown, email: boolean, n: number, room: number): number[] {
  const space = new Array<number>(n + 1).fill(0);
  if (justify === "center") {
    space[0] = Math.floor(room / 2);
    space[n] = room - space[0];
  } else if (justify === "space-between" && !email && n > 1) {
    // Before each child but the first, the room shared out: each child within half a px of where an even share puts it.
    const upTo = (i: number) => Math.round((i * room) / (n - 1));
    for (let i = 1; i < n; i++) space[i] = upTo(i) - upTo(i - 1);
  } else space[justify === "end" ? 0 : n] = room;
  return space;
}

/** A part of a builder row for a Row: a Column's column, or a column of space at its place in the row's spaces. */
type Part = { child: number } | { space: number };

/**
 * A plain Row's columns with the room its Columns leave (`spaces`, from `roomOf`), and their shares of the builder's
 * row: each Column's column as wide as Elements draws the Column, with its share of the Row's gap and, at the Row's two
 * ends, the Row's side padding, as in a Row its Columns fill (`columnOf`); a column of space where there's room, as
 * wide as the room alone, which takes no height: where the columns stack there's nothing of it, and nothing to hide.
 *
 * What that draws, and what it shares with a Row its Columns fill:
 * - With widths, gaps and padding in whole px, each Column's content is at Elements' place and width within 1px at the
 *   design's width, in an Email, a Page and a Document. The cells are whole shares.
 * - A Row of one Column has the same column padding on every device: no phone value. A Row of two or more has its gap
 *   and side padding on phones from its columns' phone values, as one its Columns fill has: an email between the
 *   width its phone values start at and the width it stacks at, and an editor that applies none, draw both alike.
 * - In a Page drawn narrower than its design width, the Row's side padding, which is in px, is part of its columns'
 *   shares: a Column is narrower than Elements draws it by up to that padding times how much the window shrank.
 * - A column of space is a column and a block more, neither of which its editor selects (`selectable: false`), so a
 *   keyboard doesn't stop on the block in its layers (today's editor still stops on every column of a row it can
 *   select): the ids the builder numbers after them (`u_column_3`,
 *   `u_content_html_2`) and the design's counters move on by them. fromDesign() reads them back as the Row's room
 *   (rows.ts).
 */
export function columnsWithRoom(writer: Writer, row: RowSizes, path: string, spaces: number[]): { cells: number[]; columns: Column[] } {
  const { at, put, sayLeftOut, childrenOf, stack } = writer;
  const { node, n } = row;
  const all = childrenOf(node, path);
  const widths = all.map(({ path: childPath }) => at(childPath).width ?? 0);
  const parts: Part[] = [...all.flatMap((_, i): Part[] => [...(spaces[i] ? [{ space: i }] : []), { child: i }]), ...(spaces[n] ? [{ space: n }] : [])];
  const shareOf = (part: Part) => ("child" in part ? widths[part.child] + halvesOf(row, part.child).left + halvesOf(row, part.child).right : spaces[part.space]);
  // The builder's cells: whole shares, each at least 1.
  const cells = parts.map((part) => Math.max(1, Math.round(shareOf(part))));
  // Each Column's blocks as in a Row its Columns fill (columns.ts `rowOf`).
  const columns = all.map(({ child, path: childPath }, i) => {
    sayLeftOut("column", child, childPath, COLUMN_HELD);
    // Its column holds the Row's side padding and share of the gap beside it, which fromDesign() reads back as the
    // Column's padding, in a Row of none: its limit is kept as its box's, a share of the whole row.
    const halves = halvesOf(row, i);
    const beside = halves.left + halves.right;
    const inner = row.own.contentWidth ?? 0;
    const whole = inner + row.rowPad.left + row.rowPad.right;
    const share = (limit: Json | undefined) => ((parseFloat(String(limit)) / 100) * inner + beside) / whole;
    const widen = (limit: Json | undefined): Json[] => (typeof limit === "number" ? [limit + beside] : isShare(limit) && whole > 0 ? [`${Math.round(share(limit) * 10000) / 100}%`] : []);
    const widened = Object.fromEntries((["maxWidth", "minWidth"] as const).flatMap((key) => widen(child.style?.[key]).map((value) => [key, value])));
    const kept = beside > 0 && Object.keys(widened).length ? { ...all[i], child: { ...child, style: { ...child.style, ...widened } } } : all[i];
    return columnOf(writer, row, kept, i, (child.style?.border as Record<string, unknown> | undefined) ?? {}, stack(withoutPadding(child), childPath, at(childPath), ZERO));
  });
  /**
   * A column of space: a block with nothing to draw and no height in it, as the builder asks for something to be put in
   * an empty column (its editor draws "No content here" in one). It has no padding and no border, and is hidden nowhere.
   */
  const space = (): Column => put(columnWith({ padding: "0px" }, [put(block("html"), { html: NO_HEIGHT, containerPadding: "0px", selectable: false })]), { selectable: false });
  return { cells, columns: parts.map((part) => ("child" in part ? columns[part.child] : space())) };
}

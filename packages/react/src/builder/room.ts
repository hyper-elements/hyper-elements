/**
 * The room a plain Row's children leave, kept in its builder row as columns of space. The builder's columns always
 * fill their row, so any other Row's columns share that room (columns.ts `rowOf`), and the report says so.
 */
import type { Json, Node } from "@hyper-elements/core";
import { COLUMN_HELD, columnOf, fullWidthOnPhones, halvesOf, wholeOnPhones, widerOnPhones, withoutPadding, ZERO, type RowSizes, type Sides, type Writer } from "./columns";
import { block, columnWith, NO_HEIGHT, type Block, type Column } from "./design";
import { MAX_EMAIL_WIDTH } from "./tool-defaults";
import { blockTool, type Place } from "./tools";

const SIZES = ["width", "minWidth", "maxWidth"];
const isShare = (value: Json | undefined) => typeof value === "string" && value.trim().endsWith("%");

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

/** A child whose width is written as a share of its Row: a `%`, with no limit in px. */
const aShare = (child: Node) => isShare(child.style?.width) && ["minWidth", "maxWidth"].every((key) => child.style?.[key] === undefined || isShare(child.style[key]));

/** Why a Row isn't plain where a child's width isn't a share of it, in a root whose width the builder may draw otherwise. */
const notAShare = (root: string) => `a width that isn't a share, in a ${root}`;
const BY_ITS_TEXT = "a Divider placed by its text's alignment";

/** The window width up to which the builder's page stacks a row's columns, which a design has no field for. */
const PHONE = 480;

/**
 * The room a Row's children leave, for `rowOf`: `spaces` where the Row is plain, the room before each child and after
 * the last, which the builder's row keeps as columns of space; else `why` it doesn't, for the report. Neither where the
 * children leave no room.
 *
 * A Row is plain where the builder draws each child at Elements' place and width with a column of space beside it, on
 * every screen. `why` is the first of these that isn't so:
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
 *    is a share of the window, where a px width, an image's own size or a child with no width isn't. In a Document,
 *    each child that isn't a Column is: the builder draws a page's margins otherwise on some plans, where a child of
 *    a px width in a Row its children fill keeps it, and one filling a share of the narrower page wouldn't (a Column
 *    of a px width is that share either way, nearer Elements' than filling the row);
 * 9. no child is a Divider with a width in a Page or a Document, which place its line by the text's alignment;
 * 10. no child is a block of text (`FILLS_UNSIZED`) with a phone width or limit other than 100%: the builder's text has
 *    no width on phones, so it would fill its column there, which is then the whole row. In a Row its children fill, its
 *    width is its markup's, on every screen (paint.ts `intoMarkup`).
 *
 * 3 to 9 are scope limits, wider than the builder needs: a Page's Row of % Columns that stays side by side, or a %
 * Divider alone at the left, could keep its room. Narrow one only with its drawing checked against Elements'.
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
  const why = [
    all.some(({ path: childPath }) => (at(childPath)?.width ?? 0) < 1) && "a child with no width",
    runsRightToLeft(at, path) && "a Row that runs right to left",
    (Object.keys(rowBorder).length > 0 || node.mobile?.border !== undefined) && "a Row with a border",
    narrower && "a Row narrower than the builder's row",
    root === "Email" && Number(at("root").width) > MAX_EMAIL_WIDTH && `an email wider than the builder's ${MAX_EMAIL_WIDTH}px`,
    root !== "Document" && node.props?.stackOnMobile === false && "a Row that stays side by side on phones",
    root === "Page" && ((at("root").props.breakpoints as { mobile?: number } | undefined)?.mobile ?? PHONE) !== PHONE && "a Page with its own phone breakpoint",
    all.some((one) => hiddenOn(one).mobile || hiddenOn(one).desktop) && "a child hidden on a device",
    (root === "Page" ? some((child) => !aShare(child)) : root === "Document" && some((child) => child.type !== "Column" && !aShare(child))) && notAShare(root),
    root !== "Email" && some((child) => child.type === "Divider" && child.style?.width !== undefined) && BY_ITS_TEXT,
    some((child) => FILLS_UNSIZED.has(child.type) && !wholeOnPhones(child)) && "a block of text with its own width on phones",
  ].filter((reason): reason is string => typeof reason === "string");
  if (!why.length) return { spaces: roomAround(own.style.justifyContent, root === "Email", all.length, room) };
  // A Divider with a width alone in its Row, which nothing but its own width and its text's alignment keep from being
  // plain, is drawn in its whole column where Elements draws it: there's nothing to say.
  const drawnAsItIs = all.length === 1 && why.includes(BY_ITS_TEXT) && why.every((reason) => reason === BY_ITS_TEXT || reason === notAShare(root));
  return drawnAsItIs ? {} : { why: why[0] };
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

/** A part of a builder row for a Row: a child's column, or a column of space at its place in the row's spaces. */
type Part = { child: number } | { space: number };

/**
 * A plain Row's columns with the room its children leave (`spaces`, from `roomOf`), and their shares of the builder's
 * row: each child's column as wide as Elements draws the child, with its share of the Row's gap and, at the Row's two
 * ends, the Row's side padding, as in a Row its children fill (`columnOf`); a column of space where there's room, as
 * wide as the room alone, which takes no height: where the columns stack there's nothing of it, and nothing to hide.
 *
 * What that draws, and what it shares with a Row its children fill:
 * - With widths, gaps and padding in whole px, each child's content is at Elements' place and width within 1px at the
 *   design's width, in an Email, a Page and a Document. The cells are whole shares.
 * - A Row of one child has the same column padding on every device: no phone value. A Row of two or more has its gap
 *   and side padding on phones from its columns' phone values, as one its children fill has: an email between the
 *   width its phone values start at and the width it stacks at, and an editor that applies none, draw both alike.
 * - A painted or bordered Column at the Row's end is painted over the Row's side padding there too.
 * - In a Page drawn narrower than its design width, the Row's side padding, which is in px, is part of its columns'
 *   shares: a child is narrower than Elements draws it by up to that padding times how much the window shrank.
 * - A column of space is a column and a block more: the ids the builder numbers after it (`u_column_3`,
 *   `u_content_html_2`) and the design's counters move on by them.
 */
export function columnsWithRoom(writer: Writer, row: RowSizes, path: string, spaces: number[]): { cells: number[]; columns: Column[] } {
  const { at, put, sayLeftOut, place, childrenOf, stack } = writer;
  const { node, own, n } = row;
  const all = childrenOf(node, path);
  const widths = all.map(({ path: childPath }) => at(childPath).width ?? 0);
  const parts: Part[] = [...all.flatMap((_, i): Part[] => [...(spaces[i] ? [{ space: i }] : []), { child: i }]), ...(spaces[n] ? [{ space: n }] : [])];
  const shareOf = (part: Part) => ("child" in part ? widths[part.child] + halvesOf(row, part.child).left + halvesOf(row, part.child).right : spaces[part.space]);
  // The builder's cells: whole shares, each at least 1.
  const cells = parts.map((part) => Math.max(1, Math.round(shareOf(part))));
  const cellsTotal = cells.reduce((sum, cell) => sum + cell, 0);
  // The row is as wide as the Row with its sides: what the room's whole px leave of it, its columns share.
  const rowWidth = (own.contentWidth ?? 0) + row.rowPad.left + row.rowPad.right;
  // Each column is as wide as the row on phones, where the Row stacks (a Document's has no phones).
  const wider = widerOnPhones(writer, node, parts.length);
  const columns = all.map(({ child, path: childPath }, i) => {
    if (child.type === "Column") {
      sayLeftOut("column", child, childPath, COLUMN_HELD);
      // Its blocks as in a Row its Columns fill (columns.ts `rowOf`).
      const where = wider && wholeOnPhones(child) ? fullWidthOnPhones(writer) : undefined;
      return columnOf(writer, row, all[i], i, (child.style?.border as Record<string, unknown> | undefined) ?? {}, stack(withoutPadding(child), childPath, at(childPath), ZERO, where));
    }
    // The builder's tools read it filling its cell, as an HTML block of its own markup draws it (raise.ts `locked`).
    const filled = inCell(child);
    const inItsCell: Place = {
      ...place,
      at: (at) => (at === childPath ? inCell(place.at(at)) : place.at(at)),
      // What's written as an HTML block of its markup is drawn from the template's own node, in its cell, which it
      // fills there: the scopes around it (a Row's tokens) are kept by that node.
      locked: (node, at, why, around) => place.locked(node === filled ? child : node, at, why, around),
      // The width inCell() gives it is its column's, not one the template wrote that the tool has no place for.
      sayLeftOut: (tool, node, at, fields) => place.sayLeftOut(tool, node, at, at === childPath && child.style?.width === undefined ? [...fields, "style.width"] : fields),
      // Its column is the share of the Row it is, which on phones is the whole row: so is what fills it there.
      fullWidthOnPhones: wider && aShare(child),
    };
    // How wide the builder draws inside the column: its share of the row, less its padding.
    const inside = (rowWidth * cells[parts.findIndex((part) => "child" in part && part.child === i)]) / cellsTotal - halvesOf(row, i).left - halvesOf(row, i).right;
    return columnOf(writer, row, all[i], i, {}, ([] as Block[]).concat(blockTool(filled, childPath, own, ZERO, inItsCell, inside)));
  });
  /**
   * A column of space: a block with nothing to draw and no height in it, as the builder asks for something to be put in
   * an empty column (its editor draws "No content here" in one). It has no padding and no border, and is hidden nowhere.
   */
  const space = (): Column => columnWith({ padding: "0px" }, [put(block("html"), { html: NO_HEIGHT, containerPadding: "0px" })]);
  return { cells, columns: parts.map((part) => ("child" in part ? columns[part.child] : space())) };
}

/**
 * A block of text is as wide as its column with no width of its own. With one, the builder's email adds its padding
 * and its border to it (a width is its content's there), so it would be wider than its column.
 */
const FILLS_UNSIZED = new Set(["Text", "Heading", "List"]);

/** What the builder draws as wide as its own label or file with no width, where Elements draws it as wide as its cell. */
const OWN_SIZE = new Set(["Button", "Image"]);

/**
 * A plain Row's child that isn't a Column as its column holds it, in the template and as laid out. Its column is as
 * wide as Elements draws the child, so where the Row sizes it, it fills that column, as core draws a Row's child in
 * its cell (writers/shared/part.ts): it takes none of the sizes the Row gave its column by (its width and flex, a
 * limit that's a share of the Row) and is as wide as its column. A Button or an Image fills it whatever sized it (a
 * limit in px alone, say), where the builder's own would be as wide as its label or its file (`OWN_SIZE`). Any other
 * child is given a width only where it had one: what the builder holds as an HTML block of its markup may take none.
 * Its phone sizes are its own: a plain Row stacks on phones, where its column is as wide as the screen (and a Document,
 * whose Row may not, has no phone sizes). A block of text fills its column without a width (`FILLS_UNSIZED`).
 */
function inCell<T extends { type: string; style?: Record<string, Json> }>(node: T): T {
  const all = Object.entries(node.style ?? {});
  const kept = all.filter(([key, value]) => !(key === "width" || key === "flex" || ((key === "minWidth" || key === "maxWidth") && isShare(value))));
  if (kept.length === all.length && !OWN_SIZE.has(node.type)) return node;
  // It's given a width only where it takes one: it had one, or it's a Button or an Image. An element of yours that the
  // Row sized by its flex alone takes none, and its markup's HTML block fills its column as it is.
  const fills = !FILLS_UNSIZED.has(node.type) && (node.style?.width !== undefined || OWN_SIZE.has(node.type));
  return { ...node, style: { ...Object.fromEntries(kept), ...(fills ? { width: "100%" } : {}) } };
}

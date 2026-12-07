/**
 * A Row as a row of the builder's, its children as columns (their widths, and their share of its gap and side
 * padding, the columns' widths and padding; its border theirs, as the builder stretches them to its height; the room
 * they leave, columns of space), and a box directly in the root or a Section as a row of its own column.
 */
import type { BorderSide, Json, Node, ResolvedNode } from "@hyper-elements/core";
import { block, columnWith, rowWith, type Block, type Column, type Row, type RowFields } from "./design";
import { hiddenOf, merge } from "./hide";
import { phonePadOf, phoneSidesDiffer, spaceBlocks } from "./spacing";
import { drawsLine } from "./table";
import { blockTool, type Place } from "./tools";
import { builderBorder, cssPx, cssSides, encode, type Values } from "./values";

export type Sides = { top: number; right: number; bottom: number; left: number };
/** A template node and its place in the template. */
export type Child = { child: Node; path: string };
/** A part of a builder row for a Row: a child's column, or a column of space at its place in the row's spaces. */
type Part = { child: number } | { space: number };

export const ZERO: Sides = { top: 0, right: 0, bottom: 0, left: 0 };
export const add = (a: Sides, b: Partial<Sides>): Sides => ({ top: a.top + (b.top ?? 0), right: a.right + (b.right ?? 0), bottom: a.bottom + (b.bottom ?? 0), left: a.left + (b.left ?? 0) });
export const padding = (node: { style?: Record<string, Json> }): Sides => (node.style?.padding as Sides | undefined) ?? ZERO;
export const gapOf = (node: ResolvedNode) => (typeof node.style.gap === "number" ? node.style.gap : 0);
/** A box with a look of its own: a Column that can't fold into the blocks around it. */
const BOX = ["backgroundColor", "border", "borderRadius", "width", "minWidth", "maxWidth", "height", "overflow", "justifyContent"];
export const hasBox = (node: Node) => BOX.some((key) => node.style?.[key] !== undefined) || Boolean(node.hidden);
/** A border of lines above and below only: what a Divider draws, in a row of its own (raise.ts), not a column's border. */
export const linesOf = (border: unknown): { top?: Json; bottom?: Json } | undefined => {
  const lines = border as Record<string, Json> | undefined;
  return lines && !lines.left && !lines.right && (lines.top || lines.bottom) ? { top: lines.top, bottom: lines.bottom } : undefined;
};
/**
 * Whether a Row's lines above and below are its columns' in the builder (rowOf), not Divider rows of their own: where
 * it stacks on phones and draws neither there (its mobile border turns each off), as a builder row read back is
 * (rows.ts `stretched`). A Divider row would draw its line around the whole stack on phones too. Not where a Column in
 * it has a line of its own on that side, which its column's border would draw instead of the Row's.
 */
export const columnsDrawLines = (node: Node): boolean => {
  const lines = node.type === "Row" && node.props?.stackOnMobile !== false ? linesOf(node.style?.border) : undefined;
  const phone = node.mobile?.border as Record<string, BorderSide | undefined> | undefined;
  if (!lines || !phone || typeof phone !== "object") return false;
  const sides = (["top", "bottom"] as const).filter((side) => lines[side] !== undefined);
  const ownLine = (child: Node | string) => typeof child !== "string" && child.type === "Column" && sides.some((side) => (child.style?.border as Record<string, Json> | undefined)?.[side] !== undefined);
  return sides.every((side) => drawsLine(lines[side] as BorderSide | undefined) && side in phone) && Object.values(phone).every((line) => !drawsLine(line)) && !(node.children ?? []).some(ownLine);
};
/** A builder row's hiding, from the node it's made of. */
export const hiding = (node: Node) => ({ hideOnMobile: node.hidden?.mobile || undefined, hideOnDesktop: node.hidden?.desktop || undefined });
/** Only where a node is hidden, for the rows inside it: one shown everywhere leaves their own hiding as it is. */
export const hiddenWhere = (node: Node) => Object.fromEntries(Object.entries(hiding(node)).filter(([, hidden]) => hidden));

/** What a row needs from the template it's in (raise.tsx). */
export interface Writer {
  at(path: string): ResolvedNode;
  put<T extends { values: Values }>(made: T, values?: Values): T;
  sayLeftOut(tool: string, node: Node, path: string, fields: readonly string[]): void;
  place: Place;
  childrenOf(node: Node, path: string): Child[];
  stack(node: Node, path: string, own: ResolvedNode, around: Sides): Block[];
}

/** An id the template gives a row or a column, as the builder's. */
export const builderId = (id: string | undefined, htmlClassNames: string): Values => (id ? { _meta: { htmlID: id, htmlClassNames } } : {});

/** A row of the builder's for a Row: each child a column, its width and its share of the gap its column's. */
export function rowOf({ at, put, sayLeftOut, place, childrenOf, stack }: Writer, node: Node, path: string, band: Values, outer: Sides, bandHidden: Values, arranged?: ResolvedNode): Row {
  const own = arranged ?? at(path);
  const gap = gapOf(own);
  const rowPad = add(padding(node), outer);
  const all = childrenOf(node, path);
  const n = all.length;
  // Its lines turned off on phones are its columns' there (columnsDrawLines); another phone border has no place.
  const linesOnColumns = !arranged && columnsDrawLines(node);
  if (!arranged && node.mobile?.border !== undefined && !linesOnColumns) place.report.push(`${path}: the builder's row has no border on phones: left out`);
  if (!arranged) sayLeftOut("row", node, path, ["style.padding", "mobile.padding", "style.gap", "mobile.gap", "style.backgroundColor", "style.border", "mobile.border", "style.alignItems", "props.stackOnMobile", ...TEXT_FOLDED]);
  if (!arranged && phoneSidesDiffer(node)) place.report.push(`${path}: the builder's row has no place for mobile.padding at its sides: left out`);
  // Its own padding on phones, at its top and bottom, is its row's there, with the space around it.
  const phonePad = phonePadOf(node);
  const phoneRow = phonePad && (phonePad.top !== padding(node).top || phonePad.bottom !== padding(node).bottom) ? `${cssPx(phonePad.top + outer.top)} 0px ${cssPx(phonePad.bottom + outer.bottom)} 0px` : undefined;
  const stacks = node.props?.stackOnMobile !== false;
  const rowBorder = (!arranged && !linesOnColumns && linesOf(own.style.border) ? undefined : (own.style.border as Record<string, Json> | undefined)) ?? {};
  // The Row's lines on phones, where its columns draw them: turned off.
  const rowPhoneLines = linesOnColumns ? definedLines({ top: rowBorder.top && (node.mobile!.border as Record<string, Json>).top, bottom: rowBorder.bottom && (node.mobile!.border as Record<string, Json>).bottom }) : {};
  // A Row's border is its columns' in the builder (below), which fill the row and move with its alignItems.
  if (!arranged && Object.keys(rowBorder).length) {
    const around = Math.max(outer.left, outer.right);
    if (around) place.report.push(`${path}: the builder draws a Row's border on its columns, which fill the row: the ${around}px around the Row goes inside the line, so the line is as wide as the row`);
    if (own.style.alignItems === "center" || own.style.alignItems === "end") place.report.push(`${path}: the builder draws a Row's border on its columns, which alignItems moves: each part of the line is at its column's height`);
  }
  // The builder's row has no room its columns don't fill: what the children leave is columns of space (`spaces[i]`
  // before child i, `spaces[n]` after the last), each with the Row's side and its line where it's at one.
  // A child hidden on desktop takes no room there: the least share a column can have in the builder.
  const known = all.map(({ child, path: childPath }) => (child.hidden?.desktop ? 0 : (at(childPath)?.width ?? null)));
  const widths = known.map((width) => width ?? 0);
  // The Row's top and bottom padding is the builder's row's; its sides and its gap, the columns' own.
  const sidesOf = (i: number, edges: { left: number; right: number }): Sides => ({ top: 0, bottom: 0, left: i > 0 ? gap / 2 : edges.left, right: i < n - 1 ? gap / 2 : edges.right });
  const whole = own.contentWidth === null ? null : own.contentWidth + rowPad.left + rowPad.right;
  const room = roomLeft(whole, known.map((width, i) => (width === null ? null : width + sidesOf(i, rowPad).left + sidesOf(i, rowPad).right)));
  const email = at("root").type === "Email";
  const spaces = roomAround(own.style.justifyContent, email, all, room);
  const spaced = spaces.some((share) => share > 0);
  // A side with a column of space at it is that column's.
  const halvesOf = (i: number) => sidesOf(i, { left: spaces[0] ? 0 : rowPad.left, right: spaces[n] ? 0 : rowPad.right });
  // The builder's row, part by part: a column of space where there's room (`space`, its place in `spaces`), each
  // child's column.
  const parts: Part[] = [...all.flatMap((_, i): Part[] => [...(spaces[i] ? [{ space: i }] : []), { child: i }]), ...(spaces[n] ? [{ space: n }] : [])];
  // The Row's lines at its sides are its first and last columns' in the builder, inside them: theirs to share too.
  const lineWidth = (line: unknown) => (drawsLine(line as BorderSide | undefined) ? (line as BorderSide).width : 0);
  const shareOf = (part: Part, k: number) =>
    ("child" in part ? widths[part.child] + halvesOf(part.child).left + halvesOf(part.child).right : spaces[part.space] + (part.space === 0 ? rowPad.left : 0) + (part.space === n ? rowPad.right : 0)) +
    (k === 0 ? lineWidth(rowBorder.left) : 0) +
    (k === parts.length - 1 ? lineWidth(rowBorder.right) : 0);
  // The builder's cells: whole shares, each at least 1.
  const cells = parts.map((part, k) => Math.max(1, Math.round(shareOf(part, k))));
  const cellsTotal = cells.reduce((sum, cell) => sum + cell, 0);
  // What the children leave free in the Row that no column of space takes (where a child's width isn't known): the
  // builder's columns share it, each by its cells. The row is as wide as the Row with its sides' lines.
  const free = Math.max(0, (own.contentWidth ?? 0) - widths.reduce((sum, width) => sum + width, 0) - gap * Math.max(0, n - 1) - spaces.reduce((sum, share) => sum + share, 0));
  const rowWidth = parts.reduce((sum, part, k) => sum + shareOf(part, k), 0) + free;
  const columns = all.map(({ child, path: childPath }, i) => {
    const halves = halvesOf(i);
    const isColumn = child.type === "Column";
    const style = child.style ?? {};
    // The Row's border is its columns' in the builder, which stretches them to the row's height: top and bottom on
    // each, its sides on the first and last. The column's own over it.
    const [first, last] = [i === 0 && !spaces[0], i === n - 1 && !spaces[n]];
    const ownLines = (isColumn ? style.border : undefined) as object | undefined;
    const lines = definedLines({ top: rowBorder.top, bottom: rowBorder.bottom, ...(first ? { left: rowBorder.left } : {}), ...(last ? { right: rowBorder.right } : {}), ...ownLines });
    // Where the columns stack, the columns of space are hidden on phones: a side of the Row's border one drew is the
    // child's beside it there.
    const phoneSides = stacks ? definedLines({ ...rowPhoneLines, ...(i === 0 && spaces[0] ? { left: rowBorder.left } : {}), ...(i === n - 1 && spaces[n] ? { right: rowBorder.right } : {}) }) : {};
    const phoneLines = Object.keys(phoneSides).length ? definedLines({ ...lines, ...phoneSides, ...ownLines }) : undefined;
    const columnPadding = isColumn ? add(padding(child), halves) : halves;
    // How wide the builder draws inside the column: its share of the row, less its padding and its sides' lines.
    const room = (rowWidth * cells[parts.findIndex((part) => "child" in part && part.child === i)]) / cellsTotal - halves.left - halves.right - lineWidth(lines.left) - lineWidth(lines.right);
    // Where the columns stack on phones, each is as wide as the row (its sides only the Row's), the phone gap above
    // all but the first.
    const phoneGap = typeof own.mobile?.gap === "number" ? own.mobile.gap : gap;
    const ownPhone = isColumn ? ((child.mobile?.padding as Sides | undefined) ?? padding(child)) : ZERO;
    const phonePadding = stacks && (n > 1 || spaced) ? add(ownPhone, { left: rowPad.left, right: rowPad.right, top: i > 0 ? phoneGap : 0 }) : isColumn ? (child.mobile?.padding as Sides | undefined) : undefined;
    if (isColumn && !arranged) sayLeftOut("column", child, childPath, ["style.padding", "mobile.padding", "style.backgroundColor", "style.border", "mobile.border", "style.borderRadius", "style.width", "style.flex", "style.gap", "style.alignItems", ...TEXT_FOLDED]);
    const columnOwn = isColumn ? at(childPath) : own;
    // A child the builder's tools draw reads it filling its cell; an HTML block draws it as it's written, in its cell
    // (raise.ts `locked`), where your own element takes only the sizes it was given.
    // A Divider in a padded box keeps its line's length in it: in a Page and a Document, on phones in any root.
    const boxed = child.type === "Divider" && at(childPath)?.style.padding !== undefined;
    const cell: Cell = { ownLine: boxed && !email, phoneShare: !stacks && !boxed, phoneLimit: !stacks && !email };
    const filled = isColumn ? child : inCell(child, cell);
    let html = false;
    const inItsCell: Place = {
      ...place,
      at: (at) => (at === childPath ? inCell(place.at(at), cell) : place.at(at)),
      // The width inCell() gives it is its column's, not one the template wrote that the tool has no place for.
      sayLeftOut: (tool, node, at, fields) => place.sayLeftOut(tool, node, at, at === childPath && child.style?.width === undefined ? [...fields, "style.width"] : fields),
      locked: (node, at, why, around) => {
        html ||= at === childPath;
        return place.locked(node === filled ? child : node, at, why, around);
      },
    };
    const contents = isColumn ? stack(withoutPadding(child), childPath, columnOwn, ZERO) : ([] as Block[]).concat(blockTool(filled, childPath, own, ZERO, inItsCell, room));
    // What of its phone sizes is its share of the Row, where the Row stays side by side there, a builder column has no
    // place for: left out (inCell), and said, as an HTML block says of its own (raise.ts `locked`).
    const leftOut = isColumn || html ? [] : rowsOnPhones(at(childPath)?.mobile, cell);
    if (leftOut.length) place.report.push(`${childPath}: the builder's column has no place for ${leftOut.map((key) => `mobile.${key}`).join(", ")}: left out`);
    const element = columnWith(
      {
        padding: cssSides(columnPadding),
        backgroundColor: isColumn ? (style.backgroundColor as string | undefined) : undefined,
        border: builderBorder(lines as never),
        borderRadius: isColumn && style.borderRadius !== undefined ? (encode("radius", style.borderRadius) as string) : undefined,
      },
      contents
    );
    // Its phone padding (where the columns stack, the Row's sides and gap in it) and border, as the builder's phone values:
    // the Row's there, its own over it (the builder merges a phone value into the desktop one side by side).
    const ownPhoneLines = isColumn ? (child.mobile?.border as Record<string, Json> | undefined) : undefined;
    const phoneBorder = phoneLines && ownPhoneLines ? definedLines({ ...phoneLines, ...ownPhoneLines }) : (ownPhoneLines ?? phoneLines);
    const drawnOnPhones = phoneBorder && builderBorder(phoneBorder as never);
    const phone = {
      ...(phonePadding && cssSides(phonePadding) !== cssSides(columnPadding) ? { padding: cssSides(phonePadding) } : {}),
      ...(drawnOnPhones && JSON.stringify(drawnOnPhones) !== JSON.stringify(builderBorder(lines as never)) ? { border: drawnOnPhones } : {}),
    };
    const made = put(element, merge(merge(isColumn ? hiddenOf("column", child) : {}, isColumn ? builderId(child.id, "u_column") : {}), Object.keys(phone).length ? { _override: { mobile: phone } } : {}));
    // A Column's blocks spaced on each device where some are hidden (its padding is its column's).
    if (isColumn) spaceBlocks(contents, { children: childrenOf(child, childPath), pad: ZERO, gap: gapOf(columnOwn), hidden: columnOwn.hidden }, { at, childrenOf }, made);
    return made;
  });
  /** The column of space for the room at `k`, with the Row's side and its line where it's at one; hidden on phones where the columns stack. */
  const space = (k: number): Column => {
    const lines = definedLines({ top: rowBorder.top, bottom: rowBorder.bottom, ...(k === 0 ? { left: rowBorder.left } : {}), ...(k === n ? { right: rowBorder.right } : {}) });
    return put(spacer(put, lines), stacks ? hiddenOf("column", { type: "Column", hidden: { mobile: true } }) : {});
  };
  const alignItems = own.style.alignItems as string | undefined;
  // The band's (a Section's background and hiding) over the Row's own.
  const fields: RowFields = {
    padding: `${cssPx(rowPad.top)} 0px ${cssPx(rowPad.bottom)} 0px`,
    noStackMobile: node.props?.stackOnMobile === false || undefined,
    columnsBackgroundColor: own.style.backgroundColor as string | undefined,
    ...hiding(node),
    ...band,
  };
  const made = rowWith(
    cells,
    fields,
    parts.map((part) => ("child" in part ? columns[part.child] : space(part.space)))
  );
  const values: Values = { ...(alignItems && alignItems !== "start" ? { alignItems: ALIGN_ITEMS[alignItems] } : {}), ...builderId(node.id, "u_row"), ...(phoneRow ? { _override: { mobile: { padding: phoneRow } } } : {}) };
  return put(made, merge(merge(values, arranged ? {} : hiddenOf("row", node, ["style.border"])), bandHidden));
}

/**
 * A column that only keeps space: an invisible line in it, as the builder asks for something to be put in an empty one.
 * The lines of a border around it, where it has some (a Row's, at its side of the row).
 */
const spacer = (put: Writer["put"], lines: Record<string, Json> = {}) =>
  columnWith({ padding: "0px", ...(Object.keys(lines).length ? { border: builderBorder(lines as never) } : {}) }, [
    put(block("divider"), { border: builderBorder({ top: { width: 1, style: "solid", color: "transparent" } }), width: "100%", textAlign: "center", containerPadding: "0px" }),
  ]);

/** How a Row's child that isn't a Column is held in its column (`inCell`). */
interface Cell {
  /** A padded Divider in a Page or a Document: its width is its line's length inside its box. */
  ownLine: boolean;
  /** Its Row stays side by side on phones, where its width is its share of the Row. */
  phoneShare: boolean;
  /** And in a Page or a Document, where a phone limit that's a share is the Row's too. */
  phoneLimit: boolean;
}

const isShare = (value: Json | undefined) => typeof value === "string" && value.trim().endsWith("%");

/**
 * What of a Row's child's phone sizes is the Row's, in a Row that stays side by side on phones: its width, its share of
 * the Row there (core's phoneWidthInRow), and in a Page and a Document a limit that's a share (core's drawnInCell; in
 * an Email it's a share of its cell, its own). A builder column is one share of its row on every screen.
 */
const rowsOnPhones = (mobile: Record<string, Json> | undefined, { phoneShare, phoneLimit }: Cell) =>
  Object.keys(mobile ?? {}).filter((key) => mobile![key] !== undefined && ((phoneShare && key === "width") || (phoneLimit && (key === "minWidth" || key === "maxWidth") && isShare(mobile![key]))));

/**
 * A Row's child that isn't a Column as its column holds it, in the template and as laid out. Its column is as wide as
 * the Row makes the child, so where the Row sizes it, it fills that column: it takes none of the sizes the Row gave its
 * column by (its width and flex, a limit that's a share of the Row), as core draws a Row's child in its cell
 * (writers/shared/part.ts). Its phone sizes are its own, but those that are the Row's (`rowsOnPhones`). A Divider in a
 * padded box keeps its width in a Page and a Document (`ownLine`), whose writers draw its line that long inside the
 * box (writers/page/Divider.tsx).
 */
function inCell<T extends { style?: Record<string, Json>; mobile?: Record<string, Json> }>(node: T, cell: Cell): T {
  const style = node.style ?? {};
  const sizedByRow = (key: string, value: Json | undefined) => (key === "width" && !cell.ownLine) || key === "flex" || ((key === "minWidth" || key === "maxWidth") && isShare(value));
  const sized = Object.entries(style).some(([key, value]) => sizedByRow(key, value));
  const gone = rowsOnPhones(node.mobile, cell);
  if (!sized && !gone.length) return node;
  const fills = cell.ownLine && style.width !== undefined ? {} : { width: "100%" };
  const out = { ...node, ...(sized ? { style: { ...Object.fromEntries(Object.entries(style).filter(([key, value]) => !sizedByRow(key, value))), ...fills } } : {}) };
  if (gone.length) {
    const phone = Object.fromEntries(Object.entries(node.mobile!).filter(([key]) => !gone.includes(key)));
    if (Object.keys(phone).length) out.mobile = phone;
    else delete out.mobile;
  }
  return out;
}

/** A border's lines that are there: a side with none isn't a line. */
const definedLines = (lines: Record<string, unknown>): Record<string, Json> => Object.fromEntries(Object.entries(lines).filter(([, line]) => line !== undefined)) as Record<string, Json>;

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

/**
 * Where a Row puts the room its children leave, as its justifyContent does: the space before each child (`[i]`) and
 * after the last (`[n]`), in whole px. Between them for space-between, but in an Email, whose Row writer starts them at
 * the left.
 */
function roomAround(justify: unknown, email: boolean, all: Child[], room: number): number[] {
  const n = all.length;
  const space = new Array<number>(n + 1).fill(0);
  if (room < 1) return space;
  const shown = all.flatMap(({ child }, i) => (child.hidden?.desktop ? [] : [i]));
  if (justify === "end") space[0] = room;
  else if (justify === "center") {
    space[0] = Math.floor(room / 2);
    space[n] = room - space[0];
  } else if (justify === "space-between" && !email && shown.length > 1) {
    // Before each child shown but the first, the room shared out, the px left over one each from the first.
    const gaps = shown.length - 1;
    shown.slice(1).forEach((i, k) => (space[i] = Math.floor(room / gaps) + (k < room % gaps ? 1 : 0)));
  } else space[n] = room;
  return space;
}

/**
 * A row of its own for a box directly in the root or a Section: one column, the box's. A builder row has no room at its
 * sides, so a painted box kept in from them (`inset`) has a column of space either side, which stay beside it on phones.
 */
export function boxRowOf(writer: Writer, node: Node, path: string, band: Values, outer: Sides, bandHidden: Values, inset: { left: number; right: number } = { left: 0, right: 0 }): Row {
  const { at, put, sayLeftOut, stack, childrenOf } = writer;
  const own = at(path);
  sayLeftOut("column", node, path, ["style.padding", "mobile.padding", "style.backgroundColor", "style.border", "mobile.border", "style.borderRadius", "style.gap", "style.alignItems", ...TEXT_FOLDED]);
  const style = node.style ?? {};
  const column = columnWith(
    {
      padding: cssSides(padding(node)),
      backgroundColor: style.backgroundColor as string | undefined,
      border: builderBorder(style.border as never),
      borderRadius: style.borderRadius !== undefined ? (encode("radius", style.borderRadius) as string) : undefined,
    },
    stack(withoutPadding(node), path, own, ZERO)
  );
  const { hidden: _, ...visible } = node;
  const box = put(column, merge(merge(hiddenOf("column", visible as Node), builderId(node.id, "u_column")), phoneBox(node)));
  spaceBlocks(box.contents, { children: childrenOf(node, path), pad: ZERO, gap: gapOf(own), hidden: own.hidden }, { at, childrenOf }, box);
  const fields = { padding: cssSides(outer), ...hiding(node), ...band };
  const beside = (share: number) => (share ? [{ share, element: spacer(put) }] : []);
  const parts = [...beside(inset.left), { share: own.width ?? 0, element: box }, ...beside(inset.right)];
  return put(parts.length > 1 ? rowWith(parts.map((part) => Math.max(1, Math.round(part.share))), { ...fields, noStackMobile: true }, parts.map((part) => part.element)) : rowWith([1], fields, [box]), bandHidden);
}

/** Text styles a container passes down, which its blocks take as their own in the builder. */
export const TEXT_FOLDED = ["color", "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "textAlign", "textTransform"].map((key) => `style.${key}`);

/** Elements' alignItems as the builder row's. */
const ALIGN_ITEMS: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" };

/** A box's phone padding and border, as its column's phone values. */
function phoneBox(node: Node): Values {
  const phone = { ...(node.mobile?.padding ? { padding: cssSides(node.mobile.padding as Sides) } : {}), ...(node.mobile?.border ? { border: builderBorder(node.mobile.border as never) } : {}) };
  return Object.keys(phone).length ? { _override: { mobile: phone } } : {};
}

/** A Column's node without its padding (its column's, in the builder). */
function withoutPadding(node: Node): Node {
  const { padding: _padding, ...style } = node.style ?? {};
  return { ...node, style };
}

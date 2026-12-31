/**
 * A Row as a row of the builder's, its children as columns (their widths, and their share of its gap and side
 * padding, the columns' widths and padding; its border theirs, as the builder stretches them to its height), and a box
 * directly in the root or a Section as a row of its own column.
 */
import type { BorderSide, DisplayCondition, Json, Node, ResolvedNode } from "@hyper-elements/core";
import { readsBack } from "./condition";
import { block, columnWith, rowWith, type Block, type Row, type RowFields } from "./design";
import { hiddenOf, merge } from "./hide";
import { phonePadOf, phoneSidesDiffer, spaceBlocks } from "./spacing";
import { drawsLine } from "./table";
import { blockTool, type Place } from "./tools";
import { builderBorder, cssPx, cssSides, encode, type Values } from "./values";

export type Sides = { top: number; right: number; bottom: number; left: number };
/** A template node and its place in the template. */
export type Child = { child: Node; path: string };

export const ZERO: Sides = { top: 0, right: 0, bottom: 0, left: 0 };
export const add = (a: Sides, b: Partial<Sides>): Sides => ({ top: a.top + (b.top ?? 0), right: a.right + (b.right ?? 0), bottom: a.bottom + (b.bottom ?? 0), left: a.left + (b.left ?? 0) });
export const padding = (node: { style?: Record<string, Json> }): Sides => (node.style?.padding as Sides | undefined) ?? ZERO;
export const gapOf = (node: ResolvedNode) => (typeof node.style.gap === "number" ? node.style.gap : 0);
/** A box with a look of its own: a Column that can't fold into the blocks around it. */
const BOX = ["backgroundColor", "border", "borderRadius", "width", "minWidth", "maxWidth", "height", "overflow", "justifyContent"];
export const hasBox = (node: Node) => BOX.some((key) => node.style?.[key] !== undefined) || Boolean(node.hidden);
/** What's one block of the builder's, wherever it is, which takes an id. */
const TAKES_ID = new Set(["Heading", "Text", "List", "Button", "Image", "Divider", "Menu", "Social", "Video", "Html", "Table"]);
/** Whether a hidden Column's id can be its first block's: it has none, in a link too, and is shown somewhere the Column is. */
function takesId(node: Node, column: Node): boolean {
  const [inside] = node.type === "Link" ? (node.children ?? []) : [];
  if (inside) return node.id === undefined && !node.hidden && typeof inside !== "string" && inside.type === "Image" && takesId(inside, column);
  return node.id === undefined && TAKES_ID.has(node.type) && (["mobile", "desktop"] as const).some((device) => !node.hidden?.[device] && !column.hidden?.[device]);
}
/**
 * Only a padding and a gap, on phones too, and blocks in it (no Column or Section): nothing a stack of its blocks can
 * lose, its id (its first block's then) neither.
 */
export function wrapsBlocks(node: Node): boolean {
  const inside = (node.children ?? []).filter((child): child is Node => typeof child !== "string");
  const spacing = (style: Record<string, unknown> | undefined) => Object.keys(style ?? {}).every((key) => key === "padding" || key === "gap");
  const values = spacing(node.mobile) && spacing(node.style);
  return values && inside.length > 0 && (node.id === undefined || takesId(inside[0]!, node)) && !inside.some((child) => child.type === "Column" || child.type === "Section");
}
/** A box of a row of its own: one with a box's style, or hidden, unless it's a hidden Column only around blocks (tools.ts: its blocks, each hidden). */
export const boxesRow = (node: Node) => BOX.some((key) => node.style?.[key] !== undefined) || (Boolean(node.hidden) && !(node.type === "Column" && wrapsBlocks(node)));
/** A border of lines above and below only: what a Divider draws, in a row of its own (raise.ts), not a column's border. */
export const linesOf = (border: unknown): { top?: Json; bottom?: Json } | undefined => {
  const lines = border as Record<string, Json> | undefined;
  return lines && !lines.left && !lines.right && (lines.top || lines.bottom) ? { top: lines.top, bottom: lines.bottom } : undefined;
};
/** A builder row's hiding, from the node it's made of. */
export const hiding = (node: Node) => ({ hideOnMobile: node.hidden?.mobile || undefined, hideOnDesktop: node.hidden?.desktop || undefined, displayCondition: node.displayCondition });
/** Two display conditions, one inside the other: the outer's tags around the inner's, the editor's data the outer's. */
export const nested = (outer: DisplayCondition | undefined, inner: DisplayCondition | undefined): DisplayCondition | undefined =>
  outer && inner ? { ...outer, before: outer.before + inner.before, after: inner.after + outer.after } : (outer ?? inner);
/** Whether two, one inside the other, can be written as one that fromDesign() reads back: together they can be longer than it takes. */
export const nests = (outer: DisplayCondition | undefined, inner: DisplayCondition | undefined): boolean => !outer || !inner || readsBack(nested(outer, inner)!);
/** Why what's in display conditions that can't be written as one is an HTML block: the outer ones are its row's or its block's, the rest stay in its markup. */
export const TOO_LONG = "the display conditions on it and around it are longer together than Elements reads back (2000 characters)";
/** A part's own fields under what's around it (a band's, a Section's or a Grid's hiding): its display condition inside theirs. */
export const within = (own: Values, around: Values): Values => {
  const condition = nested(around.displayCondition as DisplayCondition | undefined, own.displayCondition as DisplayCondition | undefined);
  return { ...own, ...around, ...(condition ? { displayCondition: condition } : {}) };
};
/** What a Column draws with nothing in it. */
const drawnAlone = (node: Node) => [node.style?.backgroundColor, node.style?.border, node.mobile?.border].some((value) => value !== undefined);
/** Only where a node is hidden, for the rows inside it: one shown everywhere leaves their own hiding as it is. */
export const hiddenWhere = (node: Node) => Object.fromEntries(Object.entries(hiding(node)).filter(([, hidden]) => hidden));

/** What a row needs from the template it's in (raise.tsx). */
export interface Writer {
  at(path: string): ResolvedNode;
  put<T extends { values: Values }>(made: T, values?: Values): T;
  sayLeftOut(tool: string, node: Node, path: string, fields: readonly string[]): void;
  place: Place;
  childrenOf(node: Node, path: string): Child[];
  /** A stack's blocks, each in its display condition (the builder has none for a column). */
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
  if (!arranged && node.mobile?.border !== undefined) place.report.push(`${path}: the builder's row has no border on phones: left out`);
  if (!arranged) sayLeftOut("row", node, path, ["style.padding", "mobile.padding", "style.gap", "mobile.gap", "style.backgroundColor", "style.border", "mobile.border", "style.alignItems", "props.stackOnMobile", ...TEXT_FOLDED]);
  if (!arranged && phoneSidesDiffer(node)) place.report.push(`${path}: the builder's row has no place for mobile.padding at its sides: left out`);
  // Its own padding on phones, at its top and bottom, is its row's there, with the space around it.
  const phonePad = phonePadOf(node);
  const phoneRow = phonePad && (phonePad.top !== padding(node).top || phonePad.bottom !== padding(node).bottom) ? `${cssPx(phonePad.top + outer.top)} 0px ${cssPx(phonePad.bottom + outer.bottom)} 0px` : undefined;
  const stacks = node.props?.stackOnMobile !== false;
  const rowBorder = (!arranged && linesOf(own.style.border) ? undefined : (own.style.border as Record<string, Json> | undefined)) ?? {};
  // A Row's border is its columns' in the builder (below), which fill the row and move with its alignItems.
  if (!arranged && Object.keys(rowBorder).length) {
    const around = Math.max(outer.left, outer.right);
    if (around) place.report.push(`${path}: the builder draws a Row's border on its columns, which fill the row: the ${around}px around the Row goes inside the line, so the line is as wide as the row`);
    if (own.style.alignItems === "center" || own.style.alignItems === "end") place.report.push(`${path}: the builder draws a Row's border on its columns, which alignItems moves: each part of the line is at its column's height`);
  }
  // A child hidden on desktop takes no room there: the least share a column can have in the builder.
  const widths = all.map(({ child, path: childPath }) => (child.hidden?.desktop ? 0 : (at(childPath)?.width ?? 0)));
  // The Row's top and bottom padding is the builder's row's; its sides and its gap, the columns' own.
  const halvesOf = (i: number): Sides => ({ top: 0, bottom: 0, left: i > 0 ? gap / 2 : rowPad.left, right: i < n - 1 ? gap / 2 : rowPad.right });
  const shares = widths.map((width, i) => width + halvesOf(i).left + halvesOf(i).right);
  // The builder's cells: whole shares, each at least 1.
  const cells = shares.map((share) => Math.max(1, Math.round(share)));
  const cellsTotal = cells.reduce((sum, cell) => sum + cell, 0);
  // What the children leave free in the Row: the builder's row has no free room, so its columns share it, each by its
  // cells. The row is as wide as the Row with its sides' lines, which are its first and last columns' in the builder.
  const free = Math.max(0, (own.contentWidth ?? 0) - widths.reduce((sum, width) => sum + width, 0) - gap * Math.max(0, n - 1));
  const lineWidth = (line: unknown) => (drawsLine(line as BorderSide | undefined) ? (line as BorderSide).width : 0);
  const rowWidth = shares.reduce((sum, share) => sum + share, 0) + free + lineWidth(rowBorder.left) + lineWidth(rowBorder.right);
  const columns = all.map(({ child, path: childPath }, i) => {
    const halves = halvesOf(i);
    const isColumn = child.type === "Column";
    const style = child.style ?? {};
    // The Row's border is its columns' in the builder, which stretches them to the row's height: top and bottom on
    // each, its sides on the first and last. The column's own over it.
    const fromRow = { top: rowBorder.top, bottom: rowBorder.bottom, ...(i === 0 ? { left: rowBorder.left } : {}), ...(i === n - 1 ? { right: rowBorder.right } : {}) };
    const lines = Object.fromEntries(Object.entries({ ...fromRow, ...((isColumn ? style.border : undefined) as object) }).filter(([, line]) => line !== undefined));
    const columnPadding = isColumn ? add(padding(child), halves) : halves;
    // How wide the builder draws inside the column: its share of the row, less its padding and its sides' lines.
    const room = (rowWidth * cells[i]) / cellsTotal - halves.left - halves.right - lineWidth(lines.left) - lineWidth(lines.right);
    // Where the columns stack on phones, each is as wide as the row (its sides only the Row's), the phone gap above
    // all but the first.
    const phoneGap = typeof own.mobile?.gap === "number" ? own.mobile.gap : gap;
    const ownPhone = isColumn ? ((child.mobile?.padding as Sides | undefined) ?? padding(child)) : ZERO;
    const phonePadding = stacks && n > 1 ? add(ownPhone, { left: rowPad.left, right: rowPad.right, top: i > 0 ? phoneGap : 0 }) : isColumn ? (child.mobile?.padding as Sides | undefined) : undefined;
    if (isColumn && !arranged) sayLeftOut("column", child, childPath, ["style.padding", "mobile.padding", "style.backgroundColor", "style.border", "mobile.border", "style.borderRadius", "style.width", "style.flex", "style.gap", "style.alignItems", ...TEXT_FOLDED]);
    const columnOwn = isColumn ? at(childPath) : own;
    const contents = isColumn ? stack(withoutPadding(child), childPath, columnOwn, ZERO) : ([] as Block[]).concat(blockTool(child, childPath, own, ZERO, place, room));
    if (isColumn && child.displayCondition) {
      // What its blocks can't hold of its condition: what the column draws itself, and all of it where it has none.
      if (!contents.length) place.report.push(`${childPath}: the builder has no display condition for a column, and this one has no blocks to give it to: left out`);
      else if (drawnAlone(child)) place.report.push(`${childPath}: the builder has no display condition for a column: its blocks have it, and its background and border show whatever it says`);
    }
    const element = columnWith(
      {
        padding: cssSides(columnPadding),
        backgroundColor: isColumn ? (style.backgroundColor as string | undefined) : undefined,
        border: builderBorder(lines as never),
        borderRadius: isColumn && style.borderRadius !== undefined ? (encode("radius", style.borderRadius) as string) : undefined,
      },
      contents
    );
    // Its phone padding (where the columns stack, the Row's sides and gap in it) and border, as the builder's phone values.
    const phone = { ...(phonePadding && cssSides(phonePadding) !== cssSides(columnPadding) ? { padding: cssSides(phonePadding) } : {}), ...(isColumn && child.mobile?.border ? { border: builderBorder(child.mobile.border as never) } : {}) };
    const made = put(element, merge(merge(isColumn ? hiddenOf("column", child) : {}, isColumn ? builderId(child.id, "u_column") : {}), Object.keys(phone).length ? { _override: { mobile: phone } } : {}));
    // A Column's blocks spaced on each device where some are hidden (its padding is its column's).
    if (isColumn) spaceBlocks(contents, { children: childrenOf(child, childPath), pad: ZERO, gap: gapOf(columnOwn), hidden: columnOwn.hidden }, { at, childrenOf }, made);
    return { element: made };
  });
  const alignItems = own.style.alignItems as string | undefined;
  // The band's (a Section's background and hiding) over the Row's own.
  const fields: RowFields = {
    padding: `${cssPx(rowPad.top)} 0px ${cssPx(rowPad.bottom)} 0px`,
    noStackMobile: node.props?.stackOnMobile === false || undefined,
    columnsBackgroundColor: own.style.backgroundColor as string | undefined,
    ...within(hiding(node), band),
  };
  const made = rowWith(
    cells,
    fields,
    columns.map((c) => c.element)
  );
  const values: Values = { ...(alignItems && alignItems !== "start" ? { alignItems: ALIGN_ITEMS[alignItems] } : {}), ...builderId(node.id, "u_row"), ...(phoneRow ? { _override: { mobile: { padding: phoneRow } } } : {}) };
  return put(made, merge(merge(values, arranged ? {} : hiddenOf("row", node, ["style.border"])), bandHidden));
}

/** A column that only keeps space: an invisible line in it, as the builder asks for something to be put in an empty one. */
const spacer = ({ put }: Writer) =>
  columnWith({ padding: "0px" }, [put(block("divider"), { border: builderBorder({ top: { width: 1, style: "solid", color: "transparent" } }), width: "100%", textAlign: "center", containerPadding: "0px" })]);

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
    // Its display condition is its row's (below), not its blocks'.
    stack({ ...withoutPadding(node), displayCondition: undefined }, path, own, ZERO)
  );
  const { hidden: _, ...visible } = node;
  const box = put(column, merge(merge(hiddenOf("column", visible as Node), builderId(node.id, "u_column")), phoneBox(node)));
  spaceBlocks(box.contents, { children: childrenOf(node, path), pad: ZERO, gap: gapOf(own), hidden: own.hidden }, { at, childrenOf }, box);
  const fields = { padding: cssSides(outer), ...within(hiding(node), band) };
  const beside = (share: number) => (share ? [{ share, element: spacer(writer) }] : []);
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

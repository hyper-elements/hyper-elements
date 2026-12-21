/**
 * Page layout: flexbox. Where a child sits in a stack or a Row, a box's
 * styles, and a stack's own.
 */
import type { ResolvedNode } from "../../resolve";
import type { Style } from "../jsx";
import { length, type Declarations } from "../shared/css";
import { laysOutAsRow, pageLayout as pageLayoutOf } from "../../css-serialize";

export const FLEX_ALIGN: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch", baseline: "baseline" };
const TEXT_ALIGN: Record<string, string> = { left: "flex-start", justify: "flex-start", center: "center", right: "flex-end" };
/** The same in a stack whose text runs right to left, where a stack starts on its right. */
const TEXT_ALIGN_RTL: Record<string, string> = { left: "flex-end", justify: "flex-start", center: "center", right: "flex-start" };
export const JUSTIFY: Record<string, string> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  "space-between": "space-between",
  // A Page's justifyContent takes these too.
  "space-around": "space-around",
  "space-evenly": "space-evenly",
  stretch: "stretch",
};

/** Whether a node is a Row that lays its children out as one (its widths and shares), not as its page styles say. */
export const inRow = (node: ResolvedNode) => node.type === "Row" && laysOutAsRow(node.style);

/** Whether a node's page styles lay its children out as a flex row or a grid (on a Page), not as its component does. */
export const pageLayout = (node: ResolvedNode) => pageLayoutOf(node.style);

/**
 * Where a child sits across a stack (root, Section, Column): one that fills
 * the width (a Text, a Row) fills it; one with its own size (a Button, an
 * Image, a box with a width) sits where the stack's `align` says, else where
 * its text alignment says, as in email. `rtl`: the stack's text runs right to left.
 */
export function alignSelf(child: ResolvedNode, stack: ResolvedNode, rtl = false): Declarations {
  if (child.type === "Divider") return [];
  const sized = child.style.width !== undefined || child.style.maxWidth !== undefined;
  if (child.definition.sizing !== "shrink" && !sized) return [];
  const align = (child.style.alignSelf ?? stack.style.alignItems) as string | undefined;
  if (align === "stretch") return [];
  // A box that fills the width up to a maximum still fills it: placed, not shrunk to its content.
  const fill: Declarations = child.definition.sizing === "stretch" && child.style.width === undefined ? [["width", "100%"]] : [];
  const place = align ? FLEX_ALIGN[align] : (rtl ? TEXT_ALIGN_RTL : TEXT_ALIGN)[stack.text.textAlign];
  // With its padding on top of its width, it may be wider than its place: it runs past the end, as a line of text does.
  const safe: Declarations = child.style.boxSizing === "content-box" && place !== "flex-start" ? [["align-self", `safe ${place}`]] : [];
  return [["align-self", place], ...safe, ...fill];
}

/**
 * A Layer's child: in its one cell, over the ones before it. One that fills the width (a Column, a Text) fills it, as
 * in a stack and in email; the Layer's justifyItems places those with their own size.
 */
export function layerPlacement(child: ResolvedNode): Declarations {
  const sized = child.style.width !== undefined || child.style.maxWidth !== undefined;
  const fills = child.definition.sizing === "stretch" && !sized;
  return [["grid-area", "1 / 1"], ["min-width", "0"], ...(fills ? ([["justify-self", "stretch"]] as Declarations) : [])];
}

/** A Row's child: its width as a flex basis, or its share of what's left. */
export function rowPlacement(child: ResolvedNode, row: ResolvedNode): Declarations {
  const out: Declarations = [];
  const width = length(child.style.width);
  if (width !== undefined) out.push(["flex", `0 1 ${width}`]);
  else if (child.style.flex === "none" || child.style.flex === 0) out.push(["flex", "0 0 auto"]);
  else out.push(["flex", `${typeof child.style.flex === "number" ? child.style.flex : 1} 1 0%`]);
  if (child.style.minWidth === undefined) out.push(["min-width", "0"]);
  // Content with its own size keeps it, not the Row's height.
  if (child.definition.sizing === "shrink" && child.type !== "Link") out.push(["align-self", FLEX_ALIGN[(row.style.alignItems as string) ?? "start"]]);
  return out;
}

/** A Page's styles that frame a box (a side's padding, a border's part), written after its own: border-box with them too. */
const PAGE_FRAME = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTop", "borderRight", "borderBottom", "borderLeft", "borderWidth", "borderStyle"] as const;

/**
 * A box's styles; `withWidth` false where its parent's layout sets its width (in a Row). Border-box where it has a
 * padding or a border (its border's or a Page's side or part) or a width, as the resolver counts its widths: its
 * width, minWidth and maxWidth hold its padding and border.
 */
export function box(node: ResolvedNode, withWidth = true): Style {
  const { style } = node;
  const framed = style.padding !== undefined || style.border !== undefined || PAGE_FRAME.some((key) => style[key] !== undefined);
  return {
    boxSizing: framed || (withWidth && style.width !== undefined) ? "border-box" : undefined,
    width: withWidth ? style.width : undefined,
    minWidth: style.minWidth,
    maxWidth: style.maxWidth,
    height: style.height,
    padding: style.padding,
    backgroundColor: style.backgroundColor,
    border: style.border,
    borderRadius: style.borderRadius,
    // visible is CSS's own; a Page's overflow may also be clip, scroll or auto.
    overflow: style.overflow !== undefined && style.overflow !== "visible" ? style.overflow : undefined,
  };
}

/** A stack's own styles: a flex column with its gap. */
export function stackOf(node: ResolvedNode): Style {
  return {
    display: "flex",
    flexDirection: "column",
    gap: node.style.gap,
    justifyContent: node.style.justifyContent ? JUSTIFY[node.style.justifyContent as string] : undefined,
  };
}

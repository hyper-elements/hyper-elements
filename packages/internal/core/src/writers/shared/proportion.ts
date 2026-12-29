/** An Image's proportions where it's narrowed: by a phone's window, or by a box less wide than it. */
import { assetParts, type Asset, type Border, type Insets } from "../../kinds";
import type { Json } from "../../model";
import { toPx, type ResolvedNode } from "../../resolve";
import { phoneWidthInRow } from "./phone-width";

/** The narrowest phone, in px. */
const PHONE = 320;
/** An Image with a height alone, its file's size not known, may be this many times as wide as it's tall. */
const WIDE = 10;

/** The width a node may take: in px on desktop, where it's known, and on phones, `share` of the window less `taken` px. */
export interface Room {
  desktop: number | null;
  share: number;
  taken: number;
}

export const rootRoom = (root: ResolvedNode): Room => ({ desktop: root.width, share: 1, taken: 0 });

const scaled = (room: Room, desktop: number | null, by: number): Room => ({ desktop, share: room.share * by, taken: room.taken * by });
const borders = (border: Border | undefined) => (border?.left?.width ?? 0) + (border?.right?.width ?? 0);
const sides = (padding: Json | undefined) => ((padding as Insets | undefined)?.left ?? 0) + ((padding as Insets | undefined)?.right ?? 0);
const percent = (value: Json | undefined) => (typeof value === "string" && value.endsWith("%") ? Number.parseFloat(value) / 100 : undefined);

/** A node's room, in `room`, its parent's for what's in it. */
export function roomOf(node: ResolvedNode, parent: ResolvedNode, room: Room): Room {
  if (parent.type === "Row" || parent.type === "TableRow") {
    const desktop = node.width ?? room.desktop;
    // Stacked on phones, it has all of it there; side by side, its share.
    if (parent.type === "Row" && parent.props.stackOnMobile !== false) return { ...room, desktop };
    const part = node.width !== null && room.desktop ? node.width / room.desktop : 1 / parent.children.length;
    return scaled(room, desktop, percent(phoneWidthInRow(node, parent)) ?? Math.min(1, part));
  }
  if (node.type === "Image") return room;
  const own = [toPx(node.style.width, room.desktop), toPx(node.style.maxWidth, room.desktop), room.desktop].filter((width) => width !== null);
  return scaled(room, own.length ? Math.min(...own) : null, Math.min(1, percent(node.mobile?.width ?? node.style.width) ?? 1));
}

/** The room in a node for what's in it: inside its padding, border and indent (`border` false where that's drawn around its room). */
export function roomIn(node: ResolvedNode, room: Room, border = true): Room {
  const line = border ? borders(node.style.border as Border | undefined) : 0;
  const indent = node.type === "List" ? (toPx(node.style.indent, null) ?? 0) : 0;
  const { desktop, share, taken } = room;
  return {
    desktop: desktop === null ? null : Math.max(0, desktop - sides(node.style.padding) - line - indent),
    share,
    taken: taken + sides(node.mobile?.padding ?? node.style.padding) + line + indent,
  };
}

/** What an Image with a height of its own needs to keep its proportions where it's narrowed. */
export interface Proportion {
  /** Its width and height in px as given; no width where it isn't known. */
  width?: number;
  height: number;
  /** Its size in the room it has on desktop, where that's narrower. */
  fitted?: { width: number; height: number };
  /** The widest window that narrows it: a phone's, or one of so many px. Undefined where its file's own proportions are others than it's given. */
  below?: "phone" | number;
}

/** An Image's, where a window or its box may narrow it, its height in px; undefined where it's always shown as given. */
export function proportionOf(node: ResolvedNode, room: Room): Proportion | undefined {
  const { style, mobile } = node;
  const { height } = style;
  if (typeof height !== "number" || !(height > 0)) return undefined;
  const { width: fileWidth, height: fileHeight } = assetParts(node.props.src as Asset);
  // (A share of its box isn't a size of its own: its height is meant whatever that is.)
  if (typeof style.width === "string" || (typeof style.maxWidth === "string" && toPx(style.maxWidth, node.available) === null)) return undefined;
  const max = toPx(style.maxWidth, node.available) ?? Number.POSITIVE_INFINITY;
  const own = (style.width as number | undefined) ?? (fileWidth !== undefined ? (node.width ?? fileWidth) : undefined);
  const width = own === undefined ? undefined : Math.min(own, max);
  if (width !== undefined && !(width > 0)) return undefined;
  const line = borders(style.border as Border | undefined);
  // The narrowest window it has its whole width in.
  const whole = ((width ?? Math.min(height * WIDE, max)) + line + room.taken) / room.share;
  const over = width !== undefined && room.desktop !== null && room.desktop > 0 && width > room.desktop;
  const sized = mobile?.width !== undefined || mobile?.maxWidth !== undefined;
  if (!over && !sized && whole <= PHONE) return undefined;
  if (width === undefined) return { height, below: "phone" };
  const kept = !fileWidth || !fileHeight || Math.abs((fileWidth * height) / (fileHeight * width) - 1) < 0.02;
  return {
    width,
    height,
    fitted: over ? { width: Math.round(room.desktop!), height: Math.max(1, Math.round((height * room.desktop!) / width)) } : undefined,
    below: !kept ? undefined : over || sized ? "phone" : Math.ceil(whole) - 1,
  };
}

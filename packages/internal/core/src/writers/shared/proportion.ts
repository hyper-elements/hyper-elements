/** An Image's proportions, where it's narrower than the width it's given. */
import { assetParts, type Asset, type Border, type Insets } from "../../kinds";
import type { Json } from "../../model";
import { toPx, type ResolvedNode } from "../../resolve";

/** The size an Image is given: a height in px, with its width in px (within a maximum in px) where it has one. */
export function sizeOf(node: ResolvedNode): { width?: number; height: number } | undefined {
  const { width, height, maxWidth } = node.style;
  // (A width in % is a share of its box: its height is meant whatever that is.)
  if (typeof height !== "number" || !(height > 0) || typeof width === "string") return undefined;
  if (width === undefined) return { height };
  const own = typeof maxWidth === "number" ? Math.min(width as number, maxWidth) : (width as number);
  return own > 0 ? { width: own, height } : undefined;
}

/** The narrowest phone, in px. */
const PHONE = 320;
/** An Image with a height alone may be this many times as wide as it's tall. */
const WIDE = 10;

/** The width there is in an email's box: in px on desktop, where that's known, and in a narrower window, all of it but `taken` px; null where that's not as simple (columns, a phone width). */
export interface Room {
  desktop: number | null;
  taken: number | null;
}

export const borders = (style: Record<string, Json>, [a, b]: Array<"left" | "right" | "top" | "bottom"> = ["left", "right"]) => ((style.border as Border | undefined)?.[a!]?.width ?? 0) + ((style.border as Border | undefined)?.[b!]?.width ?? 0);
const sides = (padding: Json | undefined) => ((padding as Insets | undefined)?.left ?? 0) + ((padding as Insets | undefined)?.right ?? 0);
/** What's as wide as its parent in any window. */
const FILLS = new Set(["Email", "Section", "Text", "Heading", "Link", "Column"]);

/** The room in a node for what's in it, `room` its parent's. */
export function roomIn(node: ResolvedNode, parent: ResolvedNode, room: Room): Room {
  const { style, mobile } = node;
  const line = borders(style);
  const inCell = parent.type === "Row" || parent.type === "TableRow";
  // (A cell is as wide as its row lays it out, where that's known, whatever width it's given.)
  const widths = (inCell && node.width !== null ? [node.width] : [room.desktop, toPx(style.width, room.desktop), toPx(style.maxWidth, room.desktop)]).filter((width) => width !== null);
  // (A Section's border is around its band on desktop, not in its content's width: Section.tsx.)
  const inside = sides(style.padding) + (node.type === "Section" ? 0 : line) + (node.type === "List" ? (toPx(style.indent, null) ?? 0) : 0);
  const simple = FILLS.has(node.type) && !inCell && (node === parent || (style.width === undefined && style.maxWidth === undefined)) && mobile?.width === undefined && mobile?.maxWidth === undefined;
  return {
    desktop: widths.length ? Math.max(0, Math.min(...widths) - inside) : null,
    taken: simple && room.taken !== null ? room.taken + Math.max(sides(style.padding), sides(mobile?.padding)) + line : null,
  };
}

/** What an email's Image needs to keep its proportions. */
export interface Fit {
  /** Its size on desktop, where there's less room than its width; with a height alone, wherever its file's size is known. */
  fitted?: { width: number; height: number };
  /** The windows where its height goes by its file's proportions: every phone, or those up to so many px. Undefined where it's never narrowed, or its file's proportions aren't the ones it's given. */
  below?: "phone" | number;
  /** With a height alone, and a file of no known size, it may be wider than its room: its height is its maximum in every window. */
  loose?: boolean;
  /** The most px wide it is where its style says so and its own width isn't known; and the windows with less room than that (as `below`), where it's its cell's width at most, or its share of it. */
  cap?: number;
  gives?: "phone" | number;
}

/** An email Image's fit in `room`, what `parent` has for it. */
export function fitOf(node: ResolvedNode, parent: ResolvedNode, room: Room): Fit {
  const size = sizeOf(node);
  if (!size) return {};
  const { height } = size;
  const { style, mobile } = node;
  const { width: fileWidth, height: fileHeight } = assetParts(node.props.src as Asset);
  // With a height alone, it's as wide as its file's proportions make it.
  const alone = size.width === undefined;
  const width = size.width ?? (fileWidth && fileHeight ? (height * fileWidth) / fileHeight : undefined);
  const inCell = parent.type === "Row" || parent.type === "TableRow";
  const line = borders(style);
  const given = inCell ? node.width : room.desktop;
  // (Its border is outside its width.)
  const rooms = [given !== null && alone ? given - line : given, alone || typeof style.maxWidth === "string" ? toPx(style.maxWidth, room.desktop) : null].filter((px) => px !== null && px > 0) as number[];
  const most = Math.min(...rooms);
  const over = width !== undefined && width > most;
  const onPhones = mobile?.width !== undefined || mobile?.maxWidth !== undefined;
  const sized = onPhones || typeof style.maxWidth === "string";
  if (width === undefined && height * WIDE > (rooms.length ? most : PHONE)) {
    if (style.maxWidth === undefined || !rooms.length) return { loose: true };
    // Stacked on phones, a Row's child has all of its width but what's around the Row: 120px of it, to be safe.
    const taken = room.taken ?? (parent.type === "Row" && parent.props.stackOnMobile !== false ? 120 : null);
    const fits = taken === null ? undefined : Math.ceil(most + line + taken);
    const share = typeof style.maxWidth === "string" && style.maxWidth.endsWith("%");
    return { loose: true, cap: most, gives: onPhones ? undefined : share || fits === undefined ? "phone" : fits > PHONE ? fits - 1 : undefined };
  }
  // The narrowest window it has its whole width in, where that can be told.
  const whole = inCell || sized || over || room.taken === null ? undefined : (width ?? height * WIDE) + line + room.taken;
  const kept = alone || !fileWidth || !fileHeight || Math.abs((fileWidth * height) / (fileHeight * width!) - 1) < 0.02;
  return {
    fitted: over ? { width: Math.round(most), height: Math.max(1, Math.round((height * most) / width!)) } : alone && width !== undefined ? { width: Math.max(1, Math.round(width)), height } : undefined,
    below: !kept || (whole !== undefined && whole <= PHONE) ? undefined : whole === undefined || width === undefined ? "phone" : Math.ceil(whole) - 1,
  };
}

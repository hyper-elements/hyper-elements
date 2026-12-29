/** An Image's proportions, where its box may be narrower than its width: in a phone's window, or in a box less wide than it. */
import type { ResolvedNode } from "../../resolve";

/** The narrowest phone, in px. */
const PHONE = 320;
/** Where the room isn't known, the width an Image may be before a phone narrows it. */
const SMALL = 160;
/** An Image with no width, only a height, may be this many times as wide as it's tall. */
const WIDE = 10;

/** The room in a node's box for what's in it, in px on desktop: its own, within what it's in has (`room`). */
export function roomIn(node: ResolvedNode, room: number | null): number | null {
  const outside = node.available ?? room;
  // A Link is as wide as what's in it: the room is what it's in's.
  if (node.type === "Link" || node.contentWidth === null) return outside;
  return outside === null ? node.contentWidth : Math.min(node.contentWidth, outside);
}

/** The least room a box with `room` on desktop has on phones: its share of the window there, or what its px padding leaves. */
function phoneRoom(room: number | null, rootWidth: number | null): number {
  if (room === null || rootWidth === null || rootWidth < PHONE) return SMALL;
  return Math.max(0, Math.min((room * PHONE) / rootWidth, PHONE - (rootWidth - room))) * 0.9;
}

/** What an Image with a height of its own needs to keep its proportions where it's narrowed. */
export interface Proportion {
  /** Its width and height in px as given (its width within its maximum); no width where it has none. */
  width?: number;
  height: number;
  /** Its size within the room it has on desktop, where that's narrower. */
  fitted?: { width: number; height: number };
}

/**
 * An Image's, with its height in px and its width in px or its own, where a phone, or its box on desktop, may narrow it
 * (or a phone width of its own does); undefined where it's shown as given. `room`: its box's on desktop, in px.
 */
export function proportionOf(node: ResolvedNode, room: number | null, rootWidth: number | null): Proportion | undefined {
  const { width: given, maxWidth, height } = node.style;
  if (typeof height !== "number" || !(height > 0)) return undefined;
  if (given === undefined) return maxWidth === undefined && height * WIDE > phoneRoom(room, rootWidth) ? { height } : undefined;
  if (typeof given !== "number" || !(given > 0)) return undefined;
  const width = typeof maxWidth === "number" ? Math.min(given, maxWidth) : given;
  const narrowed = width > phoneRoom(room, rootWidth) || node.mobile?.width !== undefined || node.mobile?.maxWidth !== undefined;
  if (!narrowed) return undefined;
  return { width, height, ...(room !== null && width > room && room > 0 ? { fitted: { width: Math.round(room), height: Math.max(1, Math.round((height * room) / width)) } } : {}) };
}

/**
 * What the email components get: one props object per node, with
 * what every component needs worked out (its styles, its phone text styles, its
 * text), and `render()` for its children, so components don't import each
 * other.
 */
import { shownAnywhere } from "../../conditions";
import type { Json } from "../../model";
import type { ResolvedNode, ResolvedText } from "../../resolve";
import { Fragment, raw, type Html } from "../jsx";
import type { Declarations } from "../shared/css";
import type { PartOptions } from "../shared/part";

export interface EmailOptions {
  /** How a merge tag is written (default `{{name}}`): into the HTML as it is, the name in it escaped. */
  mergeTag?: (name: string) => string;
  /** What every class name in the stylesheet starts with (default "e"). */
  classPrefix?: string;
  /** The window's width in px at and below which what's hidden on phones is (default: where its phone styles start). */
  hideBelow?: number;
}

/** An email is on a phone below its content width plus this. */
export const EMAIL_PHONE_MARGIN = 20;

/** An email's content width: its root's, or 600. */
export const emailWidth = (root: ResolvedNode) => root.width ?? 600;

/** The window's width in px at and below which an email of a content width is on a phone: `phoneBelow`, or its width and the margin. */
export const emailPhoneWidth = (width: number, options: PartOptions = {}) => options.phoneBelow ?? width + EMAIL_PHONE_MARGIN;

/** On phones, past its content width: an email on a phone where a wider one is (`phoneBelow`) fills the window there. */
export const phoneFill = (width: number, options: PartOptions) => (emailPhoneWidth(width, options) > width + EMAIL_PHONE_MARGIN ? { maxWidth: "none" } : undefined);

export interface Props {
  node: ResolvedNode;
  /** Its styles, its component's defaults included. */
  style: Record<string, Json>;
  /** Its own phone styles (empty where it has none). */
  mobile: Record<string, Json>;
  parent: ResolvedNode;
  /** The text styles it inherits: its parent's, without its own that must be written (`inheritedText()`). */
  inherited: Partial<ResolvedText>;
  /** Its cell is exactly its width (a Row's child), so it fills it rather than placing itself. */
  fill: boolean;
  /** Inside text. */
  inline: boolean;
  /** The room its box has for it on desktop, in px, where that's known. */
  room: number | null;
  /** The email's width, in px. */
  rootWidth: number | null;
  /** Inside raised or lowered text with no line height, where none has been set since: its own is written, though it's its parent's. */
  flat: boolean;
  /** The phone text styles of its text: its own, and its parents' where it doesn't set them itself (a run inside text: its own only, as CSS carries the text's to it). */
  phoneText: Declarations;
  /** The phone text styles of a child's text, for what its parent writes for it (a List, its items' markers). */
  phoneTextOf(child: ResolvedNode): Declarations;
  /** Its text, and the runs in it. */
  text(): Html;
  /** Whether its text runs right to left: its own `dir`, else its parent's (the root's `dir` to start with). */
  rtl: boolean;
  /** Writes a child: a block (with `fill` where its cell is exactly its width), or with `inline`, a run inside text. */
  /** `condition: false`: the caller writes the child's display condition (displayCondition()) where it belongs. */
  render(child: ResolvedNode, how?: { fill?: boolean; inline?: boolean; condition?: false }): Html;
  options: EmailOptions & PartOptions;
}

/** A component's markup in this output, from its props. */
export type Component = (props: Props) => Html;

export const isNode = (child: ResolvedNode | string): child is ResolvedNode => typeof child !== "string";
export const shown = (node: ResolvedNode) => shownAnywhere(node);

/**
 * What the Email writes for a node, between its display condition's tags, written as they are (their text holds no
 * markup: normalize refused it), with nothing between them and it: the sending service shows all of it or none.
 */
export function displayCondition(node: ResolvedNode, html: Html): Html {
  const condition = node.displayCondition;
  return condition ? Fragment({ children: [raw(condition.before), html, raw(condition.after)] }) : html;
}

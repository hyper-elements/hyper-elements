/**
 * What the page components get: one props object per node, with
 * where its parent's layout places it, its classes, and its children
 * written, so components don't import each other.
 */
import type { Insets } from "../../kinds";
import type { Json } from "../../model";
import type { ResolvedNode, ResolvedText } from "../../resolve";
import type { Html } from "../jsx";
import type { Declarations } from "../shared/css";
import type { PartOptions } from "../shared/part";
import type { Room } from "../shared/proportion";

export interface PageOptions {
  /** How a merge tag is written (default `{{name}}`): into the HTML as it is, the name in it escaped. */
  mergeTag?: (name: string) => string;
  /** What every class name in the stylesheet starts with (default "e"), for HTML embedded where other CSS is. */
  classPrefix?: string;
}

export interface Props {
  node: ResolvedNode;
  /** Its styles, its component's defaults included. */
  style: Record<string, Json>;
  parent: ResolvedNode;
  /** The text styles it inherits: its parent's, without its own that must be written (`inheritedText()`). */
  inherited: Partial<ResolvedText>;
  /** Whether it's in a line of text: in a Text's, in a TableCell's with more than Images in it, or in that of a Link in one. */
  inline: boolean;
  /** The template's root: a Page, a Document or a Canvas. */
  root: ResolvedNode;
  /** The width it may take, on desktop and on phones. */
  room: Room;
  /** What its parent's layout adds to its style: a Row's flex, a stack's `align-self`. */
  placement: Declarations;
  /** Its classes: its phone styles, hiding, hover, a Row's stacking on phones. A List adds its indent to phone padding. */
  classes(pad?: (value: Json) => Insets): string | undefined;
  /** Its children: its text and the runs in it, or the nodes it lays out. */
  children(): Html;
  /** Whether its text runs right to left: its own `dir`, else its parent's (the root's `dir` to start with). */
  rtl: boolean;
  /** Writes a child with what this node's layout adds to it. */
  render(child: ResolvedNode, placement: Declarations): Html;
  options: PageOptions & PartOptions;
}

/** A component's markup in this output, from its props. */
export type Component = (props: Props) => Html;

export const isNode = (child: ResolvedNode | string): child is ResolvedNode => typeof child !== "string";

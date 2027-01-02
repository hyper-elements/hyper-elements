import type { Json } from "../../model";
import type { ResolvedNode } from "../../resolve";
import { h, raw, type Style } from "../jsx";
import { escapeAttr, escapeText } from "./css";

/** A MergeTag where it's written as text (plain text, a PDF, an image, a Page's tag): its tag as it is, or `{{name}}`. */
export const mergeTagText = (props: Record<string, Json>): string => (typeof props.tag === "string" ? props.tag : `{{${props.name}}}`);

type Props = { node: ResolvedNode; options: { mergeTag?: (name: string) => string } };

/**
 * A tag of its own is written with `own`. The default `{{name}}` is text. Write a service's syntax as given, with the
 * name escaped for text and attributes alike. Only a tag
 * hidden at a breakpoint or with an id needs a span, to carry the hiding rule or the id.
 */
export function mergeTag({ node, options }: Props, hidden: { class?: string; style?: Style }, own: (tag: string) => string) {
  const given = node.props.tag;
  const name = node.props.name as string;
  const tag = raw(typeof given === "string" ? own(given) : options.mergeTag ? options.mergeTag(escapeAttr(name)) : `{{${escapeText(name)}}}`);
  return hidden.class || node.id ? h("span", { id: node.id, ...hidden }, tag) : tag;
}

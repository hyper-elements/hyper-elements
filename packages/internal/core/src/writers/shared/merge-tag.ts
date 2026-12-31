import type { ResolvedNode } from "../../resolve";
import { h, raw, type Style } from "../jsx";
import { escapeAttr, escapeText } from "./css";

type Props = { node: ResolvedNode; options: { mergeTag?: (name: string) => string } };

/**
 * The default `{{name}}` is text. Write a service's syntax as given, with the name escaped for text
 * and attributes alike. Only a tag hidden at a breakpoint needs a span to carry the hiding rule.
 */
export function mergeTag({ node, options }: Props, hidden: { class?: string; style?: Style }) {
  const name = node.props.name as string;
  const tag = raw(options.mergeTag ? options.mergeTag(escapeAttr(name)) : `{{${escapeText(name)}}}`);
  return hidden.class ? h("span", hidden, tag) : tag;
}

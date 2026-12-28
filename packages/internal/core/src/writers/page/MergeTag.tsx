/**
 * A MergeTag: the sending service's syntax for the value. Its tag is text: a page isn't sent, so nothing fills it in.
 * A name in the default syntax, `{{name}}`, is text; in the options' syntax it's written as that is (`<%= name %>`,
 * `{{ name | default: "a & b" }}`), with the name in it escaped for text and for an attribute's value alike.
 * With an id, it's in a span of its own that has it.
 */
import { Fragment, h, raw } from "../jsx";
import { escapeAttr } from "../shared/css";
import type { Component } from "./context";

export const MergeTag: Component = ({ node, options }) => {
  if (typeof node.props.tag === "string") return <>{node.props.tag}</>;
  const name = node.props.name as string;
  const tag = options.mergeTag ? raw(options.mergeTag(escapeAttr(name))) : <>{`{{${name}}}`}</>;
  return node.id ? <span id={node.id}>{tag}</span> : tag;
};

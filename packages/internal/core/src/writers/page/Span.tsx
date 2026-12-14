/**
 * A Span: styled text inside text. Raised or lowered, a <sup> or <sub> with no line height of its own (so it doesn't
 * push its line apart), unless it sets one.
 */
import { h } from "../jsx";
import { relativeSize } from "../../kinds";
import { textDeclarations, type Declarations } from "../shared/css";
import type { Component } from "./context";

const TAGS: Record<string, string> = { super: "sup", sub: "sub" };

export const Span: Component = ({ node, style, parent, classes, children }) => {
  const Tag = TAGS[style.verticalAlign as string] ?? "span";
  const flat = Tag !== "span" && style.lineHeight === undefined;
  // A size relative to its text's as written, so it follows that text's phone size too.
  const relative = relativeSize(style.fontSize) !== undefined;
  const text = textDeclarations(node.text, parent.text).map(([property, value]): Declarations[number] => [property, property === "font-size" && relative ? String(style.fontSize) : value]);
  // A class of its own (in its attrs) beside its phone and hiding classes, as a Link's.
  const { class: own, ...attributes } = (node.props.attrs ?? {}) as Record<string, string>;
  return (
    <Tag
      id={node.id}
      class={[classes(), own]}
      {...attributes}
      style={[text, { textDecoration: style.textDecoration, backgroundColor: style.backgroundColor, textShadow: style.textShadow, whiteSpace: style.whiteSpace, lineHeight: flat ? "0" : undefined }]}
    >
      {children()}
    </Tag>
  );
};

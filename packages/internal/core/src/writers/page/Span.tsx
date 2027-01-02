/**
 * A Span: styled text inside text. Raised or lowered, a <sup> or <sub> with no line height of its own (so it doesn't
 * push its line apart), unless it sets one: that's as tall as its text's size makes it, in px, as in an email (a <sup>'s
 * or <sub>'s own text is smaller, and a multiple would be of that). A font's own ("normal") stays the font's.
 */
import { h } from "../jsx";
import { relativeSize } from "../../kinds";
import { px, textDeclarations, type Declarations } from "../shared/css";
import type { Component } from "./context";

const TAGS: Record<string, string> = { super: "sup", sub: "sub" };

export const Span: Component = ({ node, style, inherited, classes, children }) => {
  const Tag = TAGS[style.verticalAlign as string] ?? "span";
  // A size relative to its text's as written, so it follows that text's phone size too, and a line height with it.
  const relative = relativeSize(style.fontSize) !== undefined;
  const height = style.lineHeight === undefined ? "0" : style.lineHeight === "normal" || relative ? String(style.lineHeight) : px(node.text.lineHeightPx);
  const raised = Tag !== "span" ? height : undefined;
  const text = textDeclarations(node.text, inherited)
    .filter(([property]) => raised === undefined || property !== "line-height")
    .map(([property, value]): Declarations[number] => [property, property === "font-size" && relative ? String(style.fontSize) : value]);
  // A class of its own (in its attrs) beside its phone and hiding classes, as a Link's.
  const { class: own, ...attributes } = (node.props.attrs ?? {}) as Record<string, string>;
  return (
    <Tag
      id={node.id}
      class={[classes(), own]}
      {...attributes}
      style={[text, { textDecoration: style.textDecoration, backgroundColor: style.backgroundColor, textShadow: style.textShadow, whiteSpace: style.whiteSpace, lineHeight: raised }]}
    >
      {children()}
    </Tag>
  );
};

/**
 * A Span: styled text inside text. Raised or lowered, a <sup> or <sub> with no line height of its own (so it doesn't
 * push its line apart), unless it sets one: that's as tall as its text's size makes it, in px, as in an email (a <sup>'s
 * or <sub>'s own text is smaller, and a multiple would be of that). A font's own ("normal") stays the font's.
 */
import { h } from "../jsx";
import { px, textDeclarations } from "../shared/css";
import type { Component } from "./context";

const TAGS: Record<string, string> = { super: "sup", sub: "sub" };

export const Span: Component = ({ node, style, inherited, classes, children }) => {
  // On a Page, `as` gives it its meaning (strong, em, code…); raised or lowered, it's a sup or a sub.
  const raisedTag = TAGS[style.verticalAlign as string];
  const Tag = (node.props.as as string | undefined) ?? raisedTag ?? "span";
  const height = style.lineHeight === undefined ? "0" : style.lineHeight === "normal" ? "normal" : px(node.text.lineHeightPx);
  const raised = raisedTag !== undefined ? height : undefined;
  const text = textDeclarations(node.text, inherited);
  return (
    <Tag
      id={node.id}
      class={classes()}
      style={[
        raised === undefined ? text : text.filter(([property]) => property !== "line-height"),
        // Written as another element (`as`), a raised or lowered run says so itself: only a sup or a sub is raised by its tag.
        { textDecoration: style.textDecoration, backgroundColor: style.backgroundColor, lineHeight: raised, verticalAlign: raisedTag && Tag !== raisedTag ? style.verticalAlign : undefined },
      ]}
    >
      {children()}
    </Tag>
  );
};

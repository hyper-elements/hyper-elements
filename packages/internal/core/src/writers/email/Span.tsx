/**
 * A Span: styled text inside text, only what differs from the text around it.
 * Raised or lowered, it's a <sup> or <sub> (every client, Word too, raises
 * and lowers those), with no line height of its own, so it doesn't push its
 * line apart, unless it sets one. One it sets is px, exactly so in Word.
 */
import { h } from "../jsx";
import type { Component } from "./context";
import { hiding, runText } from "./styles";

const TAGS: Record<string, string> = { super: "sup", sub: "sub" };

export const Span: Component = ({ node, style, mobile, parent, inherited, flat, phoneText, text }) => {
  const hidden = hiding(node, "inline");
  const Tag = TAGS[style.verticalAlign as string] ?? "span";
  const raised = Tag !== "span";
  const run = runText(node, parent, inherited, flat);
  const own = style.lineHeight !== undefined && run.some(([property]) => property === "line-height");
  // A class of its own (in its attrs) beside its phone and hiding classes, as a Link's.
  const { class: ownClass, ...attributes } = (node.props.attrs ?? {}) as Record<string, string>;
  return (
    <Tag
      id={node.id}
      class={[hidden.class, ownClass]}
      {...attributes}
      // Raised or lowered, it keeps no line height on phones either, unless it sets one (its own, by its size there).
      phone={!raised || style.lineHeight !== undefined || mobile.lineHeight !== undefined ? phoneText : phoneText.filter(([property]) => property !== "line-height")}
      style={[
        run,
        {
          textDecoration: style.textDecoration,
          backgroundColor: style.backgroundColor,
          textShadow: style.textShadow,
          // Pre-wrap: its text's spaces and line breaks are written to show as they are (text()); a client that reads
          // this shows its tabs too.
          whiteSpace: style.whiteSpace,
          lineHeight: raised && style.lineHeight === undefined ? "0" : undefined,
          msoLineHeightRule: own ? "exactly" : undefined,
        },
        hidden.style,
      ]}
    >
      {text()}
    </Tag>
  );
};

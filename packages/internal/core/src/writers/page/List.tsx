/** A List: `<ul>` or `<ol>`, its markers in its indent (its padding on the side its text starts), in its box, as its marker says. */
import { toPx } from "../../resolve";
import type { Insets } from "../../kinds";
import type { Json } from "../../model";
import { h } from "../jsx";
import { px, textDeclarations } from "../shared/css";
import { isNode, type Component } from "./context";
import { markerOf } from "../shared/markers";
import { inRow } from "./layout";

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** A padding side with the markers' indent added: px as today, a Page's rem or calc() side inside a calc(). */
const edge = (side: number | string, indent: number): number | string => (typeof side === "number" ? side + indent : indent ? `calc(${side} + ${px(indent)})` : side);

export const List: Component = ({ node, style, parent, inherited, placement, classes, rtl, render }) => {
  const Tag = node.props.type === "number" ? "ol" : "ul";
  const side = rtl ? "right" : "left";
  const indent = toPx(style.indent, null) ?? 0;
  // Its padding, and its phone padding, with the indent on the side its text starts.
  const indented = (value: Json | undefined): Insets => {
    const p = (value as Record<keyof Insets, number | string> | undefined) ?? NONE;
    return { ...p, [side]: edge(p[side], indent) } as unknown as Insets;
  };
  const start = Number(node.props.start);
  return (
    <Tag
      id={node.id}
      class={classes(indented)}
      dir={node.props.dir as string | undefined}
      start={Tag === "ol" && start !== 1 ? start : undefined}
      style={[
        placement,
        {
          margin: 0,
          padding: indented(style.padding),
          listStyleType: markerOf(node.props),
          boxSizing: "border-box",
          width: inRow(parent) ? undefined : style.width,
          maxWidth: style.maxWidth,
          backgroundColor: style.backgroundColor,
          border: style.border,
        },
        textDeclarations(node.text, inherited),
      ]}
    >
      {node.children.filter(isNode).map((item) => render(item, []))}
    </Tag>
  );
};

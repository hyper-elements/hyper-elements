/** A List: `<ul>` or `<ol>`, its markers in its indent (its padding on the side its text starts), in its box, as its marker says. */
import type { Insets } from "../../kinds";
import type { Json } from "../../model";
import { h } from "../jsx";
import { textDeclarations } from "../shared/css";
import { isNode, type Component } from "./context";
import { markerOf } from "../shared/markers";

export const List: Component = ({ node, style, parent, inherited, placement, classes, rtl, render }) => {
  const Tag = node.props.type === "number" ? "ol" : "ul";
  const side = rtl ? "right" : "left";
  const indented = (value: Json | undefined) => {
    const p = (value as Insets | undefined) ?? { top: 0, right: 0, bottom: 0, left: 0 };
    return { ...p, [side]: p[side] + (style.indent as number) };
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
          width: parent.type === "Row" ? undefined : style.width,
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

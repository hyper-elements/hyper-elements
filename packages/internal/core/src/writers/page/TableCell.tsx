/**
 * A TableCell: `<th>` in a header row, else `<td>`; its padding and border inside its width; its weight and alignment
 * always written (a header cell's own are bold and centered). Drawn from a Document's plan, its text on its PDF's lines.
 */
import { h } from "../jsx";
import { textDeclarations } from "../shared/css";
import type { Component } from "./context";
import { endMargins } from "./layout";
import { flowedLines } from "./Text";

export const TableCell: Component = ({ node, style, parent: row, classes, children, render, rtl }) => {
  const Cell = row.props.header ? "th" : "td";
  const span = Number(node.props.colSpan);
  const content = node.flowed ? flowedLines({ node, render, rtl }) : children();
  return (
    <Cell
      id={node.id}
      class={classes()}
      scope={row.props.header ? "col" : undefined}
      colspan={span > 1 ? span : undefined}
      dir={node.props.dir as string | undefined}
      style={[
        // No padding is none: browsers give a cell 1px of their own.
        { boxSizing: "border-box", padding: style.padding ?? 0, backgroundColor: style.backgroundColor, border: style.border, verticalAlign: style.verticalAlign ?? "top" },
        textDeclarations(node.text, row.text, Cell === "th" ? ["fontWeight", "textAlign"] : []),
        { textDecoration: style.textDecoration },
      ]}
    >
      {node.ends ? <div style={endMargins(node)}>{content}</div> : content}
    </Cell>
  );
};

/**
 * A TableCell: `<th>` in a header row, else `<td>`; its padding and border inside its width; its weight and alignment
 * always written (a header cell's own are bold and centered); its blocks, where it holds them, in a column.
 */
import { h } from "../jsx";
import { textDeclarations } from "../shared/css";
import { holdsBlocks } from "../../resolve";
import type { Component } from "./context";
import { stackOf } from "./layout";

export const TableCell: Component = ({ node, style, parent: row, inherited, classes, children }) => {
  const Cell = row.props.header ? "th" : "td";
  const span = Number(node.props.colSpan);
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
        textDeclarations(node.text, inherited, Cell === "th" ? ["fontWeight", "textAlign"] : []),
        { textDecoration: style.textDecoration },
      ]}
    >
      {/* Its blocks in a column with its gap (a cell can't be a flex box: it would no longer be the table's). */}
      {holdsBlocks(node) ? <div style={stackOf(node)}>{children()}</div> : children()}
    </Cell>
  );
};

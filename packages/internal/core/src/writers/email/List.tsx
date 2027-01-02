/**
 * A List as a table: an item a row, its marker in a cell as wide as the
 * indent, aligned against the item. Word's own lists indent and space
 * differently from version to version; a table lays out the same in every
 * client. `role="list"` and `"listitem"` keep it a list for screen readers.
 * Each marker is text (a symbol, or a number in its style), which every client
 * draws. In a list that runs right to left the marker's cell comes after the
 * item's, in a table that runs left to right: on the right in every client,
 * whether or not it reads a table's direction (classic Outlook too). A List
 * of its own direction in a design of another keeps its table left to right
 * too, its markers on the left; its items take its direction.
 */
import { toPx } from "../../resolve";
import { Fragment, h, NotOutlook } from "../jsx";
import { isNode, shown, type Component } from "./context";
import { Box, gapBelow } from "./layout";
import { gapsAfter } from "../shared/gaps";
import { numberOf, numbersOf } from "./lists";
import { counts, firstNumber, markerOf, markerText } from "../shared/markers";
import { Table } from "./markup";
import { fullText, hiding } from "./styles";

/** The space between a marker and its item. */
const MARKER_GAP = 8;

export const List: Component = ({ node, style, fill, rtl, phoneTextOf, render }) => {
  const items = node.children.filter(isNode).filter(shown);
  const indent = toPx(style.indent, null) ?? 0;
  const gaps = gapsAfter(items);
  const kind = markerOf(node.props);
  const numbers = numbersOf(items, firstNumber(node.props));
  // The table runs left to right wherever a direction is in play, so its cells' order is where they show.
  const own = node.props.dir as string | undefined;
  const marker = (index: number) => (counts(kind) ? numberOf(items[index], numbers[index], (n) => markerText(kind, n)) : markerText(kind, 0));
  return (
    <Box node={node} fill={fill}>
      <Table role="list" width="100%" dir={rtl || own ? "ltr" : undefined}>
        {items.map((item, index) => {
          const hidden = hiding(item, "table-row");
          const below = gapBelow(node, gaps[index]);
          // The marker's size and line on phones are its item's there, or its line would keep the row as tall as on desktop.
          const markerPhone = phoneTextOf(item).filter(([property]) => property !== "text-align");
          const markerCell = (
            <td
              aria-hidden="true"
              width={indent}
              valign="top"
              dir={rtl ? "rtl" : undefined}
              phone={[markerPhone, below.phone]}
              style={[
                fullText(item, { align: false }),
                rtl ? { textAlign: "left", width: indent, boxSizing: "border-box", paddingLeft: MARKER_GAP } : { textAlign: "right", width: indent, boxSizing: "border-box", paddingRight: MARKER_GAP },
                below.style,
              ]}
            >
              {marker(index)}
            </td>
          );
          const itemCell = (
            <td valign="top" dir={rtl ? "rtl" : own} phone={below.phone} style={below.style}>
              {render(item)}
            </td>
          );
          const row = (
            <tr role="listitem" class={hidden.class} style={hidden.style}>
              {rtl ? (
                <>
                  {itemCell}
                  {markerCell}
                </>
              ) : (
                <>
                  {markerCell}
                  {itemCell}
                </>
              )}
            </tr>
          );
          return item.hidden?.desktop ? <NotOutlook>{row}</NotOutlook> : row;
        })}
      </Table>
    </Box>
  );
};

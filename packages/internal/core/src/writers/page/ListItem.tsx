/** A ListItem: `<li>`, the List's gap above it where an item before it shows (on desktop inline, on phones by a class where that differs). */
import { itemParts } from "../../document";
import { Fragment, h } from "../jsx";
import { textDeclarations } from "../shared/css";
import { gapsBefore } from "../shared/gaps";
import { isNode, type Component, type Props } from "./context";
import { lengthOf } from "./flowed";
import { flowedLines } from "./Text";
import { endMargins } from "./layout";

/** An item drawn from a Document's plan: each paragraph of its text on its PDF's lines, and the Lists in it, in their order. */
const flowed = ({ node, render, rtl }: Props) => {
  let from = 0;
  return (
    <>
      {itemParts(node).map((part) => {
        if ("list" in part) return render(part.list, []);
        const to = from + part.text.reduce((sum: number, run) => sum + lengthOf(run, node.flowed!.page), 0);
        const lines = flowedLines({ node, render, rtl }, { runs: part.text, from, to });
        from = to + 1;
        return lines;
      })}
    </>
  );
};

export const ListItem: Component = (props) => {
  const { node, style, parent: list, classes, children } = props;
  const items = list.children.filter(isNode);
  const at = gapsBefore(items)[items.indexOf(node)];
  const gap = at.desktop ? list.style.gap : undefined;
  const phoneGap = at.phone ? (list.mobile?.gap ?? list.style.gap) : undefined;
  return (
    <li
      id={node.id}
      class={classes()}
      dir={node.props.dir as string | undefined}
      phone={phoneGap !== gap ? { marginTop: phoneGap ?? 0 } : undefined}
      style={[{ margin: 0, marginTop: gap, ...endMargins(node, Number(gap ?? 0)) }, textDeclarations(node.text, list.text), { textDecoration: style.textDecoration }]}
    >
      {node.flowed ? flowed(props) : children()}
    </li>
  );
};

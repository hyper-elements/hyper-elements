/**
 * An Html block: its markup written as it is, closed at its end (closed.ts), in one div, so a stack's gap goes around
 * the block and not between what's in it, as in an email.
 */
import { h, raw } from "../jsx";
import { closedMarkup } from "../shared/closed";
import type { Component } from "./context";

export const HtmlBlock: Component = ({ node, placement, classes }) => {
  return (
    <div id={node.id} class={classes()} style={placement}>
      {raw(closedMarkup(String(node.props.html)))}
    </div>
  );
};

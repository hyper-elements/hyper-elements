/** A Column: a flex column with its gap, in its box; the place of a blank block past its page's foot takes no gap (flowed.ts). */
import { h } from "../jsx";
import { textDeclarations } from "../shared/css";
import type { Component } from "./context";
import { box, stackOf } from "./layout";

export const Column: Component = ({ node, parent, placement, classes, children }) => (
  <div id={node.id} class={classes()} style={[placement, stackOf(node), box(node, parent.type !== "Row"), node.ends !== undefined && parent.style.gap ? { marginTop: -Number(parent.style.gap) } : {}, textDeclarations(node.text, parent.text)]}>
    {children()}
  </div>
);

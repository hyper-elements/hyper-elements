/** A LineBreak: `<br>`. */
import { h } from "../jsx";
import type { Component } from "./context";
import { hiding } from "./styles";

export const LineBreak: Component = ({ node }) => h("br", hiding(node, "inline"));

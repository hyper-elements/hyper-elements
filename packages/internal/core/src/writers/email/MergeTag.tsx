import { mergeTag } from "../shared/merge-tag";
import type { Component } from "./context";
import { hiding } from "./styles";

/** Its tag is written as it is: its kind refuses markup in it. */
export const MergeTag: Component = (props) => mergeTag(props, hiding(props.node, "inline"), (tag) => tag);

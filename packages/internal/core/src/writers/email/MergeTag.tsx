import { mergeTag } from "../shared/merge-tag";
import type { Component } from "./context";
import { hiding } from "./styles";

export const MergeTag: Component = (props) => mergeTag(props, hiding(props.node, "inline"));

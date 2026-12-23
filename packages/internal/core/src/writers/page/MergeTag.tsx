import { mergeTag } from "../shared/merge-tag";
import type { Component } from "./context";

export const MergeTag: Component = (props) => mergeTag(props, { class: props.classes() });

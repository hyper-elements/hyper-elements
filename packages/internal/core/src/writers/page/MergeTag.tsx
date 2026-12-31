import { escapeText } from "../shared/css";
import { mergeTag } from "../shared/merge-tag";
import type { Component } from "./context";

/** Its tag is text: a page isn't sent, so nothing fills it in. */
export const MergeTag: Component = (props) => mergeTag(props, { class: props.classes() }, escapeText);

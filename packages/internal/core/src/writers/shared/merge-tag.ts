/** A MergeTag where it's written as text (plain text, a PDF, an image, a Page's tag): its tag as it is, or `{{name}}`. */
import type { Json } from "../../model";

export const mergeTagText = (props: Record<string, Json>): string => (typeof props.tag === "string" ? props.tag : `{{${props.name}}}`);

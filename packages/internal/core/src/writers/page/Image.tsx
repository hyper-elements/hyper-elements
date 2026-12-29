/** An Image: a block, or in its line among text (as in an email), no wider than its parent; its width attribute in px where it's known, and on a Page its height with it where its file's size is. */
import { assetParts, type Asset } from "../../kinds";
import { h } from "../jsx";
import { proportionOf } from "../shared/proportion";
import type { Component } from "./context";

export const Image: Component = ({ node, style, parent, inline, room, root, placement, classes }) => {
  const { src, width: fileWidth, height: fileHeight } = assetParts(node.props.src as Asset);
  // A percentage is a share of its parent, not a size of its own.
  const width = typeof style.width !== "string" && node.width !== null ? node.width : undefined;
  // Under the children of a Layer with a height, it covers the Layer, cut at its sides or its top and bottom.
  const covers = parent.type === "Layer" && parent.style.height !== undefined && parent.children.find((c) => typeof c !== "string") === node;
  // On a Page, its height in proportion, so the page holds its place before the file arrives. A height of its own, or the Layer's, is the style's.
  // Both in px a browser lays out: a width or a height of millions isn't an image's, and past them a number is written with an exponent.
  const height = root.type === "Page" && !covers && style.height === undefined && width !== undefined && width < 1e7 && fileWidth && fileHeight ? Math.round((fileHeight * width) / fileWidth) : 0;
  // With both sizes of its own, its height goes with its width where that's narrowed (but a Row or a Layer that stretches its children would stretch it).
  const proportion = root.type === "Page" && !covers && !((parent.type === "Row" || parent.type === "Layer") && parent.style.alignItems === "stretch") ? proportionOf(node, room) : undefined;
  return (
  <img
    id={node.id}
    class={classes()}
    src={src}
    alt={(node.props.alt as string) ?? ""}
    title={node.props.title as string | undefined}
    width={width}
    height={height >= 1 && height < 1e7 ? height : undefined}
    style={[
      placement,
      {
        display: inline ? "inline-block" : "block",
        maxWidth: style.maxWidth ?? "100%",
        width: parent.type === "Row" ? undefined : style.width,
        height: proportion?.width !== undefined ? "auto" : (style.height ?? "auto"),
        aspectRatio: proportion?.width !== undefined ? `${proportion.width}/${proportion.height}` : undefined,
        // Its width isn't known: narrowed, it's whole in its height.
        objectFit: proportion && proportion.width === undefined ? "contain" : undefined,
        alignSelf: style.alignSelf,
        verticalAlign: style.verticalAlign,
        border: style.border,
        borderRadius: style.borderRadius,
        backgroundColor: style.backgroundColor,
      },
      covers && { width: "100%", height: "100%", maxWidth: "none", objectFit: "cover" },
    ]}
  />
  );
};

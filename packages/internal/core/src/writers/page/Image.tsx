/** An Image: a block, or in its line among text (as in an email), no wider than its parent; its width attribute in px where it's known, and on a Page its height with it where its file's size is. */
import { assetParts, type Asset } from "../../kinds";
import { h, rule } from "../jsx";
import { sizeOf } from "../shared/proportion";
import type { Component } from "./context";
import { pageLayout, inRow } from "./layout";

export const Image: Component = ({ node, style, parent, inline, root, placement, classes }) => {
  const { src, width: fileWidth, height: fileHeight } = assetParts(node.props.src as Asset);
  // A percentage is a share of its parent, not a size of its own.
  const width = typeof style.width !== "string" && node.width !== null ? node.width : undefined;
  // Under the children of a Layer with a height, it covers the Layer, cut at its sides or its top and bottom.
  const covers = parent.type === "Layer" && parent.style.height !== undefined && parent.children.find((c) => typeof c !== "string") === node;
  // In a Box, or a flex row or grid a Page's styles make, with no width of its own: its file's size, no wider than its
  // place, so the browser sizes it at every window as the resolver does at the base one (Decision 7).
  const own = (parent.type === "Box" || pageLayout(parent) !== undefined) && style.width === undefined && fileWidth !== undefined;
  // On a Page, its height in proportion, so the page holds its place before the file arrives. A height of its own, or the Layer's, is the style's.
  // Both in px a browser lays out: a width or a height of millions isn't an image's, and past them a number is written with an exponent.
  const height = root.type === "Page" && !covers && style.height === undefined && width !== undefined && width < 1e7 && fileWidth && fileHeight ? Math.round((fileHeight * width) / fileWidth) : 0;
  // With a width and a height of its own, its height goes with its width where that's narrowed; with a height alone, it's
  // whole in it. Not where its Row or its Layer stretches it.
  const stretched = (parent.type === "Row" || parent.type === "Layer") && parent.style.alignItems === "stretch" && style.alignSelf === undefined;
  const size = root.type === "Page" && !covers && !stretched ? sizeOf(node) : undefined;
  const ratio = size?.width !== undefined ? `${size.width}/${size.height}` : undefined;
  // A Row stacked on phones makes it as wide as that: no wider than it's given, so no taller either.
  const stacks = ratio !== undefined && inRow(parent) && parent.props.stackOnMobile !== false && node.mobile?.width === undefined && node.mobile?.maxWidth === undefined;
  return (
  <img
    id={node.id}
    class={[classes(), stacks ? rule("phone", `&{max-width:min(100%,${typeof style.maxWidth === "string" ? `${style.maxWidth},` : ""}${size!.width}px)!important}`) : undefined]}
    src={src}
    alt={(node.props.alt as string) ?? ""}
    title={node.props.title as string | undefined}
    width={own ? fileWidth : width}
    height={own ? fileHeight : height >= 1 && height < 1e7 ? height : undefined}
    style={[
      placement,
      {
        display: inline ? "inline-block" : "block",
        maxWidth: style.maxWidth ?? "100%",
        width: inRow(parent) ? undefined : style.width,
        height: ratio !== undefined ? "auto" : (style.height ?? "auto"),
        aspectRatio: ratio,
        objectFit: size && ratio === undefined ? "contain" : undefined,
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

/** A Link: inside text, or as a block (around an image); its color always written (the browser has its own). */
import { MOBILE } from "../../conditions";
import type { Json } from "../../model";
import type { ResolvedNode } from "../../resolve";
import { h, rule } from "../jsx";
import { textDeclarations } from "../shared/css";
import { link } from "../shared/link";
import { isNode, type Component, type Props } from "./context";
import { flowedLines } from "./Text";

/**
 * Where a Page's Link around an Image is kept no wider than what it's in: on desktop, and on phones. As wide as its content,
 * it lets an Image whose file fails to load be its full size in a narrower window. Not around an Image with a maxWidth in
 * px, which may be wider than what it's in and is placed by the Link's own width. In a Row the Link's placement says how
 * wide it is, and inside text it takes no width.
 */
function kept({ node, parent, root }: Props): { desktop: boolean; phone: boolean } {
  const images = root.type === "Page" && parent.type !== "Row" && !parent.definition.children.text ? node.children.filter(isNode).filter((child) => child.type === "Image") : [];
  const every = (limit: (image: ResolvedNode) => Json | undefined) => images.length > 0 && images.every((image) => typeof limit(image) !== "number");
  return { desktop: every((image) => image.style.maxWidth), phone: every((image) => image.mobile?.maxWidth ?? image.style.maxWidth) };
}

export const Link: Component = (props) => {
  const { node, style, parent, placement, classes, children, render, rtl } = props;
  const { class: own, ...attributes } = link(node.props);
  const { desktop, phone } = kept(props);
  const onPhones = phone === desktop ? undefined : rule(MOBILE.sheet.media, `${MOBILE.sheet.selector}{max-width:${phone ? "100%" : "none"}!important}`);
  return (
    <a
      id={node.id}
      class={[classes(), onPhones, own]}
      {...attributes}
      style={[placement, textDeclarations(node.text, parent.text, ["color"]), { textDecoration: style.textDecoration, backgroundColor: style.backgroundColor, width: node.flowed && parent.type !== "Row" ? style.width : undefined, maxWidth: desktop ? "100%" : undefined }]}
    >
      {node.flowed ? flowedLines({ node, render, rtl }) : children()}
    </a>
  );
};

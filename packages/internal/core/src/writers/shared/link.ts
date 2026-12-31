import { linkParts, type LinkValue } from "../../kinds";
import type { Json } from "../../model";

/**
 * A link's attributes, from its props: `href`, `target` with `rel` where it opens a new window, `title` and `aria-label`, and any
 * others it has (`attrs`). A class of its own goes beside the writer's (`classes`: hiding, phone styles, hover), never instead of them.
 */
export function link(props: Record<string, Json>, ...classes: Array<string | undefined>): { class: Array<string | undefined>; href: string; target?: string; rel?: string; title?: string; "aria-label"?: string } {
  const { href, target } = linkParts(props.href as LinkValue);
  const { class: own, ...attrs } = (props.attrs ?? {}) as Record<string, string>;
  return {
    class: [...classes, own],
    href,
    target,
    rel: target === "_blank" ? "noopener noreferrer" : undefined,
    title: props.title as string | undefined,
    "aria-label": props["aria-label"] as string | undefined,
    ...attrs,
  };
}

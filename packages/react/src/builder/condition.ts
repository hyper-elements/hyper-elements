/**
 * A row's or a tool's display condition (`values.displayCondition`): what the builder's exporters write around it for
 * the email service to apply, `before` and `after` as they are, and the editor's `label`, `description` and `type`.
 * fromDesign() reads it onto what the row or the tool becomes, and toDesign() writes it back (columns.ts, tools.ts).
 */
import { markupIn, type DisplayCondition, type Node } from "@hyper-elements/core";
import type { Say } from "./report";

/** The longest of each part Elements takes (normalize.ts). */
const LONGEST = { before: 2000, after: 2000, label: 500, description: 2000, type: 100 } as const;

/** Why Elements doesn't write a condition's tag as it is, where it doesn't. */
const problemOf = (key: "before" | "after", tag: unknown) => (typeof tag !== "string" ? "isn't text" : tag.length > LONGEST[key] ? `is longer than ${LONGEST[key]} characters` : markupIn(tag));

/** Whether a condition is one `readCondition()` reads as it is: toDesign() writes no other (each is, until two are made one). */
export const readsBack = ({ before, after }: DisplayCondition): boolean => !problemOf("before", before) && !problemOf("after", after);

/**
 * A display condition as Elements', or none: none set (null, as the builder's default), or one Elements can't write
 * as it is, said. A tag missing is an empty one, as the exporters write it.
 */
export function readCondition(value: unknown, say: Say): DisplayCondition | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    say(`its display condition ${JSON.stringify(value)} isn't one: left out, so it's shown to everyone`, undefined, "displayCondition");
    return undefined;
  }
  const given = value as Record<string, unknown>;
  if (!Object.keys(given).length) return undefined;
  const out: DisplayCondition = { before: "", after: "" };
  for (const key of ["before", "after"] as const) {
    const tag = given[key] ?? "";
    const problem = problemOf(key, tag);
    if (problem) {
      say(`its display condition's ${key} ${problem}, which Elements doesn't write as it is: left out, so it's shown to everyone`, "builder/markup", `displayCondition.${key}`);
      return undefined;
    }
    out[key] = tag as string;
  }
  for (const key of ["label", "description", "type"] as const) {
    const text = given[key];
    if (text === undefined || text === null) continue;
    if (typeof text === "string" && text.length <= LONGEST[key]) out[key] = text;
    else say(`its display condition's ${key} isn't text of ${LONGEST[key]} characters at most: left out`, undefined, `displayCondition.${key}`);
  }
  for (const key of Object.keys(given)) {
    if (!Object.hasOwn(LONGEST, key) && given[key] !== undefined && given[key] !== null) say(`its display condition's ${key} isn't read: left out`, undefined, `displayCondition.${key}`);
  }
  return out;
}

/**
 * What a row or a tool was read as, under its condition: on it, where it's one node without a condition of its own
 * (`on` says which types hold one), else on a `wrapper` around them. A page break is the Document's, which holds none.
 */
export function conditioned(nodes: Node[], condition: DisplayCondition | undefined, wrapper: "Section" | "Column", on: (node: Node) => boolean, say: Say): Node[] {
  if (!condition || !nodes.length) return nodes;
  if (nodes.some((node) => node.type === "PageBreak")) {
    say("its display condition, on a page break, isn't read: a Document doesn't write one", undefined, "displayCondition");
    return nodes;
  }
  if (nodes.length === 1 && !nodes[0].displayCondition && on(nodes[0])) return [{ ...nodes[0], displayCondition: condition }];
  return [{ type: wrapper, displayCondition: condition, children: nodes }];
}

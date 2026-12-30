/**
 * What makes a browser draw a planned page's text as wide as its PDF does, where each would draw it its own way: the
 * font family (one without a file is drawn in a standard PDF font) and the letter case of capitalized text.
 */
import { fontStack } from "../../kinds";
import { standardFamily } from "../../pdf/styles";
import type { Plan } from "../../plan";
import type { ResolvedNode } from "../../resolve";

/** The families as wide as each standard PDF font, letter by letter: the ones systems have, the PDF's own first. */
const AS_WIDE: Record<string, { families: string[]; generic: string }> = {
  Helvetica: { families: ["Helvetica", "Arial", "Liberation Sans", "Arimo", "Nimbus Sans"], generic: "sans-serif" },
  "Times-Roman": { families: ["Times", "Times New Roman", "Liberation Serif", "Tinos", "Nimbus Roman"], generic: "serif" },
  Courier: { families: ["Courier", "Courier New", "Liberation Mono", "Cousine", "Nimbus Mono PS"], generic: "monospace" },
};

const named = (family: string) => (/^[a-z][a-z0-9-]*$/i.test(family) ? family : `'${family.replace(/['\\]/g, "\\$&")}'`);

/**
 * A font stack as its text was measured: the family whose file its PDF was given first, else those as wide as the
 * standard font it was measured in. As written where that's what it names first already.
 */
export function measuredStack(stack: string, files: ReadonlySet<string>): string {
  const families = fontStack(stack);
  const file = families.findIndex((family) => files.has(family.toLowerCase()));
  if (file === 0) return stack;
  if (file > 0) return [families[file], ...families.slice(0, file), ...families.slice(file + 1)].map(named).join(", ");
  const wide = AS_WIDE[standardFamily(families)];
  const first = families[0]?.toLowerCase();
  if (wide.families.some((family) => family.toLowerCase() === first)) return stack;
  return [...wide.families.map(named), wide.generic].join(", ");
}

/** A Document with each text in the family its plan was measured in; as it is, for a plan that doesn't say. */
export function inMeasuredFonts(root: ResolvedNode, plan: Plan): ResolvedNode {
  if (!plan.fonts) return root;
  const files = new Set(plan.fonts);
  const stacks = new Map<string, string>();
  const of = (stack: string) => {
    let measured = stacks.get(stack);
    if (measured === undefined) stacks.set(stack, (measured = measuredStack(stack, files)));
    return measured;
  };
  const visit = (node: ResolvedNode): ResolvedNode => ({
    ...node,
    text: { ...node.text, fontFamily: of(String(node.text.fontFamily)) },
    children: node.children.map((child) => (typeof child === "string" ? child : visit(child))),
  });
  return visit(root);
}

/**
 * Runs with their capitalized text written as the PDF capitalizes it: the letter after a space, where a browser also
 * takes the one after "¿", "(" or a quote, and starts a word again on each line. Each letter one character still, so
 * the lines are cut where they were measured.
 */
export function capitalized(runs: ResolvedNode["children"], parent: ResolvedNode): ResolvedNode["children"] {
  return runs.map((run) => {
    // (The Lists in a ListItem have their items' lines of their own.)
    if (typeof run !== "string") return run.type === "List" ? run : asWritten({ ...run, children: capitalized(run.children, run) });
    if (parent.text.textTransform !== "capitalize") return run;
    return run.replace(/(^|\s)(\S)/g, (_, space: string, letter: string) => {
      const upper = letter.toUpperCase();
      return space + (upper.length === letter.length ? upper : letter);
    });
  });
}

/** A node whose capitalized text is written so already: nothing for a browser to capitalize. */
export const asWritten = (node: ResolvedNode): ResolvedNode => (node.text.textTransform === "capitalize" ? { ...node, text: { ...node.text, textTransform: "none" } } : node);

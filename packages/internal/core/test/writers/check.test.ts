/**
 * A template with errors, checked in every stage: what's left out, and what goes on.
 */
import { describe, expect, it } from "vitest";
import { COMPONENTS, defineCustomComponent, PLUGIN_API, type Diagnostic, type ElementsPlugin } from "../../src";
import { checkTemplate } from "../../src/writers";

type Data = { type: string; id?: string; props?: object; style?: object; children?: unknown[] };
const column = (more: object = {}): Data => ({ type: "Column", children: [{ type: "Text", children: ["over"] }], ...more });
const nope = (node: Data): Data => ({ ...node, props: { ...node.props, nope: 1 } });
const layer = (...children: unknown[]) => ({ type: "Layer", children });

const throws = defineCustomComponent({ type: "acme.Throws", label: "Throws", props: {}, expand: () => { throw new Error("boom"); } });
const check = (input: unknown) => checkTemplate(input, { components: [throws] });
const errors = (list: Diagnostic[]) => list.filter((d) => d.severity === "error").map((d) => [d.code, d.path, d.cause ?? null]);

describe("text where an element goes", () => {
  it("is left out as reading leaves it, its error kept, and the rest is checked", () => {
    const { diagnostics, omitted, prepared } = check({ root: { type: "Page", children: [{ type: "Section", children: ["oops", { type: "Text", children: ["OK"] }, { type: "acme.Throws" }] }] } });
    expect(errors(diagnostics)).toEqual([
      ["children/text-not-allowed", "root.children[0].children[0]", null],
      ["custom/render", "root.children[0].children[2]", null],
    ]);
    // It's no element: what's listed is what has a type.
    expect(omitted.map((o) => o.path)).toEqual(["root.children[0].children[2]"]);
    expect(prepared.resolved!.root.children[0]).toMatchObject({ type: "Section", children: [{ type: "Text", children: ["OK"] }] });
  });

  it("doesn't keep the plugins from what's left, as an element left out doesn't", () => {
    const ran: string[] = [];
    const plugin: ElementsPlugin = { name: "spy", api: PLUGIN_API, check: ({ root }) => (ran.push(root.type), []) };
    for (const child of ["oops", nope({ type: "Text", children: ["x"] })]) checkTemplate({ root: { type: "Page", children: [{ type: "Section", children: [child, { type: "Text", children: ["OK"] }] }] } }, { plugins: [plugin] });
    expect(ran).toEqual(["Page", "Page"]);
  });
});

describe("a template with errors in any element", () => {
  it("is checked to the end, whatever value is missing or wrong", () => {
    const types = Object.keys(COMPONENTS).filter((type) => !COMPONENTS[type as keyof typeof COMPONENTS]!.categories.includes("root"));
    for (const root of ["Email", "Page", "Document", "Canvas"]) {
      for (const type of types) {
        for (const props of [{}, { src: 4, href: {}, html: 4 }]) {
          const child = { type, props, children: [] };
          for (const holder of [child, { type: "Row", children: [{ type: "Column", children: [child] }] }, layer(child, column())]) {
            const children = [holder, "oops", { type: "Text", props: { nope: 1 }, children: ["x"] }];
            expect(() => check({ root: { type: root, children: root === "Document" ? [{ type: "DocumentPage", children }] : children } }), `${type} in ${root}`).not.toThrow();
          }
        }
      }
    }
  });
});

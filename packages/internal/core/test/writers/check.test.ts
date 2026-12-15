/**
 * A template with errors, checked in every stage: what's left out, what goes on, and which problems follow from what
 * was left out (`cause`), whatever stage finds them.
 */
import { describe, expect, it } from "vitest";
import { COMPONENTS, defineCustomComponent, PLUGIN_API, type Diagnostic, type ElementsPlugin } from "../../src";
import { checkTemplate } from "../../src/writers";

type Data = { type: string; id?: string; props?: object; style?: object; children?: unknown[] };
const IMAGE: Data = { type: "Image", props: { src: { src: "https://example.com/a.png", width: 600, height: 300 }, alt: "" }, style: { width: "100%" } };
const column = (more: object = {}): Data => ({ type: "Column", children: [{ type: "Text", children: ["over"] }], ...more });
const nope = (node: Data): Data => ({ ...node, props: { ...node.props, nope: 1 } });
const email = (...children: unknown[]) => ({ root: { type: "Email", children } });
const layer = (...children: unknown[]) => ({ type: "Layer", children });

const throws = defineCustomComponent({ type: "acme.Throws", label: "Throws", props: {}, expand: () => { throw new Error("boom"); } });
const picture = defineCustomComponent({ type: "acme.Picture", label: "Picture", props: {}, expand: () => IMAGE });
const check = (input: unknown) => checkTemplate(input, { components: [throws, picture] });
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

describe("what follows from an element left out, found at a later stage", () => {
  const at = "root.children[0]";
  const cause = (code: string, path: string) => ({ code, path });

  it("has its error as cause: an email's Layer whose Image has an unknown prop", () => {
    const { diagnostics, omitted } = check(email(layer(nope(IMAGE), column())));
    expect(errors(diagnostics)).toEqual([
      ["prop/unknown", `${at}.children[0].props.nope`, null],
      ["email/layer", at, cause("prop/unknown", `${at}.children[0].props.nope`)],
    ]);
    expect(omitted.map((o) => [o.path, o.cause.code])).toEqual([
      [`${at}.children[0]`, "prop/unknown"],
      [at, "email/layer"],
    ]);
  });

  it("has none where it's wrong with what was left out in place", () => {
    const own: Array<[string, unknown[]]> = [
      ["no Image under", [nope(column()), column()]],
      ["three in it", [nope(IMAGE), column(), column()]],
      ["a custom element over what isn't an Image", [column(), { type: "acme.Throws" }]],
      ["an unknown type over what isn't an Image", [column(), { type: "Nope" }]],
    ];
    for (const [why, children] of own) {
      const found = errors(check(email(layer(...children))).diagnostics).filter(([code]) => code === "email/layer");
      expect(found, why).toEqual([["email/layer", at, null]]);
    }
    // Another Layer's, wrong on its own.
    const { diagnostics } = check(email(layer(nope(IMAGE), column()), layer(column())));
    expect(errors(diagnostics).filter(([code]) => code === "email/layer")).toEqual([
      ["email/layer", at, cause("prop/unknown", `${at}.children[0].props.nope`)],
      ["email/layer", "root.children[1]", null],
    ]);
  });

  it("has it where what was left out can't be read or run, so nothing says the Layer is wrong", () => {
    const lost: Array<[unknown, string, string]> = [
      [{ type: "Nope" }, "node/unknown-type", `${at}.children[0].type`],
      [{ children: [] }, "node/type", `${at}.children[0].type`],
      [{ type: "Section" }, "children/not-allowed", `${at}.children[0]`],
      [{ type: "acme.Throws" }, "custom/render", `${at}.children[0]`],
      [{ type: "acme.Picture", props: { nope: 1 } }, "prop/unknown", `${at}.children[0].props.nope`],
    ];
    for (const [child, code, path] of lost) {
      expect(errors(check(email(layer(child, column()))).diagnostics), code).toEqual([
        [code, path, null],
        ["email/layer", at, cause(code, path)],
      ]);
    }
  });

  it("has it past more than one stage: an element left out in reading, and one as it's expanded", () => {
    const { diagnostics } = check(email(nope({ type: "Text", children: ["x"] }), layer({ type: "acme.Throws" }, column())));
    expect(errors(diagnostics)).toEqual([
      ["prop/unknown", "root.children[0].props.nope", null],
      ["custom/render", "root.children[1].children[0]", null],
      ["email/layer", "root.children[1]", cause("custom/render", "root.children[1].children[0]")],
    ]);
  });

  it("has it where the Image's file is what's wrong", () => {
    for (const [props, code] of [[{ alt: "" }, "prop/required"], [{ src: 4, alt: "" }, "prop/invalid"]] as const) {
      const { diagnostics } = check(email(layer({ ...IMAGE, props }, column())));
      expect(errors(diagnostics), code).toEqual([
        [code, `${at}.children[0].props.src`, null],
        ["email/layer", at, cause(code, `${at}.children[0].props.src`)],
      ]);
    }
  });

  it("has the nearest one's, by the elements their paths share", () => {
    const twelve = Array.from({ length: 12 }, (_, i): unknown => (i === 1 ? layer(nope(IMAGE), column()) : i === 11 ? nope({ type: "Text", children: ["x"] }) : { type: "Text", children: ["x"] }));
    const found = check(email(...twelve)).diagnostics.find((d) => d.code === "email/layer");
    expect(found).toMatchObject({ path: "root.children[1]", cause: cause("prop/unknown", "root.children[1].children[0].props.nope") });
  });
});

describe("a template with errors in any element", () => {
  // The run that finds what follows has each element without its wrong values: a stage may need one.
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

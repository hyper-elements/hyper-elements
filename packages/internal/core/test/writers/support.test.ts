/**
 * Support is data (each style's and prop's `support`, by output, in its
 * definition), and it's kept true, for every output with a writer: every
 * style and prop of every component that renders to it declares how it's
 * shown there, and none is dropped without a word. Setting one either changes
 * the output or gives a diagnostic for it; where its declaration says the
 * output shows it otherwise, that diagnostic is there. An output added later
 * (print, PDF, image) joins by its entry in OUTPUTS: until each of its
 * components' styles and props declares it, this fails.
 */
import { checkDocument, COMPONENTS, CONDITIONS, componentRoots, describeComponents, ROOT_NAMES, STYLE_GROUPS, type ComponentDefinition, type Json, type ResolvedNode, type Support, type SupportByTarget, type Target } from "../../src";
import { prepareTemplate, renderTemplate } from "../../src/writers";

/** Each output with a writer, and the root that renders to it. */
const OUTPUTS: Array<{ target: Target; root: string }> = [
  { target: "email", root: "Email" },
  { target: "web", root: "Page" },
  // Print HTML: a page writer's output, with a Document's own components.
  { target: "web", root: "Document" },
  // A Canvas's HTML (its image is @hyper-elements/react/image's).
  { target: "web", root: "Canvas" },
];

/** What only a Document takes, from the definitions' roots. */
const DOCUMENT_ONLY = new Set(
  Object.values(COMPONENTS)
    .filter((d) => !d.categories.includes("root") && componentRoots(d).join() === "Document")
    .map((d) => d.type)
);
/** The components an output's samples take: a Document's own under a Document; the others under the other roots. */
const sampled = (root: string, type: string) => (root === "Document" ? DOCUMENT_ONLY.has(type) || type === root : root === "Canvas" ? type === root : !DOCUMENT_ONLY.has(type));
const SHAPES = new Set(["Rect", "Circle", "Ellipse", "Line", "Polygon", "Path"]);

const ROOTS = new Set(Object.values(COMPONENTS).filter((d) => d.categories.includes("root")).map((d) => d.type));

/** Values to try: each of an enum's, else one a reader would notice. */
function samples(key: string, kindName: string, schema: { enum?: Json[] }, fallback: Json | undefined): Json[] {
  if (schema.enum) return schema.enum;
  const byKey: Record<string, Json[]> = {
    width: [250, "40%"],
    minWidth: [700],
    maxWidth: [200],
    height: [77],
    gap: [23],
    letterSpacing: [3],
    fontSize: [23],
    indent: [40],
    lineHeight: [2.5],
    fontWeight: [300],
    fontFamily: ["Georgia, serif"],
    flex: [3],
    start: [3],
    colSpan: [2],
    strokeWidth: [3],
    opacity: [0.5],
    x: [7],
    y: [7],
    cx: [17],
    cy: [17],
    r: [9],
    rx: [4],
    ry: [5],
    x1: [3],
    y1: [3],
    x2: [33],
    y2: [21],
    points: ["1,1 29,1 15,19"],
    d: ["M1 1 L29 1 L15 19 Z"],
    viewBox: ["0 0 50 30"],
    breakpoints: [{ mobile: 600 }],
    // Page styles (Decision 5).
    order: [2],
    zIndex: [3],
    flexGrow: [2],
    flexShrink: [0],
    lineClamp: [2],
    top: [7, "1.5rem"],
    right: [7],
    bottom: [7],
    left: [7],
    minHeight: [77, "10vh"],
    maxHeight: [77],
    flexBasis: [120, "10rem"],
    rowGap: [23],
    columnGap: [23],
    paddingTop: [7],
    paddingRight: [7],
    paddingBottom: [7],
    paddingLeft: [7],
  };
  if (byKey[key]) return byKey[key];
  const byKind: Record<string, Json[]> = {
    color: ["#123456"],
    insets: [[7, 9]],
    border: ["3px solid #123456"],
    radius: [9],
    line: ["3px dashed #123456"],
    text: ["Sample words"],
    link: ["https://sample.test/x"],
    asset: [{ src: "https://sample.test/s.png", width: 123 }],
    boolean: [!fallback],
    fontFaces: [[{ family: "Sample", src: "https://sample.test/s.woff2" }]],
    // Page styles' kinds (Decision 5).
    lengths: ["2px 4px"],
    tracks: ["1fr 2fr"],
    areas: [["a b"]],
    gridPlace: ["span 2"],
    ratio: ["16 / 9"],
    position: ["right 20px top 10px"],
    images: ["linear-gradient(#123456, #654321)"],
    backgroundSize: ["cover"],
    backgroundRepeat: ["no-repeat"],
    shadows: ["0 1px 2px #123456"],
    transform: ["rotate(3deg)"],
    filter: ["blur(2px)"],
    transition: ["opacity 150ms ease"],
    outline: ["2px solid #123456"],
    origin: ["top left"],
  };
  return byKind[kindName] ?? [];
}

const text = (words = "words") => ({ type: "Text", children: [words] });

/** A small template with the component in it, `node` its node: in a Row beside a Column for `flex`, else where it goes. */
function host(root: string, type: string, node: Record<string, unknown>, key: string): Record<string, unknown> {
  const width = root === "Document" ? {} : root === "Canvas" ? { width: 600, height: 300 } : { width: 600 };
  const doc = (children: unknown[], extra: Record<string, unknown> = {}) => ({ root: { type: root, props: width, ...extra, children } });
  if (type === root) {
    const children = [text("a"), { type: "Button", props: { href: "#" }, children: ["Go"] }, { type: "Row", children: [{ type: "Column", children: [text("b")] }, { type: "Column", children: [text("c")] }] }];
    const blocks = Object.fromEntries(CONDITIONS.filter((c) => node[c.name]).map((c) => [c.name, node[c.name]]));
    return doc(children, { style: node.style, ...blocks, props: { ...width, ...(node.props as object) } });
  }
  if (key === "flex") return doc([{ type: "Row", children: [node, { type: "Column", children: [text("beside")] }] }]);
  if (SHAPES.has(type)) return doc([{ type: "Svg", props: { width: 100, height: 60 }, children: [node] }]);
  switch (type) {
    case "Span":
    case "MergeTag":
    case "LineBreak":
    case "PageNumber":
      return doc([{ type: "Text", children: ["before ", node, " after"] }, ...(type === "PageNumber" ? [{ type: "PageBreak" }, text("second page")] : [])]);
    case "ListItem":
      return doc([{ type: "List", children: [node, { type: "ListItem", children: ["second"] }] }]);
    case "TableRow":
      return doc([{ type: "Table", children: [node, { type: "TableRow", children: [{ type: "TableCell", children: ["c"] }, { type: "TableCell", children: ["d"] }] }] }]);
    case "TableCell":
      return doc([{ type: "Table", children: [{ type: "TableRow", children: [node, { type: "TableCell", children: ["b"] }] }, { type: "TableRow", children: [{ type: "TableCell", children: ["c"] }, { type: "TableCell", children: ["d"] }] }] }]);
    default:
      return doc([node]);
  }
}

/** The component's node with `style` and `props`, holding what lets each show. */
function nodeOf(type: string, style: Record<string, Json>, props: Record<string, Json>, blocks: Record<string, Record<string, Json>> = {}): Record<string, unknown> {
  const node = (base: Record<string, unknown>) => ({ type, id: "subject", ...(Object.keys(style).length ? { style } : {}), ...blocks, ...base, props: { ...(base.props as object), ...props } });
  const cells = (a: string, b: string) => [{ type: "TableCell", children: [a] }, { type: "TableCell", children: [b] }];
  switch (type) {
    case "Section":
    case "Column":
    case "Box":
    case "DocumentPage":
    case "PageHeader":
    case "PageFooter":
      return node({ children: [text("a"), { type: "Button", props: { href: "#" }, children: ["Go"] }] });
    case "PageNumber":
      return node({});
    case "Svg":
      return node({ props: { width: 100, height: 60 }, children: [{ type: "Rect", props: { width: 40, height: 20 } }] });
    case "Rect":
      return node({ props: { width: 40, height: 20 } });
    case "Circle":
      return node({ props: { cx: 20, cy: 20, r: 10 } });
    case "Ellipse":
      return node({ props: { cx: 20, cy: 20, rx: 10, ry: 6 } });
    case "Line":
      return node({ props: { x2: 40, y2: 20 } });
    case "Polygon":
      return node({ props: { points: "0,0 20,0 10,15" } });
    case "Path":
      return node({ props: { d: "M0 0 L20 0 L10 15 Z" } });
    case "Row":
      return node({ children: [{ type: "Column", children: [text("a")] }, { type: "Column", children: [text("b")] }] });
    case "Layer":
      // An Image with words over it: the one shape an email draws.
      return node({ children: [{ type: "Image", props: { src: { src: "https://example.com/a.png", width: 600, height: 300 }, alt: "A" }, style: { width: "100%" } }, { type: "Column", children: [text("over")] }] });
    case "Grid":
      // Two rows (two to a row by default), the first of children of different heights, so alignItems shows.
      return node({ children: [text("a"), { type: "Column", children: [text("b"), text("c")] }, text("d")] });
    case "Link":
      return node({ props: { href: "https://example.com" }, children: ["a link"] });
    case "Button":
      return node({ props: { href: "https://example.com" }, children: ["Go"] });
    case "Image":
      return node({ props: { src: { src: "https://example.com/a.png", width: 300, height: 150 }, alt: "A" } });
    case "List":
      // A numbered list, so its start shows.
      return node({ props: { type: "number" }, children: [{ type: "ListItem", children: ["first"] }, { type: "ListItem", children: ["second"] }] });
    case "Table":
      return node({ children: [{ type: "TableRow", children: cells("a", "b") }, { type: "TableRow", children: cells("c", "d") }] });
    case "TableRow":
      return node({ children: cells("a", "b") });
    case "MergeTag":
      // A name, or the tag tried in its place (it takes one of them).
      return node({ props: "tag" in props ? {} : { name: "first_name" } });
    case "Divider":
    case "LineBreak":
      return node({});
    case "Video":
      return node({ props: { src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" } });
    case "Menu":
      return node({ props: { items: [{ text: "Docs", href: "https://example.com/docs" }, { text: "Blog", href: "https://example.com/blog" }], separator: "|" } });
    case "Social":
      return node({ props: { icons: [{ name: "Instagram", href: "https://instagram.com/acme" }, { name: "X", href: "https://x.com/acme" }] } });
    case "Html":
      return node({ props: { html: "<p>raw</p>" } });
    default:
      return node({ children: ["words"] });
  }
}

/** Where an Email's pictures' files go: an Email with a Canvas or an Svg needs it (a drawer never called: render() draws). */
const ASSETS = { baseUrl: "https://sample.test/files/", draw: { key: "sample", suffix: "2x", extension: "png" as const, contentType: "image/png" as const, draw: async () => ({ bytes: new Uint8Array(1), diagnostics: [] }) } };

function render(root: string, type: string, style: Record<string, Json>, props: Record<string, Json>, key: string, blocks: Record<string, Record<string, Json>> = {}) {
  try {
    const { html, text, diagnostics } = renderTemplate(host(root, type, nodeOf(type, style, props, blocks), key), root === "Email" ? { assets: ASSETS } : {});
    return { html, text, diagnostics };
  } catch (error) {
    return { html: "", text: "", diagnostics: [], error: String(error) };
  }
}

/** CSS's own values where nothing is set: setting them changes nothing. */
const INITIAL: Record<string, Json> = { alignItems: "start", alignSelf: "start", borderCollapse: "separate", boxSizing: "border-box", justifyContent: "start", flexWrap: "nowrap", overflow: "visible", textDecoration: "none", textTransform: "none", verticalAlign: "top" };

/** The value a style or prop already has on the subject (inherited, a default, or CSS's own): setting it is no change. */
function inEffect(root: string, type: string, where: "style" | "props", key: string): Json | undefined {
  const { resolved } = prepareTemplate(host(root, type, nodeOf(type, {}, {}), key));
  if (!resolved) return undefined;
  const find = (node: ResolvedNode): ResolvedNode | undefined =>
    node.id === "subject" || (type === root && node === resolved.root) ? node : node.children.flatMap((c) => (typeof c === "string" ? [] : [find(c)])).find(Boolean);
  const node = find(resolved.root);
  // Expanded away (a component made of primitives): CSS's own values are still in effect.
  if (!node) return where === "style" ? INITIAL[key] : undefined;
  // A List's marker is its type's where it isn't set.
  if (where === "props") return node.props[key] ?? (type === "List" && key === "marker" ? (node.props.type === "number" ? "decimal" : "disc") : undefined);
  if (key in node.text) return (node.text as unknown as Record<string, Json>)[key];
  if (key === "width" && node.width !== null && !(key in node.style)) return node.width;
  // A run of text sits on the baseline; a table cell's content at its top.
  return node.style[key] ?? (type === "Span" && key === "verticalAlign" ? "baseline" : INITIAL[key]);
}

/** Whether a rule of the declaration covers this value, on a node with these props (anything but `full`). */
function declaredOtherwise(support: Support | readonly Support[], value: Json, props: Record<string, Json>): boolean {
  return ([] as Support[]).concat(support).some((rule) => rule.level !== "full" && (!rule.values || rule.values.some((v) => JSON.stringify(v) === JSON.stringify(value))) && (!rule.when || rule.when(value, { props })));
}

type Entry = { kind: { name: string; jsonSchema(): unknown; parse(value: unknown): { ok: boolean } }; pageKind?: Entry["kind"]; support?: SupportByTarget; default?: Json; roots?: readonly string[] };
/** A component's styles and props under `root`: those declared for other roots only (a page style under an Email) aren't its there. */
const entries = (definition: ComponentDefinition, root?: string) =>
  [
    ...Object.entries(definition.style).map(([key, spec]) => ({ where: "style" as const, key, spec: spec as Entry })),
    ...Object.entries(definition.props).map(([key, spec]) => ({ where: "props" as const, key, spec: spec as Entry })),
  ].filter(({ spec }) => !root || !spec.roots || spec.roots.includes(root));
/** The kind a style takes under `root`: its page kind under a Page. */
const kindUnder = (spec: Entry, root: string) => (root === "Page" && spec.pageKind ? spec.pageKind : spec.kind);

for (const { target, root } of OUTPUTS) {
  const components = Object.values(COMPONENTS).filter(
    (definition) => definition.targets[target] && (!ROOTS.has(definition.type) || definition.type === root) && sampled(root, definition.type) && (!definition.roots || definition.roots.includes(root as never))
  );

  describe(`support in ${target} (${root})`, () => {
    it("is declared on every style and prop of every component that renders to it", () => {
      const missing = components.flatMap((definition) => entries(definition, root).filter(({ spec }) => !spec.support?.[target]).map(({ where, key }) => `${definition.type}.${where}.${key}`));
      expect(missing).toEqual([]);
    });

    it("says where each declaration comes from", () => {
      const sources = new Set(components.flatMap((definition) => entries(definition).flatMap(({ spec }) => ([] as Support[]).concat(spec.support?.[target] ?? []).map((rule) => rule.source))));
      for (const source of sources) expect(["writer", "css", "assumed"]).toContain(source);
    });

    it("names no email client: what clients do with the HTML is the email-clients plugin's", () => {
      const named = components.flatMap((definition) => entries(definition).flatMap(({ spec }) => ([] as Support[]).concat(spec.support?.[target] ?? []).flatMap((rule) => (rule as { clients?: string[] }).clients ?? [])));
      expect(named).toEqual([]);
    });

    const silent: string[] = [];
    const unreported: string[] = [];
    const failed: string[] = [];
    // Data for editors, never written (their descriptions say so): setting one changes nothing.
    const data = new Set(["MergeTag.props.label", "MergeTag.props.sample"]);
    const written: string[] = [];
    for (const definition of components) {
      const type = definition.type;
      // Only what goes in this root (a page style only in a Page); a root's prop for where it's nested (a Canvas's
      // alt, in an Email) is tried there.
      for (const { where, key, spec } of entries(definition, root)) {
        const base = render(root, type, {}, {}, key);
        const current = inEffect(root, type, where, key);
        const kind = kindUnder(spec, root);
        // Only values its kind takes (a root's width is px only).
        for (const value of samples(key, kind.name, kind.jsonSchema() as { enum?: Json[] }, spec.default).filter((v) => kind.parse(v).ok)) {
          // Setting what's in effect is no change: on the node, or its definition's default (a component made of
          // primitives, Social, is expanded away).
          const fallback = where === "props" ? spec.default : (definition.defaultStyle as Record<string, Json> | undefined)?.[key];
          if (JSON.stringify(value) === JSON.stringify(current) || JSON.stringify(value) === JSON.stringify(fallback)) continue;
          const label = `${type}.${where}.${key} = ${JSON.stringify(value)}`;
          const result = render(root, type, where === "style" ? { [key]: value } : {}, where === "props" ? { [key]: value } : {}, key);
          if ("error" in result && result.error) {
            failed.push(`${label}: ${result.error}`);
            continue;
          }
          if (data.has(`${type}.${where}.${key}`)) {
            if (result.html !== base.html || result.text !== base.text || result.diagnostics.length !== base.diagnostics.length) written.push(label);
            continue;
          }
          // A diagnostic for it, or for the node itself (a minimum wider than its parent: layout/overflow).
          const subject = type === root ? "root" : undefined;
          const reported = result.diagnostics.some((d) => d.path.endsWith(`.${where}.${key}`) || d.nodeId === "subject" || d.path === subject);
          if (declaredOtherwise(spec.support![target]!, value, where === "props" ? { [key]: value } : {}) && !reported) unreported.push(label);
          // The output is the HTML and the plain text (an Html block's text shows only there).
          else if (result.html === base.html && result.text === base.text && !reported) silent.push(label);
        }
      }
    }

    it("renders every style and prop of every component, each sample value", () => {
      expect(failed).toEqual([]);
    });

    it("drops nothing silently: setting a style or prop changes the output, or a diagnostic names it", () => {
      expect(silent).toEqual([]);
    });

    it("writes nothing for data for editors, a MergeTag's label and sample", () => {
      expect(written).toEqual([]);
      expect(data.size).toBe(2);
    });

    it("reports what it shows otherwise, as the declaration says", () => {
      expect(unreported).toEqual([]);
    });
  });
}

/** Values a condition is tried with beyond the style's own samples. */
const CONDITION_SAMPLES: Record<string, Json[]> = { lineHeight: ["normal"], rowGap: [23] };

/**
 * The same for each condition (conditions.ts): every style a condition takes on every component, set in its block,
 * changes the output or gives a diagnostic, in every output its roots render to; and what its declarations (the
 * condition's own, its per-style ones, a component's `conditionSupport`) say an output doesn't show is reported.
 */
for (const { target, root } of OUTPUTS) {
  const rootDefinition = COMPONENTS[root];
  for (const condition of CONDITIONS) {
    if (condition.roots && !condition.roots(rootDefinition)) continue;
    const components = Object.values(COMPONENTS).filter((definition) => definition.targets[target] && (!ROOTS.has(definition.type) || definition.type === root) && sampled(root, definition.type));

    describe(`${condition.name} in ${target} (${root})`, () => {
      it("declares how this output shows the block", () => {
        expect(condition.support[target]).toBeDefined();
      });

      const silent: string[] = [];
      const unreported: string[] = [];
      const failed: string[] = [];
      for (const definition of components) {
        const type = definition.type;
        for (const [key, spec] of Object.entries(definition.style)) {
          if (!condition.allows(spec, key, definition)) continue;
          const base = render(root, type, {}, {}, key);
          const current = inEffect(root, type, "style", key);
          const kind = spec.kind as { name: string; jsonSchema(): unknown; parse(value: unknown): { ok: boolean } };
          for (const value of [...samples(key, kind.name, kind.jsonSchema() as { enum?: Json[] }, undefined), ...(CONDITION_SAMPLES[key] ?? [])].filter((v) => kind.parse(v).ok)) {
            // The value it already has: setting it for the condition changes nothing.
            if (JSON.stringify(value) === JSON.stringify(current) || JSON.stringify(value) === JSON.stringify((definition.defaultStyle as Record<string, Json> | undefined)?.[key])) continue;
            const label = `${type}.${condition.name}.${key} = ${JSON.stringify(value)}`;
            const result = render(root, type, {}, {}, key, { [condition.name]: { [key]: value } });
            if ("error" in result && result.error) {
              failed.push(`${label}: ${result.error}`);
              continue;
            }
            const subject = type === root ? "root" : undefined;
            const reported = result.diagnostics.some((d) => d.path.endsWith(`.${condition.name}.${key}`) || d.path.endsWith(`.${condition.name}`) || d.nodeId === "subject" || (subject !== undefined && d.path.startsWith(`${subject}.${condition.name}`)));
            const declared = [condition.support[target], condition.styles?.[key]?.[target], (definition.conditionSupport?.[condition.name] as Record<string, SupportByTarget> | undefined)?.[key]?.[target]].filter(
              (rules): rules is Support | readonly Support[] => rules !== undefined
            );
            if (declared.some((rules) => declaredOtherwise(rules, value, {})) && !reported) unreported.push(label);
            else if (result.html === base.html && result.text === base.text && !reported) silent.push(label);
          }
        }
      }

      it("renders every style the condition takes, each sample value", () => {
        expect(failed).toEqual([]);
      });

      it("drops nothing silently", () => {
        expect(silent).toEqual([]);
      });

      it("reports what it shows otherwise, as the declarations say", () => {
        expect(unreported).toEqual([]);
      });
    });
  }
}

describe("roots", () => {
  it("are declared for every component, prop and style, with its kind (and a style's group)", () => {
    expect([...DOCUMENT_ONLY].sort()).toEqual(["DocumentPage", "PageBreak", "PageFooter", "PageHeader", "PageNumber"]);
    for (const component of describeComponents()) {
      expect(component.roots.length, component.type).toBeGreaterThan(0);
      for (const root of component.roots) expect(ROOT_NAMES).toContain(root);
      for (const property of component.properties) {
        const at = `${component.type}.${property.path}`;
        expect(property.roots.length, at).toBeGreaterThan(0);
        expect(property.roots.every((root) => component.roots.includes(root)), at).toBe(true);
        expect(property.kind, at).toBeTruthy();
        if (!property.path.startsWith("props.")) expect(STYLE_GROUPS, at).toContain(property.group);
      }
    }
  });

  it("are each root itself for a root, and every root for what all of them render", () => {
    for (const root of ROOT_NAMES) if (root !== "Canvas") expect(componentRoots(COMPONENTS[root])).toEqual([root]);
    // A Canvas is a root, and a picture in an Email; so is an Svg there.
    expect(componentRoots(COMPONENTS.Canvas)).toEqual(["Email", "Canvas"]);
    expect(componentRoots(COMPONENTS.Text)).toEqual(["Email", "Page", "Document", "Canvas"]);
    expect(componentRoots(COMPONENTS.Svg)).toEqual(["Email", "Page", "Document", "Canvas"]);
  });

  it("narrow a description to one root: what it holds, and phone styles only where it has phones", () => {
    const document = describeComponents({ root: "Document" });
    expect(document.map((c) => c.type)).not.toContain("Email");
    expect(document.map((c) => c.type)).toContain("PageHeader");
    expect(document.flatMap((c) => c.properties).some((p) => p.mobile)).toBe(false);
    const email = describeComponents({ root: "Email" });
    expect(email.map((c) => c.type)).toContain("Svg");
    expect(email.map((c) => c.type)).toContain("Canvas");
    expect(email.map((c) => c.type)).not.toContain("PageNumber");
    expect(email.find((c) => c.type === "Text")!.properties.find((p) => p.path === "style.fontSize")).toMatchObject({ mobile: true, roots: ["Email"], group: "Typography" });
  });
});

/** `fit` (Decision 10): a Canvas's, which its HTML preview draws at its largest size, and no other root's. */
describe("fit on Heading and Text", () => {
  const canvas = (node: Record<string, unknown>) => ({ root: { type: "Canvas", props: { width: 600, height: 300 }, children: [node] } });
  const under = (root: string, node: Record<string, unknown>) => ({ root: { type: root, props: root === "Document" ? {} : { width: 600 }, children: [node] } });

  it("draws the largest size in a Canvas's HTML, with web/degraded saying only the image measures it", () => {
    for (const type of ["Heading", "Text"]) {
      const plain = renderTemplate(canvas({ type, children: ["Fitted words"] }));
      const fitted = renderTemplate(canvas({ type, props: { fit: { sizes: [61, 40], maxLines: 2 } }, children: ["Fitted words"] }));
      expect(fitted.html).not.toBe(plain.html);
      expect(fitted.html).toContain("font-size:61px");
      expect(fitted.diagnostics.map((d) => d.code)).toContain("web/degraded");
    }
  });

  it("is prop/not-supported under an Email, a Page and a Document", () => {
    for (const root of ["Email", "Page", "Document"]) {
      const { diagnostics } = checkDocument(under(root, { type: "Text", props: { fit: { maxLines: 2 } }, children: ["x"] }));
      expect(diagnostics.map((d) => [d.code, d.path])).toContainEqual(["prop/not-supported", "root.children[0].props.fit"]);
    }
  });

  it("refuses sizes beside an authored fontSize (style/fit), and takes maxLines beside one", () => {
    expect(checkDocument(canvas({ type: "Text", props: { fit: { sizes: [40, 30] } }, style: { fontSize: 20 }, children: ["x"] })).diagnostics.map((d) => d.code)).toContain("style/fit");
    expect(checkDocument(canvas({ type: "Text", props: { fit: { maxLines: 2 } }, style: { fontSize: 20 }, children: ["x"] })).diagnostics.map((d) => d.code)).not.toContain("style/fit");
  });
});

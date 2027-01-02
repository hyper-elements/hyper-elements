import { JSDOM } from "jsdom";
import { ElementsError } from "../../src";
import { phoneWidth, prepareTemplate, renderTemplate, validateTemplate } from "../../src/writers";

const page = (children: unknown[], extra: Record<string, unknown> = {}) => ({ root: { type: "Page", props: { width: 600 }, children, ...extra } });
const web = (input: unknown, options: Record<string, unknown> = {}) => renderTemplate(input, options);

describe("web HTML", () => {
  it("keeps an Image's proportions where it's narrowed", () => {
    const image = (style: Record<string, unknown>, mobile?: Record<string, unknown>) => ({ type: "Image", props: { src: "https://example.com/a.png", alt: "" }, style, ...(mobile ? { mobile } : {}) });
    const of = (node: unknown) => web(page([node])).body.match(/<img[^>]*>/)![0];
    for (const wrap of [(x: unknown) => x, (x: unknown) => ({ type: "Text", children: [x] }), (x: unknown) => ({ type: "Text", children: [{ type: "Link", props: { href: "https://example.com" }, children: [x] }] })]) {
      expect(of(wrap(image({ width: 480, height: 240 })))).toContain("width:480px;height:auto;aspect-ratio:480/240");
      expect(of(wrap(image({ height: 240 })))).toContain("height:240px;object-fit:contain");
    }
    // Within a maximum in px it's that wide at most; one in % is a share of its box, in proportion.
    expect(of(image({ width: 900, maxWidth: 400, height: 200 }))).toContain("height:auto;aspect-ratio:400/200");
    expect(of(image({ width: 900, maxWidth: "50%", height: 450 }))).toContain("height:auto;aspect-ratio:900/450");
    // A width in % is its box's: its height is its own.
    expect(of(image({ width: "100%", height: 200 }))).toMatch(/height:200px"/);
    // In a Row, no wider than it's given where that stacks on phones, unless it has a phone width.
    const row = (child: unknown, style = {}) => of({ type: "Row", style, children: [child, { type: "Text", children: ["b"] }] });
    expect(row(image({ width: 24, height: 24 }))).toContain("max-width:100%;height:auto;aspect-ratio:24/24");
    const stacked = (mobile?: Record<string, unknown>, props = {}) => web(page([{ type: "Row", props, children: [image({ width: 24, height: 24 }, mobile), { type: "Text", children: ["b"] }] }])).head;
    expect(stacked()).toContain("{max-width:min(100%,24px)!important}");
    expect(web(page([{ type: "Row", children: [image({ width: 24, height: 24, maxWidth: "50%" }), { type: "Text", children: ["b"] }] }])).head).toContain("{max-width:min(100%,50%,24px)!important}");
    expect(stacked({ width: "100%" })).not.toContain("min(100%");
    expect(stacked(undefined, { stackOnMobile: false })).not.toContain("min(100%");
    // One its Row stretches keeps its height, unless it has its own place there.
    expect(row(image({ width: 24, height: 24 }), { alignItems: "stretch" })).toMatch(/height:24px"/);
    expect(row(image({ width: 24, height: 24, alignSelf: "center" }), { alignItems: "stretch" })).toContain("aspect-ratio:24/24");
  });

  it("goes by the phone size above it for the line height of raised text that sets one", () => {
    const sup = (style: Record<string, unknown>, mobile?: Record<string, unknown>, children: unknown[] = ["1"]) => ({ type: "Span", style: { verticalAlign: "super", ...style }, ...(mobile ? { mobile } : {}), children });
    const line = (child: unknown, mobile: Record<string, unknown> = { fontSize: 16 }) => {
      const { head, body } = web(page([{ type: "Text", style: { fontSize: 32, lineHeight: 1.5 }, mobile, children: ["Coffee", child] }]));
      const name = body.match(/<su[pb][^>]*class="([^" ]*)/)?.[1];
      return name && head.match(new RegExp(`\\.${name}\\{([^}]*)\\}`))?.[1];
    };
    expect(line(sup({ lineHeight: "150%" }))).toBe("line-height:24px!important");
    expect(line(sup({ lineHeight: "150%", verticalAlign: "sub" }))).toBe("line-height:24px!important");
    expect(line({ type: "Span", style: { color: "#cc0000" }, children: [sup({ lineHeight: 1.5 })] })).toBe("line-height:24px!important");
    // Its own phone line height, by the size above it there.
    expect(line(sup({ lineHeight: 1.5 }, { lineHeight: 2 }))).toBe("line-height:32px!important");
    // None of its own, px, a font's own, a size of its own, and no phone size above: as on desktop.
    for (const style of [{}, { lineHeight: "48px" }, { lineHeight: "normal" }, { lineHeight: 1.5, fontSize: 12 }]) expect(line(sup(style))).toBeUndefined();
    expect(line(sup({ lineHeight: 1.5 }), { lineHeight: 1.2 })).toBeUndefined();
    // Of a size relative to its text's, it follows that as written; in a run of one, by that run's size on phones.
    expect(line(sup({ lineHeight: 1.5, fontSize: "0.5em" }))).toBeUndefined();
    expect(line({ type: "Span", style: { fontSize: "0.5em" }, children: [sup({ lineHeight: 1.5 })] })).toBe("line-height:12px!important");
  });

  it("writes a whole document: shell, title, language, the window's background", () => {
    const { html, head, body, bodyStyle } = web(page([{ type: "Text", children: ["Hi"] }], { props: { width: 600, title: "A & B", lang: "ar", dir: "rtl", description: 'Say "hi"' }, style: { backgroundColor: "#eee" } }));
    expect(html.startsWith('<!DOCTYPE html><html lang="ar" dir="rtl"><head>')).toBe(true);
    expect(head).toContain("<title>A &amp; B</title>");
    expect(head).toContain('<meta name="description" content="Say &quot;hi&quot;">');
    expect(bodyStyle).toBe("margin:0;background-color:#eee");
    expect(html).toContain(`<body style="${bodyStyle}">${body}</body>`);
    expect(head).not.toContain("<style>");
  });

  it("writes one element per node, its styles inline, no wrappers", () => {
    const { body } = web(
      page([
        { type: "Heading", props: { level: 2 }, children: ["Welcome"] },
        { type: "Text", style: { fontSize: 14, padding: [0, 8] }, children: ["Hello"] },
        { type: "Button", props: { href: "https://example.com" }, children: ["Go"] },
      ])
    );
    expect(body).toBe(
      '<main style="max-width:600px;margin:0 auto;display:flex;flex-direction:column;overflow-wrap:break-word;color:#000;font-family:Arial, Helvetica, sans-serif;font-size:16px;font-weight:400;font-style:normal;line-height:1.5;letter-spacing:0;text-align:left;text-transform:none">' +
        '<h2 style="margin:0;font-size:24px;font-weight:700;line-height:1.25">Welcome</h2>' +
        '<p style="margin:0;font-size:14px;box-sizing:border-box;padding:0 8px">Hello</p>' +
        '<a href="https://example.com" style="align-self:flex-start;display:inline-block;text-decoration:none;color:#fff;font-size:14px;line-height:1.2;text-align:center;box-sizing:border-box;padding:10px 20px;background-color:#0879a1;border-radius:4px">Go</a>' +
        "</main>"
    );
  });

  it("sets an Image among text in its line, linked or not, as in an email; on its own, and in a Link or a TableCell on its own, as a block", () => {
    const image = { type: "Image", props: { src: "https://example.com/a.png" }, style: { width: 16 } };
    const link = (children: unknown[]) => ({ type: "Link", props: { href: "https://example.com" }, children });
    const cell = (children: unknown[]) => ({ type: "Table", children: [{ type: "TableRow", children: [{ type: "TableCell", children }] }] });
    const display = (child: unknown) => /<img[^>]*style="(?:align-self:[^;]*;)?display:([^;]*)/.exec(web(page([child])).body)?.[1];
    for (const runs of [[image], ["Support ", image, " Call"], [link([image])], ["Support ", link([image]), " Call"], [link(["the ", image, " map"])]]) {
      expect(display({ type: "Text", children: runs })).toBe("inline-block");
      expect(display(cell(runs))).toBe(runs.length === 1 && !JSON.stringify(runs).includes("map") ? "block" : "inline-block");
    }
    expect(display(link(["the ", image, " map"]))).toBe("inline-block");
    expect(display(image)).toBe("block");
    expect(display(link([image]))).toBe("block");
    expect(display({ type: "Row", children: [link([image])] })).toBe("block");
  });

  it("a text style set on a node is its own on phones too, though it's its parent's on desktop and phones change that one", () => {
    // What text at `path` ends up with, as a browser cascades it: a class's rule on phones, over the inline style, over its parent's.
    const drawn = (input: unknown, phone: boolean) => {
      const { html } = web(input);
      const { document } = new JSDOM(html).window;
      const sheet = document.querySelector("style")?.textContent ?? "";
      const out: Record<string, string> = {};
      const last = [...document.querySelectorAll("main *")].filter((element) => element.textContent?.endsWith("x")).pop()!;
      const chain: Element[] = [];
      for (let element: Element | null = last; element; element = element.parentElement) chain.unshift(element);
      for (const element of chain) {
        const rules = [element.getAttribute("style") ?? ""];
        if (phone) for (const name of element.classList) rules.push(new RegExp(`\\.${name}\\{([^}]*)\\}`).exec(sheet)?.[1] ?? "");
        for (const declaration of rules.join(";").split(";")) {
          const [property, value] = declaration.replace("!important", "").split(":");
          if (value !== undefined) out[property] = value;
        }
      }
      return out;
    };
    // Each style: on phones above, set below (what desktop has already), and as CSS there.
    const styles: Array<[string, unknown, unknown, string, string]> = [
      ["lineHeight", 1, 1.5, "line-height", "1.5"],
      ["lineHeight", 2, "150%", "line-height", "1.5"],
      ["fontSize", 14, 16, "font-size", "16px"],
      ["letterSpacing", 2, 0, "letter-spacing", "0"],
      ["textAlign", "right", "left", "text-align", "left"],
    ];
    const run = (type: string, style: object, children: unknown[] = ["x"]) => ({ type, ...(type === "Link" ? { props: { href: "https://example.com" } } : {}), style, children });
    for (const [key, onPhones, value, property, css] of styles) {
      const own = { [key]: value };
      const text = (children: unknown[]) => page([{ type: "Text", mobile: { [key]: onPhones }, children: ["a ", ...children] }]);
      const inputs: Array<[string, unknown]> = [
        ["a Text in a Section", page([{ type: "Section", mobile: { [key]: onPhones }, children: [run("Text", own)] }])],
        ["a Text in a Column in a Section", page([{ type: "Section", mobile: { [key]: onPhones }, children: [{ type: "Column", children: [run("Text", own)] }] }])],
      ];
      if (key !== "textAlign") {
        inputs.push(["a Span", text([run("Span", own)])], ["a Span in a Span", text([run("Span", { color: "#ff0000" }, [run("Span", own)])])]);
        inputs.push(["a Span in one that sets it", text([run("Span", own, [run("Span", { color: "#ff0000" })])])]);
        if (key !== "lineHeight") inputs.push(["a Link", text([run("Link", own)])]);
      }
      for (const [where, input] of inputs) for (const phone of [false, true]) expect([where, key, phone, drawn(input, phone)[property]]).toEqual([where, key, phone, css]);
      // One that doesn't set it has the phones' one, and nothing more is written.
      const plain = text([run("Span", { color: "#ff0000" })]);
      if (key !== "textAlign") expect(web(plain).body).toContain('<span style="color:#f00">x</span>');
    }
    // Nor where phones don't change it.
    expect(web(page([{ type: "Text", children: [run("Span", { fontSize: 16, lineHeight: 1.5, letterSpacing: 0 })] }])).body).toContain("<span>x</span>");
    // Raised text is smaller than the text around it, unless it sets its size.
    expect(web(page([{ type: "Text", children: [run("Span", { verticalAlign: "super", fontSize: 16 })] }])).body).toContain('<sup style="font-size:16px;line-height:0">');
  });

  it("writes a heading's size and weight even where they're inherited, as the browser has its own", () => {
    const { body } = web(page([{ type: "Heading", props: { level: 5 }, style: { fontWeight: 400 }, children: ["x"] }]));
    expect(body).toContain('<h5 style="margin:0;font-size:16px;font-weight:400;line-height:1.25">');
  });

  it("lays out a Row with flex: widths as bases, shares of what's left, and stacks it on phones", () => {
    const { body, head } = web(
      page([
        {
          type: "Row",
          id: "cols",
          style: { gap: 20, alignItems: "center" },
          children: [{ type: "Column", style: { width: "40%" } }, { type: "Column", style: { flex: 2 } }, { type: "Image", props: { src: "https://example.com/a.png" }, style: { flex: "none" } }],
        },
      ])
    );
    // An author's id goes into the HTML as it is; the stacking rule is a class named after the rule.
    expect(body).toMatch(/<div id="cols" class="e[0-9a-z]{5}" style="display:flex;gap:20px;align-items:center">/);
    expect(body).toContain('<div style="flex:0 1 40%;min-width:0;display:flex;flex-direction:column"></div>');
    expect(body).toContain('<div style="flex:2 1 0%;min-width:0;display:flex;flex-direction:column"></div>');
    expect(body).toContain('style="flex:0 0 auto;min-width:0;align-self:center;display:block;max-width:100%;height:auto"');
    const stack = /class="(e[0-9a-z]{5})"/.exec(body)![1];
    expect(head).toContain(`@media (max-width: 480px){.${stack}{flex-direction:column!important;align-items:stretch!important}.${stack}>*{`);
    expect(web(page([{ type: "Row", props: { stackOnMobile: false } }])).head).not.toContain("<style>");
  });

  it("keeps a Section's content at the content width, however wide the window", () => {
    const { body } = web(page([{ type: "Section", style: { backgroundColor: "#111", padding: [24, 16] }, children: [{ type: "Text", children: ["a"] }] }, { type: "Text", children: ["b"] }]));
    expect(body).toContain(
      '<section style="display:flex;flex-direction:column;padding:24px max(16px, calc((100% - 600px) / 2 + 16px)) 24px max(16px, calc((100% - 600px) / 2 + 16px));background-color:#111">'
    );
    // Without side padding, every length inside calc() and max() still has its unit.
    expect(web(page([{ type: "Section", children: [] }])).body).toContain("padding:0 max(0px, calc((100% - 600px) / 2 + 0px)) 0 max(0px, calc((100% - 600px) / 2 + 0px))");
    // What isn't in a Section stays at the content width, in its own run.
    expect(body).toContain('<div style="width:100%;max-width:600px;margin:0 auto;display:flex;flex-direction:column"><p style="margin:0">b</p></div>');
  });

  it("places content with its own size by the stack's align, else its text alignment", () => {
    const at = (style: Record<string, unknown>) =>
      web(page([{ type: "Column", style, children: [{ type: "Button", props: { href: "#" }, children: ["Go"] }] }])).body.match(/align-self:([a-z-]+)/)?.[1];
    expect(at({})).toBe("flex-start");
    expect(at({ textAlign: "center" })).toBe("center");
    expect(at({ alignItems: "end", textAlign: "center" })).toBe("flex-end");
    expect(at({ alignItems: "stretch" })).toBeUndefined();
  });

  it("writes phone styles, hiding and hover in the stylesheet, under short classes named after their rules", () => {
    const { head, body } = web(
      page([
        { type: "Text", mobile: { fontSize: 14, padding: 4 }, children: ["a"] },
        { type: "Text", hidden: { mobile: true }, children: ["desktop only"] },
        { type: "Text", hidden: { desktop: true }, children: ["phone only"] },
        { type: "Button", props: { href: "#" }, hover: { backgroundColor: "#000", color: "#fff" }, children: ["Go"] },
        { type: "Text", children: ["plain"] },
        { type: "Text", hidden: { mobile: true }, children: ["also desktop only"] },
      ])
    );
    const classes = [...body.matchAll(/class="([^"]+)"/g)].map((m) => m[1]);
    expect(classes).toHaveLength(5);
    const [phone, hidePhone, hideDesktop, hover, hidePhoneAgain] = classes;
    for (const name of classes) expect(name).toMatch(/^e[0-9a-z]{5}$/);
    // The same rule is one class, written once.
    expect(hidePhoneAgain).toBe(hidePhone);
    expect(head).toContain(`.${hover}:hover,.${hover}:focus-visible{background-color:#000!important;color:#fff!important}`);
    expect(head).toContain(`@media (min-width: 480.02px){.${hideDesktop}{display:none!important}}`);
    expect(head).toContain(`@media (max-width: 480px){.${phone}{font-size:14px!important;padding:4px!important}.${hidePhone}{display:none!important}}`);
    expect(head.match(/display:none/g)).toHaveLength(2);
    expect(body).toContain('<p style="margin:0">plain</p>');
    expect(body).not.toMatch(/ id="/);
    // A prefix of the embedder's own.
    expect(web(page([{ type: "Text", hidden: { mobile: true }, children: ["x"] }]), { classPrefix: "acme-" }).body).toMatch(/class="acme-[0-9a-z]{5}"/);
    expect(() => web(page([]), { classPrefix: "1x" })).toThrow(/class prefix/);
  });

  it("keeps a Link's class of its own beside its hover and hiding classes, as a Button's", () => {
    const { head, body } = web(page([{ type: "Text", children: [{ type: "Link", props: { href: "https://example.com", attrs: { class: "cta" } }, hover: { color: "#00ff00" }, hidden: { mobile: true }, children: ["Go"] }] }]));
    const classes = /<a [^>]*class="([^"]+)"/.exec(body)![1].split(" ");
    expect(classes).toContain("cta");
    expect(classes.filter((name) => head.includes(`.${name}:hover,.${name}:focus-visible{color:#0f0!important}`))).toHaveLength(1);
    expect(classes.filter((name) => head.includes(`.${name}{display:none!important}`))).toHaveLength(1);
  });

  it("hides an Svg's shape where it's hidden: on phones, on desktop, or on both", () => {
    const shape = (hidden?: Record<string, boolean>) => ({ type: "Rect", props: { width: 10, height: 10 }, style: { fill: "#ff0000" }, ...(hidden ? { hidden } : {}) });
    const { head, body } = web(page([{ type: "Svg", props: { width: 40, height: 10 }, children: [shape(), shape({ mobile: true }), shape({ desktop: true }), shape({ mobile: true, desktop: true })] }]));
    const rects = [...body.matchAll(/<rect [^>]*>/g)].map((m) => /class="([^"]+)"/.exec(m[0])?.[1].split(" ") ?? []);
    const onPhones = (name: string) => new RegExp(`@media \\(max-width: 480px\\)\\{[^@]*\\.${name}\\{display:none!important\\}`).test(head);
    const onDesktop = (name: string) => head.includes(`@media (min-width: 480.02px){.${name}{display:none!important}}`);
    const hidden = (names: string[]) => [names.some(onPhones) && "phones", names.some(onDesktop) && "desktop"].filter(Boolean).join(" ");
    expect(rects.map(hidden)).toEqual(["", "phones", "desktop", "phones desktop"]);
  });

  it("keeps a Link's own class beside the classes for its phone styles, hiding and hover", () => {
    const link = { type: "Link", props: { href: "#", attrs: { class: "promo", "data-x": "1" } }, children: ["Go"] };
    const anchor = (more: object) => /<a [^>]*>/.exec(web(page([{ type: "Text", children: [{ ...link, ...more }] }])).body)![0];
    expect(anchor({})).toContain('class="promo"');
    expect(anchor({ hidden: { desktop: true } })).toMatch(/class="e[0-9a-z]{5} promo"/);
    expect(anchor({ hidden: { mobile: true }, mobile: { fontSize: 12 }, hover: { color: "#f00" } })).toMatch(/class="(e[0-9a-z]{5} ){3}promo" [^>]*data-x="1"/);
  });

  it("is on a phone where a wider page is when it's drawn as part of one (phoneBelow), and fills the window there past its width", () => {
    const words = [{ type: "Text", hidden: { mobile: true }, mobile: { fontSize: 20 }, children: ["Words"] }];
    const part = (children: unknown[], width: number) => ({ root: { type: "Page", props: { width, breakpoints: { mobile: 360 } }, children } });
    // Its phone styles and hiding at the wider page's phone width, not its own breakpoint.
    const { head, body } = web(part(words, 300), { phoneBelow: 480 });
    expect(head).toMatch(/@media \(max-width: 480px\)\{[^@]*font-size:20px!important[^@]*display:none!important/);
    expect(head).not.toContain("360px");
    const main = /<main class="(\w+)"[^>]*style="max-width:300px;/.exec(body)?.[1];
    expect(head).toMatch(new RegExp(`@media \\(max-width: 480px\\)\\{[^@]*\\.${main}\\{max-width:none!important\\}`));
    // Its runs between Sections too.
    const sections = web(part([...words, { type: "Section", children: [{ type: "Text", children: ["Band"] }] }], 300), { phoneBelow: 480 });
    const run = /<div class="(?:\w+ )?(\w+)" style="width:100%;max-width:300px;/.exec(sections.body)?.[1];
    expect(sections.head).toContain(`.${run}{max-width:none!important}`);
    // As wide as a phone's window or wider, or not told: nothing to fill.
    for (const [width, options] of [[480, { phoneBelow: 480 }], [300, {}]] as const) expect(web(part(words, width), options).head).not.toContain("max-width:none");
  });

  it("says where each root is on a phone (phoneWidth), as its writer puts its phone styles", () => {
    const rootOf = (type: string, props: Record<string, unknown> = {}) => prepareTemplate({ root: { type, props, children: [{ type: "Text", children: ["Words"] }] } }).resolved!.root;
    // An Email's width and 20px, a Page's breakpoint, none for a Document.
    expect(phoneWidth(rootOf("Email"))).toBe(620);
    expect(phoneWidth(rootOf("Email", { width: 480 }))).toBe(500);
    expect(phoneWidth(rootOf("Page"))).toBe(480);
    expect(phoneWidth(rootOf("Page", { breakpoints: { mobile: 360 } }))).toBe(360);
    expect(phoneWidth(rootOf("Document"))).toBeUndefined();
    // Where the writers put them.
    expect(renderTemplate({ root: { type: "Email", props: { width: 480 }, children: [{ type: "Text", hidden: { mobile: true }, children: ["x"] }] } }).html).toContain("@media (max-width: 500px)");
    expect(renderTemplate({ root: { type: "Page", props: { breakpoints: { mobile: 360 } }, children: [{ type: "Text", hidden: { mobile: true }, children: ["x"] }] } }).html).toContain("@media (max-width: 360px)");
  });

  it("leaves out a Row child's phone limit that's a share of the Row where it's drawn as its cell (cell) in a Row side by side on phones", () => {
    // In a Page a Row's child is its cell, so a share of it is of the Row; a limit in px is its own.
    const row = (mobile: Record<string, unknown>) => ({ root: { type: "Page", props: { width: 300 }, children: [{ type: "Row", children: [{ type: "Text", mobile, children: ["Words"] }] }] } });
    const cell = (stacksOnPhones: boolean) => ({ cell: { path: "root.children[0].children[0]", stacksOnPhones } });
    expect(web(row({ maxWidth: "50%" })).head).toContain("max-width:50%!important");
    expect(web(row({ maxWidth: "50%" }), cell(false)).head).not.toContain("50%");
    expect(web(row({ maxWidth: "50%" }), cell(true)).head).toContain("max-width:50%!important");
    expect(web(row({ maxWidth: 120 }), cell(false)).head).toContain("max-width:120px!important");
  });

  it("writes links, images, dividers, line breaks and merge tags", () => {
    const { body } = web(
      page([
        {
          type: "Text",
          children: [
            "Hi ",
            { type: "MergeTag", props: { name: "first_name" } },
            { type: "LineBreak" },
            { type: "Link", props: { href: { href: "https://example.com", target: "_blank" } }, children: ["docs"] },
          ],
        },
        { type: "Link", props: { href: "https://example.com" }, children: [{ type: "Image", props: { src: { src: "https://example.com/a.png", width: 120 }, alt: "A" } }] },
        { type: "Divider", style: { width: "50%", padding: [8, 0] } },
      ])
    );
    expect(body).toContain("Hi {{first_name}}<br>");
    expect(body).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer" style="color:#00e;text-decoration:underline">docs</a>');
    expect(body).toContain('<img src="https://example.com/a.png" alt="A" width="120" style="display:block;max-width:100%;height:auto">');
    expect(body).toContain('<div style="box-sizing:border-box;padding:8px 0"><hr style="margin:0;border:0;border-top:1px solid #bbb;width:50%"></div>');
    expect(web(page([{ type: "Text", children: [{ type: "MergeTag", props: { name: "name" } }] }]), { mergeTag: (name: string) => `*|${name.toUpperCase()}|*` }).body).toContain(
      "*|NAME|*"
    );
    // The options' syntax as it is, the name in it escaped; the default as text.
    const tags = page([{ type: "Text", children: [{ type: "MergeTag", props: { name: "first_name" } }, " ", { type: "MergeTag", props: { name: "a<b" } }] }]);
    expect(web(tags, { mergeTag: (name: string) => `<%= ${name} %>` }).body).toContain("<%= first_name %> <%= a&lt;b %>");
    expect(web(tags).body).toContain("{{first_name}} {{a&lt;b}}");
    const quoted = page([{ type: "Text", children: [{ type: "MergeTag", props: { name: 'a" onmouseover="x' } }] }]);
    expect(web(quoted, { mergeTag: (name: string) => `<span data-name="${name}">tag</span>` }).body).toContain('<span data-name="a&quot; onmouseover=&quot;x">tag</span>');
  });

  it("writes an Image's height with its width where its file's size is known, so the page holds its place before the file arrives", () => {
    const file = { src: "https://example.com/a.png", width: 1200, height: 600 };
    const { body } = web(
      page([
        { type: "Image", props: { src: file, alt: "Fills" } },
        { type: "Image", props: { src: file, alt: "Shown" }, style: { width: 300 } },
        { type: "Row", children: [{ type: "Image", props: { src: file, alt: "Row" }, style: { width: 84 } }, { type: "Column", children: [{ type: "Text", children: ["Beside"] }] }] },
        // In proportion, to the nearest px.
        { type: "Image", props: { src: { src: "https://example.com/d.png", width: 1200, height: 680 }, alt: "Rounds" }, style: { width: 100 } },
        // Nothing to go by: a URL alone, a file with no height, a share of its parent.
        { type: "Image", props: { src: "https://example.com/b.png", alt: "Url" }, style: { width: 300 } },
        { type: "Image", props: { src: { src: "https://example.com/c.png", width: 1200 }, alt: "Wide" } },
        { type: "Image", props: { src: file, alt: "Half" }, style: { width: "50%" } },
        // A height of its own is the style's.
        { type: "Image", props: { src: file, alt: "Tall" }, style: { width: 300, height: 200 } },
        // In a Layer with no height it covers nothing: an image as any other.
        { type: "Layer", children: [{ type: "Image", props: { src: file, alt: "Layered" }, style: { width: 300 } }, { type: "Column", children: [{ type: "Text", children: ["Over"] }] }] },
        // No height a browser could hold a place with: under 1px, or millions of them; nor beside a width of millions.
        { type: "Image", props: { src: { src: "https://example.com/e.png", width: 2000, height: 1 }, alt: "Rule" }, style: { width: 300 } },
        { type: "Image", props: { src: { src: "https://example.com/g.png", width: 1, height: 1e13 }, alt: "Vast" }, style: { width: 300 } },
        { type: "Image", props: { src: { src: "https://example.com/h.png", width: 1e21, height: 100 }, alt: "Wider" }, style: { width: 1e21 } },
        // The least a height may be, the last px each may be, and the first it may not.
        { type: "Image", props: { src: { src: "https://example.com/m.png", width: 600, height: 1 }, alt: "Hairline" }, style: { width: 600 } },
        { type: "Image", props: { src: { src: "https://example.com/i.png", width: 1, height: 99999.99 }, alt: "Tallest" }, style: { width: 100 } },
        { type: "Image", props: { src: { src: "https://example.com/j.png", width: 1, height: 100000 }, alt: "Taller" }, style: { width: 100 } },
        { type: "Image", props: { src: { src: "https://example.com/k.png", width: 9999999, height: 100 }, alt: "Widest" }, style: { width: 9999999 } },
        { type: "Image", props: { src: { src: "https://example.com/l.png", width: 1e7, height: 100 }, alt: "Wider still" }, style: { width: 1e7 } },
      ])
    );
    expect(body).toContain('alt="Fills" width="600" height="300" style="align-self:flex-start;display:block;max-width:100%;height:auto">');
    expect(body).toContain('alt="Shown" width="300" height="150" style="align-self:flex-start;display:block;max-width:100%;width:300px;height:auto">');
    expect(body).toContain('alt="Row" width="84" height="42" style="flex:0 1 84px;');
    expect(body).toContain('alt="Rounds" width="100" height="57" style="');
    expect(body).toContain('alt="Url" width="300" style="');
    expect(body).toContain('alt="Wide" width="600" style="');
    expect(body).toContain('alt="Half" style="');
    expect(body).toContain('alt="Tall" width="300" style="align-self:flex-start;display:block;max-width:100%;width:300px;height:auto;aspect-ratio:300/200">');
    expect(body).toContain('alt="Layered" width="300" height="150" style="');
    expect(body).toContain('alt="Rule" width="300" style="');
    expect(body).toContain('alt="Vast" width="300" style="');
    expect(body).toMatch(/alt="Wider" width="[^"]*" style="/);
    expect(body).toContain('alt="Hairline" width="600" height="1" style="');
    expect(body).toContain('alt="Tallest" width="100" height="9999999" style="');
    expect(body).toContain('alt="Taller" width="100" style="');
    expect(body).toContain('alt="Widest" width="9999999" height="100" style="');
    expect(body).toContain('alt="Wider still" width="10000000" style="');
    // A Page alone waits for its files in a window: a Document's print HTML and a Canvas's HTML are as they were.
    const shown = { type: "Image", props: { src: file, alt: "Shown" }, style: { width: 300 } };
    expect(web({ root: { type: "Document", children: [shown] } }).html).toContain('alt="Shown" width="300" style="');
    expect(web({ root: { type: "Canvas", props: { width: 600, height: 400 }, children: [shown] } }).html).toContain('alt="Shown" width="300" style="');
  });

  it("keeps a Page's Link around an Image no wider than what it's in, so a file that fails to load keeps its box", () => {
    const image = { type: "Image", props: { src: { src: "https://example.com/a.png", width: 1200, height: 600 }, alt: "Banner" } };
    const link = (children: unknown[]) => ({ type: "Link", props: { href: "https://example.com" }, children });
    const tag = (root: Record<string, unknown>) => /<a [^>]*>/.exec(web({ root } as Parameters<typeof web>[0]).html)![0];
    const of = (child: unknown) => tag({ type: "Page", props: { width: 600 }, children: [child] });
    expect(of(link([image]))).toContain("max-width:100%");
    // Around no image, in a Row (its placement says how wide it is), or inside text: as it was.
    expect(of(link(["Text"]))).not.toContain("max-width");
    expect(of({ type: "Row", children: [link([image])] })).not.toContain("max-width");
    expect(of({ type: "Text", children: ["See ", link([image])] })).not.toContain("max-width");
    expect(tag({ type: "Document", children: [link([image])] })).not.toContain("max-width");
    // An Image with a maxWidth in px may be wider than what it's in: the Link's own width places it, on phones and on desktop.
    const sized = (style: Record<string, unknown>) => web({ root: { type: "Page", props: { width: 600 }, children: [link([{ ...image, style }])] } } as Parameters<typeof web>[0]);
    const limits = (style: Record<string, unknown>) => {
      const { html } = sized(style);
      const own = /<a [^>]*?class="([^" ]+)"/.exec(html)?.[1];
      return [/<a [^>]*max-width:100%/.test(html), own ? new RegExp(`\\.${own}\\{max-width:([^}]*)\\}`).exec(html)?.[1] : undefined];
    };
    expect(limits({ maxWidth: 390 })).toEqual([false, undefined]);
    expect(limits({ maxWidth: "50%" })).toEqual([true, undefined]);
    expect(limits({ maxWidth: 390, mobile: { maxWidth: "100%" } })).toEqual([false, "100%!important"]);
    expect(limits({ mobile: { maxWidth: 390 } })).toEqual([true, "none!important"]);
    expect(limits({ maxWidth: 390, mobile: { maxWidth: 200 } })).toEqual([false, undefined]);
  });

  it("keeps a Link's generated classes beside a class of its own", () => {
    const image = { type: "Image", props: { src: { src: "https://example.com/a.png", width: 1200, height: 600 }, alt: "Banner" }, style: { mobile: { maxWidth: 390 } } };
    const { html } = web(page([{ type: "Link", props: { href: "https://example.com", attrs: { class: "hero" } }, style: { hover: { color: "#ff0000" } }, children: [image] }]));
    const classes = /<a [^>]*?class="([^"]+)"/.exec(html)![1].split(" ");
    expect(classes).toHaveLength(3);
    expect(classes[2]).toBe("hero");
    expect(html).toContain(`.${classes[1]}{max-width:none!important}`);
  });

  it("writes the root's web fonts as @font-face rules, a face each, its format from its file where not given", () => {
    const { head, body } = web(
      page([{ type: "Text", style: { fontFamily: "'Brand Sans', Arial, sans-serif" }, children: ["x"] }], {
        props: {
          width: 600,
          fonts: [
            { family: "Brand Sans", src: "https://fonts.example.com/brand-400.woff2", weight: 400 },
            { family: "Brand Sans", src: "https://fonts.example.com/brand-700.woff2", weight: "bold" },
            { family: "Brand Sans", src: "https://fonts.example.com/brand-italic.ttf", style: "italic" },
            { family: "Variable", src: "https://fonts.example.com/variable", format: "woff2", weight: "100 900" },
          ],
        },
      })
    );
    expect(head).toContain(
      '<style>@font-face{font-family:"Brand Sans";src:url("https://fonts.example.com/brand-400.woff2") format("woff2");font-weight:400;font-display:swap}' +
        '@font-face{font-family:"Brand Sans";src:url("https://fonts.example.com/brand-700.woff2") format("woff2");font-weight:700;font-display:swap}' +
        '@font-face{font-family:"Brand Sans";src:url("https://fonts.example.com/brand-italic.ttf") format("truetype");font-style:italic;font-display:swap}' +
        '@font-face{font-family:"Variable";src:url("https://fonts.example.com/variable") format("woff2");font-weight:100 900;font-display:swap}'
    );
    expect(body).toContain("font-family:&#39;Brand Sans&#39;, Arial, sans-serif");
  });

  it("writes stylesheet web fonts as deduplicated links in <head>, escaping attributes", () => {
    const shared = "https://fonts.googleapis.com/css2?family=Sample:wght@400;700&display=swap";
    const { head } = web(
      page([{ type: "Text", style: { fontFamily: "Sample, Arial, sans-serif" }, children: ["x"] }], {
        props: {
          width: 600,
          fonts: [
            { family: "Sample", stylesheet: shared },
            { family: "Other", stylesheet: shared },
            { family: "Local", src: "https://fonts.example.com/local.woff2", weight: 400 },
          ],
        },
      })
    );
    expect(head).toContain('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Sample:wght@400;700&amp;display=swap">');
    expect(head.match(/rel="stylesheet"/g)).toHaveLength(1);
    expect(head).toContain('@font-face{font-family:"Local"');
    const evil = web(
      page([{ type: "Text", style: { fontFamily: "Sample, Arial, sans-serif" }, children: ["x"] }], {
        props: { width: 600, fonts: [{ family: "Sample", stylesheet: 'https://example.com/a.css?x="><script>alert(1)</script>' }] },
      })
    );
    const dom = new JSDOM(evil.html).window.document;
    expect(dom.querySelectorAll("script")).toHaveLength(0);
    expect(dom.querySelectorAll('link[rel="stylesheet"]')).toHaveLength(1);
  });

  it("takes a web font in the root's fonts, not in fontFamily", () => {
    expect(() => web(page([{ type: "Text", style: { fontFamily: { name: "Brand", src: "https://fonts.example.com/b.woff2" } }, children: ["x"] }]))).toThrow(/declared once, in the root's fonts/);
    expect(() => web(page([], { props: { width: 600, fonts: [{ family: "A, B", src: "https://x.test/a.woff2" }] } }))).toThrow(/family is one font's name/);
    expect(() => web(page([], { props: { width: 600, fonts: [{ family: "A", src: "javascript:alert(1)" }] } }))).toThrow(/src is the font file's/);
    expect(() => web(page([], { props: { width: 600, fonts: [{ family: "A", src: "https://x.test/a.woff2", weight: 950.5 }] } }))).toThrow(/weight is 1 to 1000/);
  });

  it("adds no markup from what users write", () => {
    const evil = `"><script>alert(1)</script><img src=x onerror=alert(1)>'`;
    const { html } = web(
      page(
        [
          { type: "Text", children: [evil] },
          { type: "Link", props: { href: `https://example.com/?q=${evil}` }, children: [evil] },
          { type: "Image", props: { src: `https://example.com/${evil}.png`, alt: evil } },
          { type: "Text", children: [{ type: "MergeTag", props: { name: evil } }] },
          { type: "Text", style: { fontFamily: "X, Arial" }, children: ["x"] },
        ],
        { props: { width: 600, title: evil, description: evil, lang: "en", fonts: [{ family: "X", src: `https://example.com/"); } body { color: red } </style><script>x</script>` }] } }
      )
    );
    // Parsed, it holds only the markup the exporter writes, and the values as text.
    const dom = new JSDOM(html).window.document;
    expect(dom.querySelectorAll("script")).toHaveLength(0);
    expect(dom.querySelectorAll("style")).toHaveLength(1);
    expect(dom.querySelectorAll("img")).toHaveLength(1);
    const handlers = [...dom.querySelectorAll("*")].flatMap((element) => [...element.attributes].filter((a) => a.name.startsWith("on")).map((a) => a.name));
    expect(handlers).toEqual([]);
    expect(dom.title).toBe(evil);
    expect(dom.querySelector("img")!.getAttribute("alt")).toBe(evil);
    expect(dom.querySelector("a")!.getAttribute("href")).toBe(`https://example.com/?q=${evil}`);
    expect(dom.querySelector("a")!.textContent).toBe(evil);
    expect(dom.body.textContent).toContain(`{{${evil}}}`);
    // The font's URL stays inside its string: the stylesheet is just the @font-face rule.
    const rules = [...(dom.querySelector("style")!.sheet as CSSStyleSheet).cssRules].map((rule) => rule.cssText);
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatch(/^@font-face/);
  });

  it("throws on errors", () => {
    expect(() => web(page([{ type: "Text", style: { margin: 1 } }]))).toThrow(ElementsError);
  });

  it("writes lists as ul and ol, their markers in their indent, the gap above each item but the first", () => {
    const { body } = web(
      page([
        { type: "List", children: [{ type: "ListItem", children: ["a"] }, { type: "ListItem", children: ["b"] }] },
        { type: "List", props: { type: "number", start: 5 }, style: { gap: 6, indent: 30, padding: 4 }, children: [{ type: "ListItem", children: ["c"] }, { type: "ListItem", children: ["d"] }] },
      ])
    );
    expect(body).toContain('<ul style="margin:0;padding:0 0 0 24px;list-style-type:disc;box-sizing:border-box"><li style="margin:0">a</li><li style="margin:0">b</li></ul>');
    expect(body).toContain('<ol start="5" style="margin:0;padding:4px 4px 4px 34px;list-style-type:decimal;box-sizing:border-box"><li style="margin:0">c</li><li style="margin:0;margin-top:6px">d</li></ol>');
  });

  it("writes a MergeTag's tag as text: a page isn't sent", () => {
    const { body, text } = web(page([{ type: "Text", children: ["Hi ", { type: "MergeTag", props: { tag: '{{ name | default: "a & b" }}' } }, " ", { type: "MergeTag", props: { tag: "x<5" } }] }]), { mergeTag: (name: string) => `<%= ${name} %>` });
    expect(body).toContain('>Hi {{ name | default: "a &amp; b" }} x&lt;5</p>');
    expect(text).toBe('Hi {{ name | default: "a & b" }} x<5');
  });

  it("hides a MergeTag's tag where it's hidden, as text", () => {
    const { body } = web(page([{ type: "Text", children: ["Hi ", { type: "MergeTag", props: { tag: "x<5" }, hidden: { mobile: true } }] }]));
    expect(body).toMatch(/>Hi <span class="[^"]+">x&lt;5<\/span><\/p>/);
  });

  it("puts a MergeTag's id and its hiding on one span", () => {
    const { body } = web(page([{ type: "Text", children: ["Hi ", { type: "MergeTag", id: "name", props: { name: "first" }, hidden: { mobile: true } }] }]));
    expect(body).toMatch(/>Hi <span id="name" class="[^"]+">{{first}}<\/span><\/p>/);
  });

  it("writes a list's marker as its list-style-type and its direction as dir", () => {
    const { body } = web(
      page([
        { type: "List", props: { type: "number", marker: "lower-roman", dir: "rtl" }, children: [{ type: "ListItem", children: ["a"] }] },
        { type: "List", props: { marker: "square" }, children: [{ type: "ListItem", children: ["b"] }] },
      ])
    );
    expect(body).toContain('<ol dir="rtl" style="margin:0;padding:0 24px 0 0;list-style-type:lower-roman;');
    expect(body).toContain('<ul style="margin:0;padding:0 0 0 24px;list-style-type:square;');
  });

  it("keeps a numbered list's indent when phone padding is zero", () => {
    const { head, body } = web(page([{ type: "List", props: { type: "number" }, style: { indent: 36, padding: 12 }, mobile: { padding: 0 }, children: [{ type: "ListItem", children: ["one"] }] }]));
    const list = /<ol class="([^"]+)"/.exec(body)![1];
    expect(body).toContain("padding:12px 12px 12px 48px");
    expect(head).toContain(`@media (max-width: 480px){.${list}{padding:0 0 0 36px!important}}`);
  });

  it("adds the default bullet indent to the right of a right-to-left list's phone padding", () => {
    const { head, body } = web(page([{ type: "List", mobile: { padding: [1, 2, 3, 4] }, children: [{ type: "ListItem", children: ["one"] }] }], { props: { dir: "rtl" } }));
    const list = /<ul class="([^"]+)"/.exec(body)![1];
    expect(head).toContain(`.${list}{padding:1px 26px 3px 4px!important}`);
  });

  it("puts a list's gap above an item only where an item before it shows, the phone gap on phones", () => {
    const { head, body } = web(page([{ type: "List", style: { gap: 12 }, children: [{ type: "ListItem", hidden: { desktop: true }, children: ["one"] }, { type: "ListItem", children: ["two"] }] }]));
    // Desktop doesn't show "one", so "two" is first there; phones show both.
    const two = /<li class="(e[0-9a-z]{5})" style="margin:0">two<\/li>/.exec(body)![1];
    expect(head).toContain(`@media (max-width: 480px){.${two}{margin-top:12px!important}}`);
    // The List's phone gap.
    const phone = web(page([{ type: "List", style: { gap: 12 }, mobile: { gap: 4 }, children: [{ type: "ListItem", children: ["a"] }, { type: "ListItem", children: ["b"] }] }]));
    const b = /<li class="(e[0-9a-z]{5})" style="margin:0;margin-top:12px">b<\/li>/.exec(phone.body)![1];
    expect(phone.head).toContain(`.${b}{margin-top:4px!important}`);
    // No gap at all: no class.
    expect(web(page([{ type: "List", children: [{ type: "ListItem", hidden: { mobile: true }, children: ["a"] }, { type: "ListItem", children: ["b"] }] }])).body).toContain('<li style="margin:0">b</li>');
  });

  it("hides a run of the root's content where all of it hides, so its gap beside a Section goes too, and gives the root its phone gap", () => {
    const section = { type: "Section", children: [{ type: "Text", children: ["band"] }] };
    const { head, body } = web(page([{ type: "Text", children: ["A"] }, section, { type: "Text", hidden: { desktop: true }, children: ["phones only"] }, section], { style: { gap: 16 }, mobile: { gap: 4 } }));
    const run = /<div class="(e[0-9a-z]{5}) (e[0-9a-z]{5})" style="width:100%;[^"]*"><p class="e[0-9a-z]{5}"[^>]*>phones only/.exec(body)!;
    // Desktop doesn't show the run: it's hidden there, and the flex gap beside it with it.
    expect(head).toMatch(new RegExp(`@media \\(min-width: 480\\.02px\\)\\{[^}]*\\.${run[1]}\\{display:none!important\\}`));
    expect(head).toContain(`.${run[2]}{gap:4px!important}`);
    expect(body).toMatch(/<main class="(e[0-9a-z]{5})"/);
  });

  it("writes tables with fixed columns, no spacing, header rows in thead", () => {
    const { body } = web(
      page([
        {
          type: "Table",
          style: { cellPadding: 8, border: "1px solid #cccccc" },
          children: [
            { type: "TableRow", props: { header: true }, children: [{ type: "TableCell", style: { width: 100 }, children: ["A"] }, { type: "TableCell", children: ["B"] }] },
            { type: "TableRow", children: [{ type: "TableCell", props: { colSpan: 2 }, children: ["C"] }] },
          ],
        },
      ])
    );
    expect(body).toContain('<table style="border-collapse:separate;border-spacing:0;table-layout:fixed;box-sizing:border-box;border:1px solid #ccc;width:100%"><colgroup><col style="width:100px"><col style="width:auto"></colgroup>');
    expect(body).toContain('<thead><tr style="font-weight:700"><th scope="col" style="box-sizing:border-box;padding:8px;vertical-align:top;font-weight:700;text-align:left">A</th>');
    expect(body).toContain('<tbody><tr><td colspan="2" style="box-sizing:border-box;padding:8px;vertical-align:top">C</td></tr></tbody></table>');
  });

  it("leaves a table cell hidden everywhere out of the plain text", () => {
    const { text } = web(page([{ type: "Table", children: [{ type: "TableRow", children: [{ type: "TableCell", children: ["seen"] }, { type: "TableCell", hidden: { desktop: true, mobile: true }, children: ["unseen"] }] }] }]));
    expect(text).toContain("seen");
    expect(text).not.toContain("unseen");
  });

  it("keeps a column's share of the table beside one of its own px, the column with no width taking what's left", () => {
    const { body } = web(page([{ type: "Table", children: [{ type: "TableRow", children: [{ type: "TableCell", style: { width: "40%" }, children: ["Share"] }, { type: "TableCell", children: ["Free"] }, { type: "TableCell", style: { width: 120 }, children: ["Px"] }] }] }]));
    expect(body).toContain('<colgroup><col style="width:40%"><col style="width:auto"><col style="width:120px"></colgroup>');
  });

  it("writes a table whose cells share their borders, a row's height and footer rows in tfoot", () => {
    const { body } = web(
      page([
        {
          type: "Table",
          style: { borderCollapse: "collapse" },
          children: [
            { type: "TableRow", style: { height: 40 }, children: [{ type: "TableCell", children: ["A"] }] },
            { type: "TableRow", children: [{ type: "TableCell", children: ["B"] }] },
            { type: "TableRow", props: { footer: true }, children: [{ type: "TableCell", children: ["C"] }] },
          ],
        },
      ])
    );
    expect(body).toContain('style="border-collapse:collapse;');
    expect(body).toContain('<tbody><tr style="height:40px">');
    expect(body).toMatch(/<\/tbody><tfoot><tr><td[^>]*>C<\/td><\/tr><\/tfoot><\/table>/);
  });

  it("writes a Button's width with its padding on top where it says, a place of its own (on phones too), its link's other attributes and a link to nothing", () => {
    const { head, body } = web(
      page([
        { type: "Button", props: { href: { href: "", target: "_blank" }, attrs: { class: "cta", "data-x": "1", target: "_top" } }, style: { width: 300, boxSizing: "content-box", alignSelf: "end" }, mobile: { alignSelf: "start", fontSize: 20 }, children: ["Go"] },
      ])
    );
    const anchor = /<a [^>]*>/.exec(body)![0];
    expect(anchor).toContain('href=""');
    expect(anchor).toMatch(/class="e[0-9a-z]{5} cta"/);
    expect(anchor).toContain('data-x="1"');
    expect(anchor).toContain('target="_top"');
    // Past its place's end where it's wider, whatever its place (browsers without `safe` read the one before).
    expect(anchor).toContain("align-self:flex-end;align-self:safe flex-end");
    expect(anchor).toMatch(/box-sizing:content-box/);
    expect(anchor).not.toMatch(/box-sizing:border-box/);
    expect(body).toContain(">Go</a>");
    expect(head).toContain("align-self:flex-start!important");
  });

  it("raises and lowers text, writes titles, labels and a block's own direction", () => {
    const { body } = web(
      page([
        { type: "Text", props: { dir: "rtl" }, children: ["E=mc", { type: "Span", style: { verticalAlign: "super" }, children: ["2"] }] },
        { type: "Button", props: { href: "https://example.com", title: "Go", "aria-label": "Go to the shop" }, children: ["Go"] },
      ])
    );
    expect(body).toContain('<p dir="rtl" style="margin:0;text-align:right">E=mc<sup style="line-height:0">2</sup></p>');
    // A line height it sets, it keeps.
    const own = web(page([{ type: "Text", children: ["E=mc", { type: "Span", style: { verticalAlign: "super", lineHeight: 1.2 }, children: ["2"] }] }])).body;
    expect(own).toContain('E=mc<sup style="line-height:19.2px">2</sup>');
    // On phones too: of its size there.
    const phone = web(page([{ type: "Text", children: ["E=mc", { type: "Span", style: { verticalAlign: "sub", lineHeight: 1.5 }, mobile: { fontSize: 20 }, children: ["2"] }] }]));
    expect(phone.body).toContain("line-height:24px");
    expect(JSON.stringify(phone)).toContain("line-height:30px!important");
    // A font's own line height stays the font's.
    const normal = web(page([{ type: "Text", children: ["a", { type: "Span", style: { verticalAlign: "super", fontSize: 26, lineHeight: "normal" }, children: ["2"] }, { type: "Span", style: { verticalAlign: "sub", fontSize: 26 }, mobile: { lineHeight: "normal" }, children: ["3"] }] }]));
    expect(normal.body).toMatch(/<sup[^>]*line-height:normal[^>]*>2</);
    expect(JSON.stringify(normal)).toContain("line-height:normal!important");
    // A size relative to its text's has a line height of it, on phones too.
    const relative = web(page([{ type: "Text", children: ["a", { type: "Span", style: { verticalAlign: "super", fontSize: "1.5em", lineHeight: 1.2 }, mobile: { fontSize: "2em" }, children: ["4"] }] }]));
    expect(relative.body).toMatch(/<sup[^>]*font-size:1.5em[^>]*line-height:1.2[^>]*>4</);
    expect(JSON.stringify(relative)).toContain("line-height:1.2!important");
    expect(JSON.stringify(relative)).not.toContain("NaN");
    expect(body).toContain('<a href="https://example.com" title="Go" aria-label="Go to the shop" style=');
  });

  it("writes the plain-text version from the template", () => {
    const { text } = web(
      page([
        { type: "Heading", children: ["Welcome"] },
        { type: "Heading", props: { level: 3 }, children: ["Smaller"] },
        { type: "Text", children: ["Hi  ", { type: "MergeTag", props: { name: "name" } }, ",", { type: "LineBreak" }, "read ", { type: "Link", props: { href: "https://example.com/docs" }, children: ["the docs"] }, "."] },
        { type: "Row", children: [{ type: "Column", children: [{ type: "Image", props: { src: "https://example.com/a.png", alt: "Photo" } }] }, { type: "Column", children: [{ type: "Text", children: ["Beside"] }] }] },
        { type: "Divider" },
        { type: "Button", props: { href: "https://example.com" }, children: ["Get started"] },
        { type: "Link", props: { href: "https://example.com" }, children: ["https://example.com"] },
        { type: "Text", hidden: { mobile: true, desktop: true }, children: ["never shown"] },
      ])
    );
    expect(text).toBe("WELCOME\n\nSmaller\n\nHi {{name}},\nread the docs (https://example.com/docs).\n\n[Photo]\n\nBeside\n\n---\n\nGet started (https://example.com)\n\nhttps://example.com");
  });

  it("is the same every time for the same document", () => {
    const document = page([{ type: "Row", children: [{ type: "Column", hidden: { mobile: true } }] }]);
    expect(web(document).html).toBe(web(document).html);
  });

  it("writes a Layer as a grid of one cell, its children over each other, its Image covering it where it has a height", () => {
    const children = [
      { type: "Image", props: { src: { src: "https://example.com/hero.jpg", width: 1200, height: 600 }, alt: "Sea" } },
      { type: "Column", children: [{ type: "Text", children: ["Summer sale"] }] },
      { type: "Button", props: { href: "https://example.com" }, children: ["Shop"] },
    ];
    const { body } = web(page([{ type: "Layer", style: { height: 300, alignItems: "end", justifyItems: "center", borderRadius: 8 }, children }]));
    expect(body).toContain('style="display:grid;grid-template:minmax(0, 1fr) / minmax(0, 1fr);align-items:end;justify-items:center;overflow:hidden;height:300px;border-radius:8px"');
    expect(body).toMatch(/<img src="https:\/\/example.com\/hero.jpg" alt="Sea" width="600" style="grid-area:1 \/ 1;min-width:0;display:block;[^"]*;width:100%;height:100%;max-width:none;object-fit:cover">/);
    // What fills the width fills it; what has its own size sits where justifyItems says.
    expect(body).toContain('<div style="grid-area:1 / 1;min-width:0;justify-self:stretch;');
    expect(body).toMatch(/<a [^>]*style="grid-area:1 \/ 1;min-width:0;(?!justify-self)/);
  });

  it("writes an Svg as inline SVG, its shapes as SVG's, transparent paint as none, its title read out", () => {
    const { body, text } = web(
      page([
        {
          type: "Svg",
          props: { width: 120, height: 60, title: "Logo" },
          children: [
            { type: "Rect", props: { width: 120, height: 60, rx: 8 }, style: { fill: "#6366f1" } },
            { type: "Circle", props: { cx: 30, cy: 30, r: 20 }, style: { fill: "transparent", stroke: "#ffffff", strokeWidth: 4, opacity: 0.5 } },
            { type: "Path", props: { d: "M60 10 L100 10 L80 50 Z" } },
          ],
        },
      ])
    );
    expect(body).toContain(
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60" viewBox="0 0 120 60" role="img" aria-label="Logo" style="align-self:flex-start;display:block;flex:none">' +
        '<rect x="0" y="0" width="120" height="60" rx="8" fill="#6366f1"></rect>' +
        '<circle cx="30" cy="30" r="20" fill="none" stroke="#ffffff" stroke-width="4" opacity="0.5"></circle>' +
        '<path d="M60 10 L100 10 L80 50 Z" fill="#000000"></path></svg>'
    );
    expect(text).toBe("[Logo]");
  });

  it("hides an Svg's group where it's hidden, as it does a shape", () => {
    const shape = { type: "Rect", props: { width: 9, height: 9 } };
    const classesOf = (hidden: Record<string, boolean>) => {
      const { body } = web(page([{ type: "Svg", props: { width: 40, height: 40 }, children: [{ type: "G", hidden, children: [shape] }, { ...shape, hidden }] }]));
      return [/<g class="([^"]+)"/.exec(body)?.[1], /<\/g><rect[^>]* class="([^"]+)"/.exec(body)?.[1]];
    };
    for (const hidden of [{ mobile: true }, { desktop: true }] as Array<Record<string, boolean>>) {
      const [group, own] = classesOf(hidden);
      expect(group, JSON.stringify(hidden)).toBeDefined();
      expect(group, JSON.stringify(hidden)).toBe(own);
    }
  });

  it("writes an Svg's groups and transforms as SVG's, and each shape's and group's id, which CSS finds it by", () => {
    const { body } = web(
      page([
        {
          type: "Svg",
          props: { width: 100, height: 100 },
          children: [
            { type: "G", id: "jelly", props: { transform: "translate(50 50) rotate(90)" }, children: [{ type: "Rect", id: "bell", props: { width: 40, height: 20 }, style: { fill: "#ff0000" } }] },
            { type: "Rect", props: { width: 10, height: 10, transform: "translate(85 5)" } },
          ],
        },
      ])
    );
    expect(body).toContain(
      '<g id="jelly" transform="translate(50 50) rotate(90)"><rect id="bell" x="0" y="0" width="40" height="20" fill="#ff0000"></rect></g>' +
        '<rect x="0" y="0" width="10" height="10" transform="translate(85 5)" fill="#000000"></rect></svg>'
    );
    // Any way SVG spells one, kept in one spelling, which every output reads alike.
    const spelled = (transform: string) => /transform="([^"]*)"/.exec(web(page([{ type: "Svg", props: { width: 10, height: 10 }, children: [{ type: "Rect", props: { width: 5, height: 5, transform } }] }])).body)?.[1];
    expect(spelled("rotate(+9e1, 30 30)")).toBe("rotate(90 30 30)");
    expect(spelled("translate (30,\t10)  scale(.5)")).toBe("translate(30 10) scale(0.5)");
    expect(spelled("translate(30-4)")).toBe("translate(30 -4)");
    // A transform SVG doesn't take: refused where it's written, with the forms it takes.
    const wrong = validateTemplate(page([{ type: "Svg", props: { width: 10, height: 10 }, children: [{ type: "G", props: { transform: "rotate(45deg)" }, children: [] }] }]));
    expect(wrong.diagnostics.map((d) => [d.severity, d.path])).toEqual([["error", "root.children[0].children[0].props.transform"]]);
    expect(wrong.diagnostics[0]!.message).toContain("translate(x y), rotate(angle cx cy)");
  });

  it("writes a Canvas as a box of its size, its content laid out in it, what's past it cut", () => {
    const { body } = web({ root: { type: "Canvas", props: { width: 600, height: 315 }, style: { padding: 40, backgroundColor: "#0f172a" }, children: [{ type: "Text", children: ["Launch week"] }] } });
    expect(body).toMatch(/^<main style="width:600px;height:315px;overflow:hidden;[^"]*padding:40px;background-color:#0f172a/);
    expect(body).toContain(">Launch week<");
  });

  describe("a Document, as print HTML", () => {
    const text = (...children: unknown[]) => ({ type: "Text", children });
    const doc = (children: unknown[], props: Record<string, unknown> = {}) => ({ root: { type: "Document", props, children } });

    it("writes each page as a box of the paper's size, its margins as padding, with CSS's @page", () => {
      const { head, body } = web(doc([text("One"), { type: "PageBreak" }, text("Two")], { size: "Letter", orientation: "landscape", margin: [36, 48] }));
      expect(head).toContain("@page{size:Letter landscape;margin:0}");
      const pages = body.match(/<section class="elements-page" style="[^"]*"/g)!;
      expect(pages).toHaveLength(2);
      expect(pages[0]).toContain("width:1056px;height:816px;margin:0 auto;padding:36px 48px 36px 48px");
      // A break after each page but the last.
      expect(pages[0]).toContain("break-after:page");
      expect(pages[1]).not.toContain("break-after");
    });

    it("shows a page white on a screen where it sets no background, as its paper is, and prints it as it was", () => {
      const { head, body } = web(doc([text("One"), { type: "DocumentPage", style: { backgroundColor: "#f5f5f5" }, children: [text("Two")] }]));
      const screen = /@media screen\{(.*?\})\}/.exec(head)![1];
      expect(screen).toMatch(/\.elements-page\{background-color:#fff;/);
      // Only on a screen: nothing else in the stylesheet gives a page a background, so what's printed is unchanged.
      expect(head.replace(/@media screen\{.*?\}\}/, "")).not.toContain("elements-page");
      // A page's own background is in its style attribute, which the rule doesn't replace; a page without one has none there.
      const pages = body.match(/<section class="elements-page" style="[^"]*"/g)!;
      expect(pages[0]).not.toContain("background");
      expect(pages[1]).toContain("background-color:#f5f5f5");
      const own = web({ root: { type: "Document", style: { backgroundColor: "#0f172a" }, children: [text("One")] } });
      expect(own.body).toMatch(/<section class="elements-page" style="[^"]*background-color:#0f172a/);
    });

    it("puts its header and footer on every page, numbered, and its pages' content between them", () => {
      const { body, text: plain } = web(
        doc([
          { type: "PageHeader", children: [text("Acme")] },
          text("Cover"),
          { type: "PageBreak" },
          { type: "PageBreak" },
          { type: "DocumentPage", id: "appendix", style: { backgroundColor: "#f5f5f5" }, children: [text("Appendix")] },
          text("Back"),
          { type: "PageFooter", children: [text("Page ", { type: "PageNumber" }, " of ", { type: "PageNumber", props: { total: true } })] },
        ])
      );
      // Three pages: the cover, the given one, what follows it (an empty run between two breaks is no page).
      const pages = body.split("<section ").slice(1);
      expect(pages).toHaveLength(3);
      expect(pages.map((page) => [page.includes(">Acme<"), /Page 1 of 3|Page 2 of 3|Page 3 of 3/.exec(page)?.[0]])).toEqual([
        [true, "Page 1 of 3"],
        [true, "Page 2 of 3"],
        [true, "Page 3 of 3"],
      ]);
      expect(pages[1]).toMatch(/^id="appendix" class="elements-page" style="[^"]*background-color:#f5f5f5/);
      // The header comes before the content, the footer after it.
      expect(pages[0].indexOf(">Acme<")).toBeLessThan(pages[0].indexOf(">Cover<"));
      expect(pages[0].indexOf(">Cover<")).toBeLessThan(pages[0].indexOf("Page 1 of 3"));
      // Plain text: the pages' content, once (the header and footer are on every page).
      expect(plain).toBe("Cover\n\nAppendix\n\nBack");
    });

    it("says where a document's own components can't go", () => {
      const errors = (input: unknown) => {
        try {
          web(input);
          return [];
        } catch (error) {
          return (error as ElementsError).diagnostics.filter((d) => d.severity === "error").map((d) => [d.code, d.path]);
        }
      };
      expect(errors(page([text("p. ", { type: "PageNumber" })]))).toEqual([["document/page-number", "root.children[0].children[1]"]]);
      expect(errors(doc([{ type: "Column", children: [{ type: "PageBreak" }] }]))[0][1]).toBe("root.children[0].children[0]");
      expect(errors(doc([{ type: "DocumentPage", children: [{ type: "PageHeader", children: [] }] }]))[0][1]).toBe("root.children[0].children[0]");
    });

    it("says where a Menu looks too long for one line, which its PDF can't wrap (print HTML wraps it)", () => {
      const items = (count: number) => Array.from({ length: count }, (_, index) => ({ text: `Section ${index + 1}`, href: `https://example.com/${index}` }));
      const said = (count: number) => validateTemplate(doc([text("a"), { type: "Menu", props: { items: items(count), separator: "|" } }])).diagnostics.filter((d) => d.code === "pdf/unsupported").map((d) => d.path);
      expect(said(4)).toEqual([]);
      expect(said(12)).toEqual(["root.children[1]"]);
      expect(web(doc([{ type: "Menu", props: { items: items(12) } }])).body).toContain("flex-wrap:wrap");
    });
  });

  it("writes a Video as its player, 16:9, as wide as its place", () => {
    const { body } = web(page([{ type: "Video", props: { src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10", title: "Launch" }, style: { maxWidth: 400 } }]));
    expect(body).toContain(
      '<div style="align-self:flex-start;width:100%;max-width:400px"><div style="position:relative;height:0;padding-bottom:56.25%;overflow:hidden"><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" title="Launch" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen="" loading="lazy" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0"></iframe></div></div>'
    );
    expect(web(page([{ type: "Video", props: { src: "https://player.vimeo.com/video/76979871" } }])).body).toContain('src="https://player.vimeo.com/video/76979871"');
  });

  it("writes an Html block's markup as it is, in one div, with its id, classes and place in a Row on it", () => {
    const html = (extra: Record<string, unknown> = {}) => ({ type: "Html", props: { html: "<p>Sale</p>" }, ...extra });
    const { body } = web(page([html(), html({ id: "again", hidden: { mobile: true } }), { type: "Row", children: [html()] }]));
    expect(body).toMatch(/<main[^>]*><div><p>Sale<\/p><\/div><div id="again" class="[^"]+"><p>Sale<\/p><\/div>/);
    expect(body).toMatch(/<div style="[^"]*flex[^"]*"><p>Sale<\/p><\/div>/);
  });

  it("writes an Html block's markup as it is, and its text (or its markup's words) in the plain text", () => {
    const { body, text } = web(page([{ type: "Html", props: { html: "<p>Sale <b>now</b></p>" } }, { type: "Html", id: "own", props: { html: "<hr>", text: "Our own words" } }]));
    expect(body).toContain('<div><p>Sale <b>now</b></p></div><div id="own"><hr></div>');
    expect(text).toBe("Sale now\n\nOur own words");
  });

  it("closes what an Html block's markup leaves open at its end, so what follows isn't in it", () => {
    // In a Column, so that closing what the browser already closed would close the Column, and what follows it.
    const at = (markup: string) => web(page([{ type: "Column", id: "column", children: [{ type: "Html", id: "raw", props: { html: markup } }, { type: "Text", id: "after", children: ["After"] }] }])).body;
    const cases: Array<[string, string]> = [
      ['<b id="in">open', '<b id="in">open</b>'],
      ["<div><table><tr><td>cell", "<div><table><tr><td>cell</table></div>"],
      ["<!-- a note", "<!-- a note-->"],
      ["<style>p { color: red }", "<style>p { color: red }</style>"],
      ['Text <b class="x', "Text "],
      ["<a href=/x title=it's>link", "<a href=/x title=it's>link</a>"],
      // What the browser closes itself, and what's open in it, isn't closed again: a list item's end tag, the next
      // item or cell, a comment's `--!>`, an HTML tag in an SVG.
      ["<ul><li><div>hello</li>", "<ul><li><div>hello</li></ul>"],
      ["<ul><li><div>a<li>b", "<ul><li><div>a<li>b</ul>"],
      ["<table><tr><td><div>a<td>b", "<table><tr><td><div>a<td>b</table>"],
      ["<table><tr><td>a<tr><td><div>b", "<table><tr><td>a<tr><td><div>b</div></table>"],
      ["<!-- a --!><b>x", "<!-- a --!><b>x</b>"],
      ["<svg><g><div>x", "<svg><g><div>x</div>"],
      // A button closes the button it's in, a select ignores a div, and a desc in MathML holds no HTML.
      ["<button><svg><div/><button>Label", "<button><svg><div/><button>Label</button>"],
      ["<select><option>a<div>b", "<select><option>a<div>b</select>"],
      ["<math><desc><div>x", "<math><desc><div>x</div>"],
      // A link or bold closed with what it's in, which the browser opens again around what follows, until its end tag
      // (but not past a cell it was opened in, nor for an SVG's link).
      ['<p><a href="https://example.org">Offer</p>', '<p><a href="https://example.org">Offer</p></a>'],
      ["<div><b>Bold</div>", "<div><b>Bold</div></b>"],
      ["<p><b><i>x</p>More", "<p><b><i>x</p>More</i></b>"],
      ["<p><b>x</p><div>y", "<p><b>x</p><div>y</div></b>"],
      ["<table><tr><td><b>x</td><td><i>y</table><p><u>z</p>", "<table><tr><td><b>x</td><td><i>y</table><p><u>z</p></u>"],
      // One opened before a cell or an object left open, which closing it doesn't forget.
      ["<p><b>x</p><table><tr><td>y", "<p><b>x</p><table><tr><td>y</table></b>"],
      ["<p><b>x</p><table><tr><td><b>y", "<p><b>x</p><table><tr><td><b>y</b></table></b>"],
      ["<p><i>x</p><object>y", "<p><i>x</p><object>y</object></i>"],
      ["<p><a>x<svg><a>y</a></svg></p>", "<p><a>x<svg><a>y</a></svg></p></a>"],
    ];
    for (const [markup, written] of cases) {
      const body = at(markup);
      expect(body).toContain(`<div id="raw">${written}</div>`);
      const document = new JSDOM(body).window.document;
      const after = document.getElementById("after");
      expect([markup, document.getElementById("raw")?.parentElement?.id, after?.parentElement?.id]).toEqual([markup, "column", "column"]);
      expect(after!.innerHTML).toBe("After");
      expect([markup, after!.closest("a, b, i, u")]).toEqual([markup, null]);
    }
    // Markup with nothing left open is written as it is: what HTML closes itself (a paragraph, a list item, a cell),
    // void and self-closed elements, empty comments, a quote in a quoted value, a quote in an unquoted one, a
    // heading's end tag past MathML, a select in a select, a textarea's text that only looks like its end tag, and a
    // link or bold closed by its own end tag, or opened in a cell or an object, which the browser forgets with it.
    // So is markup with a stray end tag that closes what holds the block: closing more wouldn't put it back.
    for (const markup of ["<p>One<p>Two<br>", "<ul><li>A<li>B</ul>", "<table><tr><td>A<td>B</table>", '<svg width="1" height="1"><path d="M0 0"/></svg>', "<!--> <b>bold</b>", '<a title="it\'s">x</a>', '<div data-x=abc=">Hello</div>', "<h1><div><math><desc></h2>", "<select><a><div/><select>", '<textarea>Hello</textarea x=">World</textarea>', "</div><div><pre>x", "<p><a>x</a></p>", "<table><tr><td><b>x</table>", "<table><tr><td><b>x<td>y</td></table>", "<object><b>x</object>"]) {
      expect(at(markup)).toContain(`<div id="raw">${markup}</div>`);
    }
  });

  it("writes an Html block's markup as it is where a service's logic chooses what's kept of it", () => {
    const at = (markup: string) => web(page([{ type: "Html", id: "raw", props: { html: markup } }])).body;
    const logic = [
      '{% if vip %}<table class="gold">{% else %}<table>{% endif %}<tr><td>Hi</td></tr></table>',
      '{{#if vip}}<div class="gold">{{else}}<div>{{/if}}Hi</div>',
      '<% if (vip) { %><div class="gold"><% } else { %><div><% } %>Hi</div>',
      '*|IF:VIP|*<div class="gold">*|ELSE:|*<div>*|END:IF|*Hi</div>',
      '%%[ IF @vip THEN ]%%<div class="gold">%%[ ELSE ]%%<div>%%[ ENDIF ]%%Hi</div>',
      '#if($vip)<div class="gold">#else<div>#end Hi</div>',
      // No list could name them all: a sign of a service's, or a tag HTML doesn't have, is enough.
      '{if $vip}<div class="gold">{else}<div>{/if}Hi</div>',
      '<#if vip><div class="gold"><#else><div></#if>Hi</div>',
      '%IF $VIP=1%<div class="gold">%ELSE%<div>%/IF%Hi</div>',
      '<?php if ($vip): ?><div class="gold"><?php else: ?><div><?php endif; ?>Hi</div>',
      '<cfif vip><div class="gold"><cfelse><div></cfif>Hi</div>',
      '[vip]<div class="gold">[/vip][new]<div>[/new]Hi</div>',
      '@if (vip)<div class="gold">@else<div>@endif Hi</div>',
      '<!-- IF vip --><div class="gold"><!-- ELSE --><div><!-- ENDIF -->Hi</div>',
      // Outlook's own comment, which ends in another block.
      "<!--[if mso]><table><tr><td>",
      // A `<` in a condition starts no tag, and a tag's name can be a value.
      "{% if spent <limit %}You have credit left{% endif %}",
      "<h{{level}}>Hi</h{{level}}>",
      "<div>Hi</{{tag}}>",
      "«IF vip»<table>",
      "#foreach ($a in $b)<table>",
      "<svg><style>.a{fill:red}</style>{% if vip %}<g>",
    ];
    for (const markup of logic) expect(at(markup)).toContain(`<div id="raw">${markup}</div>`);
    // A value it fills in is text: what's open around it is closed.
    for (const value of ["{{name}}", "{{end_date}}", "{{endpoint}}", "<%= else_text %>", "*|DATE:Y|*", "%FIRSTNAME%", '{{ user.name | default: "you" }}', "{{{body}}}", "<%= name %>", "*|FNAME|*"]) {
      expect(at(`<b title="${value.replace(/"/g, "'")}">Hi ${value}`)).toContain(`Hi ${value}</b></div>`);
    }
    // So are typographic quotes and dashes, letters and emoji before such a word, a handle before a parenthesis, and an SVG's styles.
    for (const text of ["“If you want”", "Act now—if you want", "anschließend", "🎉End of season", "Follow @acme (official)", "20%OFF", "<svg><style>.a{fill:red}</style><rect/></svg>"]) expect(at(`<b>${text}`)).toContain(`<b>${text}</b>`);
    // One in a comment doesn't end it, whatever follows it.
    expect(at("<!--[if mso]><div style=width:{{w}}><table><tr><td><![endif]-->Hi")).toContain("<![endif]-->Hi</div>");
    expect(at("<!-- <{{email}}> <div>foo")).toContain("<!-- <{{email}}> <div>foo--></div>");
    // So are the signs and words of plain text, a style sheet's braces and Outlook's own comment.
    for (const plain of ["50% off, or 20% if you order", "$5, #1 [Sale] a@b.co (me) &nbsp;if", '<a href="/a%20b%2Fc?a=1#top" style="color:#fff;text-align:end">x</a>', "<style>.a{color:red}@media (max-width:9px){.b{color:red}}</style>", "<!--[if mso]><style>td{color:red}</style><![endif]-->", "<!-- end header -->"]) {
      expect(at(`<b>${plain}`)).toContain(`${plain}</b></div>`);
    }
  });

  it("writes an end tag's start at the end of an Html block's markup as text, so what's open is closed", () => {
    const body = web(page([{ type: "Html", id: "raw", props: { html: "<b>hi</" } }])).body;
    expect(body).toContain('<div id="raw"><b>hi&lt;/</b></div>');
  });

  it("closes deeply nested Html markup in a time that goes by its length", () => {
    // Each took seconds when every tag was looked for in all that's open. (The limit is far above what they take.)
    const time = (markup: string) => {
      const start = performance.now();
      web(page([{ type: "Html", props: { html: markup } }]));
      return performance.now() - start;
    };
    for (const nested of ["<table><tr><td>", "<div>", "<b>", "<ul><li>"]) expect([nested, time(nested.repeat(10000)) < 1000]).toEqual([nested, true]);
    // An element that opened and closed before it, or that isn't there to close, makes it no slower.
    for (const before of ["<p></p>", "<table><td></td></table>", "<select></select>"]) expect([before, time(before + "<div>".repeat(40000)) < 1000]).toEqual([before, true]);
    expect(time("<a>".repeat(40000) + "</b>".repeat(40000))).toBeLessThan(1000);
  });

  it("writes a Row's direction and a line height of the font's own", () => {
    const { body } = web(page([
      { type: "Row", props: { dir: "ltr" }, children: [{ type: "Text", children: ["A"] }] },
      { type: "Text", style: { lineHeight: "normal" }, children: ["B"] },
    ]));
    expect(body).toMatch(/<div class="\w+" dir="ltr" style="display:flex/);
    expect(body).toContain("line-height:normal");
  });

  it("leaves out a text's color where it's the same as what's around it", () => {
    const words = (color: string) => web(page([{ type: "Text", style: { color }, children: ["A"] }], { style: { color: "#000000" } } as never)).body;
    expect(words("#000000")).toContain('<p style="margin:0">A</p>');
    expect(words("#ff0000")).toContain('<p style="margin:0;color:#f00">A</p>');
  });

  it("places an Image on phones", () => {
    const { head } = web(page([{ type: "Image", props: { src: "https://example.com/a.png" }, style: { width: 100 }, mobile: { alignSelf: "end" } }]));
    expect(head).toContain("align-self:flex-end!important");
  });
});

describe("a Span's run styles", () => {
  it("writes a size in em or % as it's given, so it follows its text's phone size; and a shadow, more attributes and pre-wrap", () => {
    const { body, head, diagnostics } = web(
      page([
        {
          type: "Text",
          style: { fontSize: 16 },
          mobile: { fontSize: 20 },
          children: [
            { type: "Span", props: { attrs: { class: "brand", "data-foo": "bar" } }, style: { fontSize: "1.5em", textShadow: "1px 1px 2px #000" }, children: ["big"] },
            { type: "Span", style: { fontSize: "150%", whiteSpace: "pre-wrap" }, mobile: { fontSize: "2em" }, children: [" a  b\nc"] },
          ],
        },
      ])
    );
    expect(diagnostics).toEqual([]);
    expect(body).toContain('<span class="brand" data-foo="bar" style="font-size:1.5em;text-shadow:1px 1px 2px #000">big</span>');
    expect(body).toMatch(/<span class="(\w+)" style="font-size:150%;white-space:pre-wrap"> a {2}b\nc<\/span>/);
    const own = /<span class="(\w+)" style="font-size:150%/.exec(body)![1];
    expect(head).toContain(`.${own}{font-size:2em!important}`);
  });
});

describe("a TableCell holding Text, Heading and List blocks", () => {
  it("writes them in a column with its gap inside the cell, the cell's text styles carried down to them", () => {
    const cell = { type: "TableCell", style: { gap: 8, fontSize: 14 }, children: [{ type: "Heading", props: { level: 3 }, children: ["Head"] }, { type: "Text", style: { textAlign: "center" }, children: ["P2"] }] };
    for (const root of ["Page", "Document"]) {
      const { body, diagnostics } = web({ root: { type: root, children: [{ type: "Table", children: [{ type: "TableRow", children: [cell, { type: "TableCell", children: ["Words"] }] }] }] } });
      expect(diagnostics.filter((d) => d.severity !== "info")).toEqual([]);
      expect(body).toMatch(/<td style="box-sizing:border-box;padding:0;vertical-align:top;font-size:14px"><div style="display:flex;flex-direction:column;gap:8px"><h3 [^>]*>Head<\/h3><p style="margin:0;text-align:center">P2<\/p><\/div><\/td><td [^>]*>Words<\/td>/);
    }
  });
});

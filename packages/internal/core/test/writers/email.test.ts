import { JSDOM } from "jsdom";
import { renderTemplate, validateTemplate } from "../../src/writers";

const email = (children: unknown[], extra: Record<string, unknown> = {}) => ({ root: { type: "Email", props: { width: 600 }, children, ...extra } });
const render = (input: unknown, options: Record<string, unknown> = {}) => renderTemplate(input, options);

/** Classic Outlook's table of the content's width, around each run of content. */
const OUTLOOK_WIDTH = (width = 600) => `<!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${width}" align="center"><tr><td><![endif]-->`;
const OUTLOOK_WIDTH_END = "<!--[if mso]></td></tr></table><![endif]-->";

/** What's inside Outlook's conditional comments, and the HTML everyone else reads. */
const outlookOnly = (html: string) => [...html.matchAll(/<!--\[if mso\]>([\s\S]*?)<!\[endif\]-->/g)].map((m) => m[1]).join("");
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const notOutlook = (html: string) => html.replace(/<!--\[if mso\]>[\s\S]*?<!\[endif\]-->/g, "");

describe("email HTML", () => {
  it("keeps an Image's proportions where it's narrowed: on phones, and in px on desktop, for Outlook too", () => {
    const image = (style: Record<string, unknown>) => ({ type: "Image", props: { src: "https://example.com/a.png", alt: "" }, style });
    const of = (node: unknown) => {
      const { head, body } = render(email([node]));
      const tag = body.match(/<img[^>]*>/)![0];
      const name = tag.match(/class="([^"]*)"/)?.[1];
      return { tag, phone: name && head.match(new RegExp(`\\.${name}\\{([^}]*)\\}`))?.[1] };
    };
    const inText = (child: unknown) => ({ type: "Text", children: [child] });
    const linked = (child: unknown) => ({ type: "Link", props: { href: "https://example.com" }, children: [child] });
    for (const wrap of [(x: unknown) => x, inText, linked, (x: unknown) => inText(linked(x))]) {
      const both = of(wrap(image({ width: 480, height: 240 })));
      expect(both.tag).toMatch(/ width="480" height="240".*max-width:480px;height:240px/);
      expect(both.phone).toBe("height:auto!important");
      const wide = of(wrap(image({ width: 900, height: 450 })));
      expect(wide.tag).toMatch(/ width="600" height="300".*height:300px/);
      expect(wide.phone).toBe("height:auto!important");
      expect(of(wrap(image({ width: 100, height: 50 }))).phone).toBeUndefined();
      expect(of(wrap(image({ height: 240 }))).tag).toMatch(/ height="240".*max-width:100%;height:auto;max-height:240px/);
      expect(of(wrap(image({ height: 16 }))).phone).toBeUndefined();
    }
  });

  it("leaves an Image's size as given where it has the room, and fits it to the room it's laid out in", () => {
    const image = (style: Record<string, unknown>) => ({ type: "Image", props: { src: "https://example.com/a.png", alt: "" }, style });
    const tags = (node: unknown) => render(email([node])).body.match(/<img[^>]*>/g)!;
    // It fits the narrowest phone: no rule changes its height.
    expect(tags(image({ width: 300, height: 50 }))[0]).not.toContain("class=");
    // The border is around the Section's band, so the Image has its whole width inside.
    expect(tags({ type: "Section", style: { border: "60px solid #cccccc" }, children: [image({ width: 560, height: 280 })] })[0]).toContain('width="560" height="280"');
    // A maximum in % narrows it, in proportion.
    expect(tags(image({ width: 900, maxWidth: "50%", height: 450 }))[0]).toContain('width="300" height="150"');
    // In a Row, its place there is its room.
    const row = tags({ type: "Row", children: [image({ width: 900, height: 450 }), image({ width: 300, height: 150 })] });
    expect(row[0]).toContain('width="450" height="225"');
    expect(row[1]).toContain('width="150" height="75"');
    // A table's columns are as wide as it lays them out, whatever width their cells are given.
    const cell = (child: unknown) => ({ type: "TableCell", style: { width: 100 }, children: [child] });
    expect(tags({ type: "Table", children: [{ type: "TableRow", children: [cell(image({ width: 280, height: 140 })), cell("b")] }] })[0]).toContain('width="280" height="140"');
    // A column whose width isn't known still has its maximum.
    const column = { type: "Column", style: { flex: "none", maxWidth: 200 }, children: [image({ width: 280, height: 140 })] };
    expect(tags({ type: "Row", children: [column, { type: "Text", children: ["b"] }] })[0]).toContain('width="200" height="100"');
    // Only the windows that narrow it: 40px of padding each side leave 300px in one of 380px.
    const { html } = render(email([{ type: "Section", style: { padding: 40 }, children: [image({ width: 300, height: 150 })] }]));
    expect(html).toMatch(/@media \(max-width: 379px\)\{\.\w+\{height:auto!important\}\}/);
    // A border takes its part of a narrow window; a column or a phone width may leave less than can be told: every phone.
    const phone = (node: unknown) => /height:auto!important\}/.test(render(email([node])).head);
    const small = image({ width: 300, height: 150 });
    expect(phone({ type: "Section", style: { border: "40px solid #cccccc" }, children: [small] })).toBe(true);
    expect(phone({ type: "Column", mobile: { width: 160 }, children: [small] })).toBe(true);
    expect(phone({ type: "Row", children: [{ type: "Column", children: [small] }, { type: "Text", children: ["b"] }] })).toBe(true);
    expect(phone({ type: "Section", children: [small] })).toBe(false);
  });

  it("keeps the proportions of an Image with a height alone, in every window", () => {
    const image = (style: Record<string, unknown>, file: Record<string, unknown> = {}) => ({ type: "Image", props: { src: { src: "https://example.com/a.png", ...file }, alt: "" }, style });
    const file = { width: 800, height: 400 };
    const tag = (node: unknown) => render(email([node])).body.match(/<img[^>]*>/)![0];
    const text = (child: unknown) => ({ type: "Text", style: { padding: 10 }, children: [child] });
    const linked = (child: unknown) => ({ type: "Link", props: { href: "https://example.com" }, children: [child] });
    const beside = (child: unknown) => ({ type: "Row", children: [child, { type: "Text", children: ["b"] }] });
    const column = (child: unknown) => beside({ type: "Column", children: [child] });
    const table = (child: unknown) => ({ type: "Table", children: [{ type: "TableRow", children: [{ type: "TableCell", children: [child] }, { type: "TableCell", children: ["b"] }] }] });
    for (const wrap of [(x: unknown) => column(text(x)), (x: unknown) => column(text(linked(x))), column, beside, table, text]) {
      // Its file's size isn't known: its height is its maximum, and it has no width to be stretched to.
      const unknown = tag(wrap(image({ height: 240 })));
      expect(unknown).toMatch(/ height="240".*max-width:100%;height:auto;max-height:240px/);
      expect(unknown).not.toMatch(/ width="|[";]width:/);
      // Where it's known, it's as wide as its height makes it, not as its file or its cell.
      expect(tag(wrap(image({ height: 24 }, file)))).toMatch(/ width="48" height="24".*max-width:48px;height:24px/);
    }
    expect(tag(column(text(image({ height: 240 }, file))))).toContain('width="280" height="140"');
    // With room for it however wide it is, its height is as given.
    expect(tag(column(text(image({ height: 24 }))))).toContain("max-width:100%;height:24px");
    // A maximum of its own, and on a phone that's narrower, all of its cell.
    expect(tag(text(image({ height: 240, maxWidth: 200 })))).toContain("max-width:200px;height:auto;max-height:240px");
    expect(tag(text(image({ height: 240, maxWidth: 200 })))).not.toContain("class=");
    // (400px, and 20px of padding around it.)
    expect(render(email([text(image({ height: 240, maxWidth: 400 }))])).head).toMatch(/@media \(max-width: 419px\)\{img\.\w+\{max-width:100%!important\}\}/);
    expect(render(email([table(image({ height: 240, maxWidth: 200 }))])).head).toContain("{max-width:100%!important;max-width:min(200px,100%)!important}");
    expect(render(email([text(image({ height: 240, maxWidth: "50%" }))])).head).toContain("{max-width:50%!important}");
    expect(tag(text(image({ height: 240, maxWidth: 200 }, file)))).toContain('width="200" height="100"');
    // A phone width of its own, wider than it is on desktop, isn't held to its height there; its border takes its part of the room.
    const phone = render(email([beside({ ...image({ height: 240 }, file), mobile: { width: 400 } })])).head;
    expect(phone).toContain("height:auto!important");
    expect(phone).not.toContain("max-height:150px");
    expect(tag(column(image({ height: 240, border: "10px solid #cccccc" }, file)))).toContain('width="280" height="140"');
    expect(tag(column(image({ height: 240, border: "10px solid #cccccc" })))).toContain("max-width:100%;box-sizing:border-box;height:auto;max-height:260px");
    const wide = render(email([beside({ ...image({ height: 240 }), mobile: { width: 400 } })])).head;
    expect(wide).toMatch(/\{max-width:400px!important;width:100%!important;height:auto!important;max-height:none!important\}/);
    expect(render(email([beside({ ...image({ height: 240 }), mobile: { maxWidth: 350 } })])).head).toMatch(/@media \(max-width: 349px\)\{img\.\w+\{max-width:100%!important\}\}/);
    // One of 250px fits in the narrowest phone, stacked too. A border of style none draws nothing.
    expect(render(email([beside(image({ height: 240, maxWidth: 250 }))])).head).not.toContain("{img.");
    expect(tag(image({ height: 100, border: { bottom: { width: 40, style: "none", color: "#000000" } } }, file))).toContain("max-width:200px;height:100px");
    // A border the box around it has only on phones takes its part of the room there.
    const bordered = { type: "Section", mobile: { border: "40px solid #cccccc" }, children: [{ ...image({ height: 240 }), mobile: { maxWidth: 350 } }] };
    expect(render(email([bordered])).head).toMatch(/@media \(max-width: 429px\)\{img\.\w+\{max-width:100%!important\}\}/);
  });

  it("draws an Image with a height alone at its desktop maximum in every window wider than a phone, whatever its maximum on phones", () => {
    const image = { type: "Image", props: { src: "https://x.test/a.png" }, style: { height: 240, maxWidth: 100 }, mobile: { maxWidth: 600 } };
    const cell = (children: unknown[]) => ({ type: "Column", style: { width: "50%" }, mobile: { padding: 40 }, children });
    const { head } = render(email([{ type: "Row", children: [cell([image]), cell([{ type: "Text", children: ["b"] }])] } as never]));
    expect(head).toContain("{max-width:600px!important;max-width:100%!important}");
    expect([...head.matchAll(/@media \(max-width: (\d+)px\)/g)].map((match) => match[1])).toEqual(["620"]);
  });

  it("keeps an Image with a height alone within its maximum in a stacked Row's column on phones", () => {
    const image = (style: Record<string, unknown>, mobile?: Record<string, unknown>) => ({ type: "Image", props: { src: "https://example.com/a.png", alt: "" }, style: { height: 240, ...style }, mobile });
    const column = (child: unknown, style: Record<string, unknown> = {}) => render(email([{ type: "Row", children: [{ type: "Column", style, children: [child] }, { type: "Text", children: ["b"] }] }])).head;
    // Its own maximum fits in every phone, so none is told to let it fill its cell.
    for (const child of [image({ maxWidth: 150 }), image({}, { maxWidth: 150 })]) expect(column(child)).not.toContain("{img.");
    // One that doesn't fit is all of its cell from where it doesn't: 300px, and 40px of padding around it.
    expect(column(image({}, { maxWidth: 300 }), { padding: 20 })).toMatch(/@media \(max-width: 339px\)\{img\.\w+\{max-width:100%!important\}\}/);
    // Where the room on phones can't be told (a cell's, a Row's that doesn't stack), it's its maximum or all of its
    // cell, whichever is less; a client without `min()` keeps the second.
    const held = (width: number) => `max-width:100%!important;max-width:min(${width}px,100%)!important`;
    const cell = (child: unknown) => ({ type: "TableCell", children: [child] });
    const table = (child: unknown) => render(email([{ type: "Table", children: [{ type: "TableRow", children: [cell(child), cell("b"), cell("c"), cell("d")] }] }])).head;
    expect(table(image({}, { maxWidth: 90 }))).toContain(held(90));
    expect(table(image({ maxWidth: 90 }))).toContain(held(90));
    // Also where it's under half its room on desktop: two of these and their padding are wider than a phone.
    const padded = { type: "Column", style: { padding: 40 }, children: [image({ maxWidth: 110 })] };
    expect(render(email([{ type: "Row", props: { stackOnMobile: false }, children: [padded, padded] }])).head).toContain(held(110));
    expect(render(email([{ type: "Column", style: { width: 600 }, mobile: { width: 150 }, children: [image({ maxWidth: 250 })] }])).head).toContain(held(250));
    expect(render(email([{ type: "Row", props: { stackOnMobile: false }, children: [{ type: "Column", children: [image({ border: "5px solid #000000" }, { maxWidth: 160 })] }, { type: "Text", children: ["b"] }] }])).head).toContain(held(170));
    // Wider than its column on desktop (300px), it's all of its maximum where the column is as wide as the phone.
    expect(column(image({ maxWidth: 400 }))).toContain("max-width:400px!important");
  });

  it("holds an Image with a height alone to its phone width and its phone maximum, whichever is less", () => {
    const phone = (mobile: Record<string, unknown>) => render(email([{ type: "Image", props: { src: "https://example.com/a.png", alt: "" }, style: { height: 240 }, mobile }])).head;
    expect(phone({ width: 120, maxWidth: 200 })).toContain("width:100%!important;max-width:120px!important");
    expect(phone({ width: 400, maxWidth: 200 })).toContain("width:100%!important;max-width:200px!important");
    // A share of its cell stays its width, under the maximum.
    const share = phone({ width: "50%", maxWidth: 200 });
    expect(share).toContain("width:50%!important");
    expect(share).not.toContain("width:100%!important");
  });

  it("takes nothing from an Image's room for a border of style none on what it's in", () => {
    const inside = (style: string) => render(email([{ type: "Column", style: { border: `20px ${style} #cccccc` }, children: [{ type: "Image", props: { src: "https://example.com/a.png", alt: "" }, style: { width: 600, height: 300 } }] }])).body;
    expect(inside("none")).toContain('width="600" height="300"');
    expect(inside("solid")).toContain('width="560" height="280"');
  });

  it("gives a List's markers their item's phone size and line, so they don't keep its rows as tall as on desktop", () => {
    const list = { type: "List", style: { fontSize: 32, lineHeight: 1.5 }, mobile: { fontSize: 16, textAlign: "center" }, children: [{ type: "ListItem", children: ["a"] }, { type: "ListItem", style: { fontSize: 20 }, children: ["b"] }] };
    const { head, body } = render(email([list]));
    const markers = [...body.matchAll(/<td aria-hidden="true"[^>]*>/g)].map(([tag]) => tag.match(/class="([^" ]*)/)?.[1]).map((name) => name && head.match(new RegExp(`\\.${name}\\{([^}]*)\\}`))?.[1]);
    expect(markers).toEqual(["font-size:16px!important;line-height:24px!important", undefined]);
  });

  it("writes the shell: Outlook's settings, the preview text, the language and background kept where Gmail drops them", () => {
    const { html, head, body, bodyStyle } = render(
      email([{ type: "Text", children: ["Hi"] }], { props: { width: 600, title: "A & B", lang: "ar", dir: "rtl", previewText: "Your <order>" }, style: { backgroundColor: "#eeeeee" } })
    );
    expect(html.startsWith('<!DOCTYPE HTML PUBLIC "-//W3C//DTD XHTML 1.0 Transitional //EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><html lang="ar" dir="rtl" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head>')).toBe(true);
    expect(head).toContain("<o:PixelsPerInch>96</o:PixelsPerInch>");
    expect(head).toContain('<meta name="x-apple-disable-message-reformatting">');
    expect(head).toContain('<!--[if !mso]><!--><meta http-equiv="X-UA-Compatible" content="IE=edge"><!--<![endif]-->');
    expect(head).toContain("table,td{mso-table-lspace:0pt;mso-table-rspace:0pt;border-collapse:collapse}");
    expect(head).toContain("<title>A &amp; B</title>");
    expect(bodyStyle).toBe("margin:0;padding:0;-webkit-text-size-adjust:100%;background-color:#eee");
    expect(body.startsWith('<div style="display:none;max-height:0;overflow:hidden;mso-hide:all" aria-hidden="true" data-skip-in-text="true">Your &lt;order&gt;&#847;')).toBe(true);
    expect(body).toContain('<div role="article" aria-roledescription="email" aria-label="A &amp; B" lang="ar" dir="rtl" style="background-color:#eee;overflow-wrap:break-word;word-break:break-word">');
    expect(body).toContain('<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#eeeeee" style="background-color:#eee">');
  });

  it("stacks content at the content width, a row each, the gap as padding, text styles on the text", () => {
    const { body } = render(
      email(
        [
          { type: "Heading", props: { level: 2 }, children: ["Welcome"] },
          { type: "Text", style: { fontSize: 14 }, children: ["Hello"] },
        ],
        { style: { gap: 16 } }
      )
    );
    expect(body).toContain(
      `<td align="center">${OUTLOOK_WIDTH()}<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px">` +
        '<tr><td style="padding-bottom:16px"><h2 style="margin:0;color:#000;font-family:Arial, Helvetica, sans-serif;font-size:24px;font-weight:700;line-height:30px;mso-line-height-rule:exactly;text-align:left">Welcome</h2></td></tr>' +
        '<tr><td><p style="margin:0;color:#000;font-family:Arial, Helvetica, sans-serif;font-size:14px;line-height:21px;mso-line-height-rule:exactly;text-align:left">Hello</p></td></tr></table>' +
        `${OUTLOOK_WIDTH_END}</td>`
    );
  });

  it("puts a box (padding, background, border, a width) on a table around its content, as Word has none on divs and paragraphs", () => {
    const { body, diagnostics } = render(email([{ type: "Text", style: { padding: [8, 12], backgroundColor: "#ffeecc", maxWidth: 300, borderRadius: 6 }, children: ["Boxed"] }]));
    expect(body).toContain(
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:300px;border-collapse:separate"><tr><td bgcolor="#ffeecc" style="padding:8px 12px;background-color:#fec;border-radius:6px"><p style="margin:0;'
    );
    // Classic Outlook's square corners are the email-clients plugin's to say, not core's.
    expect(diagnostics).toEqual([]);
  });

  it("lays out a Row as fluid hybrid: Outlook's table in conditional comments, inline-blocks of the resolver's widths for the rest", () => {
    const { body, head } = render(
      email([
        {
          type: "Row",
          id: "cols",
          style: { gap: 20, alignItems: "center" },
          children: [
            { type: "Column", style: { width: "40%" }, children: [{ type: "Text", children: ["a"] }] },
            { type: "Column", style: { flex: 2 }, children: [{ type: "Text", children: ["b"] }] },
            { type: "Image", props: { src: { src: "https://example.com/a.png", width: 80 } }, style: { flex: "none" } },
          ],
        },
      ])
    );
    // 600 less two 20px gaps: 240 for 40%, then 80 for the image, 240 left for the flex child.
    expect(outlookOnly(body)).toBe(
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" align="center"><tr><td>' +
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td width="240" valign="middle" style="width:240px">' +
        '</td><td width="20" style="width:20px"></td><td width="240" valign="middle" style="width:240px">' +
        '</td><td width="20" style="width:20px"></td><td width="80" valign="middle" style="width:80px">' +
        "</td></tr></table></td></tr></table>"
    );
    const others = notOutlook(body);
    expect(others.match(/<div style="display:inline-block;vertical-align:middle;width:100%;max-width:(\d+)px;font-size:16px">/g)).toHaveLength(3);
    expect(others).toContain("max-width:240px");
    expect(others).toContain("max-width:80px");
    // Spacers between them, only outside Outlook, as tall as the gap on phones.
    const spacer = /<!--\[if !mso\]><!--><div class="(e[0-9a-z]{5})" style="display:inline-block;width:20px"><\/div><!--<!\[endif\]-->/.exec(body);
    expect(spacer).not.toBeNull();
    expect(head).toContain(`.${spacer![1]}{height:20px!important}`);
    // On phones every child takes the whole width.
    const stack = /<td class="(e[0-9a-z]{5})" style="font-size:0">/.exec(body)![1];
    expect(head).toContain(`.${stack}>div{width:100%!important;max-width:100%!important}`);
    expect(body).toContain('<table id="cols" role="presentation"');
  });

  it("keeps a Row that doesn't stack on phones as a table row", () => {
    const { body, head } = render(email([{ type: "Row", props: { stackOnMobile: false }, style: { gap: 10 }, children: [{ type: "Column", children: [] }, { type: "Column", children: [] }] }]));
    // Each cell its width; on phones its share of the width as flexbox gives it, the gap its padding (half on each
    // side of it), and the gap's cell hidden.
    const [, first, gap, second] = /<tr><td width="295" valign="top" class="(e[0-9a-z]{5})" style="width:295px">.*?<td class="(e[0-9a-z]{5})" width="10" style="width:10px"><\/td><td width="295" valign="top" class="(e[0-9a-z]{5})" style="width:295px">/.exec(body)!;
    expect(head).toContain(`.${first}{width:50%!important;padding-right:5px!important;box-sizing:border-box!important}`);
    expect(head).toContain(`.${second}{width:50%!important;padding-left:5px!important;box-sizing:border-box!important}`);
    expect(head).toContain(`.${gap}{display:none!important}`);
    expect(outlookOnly(body)).toBe('<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" align="center"><tr><td></td></tr></table>');
  });

  it("keeps a link's class of its own beside its hiding and hover classes", () => {
    const { head, body } = render(email([{ type: "Text", children: [{ type: "Link", props: { href: "https://example.com", attrs: { class: "cta" } }, hover: { color: "#00ff00" }, hidden: { mobile: true }, children: ["Go"] }] }]));
    const classes = /<a [^>]*class="([^"]+)"/.exec(body)![1].split(" ");
    expect(classes).toContain("cta");
    expect(classes.filter((name) => head.includes(`.${name}:hover,.${name}:focus-visible{color:#0f0!important}`))).toHaveLength(1);
    expect(classes.filter((name) => head.includes(`.${name}{display:none!important}`))).toHaveLength(1);
  });

  it("writes a button as a table: its colors on the cell, its padding on the link and as Outlook's cell padding", () => {
    const { body, head } = render(
      email([
        { type: "Button", props: { href: "https://example.com" }, hover: { backgroundColor: "#000000", color: "#ffffff" }, children: ["Go"] },
        { type: "Button", props: { href: "https://example.com" }, style: { width: 200 }, children: ["Wide"] },
      ])
    );
    expect(body).toMatch(
      /<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td align="center" bgcolor="#0879a1" class="(e[0-9a-z]{5})" style="background-color:#0879a1;border-radius:4px;mso-padding-alt:10px 20px"><a href="https:\/\/example.com" class="(e[0-9a-z]{5})" style="display:inline-block;padding:10px 20px;word-break:normal;color:#fff;font-family:Arial, Helvetica, sans-serif;font-size:14px;line-height:16.8px;mso-line-height-rule:exactly;text-align:center;text-decoration:none;border-radius:4px">Go<\/a><\/td><\/tr><\/table>/
    );
    // Hover changes the background where it's set (the cell) and the text's color where it's set (the link).
    const [, cell, link] = /<td align="center" bgcolor="#0879a1" class="(e[0-9a-z]{5})"[^>]*><a href="https:\/\/example.com" class="(e[0-9a-z]{5})"/.exec(body)!;
    expect(head).toContain(`.${cell}:hover,.${cell}:focus-within{background-color:#000!important}`);
    expect(head).toContain(`.${link}:hover,.${link}:focus-visible{color:#fff!important}`);
    // A button with a width fills it: a 200px table (Word's width), its link a block.
    expect(body).toContain('<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:200px;border-collapse:separate"><tr><td align="center"');
    expect(body).toContain('style="display:block;padding:10px 20px;word-break:normal;');
    expect(body).not.toContain("v:roundrect");
    // Its label's words stay whole (word-break: normal, above), where the email's word-break: break-word, kept for long
    // links in text, would let a button narrower than its padding size itself to one letter.
    expect(body).toContain('style="overflow-wrap:break-word;word-break:break-word"');
  });

  it("writes images with px width attributes, fluid elsewhere, and warns where Outlook can't know the width", () => {
    const { body, diagnostics } = render(
      email([
        { type: "Image", props: { src: { src: "https://example.com/a.png", width: 1200, height: 600 }, alt: "Hero" } },
        { type: "Image", props: { src: "https://example.com/b.png" }, style: { width: "50%" } },
        { type: "Image", props: { src: "https://example.com/c.png" } },
        { type: "Image", props: { src: "https://example.com/d.png" }, style: { width: "24%", maxWidth: 124.8 } },
        { type: "Image", props: { src: "https://example.com/e.png" }, style: { width: "24%", maxWidth: 400 } },
      ])
    );
    expect(body).toContain('<img src="https://example.com/a.png" alt="Hero" width="600" height="300" border="0" style="display:block;width:100%;max-width:600px;height:auto;border:0">');
    expect(body).toContain('<img src="https://example.com/b.png" alt="" width="300" border="0" style="display:block;width:100%;max-width:50%;height:auto;border:0">');
    expect(body).toContain('<img src="https://example.com/c.png" alt="" border="0" style="display:block;max-width:100%;height:auto;border:0">');
    // A percentage with a maximum stays a percentage on phones (24% of a phone's column), the maximum in px: as given
    // where it's the image's width (to the fraction of a pixel), else the width it's drawn at.
    expect(body).toContain('<img src="https://example.com/d.png" alt="" width="125" border="0" style="display:block;width:24%;max-width:124.8px;height:auto;border:0">');
    expect(body).toContain('<img src="https://example.com/e.png" alt="" width="144" border="0" style="display:block;width:24%;max-width:144px;height:auto;border:0">');
    // An Image without a width is shown at its file's size in classic Outlook: the email-clients plugin says so, not core.
    expect(diagnostics.filter((d) => d.code === "email/image-width")).toEqual([]);
  });

  it("centers content with its own size by the stack's align, else its text alignment", () => {
    const at = (style: Record<string, unknown>) =>
      render(email([{ type: "Column", style, children: [{ type: "Button", props: { href: "#" }, children: ["Go"] }] }])).body.match(/<tr><td( align="[a-z]+")?><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td align="center" bgcolor/)?.[1];
    expect(at({})).toBeUndefined();
    expect(at({ textAlign: "center" })).toBe(' align="center"');
    expect(at({ alignItems: "end", textAlign: "center" })).toBe(' align="right"');
  });

  it("writes a Section as a full-width band, its content at the content width, gaps outside its background", () => {
    const { body } = render(
      email([{ type: "Section", style: { backgroundColor: "#111111", padding: [24, 16] }, children: [{ type: "Text", children: ["a"] }] }, { type: "Text", children: ["b"] }], { style: { gap: 10 } })
    );
    expect(body).toContain(
      `<tr><td align="center" bgcolor="#111111" style="padding-top:24px;padding-bottom:24px;background-color:#111">${OUTLOOK_WIDTH()}<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px"><tr><td style="padding:0 16px 0 16px">`
    );
    expect(body).toContain('</td></tr><tr><td style="font-size:0;line-height:10px;mso-line-height-rule:exactly">&nbsp;</td></tr><tr><td align="center">');
  });

  describe("a Section's padding on phones", () => {
    const band = (style: Record<string, unknown>, mobile: Record<string, unknown>) => render(email([{ type: "Section", style, mobile, children: [{ type: "Text", children: ["a"] }] }]));
    /** The rule phones get for the class on the cell around the Section's content (the one with its side padding). */
    const sidesRule = ({ head, body }: { head: string; body: string }) => {
      const cell = /<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px"><tr><td( class="(\w+)")?( style="[^"]*")?>/.exec(body);
      if (!cell) return undefined;
      return { style: cell[3] ?? "", rule: cell[2] ? new RegExp(`\\.${cell[2]}\\{([^}]*)\\}`).exec(head)?.[1] : undefined };
    };

    it("sets the sides on the cell around the content, as well as the top and bottom on the band", () => {
      const written = band({ padding: [36, 48] }, { padding: [24, 20] });
      expect(written.head).toMatch(/\{padding-top:24px!important;padding-bottom:24px!important\}/);
      expect(sidesRule(written)).toEqual({ style: ' style="padding:0 48px 0 48px"', rule: "padding-left:20px!important;padding-right:20px!important" });
    });

    it("pads the content on phones where desktop has no side padding", () => {
      expect(sidesRule(band({ padding: [36, 0] }, { padding: [24, 16, 24, 20] }))).toEqual({ style: "", rule: "padding-left:20px!important;padding-right:16px!important" });
    });

    it("writes nothing more where the sides are desktop's: only the top and bottom change", () => {
      for (const sides of [48, 0]) {
        const { body } = band({ padding: [36, sides] }, { padding: [24, sides] });
        // The band's class (its top and bottom on phones) is the only difference from a band with no phone padding.
        expect(body.replace(/ class="\w+"/, "")).toBe(band({ padding: [36, sides] }, {}).body);
      }
    });
  });

  it("writes a divider as a bordered table Word can't make taller", () => {
    const { body } = render(email([{ type: "Divider", style: { width: "50%" } }], { style: { textAlign: "center" } }));
    expect(body).toContain(
      '<td align="center"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="50%" style="border-collapse:separate"><tr><td style="border-top:1px solid #bbb;font-size:0;line-height:0;mso-line-height-rule:exactly">&nbsp;</td></tr></table></td>'
    );
  });

  it("writes an author's id once, on the outermost element, and no rules nothing uses", () => {
    const { body, head } = render(
      email([
        { type: "Divider", id: "line", mobile: { padding: 4 } },
        { type: "Row", style: { gap: 20 }, children: [{ type: "Column", children: [] }] },
      ])
    );
    expect(body.match(/id="line"/g)).toHaveLength(1);
    // A Row with one child has no spacer, so no spacer's phone height.
    expect(head).not.toContain("height:20px");
  });

  it("never nests conditional comments: what Outlook skips holds none of Outlook's own markup", () => {
    // A Column only phones show, holding a stacking Row (Outlook's ghost table in conditional comments of its own).
    const column = { type: "Column", children: [{ type: "Text", children: ["x"] }] };
    const { body } = render(email([{ type: "Column", hidden: { desktop: true }, children: [{ type: "Row", style: { gap: 10 }, children: [column, column] }] }, { type: "Text", children: ["after"] }]));
    let depth = 0;
    for (const [mark] of body.matchAll(/<!--\[if mso\]>|<!--\[if !mso\]><!-->|<!--<!\[endif\]-->|<!\[endif\]-->/g)) {
      depth += mark.includes("[if") ? 1 : -1;
      expect(depth).toBeLessThanOrEqual(1);
    }
    expect(depth).toBe(0);
    // Classic Outlook (which ends what it skips at the first <![endif]>) reads none of the Column.
    const outlook = body.replace(/<!--\[if !mso\]>[\s\S]*?<!\[endif\]-->/g, "").replace(/<!--\[if mso\]>|<!\[endif\]-->/g, "");
    expect(outlook).not.toContain(">x<");
    // Other clients read all of it, the Row's spacer included, and none of Outlook's table.
    const others = notOutlook(body);
    expect(others.match(/>x<\/p>/g)).toHaveLength(2);
    expect(others).toMatch(/<div class="[^"]*" style="display:inline-block;width:10px"><\/div>/);
    expect(others).not.toMatch(/<td width="\d+" valign/);
  });

  it("writes phone styles to the text they reach, as px line heights, and hides on phones or desktop", () => {
    const { head, body } = render(
      email([
        { type: "Column", mobile: { fontSize: 14 }, children: [{ type: "Text", children: ["inherits"] }, { type: "Text", style: { fontSize: 20 }, children: ["keeps its own"] }] },
        { type: "Text", hidden: { mobile: true }, children: ["desktop only"] },
        { type: "Text", hidden: { desktop: true }, children: ["phone only"] },
        { type: "Text", hidden: { mobile: true, desktop: true }, children: ["never"] },
      ])
    );
    const inherits = /<p class="(e[0-9a-z]{5})" style="[^"]*">inherits<\/p>/.exec(body)![1];
    expect(head).toContain(`.${inherits}{font-size:14px!important;line-height:21px!important}`);
    expect(body).toMatch(/<p style="[^"]*font-size:20px[^"]*">keeps its own<\/p>/);
    const hidePhone = /<tr class="(e[0-9a-z]{5})"><td><p[^>]*>desktop only/.exec(body)![1];
    expect(head).toContain(`.${hidePhone}{display:none!important}`);
    // What only phones show isn't Outlook's at all.
    const showPhone = /<!--\[if !mso\]><!--><tr class="(e[0-9a-z]{5})" style="display:none"><td><p[^>]*>phone only<\/p><\/td><\/tr><!--<!\[endif\]-->/.exec(body)![1];
    expect(head).toContain(`.${showPhone}{display:table-row!important}`);
    expect(head).toContain("@media (max-width: 620px){");
    expect(body).not.toContain("never");
  });

  it("writes a run's own phone text styles inside text, its line height from the text's, and leaves the text's to the text", () => {
    const { head, body } = render(
      email([
        {
          type: "Text",
          mobile: { fontSize: 14, lineHeight: 2 },
          children: [
            { type: "Span", mobile: { fontSize: 30 }, children: ["big"] },
            " ",
            { type: "Link", props: { href: "https://example.com" }, mobile: { fontSize: 18 }, children: ["link"] },
            " ",
            { type: "Span", style: { fontWeight: 700 }, children: ["bold"] },
            { type: "Span", style: { verticalAlign: "super" }, mobile: { fontSize: 10 }, children: ["TM"] },
          ],
        },
      ])
    );
    const text = /<p class="(e[0-9a-z]{5})" style="[^"]*"><span class="e[0-9a-z]{5}">big/.exec(body)![1];
    expect(head).toContain(`.${text}{font-size:14px!important;line-height:28px!important}`);
    // A run's line height on phones is its size times the text's phone line height, as on desktop.
    const big = /<span class="(e[0-9a-z]{5})">big<\/span>/.exec(body)![1];
    expect(head).toContain(`.${big}{font-size:30px!important;line-height:60px!important}`);
    const link = /<a class="(e[0-9a-z]{5})" href="https:\/\/example\.com"[^>]*>link<\/a>/.exec(body)![1];
    expect(head).toContain(`.${link}{font-size:18px!important;line-height:36px!important}`);
    // The Text's own phone styles reach "bold" through CSS: no class of its own.
    expect(body).toMatch(/<span style="font-weight:700">bold<\/span>/);
    // Raised, it keeps no line height on phones either, so its line doesn't grow.
    const tm = /<sup class="(e[0-9a-z]{5})" style="line-height:0">TM<\/sup>/.exec(body)![1];
    expect(head).toContain(`.${tm}{font-size:10px!important}`);
  });

  describe("gaps only between what shows, on desktop and on phones", () => {
    const column = (hidden?: Record<string, boolean>) => ({ type: "Column", hidden, children: [{ type: "Text", children: ["x"] }] });
    const row = (children: unknown[], style: Record<string, unknown> = { gap: 20 }, props: Record<string, unknown> = {}) => render(email([{ type: "Row", style, props, children }]));
    /** What classic Outlook reads: its conditional comments in, what's kept from it out. */
    const outlookView = (html: string) => html.replace(/<!--\[if !mso\]><!-->[\s\S]*?<!--<!\[endif\]-->/g, "").replace(/<!--\[if mso\]>|<!\[endif\]-->/g, "");
    /** The spacers other clients show on desktop (a spacer only phones show is display:none). */
    const shownSpacers = (html: string) => notOutlook(html).match(/<div( class="[^"]*")? style="display:inline-block;width:20px"><\/div>/g) ?? [];

    it("leaves a child hidden on desktop out of Outlook's gaps, first or in the middle, in a stacking Row and one kept side by side", () => {
      for (const children of [[column({ desktop: true }), column(), column()], [column(), column({ desktop: true }), column()]]) {
        const stacking = row(children).body;
        expect(outlookOnly(stacking).match(/<td width="20"/g)).toHaveLength(1);
        expect(shownSpacers(stacking)).toHaveLength(1);
        const sideBySide = row(children, { gap: 20 }, { stackOnMobile: false }).body;
        expect(outlookView(sideBySide).match(/<td[^>]* width="20"/g)).toHaveLength(1);
      }
    });

    it("puts the phone gap between stacked children, with a spacer only phones show where the desktop has no gap", () => {
      // No gap anywhere: no spacer (an empty inline-block).
      expect(notOutlook(row([column(), column()], { gap: 0 }).body)).not.toMatch(/<div[^>]*style="display:inline-block[^"]*"><\/div>/);
      const { head, body } = render(email([{ type: "Row", style: { gap: 0 }, mobile: { gap: 12 }, children: [column(), column()] }]));
      expect(outlookOnly(body)).not.toMatch(/<td width="0"/);
      const [, shows, tall] = /<div class="(e[0-9a-z]{5}) (e[0-9a-z]{5})" style="display:inline-block;display:none"><\/div>/.exec(notOutlook(body))!;
      expect(head).toContain(`.${shows}{display:inline-block!important}`);
      expect(head).toContain(`.${tall}{height:12px!important}`);
    });

    it("gives a Row kept side by side its phone gap on phones", () => {
      const { head, body } = render(email([{ type: "Row", style: { gap: 20 }, mobile: { gap: 4 }, props: { stackOnMobile: false }, children: [column(), column()] }]));
      // The cells' padding on phones (the gap's own cell is hidden there).
      const [first, second] = [...body.matchAll(/<td width="290" valign="top" class="(e[0-9a-z]{5})"/g)].map((m) => m[1]);
      expect(head).toContain(`.${first}{width:50%!important;padding-right:2px!important;box-sizing:border-box!important}`);
      expect(head).toContain(`.${second}{width:50%!important;padding-left:2px!important;box-sizing:border-box!important}`);
    });

    it("leaves no gap under the last child shown on desktop, and gives phones theirs where they show what's under it", () => {
      const { head, body } = render(
        email(
          [
            { type: "Text", children: ["A"] },
            { type: "Text", children: ["B"] },
            { type: "Text", hidden: { desktop: true }, children: ["C"] },
          ],
          { style: { gap: 16 }, mobile: { gap: 6 } }
        )
      );
      // A has a gap under it on desktop, and the phone gap on phones.
      const underA = /<td class="(e[0-9a-z]{5})" style="padding-bottom:16px"><p[^>]*>A<\/p>/.exec(body)![1];
      expect(head).toContain(`.${underA}{padding-bottom:6px!important}`);
      // B is the last child desktop shows; phones show C under it.
      const underB = /<td class="(e[0-9a-z]{5})"><p[^>]*>B<\/p>/.exec(body)![1];
      expect(head).toContain(`.${underB}{padding-bottom:6px!important}`);
    });

    it("leaves no gap under the last item phones show, in its marker's cell as in its own", () => {
      const { head, body } = render(email([{ type: "List", style: { gap: 4 }, children: [{ type: "ListItem", children: ["x"] }, { type: "ListItem", hidden: { mobile: true }, children: ["y"] }] }]));
      const [, marker, item] = /<td aria-hidden="true"[^>]*class="(e[0-9a-z]{5})"[^>]*>•<\/td><td valign="top" class="(e[0-9a-z]{5})" style="padding-bottom:4px"><div[^>]*>x<\/div>/.exec(body)!;
      expect(marker).toBe(item);
      expect(head).toContain(`.${item}{padding-bottom:0!important}`);
    });

    it("puts the root's gap beside a Section only where both show, the phone gap on phones", () => {
      const section = (hidden?: Record<string, boolean>) => ({ type: "Section", hidden, children: [{ type: "Text", children: ["band"] }] });
      const gapRow = /<tr( class="e[0-9a-z]{5}")?( style="display:none")?><td( class="e[0-9a-z]{5}")? style="font-size:0;line-height:30px;mso-line-height-rule:exactly">&nbsp;<\/td><\/tr>/g;
      // A, a Section only phones show, B: one gap between A and B on desktop, in Outlook too.
      const hiddenBand = render(email([{ type: "Text", children: ["A"] }, section({ desktop: true }), { type: "Text", children: ["B"] }], { style: { gap: 30 } })).body;
      const rows = [...hiddenBand.matchAll(gapRow)];
      expect(rows.filter((m) => !m[2])).toHaveLength(1);
      expect(outlookView(hiddenBand).match(gapRow)).toHaveLength(1);
      // The phone gap beside a Section.
      const { head, body } = render(email([section(), { type: "Text", children: ["A"] }], { style: { gap: 30 }, mobile: { gap: 8 } }));
      const cell = /<tr><td class="(e[0-9a-z]{5})" style="font-size:0;line-height:30px/.exec(body)![1];
      expect(head).toContain(`.${cell}{line-height:8px!important}`);
    });
  });

  it("writes links, line breaks and merge tags in text, and links around images", () => {
    const { body } = render(
      email([
        {
          type: "Text",
          children: ["Hi ", { type: "MergeTag", props: { name: "first_name" } }, { type: "LineBreak" }, { type: "Link", props: { href: { href: "https://example.com", target: "_blank" } }, children: ["docs"] }],
        },
        { type: "Link", props: { href: "https://example.com" }, children: [{ type: "Image", props: { src: { src: "https://example.com/a.png", width: 120 }, alt: "A" } }] },
      ]),
      { mergeTag: (name: string) => `*|${name.toUpperCase()}|*` }
    );
    expect(body).toContain('Hi *|FIRST_NAME|*<br><a href="https://example.com" target="_blank" rel="noopener noreferrer" style="color:#00e;text-decoration:underline">docs</a>');
    expect(body).toContain('<a href="https://example.com" style="text-decoration:none"><img src="https://example.com/a.png" alt="A" width="120" border="0"');
  });

  it("writes the options' merge-tag syntax as it is (ERB, Liquid filters), the name in it escaped; the default as text", () => {
    const tags = email([{ type: "Text", children: [{ type: "MergeTag", props: { name: "first_name" } }, " ", { type: "MergeTag", props: { name: "a<b" } }] }]);
    expect(render(tags, { mergeTag: (name: string) => `<%= ${name} %>` }).body).toContain("<%= first_name %> <%= a&lt;b %>");
    expect(render(tags, { mergeTag: (name: string) => `{{ ${name} | default: "you & yours" }}` }).body).toContain('{{ first_name | default: "you & yours" }}');
    expect(render(tags).body).toContain("{{first_name}} {{a&lt;b}}");
    // A name in an attribute's value stays inside it.
    const quoted = email([{ type: "Text", children: [{ type: "MergeTag", props: { name: 'a" onmouseover="x' } }] }]);
    expect(render(quoted, { mergeTag: (name: string) => `<span data-name="${name}">tag</span>` }).body).toContain('<span data-name="a&quot; onmouseover=&quot;x">tag</span>');
  });

  describe("a MergeTag's tag", () => {
    const TAGS = ['{{ name | default: "you & yours" }}', "*|FNAME|*", "%%name%%", "[unsubscribe]", "{% if x < 5 %}", "x<5", "a > b", "-->", "]]>", "&lt;b&gt;", "<%= name %>"];
    const tagged = (...tags: string[]) => email([{ type: "Text", children: ["Hi ", ...tags.flatMap((tag) => [{ type: "MergeTag", props: { tag } }, " "]), "!"] }]);

    it("is written as it is where it's hidden on phones or on desktops too", () => {
      for (const hidden of [{ mobile: true }, { desktop: true }]) {
        for (const tag of TAGS) {
          const { body } = render(email([{ type: "Text", children: ["Hi ", { type: "MergeTag", props: { tag }, hidden }] }]), { mergeTag: (name: string) => `<%= ${name} %>` });
          const [, written] = /<span class="[^"]+"[^>]*>([\s\S]*?)<\/span>/.exec(body)!;
          expect(written, tag).toBe(tag);
        }
      }
    });

    it("is written as it is, whatever the render's syntax, and in plain text", () => {
      for (const tag of TAGS) {
        for (const options of [{}, { mergeTag: (name: string) => `<%= ${name} %>` }]) {
          const { body, text } = render(tagged(tag), options);
          expect(body, tag).toContain(`>Hi ${tag} !</p>`);
          expect(text, tag).toBe(`Hi ${tag} !`);
        }
      }
    });

    it("adds no element or attribute, and is only ever text in the body, never in a comment, a stylesheet or an attribute", () => {
      const shape = (html: string) => {
        const dom = new JSDOM(html).window.document;
        return [...dom.querySelectorAll("*")].map((el) => `${el.tagName}[${[...el.attributes].map((a) => a.name).join(",")}]`).join(" ");
      };
      const plain = render(email([{ type: "Text", children: ["Hi ", "x", " !"] }])).html;
      for (const tag of TAGS) {
        // Two tags side by side, in a Text hidden on desktop (inside Outlook's [if !mso]), and a Button's label.
        const { html } = render(
          email([
            { type: "Text", children: ["Hi ", { type: "MergeTag", props: { tag } }, { type: "MergeTag", props: { tag } }, " !"] },
            { type: "Text", hidden: { desktop: true }, children: [{ type: "MergeTag", props: { tag } }] },
            { type: "Button", props: { href: "https://example.com" }, children: [{ type: "MergeTag", props: { tag } }] },
          ])
        );
        const base = render(
          email([
            { type: "Text", children: ["Hi ", "x", " !"] },
            { type: "Text", hidden: { desktop: true }, children: ["x"] },
            { type: "Button", props: { href: "https://example.com" }, children: ["x"] },
          ])
        ).html;
        expect(shape(html), tag).toBe(shape(base));
        const dom = new JSDOM(html).window.document;
        // The tag as text (an entity in it is a character).
        const read = JSDOM.fragment(tag).textContent!;
        const walker = dom.createTreeWalker(dom, 0x80 /* comments */);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) expect(node.nodeValue, tag).not.toContain(read);
        for (const el of dom.querySelectorAll("*")) for (const attr of el.attributes) expect(attr.value, tag).not.toContain(read);
        expect([...dom.querySelectorAll("style, title")].map((el) => el.textContent).join(""), tag).not.toContain(read);
        expect(dom.body.textContent, tag).toContain(`Hi ${read}${read} !`);
      }
      expect(shape(plain)).not.toMatch(/svg|math/i);
    });

    it("refuses markup, a < last and a NUL; takes a name or a tag, not both", () => {
      const problems = (props: Record<string, unknown>) => validateTemplate(email([{ type: "Text", children: [{ type: "MergeTag", props }] }])).diagnostics.map((d) => [d.code, d.path, d.message]);
      for (const tag of ["<b>", "</p>", "<!--", "<?x", "a <img src=x onerror=1>", "x<", "a\u0000b"]) {
        expect(problems({ tag }), JSON.stringify(tag)).toEqual([["prop/invalid", "root.children[0].children[0].props.tag", expect.stringMatching(/^tag: .*it's written as it is, so it can't hold markup$/)]]);
      }
      for (const tag of TAGS) expect(problems({ tag }), tag).toEqual([]);
      expect(problems({})).toEqual([["prop/required", "root.children[0].children[0].props.name", 'A MergeTag needs "name" or "tag"']]);
      expect(problems({ name: "a", tag: "*|A|*" })).toEqual([["prop/invalid", "root.children[0].children[0].props.tag", 'A MergeTag takes "name" or "tag", not both']]);
    });
  });

  describe("a display condition", () => {
    /** A condition each, `{{#cN}}` and `{{/cN}}`, around words of its own. */
    const tags = (n: number) => ({ before: `{{#c${n}}}`, after: `{{/c${n}}}`, label: `Condition ${n}`, description: "Not written", type: "custom" });
    const words = (n: number, extra: Record<string, unknown> = {}) => ({ type: "Text", displayCondition: tags(n), ...extra, children: [`c${n} words`] });
    const column = (n: number, extra: Record<string, unknown> = {}) => ({ type: "Column", displayCondition: tags(n), ...extra, children: [{ type: "Text", children: [`c${n} words`] }] });
    const design = email([
      words(1),
      { type: "Section", displayCondition: tags(2), style: { padding: 24, backgroundColor: "#eeeeee", border: { width: 1, style: "solid", color: "#000000" } }, children: [{ type: "Text", children: ["c2 words"] }] },
      { type: "Section", displayCondition: tags(3), hidden: { desktop: true }, children: [{ type: "Text", children: ["c3 words"] }] },
      // Fluid hybrid (stacked on phones), and cells side by side on phones too.
      { type: "Row", displayCondition: tags(4), style: { gap: 16 }, children: [column(5), column(6, { hidden: { desktop: true } }), { type: "Column", children: [{ type: "Text", children: ["c4 words"] }] }] },
      { type: "Row", props: { stackOnMobile: false }, children: [column(7), { type: "Column", children: [words(8), { type: "Button", displayCondition: tags(9), props: { href: "https://example.com" }, children: ["c9 words"] }] }] },
      { type: "Grid", displayCondition: tags(10), props: { columns: 2 }, children: [{ type: "Text", children: ["c10 words"] }, { type: "Text", children: ["more"] }] },
      { type: "Menu", displayCondition: tags(11), props: { items: [{ text: "c11 words", href: "https://example.com" }] } },
      { type: "Layer", style: { height: 200 }, children: [{ type: "Image", props: { src: { src: "https://example.com/a.png", width: 600, height: 200 }, alt: "" }, style: { width: "100%" } }, words(12)] },
    ]);

    it("writes its tags as they are around everything the Email writes for it, where a browser keeps them", () => {
      const { html, diagnostics } = render(design);
      expect(diagnostics.filter((d) => d.code.startsWith("displayCondition"))).toEqual([]);
      const dom = new JSDOM(html).window.document;
      const texts: Text[] = [];
      const walker = dom.createTreeWalker(dom.body, 0x4 /* text */);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) texts.push(node as Text);
      for (let n = 1; n <= 12; n++) {
        const { before, after } = tags(n);
        // Nothing between the tags and what they're around: the block's first and last markup.
        expect(html, `c${n}`).toMatch(new RegExp(`${escape(before)}<[^]*?>${escape(after)}`));
        // The parser keeps each tag where it's written (a table moves text it can't hold out of it): the two side by
        // side under one element, around the condition's words (a tag beside another is in one text node with it).
        const open = texts.filter((t) => t.data.includes(before));
        const close = texts.filter((t) => t.data.includes(after));
        expect([open.length, close.length], `c${n}`).toEqual([1, 1]);
        expect(open[0].parentNode, `c${n}`).toBe(close[0].parentNode);
        const between: string[] = [];
        for (let node = open[0].nextSibling; node && node !== close[0]; node = node.nextSibling) between.push(node.textContent ?? "");
        expect(between.join(""), `c${n}`).toContain(`c${n} words`);
        expect(dom.body.textContent!.split(`c${n} words`).length - 1, `c${n}`).toBe(1);
      }
      // A Row's fluid columns: around Outlook's cell, and the gap before them.
      expect(html).toMatch(/\{\{#c6\}\}<!--\[if !mso\]><!--><div/);
      expect(html).toMatch(/\{\{#c5\}\}<!--\[if mso\]><td /);
      expect(html).toMatch(/<!--\[if mso\]><\/td><!\[endif\]-->\{\{\/c5\}\}/);
      // Never in a comment, or an attribute.
      const comments = dom.createTreeWalker(dom, 0x80);
      for (let node = comments.nextNode(); node; node = comments.nextNode()) expect(node.nodeValue).not.toMatch(/\{\{[#/]c/);
      for (const el of dom.querySelectorAll("*")) for (const attr of el.attributes) expect(attr.value).not.toMatch(/\{\{[#/]c|Condition|Not written/);
      expect(html).not.toMatch(/Condition \d|Not written|custom/);
    });

    it("writes them in plain text, around the block's text", () => {
      const { text } = render(email([words(1), { type: "Text", children: ["Always"] }, column(2), { type: "Image", displayCondition: tags(3), props: { src: "https://example.com/a.png", alt: "" } }]));
      expect(text).toBe("{{#c1}}c1 words{{/c1}}\n\nAlways\n\n{{#c2}}c2 words{{/c2}}");
    });

    it("refuses markup in its tags, and goes only where a block does", () => {
      const problems = (children: unknown[], root = "Email") => validateTemplate({ root: { type: root, ...(root === "Email" ? { props: { width: 600 } } : {}), children } }).diagnostics.map((d) => [d.code, d.path]);
      for (const before of ["<b>", "</td>", "<!--", "<?x", "x<", "a\u0000b"]) {
        expect(problems([{ type: "Text", displayCondition: { before, after: "{% endif %}" }, children: ["a"] }]), JSON.stringify(before)).toEqual([["displayCondition/invalid", "root.children[0].displayCondition"]]);
      }
      for (const before of ["{% if x < 5 %}", "-->", "]]>", "&lt;b&gt;", "<%= x %>", "", " {{#a}} "]) {
        expect(problems([{ type: "Text", displayCondition: { before, after: "x" }, children: ["a"] }]), JSON.stringify(before)).toEqual([]);
      }
      expect(problems([{ type: "Text", displayCondition: { before: "{{#a}}" }, children: ["a"] }])).toEqual([["displayCondition/invalid", "root.children[0].displayCondition"]]);
      expect(problems([{ type: "Text", displayCondition: { before: "a", after: "b", when: "x" }, children: ["a"] }])).toEqual([["displayCondition/invalid", "root.children[0].displayCondition"]]);
      expect(problems([{ type: "Text", children: [{ type: "Span", displayCondition: tags(1), children: ["a"] }] }])).toEqual([["displayCondition/not-here", "root.children[0].children[0].displayCondition"]]);
      expect(problems([{ type: "List", children: [{ type: "ListItem", displayCondition: tags(1), children: ["a"] }] }])).toEqual([["displayCondition/not-here", "root.children[0].children[0].displayCondition"]]);
      expect(validateTemplate(email([], { displayCondition: tags(1) })).diagnostics.map((d) => d.code)).toEqual(["displayCondition/not-here"]);
    });

    it("is left out of a Page, a Document and a Canvas, which say so", () => {
      for (const root of ["Page", "Document", "Canvas"]) {
        const input = { root: { type: root, ...(root === "Canvas" ? { props: { width: 600, height: 200 } } : {}), children: [root === "Canvas" ? { type: "Text", displayCondition: tags(1), children: ["c1 words"] } : words(1)] } };
        expect(validateTemplate(input).diagnostics.map((d) => [d.code, d.severity, d.path]), root).toEqual([["displayCondition/not-written", "warning", "root.children[0].displayCondition"]]);
        if (root === "Page") expect(render(input).html).not.toContain("{{#c1}}");
      }
    });

    it("says a Layer's Image can't have one: it's the Layer's background", () => {
      const layer = { type: "Layer", style: { height: 200 }, children: [{ type: "Image", displayCondition: tags(1), props: { src: { src: "https://example.com/a.png", width: 600, height: 200 }, alt: "" }, style: { width: "100%" } }, { type: "Text", children: ["a"] }] };
      expect(validateTemplate(email([layer])).diagnostics.map((d) => [d.code, d.path])).toEqual([["email/unsupported", "root.children[0].children[0].displayCondition"]]);
    });
  });

  it("raises and lowers text as <sup> and <sub>, without pushing its line apart", () => {
    const { body } = render(email([{ type: "Text", children: ["Brand", { type: "Span", style: { verticalAlign: "super" }, children: ["®"] }, " H", { type: "Span", style: { verticalAlign: "sub" }, children: ["2"] }, "O"] }]));
    expect(body).toContain('>Brand<sup style="line-height:0">®</sup> H<sub style="line-height:0">2</sub>O</p>');
  });

  it("keeps a line height a raised or lowered Span sets, there or on phones, in px exactly as a Span's own is", () => {
    const run = (style: Record<string, unknown>, text: string, mobile?: Record<string, unknown>) => ({ type: "Span", style, ...(mobile ? { mobile } : {}), children: [text] });
    const { body, head } = render(email([{ type: "Text", style: { lineHeight: 1.5 }, children: ["A", run({ verticalAlign: "super", lineHeight: 1.2 }, "1"), "B", run({ verticalAlign: "sub" }, "2", { lineHeight: "20px" }), "C", run({ lineHeight: "30px" }, "3")] }]));
    expect(body).toContain('A<sup style="line-height:19.2px;mso-line-height-rule:exactly">1</sup>B');
    // None of its own on desktops: none there, its own on phones.
    const lowered = /<sub class="(e[0-9a-z]{5})" style="line-height:0">2<\/sub>/.exec(body)![1];
    expect(head).toContain(`.${lowered}{line-height:20px!important}`);
    expect(body).toContain('C<span style="line-height:30px;mso-line-height-rule:exactly">3</span>');
  });

  it("gives a raised Span's own line height its size on phones, and a font's own there where it's set back to it", () => {
    const tall = (mobile: Record<string, unknown>) => {
      const { body, head } = render(email([{ type: "Text", children: ["A", { type: "Span", style: { verticalAlign: "super", fontSize: 16, lineHeight: 1.75 }, mobile, children: ["1"] }] }]));
      const [, own] = /<sup class="(e[0-9a-z]{5})" style="[^"]*line-height:28px/.exec(body)!;
      return new RegExp(`\\.${own}\\{([^}]*)\\}`).exec(head)![1];
    };
    expect(tall({ fontSize: 20 })).toBe("font-size:20px!important;line-height:35px!important");
    expect(tall({ lineHeight: "normal" })).toBe("line-height:normal!important");
    const { head } = render(email([{ type: "Text", mobile: { lineHeight: "normal" }, children: ["A"] }]));
    expect(head).toContain("{line-height:normal!important}");
  });
  it("text inside text has its own line height, by its size, on desktops and on phones", () => {
    type Run = { style?: Record<string, unknown>; mobile?: Record<string, unknown> };
    type Line = { size: number; height: string | number };
    /** What a run's text is, worked out from the styles alone: [its size, its line height], a multiple's or a percentage's by its size. */
    const wanted = (runs: Run[], phone: boolean) => {
      let [size, height]: [number, unknown] = [16, 1.5];
      return runs.map(({ style = {}, mobile = {} }) => {
        // (A size in % is of the text around it, there or on phones.)
        const of = (given: unknown, around: number) => (typeof given === "string" ? (parseFloat(given) / 100) * around : (given as number | undefined));
        size = of(phone ? mobile.fontSize : undefined, size) ?? of(style.fontSize, size) ?? size;
        height = (phone ? mobile.lineHeight : undefined) ?? style.lineHeight ?? height;
        const value = String(height);
        return { size, height: value === "normal" ? "normal" : value.endsWith("px") ? parseFloat(value) : Math.round((value.endsWith("%") ? parseFloat(value) / 100 : Number(value)) * size * 100) / 100 };
      });
    };
    /** What it is in the email, as a browser cascades it: a class's rule on phones, over the inline style, over its parent's. */
    const drawn = (body: string, head: string, phone: boolean) => {
      const out: Line[] = [];
      let [size, height]: [number, string | number] = [16, "normal"];
      for (const [, attributes] of body.slice(body.search(/<p[ >]/)).matchAll(/<(?:p|span|a|sup)((?: [a-z-]+="[^"]*")*)>/g)) {
        const rules = [/ style="([^"]*)"/.exec(attributes)?.[1] ?? ""];
        if (phone) for (const name of (/ class="([^"]*)"/.exec(attributes)?.[1] ?? "").split(" ").filter(Boolean)) rules.push(new RegExp(`\\.${name}\\{([^}]*)\\}`).exec(head)?.[1] ?? "");
        for (const declaration of rules.join(";").split(";")) {
          const [property, value = ""] = declaration.replace("!important", "").split(":");
          if (property === "font-size") size = parseFloat(value);
          if (property === "line-height") height = value === "normal" ? value : parseFloat(value);
        }
        out.push({ size, height });
      }
      return out;
    };
    const heights = [undefined, "150%", 1.5, "48px", "20px", "normal"];
    const runs: Run[] = [];
    for (const lineHeight of heights)
      for (const fontSize of [undefined, 32, 20])
        for (const mobile of [undefined, { fontSize: 14 }, { lineHeight: 2 }, { lineHeight: "normal" }, { fontSize: 14, lineHeight: "30px" }])
          runs.push({ style: { ...(lineHeight === undefined ? {} : { lineHeight }), ...(fontSize === undefined ? {} : { fontSize }) }, ...(mobile ? { mobile } : {}) });
    const relative: Run[] = [];
    for (const lineHeight of heights) for (const [fontSize, mobile] of [["150%"], ["50%", { lineHeight: 2 }], ["100%"], [undefined, { fontSize: "50%" }], ["150%", { fontSize: "50%", lineHeight: "30px" }]] as Array<[string?, Record<string, unknown>?]>) relative.push({ style: { ...(lineHeight === undefined ? {} : { lineHeight }), ...(fontSize ? { fontSize } : {}) }, ...(mobile ? { mobile } : {}) });
    const wrong: string[] = [];
    const check = (texts: Run[], inside: string) => {
      const [text, ...nested] = texts;
      const child = nested.reduceRight<unknown[]>((children, run) => [{ type: inside, ...(inside === "Link" ? { props: { href: "https://example.com" } } : {}), ...run, children: ["x", ...children] }], []);
      const { body, head } = render(email([{ type: "Text", ...text, children: ["a", ...child] }]));
      for (const phone of [false, true]) {
        // (A font's own is "normal", or in px what it's counted as: 1.2 times its size.)
        const lines = drawn(body, head, phone).map((line) => (Math.abs(Number(line.height) - 1.2 * line.size) < 0.1 ? { ...line, height: "normal" } : line));
        const [is, should] = [lines, wanted(texts, phone)].map((lines) => JSON.stringify(lines));
        if (is !== should) wrong.push(`${phone ? "phone" : "desktop"} ${inside} ${JSON.stringify(texts)}: ${is}, not ${should}`);
      }
    };
    // (Every seventh Text and Span: each height, each size and each phone style is among them, with one another.)
    const some = (all: Run[], from = 0) => all.filter((_, i) => i % 7 === from);
    check([{ style: { fontSize: 32, lineHeight: "150%" }, mobile: { fontSize: 14 } }, { style: { lineHeight: "150%" } }], "Span");
    for (const text of some(runs)) {
      for (const run of [...runs, ...relative]) check([text, run], "Span");
      for (const run of runs) if ("lineHeight" in run.style!) check([text, { ...run, style: { ...run.style, verticalAlign: "super" } }], "Span");
      for (const run of runs) if (!("lineHeight" in run.style!) && !("lineHeight" in (run.mobile ?? {}))) check([text, run], "Link");
      for (const run of [{ style: { color: "#ff0000" } }, { style: { lineHeight: "150%" } }]) for (const last of some(runs, 1)) check([text, run, last], "Span");
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    // Inside raised text, which has none, one that sets its own has it, though it's the Text's, however deep.
    const plain: Run = { style: { color: "#ff0000" } };
    for (const text of some(runs, 2))
      for (const run of some(runs.filter((run) => "lineHeight" in run.style!), 3))
        for (const between of [[], [plain], [plain, plain]]) {
          const texts = [text, { style: { verticalAlign: "super" } }, ...between, run];
          const child = texts.slice(1).reduceRight<unknown[]>((children, run) => [{ type: "Span", ...run, children: ["x", ...children] }], []);
          const { body, head } = render(email([{ type: "Text", ...text, children: ["a", ...child] }]));
          for (const phone of [false, true]) {
            const line = drawn(body, head, phone).pop()!;
            const should = wanted(texts, phone).pop()!;
            if (line.size !== should.size || (should.height === "normal" ? line.height !== "normal" && Math.abs(Number(line.height) - 1.2 * line.size) > 0.1 : line.height !== should.height)) wrong.push(`${phone ? "phone" : "desktop"} raised ${JSON.stringify(texts)}: ${JSON.stringify(line)}, not ${JSON.stringify(should)}`);
          }
        }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("a run's own text style is its own on phones too, though it's its Text's on desktop and phones change that one", () => {
    const run = (mobile: object, style: object) => render(email([{ type: "Text", mobile, children: ["a ", { type: "Span", style, children: ["x"] }] }])).body;
    expect(run({ fontSize: 14 }, { fontSize: 16 })).toMatch(/<span[^>]*style="font-size:16px[^"]*">x/);
    expect(run({ letterSpacing: 2 }, { letterSpacing: 0 })).toMatch(/<span[^>]*style="letter-spacing:0">x/);
    expect(run({}, { fontSize: 16, letterSpacing: 0 })).toContain("<span>x</span>");
    expect(run({}, { fontSize: 16, verticalAlign: "super" })).toContain('<sup style="font-size:16px;line-height:0">');
  });

  it("writes a link's, a button's and an image's title and aria-label", () => {
    const { body } = render(
      email([
        { type: "Text", children: [{ type: "Link", props: { href: "https://example.com", title: "Docs", "aria-label": "Read the docs" }, children: ["here"] }] },
        { type: "Button", props: { href: "https://example.com", "aria-label": "Start your trial" }, children: ["Start"] },
        { type: "Image", props: { src: { src: "https://example.com/a.png", width: 100 }, alt: "Logo", title: "Acme" } },
      ])
    );
    expect(body).toContain('<a href="https://example.com" title="Docs" aria-label="Read the docs" style=');
    expect(body).toContain('<a href="https://example.com" aria-label="Start your trial" style=');
    expect(body).toContain('alt="Logo" title="Acme" width="100"');
  });

  it("writes a block's own direction, and starts its text on that side", () => {
    const { body } = render(
      email([
        { type: "Text", props: { dir: "rtl" }, children: ["مرحبا"] },
        { type: "Text", props: { dir: "rtl" }, style: { textAlign: "center" }, children: ["وسط"] },
      ])
    );
    expect(body).toMatch(/<p dir="rtl" style="[^"]*text-align:right">مرحبا<\/p>/);
    expect(body).toMatch(/<p dir="rtl" style="[^"]*text-align:center">وسط<\/p>/);
    // A right-to-left email starts its text on the right.
    expect(render(email([{ type: "Text", children: ["x"] }], { props: { width: 600, dir: "rtl" } })).body).toMatch(/<p style="[^"]*text-align:right">x<\/p>/);
  });

  it("writes indented HTML for reading, the same document as the compact one", async () => {
    const { JSDOM } = await import("jsdom");
    const template = email([{ type: "Text", children: ["A ", { type: "Span", style: { verticalAlign: "super" }, children: ["1"] }] }, { type: "Row", style: { gap: 20 }, children: [{ type: "Column", children: [{ type: "Text", children: ["a"] }] }, { type: "Column" }] }]);
    const compact = render(template).html;
    const pretty = render(template, { pretty: true }).html;
    expect(pretty).not.toBe(compact);
    expect(pretty.split("\n").length).toBeGreaterThan(20);
    // Only white space between tags differs.
    const normal = (html: string) => {
      const dom = new JSDOM(html).window.document;
      const walker = dom.createTreeWalker(dom, 4 /* text */);
      const blank: Node[] = [];
      while (walker.nextNode()) if (!walker.currentNode.textContent!.trim()) blank.push(walker.currentNode);
      for (const node of blank) node.parentNode!.removeChild(node);
      return dom.documentElement.outerHTML;
    };
    expect(normal(pretty)).toBe(normal(compact));
  });

  it("writes web fonts where classic Outlook doesn't read them, and says where they load", () => {
    const { head, diagnostics } = render(
      email([{ type: "Text", style: { fontFamily: "'Brand Sans', Arial, sans-serif" }, children: ["x"] }], {
        props: { width: 600, fonts: [{ family: "Brand Sans", src: "https://fonts.example.com/brand.woff2", weight: 400 }, { family: "Brand Sans", src: "https://fonts.example.com/brand-700.woff2", weight: 700 }] },
      })
    );
    expect(head).toContain(
      '<!--[if !mso]><!--><style>@font-face{font-family:"Brand Sans";src:url("https://fonts.example.com/brand.woff2") format("woff2");font-weight:400}@font-face{font-family:"Brand Sans";src:url("https://fonts.example.com/brand-700.woff2") format("woff2");font-weight:700}</style><!--<![endif]-->'
    );
    // Which email clients load no web font is the email-clients plugin's to say.
    expect(diagnostics).toEqual([]);
  });

  it("writes stylesheet web fonts as deduplicated links outside classic Outlook, escaping attributes", () => {
    const shared = "https://fonts.googleapis.com/css2?family=Sample:wght@400;700&display=swap";
    const { head } = render(
      email([{ type: "Text", style: { fontFamily: "Sample, Arial, sans-serif" }, children: ["x"] }], {
        props: {
          width: 600,
          fonts: [
            { family: "Sample", stylesheet: shared },
            { family: "Other", stylesheet: shared },
          ],
        },
      })
    );
    const link = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Sample:wght@400;700&amp;display=swap">`;
    expect(head).toContain(`<!--[if !mso]><!-->${link}<!--<![endif]-->`);
    expect(head.match(/rel="stylesheet"/g)).toHaveLength(1);
    const hostile = render(
      email([{ type: "Text", style: { fontFamily: "Sample, Arial, sans-serif" }, children: ["x"] }], {
        props: { width: 600, fonts: [{ family: "Sample", stylesheet: 'https://example.com/a.css?x="><script>alert(1)</script><!--[if mso]>x<![endif]-->' }] },
      })
    );
    expect(hostile.html).not.toContain("<script>");
    expect(hostile.html).not.toContain("<!--[if mso]>x");
  });

  it("warns where a font stack ends on a web font, leaving the client to choose", () => {
    const { diagnostics } = render(
      email([{ type: "Text", style: { fontFamily: "'Brand Sans'" }, children: ["x"] }, { type: "Text", style: { fontFamily: "Georgia" }, children: ["y"] }], {
        props: { width: 600, fonts: [{ family: "Brand Sans", src: "https://fonts.example.com/brand.woff2" }] },
      })
    );
    // The clients that load no web font are the email-clients plugin's: core says nothing.
    expect(diagnostics.filter((d) => d.code === "email/font-fallback")).toEqual([]);
  });

  it("adds no markup from what users write, and none inside Outlook's comments", () => {
    const evil = `"><script>alert(1)</script><img src=x onerror=alert(1)><!--[if mso]>x<![endif]-->'`;
    const { html } = render(
      email(
        [
          { type: "Text", children: [evil] },
          { type: "Row", children: [{ type: "Column", children: [{ type: "Link", props: { href: `https://example.com/?q=${evil}` }, children: [evil] }] }, { type: "Column", children: [] }] },
          { type: "Image", props: { src: `https://example.com/${evil}.png`, alt: evil } },
          { type: "Text", children: [{ type: "MergeTag", props: { name: evil } }] },
          { type: "Text", style: { fontFamily: "X, Arial" }, children: ["x"] },
          { type: "List", children: [{ type: "ListItem", children: [evil] }] },
          { type: "Table", children: [{ type: "TableRow", props: { header: true }, children: [{ type: "TableCell", children: [evil] }] }] },
        ],
        { props: { width: 600, title: evil, previewText: evil, lang: "en", fonts: [{ family: "X", src: `https://example.com/"); } body { color: red } </style><script>x</script>` }] } }
      )
    );
    const dom = new JSDOM(html).window.document;
    expect(dom.querySelectorAll("script")).toHaveLength(0);
    expect(dom.querySelectorAll("img")).toHaveLength(1);
    const handlers = [...dom.querySelectorAll("*")].flatMap((element) => [...element.attributes].filter((a) => a.name.startsWith("on")).map((a) => a.name));
    expect(handlers).toEqual([]);
    expect(dom.title).toBe(evil);
    expect(dom.querySelector("img")!.getAttribute("alt")).toBe(evil);
    expect(dom.querySelector("a")!.textContent).toBe(evil);
    expect(dom.querySelector("[role=listitem] div")!.textContent).toBe(evil);
    expect(dom.querySelector("th")!.textContent).toBe(evil);
    // Outlook parses what's in its comments as markup: only the exporter's own tables go there.
    const comments: string[] = [];
    const walker = dom.createTreeWalker(dom, 128 /* NodeFilter.SHOW_COMMENT */);
    while (walker.nextNode()) comments.push(walker.currentNode.textContent ?? "");
    expect(comments.length).toBeGreaterThan(0);
    for (const comment of comments) expect(comment).not.toMatch(/script|alert|example\.com/);
  });

  it("writes a list as a table: a row per item, its marker right-aligned in a cell of the indent's width", () => {
    const { body, text } = render(
      email([
        {
          type: "List",
          props: { type: "number", start: 3 },
          style: { gap: 4 },
          children: [
            { type: "ListItem", id: "first", children: ["One ", { type: "Span", style: { fontWeight: 700 }, children: ["bold"] }] },
            { type: "ListItem", children: ["Two", { type: "List", children: [{ type: "ListItem", children: ["Nested"] }] }] },
          ],
        },
      ])
    );
    expect(body).toContain('<table role="list" cellpadding="0" cellspacing="0" border="0" width="100%"><tr role="listitem"><td aria-hidden="true" width="24" valign="top" style="color:#000;');
    expect(body).toContain('text-align:right;width:24px;box-sizing:border-box;padding-right:8px;padding-bottom:4px">3.</td><td valign="top" style="padding-bottom:4px"><div id="first" style="');
    expect(body).toContain('>One <span style="font-weight:700">bold</span></div>');
    // The second item: its marker, its text, then its nested list (bullets), with no gap below the last item.
    expect(body).toMatch(/>4\.<\/td><td valign="top"><div style="[^"]*">Two<\/div><table role="list"[^>]*><tr role="listitem"><td[^>]*>•<\/td>/);
    expect(text).toBe("3. One bold\n4. Two\n  - Nested");
  });

  it("numbers a list by the items shown, on desktop and on phones apart, hides a nested List where it's hidden, and keeps an empty item's id", () => {
    const { head, body } = render(
      email([
        {
          type: "List",
          props: { type: "number" },
          children: [
            { type: "ListItem", hidden: { desktop: true }, children: ["a"] },
            { type: "ListItem", children: ["b"] },
            { type: "ListItem", hidden: { mobile: true }, children: ["c"] },
            { type: "ListItem", children: ["d"] },
          ],
        },
        { type: "List", children: [{ type: "ListItem", children: ["outer", { type: "List", hidden: { mobile: true }, children: [{ type: "ListItem", children: ["inner"] }] }] }, { type: "ListItem", id: "empty", children: [] }] },
      ])
    );
    const cells = [...body.matchAll(/<td aria-hidden="true"[^>]*>(.*?)<\/td>/g)].map((m) => m[1]);
    const markers = cells.map((cell) => cell.replace(/<!--\[if !mso\]><!-->|<!--<!\[endif\]-->/g, ""));
    // Classic Outlook reads desktop's number alone.
    expect(cells[1].replace(/<!--\[if !mso\]>[\s\S]*?<!\[endif\]-->/g, "")).toMatch(/^<span class="e[0-9a-z]{5}">1\.<\/span>$/);
    // Phones show a, b, d; desktop b, c, d. b is the first on desktop and the second on phones.
    const [, desktopOnly, phoneOnly] = /^<span class="(e[0-9a-z]{5})">1\.<\/span><span class="(e[0-9a-z]{5})" style="display:none">2\.<\/span>$/.exec(markers[1])!;
    expect(head).toContain(`.${desktopOnly}{display:none!important}`);
    expect(head).toContain(`.${phoneOnly}{display:inline!important}`);
    expect([markers[0], markers[2], markers[3]]).toEqual(["1.", "2.", "3."]);
    // An item only phones show, after one only desktop shows: its number is phones' (b 1., a 2.), not desktop's (3.).
    const reordered = render(
      email([
        {
          type: "List",
          props: { type: "number" },
          children: [
            { type: "ListItem", children: ["b"] },
            { type: "ListItem", hidden: { mobile: true }, children: ["c"] },
            { type: "ListItem", hidden: { desktop: true }, children: ["a"] },
            { type: "ListItem", children: ["d"] },
          ],
        },
      ])
    ).body;
    expect([...reordered.matchAll(/<td aria-hidden="true"[^>]*>(\d+\.)<\/td>/g)].map((m) => m[1])).toEqual(["1.", "2.", "2.", "3."]);
    // The nested List hidden on phones, and the empty item's id.
    const nested = /<div class="(e[0-9a-z]{5})"><table role="list"/.exec(body)![1];
    expect(head).toContain(`.${nested}{display:none!important}`);
    expect(body).toContain('<div id="empty"></div>');
    // One hidden on desktop is out of Outlook's view too, and shown on phones.
    const desktopHidden = render(email([{ type: "List", children: [{ type: "ListItem", children: ["outer", { type: "List", hidden: { desktop: true }, children: [{ type: "ListItem", children: ["inner"] }] }] }] }]));
    const shows = /<!--\[if !mso\]><!--><div class="(e[0-9a-z]{5})" style="display:none"><table role="list"/.exec(desktopHidden.body)![1];
    expect(desktopHidden.head).toContain(`.${shows}{display:block!important}`);
  });

  it("writes a list's marker as text in its style, and an rtl list's markers on the right, Outlook included", () => {
    const items = ["a", "b", "c", "d"].map((t) => ({ type: "ListItem", children: [t] }));
    const markers = (marker: string, extra: Record<string, unknown> = {}) => {
      const { body } = render(email([{ type: "List", props: { type: "number", marker, ...extra }, children: items }]));
      return [...body.matchAll(/<td aria-hidden="true"[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);
    };
    expect(markers("lower-roman", { start: 2 })).toEqual(["ii.", "iii.", "iv.", "v."]);
    expect(markers("upper-roman")).toEqual(["I.", "II.", "III.", "IV."]);
    expect(markers("lower-alpha", { start: 25 })).toEqual(["y.", "z.", "aa.", "ab."]);
    expect(markers("upper-alpha")).toEqual(["A.", "B.", "C.", "D."]);
    expect(markers("lower-greek")).toEqual(["α.", "β.", "γ.", "δ."]);
    expect(markers("circle")).toEqual(["◦", "◦", "◦", "◦"]);
    expect(markers("square")).toEqual(["▪", "▪", "▪", "▪"]);
    // A bullet list with a counting marker counts, from 1.
    const { body: counted } = render(email([{ type: "List", props: { marker: "decimal" }, children: items.slice(0, 2) }]));
    expect(counted).toMatch(/>1\.<\/td>[\s\S]*>2\.<\/td>/);
    // Plain text numbers the same way, and dashes a symbol.
    expect(render(email([{ type: "List", props: { type: "number", marker: "upper-roman", start: 3 }, children: items.slice(0, 2) }])).text).toBe("III. a\nIV. b");
    expect(render(email([{ type: "List", props: { marker: "square" }, children: items.slice(0, 1) }])).text).toBe("- a");

    // Right to left: the item's cell, then the marker's, in a table read left to right; set on the List or above it.
    for (const design of [
      email([{ type: "List", props: { dir: "rtl" }, children: items.slice(0, 1) }]),
      email([{ type: "List", children: items.slice(0, 1) }], { props: { width: 600, dir: "rtl" } }),
    ]) {
      const { body } = render(design);
      expect(body).toContain('<table role="list" cellpadding="0" cellspacing="0" border="0" width="100%" dir="ltr"><tr role="listitem"><td valign="top" dir="rtl">');
      expect(body).toMatch(/<\/td><td aria-hidden="true" width="24" valign="top" dir="rtl" style="[^"]*text-align:left;width:24px;box-sizing:border-box;padding-left:8px">•<\/td><\/tr>/);
      const cells = new JSDOM(body).window.document.querySelector('tr[role="listitem"]')!.children;
      expect([...cells].map((cell) => cell.textContent)).toEqual(["a", "•"]);
    }
    // An ltr List in an rtl Email keeps its markers on the left.
    const { body: ltr } = render(email([{ type: "List", props: { dir: "ltr" }, children: items.slice(0, 1) }], { props: { width: 600, dir: "rtl" } }));
    expect(ltr).toMatch(/<table role="list"[^>]* dir="ltr"><tr role="listitem"><td aria-hidden="true"[^>]*>•<\/td><td valign="top" dir="ltr">/);
  });

  it("keeps an item's id and its nested List's apart when the item starts with the List", () => {
    const { body } = render(email([{ type: "List", children: [{ type: "ListItem", id: "item", children: [{ type: "List", id: "inner", children: [{ type: "ListItem", children: ["x"] }] }] }] }]));
    const dom = new JSDOM(body).window.document;
    expect(dom.getElementById("item")!.querySelector("#inner")).not.toBeNull();
    expect(body.match(/<[a-z]+[^>]*\sid="[^"]*"[^>]*\sid="/g)).toBeNull();
    // Text, a nested List, then text: the id once, on the first part.
    const mixed = render(email([{ type: "List", children: [{ type: "ListItem", id: "item", children: ["a", { type: "List", children: [{ type: "ListItem", children: ["x"] }] }, "b"] }] }])).body;
    expect(mixed.match(/id="item"/g)).toHaveLength(1);
  });

  it("writes a data table: columns in a colgroup, cells with px widths for Word and shares elsewhere, a header row as th", () => {
    const { body, text } = render(
      email([
        {
          type: "Table",
          style: { cellPadding: [8, 12], rowBorder: "1px solid #eeeeee" },
          children: [
            { type: "TableRow", props: { header: true }, children: [{ type: "TableCell", style: { width: "60%" }, children: ["Item"] }, { type: "TableCell", style: { textAlign: "right" }, children: ["Price"] }] },
            { type: "TableRow", style: { backgroundColor: "#fafafa" }, children: [{ type: "TableCell", children: ["Notebook"] }, { type: "TableCell", style: { textAlign: "right" }, children: ["$12"] }] },
          ],
        },
      ])
    );
    expect(body).toContain('<table cellpadding="0" cellspacing="0" border="0" width="100%" style="table-layout:fixed;border-collapse:separate"><colgroup><col width="360" style="width:60%"><col width="240" style="width:40%"></colgroup><thead><tr>');
    expect(body).toContain('<th scope="col" width="360" valign="top" style="color:#000;font-family:Arial, Helvetica, sans-serif;font-size:16px;font-weight:700;');
    expect(body).toContain("width:60%;box-sizing:border-box;padding:8px 12px;border-bottom:1px solid #eee\">Item</th>");
    expect(body).toContain('</thead><tbody><tr bgcolor="#fafafa" style="background-color:#fafafa"><td width="360" valign="top" style="color:#000;');
    // The last row has no line below it.
    expect(body).toContain("text-align:right;width:40%;box-sizing:border-box;padding:8px 12px\">$12</td>");
    expect(text).toBe("Item | Price\nNotebook | $12");
  });

  it("keeps a column's share of the table beside one of its own px, the column with no width taking what's left", () => {
    const { body } = render(email([{ type: "Table", children: [{ type: "TableRow", children: [{ type: "TableCell", style: { width: "40%" }, children: ["Share"] }, { type: "TableCell", children: ["Free"] }, { type: "TableCell", style: { width: 120 }, children: ["Px"] }] }] }]));
    const others = body.replace(/<!--\[if mso\]>[\s\S]*?<!\[endif\]-->|<!--\[if !mso\]><!-->|<!--<!\[endif\]-->/g, "");
    expect(others).toMatch(/<col width="\d+" style="width:40%"><col width="\d+" style="width:auto"><col width="120" style="width:120px">/);
    expect(others).toMatch(/style="[^"]*width:40%[^"]*">Share</);
    expect(others).toMatch(/style="[^"]*width:auto[^"]*">Free</);
    expect(others).toMatch(/style="[^"]*width:120px[^"]*">Px</);
    // Classic Outlook reads `width: auto` as no width, its attribute unused, and gives the column the widest column's
    // width: it gets the free column's col and cell with the attribute alone.
    const word = body.replace(/<!--\[if !mso\]><!-->[\s\S]*?<!--<!\[endif\]-->/g, "").replace(/<!--\[if mso\]>|<!\[endif\]-->/g, "");
    expect(word).not.toContain("width:auto");
    expect(word).toMatch(/<col width="\d+" style="width:40%"><col width="(\d+)"><col width="120" style="width:120px">/);
    expect(word).toMatch(/<td width="\d+" valign="top" style="(?![^"]*width:)[^"]*">Free</);
  });

  it("writes a table whose cells share their borders, a row's height and footer rows in tfoot", () => {
    const { body } = render(
      email([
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
    expect(body).toContain('style="table-layout:fixed;border-collapse:collapse"');
    expect(body).toContain('<tbody><tr height="40" style="height:40px">');
    expect(body).toMatch(/<\/tbody><tfoot><tr><td[^>]*>[^<]*C<\/td><\/tr><\/tfoot><\/table>/);
  });

  it("writes a Button's place of its own (on phones by its margins), its link's other attributes and a link to nothing", () => {
    const { head, body } = render(
      email([
        { type: "Button", props: { href: { href: "", target: "_blank" }, attrs: { class: "cta", "data-x": "1" } }, style: { alignSelf: "end" }, mobile: { alignSelf: "start" }, children: ["Go"] },
      ])
    );
    expect(body).toContain('<td align="right"');
    const anchor = /<a [^>]*>/.exec(body)![0];
    expect(anchor).toContain('href=""');
    expect(anchor).toContain('class="cta"');
    expect(anchor).toContain('data-x="1"');
    expect(body).toMatch(/>Go<\/a>/);
    expect(head).toContain("margin-left:0!important;margin-right:auto!important");
  });

  it("keeps a Link's own class beside the class that hides it, in text", () => {
    const link = { type: "Link", props: { href: "#", attrs: { class: "promo", "data-x": "1" } }, children: ["Go"] };
    const anchor = (more: object) => /<a [^>]*>/.exec(render(email([{ type: "Text", children: ["To ", { ...link, ...more }] }])).body)![0];
    expect(anchor({})).toContain('class="promo"');
    for (const hidden of [{ desktop: true }, { mobile: true }]) expect(anchor({ hidden })).toMatch(/class="e[0-9a-z]{5} promo" [^>]*data-x="1"/);
  });

  it("lists what email can't do as asked", () => {
    const { diagnostics } = render(
      email([
        { type: "Row", style: { flexWrap: "wrap", justifyContent: "space-between" }, children: [{ type: "Button", props: { href: "#" }, style: { flex: "none" }, children: ["x"] }] },
        { type: "Column", style: { justifyContent: "center" }, children: [] },
      ])
    );
    expect(diagnostics.map((d) => [d.code, d.severity])).toEqual([
      // What styles and props declare first, then what the email's structure shows.
      ["email/unsupported", "warning"],
      ["email/unsupported", "warning"],
      ["email/degraded", "info"],
      // A Row child of unknown size in classic Outlook (email/width) is the email-clients plugin's.
    ]);
  });

  it("writes a horizontal Menu as one line of plain text, its separators between its links; a vertical one a link to a line", () => {
    const items = [{ text: "Docs", href: "https://example.com/docs" }, { text: "Blog", href: "https://example.com/blog" }];
    expect(render(email([{ type: "Menu", props: { items, separator: "|" } }])).text).toBe("Docs (https://example.com/docs) | Blog (https://example.com/blog)");
    expect(render(email([{ type: "Menu", props: { items, layout: "vertical" } }])).text).toBe("Docs (https://example.com/docs)\n\nBlog (https://example.com/blog)");
  });

  it("wraps a long horizontal Menu's links where they don't fit, and notes where classic Outlook can't", () => {
    const items = (count: number) => Array.from({ length: count }, (_, index) => ({ text: `Section ${index + 1}`, href: `https://example.com/${index}` }));
    const menu = (count: number) => render(email([{ type: "Menu", props: { items: items(count), separator: "|" } }]));
    // Each link and separator an inline-block, onto another line where it doesn't fit; Outlook gets a table row.
    const { body } = menu(4);
    expect(notOutlook(body).match(/<div (class="[^"]+" )?style="display:inline-block;vertical-align:top;font-size:14px">/g)).toHaveLength(7);
    // Outlook's row as wide as the links (centered by its cell), not spread across the email; each link's box too.
    expect(outlookOnly(body)).toContain('<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="top">');
    expect(outlookOnly(body).match(/<td valign="top">/g)).toHaveLength(7);
    expect(body).toContain('<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:5px 15px">');
    expect(menu(4).diagnostics).toEqual([]);
    // That classic Outlook can't wrap it is the email-clients plugin's to say.
    expect(menu(12).diagnostics).toEqual([]);
    // A vertical one's links are in a Column, where a flex would be ignored: none is given.
    expect(render(email([{ type: "Menu", props: { items: items(2), layout: "vertical" } }])).diagnostics).toEqual([]);
  });

  it("asks no width of a Link or a line of text in a Text, as wide as its text (a Menu's), and still of a Button", () => {
    const menu = { type: "Menu", props: { items: [{ text: "A", href: "https://a.com" }, { text: "B", href: "https://b.com" }], separator: "|" } };
    expect(render(email([menu])).diagnostics.filter((d) => d.code === "email/width")).toEqual([]);
    const button = { type: "Row", children: [{ type: "Button", props: { href: "#" }, style: { flex: "none" }, children: ["x"] }] };
    // A Button of unknown size in a Row: classic Outlook needs its width, which the email-clients plugin says.
    expect(render(email([button])).diagnostics.filter((d) => d.code === "email/width")).toEqual([]);
  });

  it("writes a Video as its thumbnail linked to it, a YouTube video's own by default; a Vimeo video without one as a link, with a warning", () => {
    const youtube = render(email([{ type: "Video", props: { src: "https://youtu.be/dQw4w9WgXcQ", title: "Our <launch>" } }]));
    expect(youtube.body).toContain(
      '<a href="https://youtu.be/dQw4w9WgXcQ" title="Our &lt;launch&gt;"><img src="https://img.youtube.com/vi/dQw4w9WgXcQ/0.jpg" alt="Our &lt;launch&gt;" width="600" border="0" style="display:block;width:100%;max-width:600px;height:auto;border:0"></a>'
    );
    expect(youtube.text).toBe("Our <launch> (https://youtu.be/dQw4w9WgXcQ)");
    const own = render(email([{ type: "Video", props: { src: "https://vimeo.com/76979871", thumbnail: "https://example.com/t.png" } }]));
    expect(own.body).toContain('<img src="https://example.com/t.png" alt="Video"');
    expect(own.diagnostics.filter((d) => d.code === "email/video-thumbnail")).toEqual([]);
    const vimeo = render(email([{ type: "Video", props: { src: "https://vimeo.com/76979871" } }]));
    expect(vimeo.body).toContain('<a href="https://vimeo.com/76979871">Video</a>');
    expect(vimeo.diagnostics.map((d) => [d.code, d.path])).toContainEqual(["email/video-thumbnail", "root.children[0].props.thumbnail"]);
    // In a Grid, at its place in the template, not in the Rows the Grid lays it out in.
    const text = { type: "Text", children: ["a"] };
    const grid = render(email([text, { type: "Grid", children: [text, { type: "Video", props: { src: "https://vimeo.com/76979871" } }] }]));
    expect(grid.diagnostics.map((d) => [d.code, d.path])).toContainEqual(["email/video-thumbnail", "root.children[1].children[1].props.thumbnail"]);
  });

  describe("a Layer", () => {
    const photo = { src: "https://example.com/hero.jpg", width: 1200, height: 600 };
    const layer = (children: unknown[], style: Record<string, unknown> = {}) => email([{ type: "Layer", id: "hero", style, children }]);
    const image = (style: Record<string, unknown> = { width: "100%" }, src: unknown = photo) => ({ type: "Image", props: { src, alt: "Sea" }, style });
    const over = { type: "Column", children: [{ type: "Text", children: ["Summer sale"] }] };

    it("draws its Image as the cell's background, as tall as the image at the Layer's width, for every client and Outlook", () => {
      const { body, diagnostics } = render(layer([image(), over], { alignItems: "center", justifyItems: "center" }));
      expect(body).toContain('<td background="https://example.com/hero.jpg" height="300" valign="middle" align="center" style="height:300px;background-image:url(https://example.com/hero.jpg);background-size:cover;background-position:center;background-repeat:no-repeat">');
      // Outlook takes neither: a VML rectangle the image fills, with the words in its text box.
      expect(outlookOnly(body)).toContain('<v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" alt="Sea" style="width:600px;height:300px"><v:fill type="frame" src="https://example.com/hero.jpg"></v:fill><v:textbox inset="0,0,0,0">');
      expect(outlookOnly(body)).toContain("</v:textbox></v:rect>");
      expect(body).toContain("Summer sale");
      expect(body).not.toContain("<img");
      // Without a height it keeps the desktop one on phones, which a page doesn't: noted.
      expect(diagnostics.map((d) => [d.code, d.severity, d.path])).toEqual([["email/layer-phone", "info", "root.children[0].style.height"]]);
      expect(render(layer([image(), over], { height: 240 })).body).toContain('height="240"');
    });

    it("writes its picture's URL unquoted in the style, which Gmail and Outlook.com keep, with what would end it encoded", () => {
      // A quoted url() makes Gmail and Outlook.com on the web drop the whole style attribute.
      expect(render(layer([image(), over])).body).not.toContain("url(&quot;");
      const odd = { ...photo, src: "https://example.com/a b/(c)'d\"e\\f.jpg" };
      const { body } = render(layer([image(undefined, odd), over]));
      expect(body).toContain("background-image:url(https://example.com/a%20b/%28c%29%27d%22e%5Cf.jpg);");
      // The attribute and Outlook's VML keep the URL as it was (escaped as HTML).
      expect(body).toContain('background="https://example.com/a b/(c)&#39;d&quot;e\\f.jpg"');
    });

    it("reads its Image's alternate text out, and leaves the image out on phones where it's hidden there", () => {
      const { html, body } = render(layer([image(), over]));
      // A background has no alt: an empty labelled image for screen readers, and the VML's alt for Outlook.
      expect(notOutlook(body)).toContain('<div role="img" aria-label="Sea"></div>');
      expect(outlookOnly(body)).toContain('<v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" alt="Sea"');
      expect(html).not.toContain("background-image:none");
      const hidden = render(layer([{ ...image(), hidden: { mobile: true } }, over]));
      const dom = new JSDOM(hidden.html).window.document;
      const cell = dom.querySelector("td[background]")!;
      const rules = dom.querySelector("style")!.textContent!;
      // On phones, no image and no image's height: as tall as the words over it, as on a page.
      for (const name of cell.className.split(" ")) expect(rules).toContain(`.${name}{`);
      expect(rules).toMatch(new RegExp(`\\.(${cell.className.split(" ").join("|")})\\{[^}]*background-image:none!important[^}]*height:auto!important`));
      expect(dom.querySelector('div[role="img"]')!.className).not.toBe("");
      // Its height on phones is a page's: nothing to note. (Clients that don't apply phone styles are the email-clients
      // plugin's to name.)
      expect(hidden.diagnostics).toEqual([]);
    });

    it("says what an email can't draw: not an Image under one child, an Image narrower than the Layer, a height it can't work out", () => {
      const problems = (children: unknown[], style?: Record<string, unknown>) =>
        (() => {
          try {
            render(layer(children, style));
            return [];
          } catch (error) {
            // What follows from leaving out the Image (checking goes on past it) has a cause.
            return (error as { diagnostics: Array<{ code: string; path: string; message: string; cause?: unknown }> }).diagnostics.filter((d) => d.code === "email/layer" && !d.cause).map((d) => [d.path, d.message]);
          }
        })();
      expect(problems([image(), over, over])).toEqual([["root.children[0]", "In an email, a Layer is an Image with one child over it (drawn as the image's background); this one has 3 children"]]);
      expect(problems([over, image()])).toEqual([["root.children[0]", "In an email, a Layer is an Image with one child over it (drawn as the image's background); this one has a Column under"]]);
      expect(problems([image({ width: 200 }), over])).toEqual([["root.children[0].children[0].style.width", "In an email, a Layer's Image is as wide as the Layer (it's drawn as its background): give it width 100%"]]);
      expect(problems([image({ width: "100%" }, "https://example.com/hero.jpg"), over])).toEqual([
        ["root.children[0].children[0].props.src", "In an email, a Layer is as tall as its Image, which needs its file's width and height (src={{ src, width, height }}); or give the Layer a height"],
      ]);
      expect(problems([image({ width: "100%" }, "https://example.com/hero.jpg"), over], { height: 200 })).toEqual([]);
      // The Image left out, its Layer has a Column alone: that follows from the Image's error, and says so.
      try {
        render(layer([image({ width: 200 }), over]));
      } catch (error) {
        expect((error as { diagnostics: Array<{ code: string; path: string; cause?: unknown }> }).diagnostics.filter((d) => d.cause)).toEqual([
          expect.objectContaining({ code: "email/layer", path: "root.children[0]", cause: { code: "email/layer", path: "root.children[0].children[0].style.width" } }),
        ]);
      }
    });
  });

  it("writes a large email without TextEncoder (Jest's jsdom has none), and leaves its size to the email-clients plugin", () => {
    const many = Array.from({ length: 600 }, (_, i) => ({ type: "Text", children: [`Text ${i} with some words in it to take up room.`] }));
    const encoder = globalThis.TextEncoder;
    try {
      delete (globalThis as { TextEncoder?: unknown }).TextEncoder;
      const big = render(email(many), { blockMap: true });
      expect(big.html.length).toBeGreaterThan(102_400);
      // Gmail's clip is the email-clients plugin's (its checkOutput), not core's.
      expect(big.diagnostics.map((d) => d.code)).not.toContain("email/size");
      expect(big.blocks!.entries.length).toBeGreaterThan(600);
    } finally {
      globalThis.TextEncoder = encoder;
    }
  });

  it("writes the plain-text version, without the preview text", () => {
    const { text } = render(email([{ type: "Heading", children: ["Hi"] }, { type: "Button", props: { href: "https://example.com" }, children: ["Go"] }], { props: { width: 600, previewText: "Preview" } }));
    expect(text).toBe("HI\n\nGo (https://example.com)");
  });

  it("is the same every time for the same template", () => {
    const template = email([{ type: "Row", children: [{ type: "Column", hidden: { mobile: true } }, { type: "Column" }] }]);
    expect(render(template).html).toBe(render(template).html);
  });

  it("hides on phones at the width it's told, where its phone styles start at its own", () => {
    const hidden = email([{ type: "Text", hidden: { mobile: true }, mobile: { fontSize: 20 }, children: ["Words"] }]);
    const told = render(hidden, { hideBelow: 480 }).head;
    expect(told).toMatch(/@media \(max-width: 620px\)\{\.e\w+\{font-size:20px!important[^}]*\}\}@media \(max-width: 480px\)\{\.e\w+\{display:none!important\}\}/);
    expect(render(hidden).head).toMatch(/@media \(max-width: 620px\)\{\.e\w+\{display:none!important\}\}/);
    const onDesktop = render(email([{ type: "Text", hidden: { desktop: true }, children: ["Words"] }]), { hideBelow: 480 }).head;
    expect(onDesktop).toMatch(/@media \(max-width: 480px\)\{\.e\w+\{display:table-row!important\}\}/);
  });

  it("gives an Image a share of its cell on phones where it has a maximum", () => {
    const { head } = render(email([{ type: "Image", props: { src: "https://example.com/a.png" }, style: { width: "40%", maxWidth: 100 }, mobile: { width: "80%", maxWidth: "80%" } }]));
    expect(head).toContain("width:80%!important;max-width:80%!important");
  });

  it("hides a Section at the width it's told, not its own", () => {
    const words = { type: "Column", children: [{ type: "Text", children: ["Hi"] }] };
    const { head, body } = render(email([{ type: "Section", hidden: { mobile: true }, children: [words] }, { type: "Section", hidden: { desktop: true }, children: [words] }]), { hideBelow: 480 });
    expect(head).toMatch(/@media \(max-width: 480px\)\{\.\w+\{display:none!important\}\.\w+\{display:table-row!important\}\}/);
    expect(body).toContain("<!--[if !mso]><!--><tr");
  });

  describe("drawn as part of a wider email (phoneBelow)", () => {
    /** Each @media query's rules, those of the same query together. */
    const media = (head: string) => {
      const out: Record<string, string> = {};
      for (const [, query, rules] of head.matchAll(/@media \(([^)]*)\)\{((?:[^{}]*\{[^{}]*\})*)\}/g)) out[query] = (out[query] ?? "") + rules;
      return out;
    };
    // A 300px part, its words hidden on phones and larger there, with a Section of its own.
    const part = {
      root: {
        type: "Email",
        props: { width: 300 },
        children: [
          { type: "Text", hidden: { mobile: true }, mobile: { fontSize: 20 }, children: ["Words"] },
          { type: "Section", style: { padding: { top: 0, right: 10, bottom: 0, left: 10 } }, children: [{ type: "Text", children: ["Band"] }] },
          { type: "Section", children: [{ type: "Text", children: ["Plain band"] }] },
        ],
      },
    };

    it("is on a phone where the wider email is: its phone styles and hiding switch there, its desktop styles above it", () => {
      const { head } = render(part, { phoneBelow: 620 });
      const rules = media(head);
      expect(Object.keys(rules).sort()).toEqual(["max-width: 620px"]);
      expect(rules["max-width: 620px"]).toMatch(/\{font-size:20px!important[^}]*\}/);
      expect(rules["max-width: 620px"]).toContain("{display:none!important}");
      // Without it, where its own width puts it.
      expect(Object.keys(media(render(part).head))).toEqual(["max-width: 320px"]);
    });

    it("fills the window there, past its own width, each run of content and each Section's content, and only there", () => {
      const { head, body } = render(part, { phoneBelow: 620 });
      const fills = [...body.matchAll(/class="(\w+)"[^>]*style="max-width:300px"/g)].map(([, name]) => name);
      expect(fills).toHaveLength(3);
      for (const name of fills) expect(media(head)["max-width: 620px"]).toContain(`.${name}{max-width:none!important}`);
      // Where it's on a phone at its own width, or isn't told, its content is as wide as it is.
      for (const options of [{ phoneBelow: 320 }, {}]) expect(render(part, options).head).not.toContain("max-width:none");
    });

    it("draws a Row's child as its cell, filling it (cell): its sizes the Row's, and its phone width where its Row stays side by side", () => {
      // A 300px part, a Row's only child in it, half as wide as the Row and a quarter on phones, at most 280px.
      const cell = { root: { type: "Email", props: { width: 300 }, children: [{ type: "Row", children: [{ type: "Text", style: { width: "50%", maxWidth: 280 }, mobile: { width: "25%" }, children: ["Words"] }] }] } };
      const path = "root.children[0].children[0]";
      // Not told: half of its 300px, as any Row's child.
      expect(render(cell).body).toContain("max-width:150px");
      // Told: it fills its cell, its limit in px its own, its phone width its own where its Row stacks.
      const own = render(cell, { cell: { path, stacksOnPhones: true } });
      expect(own.body).not.toContain("max-width:150px");
      expect(own.body).toContain("max-width:280px");
      expect(own.head).toContain("width:25%!important");
      // Where its Row stays side by side, its phone width is its cell's.
      expect(render(cell, { cell: { path, stacksOnPhones: false } }).head).not.toContain("25%");
      // Nothing at that place: nothing changes.
      expect(render(cell, { cell: { path: "root.children[1]", stacksOnPhones: false } }).html).toBe(render(cell).html);
    });

    it("keeps a Row child's phone limit (cell), its own in its cell where its Row stays side by side too, a share of it as well", () => {
      const limited = (maxWidth: number | string) => ({ root: { type: "Email", props: { width: 300 }, children: [{ type: "Row", children: [{ type: "Text", mobile: { maxWidth }, children: ["Words"] }] }] } });
      for (const stacksOnPhones of [true, false]) {
        const cell = { cell: { path: "root.children[0].children[0]", stacksOnPhones } };
        expect(render(limited(120), cell).head).toContain("max-width:120px!important");
        expect(render(limited("50%"), cell).head).toContain("50%!important");
      }
    });

    it("leaves out a Row child's limit that's a share of the Row (cell), which its cell took already", () => {
      // 40% of a 300px Row: 120px, which its cell is as wide as already.
      const share = { root: { type: "Email", props: { width: 300 }, children: [{ type: "Row", children: [{ type: "Text", style: { maxWidth: "40%" }, children: ["Words"] }] }] } };
      expect(render(share).body).toContain("max-width:120px");
      const drawn = render(share, { cell: { path: "root.children[0].children[0]", stacksOnPhones: true } }).body;
      expect(drawn).not.toContain("120px");
      expect(drawn).toContain("max-width:300px");
    });
  });

  describe("an Html block", () => {
    const block = (html: string, extra: Record<string, unknown> = {}) => ({ type: "Html", props: { html }, ...extra });

    it("writes its markup as it is, in its place in the stack, in the text around it, as on a page", () => {
      const { body, text } = render(email([block('<a href="https://example.com">Buy <b>now</b></a>'), { type: "Text", children: ["Hi"] }, block("<hr>", { props: { html: "<hr>", text: "Our own words" } })]));
      expect(notOutlook(body)).toMatch(/<tr><td><div style="[^"]*font-size:16px[^"]*"><a href="https:\/\/example\.com">Buy <b>now<\/b><\/a><\/div><\/td><\/tr>/);
      expect(notOutlook(body)).toMatch(/<tr><td><div style="color:#000;[^"]*"><hr><\/div><\/td><\/tr>/);
      expect(text).toBe("Buy now\n\nHi\n\nOur own words");
    });

    it("is in the template's text size in a stacking Row's cell, whose own is 0", () => {
      const { body } = render(email([{ type: "Row", children: [{ type: "Column", children: [block("<a>One</a> <a>Two</a>")] }] }], { style: { fontSize: 14 } }));
      expect(body).toMatch(/<div style="[^"]*;font-size:14px"><a>One<\/a> <a>Two<\/a><\/div>/);
    });

    it("closes what its markup leaves open at its end, as on a page", () => {
      const { body } = render(email([block('<a href="https://example.com"><b>Buy'), { type: "Text", children: ["After"] }]));
      expect(body).toMatch(/<div style="[^"]*"><a href="https:\/\/example\.com"><b>Buy<\/b><\/a><\/div>/);
    });

    it("keeps its id, and is hidden where it's hidden", () => {
      const { body } = render(email([block("<p>Sale</p>", { id: "sale", hidden: { mobile: true } })]));
      expect(body).toMatch(/<tr class="[^"]+"><td><div id="sale" style="[^"]*font-size:16px[^"]*"><p>Sale<\/p><\/div><\/td><\/tr>/);
    });
  });

  describe("a Row whose children wrap as words do", () => {
    const words = (style: Record<string, unknown> = {}) => render(email([{ type: "Row", props: { stackOnMobile: false }, style: { flexWrap: "words", justifyContent: "center", lineHeight: "normal", ...style }, children: [{ type: "Text", style: { flex: "none" }, children: ["One"] }, { type: "Text", style: { flex: "none" }, children: ["Two"] }] }])).body;

    it("has a real space between them, of the text's font and size, in every client but Outlook's table", () => {
      const body = words({ letterSpacing: 2 });
      expect(notOutlook(body)).toMatch(/<\/div> <div[^>]*display:inline-block/);
      expect(body).toMatch(/<td align="center" style="font-family:Arial, Helvetica, sans-serif;font-size:16px;letter-spacing:2px;text-align:center">/);
      expect(outlookOnly(body)).not.toContain(" </td>");
    });

    it("leaves a wrapping Row's children touching, in a cell of no text", () => {
      const body = render(email([{ type: "Row", props: { stackOnMobile: false }, style: { flexWrap: "wrap" }, children: [{ type: "Text", style: { flex: "none" }, children: ["One"] }, { type: "Text", style: { flex: "none" }, children: ["Two"] }] }])).body;
      expect(body).toContain("font-size:0");
      expect(notOutlook(body)).not.toMatch(/<\/div> <div/);
    });
  });

  it("writes no line height where it's the font's own, and says nothing to Outlook about one", () => {
    const { body } = render(email([{ type: "Text", style: { lineHeight: "normal", fontSize: 14 }, mobile: { fontSize: 20 }, children: ["Words"] }]));
    expect(body).toContain('style="margin:0;color:#000;font-family:Arial, Helvetica, sans-serif;font-size:14px;text-align:left"');
    const { head } = render(email([{ type: "Text", style: { lineHeight: "normal", fontSize: 14 }, mobile: { fontSize: 20 }, children: ["Words"] }]));
    expect(head).toContain("font-size:20px!important");
    expect(head).not.toContain("line-height");
  });

  it("notes overflow: hidden only on a Column or Grid it can't cut off: one without a box of its own", () => {
    const text = (t: string) => ({ type: "Text", children: [t] });
    const cases: Array<[string, Record<string, unknown>]> = [
      ["Column, bare", { type: "Column", style: { overflow: "hidden" }, children: [text("a")] }],
      ["Column, height and background", { type: "Column", style: { height: 100, backgroundColor: "#eee", overflow: "hidden" }, children: [text("a")] }],
      ["Column, width", { type: "Column", style: { width: 300, overflow: "hidden" }, children: [text("a")] }],
      ["Column, padding", { type: "Column", style: { padding: 8, overflow: "hidden" }, children: [text("a")] }],
      ["Grid, bare", { type: "Grid", props: { columns: 2 }, style: { overflow: "hidden" }, children: [text("a"), text("b")] }],
      ["Grid, height and background", { type: "Grid", props: { columns: 2 }, style: { height: 100, backgroundColor: "#eee", overflow: "hidden" }, children: [text("a"), text("b")] }],
    ];
    for (const [label, node] of cases) {
      const { body, diagnostics } = render(email([node]), { plugins: [] });
      const cut = /overflow:hidden/.test(body.replace("display:none;max-height:0;overflow:hidden", ""));
      const noted = diagnostics.some((d) => d.code === "email/degraded" && d.path.endsWith(".style.overflow"));
      // Noted exactly where nothing is cut off.
      expect([label, noted]).toEqual([label, !cut]);
    }
  });

  it("starts what's in a box of its own height at its top, as on a page", () => {
    const { body } = render(email([{ type: "Column", style: { height: 40, padding: 1 }, children: [{ type: "Text", children: ["Words"] }] }]));
    expect(body).toMatch(/<td height="40" valign="top"/);
    expect(render(email([{ type: "Column", style: { padding: 1 }, children: [{ type: "Text", children: ["Words"] }] }])).body).not.toContain('valign="top"');
  });

  it("sets an Image in text in the line, by where it says; alone, as a block", () => {
    const image = { type: "Image", props: { src: "https://example.com/a.png" }, style: { width: 100, verticalAlign: "middle" } };
    expect(render(email([{ type: "Text", children: [image] }])).body).toMatch(/<img[^>]*style="display:inline-block;vertical-align:middle/);
    expect(render(email([{ ...image, style: { width: 100 } }])).body).toMatch(/<img[^>]*style="display:block;width/);
  });

  it("places an Image on phones by its margins, and gives a share of its cell on phones where it has a maximum", () => {
    const { head } = render(email([{ type: "Image", props: { src: "https://example.com/a.png" }, style: { width: "40%", maxWidth: 100 }, mobile: { alignSelf: "end", width: "80%", maxWidth: "80%" } }]));
    expect(head).toContain("width:80%!important;max-width:80%!important;margin-left:auto!important;margin-right:0!important");
  });

  it("hides on phones at the width it's told, where its phone styles start at its own", () => {
    const hidden = email([{ type: "Text", hidden: { mobile: true }, mobile: { fontSize: 20 }, children: ["Words"] }]);
    const told = render(hidden, { hideBelow: 480 }).head;
    expect(told).toMatch(/@media \(max-width: 620px\)\{\.e\w+\{font-size:20px!important[^}]*\}\}@media \(max-width: 480px\)\{\.e\w+\{display:none!important\}\}/);
    expect(render(hidden).head).toMatch(/@media \(max-width: 620px\)\{\.e\w+\{display:none!important\}\}/);
    const onDesktop = render(email([{ type: "Text", hidden: { desktop: true }, children: ["Words"] }]), { hideBelow: 480 }).head;
    expect(onDesktop).toMatch(/@media \(max-width: 480px\)\{\.e\w+\{display:table-row!important\}\}/);
  });

  it("writes a Row's direction on its cell, and a Link's other attributes", () => {
    const { body } = render(email([{ type: "Row", props: { stackOnMobile: false, dir: "ltr" }, style: { flexWrap: "wrap" }, children: [{ type: "Link", props: { href: { href: "" }, attrs: { target: "_top" } }, children: [{ type: "Image", props: { src: "https://example.com/a.png" }, style: { width: 10 } }] }] }]));
    expect(body).toContain('dir="ltr"');
    expect(body).toMatch(/<a href="" target="_top"/);
  });

  it.each([["width", { width: Infinity, height: 600 }], ["height", { width: 1200, height: Infinity }]])("rejects an image whose %s is Infinity, and says so", (side, size) => {
    expect(() =>
      render(email([{ type: "Image", props: { src: { src: "https://example.com/image.png", ...size }, alt: "Test" }, style: { width: 300 } }]))
    ).toThrow(`an image's ${side} is its size in px, not Infinity`);
  });
});

describe("a Span's run styles: a size relative to its text's, a text shadow, more attributes and pre-wrap", () => {
  /** The phone rules of the stylesheet, by class. */
  const phone = (html: string) => Object.fromEntries([...(html.match(/@media \(max-width: \d+px\)\{([\s\S]*?)\}\s*(?:@media|<\/style>)/)?.[1] ?? "").matchAll(/\.(\w+)\{([^}]*)\}/g)].map((m) => [m[1], m[2]]));
  const classOf = (body: string, words: string) => new RegExp(`class="(?:[\\w-]+ )*(\\w+)"[^>]*>${escape(words)}`).exec(body)?.[1];

  it("writes a size in em or % in px, of its text's size, and on phones of its text's phone size", () => {
    const { html, body, diagnostics } = render(
      email([
        {
          type: "Text",
          style: { fontSize: 16, lineHeight: 1.5 },
          mobile: { fontSize: 20 },
          children: [
            { type: "Span", style: { fontSize: "1.5em" }, children: ["big", { type: "Span", style: { fontSize: "150%" }, children: ["bigger"] }] },
            { type: "Span", style: { fontSize: "1.5em" }, mobile: { fontSize: "2em" }, children: ["twice"] },
          ],
        },
        // Text with no phone size: the run's is its desktop one there too.
        { type: "Text", style: { fontSize: 10 }, children: [{ type: "Span", style: { fontSize: "50%" }, children: ["small"] }] },
      ])
    );
    expect(diagnostics).toEqual([]);
    expect(body).toMatch(/<span class="\w+" style="font-size:24px;line-height:36px">big<span class="\w+" style="font-size:36px;line-height:54px">bigger<\/span>/);
    expect(body).toMatch(/style="font-size:24px;line-height:36px">twice/);
    expect(body).toMatch(/<span style="font-size:5px;line-height:7.5px">small<\/span>/);
    const rules = phone(html);
    expect(rules[classOf(body, "big")!]).toBe("font-size:30px!important;line-height:45px!important");
    expect(rules[classOf(body, "bigger")!]).toBe("font-size:45px!important;line-height:67.5px!important");
    // A phone size in em: of the text's phone size.
    expect(rules[classOf(body, "twice")!]).toBe("font-size:40px!important;line-height:60px!important");
  });

  it("writes a text shadow and more attributes, and refuses what CSS or HTML would read as more", () => {
    const { body } = render(email([{ type: "Text", children: [{ type: "Span", props: { attrs: { class: "brand", "data-foo": "bar" } }, style: { textShadow: "1px 1px 2px #000" }, children: ["shadowed"] }] }]));
    expect(body).toContain('<span class="brand" data-foo="bar" style="text-shadow:1px 1px 2px #000">shadowed</span>');
    const refused = validateTemplate(email([{ type: "Text", children: [{ type: "Span", props: { attrs: { onclick: "x()" } }, style: { textShadow: "1px 1px red; color: blue", fontSize: "1rem" }, children: ["x"] }] }])).diagnostics;
    expect(refused.map((d) => [d.code, d.path])).toEqual([
      ["prop/invalid", "root.children[0].children[0].props.attrs.onclick"],
      ["style/invalid", "root.children[0].children[0].style.textShadow"],
      ["style/invalid", "root.children[0].children[0].style.fontSize"],
    ]);
  });

  it("writes pre-wrap's spaces as non-breaking ones and its line breaks as <br>, in what it holds too", () => {
    const { body, text } = render(
      email([{ type: "Text", children: ["a  b ", { type: "Span", style: { whiteSpace: "pre-wrap" }, children: [" c  d\n e\tf ", { type: "Span", style: { fontWeight: 700 }, children: ["g   h"] }, { type: "Span", style: { whiteSpace: "normal" }, children: ["i  j"] }] }] }])
    );
    // Text around it as before; a tab stays one, shown by a client that reads white-space; normal inside it, as before.
    expect(body).toContain('>a  b <span style="white-space:pre-wrap">&nbsp;c&nbsp; d<br>&nbsp;e\tf&nbsp;<span style="font-weight:700">g&nbsp;&nbsp; h</span><span style="white-space:normal">i  j</span></span></p>');
    expect(text).toBe("a b c d\ne f g hi j");
  });
});

describe("a TableCell holding Text, Heading and List blocks", () => {
  const cellOf = (children: unknown[], style: Record<string, unknown> = {}) => ({ type: "TableCell", style, children });
  const table = (...rows: unknown[][]) => email([{ type: "Table", children: rows.map((cells, i) => ({ type: "TableRow", props: { header: i === 0 && rows.length > 1 }, children: cells })) }]);

  it("stacks them down a table of its own with its gap, each in its text styles, a header cell's bold", () => {
    const { body, text, diagnostics } = render(
      table(
        [cellOf([{ type: "Heading", props: { level: 3 }, children: ["Head"] }]), cellOf(["Words"])],
        [cellOf([{ type: "Text", children: ["P1"] }, " ", { type: "Text", style: { textAlign: "center" }, children: ["P2"] }], { gap: 8, fontSize: 14 }), cellOf([{ type: "List", children: [{ type: "ListItem", children: ["item"] }] }, { type: "Text", children: ["after"] }])]
      )
    );
    expect(diagnostics).toEqual([]);
    // The cell's size is its blocks' (Outlook doesn't carry it down through their table); the gap below each but the last.
    expect(body).toContain(
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td style="padding-bottom:8px"><p style="margin:0;color:#000;font-family:Arial, Helvetica, sans-serif;font-size:14px;line-height:21px;mso-line-height-rule:exactly;text-align:left">P1</p></td></tr><tr><td><p style="margin:0;color:#000;font-family:Arial, Helvetica, sans-serif;font-size:14px;line-height:21px;mso-line-height-rule:exactly;text-align:center">P2</p></td></tr></table></td>'
    );
    expect(body).toMatch(/<th [^>]*><table role="presentation"[^>]*><tr><td><h3 style="[^"]*font-weight:700[^"]*">Head<\/h3>/);
    expect(body).toContain('<table role="list"');
    // Plain text: a cell's blocks on its row's line.
    expect(text).toBe("Head | Words\nP1 P2 | - item after");
  });

  it("keeps a free column's width and its blocks' table beside a column of its own px", () => {
    const { body } = render(table([cellOf([{ type: "Text", children: ["Fixed"] }], { width: 200 }), cellOf([{ type: "Text", children: ["Free"] }])]));
    // Its opening tag for every client but classic Outlook (which reads the width attribute), then its blocks' table.
    expect(body).toMatch(/<td width="400" valign="top" style="[^"]*width:auto;box-sizing:border-box"><!--<!\[endif\]--><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td><p [^>]*>Free<\/p>/);
  });

  it("refuses text or an inline element beside them, saying to put it in a Text; takes an Image; says a gap a cell of words doesn't use", () => {
    const mixed = validateTemplate(table([cellOf(["Words ", { type: "Span", children: ["run"] }, { type: "Text", children: ["Block"] }, { type: "Image", props: { src: { src: "https://example.test/a.png", width: 10, height: 10 }, alt: "" } }])]));
    expect(mixed.diagnostics).toEqual([
      expect.objectContaining({ code: "children/text-not-allowed", path: "root.children[0].children[0].children[0].children[0]", message: expect.stringContaining("A TableCell holds text and inline elements, or Text, Heading and List blocks, not both: put this text in a Text") }),
      expect.objectContaining({ code: "children/not-allowed", path: "root.children[0].children[0].children[0].children[1]", message: expect.stringContaining("put this Span in a Text") }),
    ]);
    const image = render(table([cellOf([{ type: "Text", children: ["Block"] }, { type: "Image", props: { src: { src: "https://example.test/a.png", width: 10, height: 10 }, alt: "" } }])]));
    expect(image.diagnostics).toEqual([]);
    expect(image.body).toMatch(/<td><p [^>]*>Block<\/p><\/td><\/tr><tr><td[^>]*><img /);
    expect(render(table([cellOf(["Words"], { gap: 8 })])).diagnostics).toEqual([
      expect.objectContaining({ code: "style/ignored", severity: "warning", path: "root.children[0].children[0].children[0].style.gap" }),
    ]);
  });
});

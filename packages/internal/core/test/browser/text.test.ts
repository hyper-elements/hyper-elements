/**
 * Raised and lowered text in Chromium: a superscript or subscript doesn't push
 * its line apart (a paragraph with one is as tall as one without), in the Page
 * and the Email.
 */
import { chromium, type Browser } from "playwright";
import { renderTemplate } from "../../src/writers";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => browser?.close());

const template = (root: "Page" | "Email") => ({
  root: {
    type: root,
    props: { width: 600 },
    children: [
      { type: "Text", id: "plain", children: ["Brand name and words"] },
      { type: "Text", id: "raised", children: ["Brand", { type: "Span", style: { verticalAlign: "super" }, children: ["®"] }, " name and words"] },
      { type: "Text", id: "lowered", children: ["H", { type: "Span", style: { verticalAlign: "sub" }, children: ["2"] }, "O and words"] },
    ],
  },
});

for (const root of ["Page", "Email"] as const) {
  it.each(["mobile", "desktop"] as const)(`hides merge tags and line breaks only on %s (${root})`, async (device) => {
    const hidden = { [device]: true };
    const fallback = { type: "Span", hidden: device === "mobile" ? { desktop: true } : { mobile: true }, children: ["there"] };
    const children = [
      { type: "Text", children: ["Hello ", { type: "MergeTag", props: { name: "first_name" }, hidden }, fallback] },
      { type: "Text", children: ["Order ", { type: "LineBreak", hidden }, "ready"] },
    ];
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.setContent(renderTemplate({ root: { type: root, props: { width: 600 }, children } }).html);
    const desktop = await page.locator("p").allInnerTexts();
    await page.setViewportSize({ width: 375, height: 600 });
    const mobile = await page.locator("p").allInnerTexts();
    await page.close();
    expect(device === "mobile" ? mobile : desktop).toEqual(["Hello there", "Order ready"]);
    expect(device === "mobile" ? desktop : mobile).toEqual(["Hello {{first_name}}", "Order\nready"]);
  });

  it.each(["mobile", "desktop"] as const)(`shows a merge tag or its fallback link, whatever the link's class, with the tag hidden on %s (${root})`, async (device) => {
    const hidden = { [device]: true };
    const fallback = { type: "Link", props: { href: "https://example.com", attrs: { class: "promo" } }, hidden: device === "mobile" ? { desktop: true } : { mobile: true }, children: ["there"] };
    const children = [{ type: "Text", children: ["Hello ", { type: "MergeTag", props: { name: "first_name" }, hidden }, fallback] }];
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.setContent(renderTemplate({ root: { type: root, props: { width: 600 }, children } }).html);
    const desktop = await page.locator("p").innerText();
    await page.setViewportSize({ width: 375, height: 600 });
    const mobile = await page.locator("p").innerText();
    await page.close();
    expect(device === "mobile" ? mobile : desktop).toBe("Hello there");
    expect(device === "mobile" ? desktop : mobile).toBe("Hello {{first_name}}");
  });

  it(`keeps a line with a superscript or subscript as tall as one without (${root})`, async () => {
    const page = await browser.newPage();
    await page.setContent(renderTemplate(template(root)).html);
    const [plain, raised, lowered] = await page.evaluate(() => ["plain", "raised", "lowered"].map((id) => document.getElementById(id)!.getBoundingClientRect().height));
    await page.close();
    expect(raised).toBe(plain);
    expect(lowered).toBe(plain);
  });
}

it("keeps what a stacking Row's child holds with no text size of its own readable: a Video's link, an Image's alternate text (Email)", async () => {
  const video = { type: "Video", id: "video", props: { src: "https://vimeo.com/76979871", title: "Our launch" } };
  const image = { type: "Image", id: "image", props: { src: "https://missing.test/photo.png", alt: "Our team" } };
  const email = {
    root: {
      type: "Email",
      props: { width: 600 },
      style: { fontSize: 18 },
      mobile: { fontSize: 15 },
      children: [{ type: "Row", children: [{ type: "Column", children: [video] }, { type: "Column", children: [image] }] }],
    },
  };
  const page = await browser.newPage();
  await page.setContent(renderTemplate(email).html);
  const sizes = () => page.evaluate(() => ["video", "image"].map((id) => getComputedStyle(document.getElementById(id)!).fontSize));
  const desktop = await sizes();
  const width = await page.evaluate(() => document.getElementById("video")!.getBoundingClientRect().width);
  await page.setViewportSize({ width: 400, height: 800 });
  const phone = await sizes();
  await page.close();
  expect(desktop).toEqual(["18px", "18px"]);
  expect(width).toBeGreaterThan(0);
  expect(phone).toEqual(["15px", "15px"]);
});

// A word wider than its column (a long link) breaks onto the next line: the column keeps its width and the window
// doesn't scroll sideways, on a phone and in a column of a desktop's Row.
for (const root of ["Page", "Email"] as const) {
  it(`breaks a word too long for its column onto the next line (${root})`, async () => {
    const word = "https://example.com/an/address/far/too/long/for/its/column/on/any/screen";
    const template = {
      root: {
        type: root,
        props: { width: 600 },
        children: [
          { type: "Row", props: { stackOnMobile: false }, children: [{ type: "Column", id: "column", children: [{ type: "Text", id: "text", children: [word] }] }, { type: "Column", children: [{ type: "Text", children: ["Beside it"] }] }] },
        ],
      },
    };
    for (const width of [375, 800]) {
      const page = await browser.newPage({ viewport: { width, height: 600 } });
      await page.setContent(renderTemplate(template).html);
      const { scroll, column, text, lines } = await page.evaluate(() => {
        const box = (id: string) => document.getElementById(id)!.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(document.getElementById("text")!);
        return { scroll: document.scrollingElement!.scrollWidth - window.innerWidth, column: box("column").right, text: range.getBoundingClientRect().right, lines: range.getClientRects().length };
      });
      await page.close();
      expect(scroll).toBe(0);
      expect(text).toBeLessThanOrEqual(column + 0.5);
      expect(lines).toBeGreaterThan(1);
    }
  });
}

it("keeps a narrow Button's words whole, and still breaks a long link in text rather than widen its column (Email)", async () => {
  // As e3-fresh/g-0054 in captures of Elements 0.3.0: a 50% Button in a third of the email, narrower than its padding,
  // drew its label a letter a line in Gmail. A long link in a Text still breaks onto the next line.
  const link = "https://example.com/an/unusually/long/path/that/has/no/spaces/in/it/at/all";
  const email = {
    root: {
      type: "Email",
      props: { width: 600 },
      children: [
        {
          type: "Row",
          children: [
            { type: "Column", id: "first", children: [{ type: "Button", id: "button", props: { href: "https://example.com" }, style: { width: "50%", padding: [16, 48] }, children: ["Beginning questions"] }] },
            { type: "Column", id: "second", children: [{ type: "Text", id: "link", children: [link] }] },
            { type: "Column", children: [{ type: "Text", children: ["Third"] }] },
          ],
        },
      ],
    },
  };
  const page = await browser.newPage({ viewport: { width: 700, height: 800 } });
  await page.setContent(renderTemplate(email).html);
  const { lines, columns, linkLines } = await page.evaluate(() => {
    const linesOf = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
    };
    const width = (id: string) => Math.round(document.getElementById(id)!.getBoundingClientRect().width);
    return { lines: linesOf(document.querySelector("#button a")!), columns: [width("first"), width("second")], linkLines: linesOf(document.getElementById("link")!) };
  });
  await page.close();
  expect(lines).toBe(2);
  expect(columns).toEqual([200, 200]);
  expect(linkLines).toBeGreaterThan(1);
});

it("leaves no width between a Page's phones and its desktops, on a screen whose windows aren't whole pixels wide", async () => {
  // Only a real scale factor gives a frame such a width: Playwright's emulated one rounds it.
  const scaled = await chromium.launch({ args: ["--force-device-scale-factor=2"] });
  try {
    const page = await (await scaled.newContext({ viewport: null })).newPage();
    const greeting = ["Hello ", { type: "MergeTag", props: { name: "first_name" }, hidden: { mobile: true } }, { type: "Span", hidden: { desktop: true }, children: ["there"] }];
    const order = ["Order ", { type: "LineBreak", hidden: { desktop: true } }, "ready"];
    const children = [greeting, order].map((children) => ({ type: "Text", children }));
    for (const mobile of [480, 600]) {
      const { html } = renderTemplate({ root: { type: "Page", props: { width: 900, breakpoints: { mobile } }, children } });
      const shown: Record<string, string[]> = {};
      for (const width of [mobile, mobile + 0.5, mobile + 1]) {
        await page.setContent(`<iframe style="border:0;width:${width}px"></iframe>`);
        await page.locator("iframe").evaluate((frame, html) => new Promise((done) => {
          (frame as HTMLIFrameElement).onload = done;
          (frame as HTMLIFrameElement).srcdoc = html;
        }).then(() => undefined), html);
        const frame = page.frames()[1];
        expect(await frame.evaluate(() => document.documentElement.getBoundingClientRect().width)).toBe(width);
        shown[width] = await frame.locator("p").allInnerTexts();
      }
      const desktop = ["Hello {{first_name}}", "Order ready"];
      expect(shown).toEqual({ [mobile]: ["Hello there", "Order\nready"], [mobile + 0.5]: desktop, [mobile + 1]: desktop });
    }
  } finally {
    await scaled.close();
  }
});

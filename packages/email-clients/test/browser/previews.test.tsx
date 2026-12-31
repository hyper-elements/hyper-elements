/**
 * The preview files, opened in Chromium as a person or an agent opens them (file://): each client's draws the email in
 * a sandboxed frame, with each block's template path on its element, and says it's done (`data-email-client-ready`);
 * the email's own scripts, handlers and navigation never run, and nothing is fetched but its images (and fonts).
 */
import React from "react";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { Button, Column, Email, Heading, Html, Image, Row, Section, Span, Text } from "@hyper-elements/react";
import { PREVIEW_CLIENTS, renderInEmailClients } from "../../src/index";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

const dir = mkdtempSync(join(tmpdir(), "email-client-previews-"));

/**
 * The fonts the models were measured with are on a Mac: there every preview here draws "ok". Elsewhere (CI's Linux) some
 * aren't (Helvetica Neue, for Outlook's Aptos; Georgia), and the preview says so: "incomplete", with only fonts missing.
 */
const MAC = process.platform === "darwin";
const onlyFonts = (missing: Array<{ kind: string }>) => missing.filter((m) => m.kind !== "font" && m.kind !== "substituted");

/**
 * A preview file opened in a page, once its runtime says it's done: what reached the network (a request the CSP blocks
 * never does), and its errors (but the CSP's reports and the made-up images' 404s).
 */
async function open(filename: string, html: string, options: { images?: "missing"; fonts?: "unreachable" } = {}): Promise<{ page: Page; ready: string | null; requests: string[]; errors: string[]; findings: Findings }> {
  const file = join(dir, filename);
  writeFileSync(file, html);
  const page = await browser.newPage();
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("console", (message) => message.type() === "error" && !/Content Security Policy|status of 404/.test(message.text()) && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  // Every request that gets past the CSP: the fonts from this package's fonts/ (as jsDelivr will serve them), the
  // made-up images as a PNG (or a 404), anything else stopped here.
  await page.route(/^https?:/, (route) => {
    const url = route.request().url();
    requests.push(url);
    const font = /^https:\/\/cdn\.jsdelivr\.net\/npm\/@hyper-elements\/email-clients@[^/]+\/fonts\/([\w.-]+\.woff2)$/.exec(url);
    if (font && options.fonts !== "unreachable") return route.fulfill({ status: 200, contentType: "font/woff2", body: readFileSync(join(FONTS, font[1]!)) });
    // A web font that loads (one of this package's own files), beside the made-up ones that 404.
    if (url === "https://example.test/brand-regular.woff2") return route.fulfill({ status: 200, contentType: "font/woff2", body: readFileSync(join(FONTS, "selawk.woff2")) });
    if (url.startsWith("https://example.test/")) return options.images === "missing" || !url.endsWith(".png") ? route.fulfill({ status: 404, body: "" }) : route.fulfill({ status: 200, contentType: "image/png", body: PNG });
    return route.abort();
  });
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(() => document.documentElement.hasAttribute("data-email-client-ready"), null, { timeout: 20000 });
  const ready = await page.evaluate(() => document.documentElement.getAttribute("data-email-client-ready"));
  const findings = await page.evaluate(() => JSON.parse(document.getElementById("email-client-findings")!.textContent!));
  return { page, ready, requests, errors, findings };
}

interface Findings {
  ready: string;
  error: string | null;
  missing: Array<{ kind: string; family?: string; src?: string }>;
  fonts: Array<{ family: string; verified: string }>;
  removed: Array<{ what: string; count: number }>;
  diagnostics: Array<{ code: string; severity: string; path: string; clients: string[]; message: string; fix: string }>;
  [key: string]: unknown;
}

const FONTS = join(__dirname, "../../fonts");
/** A 1×1 PNG. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const email = (
  <Email width={600}>
    <Section style={{ backgroundColor: "#f3f4f6", padding: 24 }}>
      <Heading level={1}>Your order is on its way</Heading>
      <Row style={{ gap: 16 }}>
        <Column>
          <Text>Order #10482 ships tomorrow, packed with care.</Text>
        </Column>
        <Column>
          <Button href="https://example.test/orders/10482">Track it</Button>
        </Column>
      </Row>
    </Section>
    <Image src={{ src: "https://example.test/hero.png", width: 600, height: 300 }} alt="Hero" />
  </Email>
);

describe("a preview file in Chromium", () => {
  it.each([...PREVIEW_CLIENTS])("draws the email as %s does, each block marked with its path", async (client) => {
    const { previews } = await renderInEmailClients(email, { emailClients: [client] });
    const { page, ready, errors, findings } = await open(previews[0]!.filename, previews[0]!.html);
    try {
      expect([findings.error, onlyFonts(findings.missing)]).toEqual([null, []]);
      if (MAC) expect([ready, findings.missing]).toEqual(["ok", []]);
      else expect(ready).toBe(findings.missing.length ? "incomplete" : "ok");
      expect(findings).toMatchObject({ version: 1, client, width: previews[0]!.width });
      const frame = page.frames().find((f) => f !== page.mainFrame())!;
      expect(await frame.evaluate(() => document.body.innerText)).toContain("Your order is on its way");
      const paths = await frame.evaluate(() => [...document.querySelectorAll("[data-el-path]")].map((el) => el.getAttribute("data-el-path")));
      expect(paths).toEqual(expect.arrayContaining(["root.children[0]", "root.children[0].children[0]", "root.children[0].children[1].children[1].children[0]"]));
      // The frame is as wide as the client shows the email, and as tall as what it shows.
      const box = await page.locator("#frames iframe:not([hidden])").boundingBox();
      expect(box!.width).toBe(previews[0]!.width);
      expect(box!.height).toBeGreaterThan(200);
      // Both frames keep their width side by side in a window narrower than the two (the client's and the baseline
      // were measured that way): a frame squeezed below the client's width would cross the email's breakpoints.
      await page.setViewportSize({ width: 1000, height: 720 });
      await page.evaluate(() => document.querySelectorAll("#frames iframe").forEach((f) => ((f as HTMLIFrameElement).hidden = false)));
      const widths = await page.locator("#frames iframe").evaluateAll((frames) => frames.map((f) => f.getBoundingClientRect().width));
      expect(widths.length).toBeGreaterThan(1);
      expect(widths.every((w) => w === previews[0]!.width)).toBe(true);
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  });

  it("compiles the models only because the CSP allows WebAssembly: without 'wasm-unsafe-eval', the preview says it failed", async () => {
    const { previews } = await renderInEmailClients(email, { emailClients: ["gmail"] });
    const refused = previews[0]!.html.replace(" 'wasm-unsafe-eval'", "");
    expect(refused).not.toBe(previews[0]!.html);
    const { page, ready, findings } = await open("no-wasm.html", refused);
    try {
      expect(ready).toBe("error");
      expect(findings.error).toMatch(/WebAssembly|wasm|Content Security Policy/i);
    } finally {
      await page.close();
    }
  });

  it("runs none of the email's scripts, handlers or navigation, and fetches only its images", async () => {
    const hostile = [
      "<script>parent.document.title='pwned-script'</script>",
      '<img src="https://example.test/x.png" onerror="parent.document.title=\'pwned-handler\'">',
      '<a href="javascript:parent.document.title=\'pwned-link\'" id="evil">x</a>',
      '<meta http-equiv="refresh" content="0;url=https://evil.example/">',
      '<form action="https://evil.example/"><input name="q"></form>',
      '<link rel="stylesheet" href="https://evil.example/s.css">',
      '<iframe src="https://evil.example/frame"></iframe>',
      "<!--[if !mso]><!--><script>parent.document.title='pwned-comment'</script><!--<![endif]-->",
      "</script><script>document.title='pwned-shell'</script>",
    ].join("");
    const element = (
      <Email width={600}>
        <Text>Before</Text>
        <Html html={hostile} />
      </Email>
    );
    for (const client of PREVIEW_CLIENTS) {
      const { previews } = await renderInEmailClients(element, { emailClients: [client] });
      const { page, ready, requests } = await open(`hostile-${client}.html`, previews[0]!.html);
      try {
        await page.waitForTimeout(300);
        const frame = page.frames().find((f) => f.parentFrame() === page.mainFrame())!;
        await frame.locator("#evil").click({ timeout: 2000 }).catch(() => undefined);
        await page.waitForTimeout(200);
        expect([client, ready === "ok" || (!MAC && ready === "incomplete")]).toEqual([client, true]);
        expect([client, await page.title()]).toEqual([client, expect.not.stringContaining("pwned")]);
        expect([client, page.url()]).toEqual([client, expect.stringMatching(/^file:/)]);
        // Only its image, and the preview's own stand-in fonts.
        expect([client, requests.filter((url) => !url.startsWith("https://example.test/") && !url.startsWith("https://cdn.jsdelivr.net/npm/@hyper-elements/email-clients@"))]).toEqual([client, []]);
      } finally {
        await page.close();
      }
    }
  });
});

describe("what a preview lists, and when it's incomplete", () => {
  it.each([false, true])("ignores fonts used only by display:none text in Yahoo on Mac (dark: %s)", async (dark) => {
    const body = '<p style="font-family:Arial,sans-serif">Sample</p>';
    const missing = "Unavailable Preheader Test Font";
    const span = `<span style="display:block;font-family:${missing},Arial">Inbox preview</span>`;
    const read = async (before: string) => {
      const { previews } = await renderInEmailClients(`<!doctype html><html><body>${before}${body}</body></html>`, {
        emailClients: ["yahoo"], computers: ["mac"], fonts: "inline", dark,
      });
      const preview = previews.find((p) => p.dark === dark)!;
      const { page, ready, findings } = await open(preview.filename, preview.html);
      try {
        return { ready, missing: findings.missing, fonts: findings.fonts };
      } finally {
        await page.close();
      }
    };
    const control = await read("");
    expect(control.ready).toBe("ok");
    // Same missing family in visible and hidden text: its warning must survive.
    const hidden = `<div style="display:none">${span}</div>`;
    const visible = await read(hidden + span);
    expect(visible.ready).toBe("incomplete");
    expect(visible.missing).toContainEqual({ kind: "font", family: missing });
    // The preheader inherits Yahoo's default font. A nested run can name another font of its own.
    expect(await read('<div style="display:none">Inbox preview</div>' + hidden)).toEqual(control);
    // Whitespace in an otherwise empty table cell collapses completely.
    expect(await read(hidden + `<table><tr><td style="font-family:${missing}"> \n </td></tr></table>`)).toEqual(control);
  });

  it.each([
    ["input value", "", '<input value="Visible label" style="font-family:MissingGeometryFont">'],
    ["quotation marks", "", '<q style="font-family:MissingGeometryFont"><span style="font-family:Arial">Quote</span></q>'],
    ["first letter", "<style>p::first-letter{font-family:MissingGeometryFont}</style>", "<p>Message</p>"],
    ["spacer cell", "", '<table><tr><td style="font-family:MissingGeometryFont">&nbsp;</td></tr></table>'],
    ["inline space", "", 'A<span style="font-family:MissingGeometryFont"> </span>B'],
    ["preformatted spaces", "", '<pre style="font-family:MissingGeometryFont">   </pre>'],
    ["list marker", "", '<ol><li style="font-family:MissingGeometryFont"><span style="font-family:Arial">Item</span></li></ol>'],
    ["option group's label", "", '<select multiple><optgroup label="Group" style="font-family:MissingGeometryFont"><option style="font-family:Arial">One</option></optgroup></select>'],
    ["empty lines", "", '<div style="font-family:MissingGeometryFont;line-height:normal"><br><br></div>'],
    ["alternate text", "", '<img alt="Logo" style="font-family:MissingGeometryFont">'],
  ])("keeps a missing Yahoo font used by the %s", async (_label, head, content) => {
    const html = `<!doctype html><html><head>${head}</head><body style="font-family:Arial"><div style="display:none;font-family:MissingGeometryFont">Hidden</div>${content}</body></html>`;
    const { previews } = await renderInEmailClients(html, { emailClients: ["yahoo"], computers: ["mac"], fonts: "inline" });
    const { page, ready, findings } = await open(previews[0]!.filename, previews[0]!.html);
    try {
      expect(ready).toBe("incomplete");
      expect(findings.missing).toContainEqual({ kind: "font", family: "MissingGeometryFont" });
    } finally {
      await page.close();
    }
  });

  it.each([
    ["outlook", ""],
    ["apple-mail", '<style>@import url("data:text/css,p%7Bcolor%3Ared%7D");</style>'],
  ] as const)("keeps the model's font report for %s when hidden use is uncertain", async (client, head) => {
    const html = `<!doctype html><html><head>${head}</head><body style="font-family:Arial"><div style="display:none;font-family:Georgia">Hidden</div><p>Body</p></body></html>`;
    const { previews } = await renderInEmailClients(html, { emailClients: [client], fonts: "inline" });
    const { page, findings } = await open(previews[0]!.filename, previews[0]!.html);
    try {
      // Georgia can be installed or missing on the machine opening the file.
      expect([...findings.fonts, ...findings.missing].map((f) => f.family)).toContain("Georgia");
    } finally {
      await page.close();
    }
  });

  // A form's field hides the form's own property of that name, and a named form or image the document's.
  it.each([
    ["a field named contact", '<form>Hidden<input name="contact"></form>', '<form><input name="contact"></form>'],
    ["a field named matches", "", '<form><input name="matches"></form>'],
    ["a field named childNodes", "", '<form><input name="childNodes"></form>'],
    ["a hidden field named childNodes", '<form>Hidden<input name="childNodes"></form>', ""],
    ["a hidden field named parentElement", '<form>Hidden<input name="parentElement"></form>', ""],
    ["a form named createRange", "", '<form name="createRange"><input name="q"></form>'],
    ["a form named querySelector", "", '<form name="querySelector"><input name="q"></form>'],
  ])("draws an email with %s, and leaves out the font only hidden text uses", async (_label, hidden, shown) => {
    const html = `<!doctype html><html><body style="font-family:Arial"><div style="display:none;font-family:MissingHiddenFont">Inbox preview${hidden}</div><p>Body</p>${shown}</body></html>`;
    const { previews } = await renderInEmailClients(html, { emailClients: ["yahoo"], computers: ["mac"], fonts: "inline" });
    const { page, findings } = await open(previews[0]!.filename, previews[0]!.html);
    try {
      expect(findings.error).toBeNull();
      expect([...findings.fonts, ...findings.missing].map((f) => f.family)).not.toContain("MissingHiddenFont");
    } finally {
      await page.close();
    }
  });

  it.each(["childNodes", "matches", "parentElement"])("keeps a missing font that a form's visible text uses beside a field named %s", async (name) => {
    const html = `<!doctype html><html><body style="font-family:Arial"><div style="display:none;font-family:MissingHiddenFont">Inbox preview</div><form style="font-family:MissingHiddenFont">Your name<input name="${name}" style="font-family:Arial"></form></body></html>`;
    const { previews } = await renderInEmailClients(html, { emailClients: ["yahoo"], computers: ["mac"], fonts: "inline" });
    const { page, ready, findings } = await open(previews[0]!.filename, previews[0]!.html);
    try {
      expect([ready, findings.error]).toEqual(["incomplete", null]);
      expect(findings.missing).toContainEqual({ kind: "font", family: "MissingHiddenFont" });
    } finally {
      await page.close();
    }
  });

  it("checks a mobile-only font at each Apple Mail preview's own width", async () => {
    const html = '<!doctype html><html><head><style>@media(max-width:600px){.narrow{display:block!important}}</style></head><body style="font-family:Arial"><div class="narrow" style="display:none;font-family:Georgia">Phone only</div><p>Body</p></body></html>';
    const { previews } = await renderInEmailClients(html, { emailClients: ["apple-mail"], fonts: "inline" });
    expect(previews.map((p) => p.variant)).toEqual(["desktop", "phone"]);
    for (const preview of previews) {
      const { page, findings } = await open(preview.filename, preview.html);
      try {
        const families = [...findings.fonts, ...findings.missing].map((f) => f.family);
        expect(families.includes("Georgia")).toBe(preview.variant === "phone");
        await page.setViewportSize({ width: 500, height: 720 });
        const shown = page.frameLocator("#frames iframe:not([hidden])").getByText("Phone only");
        expect(await shown.isVisible()).toBe(preview.variant === "phone");
      } finally {
        await page.close();
      }
    }
  });

  it("checks a font a media query on the height shows once the preview is at the email's full height", async () => {
    // Both previews open shorter than 1000px, then grow to this email's 1,400px, and the rule shows the line.
    const html = '<!doctype html><html><head><style>@media(min-height:1000px){.tall{display:block!important}}</style></head><body style="font-family:Arial;margin:0"><div class="tall" style="display:none;font-family:Georgia">Tall only</div><div style="height:1400px">Body</div></body></html>';
    const { previews } = await renderInEmailClients(html, { emailClients: ["apple-mail"], fonts: "inline" });
    expect(previews.map((p) => p.variant)).toEqual(["desktop", "phone"]);
    for (const preview of previews) {
      const { page, findings } = await open(preview.filename, preview.html);
      try {
        expect(await page.frameLocator("#frames iframe:not([hidden])").getByText("Tall only").isVisible()).toBe(true);
        expect([...findings.fonts, ...findings.missing].map((f) => f.family)).toContain("Georgia");
      } finally {
        await page.close();
      }
    }
  });

  it("draws offline with the fonts inlined, and says so when the fonts it loads by URL can't load", async () => {
    const inline = await renderInEmailClients(email, { emailClients: ["outlook", "outlook-com"], fonts: "inline" });
    for (const preview of inline.previews) {
      expect(preview.html).toContain("data:font/woff2;base64,");
      const { page, ready, requests, findings } = await open(`inline-${preview.filename}`, preview.html);
      // The inlined fonts all load; what's missing elsewhere is only the machine's own (Outlook's Aptos stand-in).
      expect([preview.id, findings.missing.filter((m) => ["Segoe UI", "Segoe UI Web (West European)", "Calibri", "Inter"].includes(m.family!))]).toEqual([preview.id, []]);
      if (MAC) expect([preview.id, ready, findings.missing]).toEqual([preview.id, "ok", []]);
      expect(requests.filter((url) => url.includes("jsdelivr"))).toEqual([]);
      await page.close();
    }
    const url = await renderInEmailClients(email, { emailClients: ["outlook"] });
    const { page, ready, findings } = await open("unreachable-outlook.html", url.previews[0]!.html, { fonts: "unreachable" });
    expect(ready).toBe("incomplete");
    expect(findings.missing).toEqual(expect.arrayContaining([{ kind: "font", family: "Segoe UI" }, { kind: "font", family: "Calibri" }]));
    await page.close();
  });

  it("draws an image that doesn't load as a gray box of its size, and lists it", async () => {
    const { previews } = await renderInEmailClients(email, { emailClients: ["gmail"] });
    const { page, ready, findings } = await open("missing-image.html", previews[0]!.html, { images: "missing" });
    expect(ready).toBe("incomplete");
    expect(findings.missing).toEqual([{ kind: "image", src: "https://example.test/hero.png" }]);
    const frame = page.frames().find((f) => f.parentFrame() === page.mainFrame())!;
    const box = await frame.evaluate(() => {
      const img = document.querySelector('img[alt="Hero"]') as HTMLImageElement;
      return { width: img.getBoundingClientRect().width, height: img.getBoundingClientRect().height, gray: img.src.startsWith("data:image/svg+xml") && img.src.includes("d0d7de"), missing: img.getAttribute("data-email-client-missing") };
    });
    expect(box).toEqual({ width: 600, height: 300, gray: true, missing: "https://example.test/hero.png" });
    await page.close();
  });

  it("keeps the gray box in classic Outlook too, whose rules size images as Word does", async () => {
    const { previews } = await renderInEmailClients(email, { emailClients: ["outlook"] });
    const { page, findings } = await open("missing-image-outlook.html", previews[0]!.html, { images: "missing" });
    expect(findings.missing.filter((m) => m.kind === "image")).toEqual([{ kind: "image", src: "https://example.test/hero.png" }]);
    const frame = page.frames().find((f) => f.parentFrame() === page.mainFrame())!;
    expect(await frame.evaluate(() => (document.querySelector('img[alt="Hero"]') as HTMLImageElement).getBoundingClientRect().height)).toBe(300);
    await page.close();
  });

  it("lists the email's own web font that fails, and draws a family a Mac doesn't have in the stack's next one", async () => {
    const element = (
      <Email width={600} fonts={[{ family: "Brand", src: "https://example.test/brand.woff2", format: "woff2", weight: 400, style: "normal" }]} style={{ fontFamily: "Brand, Arial, sans-serif" }}>
        <Text>Brand words</Text>
        <Text style={{ fontFamily: "'Zzz No Such Font', Georgia, serif" }}>Missing words</Text>
      </Email>
    );
    const { previews } = await renderInEmailClients(element, { emailClients: ["apple-mail"] });
    const { page, ready, findings } = await open("missing-fonts.html", previews[0]!.html);
    expect(ready).toBe("incomplete");
    expect(findings.missing).toEqual(expect.arrayContaining([{ kind: "author-font", family: "Brand", src: "https://example.test/brand.woff2" }]));
    // Apple Mail draws a stack as a standard Mac with Office has it (models 1.9.0): a family it doesn't have isn't
    // missing, its next one draws.
    expect(findings.missing).not.toEqual(expect.arrayContaining([{ kind: "font", family: "Zzz No Such Font" }]));
    // What drew instead was checked against the probe's widths: Arial everywhere (Liberation Sans has its widths), and
    // Georgia, which only the Mac has here (on Linux it's listed as missing).
    expect(findings.fonts).toEqual(expect.arrayContaining([{ family: "Arial", verified: "widths" }]));
    if (MAC) expect(findings.fonts).toEqual(expect.arrayContaining([{ family: "Georgia", verified: "widths" }]));
    else expect(findings.missing).toEqual(expect.arrayContaining([{ kind: "font", family: "Georgia" }]));
    await page.close();
  });

  it("finds a Heading classic Outlook draws on more lines, end to end: render()'s block map, the file, its findings", async () => {
    // Drawn in the email's web font as written; classic Outlook skips web fonts and draws Courier New, much wider.
    // Nothing here passes the blocks' types by hand: the findings read them from render()'s block map.
    const words = "Your order of fresh coffee beans ships tomorrow morning from our roastery".split(" ");
    const element = (
      <Email width={600} fonts={[{ family: "Brand", src: "https://example.test/brand-regular.woff2", format: "woff2", weight: 700, style: "normal" }]}>
        {[6, 7, 8, 9].map((n) => (
          <Heading key={n} level={2} style={{ fontFamily: "Brand, 'Courier New', monospace" }}>
            {words.slice(0, n).join(" ")}
          </Heading>
        ))}
        <Text style={{ fontFamily: "Brand, 'Courier New', monospace" }}>{words.join(" ")}</Text>
      </Email>
    );
    const { previews } = await renderInEmailClients(element, { emailClients: ["outlook"] });
    const { page, findings } = await open("more-lines.html", previews[0]!.html);
    const found = findings.diagnostics.filter((d) => d.code === "email/more-lines");
    expect(found.length).toBeGreaterThan(0);
    // Only Headings (and Buttons): the Text that also wraps more isn't one.
    expect(found.every((d) => /^root\.children\[[0-3]\]$/.test(d.path) && /^This Heading takes \d lines in classic Outlook, \d as written$/.test(d.message))).toBe(true);
    await page.close();
  });

  it("lists a web font face that fails with its own file, when another face of its family loads", async () => {
    const element = (
      <Email
        width={600}
        fonts={[
          { family: "Brand", src: "https://example.test/brand-regular.woff2", format: "woff2", weight: 400, style: "normal" },
          { family: "Brand", src: "https://example.test/brand-italic.woff2", format: "woff2", weight: 400, style: "italic" },
        ]}
        style={{ fontFamily: "Brand, Arial, sans-serif" }}
      >
        <Text>
          Brand words <Span style={{ fontStyle: "italic" }}>in italics</Span>
        </Text>
      </Email>
    );
    const { previews } = await renderInEmailClients(element, { emailClients: ["apple-mail"] });
    const { page, findings, requests } = await open("italic-font.html", previews[0]!.html);
    expect(requests).toEqual(expect.arrayContaining(["https://example.test/brand-regular.woff2", "https://example.test/brand-italic.woff2"]));
    expect(findings.missing.filter((m) => m.kind === "author-font")).toEqual([{ kind: "author-font", family: "Brand", src: "https://example.test/brand-italic.woff2" }]);
    await page.close();
  });

  it("checks the fonts classic Outlook draws with, after its rules, not the email's web fonts it never sees", async () => {
    const element = (
      <Email width={600} fonts={[{ family: "Brand", src: "https://example.test/brand.woff2", format: "woff2", weight: 400, style: "normal" }]} style={{ fontFamily: "Brand, Arial, sans-serif" }}>
        <Text>Brand words</Text>
      </Email>
    );
    const { previews } = await renderInEmailClients(element, { emailClients: ["outlook"] });
    const { page, findings } = await open("outlook-web-font.html", previews[0]!.html);
    expect(findings.missing.filter((m) => m.family === "Brand")).toEqual([]);
    expect(findings.fonts).toEqual(expect.arrayContaining([{ family: "Arial", verified: "widths" }]));
    await page.close();
  });

  it("doesn't list a web font whose rules Gmail removed as a missing system font: the removed rules say it", async () => {
    const element = (
      <Email width={600} fonts={[{ family: "Brand", src: "https://example.test/brand.woff2", format: "woff2", weight: 400, style: "normal" }]} style={{ fontFamily: "Brand, Arial, sans-serif" }}>
        <Text>Brand words</Text>
      </Email>
    );
    for (const client of ["gmail", "apple-mail"] as const) {
      const { previews } = await renderInEmailClients(element, { emailClients: [client] });
      const { page, findings } = await open(`web-font-${client}.html`, previews[0]!.html);
      expect([client, findings.missing.filter((m) => m.family === "Brand" && m.kind !== "author-font")]).toEqual([client, []]);
      // Gmail removed its rule, so what draws is Arial, checked as a system font.
      if (client === "gmail") expect(findings.removed).toEqual(expect.arrayContaining([{ what: "@font-face", count: 1 }]));
      expect(findings.fonts).toEqual(expect.arrayContaining([{ family: "Arial", verified: "widths" }]));
      await page.close();
    }
  });

  it("loads an image marked loading=lazy, and leaves a web font weight nothing uses unfetched", async () => {
    const element = (
      <Email
        width={600}
        fonts={[
          { family: "Brand", src: "https://example.test/brand-regular.woff2", format: "woff2", weight: 400, style: "normal" },
          { family: "Brand", src: "https://example.test/brand-bold.woff2", format: "woff2", weight: 700, style: "normal" },
        ]}
      >
        <Text style={{ fontFamily: "Arial" }}>No Brand here</Text>
        <Html html={'<div style="height:3000px"></div><img src="https://example.test/below.png" loading="lazy" width="10" height="10" alt="Below">'} />
      </Email>
    );
    const { previews } = await renderInEmailClients(element, { emailClients: ["apple-mail"] });
    const { page, findings, requests } = await open("lazy.html", previews[0]!.html);
    expect(findings.missing).toEqual([]);
    expect(requests).toContain("https://example.test/below.png");
    expect(requests.filter((url) => url.includes("brand"))).toEqual([]);
    await page.close();
  });

  it("finds where Gmail clips a long email: a warning on the web, a note in the apps", async () => {
    const words = "Every word of this paragraph is here to make the email long enough for Gmail to clip it. ".repeat(12);
    const long = (
      <Email width={600}>
        {Array.from({ length: 110 }, (_, i) => (
          <Text key={i} id={`p${i}`}>
            {words}
          </Text>
        ))}
      </Email>
    );
    const { previews } = await renderInEmailClients(long, { emailClients: ["gmail", "gmail-app"] });
    for (const preview of previews) {
      const { page, findings } = await open(`clip-${preview.filename}`, preview.html);
      const size = findings.diagnostics.filter((d) => d.code === "email/size");
      expect([preview.id, size.map((d) => [d.severity, d.clients])]).toEqual([preview.id, [[preview.client === "gmail" ? "warning" : "info", [preview.client]]]]);
      expect(size[0]!.path).toMatch(/^root\.children\[\d+\]$/);
      expect(findings.removed.map((r) => r.what)).toContain("content past 102,400 bytes (clipped)");
      await page.close();
    }
  });
});

describe.runIf(process.platform === "linux")("on Linux, without the Mac's fonts", () => {
  it("draws classic Outlook's Aptos with the package's own stand-in, Helvetica Neue or not, and accepts Arial's metric twin", async () => {
    const { previews } = await renderInEmailClients(email, { emailClients: ["outlook", "gmail"], fonts: "inline" });
    const outlook = await open("linux-outlook.html", previews[0]!.html);
    // Since models 1.9.0, Aptos's stand-in is a file in fonts/ (Inter at Aptos's widths), not the Mac's Helvetica Neue.
    expect(outlook.findings.missing.filter((m) => m.family?.startsWith("Aptos"))).toEqual([]);
    await outlook.page.close();
    // Gmail draws in Arial: Linux has none, and draws Liberation Sans, which has Arial's widths: the layout matches.
    const gmail = await open("linux-gmail.html", previews[1]!.html);
    expect(gmail.findings.fonts).toEqual(expect.arrayContaining([{ family: "Arial", verified: "widths" }]));
    await gmail.page.close();
  });
});

describe("HTML given as a string", () => {
  const fixture = (name: string) => readFileSync(join(__dirname, "../fixtures/html", name), "utf8");

  it("previews a hand-written email and one with a head stylesheet in every client, words and all", async () => {
    const renderHtml = renderInEmailClients;
    for (const [name, words] of [["receipt.html", "Thanks for your order"], ["newsletter.html", "The weekly letter"]] as const) {
      const { previews } = await renderHtml(fixture(name), { emailClients: [...PREVIEW_CLIENTS], dark: true });
      // Webmail on a Mac too (4), Apple Mail's dark mode, Apple Mail on an iPhone, light and dark, the Gmail app on one,
      // Yahoo Mail's and AOL Mail's dark modes, on Windows and on a Mac (4), and Outlook for Mac's.
      expect(previews.length).toBe(PREVIEW_CLIENTS.length + 13);
      for (const preview of previews) {
        const { page, ready, errors, findings } = await open(`html-${name}-${preview.id}.html`, preview.html);
        try {
          expect([preview.id, ready === "ok" || (!MAC && ready === "incomplete" && onlyFonts(findings.missing).length === 0)]).toEqual([preview.id, true]);
          expect([preview.id, errors]).toEqual([preview.id, []]);
          const frame = page.frames().find((f) => f.parentFrame() === page.mainFrame())!;
          expect([preview.id, await frame.locator("body").innerText()]).toEqual([preview.id, expect.stringContaining(words)]);
          // No blocks in HTML the caller gave: whatever a preview finds is about the email as a whole.
          for (const d of findings.diagnostics) expect([preview.id, d.code, d.path]).toEqual([preview.id, d.code, "root"]);
        } finally {
          await page.close();
        }
      }
    }
  });

  it("runs none of a hostile email's scripts, handlers or navigation, a <base href> included, and fetches only its images", async () => {
    const renderHtml = renderInEmailClients;
    const hostile = [
      "<!DOCTYPE html><html><head>",
      '<base href="https://evil.example/">',
      '<meta http-equiv="refresh" content="0;url=https://evil.example/">',
      '<link rel="stylesheet" href="https://evil.example/s.css">',
      "<script>parent.document.title='pwned-head'</script>",
      "</head><body><p>Before</p>",
      "<script>parent.document.title='pwned-script'</script>",
      '<img src="https://example.test/x.png" onerror="parent.document.title=\'pwned-handler\'">',
      '<a href="javascript:parent.document.title=\'pwned-link\'" id="evil">x</a>',
      '<a href="relative/page" id="relative">relative</a>',
      '<form action="https://evil.example/"><input name="q"></form>',
      '<iframe src="https://evil.example/frame"></iframe>',
      "<!--[if !mso]><!--><script>parent.document.title='pwned-comment'</script><!--<![endif]-->",
      "</script><script>document.title='pwned-shell'</script>",
      "</body></html>",
    ].join("");
    for (const client of PREVIEW_CLIENTS) {
      const { previews } = await renderHtml(hostile, { emailClients: [client], computers: ["windows"] });
      const { page, ready, requests } = await open(`html-hostile-${client}.html`, previews[0]!.html);
      try {
        await page.waitForTimeout(300);
        const frame = page.frames().find((f) => f.parentFrame() === page.mainFrame())!;
        await frame.locator("#evil").click({ timeout: 2000 }).catch(() => undefined);
        await frame.locator("#relative").click({ timeout: 2000 }).catch(() => undefined);
        await page.waitForTimeout(200);
        expect([client, ready === "ok" || (!MAC && ready === "incomplete")]).toEqual([client, true]);
        expect([client, await page.title()]).toEqual([client, expect.not.stringContaining("pwned")]);
        expect([client, page.url()]).toEqual([client, expect.stringMatching(/^file:/)]);
        expect([client, requests.filter((url) => !url.startsWith("https://example.test/") && !url.startsWith("https://cdn.jsdelivr.net/npm/@hyper-elements/email-clients@"))]).toEqual([client, []]);
      } finally {
        await page.close();
      }
    }
  });

  it("draws the blob: images of the page that shows it, as an editor shows pictures it hasn't hosted", async () => {
    const page = await browser.newPage();
    try {
      await page.route(/^https?:/, (route) => (route.request().url() === "https://editor.test/" ? route.fulfill({ status: 200, contentType: "text/html", body: "<body></body>" }) : route.abort()));
      await page.goto("https://editor.test/");
      const src = await page.evaluate((png) => URL.createObjectURL(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: "image/png" })), PNG.toString("base64"));
      const { previews } = await renderInEmailClients(`<html><body><img src="${src}" width="40" height="40" alt="Drawn"></body></html>`, { emailClients: ["gmail"], computers: ["windows"] });
      const iframe = await page.evaluateHandle((html) => {
        const el = document.createElement("iframe");
        el.srcdoc = html;
        document.body.append(el);
        return el;
      }, previews[0]!.html);
      const preview = (await iframe.asElement()!.contentFrame())!;
      await preview.waitForFunction(() => document.documentElement.hasAttribute("data-email-client-ready"), null, { timeout: 20000 });
      const { error, missing }: Findings = await preview.evaluate(() => JSON.parse(document.getElementById("email-client-findings")!.textContent!));
      expect([error, missing.filter((m) => m.kind === "image")]).toEqual([null, []]);
      expect(await preview.childFrames()[0]!.evaluate(() => document.images[0]!.naturalWidth)).toBe(1);
    } finally {
      await page.close();
    }
  });
});

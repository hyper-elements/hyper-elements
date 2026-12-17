/**
 * renderInEmailClients(): which files a call writes (identity, order, skipped), what it rejects, the version check
 * against core, the checks it passes render(), and the shell around the email: the email as escaped data, never
 * markup, and a CSP that lets no script run but the models and the runtime.
 */
import React from "react";
import { Button, Canvas, Document, Email, Html, Page, Rect, render, Svg, Text, type ElementsPlugin, type PictureDrawer } from "@hyper-elements/react";
import { SCRIPT_SHA256 } from "@hyper-elements/email-client-models";
import { checkCore, checkProtocol, CORE_RANGE, loadCore, MODEL_PROTOCOLS } from "../src/core";
import { forgetModelsPackage, loadModelsPackage } from "../src/models";
import { contentSecurityPolicy, inlineSafe, scriptJson } from "../src/shell";
import { DEFAULT_PREVIEW_CLIENTS, EMAIL_CLIENTS, emailClients, PREVIEW_CLIENTS, renderInEmailClients, type EmailClientsOptions, type EmailClientsResult } from "../src/index";
import { RUNTIME } from "../src/runtime.generated";

const welcome = (
  <Email width={600}>
    <Text>Welcome</Text>
    <Button href="https://example.test">Start</Button>
  </Email>
);

/** The JSON a file embeds under `id`. */
const embedded = (html: string, id: string) => JSON.parse(new RegExp(`<script type="application/json" id="${id}">([^<]*)</script>`).exec(html)![1]!);

describe("renderInEmailClients()", () => {
  it("writes one file per client asked for, the four captured by default (webmail on Windows and a Mac), each with its id, width and file name", async () => {
    const { previews, skipped, diagnostics } = await renderInEmailClients(welcome);
    expect(previews.map(({ id, client, computer, variant, dark, width, filename, approximate }) => ({ id, client, computer, variant, dark, width, filename, approximate }))).toEqual([
      { id: "outlook", client: "outlook", variant: "desktop", dark: false, width: 820, filename: "outlook.html", approximate: true },
      { id: "outlook-com", client: "outlook-com", computer: "windows", variant: "desktop", dark: false, width: 820, filename: "outlook-com.html", approximate: false },
      { id: "outlook-com.mac", client: "outlook-com", computer: "mac", variant: "desktop", dark: false, width: 820, filename: "outlook-com.mac.html", approximate: false },
      { id: "gmail", client: "gmail", computer: "windows", variant: "desktop", dark: false, width: 820, filename: "gmail.html", approximate: false },
      { id: "gmail.mac", client: "gmail", computer: "mac", variant: "desktop", dark: false, width: 820, filename: "gmail.mac.html", approximate: false },
      { id: "apple-mail", client: "apple-mail", variant: "desktop", dark: false, width: 820, filename: "apple-mail.html", approximate: false },
      { id: "apple-mail.iphone", client: "apple-mail", variant: "phone", dark: false, width: 393, filename: "apple-mail.iphone.html", approximate: false },
    ]);
    expect(DEFAULT_PREVIEW_CLIENTS).toEqual(["outlook", "outlook-com", "gmail", "apple-mail"]);
    expect(skipped).toEqual([]);
    expect(diagnostics).toEqual((await render(welcome, { plugins: [await emailClients({ clients: DEFAULT_PREVIEW_CLIENTS })] })).diagnostics);
  });

  it("passes render() the caller's plugins and its own checks for the clients previewed, unless the caller passed them", async () => {
    const seen: string[] = [];
    const other: ElementsPlugin = { name: "other", api: 1, check: () => (seen.push("other"), []) };
    const unsized = (
      <Email width={600}>
        <Text>Hi</Text>
        <Html html='<div style="box-shadow: 0 0 2px red">x</div>' />
      </Email>
    );
    const own = await renderInEmailClients(unsized, { emailClients: ["gmail"], plugins: [other] });
    expect(seen).toEqual(["other"]);
    expect(own.diagnostics.filter((d) => d.code === "email/html-css").map((d) => d.clients)).toEqual([["gmail"]]);
    expect(own.diagnostics.map((d) => d.code)).not.toContain("email/more-checks");
    // The caller's own email-clients plugin is used as it is: its clients, not the previews'.
    const theirs = await renderInEmailClients(unsized, { emailClients: ["gmail"], plugins: [await emailClients({ clients: ["outlook", "gmail"] })] });
    expect(theirs.diagnostics.filter((d) => d.code === "email/html-css").map((d) => d.clients)).toEqual([["outlook", "gmail"]]);
  });

  it("keeps the order asked for, each client once, light before dark; skips what can't be previewed, saying why", async () => {
    const { previews, skipped } = await renderInEmailClients(welcome, { emailClients: ["gmail-app", "apple-mail", "yahoo", "samsung-email", "outlook", "apple-mail", "gmail-app-other"], dark: true });
    expect(previews.map((p) => [p.id, p.filename, p.variant, p.width])).toEqual([
      ["gmail-app", "gmail-app.html", "phone", 380],
      ["gmail-app.iphone", "gmail-app.iphone.html", "phone", 345],
      ["gmail-app.dark", "gmail-app.dark.html", "phone", 380],
      ["gmail-app.iphone.dark", "gmail-app.iphone.dark.html", "phone", 345],
      ["apple-mail", "apple-mail.html", "desktop", 820],
      ["apple-mail.iphone", "apple-mail.iphone.html", "phone", 393],
      ["apple-mail.dark", "apple-mail.dark.html", "desktop", 820],
      ["apple-mail.iphone.dark", "apple-mail.iphone.dark.html", "phone", 393],
      ["yahoo", "yahoo.html", "desktop", 758],
      ["yahoo.mac", "yahoo.mac.html", "desktop", 758],
      ["yahoo.dark", "yahoo.dark.html", "desktop", 758],
      ["yahoo.mac.dark", "yahoo.mac.dark.html", "desktop", 758],
      ["outlook", "outlook.html", "desktop", 820],
      ["outlook.dark", "outlook.dark.html", "desktop", 820],
      ["gmail-app-other", "gmail-app-other.html", "phone", 380],
    ]);
    expect(previews.find((p) => p.id === "yahoo.mac.dark")).toMatchObject({ model: "yahoo", computer: "mac", dark: true });
    // The Gmail app on an iPhone is drawn dark with its own model's dark mode (models 1.12.0).
    expect(previews.find((p) => p.id === "gmail-app.iphone.dark")).toMatchObject({ client: "gmail-app", model: "gmail-app-ios", dark: true });
    expect(skipped).toEqual([
      { client: "samsung-email", dark: false, reason: "Samsung Email has no model to draw with: what's known of it is caniemail's tables" },
      { client: "gmail-app-other", dark: true, reason: "Gmail app, another account's dark mode isn't measured" },
    ]);
    // Every client with a model is one the plugin knows.
    for (const client of PREVIEW_CLIENTS) expect(EMAIL_CLIENTS[client]).toBeDefined();
  });

  it("rejects a root that isn't an Email, a template with errors, and a client it doesn't know", async () => {
    // Each has a block map now, as an Email has: the root is read from its first entry.
    for (const other of [<Page width={600}><Text>Hi</Text></Page>, <Document><Text>Hi</Text></Document>, <Canvas width={600} height={300}><Text>Hi</Text></Canvas>]) {
      expect((await render(other, { blockMap: true })).blocks?.entries[0]?.type).toBe(other.type === Page ? "Page" : other.type === Document ? "Document" : "Canvas");
      const refused = await renderInEmailClients(other).catch((e: unknown) => e);
      expect((refused as { diagnostics: unknown }).diagnostics).toEqual([{ code: "email-clients/not-an-email", severity: "error", message: "renderInEmailClients() previews an Email; this template's root is another (a Page, a Document or a Canvas)", path: "root" }]);
    }
    const broken = await renderInEmailClients(<Email width={600}><Text style={{ marginBottom: 4 } as never}>Hi</Text></Email>).catch((e: unknown) => e);
    expect((broken as { diagnostics: Array<{ code: string }> }).diagnostics.map((d) => d.code)).toContain("style/unknown");
    await expect(renderInEmailClients(welcome, { emailClients: ["hotmail" as never] })).rejects.toThrow(TypeError);
  });

  it("returns the files render() draws for an Email's pictures, drawing each once", async () => {
    let drawn = 0;
    const draw: PictureDrawer = { key: "test", suffix: "2x", extension: "png", contentType: "image/png", draw: async () => (drawn++, { bytes: new Uint8Array([137, 80, 78, 71]), diagnostics: [] }) };
    const assets = { baseUrl: "https://cdn.example.test/email/", draw };
    const pictured = (
      <Email width={600}>
        <Svg width={40} height={40}><Rect width={40} height={40} style={{ fill: "#0000ff" }} /></Svg>
      </Email>
    );
    const { files, previews } = await renderInEmailClients(pictured, { emailClients: ["gmail"], computers: ["windows"], assets });
    expect(drawn).toBe(1);
    expect(files).toEqual((await render(pictured, { assets })).files);
    expect(files).toHaveLength(1);
    expect(previews[0]!.html).toContain(`https://cdn.example.test/email/${files![0]!.name}`);
    expect((await renderInEmailClients(welcome, { emailClients: ["gmail"], computers: ["windows"] })).files).toBeUndefined();
  });

  it("embeds the email as data, so markup in it can't end its script or run", async () => {
    const evil = '</script><script>alert(1)</script><img src=x onerror="alert(2)">\u2028\u2029&amp;';
    const element = (
      <Email width={600}>
        <Html html={evil} />
      </Email>
    );
    const { previews } = await renderInEmailClients(element, { emailClients: ["gmail"] });
    const file = previews[0]!.html;
    // The only script tags: the two data blocks, the models and the runtime, which the CSP names by their hashes.
    expect(file.match(/<script\b[^>]*>/g)).toEqual(['<script type="application/json" id="email">', '<script type="application/json" id="email-client-config">', "<script>", "<script>"]);
    expect(file).toContain(`script-src 'sha256-${SCRIPT_SHA256}' 'sha256-${RUNTIME.sha256}' 'wasm-unsafe-eval'`);
    expect(file).not.toContain("</script><script>alert");
    expect(embedded(file, "email")).toBe((await render(element, { plugins: [await emailClients({ clients: ["gmail"] })] })).html);
    const config = embedded(file, "email-client-config");
    expect(config).toMatchObject({ id: "gmail", client: "gmail", name: "Gmail", variant: "desktop", width: 820, dark: false, blocks: { version: 2, unit: "utf8" } });
    expect(config.blocks.entries.every((entry: { type?: unknown }) => typeof entry.type === "string")).toBe(true);
    expect(scriptJson("</script>\u2028")).toBe('"\\u003c/script\\u003e\\u2028"');
  });

  it("writes each file, with its fonts inline, the models and the runtime, in under 2 MB; about half that for classic Outlook", async () => {
    const { previews } = await renderInEmailClients(welcome, { emailClients: [...PREVIEW_CLIENTS], dark: true, fonts: "inline" });
    for (const preview of previews) expect([preview.id, Buffer.byteLength(preview.html) < 2_000_000]).toEqual([preview.id, true]);
    // Classic Outlook's: Selawik, Carlito and the Aptos stand-in inline (models 1.9.0; Office's cloud fonts only where
    // the email names them), and the models' script (about 12 KB larger with Outlook for Mac's model, models 1.12.0).
    const outlook = previews.find((p) => p.id === "outlook")!;
    expect(Buffer.byteLength(outlook.html)).toBeLessThan(1_300_000);
    const config = embedded(outlook.html, "email-client-config");
    expect(Object.keys(config.fontSources).some((file: string) => file.startsWith("InterVariable"))).toBe(false);
    expect(config.faces.some((face: string) => face.endsWith('"Inter"'))).toBe(false);
  });

  it("draws a stack naming Inter in its next font in classic Outlook, as Windows has no Inter: no Inter is loaded", async () => {
    const named = (
      <Email width={600}>
        <Text style={{ fontFamily: "Inter, Arial, sans-serif" }}>Welcome</Text>
      </Email>
    );
    const { previews } = await renderInEmailClients(named, { emailClients: ["outlook"] });
    const config = embedded(previews[0]!.html, "email-client-config");
    expect(Object.keys(config.fontSources).filter((file: string) => file.startsWith("InterVariable"))).toEqual([]);
    expect(config.faces.filter((face: string) => face.endsWith('"Inter"'))).toEqual([]);
  });

  it("draws a client's preview at the width asked for (Outlook.com's reading pane), the others at their own", async () => {
    const { previews } = await renderInEmailClients(welcome, { emailClients: ["outlook-com", "gmail"], widths: { "outlook-com": 540 }, computers: ["windows"] });
    expect(previews.map((p) => [p.id, p.width])).toEqual([["outlook-com", 540], ["gmail", 820]]);
    expect(embedded(previews[0]!.html, "email-client-config").width).toBe(540);
  });

  it("previews webmail as read on Windows and on a Mac, or on the computers asked for; the rest once", async () => {
    const both = await renderInEmailClients(welcome, { emailClients: ["outlook", "outlook-com", "gmail", "gmail-app"] });
    expect(both.previews.map((p) => [p.id, p.computer ?? null])).toEqual([["outlook", null], ["outlook-com", "windows"], ["outlook-com.mac", "mac"], ["gmail", "windows"], ["gmail.mac", "mac"], ["gmail-app", null], ["gmail-app.iphone", null]]);
    expect(embedded(both.previews[1]!.html, "email-client-config")).toMatchObject({ client: "outlook-com", computer: "windows" });
    const mac = await renderInEmailClients(welcome, { emailClients: ["outlook-com"], computers: ["mac"] });
    expect(mac.previews.map((p) => p.filename)).toEqual(["outlook-com.mac.html"]);
    await expect(renderInEmailClients(welcome, { computers: ["linux"] as never })).rejects.toThrow(/takes a list of "windows" and "mac", not \["linux"\]/);
    await expect(renderInEmailClients(welcome, { computers: [] })).rejects.toThrow(/takes a list of "windows" and "mac"/);
  });

  it("refuses widths that aren't a width for a client there's a model of", async () => {
    await expect(renderInEmailClients(welcome, { widths: { "samsung-email": 540 } as never })).rejects.toThrow(/"samsung-email", which isn't a client there's a model of/);
    await expect(renderInEmailClients(welcome, { widths: { "outlook-com": 100 } })).rejects.toThrow(/a width is a number of px from 240 to 2560/);
    await expect(renderInEmailClients(welcome, { widths: { "outlook-com": "540" as never } })).rejects.toThrow(/gives outlook-com "540"/);
    await expect(renderInEmailClients(welcome, { widths: [540] as never })).rejects.toThrow(/takes an object of widths by client/);
  });

  it("refuses a list of clients that isn't one, as emailClients({ clients }) does", async () => {
    await expect(renderInEmailClients(welcome, { emailClients: "gmail" as never })).rejects.toThrow(/renderInEmailClients\(\{ emailClients \}\) takes a list of outlook, /);
  });

  it("writes in no script that would end its <script> element", () => {
    expect(inlineSafe("console.log(1)", "x")).toBe("console.log(1)");
    expect(() => inlineSafe("a = '</script>'", "The email client models' script")).toThrow(/The email client models' script can't be written into a preview/);
    expect(() => inlineSafe("a = '<!--'; b = '<script>'", "x")).toThrow(expect.objectContaining({ name: "email-clients/version-mismatch" }));
  });

  it("lets only the models and the runtime run, the models compile WebAssembly, and fetches nothing but fonts and images", () => {
    expect(contentSecurityPolicy({ runtime: { script: "", sha256: "abc=" }, models: { script: "", sha256: "def=" } }, "https://cdn.jsdelivr.net")).toBe(
      "default-src 'none'; script-src 'sha256-def=' 'sha256-abc=' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; font-src https://cdn.jsdelivr.net data: https:; img-src * data:"
    );
    expect(contentSecurityPolicy(null, null)).toBe("default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; font-src data: https:; img-src * data:");
  });
});

describe("renderInEmailClients()'s type, as code typed from it reads it", () => {
  it("keeps the template signature last: Parameters<> and ReturnType<> read the last overload", () => {
    expectTypeOf<Parameters<typeof renderInEmailClients>>().toEqualTypeOf<[element: React.ReactElement, options?: EmailClientsOptions]>();
    expectTypeOf<ReturnType<typeof renderInEmailClients>>().toEqualTypeOf<Promise<EmailClientsResult>>();
  });
});

describe("the version check", () => {
  const core = { render() {}, prepare() {}, ElementsError: class {}, PLUGIN_API: 1, BLOCK_MAP_VERSION: 2 };
  const mismatch = (lib: Record<string, unknown>) => {
    try {
      checkCore(lib);
    } catch (error) {
      return { name: (error as Error).name, message: (error as Error).message };
    }
    return null;
  };

  it("names the core range package.json declares, and this package's own line, in what to install", async () => {
    const pkg = (await import("../package.json")).default as { version: string; peerDependencies: Record<string, string> };
    expect(CORE_RANGE).toBe(pkg.peerDependencies["@hyper-elements/react"]);
    expect(mismatch({})!.message).toContain(`npm i @hyper-elements/react@${CORE_RANGE} @hyper-elements/email-clients@^${pkg.version.split(".").slice(0, 2).join(".")}`);
  });

  it("passes a core with render()'s blockMap in a format it reads, as the installed one is", async () => {
    expect(mismatch(core)).toBeNull();
    const installed = await loadCore();
    expect(() => checkCore(installed)).not.toThrow();
  });

  it("refuses a models package that speaks another protocol, as a mismatched install", () => {
    expect(() => checkProtocol(MODEL_PROTOCOLS[0])).not.toThrow();
    expect(() => checkProtocol(2)).toThrow(expect.objectContaining({ name: "email-clients/version-mismatch", message: expect.stringContaining("reads @hyper-elements/email-client-models' protocol 1; the one installed speaks 2") }));
    expect(() => checkProtocol(undefined)).toThrow(/the one installed speaks undefined/);
  });

  it("imports the models package once, and again after it's forgotten (a failed import)", async () => {
    const first = loadModelsPackage();
    expect(loadModelsPackage()).toBe(first);
    forgetModelsPackage();
    const again = loadModelsPackage();
    expect(again).not.toBe(first);
    expect(await again).toBe(await first);
  });

  it("names what's missing and how to install a matching pair, for an older core or a format it doesn't read", () => {
    const { BLOCK_MAP_VERSION: _, ...older } = core;
    expect(mismatch(older)).toEqual({
      name: "email-clients/version-mismatch",
      message: `@hyper-elements/email-clients needs @hyper-elements/react ${CORE_RANGE}; the one installed has no BLOCK_MAP_VERSION (render()'s blockMap). Install a matching pair: npm i @hyper-elements/react@${CORE_RANGE} @hyper-elements/email-clients@^0.5`,
    });
    // 0.3.1's format: no block types, which the findings need.
    expect(mismatch({ ...core, BLOCK_MAP_VERSION: 1 })!.message).toContain("a blockMap format it reads (this core's is 1, it reads 2)");
    expect(mismatch({ BLOCK_MAP_VERSION: 2 })!.message).toContain("has no render, prepare, ElementsError, PLUGIN_API (plugins)");
    // 0.3's core: no plugins.
    const { PLUGIN_API: __, ...noPlugins } = core;
    expect(mismatch(noPlugins)!.message).toContain("has no PLUGIN_API (plugins)");
    expect(mismatch({ ...core, PLUGIN_API: 2 })!.message).toContain("a plugin api it's written for (this core's is 2, it's written for 1)");
  });
});

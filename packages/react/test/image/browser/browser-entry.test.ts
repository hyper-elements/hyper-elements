/**
 * /image/browser in Chromium: the built entries (dist/primitives.js and dist/image.browser.js) bundled for a browser
 * as an app's bundler takes them, with in-browser.mjs, and run in a page with no `process`. resvg draws there as
 * WebAssembly (loadResvg() with its file), and Satori's text shaper gets hb.wasm from beside the page, or where
 * loadHarfBuzz() says; both are served from the page's origin. The image and an Email's pictures, drawn as an editor's preview draws them (render()
 * with assets.url, then drawPicture()), have exactly the pixels Node's entry draws, and the same hashes and HTML.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { build } from "tsup";
import { drawPicture, render, type Diagnostic, type DrawnPicture, type EmailPicture } from "@hyper-elements/react";
import { emailImages, renderImage } from "../../../src/image";
import { FAMILY, card, email } from "./preview-designs";

const here = dirname(fileURLToPath(import.meta.url));
const packageDir = resolve(here, "../../..");
const require = createRequire(import.meta.url);
const FONT = readFileSync(join(dirname(require.resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-Regular.ttf"));
const ORIGIN = "https://elements.test";

/** in-browser.mjs and what it imports, in one ES module for Chromium, with the built entries an app installs. */
async function bundle(entry = "in-browser.mjs"): Promise<string> {
  const outDir = mkdtempSync(join(tmpdir(), "elements-image-browser-"));
  try {
    await build({
      entry: { bundle: join(here, entry) },
      // Not the package's own tsup.config.ts, whose builds build() would otherwise run with these options.
      config: false,
      bundle: true,
      dts: false,
      format: ["esm"],
      platform: "browser",
      target: "chrome100",
      noExternal: [/.*/],
      outDir,
      outExtension: () => ({ js: ".js" }),
      silent: true,
      splitting: false,
      // As an app's bundler does for a browser: React's production branch, and no `process` otherwise.
      define: { "process.env.NODE_ENV": JSON.stringify("production") },
      replaceNodeEnv: false,
      esbuildOptions(options) {
        options.jsx = "automatic";
        // Satori's text shaper (harfbuzzjs) requires Node's fs only on Node; a browser's bundle leaves it out.
        options.external = [...(options.external ?? []), "fs"];
      },
      esbuildPlugins: [
        {
          name: "installed-entries",
          setup(b) {
            const built: Record<string, string> = { "@hyper-elements/react": "dist/primitives.js", "@hyper-elements/react/image/browser": "dist/image.browser.js" };
            b.onResolve({ filter: /^@hyper-elements\/react(\/image\/browser)?$/ }, (args) => ({ path: join(packageDir, built[args.path]!) }));
            // The copy satori imports, which this package doesn't install by name (harfbuzz-first.mjs).
            b.onResolve({ filter: /^harfbuzzjs$/ }, (args) => (args.importer.startsWith(here) ? { path: createRequire(require.resolve("satori")).resolve("harfbuzzjs") } : undefined));
          },
        },
      ],
    });
    return readFileSync(join(outDir, "bundle.js"), "utf8");
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

const HB = readFileSync(createRequire(require.resolve("satori")).resolve("harfbuzzjs/hb.wasm"));

/** The page's origin: the page, the bundle, and the two WebAssembly files beside them. */
async function serve(page: Page, script: string) {
  const files: Record<string, [string, string | Buffer]> = {
    "/": ["text/html", `<!doctype html><html><head><script type="module" src="/bundle.js"></script></head><body></body></html>`],
    "/bundle.js": ["text/javascript", script],
    "/hb.wasm": ["application/wasm", HB],
    "/resvg.wasm": ["application/wasm", readFileSync(require.resolve("@resvg/resvg-wasm/index_bg.wasm"))],
  };
  await page.route(`${ORIGIN}/**`, (route) => {
    const file = files[new URL(route.request().url()).pathname];
    return file ? route.fulfill({ status: 200, contentType: file[0], body: file[1] }) : route.fulfill({ status: 404, body: "" });
  });
}

/** How many pixels of two PNGs differ at all, decoded in the page; -1 where their sizes differ. */
function differing(page: Page, pairs: Array<[string, string]>): Promise<number[]> {
  return page.evaluate(
    (pngs) =>
      Promise.all(
        pngs.map(async ([a, b]) => {
          const decode = async (png: string) => {
            const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
            const context = canvas.getContext("2d")!;
            context.drawImage(bitmap, 0, 0);
            return context.getImageData(0, 0, bitmap.width, bitmap.height);
          };
          const [p, q] = await Promise.all([decode(a), decode(b)]);
          if (p.width !== q.width || p.height !== q.height) return -1;
          let differ = 0;
          for (let i = 0; i < p.data.length; i += 4) if (p.data[i] !== q.data[i] || p.data[i + 1] !== q.data[i + 1] || p.data[i + 2] !== q.data[i + 2] || p.data[i + 3] !== q.data[i + 3]) differ++;
          return differ;
        })
      ),
    pairs
  );
}

type InBrowser = {
  processType: string;
  image: { png: string; width: number; height: number; diagnostics: string[] };
  html: string;
  files: "none" | number;
  pictures: Array<Pick<EmailPicture, "hash" | "width" | "height" | "path">>;
  drawn: Array<{ hash: string; png: string; shown: [number, number]; diagnostics: string[] }>;
  notes: Diagnostic[];
};

type Said = { name: string; codes: string[]; message: string; fix: string };
type DrawnWith = { loads: Array<"loaded" | Said>; png?: string; error?: Said };

describe("@hyper-elements/react/image/browser in Chromium", () => {
  it("draws an image, and an Email's pictures for an editor's preview, with Node's pixels", async () => {
    const script = await bundle();
    // Bundled with resvg's WebAssembly build, not its Node addon, and with no Buffer of Node's.
    expect(script).toContain("@resvg/resvg-wasm");
    expect(script).not.toMatch(/from\s*["']@resvg\/resvg-js["']|require\(["']@resvg\/resvg-js["']\)/);

    // Node's, from its own entry.
    const url = (picture: EmailPicture) => `https://preview.test/${picture.hash}.png`;
    const image = await renderImage(card("Launch week", [{ family: FAMILY, src: `data:font/ttf;base64,${FONT.toString("base64")}` }]));
    const rendered = await render(email, { assets: { url } });
    const draw = emailImages({ fonts: [{ family: FAMILY, src: FONT }] });
    const drawn: DrawnPicture[] = [];
    for (const picture of rendered.pictures!) drawn.push(await drawPicture(picture, draw));

    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      await serve(page, script);
      await page.goto(`${ORIGIN}/`);
      await page.waitForFunction(() => typeof (globalThis as { drawInBrowser?: unknown }).drawInBrowser === "function");
      const result = await page.evaluate(
        ([font, resvg]) => (globalThis as unknown as { drawInBrowser(given: { font: string; resvg: string }): Promise<InBrowser> }).drawInBrowser({ font, resvg }),
        [FONT.toString("base64"), "/resvg.wasm"]
      );
      expect(errors).toEqual([]);
      expect(result.processType).toBe("undefined");

      // The Canvas as an image: its size, its diagnostics and its pixels.
      expect([result.image.width, result.image.height, result.image.diagnostics]).toEqual([image.width, image.height, image.diagnostics.map((d) => d.code)]);
      // The Email: the same HTML and pictures (no files to host), each drawn and shown from a blob: URL at twice its size.
      expect(result.html).toBe(rendered.html);
      expect(result.files).toBe("none");
      expect(result.pictures).toEqual(rendered.pictures!.map(({ hash, width, height, path }) => ({ hash, width, height, path })));
      expect(result.pictures).toHaveLength(3);
      expect(result.drawn.map((picture) => picture.hash)).toEqual(drawn.map((picture) => picture.hash));
      expect(result.drawn.map((picture) => picture.shown)).toEqual(drawn.map((picture) => [picture.width * 2, picture.height * 2]));
      // Each drawing as Node's has it; the browser's only note is that the engines' versions can't be read there, said of
      // what draws there, with nothing to do about it in the browser.
      expect(drawn.map((picture) => picture.diagnostics)).toEqual([[], [], []]);
      expect(result.drawn.map((picture) => picture.diagnostics)).toEqual([["image/engine-version"], ["image/engine-version"], ["image/engine-version"]]);
      expect(result.notes).toEqual([expect.objectContaining({ severity: "info", message: expect.stringContaining("@resvg/resvg-wasm"), fix: expect.stringContaining("on a server") })]);
      expect(JSON.stringify(result.notes)).not.toMatch(/resvg-js|node_modules/);

      const pairs: Array<[string, string]> = [[result.image.png, Buffer.from(image.image).toString("base64")], ...result.drawn.map((picture, i): [string, string] => [picture.png, Buffer.from(drawn[i]!.bytes).toString("base64")])];
      expect(await differing(page, pairs)).toEqual([0, 0, 0, 0]);
      // A control: the two Canvases of the same size, with other titles, differ.
      expect((await differing(page, [[result.drawn[0]!.png, result.drawn[2]!.png]]))[0]).toBeGreaterThan(500);
    } finally {
      await browser.close();
    }
  });

  describe("loads hb.wasm, which Satori shapes text with", () => {
    let browser: Browser;
    let script: string;
    const font = FONT.toString("base64");
    const image = renderImage(card("Launch week", [{ family: FAMILY, src: `data:font/ttf;base64,${font}` }]));
    beforeAll(async () => {
      [browser, script] = await Promise.all([chromium.launch(), bundle()]);
    });
    afterAll(() => browser.close());

    /**
     * A single-page app open on one of its nested routes: its server answers any address with the app's page, and
     * has HarfBuzz's file among its assets alone. `besides`, what it has beside the route.
     */
    async function app(bundled = script, besides?: () => { status: number; contentType?: string; body: string | Buffer }) {
      const page = await browser.newPage();
      const asked: string[] = [];
      const html = `<!doctype html><html><head><script>globalThis.before = globalThis.fetch;</script><script type="module" src="/bundle.js"></script></head><body></body></html>`;
      const files: Record<string, [string, string | Buffer]> = {
        "/bundle.js": ["text/javascript", bundled],
        "/assets/hb.wasm": ["application/wasm", HB],
        // As a server with no type for it sends it.
        "/assets/untyped/hb.wasm": ["application/octet-stream", HB],
        "/resvg.wasm": ["application/wasm", readFileSync(require.resolve("@resvg/resvg-wasm/index_bg.wasm"))],
      };
      await page.route(`${ORIGIN}/**`, (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname.endsWith("hb.wasm")) asked.push(pathname);
        if (pathname === "/designs/42/hb.wasm" && besides) return route.fulfill(besides());
        if (pathname === "/missing/hb.wasm") return route.fulfill({ status: 404, body: "" });
        const file = files[pathname] ?? ["text/html", html];
        return route.fulfill({ status: 200, contentType: file[0], body: file[1] });
      });
      await page.goto(`${ORIGIN}/designs/42/edit`);
      await page.waitForFunction(() => typeof (globalThis as { drawWith?: unknown }).drawWith === "function");
      const drawWith = (hb?: Array<[string, unknown]>) =>
        page.evaluate(([f, h]) => (globalThis as unknown as { drawWith(given: unknown): Promise<DrawnWith> }).drawWith({ font: f, hb: h }), [font, hb] as const);
      return { page, asked, drawWith };
    }
    const same = async (page: Page, png: string | undefined) => expect(await differing(page, [[png!, Buffer.from((await image).image).toString("base64")]])).toEqual([0]);

    it("from where loadHarfBuzz() says, on a nested route, with the page's fetch() as it was", async () => {
      for (const given of [
        ["address", "/assets/hb.wasm"],
        ["fetch", "/assets/hb.wasm"],
        ["bytes", "/assets/hb.wasm"],
        ["address", "/assets/untyped/hb.wasm"],
      ] as Array<[string, string]>) {
        const { page, asked, drawWith } = await app();
        // Put back before any of the app's code runs, with nothing asked for yet.
        expect(await page.evaluate(() => globalThis.fetch === (globalThis as unknown as { before: unknown }).before)).toBe(true);
        expect(asked).toEqual([]);
        const drawn = await drawWith([given, ["address", "/assets/another.wasm"]]);
        expect([drawn.loads, drawn.error], given.join(" ")).toEqual([["loaded", "loaded"], undefined]);
        await same(page, drawn.png);
        // Once, from there: nothing beside the route, and nothing again.
        expect(asked, given.join(" ")).toEqual([given[1]]);
        await page.close();
      }
    });

    it("in a Worker made from a blob: URL, which has no folder to fetch it from", async () => {
      const { page } = await app();
      const inWorker = (hb?: Array<[string, unknown]>) =>
        page.evaluate(
          ([f, h, origin]) =>
            new Promise<DrawnWith>((resolve, reject) => {
              const code = `import "${origin}/bundle.js"; onmessage = async ({ data }) => postMessage(await drawWith(data)); postMessage("ready");`;
              const worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })), { type: "module" });
              worker.onerror = (event) => reject(new Error(event.message));
              worker.onmessage = ({ data }) => (data === "ready" ? worker.postMessage({ font: f, hb: h }) : resolve(data));
            }),
          [font, hb, ORIGIN] as const
        );
      const drawn = await inWorker([["address", `${ORIGIN}/assets/hb.wasm`]]);
      expect([drawn.loads, drawn.error]).toEqual([["loaded"], undefined]);
      await same(page, drawn.png);
      // Without it, what's missing is said, with what to do.
      const { error } = await inWorker();
      expect([error!.codes, error!.message, error!.fix]).toEqual([["image/engine"], expect.stringMatching(/hb\.wasm, which Satori shapes text with, couldn't be fetched/), expect.stringContaining("loadHarfBuzz(")]);
      await page.close();
    });

    it("says which file didn't load and where from, and draws once it does, without a reload", async () => {
      let served = false;
      const { page, drawWith } = await app(script, () => (served ? { status: 200, contentType: "application/wasm", body: HB } : { status: 200, contentType: "text/html", body: "<!doctype html>" }));
      const { error } = await drawWith();
      expect([error!.name, error!.codes]).toEqual(["ElementsError", ["image/engine"]]);
      expect(error!.message).toContain("hb.wasm, which Satori shapes text with, isn't a WebAssembly file (at https://elements.test/designs/42/hb.wasm): the server answered with text/html");
      served = true;
      const drawn = await drawWith();
      expect(drawn.error).toBeUndefined();
      await same(page, drawn.png);
      await page.close();
    });

    it("says what loadHarfBuzz() was given that isn't it, and takes the file in a later call", async () => {
      const { page, asked, drawWith } = await app();
      const bad: Array<[string, unknown]> = [["address", "/missing/hb.wasm"], ["fetch", "/missing/hb.wasm"], ["address", "/designs/42/hb.wasm"], ["address", "/resvg.wasm"], ["bytes", "/bundle.js"], ["address", "https://elements.invalid/hb.wasm"], ["value", null], ["value", 42]];
      const failed = await drawWith(bad);
      expect(failed.loads.map((said) => (said as Said).codes)).toEqual(bad.map(() => ["image/engine"]));
      expect(failed.loads.map((said) => (said as Said).message.split("shapes text with, ")[1]!.split(" Fix: ")[0])).toEqual([
        "couldn't be fetched (at https://elements.test/missing/hb.wasm): the server answered 404",
        "couldn't be fetched (at https://elements.test/missing/hb.wasm): the server answered 404",
        "isn't a WebAssembly file (at https://elements.test/designs/42/hb.wasm): the server answered with text/html",
        "is another WebAssembly file (at https://elements.test/resvg.wasm), not HarfBuzz's",
        "isn't a WebAssembly file (given to loadHarfBuzz()): its bytes are something else",
        expect.stringContaining("couldn't be fetched (at https://elements.invalid/hb.wasm): "),
        "is given to loadHarfBuzz() as its URL, a fetch() of it or its bytes, not null",
        "is given to loadHarfBuzz() as its URL, a fetch() of it or its bytes, not 42",
      ]);
      // A drawing before one loads says why, and doesn't look beside the page instead.
      expect(failed.error!.message).toContain("not 42");
      expect(asked).toEqual(["/missing/hb.wasm", "/missing/hb.wasm", "/designs/42/hb.wasm"]);
      const drawn = await drawWith([["address", "/assets/hb.wasm"]]);
      expect([drawn.loads, drawn.error]).toEqual([["loaded"], undefined]);
      await same(page, drawn.png);
      await page.close();
    });

    it("once for the page, whichever copy of this entry loaded it", async () => {
      const { page, asked, drawWith } = await app();
      expect((await drawWith([["address", "/assets/hb.wasm"]])).error).toBeUndefined();
      // Another copy, its own satori in it: given the file the first has, with no call of its own.
      await page.addScriptTag({ url: `${ORIGIN}/bundle.js?another`, type: "module" });
      expect(await page.evaluate(() => globalThis.fetch === (globalThis as unknown as { before: unknown }).before)).toBe(true);
      const drawn = await drawWith();
      expect(drawn.error).toBeUndefined();
      await same(page, drawn.png);
      expect(asked).toEqual(["/assets/hb.wasm"]);
      await page.close();
    });

    // satori imported by the app, or harfbuzzjs in a chunk of its own: a Vite 6 build's, where the two others share one.
    it.each(["satori", "harfbuzz"])("says so where %s ran first, which loaded the file itself, or didn't", async (ran) => {
      const first = await bundle(`${ran}-first.mjs`);
      const broken = await app(first);
      const { error } = await broken.drawWith([["address", "/assets/hb.wasm"]]);
      expect([error!.codes, error!.message, error!.fix]).toEqual([["image/engine"], expect.stringContaining("couldn't be loaded from beside the page, where HarfBuzz looks if satori or harfbuzzjs runs before"), expect.stringContaining("keep it, satori and harfbuzzjs in one chunk")]);
      await broken.page.close();
      const served = await app(first, () => ({ status: 200, contentType: "application/wasm", body: HB }));
      const drawn = await served.drawWith();
      expect(drawn.error).toBeUndefined();
      await same(served.page, drawn.png);
      await served.page.close();
    });
  });
});

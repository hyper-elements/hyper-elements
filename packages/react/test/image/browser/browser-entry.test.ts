/**
 * /image/browser in Chromium: the built entries (dist/primitives.js and dist/image.browser.js) bundled for a browser
 * as an app's bundler takes them, with in-browser.mjs, and run in a page with no `process`. resvg draws there as
 * WebAssembly (loadResvg() with its file), and Satori's text shaper fetches hb.wasm from beside the page; both are
 * served from the page's origin. The image and an Email's pictures, drawn as an editor's preview draws them (render()
 * with assets.url, then drawPicture()), have exactly the pixels Node's entry draws, and the same hashes and HTML.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { build } from "tsup";
import { drawPicture, render, type DrawnPicture, type EmailPicture } from "@hyper-elements/react";
import { emailImages, renderImage } from "../../../src/image";
import { FAMILY, card, email } from "./preview-designs";

const here = dirname(fileURLToPath(import.meta.url));
const packageDir = resolve(here, "../../..");
const require = createRequire(import.meta.url);
const FONT = readFileSync(join(dirname(require.resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-Regular.ttf"));
const ORIGIN = "https://elements.test";

/** in-browser.mjs and what it imports, in one ES module for Chromium, with the built entries an app installs. */
async function bundle(): Promise<string> {
  const outDir = mkdtempSync(join(tmpdir(), "elements-image-browser-"));
  try {
    await build({
      entry: { bundle: join(here, "in-browser.mjs") },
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
          },
        },
      ],
    });
    return readFileSync(join(outDir, "bundle.js"), "utf8");
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

/** The page's origin: the page, the bundle, and the two WebAssembly files beside them. */
async function serve(page: Page, script: string) {
  const files: Record<string, [string, string | Buffer]> = {
    "/": ["text/html", `<!doctype html><html><head><script type="module" src="/bundle.js"></script></head><body></body></html>`],
    "/bundle.js": ["text/javascript", script],
    "/hb.wasm": ["application/wasm", readFileSync(createRequire(require.resolve("satori")).resolve("harfbuzzjs/hb.wasm"))],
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
};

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
      // Each drawing as Node's has it; the browser's only note is that the engines' versions can't be read there.
      expect(drawn.map((picture) => picture.diagnostics)).toEqual([[], [], []]);
      expect(result.drawn.map((picture) => picture.diagnostics)).toEqual([["image/engine-version"], ["image/engine-version"], ["image/engine-version"]]);

      const pairs: Array<[string, string]> = [[result.image.png, Buffer.from(image.image).toString("base64")], ...result.drawn.map((picture, i): [string, string] => [picture.png, Buffer.from(drawn[i]!.bytes).toString("base64")])];
      expect(await differing(page, pairs)).toEqual([0, 0, 0, 0]);
      // A control: the two Canvases of the same size, with other titles, differ.
      expect((await differing(page, [[result.drawn[0]!.png, result.drawn[2]!.png]]))[0]).toBeGreaterThan(500);
    } finally {
      await browser.close();
    }
  });
});

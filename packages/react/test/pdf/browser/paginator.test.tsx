/**
 * A paginator runs in a browser as it does in Node: createPaginator(), bundled for a browser (react-pdf's browser build,
 * no Node module or global), paginates each Document in Chromium to the same plan, to the bit, as in Node, and lays it
 * out with its lines to the same layout (each line's box and each caret in it) and draws it to the same SVG; and as it's
 * typed into, a keystroke at a time. In a script bundle, and in a Worker of either kind, from a URL or a blob.
 */
import { build } from "esbuild";
import { chromium, type Browser } from "playwright";
import { fileURLToPath } from "node:url";
import { createPaginator } from "../../../src/pdf";
import { arabic } from "../arabic";
import { designs, report, typing } from "./paginated";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => browser?.close());

/** The entry bundled as a browser loads it: a classic script, or a module. */
async function bundle(format: "iife" | "esm"): Promise<string> {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("./paginator.entry.tsx", import.meta.url))],
    bundle: true,
    write: false,
    format,
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    logLevel: "silent",
    // This package's main entry, from its source, as src/pdf imports it by name.
    alias: { "@hyper-elements/react": fileURLToPath(new URL("../../../src/primitives/index.ts", import.meta.url)) },
    // An address for import.meta.url, as docs/render-pdf.md says to give: react-pdf's PDF library makes a URL from it when
    // it loads (for a file it reads only for PDF/A), and a script has none, and a blob's takes no path.
    define: { "process.env.NODE_ENV": '"production"', __HYPER_ELEMENTS_CJS__: "false", "import.meta.url": '"https://elements.invalid/"' },
  });
  return result.outputFiles[0].text;
}

/** What the bundle paginates each design to in Node: what it must in a browser. */
async function inNode(): Promise<unknown> {
  const paginator = await createPaginator({ fonts: [{ family: "Noto Arabic", src: arabic }] });
  const plans = Object.fromEntries(Object.entries(designs).map(([name, design]) => [name, paginator.paginate(design)]));
  const typed = typing.map((text) => paginator.paginate(report(80, text), { diagnostics: false }).plan);
  const layouts = Object.fromEntries(Object.entries(designs).map(([name, design]) => [name, paginator.paginate(design, { diagnostics: false, layout: true, svg: true })]));
  for (const name of Object.keys(designs)) expect(plans[name].plan.pages.length, name).toBeGreaterThan(1);
  // Each laid out with its lines: where each line is, and each caret in it.
  for (const name of Object.keys(designs)) expect(layouts[name].layout!.nodes.some((node) => node.lineBoxes?.length), name).toBe(true);
  for (const name of Object.keys(designs)) expect(layouts[name].svg, name).toHaveLength(plans[name].plan.pages.length);
  return JSON.parse(JSON.stringify({ plans, typed, layouts }));
}

it("paginates and lays out each Document in a browser as in Node, to the same plan and layout, as it's typed into", async () => {
  const script = await bundle("iife");
  // Nothing of Node's is in the bundle.
  expect(script).not.toMatch(/\brequire\(["']node:|\bBuffer\.from\(/);
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("about:blank");
  await page.addScriptTag({ content: script });
  // It loads as a script does, with no error.
  expect(errors.join("\n")).toBe("");
  const inBrowser = JSON.parse(await page.evaluate((bytes) => globalThis.paginateAll(bytes), Array.from(arabic)));
  expect(errors).toEqual([]);
  expect(inBrowser).toEqual(await inNode());
});

it("paginates the same in a Worker: a classic one or a module, loaded from a URL or a blob", async () => {
  const expected = await inNode();
  const scripts = { classic: await bundle("iife"), module: await bundle("esm") };
  const page = await browser.newPage();
  // A site of its own, that answers with the page and each bundle: no network.
  await page.route("http://elements.test/**", (route) => {
    const script = /(classic|module)\.js$/.exec(route.request().url())?.[1] as keyof typeof scripts | undefined;
    return route.fulfill(script ? { contentType: "text/javascript", body: scripts[script] } : { contentType: "text/html", body: "<!doctype html><title>A page view</title>" });
  });
  await page.goto("http://elements.test/");
  for (const type of ["classic", "module"] as const) {
    for (const from of ["url", "blob"] as const) {
      const answer = await page.evaluate(
        async ({ type, from, bytes }) => {
          const url = `http://elements.test/${type}.js`;
          const worker = new Worker(from === "url" ? url : URL.createObjectURL(await (await fetch(url)).blob()), { type });
          const answered = new Promise<{ paginated?: string; error?: string }>((resolve) => {
            worker.onmessage = ({ data }) => resolve(data);
            worker.onerror = ({ message }) => resolve({ error: message });
          });
          worker.postMessage(bytes);
          const answer = await answered;
          worker.terminate();
          return answer;
        },
        { type, from, bytes: Array.from(arabic) }
      );
      expect(answer.error, `a ${type} Worker from a ${from}`).toBeUndefined();
      expect(JSON.parse(answer.paginated!), `a ${type} Worker from a ${from}`).toEqual(expected);
    }
  }
  await page.close();
});

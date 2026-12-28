/**
 * A Document's PDF and a Canvas's PNG or SVG: what `render` writes for them, the engines they need from the project,
 * an Elements from before templateAssets() (its HTML, as before), Bun (a Document's PDF isn't Node's byte for byte
 * there: exit 2), the gallery's and stress set's Canvases whose fonts are WOFF2 only, and an Email's pictures (each
 * Canvas in it): written in --assets-dir by `render`, beside the previews by `preview`, drawn by `check --rendered`.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { answer, canvas, cli, copyElements, documentTemplate, ENGINES, fixture, HOSTED_TEMPLATE, LAUNCH_VALUES, launchTemplate, lines, ON_BUN, PICTURE, pictureEmail, pngSize, project, REPO, serve, valuesFile, WINDOWS, withFixtures, WITH_ENGINES, write, type Server } from "./helpers";

const FONTS = `[{ family: "Inter", src: "../fonts/Inter-Regular.ttf", weight: 400 }, { family: "Inter", src: "../fonts/Inter-Bold.ttf", weight: 700 }]`;
const codes = (line: { diagnostics: Array<{ code: string }> }) => line.diagnostics.map((d) => d.code);
const posix = (path: string) => path.split(sep).join("/");

/** An Email template whose picture (a Canvas) draws its values' image, with the template's font. */
const PICTURE_TEMPLATE = `import { Canvas, Email, Image, Text } from "@hyper-elements/react";
import { field, template } from "@hyper-elements/react/template";

export default template({
  id: "acme.Picture",
  version: "1.0.0",
  label: "Picture",
  root: "Email",
  fields: { art: field.image({ label: "Art", required: true }) },
  example: { art: { src: "../images/flag.png", width: 32, height: 32 } },
  render(v) {
    return (
      <Email>
        <Text>Beside the picture</Text>
        <Canvas width={120} height={80} alt="Artwork" fonts={[{ family: "Inter", src: "../fonts/Inter-Regular.ttf" }]} style={{ fontFamily: "Inter" }}>
          <Image field="art" src={v.art} alt="Artwork" />
          <Text>Art</Text>
        </Canvas>
      </Email>
    );
  },
});
`;

/** A Document template whose image is its values'. */
const DOCUMENT_TEMPLATE = `import { Document, Image, Text } from "@hyper-elements/react";
import { field, template } from "@hyper-elements/react/template";

export default template({
  id: "acme.Sheet",
  version: "1.0.0",
  label: "Sheet",
  root: "Document",
  fields: { art: field.image({ label: "Art", required: true }) },
  example: { art: { src: "../images/flag.png", width: 32, height: 32 } },
  render(v) {
    return (
      <Document fonts={[{ family: "Inter", src: "../fonts/Inter-Regular.ttf" }]} style={{ fontFamily: "Inter" }}>
        <Text>Sheet</Text>
        <Image field="art" src={v.art} alt="Art" style={{ width: 32 }} />
      </Document>
    );
  },
});
`;

let servers: Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
});

describe("a Document", () => {
  it.skipIf(ON_BUN)("writes its PDF; with --html, its print HTML too", async () => {
    const dir = withFixtures(project({ "docs/invoice.tsx": documentTemplate(FONTS, `<Text>Invoice</Text><Text style={{ fontWeight: 700 }}>Total</Text>`) }));
    const ran = await cli(dir, ["render", "docs", "--json"]);
    expect(ran.code, ran.stdout + ran.stderr).toBe(0);
    expect(lines(ran)[0]).toMatchObject({ root: "Document", status: "ok", outputs: ["out/docs/invoice.pdf"], diagnostics: [] });
    expect(readFileSync(join(dir, "out/docs/invoice.pdf")).subarray(0, 5).toString()).toBe("%PDF-");
    expect(existsSync(join(dir, "out/docs/invoice.html"))).toBe(false);

    const html = await cli(dir, ["render", "docs", "--json", "--html", "--out", "out2"]);
    expect(html.code, html.stdout + html.stderr).toBe(0);
    expect(lines(html)[0]).toMatchObject({ outputs: ["out2/docs/invoice.pdf", "out2/docs/invoice.html"], diagnostics: [] });
    expect(readFileSync(join(dir, "out2/docs/invoice.html"), "utf8")).toContain("Invoice");
    // The same PDF each time.
    expect(readFileSync(join(dir, "out2/docs/invoice.pdf")).equals(readFileSync(join(dir, "out/docs/invoice.pdf")))).toBe(true);
  });

  it.skipIf(ON_BUN)("writes print HTML with its PDF's pages, all of a long Document", async () => {
    const dir = withFixtures(project({ "docs/long.tsx": documentTemplate(FONTS, `{Array.from({ length: 120 }, (_, i) => <Text key={i}>{"Line " + (i + 1)}</Text>)}`) }));
    const ran = await cli(dir, ["render", "docs", "--json", "--html"]);
    expect(ran.code, ran.stdout + ran.stderr).toBe(0);
    // Nothing's cut off, so nothing says so.
    expect(lines(ran)[0]).toMatchObject({ status: "ok", diagnostics: [] });
    const html = readFileSync(join(dir, "out/docs/long.html"), "utf8");
    expect(html.match(/class="elements-page"/g)!.length).toBeGreaterThan(2);
    expect(html).toContain("Line 120");
  });

  it.runIf(ON_BUN)("isn't written on Bun: exit 2, saying to use Node", async () => {
    const dir = withFixtures(project({ "docs/invoice.tsx": documentTemplate(FONTS) }));
    const ran = await cli(dir, ["render", "docs", "--json"]);
    expect(ran.code).toBe(2);
    expect(lines(ran)[0]).toMatchObject({ root: "Document", status: "error", outputs: [], diagnostics: [{ code: "cli/bun", severity: "error" }] });
    expect(lines(ran)[0].diagnostics[0].fix).toContain("Node");
    expect(existsSync(join(dir, "out"))).toBe(false);
  });
});

describe("a Canvas", () => {
  it("writes its PNG, at --scale, or its SVG with --format svg", async () => {
    const dir = withFixtures(project({ "cards/card.tsx": canvas(FONTS) }));
    const png = await cli(dir, ["render", "cards", "--json"]);
    expect(png.code, png.stdout + png.stderr).toBe(0);
    expect(lines(png)[0]).toMatchObject({ root: "Canvas", status: "ok", outputs: ["out/cards/card.png"], diagnostics: [] });
    expect(pngSize(readFileSync(join(dir, "out/cards/card.png")))).toEqual({ width: 300, height: 150 });

    const scaled = await cli(dir, ["render", "cards", "--json", "--scale", "2", "--out", "scaled"]);
    expect(scaled.code).toBe(0);
    expect(pngSize(readFileSync(join(dir, "scaled/cards/card.png")))).toEqual({ width: 600, height: 300 });

    const svg = await cli(dir, ["render", "cards", "--json", "--format", "svg", "--out", "svg"]);
    expect(svg.code).toBe(0);
    expect(lines(svg)[0]).toMatchObject({ outputs: ["svg/cards/card.svg"] });
    expect(readFileSync(join(dir, "svg/cards/card.svg"), "utf8")).toMatch(/^<svg/);
  });

  it("--stdout writes its image", async () => {
    const dir = withFixtures(project({ "cards/card.tsx": canvas(FONTS) }));
    const ran = await cli(dir, ["render", "cards/card.tsx", "--stdout"]);
    expect(ran.code, ran.stderr).toBe(0);
    expect(ran.stdout.slice(1, 4)).toBe("PNG");
    expect(existsSync(join(dir, "out"))).toBe(false);
  });

  it("with no font it can draw, fails with image/font", async () => {
    const dir = project({ "cards/card.tsx": canvas("[]") });
    const ran = await cli(dir, ["render", "cards", "--json"]);
    expect(ran.code).toBe(1);
    expect(lines(ran)[0]).toMatchObject({ status: "error", outputs: [], diagnostics: [{ code: "image/font", severity: "error" }] });
  });
});

describe("a values file's image, drawn", () => {
  it.skipIf(ON_BUN)("is read only from inside its project, and one left out is said, in a Canvas and in a Document", async () => {
    const outside = realpathSync(mkdtempSync(join(tmpdir(), "hyper-elements-outside-")));
    writeFileSync(join(outside, "canary.png"), fixture("images/tide.png"));
    const dir = withFixtures(project({ "templates/launch.tsx": launchTemplate(), "templates/sheet.tsx": DOCUMENT_TEMPLATE }, { modules: WITH_ENGINES }));
    const src = posix(relative(join(dir, "work"), join(outside, "canary.png")));
    write(dir, {
      "work/card.values.json": valuesFile("../templates/launch.tsx", { ...LAUNCH_VALUES, art: { src, width: 64, height: 64 } }, { formats: ["square"] }),
      "work/sheet.values.json": valuesFile("../templates/sheet.tsx", { art: { src, width: 32, height: 32 } }, { id: "acme.Sheet", formats: null }),
    });
    for (const name of ["card", "sheet"]) {
      const ran = await cli(dir, ["render", `work/${name}.values.json`, "--json", "--out", "out"]);
      const said = lines(ran)[0].diagnostics.filter((d: { code: string }) => d.code === "cli/asset");
      expect(said.map((d: { message: string }) => d.message), name).toEqual([expect.stringMatching(/^Couldn't load the values file's image .*canary\.png: it leads out of the values file's project/)]);
      expect(ran.code, name).toBe(1);
      expect(existsSync(join(dir, "out")), name).toBe(false);
    }
  });

  it.skipIf(ON_BUN)("from the public folder, is read only inside its project too", async () => {
    const outside = realpathSync(mkdtempSync(join(tmpdir(), "hyper-elements-outside-")));
    writeFileSync(join(outside, "art.png"), fixture("images/tide.png"));
    const dir = withFixtures(project({ "templates/launch.tsx": launchTemplate(), "work/card.values.json": valuesFile("../templates/launch.tsx", { ...LAUNCH_VALUES, art: { src: "/art.png", width: 64, height: 64 } }, { formats: ["square"] }) }, { modules: WITH_ENGINES }));
    const refused = await cli(dir, ["render", "work/card.values.json", "--json", "--public", outside]);
    expect(lines(refused)[0].diagnostics.filter((d: { code: string }) => d.code === "cli/asset").map((d: { message: string }) => d.message)).toEqual([expect.stringMatching(/^Couldn't load the values file's image \/art\.png: it leads out of the values file's project/)]);
    expect(refused.code).toBe(1);
    expect(existsSync(join(dir, "out"))).toBe(false);

    // The project's own public folder: drawn.
    cpSync(join(dir, "images/tide.png"), join(dir, "public/art.png"));
    const drawn = await cli(dir, ["render", "work/card.values.json", "--json", "--public", "public"]);
    expect(drawn.code, drawn.stdout + drawn.stderr).toBe(0);
    expect(lines(drawn)[0].outputs).toEqual(["out/work/card.square.png"]);
  });
});

describe("an Email's pictures", () => {
  const URL = "https://cdn.example.com/launch/";

  it("render fails without --assets-url, saying to give it; with it, writes them in <out>/assets (or --assets-dir, and with --stdout too), linked under it", async () => {
    const dir = withFixtures(project({ "emails/launch.tsx": pictureEmail() }, { modules: WITH_ENGINES }));
    const missing = await cli(dir, ["render", "emails", "--json"]);
    expect(missing.code).toBe(1);
    expect(lines(missing)[0]).toMatchObject({ status: "error", outputs: [] });
    expect(lines(missing)[0].diagnostics.filter((d: { severity: string }) => d.severity === "error")).toEqual([
      expect.objectContaining({ code: "email/canvas-assets", fix: "give --assets-url <url>: render writes the files to <out>/assets/ (or --assets-dir), to upload there" }),
    ]);
    expect(existsSync(join(dir, "out"))).toBe(false);

    const ran = await cli(dir, ["render", "emails", "--json", "--assets-url", URL]);
    expect(ran.code, ran.stdout + ran.stderr).toBe(0);
    const [picture, ...others] = readdirSync(join(dir, "out/assets"));
    expect(others).toEqual([]);
    expect(picture).toMatch(PICTURE);
    expect(lines(ran)[0]).toMatchObject({ root: "Email", status: "ok", outputs: [`out/assets/${picture}`, "out/emails/launch.html", "out/emails/launch.txt"] });
    expect(codes(lines(ran)[0])).not.toContain("image/engine-version");
    expect(pngSize(readFileSync(join(dir, "out/assets", picture)))).toEqual({ width: 400, height: 160 });
    expect(readFileSync(join(dir, "out/emails/launch.html"), "utf8")).toContain(`src="${URL}${picture}"`);

    const elsewhere = await cli(dir, ["render", "emails", "--json", "--out", "out2", "--assets-url", URL, "--assets-dir", "upload"]);
    expect(elsewhere.code, elsewhere.stdout + elsewhere.stderr).toBe(0);
    expect(readdirSync(join(dir, "upload"))).toEqual([picture]);
    expect(existsSync(join(dir, "out2/assets"))).toBe(false);

    const stdout = await cli(dir, ["render", "emails/launch.tsx", "--stdout", "--out", "out3", "--assets-url", URL]);
    expect(stdout.code, stdout.stderr).toBe(0);
    expect(stdout.stdout).toContain(`src="${URL}${picture}"`);
    expect(readdirSync(join(dir, "out3"))).toEqual(["assets"]);
    expect(readdirSync(join(dir, "out3/assets"))).toEqual([picture]);
  });

  it("check --rendered draws them, writing nothing: a picture it can't draw fails it", async () => {
    const dir = withFixtures(project({ "emails/launch.tsx": pictureEmail(), "broken/launch.tsx": pictureEmail("[]") }, { modules: WITH_ENGINES }));
    const ran = await cli(dir, ["check", "emails", "--rendered", "--json"]);
    expect(ran.code, ran.stdout + ran.stderr).toBe(0);
    expect(lines(ran)[0]).toMatchObject({ status: "ok" });
    const broken = await cli(dir, ["check", "broken", "--rendered", "--json"]);
    expect(broken.code).toBe(1);
    expect(codes(lines(broken)[0])).toContain("image/font");
    expect(existsSync(join(dir, "out"))).toBe(false);
  });

  it("preview writes them beside the previews, in assets/, each preview linking them there", async () => {
    const dir = withFixtures(project({ "emails/launch.tsx": pictureEmail() }, { modules: { ...WITH_ENGINES, "@hyper-elements/email-clients": "@hyper-elements/email-clients" } }));
    const ran = await cli(dir, ["preview", "emails", "--json", "--clients", "gmail,outlook"]);
    expect(ran.code, ran.stdout + ran.stderr).toBe(0);
    const folder = join(dir, "out/clients/emails/launch");
    const [picture, ...others] = readdirSync(join(folder, "assets"));
    expect(others).toEqual([]);
    expect(picture).toMatch(PICTURE);
    const [line] = lines(ran);
    expect(line.outputs).toContain(`out/clients/emails/launch/assets/${picture}`);
    expect(line.previews.length).toBeGreaterThan(1);
    for (const preview of line.previews) {
      const html = readFileSync(join(dir, preview.path), "utf8");
      expect(html).toContain(`./assets/${picture}`);
      expect(html).not.toContain("http://a/");
    }
  });

  it("holds --assets-url's host to a template's image domains, and not a stand-in's (check --rendered, preview)", async () => {
    const design = `import Hosted from "../templates/hosted";\nexport default function Launch() {\n  return <Hosted title="Launch night" />;\n}\n`;
    const dir = withFixtures(project({ "templates/hosted.tsx": HOSTED_TEMPLATE, "work/launch.tsx": design }, { modules: { ...WITH_ENGINES, "@hyper-elements/email-clients": "@hyper-elements/email-clients" } }));
    type Said = { code: string; message: string };
    const domain = (ran: Parameters<typeof lines>[0]): Said[] => lines(ran).flatMap((line: { diagnostics?: Said[] }) => line.diagnostics ?? []).filter((d: Said) => d.code === "template/image-domain");
    // No URL: the stand-in is no host the files go under, so the picture is drawn and checked (the template's example, a design).
    for (const input of ["templates", "work"]) {
      const local = await cli(dir, ["check", input, "--rendered", "--json"]);
      expect(local.code, local.stdout + local.stderr).toBe(0);
      expect(domain(local), input).toEqual([]);
    }
    // A URL off the template's domains is refused; one on them isn't.
    const off = await cli(dir, ["check", "work", "--rendered", "--json", "--assets-url", "https://blocked.example.org/email/"]);
    expect(off.code).toBe(1);
    expect(domain(off).map((d) => d.message)).toEqual([expect.stringContaining("hosted at blocked.example.org")]);
    const on = await cli(dir, ["check", "work", "--rendered", "--json", "--assets-url", URL]);
    expect(on.code, on.stdout + on.stderr).toBe(0);
    // preview: beside the previews under the stand-in; under --assets-url where it's given, held to the domains too.
    const preview = await cli(dir, ["preview", "work/launch.tsx", "--json", "--clients", "gmail"]);
    expect(preview.code, preview.stdout + preview.stderr).toBe(0);
    const [picture] = readdirSync(join(dir, "out/clients/work/launch/assets"));
    expect(picture).toMatch(PICTURE);
    expect(readFileSync(join(dir, lines(preview)[0].previews[0].path), "utf8")).toContain(`./assets/${picture}`);
    const linked = await cli(dir, ["preview", "work/launch.tsx", "--json", "--clients", "gmail", "--out", "linked", "--assets-url", URL]);
    expect(linked.code, linked.stdout + linked.stderr).toBe(0);
    expect(readFileSync(join(dir, lines(linked)[0].previews[0].path), "utf8")).toContain(`${URL}${picture}`);
    const refused = await cli(dir, ["preview", "work/launch.tsx", "--json", "--clients", "gmail", "--out", "refused", "--assets-url", "https://blocked.example.org/email/"]);
    expect(refused.code).toBe(1);
    expect(domain(refused)).toHaveLength(1);
  });

  it("draws a template Email's picture with the values file's image, found beside it, and the template's font, beside the template", async () => {
    // Deeper than the template, so that each is found from its own folder only.
    const dir = withFixtures(project({ "templates/picture.tsx": PICTURE_TEMPLATE, "work/deep/launch.values.json": valuesFile("../../templates/picture.tsx", { art: { src: "./art.png", width: 32, height: 32 } }, { id: "acme.Picture", formats: null }) }, { modules: WITH_ENGINES }));
    cpSync(join(dir, "images/flag.png"), join(dir, "work/deep/art.png"));
    const ran = await cli(dir, ["render", "work", "--json", "--assets-url", URL]);
    expect(ran.code, ran.stdout + ran.stderr).toBe(0);
    const [picture, ...others] = readdirSync(join(dir, "out/assets"));
    expect(others).toEqual([]);
    expect(picture).toMatch(PICTURE);
    expect(pngSize(readFileSync(join(dir, "out/assets", picture)))).toEqual({ width: 240, height: 160 });
    expect(lines(ran)[0].diagnostics.filter((d: { code: string }) => d.code === "cli/asset")).toEqual([]);

    // Another file at the same path beside the template: the picture is drawn as before, and that's said.
    cpSync(join(dir, "images/tide.png"), join(dir, "templates/art.png"));
    const again = await cli(dir, ["render", "work", "--json", "--out", "again", "--assets-url", URL]);
    expect(again.code, again.stdout + again.stderr).toBe(0);
    expect(readdirSync(join(dir, "again/assets"))).toEqual([picture]);
    expect(lines(again)[0].diagnostics).toContainEqual(expect.objectContaining({ code: "cli/asset", severity: "warning", message: "./art.png is a file beside the values file and another beside the template: a picture draws the one beside the values file, where the design's checks read it" }));

    // The values file in a project of its own: beside the template is outside it, so the path isn't followed there.
    write(dir, { "work/package.json": JSON.stringify({ name: "work", private: true }) });
    const own = await cli(dir, ["render", "work", "--json", "--out", "own", "--assets-url", URL]);
    expect(own.code, own.stdout + own.stderr).toBe(0);
    expect(readdirSync(join(dir, "own/assets"))).toEqual([picture]);
    expect(lines(own)[0].diagnostics.filter((d: { code: string }) => d.code === "cli/asset")).toEqual([]);
  });

  it("draws a template's default image as its own, where the values file leaves it unset", async () => {
    const source = `import { Canvas, Email, Image, prop } from "@hyper-elements/react";
import { template } from "@hyper-elements/react/template";
export default template({
  id: "acme.DefaultArt", version: "1.0.0", label: "Default art", root: "Email",
  fields: { art: prop.image({ label: "Artwork", default: "../../images/tide.png" }) },
  example: {},
  render: (v) => <Email><Canvas width={80} height={80} alt="Artwork">
    <Image src={v.art} alt="Artwork" />
  </Canvas></Email>,
});
`;
    // The values file's project is design/: the template's default is outside it, and the template's to give.
    const dir = withFixtures(project({
      "design/package.json": JSON.stringify({ type: "module" }),
      "design/templates/art.tsx": source,
      "design/work/launch.values.json": valuesFile("../templates/art.tsx", {}, { id: "acme.DefaultArt", formats: null }),
      "design/work/given.values.json": valuesFile("../templates/art.tsx", { art: "../../images/tide.png" }, { id: "acme.DefaultArt", formats: null }),
    }, { modules: WITH_ENGINES }));
    const ran = await cli(dir, ["render", "design/work/launch.values.json", "--json", "--assets-url", URL]);
    expect(ran.code, ran.stdout + ran.stderr).toBe(0);
    expect(readdirSync(join(dir, "out/assets"))).toEqual([expect.stringMatching(PICTURE)]);
    // The same path given by the values file is its own: outside its project, it isn't loaded.
    const given = await cli(dir, ["render", "design/work/given.values.json", "--json", "--out", "given", "--assets-url", URL]);
    expect(given.code).toBe(1);
    expect(lines(given)[0].diagnostics).toContainEqual(expect.objectContaining({ code: "cli/asset", message: expect.stringContaining("leads out of the values file's project") }));
  });

  it("draws a values file's image only from inside its project, or from the public internet", async () => {
    const site = await serve({ "/private.png": answer(fixture("images/tide.png"), "image/png") });
    servers.push(site);
    const outside = realpathSync(mkdtempSync(join(tmpdir(), "hyper-elements-outside-")));
    const canary = join(outside, "canary.png");
    writeFileSync(canary, fixture("images/tide.png"));
    const art = (src: string) => valuesFile("../templates/picture.tsx", { art: { src, width: 32, height: 32 } }, { id: "acme.Picture", formats: null });
    const designs: Record<string, string> = {
      outside: "", // (its path from the project, once it's made)
      encoded: encodeURIComponent(canary),
      loopback: `${site.url}/private.png`,
      localhost: `${site.url.replace("127.0.0.1", "localhost")}/private.png`,
      ...(WINDOWS ? {} : { link: "./link.png" }),
    };
    const dir = withFixtures(project({ "templates/picture.tsx": PICTURE_TEMPLATE, ...Object.fromEntries(Object.entries(designs).map(([name, src]) => [`work/${name}.values.json`, art(src)])) }, { modules: WITH_ENGINES }));
    designs.outside = posix(relative(join(dir, "work"), canary));
    writeFileSync(join(dir, "work/outside.values.json"), art(designs.outside));
    if (!WINDOWS) symlinkSync(canary, join(dir, "work/link.png"));
    for (const [name, src] of Object.entries(designs)) {
      const ran = await cli(dir, ["render", `work/${name}.values.json`, "--json", "--out", `out-${name}`, "--assets-url", URL]);
      const said = lines(ran)[0].diagnostics.filter((d: { code: string }) => d.code === "cli/asset").map((d: { message: string }) => d.message);
      // Left out, said why, and the renderer's own error follows: no picture holds it.
      expect([name, said.length, ran.code]).toEqual([name, 1, 1]);
      expect(said[0]).toContain(`Couldn't load the values file's image ${src}:`);
      expect(existsSync(join(dir, `out-${name}/assets`))).toBe(false);
    }
    // However the values file writes its image: a URL alone, or { src } with no size, as prop.image() takes them.
    const plain = PICTURE_TEMPLATE.replace('import { Canvas, Email, Image, Text } from "@hyper-elements/react";', 'import { Canvas, Email, Image, Text, prop } from "@hyper-elements/react";')
      .replace('id: "acme.Picture"', 'id: "acme.Plain"')
      .replace('art: field.image({ label: "Art", required: true })', 'art: prop.image({ label: "Art", required: true })');
    expect(plain).toContain("prop.image(");
    writeFileSync(join(dir, "templates/plain.tsx"), plain);
    const forms: Record<string, (src: string) => unknown> = { string: (src) => src, "src-only": (src) => ({ src }) };
    for (const [form, value] of Object.entries(forms)) {
      for (const name of ["outside", "loopback"]) {
        const src = designs[name]!;
        writeFileSync(join(dir, `work/${form}-${name}.values.json`), valuesFile("../templates/plain.tsx", { art: value(src) }, { id: "acme.Plain", formats: null }));
        const ran = await cli(dir, ["render", `work/${form}-${name}.values.json`, "--json", "--out", `out-${form}-${name}`, "--assets-url", URL]);
        const said = lines(ran)[0].diagnostics.filter((d: { code: string }) => d.code === "cli/asset").map((d: { message: string }) => d.message);
        expect([form, name, said.length, ran.code], ran.stdout).toEqual([form, name, 1, 1]);
        expect(said[0]).toContain(`Couldn't load the values file's image ${src}:`);
        expect(existsSync(join(dir, `out-${form}-${name}/assets`))).toBe(false);
      }
    }
    expect(site.hits.get("/private.png")).toBeUndefined();
  });

  it("draws a template's own image from its network, as before, and a values file's isn't read from what that cached", async () => {
    const site = await serve({ "/flag.png": answer(fixture("images/flag.png"), "image/png") });
    servers.push(site);
    const own = PICTURE_TEMPLATE.replace('<Image field="art" src={v.art} alt="Artwork" />', `<Image field="art" src={v.art} alt="Artwork" /><Image src="${site.url}/flag.png" alt="" style={{ width: 16 }} />`);
    const art = (src: string) => valuesFile("../templates/picture.tsx", { art: { src, width: 32, height: 32 } }, { id: "acme.Picture", formats: null });
    const dir = withFixtures(project({ "templates/picture.tsx": own, "work/launch.values.json": art("./art.png"), "cached/launch.values.json": art(`${site.url}/flag.png`) }, { modules: WITH_ENGINES }));
    cpSync(join(dir, "images/flag.png"), join(dir, "work/art.png"));
    const ran = await cli(dir, ["render", "work", "--json", "--assets-url", URL]);
    expect(ran.code, ran.stdout + ran.stderr).toBe(0);
    expect(site.hits.get("/flag.png")).toBe(1);
    // The template's fetch cached it; a values file naming it, offline, isn't given that.
    const offline = await cli(dir, ["render", "cached", "--json", "--offline", "--out", "offline", "--assets-url", URL]);
    expect(offline.code).toBe(1);
    expect(codes(lines(offline)[0])).toContain("cli/offline");
    expect(site.hits.get("/flag.png")).toBe(1);
  });

  it("render won't write a picture where another design's output goes, and writes the rest (exit 2)", async () => {
    const dir = withFixtures(project({ "emails/launch.tsx": pictureEmail() }, { modules: WITH_ENGINES }));
    const first = await cli(dir, ["render", "emails", "--json", "--out", "first", "--assets-url", URL]);
    expect(first.code, first.stdout + first.stderr).toBe(0);
    const [picture] = readdirSync(join(dir, "first/assets"));
    // A Canvas named as the picture is, in assets/: its PNG goes to out/assets/, where the picture would.
    const card = `assets/${picture.replace(/\.png$/, "")}.tsx`;
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, card), canvas(FONTS));
    const ran = await cli(dir, ["render", "emails", "assets", "--json", "--assets-url", URL]);
    expect(ran.code, ran.stdout + ran.stderr).toBe(2);
    const email = lines(ran).find((line: { root?: string }) => line.root === "Email");
    expect(email).toMatchObject({ status: "error", outputs: [] });
    expect(email.error).toContain(`its picture out/assets/${picture} is where ${card}'s output goes`);
    expect(lines(ran).find((line: { root?: string }) => line.root === "Canvas")).toMatchObject({ status: "ok", outputs: [`out/assets/${picture}`] });
    expect(pngSize(readFileSync(join(dir, "out/assets", picture)))).not.toEqual({ width: 400, height: 160 });
    expect(existsSync(join(dir, "out/emails"))).toBe(false);
  });
});

it("--public must be a folder", async () => {
  const dir = withFixtures(project({ "cards/card.tsx": canvas(FONTS) }));
  const ran = await cli(dir, ["render", "cards", "--public", "nowhere"]);
  expect(ran.code).toBe(2);
  expect(ran.stderr).toContain("--public nowhere isn't a folder");
});

describe("the engines are the project's", () => {
  it("a Canvas without satori and @resvg/resvg-js: its error names them", async () => {
    const dir = withFixtures(project({ "cards/card.tsx": canvas(FONTS) }, { modules: ["react", "react-dom"] }));
    copyElements(dir);
    const ran = await cli(dir, ["render", "cards", "--json"]);
    expect(ran.code).toBe(1);
    expect(lines(ran)[0]).toMatchObject({ root: "Canvas", status: "error", outputs: [], diagnostics: [] });
    expect(lines(ran)[0].error).toBe("A Canvas's image needs satori and @resvg/resvg-js, not installed where this design is: npm i satori @resvg/resvg-js");
  });

  it("a Canvas with satori but not @resvg/resvg-js: its error names the one missing", async () => {
    const dir = withFixtures(project({ "cards/card.tsx": canvas(FONTS) }, { modules: { react: "react", "react-dom": "react-dom", satori: ENGINES.satori } }));
    copyElements(dir);
    const ran = await cli(dir, ["render", "cards", "--json"]);
    expect(ran.code).toBe(1);
    expect(lines(ran)[0].error).toBe("A Canvas's image needs @resvg/resvg-js, not installed where this design is: npm i @resvg/resvg-js");
  });

  it.skipIf(ON_BUN)("a Document without @react-pdf/renderer: its error names it", async () => {
    const dir = withFixtures(project({ "docs/invoice.tsx": documentTemplate(FONTS) }, { modules: ["react", "react-dom"] }));
    copyElements(dir);
    const ran = await cli(dir, ["render", "docs", "--json"]);
    expect(ran.code).toBe(1);
    expect(lines(ran)[0]).toMatchObject({ root: "Document", status: "error", outputs: [] });
    expect(lines(ran)[0].error).toBe("A Document's PDF needs @react-pdf/renderer, not installed where this design is: npm i @react-pdf/renderer");
  });

  it("with them, the copy renders as the linked package does", async () => {
    const dir = withFixtures(project({ "cards/card.tsx": canvas(FONTS) }, { modules: { react: "react", "react-dom": "react-dom", ...ENGINES } }));
    copyElements(dir);
    const ran = await cli(dir, ["render", "cards", "--json"]);
    expect(ran.code, ran.stdout + ran.stderr).toBe(0);
    expect(lines(ran)[0]).toMatchObject({ status: "ok", outputs: ["out/cards/card.png"], diagnostics: [] });
  });
});

describe("an Elements without templateAssets()", () => {
  for (const engines of [true, false]) {
    it(`writes a Document's and a Canvas's HTML as before, with a note naming the release that adds it (${engines ? "with" : "without"} the engines)`, async () => {
      const dir = withFixtures(
        project(
          { "docs/invoice.tsx": documentTemplate(FONTS), "docs/card.tsx": canvas(FONTS) },
          { modules: engines ? { react: "react", "react-dom": "react-dom", ...ENGINES } : ["react", "react-dom"] },
        ),
      );
      copyElements(dir, { templateAssets: false });
      const ran = await cli(dir, ["render", "docs", "--json"]);
      expect(ran.code, ran.stdout + ran.stderr).toBe(0);
      const [card, invoice] = lines(ran);
      expect(card).toMatchObject({ root: "Canvas", status: "ok", outputs: ["out/docs/card.html"] });
      expect(invoice).toMatchObject({ root: "Document", status: "ok", outputs: ["out/docs/invoice.html"] });
      for (const line of [card, invoice]) {
        expect(line.diagnostics).toEqual([expect.objectContaining({ code: "cli/html-only", severity: "info", message: expect.stringContaining("@hyper-elements/react 0.4.3 or later") })]);
      }
    });
  }
});

describe("the gallery's and stress set's templates with WOFF2 fonts only", () => {
  const EXAMPLES = join(REPO, "packages/react/src/primitives/examples");
  const toPackage = (source: string, site: string) => source.replace(/from "\.\.\/\.\.\/index"/g, 'from "@hyper-elements/react"').replaceAll("https://fonts.gstatic.com", site);

  async function gallery(): Promise<{ dir: string; site: Server }> {
    // The fonts' URLs, served here: each a WOFF2 file, as Google Fonts serves them.
    const site = await serve({ "*": answer(fixture("fonts/Inter-Regular.woff2"), "font/woff2") });
    servers.push(site);
    const read = (path: string) => toPackage(readFileSync(join(EXAMPLES, path), "utf8"), site.url);
    const dir = project({
      "lib/slow-signals-card.tsx": read("gallery/slow-signals-card.tsx"),
      "lib/pell-ashby-invoice.tsx": read("gallery/pell-ashby-invoice.tsx"),
      "lib/stress.tsx": read("stress/index.tsx"),
      "templates/slow-signals-card.tsx": `import { slowSignalsCard } from "../lib/slow-signals-card";\nexport default function Template() { return slowSignalsCard; }\n`,
      "templates/stress-canvas-shapes.tsx": `import { stress } from "../lib/stress";\nexport default function Template() { return (stress.canvasShapes as any).template; }\n`,
      "templates/pell-ashby-invoice.tsx": `import { pellAshbyInvoice } from "../lib/pell-ashby-invoice";\nexport default function Template() { return pellAshbyInvoice; }\n`,
      "templates/stress-document-pages.tsx": `import { stress } from "../lib/stress";\nexport default function Template() { return (stress.documentPages as any).template; }\n`,
    });
    // The stress set's picture, where its template names it (relative to the template).
    mkdirSync(join(dir, "templates/gallery/saltworks"), { recursive: true });
    cpSync(join(EXAMPLES, "gallery/assets/saltworks/low-water.png"), join(dir, "templates/gallery/saltworks/low-water.png"));
    return { dir, site };
  }

  it("a Canvas with no font it can draw fails with image/font (exit 1)", async () => {
    const { dir, site } = await gallery();
    const ran = await cli(dir, ["render", "templates/slow-signals-card.tsx", "templates/stress-canvas-shapes.tsx", "--json"]);
    expect(ran.code).toBe(1);
    for (const line of lines(ran).slice(0, 2)) {
      expect(line).toMatchObject({ root: "Canvas", status: "error", outputs: [] });
      expect(codes(line)).toContain("image/font");
      expect(line.diagnostics.filter((d: { code: string; message: string }) => d.code === "image/font" && d.message.includes("WOFF2")).length).toBeGreaterThan(0);
      expect(line.diagnostics.at(-1)).toMatchObject({ code: "image/font", severity: "error" });
    }
    expect(site.hits.size).toBeGreaterThan(0);
  });

  it.skipIf(ON_BUN)("a Document is drawn in standard PDF fonts, with pdf/font saying why", async () => {
    const { dir } = await gallery();
    const ran = await cli(dir, ["render", "templates/pell-ashby-invoice.tsx", "templates/stress-document-pages.tsx", "--json"]);
    expect(ran.code, ran.stdout + ran.stderr).toBe(0);
    const [invoice, pages] = lines(ran);
    expect(invoice).toMatchObject({ root: "Document", status: "ok", outputs: ["out/templates/pell-ashby-invoice.pdf"] });
    expect(pages).toMatchObject({ root: "Document", status: "ok", outputs: ["out/templates/stress-document-pages.pdf"] });
    for (const line of [invoice, pages]) {
      expect(new Set(codes(line))).toEqual(new Set(["pdf/font"]));
      expect(line.diagnostics.some((d: { message: string }) => d.message.includes("WOFF2"))).toBe(true);
    }
  });
});

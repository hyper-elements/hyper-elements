/**
 * emailImages() and the engines' installed versions: another version names the same picture's file differently (a file
 * is cached for good), and where one can't be read (an app bundled into one file) the names can't follow it, which it
 * says, once.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { Canvas, Email, Text, render } from "@hyper-elements/react";
import { emailImages } from "../../src/image";
import { installedVersion } from "../../src/image/engines";

// The version each test says a package is installed at; the others, as installed.
const given = vi.hoisted(() => new Map<string, string>());
vi.mock("../../src/image/engines", async (original) => {
  const real = await original<typeof import("../../src/image/engines")>();
  return { installedVersion: (name: string) => given.get(name) ?? real.installedVersion(name) };
});
beforeEach(() => given.clear());

const FONT = readFileSync(join(dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts", "LiberationSans-Regular.ttf"));

it("names the same picture's file differently for another version of each engine, its bytes the same", async () => {
  const email = (
    <Email>
      <Canvas width={200} height={60} alt="Sale" style={{ backgroundColor: "#000000", color: "#ffffff", fontFamily: "Liberation Sans" }}>
        <Text>Sale</Text>
      </Canvas>
    </Email>
  );
  const drawn = async () => {
    const { files } = await render(email, { assets: { baseUrl: "https://cdn.example.com/email/", draw: emailImages({ fonts: [{ family: "Liberation Sans", src: FONT }] }) } });
    return files![0]!;
  };
  const installed = await drawn();
  for (const name of ["satori", "@resvg/resvg-js", "@hyper-elements/react"]) {
    given.clear();
    given.set(name, "99.0.0");
    expect(installedVersion(name)).toBe("99.0.0");
    const other = await drawn();
    expect(other.name, name).not.toBe(installed.name);
    expect(Buffer.from(other.bytes).equals(Buffer.from(installed.bytes))).toBe(true);
  }
  // And the same version, the same name.
  given.clear();
  expect((await drawn()).name).toBe(installed.name);
});

it("says once that the pictures' names don't follow an engine whose version can't be read", async () => {
  given.set("satori", "unknown");
  expect(installedVersion("satori")).toBe("unknown");
  const card = (words: string) => (
    <Canvas width={200} height={60} alt={words} style={{ backgroundColor: "#000000", fontFamily: "Liberation Sans" }}>
      <Text>{words}</Text>
    </Canvas>
  );
  // One drawer, made once and used for each email (as an app does): said once in each render.
  const draw = emailImages({ fonts: [{ family: "Liberation Sans", src: FONT }] });
  for (const words of ["One", "Two"]) {
    const { diagnostics } = await render(
      <Email>
        {card(`${words} a`)}
        {card(`${words} b`)}
      </Email>,
      { assets: { baseUrl: "https://cdn.example.com/email/", draw } }
    );
    const said = diagnostics.filter((d) => d.code === "image/engine-version");
    expect(said.map((d) => [d.severity, d.path])).toEqual([["warning", "root.children[0]"]]);
    expect(said[0]!.message).toContain("satori's installed version can't be read here");
  }
});

it("reads them as an ES module on Node too, where Node has no process.getBuiltinModule (before 20.16), as CommonJS does", () => {
  // The built package, by its name (its own exports): the same key, and nothing said, either way.
  const keyed = (args: string[], code: string) => {
    const run = spawnSync(process.execPath, [...args, "--eval", code], { encoding: "utf8", timeout: 20_000 });
    expect(run.status, run.stderr).toBe(0);
    return JSON.parse(run.stdout) as { key: string; notes: Array<{ code: string }> };
  };
  const said = (drawer: string) => `process.stdout.write(JSON.stringify({ key: ${drawer}.key, notes: ${drawer}.notes ?? [] }))`;
  const imported = keyed(["--input-type=module"], `delete process.getBuiltinModule; const { emailImages } = await import("@hyper-elements/react/image"); ${said("emailImages()")}`);
  const required = keyed(["--input-type=commonjs"], `const { emailImages } = require("@hyper-elements/react/image"); ${said("emailImages()")}`);
  expect(imported.notes.map((note) => note.code)).toEqual([]);
  expect(imported.key).toBe(required.key);
});

/**
 * The image entry Node loads (src/image/node.ts, its exports' "node" condition): the same entry, giving the engines'
 * versions a require of its own to be read with, first. A picture's file name changes with those versions, so an ES
 * module on Node without process.getBuiltinModule (before 20.16) would otherwise name it differently from CommonJS.
 */
import { createRequire } from "node:module";
import * as index from "../../src/image";
import { installedVersion, readVersionsWith } from "../../src/image/engines";

const require = createRequire(import.meta.url);
const version = (name: string) => (require(`${name}/package.json`) as { version: string }).version;

// Each require the entries give, kept: the real one still takes it.
const given = vi.hoisted(() => [] as Array<(id: string) => unknown>);
vi.mock("../../src/image/engines", async (original) => {
  const real = await original<typeof import("../../src/image/engines")>();
  return {
    ...real,
    readVersionsWith: (require: (id: string) => unknown) => {
      given.push(require);
      real.readVersionsWith(require);
    },
  };
});

it("exports what the other builds do, and gives the engines' versions a require that reads them", async () => {
  const node = await import("../../src/image/node");
  expect(Object.keys(node).sort()).toEqual(Object.keys(index).sort());
  expect(given).toHaveLength(1);
  for (const name of ["satori", "@resvg/resvg-js"]) {
    expect((given[0]!(`${name}/package.json`) as { version: string }).version).toBe(version(name));
    expect(installedVersion(name)).toBe(version(name));
  }
});

it("loads where the runtime takes Node's entry but can't make a require: its versions are read as the other builds read them", async () => {
  vi.resetModules();
  vi.doMock("node:module", async (original) => ({
    ...(await original<typeof import("node:module")>()),
    createRequire: () => {
      throw new Error("No require here");
    },
  }));
  try {
    const before = given.length;
    const node = await import("../../src/image/node");
    expect(Object.keys(node).sort()).toEqual(Object.keys(index).sort());
    expect(given).toHaveLength(before);
  } finally {
    vi.doUnmock("node:module");
    vi.resetModules();
  }
});

it("reads a version with the require it was given before any other", () => {
  readVersionsWith((id) => (id === "satori/package.json" ? { version: "0.0.0-given" } : require(id)));
  try {
    expect(installedVersion("satori")).toBe("0.0.0-given");
    expect(installedVersion("@resvg/resvg-js")).toBe(version("@resvg/resvg-js"));
  } finally {
    readVersionsWith(require);
  }
});

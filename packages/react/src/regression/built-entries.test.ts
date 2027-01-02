// @vitest-environment node
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * The built entries together, by the package's own name in a Node of its own. Each holds its own copy of what they
 * share, so what one entry knows of a design (where each child was given) has to reach the others: the sources, which
 * the other tests import, share one copy.
 */
const root = path.resolve(import.meta.dirname, "../..");
const ENTRIES = ["primitives", "inspect", "template"];

const run = (format: "module" | "commonjs", code: string) => {
  const load =
    format === "module"
      ? 'import React from "react"; import * as E from "@hyper-elements/react"; import * as I from "@hyper-elements/react/inspect"; import * as T from "@hyper-elements/react/template";'
      : 'const React = require("react"); const E = require("@hyper-elements/react"); const I = require("@hyper-elements/react/inspect"); const T = require("@hyper-elements/react/template");';
  const out = spawnSync(process.execPath, [`--input-type=${format}`, "-e", `${load}\nconst h = React.createElement;\n${code}`], { cwd: root, encoding: "utf8", timeout: 20_000 });
  expect(out.status, out.stderr).toBe(0);
  return JSON.parse(out.stdout);
};

describe.each(["module", "commonjs"] as const)("the built entries count a design's children the same (%s)", (format) => {
  const built = () => expect(ENTRIES.every((name) => fs.existsSync(path.join(root, "dist", `${name}.${format === "module" ? "js" : "cjs"}`))), "build the package first (pnpm build)").toBe(true);

  it("inspect() puts a captured list's problems and fields on the element its author wrote, past a blank", () => {
    built();
    const { nodes, diagnostics } = run(
      format,
      `const content = E.captureFragment(["", { type: "Text", props: { field: "title", nope: 1 }, children: ["bad"] }, { type: "Text", props: { field: "subtitle" }, children: ["good"] }]);
const design = E.snapshot(h(E.Page, null, h(E.Section, null, E.slotMark("content"))), { fragments: { content } });
const { nodes, diagnostics } = I.inspect(design);
console.log(JSON.stringify({ nodes: nodes.map((n) => [n.path, n.field ?? null, n.problems.map((d) => d.code)]), diagnostics: diagnostics.map((d) => [d.code, d.path, d.field, d.location.indexes]) }));`
    );
    expect(diagnostics).toEqual([["prop/unknown", "root.children[0].children[1].props.nope", "title", [0, 1]]]);
    expect(nodes).toEqual([
      ["root", null, []],
      ["root.children[0]", null, []],
      ["root.children[0].children[1]", "title", ["prop/unknown"]],
      ["root.children[0].children[2]", "subtitle", []],
    ]);
  });

  it("a template's checks of a slot's content are at the same places", () => {
    built();
    const paths = run(
      format,
      `const t = T.template({ id: "acme.Slots", version: "1.0.0", label: "Slots", root: "Page", fields: { body: T.field.slot({ label: "Body", allow: [E.Text] }) }, example: { body: h(E.Text, null, "x") }, render: (v) => h(E.Page, null, h(E.Section, { field: "body" }, v.body)) });
const fragment = E.captureFragment(["", { type: "Text", children: ["good"] }, null, { type: "Button", props: { href: "https://example.com" }, children: ["bad"] }]);
console.log(JSON.stringify(t.check({ body: { fragment } }).diagnostics.filter((d) => d.code === "template/slot-element").map((d) => d.path)));`
    );
    expect(paths).toEqual(["root.children[0].children[3]"]);
  });
});

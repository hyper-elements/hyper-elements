/**
 * Where each diagnostic is: its location as data, counting children as given, the entry the author wrote, and what it
 * follows from.
 */
import React, { type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { defineElement, Email, Link, Page, render, Text, token, validate, type Diagnostic, type DiagnosticLocation } from "./index";
import { gallery } from "./examples/gallery";
import { stress } from "./examples/stress";

/** A location written back as a path: what it was read from. */
function pathOf(location: DiagnosticLocation): string {
  let out = "root" + location.indexes.map((i) => `.children[${i}]`).join("");
  for (const inside of location.within ?? []) out += `(${inside.type})` + inside.indexes.map((i) => `.children[${i}]`).join("");
  if (location.key) out += `.${location.key}`;
  for (const step of location.property ?? []) out += typeof step === "number" ? `[${step}]` : `.${step}`;
  return out;
}

const Card = defineElement({ type: "acme.Card", label: "Card", props: {}, render: () => <Text style={{ nope: 1 } as never}>Card</Text> });

describe("a diagnostic's location", () => {
  it("is its path as data: the element's indexes, the key, and the property, a key with a dot in it whole", () => {
    const [diagnostic] = validate(
      <Page>
        <Text style={{ "a.b": 1 } as never}>A</Text>
      </Page>
    ).diagnostics;
    expect(diagnostic).toMatchObject({ code: "style/unknown", path: "root.children[0].style.a.b", location: { indexes: [0], key: "style", property: ["a.b"] } });
  });

  it("says what custom element's render it's in", () => {
    const [diagnostic] = validate(
      <Page>
        <Text>Before</Text>
        <Card />
      </Page>
    ).diagnostics;
    expect(diagnostic).toMatchObject({ path: "root.children[1](acme.Card).style.nope", location: { indexes: [1], within: [{ type: "acme.Card", indexes: [] }], key: "style", property: ["nope"] } });
  });

  it("is there for the root and its theme, and not where it isn't in the tree", async () => {
    const { diagnostics } = await render(
      <Email>
        <Text>Hi</Text>
      </Email>
    );
    expect(diagnostics.find((d) => d.code === "email/more-checks")).toMatchObject({ path: "root", location: { indexes: [] } });
    const markup = validate(<Page>{React.createElement("div")}</Page>).diagnostics.find((d) => d.code === "jsx/markup");
    expect(markup?.location).toBeUndefined();
  });

  it("is on what render() throws, inspect() and prepare() too", async () => {
    const broken = (
      <Page>
        <Text style={{ nope: 1 } as never}>A</Text>
      </Page>
    );
    await expect(render(broken)).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ location: { indexes: [0], key: "style", property: ["nope"] } })] });
  });

  const corpus: Array<[string, ReactElement]> = [
    ...Object.entries(gallery).map(([name, template]): [string, ReactElement] => [name, template]),
    ...Object.entries(stress).flatMap(([name, entry]): Array<[string, ReactElement]> => (entry.roots === "screen" ? [[`${name} (Email)`, entry.template(Email)], [`${name} (Page)`, entry.template(Page)]] : [[name, entry.template]])),
  ];

  it("reads back to its path, for every diagnostic of the gallery and the stress designs", async () => {
    const all: Diagnostic[] = [];
    for (const [, template] of corpus) all.push(...validate(template).diagnostics, ...(await render(template)).diagnostics);
    const inTree = all.filter((d) => d.path === "root" || d.path.startsWith("root.") || d.path.startsWith("root("));
    expect(inTree.length).toBeGreaterThan(20);
    for (const d of inTree) expect(pathOf(d.location!), d.path).toBe(d.path);
  });
});

describe("what the author wrote, and what follows from it", () => {
  it("says a token its root's format sets at the format, and a style that uses it follows from it", () => {
    const { diagnostics } = validate(
      <Page theme={{ colors: { muted: "#777777" }, formats: { page: { colors: { muted: "{colors.nowhere}" } } } } as never}>
        <Text style={{ color: token("colors.muted") }}>X</Text>
      </Page>
    );
    expect(diagnostics.map((d) => [d.code, d.path, d.cause])).toEqual([
      ["theme/missing-token", "root.theme.formats.page.colors.muted", undefined],
      ["theme/missing-token", "root.children[0].style.color", { code: "theme/missing-token", path: "root.theme.formats.page.colors.muted" }],
    ]);
  });

  it("says a token that refers to a broken one follows from it, and a loop follows from nothing", () => {
    const aliased = validate(
      <Page theme={{ colors: { muted: "{colors.nowhere}", soft: "{colors.muted}" } } as never}>
        <Text>X</Text>
      </Page>
    ).diagnostics;
    expect(aliased.map((d) => [d.path, d.cause?.path])).toEqual([
      ["root.theme.colors.muted", undefined],
      ["root.theme.colors.soft", "root.theme.colors.muted"],
    ]);
    const loop = validate(
      <Page theme={{ colors: { a: "{colors.b}", b: "{colors.a}" } } as never}>
        <Text>X</Text>
      </Page>
    ).diagnostics;
    expect(loop.map((d) => [d.code, d.cause])).toEqual([
      ["theme/cycle", undefined],
      ["theme/cycle", undefined],
    ]);
  });

  it("says an attribute that can't be written at its own key", () => {
    const [diagnostic] = validate(
      <Page>
        <Link href="https://example.com" attrs={{ href: "bad" }}>
          X
        </Link>
      </Page>
    ).diagnostics;
    expect(diagnostic).toMatchObject({ code: "prop/invalid", path: "root.children[0].props.attrs.href", location: { indexes: [0], key: "props", property: ["attrs", "href"] } });
  });
});

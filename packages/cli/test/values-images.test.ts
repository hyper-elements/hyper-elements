/**
 * What a values file's images may load (values-images.ts): files inside its project, URLs on the public internet.
 * What the CLI does with them, drawn, is in drawn.test.ts.
 */
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { containedFile, projectOf, publicAddress, publicHost } from "../src/values-images";
import { WINDOWS } from "./helpers";

describe("an address on the public internet", () => {
  it("is a global one, not this machine's, a private network's, or a reserved one, written in IPv4 or IPv6", () => {
    for (const address of ["93.184.216.34", "8.8.8.8", "1.1.1.1", "172.32.0.1", "100.128.0.1", "2606:4700:4700::1111", "2a00:1450:4001:82a::200e", "::ffff:8.8.8.8", "64:ff9b::808:808", "2002:808:808::1"]) {
      expect([address, publicAddress(address)]).toEqual([address, true]);
    }
    for (const address of [
      "0.0.0.0",
      "0.1.2.3",
      "127.0.0.1",
      "127.255.255.254",
      "10.0.0.1",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "100.127.255.255",
      "192.0.2.1",
      "198.18.0.1",
      "224.0.0.1",
      "255.255.255.255",
      "::",
      "::1",
      "fe80::1",
      "fc00::1",
      "fd12:3456::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:169.254.169.254",
      "::127.0.0.1",
      "64:ff9b::10.0.0.1",
      "64:ff9b::a00:1",
      "2002:a00:1::1",
      "2001:db8::1",
      "2001::1",
      "fe80::1%lo0",
      "not an address",
    ]) {
      expect([address, publicAddress(address)]).toEqual([address, false]);
    }
  });

  it("is checked for a URL's host before anything is fetched: this machine, a literal address, another scheme, credentials", async () => {
    const why = async (url: string) => {
      const found = await publicHost(new URL(url));
      return "why" in found ? found.why : "public";
    };
    expect(await why("http://localhost:3000/a.png")).toMatch(/^localhost is this machine/);
    expect(await why("http://images.localhost/a.png")).toMatch(/^images\.localhost is this machine/);
    expect(await why("http://127.0.0.1:3000/a.png")).toMatch(/^127\.0\.0\.1 is a private or reserved address/);
    // Written short or in hex, as a browser reads it: the same address.
    expect(await why("http://0x7f.1/a.png")).toMatch(/^127\.0\.0\.1 is a private or reserved address/);
    expect(await why("http://[::1]:3000/a.png")).toMatch(/^::1 is a private or reserved address/);
    expect(await why("http://[::ffff:10.0.0.1]/a.png")).toMatch(/is a private or reserved address/);
    expect(await why("http://169.254.169.254/latest/meta-data/")).toMatch(/is a private or reserved address/);
    expect(await why("file:///etc/hosts")).toMatch(/http or https only, not file:/);
    expect(await why("https://user:secret@93.184.216.34/a.png")).toMatch(/credentials/);
    expect(await why("https://93.184.216.34/a.png")).toBe("public");
    expect(await why("https://[2606:4700:4700::1111]/a.png")).toBe("public");
  });
});

describe("a values file's file", () => {
  const made = () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "hyper-elements-values-images-")));
    const project = join(root, "project");
    mkdirSync(join(project, "designs/art"), { recursive: true });
    mkdirSync(join(root, "project-evil"));
    writeFileSync(join(project, "package.json"), "{}");
    writeFileSync(join(project, "designs/art/a.png"), "a");
    writeFileSync(join(root, "canary.png"), "outside");
    writeFileSync(join(root, "project-evil/b.png"), "beside");
    return { root, project };
  };

  it("is its project's: the workspace's root, else the nearest folder with a package.json", () => {
    const { project } = made();
    expect(projectOf(join(project, "designs/art"))).toBe(project);
    writeFileSync(join(project, "pnpm-workspace.yaml"), "packages: []\n");
    mkdirSync(join(project, "packages/site"), { recursive: true });
    writeFileSync(join(project, "packages/site/package.json"), "{}");
    expect(projectOf(join(project, "packages/site"))).toBe(project);
  });

  it("is read inside the project only, its links followed, and a folder that only starts like it is outside", () => {
    const { root, project } = made();
    expect(containedFile(project, join(project, "designs/art/a.png"))).toEqual({ path: join(project, "designs/art/a.png") });
    expect(containedFile(project, join(root, "canary.png"))).toEqual({ why: "it leads out of the values file's project" });
    expect(containedFile(project, join(root, "project-evil/b.png"))).toEqual({ why: "it leads out of the values file's project" });
    expect(containedFile(project, `${join(project, "designs/art/a.png")}\0.png`)).toEqual({ why: "its path holds a NUL character" });
    // A file that isn't there: the path as given, for the read to say so.
    expect(containedFile(project, join(project, "designs/none.png"))).toEqual({ path: join(project, "designs/none.png") });
    if (WINDOWS) return;
    symlinkSync(join(root, "canary.png"), join(project, "designs/art/link.png"));
    expect(containedFile(project, join(project, "designs/art/link.png"))).toEqual({ why: "it links out of the values file's project" });
    symlinkSync(join(project, "designs/art/a.png"), join(project, "designs/inside.png"));
    expect(containedFile(project, join(project, "designs/inside.png"))).toEqual({ path: join(project, "designs/art/a.png") });
  });
});

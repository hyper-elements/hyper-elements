#!/usr/bin/env node
// /inspect without React: what a host loads to describe the elements (an editor at start-up, a Server Component).
//
// 1. The built entry (dist/inspect.js and .cjs) imports nothing: no react, no react-dom.
// 2. A browser bundle that imports only describeElements() from it holds no React: esbuild's inputs name none.
// 3. It loads, and describes the elements, under React Server Components' `react-server` condition (where
//    react-dom/server throws as it loads), in a child Node.
// Run after `pnpm build`.

import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { createRequire } from "module";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const pkg = join(dirname(fileURLToPath(import.meta.url)), "..");
// esbuild, as tsup (a dev dependency) has it.
const esbuild = createRequire(createRequire(join(pkg, "package.json")).resolve("tsup"))("esbuild");
const failures = [];
const fail = (message) => failures.push(message);

// 1. Nothing imported.
for (const file of ["dist/inspect.js", "dist/inspect.cjs"]) {
  const code = readFileSync(join(pkg, file), "utf8");
  const imports = [...code.matchAll(/^\s*import\b[^;]*?from\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']|\brequire\(\s*["']([^"']+)["']\s*\)/gm)].map((m) => m[1] ?? m[2] ?? m[3]);
  if (imports.length) fail(`${file} imports ${imports.join(", ")}: it imports nothing`);
  else console.log(`✓ ${file} imports nothing`);
}

// 2. A bundle of describeElements() alone.
const dir = mkdtempSync(join(tmpdir(), "inspect-without-react-"));
try {
  const entry = join(dir, "entry.mjs");
  writeFileSync(entry, `import { describeElements } from ${JSON.stringify(join(pkg, "dist/inspect.js"))};\nglobalThis.described = describeElements().elements.length;\n`);
  const result = await esbuild.build({ entryPoints: [entry], bundle: true, write: false, metafile: true, platform: "browser", format: "esm", logLevel: "silent" });
  const react = Object.keys(result.metafile.inputs).filter((input) => /(^|[/\\])node_modules[/\\](\.pnpm[/\\][^/\\]*[/\\]node_modules[/\\])?(react|react-dom|scheduler)[/\\]/.test(input));
  if (react.length) fail(`a bundle of describeElements() holds React: ${react.join(", ")}`);
  else console.log(`✓ a bundle of describeElements() holds no React (${Object.keys(result.metafile.inputs).length} inputs, ${result.outputFiles[0].contents.length} bytes)`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// 3. Under react-server, by the package's own name (its exports), in Node.
for (const [how, code] of [
  ["import", 'const m = await import("@hyper-elements/react/inspect"); console.log(m.describeElements().elements.length);'],
  ["require", 'const m = require("@hyper-elements/react/inspect"); console.log(m.describeElements().elements.length);'],
]) {
  try {
    const out = execFileSync(process.execPath, ["--conditions=react-server", ...(how === "import" ? ["--input-type=module"] : []), "-e", code], { cwd: pkg, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    if (Number(out.trim()) > 0) console.log(`✓ loads under react-server (${how}), describing ${out.trim()} elements`);
    else fail(`under react-server (${how}) it described nothing: ${out}`);
  } catch (error) {
    fail(`under react-server (${how}) it failed: ${error.stderr || error.message}`);
  }
}

if (failures.length) {
  for (const message of failures) console.error(`✗ ${message}`);
  process.exit(1);
}

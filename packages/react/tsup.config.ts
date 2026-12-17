import { fileURLToPath } from 'node:url';
import { defineConfig, type Options } from 'tsup';

const shared: Options = {
  format: ['cjs', 'esm'],
  dts: {
    // Inline types from the private workspace package so consumers get full type completion without extra installs
    // (its main entry and the PDF and image ones).
    resolve: [/^@hyper-elements\/core($|\/)/],
  },
  splitting: false,
  sourcemap: true,
  external: ['react', 'react-dom'],
  // The CommonJS build can load another module of react-dom's with the `require` it's loaded with; the module build
  // uses Node's (see src/utils/server-renderer.ts), so it has no stand-in for `require`.
  esbuildOptions(options, { format }) {
    options.define = { ...options.define, __HYPER_ELEMENTS_CJS__: String(format === 'cjs') };
  },
  // Bundle @hyper-elements/core (the engine: the model, layout and the writers) into the output so consumers don't need to
  // install it separately (it's a private workspace package).
  noExternal: ['@hyper-elements/core'],
  treeshake: true,
};

// PDF and image output are entries of their own, so the main entry and /builder load no engine and keep their size
// budgets. Each engine is an optional peer dependency, and each entry imports this package by name (src/pdf and
// src/image): left external, it's the main entry's `prepare()` and `ElementsError`, not a copy of them.
const output = (entry: string, engines: string[]): Options => ({
  ...shared,
  entry: { [entry]: `src/${entry}/index.ts` },
  external: [...(shared.external as string[]), ...engines, '@hyper-elements/react'],
});

export default defineConfig([
  { ...shared, entry: { primitives: 'src/primitives/index.ts' }, clean: true },
  { ...shared, entry: { builder: 'src/builder/index.ts' } },
  // What each root takes, and what a template holds, as data (describeElements(), inspect()): the definitions and
  // validation, with no writer it doesn't reach.
  { ...shared, entry: { inspect: 'src/inspect/index.ts' } },
  output('pdf', ['@react-pdf/renderer']),
  // The image entry: its CommonJS build; its module build, which bundlers take; and Node's module build (node.ts, the
  // "node" condition of its exports), which reads the engines' versions with a require from its own URL. The two module
  // builds share their code, in a chunk named for the entry (so the package's files, dist/image.*, take it).
  { ...output('image', ['satori', '@resvg/resvg-js']), format: ['cjs'] },
  {
    ...output('image', ['satori', '@resvg/resvg-js']),
    entry: { image: 'src/image/index.ts', 'image.node': 'src/image/node.ts' },
    format: ['esm'],
    splitting: true,
    esbuildOptions(options, context) {
      shared.esbuildOptions?.(options, context);
      options.chunkNames = 'image.chunk-[hash]';
    },
  },
  // The image entry for a browser (src/image/browser): the same code, drawn by resvg's WebAssembly build. Every import
  // of @resvg/resvg-js (the core's adapter's) takes src/image/browser/resvg.ts, satori's takes satori.ts there (Satori,
  // given HarfBuzz's file first), and Node's Buffer is its base64 stand-in (src/image/browser/buffer.ts), so the builds
  // above don't change. A module only: bundlers take it.
  //
  // harfbuzz-file.ts is a file of its own, imported before satori: it has to be evaluated first, and what's bundled in
  // the entry is evaluated after all it imports.
  { ...shared, entry: { 'image.browser.harfbuzz-file': 'src/image/browser/harfbuzz-file.ts' }, format: ['esm'], dts: false },
  {
    ...output('image', ['@resvg/resvg-wasm']),
    entry: { 'image.browser': 'src/image/browser/index.ts' },
    format: ['esm'],
    // (Peers, so external unless named here: the alias and the plugin below give them their stand-ins.)
    noExternal: [...(shared.noExternal as string[]), '@resvg/resvg-js', 'satori'],
    esbuildPlugins: [
      {
        name: 'browser-stand-ins',
        setup(build) {
          const browser = (file: string) => fileURLToPath(new URL(`./src/image/browser/${file}`, import.meta.url));
          // The core's import of satori is the stand-in; the stand-in's own is Satori, the app's.
          build.onResolve({ filter: /^satori$/ }, ({ importer }) => (importer === browser('satori.ts') ? { path: 'satori', external: true } : { path: browser('satori.ts') }));
          build.onResolve({ filter: /^\.\/harfbuzz-file$/ }, () => ({ path: './image.browser.harfbuzz-file.js', external: true }));
          build.onResolve({ filter: /^\.\/versions$/ }, () => ({ path: browser('versions.ts') }));
        },
      },
    ],
    esbuildOptions(options, context) {
      shared.esbuildOptions?.(options, context);
      options.alias = { ...options.alias, '@resvg/resvg-js': './src/image/browser/resvg.ts' };
      options.inject = [...(options.inject ?? []), './src/image/browser/buffer.ts'];
    },
  },
  // Templates: reusable designs with guardrails. No engine; the main entry is external, as for /pdf and /image.
  output('template', ['@hyper-elements/react/inspect']),
]);

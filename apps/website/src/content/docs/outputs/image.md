---
title: "Image"
description: "Render a Canvas root to a PNG or SVG with @hyper-elements/react/image: social cards, Open Graph images and banners, on the server with no browser."
---

A `<Canvas>` root is an image of a fixed size. `renderImage()` from `@hyper-elements/react/image` writes it as a PNG or an SVG, on your server, with Satori and resvg. No browser, no screenshot service, no network.

```tsx
import { readFile, writeFile } from "node:fs/promises";
import { Canvas, Circle, Heading, Image, Text, Row, Svg } from "@hyper-elements/react";
import { renderImage } from "@hyper-elements/react/image";

function PostCard({ title, author }: { title: string; author: string }) {
  return (
    <Canvas width={1200} height={630} style={{ backgroundColor: "#0f172a", padding: 64, gap: 24, color: "#ffffff", fontFamily: "Inter, sans-serif", justifyContent: "space-between" }}>
      <Image src={{ src: "https://example.com/logo.png", width: 240, height: 80 }} alt="Acme" style={{ width: 120 }} />
      <Heading level={1} style={{ fontSize: 64 }}>{title}</Heading>
      <Row style={{ gap: 16, alignItems: "center" }}>
        <Svg width={40} height={40} style={{ flex: "none" }}>
          <Circle cx={20} cy={20} r={20} style={{ fill: "#38bdf8" }} />
        </Svg>
        <Text style={{ fontSize: 28, color: "#cbd5e1" }}>{author}</Text>
      </Row>
    </Canvas>
  );
}

const { image, width, height, diagnostics } = await renderImage(<PostCard title="Launch week" author="Ada Lovelace" />, {
  fonts: [
    { family: "Inter", src: await readFile("fonts/Inter-Regular.ttf") },
    { family: "Inter", src: await readFile("fonts/Inter-Bold.ttf"), weight: 700 },
  ],
  images: { "https://example.com/logo.png": await readFile("images/logo.png") },
});
await writeFile("card.png", image);
```

Use it for social cards, Open Graph images, banners, or any image you'd otherwise build in a design tool and export by hand. Pass a different `title` and you have a card per blog post.

## Install

```bash
npm install @hyper-elements/react satori@^0.33.5 @resvg/resvg-js react react-dom
```

Give satori's range as above. pnpm and yarn otherwise add satori's newest version, outside the range `/image` is built for, with only a warning, and it draws some Canvases wrong.

| Peer dependency | Version | Why |
|-----------------|---------|-----|
| `satori` | `^0.33.5` (optional: only for `/image`) | Lays out the Canvas and draws its text as paths, as SVG |
| `@resvg/resvg-js` | `^2.6.2` (optional: only for `/image`) | Draws that SVG as a PNG |
| `@resvg/resvg-wasm` | `^2.6.2` (optional: only for `/image/browser`) | Draws that SVG as a PNG in a browser |
| `react`, `react-dom` | `>=18` | |

`/image` is an entry of `@hyper-elements/react`. Its engines are optional peer dependencies, so a project that doesn't import `/image` installs nothing for them, and the main entry never loads them.

It runs in Node.js. In a browser, import `@hyper-elements/react/image/browser` instead (see [In a browser](#in-a-browser)). If it loads a second copy of `@hyper-elements/react` that lays designs out in another version, `renderImage()` throws an `ElementsError` (`image/version`) rather than drawing the design wrong.

> **Note:** Satori runs WebAssembly, which a Content-Security-Policy without `'wasm-unsafe-eval'` blocks. That's one reason image output is its own entry, `@hyper-elements/react/image`, which the main entry never loads.

In Next.js, list both engines in `next.config.ts`, so Next.js loads them from `node_modules` instead of bundling them: resvg is a native addon, and Satori reads a WebAssembly file when it runs. Without it, `next build` fails on resvg, and a route that draws an image fails on Satori's file.

```ts
// next.config.ts
export default { serverExternalPackages: ["@resvg/resvg-js", "satori"] };
```

Satori lays out all of a Canvas's text, the part that's cut off too, so a very long text takes time and memory in proportion: about 1 GB for a 100,000-character title. Limit the length of text that comes from users to what the Canvas can show.

## In a browser

`@hyper-elements/react/image/browser` is the same entry for a browser: `renderImage()`, `layoutImage()`, `templateAssets()` and `emailImages()`. It draws with resvg's WebAssembly build, `@resvg/resvg-wasm`, in place of its Node addon, and gives the same pixels as Node. Use it to draw an image, or an email's pictures in an editor's preview (see [Email](/docs/outputs/email#in-an-editors-preview)), without a server.

```bash
npm install @hyper-elements/react satori@^0.33.5 harfbuzzjs@0.10.0 @resvg/resvg-wasm react react-dom
```

```tsx
import { loadHarfBuzz, loadResvg, renderImage } from "@hyper-elements/react/image/browser";
import hbWasm from "harfbuzzjs/hb.wasm?url"; // each file's URL, as your bundler gives it (here, Vite's)
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm?url";

async function drawCard() {
  // Loaded once: a later call waits for the first.
  await Promise.all([loadResvg(resvgWasm), loadHarfBuzz(hbWasm)]);
  const logo = new Uint8Array(await (await fetch("/logo.png")).arrayBuffer()); // PostCard's, from your app
  const { image } = await renderImage(<PostCard title="Launch week" author="Ada Lovelace" />, {
    fonts, // each font's file, as above
    images: { "https://example.com/logo.png": logo },
  });
  return image;
}
```

- **Load resvg once, before drawing**: `loadResvg()` takes its `.wasm` file's URL, a `fetch()` of it, its bytes or a compiled module. A PNG drawn before it is an error (`image/engine`); `format: "svg"` and `layoutImage()` don't use resvg. A later call waits for the first. Where your app calls resvg's own `initWasm()` too, still call `loadResvg()`: it takes the module loaded already.
- **Load HarfBuzz's `hb.wasm` once too**, with `loadHarfBuzz()`: its URL, a `fetch()` of it or its bytes. Satori shapes text with HarfBuzz (`harfbuzzjs`, 0.10.0 for Satori 0.33.5: give the file of the version Satori installs). Without it, the first drawing fetches `hb.wasm` from beside the page, or the worker's script. That finds nothing on a single-page app's nested route or in a Worker made from a `blob:` URL, so call it there. A file that doesn't load is an `image/engine` error with its address, and calling again tries again, with no reload.
- **`@hyper-elements/react/image/browser` has to run before `satori` and `harfbuzzjs`**, or HarfBuzz has looked beside the page by the time `loadHarfBuzz()` gives it its file. It does, unless your app imports `satori` itself, or your bundler puts `satori` or `harfbuzzjs` in a chunk of its own. Then import this entry before `satori`, and put `@hyper-elements/react`, `satori` and `harfbuzzjs` in one chunk (in Vite, the same name from `manualChunks`), or serve `hb.wasm` beside the page. Satori's own drawings then wait for `loadHarfBuzz()` too.
- **With another bundler than Vite**, get each URL its way: webpack 5's `new URL("harfbuzzjs/hb.wasm", import.meta.url)`, esbuild's `file` loader, or copy both files to your public folder and give their paths.
- **Leave Node's `fs` out of the bundle.** HarfBuzz's script names it for Node only. Vite does this for you; with esbuild, mark it external (`external: ["fs"]`); with webpack, `resolve.fallback: { fs: false }`. Next.js 16 builds with Turbopack: point `fs` at an empty file for the browser, and keep `satori` out of the server's bundle, or the server logs that it can't find `hb.wasm`:
  ```ts
  // next.config.ts, with an empty.js beside it that holds only: module.exports = {};
  export default {
    serverExternalPackages: ["satori"], // and "@resvg/resvg-js", where a route draws with /image
    turbopack: { resolveAlias: { fs: { browser: "./empty.js" } } },
  };
  ```
- **It's an ES module only**, for a bundler. In Node, import `@hyper-elements/react/image`.
- **A picture's file name can't follow the engines' versions here**: a bundle doesn't say them. `emailImages()` says so with an `image/engine-version` note. Draw the files you host on a server, on Node; a preview links pictures by their hash, so it isn't affected.
- **Fonts and images are given as bytes**, as on Node: nothing is fetched while drawing.
- **Draw as often as you like**: what resvg holds for each drawing is let go of once it's drawn, so a page that draws again as a design is edited doesn't grow.

## The Canvas

| Prop | What it does | Default |
|------|--------------|---------|
| `width` | The image's width in px | 1200 |
| `height` | The image's height in px. What's past it is cut | 630 |
| `title`, `lang`, `dir`, `fonts` | As on every root | |

Its content is laid out as on a page, with no phone layout. Beside the text styles, `backgroundColor`, `gap` and `alignItems`, a Canvas's `style` takes `padding` and `justifyContent`, so you can push content to the bottom or spread it out (`"space-between"`).

`render()` writes a Canvas as HTML too, to look at in a browser while you design it.

## renderImage()

`renderImage(element, options)` returns `{ image, width, height, diagnostics }`: the file's bytes, its size in pixels, and the warnings and notes. Errors reject with an `ElementsError` listing them. The same design writes the same bytes.

| Option | What it takes |
|--------|---------------|
| `fonts` | Font files, by family (below) |
| `images` | Image files, by URL (below) |
| `format` | `"png"` (the default) or `"svg"`. An SVG's text is drawn as paths, so it shows without the fonts |
| `scale` | Pixels per px of a PNG: 2 for a phone's screen. At 2, a 1200 by 630 Canvas is 2400 by 1260 |

```tsx
const { image } = await renderImage(<PostCard title="Launch week" author="Ada Lovelace" />, { fonts, images, format: "svg" });
await writeFile("card.svg", image);
```

### Fonts and images

Nothing is fetched. Give each file the design needs, as bytes:

- **Fonts** in `fonts`: `{ family, src, weight?, style? }`, one entry per file. `src` is a TTF, OTF or WOFF file's bytes, and `family` is the name your `fontFamily` stacks use. A Canvas's own `fonts` given as `data:` URIs are drawn too. Ones given by URL aren't loaded.
- **Images** in `images`, by the URL the design gives them (`{ "https://…/photo.png": bytes }`), or as `data:` URIs in the design: PNG, JPEG, GIF or SVG.

An image with text needs at least one font. Text whose `fontFamily` has no file given is drawn in the first font given.

### Diagnostics

| Code | Severity | When |
|------|----------|------|
| `image/root` | error | The design isn't a Canvas |
| `image/engine` | error | In a browser (`/image/browser`), drawing a PNG before `loadResvg()`, or HarfBuzz's `hb.wasm` not loading |
| `image/version` | error | A second copy of `@hyper-elements/react` lays the design out in another version |
| `image/font` | error | The Canvas has text and no font is given |
| `image/font` | warning | A font in the Canvas's `fonts` isn't given, or a file given is WOFF2 |
| `image/font-weight` | warning | Text in a weight or style of a family that isn't given. It's drawn in the nearest file given |
| `image/image` | error | An image isn't given, or its file isn't a PNG, JPEG, GIF or SVG |
| `image/unsupported` | warning | What an image can't show that the HTML can: a hover, a Video's player, an `Html` block's markup (its plain text is drawn), a line too wide to wrap (it goes past the edge) |
| `canvas/overflow` | warning | The content looks taller than the Canvas. An estimate: text isn't measured yet |

`validate()` from `@hyper-elements/react` reports `image/unsupported` and `canvas/overflow` without rendering. The font and image checks need the files, so only `renderImage()` makes them.

## Fitting text, measuring and strict

A Heading or a Text in a Canvas takes `fit={{ sizes, maxLines }}`: `renderImage()` measures it with the fonts given and draws the largest size at which its lines, its widest piece that can't break (a word, or words a no-break space holds together; Chinese and Japanese text breaks between its characters) and any fixed-height box around it fit, or fails with `image/fit` naming the lines and roughly what to cut. Several fitted nodes are sized in document order, each tried with the ones after it at their smallest size. `sizes` is a list of px sizes or `{ min, max, step }`; with only `maxLines` it checks the size the text has. The HTML preview draws the largest size.

`layoutImage(design, { fonts, images, scale, strict })` measures without drawing: each block's box, each fitted node's sizes and the one chosen, and the characters no font covers. `strict: true` makes a missing font, weight or character, and content past the Canvas, errors; a template's design is drawn strict.

## Limits

- **WOFF2 isn't drawn.** Satori reads TTF, OTF and WOFF. Give one of those.
- **Text is drawn only in the fonts you give.** A character none of them has comes out as an empty box. Give a font that has it.
- **What doesn't fit is cut off** at the Canvas's edges. Text isn't measured before layout, so check long titles: `canvas/overflow` is an estimate.
- **No hover and no video.** A Button shows its own colors, a Video its title.

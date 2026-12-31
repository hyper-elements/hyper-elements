// What browser-entry.test.ts runs in Chromium, bundled with the built entries as an app's bundler takes them: the main
// entry and /image/browser. It draws a Canvas with renderImage(), and an Email's pictures as an editor's preview does:
// render() with assets.url and no drawer, then drawPicture() with emailImages() for each picture render() returned,
// each shown from a blob: URL.
import { drawPicture, render } from "@hyper-elements/react";
import { emailImages, loadHarfBuzz, loadResvg, renderImage } from "@hyper-elements/react/image/browser";
import { FAMILY, card, email } from "./preview-designs";

const base64 = (bytes) => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

/** A picture shown from a blob: URL of its bytes, as an editor's canvas shows it: its size, once loaded. */
const shown = (picture) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve([image.naturalWidth, image.naturalHeight]);
    image.onerror = reject;
    image.src = URL.createObjectURL(new Blob([picture.bytes], { type: picture.contentType }));
  });

/** HarfBuzz's file given to loadHarfBuzz() (an address, its bytes or fetch()), then a Canvas drawn: what each gave. */
export const drawWith = async ({ font, hb }) => {
  const said = (error) => ({ name: error?.constructor?.name, codes: error?.diagnostics?.map((d) => d.code), message: String(error?.message), fix: error?.diagnostics?.[0]?.fix });
  await loadResvg(fetch(new URL("/resvg.wasm", globalThis.origin)));
  const loads = [];
  for (const [how, address] of hb ?? []) {
    const given = how === "address" ? address : how === "fetch" ? fetch(address) : how === "bytes" ? fetch(address).then((r) => r.arrayBuffer()) : address;
    loads.push(await loadHarfBuzz(given).then(() => "loaded", said));
  }
  const image = await renderImage(card("Launch week", [{ family: FAMILY, src: `data:font/ttf;base64,${font}` }])).catch((error) => ({ error: said(error) }));
  return { loads, ...(image.error ? { error: image.error } : { png: base64(image.image) }) };
};
globalThis.drawWith = drawWith;

globalThis.drawInBrowser = async ({ font, resvg }) => {
  await loadResvg(fetch(resvg));
  const bytes = Uint8Array.from(atob(font), (c) => c.charCodeAt(0));
  const image = await renderImage(card("Launch week", [{ family: FAMILY, src: `data:font/ttf;base64,${font}` }]));
  const { html, pictures, files } = await render(email, { assets: { url: (picture) => `https://preview.test/${picture.hash}.png` } });
  const draw = emailImages({ fonts: [{ family: FAMILY, src: bytes }] });
  const drawn = [];
  for (const picture of pictures) drawn.push(await drawPicture(picture, draw));
  return {
    processType: typeof globalThis.process,
    notes: drawn[0].diagnostics,
    image: { png: base64(image.image), width: image.width, height: image.height, diagnostics: image.diagnostics.map((d) => d.code) },
    html,
    files: files === undefined ? "none" : files.length,
    pictures: pictures.map(({ hash, width, height, path }) => ({ hash, width, height, path })),
    drawn: await Promise.all(drawn.map(async (picture) => ({ hash: picture.hash, png: base64(picture.bytes), shown: await shown(picture), diagnostics: picture.diagnostics.map((d) => d.code) }))),
  };
};

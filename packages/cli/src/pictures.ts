/**
 * An Email's pictures, in the parent: the files a child drew (commands/pictures.ts), written where they're linked.
 * `render`: in `--assets-dir` (default `<out>/assets`), to upload to `--assets-url`; `preview`: in `assets/` beside the
 * previews, which link them there.
 */
import { join, resolve } from "node:path";
import { canonicalPath, foldPath, writeAtomically } from "./destinations";
import { errorLine } from "./errors";
import { displayPath } from "./inputs";
import type { Outcome } from "./output";
import type { PictureFile } from "./protocol";

/** A picture's file name, as Elements names it (`<hash>-2x.png`): nothing else is written, and nowhere else. */
export const PICTURE_NAME = /^[0-9a-f]{32}-[a-z0-9]+\.png$/i;

/** Where `render` writes an Email's pictures. */
export function assetsFolder(args: { out: string; assetsDir?: string }, cwd: string): string {
  return args.assetsDir === undefined ? join(resolve(cwd, args.out), "assets") : resolve(cwd, args.assetsDir);
}

/**
 * Where one of a design's pictures would go over an output this run writes (`writes`: each output's path, folded, and
 * the input that writes it), why it can't be written.
 */
export function pictureClash(pictures: PictureFile[], folder: string, writes: ReadonlyMap<string, string>, cwd: string): string | undefined {
  for (const picture of pictures) {
    const path = join(folder, picture.name);
    const other = writes.get(foldPath(canonicalPath(path)));
    if (other) return `its picture ${displayPath(cwd, path)} is where ${other}'s output goes: give --assets-dir another folder, or render them in separate runs. Nothing of it was written`;
  }
  return undefined;
}

/** Writes one design's pictures in `folder`: each is one of its `outputs`; one that can't be written fails it. */
export function writePictures(outcome: Outcome, pictures: PictureFile[], folder: string, cwd: string): void {
  for (const picture of pictures) {
    if (!PICTURE_NAME.test(picture.name)) {
      outcome.status = "error";
      outcome.error = `a picture's file name isn't one Elements gives (<hash>-2x.png): ${JSON.stringify(picture.name)}`;
      return;
    }
    const path = join(folder, picture.name);
    try {
      writeAtomically(path, new Uint8Array(Buffer.from(picture.data, "base64")));
    } catch (error) {
      outcome.status = "error";
      outcome.error = `couldn't write ${displayPath(cwd, path)}: ${errorLine(error)}`;
      return;
    }
    outcome.outputs.push(displayPath(cwd, path));
  }
}

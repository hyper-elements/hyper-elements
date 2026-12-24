/**
 * Satori for a browser: Satori itself, given HarfBuzz's file first (harfbuzz.ts). The browser build of the image entry
 * takes this module for the core's import of satori (tsup.config.ts), so the code that draws is the same.
 */
import { harfBuzzLoaded, ofHarfBuzz } from "./harfbuzz";
import satori from "satori";

const draw = async (...args: Parameters<typeof satori>): Promise<string> => {
  await harfBuzzLoaded();
  try {
    return await satori(...args);
  } catch (error) {
    throw ofHarfBuzz(error);
  }
};

export default draw;

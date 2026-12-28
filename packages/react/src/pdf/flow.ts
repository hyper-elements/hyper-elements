/**
 * Whether a Document's pages are flowed: any page's content that's seen past its room (what's past it empty, a line's
 * space below its letters or a Section's padding, is no reason for another page).
 */
import { ROUNDING, visibleEnd, type Page, type PlacedPage } from "@hyper-elements/core/pdf";

/** Whether any page's content (not its header or footer) is seen past its room. */
export const overflows = (pages: Page[], placed: PlacedPage[]): boolean => placed.some((page, i) => pages[i] !== undefined && visibleEnd(pages[i], page) > page.room.bottom + ROUNDING);

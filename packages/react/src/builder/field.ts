/**
 * What a tool's fields keep, in a builder (registerTools()): only a value its prop takes. One it doesn't (what its
 * user is still typing, a price below its minimum) stays in the field with why, under it, and the block keeps the value
 * it had, so the canvas draws what the design holds. Its user corrects it, and that's kept and drawn. Each field is
 * checked with its prop's own check (checkValue()), as any editing app checks one.
 *
 * The text field here is registerTools()'s own, for a text and for a number or a length the builder keeps as text: it
 * gives a tool the text as it's typed. The builder's own gives it as HTML where its safeHtml is on ("A&lt;B" for
 * "A<B"), which a tool can't tell from text typed so.
 */
import type { Json, PropSpec } from "@hyper-elements/core";
import { checkValue, type CheckedValue } from "../primitives/properties";

/** A field as the builder's `createWidget()` takes one. `node` is its markup's, once it's in the page. */
export interface Widget {
  render(value: unknown, update: (value: unknown) => void, data?: unknown): string;
  mount(node: HTMLElement | null, value: unknown, update: (value: unknown) => void, data?: unknown): void;
  schema?: unknown;
}

/** Text as HTML's: no markup. */
export const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Where a field's text is typed: a line, or a box of lines for a text that has more than one. */
export type Typable = HTMLInputElement | HTMLTextAreaElement;

/**
 * Whether a text has more than one line. An input of one line drops its line breaks (the browser takes them out of
 * its value), so such a text is typed in a box of lines, which keeps them.
 */
export const lines = (text: string): boolean => /[\r\n]/.test(text);

/** Whether an element is one a field's text is typed in. */
export const typable = (element: EventTarget | Element | null): element is Typable => (element instanceof HTMLInputElement && element.type === "text") || element instanceof HTMLTextAreaElement;

/**
 * A box of lines for a text (`text`, written in as its content), as tall as its lines (ten at most; it can be drawn
 * taller), styled as `style` styles a line. Its first line break is written twice: HTML drops one right after the tag.
 */
export const linesBox = (attributes: string, style: string, text = ""): string =>
  `<textarea${attributes} rows="${Math.min(10, Math.max(2, text.split(/\r\n|\r|\n/).length))}" style="${style};height:auto;padding-top:6px;padding-bottom:6px;line-height:20px;resize:vertical">\n${escape(text)}</textarea>`;

/**
 * A link its user emptied, as its prop (`spec`) has one: a link to nothing, opened where it was (`target`). It isn't the
 * prop left out, for which its element has a link of its own (the prop's default, or what its `render` falls back to).
 * None for one its element needs that has no default, which is still to be given, as a text it needs is. The one rule
 * for a link that's a prop of its own (custom.ts) and one in an object, a list's item or a block (list.ts).
 */
export function emptiedLink(spec: PropSpec, target: unknown): Json | undefined {
  if (spec.required && spec.default === undefined) return undefined;
  return target === "_blank" ? { href: "", target } : { href: "" };
}

const ERROR = "data-elements-field-error";
const RED = "#c5221f";

/** Where a field says why its value isn't kept: under it, hidden while there's nothing to say. */
export const errorLine = `<div ${ERROR} role="alert" style="display:none;margin-top:6px;color:${RED};font-size:12px;line-height:16px"></div>`;

/** Says at a field why what it holds isn't kept (`message`), or that it is (none). */
export function say(node: HTMLElement | null, label: string, message: string | undefined): void {
  const line = node?.querySelector<HTMLElement>(`[${ERROR}]`);
  if (line) {
    line.textContent = message === undefined ? "" : `${label}: ${message}`;
    line.style.display = message === undefined ? "none" : "block";
  }
  const input = node?.querySelector<Typable>("input, textarea");
  if (input) {
    input.style.borderColor = message === undefined ? "" : RED;
    if (message === undefined) input.removeAttribute("aria-invalid");
    else input.setAttribute("aria-invalid", "true");
  }
}

/** A value a field holds that isn't kept: whose field it is, what it holds, why, and the field's markup. */
export interface Unkept {
  where: string;
  held: unknown;
  message: string;
  node: Node | null;
  /** Given to the block in a moment (its user has left the field): held even once the field's out of the page. */
  pending?: boolean;
  /**
   * Whether a block's values (its tool's, by name) are those of the block the field is open for: its prop's value is
   * the one the field was given. The builder tells a field nothing else of its block, so two blocks of a tool with the
   * same value there are both.
   */
  of?: (tool: string, values: Record<string, unknown>) => boolean;
}

/** A field's block, as its tool's validator knows one: the tool's name and the prop the field is for. */
export interface FieldOf {
  tool: string;
  key: string;
}

/** Whether a block (`tool`, `values`) is the one a field (`at`) is open for, given what its prop has there (`same`). */
export const blockOf = (at: FieldOf | undefined, same: (value: unknown) => boolean): Unkept["of"] => (at ? (tool, values) => tool === at.tool && same(values[at.key]) : undefined);

/** A value given to a field, as it's compared with a block's: the same JSON. */
export const sameValue = (value: unknown): string => JSON.stringify(value ?? null) ?? "null";

/**
 * What the fields in the page hold that isn't kept. The block keeps the value it had, so an export now would be of
 * that value, not of what its user sees in the field: registerTools()'s exports fail while there's one. A field that
 * isn't in the page any more (its block's fields closed, another block's open) holds nothing.
 */
const held = new Map<object, Unkept>();

/**
 * Who's told when what the fields hold that isn't kept changes (registerTools(): the builder, whose audit lists it).
 * The builder keeps its audit till the design changes, which a value that isn't kept doesn't do.
 */
let told: (() => void) | undefined;
/** What the fields held, as last told. */
let last = "";
/** Watches the page while there's someone to tell and a field holds something, for that field leaving it. */
let watcher: MutationObserver | undefined;

/** Tells `listener` (none: no one) each time what the fields in the page hold that isn't kept changes. */
export function onUnkept(listener?: () => void): void {
  told = listener;
  last = unkeptValues().join("\n");
  watch();
}

/**
 * The builder tells a field nothing as it closes, and draws no field of registerTools()'s where the next block has only
 * its own. So the page is watched for it, only while a field holds something that's to be told of.
 */
function watch(): void {
  const page = told && [...held.values()].find((one) => one.node)?.node?.ownerDocument;
  if (!page) {
    watcher?.disconnect();
    watcher = undefined;
  } else if (!watcher) {
    watcher = new MutationObserver(unkeptChanged);
    watcher.observe(page, { childList: true, subtree: true });
  }
}

/** Tells who's listening (onUnkept()) where what the fields in the page hold that isn't kept has changed. */
export function unkeptChanged(): void {
  const now = unkeptValues().join("\n");
  watch();
  if (now === last) return;
  last = now;
  told?.();
}

const unkept = {
  set(field: object, one: Unkept) {
    held.set(field, one);
    unkeptChanged();
  },
  delete(field: object) {
    if (held.delete(field)) unkeptChanged();
  },
};

/** A field (`field`, any object it's known by) as holding a value that isn't kept (`one`), or (none) as holding none. */
export function holdUnkept(field: object, one?: Unkept): void {
  if (one) unkept.set(field, one);
  else unkept.delete(field);
}

const sayHeld = (one: Unkept) => `${one.where} holds ${typeof one.held === "number" ? String(one.held) : JSON.stringify(one.held)}, which isn't kept (${one.message})`;

/**
 * Each value a field in the page holds that isn't kept, said ("Product's Price holds -5, which isn't kept (…)"); or,
 * given a block (its tool's name, its values), each a field open for that block holds, as its audit says them.
 */
export function unkeptValues(block?: { tool: string; values: Record<string, unknown> }): string[] {
  const said: string[] = [];
  for (const [field, one] of held) {
    if (!one.node?.isConnected && !one.pending) held.delete(field);
    else if (!block || one.of?.(block.tool, block.values)) said.push(sayHeld(one));
  }
  return said;
}

/**
 * What a text field shows for the value a block has: its text, a number's digits, or (one saved with another shape,
 * which it says isn't one its prop takes) its JSON.
 */
const textOf = (value: unknown): string => (value === undefined || value === null ? "" : typeof value === "object" ? sameValue(value) : String(value));

/** A line (`input`) put in the page as a box of lines (`markup`), which is returned. */
function asLines(input: HTMLInputElement, markup: string): HTMLTextAreaElement {
  input.insertAdjacentHTML("afterend", markup);
  const box = input.nextElementSibling as HTMLTextAreaElement;
  input.remove();
  return box;
}

/** How a text field's line, or box of lines, looks. */
const BOX_STYLE = "width:100%;box-sizing:border-box;padding:0 12px;border:1px solid #d6d9de;border-radius:4px;font:inherit;font-size:14px;color:inherit;background:#fff";

/** How long a field waits, once its user stops typing, to keep a value its prop takes, and to say why it isn't one. */
const KEEP_AFTER = 250;
const SAY_AFTER = 700;
/** How soon after a value is kept from what its user typed the builder draws its field again, at most. */
const RESTORE_WITHIN = 1000;

/** What a text field knows of the input it's mounted on: the builder's latest `update`, and what's waiting to happen. */
interface Typing {
  update: (value: unknown) => void;
  /** The value the block has, as the field shows it. */
  kept: string;
  /** Why that value isn't one its prop takes (a number saved for a text, a price below its min): none where it is. */
  problem?: string;
  timer?: ReturnType<typeof setTimeout>;
  /** Whether its user is composing (an input method's text, not yet chosen): nothing's kept till they're done. */
  composing?: boolean;
}

/** Where its user was in a field as what they typed was kept: the text, and the caret (or what's selected), and when. */
interface Typed {
  at: number;
  kept: string;
  text: string;
  start: number | null;
  end: number | null;
}

/**
 * registerTools()'s text field for a prop (`spec`) of a tool (`owner`, its label), labelled `label`: what's typed is
 * kept as `store` gives it, once it checks, and the value is set where it's mounted, unless its user is at it. The builder draws a field again once
 * its value changes, in a new input, so the one its user was typing in is gone: what they had there (the text, the
 * caret) is put back in the new one, focused, and they type on.
 */
export function textField(spec: PropSpec, label: string, owner: string, store: (value: Json) => string = String, at?: FieldOf): Widget {
  const boxAttributes = ` aria-label="${escape(label)}" spellcheck="false"`;
  const typing = new WeakMap<Typable, Typing>();
  const check = (held: string): CheckedValue => checkValue(spec, held);
  const where = `${owner}'s ${label}`;
  // What the block has for a text the prop takes, and whether the block has it: a value its prop doesn't take isn't the
  // text that looks like it (the number 123, of "123"), so that text typed over it is kept.
  const textFor = (checked: { value: Json | undefined }) => (checked.value === undefined ? "" : store(checked.value));
  const has = (state: Typing, text: string) => text === state.kept && state.problem === undefined;
  // What the field holds, checked, and so whether it holds a value that isn't kept (unkeptValues()): one its prop
  // doesn't take, or one it does that's waiting to be kept, as its user may still be typing. Known as its block's by
  // the value the block has (`state.kept`, which it shows as text). One its prop doesn't take put back as the block has
  // it is the block's own, with why it isn't taken.
  const holding = (input: Typable, state: Typing): CheckedValue => {
    const checked = check(input.value);
    const of = blockOf(at, (value) => textOf(value) === state.kept);
    const back = !checked.ok && input.value === state.kept;
    if (back || (checked.ok && has(state, textFor(checked)))) unkept.delete(input);
    else unkept.set(input, { where, held: input.value, message: checked.ok ? "it's being typed" : checked.message, node: input, of });
    return back && state.problem !== undefined ? { ok: false, message: state.problem } : checked;
  };
  // One block's fields are open at a time: what its user had where a value was last kept from what they typed.
  let typed: Typed | undefined;
  const keep = (input: Typable, state: Typing) => {
    const checked = check(input.value);
    if (!checked.ok) return;
    const kept = textFor(checked);
    unkept.delete(input);
    if (has(state, kept)) return;
    state.kept = kept;
    state.problem = undefined;
    typed = input.ownerDocument.activeElement === input ? { at: Date.now(), kept, text: input.value, start: input.selectionStart, end: input.selectionEnd } : undefined;
    state.update(kept);
  };
  return {
    schema: spec.kind.editor === "text" ? spec.kind.jsonSchema() : { type: "string" },
    // A text of more than one line is typed in a box of lines, which keeps its line breaks (an input drops them).
    render: (value) =>
      `<div class="blockbuilder-widget blockbuilder-text-widget row"><div class="col-12">` +
      `<div class="blockbuilder-widget-label"><label class="blockbuilder-label-primary">${escape(label)}</label></div>` +
      (lines(textOf(value)) ? linesBox(boxAttributes, BOX_STYLE) : `<input type="text"${boxAttributes} style="${BOX_STYLE};height:36px" />`) +
      errorLine +
      `</div></div>`,
    mount(node, value, update) {
      // Drawn as another block's fields are, or anew: one that left the page holds nothing now.
      unkeptChanged();
      const shown = textOf(value);
      const saved = checkValue(spec, value);
      const problem = saved.ok ? undefined : saved.message;
      const found = node?.querySelector<Typable>("input, textarea");
      if (!node || !found) return;
      // Drawn as a line for a text that has more than one (the builder drew it before it had them): a box of lines.
      const input = lines(shown) && found instanceof HTMLInputElement ? asLines(found, linesBox(boxAttributes, BOX_STYLE)) : found;
      let state = typing.get(input);
      if (!state) {
        const fresh: Typing = { update, kept: shown, problem };
        state = fresh;
        typing.set(input, fresh);
        const heard = () => {
          clearTimeout(fresh.timer);
          const checked = holding(input, fresh);
          // Said only once its user pauses: on the way to "12px", "12p" isn't wrong yet.
          if (checked.ok) {
            say(node, label, undefined);
            fresh.timer = setTimeout(() => keep(input, fresh), KEEP_AFTER);
          } else fresh.timer = setTimeout(() => say(node, label, checked.message), SAY_AFTER);
        };
        // What an input method is composing isn't typed yet: kept, the builder would draw the field again in a new
        // input, and the composition would go on in that one, after the text it has ("a", then "ab": "aab"). It's
        // held (an export fails) and waits till its user is done.
        input.addEventListener("compositionstart", () => {
          fresh.composing = true;
          clearTimeout(fresh.timer);
          holding(input, fresh);
        });
        input.addEventListener("compositionend", () => {
          fresh.composing = false;
          heard();
        });
        input.addEventListener("input", (event) => {
          if (fresh.composing || (event as InputEvent).isComposing) {
            clearTimeout(fresh.timer);
            holding(input, fresh);
          } else heard();
        });
        // Left, or Enter: kept now, or said now.
        input.addEventListener("change", () => {
          if (fresh.composing) return;
          clearTimeout(fresh.timer);
          const checked = holding(input, fresh);
          say(node, label, checked.ok ? undefined : checked.message);
          keep(input, fresh);
        });
      }
      state.update = update;
      // The value the block has now came from what its user is typing: the field stays as they have it.
      if (input.ownerDocument.activeElement === input) {
        typed = undefined;
        return;
      }
      clearTimeout(state.timer);
      state.kept = shown;
      state.problem = problem;
      unkept.delete(input);
      // Drawn again in a new input with the value just kept from what its user typed: back where they were.
      const back = typed;
      typed = undefined;
      // As the builder draws it again right after the value is kept: a field mounted later, for another block with the
      // same value maybe, isn't where they were.
      if (back && back.kept === shown && Date.now() - back.at < RESTORE_WITHIN && input.isConnected) {
        input.value = back.text;
        input.focus();
        input.setSelectionRange(back.start ?? back.text.length, back.end ?? back.text.length);
        const checked = check(back.text);
        say(node, label, checked.ok ? undefined : checked.message);
        return;
      }
      input.value = shown;
      // A value a design was saved with that its prop doesn't take is shown with why, to be corrected.
      say(node, label, problem);
    },
  };
}

/** What a team's control says with a value it gives back: `typing`, its user is still at it (not done yet). */
export interface Giving {
  typing?: boolean;
}

/**
 * A team's own control (`render`, `mount`), checked: given its prop's value only where the prop takes it (none
 * otherwise), and what it gives back kept only where the prop takes it. One it doesn't is said under the control, and
 * the block keeps the value it had. What it gives back as its user types (`{ typing: true }`) is held, not kept or
 * said yet: an export fails meanwhile, and the value is kept, or said, once it's given back without (they're done).
 * `read` is the value the builder keeps as the prop has it, `store` the other way. `owner` is its tool's label.
 * `schema` is what the builder keeps, for its AI to fill the control by. `at`: its tool and prop, for the audit.
 */
export function checkedControl(
  spec: PropSpec,
  label: string,
  owner: string,
  control: { render(value: any, update: (value: any, giving?: Giving) => void, options: any): string; mount?(node: HTMLElement, value: any, update: (value: any, giving?: Giving) => void, options: any): void },
  options: unknown,
  read: (kept: unknown) => unknown,
  store: (value: Json) => unknown,
  schema?: unknown,
  at?: FieldOf
): Widget {
  // The control's markup in the page, where it says why: one at a time is open in the builder's panel.
  let shown: HTMLElement | null = null;
  // The value the block has, as the builder keeps it: what's typed back to it is that value, and the audit knows the
  // block by it.
  let current: unknown;
  const checked = (kept: unknown) => (kept === undefined || kept === null ? ({ ok: true, value: undefined } as const) : checkValue(spec, read(kept)));
  const given = (kept: unknown) => {
    const one = checked(kept);
    return one.ok ? one.value : undefined;
  };
  // Whether the control shows a value as blank: none, or a link to nothing.
  const shownBlank = (value: unknown) => value === undefined || (spec.kind.editor === "link" && (value as { href?: unknown }).href === "");
  // This control, as a field holding a value that isn't kept (unkeptValues()).
  const field = {};
  const where = `${owner}'s ${label}`;
  const of = blockOf(at, (value) => sameValue(value) === sameValue(current));
  const updating = (keep: (value: unknown) => void) => (next: unknown, giving?: Giving) => {
    const one = checkValue(spec, next);
    if (giving?.typing) {
      // Not done yet: what isn't a value so far ("1e" on the way to "1e3") isn't said, and what is isn't kept, so the
      // block isn't drawn again under its user's hands. Typed back to the value the block has, it holds none: the
      // value as the prop has it, so a price saved as "96.00" is typed back to as 96 (its input then gives no change,
      // its text being as it was, so nothing else would let it go). So does one left blank again where the control was
      // given none, or a link to nothing: the block has that, or one its prop doesn't take, which is said again.
      const has = checked(current);
      const blank = one.ok ? shownBlank(one.value) : next === undefined || next === null || next === "";
      if (blank ? shownBlank(given(current)) : one.ok && has.ok && sameValue(one.value) === sameValue(has.value)) {
        unkept.delete(field);
        return say(shown, label, has.ok ? undefined : has.message);
      }
      unkept.set(field, { where, held: next, message: one.ok ? "it's being typed" : one.message, node: shown, of });
      if (one.ok) say(shown, label, undefined);
      return;
    }
    if (!one.ok) {
      unkept.set(field, { where, held: next, message: one.message, node: shown, of });
      return say(shown, label, one.message);
    }
    unkept.delete(field);
    say(shown, label, undefined);
    keep(one.value === undefined ? one.value : store(one.value));
  };
  return {
    ...(schema === undefined ? {} : { schema }),
    render: (kept, keep) => control.render(given(kept), updating(keep), options) + errorLine,
    mount(node, kept, keep) {
      unkeptChanged();
      shown = node;
      current = kept;
      unkept.delete(field);
      control.mount?.(node as HTMLElement, given(kept), updating(keep), options);
      const one = checked(kept);
      say(node, label, one.ok ? undefined : one.message);
    },
  };
}

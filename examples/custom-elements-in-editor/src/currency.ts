/**
 * The control of the example's currency property, for the Unlayer editor. `properties.ts` defines the property (its
 * name, the helper it's made on, its options); this is what the Unlayer editor shows for it, typed from that
 * definition: the value is a number, and `options` has the property's `symbol`. `registerTools()` registers it, given
 * in its `editors`.
 */
import type { EditorWidget } from "@hyper-elements/react/builder";
import type { currency } from "./properties";

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** Each field's own id, which its label names, so the input is named by it (a screen reader says "Price"). */
let fields = 0;
/** A number as it's written in decimal, with an exponent maybe ("12.50", "-3", "1e3"). */
const DECIMAL = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;

export const currencyField: EditorWidget<typeof currency> = {
  // A property editor of a team's own draws all of its field: its label too, which is its prop's. It's given the
  // price as the number it is (none where the block has one its prop doesn't take), and the property's options as
  // the prop has them.
  render: (value, _update, options) => {
    const id = `example-currency-${++fields}`;
    return (
      `<label for="${id}" style="display:block;margin:0 0 8px;font:600 13px/1.4 sans-serif;color:#1a1917">${escape(options.label)}</label>` +
      `<div style="display:flex;align-items:center;border:1px solid #d3cec4;border-radius:4px;overflow:hidden;background:#fff">` +
      `<span style="padding:8px 12px;background:#f3f1ec;font:600 13px/1 sans-serif;color:#1a1917">${escape(options.symbol)}</span>` +
      `<input id="${id}" class="example-currency" type="text" inputmode="decimal" value="${value ?? ""}" style="flex:1;min-width:0;border:0;padding:8px 10px;font:14px/1.2 sans-serif" />` +
      `</div>`
    );
  },
  // What it gives back is kept only where the prop takes it: a price below its minimum, or what isn't a number
  // ("1e"), stays in the field, and registerTools() says why under it, while the block keeps the price it had. A text
  // input, so what's typed reaches that check as it is. An empty field is no price, and what isn't a number as it's
  // written in decimal ("0x10", which Number() reads as 16) isn't one. As its user types, each change is given with
  // `{ typing: true }`: held, not kept, so the card keeps its price and an export fails rather than go out with it, and
  // nothing's said yet ("1e" on the way to "1e3"). Once they're done (the input's change), it's kept or said.
  mount(node, _value, update) {
    const input = node.querySelector<HTMLInputElement>(".example-currency");
    if (!input) return;
    const price = () => {
      const text = input.value.trim();
      return text === "" ? undefined : DECIMAL.test(text) ? Number(text) : Number.NaN;
    };
    input.oninput = () => update(price(), { typing: true });
    input.onchange = () => update(price());
  },
};

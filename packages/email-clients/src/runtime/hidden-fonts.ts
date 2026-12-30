/**
 * `of`'s own property, read from its prototype: in an email, a form's field named `childNodes` hides the form's, and a
 * form or image named `body` the document's.
 */
const own = <T extends object, K extends keyof T>(type: { prototype: T }, of: T, key: K): T[K] => Reflect.get(type.prototype, key, of) as T[K];

/** A pseudo-element can draw text or style part of a word without a text node of its own. */
function hasPseudoStyles(doc: Document): boolean {
  for (const sheet of own(Document, doc, "styleSheets")) {
    try {
      for (const rule of sheet.cssRules) {
        if (rule.type === CSSRule.FONT_FACE_RULE) continue;
        if (rule.type === CSSRule.IMPORT_RULE || /::|:(?:before|after|first-letter|first-line)\b/i.test(rule.cssText)) return true;
      }
    } catch {
      return true; // An unreadable stylesheet could have these rules too.
    }
  }
  return false;
}

/** Families that can be attributed exclusively to display:none text. Leave ambiguous findings to the models. */
export function hiddenOnlyFonts(doc: Document): Set<string> {
  const hidden = new Set<string>();
  const shown = new Set<string>();
  const displayNone = new WeakSet<Element>();
  const view = own(Document, doc, "defaultView");
  const body = own(Document, doc, "body");
  if (!view || !body) return hidden;
  const range = Document.prototype.createRange.call(doc);
  const root = own(Document, doc, "documentElement");
  if (view.getComputedStyle(root).display === "none") displayNone.add(root);

  const elements = Document.prototype.createTreeWalker.call(doc, body, NodeFilter.SHOW_ELEMENT);
  for (let el: Element | null = body; el; el = elements.nextNode() as Element | null) {
    const style = view.getComputedStyle(el);
    const isHidden = displayNone.has(own(Node, el, "parentElement")!) || style.display === "none";
    if (isHidden) displayNone.add(el);
    // Native controls, alternative text, quotes and list markers can draw glyphs without a child text node.
    const drawsOwnText = !isHidden && (
      Element.prototype.matches.call(el, "input,textarea,select,option,optgroup,button,img[alt],meter,progress,q,details") ||
      // An empty line is as tall as its font where no line height is set.
      (style.lineHeight === "normal" && Element.prototype.matches.call(el, "br")) ||
      style.display.includes("list-item") || (style.content !== "none" && style.content !== "normal")
    );
    if (drawsOwnText || [...own(Node, el, "childNodes")].some((node) => {
      if (node.nodeType !== Node.TEXT_NODE) return false;
      if (node.nodeValue?.trim()) return true;
      if (isHidden) return false;
      // Only count whitespace if the browser laid it out, including nonbreaking and preformatted spaces.
      range.selectNodeContents(node);
      return range.getClientRects().length > 0;
    })) {
      (isHidden ? hidden : shown).add(style.fontFamily);
    }
  }

  if (!hidden.size || Document.prototype.querySelector.call(doc, "use,math") || hasPseudoStyles(doc)) return new Set();
  const families = fontFamilies(hidden);
  const possible = fontFamilies(shown);
  if (!families || !possible) return new Set();
  for (const family of possible) families.delete(family);
  return families;
}

/** CSSOM quotes names containing spaces or commas. Defer to the model if a CSS escape needs decoding. */
export function fontFamilies(stacks: Set<string>): Set<string> | undefined {
  const families = new Set<string>();
  for (const stack of stacks) {
    if (stack.includes("\\")) return undefined;
    for (const token of stack.match(/"[^"]*"|[^",]+/g) ?? []) {
      const family = token.trim().replace(/^"(.*)"$/, "$1");
      if (family) families.add(family.toLowerCase());
    }
  }
  return families;
}

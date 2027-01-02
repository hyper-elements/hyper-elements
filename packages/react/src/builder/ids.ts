/** Ids a template can hold: a block duplicated in the builder keeps its id once, the others get the first free number after it. */
import type { Json, Node } from "@hyper-elements/core";
import type { Values } from "./read-values";
import { linkedText } from "./plain-text";
import { obj } from "./reading";
import { note } from "./report";
import { writtenId } from "./table";
import { richText, type TextToolName } from "./text";

/** Where an item's id and its anchor are in its values: what a line about one says is its field. */
const FIELD = { id: "_meta.htmlID", anchor: "anchor" } as const;

export function uniqueIds(root: Node): Node {
  const taken = new Set<string>();
  const collect = (node: Node) => {
    if (node.id !== undefined) taken.add(node.id);
    for (const child of node.children ?? []) if (typeof child !== "string") collect(child);
  };
  collect(root);
  const seen = new Set<string>();
  const visit = (node: Node): Node => {
    let id = node.id;
    if (id !== undefined) {
      if (seen.has(id)) {
        let n = 2;
        while (taken.has(`${id}-${n}`)) n++;
        id = `${id}-${n}`;
        taken.add(id);
      }
      seen.add(id);
    }
    return { ...node, ...(id !== undefined ? { id } : {}), ...(node.children ? { children: node.children.map((child) => (typeof child === "string" ? child : visit(child))) } : {}) };
  };
  return visit(root);
}

/**
 * An id the builder numbers itself (its rows', a Document's header and footer rows', columns' and blocks', each ending
 * in its number, and its body's `u_body`): a template has no use for one nothing refers to.
 */
const NUMBERED = /^u_(?:body|(?:row|header|footer|column|content_[a-z0-9_]+)_\d+)$/;
/** The id the builder gives every body. */
const BODY = "u_body";

/** The id of the body of a template whose root has none: the builder's own, or the first after it (`u_body_2`) nothing in the body has. */
export function defaultBodyId(used: ReadonlySet<string>): string {
  let id = BODY;
  for (let n = 2; used.has(id); n++) id = `${BODY}_${n}`;
  return id;
}

/** An id a template takes: a letter, then letters, digits, `-` and `_`. */
const VALID = /^[A-Za-z][\w-]*$/;

/**
 * A start tag in markup: its name, then its attributes after a space or `/` (a quoted value may hold `>`). The two
 * share no character, so a tag left unfinished is given up in one pass, not tried at every split of the two.
 */
const TAG = /(<[A-Za-z][^\s/<>]*)((?:[\s/](?:[^<>"']|"[^"]*"|'[^']*')*)?)>/g;
/** An attribute in a tag: its name, and its value, quoted or not. */
const ATTRIBUTE = /([^\s"'<>/=]+)(?:(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
/**
 * The named references a browser reads (its names' case its own) that give markup's own characters, `#` or `_`: no
 * other gives a character a template's id or a link's `#` holds.
 */
const NAMED = new Map(Object.entries({ amp: "&", AMP: "&", quot: '"', QUOT: '"', apos: "'", lt: "<", LT: "<", gt: ">", GT: ">", num: "#", nbsp: "\u00a0", lowbar: "_", UnderBar: "_" }));
/** An attribute's value as a browser reads it: its character references (`&#35;`, `&num;`) as the characters. */
const decoded = (value: string) =>
  value.replace(/&(?:#(\d+);?|#x([\da-f]+);?|([A-Za-z]+);)/gi, (all, decimal?: string, hex?: string, name?: string) => {
    if (name) return NAMED.get(name) ?? all;
    const code = decimal !== undefined ? Number(decimal) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "\ufffd";
  });
/** Text as a link to an id is read: its character references, and its `%`-encoded characters (`%5F`), as the characters. */
const unescaped = (text: string) => decoded(text).replace(/%([0-7][\da-f])/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

/**
 * Markup with the value of each attribute in its tags (not in its text) as `change` gives it: it's given the
 * attribute's name in lower case and its value as a browser reads it, and gives back a new value, or none to keep it.
 */
export function withAttributes(html: string, change: (name: string, value: string) => string | undefined): string {
  if (!html.includes("<")) return html;
  return html.replace(TAG, (tag, open: string, attributes: string) => {
    const changed = attributes.replace(ATTRIBUTE, (all, name: string, equals?: string, double?: string, single?: string, bare?: string) => {
      if (equals === undefined) return all;
      const made = change(name.toLowerCase(), decoded(double ?? single ?? bare ?? ""));
      if (made === undefined) return all;
      const quote = double !== undefined ? '"' : single !== undefined ? "'" : "";
      return `${name}${equals}${quote}${made}${quote}`;
    });
    return changed === attributes ? tag : `${open}${changed}>`;
  });
}

/** The ids markup's tags give, as a browser reads them (the spaces in one are its own). */
export function markupIds(html: string): string[] {
  const ids: string[] = [];
  withAttributes(html, (name, value) => {
    if (name === "id" && value.trim()) ids.push(value);
    return undefined;
  });
  return ids;
}

/** What a browser makes no elements of: a comment, and what's in a script, a style and the like (their own tags aside). */
const NO_ELEMENTS = /<!--(?:-?>|[\s\S]*?(?:--!?>|$))|(<(script|style|textarea|title|template|iframe|xmp|noembed)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>)[\s\S]*?(?:<\/\2\s*>|$)/gi;
/** The ids of the elements a browser makes of markup, which a link can go to. */
const elementIds = (html: string): string[] => markupIds(html.replace(NO_ELEMENTS, (_, open?: string) => open ?? ""));

/** The ids a rich text gives its elements (`textJson`: a `custom_node`'s attributes, a link's own), which are in no markup until it's written. */
export function richTextIds(textJson: string): string[] {
  if (!/"(?:attributes|customAttrs)"/.test(textJson)) return [];
  const ids: string[] = [];
  try {
    JSON.parse(textJson, (key, held) => {
      if (key === "attributes" || key === "customAttrs") for (const [name, id] of Object.entries(obj(held))) if (name.toLowerCase() === "id" && typeof id === "string" && id.trim()) ids.push(id);
      return held;
    });
  } catch {
    // Not JSON: it's read as no rich text.
  }
  return ids;
}

/** The tools whose text is an Html block where it has an element with an id: a button's label and a table's cells drop it. */
const KEEP_IDS: ReadonlySet<unknown> = new Set<TextToolName>(["text", "paragraph", "heading"]);

/** The ids a text's rich text draws, where that's the text read: not one its `text` is read in place of. */
const richIdsIn = (values: Values, tool: unknown): string[] =>
  KEEP_IDS.has(tool) && typeof values.textJson === "string" && richTextIds(values.textJson).length ? elementIds(richText(values, tool as TextToolName, "ltr").html) : [];

/** The ids in the markup of an item's own values. */
function idsIn(values: Values): string[] {
  const ids: string[] = [];
  const stack: unknown[] = Object.entries(values).flatMap(([key, held]) => (key === "_meta" ? [] : [held])).reverse();
  while (stack.length) {
    const held = stack.pop();
    if (typeof held === "string") ids.push(...elementIds(held));
    else if (held && typeof held === "object") stack.push(...Object.values(held).reverse());
  }
  return ids;
}

/** The ids of the elements in the Html blocks of a template. */
function inHtmlOf(node: Node, ids = new Set<string>()): Set<string> {
  if (node.type === "Html" && typeof node.props?.html === "string") for (const id of elementIds(node.props.html)) ids.add(id);
  for (const child of node.children ?? []) if (typeof child !== "string") inHtmlOf(child, ids);
  return ids;
}

/** A table's row or cell as an item: its id its own, none that starts with `u_`, which the builder doesn't write there. */
export const tableItem = (part: Values): Values => (typeof part.id === "string" && writtenId(part.id.trim()) ? { _meta: { htmlID: part.id } } : {});

/** The ids of a design's rows, columns and blocks in the template, and the links to change with them. */
export interface DesignIds {
  /** An item's id in the template, from its values: its own, else its anchor. */
  of(values: Values): string | undefined;
  /** The template read, each id on the first thing that has it in the design, of those that are written. Before the others. */
  settled(root: Node): Node;
  /** Where the design's links go in the template read, by the name they have: none where each goes where it did. */
  links(root: Node): Map<string, string>;
  /** Says each item's id that nothing in the template read holds (an empty paragraph's anchor): links to it go nowhere. */
  unheld(root: Node): void;
}

/**
 * Each item's id as a template holds it (a table's rows' and cells' too). One the builder numbered (`u_content_text_1`)
 * is kept only where something in the design refers to it (a link, a selector, a script), as it writes none in an email;
 * any other is kept. An item's anchor, which the builder writes as a link target before it, is its id where it has none of its own. An id a template
 * doesn't take is changed into one it does, and links to it with it: said.
 */
export function designIds(design: Values, report: string[]): DesignIds {
  const body = obj(design.body);
  const arr = (value: unknown): unknown[] => (Array.isArray(value) ? Array.from(value) : []);
  // The body's id is the root's.
  const bodyValues = obj(body.values);
  const bodyMeta = obj(bodyValues._meta);
  const items: Array<[string, Values, { whose: string; field: string }?]> = [["body", bodyValues]];
  /** The ids each item's rich text draws. */
  const rich = new Map<Values, string[]>();
  /** The ids an item's markup and its rich text draw. */
  const drawnIn = (values: Values) => [...idsIn(values), ...(rich.get(values) ?? [])];
  /** The parts of its tables a design doesn't draw: nothing in them is in the template. */
  const undrawn = new Set<unknown>();
  /** A table's rows and cells it draws (readTable() reads the same), each by the id it gives itself. */
  const inTable = (where: string, values: Values) => {
    const table = obj(values.table);
    for (const [part, kind, drawn] of [["headers", "header row", values.enableHeader !== false], ["rows", "row", true], ["footers", "footer row", values.enableFooter === true]] as const) {
      if (!drawn) {
        undrawn.add(table[part]);
        continue;
      }
      arr(table[part]).map(obj).forEach((row, r) => {
        items.push([where, tableItem(row), { whose: `its ${kind} ${r + 1}'s`, field: `table.${part}[${r}].id` }]);
        arr(row.cells).forEach((cell, c) => items.push([where, tableItem(obj(cell)), { whose: `its ${kind} ${r + 1}'s cell ${c + 1}'s`, field: `table.${part}[${r}].cells[${c}].id` }]));
      });
    }
  };
  for (const part of ["headers", "rows", "footers"]) {
    arr(body[part]).forEach((row, r) => {
      items.push([`${part}[${r}]`, obj(obj(row).values)]);
      arr(obj(row).columns).forEach((column, c) => {
        items.push([`${part}[${r}].columns[${c}]`, obj(obj(column).values)]);
        arr(obj(column).contents).forEach((content, i) => {
          const where = `${part}[${r}].columns[${c}].contents[${i}]`;
          const values = obj(obj(content).values);
          items.push([where, values]);
          const ids = richIdsIn(values, obj(content).type);
          if (ids.length) rich.set(values, ids);
          if (obj(content).type === "table") inTable(where, values);
        });
      });
    });
  }
  // What the design refers to: an id the builder numbered, anywhere but in an item's own id. And every id it has (its
  // items', its tables' rows' and cells', an anchor, one in an Html block's markup), which an id it changes is none of.
  // The body's own id is added after the others', which it may give way to.
  const referred = new Set<string>();
  const reserved = new Set<string>();
  /** The ids in the markup it draws. */
  const inMarkup = new Set<string>([...rich.values()].flat());
  const stack: Array<[unknown, string, boolean, boolean?]> = [[design, "", false]];
  while (stack.length) {
    const [value, key, meta, out] = stack.pop()!;
    if (value === bodyMeta) continue;
    if (typeof value === "string") {
      if (key === "id" || key === "htmlID" || key === "anchor") reserved.add(value.trim());
      if (meta) continue;
      for (const text of new Set([value, unescaped(value)])) for (const match of text.matchAll(/(?<![\w-])u_[\w-]+/g)) referred.add(match[0]);
      for (const id of markupIds(value)) reserved.add(id.trim());
      if (key === "textJson") for (const id of richTextIds(value)) reserved.add(id.trim());
      if (!out) for (const id of elementIds(value)) inMarkup.add(id);
    } else if (value && typeof value === "object") for (const [name, held] of Object.entries(value)) stack.push([held, name, meta || name === "_meta", out || undrawn.has(held)]);
  }
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
  /** Every id and anchor as it's written, and those with no space around them, one in markup too: it's no other's. */
  const written = items.flatMap(([, values]) => [obj(values._meta).htmlID, values.anchor]).filter((name): name is string => text(name) !== undefined);
  const exact = new Set([...written, ...inMarkup].filter((name) => name === text(name)));
  /**
   * Of those that are one another but for the spaces around them, the one that's read without: the one with none, else
   * the first. Any other is its own, as the builder has it, changed as any a template doesn't take.
   */
  const without = new Map([...written].reverse().map((name) => [name.trim(), name]));
  for (const name of exact) without.set(name, name);
  const named = (value: unknown) => {
    const name = text(value);
    return name === undefined || without.get(name) === value ? name : (value as string);
  };
  const kept = (values: Values): string | undefined => {
    const id = values === bodyValues ? ownBody : named(obj(values._meta).htmlID);
    return id && (!NUMBERED.test(id) || referred.has(id)) ? id : undefined;
  };
  /**
   * Copies of a block that kept its id and have an anchor of their own, no earlier thing's: a link to the id goes to
   * the first of them, so the anchor is how one gets here, and the block's id (but the first one's: settled()). Each is
   * read with a mark no id is, which settled() takes out.
   */
  const copies = new Map<string, { where: string; id: string; name: string; mark: string }>();
  const copy = (values: Values) => JSON.stringify([obj(values._meta).htmlID, values.anchor].map((held) => (typeof held === "string" ? held : null)));
  const before = new Set<string>();
  for (const [where, values] of items) {
    // The body's id gives way to any of theirs (below).
    if (values === bodyValues) continue;
    const [id, name] = [kept(values), named(values.anchor)];
    if (id && name && id !== name && before.has(id) && !before.has(name)) copies.set(copy(values), { where, id, name, mark: `#${copies.size}` });
    for (const held of [id, name, ...(inMarkup.size ? drawnIn(values) : [])]) if (held) before.add(held);
  }
  const own = (values: Values): string | undefined => (copies.has(copy(values)) ? undefined : kept(values));
  const anchor = (values: Values) => named(values.anchor);
  // The body's id is the root's where nothing else in the design has it: a link to it goes to what its author gave it to.
  // The one a body has by default (the builder's, or toDesign()'s in its place) is only where something refers to it too.
  const bodyId = text(bodyMeta.htmlID);
  const byDefault = bodyId === BODY || bodyId === defaultBodyId(reserved);
  const elsewhere: boolean = bodyId !== undefined && items.some(([, values]) => values !== bodyValues && (own(values) ?? anchor(values)) === bodyId);
  let ownBody: string | undefined = bodyId && (elsewhere || (byDefault && !referred.has(bodyId))) ? undefined : bodyId;
  const givesWay = () => {
    if (!byDefault) note(report, "body", `its id ${JSON.stringify(bodyId)} is also a row's, a column's or a block's: that one keeps it, and the design's links to it go there`, undefined, FIELD.id);
  };
  if (elsewhere) givesWay();
  if (ownBody) reserved.add(ownBody);
  const taken = new Set([...reserved].filter((id) => VALID.test(id)));
  /** Each id a template doesn't take, by the one it does: what it takes of it, or `id` where that's nothing (`登録`). */
  const changed = new Map<string, string>();
  const valid = (id: string) => {
    if (VALID.test(id)) return id;
    let made = changed.get(id);
    if (made === undefined) {
      const word = id.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "");
      const base = !word ? "id" : /^[A-Za-z]/.test(word) ? word : `id-${word}`;
      made = base;
      for (let n = 2; taken.has(made); n++) made = `${base}-${n}`;
      taken.add(made);
      changed.set(id, made);
    }
    return made;
  };
  const of = (values: Values) => {
    const id = own(values);
    const name = anchor(values);
    return (id === undefined ? undefined : valid(id)) ?? (name === undefined ? undefined : valid(name));
  };
  let bodyChanges: (() => void) | undefined;
  /** Each item's id in the template: where it is, whether it's its anchor, and the id. */
  const given: Array<[string, string, string, string]> = [];
  for (const [where, values, part] of items) {
    const whose = part?.whose ?? "its";
    const field = { ...FIELD, ...(part ? { id: part.field } : {}) };
    const id = own(values);
    const name = anchor(values);
    const kept = id === undefined ? undefined : valid(id);
    const held = kept ?? (name === undefined ? undefined : valid(name));
    if (held) given.push([where, `${whose} ${kept ? "id" : "anchor"}`, held, field[kept ? "id" : "anchor"]]);
    for (const [what, given] of [["id", id], ["anchor", kept ? undefined : name]] as const) {
      if (given === undefined || VALID.test(given)) continue;
      const changes = () => note(report, where, `${whose} ${what} ${JSON.stringify(given)} isn't one a template takes (a letter, then letters, digits, - and _): it's ${JSON.stringify(valid(given))}, and the design's links to it are too`, "builder/written-otherwise", field[what]);
      // The body's may give way to an element in markup, known once the design is read.
      if (values === bodyValues) bodyChanges = changes;
      else changes();
    }
    // An anchor beside an id of its own (the builder writes both): links to it go to that id.
    if (name && kept && name !== kept) {
      note(report, where, `its anchor ${JSON.stringify(name)} is its id, ${JSON.stringify(kept)}: the design's links to it go there`, "builder/written-otherwise", FIELD.anchor);
    }
  }
  /** The copies on nothing that's written, by their values. */
  const unwritten = new Set<string>();
  const settled = (read: Node) => {
    let root = read;
    const drawn = ownBody !== undefined ? inHtmlOf(read) : undefined;
    // An element in the markup that's written has the body's id, which gives way to it too: known once it's read, as
    // not every text keeps its elements (a table cell's, a button's).
    const taken = ownBody !== undefined && drawn?.has(ownBody);
    // (Or what it's renamed to, by a sanitizer: links to it go there all the same.)
    if (taken || (ownBody !== undefined && drawn?.has(valid(ownBody)))) {
      const { id: _, ...rest } = read;
      root = rest as Node;
      given.splice(0, given.length, ...given.filter(([where]) => where !== "body"));
    }
    if (taken) {
      givesWay();
      ownBody = undefined;
    } else bodyChanges?.();
    if (!copies.size) return root;
    // The first place of each id, in the order the design has them, in an Html block's markup too.
    const first = new Map<string, number>();
    let at = 0;
    const collect = (node: Node) => {
      at++;
      for (const id of [node.id, ...(node.type === "Html" && typeof node.props?.html === "string" ? elementIds(node.props.html) : [])]) if (id !== undefined && !first.has(id)) first.set(id, at);
      for (const child of node.children ?? []) if (typeof child !== "string") collect(child);
    };
    collect(root);
    const marked = new Map<string, string[]>();
    for (const [key, { where, id: from, name, mark }] of copies) {
      const [id, held] = [valid(from), valid(name)];
      const place = first.get(mark);
      marked.set(mark, [held]);
      if (place === undefined) unwritten.add(key);
      if (place === undefined) continue;
      const its = place < (first.get(id) ?? Infinity) ? id : held;
      first.set(its, Math.min(place, first.get(its) ?? Infinity));
      if (its !== id) continue;
      copies.delete(key);
      marked.set(mark, [held, id]);
      for (const item of given) if (item[0] === where && item[2] === held) item.splice(1, 3, "its id", id, FIELD.id);
      note(report, where, `its anchor ${JSON.stringify(name)} is its id, ${JSON.stringify(id)}: the design's links to it go there`, "builder/written-otherwise", FIELD.anchor);
    }
    const visit = (node: Node): Node => {
      const ids = node.id === undefined ? undefined : marked.get(node.id);
      const id = ids && ids.length > 1 ? ids.pop() : (ids?.[0] ?? node.id);
      return { ...node, ...(id !== undefined ? { id } : {}), ...(node.children ? { children: node.children.map((child) => (typeof child === "string" ? child : visit(child))) } : {}) };
    };
    return visit(root);
  };
  const unheld = (root: Node) => {
    const held = new Set<string>();
    const collect = (node: Node) => {
      if (node.id !== undefined) held.add(node.id);
      for (const child of node.children ?? []) if (typeof child !== "string") collect(child);
    };
    collect(root);
    for (const [where, what, id, field] of given) if (!held.has(id)) note(report, where, `${what} ${JSON.stringify(id)} is on nothing that's written: left out, and links to it go nowhere`, undefined, field);
  };
  /**
   * Where a link to each name goes in the template read, as a browser takes it in the design: to the first thing with
   * the very name, an element in an Html block's markup too, of those that are written.
   */
  const links = (root: Node) => {
    const held = new Set<string>();
    const inHtml = inHtmlOf(root);
    const collect = (node: Node) => {
      if (node.id !== undefined) held.add(node.id);
      for (const child of node.children ?? []) if (typeof child !== "string") collect(child);
    };
    collect(root);
    const names = new Set(written.map((name) => name.trim()));
    const markup = [...inHtml].some((id) => names.has(id.trim()));
    const to = new Map<string, string>();
    const claim = (name: unknown, id: string) => {
      if (typeof name === "string" && names.has(name.trim()) && !to.has(name)) to.set(name, id);
    };
    const claims = (written: (id: string, values: Values) => boolean) => {
      for (const [, values] of items) {
        const id = of(values);
        if (id !== undefined && written(id, values)) for (const name of [values.anchor, obj(values._meta).htmlID]) claim(name, id);
        if (markup) for (const id of drawnIn(values)) if (inHtml.has(id)) claim(id, id);
      }
    };
    claims((id, values) => held.has(id) && !unwritten.has(copy(values)));
    // What's on nothing written still has its links changed with it, though they go nowhere (`report` says so).
    claims(() => true);
    // A link without the spaces an id has goes to it still, where nothing has the name without them.
    for (const [name, id] of [...to]) if (!to.has(name.trim())) to.set(name.trim(), id);
    if ([...to].every(([name, id]) => name === id)) to.clear();
    return to;
  };
  return { of: (values) => copies.get(copy(values))?.mark ?? of(values), settled, links, unheld };
}

/** The template with its links to a renamed id (a link's `#9intro`, an Html block's `href="#9intro"`) going to its new one. */
export function withRenamedLinks(root: Node, renamed: ReadonlyMap<string, string>): Node {
  if (!renamed.size) return root;
  /** Where a link to a renamed id goes now (spaces around the id aside, as designIds() reads one); none for another link. */
  const target = (href: string) => {
    if (!href.trim().startsWith("#")) return undefined;
    const held = href.trimStart().slice(1);
    // As a browser goes to it (it drops the spaces a URL ends in, but not `%20`), then as it's written, then without spaces.
    const names = [held.replace(/[\0-\x20]+$/, ""), held].flatMap((name) => {
      try {
        return [name, decodeURIComponent(name)];
      } catch {
        return [name];
      }
    });
    const id = [...names, ...names.map((name) => name.trim())].map((name) => renamed.get(name)).find((id) => id !== undefined);
    return id && `#${VALID.test(id) ? id : encodeURIComponent(id)}`;
  };
  /** A value with its links (each `href` in it) going to the renamed ids. */
  const value = (held: Json, href: boolean): Json => {
    if (typeof held === "string") return (href && target(held)) || held;
    if (Array.isArray(held)) return held.map((item) => value(item, false));
    if (held && typeof held === "object") return Object.fromEntries(Object.entries(held).map(([key, item]) => [key, value(item, key === "href")]));
    return held;
  };
  // A tag's href (not a data-href, nor words in its text that look like one).
  const markup = (html: string) => withAttributes(html, (name, held) => (name === "href" ? target(held) : undefined));
  /** An Html block's plain text, where it's its markup's: its links go where the markup's do. */
  const textOf = (props: Record<string, Json>): Record<string, Json> => (typeof props.html === "string" && typeof props.text === "string" && props.text === linkedText(props.html) ? { ...props, text: linkedText(markup(props.html)) } : props);
  const visit = (node: Node): Node => ({
    ...node,
    ...(node.props ? { props: Object.fromEntries(Object.entries(node.type === "Html" ? textOf(node.props) : node.props).map(([key, held]) => [key, node.type === "Html" && key === "html" && typeof held === "string" ? markup(held) : value(held, key === "href")])) } : {}),
    ...(node.children ? { children: node.children.map((child) => (typeof child === "string" ? child : visit(child))) } : {}),
  });
  return visit(root);
}

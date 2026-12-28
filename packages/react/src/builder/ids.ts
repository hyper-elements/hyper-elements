/** Ids a template can hold: a block duplicated in the builder keeps its id once, the others get the first free number after it. */
import type { Json, Node } from "@hyper-elements/core";
import type { Values } from "./read-values";
import { obj } from "./reading";
import { note } from "./report";
import { writtenId } from "./table";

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

/** The ids markup's tags give, as a browser reads them. */
export function markupIds(html: string): string[] {
  const ids: string[] = [];
  withAttributes(html, (name, value) => {
    if (name === "id" && value.trim()) ids.push(value.trim());
    return undefined;
  });
  return ids;
}

/** A table's row or cell as an item: its id its own, none that starts with `u_`, which the builder doesn't write there. */
export const tableItem = (part: Values): Values => (typeof part.id === "string" && writtenId(part.id.trim()) ? { _meta: { htmlID: part.id } } : {});

/** The ids of a design's rows, columns and blocks in the template, and the links to change with them. */
export interface DesignIds {
  /** An item's id in the template, from its values: its own, else its anchor. */
  of(values: Values): string | undefined;
  /** A link's target where the id it points to is another in the template (`9intro` is `id-9intro`). */
  renamed: Map<string, string>;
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
  const inMarkup = new Set<string>();
  const stack: Array<[unknown, string, boolean, boolean?]> = [[design, "", false]];
  while (stack.length) {
    const [value, key, meta, out] = stack.pop()!;
    if (value === bodyMeta) continue;
    if (typeof value === "string") {
      if (key === "id" || key === "htmlID" || key === "anchor") reserved.add(value.trim());
      if (meta) continue;
      for (const text of new Set([value, unescaped(value)])) for (const match of text.matchAll(/(?<![\w-])u_[\w-]+/g)) referred.add(match[0]);
      for (const id of markupIds(value)) {
        reserved.add(id);
        if (!out) inMarkup.add(id);
      }
    } else if (value && typeof value === "object") for (const [name, held] of Object.entries(value)) stack.push([held, name, meta || name === "_meta", out || undrawn.has(held)]);
  }
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
  /** Every id and anchor as it's written, and those with no space around them. */
  const written = items.flatMap(([, values]) => [obj(values._meta).htmlID, values.anchor]).filter((name): name is string => text(name) !== undefined);
  const exact = new Set(written.filter((name) => name === text(name)));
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
  const own = (values: Values): string | undefined => {
    const id = values === bodyValues ? ownBody : named(obj(values._meta).htmlID);
    return id && (!NUMBERED.test(id) || referred.has(id)) ? id : undefined;
  };
  const anchor = (values: Values) => named(values.anchor);
  // The body's id is the root's where nothing else in the design has it: a link to it goes to what its author gave it to.
  // The one a body has by default (the builder's, or toDesign()'s in its place) is only where something refers to it too.
  const bodyId = text(bodyMeta.htmlID);
  const byDefault = bodyId === BODY || bodyId === defaultBodyId(reserved);
  const elsewhere: boolean = bodyId !== undefined && (inMarkup.has(bodyId) || items.some(([, values]) => values !== bodyValues && (own(values) ?? anchor(values)) === bodyId));
  const ownBody: string | undefined = bodyId && (elsewhere || (byDefault && !referred.has(bodyId))) ? undefined : bodyId;
  if (elsewhere && !byDefault) note(report, "body", `its id ${JSON.stringify(bodyId)} is also a row's, a column's or a block's: that one keeps it, and the design's links to it go there`, undefined, FIELD.id);
  if (ownBody) reserved.add(ownBody);
  const owned = new Set(items.map(([, values]) => own(values)).filter((id): id is string => !!id && VALID.test(id)));
  const taken = new Set([...reserved].filter((id) => VALID.test(id)));
  /** Each id a template doesn't take, by the one it does: what it takes of it, or `id` where that's nothing (`登録`). */
  const changed = new Map<string, string>();
  const renamed = new Map<string, string>();
  const valid = (id: string) => {
    if (VALID.test(id)) return id;
    let made = changed.get(id);
    if (made === undefined) {
      const word = id.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "");
      const base = !word ? "id" : /^[A-Za-z]/.test(word) ? word : `id-${word}`;
      made = base;
      for (let n = 2; taken.has(made); n++) made = `${base}-${n}`;
      taken.add(made);
      renamed.set(id, made);
      changed.set(id, made);
    }
    return made;
  };
  const of = (values: Values) => {
    const id = own(values);
    const name = anchor(values);
    return (id === undefined ? undefined : valid(id)) ?? (name === undefined ? undefined : valid(name));
  };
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
    // One the builder holds with spaces around it, which a link to it may have too: links to it go to the id without.
    for (const name of [obj(values._meta).htmlID, values.anchor].map(text)) if (name && !exact.has(name) && !renamed.has(name) && VALID.test(name)) renamed.set(name, name);
    for (const [what, given] of [["id", id], ["anchor", kept ? undefined : name]] as const) {
      if (given === undefined || VALID.test(given)) continue;
      note(report, where, `${whose} ${what} ${JSON.stringify(given)} isn't one a template takes (a letter, then letters, digits, - and _): it's ${JSON.stringify(valid(given))}, and the design's links to it are too`, "builder/written-otherwise", field[what]);
    }
    // An anchor beside an id of its own (the builder writes both): links to it go to that id.
    if (name && kept && name !== kept) {
      if (!owned.has(name)) renamed.set(name, kept);
      note(report, where, `its anchor ${JSON.stringify(name)} is its id, ${JSON.stringify(kept)}: the design's links to it go there`, "builder/written-otherwise", FIELD.anchor);
    }
  }
  // One another differs from by its spaces is found as it is, before that other.
  for (const name of written) if (name !== name.trim() && exact.has(name.trim()) && VALID.test(name.trim()) && !renamed.has(name.trim())) renamed.set(name.trim(), name.trim());
  // A link to one as it's written, its spaces too, goes where a link to it without them does.
  for (const [name, raw] of without) if (raw !== name && renamed.has(name)) renamed.set(raw, renamed.get(name)!);
  const unheld = (root: Node) => {
    const held = new Set<string>();
    const collect = (node: Node) => {
      if (node.id !== undefined) held.add(node.id);
      for (const child of node.children ?? []) if (typeof child !== "string") collect(child);
    };
    collect(root);
    for (const [where, what, id, field] of given) if (!held.has(id)) note(report, where, `${what} ${JSON.stringify(id)} is on nothing that's written: left out, and links to it go nowhere`, undefined, field);
  };
  return { of, renamed, unheld };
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
    return id && `#${id}`;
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
  const visit = (node: Node): Node => ({
    ...node,
    ...(node.props ? { props: Object.fromEntries(Object.entries(node.props).map(([key, held]) => [key, node.type === "Html" && key === "html" && typeof held === "string" ? markup(held) : value(held, key === "href")])) } : {}),
    ...(node.children ? { children: node.children.map((child) => (typeof child === "string" ? child : visit(child))) } : {}),
  });
  return visit(root);
}

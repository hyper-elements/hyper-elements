/**
 * What's worked out from an image's source (a data URI: a size read from its header, a hash of its bytes), kept by
 * the source, the most recently used first: at most 1,000 sources, and at most 16 million characters of them between
 * them (a 1 MB file is 1.4 million as base64). A server rendering many Documents, each with its own large image, keeps
 * the last few, not the last 1,000 (the 1,000 a few GB); a source longer than that (a file of 12 MB or more) is kept
 * apart, the last one only, so it doesn't push the others out and a header drawn on every page with it is worked out
 * once.
 *
 * A paginator runs inside keeping() with its own KeptSources: a Document's own images are held by its paginator anyway,
 * so keeping what the last pagination used holds no more than the Document does, however many large images it has, and
 * never pushes other Documents' images out of the shared caches.
 */
const caches = new Set<SourceCache<unknown>>();

/** The KeptSources for the synchronous keeping() run now under way, or undefined outside one. */
let current: KeptSources | undefined;

/**
 * Per-cache values kept for one paginator across edits, with no size limit: a Document's own images are held by its
 * paginator anyway, so this keeps no more than the Document does. When a run ends, everything it neither read nor wrote
 * is dropped; when it throws (a Document with an error in it, as it's edited), all but what the last completed run used:
 * at most two Documents' images, however many throw in a row.
 */
export class KeptSources {
  private readonly entries = new Map<SourceCache<unknown>, Map<string, unknown>>();
  /** Active keeping() runs on this instance, inner on top: what each run read or wrote. */
  private readonly runs: Array<Map<SourceCache<unknown>, Set<string>>> = [];
  /** What the last completed run read or wrote. */
  private settled: ReadonlyMap<SourceCache<unknown>, ReadonlySet<string>> = new Map();

  /** @internal */
  get(cache: SourceCache<unknown>, src: string): { hit: true; value: unknown } | { hit: false } {
    const map = this.entries.get(cache);
    if (!map || !map.has(src)) return { hit: false };
    this.touch(cache, src);
    return { hit: true, value: map.get(src) };
  }

  /** @internal */
  set(cache: SourceCache<unknown>, src: string, value: unknown): void {
    let map = this.entries.get(cache);
    if (!map) this.entries.set(cache, (map = new Map()));
    map.set(src, value);
    this.touch(cache, src);
  }

  private touch(cache: SourceCache<unknown>, src: string): void {
    for (const used of this.runs) {
      let seen = used.get(cache);
      if (!seen) used.set(cache, (seen = new Set()));
      seen.add(src);
    }
  }

  /** @internal */
  enter(): void {
    this.runs.push(new Map());
  }

  /** @internal */
  leave(completed: boolean): void {
    const used = this.runs.pop();
    if (this.runs.length > 0 || !used) return;
    if (completed) this.settled = used;
    for (const [cache, map] of this.entries) {
      for (const src of map.keys()) {
        if (!used.get(cache)?.has(src) && !this.settled.get(cache)?.has(src)) map.delete(src);
      }
      if (map.size === 0) this.entries.delete(cache);
    }
  }
}

/**
 * Run synchronous `work` with `kept` active: SourceCache.get() checks `kept` first (copying a hit from the shared
 * entries into it) and SourceCache.set() writes to `kept` only. When `work` returns normally, everything neither read
 * nor written during it is dropped; if `work` throws, what it used stays, and what the last run that returned used.
 */
export function keeping<T>(kept: KeptSources, work: () => T): T {
  const previous = current;
  current = kept;
  kept.enter();
  let completed = false;
  try {
    const out = work();
    completed = true;
    return out;
  } finally {
    kept.leave(completed);
    current = previous;
  }
}

export class SourceCache<V> {
  private readonly entries = new Map<string, V>();
  private kept = 0;
  /** The last source longer than `characters`, kept apart. */
  private large?: { src: string; value: V };

  constructor(
    readonly count = 1000,
    readonly characters = 16_000_000
  ) {
    caches.add(this as SourceCache<unknown>);
  }

  get(src: string): V | undefined {
    if (current) {
      const own = current.get(this as SourceCache<unknown>, src);
      if (own.hit) return own.value as V;
      const shared = src.length > this.characters ? (this.large?.src === src ? this.large.value : undefined) : this.entries.get(src);
      if (shared !== undefined) current.set(this as SourceCache<unknown>, src, shared);
      return shared;
    }
    if (src.length > this.characters) return this.large?.src === src ? this.large.value : undefined;
    const value = this.entries.get(src);
    if (value !== undefined) {
      this.entries.delete(src);
      this.entries.set(src, value);
    }
    return value;
  }

  set(src: string, value: V): void {
    if (current) {
      current.set(this as SourceCache<unknown>, src, value);
      return;
    }
    if (src.length > this.characters) {
      this.large = { src, value };
      return;
    }
    if (this.entries.has(src)) this.delete(src);
    this.entries.set(src, value);
    this.kept += src.length;
    while (this.entries.size > this.count || this.kept > this.characters) this.delete(this.entries.keys().next().value!);
  }

  private delete(src: string): void {
    this.entries.delete(src);
    this.kept -= src.length;
  }

  /** The characters of source it keeps, the one kept apart too. */
  get size(): number {
    return this.kept + (this.large?.src.length ?? 0);
  }
}

/** The most characters of source any one SourceCache keeps: for a test. */
export const sourcesKept = (): number => Math.max(0, ...[...caches].map((cache) => cache.size));

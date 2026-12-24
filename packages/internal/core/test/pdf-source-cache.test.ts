/** KeptSources and keeping(): per-paginator source caching past the shared SourceCache limits. */
import { keeping, KeptSources, SourceCache } from "../src/pdf/source-cache";

describe("keeping() and KeptSources", () => {
  it("keeps every source a run uses past the shared limits, returns them on the next run, and drops unused ones", () => {
    const cache = new SourceCache<number>(2, 10);
    const kept = new KeptSources();
    const sources = ["source-01", "source-02", "source-03", "source-04", "source-05"];

    keeping(kept, () => {
      sources.forEach((src, i) => cache.set(src, i + 1));
    });
    // Nothing went into the shared cache.
    expect(cache.size).toBe(0);
    for (const src of sources) expect(cache.get(src)).toBeUndefined();

    // Next run sees all 5, even though shared limits are 2 entries / 10 chars.
    // Read only 3 of them so the other 2 are dropped when the run ends.
    keeping(kept, () => {
      expect(cache.get(sources[0])).toBe(1);
      expect(cache.get(sources[2])).toBe(3);
      expect(cache.get(sources[4])).toBe(5);
    });

    // Third run: the 3 read in run 2 are still there; the 2 untouched ones were dropped.
    keeping(kept, () => {
      expect(cache.get(sources[0])).toBe(1);
      expect(cache.get(sources[1])).toBeUndefined();
      expect(cache.get(sources[2])).toBe(3);
      expect(cache.get(sources[3])).toBeUndefined();
      expect(cache.get(sources[4])).toBe(5);
    });
  });

  it("copies hits from shared entries into kept and leaves the shared entries alone", () => {
    const cache = new SourceCache<number>(2, 10);
    const kept = new KeptSources();
    cache.set("aaaa", 10);
    cache.set("bbbb", 20);
    expect(cache.size).toBe(8);

    keeping(kept, () => {
      expect(cache.get("aaaa")).toBe(10);
      cache.set("long-source-1", 100);
      cache.set("long-source-2", 200);
      cache.set("long-source-3", 300);
    });

    // Shared cache still holds only its original entries.
    expect(cache.size).toBe(8);
    expect(cache.get("aaaa")).toBe(10);
    expect(cache.get("bbbb")).toBe(20);
    expect(cache.get("long-source-1")).toBeUndefined();

    // Even after "aaaa" is evicted from shared, kept still has its copy from the hit.
    cache.set("cccc", 30);
    cache.set("dddd", 40);
    expect(cache.get("aaaa")).toBeUndefined();
    keeping(kept, () => {
      expect(cache.get("aaaa")).toBe(10);
      expect(cache.get("long-source-1")).toBe(100);
    });
  });

  it("nests independent KeptSources and restores the outer one on return and on throw", () => {
    const cache = new SourceCache<number>(2, 10);
    const outer = new KeptSources();
    const inner = new KeptSources();

    keeping(outer, () => {
      cache.set("outer-1", 1);
      keeping(inner, () => {
        expect(cache.get("outer-1")).toBeUndefined();
        cache.set("inner-1", 2);
      });
      // Outer is active again and unaffected by inner.
      expect(cache.get("outer-1")).toBe(1);
      expect(cache.get("inner-1")).toBeUndefined();
      cache.set("outer-2", 3);

      expect(() =>
        keeping(inner, () => {
          cache.set("inner-2", 4);
          throw new Error("inner failed");
        })
      ).toThrow("inner failed");

      // Outer is still restored after inner threw.
      expect(cache.get("outer-2")).toBe(3);
      expect(cache.get("inner-2")).toBeUndefined();
    });

    // Outside all keeping() calls: writes go to shared again.
    expect(cache.size).toBe(0);
    cache.set("sh", 9);
    expect(cache.size).toBe(2);

    // Inner kept both what it had before ("inner-1") and what was added before throwing ("inner-2").
    keeping(inner, () => {
      expect(cache.get("inner-1")).toBe(2);
      expect(cache.get("inner-2")).toBe(4);
    });
    // Outer kept both of its entries.
    keeping(outer, () => {
      expect(cache.get("outer-1")).toBe(1);
      expect(cache.get("outer-2")).toBe(3);
    });
  });

  it("keeps prior and newly added entries and restores when a top-level work throws", () => {
    const cache = new SourceCache<number>(2, 10);
    const kept = new KeptSources();

    keeping(kept, () => {
      cache.set("prior-one", 1);
      cache.set("prior-two", 2);
    });

    expect(() =>
      keeping(kept, () => {
        cache.set("added-one", 3);
        throw new Error("boom");
      })
    ).toThrow("boom");

    // Current is restored (writes go to shared).
    cache.set("ok", 99);
    expect(cache.get("ok")).toBe(99);
    expect(cache.size).toBe(2);

    // Everything prior and added before the throw is still in kept.
    keeping(kept, () => {
      expect(cache.get("prior-one")).toBe(1);
      expect(cache.get("prior-two")).toBe(2);
      expect(cache.get("added-one")).toBe(3);
    });
  });

  it("keeps no more than the last run that completed and the last one used, however many throw in a row", () => {
    const cache = new SourceCache<number>(2, 10);
    const kept = new KeptSources();
    const failing = (...sources: string[]) =>
      expect(() =>
        keeping(kept, () => {
          sources.forEach((src) => cache.get(src) ?? cache.set(src, src.length));
          throw new Error("boom");
        })
      ).toThrow("boom");
    /** Which of these are kept, asked in a run that throws, so asking drops nothing that run used. */
    const held = (...sources: string[]) => {
      const found: string[] = [];
      expect(() =>
        keeping(kept, () => {
          found.push(...sources.filter((src) => cache.get(src) !== undefined));
          throw new Error("asked");
        })
      ).toThrow("asked");
      return found;
    };

    keeping(kept, () => cache.set("the document's photo", 1));
    const replaced = Array.from({ length: 20 }, (_, i) => `a photo replaced ${i + 1} times`);
    for (const src of replaced) failing(src);
    // The photo of the last run that completed, and the last one's: none of those replaced before it.
    expect(held("the document's photo", ...replaced)).toEqual(["the document's photo", replaced[19]]);

    // One that completes keeps its own only.
    keeping(kept, () => cache.get(replaced[19]));
    expect(held("the document's photo", ...replaced)).toEqual([replaced[19]]);
  });
});

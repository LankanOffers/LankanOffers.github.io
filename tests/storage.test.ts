import { describe, expect, it, vi } from "vitest";
import { createSafeStorage, parseStringList, serializeStringList, toggleInList, type StorageBackend } from "@/lib/storage";

function memoryBackend(): StorageBackend & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const throwing: StorageBackend = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};

describe("createSafeStorage", () => {
  it("reads and writes through to the backend", () => {
    const backend = memoryBackend();
    const s = createSafeStorage(() => backend);
    expect(s.set("k", "v")).toBe(true);
    expect(backend.data.get("k")).toBe("v");
    expect(s.get("k")).toBe("v");
    expect(s.remove("k")).toBe(true);
    expect(s.get("k")).toBeNull();
    expect(s.isPersistent()).toBe(true);
  });

  it("falls back to memory when storage throws", () => {
    const s = createSafeStorage(() => throwing);
    expect(s.set("k", "v")).toBe(false);
    expect(s.get("k")).toBe("v");
    expect(s.isPersistent()).toBe(false);
    expect(s.remove("k")).toBe(false);
    expect(s.get("k")).toBeNull();
  });

  it("works with no backend at all (server, blocked getter)", () => {
    const none = createSafeStorage(() => null);
    expect(none.get("k")).toBeNull();
    expect(none.set("k", "1")).toBe(false);
    expect(none.get("k")).toBe("1");
    expect(none.remove("k")).toBe(false);
    expect(none.isPersistent()).toBe(false);
    const blocked = createSafeStorage(() => {
      throw new Error("blocked");
    });
    expect(blocked.get("k")).toBeNull();
  });

  it("notifies subscribers and supports unsubscribe", () => {
    const s = createSafeStorage(() => memoryBackend());
    const listener = vi.fn();
    const off = s.subscribe(listener);
    s.set("a", "1");
    s.remove("a");
    s.notify("b");
    expect(listener.mock.calls.map((c) => c[0])).toEqual(["a", "a", "b"]);
    off();
    s.set("a", "2");
    expect(listener).toHaveBeenCalledTimes(3);
  });
});

describe("list helpers", () => {
  it("parseStringList tolerates bad JSON", () => {
    expect(parseStringList(null)).toEqual([]);
    expect(parseStringList("{oops")).toEqual([]);
    expect(parseStringList('{"a":1}')).toEqual([]);
    expect(parseStringList('["a", 2, "b"]')).toEqual(["a", "b"]);
  });
  it("serializeStringList de-duplicates", () => {
    expect(serializeStringList(["a", "a", "b"])).toBe('["a","b"]');
  });
  it("toggleInList", () => {
    expect(toggleInList(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleInList(["a", "b"], "a")).toEqual(["b"]);
  });
});

// In-memory localStorage for tests. Never touches a real browser profile.
export function installMemoryStorage() {
  const mem = new Map();
  let failWrites = false;
  const storage = {
    get length() {
      return mem.size;
    },
    key: (i) => [...mem.keys()][i] ?? null,
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => {
      if (failWrites) throw new Error("QuotaExceededError");
      mem.set(k, String(v));
    },
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear(),
  };
  globalThis.window = { localStorage: storage };
  return {
    storage,
    mem,
    setFailWrites(v) {
      failWrites = v;
    },
    reset() {
      mem.clear();
      failWrites = false;
    },
  };
}

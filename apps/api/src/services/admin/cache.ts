const KEPT_MS = 5 * 60 * 1_000;

/**
 * Runs `load` at most once per key in five minutes; parallel callers wait for the same run. A
 * failed one is forgotten, so the next caller tries again.
 */
export function cached<K, T>(load: (key: K) => Promise<T>): (key: K) => Promise<T> {
  const entries = new Map<K, { result: Promise<T>; until: number }>();
  return (key) => {
    const known = entries.get(key);
    if (known && known.until > Date.now()) return known.result;
    const entry = { result: load(key), until: Date.now() + KEPT_MS };
    entries.set(key, entry);
    entry.result.catch(() => {
      if (entries.get(key) === entry) entries.delete(key);
    });
    return entry.result;
  };
}

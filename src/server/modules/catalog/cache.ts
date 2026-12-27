/**
 * Small in-process TTL cache for catalog reads (store shelves, browse pages, facets).
 * Entries expire after `ttlMs`; writes made in this process call invalidateCatalog()
 * so admins see their changes immediately. Writes from the worker process become
 * visible when entries expire (default 30 s).
 */
type Entry = { value: unknown; expires: number };

const g = globalThis as unknown as { __catalogCache?: Map<string, Entry>; __catalogInflight?: Map<string, Promise<unknown>> };
const store = (g.__catalogCache ??= new Map());
const inflight = (g.__catalogInflight ??= new Map());
const MAX_ENTRIES = 500;

export async function cached<T>(key: string, fn: () => Promise<T>, ttlMs = 30_000): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;
  const p = fn()
    .then((value) => {
      if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value as string);
      store.set(key, { value, expires: Date.now() + ttlMs });
      return value;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function invalidateCatalog(prefix?: string) {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) if (key.startsWith(prefix)) store.delete(key);
}

/**
 * Everything the offline edition remembers lives in this browser's localStorage under "gamedeck.offline.*".
 * If storage is blocked (some private modes), data is kept in memory for the session and the UI says so.
 */
import { useSyncExternalStore } from "react";

export type LibraryEntry = {
  addedAt: string;
  favorite: boolean;
  hidden: boolean;
  playSeconds: number;
  sessions: number;
  lastPlayedAt: string | null;
  collections: string[];
};
export type Review = { recommended: boolean; text: string; updatedAt: string };
export type Session = { slug: string; startedAt: string; seconds: number };
export type Settings = {
  theme: "default" | "midnight" | "high-contrast";
  density: "comfortable" | "compact";
  motion: "system" | "reduce" | "full";
  underline: boolean;
  fontScale: number;
  volume: number;
  muted: boolean;
  muteInBackground: boolean;
  touchControls: "auto" | "on" | "off";
  hoverPreviews: boolean;
};
export type Profile = { name: string; bio: string; color: number };
export type State = {
  version: 1;
  library: Record<string, LibraryEntry>;
  wishlist: Record<string, { addedAt: string; order: number }>;
  reviews: Record<string, Review>;
  collections: { id: string; name: string }[];
  recentlyViewed: string[];
  recentSearches: string[];
  queueSeen: string[];
  notInterested: string[];
  sessions: Session[];
  profile: Profile;
  settings: Settings;
};

export const DEFAULT_SETTINGS: Settings = {
  theme: "default",
  density: "comfortable",
  motion: "system",
  underline: false,
  fontScale: 1,
  volume: 0.8,
  muted: false,
  muteInBackground: true,
  touchControls: "auto",
  hoverPreviews: true,
};

const initial = (): State => ({
  version: 1,
  library: {},
  wishlist: {},
  reviews: {},
  collections: [],
  recentlyViewed: [],
  recentSearches: [],
  queueSeen: [],
  notInterested: [],
  sessions: [],
  profile: { name: "Player", bio: "", color: Math.floor(Math.random() * 360) },
  settings: { ...DEFAULT_SETTINGS },
});

const KEY = "gamedeck.offline.state";
const SAVE_PREFIX = "gamedeck.offline.save.";

function probeStorage(): Storage | null {
  try {
    const s = window.localStorage;
    s.setItem("gamedeck.offline.probe", "1");
    s.removeItem("gamedeck.offline.probe");
    return s;
  } catch {
    return null;
  }
}
const storage = probeStorage();
export const storageAvailable = storage !== null;
const memory = new Map<string, string>();

function read(key: string): string | null {
  if (!storage) return memory.get(key) ?? null;
  try {
    return storage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}
let lastWriteError: string | null = null;
function write(key: string, value: string | null) {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  if (!storage) return;
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
    lastWriteError = null;
  } catch (e) {
    lastWriteError = (e as Error).name === "QuotaExceededError" ? "This browser's storage for GameDeck is full." : "This browser refused to save GameDeck data.";
  }
}
export const writeError = () => lastWriteError;

function normalize(raw: unknown): State {
  const base = initial();
  if (!raw || typeof raw !== "object") return base;
  const s = raw as Partial<State>;
  return {
    ...base,
    ...s,
    version: 1,
    library: s.library ?? {},
    wishlist: s.wishlist ?? {},
    reviews: s.reviews ?? {},
    collections: s.collections ?? [],
    recentlyViewed: s.recentlyViewed ?? [],
    recentSearches: s.recentSearches ?? [],
    queueSeen: s.queueSeen ?? [],
    notInterested: s.notInterested ?? [],
    sessions: s.sessions ?? [],
    profile: { ...base.profile, ...(s.profile ?? {}) },
    settings: { ...DEFAULT_SETTINGS, ...(s.settings ?? {}) },
  };
}

let state: State = (() => {
  try {
    return normalize(JSON.parse(read(KEY) ?? "null"));
  } catch {
    return initial();
  }
})();
const listeners = new Set<() => void>();
let saveTimer: number | undefined;

function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => write(KEY, JSON.stringify(state)), 150);
}
window.addEventListener("pagehide", () => {
  window.clearTimeout(saveTimer);
  write(KEY, JSON.stringify(state));
});
// Another tab with the same file open changed the data.
window.addEventListener("storage", (e) => {
  if (e.key !== KEY || !e.newValue) return;
  try {
    state = normalize(JSON.parse(e.newValue));
    listeners.forEach((l) => l());
  } catch {
    /* ignore */
  }
});

export function getState() {
  return state;
}
export function update(fn: (draft: State) => State | void) {
  const copy = structuredClone(state);
  const result = fn(copy);
  state = result ?? copy;
  persist();
  listeners.forEach((l) => l());
}
export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => select(state),
  );
}

/* ───────────── actions ───────────── */
const now = () => new Date().toISOString();
const newEntry = (): LibraryEntry => ({ addedAt: now(), favorite: false, hidden: false, playSeconds: 0, sessions: 0, lastPlayedAt: null, collections: [] });

export const actions = {
  addToLibrary(slug: string) {
    update((s) => {
      if (!s.library[slug]) s.library[slug] = newEntry();
    });
  },
  /** Forgets everything about a game the person removed from GameDeck, including its saved progress. */
  forgetGame(slug: string) {
    update((s) => {
      delete s.library[slug];
      delete s.wishlist[slug];
      delete s.reviews[slug];
      s.recentlyViewed = s.recentlyViewed.filter((x) => x !== slug);
      s.queueSeen = s.queueSeen.filter((x) => x !== slug);
      s.notInterested = s.notInterested.filter((x) => x !== slug);
      s.sessions = s.sessions.filter((x) => x.slug !== slug);
    });
    deleteSave(slug);
  },
  removeFromLibrary(slug: string) {
    update((s) => {
      delete s.library[slug];
    });
  },
  setLibraryFlag(slug: string, flag: "favorite" | "hidden", value: boolean) {
    update((s) => {
      const e = (s.library[slug] ??= newEntry());
      e[flag] = value;
    });
  },
  toggleWishlist(slug: string) {
    let added = false;
    update((s) => {
      if (s.wishlist[slug]) delete s.wishlist[slug];
      else {
        const order = Math.max(0, ...Object.values(s.wishlist).map((w) => w.order)) + 1;
        s.wishlist[slug] = { addedAt: now(), order };
        added = true;
      }
    });
    return added;
  },
  moveWishlist(slug: string, dir: -1 | 1) {
    update((s) => {
      const list = Object.entries(s.wishlist).sort((a, b) => a[1].order - b[1].order);
      const i = list.findIndex(([k]) => k === slug);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return;
      const a = list[i][1].order;
      list[i][1].order = list[j][1].order;
      list[j][1].order = a;
    });
  },
  saveReview(slug: string, review: { recommended: boolean; text: string } | null) {
    update((s) => {
      if (review) s.reviews[slug] = { ...review, updatedAt: now() };
      else delete s.reviews[slug];
    });
  },
  viewed(slug: string) {
    update((s) => {
      s.recentlyViewed = [slug, ...s.recentlyViewed.filter((x) => x !== slug)].slice(0, 12);
    });
  },
  searched(q: string) {
    const term = q.trim();
    if (!term) return;
    update((s) => {
      s.recentSearches = [term, ...s.recentSearches.filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, 6);
    });
  },
  clearSearches() {
    update((s) => {
      s.recentSearches = [];
    });
  },
  queue(slug: string, choice: "seen" | "not-interested") {
    update((s) => {
      if (!s.queueSeen.includes(slug)) s.queueSeen.push(slug);
      if (choice === "not-interested" && !s.notInterested.includes(slug)) s.notInterested.push(slug);
    });
  },
  resetQueue() {
    update((s) => {
      s.queueSeen = [];
    });
  },
  undoNotInterested(slug: string) {
    update((s) => {
      s.notInterested = s.notInterested.filter((x) => x !== slug);
    });
  },
  createCollection(name: string) {
    const id = `c${Date.now().toString(36)}`;
    update((s) => {
      s.collections.push({ id, name: name.trim().slice(0, 40) || "Collection" });
    });
    return id;
  },
  renameCollection(id: string, name: string) {
    update((s) => {
      const c = s.collections.find((x) => x.id === id);
      if (c) c.name = name.trim().slice(0, 40) || c.name;
    });
  },
  deleteCollection(id: string) {
    update((s) => {
      s.collections = s.collections.filter((c) => c.id !== id);
      for (const e of Object.values(s.library)) e.collections = e.collections.filter((c) => c !== id);
    });
  },
  toggleCollection(slug: string, id: string) {
    update((s) => {
      const e = (s.library[slug] ??= newEntry());
      e.collections = e.collections.includes(id) ? e.collections.filter((c) => c !== id) : [...e.collections, id];
    });
  },
  /** Credits play time; starts a session on the first call for a new session. */
  recordPlay(slug: string, seconds: number, newSession: boolean) {
    update((s) => {
      const e = (s.library[slug] ??= newEntry());
      e.playSeconds += seconds;
      e.lastPlayedAt = now();
      if (newSession) {
        e.sessions += 1;
        s.sessions = [{ slug, startedAt: now(), seconds }, ...s.sessions].slice(0, 50);
      } else if (s.sessions[0]?.slug === slug) {
        s.sessions[0].seconds += seconds;
      }
    });
  },
  setProfile(p: Partial<Profile>) {
    update((s) => {
      s.profile = { ...s.profile, ...p };
    });
  },
  setSettings(p: Partial<Settings>) {
    update((s) => {
      s.settings = { ...s.settings, ...p };
    });
  },
};

/* ───────────── per-game saves (the game's own localStorage and cookies) ───────────── */
/** A game's own storage: localStorage, cookies and (serialized) IndexedDB databases. */
export type GameSave = { local: Record<string, string>; cookies: Record<string, string>; idb?: string | null };
export function readSave(slug: string): GameSave {
  try {
    const v = JSON.parse(read(SAVE_PREFIX + slug) ?? "null");
    if (v && typeof v === "object") return { local: v.local ?? {}, cookies: v.cookies ?? {}, idb: typeof v.idb === "string" ? v.idb : null };
  } catch {
    /* ignore */
  }
  return { local: {}, cookies: {} };
}
export function writeSave(slug: string, data: GameSave) {
  const empty = !Object.keys(data.local).length && !Object.keys(data.cookies).length && !data.idb;
  write(SAVE_PREFIX + slug, empty ? null : JSON.stringify(data));
}
export function hasSave(slug: string) {
  return read(SAVE_PREFIX + slug) !== null;
}
export function saveSize(slug: string) {
  return (read(SAVE_PREFIX + slug) ?? "").length;
}
export function deleteSave(slug: string) {
  write(SAVE_PREFIX + slug, null);
}

/* ───────────── export / import / reset ───────────── */
export function exportAll() {
  const saves: Record<string, GameSave> = {};
  const keys = storage ? Object.keys(storage) : [...memory.keys()];
  for (const k of keys) if (k.startsWith(SAVE_PREFIX)) saves[k.slice(SAVE_PREFIX.length)] = readSave(k.slice(SAVE_PREFIX.length));
  return { app: "GameDeck offline edition", exportedAt: now(), state, saves };
}
export function importAll(data: unknown) {
  const d = data as { app?: string; state?: unknown; saves?: Record<string, GameSave> };
  if (!d || d.app !== "GameDeck offline edition" || !d.state) throw new Error("This isn't a GameDeck export file.");
  state = normalize(d.state);
  write(KEY, JSON.stringify(state));
  for (const [slug, save] of Object.entries(d.saves ?? {})) writeSave(slug, save);
  listeners.forEach((l) => l());
}
export function resetAll() {
  const keys = storage ? Object.keys(storage) : [...memory.keys()];
  for (const k of keys) if (k.startsWith("gamedeck.offline.")) write(k, null);
  state = initial();
  write(KEY, JSON.stringify(state));
  listeners.forEach((l) => l());
}
export function storageUsage() {
  if (!storage) return 0;
  let n = 0;
  for (const k of Object.keys(storage)) if (k.startsWith("gamedeck.offline.")) n += (storage.getItem(k) ?? "").length + k.length;
  return n * 2; // UTF-16
}

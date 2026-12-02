// Almacén en memoria con la misma interfaz que Redis. Solo para pruebas.
import type { Store, ZEntry } from './store.ts';

export const createMemoryStore = (): Store => {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Map<string, number>>();

  const hash = (key: string): Map<string, string> => {
    let h = hashes.get(key);
    if (!h) {
      h = new Map();
      hashes.set(key, h);
    }
    return h;
  };

  return {
    get: async (key) => strings.get(key),
    set: async (key, value) => {
      strings.set(key, value);
      return 'OK';
    },
    del: async (...keys) => {
      for (const key of keys) {
        strings.delete(key);
        hashes.delete(key);
        zsets.delete(key);
      }
    },
    incrBy: async (key, value) => {
      const next = Number(strings.get(key) ?? '0') + value;
      strings.set(key, String(next));
      return next;
    },

    hGet: async (key, field) => hashes.get(key)?.get(field),
    hGetAll: async (key) => Object.fromEntries(hashes.get(key) ?? []),
    hSet: async (key, fieldValues) => {
      const h = hash(key);
      let added = 0;
      for (const [field, value] of Object.entries(fieldValues)) {
        if (!h.has(field)) added++;
        h.set(field, value);
      }
      return added;
    },
    hSetNX: async (key, field, value) => {
      const h = hash(key);
      if (h.has(field)) return 0;
      h.set(field, value);
      return 1;
    },
    hDel: async (key, fields) => {
      const h = hashes.get(key);
      if (!h) return 0;
      let removed = 0;
      for (const field of fields) if (h.delete(field)) removed++;
      return removed;
    },
    hIncrBy: async (key, field, value) => {
      const h = hash(key);
      const next = Number(h.get(field) ?? '0') + value;
      h.set(field, String(next));
      return next;
    },

    zIncrBy: async (key, member, value) => {
      let z = zsets.get(key);
      if (!z) {
        z = new Map();
        zsets.set(key, z);
      }
      const next = (z.get(member) ?? 0) + value;
      z.set(member, next);
      return next;
    },
    zRange: async (key, start, stop, options) => {
      const z = zsets.get(key);
      if (!z) return [];
      const entries: ZEntry[] = [...z].map(([member, score]) => ({
        member,
        score,
      }));
      entries.sort((a, b) =>
        a.score !== b.score
          ? a.score - b.score
          : a.member < b.member
            ? -1
            : 1
      );
      if (options?.reverse) entries.reverse();
      const from = Number(start);
      const to = Number(stop);
      return entries.slice(from, to < 0 ? undefined : to + 1);
    },
  };
};

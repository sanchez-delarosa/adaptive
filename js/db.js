// Minimal IndexedDB wrapper. All data stays in this browser.
window.App = window.App || {};

App.db = (function () {
  const NAME = 'adaptive';
  const LEGACY_NAME = 'adaptive-practice'; // the app's earlier name; data there is copied over once
  const VERSION = 1;
  const BACKUP_FORMATS = ['adaptive/backup@1', 'adaptive-practice/backup@1'];
  const STORES = [
    ['exams', 'id'],
    ['questions', 'id'],
    ['sessions', 'id'],
    ['attempts', 'id'],
    ['kv', 'key'],
  ];
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => {
        const d = r.result;
        for (const [name, keyPath] of STORES) {
          if (!d.objectStoreNames.contains(name)) d.createObjectStore(name, { keyPath });
        }
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    return dbPromise;
  }

  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const done = (t) => new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error); });

  async function getAll(store) { const d = await open(); return req(d.transaction(store).objectStore(store).getAll()); }
  async function get(store, key) { const d = await open(); return req(d.transaction(store).objectStore(store).get(key)); }
  async function put(store, obj) { const d = await open(); const t = d.transaction(store, 'readwrite'); t.objectStore(store).put(obj); return done(t); }
  async function bulkPut(store, arr) { const d = await open(); const t = d.transaction(store, 'readwrite'); const s = t.objectStore(store); for (const o of arr) s.put(o); return done(t); }
  async function del(store, key) { const d = await open(); const t = d.transaction(store, 'readwrite'); t.objectStore(store).delete(key); return done(t); }
  async function bulkDel(store, keys) { const d = await open(); const t = d.transaction(store, 'readwrite'); const s = t.objectStore(store); for (const k of keys) s.delete(k); return done(t); }
  async function clear(store) { const d = await open(); const t = d.transaction(store, 'readwrite'); t.objectStore(store).clear(); return done(t); }

  async function exportAll() {
    const out = { format: BACKUP_FORMATS[0], exportedAt: new Date().toISOString() };
    for (const [name] of STORES) out[name] = await getAll(name);
    return out;
  }
  async function importAll(data) {
    if (!data || !BACKUP_FORMATS.includes(data.format)) throw new Error('This is not an Adaptive backup file.');
    for (const [name] of STORES) { await clear(name); await bulkPut(name, data[name] || []); }
  }

  // One-time copy from the database used under the app's earlier name.
  // Runs only when the current database is empty and the old one exists; the old one is left untouched.
  async function migrateLegacy() {
    try { return await copyLegacy(); }
    catch (e) { console.warn('Skipped migrating data from the old app name:', e); return false; }
  }
  async function copyLegacy() {
    if (!indexedDB.databases) return false; // can't check safely without creating it
    const list = await indexedDB.databases();
    if (!list.some((x) => x.name === LEGACY_NAME)) return false;
    const d = await open();
    const t = d.transaction(['questions', 'sessions', 'kv']);
    const counts = await Promise.all(['questions', 'sessions', 'kv'].map((s) => req(t.objectStore(s).count())));
    if (counts.some((c) => c > 0)) return false;

    const old = await new Promise((res, rej) => { const r = indexedDB.open(LEGACY_NAME); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    try {
      for (const [name] of STORES) {
        if (!old.objectStoreNames.contains(name)) continue;
        const rows = await req(old.transaction(name).objectStore(name).getAll());
        if (rows.length) await bulkPut(name, rows);
      }
    } finally { old.close(); }
    return true;
  }

  return { getAll, get, put, bulkPut, del, bulkDel, clear, exportAll, importAll, migrateLegacy };
})();

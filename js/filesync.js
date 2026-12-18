// Auto-save: keeps a JSON file on disk in step with the app's data (Chrome and Edge only).
// The user picks the file once; after that every change is written to it a moment later.
// The file is an ordinary full backup, so "Restore from backup" reads it on any browser.
window.App = window.App || {};

App.fileSync = (function () {
  const db = App.db;
  const KEY = 'local:fileSync'; // { handle, lastSaved } — stays in this browser, never in backups
  const DELAY = 2000; // ms to wait after a change, so a burst of changes is written once
  const supported = typeof window.showSaveFilePicker === 'function';

  // status: 'off' (no file), 'on' (writing), 'paused' (the browser needs the user's OK again), 'error'
  let state = { supported, status: 'off', name: '', lastSaved: 0, error: '', saving: false };
  let handle = null;
  let timer = null, writing = null, again = false;
  const subs = new Set();
  const set = (patch) => { state = { ...state, ...patch }; for (const fn of subs) fn(state); };
  function subscribe(fn) { subs.add(fn); fn(state); return () => subs.delete(fn); }

  async function remember() { await db.put('kv', { key: KEY, value: { handle, lastSaved: state.lastSaved } }); }

  async function init() {
    if (!supported) return;
    db.onChange(schedule);
    const rec = (await db.get('kv', KEY))?.value;
    if (!rec || !rec.handle) return;
    handle = rec.handle;
    set({ name: handle.name, lastSaved: rec.lastSaved || 0 });
    let perm = 'prompt';
    try { perm = await handle.queryPermission({ mode: 'readwrite' }); } catch (e) { /* treated as paused */ }
    if (perm === 'granted') { set({ status: 'on' }); schedule(); }
    else set({ status: 'paused' });
  }

  function schedule() {
    if (state.status !== 'on') return;
    clearTimeout(timer);
    timer = setTimeout(() => { save().catch(() => {}); }, DELAY);
  }

  // Writes the whole backup now. Resolves true on success; a write already running is followed by one more.
  async function save() {
    clearTimeout(timer);
    if (!handle || state.status !== 'on') return false;
    if (writing) { again = true; return writing; }
    writing = (async () => {
      set({ saving: true });
      try {
        const data = await db.exportAll();
        const w = await handle.createWritable();
        await w.write(JSON.stringify(data, null, 2));
        await w.close();
        set({ lastSaved: Date.now(), error: '' });
        await remember();
        return true;
      } catch (e) {
        console.error('Auto-save failed:', e);
        if (e && e.name === 'NotAllowedError') set({ status: 'paused' });
        else if (e && e.name === 'NotFoundError') set({ status: 'error', error: `The file ${state.name} was moved or deleted. Choose a file again.` });
        else set({ status: 'error', error: `Couldn't write ${state.name}: ${(e && e.message) || e}` });
        return false;
      } finally {
        set({ saving: false });
      }
    })();
    try { return await writing; }
    finally {
      writing = null;
      if (again) { again = false; schedule(); }
    }
  }

  // Step 1 of connecting: the user picks a file. Returns { handle, existing }, where existing is the
  // backup already in that file (if it holds one), so the page can ask whether to load or overwrite it.
  async function pick() {
    const h = await window.showSaveFilePicker({
      suggestedName: 'adaptive-history.json',
      types: [{ description: 'Adaptive history (JSON)', accept: { 'application/json': ['.json'] } }],
    });
    let existing = null;
    try {
      const text = await (await h.getFile()).text();
      const data = text.trim() ? JSON.parse(text) : null;
      if (db.isBackup(data)) existing = data;
    } catch (e) { /* empty or not JSON: nothing to keep */ }
    return { handle: h, existing };
  }

  // Step 2: start auto-saving to the picked file. With load, the file's backup replaces this browser's data first.
  async function attach(h, { load } = {}) {
    if (load) {
      set({ status: 'off' }); // don't write while the import runs
      await db.importAll(load);
    }
    handle = h;
    set({ status: 'on', name: h.name, error: '' });
    await remember();
    return save();
  }

  // After a browser restart the permission may lapse; asking again needs a click.
  async function resume() {
    if (!handle) return false;
    let perm = 'denied';
    try { perm = await handle.requestPermission({ mode: 'readwrite' }); } catch (e) { /* stays paused */ }
    if (perm !== 'granted') return false;
    set({ status: 'on', error: '' });
    return save();
  }

  async function disconnect() {
    clearTimeout(timer);
    handle = null;
    set({ status: 'off', name: '', lastSaved: 0, error: '' });
    await db.del('kv', KEY);
  }

  return { supported, init, subscribe, get: () => state, save, pick, attach, resume, disconnect };
})();

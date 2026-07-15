/* ==========================================================================
   MERIDIAN — sync.js
   Optional cross-device sync + OMI auto-capture, via a self-hosted bridge
   (see bridge/worker.js and SETUP-OMI.md). Two channels over one Worker:
     • Inbox (append-only): the bridge turns your OMI conversations into
       tasks/events/notes; this app pulls & merges them. Never overwrites.
     • State mirror (last-write-wins): this app pushes a slice of your data
       so your other devices can adopt it. Device-local settings never sync.
   All auth is the shared secret in the URL path — keep the bridge URL private.
   ========================================================================== */

const Sync = (() => {
  const U = Utils;
  const SLICE = ['tasks', 'events', 'notes', 'habits', 'lists', 'folders', 'focusSessions', 'journal', 'reviewChecks'];
  let timer = null, pulling = false, applyingRemote = false, pushT = null;

  const cfg = () => (Store.state.settings.sync = Store.state.settings.sync
    || { enabled: false, url: '', key: '', rev: 0, seen: {}, localTouchedAt: 0, lastPullAt: 0 });
  const base = () => (cfg().url || '').replace(/\/+$/, '');
  const enabled = () => !!(cfg().enabled && base() && cfg().key);
  const webhookURL = () => (base() && cfg().key) ? `${base()}/omi/${cfg().key}` : '';

  const api = async (path, opts = {}) => {
    if (!base()) throw new Error('No bridge URL set');
    const res = await fetch(base() + path, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
    if (!res.ok) throw new Error('Bridge ' + res.status);
    const txt = await res.text();
    return txt ? JSON.parse(txt) : null;
  };
  const test = () => api('/health');

  const sliceData = () => { const o = {}; SLICE.forEach(k => o[k] = Store.state[k]); return o; };

  // merge append-only inbox items produced by the bridge from OMI conversations
  const mergeInbox = (items) => {
    const c = cfg(); c.seen = c.seen || {};
    let n = 0;
    for (const it of (items || [])) {
      if (!it || !it.rid || c.seen[it.rid]) continue;
      c.seen[it.rid] = 1;
      try {
        if (it.type === 'task' && it.data?.title) {
          Store.addTask({ title: it.data.title, due: it.data.due || null, time: it.data.time || null,
            priority: [1, 2, 3, 4].includes(it.data.priority) ? it.data.priority : 4,
            notes: it.data.notes || '', tags: ['omi'] });
        } else if (it.type === 'event' && it.data?.title) {
          Store.addEvent({ title: it.data.title, date: it.data.date || U.todayISO(), start: it.data.start || null,
            end: it.data.end || null, location: it.data.location || '', category: 'teal' });
        } else if (it.type === 'note' && it.data?.title) {
          Store.addNote({ title: it.data.title, body: it.data.body || '', tags: ['omi'] });
        }
        n++;
      } catch (e) { /* skip malformed item */ }
    }
    const keys = Object.keys(c.seen);
    if (keys.length > 800) keys.slice(0, keys.length - 800).forEach(k => delete c.seen[k]);
    return n;
  };

  const pull = async ({ silent = true } = {}) => {
    if (!enabled() || pulling) return;
    pulling = true;
    try {
      const c = cfg();
      const data = await api(`/pull/${c.key}?since=${c.rev || 0}`);
      let added = 0;
      if (data && data.inbox && data.inbox.length) {
        added = mergeInbox(data.inbox);                       // addX() emits → renders + schedules a push (wanted)
        try { await api(`/ack/${c.key}`, { method: 'POST', body: JSON.stringify({ ids: data.inbox.map(i => i.rid) }) }); } catch (e) {}
      }
      // adopt a newer sibling-device state — but never clobber our own unsynced edits
      if (data && data.state && data.rev != null && (data.updatedAt || 0) > (c.localTouchedAt || 0)) {
        applyingRemote = true;
        SLICE.forEach(k => { if (data.state[k] != null) Store.state[k] = data.state[k]; });
        c.rev = data.rev;
        c.localTouchedAt = data.updatedAt;                    // prevents re-adopt / push-back loop
        Store.emit('*');
        applyingRemote = false;
      } else if (data && data.rev != null) {
        c.rev = data.rev;
      }
      c.lastPullAt = Date.now();
      Store.persistNow();
      if (added) UI.toast(`${U.plural(added, 'item')} from OMI added ✨`, { icon: 'sparkle', ms: 4200 });
      else if (!silent) UI.toast('Synced ✓', { icon: 'check' });
    } catch (e) {
      if (!silent) UI.toast('Sync failed: ' + e.message, { icon: 'alert', ms: 5000 });
    } finally {
      pulling = false;
    }
  };

  const push = () => {
    if (!enabled()) return;
    clearTimeout(pushT);
    pushT = setTimeout(async () => {
      try {
        const c = cfg();
        const r = await api(`/push/${c.key}`, { method: 'POST', body: JSON.stringify({ data: sliceData(), updatedAt: Date.now() }) });
        if (r && r.rev != null) { c.rev = r.rev; Store.persistNow(); }
      } catch (e) { /* silent; next change retries */ }
    }, 3000);
  };

  // called for every store mutation (registered in app.js)
  const onChange = (what) => {
    if (applyingRemote || !enabled()) return;
    if (['tasks', 'events', 'notes', 'habits', 'lists', 'folders', 'focus', 'journal', 'review', '*'].includes(what)) {
      cfg().localTouchedAt = Date.now();
      push();
    }
  };

  const start = () => { stop(); if (!enabled()) return; pull({ silent: true }); timer = setInterval(() => pull({ silent: true }), 60000); };
  const stop = () => { if (timer) clearInterval(timer); timer = null; };

  return { start, stop, pull, push, test, webhookURL, enabled, onChange };
})();

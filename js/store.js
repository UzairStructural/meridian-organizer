/* ==========================================================================
   MERIDIAN — store.js
   Local-first state: persistence, CRUD, queries, undo, seed data.
   ========================================================================== */

const Store = (() => {
  const KEY = 'meridian.v1';
  const U = Utils;

  /* ---------- default state ---------- */
  const defaults = () => ({
    version: 1,
    settings: {
      name: '',
      theme: 'light',            // light | dark | auto
      accent: 'indigo',
      weekStart: 1,              // 0 Sun, 1 Mon
      workStart: '09:00',
      workEnd: '18:00',
      notifications: true,
      soundOn: true,
      apiKey: '',
      aiModel: 'claude-sonnet-5',
      onboarded: false,
      sampleData: false,
      weather: null,             // {lat, lon, label}
      sync: { enabled: false, url: '', key: '', rev: 0, seen: {}, localTouchedAt: 0, lastPullAt: 0 },
    },
    lists: [],
    tasks: [],
    events: [],
    folders: [],
    notes: [],
    habits: [],
    focusSessions: [],           // {id, date, minutes, taskId, label, endedAt}
    journal: {},                 // date -> {mood, reflection}
    notifs: [],                  // {id, title, text, ts, read, icon}
    aiChat: [],                  // {role, content, actions?}
    dismissed: {},               // suggestionKey -> ts
    reviewChecks: {},            // weekISO -> {stepKey: true}
    ui: { view: 'dashboard', calMode: 'month', calDate: U.todayISO(), taskView: 'list', taskFilter: 'today', noteId: null, folderId: 'all', aiOpen: false },
  });

  let state = defaults();
  const listeners = new Set();
  let undoSnapshot = null;

  /* ---------- persistence ---------- */
  let persistWarned = false;
  const persistNow = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); persistWarned = false; }
    catch (e) {
      console.error('persist failed', e);
      if (!persistWarned && typeof UI !== 'undefined') {
        persistWarned = true;
        UI.toast('Storage is full — changes are not being saved. Export a backup and clear old data.', { icon: 'alert', ms: 8000 });
      }
    }
  };
  const persist = U.debounce(persistNow, 250);

  // coerce loaded/imported data into a render-safe shape (guards against
  // old-schema backups and foreign JSON bricking every view)
  const normalize = () => {
    const arr = (x) => Array.isArray(x) ? x : [];
    state.lists = arr(state.lists).filter(x => x && x.id && typeof x.name === 'string');
    state.folders = arr(state.folders).filter(x => x && x.id && typeof x.name === 'string');
    state.tasks = arr(state.tasks).filter(x => x && x.id && typeof x.title === 'string').map(t => Object.assign({
      notes: '', listId: null, due: null, time: null, evening: false, priority: 4, tags: [], est: null,
      recurrence: 'none', subtasks: [], completed: false, completedAt: null, createdAt: Date.now(), order: 0, reminded: false,
    }, t, {
      tags: arr(t.tags).map(String),
      subtasks: arr(t.subtasks).filter(st => st && typeof st.title === 'string'),
      priority: [1, 2, 3, 4].includes(t.priority) ? t.priority : 4,
    }));
    state.events = arr(state.events).filter(x => x && x.id && typeof x.title === 'string' && typeof x.date === 'string')
      .map(e => Object.assign({ start: null, end: null, category: 'sky', location: '', notes: '', reminder: null, recurrence: 'none' }, e));
    state.notes = arr(state.notes).filter(x => x && x.id).map(n => Object.assign(
      { folderId: null, tags: [], pinned: false, createdAt: Date.now(), updatedAt: Date.now() }, n,
      { title: String(n.title || 'Untitled'), body: String(n.body || ''), tags: arr(n.tags).map(String) }));
    state.habits = arr(state.habits).filter(x => x && x.id && typeof x.name === 'string').map(h => {
      const days = arr(h.days).filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
      return Object.assign({ emoji: '✅', color: 'grass' }, h, {
        days: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
        history: (h.history && typeof h.history === 'object' && !Array.isArray(h.history)) ? h.history : {},
      });
    });
    state.focusSessions = arr(state.focusSessions).filter(x => x && typeof x.minutes === 'number');
    state.notifs = arr(state.notifs);
    state.aiChat = arr(state.aiChat).filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string');
    ['journal', 'dismissed', 'reviewChecks'].forEach(k => {
      if (!state[k] || typeof state[k] !== 'object' || Array.isArray(state[k])) state[k] = {};
    });
  };

  const load = () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const data = JSON.parse(raw);
        state = Object.assign(defaults(), data);
        state.settings = Object.assign(defaults().settings, data.settings || {});
        state.ui = Object.assign(defaults().ui, data.ui || {});
        normalize();
      }
    } catch (e) { console.error('load failed', e); }
  };

  const emit = (what = '*') => {
    persist();
    listeners.forEach(fn => { try { fn(what); } catch (e) { console.error(e); } });
  };
  const on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

  /* ---------- undo ---------- */
  const snapshot = () => { undoSnapshot = JSON.stringify({ tasks: state.tasks, events: state.events, notes: state.notes, habits: state.habits, lists: state.lists, folders: state.folders }); };
  const undo = () => {
    if (!undoSnapshot) return false;
    Object.assign(state, JSON.parse(undoSnapshot));
    undoSnapshot = null;
    emit('*');
    return true;
  };

  /* ---------- lists ---------- */
  const addList = (data) => {
    const list = { id: U.uid(), name: data.name || 'New list', color: data.color || 'sky', order: state.lists.length };
    state.lists.push(list); emit('lists'); return list;
  };
  const updateList = (id, patch) => { const l = state.lists.find(x => x.id === id); if (l) { Object.assign(l, patch); emit('lists'); } return l; };
  const deleteList = (id) => {
    snapshot();
    state.lists = state.lists.filter(l => l.id !== id);
    state.tasks.forEach(t => { if (t.listId === id) t.listId = null; });
    emit('lists');
  };
  const getList = (id) => state.lists.find(l => l.id === id);

  /* ---------- tasks ---------- */
  const addTask = (data) => {
    const task = {
      id: U.uid(),
      title: (data.title || 'Untitled task').trim(),
      notes: data.notes || '',
      listId: data.listId || null,
      due: data.due || null,           // 'YYYY-MM-DD'
      time: data.time || null,         // 'HH:MM'
      evening: !!data.evening,
      priority: data.priority || 4,    // 1 high … 4 none
      tags: data.tags || [],
      est: data.est || null,           // minutes
      recurrence: data.recurrence || 'none', // none|daily|weekdays|weekly|monthly
      subtasks: data.subtasks || [],   // {id, title, done}
      completed: false,
      completedAt: null,
      createdAt: Date.now(),
      order: state.tasks.length,
      reminded: false,
    };
    state.tasks.push(task); emit('tasks'); return task;
  };
  const updateTask = (id, patch) => {
    const t = state.tasks.find(x => x.id === id);
    if (t) {
      Object.assign(t, patch);
      // a new date/time re-arms the reminder — unless the caller set it explicitly
      if ((patch.due !== undefined || patch.time !== undefined) && patch.reminded === undefined) t.reminded = false;
      emit('tasks');
    }
    return t;
  };
  const toggleTask = (id) => {
    const t = state.tasks.find(x => x.id === id);
    if (!t) return null;
    t.completed = !t.completed;
    t.completedAt = t.completed ? Date.now() : null;
    // recurring: spawn next occurrence on completion
    if (t.completed && t.recurrence && t.recurrence !== 'none' && t.due) {
      let next = t.due;
      const d = U.fromISODate(t.due);
      if (t.recurrence === 'daily') next = U.addDaysISO(t.due, 1);
      else if (t.recurrence === 'weekly') next = U.addDaysISO(t.due, 7);
      else if (t.recurrence === 'weekdays') {
        next = U.addDaysISO(t.due, 1);
        while ([0, 6].includes(U.fromISODate(next).getDay())) next = U.addDaysISO(next, 1);
      } else if (t.recurrence === 'monthly') {
        // clamp to the target month's last day (Jan 31 -> Feb 28, not Mar 3)
        const y = d.getFullYear(), m = d.getMonth() + 1;
        const lastDay = new Date(y, m + 1, 0).getDate();
        next = U.toISODate(new Date(y, m, Math.min(d.getDate(), lastDay)));
      }
      // re-completing after an un-complete must not spawn a second copy
      const dup = state.tasks.find(x => !x.completed && x.title === t.title && x.recurrence === t.recurrence && x.due === next);
      if (!dup) {
        const spawned = addTask({ ...t, due: next, subtasks: t.subtasks.map(s => ({ ...s, done: false })), title: t.title });
        if (t._sample) spawned._sample = true;
      }
    }
    emit('tasks');
    return t;
  };
  const deleteTask = (id) => { snapshot(); state.tasks = state.tasks.filter(t => t.id !== id); emit('tasks'); };
  const getTask = (id) => state.tasks.find(t => t.id === id);

  const openTasks = () => state.tasks.filter(t => !t.completed);
  const overdueTasks = () => openTasks().filter(t => t.due && U.isPastDate(t.due)).sort((a, b) => (a.due || '').localeCompare(b.due || '') || a.priority - b.priority);
  const tasksForDate = (iso) => openTasks().filter(t => t.due === iso).sort((a, b) => a.priority - b.priority || (a.time || '99').localeCompare(b.time || '99'));
  const todayTasks = () => tasksForDate(U.todayISO());
  const upcomingTasks = (days = 7) => {
    const t0 = U.todayISO();
    const out = [];
    for (let i = 1; i <= days; i++) out.push({ date: U.addDaysISO(t0, i), tasks: tasksForDate(U.addDaysISO(t0, i)) });
    return out;
  };
  const completedToday = () => state.tasks.filter(t => t.completed && t.completedAt && U.toISODate(new Date(t.completedAt)) === U.todayISO());

  /* ---------- events ---------- */
  const addEvent = (data) => {
    const ev = {
      id: U.uid(),
      title: (data.title || 'Untitled event').trim(),
      date: data.date || U.todayISO(),
      start: data.start || null,       // 'HH:MM' | null = all-day
      end: data.end || null,
      category: data.category || 'sky',
      location: data.location || '',
      notes: data.notes || '',
      reminder: data.reminder ?? 10,   // minutes before, null = none
      recurrence: data.recurrence || 'none', // none|daily|weekly|monthly
      createdAt: Date.now(),
      isBlock: !!data.isBlock,         // time block created from a task
      taskId: data.taskId || null,
    };
    state.events.push(ev); emit('events'); return ev;
  };
  const updateEvent = (id, patch) => { const e = state.events.find(x => x.id === id); if (e) { Object.assign(e, patch); emit('events'); } return e; };
  const deleteEvent = (id) => { snapshot(); state.events = state.events.filter(e => e.id !== id); emit('events'); };
  const getEvent = (id) => state.events.find(e => e.id === id);

  // expand recurrence for a specific date; returns instances (original object refs + flag)
  const eventsForDate = (iso) => {
    const day = U.fromISODate(iso);
    const out = [];
    for (const e of state.events) {
      if (e.date === iso) { out.push(e); continue; }
      if (!e.recurrence || e.recurrence === 'none' || e.date > iso) continue;
      const start = U.fromISODate(e.date);
      if (e.recurrence === 'daily') out.push({ ...e, date: iso, _recur: true });
      else if (e.recurrence === 'weekly' && start.getDay() === day.getDay()) out.push({ ...e, date: iso, _recur: true });
      else if (e.recurrence === 'monthly' && start.getDate() === day.getDate()) out.push({ ...e, date: iso, _recur: true });
    }
    return out.sort((a, b) => (a.start || '00:00').localeCompare(b.start || '00:00'));
  };

  // free slots today between working hours, given events
  const freeSlots = (iso, minMinutes = 25) => {
    const s = state.settings;
    let cursor = Math.max(U.hmToMin(s.workStart), iso === U.todayISO() ? U.hmToMin(U.nowHM()) + 5 : 0);
    const dayEnd = U.hmToMin(s.workEnd);
    const busy = eventsForDate(iso)
      .filter(e => e.start)
      .map(e => [U.hmToMin(e.start), e.end ? U.hmToMin(e.end) : U.hmToMin(e.start) + 60])
      .sort((a, b) => a[0] - b[0]);
    const slots = [];
    for (const [bs, be] of busy) {
      if (cursor >= dayEnd) break;
      const gapEnd = Math.min(bs, dayEnd);
      if (gapEnd - cursor >= minMinutes) slots.push([cursor, gapEnd]);
      cursor = Math.max(cursor, be);
    }
    if (dayEnd - cursor >= minMinutes) slots.push([cursor, dayEnd]);
    return slots; // [startMin, endMin][]
  };

  /* ---------- notes ---------- */
  const addFolder = (name) => { const f = { id: U.uid(), name }; state.folders.push(f); emit('notes'); return f; };
  const deleteFolder = (id) => {
    snapshot();
    state.folders = state.folders.filter(f => f.id !== id);
    state.notes.forEach(n => { if (n.folderId === id) n.folderId = null; });
    emit('notes');
  };
  const addNote = (data = {}) => {
    const note = {
      id: U.uid(),
      title: data.title || 'Untitled',
      body: data.body || '',
      folderId: data.folderId || null,
      tags: data.tags || [],
      pinned: !!data.pinned,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    state.notes.push(note); emit('notes'); return note;
  };
  const updateNote = (id, patch) => {
    const n = state.notes.find(x => x.id === id);
    if (n) { Object.assign(n, patch, { updatedAt: Date.now() }); emit('notes'); }
    return n;
  };
  const deleteNote = (id) => { snapshot(); state.notes = state.notes.filter(n => n.id !== id); emit('notes'); };
  const getNote = (id) => state.notes.find(n => n.id === id);
  const findNoteByTitle = (title) => state.notes.find(n => n.title.toLowerCase() === title.toLowerCase());

  const dailyNote = () => {
    const title = U.todayISO();
    let n = findNoteByTitle(title);
    if (!n) {
      n = addNote({
        title,
        body: `# ${U.fmtDateLong(title)}\n\n## Focus\n- [ ] \n\n## Notes\n\n\n## Gratitude\n- `,
        tags: ['daily'],
      });
    }
    return n;
  };

  /* ---------- habits ---------- */
  const addHabit = (data) => {
    const h = {
      id: U.uid(),
      name: data.name || 'New habit',
      emoji: data.emoji || '✅',
      color: data.color || 'grass',
      days: data.days || [0, 1, 2, 3, 4, 5, 6],  // scheduled weekdays
      history: {},                                  // date -> 'done' | 'skip'
      createdAt: Date.now(),
    };
    state.habits.push(h); emit('habits'); return h;
  };
  const updateHabit = (id, patch) => { const h = state.habits.find(x => x.id === id); if (h) { Object.assign(h, patch); emit('habits'); } return h; };
  const deleteHabit = (id) => { snapshot(); state.habits = state.habits.filter(h => h.id !== id); emit('habits'); };
  const cycleHabit = (id, iso) => {
    const h = state.habits.find(x => x.id === id);
    if (!h) return;
    const cur = h.history[iso];
    if (!cur) h.history[iso] = 'done';
    else if (cur === 'done') h.history[iso] = 'skip';
    else delete h.history[iso];
    emit('habits');
    return h.history[iso];
  };
  // streak: consecutive scheduled days done (skip = freeze, doesn't break)
  const habitStreak = (h) => {
    let streak = 0;
    let iso = U.todayISO();
    // today doesn't break the streak if not yet done
    if (h.history[iso] !== 'done') iso = U.addDaysISO(iso, -1);
    for (let i = 0; i < 730; i++) {
      const dow = U.fromISODate(iso).getDay();
      const scheduled = h.days.includes(dow);
      const v = h.history[iso];
      if (scheduled) {
        if (v === 'done') streak++;
        else if (v === 'skip') { /* freeze */ }
        else break;
      }
      iso = U.addDaysISO(iso, -1);
    }
    return streak;
  };

  /* ---------- focus ---------- */
  const logFocus = (minutes, taskId, label) => {
    const s = { id: U.uid(), date: U.todayISO(), minutes: Math.round(minutes), taskId: taskId || null, label: label || '', endedAt: Date.now() };
    state.focusSessions.push(s); emit('focus'); return s;
  };
  const focusMinutes = (iso) => state.focusSessions.filter(s => s.date === iso).reduce((a, s) => a + s.minutes, 0);

  /* ---------- journal / mood ---------- */
  const setJournal = (iso, patch) => {
    state.journal[iso] = Object.assign(state.journal[iso] || {}, patch);
    emit('journal');
  };

  /* ---------- notifications ---------- */
  const pushNotif = (title, text, iconName = 'bell') => {
    state.notifs.unshift({ id: U.uid(), title, text, ts: Date.now(), read: false, icon: iconName });
    state.notifs = state.notifs.slice(0, 60);
    emit('notifs');
  };
  const markNotifsRead = () => { state.notifs.forEach(n => n.read = true); emit('notifs'); };

  /* ---------- suggestions dismissal ---------- */
  const dismissSuggestion = (key) => { state.dismissed[key] = Date.now(); emit('suggest'); };

  /* ---------- settings / ui ---------- */
  const setSetting = (k, v) => { state.settings[k] = v; emit('settings'); };
  const setUI = (k, v) => { state.ui[k] = v; persist(); };

  /* ---------- stats ---------- */
  const completionsByDay = (days = 7) => {
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
      const iso = U.addDaysISO(U.todayISO(), -i);
      const count = state.tasks.filter(t => t.completed && t.completedAt && U.toISODate(new Date(t.completedAt)) === iso).length;
      out.push({ date: iso, count });
    }
    return out;
  };
  const focusByDay = (days = 7) => {
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
      const iso = U.addDaysISO(U.todayISO(), -i);
      out.push({ date: iso, minutes: focusMinutes(iso) });
    }
    return out;
  };

  /* ---------- export / import ---------- */
  const exportJSON = () => JSON.stringify(state, null, 2);
  const importJSON = (json) => {
    const data = JSON.parse(json);
    if (!data || typeof data !== 'object' || !Array.isArray(data.tasks)) throw new Error('Not a valid Meridian backup file.');
    state = Object.assign(defaults(), data);
    state.settings = Object.assign(defaults().settings, data.settings || {});
    state.ui = Object.assign(defaults().ui, data.ui || {});
    normalize();
    persistNow();
    emit('*');
  };
  const exportICS = () => {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Meridian//Organizer//EN'];
    const dt = (iso, hm) => iso.replace(/-/g, '') + (hm ? 'T' + hm.replace(':', '') + '00' : '');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    for (const e of state.events) {
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + e.id + '@meridian.local');
      lines.push('DTSTAMP:' + stamp);
      lines.push('SUMMARY:' + String(e.title).replace(/[\n,;]/g, ' '));
      if (e.start) {
        lines.push('DTSTART:' + dt(e.date, e.start));
        lines.push('DTEND:' + dt(e.date, e.end || e.start));
      } else {
        lines.push('DTSTART;VALUE=DATE:' + dt(e.date));
      }
      if (e.location) lines.push('LOCATION:' + String(e.location).replace(/[\n,;]/g, ' '));
      if (e.recurrence === 'daily') lines.push('RRULE:FREQ=DAILY');
      if (e.recurrence === 'weekly') lines.push('RRULE:FREQ=WEEKLY');
      if (e.recurrence === 'monthly') lines.push('RRULE:FREQ=MONTHLY');
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  };

  const resetAll = () => { state = defaults(); persistNow(); emit('*'); };
  const clearSampleData = () => {
    snapshot();
    state.tasks = state.tasks.filter(t => !t._sample);
    state.events = state.events.filter(e => !e._sample);
    state.notes = state.notes.filter(n => !n._sample);
    state.habits = state.habits.filter(h => !h._sample);
    state.lists = state.lists.filter(l => !l._sample);
    state.folders = state.folders.filter(f => !f._sample);
    state.settings.sampleData = false;
    emit('*');
  };

  /* ---------- seed ---------- */
  const seed = () => {
    const t = U.todayISO();
    const mk = (o) => Object.assign(o, { _sample: true });

    const lWork = addList(mk({ name: 'Work', color: 'sky' }));
    const lPersonal = addList(mk({ name: 'Personal', color: 'violet' }));
    const lErrands = addList(mk({ name: 'Errands', color: 'amber' }));
    state.lists.forEach(l => l._sample = true);

    const fIdeas = addFolder('Ideas'); fIdeas._sample = true;
    const fMeetings = addFolder('Meetings'); fMeetings._sample = true;

    // tasks
    Object.assign(addTask({ title: 'Prepare quarterly review deck', listId: lWork.id, due: t, time: '11:00', priority: 1, tags: ['presentation'], est: 90, subtasks: [{ id: U.uid(), title: 'Gather metrics', done: true }, { id: U.uid(), title: 'Draft slides', done: false }, { id: U.uid(), title: 'Rehearse', done: false }] }), { _sample: true });
    Object.assign(addTask({ title: 'Reply to Sarah about the offsite', listId: lWork.id, due: t, priority: 2, est: 15 }), { _sample: true });
    Object.assign(addTask({ title: 'Book dentist appointment', listId: lPersonal.id, due: U.addDaysISO(t, 1), priority: 3, est: 10 }), { _sample: true });
    Object.assign(addTask({ title: 'Water the plants', listId: lPersonal.id, due: t, evening: true, recurrence: 'weekly', est: 10 }), { _sample: true });
    Object.assign(addTask({ title: 'Pick up dry cleaning', listId: lErrands.id, due: U.addDaysISO(t, 2), tags: ['downtown'], est: 20 }), { _sample: true });
    Object.assign(addTask({ title: 'Review investment portfolio', listId: lPersonal.id, due: U.addDaysISO(t, -1), priority: 2, est: 45 }), { _sample: true });
    Object.assign(addTask({ title: 'Plan weekend hiking trip', listId: lPersonal.id, due: U.addDaysISO(t, 4), tags: ['outdoors'], est: 30 }), { _sample: true });
    Object.assign(addTask({ title: 'Read 20 pages of current book', due: t, evening: true, recurrence: 'daily', est: 30, tags: ['reading'] }), { _sample: true });

    // events
    Object.assign(addEvent({ title: 'Team standup', date: t, start: '09:30', end: '09:45', category: 'sky', recurrence: 'daily', reminder: 5 }), { _sample: true });
    Object.assign(addEvent({ title: 'Design review', date: t, start: '14:00', end: '15:00', category: 'violet', location: 'Zoom', reminder: 10 }), { _sample: true });
    Object.assign(addEvent({ title: 'Gym session', date: U.addDaysISO(t, 1), start: '07:00', end: '08:00', category: 'grass', recurrence: 'weekly', reminder: 15 }), { _sample: true });
    Object.assign(addEvent({ title: 'Dinner with Alex', date: U.addDaysISO(t, 2), start: '19:00', end: '21:00', category: 'rose', location: 'Nori Kitchen' }), { _sample: true });
    Object.assign(addEvent({ title: 'Product launch', date: U.addDaysISO(t, 5), category: 'coral' }), { _sample: true });

    // notes
    Object.assign(addNote({
      title: 'Welcome to Meridian',
      folderId: null, pinned: true, tags: ['guide'],
      body: `# Welcome to Meridian 🌅\n\nYour day, beautifully organized. Here's a quick tour:\n\n## The essentials\n- **Today** — your agenda, tasks and suggestions in one calm place\n- **Calendar** — month, week and day views. Click any slot to add an event\n- **Tasks** — lists, priorities, tags, subtasks. Try the board and matrix views\n- **Notes** — markdown notes with [[wiki links]], folders and pinning\n- **Habits** — forgiving streaks: skipped days freeze, not break\n- **Focus** — pomodoro timer that logs deep work to your stats\n\n## Superpowers\n- Press \`Ctrl+K\` anywhere for the command palette\n- Press \`N\` for quick add — try typing *"Call mom tomorrow 6pm #family !high"*\n- Press \`?\` to see every keyboard shortcut\n- Open the **AI assistant** (sparkle icon) and ask it to plan your day\n\n## Make it yours\n- Pick an accent color and theme in **Settings**\n- Add your Claude API key to unlock the full AI assistant\n- Your data lives in your browser — export a backup anytime\n\n> Tip: this sample content can be removed in Settings → Data.`,
    }), { _sample: true });
    Object.assign(addNote({ title: 'Gift ideas', folderId: fIdeas.id, tags: ['family'], body: '## Mom\n- Ceramic planter\n- Weekend spa voucher\n\n## Alex\n- [ ] Vinyl record — check the new pressing\n- [ ] Coffee subscription' }), { _sample: true });
    Object.assign(addNote({ title: 'Product sync — notes', folderId: fMeetings.id, tags: ['work'], body: '# Product sync\n\n**Attendees:** Sarah, Dev, me\n\n## Decisions\n- Ship onboarding v2 next sprint\n- Defer billing migration\n\n## Action items\n- [ ] Send recap to team\n- [ ] File tickets for onboarding polish' }), { _sample: true });

    // habits
    Object.assign(addHabit({ name: 'Morning stretch', emoji: '🧘', color: 'teal', days: [1, 2, 3, 4, 5] }), { _sample: true });
    Object.assign(addHabit({ name: 'Drink 2L water', emoji: '💧', color: 'sky', days: [0, 1, 2, 3, 4, 5, 6] }), { _sample: true });
    Object.assign(addHabit({ name: 'Read', emoji: '📖', color: 'amber', days: [0, 1, 2, 3, 4, 5, 6] }), { _sample: true });
    Object.assign(addHabit({ name: 'No screens after 10pm', emoji: '🌙', color: 'violet', days: [0, 1, 2, 3, 4] }), { _sample: true });

    // give habits believable history (deterministic pattern, denser recently)
    state.habits.forEach((h, hi) => {
      for (let i = 1; i <= 60; i++) {
        const iso = U.addDaysISO(t, -i);
        const dow = U.fromISODate(iso).getDay();
        if (!h.days.includes(dow)) continue;
        const x = (i * 7 + hi * 13) % 10;
        if (i <= 6) { if (x < 9) h.history[iso] = 'done'; }
        else if (x < 7) h.history[iso] = 'done';
        else if (x === 7) h.history[iso] = 'skip';
      }
    });

    // focus history
    for (let i = 1; i <= 10; i++) {
      const iso = U.addDaysISO(t, -i);
      const x = (i * 17) % 4;
      if (x > 0) state.focusSessions.push({ id: U.uid(), date: iso, minutes: 25 * x, taskId: null, label: 'Deep work', endedAt: Date.now() - i * U.DAY_MS });
    }

    // completed tasks history for stats
    for (let i = 1; i <= 7; i++) {
      const iso = U.addDaysISO(t, -i);
      const n = (i * 3) % 4 + 1;
      for (let k = 0; k < n; k++) {
        const task = addTask({ title: `Completed sample ${i}.${k}`, listId: [lWork.id, lPersonal.id, lErrands.id][k % 3] });
        task._sample = true;
        task.completed = true;
        task.completedAt = U.fromISODate(iso).getTime() + 12 * 3600000;
      }
    }

    state.settings.sampleData = true;
    persistNow();
  };

  /* ---------- init ---------- */
  const init = () => {
    load();
    if (!state.settings.onboarded && state.tasks.length === 0) seed();
  };

  return {
    get state() { return state; },
    init, on, emit, persistNow, undo, snapshot,
    addList, updateList, deleteList, getList,
    addTask, updateTask, toggleTask, deleteTask, getTask,
    openTasks, overdueTasks, tasksForDate, todayTasks, upcomingTasks, completedToday,
    addEvent, updateEvent, deleteEvent, getEvent, eventsForDate, freeSlots,
    addFolder, deleteFolder, addNote, updateNote, deleteNote, getNote, findNoteByTitle, dailyNote,
    addHabit, updateHabit, deleteHabit, cycleHabit, habitStreak,
    logFocus, focusMinutes,
    setJournal,
    pushNotif, markNotifsRead,
    dismissSuggestion,
    setSetting, setUI,
    completionsByDay, focusByDay,
    exportJSON, importJSON, exportICS, resetAll, clearSampleData,
  };
})();

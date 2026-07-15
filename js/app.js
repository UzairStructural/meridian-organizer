/* ==========================================================================
   MERIDIAN — app.js
   Bootstrap: navigation, sidebar, topbar, theme engine, keyboard shortcuts,
   reminder loop, tab badge, onboarding.
   ========================================================================== */

const App = (() => {
  const U = Utils;
  const { $, $$ } = UI;

  const VIEWS = {
    dashboard: { title: 'Today', icon: 'home' },
    calendar: { title: 'Calendar', icon: 'calendar' },
    tasks: { title: 'Tasks', icon: 'checkCircle' },
    notes: { title: 'Notes', icon: 'note' },
    habits: { title: 'Habits', icon: 'repeat' },
    focus: { title: 'Focus', icon: 'timer' },
    review: { title: 'Review', icon: 'chart' },
    settings: { title: 'Settings', icon: 'settings' },
  };

  let currentParams = {};

  /* ---------- theme ---------- */
  const applyTheme = () => {
    const s = Store.state.settings;
    const dark = s.theme === 'dark' || (s.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.accent = s.accent || 'indigo';
    const btn = $('#theme-btn');
    if (btn) { btn.innerHTML = U.icon(dark ? 'sun' : 'moon'); }
  };
  const toggleTheme = () => {
    const s = Store.state.settings;
    const dark = document.documentElement.dataset.theme === 'dark';
    Store.setSetting('theme', dark ? 'light' : 'dark');
    applyTheme();
  };

  /* ---------- navigation ---------- */
  const navigate = (view, params = {}) => {
    if (!VIEWS[view]) view = 'dashboard';
    Store.setUI('view', view);
    currentParams = params;
    if (params.filter) Store.setUI('taskFilter', params.filter);
    if (params.noteId) Store.setUI('noteId', params.noteId);
    document.body.classList.remove('sidebar-open-mobile');
    render();
  };

  const rerender = () => render(true);

  const subtitle = () => {
    const v = Store.state.ui.view;
    const t = U.todayISO();
    if (v === 'dashboard') {
      const n = Store.todayTasks().length + Store.overdueTasks().length;
      return n ? `${U.plural(n, 'open task')} · ${U.plural(Store.eventsForDate(t).length, 'event')}` : 'All clear';
    }
    if (v === 'tasks') return `${Store.openTasks().length} open`;
    if (v === 'notes') return `${Store.state.notes.length} notes`;
    if (v === 'habits') return `${Store.state.habits.length} habits`;
    if (v === 'focus') return `${Store.focusMinutes(t)}m today`;
    return '';
  };

  const render = (preserveScroll = false) => {
    let view = Store.state.ui.view || 'dashboard';
    if (!VIEWS[view] || !Views[view]) { view = 'dashboard'; Store.setUI('view', view); }
    $('#view-title').textContent = VIEWS[view].title;
    $('#view-subtitle').textContent = subtitle();
    renderSidebar();
    const el = $('#view');
    const prevScroll = el.scrollTop;
    Views[view].render(el, currentParams);
    currentParams = {};
    el.scrollTop = preserveScroll ? prevScroll : 0;
    updateNotifDot();
    updateTabBadge();
  };

  /* ---------- sidebar ---------- */
  const renderSidebar = () => {
    const s = Store.state;
    const active = s.ui.view;
    const nav = $('#sidebar-nav');
    const counts = {
      dashboard: Store.todayTasks().length + Store.overdueTasks().length,
      tasks: Store.openTasks().length,
    };
    nav.innerHTML = Object.entries(VIEWS).filter(([k]) => k !== 'settings').map(([k, v]) => `
      <button class="sidebar-item ${active === k ? 'active' : ''}" data-nav="${k}">
        <span class="si-icon">${U.icon(v.icon)}</span>
        <span class="si-label">${v.title}</span>
        ${counts[k] ? `<span class="si-count">${counts[k]}</span>` : ''}
      </button>`).join('');
    $$('#sidebar-nav [data-nav]').forEach(b => b.addEventListener('click', () => navigate(b.dataset.nav)));
    $('#nav-settings').classList.toggle('active', active === 'settings');

    const listsBody = $('#sidebar-lists-body');
    listsBody.innerHTML = s.lists.map(l => {
      const n = Store.openTasks().filter(t => t.listId === l.id).length;
      return `
      <button class="sidebar-item ${active === 'tasks' && s.ui.taskFilter === 'list:' + l.id ? 'active' : ''}" data-list="${l.id}">
        <span class="si-dot" style="background:${U.colorVar(l.color)}"></span>
        <span class="si-label">${U.esc(l.name)}</span>
        ${n ? `<span class="si-count">${n}</span>` : ''}
      </button>`;
    }).join('') || `<div style="padding:2px 10px;font-size:12px;color:var(--ink-4)">No lists yet</div>`;
    $$('#sidebar-lists-body [data-list]').forEach(b => b.addEventListener('click', () => {
      Store.setUI('taskFilter', 'list:' + b.dataset.list);
      navigate('tasks');
    }));

    $('#sidebar-date').textContent = U.fmtDateLong(U.todayISO());
  };

  /* ---------- AI panel ---------- */
  const toggleAI = (force) => {
    const panel = $('#ai-panel');
    const open = force !== undefined ? force : panel.hidden;
    panel.hidden = !open;
    Store.setUI('aiOpen', open);
    $('#ai-btn').classList.toggle('active', open);
    if (open) { AI.render(); setTimeout(() => $('#ai-input').focus(), 80); }
  };

  /* ---------- notifications / reminders ---------- */
  const browserNotify = (title, body) => {
    const s = Store.state.settings;
    if (!s.notifications || !('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      try { new Notification(title, { body, icon: undefined }); } catch (e) { /* ignore */ }
    }
  };

  const updateNotifDot = () => {
    const unread = Store.state.notifs.some(n => !n.read);
    $('#notif-dot').hidden = !unread;
  };

  const updateTabBadge = () => {
    if (Views.focus?.isRunning()) return; // focus timer owns the title
    const n = Store.todayTasks().length + Store.overdueTasks().length;
    document.title = n > 0 ? `(${n}) Meridian — Today` : 'Meridian — Your day, beautifully organized';
  };

  // fires every 30s: event reminders + due-task reminders
  const reminderTick = () => {
    const s = Store.state;
    if (!s.settings.notifications) return;
    const t = U.todayISO();
    const nowMin = U.hmToMin(U.nowHM());

    // events with reminder — scan today AND tomorrow so long leads ("1 day before") fire on time
    [0, 1].forEach(offset => {
      const iso = U.addDaysISO(t, offset);
      Store.eventsForDate(iso).forEach(e => {
        if (e.reminder == null || !e.start) return;
        const key = `evt:${e.id}:${iso}`;
        if (s.dismissed[key]) return;
        const minsUntil = offset * 1440 + U.hmToMin(e.start) - nowMin;
        if (minsUntil <= e.reminder && minsUntil > -1) {
          s.dismissed[key] = Date.now();
          const when = minsUntil <= 0 ? 'starting now'
            : minsUntil >= 1440 ? `tomorrow at ${U.fmtTime(e.start)}`
            : minsUntil >= 60 ? `in ${Math.round(minsUntil / 60)}h ${minsUntil % 60 ? (minsUntil % 60) + 'm' : ''}`.trim()
            : `in ${minsUntil} min`;
          Store.pushNotif(e.title, `Event ${when}${e.location ? ' · ' + e.location : ''}`, 'calendar');
          browserNotify(`📅 ${e.title}`, `Starting ${when}${e.location ? ' at ' + e.location : ''}`);
          UI.toast(`📅 ${e.title} — ${when}`, { icon: 'bell', ms: 6000 });
        }
      });
    });

    // timed tasks due now
    Store.todayTasks().forEach(task => {
      if (!task.time || task.reminded) return;
      const dueMin = U.hmToMin(task.time);
      if (nowMin >= dueMin && nowMin < dueMin + 2) {
        Store.updateTask(task.id, { reminded: true });
        Store.pushNotif(task.title, 'Task scheduled for now', 'checkCircle');
        browserNotify(`✓ ${task.title}`, 'Scheduled for now');
        UI.toast(`✓ Time for: ${task.title}`, { icon: 'bell', ms: 6000 });
      }
    });

    updateNotifDot();
    updateTabBadge();
  };

  /* ---------- onboarding ---------- */
  const onboard = () => {
    const feats = [
      ['sunrise', 'Today dashboard', 'Agenda, tasks, habits and smart suggestions in one calm view.'],
      ['calendar', 'Full calendar', 'Month, week & day views. Drag events, click slots, get reminders.'],
      ['sparkle', 'AI assistant', 'Capture in plain language, plan your day, get briefed.'],
      ['command', 'Command palette', 'Ctrl+K searches everything. N adds anything. ? shows shortcuts.'],
    ];
    UI.modal({
      title: '',
      wide: true,
      body: `
        <div class="onboard-hero">
          <svg class="onboard-mark" viewBox="0 0 32 32">
            <circle cx="16" cy="16" r="14" fill="var(--accent)"/>
            <path d="M16 4 A 12 12 0 0 1 16 28" fill="none" stroke="var(--accent-contrast)" stroke-width="2.5" stroke-linecap="round"/>
            <circle cx="16" cy="16" r="3.4" fill="var(--accent-contrast)"/>
          </svg>
          <div class="onboard-title">Welcome to Meridian</div>
          <div class="onboard-sub">Your day, beautifully organized. Local-first — everything stays<br>in your browser. We've added sample content so it feels lived-in.</div>
          <div class="onboard-features">
            ${feats.map(([ic, ti, te]) => `
              <div class="onboard-feat"><span data-icon="${ic}"></span>
                <div><div class="onboard-feat-title">${ti}</div><div class="onboard-feat-text">${te}</div></div>
              </div>`).join('')}
          </div>
          <div class="field" style="max-width:300px;margin:14px auto 0;text-align:left">
            <label>What should we call you?</label>
            <input class="input" id="ob-name" placeholder="Your first name">
          </div>
        </div>`,
      foot: `<button class="btn btn-primary large" id="ob-start" style="margin:0 auto">Start organizing ${U.icon('arrowR')}</button>`,
      onOpen(root) {
        U.hydrateIcons(root);
        const go = () => {
          Store.setSetting('name', $('#ob-name', root).value.trim());
          Store.setSetting('onboarded', true);
          UI.closeModal();
          render();
          if ('Notification' in window && Notification.permission === 'default') {
            setTimeout(() => Notification.requestPermission(), 800);
          }
        };
        $('#ob-start', root).addEventListener('click', go);
        $('.modal', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      },
    });
  };

  /* ---------- keyboard ---------- */
  let goMode = false, goTimer = null;
  const isTyping = () => {
    const a = document.activeElement;
    return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
  };
  const wireKeyboard = () => {
    document.addEventListener('keydown', (e) => {
      // palette works everywhere
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); UI.openPalette(); return; }
      if (isTyping()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // single-key shortcuts are disabled while a modal is open (Escape is handled by the modal)
      if (document.querySelector('#modal-root .modal')) return;

      if (goMode) {
        goMode = false; clearTimeout(goTimer);
        const map = { d: 'dashboard', c: 'calendar', t: 'tasks', n: 'notes', h: 'habits', f: 'focus', r: 'review', s: 'settings' };
        const v = map[e.key.toLowerCase()];
        if (v) { e.preventDefault(); navigate(v); }
        return;
      }
      switch (e.key) {
        case 'n': case 'N':
          if (e.shiftKey) break;
          e.preventDefault(); UI.quickAddModal(); break;
        case 'a': case 'A': e.preventDefault(); toggleAI(); break;
        case '?': e.preventDefault(); UI.shortcutsModal(); break;
        case '/': e.preventDefault(); UI.openPalette(); break;
        case '\\': e.preventDefault(); document.body.classList.toggle('sidebar-hidden'); break;
        case 'D':
          if (e.shiftKey) { e.preventDefault(); toggleTheme(); }
          break;
        case 'g': case 'G':
          goMode = true;
          clearTimeout(goTimer);
          goTimer = setTimeout(() => goMode = false, 1200);
          break;
      }
    });
  };

  /* ---------- boot ---------- */
  const init = () => {
    Store.init();
    applyTheme();
    U.hydrateIcons(document);

    // static chrome buttons
    $('#theme-btn').addEventListener('click', toggleTheme);
    $('#quick-add-btn').addEventListener('click', () => UI.quickAddModal());
    $('#open-palette').addEventListener('click', UI.openPalette);
    $('#notif-btn').addEventListener('click', (e) => { UI.notifCenter(e.currentTarget); updateNotifDot(); });
    $('#ai-btn').addEventListener('click', () => toggleAI());
    $('#sidebar-toggle').innerHTML = U.icon('sidebar');
    $('#sidebar-toggle').addEventListener('click', () => document.body.classList.toggle('sidebar-hidden'));
    $('#mobile-menu-btn').innerHTML = U.icon('list');
    $('#mobile-menu-btn').addEventListener('click', (e) => { e.stopPropagation(); document.body.classList.toggle('sidebar-open-mobile'); });
    // tapping the content area closes the mobile drawer
    $('#main').addEventListener('click', () => document.body.classList.remove('sidebar-open-mobile'));
    $('#add-list-btn').innerHTML = U.icon('plus');
    $('#add-list-btn').addEventListener('click', () => UI.listModal());
    $('#ai-clear').innerHTML = U.icon('trash');
    $('#ai-close').innerHTML = U.icon('x');
    $('#nav-settings').addEventListener('click', () => navigate('settings'));

    AI.wire();
    wireKeyboard();

    // re-render current view on data changes (debounced via microtask batching)
    let scheduled = false;
    Store.on(() => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        // don't clobber the notes editor while typing
        const a = document.activeElement;
        const typingInEditor = a && (a.id === 'note-body' || a.id === 'note-title' || a.id === 'task-qa' || a.id === 'ai-input' || a.id === 'note-search' || a.id === 'focus-intention');
        if (!typingInEditor && !document.querySelector('#modal-root .modal')) render(true);
        else { renderSidebar(); updateNotifDot(); updateTabBadge(); }
      });
    });

    // mirror data changes to the sync bridge (if configured)
    Store.on((what) => { if (typeof Sync !== 'undefined') Sync.onChange(what); });

    // system theme reactivity
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (Store.state.settings.theme === 'auto') applyTheme();
    });

    // restore AI panel state
    if (Store.state.ui.aiOpen) toggleAI(true);

    render();

    // start cross-device / OMI sync if the user has configured it
    if (typeof Sync !== 'undefined' && Sync.enabled()) Sync.start();
    document.addEventListener('visibilitychange', () => {
      if (typeof Sync !== 'undefined' && Sync.enabled() && document.visibilityState === 'visible') Sync.pull({ silent: true });
    });

    if (!Store.state.settings.onboarded) onboard();

    // reminder engine
    setInterval(reminderTick, 30000);
    reminderTick();

    // midnight rollover: refresh the view when the date changes
    let lastDay = U.todayISO();
    setInterval(() => {
      if (U.todayISO() !== lastDay) { lastDay = U.todayISO(); render(); }
    }, 60000);
  };

  document.addEventListener('DOMContentLoaded', init);

  return { navigate, rerender, toggleAI, toggleTheme, applyTheme, browserNotify, updateTabBadge };
})();

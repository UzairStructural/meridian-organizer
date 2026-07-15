/* ==========================================================================
   MERIDIAN — views/tasks.js
   List / Board / Matrix views, NL quick-add bar with live token chips,
   filters (Today, Upcoming, Inbox, Overdue, per-list), drag between board
   columns and matrix quadrants.
   ========================================================================== */

var Views = window.Views || {};

Views.tasks = (() => {
  const U = Utils;
  const { $, $$ } = UI;

  const filters = () => {
    const s = Store.state;
    return [
      { key: 'today', label: 'Today', icon: 'sunrise' },
      { key: 'upcoming', label: 'Upcoming', icon: 'calendar' },
      { key: 'inbox', label: 'Inbox', icon: 'inbox' },
      { key: 'overdue', label: 'Overdue', icon: 'alert' },
      { key: 'all', label: 'All open', icon: 'list' },
      { key: 'done', label: 'Completed', icon: 'checkCircle' },
      ...s.lists.map(l => ({ key: 'list:' + l.id, label: l.name, color: l.color })),
    ];
  };

  const filtered = () => {
    const s = Store.state;
    const f = s.ui.taskFilter || 'today';
    const t = U.todayISO();
    if (f === 'today') return [...Store.overdueTasks(), ...Store.todayTasks()];
    if (f === 'upcoming') return Store.openTasks().filter(x => x.due && x.due > t).sort((a, b) => a.due.localeCompare(b.due) || a.priority - b.priority);
    if (f === 'inbox') return Store.openTasks().filter(x => !x.listId && !x.due).sort((a, b) => b.createdAt - a.createdAt);
    if (f === 'overdue') return Store.overdueTasks();
    if (f === 'done') return s.tasks.filter(x => x.completed).sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)).slice(0, 60);
    if (f.startsWith('list:')) {
      const id = f.slice(5);
      return Store.openTasks().filter(x => x.listId === id).sort((a, b) => a.priority - b.priority || (a.due || '9999').localeCompare(b.due || '9999'));
    }
    return Store.openTasks().sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.priority - b.priority);
  };

  /* ---------- list mode ---------- */
  const listHTML = (tasks) => {
    const f = Store.state.ui.taskFilter;
    if (!tasks.length) {
      const msgs = {
        today: ['sunrise', 'All clear', 'Nothing due today. Add something with the bar above, or savor it.'],
        inbox: ['inbox', 'Inbox zero', 'Uncategorized tasks land here for triage.'],
        overdue: ['check', 'Nothing overdue', 'You are fully caught up. Keep it that way.'],
        done: ['checkCircle', 'Nothing completed yet', 'Finished tasks appear here.'],
      };
      const [ic, ti, te] = msgs[f] || ['list', 'No tasks', 'Capture your first task with the bar above.'];
      return `<div class="card">${UI.emptyHTML(ic, ti, te)}</div>`;
    }
    if (f === 'upcoming') {
      // group by date
      const groups = {};
      tasks.forEach(x => { (groups[x.due] = groups[x.due] || []).push(x); });
      return `<div class="card" style="overflow:hidden">${Object.keys(groups).sort().map(iso => `
        <div class="list-section-head">${U.relDate(iso)} · ${U.fmtDate(iso)} <span class="count">${groups[iso].length}</span></div>
        ${groups[iso].map(x => UI.taskRowHTML(x)).join('')}`).join('')}</div>`;
    }
    if (f === 'today') {
      const od = tasks.filter(x => x.due && U.isPastDate(x.due));
      const rest = tasks.filter(x => !(x.due && U.isPastDate(x.due)));
      const day = rest.filter(x => !x.evening);
      const eve = rest.filter(x => x.evening);
      return `<div class="card" style="overflow:hidden">
        ${od.length ? `<div class="list-section-head" style="color:var(--danger)">Overdue <span class="count">${od.length}</span></div>${od.map(x => UI.taskRowHTML(x)).join('')}` : ''}
        <div class="list-section-head">Today <span class="count">${day.length}</span></div>
        ${day.length ? day.map(x => UI.taskRowHTML(x)).join('') : UI.emptyHTML('check', 'Nothing due today', 'Enjoy the calm or pull something forward.')}
        ${eve.length ? `<div class="list-section-head">🌆 This evening <span class="count">${eve.length}</span></div>${eve.map(x => UI.taskRowHTML(x)).join('')}` : ''}
      </div>`;
    }
    return `<div class="card" style="overflow:hidden">${tasks.map(x => UI.taskRowHTML(x)).join('')}</div>`;
  };

  /* ---------- board mode (columns by list) ---------- */
  const boardHTML = () => {
    const s = Store.state;
    const cols = [{ id: null, name: 'Inbox', color: 'slate' }, ...s.lists];
    const cardHTML = (x) => {
      const overdue = x.due && U.isPastDate(x.due);
      return `
      <div class="board-card" draggable="true" data-bcard="${x.id}">
        <div class="board-card-title">${U.esc(x.title)}</div>
        <div class="board-card-meta">
          ${x.priority < 4 ? `<span class="chip ${x.priority === 1 ? 'danger' : x.priority === 2 ? 'warn' : ''}">P${x.priority}</span>` : ''}
          ${x.due ? `<span class="tm ${overdue ? 'overdue' : ''}" style="font-size:11px;color:${overdue ? 'var(--danger)' : 'var(--ink-3)'};font-weight:600">${U.relDate(x.due)}</span>` : ''}
          ${x.subtasks.length ? `<span class="tm" style="font-size:11px;color:var(--ink-3)">${x.subtasks.filter(z => z.done).length}/${x.subtasks.length}</span>` : ''}
          ${x.tags.map(tg => `<span class="tag-pill">#${U.esc(tg)}</span>`).join('')}
        </div>
      </div>`;
    };
    return `<div class="board">
      ${cols.map(c => {
        const items = Store.openTasks().filter(x => x.listId === c.id).sort((a, b) => a.priority - b.priority);
        return `
        <div class="board-col" data-bcol="${c.id || ''}">
          <div class="board-col-head"><span class="si-dot" style="background:${U.colorVar(c.color)}"></span>${U.esc(c.name)} <span class="count">${items.length}</span></div>
          <div class="board-col-body">${items.map(cardHTML).join('') || '<div style="padding:8px;font-size:12px;color:var(--ink-4);text-align:center">Drop tasks here</div>'}</div>
        </div>`;
      }).join('')}
    </div>`;
  };

  /* ---------- matrix (Eisenhower) ---------- */
  const matrixHTML = () => {
    const t7 = U.addDaysISO(U.todayISO(), 3);
    const open = Store.openTasks();
    const urgent = (x) => x.due && x.due <= t7;
    const important = (x) => x.priority <= 2;
    const quads = [
      { key: 'do', title: 'Do first', sub: 'Urgent & important', items: open.filter(x => urgent(x) && important(x)) },
      { key: 'plan', title: 'Schedule', sub: 'Important, not urgent', items: open.filter(x => !urgent(x) && important(x)) },
      { key: 'delegate', title: 'Quick wins', sub: 'Urgent, less important', items: open.filter(x => urgent(x) && !important(x)) },
      { key: 'drop', title: 'Someday', sub: 'Neither — revisit weekly', items: open.filter(x => !urgent(x) && !important(x)) },
    ];
    return `<div class="matrix">
      ${quads.map(q => `
        <div class="matrix-quad" data-quad="${q.key}">
          <div class="matrix-quad-head"><div class="matrix-quad-title">${q.title}</div><div class="matrix-quad-sub">${q.sub} · ${q.items.length}</div></div>
          <div class="matrix-quad-body">${q.items.slice(0, 30).map(x => UI.taskRowHTML(x)).join('') || UI.emptyHTML('check', 'Empty', '')}</div>
        </div>`).join('')}
    </div>`;
  };

  /* ---------- render ---------- */
  const render = (el) => {
    const s = Store.state;
    const ui = s.ui;
    const f = ui.taskFilter || 'today';
    const tasks = filtered();
    const fl = filters();

    el.innerHTML = `
      <div class="view-fade tasks-layout">
        <div>
          <div class="quickadd-bar">
            <span data-icon="plus"></span>
            <input class="quickadd-input" id="task-qa" placeholder='Add a task — try "Review budget tomorrow 2pm #finance @Work !high"' autocomplete="off">
            <button class="btn btn-primary small" id="task-qa-btn">Add</button>
          </div>
          <div class="quickadd-chips" id="task-qa-chips" style="padding-top:8px"></div>
        </div>

        <div class="tasks-toolbar">
          <div class="tasks-toolbar-left" id="task-filters">
            ${fl.map(x => `
              <button class="btn small ${f === x.key ? 'btn-soft' : 'btn-ghost'}" data-filter="${x.key}">
                ${x.color ? `<span class="si-dot" style="background:${U.colorVar(x.color)};margin:0"></span>` : x.icon ? U.icon(x.icon) : ''} ${U.esc(x.label)}
              </button>`).join('')}
            <button class="btn small btn-ghost" id="task-newlist" title="New list">${U.icon('plus')} List</button>
          </div>
          <div class="seg" id="task-viewseg">
            ${[['list', 'list', 'List'], ['board', 'layout', 'Board'], ['matrix', 'grid', 'Matrix']].map(([k, ic, lb]) =>
              `<button data-tview="${k}" class="${(ui.taskView || 'list') === k ? 'active' : ''}" title="${lb}">${U.icon(ic)} ${lb}</button>`).join('')}
          </div>
        </div>

        <div id="tasks-body">
          ${(ui.taskView || 'list') === 'board' ? boardHTML() : (ui.taskView || 'list') === 'matrix' ? matrixHTML() : listHTML(tasks)}
        </div>
      </div>`;

    U.hydrateIcons(el);

    /* quick add */
    const qa = $('#task-qa', el);
    const chips = $('#task-qa-chips', el);
    const renderChips = () => {
      if (!qa.value.trim()) { chips.innerHTML = ''; return; }
      const p = U.parseQuickAdd(qa.value, s.lists);
      chips.innerHTML = p.chips.map(c => `<span class="chip accent">${U.esc(c.label)}</span>`).join('');
    };
    qa.addEventListener('input', renderChips);
    const submit = () => {
      const v = qa.value.trim();
      if (!v) return;
      const p = U.parseQuickAdd(v, s.lists);
      if (!p.title) return;
      const presetList = f.startsWith('list:') ? f.slice(5) : null;
      const presetDue = f === 'today' ? U.todayISO() : null;
      Store.addTask({ title: p.title, due: p.date || presetDue, time: p.time, priority: p.priority, tags: p.tags, listId: p.listId || presetList });
      UI.toast('Task added');
      App.rerender();
      const nqa = document.getElementById('task-qa');
      if (nqa) nqa.focus();
    };
    qa.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    $('#task-qa-btn', el).addEventListener('click', submit);

    /* filters + views */
    $$('[data-filter]', el).forEach(b => b.addEventListener('click', () => { Store.setUI('taskFilter', b.dataset.filter); App.rerender(); }));
    $$('[data-tview]', el).forEach(b => b.addEventListener('click', () => { Store.setUI('taskView', b.dataset.tview); App.rerender(); }));
    $('#task-newlist', el).addEventListener('click', () => UI.listModal());

    UI.wireTaskRows($('#tasks-body', el));

    /* board drag & drop */
    $$('[data-bcard]', el).forEach(card => {
      card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/task', card.dataset.bcard); card.classList.add('dragging'); });
      card.addEventListener('dragend', () => card.classList.remove('dragging'));
      card.addEventListener('click', () => UI.taskModal(card.dataset.bcard));
    });
    $$('[data-bcol]', el).forEach(col => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('dropping'); });
      col.addEventListener('dragleave', () => col.classList.remove('dropping'));
      col.addEventListener('drop', (e) => {
        e.preventDefault(); col.classList.remove('dropping');
        const id = e.dataTransfer.getData('text/task');
        if (id) { Store.updateTask(id, { listId: col.dataset.bcol || null }); }
      });
    });
  };

  return { render };
})();

/* ==========================================================================
   MERIDIAN — components.js
   Toasts, modals, editors, command palette, popovers, notifications, confetti.
   ========================================================================== */

const UI = (() => {
  const U = Utils;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  /* ---------- toast ---------- */
  const toast = (msg, opts = {}) => {
    const root = $('#toast-root');
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span data-icon="${opts.icon || 'check'}"></span><span>${U.esc(msg)}</span>`;
    if (opts.action) {
      const btn = document.createElement('button');
      btn.className = 'toast-action';
      btn.textContent = opts.action;
      btn.addEventListener('click', () => { opts.onAction?.(); dismiss(); });
      el.appendChild(btn);
    }
    U.hydrateIcons(el);
    root.appendChild(el);
    let t = setTimeout(dismiss, opts.ms || 3200);
    function dismiss() {
      clearTimeout(t);
      el.classList.add('out');
      setTimeout(() => el.remove(), 260);
    }
    return dismiss;
  };
  const toastUndo = (msg) => toast(msg, { icon: 'trash', action: 'Undo', onAction: () => { Store.undo(); toast('Restored'); } });

  /* ---------- confetti (canvas-free, DOM burst) ---------- */
  const celebrate = () => {
    const colors = ['#5B5BD6', '#E5484D', '#FFB224', '#46A758', '#0091FF', '#D6409F'];
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:400;overflow:hidden';
    document.body.appendChild(wrap);
    for (let i = 0; i < 36; i++) {
      const p = document.createElement('div');
      const size = 5 + (i % 5) * 2;
      const left = 20 + ((i * 61) % 60);
      const delay = (i % 8) * 40;
      const dur = 900 + (i % 5) * 200;
      const rot = (i * 137) % 360;
      p.style.cssText = `position:absolute;top:-12px;left:${left}%;width:${size}px;height:${size * 0.6}px;background:${colors[i % colors.length]};border-radius:2px;transform:rotate(${rot}deg);animation:confetti-fall ${dur}ms ${delay}ms cubic-bezier(.3,.6,.6,1) forwards`;
      wrap.appendChild(p);
    }
    if (!$('#confetti-style')) {
      const st = document.createElement('style');
      st.id = 'confetti-style';
      st.textContent = '@keyframes confetti-fall{to{transform:translateY(105vh) rotate(720deg);opacity:.9}}';
      document.head.appendChild(st);
    }
    setTimeout(() => wrap.remove(), 2600);
  };

  /* ---------- modal ---------- */
  let modalCleanup = null;
  const closeModal = () => {
    const root = $('#modal-root');
    modalCleanup?.(); modalCleanup = null;
    root.innerHTML = '';
  };
  const modal = ({ title, body, foot, wide, onOpen, onClose }) => {
    closeModal();
    const root = $('#modal-root');
    root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${U.escAttr(title || 'Dialog')}">
          <div class="modal-head">
            <div class="modal-title">${U.esc(title || '')}</div>
            <button class="icon-btn" data-close aria-label="Close">${U.icon('x')}</button>
          </div>
          <div class="modal-body">${body}</div>
          ${foot ? `<div class="modal-foot">${foot}</div>` : ''}
        </div>
      </div>`;
    U.hydrateIcons(root);
    const backdrop = $('.modal-backdrop', root);
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) closeModal(); });
    $('[data-close]', root).addEventListener('click', closeModal);
    const esc = (e) => {
      if (e.key !== 'Escape') return;
      // let an open palette or popover consume Escape first
      if ($('#palette-root').childElementCount || $('#popover-root').childElementCount) return;
      closeModal();
    };
    document.addEventListener('keydown', esc);
    modalCleanup = () => { document.removeEventListener('keydown', esc); onClose?.(); };
    onOpen?.(root);
    // focus first input
    setTimeout(() => $('.modal input, .modal textarea, .modal select', root)?.focus(), 40);
    return root;
  };

  const confirm = (title, text, { danger = true, okLabel = 'Delete' } = {}) => new Promise((resolve) => {
    modal({
      title,
      body: `<p style="color:var(--ink-2);font-size:13.5px;line-height:1.6">${U.esc(text)}</p>`,
      foot: `<button class="btn btn-ghost" data-cancel>Cancel</button>
             <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${U.esc(okLabel)}</button>`,
      onOpen(root) {
        // resolve BEFORE closeModal — closeModal fires onClose, which resolves false
        $('[data-cancel]', root).addEventListener('click', () => { resolve(false); closeModal(); });
        $('[data-ok]', root).addEventListener('click', () => { resolve(true); closeModal(); });
      },
      onClose: () => resolve(false),
    });
  });

  /* ---------- swatch / seg helpers ---------- */
  const swatchesHTML = (selected) => U.COLORS.map(c =>
    `<button type="button" class="swatch ${c === selected ? 'selected' : ''}" data-color="${c}" style="background:${U.colorVar(c)}" title="${c}" aria-label="${c}"></button>`).join('');
  const wireSwatches = (root, cb) => {
    $$('.swatch', root).forEach(s => s.addEventListener('click', () => {
      $$('.swatch', root).forEach(x => x.classList.remove('selected'));
      s.classList.add('selected');
      cb(s.dataset.color);
    }));
  };

  /* ---------- task editor ---------- */
  const taskModal = (taskId = null, presets = {}) => {
    const s = Store.state;
    const t = taskId ? Store.getTask(taskId) : null;
    const d = {
      title: t?.title || presets.title || '',
      notes: t?.notes || '',
      listId: t?.listId ?? presets.listId ?? null,
      due: t?.due ?? presets.due ?? null,
      time: t?.time ?? presets.time ?? null,
      evening: t?.evening || false,
      priority: t?.priority || presets.priority || 4,
      tags: (t?.tags || presets.tags || []).join(', '),
      est: t?.est || '',
      recurrence: t?.recurrence || 'none',
      subtasks: t ? JSON.parse(JSON.stringify(t.subtasks)) : [],
    };
    const listOpts = ['<option value="">Inbox</option>', ...s.lists.map(l => `<option value="${l.id}" ${l.id === d.listId ? 'selected' : ''}>${U.esc(l.name)}</option>`)].join('');
    const prioOpts = [[1, 'P1 — Urgent'], [2, 'P2 — High'], [3, 'P3 — Medium'], [4, 'No priority']].map(([v, l]) => `<option value="${v}" ${v === d.priority ? 'selected' : ''}>${l}</option>`).join('');
    const recOpts = [['none', 'Does not repeat'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(([v, l]) => `<option value="${v}" ${v === d.recurrence ? 'selected' : ''}>${l}</option>`).join('');

    const subRow = (st) => `
      <div class="row-gap" data-subid="${st.id}" style="margin-bottom:6px">
        <button type="button" class="task-check ${st.done ? 'done' : ''}" data-subtoggle>${U.icon('check')}</button>
        <input class="input" style="flex:1" value="${U.escAttr(st.title)}" data-subtitle placeholder="Subtask">
        <button type="button" class="icon-btn tiny" data-subdel>${U.icon('x')}</button>
      </div>`;

    modal({
      title: t ? 'Edit task' : 'New task',
      wide: true,
      body: `
        <div class="field"><label>Title</label><input class="input" id="tm-title" value="${U.escAttr(d.title)}" placeholder="What needs to get done?"></div>
        <div class="field-row">
          <div class="field"><label>List</label><select class="input" id="tm-list">${listOpts}</select></div>
          <div class="field"><label>Priority</label><select class="input" id="tm-prio">${prioOpts}</select></div>
        </div>
        <div class="field-row">
          <div class="field"><label>Date</label><input type="date" class="input" id="tm-date" value="${d.due || ''}"></div>
          <div class="field"><label>Time</label><input type="time" class="input" id="tm-time" value="${d.time || ''}"></div>
          <div class="field"><label>Estimate (min)</label><input type="number" min="5" step="5" class="input" id="tm-est" value="${d.est}" placeholder="30"></div>
        </div>
        <div class="field-row">
          <div class="field"><label>Repeat</label><select class="input" id="tm-rec">${recOpts}</select></div>
          <div class="field"><label>Tags <span class="muted" style="font-weight:400">(comma separated)</span></label><input class="input" id="tm-tags" value="${U.escAttr(d.tags)}" placeholder="errand, family"></div>
        </div>
        <div class="field"><label class="checkrow" style="margin-top:2px"><input type="checkbox" id="tm-evening" ${d.evening ? 'checked' : ''}> This evening 🌆</label></div>
        <div class="field"><label>Notes</label><textarea class="input" id="tm-notes" rows="2" placeholder="Details, links…">${U.esc(d.notes)}</textarea></div>
        <div class="field">
          <label>Subtasks</label>
          <div id="tm-subs">${d.subtasks.map(subRow).join('')}</div>
          <button type="button" class="btn btn-ghost small" id="tm-addsub" style="align-self:flex-start">${U.icon('plus')} Add subtask</button>
        </div>`,
      foot: `
        ${t ? `<button class="btn btn-ghost left" id="tm-delete" style="color:var(--danger)">${U.icon('trash')} Delete</button>` : ''}
        <button class="btn btn-ghost" data-cancel>Cancel</button>
        <button class="btn btn-primary" id="tm-save">${t ? 'Save changes' : 'Add task'}</button>`,
      onOpen(root) {
        U.hydrateIcons(root);
        const wireSub = (row) => {
          $('[data-subtoggle]', row).addEventListener('click', (e) => e.currentTarget.classList.toggle('done'));
          $('[data-subdel]', row).addEventListener('click', () => row.remove());
        };
        $$('#tm-subs [data-subid]', root).forEach(wireSub);
        $('#tm-addsub', root).addEventListener('click', () => {
          const div = document.createElement('div');
          div.innerHTML = subRow({ id: U.uid(), title: '', done: false });
          const row = div.firstElementChild;
          $('#tm-subs', root).appendChild(row);
          U.hydrateIcons(row); wireSub(row);
          $('[data-subtitle]', row).focus();
        });
        $('[data-cancel]', root).addEventListener('click', closeModal);
        $('#tm-delete', root)?.addEventListener('click', async () => {
          closeModal();
          Store.deleteTask(t.id);
          toastUndo('Task deleted');
        });
        const save = () => {
          const title = $('#tm-title', root).value.trim();
          if (!title) { $('#tm-title', root).focus(); return; }
          const patch = {
            title,
            listId: $('#tm-list', root).value || null,
            priority: Number($('#tm-prio', root).value),
            due: $('#tm-date', root).value || null,
            time: $('#tm-time', root).value || null,
            est: Number($('#tm-est', root).value) || null,
            recurrence: $('#tm-rec', root).value,
            evening: $('#tm-evening', root).checked,
            tags: $('#tm-tags', root).value.split(',').map(x => x.trim()).filter(Boolean),
            notes: $('#tm-notes', root).value,
            subtasks: $$('#tm-subs [data-subid]', root).map(row => ({
              id: row.dataset.subid,
              title: $('[data-subtitle]', row).value.trim(),
              done: $('[data-subtoggle]', row).classList.contains('done'),
            })).filter(st => st.title),
          };
          if (t) { Store.updateTask(t.id, patch); toast('Task updated'); }
          else { Store.addTask(patch); toast('Task added'); }
          closeModal();
        };
        $('#tm-save', root).addEventListener('click', save);
        $('.modal', root).addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(); });
      },
    });
  };

  /* ---------- event editor ---------- */
  const eventModal = (eventId = null, presets = {}) => {
    const e0 = eventId ? Store.getEvent(eventId) : null;
    const d = {
      title: e0?.title || presets.title || '',
      date: e0?.date || presets.date || U.todayISO(),
      start: e0?.start ?? presets.start ?? '',
      end: e0?.end ?? presets.end ?? '',
      category: e0?.category || presets.category || 'sky',
      location: e0?.location || '',
      notes: e0?.notes || '',
      reminder: e0?.reminder ?? 10,
      recurrence: e0?.recurrence || 'none',
    };
    const remOpts = [[null, 'No reminder'], [0, 'At start'], [5, '5 min before'], [10, '10 min before'], [30, '30 min before'], [60, '1 hour before'], [1440, '1 day before']]
      .map(([v, l]) => `<option value="${v === null ? '' : v}" ${String(v) === String(d.reminder) ? 'selected' : ''}>${l}</option>`).join('');
    const recOpts = [['none', 'Does not repeat'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(([v, l]) => `<option value="${v}" ${v === d.recurrence ? 'selected' : ''}>${l}</option>`).join('');

    modal({
      title: e0 ? 'Edit event' : 'New event',
      body: `
        <div class="field"><label>Title</label><input class="input" id="em-title" value="${U.escAttr(d.title)}" placeholder="Event title"></div>
        <div class="field-row">
          <div class="field"><label>Date</label><input type="date" class="input" id="em-date" value="${d.date}"></div>
          <div class="field"><label>Starts</label><input type="time" class="input" id="em-start" value="${d.start || ''}"></div>
          <div class="field"><label>Ends</label><input type="time" class="input" id="em-end" value="${d.end || ''}"></div>
        </div>
        <div class="field"><label>Color</label><div class="swatches">${swatchesHTML(d.category)}</div></div>
        <div class="field-row">
          <div class="field"><label>Reminder</label><select class="input" id="em-rem">${remOpts}</select></div>
          <div class="field"><label>Repeat</label><select class="input" id="em-rec">${recOpts}</select></div>
        </div>
        <div class="field"><label>Location</label><input class="input" id="em-loc" value="${U.escAttr(d.location)}" placeholder="Where?"></div>
        <div class="field"><label>Notes</label><textarea class="input" id="em-notes" rows="2">${U.esc(d.notes)}</textarea></div>`,
      foot: `
        ${e0 ? `<button class="btn btn-ghost left" id="em-delete" style="color:var(--danger)">${U.icon('trash')} Delete</button>` : ''}
        <button class="btn btn-ghost" data-cancel>Cancel</button>
        <button class="btn btn-primary" id="em-save">${e0 ? 'Save changes' : 'Add event'}</button>`,
      onOpen(root) {
        U.hydrateIcons(root);
        let cat = d.category;
        wireSwatches(root, (c) => cat = c);
        $('[data-cancel]', root).addEventListener('click', closeModal);
        $('#em-delete', root)?.addEventListener('click', () => {
          closeModal(); Store.deleteEvent(e0.id); toastUndo('Event deleted');
        });
        const save = () => {
          const title = $('#em-title', root).value.trim();
          if (!title) { $('#em-title', root).focus(); return; }
          let start = $('#em-start', root).value || null;
          let end = $('#em-end', root).value || null;
          if (start && !end) end = U.minToHM(Math.min(U.hmToMin(start) + 60, 1439));
          if (start && end && U.hmToMin(end) < U.hmToMin(start)) end = start;
          const remRaw = $('#em-rem', root).value;
          const patch = {
            title, date: $('#em-date', root).value || U.todayISO(),
            start, end, category: cat,
            location: $('#em-loc', root).value.trim(),
            notes: $('#em-notes', root).value,
            reminder: remRaw === '' ? null : Number(remRaw),
            recurrence: $('#em-rec', root).value,
          };
          if (e0) { Store.updateEvent(e0.id, patch); toast('Event updated'); }
          else { Store.addEvent(patch); toast('Event added'); }
          closeModal();
        };
        $('#em-save', root).addEventListener('click', save);
        $('.modal', root).addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(); });
      },
    });
  };

  /* ---------- list editor ---------- */
  const listModal = (listId = null) => {
    const l = listId ? Store.getList(listId) : null;
    modal({
      title: l ? 'Edit list' : 'New list',
      body: `
        <div class="field"><label>Name</label><input class="input" id="lm-name" value="${U.escAttr(l?.name || '')}" placeholder="e.g. Work, Side project"></div>
        <div class="field"><label>Color</label><div class="swatches">${swatchesHTML(l?.color || 'sky')}</div></div>`,
      foot: `
        ${l ? `<button class="btn btn-ghost left" id="lm-delete" style="color:var(--danger)">${U.icon('trash')} Delete</button>` : ''}
        <button class="btn btn-ghost" data-cancel>Cancel</button>
        <button class="btn btn-primary" id="lm-save">${l ? 'Save' : 'Create list'}</button>`,
      onOpen(root) {
        U.hydrateIcons(root);
        let color = l?.color || 'sky';
        wireSwatches(root, c => color = c);
        $('[data-cancel]', root).addEventListener('click', closeModal);
        $('#lm-delete', root)?.addEventListener('click', async () => {
          closeModal();
          const ok = await confirm('Delete list?', `Tasks in "${l.name}" will move to your Inbox.`);
          if (ok) { Store.deleteList(l.id); toastUndo('List deleted'); }
        });
        const save = () => {
          const name = $('#lm-name', root).value.trim();
          if (!name) return;
          if (l) Store.updateList(l.id, { name, color });
          else Store.addList({ name, color });
          closeModal();
        };
        $('#lm-save', root).addEventListener('click', save);
        $('.modal', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
      },
    });
  };

  /* ---------- habit editor ---------- */
  const habitModal = (habitId = null) => {
    const h = habitId ? Store.state.habits.find(x => x.id === habitId) : null;
    const emojis = ['✅', '🧘', '💧', '📖', '🏃', '💪', '🌙', '🥗', '✍️', '🎸', '🧠', '🚶', '☀️', '🦷', '💊', '🌱'];
    const days = h?.days || [0, 1, 2, 3, 4, 5, 6];
    const dayBtns = U.DOW_S.map((name, i) =>
      `<button type="button" class="icon-choice ${days.includes(i) ? 'selected' : ''}" data-day="${i}" style="width:auto;padding:0 10px;font-size:12px;font-weight:600">${name}</button>`).join('');
    modal({
      title: h ? 'Edit habit' : 'New habit',
      body: `
        <div class="field"><label>Name</label><input class="input" id="hm-name" value="${U.escAttr(h?.name || '')}" placeholder="e.g. Morning run"></div>
        <div class="field"><label>Icon</label><div class="icon-picker">${emojis.map(e => `<button type="button" class="icon-choice ${e === (h?.emoji || '✅') ? 'selected' : ''}" data-emoji="${e}">${e}</button>`).join('')}</div></div>
        <div class="field"><label>Color</label><div class="swatches">${swatchesHTML(h?.color || 'grass')}</div></div>
        <div class="field"><label>Scheduled days <span class="muted" style="font-weight:400">(streaks only count these)</span></label><div class="icon-picker">${dayBtns}</div></div>`,
      foot: `
        ${h ? `<button class="btn btn-ghost left" id="hm-delete" style="color:var(--danger)">${U.icon('trash')} Delete</button>` : ''}
        <button class="btn btn-ghost" data-cancel>Cancel</button>
        <button class="btn btn-primary" id="hm-save">${h ? 'Save' : 'Create habit'}</button>`,
      onOpen(root) {
        U.hydrateIcons(root);
        let color = h?.color || 'grass';
        let emoji = h?.emoji || '✅';
        wireSwatches(root, c => color = c);
        $$('[data-emoji]', root).forEach(b => b.addEventListener('click', () => {
          $$('[data-emoji]', root).forEach(x => x.classList.remove('selected'));
          b.classList.add('selected'); emoji = b.dataset.emoji;
        }));
        $$('[data-day]', root).forEach(b => b.addEventListener('click', () => b.classList.toggle('selected')));
        $('[data-cancel]', root).addEventListener('click', closeModal);
        $('#hm-delete', root)?.addEventListener('click', () => { closeModal(); Store.deleteHabit(h.id); toastUndo('Habit deleted'); });
        $('#hm-save', root).addEventListener('click', () => {
          const name = $('#hm-name', root).value.trim();
          if (!name) return;
          const dd = $$('[data-day].selected', root).map(b => Number(b.dataset.day));
          const patch = { name, color, emoji, days: dd.length ? dd : [0, 1, 2, 3, 4, 5, 6] };
          if (h) Store.updateHabit(h.id, patch);
          else Store.addHabit(patch);
          closeModal();
        });
      },
    });
  };

  /* ---------- quick add (global) ---------- */
  const quickAddModal = (initial = '') => {
    modal({
      title: 'Quick add',
      body: `
        <div class="quickadd-bar" style="margin-bottom:8px">
          <span data-icon="plus"></span>
          <input class="quickadd-input" id="qa-input" placeholder="Try: Call mom tomorrow 6pm #family @Personal !high" value="${U.escAttr(initial)}" autocomplete="off">
        </div>
        <div class="quickadd-chips" id="qa-chips"></div>
        <div class="qa-hint">Dates (“tomorrow”, “fri 3pm”) · <b>#tag</b> · <b>@list</b> · <b>!high/!med/!low</b> · Start with <b>event:</b> for a calendar event · <b>note:</b> for a note</div>`,
      foot: `<button class="btn btn-ghost" data-cancel>Cancel</button>
             <button class="btn btn-primary" id="qa-save">Add</button>`,
      onOpen(root) {
        U.hydrateIcons(root);
        const input = $('#qa-input', root);
        const chips = $('#qa-chips', root);
        const renderChips = () => {
          const v = input.value;
          let kind = 'task';
          let vv = v;
          if (/^event:/i.test(v)) { kind = 'event'; vv = v.replace(/^event:/i, ''); }
          if (/^note:/i.test(v)) { kind = 'note'; vv = v.replace(/^note:/i, ''); }
          const p = U.parseQuickAdd(vv, Store.state.lists);
          chips.innerHTML = [
            `<span class="chip accent">${kind === 'event' ? '📅 Event' : kind === 'note' ? '📝 Note' : '✓ Task'}</span>`,
            ...p.chips.map(c => `<span class="chip">${U.esc(c.label)}</span>`),
          ].join('');
        };
        input.addEventListener('input', renderChips);
        renderChips();
        const save = () => {
          let v = input.value.trim();
          if (!v) return;
          if (/^note:/i.test(v)) {
            const title = v.replace(/^note:/i, '').trim() || 'Untitled';
            const n = Store.addNote({ title });
            toast('Note created', { icon: 'note' });
            closeModal();
            App.navigate('notes', { noteId: n.id });
            return;
          }
          const isEvent = /^event:/i.test(v);
          if (isEvent) v = v.replace(/^event:/i, '').trim();
          const p = U.parseQuickAdd(v, Store.state.lists);
          if (!p.title) { input.focus(); return; }
          if (isEvent) {
            Store.addEvent({ title: p.title, date: p.date || U.todayISO(), start: p.time, end: p.time ? U.minToHM(Math.min(U.hmToMin(p.time) + 60, 1439)) : null });
            toast('Event added', { icon: 'calendar' });
          } else {
            Store.addTask({ title: p.title, due: p.date, time: p.time, priority: p.priority, tags: p.tags, listId: p.listId });
            toast('Task added');
          }
          closeModal();
        };
        $('#qa-save', root).addEventListener('click', save);
        $('[data-cancel]', root).addEventListener('click', closeModal);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
      },
    });
  };

  /* ---------- popover ---------- */
  let popCleanup = null;
  let popAnchor = null;
  const closePopover = () => { popCleanup?.(); popCleanup = null; popAnchor = null; $('#popover-root').innerHTML = ''; };
  const popover = (anchor, html, { width } = {}) => {
    // clicking the same anchor again toggles the popover closed
    if (popAnchor === anchor) { closePopover(); return null; }
    closePopover();
    popAnchor = anchor;
    const root = $('#popover-root');
    root.innerHTML = `<div class="popover" ${width ? `style="width:${width}px"` : ''}>${html}</div>`;
    const pop = $('.popover', root);
    U.hydrateIcons(pop);
    const r = anchor.getBoundingClientRect();
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    let x = Math.min(r.left, window.innerWidth - pw - 12);
    let y = r.bottom + 6;
    if (y + ph > window.innerHeight - 10) y = Math.max(10, r.top - ph - 6);
    pop.style.left = x + 'px'; pop.style.top = y + 'px';
    const onDoc = (e) => { if (!pop.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) closePopover(); };
    const onEsc = (e) => { if (e.key === 'Escape') closePopover(); };
    const onScroll = (e) => { if (!pop.contains(e.target)) closePopover(); };
    setTimeout(() => {
      document.addEventListener('mousedown', onDoc);
      document.addEventListener('keydown', onEsc);
      document.addEventListener('scroll', onScroll, true);
    }, 10);
    popCleanup = () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onEsc);
      document.removeEventListener('scroll', onScroll, true);
    };
    return pop;
  };

  /* ---------- notification center ---------- */
  const notifCenter = (anchor) => {
    const s = Store.state;
    const items = s.notifs.length ? s.notifs.map(n => `
      <div class="notif-item ${n.read ? '' : 'unread'}">
        <div class="notif-item-icon">${U.icon(n.icon || 'bell')}</div>
        <div style="flex:1;min-width:0">
          <div class="notif-item-title">${U.esc(n.title)}</div>
          <div class="notif-item-text">${U.esc(n.text)}</div>
          <div class="notif-item-time">${U.timeAgo(n.ts)}</div>
        </div>
      </div>`).join('')
      : `<div class="empty" style="padding:24px"><span data-icon="bell"></span><div class="empty-text">You're all caught up. Reminders will appear here.</div></div>`;
    const pop = popover(anchor, `
      <div class="notif-pop">
        <div class="notif-pop-head"><span>Notifications</span>
          <button class="btn btn-ghost small" id="notif-clear">Mark all read</button></div>
        <div class="notif-pop-body">${items}</div>
      </div>`, { width: 340 });
    if (!pop) return; // toggled closed
    $('#notif-clear', pop)?.addEventListener('click', () => { Store.markNotifsRead(); closePopover(); });
    Store.markNotifsRead();
  };

  /* ---------- shortcuts overlay ---------- */
  const shortcutsModal = () => {
    const rows = [
      ['Ctrl K', 'Command palette & search'],
      ['N', 'Quick add'],
      ['A', 'Toggle AI assistant'],
      ['?', 'This help'],
      ['\\\\', 'Toggle sidebar'],
      ['Shift D', 'Toggle dark mode'],
      ['G then D', 'Go to Today'],
      ['G then C', 'Go to Calendar'],
      ['G then T', 'Go to Tasks'],
      ['G then N', 'Go to Notes'],
      ['G then H', 'Go to Habits'],
      ['G then F', 'Go to Focus'],
      ['G then R', 'Go to Review'],
      ['Esc', 'Close dialogs'],
    ];
    modal({
      title: 'Keyboard shortcuts',
      body: `<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 24px">${rows.map(([k, l]) =>
        `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--border)">
          <span style="font-size:13px;color:var(--ink-2)">${l}</span><kbd>${k}</kbd></div>`).join('')}</div>`,
      foot: `<button class="btn btn-primary" data-cancel>Got it</button>`,
      wide: true,
      onOpen(root) { $('[data-cancel]', root).addEventListener('click', closeModal); },
    });
  };

  /* ---------- command palette ---------- */
  let paletteOpen = false;
  const closePalette = () => { paletteOpen = false; $('#palette-root').innerHTML = ''; };
  const openPalette = () => {
    if (paletteOpen) { closePalette(); return; }
    paletteOpen = true;
    const root = $('#palette-root');
    root.innerHTML = `
      <div class="palette-backdrop">
        <div class="palette">
          <div class="palette-inputrow">
            <span data-icon="search"></span>
            <input class="palette-input" id="palette-input" placeholder="Search tasks, notes, events — or type a command…" autocomplete="off">
            <kbd>esc</kbd>
          </div>
          <div class="palette-results" id="palette-results"></div>
          <div class="palette-foot"><span><kbd>↑↓</kbd> navigate</span><span><kbd>↵</kbd> open</span><span><kbd>esc</kbd> close</span></div>
        </div>
      </div>`;
    U.hydrateIcons(root);
    const input = $('#palette-input', root);
    const results = $('#palette-results', root);
    let sel = 0, items = [];

    const actions = [
      { icon: 'plus', label: 'New task', hint: 'N', run: () => quickAddModal() },
      { icon: 'calendar', label: 'New event', run: () => eventModal() },
      { icon: 'note', label: 'New note', run: () => { const n = Store.addNote({}); App.navigate('notes', { noteId: n.id }); } },
      { icon: 'book', label: "Open today's daily note", run: () => { const n = Store.dailyNote(); App.navigate('notes', { noteId: n.id }); } },
      { icon: 'sparkle', label: 'Ask the AI assistant', hint: 'A', run: () => App.toggleAI(true) },
      { icon: 'zap', label: 'Plan my day', run: () => Views.dashboard.planMyDay() },
      { icon: 'home', label: 'Go to Today', hint: 'G D', run: () => App.navigate('dashboard') },
      { icon: 'calendar', label: 'Go to Calendar', hint: 'G C', run: () => App.navigate('calendar') },
      { icon: 'checkCircle', label: 'Go to Tasks', hint: 'G T', run: () => App.navigate('tasks') },
      { icon: 'note', label: 'Go to Notes', hint: 'G N', run: () => App.navigate('notes') },
      { icon: 'repeat', label: 'Go to Habits', hint: 'G H', run: () => App.navigate('habits') },
      { icon: 'timer', label: 'Go to Focus', hint: 'G F', run: () => App.navigate('focus') },
      { icon: 'chart', label: 'Go to Review', hint: 'G R', run: () => App.navigate('review') },
      { icon: 'settings', label: 'Go to Settings', run: () => App.navigate('settings') },
      { icon: 'moon', label: 'Toggle dark mode', hint: 'Shift D', run: () => App.toggleTheme() },
      { icon: 'keyboard', label: 'Keyboard shortcuts', hint: '?', run: () => shortcutsModal() },
      { icon: 'download', label: 'Export backup (JSON)', run: () => Views.settings.exportBackup() },
    ];

    const build = (q) => {
      items = [];
      const ql = q.trim().toLowerCase();
      const s = Store.state;
      const groups = [];
      const acts = actions.filter(a => !ql || U.fuzzyMatch(ql, a.label));
      if (acts.length) groups.push({ name: 'Commands', items: acts.slice(0, ql ? 6 : 7) });
      if (ql) {
        const tasks = s.tasks.filter(t => !t.completed && U.fuzzyMatch(ql, t.title)).slice(0, 5)
          .map(t => ({ icon: 'checkCircle', label: t.title, hint: t.due ? U.relDate(t.due) : '', run: () => taskModal(t.id) }));
        if (tasks.length) groups.push({ name: 'Tasks', items: tasks });
        const notes = s.notes.filter(n => U.fuzzyMatch(ql, n.title) || U.fuzzyMatch(ql, n.body.slice(0, 400))).slice(0, 5)
          .map(n => ({ icon: 'note', label: n.title, run: () => App.navigate('notes', { noteId: n.id }) }));
        if (notes.length) groups.push({ name: 'Notes', items: notes });
        const events = s.events.filter(e => U.fuzzyMatch(ql, e.title)).slice(0, 5)
          .map(e => ({ icon: 'calendar', label: e.title, hint: U.relDate(e.date), run: () => eventModal(e.id) }));
        if (events.length) groups.push({ name: 'Events', items: events });
        const habits = s.habits.filter(h => U.fuzzyMatch(ql, h.name)).slice(0, 3)
          .map(h => ({ icon: 'repeat', label: h.name, run: () => App.navigate('habits') }));
        if (habits.length) groups.push({ name: 'Habits', items: habits });
      }
      sel = 0;
      let flat = 0;
      results.innerHTML = groups.length ? groups.map(g => `
        <div class="palette-group">${g.name}</div>
        ${g.items.map(it => { const idx = flat++; items.push(it); return `
          <button class="palette-item ${idx === 0 ? 'selected' : ''}" data-idx="${idx}">
            <span data-icon="${it.icon}"></span>
            <span class="pi-label">${U.esc(it.label)}</span>
            ${it.hint ? `<span class="pi-hint">${U.esc(it.hint)}</span>` : ''}
          </button>`; }).join('')}`).join('')
        : `<div class="palette-empty">No results for “${U.esc(q)}”.<br><span style="font-size:12px">Press Enter to add it as a task.</span></div>`;
      U.hydrateIcons(results);
      $$('.palette-item', results).forEach(el => {
        el.addEventListener('click', () => pick(Number(el.dataset.idx)));
        el.addEventListener('mousemove', () => { sel = Number(el.dataset.idx); paint(); });
      });
    };
    const paint = () => $$('.palette-item', results).forEach(el => el.classList.toggle('selected', Number(el.dataset.idx) === sel));
    const pick = (i) => {
      const it = items[i];
      closePalette();
      if (it) it.run();
      else if (input.value.trim()) quickAddModal(input.value.trim());
    };
    input.addEventListener('input', () => build(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, items.length - 1); paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); paint(); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
      else if (e.key === 'Escape') closePalette();
    });
    $('.palette-backdrop', root).addEventListener('mousedown', (e) => { if (e.target.classList.contains('palette-backdrop')) closePalette(); });
    build('');
    input.focus();
  };

  /* ---------- shared render helpers ---------- */
  const taskRowHTML = (t, { showList = true } = {}) => {
    const list = t.listId ? Store.getList(t.listId) : null;
    const overdue = t.due && U.isPastDate(t.due) && !t.completed;
    const doneSub = t.subtasks.filter(s => s.done).length;
    const meta = [
      t.due ? `<span class="tm ${overdue ? 'overdue' : U.isToday(t.due) ? 'today' : ''}">${U.icon('calendar')} ${U.esc(U.relDate(t.due))}${t.time ? ' · ' + U.fmtTime(t.time) : ''}</span>` : '',
      t.evening ? `<span class="tm">🌆 Evening</span>` : '',
      t.est ? `<span class="tm">${U.icon('clock')} ${t.est}m</span>` : '',
      t.recurrence !== 'none' ? `<span class="tm">${U.icon('repeat')} ${t.recurrence}</span>` : '',
      t.subtasks.length ? `<span class="tm task-sub-progress">${U.icon('checkCircle')} ${doneSub}/${t.subtasks.length}</span>` : '',
      showList && list ? `<span class="tm" style="color:${U.colorVar(list.color)}">● ${U.esc(list.name)}</span>` : '',
      ...t.tags.map(tag => `<span class="tag-pill">#${U.esc(tag)}</span>`),
    ].filter(Boolean).join('');
    return `
      <div class="task-row ${t.completed ? 'done' : ''}" data-task="${t.id}">
        <button class="task-check p${t.priority} ${t.completed ? 'done' : ''}" data-toggle="${t.id}" aria-label="Complete task">${U.icon('check')}</button>
        <div class="task-main">
          <div class="task-title">${U.esc(t.title)}</div>
          ${meta ? `<div class="task-meta">${meta}</div>` : ''}
        </div>
      </div>`;
  };

  // wire toggle + open handlers inside a container that has task rows
  const wireTaskRows = (root) => {
    $$('[data-toggle]', root).forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      btn.classList.add('just-done');
      const t = Store.toggleTask(btn.dataset.toggle);
      if (t?.completed) {
        const remaining = Store.todayTasks().length + Store.overdueTasks().length;
        if (remaining === 0) { celebrate(); toast('All clear for today — beautifully done ✨', { icon: 'sparkle', ms: 4200 }); }
      }
    }));
    $$('[data-task]', root).forEach(row => row.addEventListener('click', (e) => {
      if (e.target.closest('[data-toggle]') || e.target.closest('.task-row-actions')) return;
      taskModal(row.dataset.task);
    }));
  };

  const emptyHTML = (icon, title, text) => `
    <div class="empty">
      <span data-icon="${icon}"></span>
      <div class="empty-title">${U.esc(title)}</div>
      <div class="empty-text">${text}</div>
    </div>`;

  return {
    $, $$, toast, toastUndo, celebrate,
    modal, closeModal, confirm,
    taskModal, eventModal, listModal, habitModal, quickAddModal,
    popover, closePopover, notifCenter, shortcutsModal,
    openPalette, closePalette,
    swatchesHTML, wireSwatches,
    taskRowHTML, wireTaskRows, emptyHTML,
  };
})();

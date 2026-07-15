/* ==========================================================================
   MERIDIAN — views/calendar.js
   Month / Week / Day / Agenda views. Click to create, drag to move (month),
   click slots to create timed events, red now-line, task dots.
   ========================================================================== */

var Views = window.Views || {};

Views.calendar = (() => {
  const U = Utils;
  const { $, $$ } = UI;

  const state = () => Store.state.ui;

  const shift = (dir) => {
    const ui = state();
    const d = U.fromISODate(ui.calDate);
    if (ui.calMode === 'month') d.setMonth(d.getMonth() + dir, 1);
    else if (ui.calMode === 'week') d.setDate(d.getDate() + dir * 7);
    else d.setDate(d.getDate() + dir);
    Store.setUI('calDate', U.toISODate(d));
    App.rerender();
  };

  /* ---------- month ---------- */
  const monthHTML = () => {
    const ui = state();
    const anchor = U.fromISODate(ui.calDate);
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const weekStart = Store.state.settings.weekStart;
    const lead = (first.getDay() - weekStart + 7) % 7;
    const start = new Date(first); start.setDate(1 - lead);
    const t = U.todayISO();
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      cells.push(d);
    }
    const dowNames = [...Array(7)].map((_, i) => U.DOW_S[(weekStart + i) % 7]);
    return `
      <div class="cal-month">
        <div class="cal-dow">${dowNames.map(n => `<div>${n}</div>`).join('')}</div>
        <div class="cal-grid">
          ${cells.map(d => {
            const iso = U.toISODate(d);
            const inMonth = d.getMonth() === anchor.getMonth();
            const evs = Store.eventsForDate(iso);
            const tasks = Store.tasksForDate(iso);
            const shown = evs.slice(0, 3);
            const extra = evs.length + tasks.length - shown.length - Math.min(tasks.length, 3 - shown.length);
            const taskShown = tasks.slice(0, Math.max(0, 3 - shown.length));
            return `
            <div class="cal-cell ${inMonth ? '' : 'other-month'} ${iso === t ? 'today' : ''}" data-day="${iso}">
              <div class="cal-daynum">${d.getDate()}</div>
              ${shown.map(e => `
                <div class="cal-evt" draggable="${e._recur ? 'false' : 'true'}" data-evt="${e.id}" ${e._recur ? 'data-recur="1"' : ''}
                     style="background:${U.colorSoftVar(e.category)};border-left-color:${U.colorVar(e.category)};color:${U.colorVar(e.category)}">
                  ${e.start ? `<b>${U.fmtTime(e.start)}</b> ` : ''}${U.esc(e.title)}
                </div>`).join('')}
              ${taskShown.map(x => `
                <div class="cal-evt is-task" draggable="true" data-caltask="${x.id}" style="background:var(--surface-3);border-left-color:var(--ink-4);color:var(--ink-2)">✓ ${U.esc(x.title)}</div>`).join('')}
              ${extra > 0 ? `<div class="cal-more">+${extra} more</div>` : ''}
            </div>`;
          }).join('')}
        </div>
      </div>`;
  };

  /* ---------- week / day (hour grid) ---------- */
  const HOUR_H = 52;
  const gridHTML = (days) => {
    const t = U.todayISO();
    const s = Store.state.settings;
    const wsMin = U.hmToMin(s.workStart), weMin = U.hmToMin(s.workEnd);
    const hours = [...Array(24)].map((_, h) => h);
    const colsCSS = `grid-template-columns:56px repeat(${days.length}, 1fr)`;
    const now = U.hmToMin(U.nowHM());

    const evtBlock = (e) => {
      const top = (U.hmToMin(e.start) / 60) * HOUR_H;
      const durMin = Math.max(24, (e.end ? U.hmToMin(e.end) : U.hmToMin(e.start) + 60) - U.hmToMin(e.start));
      const h = (durMin / 60) * HOUR_H;
      return `<div class="calw-evt" data-evt="${e.id}" style="top:${top}px;height:${h - 2}px;background:${U.colorSoftVar(e.category)};border-left-color:${U.colorVar(e.category)};color:${U.colorVar(e.category)}">
        <div>${U.esc(e.title)}</div><div class="ce-time">${U.fmtTime(e.start)}${e.end ? '–' + U.fmtTime(e.end) : ''}</div></div>`;
    };

    return `
      <div class="cal-week">
        <div class="calw-head" style="${colsCSS}">
          <div class="calw-headcell"></div>
          ${days.map(iso => { const d = U.fromISODate(iso); return `
            <div class="calw-headcell ${iso === t ? 'today' : ''}">
              <div class="calw-dow">${U.DOW_S[d.getDay()]}</div>
              <div class="calw-dom">${d.getDate()}</div>
            </div>`; }).join('')}
        </div>
        <div class="calw-allday" style="${colsCSS}">
          <div class="calw-alldaycell" style="border-left:none;display:flex;align-items:center;justify-content:flex-end;color:var(--ink-4);font-size:10px;font-weight:700;padding-right:8px">ALL-DAY</div>
          ${days.map(iso => `
            <div class="calw-alldaycell" data-allday="${iso}">
              ${Store.eventsForDate(iso).filter(e => !e.start).map(e => `
                <div class="cal-evt" data-evt="${e.id}" style="background:${U.colorSoftVar(e.category)};border-left-color:${U.colorVar(e.category)};color:${U.colorVar(e.category)}">${U.esc(e.title)}</div>`).join('')}
              ${Store.tasksForDate(iso).map(x => `<div class="cal-evt is-task" data-caltask="${x.id}" style="background:var(--surface-3);border-left-color:var(--ink-4);color:var(--ink-2)">✓ ${U.esc(x.title)}</div>`).join('')}
            </div>`).join('')}
        </div>
        <div class="calw-scroll" id="calw-scroll">
          <div class="calw-body" style="${colsCSS}">
            <div class="calw-hours">
              ${hours.map(h => `<div class="calw-hour">${h === 0 ? '' : U.fmtTime(U.pad(h) + ':00')}</div>`).join('')}
            </div>
            ${days.map(iso => `
              <div class="calw-col" data-col="${iso}">
                ${hours.map(h => `
                  <div class="calw-slot" data-slot="${iso}T${U.pad(h)}:00" style="${(h * 60 < wsMin || h * 60 >= weMin) ? 'background:var(--surface-2);opacity:.75' : ''}"></div>
                  <div class="calw-slot" data-slot="${iso}T${U.pad(h)}:30" style="${(h * 60 + 30 < wsMin || h * 60 + 30 >= weMin) ? 'background:var(--surface-2);opacity:.75' : ''}"></div>`).join('')}
                ${Store.eventsForDate(iso).filter(e => e.start).map(evtBlock).join('')}
                ${iso === t ? `<div class="calw-nowline" style="top:${(now / 60) * HOUR_H}px"></div>` : ''}
              </div>`).join('')}
          </div>
        </div>
      </div>`;
  };

  const weekHTML = () => {
    const ui = state();
    const start = U.startOfWeekISO(ui.calDate, Store.state.settings.weekStart);
    return gridHTML([...Array(7)].map((_, i) => U.addDaysISO(start, i)));
  };
  const dayHTML = () => gridHTML([state().calDate]);

  /* ---------- agenda list ---------- */
  const agendaHTML = () => {
    const ui = state();
    let html = '<div class="card" style="overflow:hidden">';
    let any = false;
    for (let i = 0; i < 14; i++) {
      const iso = U.addDaysISO(ui.calDate, i);
      const evs = Store.eventsForDate(iso);
      const tasks = Store.tasksForDate(iso);
      if (!evs.length && !tasks.length) continue;
      any = true;
      html += `<div class="list-section-head" style="background:var(--surface-2);padding-top:10px;padding-bottom:8px">${U.relDate(iso)} · ${U.fmtDateLong(iso)}</div>`;
      html += evs.map(e => `
        <div class="agenda-item" data-evt="${e.id}" style="cursor:pointer">
          <div class="agenda-time">${e.start ? U.fmtTime(e.start) : 'All day'}</div>
          <div class="agenda-line" style="background:${U.colorVar(e.category)}"></div>
          <div class="agenda-body"><div class="agenda-title">${U.esc(e.title)}</div>
          ${e.location ? `<div class="agenda-sub"><span>${U.esc(e.location)}</span></div>` : ''}</div>
        </div>`).join('');
      html += tasks.map(x => UI.taskRowHTML(x)).join('');
    }
    if (!any) html += UI.emptyHTML('calendar', 'Nothing scheduled', 'The next two weeks are wide open.');
    html += '</div>';
    return html;
  };

  /* ---------- render ---------- */
  const render = (el) => {
    const ui = state();
    const anchor = U.fromISODate(ui.calDate);
    const label = ui.calMode === 'day'
      ? U.fmtDateLong(ui.calDate)
      : `${U.MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`;

    el.innerHTML = `
      <div class="view-fade">
        <div class="cal-toolbar">
          <div class="cal-toolbar-left">
            <div class="cal-nav">
              <button class="icon-btn" id="cal-prev" title="Previous">${U.icon('chevL')}</button>
              <button class="icon-btn" id="cal-next" title="Next">${U.icon('chevR')}</button>
            </div>
            <button class="btn btn-secondary small" id="cal-today">Today</button>
            <div class="cal-month-label">${label}</div>
          </div>
          <div class="row-gap">
            <div class="seg" id="cal-seg">
              ${['month', 'week', 'day', 'agenda'].map(m => `<button data-mode="${m}" class="${ui.calMode === m ? 'active' : ''}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}
            </div>
            <button class="btn btn-primary" id="cal-new">${U.icon('plus')} Event</button>
          </div>
        </div>
        <div id="cal-body">
          ${ui.calMode === 'month' ? monthHTML() : ui.calMode === 'week' ? weekHTML() : ui.calMode === 'day' ? dayHTML() : agendaHTML()}
        </div>
      </div>`;

    U.hydrateIcons(el);
    $('#cal-prev', el).addEventListener('click', () => shift(-1));
    $('#cal-next', el).addEventListener('click', () => shift(1));
    $('#cal-today', el).addEventListener('click', () => { Store.setUI('calDate', U.todayISO()); App.rerender(); });
    $('#cal-new', el).addEventListener('click', () => UI.eventModal(null, { date: ui.calDate }));
    $$('#cal-seg button', el).forEach(b => b.addEventListener('click', () => { Store.setUI('calMode', b.dataset.mode); App.rerender(); }));

    // event + task chips
    $$('[data-evt]', el).forEach(ev => {
      ev.addEventListener('click', (e) => { e.stopPropagation(); UI.eventModal(ev.dataset.evt); });
    });
    $$('[data-caltask]', el).forEach(x => x.addEventListener('click', (e) => { e.stopPropagation(); UI.taskModal(x.dataset.caltask); }));
    UI.wireTaskRows($('#cal-body', el));

    if (ui.calMode === 'month') {
      // click empty day -> new event that day; drag event -> move
      $$('.cal-cell', el).forEach(cell => {
        cell.addEventListener('click', (e) => {
          if (e.target.closest('[data-evt]') || e.target.closest('[data-caltask]')) return;
          UI.eventModal(null, { date: cell.dataset.day });
        });
        cell.addEventListener('dragover', (e) => { e.preventDefault(); cell.classList.add('dropping'); });
        cell.addEventListener('dragleave', () => cell.classList.remove('dropping'));
        cell.addEventListener('drop', (e) => {
          e.preventDefault();
          cell.classList.remove('dropping');
          const id = e.dataTransfer.getData('text/evt');
          if (id) { Store.updateEvent(id, { date: cell.dataset.day }); UI.toast('Event moved'); }
          const tid = e.dataTransfer.getData('text/task');
          if (tid) { Store.updateTask(tid, { due: cell.dataset.day }); UI.toast('Task rescheduled'); }
        });
      });
      $$('.cal-evt[draggable="true"]', el).forEach(ev => {
        ev.addEventListener('dragstart', (e) => {
          if (ev.dataset.caltask) e.dataTransfer.setData('text/task', ev.dataset.caltask);
          else e.dataTransfer.setData('text/evt', ev.dataset.evt);
        });
      });
    }

    if (ui.calMode === 'week' || ui.calMode === 'day') {
      $$('.calw-slot', el).forEach(slot => slot.addEventListener('click', () => {
        const [date, hm] = slot.dataset.slot.split('T');
        UI.eventModal(null, { date, start: hm, end: U.minToHM(Math.min(U.hmToMin(hm) + 60, 1439)) });
      }));
      // scroll to ~8am (or now)
      const scroller = $('#calw-scroll', el);
      const target = Math.max(0, ((U.todayISO() === ui.calDate || ui.calMode === 'week' ? U.hmToMin(U.nowHM()) : 8 * 60) / 60) * HOUR_H - 140);
      scroller.scrollTop = target;
    }
  };

  return { render, shift };
})();

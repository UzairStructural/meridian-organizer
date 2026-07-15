/* ==========================================================================
   MERIDIAN — views/dashboard.js
   "Today": greeting, weather, suggestions, agenda, tasks (+ evening split),
   habits quick-check, focus widget, quick stats.
   ========================================================================== */

var Views = window.Views || {};

Views.dashboard = (() => {
  const U = Utils;
  const { $, $$ } = UI;

  /* ---------- weather (Open-Meteo, keyless) ---------- */
  let weatherCache = null; // {temp, code, high, low, ts}
  const WMO = {
    0: ['☀️', 'Clear'], 1: ['🌤', 'Mostly clear'], 2: ['⛅', 'Partly cloudy'], 3: ['☁️', 'Overcast'],
    45: ['🌫', 'Fog'], 48: ['🌫', 'Fog'], 51: ['🌦', 'Drizzle'], 53: ['🌦', 'Drizzle'], 55: ['🌧', 'Drizzle'],
    61: ['🌧', 'Rain'], 63: ['🌧', 'Rain'], 65: ['🌧', 'Heavy rain'], 66: ['🌧', 'Freezing rain'], 67: ['🌧', 'Freezing rain'],
    71: ['🌨', 'Snow'], 73: ['🌨', 'Snow'], 75: ['❄️', 'Heavy snow'], 77: ['🌨', 'Snow'],
    80: ['🌦', 'Showers'], 81: ['🌧', 'Showers'], 82: ['⛈', 'Heavy showers'],
    85: ['🌨', 'Snow showers'], 86: ['🌨', 'Snow showers'],
    95: ['⛈', 'Thunderstorm'], 96: ['⛈', 'Thunderstorm'], 99: ['⛈', 'Thunderstorm'],
  };
  const fetchWeather = async () => {
    const w = Store.state.settings.weather;
    if (!w) return null;
    if (weatherCache && Date.now() - weatherCache.ts < 30 * 60000) return weatherCache;
    try {
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${w.lat}&longitude=${w.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`);
      const data = await res.json();
      weatherCache = {
        temp: Math.round(data.current.temperature_2m),
        code: data.current.weather_code,
        high: Math.round(data.daily.temperature_2m_max[0]),
        low: Math.round(data.daily.temperature_2m_min[0]),
        ts: Date.now(),
      };
      return weatherCache;
    } catch (e) { return null; }
  };
  const enableWeather = () => {
    if (!navigator.geolocation) { UI.toast('Geolocation unavailable in this browser', { icon: 'alert' }); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        Store.setSetting('weather', { lat: +pos.coords.latitude.toFixed(3), lon: +pos.coords.longitude.toFixed(3) });
        UI.toast('Weather enabled ☀️');
      },
      () => UI.toast('Location permission declined', { icon: 'alert' })
    );
  };

  /* ---------- plan my day modal ---------- */
  const planMyDay = () => {
    const plan = AI.buildDayPlan();
    const t = U.todayISO();
    const totalMin = plan.reduce((a, p) => a + (U.hmToMin(p.end) - U.hmToMin(p.start)), 0);
    const freeMin = Store.freeSlots(t, 20).reduce((a, [x, y]) => a + (y - x), 0);
    const over = totalMin > freeMin;
    const body = plan.length ? `
      <p style="color:var(--ink-2);font-size:13px;margin-bottom:12px">Your unscheduled tasks, slotted into today's free time (10-minute buffers included):</p>
      ${plan.map((p, i) => `
        <label class="checkrow" style="padding:8px 4px;border-bottom:1px solid var(--border)">
          <input type="checkbox" checked data-plan="${i}">
          <b style="font-variant-numeric:tabular-nums">${U.fmtTime(p.start)}–${U.fmtTime(p.end)}</b>
          <span style="flex:1">${U.esc(p.title)}</span>
        </label>`).join('')}
      <div style="margin-top:12px;font-size:12px;color:${over ? 'var(--warn)' : 'var(--ink-3)'};font-weight:600">
        ${Math.round(totalMin / 6) / 10}h planned · ${Math.round(freeMin / 6) / 10}h free ${over ? '— consider trimming' : '— comfortably doable'}
      </div>`
      : `<p style="color:var(--ink-2);font-size:13.5px;line-height:1.6">Nothing to plan — every task for today either has a time already or is set for this evening. Add tasks (with estimates) and I'll slot them into your free windows.</p>`;
    UI.modal({
      title: '🗓 Plan my day',
      body,
      foot: plan.length
        ? `<button class="btn btn-ghost" data-cancel>Cancel</button><button class="btn btn-primary" id="pd-apply">Block on calendar</button>`
        : `<button class="btn btn-primary" data-cancel>Okay</button>`,
      onOpen(root) {
        $('[data-cancel]', root).addEventListener('click', UI.closeModal);
        $('#pd-apply', root)?.addEventListener('click', () => {
          let n = 0;
          $$('[data-plan]', root).forEach(cb => {
            if (!cb.checked) return;
            const p = plan[Number(cb.dataset.plan)];
            Store.addEvent({ title: p.title, date: t, start: p.start, end: p.end, category: 'teal', isBlock: true, taskId: p.taskId, reminder: 5 });
            Store.updateTask(p.taskId, { time: p.start, reminded: true }); // block's own reminder covers it
            n++;
          });
          UI.closeModal();
          UI.toast(`${U.plural(n, 'time block')} added to your calendar`);
        });
      },
    });
  };

  /* ---------- agenda ---------- */
  const agendaHTML = () => {
    const t = U.todayISO();
    const evs = Store.eventsForDate(t);
    const timed = Store.todayTasks().filter(x => x.time);
    const items = [
      ...evs.map(e => ({ kind: 'event', title: e.title, start: e.start, end: e.end, obj: e, color: e.category, sub: [e.location, e._recur ? 'repeats' : ''].filter(Boolean).join(' · ') })),
      ...timed.map(x => ({ kind: 'task', title: x.title, start: x.time, end: null, obj: x, color: 'slate', sub: x.est ? `~${x.est}m` : '' })),
    ].sort((a, b) => (a.start || '00:00').localeCompare(b.start || '00:00'));
    if (!items.length) return UI.emptyHTML('sunrise', 'A clear day', 'No events or timed tasks today. Press <b>N</b> to add something, or enjoy the space.');
    const nowMin = U.hmToMin(U.nowHM());
    let nowShown = false;
    let html = '<div class="agenda">';
    items.forEach((it) => {
      const sMin = it.start ? U.hmToMin(it.start) : null;
      const eMin = it.end ? U.hmToMin(it.end) : (sMin != null ? sMin + 30 : null);
      if (!nowShown && sMin != null && sMin > nowMin) {
        html += `<div class="agenda-now-rule"><span class="now-label">Now ${U.fmtTime(U.nowHM())}</span><span class="rule"></span></div>`;
        nowShown = true;
      }
      const past = eMin != null && eMin < nowMin;
      const current = sMin != null && sMin <= nowMin && eMin > nowMin;
      html += `
        <div class="agenda-item ${past ? 'past' : ''} ${current ? 'now' : ''}" data-agenda="${it.kind}:${it.obj.id}" style="cursor:pointer">
          <div class="agenda-time">${it.start ? U.fmtTime(it.start) : 'All day'}</div>
          <div class="agenda-line" style="${it.kind === 'event' ? `background:${U.colorVar(it.color)}` : ''}"></div>
          <div class="agenda-body">
            <div class="agenda-title">${it.kind === 'task' ? '✓ ' : ''}${U.esc(it.title)}</div>
            ${it.sub || it.end ? `<div class="agenda-sub">${it.start && it.end ? `<span>${U.fmtTime(it.start)} – ${U.fmtTime(it.end)}</span>` : ''}${it.sub ? `<span>${U.esc(it.sub)}</span>` : ''}</div>` : ''}
          </div>
        </div>`;
    });
    if (!nowShown && items.length) html += `<div class="agenda-now-rule"><span class="now-label">Now</span><span class="rule"></span></div>`;
    html += '</div>';
    return html;
  };

  /* ---------- render ---------- */
  const render = (el) => {
    const s = Store.state;
    const t = U.todayISO();
    const hour = new Date().getHours();
    const greet = hour < 5 ? 'Burning the midnight oil' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const name = s.settings.name ? `, ${s.settings.name}` : '';

    const todays = Store.todayTasks();
    const dayTasks = todays.filter(x => !x.evening);
    const eveTasks = todays.filter(x => x.evening);
    const overdue = Store.overdueTasks();
    const doneToday = Store.completedToday().length;
    const focusMin = Store.focusMinutes(t);
    const dow = new Date().getDay();
    const habitsToday = s.habits.filter(h => h.days.includes(dow));
    const habitsDone = habitsToday.filter(h => h.history[t] === 'done').length;
    const evCount = Store.eventsForDate(t).length;

    el.innerHTML = `
      <div class="view-fade">
        <div class="dash-hero">
          <div class="dash-greeting">${greet}${U.esc(name)}.</div>
          <div class="dash-meta">
            <span class="dm-item">${U.icon('calendar')} ${U.fmtDateLong(t)}</span>
            <span class="dm-item" id="dash-weather">${s.settings.weather ? '<span class="muted">…</span>' : `<button class="btn btn-ghost small" id="enable-weather">${U.icon('sun')} Enable weather</button>`}</span>
            <span class="dm-item">${U.icon('checkCircle')} ${U.plural(dayTasks.length + eveTasks.length, 'task')} today</span>
            <span class="dm-item">${U.icon('calendar')} ${U.plural(evCount, 'event')}</span>
            <span class="spacer"></span>
            <button class="btn btn-soft small" id="dash-plan">${U.icon('zap')} Plan my day</button>
          </div>
        </div>

        <div id="dash-suggest">${Suggestions.render()}</div>

        <div class="dash-grid">
          <div class="dash-col">
            <div class="card">
              <div class="card-head"><div class="card-title">${U.icon('sunrise')} Today's agenda</div>
                <button class="btn btn-ghost small" data-goto="calendar">Open calendar ${U.icon('arrowR')}</button></div>
              <div style="padding:8px 0 12px">${agendaHTML()}</div>
            </div>

            <div class="card">
              <div class="card-head"><div class="card-title">${U.icon('checkCircle')} Tasks</div>
                <button class="btn btn-ghost small" data-goto="tasks">All tasks ${U.icon('arrowR')}</button></div>
              ${overdue.length ? `<div class="list-section-head" style="color:var(--danger)">Overdue <span class="count">${overdue.length}</span></div>${overdue.slice(0, 4).map(x => UI.taskRowHTML(x)).join('')}` : ''}
              <div class="list-section-head">Today <span class="count">${dayTasks.length}</span></div>
              ${dayTasks.length ? dayTasks.map(x => UI.taskRowHTML(x)).join('') : UI.emptyHTML('check', 'Nothing due', 'Press <b>N</b> to capture a task in plain language.')}
              ${eveTasks.length ? `<div class="list-section-head">🌆 This evening <span class="count">${eveTasks.length}</span></div>${eveTasks.map(x => UI.taskRowHTML(x)).join('')}` : ''}
              <div style="padding:10px 20px 14px"><button class="btn btn-ghost small" id="dash-addtask">${U.icon('plus')} Add task</button></div>
            </div>
          </div>

          <div class="dash-col">
            <div class="stat-tiles">
              <div class="stat-tile"><div class="stat-value">${doneToday}</div><div class="stat-label">Done today</div></div>
              <div class="stat-tile"><div class="stat-value">${focusMin ? (focusMin >= 60 ? (Math.round(focusMin / 6) / 10) + 'h' : focusMin + 'm') : '0'}</div><div class="stat-label">Focus time</div></div>
              <div class="stat-tile"><div class="stat-value">${habitsToday.length ? `${habitsDone}/${habitsToday.length}` : '—'}</div><div class="stat-label">Habits</div></div>
            </div>

            <div class="card">
              <div class="card-head"><div class="card-title">${U.icon('timer')} Focus</div>
                <button class="btn btn-ghost small" data-goto="focus">Open ${U.icon('arrowR')}</button></div>
              <div class="focus-widget">
                <div class="focus-widget-time" id="dash-focus-time">25:00</div>
                <div class="focus-widget-label" id="dash-focus-label">Ready for deep work</div>
                <button class="btn btn-primary" id="dash-focus-btn">${U.icon('play')} Start session</button>
              </div>
            </div>

            <div class="card">
              <div class="card-head"><div class="card-title">${U.icon('repeat')} Habits today</div>
                <button class="btn btn-ghost small" data-goto="habits">All habits ${U.icon('arrowR')}</button></div>
              <div class="habit-mini" style="padding-bottom:8px">
                ${habitsToday.length ? habitsToday.map(h => {
                  const st = Store.habitStreak(h);
                  const v = h.history[t];
                  return `
                  <div class="habit-mini-row">
                    <div class="habit-emoji" style="background:${U.colorSoftVar(h.color)}">${U.esc(h.emoji)}</div>
                    <div class="habit-mini-name">${U.esc(h.name)}</div>
                    ${st > 0 ? `<div class="habit-streak">🔥 ${st}</div>` : ''}
                    <button class="habit-tick ${v === 'done' ? 'done' : ''}" data-habit="${h.id}" title="${v === 'done' ? 'Done — click to skip' : v === 'skip' ? 'Skipped' : 'Mark done'}">${v === 'skip' ? '<span style="font-size:11px;font-weight:800;color:var(--ink-3)">–</span>' : U.icon('check')}</button>
                  </div>`;
                }).join('') : UI.emptyHTML('repeat', 'No habits scheduled', 'Build a routine in the Habits tab.')}
              </div>
            </div>

            <div class="card">
              <div class="card-head"><div class="card-title">${U.icon('note')} Recent notes</div>
                <button class="btn btn-ghost small" data-goto="notes">All notes ${U.icon('arrowR')}</button></div>
              <div style="padding:10px 14px 14px;display:flex;flex-direction:column;gap:8px">
                ${[...s.notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3).map(n => `
                  <div class="note-card" data-note="${n.id}">
                    <div class="note-card-title">${n.pinned ? `<span class="pin">${U.icon('pin')}</span>` : ''}${U.esc(n.title)}</div>
                    <div class="note-card-excerpt">${U.esc(U.mdExcerpt(n.body, 90))}</div>
                  </div>`).join('') || UI.emptyHTML('note', 'No notes yet', 'Capture ideas, meetings and plans in markdown.')}
              </div>
            </div>
          </div>
        </div>
      </div>`;

    U.hydrateIcons(el);
    Suggestions.wire(el);
    UI.wireTaskRows(el);

    $$('[data-goto]', el).forEach(b => b.addEventListener('click', () => App.navigate(b.dataset.goto)));
    $('#dash-addtask', el).addEventListener('click', () => UI.quickAddModal());
    $('#dash-plan', el).addEventListener('click', planMyDay);
    $('#enable-weather', el)?.addEventListener('click', enableWeather);
    $('#dash-focus-btn', el).addEventListener('click', () => App.navigate('focus', { autostart: true }));
    $$('[data-habit]', el).forEach(b => b.addEventListener('click', () => {
      const v = Store.cycleHabit(b.dataset.habit, t);
      if (v === 'done') {
        const h = Store.state.habits.find(x => x.id === b.dataset.habit);
        const st = Store.habitStreak(h);
        if ([7, 21, 50, 100].includes(st)) { UI.celebrate(); UI.toast(`${st}-day streak on “${h.name}” 🔥`, { ms: 4000 }); }
      }
    }));
    $$('[data-note]', el).forEach(c => c.addEventListener('click', () => App.navigate('notes', { noteId: c.dataset.note })));
    $$('[data-agenda]', el).forEach(row => row.addEventListener('click', () => {
      const [kind, id] = row.dataset.agenda.split(':');
      if (kind === 'event') UI.eventModal(id); else UI.taskModal(id);
    }));

    // dashboard focus widget mirrors focus state
    if (Views.focus?.isRunning()) {
      $('#dash-focus-label', el).textContent = 'Session in progress';
      $('#dash-focus-btn', el).innerHTML = `${U.icon('arrowR')} Back to session`;
      U.hydrateIcons($('#dash-focus-btn', el));
    }

    // async weather fill
    if (s.settings.weather) {
      fetchWeather().then(w => {
        const slot = $('#dash-weather', el);
        if (!slot) return;
        if (w) {
          const [emoji, label] = WMO[w.code] || ['🌡', ''];
          slot.innerHTML = `${emoji} ${w.temp}° <span class="muted" style="margin-left:2px">${label} · H ${w.high}° L ${w.low}°</span>`;
        } else slot.innerHTML = '<span class="muted">Weather unavailable</span>';
      });
    }
  };

  return { render, planMyDay };
})();

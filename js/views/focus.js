/* ==========================================================================
   MERIDIAN — views/focus.js
   Pomodoro-style focus timer: progress ring, task linking, break cycles,
   session log, tab-title countdown, visibility nudge.
   ========================================================================== */

var Views = window.Views || {};

Views.focus = (() => {
  const U = Utils;
  const { $, $$ } = UI;

  // timer state survives view switches
  const T = {
    running: false,
    phase: 'focus',        // 'focus' | 'break'
    totalSec: 25 * 60,
    leftSec: 25 * 60,
    focusMin: 25,
    breakMin: 5,
    taskId: null,
    intention: '',
    interval: null,
    startedAt: null,
    endAt: null,          // wall-clock deadline — immune to tab throttling/sleep
  };

  const isRunning = () => T.running;

  const fmt = (sec) => `${Math.floor(sec / 60)}:${U.pad(sec % 60)}`;

  const setTabTitle = () => {
    if (T.running) {
      document.title = `${fmt(T.leftSec)} ${T.phase === 'focus' ? '● Focus' : '☕ Break'} — Meridian`;
    } else {
      App.updateTabBadge();
    }
  };

  const tick = () => {
    T.leftSec = Math.max(0, Math.round((T.endAt - Date.now()) / 1000));
    if (T.leftSec <= 0) return complete();
    paint();
    setTabTitle();
  };

  const start = () => {
    if (T.running) return;
    T.running = true;
    T.startedAt = T.startedAt || Date.now();
    T.endAt = Date.now() + T.leftSec * 1000;
    T.interval = setInterval(tick, 1000);
    paint();
  };
  const pause = () => {
    if (T.running && T.endAt) T.leftSec = Math.max(0, Math.round((T.endAt - Date.now()) / 1000));
    T.running = false;
    clearInterval(T.interval);
    T.endAt = null;
    paint(); setTabTitle();
  };
  const reset = (min) => {
    pause();
    T.phase = 'focus';
    T.focusMin = min || T.focusMin;
    T.totalSec = T.focusMin * 60;
    T.leftSec = T.totalSec;
    T.startedAt = null;
    paint(); setTabTitle();
  };
  const complete = () => {
    clearInterval(T.interval);
    T.running = false;
    if (T.phase === 'focus') {
      const mins = Math.round(T.totalSec / 60);
      const task = T.taskId ? Store.getTask(T.taskId) : null;
      Store.logFocus(mins, T.taskId, T.intention || task?.title || 'Focus session');
      Store.pushNotif('Focus session complete', `${mins} minutes of deep work logged. Time for a break.`, 'timer');
      App.browserNotify('Focus complete 🎉', `${mins} minutes logged. Take a ${T.breakMin}-minute break.`);
      UI.celebrate();
      T.phase = 'break';
      T.totalSec = T.breakMin * 60;
      T.leftSec = T.totalSec;
      start();
    } else {
      App.browserNotify('Break over', 'Ready for another round of deep work?');
      T.phase = 'focus';
      T.totalSec = T.focusMin * 60;
      T.leftSec = T.totalSec;
      T.startedAt = null;
      paint(); setTabTitle();
    }
    if (Store.state.ui.view === 'focus') App.rerender();
  };

  const RADIUS = 104;
  const CIRC = 2 * Math.PI * RADIUS;

  // cheap paint: update time + ring without full re-render
  const paint = () => {
    const timeEl = $('#focus-time');
    if (timeEl) {
      timeEl.textContent = fmt(T.leftSec);
      const ring = $('#focus-ring-fg');
      if (ring) ring.style.strokeDashoffset = String(CIRC * (1 - T.leftSec / T.totalSec));
      const btn = $('#focus-toggle');
      if (btn) { btn.innerHTML = T.running ? `${U.icon('pause')} Pause` : `${U.icon('play')} ${T.leftSec < T.totalSec ? 'Resume' : 'Start'}`; U.hydrateIcons(btn); }
      const ph = $('#focus-phase');
      if (ph) ph.textContent = T.phase === 'focus' ? 'Deep work' : 'Break';
    }
    const dashTime = $('#dash-focus-time');
    if (dashTime) dashTime.textContent = fmt(T.leftSec);
  };

  const render = (el, params = {}) => {
    const s = Store.state;
    const t = U.todayISO();
    const todayMin = Store.focusMinutes(t);
    const sessions = s.focusSessions.filter(x => x.date === t).sort((a, b) => b.endedAt - a.endedAt);
    const candidates = [...Store.overdueTasks(), ...Store.todayTasks()].slice(0, 12);
    const weekTotal = Store.focusByDay(7);
    const maxDay = Math.max(...weekTotal.map(d => d.minutes), 60);

    el.innerHTML = `
      <div class="view-fade focus-layout">
        <div class="card focus-stage">
          <div class="focus-ring-wrap">
            <svg class="ring" width="240" height="240" viewBox="0 0 240 240">
              <circle class="focus-ring-bg" cx="120" cy="120" r="${RADIUS}"/>
              <circle class="focus-ring-fg" id="focus-ring-fg" cx="120" cy="120" r="${RADIUS}"
                stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC * (1 - T.leftSec / T.totalSec)}"
                style="${T.phase === 'break' ? 'stroke:var(--ok)' : ''}"/>
            </svg>
            <div class="focus-ring-center">
              <div class="focus-phase" id="focus-phase">${T.phase === 'focus' ? 'Deep work' : 'Break'}</div>
              <div class="focus-time" id="focus-time">${fmt(T.leftSec)}</div>
            </div>
          </div>
          <div class="focus-controls">
            <button class="btn btn-primary large" id="focus-toggle">${T.running ? U.icon('pause') + ' Pause' : U.icon('play') + ' Start'}</button>
            <button class="btn btn-secondary large" id="focus-reset" title="Reset">${U.icon('stop')} Reset</button>
          </div>
          <div class="focus-presets">
            ${[15, 25, 50].map(m => `<button class="btn small ${T.focusMin === m ? 'btn-soft' : 'btn-ghost'}" data-preset="${m}">${m} min</button>`).join('')}
          </div>
          <div class="focus-task-link">
            <div class="row-gap" style="justify-content:center;margin-top:4px">
              <select class="input" id="focus-task" style="max-width:280px">
                <option value="">No linked task</option>
                ${candidates.map(x => `<option value="${x.id}" ${T.taskId === x.id ? 'selected' : ''}>${U.esc(x.title.slice(0, 48))}</option>`).join('')}
              </select>
            </div>
            <div class="row-gap" style="justify-content:center;margin-top:10px">
              <input class="input" id="focus-intention" placeholder="Intention — what will you finish?" value="${U.escAttr(T.intention)}" style="max-width:280px">
            </div>
          </div>
        </div>

        <div class="dash-col">
          <div class="stat-tiles">
            <div class="stat-tile"><div class="stat-value">${todayMin >= 60 ? (Math.round(todayMin / 6) / 10) + 'h' : todayMin + 'm'}</div><div class="stat-label">Today</div></div>
            <div class="stat-tile"><div class="stat-value">${sessions.length}</div><div class="stat-label">Sessions</div></div>
            <div class="stat-tile"><div class="stat-value">${(Math.round(weekTotal.reduce((a, d) => a + d.minutes, 0) / 6) / 10)}h</div><div class="stat-label">This week</div></div>
          </div>

          <div class="card">
            <div class="card-head"><div class="card-title">${U.icon('chart')} Focus this week</div></div>
            <div class="chart-wrap">
              <div class="barchart">
                ${weekTotal.map(d => `
                  <div class="bar-col">
                    <div class="bar-value">${d.minutes ? d.minutes + 'm' : ''}</div>
                    <div class="bar ${d.minutes ? '' : 'muted'}" style="height:${Math.max(4, d.minutes / maxDay * 100)}%"></div>
                    <div class="bar-label">${U.DOW_S[U.fromISODate(d.date).getDay()]}</div>
                  </div>`).join('')}
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div class="card-title">${U.icon('clock')} Today's sessions</div></div>
            <div style="padding:6px 0 10px">
              ${sessions.length ? sessions.map(x => `
                <div class="session-log-row">
                  <span class="session-log-time">${new Date(x.endedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
                  <span style="flex:1">${U.esc(x.label || 'Focus session')}</span>
                  <span class="chip ok">${x.minutes}m</span>
                </div>`).join('')
              : UI.emptyHTML('timer', 'No sessions yet', 'Deep work sessions you complete today will appear here.')}
            </div>
          </div>
        </div>
      </div>`;

    U.hydrateIcons(el);
    $('#focus-toggle', el).addEventListener('click', () => T.running ? pause() : start());
    $('#focus-reset', el).addEventListener('click', () => reset());
    $$('[data-preset]', el).forEach(b => b.addEventListener('click', () => { reset(Number(b.dataset.preset)); App.rerender(); }));
    $('#focus-task', el).addEventListener('change', (e) => {
      T.taskId = e.target.value || null;
      const task = T.taskId ? Store.getTask(T.taskId) : null;
      if (task && !$('#focus-intention', el).value) $('#focus-intention', el).value = task.title;
      T.intention = $('#focus-intention', el).value;
    });
    $('#focus-intention', el).addEventListener('input', (e) => T.intention = e.target.value);

    if (params.autostart && !T.running) start();
  };

  // gentle visibility nudge during focus
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && T.running && T.phase === 'focus') {
      // returning after being away mid-focus
      UI.toast('Welcome back — your focus timer kept running', { icon: 'timer' });
    }
  });

  return { render, isRunning };
})();

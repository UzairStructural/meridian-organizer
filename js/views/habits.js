/* ==========================================================================
   MERIDIAN — views/habits.js
   Habit cards: week dots, streaks with skip-freeze, 26-week heatmap,
   completion stats, milestone celebrations.
   ========================================================================== */

var Views = window.Views || {};

Views.habits = (() => {
  const U = Utils;
  const { $, $$ } = UI;

  const weekDots = (h) => {
    const t = U.todayISO();
    const start = U.startOfWeekISO(t, Store.state.settings.weekStart);
    return [...Array(7)].map((_, i) => {
      const iso = U.addDaysISO(start, i);
      const d = U.fromISODate(iso);
      const dow = d.getDay();
      const v = h.history[iso];
      const future = iso > t;
      const scheduled = h.days.includes(dow);
      const cls = ['habit-day-dot',
        v === 'done' ? 'done' : '',
        iso === t ? 'today' : '',
        future ? 'future' : '',
        !scheduled ? 'offday' : ''].join(' ');
      const style = v === 'done' ? `background:${U.colorVar(h.color)}` : '';
      const inner = v === 'done' ? '✓' : v === 'skip' ? '–' : d.getDate();
      return `
        <div class="habit-day">
          <div class="habit-day-label">${U.DOW_S[dow][0]}</div>
          <button class="${cls}" style="${style}" data-hd="${h.id}:${iso}" title="${U.fmtDate(iso)}${v ? ' · ' + v : ''}${scheduled ? '' : ' (off day)'}">${inner}</button>
        </div>`;
    }).join('');
  };

  const heatmap = (h) => {
    // 26 weeks x 7 days mini heatmap
    const t = U.todayISO();
    const start = U.startOfWeekISO(U.addDaysISO(t, -25 * 7), Store.state.settings.weekStart);
    let cells = '';
    for (let w = 0; w < 26; w++) {
      for (let d = 0; d < 7; d++) {
        const iso = U.addDaysISO(start, w * 7 + d);
        const v = h.history[iso];
        const style = v === 'done' ? `background:${U.colorVar(h.color)};opacity:.9` : v === 'skip' ? `background:${U.colorVar(h.color)};opacity:.28` : '';
        cells += `<div class="heat-cell" style="${style}" title="${U.fmtDate(iso)}${v ? ' · ' + v : ''}"></div>`;
      }
    }
    // grid flows column-major visually if we set grid-auto-flow: column
    return `<div class="habit-heat" style="grid-template-rows:repeat(7,1fr);grid-template-columns:repeat(26,1fr);grid-auto-flow:column">${cells}</div>`;
  };

  const monthRate = (h) => {
    const t = U.todayISO();
    let scheduled = 0, done = 0;
    for (let i = 0; i < 30; i++) {
      const iso = U.addDaysISO(t, -i);
      if (h.days.includes(U.fromISODate(iso).getDay())) {
        scheduled++;
        if (h.history[iso] === 'done') done++;
      }
    }
    return scheduled ? Math.round(done / scheduled * 100) : 0;
  };

  const render = (el) => {
    const s = Store.state;
    const t = U.todayISO();
    const dow = new Date().getDay();
    const todayHabits = s.habits.filter(h => h.days.includes(dow));
    const doneCount = todayHabits.filter(h => h.history[t] === 'done').length;

    el.innerHTML = `
      <div class="view-fade">
        <div class="row-gap" style="justify-content:space-between;margin-bottom:18px">
          <div class="row-gap">
            <div class="stat-tile" style="padding:10px 16px"><div class="stat-value" style="font-size:19px">${todayHabits.length ? `${doneCount}/${todayHabits.length}` : '—'}</div><div class="stat-label">today</div></div>
            <div class="stat-tile" style="padding:10px 16px"><div class="stat-value" style="font-size:19px">${s.habits.length ? Math.max(...s.habits.map(h => Store.habitStreak(h)), 0) : 0} 🔥</div><div class="stat-label">best active streak</div></div>
          </div>
          <button class="btn btn-primary" id="habit-new">${U.icon('plus')} New habit</button>
        </div>

        ${s.habits.length ? `<div class="habits-grid">
          ${s.habits.map(h => {
            const streak = Store.habitStreak(h);
            return `
            <div class="card habit-card">
              <div class="habit-card-head">
                <div class="habit-emoji" style="background:${U.colorSoftVar(h.color)};width:38px;height:38px;font-size:19px">${U.esc(h.emoji)}</div>
                <div style="flex:1;min-width:0">
                  <div class="habit-card-name">${U.esc(h.name)}</div>
                  <div class="card-sub">${h.days.length === 7 ? 'Every day' : h.days.length === 5 && !h.days.includes(0) && !h.days.includes(6) ? 'Weekdays' : h.days.map(d => U.DOW_S[d]).join(' ')}</div>
                </div>
                ${streak > 0 ? `<div class="habit-card-streak">🔥 ${streak}</div>` : ''}
                <button class="icon-btn tiny" data-hedit="${h.id}" title="Edit">${U.icon('edit')}</button>
              </div>
              <div class="habit-week">${weekDots(h)}</div>
              ${heatmap(h)}
              <div class="habit-card-foot">
                <span>Last 30 days: <b>${monthRate(h)}%</b></span>
                <span>skips freeze your streak</span>
              </div>
            </div>`;
          }).join('')}
        </div>`
        : `<div class="card">${UI.emptyHTML('repeat', 'Build your first habit', 'Small, consistent actions compound. Streaks here are forgiving — a skipped day freezes your streak instead of breaking it.')}<div style="text-align:center;padding-bottom:26px"><button class="btn btn-primary" id="habit-new-2">${U.icon('plus')} Create a habit</button></div></div>`}
      </div>`;

    U.hydrateIcons(el);
    $('#habit-new', el)?.addEventListener('click', () => UI.habitModal());
    $('#habit-new-2', el)?.addEventListener('click', () => UI.habitModal());
    $$('[data-hedit]', el).forEach(b => b.addEventListener('click', () => UI.habitModal(b.dataset.hedit)));
    $$('[data-hd]', el).forEach(b => b.addEventListener('click', () => {
      const [id, iso] = b.dataset.hd.split(':');
      if (iso > t) return;
      const v = Store.cycleHabit(id, iso);
      if (v === 'done' && iso === t) {
        const h = s.habits.find(x => x.id === id);
        const streak = Store.habitStreak(h);
        if ([7, 21, 50, 100].includes(streak)) { UI.celebrate(); UI.toast(`${streak}-day streak on “${h.name}” — milestone! 🔥`, { ms: 4200 }); }
      }
    }));
  };

  return { render };
})();

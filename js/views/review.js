/* ==========================================================================
   MERIDIAN — views/review.js
   Weekly review ritual (GTD-style guided checklist) + productivity stats
   + daily wrap-up (mood, reflection, deliberate rollover).
   ========================================================================== */

var Views = window.Views || {};

Views.review = (() => {
  const U = Utils;
  const { $, $$ } = UI;

  const STEPS = [
    { key: 'clear', title: 'Clear your inbox', sub: 'Give every unfiled task a list or a date — or delete it.', nav: ['tasks', { filter: 'inbox' }] },
    { key: 'overdue', title: 'Triage overdue tasks', sub: 'Reschedule deliberately or let go. Nothing lingers.', nav: ['tasks', { filter: 'overdue' }] },
    { key: 'upcoming', title: 'Look at the week ahead', sub: 'Scan next week\'s calendar. Any prep tasks to create?', nav: ['calendar'] },
    { key: 'projects', title: 'Review each list', sub: 'Does every active list have a next action?', nav: ['tasks', { filter: 'all' }] },
    { key: 'habits', title: 'Check your habits', sub: 'Which stuck? Which need adjusting? Edit schedules honestly.', nav: ['habits'] },
    { key: 'reflect', title: 'Write a weekly reflection', sub: 'Three wins, one lesson. Saved as a note.', action: 'reflect' },
  ];

  const moodEmoji = ['😖', '😕', '😐', '🙂', '😄'];

  /* ---------- daily wrap-up (shutdown ritual) ---------- */
  const shutdownModal = () => {
    const t = U.todayISO();
    const done = Store.completedToday();
    const remaining = [...Store.todayTasks(), ...Store.overdueTasks()];
    const j = Store.state.journal[t] || {};
    UI.modal({
      title: '🌙 Daily wrap-up',
      wide: true,
      body: `
        <div style="display:flex;gap:14px;margin-bottom:14px">
          <div class="stat-tile" style="flex:1"><div class="stat-value">${done.length}</div><div class="stat-label">completed</div></div>
          <div class="stat-tile" style="flex:1"><div class="stat-value">${Store.focusMinutes(t)}m</div><div class="stat-label">focus time</div></div>
          <div class="stat-tile" style="flex:1"><div class="stat-value">${remaining.length}</div><div class="stat-label">left open</div></div>
        </div>
        ${done.length ? `<div class="field"><label>Shipped today</label><div style="font-size:13px;color:var(--ink-2);line-height:1.8">${done.slice(0, 8).map(x => '✓ ' + U.esc(x.title)).join('<br>')}</div></div>` : ''}
        ${remaining.length ? `
          <div class="field"><label>Unfinished — decide deliberately</label>
          <div class="row-gap">
            <button class="btn btn-secondary small" id="sd-roll">Roll ${U.plural(remaining.length, 'task')} to tomorrow</button>
            <span class="muted" style="font-size:12px">or leave them — they'll show as overdue</span>
          </div></div>` : ''}
        <div class="field"><label>How did today feel?</label>
          <div class="row-gap" id="sd-moods">${moodEmoji.map((e, i) => `<button class="icon-choice ${j.mood === i + 1 ? 'selected' : ''}" data-mood="${i + 1}" style="font-size:19px">${e}</button>`).join('')}</div>
        </div>
        <div class="field"><label>One-line reflection <span class="muted" style="font-weight:400">(optional)</span></label>
          <input class="input" id="sd-reflect" value="${U.escAttr(j.reflection || '')}" placeholder="What made today good, hard, or memorable?">
        </div>`,
      foot: `<button class="btn btn-ghost" data-cancel>Later</button><button class="btn btn-primary" id="sd-close">Close the day</button>`,
      onOpen(root) {
        let mood = j.mood || null;
        $$('#sd-moods [data-mood]', root).forEach(b => b.addEventListener('click', () => {
          $$('#sd-moods .icon-choice', root).forEach(x => x.classList.remove('selected'));
          b.classList.add('selected'); mood = Number(b.dataset.mood);
        }));
        $('#sd-roll', root)?.addEventListener('click', (e) => {
          const tm = U.addDaysISO(t, 1);
          remaining.forEach(x => Store.updateTask(x.id, { due: tm }));
          e.currentTarget.textContent = 'Rolled ✓';
          e.currentTarget.disabled = true;
        });
        $('[data-cancel]', root).addEventListener('click', UI.closeModal);
        $('#sd-close', root).addEventListener('click', () => {
          Store.setJournal(t, { mood, reflection: $('#sd-reflect', root).value.trim() });
          UI.closeModal();
          UI.toast('Day closed. Rest well 🌙', { icon: 'moon', ms: 3600 });
        });
      },
    });
  };

  /* ---------- weekly reflection note ---------- */
  const reflectNote = () => {
    const week = U.startOfWeekISO(U.todayISO(), Store.state.settings.weekStart);
    const title = `Weekly review — ${U.fmtDate(week, { year: true })}`;
    let n = Store.findNoteByTitle(title);
    if (!n) {
      n = Store.addNote({
        title, tags: ['review'],
        body: `# ${title}\n\n## Three wins\n1. \n2. \n3. \n\n## One lesson\n\n\n## Next week's intentions\n- [ ] \n- [ ] `,
      });
    }
    App.navigate('notes', { noteId: n.id });
  };

  /* ---------- render ---------- */
  const render = (el) => {
    const s = Store.state;
    const t = U.todayISO();
    const week = U.startOfWeekISO(t, s.settings.weekStart);
    const checks = s.reviewChecks[week] || {};
    const doneSteps = STEPS.filter(x => checks[x.key]).length;

    const comp = Store.completionsByDay(7);
    const maxComp = Math.max(...comp.map(d => d.count), 4);
    const focus = Store.focusByDay(7);
    const maxFocus = Math.max(...focus.map(d => d.minutes), 60);

    const thisWeekDone = s.tasks.filter(x => x.completed && x.completedAt && U.toISODate(new Date(x.completedAt)) >= week).length;
    const weekFocusH = Math.round(focus.reduce((a, d) => a + d.minutes, 0) / 6) / 10;
    const moods = Object.entries(s.journal).filter(([d, j]) => d >= U.addDaysISO(t, -6) && j.mood);
    const avgMood = moods.length ? Math.round(moods.reduce((a, [, j]) => a + j.mood, 0) / moods.length) : null;

    // habit consistency this week
    let hSched = 0, hDone = 0;
    s.habits.forEach(h => {
      for (let i = 0; i < 7; i++) {
        const iso = U.addDaysISO(week, i);
        if (iso > t) break;
        if (h.days.includes(U.fromISODate(iso).getDay())) { hSched++; if (h.history[iso] === 'done') hDone++; }
      }
    });

    el.innerHTML = `
      <div class="view-fade review-layout">
        <div class="row-gap" style="justify-content:space-between">
          <div class="stat-tiles" style="flex:1">
            <div class="stat-tile"><div class="stat-value">${thisWeekDone}</div><div class="stat-label">Tasks done this week</div></div>
            <div class="stat-tile"><div class="stat-value">${weekFocusH}h</div><div class="stat-label">Focus this week</div></div>
            <div class="stat-tile"><div class="stat-value">${hSched ? Math.round(hDone / hSched * 100) + '%' : '—'}</div><div class="stat-label">Habit consistency</div></div>
            <div class="stat-tile"><div class="stat-value">${avgMood ? moodEmoji[avgMood - 1] : '—'}</div><div class="stat-label">Avg mood</div></div>
          </div>
          <button class="btn btn-secondary" id="rv-shutdown">${U.icon('moon')} Daily wrap-up</button>
        </div>

        <div class="dash-grid">
          <div class="dash-col">
            <div class="card">
              <div class="card-head">
                <div class="card-title">${U.icon('checkCircle')} Weekly review ritual</div>
                <span class="card-sub">${doneSteps}/${STEPS.length} this week</span>
              </div>
              <div style="padding:10px 20px 4px"><div class="progressbar"><div style="width:${doneSteps / STEPS.length * 100}%"></div></div></div>
              <div style="padding-bottom:8px">
                ${STEPS.map(st => `
                  <div class="review-check">
                    <button class="task-check ${checks[st.key] ? 'done' : ''}" data-rcheck="${st.key}">${U.icon('check')}</button>
                    <div class="review-check-body">
                      <div class="review-check-title" style="${checks[st.key] ? 'text-decoration:line-through;color:var(--ink-3)' : ''}">${st.title}</div>
                      <div class="review-check-sub">${st.sub}</div>
                    </div>
                    <button class="btn btn-ghost small" data-rgo="${st.key}">Open ${U.icon('arrowR')}</button>
                  </div>`).join('')}
              </div>
            </div>

            <div class="card">
              <div class="card-head"><div class="card-title">${U.icon('chart')} Tasks completed — last 7 days</div></div>
              <div class="chart-wrap">
                <div class="barchart">
                  ${comp.map(d => `
                    <div class="bar-col">
                      <div class="bar-value">${d.count || ''}</div>
                      <div class="bar ${d.count ? '' : 'muted'}" style="height:${Math.max(4, d.count / maxComp * 100)}%"></div>
                      <div class="bar-label">${U.DOW_S[U.fromISODate(d.date).getDay()]}</div>
                    </div>`).join('')}
                </div>
              </div>
            </div>
          </div>

          <div class="dash-col">
            <div class="card">
              <div class="card-head"><div class="card-title">${U.icon('timer')} Focus minutes — last 7 days</div></div>
              <div class="chart-wrap">
                <div class="barchart">
                  ${focus.map(d => `
                    <div class="bar-col">
                      <div class="bar-value">${d.minutes || ''}</div>
                      <div class="bar ${d.minutes ? '' : 'muted'}" style="height:${Math.max(4, d.minutes / maxFocus * 100)}%;background:var(--c-teal)"></div>
                      <div class="bar-label">${U.DOW_S[U.fromISODate(d.date).getDay()]}</div>
                    </div>`).join('')}
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-head"><div class="card-title">${U.icon('book')} Recent reflections</div></div>
              <div style="padding:8px 20px 16px;display:flex;flex-direction:column;gap:8px">
                ${Object.entries(s.journal).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 5).map(([d, j]) => `
                  <div style="display:flex;gap:10px;align-items:baseline;font-size:13px">
                    <span style="width:76px;flex-shrink:0;color:var(--ink-3);font-weight:600;font-size:12px">${U.relDate(d)}</span>
                    <span>${j.mood ? moodEmoji[j.mood - 1] : ''}</span>
                    <span style="color:var(--ink-2)">${U.esc(j.reflection || '—')}</span>
                  </div>`).join('') || `<div class="muted" style="font-size:12.5px;padding:6px 0">End your day with the wrap-up ritual and reflections will collect here.</div>`}
              </div>
            </div>
          </div>
        </div>
      </div>`;

    U.hydrateIcons(el);
    $('#rv-shutdown', el).addEventListener('click', shutdownModal);
    $$('[data-rcheck]', el).forEach(b => b.addEventListener('click', () => {
      const key = b.dataset.rcheck;
      const w = U.startOfWeekISO(U.todayISO(), s.settings.weekStart);
      s.reviewChecks[w] = s.reviewChecks[w] || {};
      s.reviewChecks[w][key] = !s.reviewChecks[w][key];
      Store.emit('review');
      const doneNow = STEPS.filter(x => s.reviewChecks[w][x.key]).length;
      if (doneNow === STEPS.length) { UI.celebrate(); UI.toast('Weekly review complete — clean slate 🎉', { ms: 4000 }); }
      App.rerender();
    }));
    $$('[data-rgo]', el).forEach(b => b.addEventListener('click', () => {
      const st = STEPS.find(x => x.key === b.dataset.rgo);
      if (st.action === 'reflect') reflectNote();
      else App.navigate(st.nav[0], st.nav[1] || {});
    }));
  };

  return { render, shutdownModal };
})();

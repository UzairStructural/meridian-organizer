/* ==========================================================================
   MERIDIAN — suggestions.js
   Rule-based smart suggestions surfaced on the dashboard. Calm, dismissible.
   ========================================================================== */

const Suggestions = (() => {
  const U = Utils;

  // A suggestion: {key, icon, title, text, actions: [{label, primary?, run}]}
  const compute = () => {
    const s = Store.state;
    const out = [];
    const t = U.todayISO();
    const hour = new Date().getHours();
    const dismissed = (key, cooloffHours = 20) => {
      const ts = s.dismissed[key];
      return ts && (Date.now() - ts) < cooloffHours * 3600000;
    };

    /* overdue nudge */
    const overdue = Store.overdueTasks();
    if (overdue.length && !dismissed('overdue')) {
      out.push({
        key: 'overdue', icon: 'alert',
        title: `${U.plural(overdue.length, 'task is', 'tasks are')} overdue`,
        text: 'Roll them forward deliberately — nothing moves silently.',
        actions: [
          { label: 'Move to today', primary: true, run: () => { overdue.forEach(x => Store.updateTask(x.id, { due: t })); UI.toast('Moved to today'); } },
          { label: 'Review', run: () => App.navigate('tasks', { filter: 'overdue' }) },
        ],
      });
    }

    /* plan my day (morning, has unscheduled tasks + free slots) */
    const todays = Store.todayTasks();
    if (hour < 12 && !dismissed('planday') && (todays.length || overdue.length)) {
      const unscheduled = todays.filter(x => !x.time);
      if (unscheduled.length >= 2) {
        out.push({
          key: 'planday', icon: 'sunrise',
          title: 'Plan your day',
          text: `${U.plural(unscheduled.length, 'task')} without a time slot. Block time for what matters before the day fills up.`,
          actions: [{ label: 'Plan my day', primary: true, run: () => Views.dashboard.planMyDay() }],
        });
      }
    }

    /* big task without subtasks -> suggest breaking down */
    if (!dismissed('breakdown')) {
      const big = todays.find(x => (x.est || 0) >= 60 && x.subtasks.length === 0 && x.priority <= 2);
      if (big) {
        const hasKey = !!s.settings.apiKey;
        out.push({
          key: 'breakdown', icon: 'zap',
          title: `Break down “${big.title.length > 34 ? big.title.slice(0, 34) + '…' : big.title}”`,
          text: hasKey
            ? 'Big tasks get done faster as a series of small wins. The assistant can draft subtasks.'
            : 'Big tasks get done faster as a series of small wins. Add 3-5 subtasks.',
          actions: hasKey
            ? [
                { label: 'Ask AI', primary: true, run: () => { App.toggleAI(true); AI.send(`Break the task "${big.title}" into 3-5 concrete subtasks.`); } },
                { label: 'Edit task', run: () => UI.taskModal(big.id) },
              ]
            : [{ label: 'Add subtasks', primary: true, run: () => UI.taskModal(big.id) }],
        });
      }
    }

    /* habit at risk (scheduled today, not done, streak >= 3, evening) */
    if (hour >= 17 && !dismissed('habit-risk', 8)) {
      const dow = new Date().getDay();
      const risky = s.habits
        .filter(h => h.days.includes(dow) && !h.history[t])
        .map(h => ({ h, streak: Store.habitStreak(h) }))
        .filter(x => x.streak >= 3)
        .sort((a, b) => b.streak - a.streak)[0];
      if (risky) {
        out.push({
          key: 'habit-risk', icon: 'fire',
          title: `Keep your ${risky.streak}-day streak alive`,
          text: `“${risky.h.name}” is still unchecked today.`,
          actions: [
            { label: 'Done ✓', primary: true, run: () => { Store.cycleHabit(risky.h.id, t); UI.toast('Streak extended 🔥'); } },
            { label: 'View habits', run: () => App.navigate('habits') },
          ],
        });
      }
    }

    /* weekly review on Sunday/Monday */
    const dow = new Date().getDay();
    if ((dow === 0 || dow === 5 || dow === 6) && !dismissed('weekly-review', 48)) {
      const weekKey = U.startOfWeekISO(t, s.settings.weekStart);
      const checks = s.reviewChecks[weekKey] || {};
      if (Object.keys(checks).length < 3) {
        out.push({
          key: 'weekly-review', icon: 'chart',
          title: 'Time for your weekly review',
          text: 'Close the loop: celebrate wins, triage stragglers, set next week’s intentions.',
          actions: [{ label: 'Start review', primary: true, run: () => App.navigate('review') }],
        });
      }
    }

    /* evening shutdown */
    if (hour >= 18 && !dismissed('shutdown', 10)) {
      const done = Store.completedToday().length;
      if (done > 0 && !(s.journal[t] && s.journal[t].mood)) {
        out.push({
          key: 'shutdown', icon: 'moon',
          title: 'Wrap up your day',
          text: `${U.plural(done, 'task')} completed. Log how today felt and close the day well.`,
          actions: [{ label: 'Daily wrap-up', primary: true, run: () => Views.review.shutdownModal() }],
        });
      }
    }

    /* focus nudge if no focus today and deep tasks exist */
    if (hour >= 9 && hour < 17 && !dismissed('focus-nudge', 8)) {
      if (Store.focusMinutes(t) === 0 && todays.some(x => (x.est || 0) >= 30)) {
        out.push({
          key: 'focus-nudge', icon: 'timer',
          title: 'No deep work yet today',
          text: 'One 25-minute focus session beats an hour of half-attention.',
          actions: [{ label: 'Start focus', primary: true, run: () => App.navigate('focus') }],
        });
      }
    }

    /* free slot + unscheduled priority task */
    if (!dismissed('timebox', 8)) {
      const slots = Store.freeSlots(t, 30);
      const candidate = todays.find(x => !x.time && x.priority <= 2 && x.est);
      if (slots.length && candidate) {
        const [start] = slots[0];
        const hm = U.minToHM(start);
        out.push({
          key: 'timebox', icon: 'clock',
          title: `Free slot at ${U.fmtTime(hm)}`,
          text: `Perfect window for “${candidate.title.length > 36 ? candidate.title.slice(0, 36) + '…' : candidate.title}” (${candidate.est}m).`,
          actions: [{
            label: 'Block it', primary: true, run: () => {
              Store.updateTask(candidate.id, { time: hm, reminded: true }); // block's own reminder covers it
              Store.addEvent({ title: candidate.title, date: t, start: hm, end: U.minToHM(Math.min(start + candidate.est, 1439)), category: 'teal', isBlock: true, taskId: candidate.id, reminder: 5 });
              UI.toast('Time blocked');
            },
          }],
        });
      }
    }

    /* inbox triage */
    if (!dismissed('inbox-triage', 40)) {
      const inbox = Store.openTasks().filter(x => !x.listId && !x.due);
      if (inbox.length >= 5) {
        out.push({
          key: 'inbox-triage', icon: 'inbox',
          title: `${inbox.length} items waiting in your Inbox`,
          text: 'Give each a date or a list — a two-minute triage keeps the system trustworthy.',
          actions: [{ label: 'Triage inbox', primary: true, run: () => App.navigate('tasks', { filter: 'inbox' }) }],
        });
      }
    }

    return out.slice(0, 3);
  };

  const render = () => {
    const items = compute();
    if (!items.length) return '';
    return `<div class="suggest-strip">${items.map(sg => `
      <div class="suggest-card" data-skey="${sg.key}">
        <div class="suggest-icon">${Utils.icon(sg.icon)}</div>
        <div class="suggest-body">
          <div class="suggest-title">${Utils.esc(sg.title)}</div>
          <div class="suggest-text">${Utils.esc(sg.text)}</div>
        </div>
        <div class="suggest-actions">
          ${sg.actions.map((a, i) => `<button class="btn small ${a.primary ? 'btn-primary' : 'btn-ghost'}" data-sact="${sg.key}:${i}">${Utils.esc(a.label)}</button>`).join('')}
          <button class="icon-btn tiny" data-sdismiss="${sg.key}" title="Dismiss">${Utils.icon('x')}</button>
        </div>
      </div>`).join('')}</div>`;
  };

  const wire = (root) => {
    const items = compute();
    UI.$$('[data-sact]', root).forEach(btn => btn.addEventListener('click', () => {
      const [key, idx] = btn.dataset.sact.split(':');
      const sg = items.find(x => x.key === key);
      sg?.actions[Number(idx)]?.run();
      Store.dismissSuggestion(key);
    }));
    UI.$$('[data-sdismiss]', root).forEach(btn => btn.addEventListener('click', () => {
      const card = btn.closest('.suggest-card');
      card.style.cssText = 'transition:all .25s ease;opacity:0;transform:translateX(14px)';
      setTimeout(() => Store.dismissSuggestion(btn.dataset.sdismiss), 240);
    }));
  };

  return { compute, render, wire };
})();

/* ==========================================================================
   MERIDIAN — ai.js
   The assistant. Two modes:
     • Local mode (no key): rule-based planner — agenda summaries, day plans,
       natural-language capture, and productivity coaching. Instant, offline.
     • Claude mode (API key in Settings): full conversational assistant that
       can read a compact snapshot of your data and apply structured actions
       (create/complete tasks, events, notes) returned as JSON.
   ========================================================================== */

const AI = (() => {
  const U = Utils;
  const $ = UI.$;
  let busy = false;

  /* ---------- context snapshot for the model ---------- */
  const snapshot = () => {
    const s = Store.state;
    const t = U.todayISO();
    const lim = (arr, n) => arr.slice(0, n);
    return {
      today: t,
      now: U.nowHM(),
      dayOfWeek: U.DOW[new Date().getDay()],
      userName: s.settings.name || null,
      workingHours: `${s.settings.workStart}–${s.settings.workEnd}`,
      lists: s.lists.map(l => ({ id: l.id, name: l.name })),
      tasksOpen: lim(Store.openTasks().sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.priority - b.priority), 30)
        .map(x => ({ id: x.id, title: x.title, due: x.due, time: x.time, priority: x.priority, est: x.est, list: Store.getList(x.listId)?.name || null, evening: x.evening || undefined })),
      overdueCount: Store.overdueTasks().length,
      completedTodayCount: Store.completedToday().length,
      eventsToday: Store.eventsForDate(t).map(e => ({ title: e.title, start: e.start, end: e.end, location: e.location || undefined })),
      eventsTomorrow: Store.eventsForDate(U.addDaysISO(t, 1)).map(e => ({ title: e.title, start: e.start, end: e.end })),
      freeSlotsToday: Store.freeSlots(t, 25).map(([a, b]) => `${U.minToHM(a)}-${U.minToHM(b)}`),
      habitsToday: s.habits.filter(h => h.days.includes(new Date().getDay())).map(h => ({ name: h.name, done: h.history[t] === 'done', streak: Store.habitStreak(h) })),
      focusMinutesToday: Store.focusMinutes(t),
      recentNotes: lim([...s.notes].sort((a, b) => b.updatedAt - a.updatedAt), 5).map(n => ({ title: n.title })),
    };
  };

  const SYSTEM = () => `You are the Meridian assistant — a calm, sharp personal-organizer copilot embedded in the Meridian app. Be concise and warm; use markdown lightly (bold, short lists). Today is ${U.fmtDateLong(U.todayISO())}.

You can modify the user's data by including ONE fenced json block anywhere in your reply, shaped as:
\`\`\`json
{"actions":[
  {"type":"create_task","title":"...","due":"YYYY-MM-DD","time":"HH:MM","priority":1,"est":30,"list":"Work","tags":["x"],"subtasks":["a","b"]},
  {"type":"create_event","title":"...","date":"YYYY-MM-DD","start":"HH:MM","end":"HH:MM","location":"..."},
  {"type":"create_note","title":"...","body":"markdown..."},
  {"type":"complete_task","id":"task id from context"},
  {"type":"update_task","id":"task id","due":"YYYY-MM-DD","time":"HH:MM","priority":2}
]}
\`\`\`
Rules: only include the block when the user asks you to add/change something (or clearly wants it). All fields except type and title/id are optional. priority is 1 (urgent) to 4 (none). Never invent task ids — only use ids present in the context. After the block, briefly confirm what you did in one line. When planning a day, prefer the user's free slots and working hours; leave buffers; don't over-schedule.

CONTEXT (the user's live data):
${JSON.stringify(snapshot())}`;

  /* ---------- structured action application ---------- */
  // model output is untrusted — validate formats before it touches the store
  const vDate = (x) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)) ? x : null;
  const vTime = (x) => (typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x)) ? x : null;
  const vStr = (x, max = 300) => typeof x === 'string' ? x.slice(0, max) : '';

  const applyActions = (actions) => {
    const applied = [];
    for (const a of (Array.isArray(actions) ? actions : [])) {
      try {
        if (a.type === 'create_task' && vStr(a.title)) {
          const list = Store.state.lists.find(l => l.name.toLowerCase() === String(a.list || '').toLowerCase());
          Store.addTask({
            title: vStr(a.title), due: vDate(a.due), time: vTime(a.time),
            priority: [1, 2, 3, 4].includes(a.priority) ? a.priority : 4,
            est: (Number.isFinite(a.est) && a.est > 0) ? Math.round(a.est) : null,
            listId: list?.id || null,
            tags: Array.isArray(a.tags) ? a.tags.map(x => vStr(x, 40)).filter(Boolean) : [],
            subtasks: (Array.isArray(a.subtasks) ? a.subtasks : []).map(st => ({ id: U.uid(), title: vStr(st), done: false })).filter(st => st.title),
          });
          applied.push({ icon: 'checkCircle', label: `Task: ${a.title}` });
        } else if (a.type === 'create_event' && vStr(a.title)) {
          Store.addEvent({ title: vStr(a.title), date: vDate(a.date) || U.todayISO(), start: vTime(a.start), end: vTime(a.end), location: vStr(a.location), category: 'teal' });
          applied.push({ icon: 'calendar', label: `Event: ${a.title}` });
        } else if (a.type === 'create_note') {
          Store.addNote({ title: vStr(a.title) || 'Note', body: typeof a.body === 'string' ? a.body : '' });
          applied.push({ icon: 'note', label: `Note: ${a.title || 'Note'}` });
        } else if (a.type === 'complete_task') {
          const t = Store.getTask(a.id);
          if (t && !t.completed) { Store.toggleTask(a.id); applied.push({ icon: 'check', label: `Completed: ${t.title}` }); }
        } else if (a.type === 'update_task') {
          const t = Store.getTask(a.id);
          if (t) {
            const patch = {};
            if (a.due !== undefined) patch.due = vDate(a.due);
            if (a.time !== undefined) patch.time = vTime(a.time);
            if ([1, 2, 3, 4].includes(a.priority)) patch.priority = a.priority;
            if (Number.isFinite(a.est) && a.est > 0) patch.est = Math.round(a.est);
            if (vStr(a.title)) patch.title = vStr(a.title);
            Store.updateTask(a.id, patch);
            applied.push({ icon: 'edit', label: `Updated: ${t.title}` });
          }
        }
      } catch (e) { console.error('action failed', a, e); }
    }
    return applied;
  };

  const extractActions = (text) => {
    const m = text.match(/```json\s*([\s\S]*?)```/);
    if (!m) return { clean: text, actions: [] };
    let actions = [];
    try { actions = JSON.parse(m[1]).actions || []; } catch (e) { /* malformed — show raw */ return { clean: text, actions: [] }; }
    return { clean: text.replace(m[0], '').trim(), actions };
  };

  /* ---------- Claude API ---------- */
  const callClaude = async (messages) => {
    const s = Store.state.settings;
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': s.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: s.aiModel || 'claude-sonnet-5',
        max_tokens: 1200,
        system: SYSTEM(),
        messages: messages.map(m => ({ role: m.role, content: m.content })),
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error?.message || `API error ${res.status}`);
    }
    const data = await res.json();
    return (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  };

  /* ---------- local (offline) assistant ---------- */
  const localReply = (input) => {
    const q = input.toLowerCase();
    const s = Store.state;
    const t = U.todayISO();

    // capture intents: "add task ...", "remind me to ...", "schedule ..."
    let m = input.match(/^(?:add (?:a )?task|todo)[:\s]+(.+)/i) || input.match(/^remind me to\s+(.+)/i);
    if (m) {
      const p = U.parseQuickAdd(m[1], s.lists);
      Store.addTask({ title: p.title, due: p.date, time: p.time, priority: p.priority, tags: p.tags, listId: p.listId });
      return { text: `Added **${p.title}**${p.date ? ` for ${U.relDate(p.date)}` : ''}${p.time ? ` at ${U.fmtTime(p.time)}` : ''}. ✓`, actions: [{ icon: 'checkCircle', label: `Task: ${p.title}` }] };
    }
    m = input.match(/^(?:add (?:an )?event|schedule)[:\s]+(.+)/i);
    if (m) {
      const p = U.parseQuickAdd(m[1], s.lists);
      Store.addEvent({ title: p.title, date: p.date || t, start: p.time, end: p.time ? U.minToHM(Math.min(U.hmToMin(p.time) + 60, 1439)) : null });
      return { text: `Scheduled **${p.title}** on ${U.relDate(p.date || t)}${p.time ? ` at ${U.fmtTime(p.time)}` : ''}. 📅`, actions: [{ icon: 'calendar', label: `Event: ${p.title}` }] };
    }
    m = input.match(/^(?:add (?:a )?note|note)[:\s]+(.+)/i);
    if (m) {
      Store.addNote({ title: m[1].trim() });
      return { text: `Created note **${m[1].trim()}**. Open Notes to write it up. 📝`, actions: [{ icon: 'note', label: `Note: ${m[1].trim()}` }] };
    }

    // plan my day
    if (/plan\s+(my\s+)?day|schedule\s+my\s+day|time.?block/i.test(q)) {
      const plan = buildDayPlan();
      if (!plan.length) return { text: 'Your day looks clear — no unscheduled tasks with estimates. Add estimates to tasks and I can slot them into your free time.' };
      const lines = plan.map(p => `- **${U.fmtTime(p.start)}–${U.fmtTime(p.end)}** · ${p.title}`).join('\n');
      return {
        text: `Here's a plan for your remaining free time today:\n\n${lines}\n\nSay **"apply the plan"** and I'll block these on your calendar.`,
        _plan: plan,
        _planDate: t,
      };
    }
    if (/apply (the )?plan/i.test(q)) {
      const last = [...s.aiChat].reverse().find(x => x._plan && x._planDate === t);
      if (!last) return { text: 'I don\'t have a pending plan for today — ask me to *plan my day* first.' };
      const applied = [];
      last._plan.forEach(p => {
        Store.addEvent({ title: p.title, date: t, start: p.start, end: p.end, category: 'teal', isBlock: true, taskId: p.taskId, reminder: 5 });
        if (p.taskId) Store.updateTask(p.taskId, { time: p.start, reminded: true });
        applied.push({ icon: 'calendar', label: `${U.fmtTime(p.start)} · ${p.title}` });
      });
      delete last._plan; // a plan applies once — no double-booking on a repeated "apply"
      return { text: `Done — ${U.plural(applied.length, 'block')} added to today's calendar. Go get it. 💪`, actions: applied };
    }

    // summaries
    if (/summar|overview|what('| i)?s (on|up|my)|my day|today/i.test(q)) {
      const evs = Store.eventsForDate(t);
      const tasks = Store.todayTasks();
      const od = Store.overdueTasks();
      const habits = s.habits.filter(h => h.days.includes(new Date().getDay()));
      const habitsDone = habits.filter(h => h.history[t] === 'done').length;
      let txt = `**${U.fmtDateLong(t)}**\n\n`;
      txt += evs.length ? `📅 **${U.plural(evs.length, 'event')}:** ${evs.map(e => `${e.title}${e.start ? ` (${U.fmtTime(e.start)})` : ''}`).join(' · ')}\n\n` : '📅 No events today — a rare open day.\n\n';
      txt += tasks.length ? `✓ **${U.plural(tasks.length, 'task')} due:** ${tasks.slice(0, 5).map(x => x.title).join(' · ')}${tasks.length > 5 ? '…' : ''}\n\n` : '✓ No tasks due today.\n\n';
      if (od.length) txt += `⚠️ **${U.plural(od.length, 'overdue task')}** need a decision.\n\n`;
      if (habits.length) txt += `🔄 Habits: ${habitsDone}/${habits.length} done.`;
      return { text: txt.trim() };
    }

    if (/what should i (do|work on|focus)/i.test(q)) {
      const cand = [...Store.overdueTasks(), ...Store.todayTasks()].sort((a, b) => a.priority - b.priority)[0];
      if (!cand) return { text: 'Nothing urgent on deck. Pick something from Upcoming, start a focus session, or take the win and rest. 🌤' };
      return { text: `Start with **${cand.title}**${cand.est ? ` (~${cand.est}m)` : ''} — it's your highest-leverage open item${cand.due && U.isPastDate(cand.due) ? ' and it\'s overdue' : ''}. Want a focus session? Head to **Focus** and link it.` };
    }

    if (/help|what can you do/i.test(q)) {
      return { text: `I run in **local mode** right now — instant and fully offline. I can:\n\n- **Capture:** "add task call mom tomorrow 6pm #family !high" · "schedule dentist fri 3pm" · "note: trip ideas"\n- **Plan:** "plan my day" then "apply the plan"\n- **Brief you:** "summarize my day" · "what should I work on?"\n\nAdd a **Claude API key** in Settings and I become fully conversational — I'll see your whole schedule, break down projects, draft notes, and reshuffle your week on request.` };
    }

    // default
    return { text: `I caught that, but in local mode I'm best at capture and planning. Try:\n\n- "add task ${input.length < 40 ? input : 'review budget tomorrow'}"\n- "plan my day"\n- "summarize my day"\n\nOr add a Claude API key in **Settings → AI** for the full assistant.` };
  };

  // greedy day-planner used by local mode + dashboard button
  const buildDayPlan = () => {
    const t = U.todayISO();
    const slots = Store.freeSlots(t, 20).map(([a, b]) => [a, b]);
    const tasks = [...Store.overdueTasks(), ...Store.todayTasks()]
      .filter(x => !x.time && !x.evening)
      .sort((a, b) => a.priority - b.priority || (b.est || 0) - (a.est || 0));
    const plan = [];
    for (const task of tasks) {
      const need = Math.min(task.est || 30, 120);
      for (const slot of slots) {
        if (slot[1] - slot[0] >= need) {
          plan.push({ taskId: task.id, title: task.title, start: U.minToHM(slot[0]), end: U.minToHM(slot[0] + need) });
          slot[0] += need + 10; // 10-min buffer
          break;
        }
      }
      if (plan.length >= 6) break;
    }
    return plan;
  };

  /* ---------- chat UI ---------- */
  const scroll = () => { const b = $('#ai-body'); b.scrollTop = b.scrollHeight; };

  const msgHTML = (m) => {
    const applied = (m.actions || []).map(a =>
      `<div class="ai-action-chip">${U.icon(a.icon || 'check')} <span>${U.esc(a.label)}</span></div>`).join('');
    return `<div class="ai-msg ${m.role}">
      <div class="bubble">${m.role === 'assistant' ? `<div class="md">${U.renderMD(m.content)}</div>` : U.esc(m.content)}</div>
      ${applied ? `<div class="ai-actions-applied">${applied}</div>` : ''}
    </div>`;
  };

  const SUGGESTIONS_EMPTY = ['Plan my day', 'Summarize my day', 'What should I work on?', 'Add task: '];

  const render = () => {
    const s = Store.state;
    const body = $('#ai-body');
    const hasKey = !!s.settings.apiKey;
    $('#ai-status').textContent = hasKey ? `Claude · ${s.settings.aiModel || 'claude-sonnet-5'}` : 'Local mode — add API key for full power';
    if (!s.aiChat.length) {
      body.innerHTML = `
        <div class="ai-empty">
          <div class="ai-empty-mark">${U.icon('sparkle')}</div>
          <div class="ai-empty-title">Hey${s.settings.name ? ', ' + U.esc(s.settings.name) : ''} 👋</div>
          <div class="ai-empty-text">I can capture tasks in plain language, plan your day around your calendar, and brief you on what matters.${hasKey ? '' : '<br><br>Running in <b>local mode</b> — instant &amp; offline. Add a Claude API key in Settings for the full assistant.'}</div>
        </div>`;
    } else {
      body.innerHTML = s.aiChat.map(msgHTML).join('') + (busy ? '<div class="ai-typing"><span></span><span></span><span></span></div>' : '');
    }
    $('#ai-suggest').innerHTML = SUGGESTIONS_EMPTY.map(x => `<button data-aisug="${U.escAttr(x)}">${U.esc(x)}</button>`).join('');
    UI.$$('[data-aisug]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.aisug;
      if (v.endsWith(': ')) { $('#ai-input').value = v; $('#ai-input').focus(); }
      else send(v);
    }));
    scroll();
  };

  const send = async (text) => {
    text = (text || '').trim();
    if (!text || busy) return;
    const s = Store.state;
    const chatRef = s.aiChat; // detect "clear conversation" during an in-flight request
    chatRef.push({ role: 'user', content: text });
    busy = true;
    render();
    try {
      if (s.settings.apiKey) {
        const history = chatRef.slice(-16).map(m => ({ role: m.role, content: m.content }));
        const raw = await callClaude(history);
        const { clean, actions } = extractActions(raw);
        if (Store.state.aiChat !== chatRef) { busy = false; render(); return; }
        const applied = applyActions(actions);
        chatRef.push({ role: 'assistant', content: clean || 'Done.', actions: applied });
        if (applied.length) UI.toast(`Assistant applied ${U.plural(applied.length, 'change')}`);
      } else {
        await new Promise(r => setTimeout(r, 350)); // tiny beat so it feels conversational
        if (Store.state.aiChat !== chatRef) { busy = false; render(); return; }
        const reply = localReply(text);
        chatRef.push({ role: 'assistant', content: reply.text, actions: reply.actions, _plan: reply._plan, _planDate: reply._planDate });
      }
    } catch (e) {
      if (Store.state.aiChat === chatRef) chatRef.push({ role: 'assistant', content: `⚠️ ${e.message}\n\nCheck your API key in **Settings → AI**, or clear it to use local mode.` });
    }
    busy = false;
    Store.emit('ai');
    render();
  };

  const clear = () => { Store.state.aiChat = []; Store.emit('ai'); render(); };

  const wire = () => {
    const form = $('#ai-form');
    const input = $('#ai-input');
    form.addEventListener('submit', (e) => { e.preventDefault(); const v = input.value; input.value = ''; autosize(); send(v); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
    });
    const autosize = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 130) + 'px'; };
    input.addEventListener('input', autosize);
    $('#ai-clear').addEventListener('click', clear);
    $('#ai-close').addEventListener('click', () => App.toggleAI(false));
  };

  return { render, send, wire, buildDayPlan, snapshot };
})();

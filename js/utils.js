/* ==========================================================================
   MERIDIAN — utils.js
   Icons, date helpers, natural-language parsing, markdown, misc helpers.
   ========================================================================== */

const Utils = (() => {

  /* ---------- ids ---------- */
  const uid = () => 'id_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

  /* ---------- escaping ---------- */
  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const escAttr = esc;

  /* ---------- dates ---------- */
  const DAY_MS = 86400000;
  const pad = (n) => String(n).padStart(2, '0');

  // local date -> 'YYYY-MM-DD'
  const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // 'YYYY-MM-DD' -> local Date at midnight
  const fromISODate = (iso) => {
    if (!iso) return null;
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const todayISO = () => toISODate(new Date());
  const addDaysISO = (iso, n) => { const d = fromISODate(iso); d.setDate(d.getDate() + n); return toISODate(d); };
  const isToday = (iso) => iso === todayISO();
  const isPastDate = (iso) => iso && iso < todayISO();
  const startOfWeekISO = (iso, weekStart = 1) => {
    const d = fromISODate(iso || todayISO());
    const diff = (d.getDay() - weekStart + 7) % 7;
    d.setDate(d.getDate() - diff);
    return toISODate(d);
  };

  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const MONTHS_S = MONTHS.map(m => m.slice(0, 3));
  const DOW = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const DOW_S = DOW.map(d => d.slice(0, 3));

  const fmtDate = (iso, opts = {}) => {
    const d = fromISODate(iso);
    if (!d) return '';
    const withYear = opts.year || d.getFullYear() !== new Date().getFullYear();
    return `${MONTHS_S[d.getMonth()]} ${d.getDate()}${withYear ? ', ' + d.getFullYear() : ''}`;
  };
  const fmtDateLong = (iso) => {
    const d = fromISODate(iso);
    return `${DOW[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
  };
  // 'HH:MM' (24h) -> '9:30 AM'
  const fmtTime = (hm) => {
    if (!hm) return '';
    const [h, m] = hm.split(':').map(Number);
    const ap = h >= 12 ? 'PM' : 'AM';
    const hh = h % 12 === 0 ? 12 : h % 12;
    return m === 0 ? `${hh} ${ap}` : `${hh}:${pad(m)} ${ap}`;
  };
  const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const hmToMin = (hm) => { if (!hm) return null; const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
  const minToHM = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;

  // human-friendly relative date: Today / Tomorrow / Yesterday / Mon, Jan 5
  const relDate = (iso) => {
    if (!iso) return '';
    const t = todayISO();
    if (iso === t) return 'Today';
    if (iso === addDaysISO(t, 1)) return 'Tomorrow';
    if (iso === addDaysISO(t, -1)) return 'Yesterday';
    const d = fromISODate(iso);
    const diff = Math.round((d - fromISODate(t)) / DAY_MS);
    if (diff > 1 && diff < 7) return DOW[d.getDay()];
    return fmtDate(iso);
  };

  const timeAgo = (ts) => {
    const s = Math.floor((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
    return fmtDate(toISODate(new Date(ts)));
  };

  /* ---------- natural language date/time parsing ---------- */
  // Parses things like: "tomorrow 3pm", "next friday", "jan 15", "in 2 weeks", "today at 14:30"
  // Returns {date:'YYYY-MM-DD'|null, time:'HH:MM'|null, matchedText:[...] }
  const parseNL = (text) => {
    let src = ' ' + text + ' ';
    const matched = [];
    let date = null, time = null;
    const eat = (re) => {
      const m = src.match(re);
      if (m) { matched.push(m[0].trim()); src = src.replace(re, ' '); }
      return m;
    };

    // times: "at 3pm", "3:30pm", "15:00", "at 9"
    let m = eat(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm)?(?=[\s,.!])/i);
    if (m) {
      let h = Number(m[1]); const min = Number(m[2]);
      const ap = (m[3] || '').toLowerCase();
      if (ap === 'pm' && h < 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
      time = `${pad(h)}:${pad(min)}`;
    } else {
      m = eat(/\s(?:at\s+)?(1[0-2]|[1-9])\s*(am|pm)(?=[\s,.!])/i);
      if (m) {
        let h = Number(m[1]); const ap = m[2].toLowerCase();
        if (ap === 'pm' && h < 12) h += 12;
        if (ap === 'am' && h === 12) h = 0;
        time = `${pad(h)}:00`;
      }
    }

    const t = todayISO();
    if (eat(/\stoday(?=[\s,.!])/i)) date = t;
    else if (eat(/\stomorrow(?=[\s,.!])/i) || eat(/\stmrw?(?=[\s,.!])/i)) date = addDaysISO(t, 1);
    else if (eat(/\sday after tomorrow(?=[\s,.!])/i)) date = addDaysISO(t, 2);
    else if (eat(/\snext week(?=[\s,.!])/i)) date = addDaysISO(startOfWeekISO(t), 7);
    else if (eat(/\snext month(?=[\s,.!])/i)) { const d = new Date(); d.setMonth(d.getMonth() + 1, 1); date = toISODate(d); }
    else if (eat(/\stonight(?=[\s,.!])/i)) { date = t; if (!time) time = '19:00'; }
    else if (eat(/\sthis weekend(?=[\s,.!])/i)) {
      const d = fromISODate(t); const toSat = (6 - d.getDay() + 7) % 7 || 7; date = addDaysISO(t, d.getDay() === 6 ? 0 : toSat);
    }
    else {
      // "in N days/weeks/months"
      m = eat(/\sin\s+(\d+)\s+(day|week|month)s?(?=[\s,.!])/i);
      if (m) {
        const n = Number(m[1]); const unit = m[2].toLowerCase();
        if (unit === 'day') date = addDaysISO(t, n);
        else if (unit === 'week') date = addDaysISO(t, n * 7);
        else { const d = new Date(); d.setMonth(d.getMonth() + n); date = toISODate(d); }
      }
      // "(next|this) friday" or bare weekday
      if (!date) {
        m = eat(/\s(next\s+|this\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?=[\s,.!])/i);
        if (m) {
          const names = ['sun','mon','tue','wed','thu','fri','sat'];
          const target = names.findIndex(n => m[2].toLowerCase().startsWith(n));
          const d = fromISODate(t);
          let diff = (target - d.getDay() + 7) % 7;
          if (diff === 0) diff = 7;
          if ((m[1] || '').trim().toLowerCase() === 'next' && diff < 7) diff += 0; // "next fri" = coming friday (common usage)
          date = addDaysISO(t, diff);
        }
      }
      // "jan 15" / "15 jan" / "january 15"
      if (!date) {
        const monthRe = MONTHS.map(x => x.toLowerCase()).join('|') + '|' + MONTHS_S.map(x => x.toLowerCase()).join('|');
        m = eat(new RegExp(`\\s(?:on\\s+)?(${monthRe})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?=[\\s,.!])`, 'i'));
        let mo = null, day = null;
        if (m) { mo = m[1]; day = Number(m[2]); }
        else {
          m = eat(new RegExp(`\\s(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthRe})(?=[\\s,.!])`, 'i'));
          if (m) { mo = m[2]; day = Number(m[1]); }
        }
        if (mo) {
          const mi = MONTHS.findIndex(x => x.toLowerCase().startsWith(mo.toLowerCase().slice(0, 3)));
          const now = new Date();
          let y = now.getFullYear();
          const candidate = new Date(y, mi, day);
          if (toISODate(candidate) < t) y += 1;
          date = toISODate(new Date(y, mi, day));
        }
      }
      // ISO date literal
      if (!date) {
        m = eat(/\s(\d{4}-\d{2}-\d{2})(?=[\s,.!])/);
        if (m) date = m[1];
      }
    }

    if (time && !date) date = t;

    return { date, time, matched, rest: src.replace(/\s+/g, ' ').trim() };
  };

  // Full quick-add parser: "Review budget tomorrow 2pm #finance @Work !high"
  const parseQuickAdd = (text, lists = []) => {
    let title = ' ' + text + ' ';
    const out = { title: '', date: null, time: null, priority: 4, tags: [], listId: null, chips: [] };

    // priority: !high/!1  !medium/!2  !low/!3  or p1..p3
    let m = title.match(/\s!(high|urgent|1)(?=[\s,.!])/i) || title.match(/\sp1(?=[\s,.!])/i);
    if (m) { out.priority = 1; out.chips.push({ k: 'priority', label: 'Priority 1' }); title = title.replace(m[0], ' '); }
    else if ((m = title.match(/\s!(med(?:ium)?|2)(?=[\s,.!])/i) || title.match(/\sp2(?=[\s,.!])/i))) { out.priority = 2; out.chips.push({ k: 'priority', label: 'Priority 2' }); title = title.replace(m[0], ' '); }
    else if ((m = title.match(/\s!(low|3)(?=[\s,.!])/i) || title.match(/\sp3(?=[\s,.!])/i))) { out.priority = 3; out.chips.push({ k: 'priority', label: 'Priority 3' }); title = title.replace(m[0], ' '); }

    // tags: #tag
    let tm;
    while ((tm = title.match(/\s#([\w-]+)/))) {
      out.tags.push(tm[1]);
      out.chips.push({ k: 'tag', label: '#' + tm[1] });
      title = title.replace(tm[0], ' ');
    }

    // list: @ListName (match against known lists, case-insensitive, prefix ok)
    // tokens that match no list stay in the title instead of vanishing
    const atRe = /\s@([\w-]+)/g;
    let lm;
    const consumed = [];
    while ((lm = atRe.exec(title))) {
      const name = lm[1].toLowerCase();
      const hit = lists.find(l => l.name.toLowerCase() === name) || lists.find(l => l.name.toLowerCase().startsWith(name));
      if (hit && !out.listId) {
        out.listId = hit.id;
        out.chips.push({ k: 'list', label: hit.name });
        consumed.push(lm[0]);
      }
    }
    consumed.forEach(tok => { title = title.replace(tok, ' '); });

    const nl = parseNL(title);
    out.date = nl.date; out.time = nl.time;
    if (nl.date) out.chips.push({ k: 'date', label: relDate(nl.date) + (nl.time ? ' ' + fmtTime(nl.time) : '') });
    out.title = nl.rest.replace(/\s+/g, ' ').trim();
    return out;
  };

  /* ---------- markdown (small, safe renderer) ---------- */
  const renderMD = (src) => {
    if (!src) return '';
    const lines = String(src).split('\n');
    let html = '', inCode = false, codeBuf = [], listStack = null, inQuote = false;

    const closeList = () => { if (listStack) { html += `</${listStack}>`; listStack = null; } };
    const closeQuote = () => { if (inQuote) { html += '</blockquote>'; inQuote = false; } };

    const inline = (s) => {
      s = esc(s);
      s = s.replace(/\[\[([^\]]+)\]\]/g, (_, p) => `<span class="wikilink" data-wikilink="${escAttr(p.trim())}">${esc(p.trim())}</span>`);
      s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
      s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
      s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
      s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
      return s;
    };

    lines.forEach((line, i) => {
      if (line.trim().startsWith('```')) {
        if (inCode) { html += `<pre><code>${esc(codeBuf.join('\n'))}</code></pre>`; codeBuf = []; inCode = false; }
        else { closeList(); closeQuote(); inCode = true; }
        return;
      }
      if (inCode) { codeBuf.push(line); return; }

      const h = line.match(/^(#{1,3})\s+(.*)/);
      if (h) { closeList(); closeQuote(); html += `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`; return; }

      if (/^(\s*)([-*+])\s+\[( |x|X)\]\s+/.test(line)) {
        closeList(); closeQuote();
        const cm = line.match(/^\s*[-*+]\s+\[( |x|X)\]\s+(.*)/);
        const done = cm[1].toLowerCase() === 'x';
        html += `<div class="md-check ${done ? 'done' : ''}"><input type="checkbox" data-mdline="${i}" ${done ? 'checked' : ''}><label>${inline(cm[2])}</label></div>`;
        return;
      }
      const li = line.match(/^\s*([-*+]|\d+\.)\s+(.*)/);
      if (li) {
        closeQuote();
        const type = /^\d+\.$/.test(li[1]) ? 'ol' : 'ul';
        if (listStack !== type) { closeList(); html += `<${type}>`; listStack = type; }
        html += `<li>${inline(li[2])}</li>`;
        return;
      }
      closeList();
      if (/^>\s?/.test(line)) {
        if (!inQuote) { html += '<blockquote>'; inQuote = true; }
        html += `<p>${inline(line.replace(/^>\s?/, ''))}</p>`;
        return;
      }
      closeQuote();
      if (/^(-{3,}|\*{3,})\s*$/.test(line)) { html += '<hr>'; return; }
      if (line.trim() === '') return;
      html += `<p>${inline(line)}</p>`;
    });
    if (inCode) html += `<pre><code>${esc(codeBuf.join('\n'))}</code></pre>`;
    closeList(); closeQuote();
    return html;
  };

  const mdExcerpt = (src, len = 110) => {
    const plain = String(src || '').replace(/[#*`>\[\]]|\[\[|\]\]|- \[.\]/g, '').replace(/\s+/g, ' ').trim();
    return plain.length > len ? plain.slice(0, len) + '…' : plain;
  };

  /* ---------- icons (Feather-style, inline SVG) ---------- */
  const svg = (paths, vb = '0 0 24 24') =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

  const ICONS = {
    home: svg('<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>'),
    calendar: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'),
    check: svg('<polyline points="20 6 9 17 4 12"/>'),
    checkCircle: svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'),
    circle: svg('<circle cx="12" cy="12" r="10"/>'),
    note: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>'),
    repeat: svg('<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>'),
    timer: svg('<circle cx="12" cy="13" r="8"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="10" y1="1" x2="14" y2="1"/>'),
    chart: svg('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>'),
    settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    plus: svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    search: svg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'),
    bell: svg('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'),
    sun: svg('<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'),
    moon: svg('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'),
    sparkle: svg('<path d="M12 3l1.9 5.7a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-2a2 2 0 0 0 1.3-1.3z"/>'),
    send: svg('<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>'),
    x: svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
    chevL: svg('<polyline points="15 18 9 12 15 6"/>'),
    chevR: svg('<polyline points="9 18 15 12 9 6"/>'),
    chevD: svg('<polyline points="6 9 12 15 18 9"/>'),
    dots: svg('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>'),
    trash: svg('<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'),
    edit: svg('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>'),
    pin: svg('<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1z"/>'),
    tag: svg('<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>'),
    clock: svg('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'),
    alert: svg('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'),
    flag: svg('<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>'),
    inbox: svg('<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>'),
    arrowR: svg('<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>'),
    play: svg('<polygon points="5 3 19 12 5 21 5 3"/>'),
    pause: svg('<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'),
    stop: svg('<rect x="5" y="5" width="14" height="14" rx="2"/>'),
    fire: svg('<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>'),
    map: svg('<polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/>'),
    folder: svg('<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>'),
    download: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'),
    upload: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>'),
    sidebar: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/>'),
    zap: svg('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'),
    coffee: svg('<path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/>'),
    eye: svg('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'),
    layout: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/>'),
    grid: svg('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>'),
    list: svg('<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>'),
    mapPin: svg('<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>'),
    sunrise: svg('<path d="M17 18a5 5 0 0 0-10 0"/><line x1="12" y1="2" x2="12" y2="9"/><line x1="4.22" y1="10.22" x2="5.64" y2="11.64"/><line x1="1" y1="18" x2="3" y2="18"/><line x1="21" y1="18" x2="23" y2="18"/><line x1="18.36" y1="11.64" x2="19.78" y2="10.22"/><line x1="23" y1="22" x2="1" y2="22"/><polyline points="8 6 12 2 16 6"/>'),
    target: svg('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>'),
    key: svg('<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/>'),
    keyboard: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6" y2="10"/><line x1="10" y1="10" x2="10" y2="10"/><line x1="14" y1="10" x2="14" y2="10"/><line x1="18" y1="10" x2="18" y2="10"/><line x1="8" y1="14" x2="16" y2="14"/>'),
    snooze: svg('<circle cx="12" cy="13" r="8"/><path d="M10 10h4l-4 5h4"/><line x1="10" y1="1" x2="14" y2="1"/>'),
    palette: svg('<circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>'),
    command: svg('<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"/>'),
    book: svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>'),
  };

  const icon = (name) => ICONS[name] || ICONS.circle;

  // hydrate <span data-icon="name"> inside a root element
  const hydrateIcons = (root = document) => {
    root.querySelectorAll('[data-icon]').forEach(el => {
      const n = el.getAttribute('data-icon');
      if (n && !el.firstElementChild) el.innerHTML = icon(n);
    });
  };

  /* ---------- category colors ---------- */
  const COLORS = ['coral', 'amber', 'grass', 'sky', 'violet', 'rose', 'teal', 'slate'];
  const colorVar = (c) => `var(--c-${COLORS.includes(c) ? c : 'slate'})`;
  const colorSoftVar = (c) => `var(--c-${COLORS.includes(c) ? c : 'slate'}-soft)`;

  /* ---------- misc ---------- */
  const debounce = (fn, ms) => {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  };

  const fuzzyMatch = (needle, haystack) => {
    needle = needle.toLowerCase(); haystack = (haystack || '').toLowerCase();
    if (haystack.includes(needle)) return true;
    let i = 0;
    for (const ch of haystack) { if (ch === needle[i]) i++; if (i === needle.length) return true; }
    return i === needle.length;
  };

  const plural = (n, s, p) => `${n} ${n === 1 ? s : (p || s + 's')}`;

  const download = (filename, text, type = 'application/json') => {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 200);
  };

  return {
    uid, esc, escAttr,
    DAY_MS, pad, toISODate, fromISODate, todayISO, addDaysISO, isToday, isPastDate, startOfWeekISO,
    MONTHS, MONTHS_S, DOW, DOW_S,
    fmtDate, fmtDateLong, fmtTime, nowHM, hmToMin, minToHM, relDate, timeAgo,
    parseNL, parseQuickAdd,
    renderMD, mdExcerpt,
    ICONS, icon, hydrateIcons,
    COLORS, colorVar, colorSoftVar,
    debounce, fuzzyMatch, plural, download,
  };
})();

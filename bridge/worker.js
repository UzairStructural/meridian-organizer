/* ==========================================================================
   MERIDIAN BRIDGE — Cloudflare Worker
   Receives OMI memory webhooks, uses Claude to extract organizer items, and
   serves an append-only inbox + a last-write-wins state mirror to the Meridian
   app. All per-user data is namespaced by a secret key carried in the URL path.

   Bindings required (see wrangler.toml + SETUP-OMI.md):
     • KV namespace  MERIDIAN
     • Secret        ANTHROPIC_API_KEY   (wrangler secret put ANTHROPIC_API_KEY)
     • Var           AI_MODEL            (optional, defaults below)

   Routes:
     GET  /health
     POST /omi/:key      ← paste "<worker>/omi/:key" as your OMI webhook URL
     GET  /pull/:key?since=<rev>
     POST /push/:key      { data, updatedAt }
     POST /ack/:key       { ids: [...] }
   ========================================================================== */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
};
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', ...CORS } });

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    const url = new URL(request.url);
    const [route, key] = url.pathname.split('/').filter(Boolean);

    if (route === 'health') return json({ ok: true, service: 'meridian-bridge' });
    if (!key || key.length < 12) return json({ error: 'missing or too-short key' }, 400);

    try {
      // ---- OMI memory-creation webhook ----
      if (route === 'omi' && request.method === 'POST') {
        let body;
        try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
        if (body.discarded) return json({ ok: true, skipped: 'discarded' });

        const items = await extract(body, env);
        if (items.length) {
          const cur = JSON.parse((await env.MERIDIAN.get('inbox:' + key)) || '[]');
          const seen = new Set(cur.map(i => i.rid));
          const merged = cur.concat(items.filter(i => !seen.has(i.rid)));
          await env.MERIDIAN.put('inbox:' + key, JSON.stringify(merged.slice(-200)));
        }
        return json({ ok: true, added: items.length });
      }

      // ---- Meridian pulls inbox + (newer) mirrored state ----
      if (route === 'pull' && request.method === 'GET') {
        const inbox = JSON.parse((await env.MERIDIAN.get('inbox:' + key)) || '[]');
        const st = JSON.parse((await env.MERIDIAN.get('state:' + key)) || 'null');
        const since = Number(url.searchParams.get('since') || 0);
        const out = { inbox };
        if (st && st.rev != null) {
          out.rev = st.rev;
          if (st.rev > since) { out.state = st.data; out.updatedAt = st.updatedAt; }
        }
        return json(out);
      }

      // ---- Meridian mirrors its state up (last-write-wins) ----
      if (route === 'push' && request.method === 'POST') {
        const b = await request.json();
        const prev = JSON.parse((await env.MERIDIAN.get('state:' + key)) || 'null');
        const rev = ((prev && prev.rev) || 0) + 1;
        await env.MERIDIAN.put('state:' + key, JSON.stringify({ data: b.data, rev, updatedAt: b.updatedAt || Date.now() }));
        return json({ ok: true, rev });
      }

      // ---- Meridian acknowledges inbox items it has merged ----
      if (route === 'ack' && request.method === 'POST') {
        const b = await request.json();
        const ids = new Set(b.ids || []);
        const inbox = JSON.parse((await env.MERIDIAN.get('inbox:' + key)) || '[]');
        const remain = inbox.filter(i => !ids.has(i.rid));
        await env.MERIDIAN.put('inbox:' + key, JSON.stringify(remain));
        return json({ ok: true, remaining: remain.length });
      }
    } catch (e) {
      return json({ error: String(e && e.message || e) }, 500);
    }

    return json({ error: 'not found' }, 404);
  },
};

// Turn an OMI conversation payload into organizer items via Claude.
async function extract(body, env) {
  const s = body.structured || {};
  const date = String(body.created_at || body.finished_at || body.started_at || '').slice(0, 10)
    || new Date().toISOString().slice(0, 10);
  const transcript = (body.transcript_segments || [])
    .map(t => `${t.speaker_name || t.speaker || 'Speaker'}: ${t.text}`).join('\n').slice(0, 6000);
  const hint = {
    title: s.title, overview: s.overview, category: s.category,
    action_items: (s.action_items || []).map(a => (a && a.description) || a),
    events: s.events || [],
  };

  const system = `You extract organizer items from a conversation captured by a wearable microphone. The conversation happened on ${date}. Return STRICT JSON only, no prose, shaped exactly:
{"tasks":[{"title":"","due":"YYYY-MM-DD or null","time":"HH:MM or null","priority":1,"notes":""}],"events":[{"title":"","date":"YYYY-MM-DD","start":"HH:MM or null","end":"HH:MM or null","location":""}],"notes":[{"title":"","body":""}]}
Rules: only include items the speaker clearly intends to DO (tasks), ATTEND at a set time (events), or explicitly wants to REMEMBER (notes). Resolve relative dates ("tomorrow", "Friday") against ${date}. priority is 1 (urgent) to 4 (none), default 4. Prefer the provided action_items as tasks. If nothing is actionable, return {"tasks":[],"events":[],"notes":[]}.`;
  const user = `STRUCTURED SUMMARY:\n${JSON.stringify(hint)}\n\nTRANSCRIPT:\n${transcript || '(no transcript)'}`;

  let out = { tasks: [], events: [], notes: [] };
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: env.AI_MODEL || 'claude-haiku-4-5-20251001',
        max_tokens: 1024, system, messages: [{ role: 'user', content: user }],
      }),
    });
    const d = await r.json();
    const txt = (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    const m = txt.match(/\{[\s\S]*\}/);
    if (m) out = JSON.parse(m[0]);
  } catch (e) { /* fall through to action_items fallback */ }

  // Fallback so a Claude hiccup still captures OMI's own action items
  if ((!out.tasks || !out.tasks.length) && (s.action_items || []).length) {
    out.tasks = s.action_items.map(a => ({ title: (a && a.description) || String(a), due: null, time: null, priority: 4 }));
  }

  const mid = body.id || Math.random().toString(36).slice(2);
  const mk = (type, data, i) => ({ rid: `${mid}:${type}:${i}`, type, data, at: Date.now() });
  return [
    ...(out.tasks || []).filter(t => t && t.title).map((t, i) => mk('task', t, i)),
    ...(out.events || []).filter(e => e && e.title && e.date).map((e, i) => mk('event', e, i)),
    ...(out.notes || []).filter(n => n && n.title).map((n, i) => mk('note', n, i)),
  ];
}

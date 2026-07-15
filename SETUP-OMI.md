# Meridian — Phone install + OMI auto-capture setup

This turns Meridian into: (a) an installable app on your phone, and (b) a system
where your **OMI** wearable's all-day conversations are auto-sorted into your
organizer, with your data synced across phone and PC.

There are three pieces. Piece 1 is already done for you (the app is on GitHub
Pages). Pieces 2–3 you deploy once to your own free Cloudflare account, because
your transcripts should flow through **your** infrastructure, not mine.

---

## 1. Use it on your phone (nothing to install server-side)

1. On your phone, open your GitHub Pages URL (Claude gives it to you after the push):
   `https://uzairstructural.github.io/meridian-organizer/`
2. **iPhone (Safari):** Share → *Add to Home Screen*.
   **Android (Chrome):** ⋮ menu → *Install app* / *Add to Home screen*.
3. It now opens full-screen like a native app and works offline.

> Data is per-device until you finish steps 2–3 below. Do those and phone + PC share everything.

---

## 2. Deploy the bridge (once, ~10 minutes, free tier)

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account and
[Node.js](https://nodejs.org). Everything below runs in the `bridge/` folder.

```bash
cd bridge
npm install -g wrangler        # Cloudflare's CLI
wrangler login                 # opens a browser to authorize

# 1) Create the storage namespace, then paste the printed id into wrangler.toml
wrangler kv namespace create MERIDIAN

# 2) Add your Claude API key as a server-side secret (never in the code)
wrangler secret put ANTHROPIC_API_KEY
#   paste your sk-ant-... key when prompted

# 3) Ship it
wrangler deploy
```

`wrangler deploy` prints your bridge URL, e.g.
`https://meridian-bridge.YOURNAME.workers.dev`. Copy it.

> Cost: Cloudflare Workers + KV free tier is plenty for personal use. You only
> pay Anthropic for the Claude tokens each conversation costs to sort (tiny with Haiku).

---

## 3. Connect Meridian + OMI

### In Meridian → Settings → *Sync & OMI auto-capture*
1. Paste your **Bridge URL** from step 2.
2. Click **Generate** to create a **Sync key** (a private secret).
3. Toggle **Cross-device sync** on. Click **Test** — you should see “Bridge reachable ✓”.
4. Copy the **OMI webhook URL** shown there (it's `<bridge>/omi/<key>`).
5. Do the same on your **other device**: same Bridge URL + the **same Sync key**. That's what links them.

### In the OMI app
1. Create a new **Integration app** (Developer / Create App).
2. Give it any **name** and **description** (e.g. "Meridian", "Sends my notes to my organizer").
3. Choose the **Memory Creation** trigger (a.k.a. conversation-created webhook).
4. Paste the **OMI webhook URL** from Meridian as the webhook/endpoint.
5. Enable the app.

> The screen that asked you for an "MCP server URL" is OMI's *tool/MCP* slot — a
> different feature. For all-day auto-capture you want the **Memory Creation
> webhook** field, which is what the URL above is for.

### Test it
Say out loud something like *"Remind me to email the landlord tomorrow at 10am,
and I need to buy groceries."* When OMI finishes the conversation it calls your
bridge; within a minute Meridian shows a **"2 items from OMI added ✨"** toast and
the task appears (tagged `#omi`). If you'd rather test instantly:

```bash
curl -X POST "<bridge>/omi/<key>" -H "content-type: application/json" \
  -d '{"id":"test1","created_at":"'"$(date -u +%Y-%m-%dT%H:%M:%SZ)"'","structured":{"title":"Test","overview":"","category":"personal","action_items":[{"description":"Email the landlord tomorrow 10am"}],"events":[]},"transcript_segments":[{"text":"remind me to email the landlord tomorrow at 10am","speaker":"SPEAKER_00","is_user":true}]}'
```

Then open Meridian and hit **Sync now** in Settings.

---

## How it works (and what to know)

- **OMI → bridge → Meridian** is append-only: the bridge only ever *adds*
  extracted items to your inbox; it never edits or deletes your organizer.
- **Phone ↔ PC sync** is last-write-wins on a whole-data-slice basis: edits made
  while both devices are online reconcile within ~60s. If you edit the *same*
  data on two devices while one is offline, the later save wins. For a single
  user this is rarely an issue; export a JSON backup before big changes if unsure.
- **Device-local things never sync:** your Claude API key (in the app) and the
  sync settings themselves stay on each device.

### Privacy
Your all-day transcripts are sensitive. With this setup they travel: OMI → your
Cloudflare Worker → Anthropic's API (to sort) → your Cloudflare KV → your devices.
Nothing goes to the app's author or any third party. The bridge is yours; the
Claude key is yours; the KV store is yours. If you ever want out, delete the
Worker and clear the Sync settings in Meridian. Anyone who has your bridge URL +
sync key can read/write your data, so keep that URL private (treat it like a password).

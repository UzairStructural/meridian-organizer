/* ==========================================================================
   MERIDIAN — views/settings.js
   Profile, appearance (theme + accent), working hours, notifications,
   AI configuration, data (export/import/ICS/sample/reset).
   ========================================================================== */

var Views = window.Views || {};

Views.settings = (() => {
  const U = Utils;
  const { $, $$ } = UI;

  const exportBackup = () => {
    U.download(`meridian-backup-${U.todayISO()}.json`, Store.exportJSON());
    UI.toast('Backup downloaded');
  };

  const render = (el) => {
    const s = Store.state.settings;
    const sy = s.sync || {};
    const hookURL = (sy.url && sy.key) ? `${sy.url.replace(/\/+$/, '')}/omi/${sy.key}` : '';
    const accents = [['indigo', '#5B5BD6'], ['teal', '#0F8E80'], ['rose', '#C4386F'], ['amber', '#B26205'], ['forest', '#3D7A44']];

    el.innerHTML = `
      <div class="view-fade settings-layout">

        <div class="card">
          <div class="card-head" style="padding-bottom:6px"><div class="card-title">${U.icon('sun')} Profile & appearance</div></div>
          <div class="settings-row">
            <div><div class="settings-row-label">Your name</div><div class="settings-row-sub">Used in greetings and by the assistant.</div></div>
            <div class="settings-row-control"><input class="input" id="set-name" value="${U.escAttr(s.name)}" placeholder="First name" style="width:180px"></div>
          </div>
          <div class="settings-row">
            <div><div class="settings-row-label">Theme</div><div class="settings-row-sub">Light, dark, or follow your system.</div></div>
            <div class="settings-row-control">
              <div class="seg" id="set-theme">
                ${['light', 'dark', 'auto'].map(m => `<button data-theme="${m}" class="${s.theme === m ? 'active' : ''}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}
              </div>
            </div>
          </div>
          <div class="settings-row">
            <div><div class="settings-row-label">Accent color</div><div class="settings-row-sub">The brand color across the whole app.</div></div>
            <div class="settings-row-control">
              <div class="swatches">
                ${accents.map(([k, hex]) => `<button class="swatch ${s.accent === k ? 'selected' : ''}" data-accent="${k}" style="background:${hex}" title="${k}"></button>`).join('')}
              </div>
            </div>
          </div>
          <div class="settings-row">
            <div><div class="settings-row-label">Week starts on</div></div>
            <div class="settings-row-control">
              <div class="seg" id="set-weekstart">
                <button data-ws="1" class="${s.weekStart === 1 ? 'active' : ''}">Monday</button>
                <button data-ws="0" class="${s.weekStart === 0 ? 'active' : ''}">Sunday</button>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head" style="padding-bottom:6px"><div class="card-title">${U.icon('clock')} Day shape</div></div>
          <div class="settings-row">
            <div><div class="settings-row-label">Working hours</div><div class="settings-row-sub">Used by Plan-my-day, free-slot detection, and the calendar's dimmed hours.</div></div>
            <div class="settings-row-control">
              <input type="time" class="input" id="set-workstart" value="${s.workStart}" style="width:110px">
              <span class="muted">to</span>
              <input type="time" class="input" id="set-workend" value="${s.workEnd}" style="width:110px">
            </div>
          </div>
          <div class="settings-row">
            <div><div class="settings-row-label">Reminders & notifications</div><div class="settings-row-sub">Browser notifications for event reminders and due tasks.</div></div>
            <div class="settings-row-control">
              <label class="switch"><input type="checkbox" id="set-notif" ${s.notifications ? 'checked' : ''}><span class="track"></span></label>
            </div>
          </div>
          <div class="settings-row">
            <div><div class="settings-row-label">Weather on dashboard</div><div class="settings-row-sub">Keyless Open-Meteo forecast for your location. ${s.weather ? 'Enabled.' : ''}</div></div>
            <div class="settings-row-control">
              ${s.weather
                ? `<button class="btn btn-secondary small" id="set-weather-off">Disable</button>`
                : `<button class="btn btn-secondary small" id="set-weather-on">Enable</button>`}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head" style="padding-bottom:6px"><div class="card-title">${U.icon('sparkle')} AI assistant</div></div>
          <div class="settings-row">
            <div><div class="settings-row-label">Claude API key</div><div class="settings-row-sub">Stored only in this browser's local storage and sent only to api.anthropic.com. Without a key the assistant runs in instant local mode. Get a key at console.anthropic.com.</div></div>
            <div class="settings-row-control">
              <input type="password" class="input" id="set-apikey" value="${U.escAttr(s.apiKey)}" placeholder="sk-ant-…" style="width:220px">
            </div>
          </div>
          <div class="settings-row">
            <div><div class="settings-row-label">Model</div><div class="settings-row-sub">Sonnet balances speed and quality; Haiku is fastest.</div></div>
            <div class="settings-row-control">
              <select class="input" id="set-model" style="width:220px">
                ${[['claude-sonnet-5', 'Claude Sonnet 5'], ['claude-haiku-4-5-20251001', 'Claude Haiku 4.5'], ['claude-opus-4-8', 'Claude Opus 4.8']]
                  .map(([v, l]) => `<option value="${v}" ${s.aiModel === v ? 'selected' : ''}>${l}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head" style="padding-bottom:6px"><div class="card-title">${U.icon('repeat')} Sync &amp; OMI auto-capture</div>
            <span class="card-sub">phone ↔ PC + wearable</span></div>
          <div class="settings-row">
            <div><div class="settings-row-label">Cross-device sync</div><div class="settings-row-sub">Connect your self-hosted bridge to share data across phone &amp; PC and auto-receive items from your OMI wearable. Setup steps are in <b>SETUP-OMI.md</b>.</div></div>
            <div class="settings-row-control"><label class="switch"><input type="checkbox" id="set-sync-on" ${sy.enabled ? 'checked' : ''}><span class="track"></span></label></div>
          </div>
          <div class="settings-row">
            <div><div class="settings-row-label">Bridge URL</div><div class="settings-row-sub">Your deployed Cloudflare Worker.</div></div>
            <div class="settings-row-control"><input class="input" id="set-sync-url" value="${U.escAttr(sy.url || '')}" placeholder="https://…workers.dev" style="width:230px"></div>
          </div>
          <div class="settings-row">
            <div><div class="settings-row-label">Sync key</div><div class="settings-row-sub">Private secret linking this app, the bridge and OMI. Use the <b>same</b> key on every device.</div></div>
            <div class="settings-row-control"><input class="input" id="set-sync-key" value="${U.escAttr(sy.key || '')}" placeholder="paste or generate" style="width:150px"><button class="btn btn-secondary small" id="set-sync-gen">Generate</button></div>
          </div>
          <div class="settings-row">
            <div><div class="settings-row-label">OMI webhook URL</div><div class="settings-row-sub">In the OMI app create an Integration app with a <b>Memory Creation</b> trigger and paste this as its webhook.</div></div>
            <div class="settings-row-control"><input class="input" id="set-sync-hook" readonly value="${U.escAttr(hookURL)}" placeholder="set URL + key first" style="width:230px"><button class="btn btn-secondary small" id="set-sync-copy">Copy</button></div>
          </div>
          <div class="settings-row">
            <div><div class="settings-row-label">Status</div><div class="settings-row-sub" id="set-sync-status">${sy.enabled ? 'Enabled' : 'Off'}${sy.lastPullAt ? ` · last sync ${U.timeAgo(sy.lastPullAt)}` : ''}</div></div>
            <div class="settings-row-control"><button class="btn btn-secondary small" id="set-sync-test">Test</button><button class="btn btn-secondary small" id="set-sync-pull">Sync now</button></div>
          </div>
        </div>

        <div class="card">
          <div class="card-head" style="padding-bottom:6px"><div class="card-title">${U.icon('download')} Data</div></div>
          <div class="settings-row">
            <div><div class="settings-row-label">Your data lives here</div><div class="settings-row-sub">Everything is stored locally in this browser — nothing is uploaded. Export regularly for safekeeping.</div></div>
            <div class="settings-row-control">
              <button class="btn btn-secondary small" id="set-export">${U.icon('download')} Export JSON</button>
              <button class="btn btn-secondary small" id="set-import">${U.icon('upload')} Import</button>
              <input type="file" id="set-import-file" accept=".json,application/json" hidden>
            </div>
          </div>
          <div class="settings-row">
            <div><div class="settings-row-label">Calendar export</div><div class="settings-row-sub">Download your events as .ics for Google/Apple/Outlook calendars.</div></div>
            <div class="settings-row-control"><button class="btn btn-secondary small" id="set-ics">${U.icon('calendar')} Export .ics</button></div>
          </div>
          ${s.sampleData ? `
          <div class="settings-row">
            <div><div class="settings-row-label">Sample content</div><div class="settings-row-sub">Remove the demo tasks, events, notes and habits that shipped with the app.</div></div>
            <div class="settings-row-control"><button class="btn btn-secondary small" id="set-clearsample">Remove samples</button></div>
          </div>` : ''}
          <div class="settings-row">
            <div><div class="settings-row-label" style="color:var(--danger)">Reset everything</div><div class="settings-row-sub">Deletes all data in this browser permanently.</div></div>
            <div class="settings-row-control"><button class="btn btn-danger small" id="set-reset">Reset</button></div>
          </div>
        </div>

        <div style="text-align:center;color:var(--ink-4);font-size:11.5px;padding:6px 0 20px">
          Meridian · your day, beautifully organized · local-first, no account, no tracking
        </div>
      </div>`;

    U.hydrateIcons(el);

    $('#set-name', el).addEventListener('change', (e) => { Store.setSetting('name', e.target.value.trim()); });
    $$('#set-theme button', el).forEach(b => b.addEventListener('click', () => { Store.setSetting('theme', b.dataset.theme); App.applyTheme(); App.rerender(); }));
    $$('[data-accent]', el).forEach(b => b.addEventListener('click', () => { Store.setSetting('accent', b.dataset.accent); App.applyTheme(); App.rerender(); }));
    $$('#set-weekstart button', el).forEach(b => b.addEventListener('click', () => { Store.setSetting('weekStart', Number(b.dataset.ws)); App.rerender(); }));
    $('#set-workstart', el).addEventListener('change', (e) => Store.setSetting('workStart', e.target.value || '09:00'));
    $('#set-workend', el).addEventListener('change', (e) => Store.setSetting('workEnd', e.target.value || '18:00'));
    $('#set-notif', el).addEventListener('change', (e) => {
      Store.setSetting('notifications', e.target.checked);
      if (e.target.checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    });
    $('#set-weather-on', el)?.addEventListener('click', () => {
      if (!navigator.geolocation) return UI.toast('Geolocation unavailable', { icon: 'alert' });
      navigator.geolocation.getCurrentPosition(
        (pos) => { Store.setSetting('weather', { lat: +pos.coords.latitude.toFixed(3), lon: +pos.coords.longitude.toFixed(3) }); App.rerender(); UI.toast('Weather enabled ☀️'); },
        () => UI.toast('Location permission declined', { icon: 'alert' }));
    });
    $('#set-weather-off', el)?.addEventListener('click', () => { Store.setSetting('weather', null); App.rerender(); });
    $('#set-apikey', el).addEventListener('change', (e) => { Store.setSetting('apiKey', e.target.value.trim()); AI.render(); });
    $('#set-model', el).addEventListener('change', (e) => { Store.setSetting('aiModel', e.target.value); AI.render(); });

    const saveSync = (patch) => Store.setSetting('sync', Object.assign({}, Store.state.settings.sync || {}, patch));
    $('#set-sync-on', el).addEventListener('change', (e) => {
      saveSync({ enabled: e.target.checked });
      if (e.target.checked) { Sync.start(); Sync.push(); Sync.pull({ silent: false }); }
      else Sync.stop();
      App.rerender();
    });
    $('#set-sync-url', el).addEventListener('change', (e) => { saveSync({ url: e.target.value.trim() }); if (Sync.enabled()) Sync.start(); App.rerender(); });
    $('#set-sync-key', el).addEventListener('change', (e) => { saveSync({ key: e.target.value.trim() }); if (Sync.enabled()) Sync.start(); App.rerender(); });
    $('#set-sync-gen', el).addEventListener('click', () => {
      const k = ((crypto.randomUUID && crypto.randomUUID().replace(/-/g, '')) || '') + Math.random().toString(36).slice(2, 10);
      saveSync({ key: k }); App.rerender();
    });
    $('#set-sync-copy', el).addEventListener('click', () => {
      const v = $('#set-sync-hook', el).value;
      if (!v) return UI.toast('Set the Bridge URL and key first', { icon: 'alert' });
      navigator.clipboard?.writeText(v); UI.toast('OMI webhook URL copied');
    });
    $('#set-sync-test', el).addEventListener('click', async () => {
      if (!$('#set-sync-url', el).value.trim()) return UI.toast('Enter your Bridge URL first', { icon: 'alert' });
      try { await Sync.test(); UI.toast('Bridge reachable ✓', { icon: 'check' }); }
      catch (err) { UI.toast('Cannot reach bridge: ' + err.message, { icon: 'alert', ms: 5000 }); }
    });
    $('#set-sync-pull', el).addEventListener('click', () => {
      if (!Sync.enabled()) return UI.toast('Turn sync on first', { icon: 'alert' });
      Sync.pull({ silent: false });
    });
    $('#set-export', el).addEventListener('click', exportBackup);
    $('#set-ics', el).addEventListener('click', () => { U.download(`meridian-calendar-${U.todayISO()}.ics`, Store.exportICS(), 'text/calendar'); UI.toast('Calendar exported'); });
    $('#set-import', el).addEventListener('click', () => $('#set-import-file', el).click());
    $('#set-import-file', el).addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const ok = await UI.confirm('Import backup?', 'This replaces everything currently in Meridian with the backup contents.', { okLabel: 'Import', danger: false });
      if (!ok) return;
      try {
        const text = await file.text();
        Store.importJSON(text);
        App.applyTheme();
        UI.toast('Backup imported ✓');
        App.rerender();
      } catch (err) { UI.toast('Import failed: ' + err.message, { icon: 'alert', ms: 5000 }); }
    });
    $('#set-clearsample', el)?.addEventListener('click', () => { Store.clearSampleData(); UI.toastUndo('Sample content removed'); App.rerender(); });
    $('#set-reset', el).addEventListener('click', async () => {
      const ok = await UI.confirm('Reset Meridian?', 'All tasks, events, notes, habits and settings in this browser will be permanently deleted. Export a backup first if unsure.', { okLabel: 'Delete everything' });
      if (ok) { Store.resetAll(); App.applyTheme(); App.rerender(); UI.toast('Fresh start ✨'); }
    });
  };

  return { render, exportBackup };
})();

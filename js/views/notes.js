/* ==========================================================================
   MERIDIAN — views/notes.js
   Markdown notes with folders, tags, pinning, [[wiki links]], daily notes,
   templates, edit/preview toggle, autosave, checkbox toggling in preview.
   ========================================================================== */

var Views = window.Views || {};

Views.notes = (() => {
  const U = Utils;
  const { $, $$ } = UI;
  let mode = 'preview'; // 'edit' | 'preview'
  let saveTimer = null;

  const TEMPLATES = [
    { key: 'meeting', label: '📋 Meeting notes', body: `# Meeting — {{title}}\n\n**Date:** {{date}}\n**Attendees:** \n\n## Agenda\n- \n\n## Decisions\n- \n\n## Action items\n- [ ] ` },
    { key: 'journal', label: '📔 Journal entry', body: `# {{date}}\n\n## How I'm feeling\n\n\n## What happened\n\n\n## Grateful for\n- ` },
    { key: 'project', label: '🚀 Project brief', body: `# {{title}}\n\n## Goal\n\n\n## Why now\n\n\n## Milestones\n- [ ] \n- [ ] \n\n## Risks\n- ` },
    { key: 'packing', label: '🧳 Packing list', body: `# Packing — {{title}}\n\n## Essentials\n- [ ] Passport / ID\n- [ ] Chargers\n- [ ] Medication\n\n## Clothes\n- [ ] \n\n## Before leaving\n- [ ] Water plants\n- [ ] Take out trash` },
  ];

  const currentNote = () => {
    const s = Store.state;
    let n = s.ui.noteId ? Store.getNote(s.ui.noteId) : null;
    if (!n) {
      const sorted = visibleNotes();
      n = sorted[0] || null;
      if (n) Store.setUI('noteId', n.id);
    }
    return n;
  };

  const visibleNotes = () => {
    const s = Store.state;
    const fid = s.ui.folderId || 'all';
    const q = (s.ui.noteQuery || '').toLowerCase();
    let notes = [...s.notes];
    if (fid !== 'all') notes = notes.filter(n => fid === 'none' ? !n.folderId : n.folderId === fid);
    if (q) notes = notes.filter(n => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q) || n.tags.some(t => t.includes(q)));
    return notes.sort((a, b) => (b.pinned - a.pinned) || (b.updatedAt - a.updatedAt));
  };

  const newNoteMenu = (anchor) => {
    UI.popover(anchor, `
      <button class="pop-item" data-tpl="blank">${U.icon('note')} Blank note</button>
      <button class="pop-item" data-tpl="daily">${U.icon('book')} Today's daily note</button>
      <div class="pop-sep"></div>
      <div class="pop-label">Templates</div>
      ${TEMPLATES.map(t => `<button class="pop-item" data-tpl="${t.key}">${t.label}</button>`).join('')}`);
    $$('#popover-root [data-tpl]').forEach(b => b.addEventListener('click', () => {
      UI.closePopover();
      let n;
      if (b.dataset.tpl === 'blank') n = Store.addNote({ folderId: Store.state.ui.folderId !== 'all' && Store.state.ui.folderId !== 'none' ? Store.state.ui.folderId : null });
      else if (b.dataset.tpl === 'daily') n = Store.dailyNote();
      else {
        const tpl = TEMPLATES.find(t => t.key === b.dataset.tpl);
        const body = tpl.body.replaceAll('{{date}}', U.fmtDateLong(U.todayISO())).replaceAll('{{title}}', 'Untitled');
        n = Store.addNote({ title: tpl.label.replace(/^\S+\s/, ''), body });
      }
      mode = 'edit';
      Store.setUI('noteId', n.id);
      App.rerender();
    }));
  };

  const render = (el) => {
    const s = Store.state;
    const notes = visibleNotes();
    const note = currentNote();
    const folders = s.folders;
    const fid = s.ui.folderId || 'all';

    el.innerHTML = `
      <div class="view-fade notes-layout">
        <div class="notes-side">
          <div class="row-gap">
            <div class="quickadd-bar" style="flex:1;padding-left:10px">
              <span data-icon="search"></span>
              <input class="quickadd-input" id="note-search" placeholder="Search notes…" value="${U.escAttr(s.ui.noteQuery || '')}">
            </div>
            <button class="btn btn-primary" id="note-new" title="New note">${U.icon('plus')}</button>
          </div>
          <div class="row-gap" style="gap:6px">
            <button class="btn small ${fid === 'all' ? 'btn-soft' : 'btn-ghost'}" data-folder="all">All</button>
            ${folders.map(f => `<button class="btn small ${fid === f.id ? 'btn-soft' : 'btn-ghost'}" data-folder="${f.id}">${U.icon('folder')} ${U.esc(f.name)}</button>`).join('')}
            <button class="btn small btn-ghost" id="folder-new" title="New folder">${U.icon('plus')}</button>
          </div>
          <div class="notes-list">
            ${notes.map(n => `
              <div class="note-card ${note && n.id === note.id ? 'active' : ''}" data-note="${n.id}">
                <div class="note-card-title">${n.pinned ? `<span class="pin">${U.icon('pin')}</span>` : ''}${U.esc(n.title)}</div>
                <div class="note-card-excerpt">${U.esc(U.mdExcerpt(n.body))}</div>
                <div class="note-card-meta">
                  <span>${U.timeAgo(n.updatedAt)}</span>
                  ${n.tags.slice(0, 3).map(t => `<span class="tag-pill">#${U.esc(t)}</span>`).join('')}
                </div>
              </div>`).join('') || UI.emptyHTML('note', 'No notes', 'Create your first note — markdown ready.')}
          </div>
        </div>

        <div class="notes-editor">
          ${note ? `
            <div class="note-editor-head">
              <input class="note-title-input" id="note-title" value="${U.escAttr(note.title)}" placeholder="Untitled">
              <div class="seg">
                <button id="note-mode-edit" class="${mode === 'edit' ? 'active' : ''}">${U.icon('edit')} Write</button>
                <button id="note-mode-preview" class="${mode === 'preview' ? 'active' : ''}">${U.icon('eye')} Read</button>
              </div>
              <button class="icon-btn ${note.pinned ? 'active' : ''}" id="note-pin" title="Pin note">${U.icon('pin')}</button>
              <button class="icon-btn" id="note-menu" title="More">${U.icon('dots')}</button>
            </div>
            ${mode === 'edit' ? `
              <div class="note-toolbar">
                ${[['B', '**', '**', 'Bold'], ['I', '*', '*', 'Italic'], ['S', '~~', '~~', 'Strike']].map(([lb, a, b, ti]) =>
                  `<button class="note-tool" data-wrap="${a}|${b}" title="${ti}" style="${lb === 'I' ? 'font-style:italic' : lb === 'S' ? 'text-decoration:line-through' : ''}">${lb}</button>`).join('')}
                <span class="note-tool-sep"></span>
                <button class="note-tool" data-line="# " title="Heading 1">H1</button>
                <button class="note-tool" data-line="## " title="Heading 2">H2</button>
                <button class="note-tool" data-line="- " title="Bullet list">${U.icon('list')}</button>
                <button class="note-tool" data-line="- [ ] " title="Checklist">${U.icon('checkCircle')}</button>
                <button class="note-tool" data-line="> " title="Quote">"</button>
                <span class="note-tool-sep"></span>
                <button class="note-tool" data-insert="[[" title="Link a note">[[</button>
                <button class="note-tool" data-insert="\`" title="Code">${'<>'}</button>
              </div>
              <textarea class="note-body-edit" id="note-body" placeholder="Write in markdown — **bold**, - lists, - [ ] todos, [[link notes]]…">${U.esc(note.body)}</textarea>`
            : `<div class="note-preview"><div class="md" id="note-md">${U.renderMD(note.body) || '<p style="color:var(--ink-4)">Empty note — switch to <b>Write</b> to start.</p>'}</div></div>`}
            <div class="note-editor-foot">
              <span>${note.body.trim() ? U.plural(note.body.trim().split(/\s+/).length, 'word') : '0 words'} · ${folders.find(f => f.id === note.folderId)?.name || 'No folder'}</span>
              <span id="note-saved">Saved · ${U.timeAgo(note.updatedAt)}</span>
            </div>`
          : `<div class="empty" style="margin:auto">${U.icon('note')}<div class="empty-title">Select or create a note</div></div>`}
        </div>
      </div>`;

    U.hydrateIcons(el);

    /* sidebar */
    $('#note-search', el).addEventListener('input', U.debounce((e) => {
      Store.setUI('noteQuery', e.target.value);
      App.rerender();
      const inp = document.getElementById('note-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }, 250));
    $('#note-new', el).addEventListener('click', (e) => newNoteMenu(e.currentTarget));
    $('#folder-new', el).addEventListener('click', () => {
      UI.modal({
        title: 'New folder',
        body: `<div class="field"><label>Name</label><input class="input" id="fn-name" placeholder="e.g. Meetings"></div>`,
        foot: `<button class="btn btn-ghost" data-cancel>Cancel</button><button class="btn btn-primary" id="fn-save">Create</button>`,
        onOpen(root) {
          $('[data-cancel]', root).addEventListener('click', UI.closeModal);
          const save = () => { const v = $('#fn-name', root).value.trim(); if (v) { Store.addFolder(v); UI.closeModal(); } };
          $('#fn-save', root).addEventListener('click', save);
          $('.modal', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
        },
      });
    });
    $$('[data-folder]', el).forEach(b => b.addEventListener('click', () => { Store.setUI('folderId', b.dataset.folder); App.rerender(); }));
    $$('[data-note]', el).forEach(c => c.addEventListener('click', () => { Store.setUI('noteId', c.dataset.note); App.rerender(); }));

    if (!note) return;

    /* editor head */
    const titleInput = $('#note-title', el);
    titleInput.addEventListener('input', U.debounce(() => {
      Store.updateNote(note.id, { title: titleInput.value.trim() || 'Untitled' });
      // re-render only sidebar text (cheap approach: full rerender is too disruptive while typing)
    }, 500));
    $('#note-mode-edit', el).addEventListener('click', () => { mode = 'edit'; App.rerender(); });
    $('#note-mode-preview', el).addEventListener('click', () => { mode = 'preview'; App.rerender(); });
    $('#note-pin', el).addEventListener('click', () => { Store.updateNote(note.id, { pinned: !note.pinned }); App.rerender(); });
    $('#note-menu', el).addEventListener('click', (e) => {
      const anchor = e.currentTarget;
      const pop = UI.popover(anchor, `
        <div class="pop-label">Move to folder</div>
        <button class="pop-item" data-mv="">No folder</button>
        ${Store.state.folders.map(f => `<button class="pop-item" data-mv="${f.id}">${U.icon('folder')} ${U.esc(f.name)}</button>`).join('')}
        <div class="pop-sep"></div>
        <button class="pop-item" data-act="tags">${U.icon('tag')} Edit tags</button>
        <button class="pop-item" data-act="export">${U.icon('download')} Export .md</button>
        <button class="pop-item danger" data-act="delete">${U.icon('trash')} Delete note</button>`);
      if (!pop) return; // toggled closed
      $$('[data-mv]', pop).forEach(b => b.addEventListener('click', () => { Store.updateNote(note.id, { folderId: b.dataset.mv || null }); UI.closePopover(); App.rerender(); }));
      $('[data-act="delete"]', pop).addEventListener('click', () => { UI.closePopover(); Store.deleteNote(note.id); Store.setUI('noteId', null); UI.toastUndo('Note deleted'); App.rerender(); });
      $('[data-act="export"]', pop).addEventListener('click', () => { UI.closePopover(); U.download(note.title.replace(/[^\w-]+/g, '_') + '.md', note.body, 'text/markdown'); });
      $('[data-act="tags"]', pop).addEventListener('click', () => {
        UI.closePopover();
        UI.modal({
          title: 'Tags',
          body: `<div class="field"><label>Tags (comma separated)</label><input class="input" id="nt-tags" value="${U.escAttr(note.tags.join(', '))}"></div>`,
          foot: `<button class="btn btn-ghost" data-cancel>Cancel</button><button class="btn btn-primary" id="nt-save">Save</button>`,
          onOpen(root) {
            $('[data-cancel]', root).addEventListener('click', UI.closeModal);
            $('#nt-save', root).addEventListener('click', () => {
              Store.updateNote(note.id, { tags: $('#nt-tags', root).value.split(',').map(x => x.trim()).filter(Boolean) });
              UI.closeModal(); App.rerender();
            });
          },
        });
      });
    });

    /* edit mode */
    if (mode === 'edit') {
      const ta = $('#note-body', el);
      const savedLbl = $('#note-saved', el);
      ta.addEventListener('input', () => {
        savedLbl.textContent = 'Typing…';
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          Store.updateNote(note.id, { body: ta.value });
          savedLbl.textContent = 'Saved · just now';
        }, 600);
      });
      // toolbar
      const wrapSel = (a, b) => {
        const [s0, e0] = [ta.selectionStart, ta.selectionEnd];
        const sel = ta.value.slice(s0, e0) || 'text';
        ta.setRangeText(a + sel + b, s0, e0, 'select');
        ta.focus(); ta.dispatchEvent(new Event('input'));
      };
      const linePrefix = (p) => {
        const s0 = ta.selectionStart;
        const lineStart = ta.value.lastIndexOf('\n', s0 - 1) + 1;
        ta.setRangeText(p, lineStart, lineStart, 'end');
        ta.focus(); ta.dispatchEvent(new Event('input'));
      };
      $$('.note-tool', el).forEach(b => b.addEventListener('click', () => {
        if (b.dataset.wrap) { const [a, c] = b.dataset.wrap.split('|'); wrapSel(a, c); }
        else if (b.dataset.line) linePrefix(b.dataset.line);
        else if (b.dataset.insert === '[[') wrapSel('[[', ']]');
        else if (b.dataset.insert === '`') wrapSel('`', '`');
      }));
      // keyboard: bold/italic
      ta.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'b') { e.preventDefault(); wrapSel('**', '**'); }
        if ((e.ctrlKey || e.metaKey) && e.key === 'i') { e.preventDefault(); wrapSel('*', '*'); }
      });
    }

    /* preview mode: interactive checkboxes + wikilinks */
    if (mode === 'preview') {
      $$('#note-md input[data-mdline]', el).forEach(cb => cb.addEventListener('change', () => {
        const lines = note.body.split('\n');
        const i = Number(cb.dataset.mdline);
        if (lines[i] != null) {
          lines[i] = cb.checked
            ? lines[i].replace(/\[( )\]/, '[x]')
            : lines[i].replace(/\[(x|X)\]/, '[ ]');
          Store.updateNote(note.id, { body: lines.join('\n') });
          App.rerender();
        }
      }));
      $$('#note-md .wikilink', el).forEach(w => w.addEventListener('click', () => {
        const title = w.dataset.wikilink;
        let target = Store.findNoteByTitle(title);
        if (!target) { target = Store.addNote({ title }); UI.toast(`Created “${title}”`, { icon: 'note' }); }
        Store.setUI('noteId', target.id);
        App.rerender();
      }));
    }
  };

  return {
    render,
    setMode: (m) => { mode = m; },
  };
})();

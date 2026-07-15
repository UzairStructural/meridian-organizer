# Meridian — your day, beautifully organized

A premium, local-first personal organizer that runs entirely in your browser.
No account, no server, no tracking — your data lives in your browser's local
storage and never leaves your machine (except optional calls you configure:
Claude API for the assistant, Open-Meteo for weather).

![Meridian](https://img.shields.io/badge/local--first-100%25-5B5BD6) ![No build](https://img.shields.io/badge/dependencies-zero-46A758)

## Run it

**Option A — double-click:** open `index.html` in any modern browser (Chrome, Edge, Firefox).

**Option B — local server (recommended):**

```bash
npx http-server -p 5173 -c-1 .
# then open http://localhost:5173
```

> Tip: keep it as a pinned tab. The tab title shows your remaining task count,
> and during focus sessions it becomes a live countdown.

## What's inside

| Area | Highlights |
|---|---|
| **Today** | Greeting dashboard: agenda timeline with a live "now" line, tasks split into Overdue / Today / This Evening, smart suggestion cards, habit quick-check, focus widget, stats, optional weather (keyless Open-Meteo) |
| **Calendar** | Month / Week / Day / Agenda views, click-to-create, drag events between days, recurring events (daily/weekly/monthly), color categories, dimmed non-working hours, red now-line, reminders |
| **Tasks** | Lists with colors, natural-language quick add with live token pills (`Review budget tomorrow 2pm #finance @Work !high`), priorities P1–P4, tags, subtasks, estimates, recurring tasks, three views: **List**, **Board** (drag between lists), **Eisenhower Matrix** |
| **Notes** | Markdown editor + reader, folders, tags, pinning, `[[wiki links]]` (auto-create on click), interactive checkboxes in preview, daily notes, templates (meeting, journal, project, packing), word count, export .md |
| **Habits** | Flexible schedules (any weekday set), forgiving streaks — a skipped day *freezes* the streak instead of breaking it, 26-week heatmaps, milestone celebrations at 7/21/50/100 days |
| **Focus** | Pomodoro timer (15/25/50), progress ring, link a task, set an intention, auto-break cycles, session log, weekly deep-work chart, live countdown in the tab title |
| **Review** | Guided weekly review ritual (GTD-style), daily wrap-up with mood check-in and deliberate task rollover, completions & focus charts, reflection journal |
| **AI Assistant** | Works instantly in **local mode**: plain-language capture ("remind me to call mom tomorrow 6pm"), "plan my day" time-blocking around your calendar, day summaries, coaching. Add a **Claude API key** in Settings and it becomes fully conversational — it reads a snapshot of your schedule and can create/complete/update tasks, events and notes via structured actions |
| **Suggestions** | Rule-based nudges on the dashboard: overdue triage, break-down-big-task, streak-at-risk, free-slot time-blocking, weekly review due, evening shutdown, inbox triage — all dismissible with cool-downs |

## Superpowers

- **Ctrl+K** — command palette: fuzzy search everything + every command
- **N** — quick add (tasks, `event: …`, `note: …`) with natural language
- **A** — toggle the AI assistant panel
- **?** — keyboard shortcut overlay
- **G then D/C/T/N/H/F/R** — jump between views
- **Shift+D** — toggle dark mode · **\\** — collapse sidebar

## Your data

- **Export / import** full JSON backups (Settings → Data)
- **Export .ics** of your calendar for Google/Apple/Outlook
- **Reset** or remove sample content anytime
- Everything persists in `localStorage` under the key `meridian.v1`

## AI setup (optional)

1. Get an API key at [console.anthropic.com](https://console.anthropic.com)
2. Settings → AI assistant → paste the key (stored only in your browser)
3. Pick a model (Claude Sonnet 5 recommended)

Without a key, the assistant still handles capture, planning and summaries
locally and offline.

## Tech

Zero-dependency vanilla HTML/CSS/JS. No build step, no framework. One design
system (`css/styles.css`) with light/dark themes and five accent presets,
Inter + Fraunces typography, inline SVG icon set, and a small reactive store
(`js/store.js`) over localStorage.

---

*Built with research distilled from the best of Todoist, Things 3, TickTick,
Motion, Sunsama, Fantastical, Notion, Obsidian, Streaks and Linear.*

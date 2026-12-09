# Changelog

## 2026-12-09

- Rules for agents: every machine can start work on every other with `hc run --on` (the Pi got hc machines `dev-vm`
  and `rlyeh` in dev-setup DS-40; dev-vm reached the Mac since 2026-12-06). The old line said dev-vm and the Pi
  could not start work on the Mac.

## 2026-12-06

- Rules for agents (`agents/sessions-in-herdr.md`): top-level sessions in Herdr spaces, long work as `hc run` helpers,
  `hc send` / `hc wait` instead of other bridges, and whoever starts a helper closes it. Cleanup is by rules only, with
  no automatic reaper. Pasted into the filamentmate project's `CLAUDE.local.md` on the Mac, the dev VM and the Pi;
  pointer added to the VM's and the Pi's global `CLAUDE.md`.
- hc templates `implementer`, `reviewer`, `reviewer-opus`, `researcher` on all three machines.
- Projects panel (`mods/projects`) and layout `projects`: sessions grouped by repo across machines, helper trees with
  machine badges, done helpers highlighted, orphans under "Starter gone". Stock `main` layout: helpers start shown.
- Clicking a helper opens it in a split right of its starter; clicking it again moves it back (keeps running). A helper
  on another machine than its starter's tab opens as a peek.
- Pane × asks for agents (`mods/projects-pane`, `mods/helper-close`): a helper can be moved back, a session hidden and
  kept running (listed under Hidden, reopened with a click), or either closed completely. Shells close at once.
- The tab's × asks too (`mods/projects-tabs`, Herdr's `sheet-tabs` with its close button changed): a tab's only pane is
  never framed, so its tab × was the only way to close a lone session, straight to Herdr's "Close space?". One agent
  gets its pane's question; several get one question (hide all, shells stay; or close the tab).
- Clicking a shell helper (gate, tests, probe) in Projects shows it as before (peek, or its pane), with no split.
- Needs-you alerts (`mods/projects`): a Dock badge with how many agents wait for you, and a macOS notification
  (terminal-notifier, osascript as fallback) for each new one while Herdr is not in front, withdrawn when it stops
  waiting. Only "needs you", not "done".
- A notification's click goes to the agent that waits (`agent.focus`, also on another machine), or peeks at a helper
  without a pane. Tested with a Mac and a dev-vm session.

- Brave integration (`mods/brave`): Cmd-click URLs in terminals open in Brave; a panel lists Brave's open tabs with an
  address field, New tab and Side by side. Uses Brave's AppleScript interface only.
- Fix: clicking a helper on another machine than the focused tab did nothing. `run()` does not wait, so the split ran
  while focus was still on a Mac pane and Herdr refused it ("A terminal's pane must stay on its own machine").
  `openHelper` now waits (up to 2 s) until the starter's pane has focus. Note: the window can fall back to the stock
  `main` layout, where Herdr's own click handler runs instead; `herdr-app do layout.switch --name projects` restores it.

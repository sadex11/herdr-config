# Changelog

## 2026-12-22 (Move to machine)

- Projects: right-click a session, **Move to machine**, pick one. It keeps running here until the copy there is
  confirmed; a working session moves when its turn ends, and the menu can cancel. Needs a `move-session` command on each
  machine (not part of this repo; `move.command` in `space-groups.json` names another one). The space menu is one item below.

## 2026-12-22 (DS-74)

- Ready for the Herdr gallery: `herdr-app/RECIPE.md` and `preview.png` beside the layout, pictures of every panel in the
  README (made with invented sessions in a separate Herdr), and a licence (MIT; Apache 2.0 for the parts copied from Herdr).

## 2026-12-21 (DS-73)

- Machines popover: **Open Beszel** opens `web` from `~/.config/herdr-beszel/reader.json` and is off without it
  (the address was in the code). Client names in the docs and the design page are neutral examples now.

## 2026-12-15 (DS-25)

- Status bar under the panes: git and CI of the focused pane, CPU and memory per machine (Beszel, read-only user),
  the active Claude account's use with a popup to switch accounts and a full cswap window behind it.
- Icon strip on the right edge and a CI/CD tab in the right panel: the project's PRs (gh) and MRs (glab), jobs, failed
  log, send the failure to the agent on that branch, re-run; a notification when a PR turns red.
- Changes (`projects-changes`, a clone of Herdr's) has a Branch mode: everything since the branch forked from main.
- Files (`projects-files`, a clone of Herdr's) shows the folder's whole path at the top (click copies it) and has
  View / Edit in vim on an open file; vim opens in a split to the right, on the file's machine.
- Search dialog for file names or text across the project's repos on every machine, with a read-only file viewer.
- Projects: edit a project's name, mark (`icon`) and colour from its rail mark; rename spaces and agents in place.
- Keys for all of it (layout "projects"); `install.sh` copies the new mods.

## 2026-12-14

- The projects folder is `~/projects` on every machine, the Mac included (DS-15 moved the Mac off `~/PycharmProjects`).
  Shared repos sit in `~/projects/work/`, a client's repos in `~/projects/<client>/`; `workspaces` in `space-groups.json` still overrides it.

## 2026-12-10

- Finished agents you saw and gave no new work get a done-coloured row; a Done section under Waiting for you lists
  finished agents and done helpers.
- An agent that needs you, which you looked at and left without answering, gets a tinted row until it stops waiting.
- Spaces in a project's panel are ordered by name (Whole project first) and agents in a space by name, re-sorted as
  names change (a space follows its folder's name).
- Machine labels in colour (mac cyan, dev-vm orange, pi yellow; `machines` in `space-groups.json` to change).
- Switching to a project with no spaces shows an empty state in place of the panes (layout stack `main-stack`:
  `main` or `empty-project`), and the tab bar hides the previous project's tabs. The panes come back once the project
  has a space, or when the focus goes to another project.
- Hold a machine's + to pick any folder in that machine's projects folder (`~/PycharmProjects` here, `~/projects`
  on the VM and the Pi, or `workspaces` in `space-groups.json`) and open it as a new space with Claude Code or a shell.
- Focus history per project (`mods/projects/history.js`): closing a pane, tab or space no longer drops you into
  another project; the sidebar goes back to the newest pane of the project shown. Switching to a project brings back
  the pane last in front there.
- A + button per machine under each project's name (and the machine list at the panel's foot) opens New task with that
  machine chosen; New task can also open a plain Shell space with no agent.
- New task in a project (the + in the panel's header, `mods/projects/task.js`): machine, place (Whole project or a
  repo found there), agent, first message and name; a tab in the project's open space there, else a new space.
- Projects sidebar (`mods/projects`, layout `projects`): a rail of projects (All, one per project, Other) and one
  project's panel, in place of the Spaces and Projects lists. Projects come from `space-groups.json` folder rules
  (herdr-kit's format, plus machine prefixes and colours); a project's root folder is its Whole project space; spaces in
  no project go to Other. Each space shows its agents and their helpers; repo tags and faint copies for helpers working
  in another repo; Waiting for you and Also waiting; All lists every project. Design in `docs/projects-panels-design.html`.
- Keys in the "projects" layout (`keys.patch.json`, merged by `install.sh`): ctrl-0…9 projects, cmd-1…9 agents of the
  project shown, cmd-alt-1…9 its spaces, cmd-] / cmd-[ its agents in turn, cmd-ctrl-] / cmd-ctrl-[ projects in turn,
  cmd-alt-j the agent waiting longest. The sidebar follows the focus to the agent's project.
- Tab bar: the project and space in front, before the tabs. Notifications name the project and space.
- Each project keeps its own desk (`mods/projects/desk.js`): switching projects puts away the helper splits of the
  project you leave and opens again the ones you had in the project you switch to, skipping helpers that are gone.
- New project button at the bottom of the rail: name, folder, machine and colour; it appends the project to
  `space-groups.json` and shows it.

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

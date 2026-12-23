# herdr-config

My [Herdr](https://herdr.dev) setup for running Claude Code sessions on several machines and watching them all in one
window: the Herdr desktop app on a Mac, with a Linux dev VM and a Raspberry Pi added as machines of its core (`hc`).

![The Projects layout: rail, project panel with helpers, two agents side by side, CI/CD panel](herdr-app/preview.png)

*All sessions, repos, accounts and numbers in the pictures are made up.*

**Only want the layout?** Tell your agent:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/sadex11/herdr-config/tree/main/herdr-app
```

`herdr-app/RECIPE.md` describes the whole layout for an agent that adds it or builds its own.

What it gives:

- **One panel per project**, switched from a rail (ctrl-1…9), whatever machine its sessions run on: the **Projects**
  sidebar. A project is a folder of several repos, or any single repo.
- **Helpers you can see**: work an agent hands off runs in its own terminal (`hc run`), listed under the agent that
  started it, with its machine, status and age, instead of a hidden in-process subagent.
- **Nothing ends by accident**: the × of an agent's pane or tab asks whether to keep it running out of view or close it.
- **Sessions closed when finished**: rules and templates that make every agent close the helpers it starts.
- **Brave inside the workflow**: a Brave panel (your real open tabs, an address field) and Cmd-click on any URL in a terminal opens it in Brave.
- **Told when an agent needs you**: a macOS notification while Herdr is not in front, and a count on the Dock icon.
- **A status bar and a right panel**: git and CI of the focused pane, CPU and memory of every machine, Claude usage
  with a one-click account switch; Changes for the whole branch, the project's PRs/MRs and their pipelines.
- **Search the project**: file names or text in every repo of the project, on every machine, with a file viewer.
- **Rename in place**: a project's name, mark and colour from its rail mark; spaces and agents by double-click.
- **Move a session to another machine**: right-click it and pick the machine. It keeps running until its copy there is
  confirmed. Needs a `move-session` command that is not in this repo ([Move a session](#move-a-session)).

Versions it was built and tested on (2026-12-06): Herdr app 0.1.20, herdr-core (`hc`) 0.1.23 on macOS, Debian 13
x86-64 and Raspberry Pi OS (arm64), Claude Code 2.1.

## Pictures

| | |
| :- | :- |
| **One project's panel**: spaces, agents, helpers under their starter, who waits<br><img src="docs/images/sidebar.png" width="300" alt="Panel of one project"> | **All projects** and everything that waits, on every machine<br><img src="docs/images/all-projects.png" width="300" alt="All projects"> |
| **CI/CD**: the repo's pull requests, the failed job's log, sent to the agent on that branch with a click<br><img src="docs/images/ci.png" width="400" alt="CI/CD panel"> | **New task**: machine, repo, agent, first message<br><img src="docs/images/new-task.png" width="400" alt="New task dialog"> |
| **Changes** of the whole branch<br><img src="docs/images/changes.png" width="400" alt="Changes in Branch mode"> | **Files** with the folder's path<br><img src="docs/images/files.png" width="400" alt="Files panel"> |
| **Search** the project's repos on every machine<br><img src="docs/images/search.png" width="400" alt="Search dialog"> | **Machines**: the last hour<br><img src="docs/images/machines.png" width="400" alt="Machines popover"> |
| **Claude accounts**: use, when it renews, switch<br><img src="docs/images/accounts.png" width="400" alt="Claude accounts popup"> | **Edit a project**: name, mark, colour<br><img src="docs/images/edit-project.png" width="400" alt="Edit project dialog"> |
| **Closing a helper** asks first<br><img src="docs/images/close-helper.png" width="400" alt="Close question"> | **Hold a machine's +**: its project folders<br><img src="docs/images/folders.png" width="400" alt="Folder list"> |
| **Move a session**: right-click it, pick the machine<br><img src="docs/images/move-menu.png" width="300" alt="Move to machine menu"> | **What will move**, before anything happens<br><img src="docs/images/move-session.png" width="400" alt="Move session dialog"> |

The status bar:

![Status bar: git, CI, machines, Claude usage](docs/images/status-bar.png)

## Contents

| Path | What it is |
| :- | :- |
| `herdr-app/mods/projects/` | The Projects sidebar: a rail of projects and one project's panel (spaces, agents, helper trees, Hidden, who waits); needs-you notifications and Dock badge. `model.js` places folders in projects (tested in `test/`) |
| `herdr-app/RECIPE.md`, `herdr-app/preview.png` | The layout's description and picture for the [Herdr gallery](https://herdr.dev/gallery/) |
| `docs/images/` | The pictures above |
| `herdr-app/space-groups.example.json` | The projects file's format, copied to `space-groups.json` when there is none |
| `herdr-app/keys.patch.json` | Keys of the "projects" layout, merged into `keys.json` |
| `docs/projects-panels-design.html` | The design of the Projects sidebar (open it in a browser) |
| `herdr-app/mods/projects-status/` | Status bar, right-panel CI/CD tab, icon strip, machines popover, Claude accounts popup and cswap window (one mod, roles in `props.role`) |
| `herdr-app/mods/projects-changes/` | Herdr's Changes panel (0.1.21) with a Branch mode: everything since the branch forked from the main branch |
| `herdr-app/mods/projects-files/` | Herdr's Files panel (0.1.21) with the folder's whole path at the top and View / Edit in vim on an open file |
| `herdr-app/mods/projects-search/` | Search dialog (file names or text) and the read-only file viewer it opens |
| `herdr-app/mods/projects-pane/` | Pane header: Herdr's `sheet-pane`, with a close button that asks for agents |
| `herdr-app/mods/projects-tabs/` | Tab bar: Herdr's `sheet-tabs`, with a close button that asks for tabs holding agents |
| `herdr-app/mods/brave/` | Brave panel (tab list, address field, side by side) and the Cmd-click link handler |
| `herdr-app/mods/helper-close/` | The dialog that × opens: Move back / Hide, keep running / Close completely |
| `herdr-app/layouts/projects.json` | Layout "projects": a copy of Herdr's `main` with the Projects sidebar in place of its Spaces and Agents lists, and the new pane header and tab bar |
| `herdr-app/settings.patch.json` | One setting merged into `settings.json`: helpers start shown in the stock `main` layout |
| `herdr-core/templates/*.md` | `hc` templates: `implementer`, `reviewer`, `reviewer-opus`, `researcher` |
| `agents/sessions-in-herdr.md` | The rules agents follow (pasted into a project's `CLAUDE.local.md`) |
| `agents/global-claude-md-pointer.md` | The line that points older global instructions at those rules |
| `install.sh` | Puts the files in place, on this computer and on hc machines |

## Install

Needs `terminal-notifier` for notifications (`brew install terminal-notifier`), allowed once in System Settings >
Notifications > terminal-notifier.

```sh
./install.sh                          # app files + templates on this computer
./install.sh templates dev-vm pi      # templates on hc machines too (names from `hc machine ls`)
herdr-app do layout.switch --name projects
```

Then paste `agents/sessions-in-herdr.md` into each project's `CLAUDE.local.md` on every machine, and add the pointer
from `agents/global-claude-md-pointer.md` where a global `CLAUDE.md` still describes tmux or cmux.

`install.sh` backs up any file it would change (`<file>.bak-<date>`). The `main` layout stays as it was: switch with
ctrl-shift-l.

## How sessions show up

Herdr shows a terminal when Herdr started it in a space (it carries the `herdr.space` and `herdr.tab` labels), or when
an agent shown there started it with `hc run` (its `parent`). Anything else (a session in tmux, cmux, or a plain
terminal) is invisible to it. So:

- **Top-level sessions** start in a Herdr space on their machine: from the window, or
  `herdr-app do space.new --machine <m> --name <project> --folder <dir> --argv '["claude"]' --focus false`.
- **Helpers** start from inside an agent with `hc run --bg --name <name> [--on <machine>] --cwd <dir> <template> "<task>"`.
  They end when their starter ends, unless started with `--outlive-parent`.

Claude Code's built-in Agent-tool subagents run inside their parent's process, so they can never show as terminals. The
rules therefore send any long job (implementing, reviewing, research, test suites, gates) through `hc run`, and keep the
Agent tool for short read-only lookups.

## The Projects sidebar

In the "projects" layout it takes the place of Herdr's Spaces and Agents lists. Design: `docs/projects-panels-design.html`.

**Projects** come from `~/.config/herdr-app/space-groups.json` (herdr-kit's format, plus machines). It names your own
folders, so it is not in this repo; `install.sh` copies `herdr-app/space-groups.example.json` when there is none:

```json
{ "groups": [
  { "name": "acme", "colour": "#5b8def", "folders": ["~/code/acme/**", "dev-vm:~/src/acme/**"] }
] }
```

- `~/x/**` is x and everything under it, `~/x/*` its direct subfolders, anything else that folder only. `~` is any home
  folder (`/Users/<u>`, `/home/<u>`, `/root`). A `machine:` prefix limits a pattern to that machine (`mac:` is this
  computer); without one it matches everywhere. The order of `groups` is the rail order.
- A space belongs where its first terminal is now (not where the space was made). Spaces that match no group go to
  **Other**, so a one-repo project needs no entry. A Herdr worktree (`~/.herdr/worktrees/<repo>/…`) follows its repo's
  project. Right-click a space to move it to a project by hand; it stays there whatever the rules say.
- **Machine colours**: every machine label (space blocks, agents, helpers, the + buttons, the machine list, the tab
  bar) has its machine's colour: mac cyan, dev-vm orange, pi yellow, any other one picked from its name. Set your
  own with `"machines": { "pi": "#f08a5d" }`.
- The file is read again when it changes. A file that does not parse shows its error, and every space goes to Other.
- **New project**: the + at the bottom of the rail asks for a name, a folder (filled from the space in front, or
  Choose…), the machine (every machine, or one) and a colour, says which open spaces will move in, and adds the
  project to the file (`<folder>/**`). Edit the file for more folders or other patterns.

**The rail** (left edge): **All**, one mark per project, **Other**. The project shown is ringed. A red count marks a
project where an agent or helper needs you, a small spinner one where something works. Folded (the sidebar button),
only the rail shows.

**The panel** shows one project: its spaces, the project's root folder first as **Whole project**, the rest by name
(numbers by value, case-blind; the same name on two machines: this computer first), and in each space its agents by
name. The order follows the names live: a space nobody named is called after its first terminal's folder, so a
`cd` there moves it. Each space shows its
machine, `N needs you · N agents · N working · ⑂ branch` (branch only when not main/master/dev), and its agents under
it, each with its status, age and number (⌘N). An agent working in another repo than its space's, or another
project, gets a blue tag with that repo. Helpers (`hc run`) hang under their starter as before; a helper working in
another repo also shows, faint, in that repo's space ("for coord"). Then **Hidden** and **Starter gone**, then
**Waiting for you** (this project's agents that need you, and done helpers to read and close) and **Also waiting** for
the other projects. Under the project's name, a **+ button per machine** (`+ mac`, `+ dev-vm`, `+ pi`; brighter where the
project already has a space) opens the same dialog as the header's + with that machine chosen; the machine list at the
foot does too. **Hold** a machine's + (about half a second) to list the folders in that machine's projects folder
(`~/projects` on every machine; set `workspaces` in `space-groups.json` to change it):
type to filter, click a folder (or Enter) for a new space with Claude Code there, Shell for a plain one, › to look
inside it; a folder with an open space goes to that space. The + in the header starts a **new task**
in the project: pick the machine (the ones that have the project's folder are marked, unreachable ones are off), where
(Whole project or a repo found there), the agent (those installed on that machine, Claude Code first, or **Shell** for a
plain space with no agent), the task (its
first message; empty starts the agent bare) and a name (default: the task's first words). It opens as a tab in the
project's open space at that place on that machine, or as a new space there. In Other, + and the machine buttons open a
plain new space (on that machine).

**A project with no spaces** shows an empty state in place of the panes (its name and a + per machine), and the tab
bar drops the tabs of the space underneath, so nothing of the previous project stays in view. It takes the keyboard
while shown; the panes come back as soon as the project has a space, or you go to another project.

**Seen, not answered**: an agent or helper that needs you, which you went to (focused or peeked) and left without
answering, gets a tinted row, in the panel and in Waiting for you, as a reminder to come back. The tint goes when it
stops waiting.
The same for work that finished: an agent you saw finish (or saw while done) and gave no new work keeps a row tinted
in the done colour until it works or asks again. Under Waiting for you, **Done** lists the agents that finished (not
looked at yet, or seen with no new work) and the helpers to read and close, newest first; it shows only when there is
one.

**All** lists every project with its counts and everything that waits, across projects.

**The tab bar** shows the project and space in front (`acme › core · dev-vm`).

| Key (layout "projects") | Does |
| :- | :- |
| ctrl-1 … ctrl-9 | Show project N in rail order (Other counts as one); its last space comes to the front |
| ctrl-0 | All |
| cmd-1 … cmd-9 | Go to agent N of the project shown |
| cmd-alt-1 … cmd-alt-9 | Space N of the project shown |
| cmd-] / cmd-[ | Next / previous agent of the project, helpers with a pane included |
| cmd-ctrl-] / cmd-ctrl-[ | Next / previous project |
| cmd-alt-j | The agent that has waited longest, in any project |

They replace Herdr's ctrl-1…9 (space N) and cmd-1…9 (tab N) in this layout only; tabs still go by ctrl-tab and
cmd-shift-[ ]. The panel follows the focus: going to an agent anywhere (Herdr's own toast, a notification, a click)
shows its project. The keys reach the sidebar while it is shown or folded to the rail, not while it is hidden.

**Each project keeps its own desk.** When you switch projects (a rail click, ctrl-N, or focusing an agent of another
project), the helper splits open in the project you leave are put away (they keep running, back under their starter)
and remembered; the splits you had open in the project you switch to open again beside their starters. Helpers or
starters that ended meanwhile are skipped. Top-level sessions, helpers kept as their own tab and peeks stay as they are.

**Closing stays in the project.** Each project remembers the panes you had in front, newest first. When you close a
pane, a tab or a space (or an agent exits) and Herdr puts the focus in another project, the sidebar goes back to the
newest pane of the project shown that still exists, else its last space. Going to another project on purpose (a click,
a key, a notification) still switches projects. Switching to a project also brings back the pane you last had there.

The rest is as before:

- **Click a session** to focus it.
- **Click an agent helper** to open it in a split to the right of its starter (`terminal.keep` with place `right`); the window
  switches to the starter's space and tab first. Click it again while it is focused to take the split away
  (`terminal.park`): it keeps running and goes back under its starter. A helper on another machine than its starter's
  tab (a Pi helper of a VM session) opens as a peek, because a tab holds terminals of one machine.
- **Click a shell helper** (a gate, a test run, a probe: bash or another shell in front) to see it as before: a peek, or
  its pane if it has one. No split.
- **Hidden** lists sessions hidden with the pane's × (below). Click one to open it again as a tab: in the space it was
  hidden from, else in a space of its project and repo on its machine, else in a new space in its folder.
- **Right-click a session**: move it to another machine ([Move a session](#move-a-session)), or open its space's menu.
- **Right-click a space**: move it to a project, or Herdr's own menu (rename, colour, close). Finished terminals are not shown.

Tests for the folder rules: `node --test herdr-app/mods/projects/test/model.test.mjs`.

## Move a session

Right-click a Claude Code session in the sidebar (a hidden one too) and pick a machine under **Move to machine**. The
session's own machine is left out; one that is connecting or offline is shown but cannot be picked. A dialog says what
will move and where to; **Move** starts it.

- **Moves**: the conversation, and the project's folder or repo with its uncommitted, untracked and ignored files. That
  includes files such as `.env`, so move only to machines you trust with them.
- **Does not move**: `node_modules`, `.venv` and caches, and background commands the session started, which end.
- **The old folder stays.** If the repo is on the target already, the session arrives in a new git worktree of it.
- **The original keeps running until the copy is confirmed.** A working session moves when its turn ends (**Move when it
  finishes**). While it moves, its row shows the step in place of the age, such as "moves later" or "copying", and its
  right-click menu has **Cancel the move**, which works until the original is stopped.
- **A failed move** says "not moved" on the row: click it for the reason, whether the original was stopped, and the log.
- **Refused**: a session that waits for your answer, one with helpers that would end with it, a plain shell.

| On the rows | Cancel | A failed move |
| :- | :- | :- |
| <img src="docs/images/move-progress.png" width="240" alt="Sidebar rows saying not moved, copying and moves later"> | <img src="docs/images/move-cancel.png" width="240" alt="Right-click menu of a moving session with Cancel the move to pi"> | <img src="docs/images/move-failed.png" width="400" alt="Dialog with the reason a session did not move"> |

It is tested with Claude Code, between a Mac, a Debian VM and a Raspberry Pi. The menu also accepts Codex sessions, but
moving one has not been tried on real machines.

**It needs a command that is not in this repo.** The sidebar only draws the menu and follows the move; the work is done by
`move-session`, looked for on the PATH of the session's machine, then in `~/.local/bin`. Another one can be named in
`space-groups.json`: `"move": { "command": "~/bin/my-move" }`. Without it the dialog says it is missing, and everything
else works. To write your own, answer these calls with one JSON object holding `"contract": 1`:

| Call | Answer |
| :- | :- |
| `plan <target> --terminal <t> --json [--when-idle]` | Changes nothing. `ok`, `checks` (`[{check, ok, level, detail}]`, level `ok`, `warn` or `block`), `cwd`, `dst_cwd`, `mode` (`copy`, `worktree`, `clone`, `shared`, `transcript`), `renamed`, `size_kb`, `git` (`{dirty, untracked}`) |
| `go <target> --terminal <t> --json --note wait [--when-idle] [--label K=V]…` | Starts the move and returns at once: the same, plus `job`. The labels go on the new terminal, so Herdr shows it in the right space |
| `status --json` | `jobs`: `[{job, terminal, target, step, ok, stopped, address, dst_cwd, error, warning, log, started}]`. `ok` is null while it runs; `step` is `queued`, `waiting`, `copying`, `starting`, `confirming`, `stopping`, `done`, `failed` or `cancelled` |
| `cancel <job> --json` | `ok`, `message` |

## Status bar, right panel, search (DS-25)

The "projects" layout has a **status bar** under the panes (in place of the bottom margin) and an **icon strip** on
the right edge (in place of the right margin). Everything is the `projects-status` mod, except search
(`projects-search`) and the Files and Changes clones (`projects-files`, `projects-changes`). Mods cannot import each
other, so one mod has several roles: `bar`, `dock`, `ci`, `machines`, `accounts`, `usage`, `term`.

**Status bar**, left to right, each item a button:

| Item | Shows | Click |
| :- | :- | :- |
| Git | Branch of the focused pane's repo (on its machine), ↑↓ against its upstream, `+N vs main`, ● changed files | Changes tab |
| CI | ✓ ✕ ◌ of the branch's PR/MR (or its latest runs) and passed/total checks | CI/CD tab; cmd-click opens it in the browser |
| Machines | CPU · memory per machine from Beszel, amber/red when busy, the status word when down | Machines popover: CPU, memory and disk with the last hour |
| Claude | The active cswap account and its 5 h / 7 d use | A popup of the accounts with each limit's use and when it renews: click one to switch, **Best**, or **Manage…** |

**Right panel**: Herdr's hidden `panel` column holds Files (now `projects-files`), Changes (now `projects-changes`)
and **CI/CD**. The icon strip shows the three tabs (the shown one again folds the panel), then search and keys;
machines and Claude accounts are in the status bar only. A red dot on CI/CD: a PR of the focused repo failed;
amber: running.

- **Files** shows the whole path of its folder at the top (with the machine for another machine; the start is cut
  when too long, the tooltip has it all). Click it to copy the path. An open file has a toggle above its preview:
  *View* (as shipped) and *Edit in vim*, which opens the file in vim in a new terminal split right of the focused
  pane, on the file's machine, and goes back to View.
- **Changes** has two modes: *Uncommitted* (as shipped, with the commit box) and *Branch*: everything the checked-out
  branch changes since it forked from the main branch (`origin/HEAD`, else main/master), committed or not, with its
  commits listed. The mode is remembered.
- **CI/CD** lists the open PRs (GitHub, `gh`) or MRs (GitLab, `glab`) of the repo in the focused pane. It is the
  repo the status bar's git item shows: the pane's folder on its machine, its git top level and its `origin` remote.
  Focus a pane in another repo and the list reloads. With no git repo or no remote there, it says so. The forge is
  picked from the remote: github.com is GitHub, any other host GitLab (so a self-hosted `gitlab.example.com` works with `glab`'s
  login for it). Both always run on this computer with `-R`. A PR whose branch is checked out by an agent shows that
  agent and comes first. Click a PR: all its jobs, the end of the failed job's log, **Send failure to <agent>** (types
  the job, the log tail and the link into that agent's prompt with `hc send`, only on click), **Re-run failed**,
  **Open in browser**. A notification comes when a PR of that repo turns red. It polls every minute while shown, every 5 minutes otherwise.
- **Claude accounts**: the popup only switches. **Manage…** opens the cswap window with every account's 5 h, 7 d,
  per-model use and spend and cswap's commands: switch, disable/enable, alias, threshold, priority, map the focused
  folder, run Claude as an account in a new tab, Remote Control, Claude Desktop, sign in again, add, remove,
  mappings, config, export/import, upgrade and the cswap dashboard. Commands that ask questions run in a terminal
  window of their own (an `hc` terminal shown in a floating window, removed when it ends).

**Machines** come from the Beszel hub on the Pi, read as a read-only Beszel user. Its login is a file outside this repo,
`~/.config/herdr-beszel/reader.json` (mode 600), which `curl` reads itself, so the password is never on a command line:

```json
{ "url": "http://<hub>:8090", "identity": "herdr-reader@herdr.local", "password": "…",
  "web": "https://<the hub in the browser>",
  "machines": { "rlyeh": "", "dev-vm": "dev-vm", "cc-pi": "pi" } }
```

`machines` maps Beszel's system names to hc machines (`""` is this computer). `web`, optional, is the address
**Open Beszel** in the Machines popover opens; without it the button is off. It lives in this file, not in the repo,
because it names the tailnet. Mods may not `fetch` without a network grant, so all of this goes through `exec`
(curl, git, gh, glab, cswap).

**Search** (cmd-shift-f text, cmd-shift-o file names, or the strip's magnifier): look in *This space*, the *Project*
(its places, from the Projects sidebar) or *All projects*, per machine. Names come from `git ls-files`, text from `rg`
where installed, else `git grep` (dev-vm has no `rg`); fixed strings, case matches once you type a capital, 200 hits
per folder. Enter opens the file in a read-only viewer split to the right of the focused pane (at the line);
cmd-Enter pastes `path:line` at the focused terminal's prompt without Enter; a row can be dragged onto a terminal.

**Rename in place**: right-click (or double-click, which does not switch to the project) a project's rail mark: name, mark (a glyph, the first letter, or
any letter or emoji typed in) and colour, saved to `space-groups.json` (`"icon"` is new and optional). Folders,
branches and tickets keep their names. Double-click a space's name or an agent's name to rename it there
(`space.rename`, `pane.rename`); Enter saves, Esc keeps the old one.

| Key (layout "projects") | Does |
| :- | :- |
| cmd-alt-b | Fold / unfold the right panel |
| cmd-shift-e / -g / -i | Right panel: Files / Changes / CI/CD (again: fold) |
| cmd-shift-m | Machines popover |
| cmd-shift-u | Switch Claude account |
| cmd-shift-o / cmd-shift-f | Search file names / text |
| cmd-alt-e | Edit the project shown |
| cmd-alt-n | A red PR of the project, else the agent that waited longest |
| cmd-k | All keys |

## Brave

Herdr cannot embed a web view, so the integration drives the real Brave on the Mac: its logins, cookies, bookmarks and
extensions are used as they are, and nothing is copied or read from its profile. Only Brave's AppleScript interface is
used (tab titles and addresses, activate, close, new tab, window bounds).

- **Cmd-click a URL** in any Herdr terminal, on any machine, opens it in Brave (`mods/brave/link.js`, registered in the
  layout's `link_handlers`). A `localhost` address in a terminal of another machine is not opened (it would hit this
  Mac's own port); a toast gives the `ssh -L` command to forward it first.
- **The panel** opens from the command palette: "Brave: tabs and address (new tab)" or "(split right)", beside a
  session. It lists Brave's open tabs by window (title and site; the active one marked), refreshed every 4 seconds
  while Herdr is in front and only while Brave runs (Brave is never started to list tabs). Click a tab to bring it
  forward, × closes it in Brave.
- **Address field**: a web address opens as typed, a bare host or IP gets `https://` (`http://` for localhost and
  IPs), anything else is a Brave search. Only http and https open; `javascript:` and `file:` become searches.
- **New tab**, **Open Brave**, and **Side by side**: Brave to the right 40% of the screen and Herdr's window to the
  left 60%.

Permissions, asked once: Automation (Herdr Core controls Brave) for the list and actions; Accessibility for Herdr Core
only if you want Side by side to move Herdr's own window (without it Brave is placed on the right and the panel says so).

Not done, on purpose: an embedded page view, and giving agents the browser (console, network, screenshots). The
`MattJColes/herdr-web-browser` plugin does both with its own Chrome copy, but imports logins from Google Chrome only
(not Brave), starts something at every Herdr start and edits agents' global instruction files, so it was not installed.

## When an agent needs you

The Projects panel also watches every agent and helper on every machine, every 2 seconds, also while the window is
hidden. When one starts waiting for you (status `blocked`: a permission or a question):

- **Dock badge**: the Herdr icon shows how many agents wait; it clears when none do.
- **macOS notification**, only while Herdr is not the app in front: title "Needs you", the project, space and machine
  (`acme › core · dev-vm`), and the agent's name. It goes through `terminal-notifier`: a click brings Herdr forward and goes to that agent
  (`herdr-app do agent.focus`, on any machine), or peeks at a helper that has no pane (`terminal.peek`). If
  terminal-notifier fails it falls back to `osascript`, without the click action (a click there opens Script Editor).
  It is withdrawn when the agent stops waiting. The `herdr-app` path for the click is looked up once from the login
  shell's PATH.

Only "needs you" notifies, not "done". Agents already waiting when the window starts update the badge without a burst of
notifications. It runs in the "projects" layout only (the sidebar holds it). Inside Herdr, its own toast already tells you when an
agent needs you; clicking it goes there, and the sidebar switches to that agent's project.

## Closing a pane or a tab

Closing a pane or a tab in Herdr ends the terminals in it. In the "projects" layout the × asks first, for agents only.

The **pane's ×** (in the pane header, which Herdr draws only when a tab is split):

| Pane | × does |
| :- | :- |
| A helper (started by another agent) | Asks: **Move back** (hide the split, keep it running under its starter) or **Close completely** |
| A session (an agent nobody started) | Asks: **Hide, keep running** (listed under Hidden in Projects) or **Close completely** |
| A shell, or a script a shell runs (a gate, a test run) | Closes at once, as before |

The **tab's ×** (in the tab bar; the only × of a tab with one pane):

| Tab | × does |
| :- | :- |
| One pane, an agent | The same question as that pane's × |
| Several panes, some of them agents | One question for all: **Hide, keep running** (each agent as above; shells stay open in the tab) or **Close completely** (the tab and everything in it) |
| Only shells | Closes at once, as before (Herdr's own "Close space?" still asks when it is the space's last tab) |

Enter picks the keep-running choice, Esc cancels. Shells are judged by the program in front, so a Claude session
started through a login shell still asks.

Not covered: the keys. **cmd-shift-w** (`pane.close`) and **cmd-w** (`tab.close`) close without this question; Herdr's
own "Close space?" still asks before the last tab of a space goes.

## Rules for agents and the templates

`agents/sessions-in-herdr.md` holds the rules: where top-level sessions run, that helpers go through `hc run` with a
template and a name, how to talk and wait (`hc send`, `hc wait --children`, never sleep loops), and that **whoever starts
a helper closes it** (`hc kill <t>; hc rm <t>`) after reading its result, and closes the rest before it ends. Nothing
closes sessions automatically: cleanup is by these rules.

The templates (`hc templates`) carry the same rules into every helper's first message: an exact scope, no agents of its
own unless told, slow commands through `hc run --bg --rm`, report with `hc send` to the address in the message's
`reach` attribute, long results in a file, then wait to be closed.

| Template | Model | For |
| :- | :- | :- |
| `implementer` | Sonnet | One scoped change, tests first, targeted tests only |
| `reviewer` | Sonnet | Read-only review of a diff or branch |
| `reviewer-opus` | Opus | Hard reviews and joins only |
| `researcher` | Sonnet | Read-only questions |

All run `claude --permission-mode auto`.

## Things learned on the way

- `hc` looks a template up on the machine the helper runs on: `hc run --on pi reviewer` needs the template on the Pi.
- A helper's name resolves only on its own machine. For one started with `--on`, use the address `hc run` returns
  (`pi/t1m`).
- Hiding the only pane of a space closes that space. The session keeps running; opening it from Hidden makes a space
  again.
- `terminal.keep` right after `hc run` can fail with "no running terminal" while the window has not seen the new
  terminal yet; a second try a moment later works.
- `hc file write --on <m> "~/x"` creates a folder literally named `~`: give remote paths relative to the home folder.
- A fresh `terminal-notifier` cannot post until it is allowed in System Settings > Notifications ("Notifications are not
  allowed for this application", exit code 3).
- Mods cannot import another mod's files (`resolves outside the application directory`): code two panels share lives
  in one mod with roles (`projects-status`).
- `fetch` in a mod needs a network grant (`capabilities.network`) that `herdr-app check` did not take from `mod.json`;
  `exec` with curl, git, gh or glab works and uses their own logins.
- `herdr-app check` renders only a mod's default view. To check another role, check a copy whose `main.js` defaults to
  it.
- `rg` with no path reads stdin when it has no terminal: give it `.` (and `</dev/null`) in scripts run by `exec`.
- `cswap menubar --service-status` takes about 9 s.

## Changes outside this repo

Kept here as a record; they hold machine details that stay private.

- Each project's `CLAUDE.local.md` (gitignored) got the "Sessions in Herdr" section in place of the older tmux and
  session-launcher instructions, the same file on every machine.
- The VM's and the Pi's global `~/.claude/CLAUDE.md` got the pointer, and the phone-app line was corrected.
- Herdr app: layout `projects` is the active one.

See `CHANGELOG.md` for what changed when.

## Licence

MIT (`LICENSE`), except the parts copied from [Herdr](https://github.com/herdrdev/herdr-app) and changed here, which stay
under its Apache License 2.0 (`herdr-app/LICENSE-APACHE`): `layouts/projects.json` and the mods `projects-files`,
`projects-changes`, `projects-pane` and `projects-tabs`. What was changed in each is listed under Contents.

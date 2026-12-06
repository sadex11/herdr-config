# herdr-config

My [Herdr](https://herdr.dev) setup for running Claude Code sessions on several machines and watching them all in one
window: the Herdr desktop app on a Mac, with a Linux dev VM and a Raspberry Pi added as machines of its core (`hc`).

What it gives:

- **One view of every session**, whatever machine it runs on, grouped by project: the **Projects** panel.
- **Helpers you can see**: work an agent hands off runs in its own terminal (`hc run`), listed under the agent that
  started it, with its machine, status and age, instead of a hidden in-process subagent.
- **Nothing ends by accident**: the × of an agent's pane or tab asks whether to keep it running out of view or close it.
- **Sessions closed when finished**: rules and templates that make every agent close the helpers it starts.
- **Brave inside the workflow**: a Brave panel (your real open tabs, an address field) and Cmd-click on any URL in a terminal opens it in Brave.
- **Told when an agent needs you**: a macOS notification while Herdr is not in front, and a count on the Dock icon.

Versions it was built and tested on (2026-12-06): Herdr app 0.1.20, herdr-core (`hc`) 0.1.23 on macOS, Debian 13
x86-64 and Raspberry Pi OS (arm64), Claude Code 2.1.

## Contents

| Path | What it is |
| :- | :- |
| `herdr-app/mods/projects/` | The Projects panel: agents grouped by repo across machines, helper trees, Hidden sessions; needs-you notifications and Dock badge |
| `herdr-app/mods/projects-pane/` | Pane header: Herdr's `sheet-pane`, with a close button that asks for agents |
| `herdr-app/mods/projects-tabs/` | Tab bar: Herdr's `sheet-tabs`, with a close button that asks for tabs holding agents |
| `herdr-app/mods/brave/` | Brave panel (tab list, address field, side by side) and the Cmd-click link handler |
| `herdr-app/mods/helper-close/` | The dialog that × opens: Move back / Hide, keep running / Close completely |
| `herdr-app/layouts/projects.json` | Layout "projects": a copy of Herdr's `main` with the panel in place of Agents, and the new pane header and tab bar |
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

## The Projects panel

It replaces the stock Agents list in the "projects" layout (the Spaces list above it stays).

- **Groups by repository**, not by machine: a project's sessions on the Mac, the VM and the Pi sit together. The repo is
  read from the folder's path alone (no git call), so Claude Code worktrees (`.claude/worktrees/<x>`) and Herdr worktrees
  (`~/.herdr/worktrees/<repo>/<branch>`) fold into their checkout. Home folders go to "Other folders".
- **Each session** shows its name (pane name, tab name or the session's title), a machine badge, how long it has been
  in its state, and its status (spinner, Needs you, done dot, idle ring).
- **Helpers** are a tree under their starter, open by default (the count folds them). A helper that is done is drawn in
  the done color: its starter should read the result and close it. A helper on another machine than its starter gets
  its own badge. Helpers whose starter is gone are listed under **Starter gone**.
- **Click a session** to focus it.
- **Click an agent helper** to open it in a split to the right of its starter (`terminal.keep` with place `right`); the window
  switches to the starter's space and tab first. Click it again while it is focused to take the split away
  (`terminal.park`): it keeps running and goes back under its starter. A helper on another machine than its starter's
  tab (a Pi helper of a VM session) opens as a peek, because a tab holds terminals of one machine.
- **Click a shell helper** (a gate, a test run, a probe: bash or another shell in front) to see it as before: a peek, or
  its pane if it has one. No split.
- **Hidden** lists sessions hidden with the pane's × (below). Click one to open it again as a tab: in the space it was
  hidden from, else in a space of its repo on its machine, else in a new space named after the repo, in its folder.
- `agent.next` / `agent.prev` follow the panel's order. Finished terminals are not shown.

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
- **macOS notification**, only while Herdr is not the app in front: title "Needs you", the repo and machine, and the
  agent's name. It goes through `terminal-notifier`: a click brings Herdr forward and goes to that agent
  (`herdr-app do agent.focus`, on any machine), or peeks at a helper that has no pane (`terminal.peek`). If
  terminal-notifier fails it falls back to `osascript`, without the click action (a click there opens Script Editor).
  It is withdrawn when the agent stops waiting. The `herdr-app` path for the click is looked up once from the login
  shell's PATH.

Only "needs you" notifies, not "done". Agents already waiting when the window starts update the badge without a burst of
notifications. It runs in the "projects" layout only (the panel holds it).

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

## Changes outside this repo

Kept here as a record; they hold machine details that stay private.

- Each project's `CLAUDE.local.md` (gitignored) got the "Sessions in Herdr" section in place of the older tmux and
  session-launcher instructions, the same file on every machine.
- The VM's and the Pi's global `~/.claude/CLAUDE.md` got the pointer, and the phone-app line was corrected.
- Herdr app: layout `projects` is the active one.

See `CHANGELOG.md` for what changed when.

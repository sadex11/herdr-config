# Projects

One sidebar panel per project, whatever machine its agents run on. A rail on the left holds your projects; the panel
beside it shows one project's spaces, the agents in them, the helpers each agent started as a tree, and who waits for
you. A status bar carries git, CI, the load of every machine and Claude usage; the right panel holds Files, Changes for
the whole branch, and the repo's pull requests with the log of a failed job. It is for people who run many coding agents
over several repos and more than one computer.

![Projects](preview.png)

The sessions, repos and accounts in the pictures are made up.

## What you see

Left to right, on Herdr's own theme colours (`chrome` around, `background` for the sheet, corners of 11px):

- **Sidebar**, 300px. On top 46px of Herdr's `sheet-side`, at the foot 32px of it (machine picker, settings).
  - **Rail**, 52px: All, one coloured mark per project, Other, and + for a new project. The project shown is ringed. A red
    count on a mark: agents there need you. A small spinner: something works. Under each mark its key (`^1`).
  - **Panel**: the project's name, a **+** per machine in that machine's colour (mac `#23a0bd`, dev-vm `#e17619`, pi
    `#e0b83a`, others picked from the name), then a card per space: mark, name, machine, a line such as
    `1 needs you · 1 agent · ⑂ branch`, and its agents with status, age and `⌘N`. Helpers hang under their starter with
    the repo and machine they work in; the repo's own space repeats them faintly ("impl-web · for coord").
  - Below, **Waiting for you**, **Also waiting** (other projects, one line) and **Done**, then the machines with a dot for
    their connection.
- **Tab bar**, 46px: `acme › Whole project · mac`, then the space's tabs.
- **Panes**, each with a 32px header: program icon, name, folder, branch, status. The focused pane has a 1px accent border.
- **Right panel**, 368px (280 to 900), hidden until asked for: Files, Changes or CI/CD.
- **Icon strip**, 40px: the three tabs, search, all keys. A red dot on CI/CD: a pull request failed; amber: one runs.
- **Status bar**, 28px, text 11.5px: branch, ahead/behind, commits against main, changed files; CI of the branch; CPU and
  memory per machine; the active Claude account with its 5 h and 7 d use; ⌘K.

## How it behaves

Statuses: **working** is a turning ring in the theme's `working` colour, **blocked** a red dot with "needs you", **done** a
blue dot with "done", **idle** a hollow ring.

- An agent that needs you and that you looked at without answering keeps a red-tinted row, one that finished and got no
  new work a blue-tinted one, until it moves on.
- Click a session to focus it. Click a helper to open it in a split right of its starter; click it again while focused to
  put it back, still running. A helper on another machine than its starter's tab opens as a peek.
- Switching projects puts the split helpers of the one you leave away and brings back those of the one you go to, with the
  pane you last had in front. Closing a pane keeps you in the project.
- The × of an agent's pane or tab asks: a helper can **Move back**, a session can **Hide, keep running** (listed under
  Hidden), or **Close completely**. Enter keeps it running, Esc cancels. Plain shells close at once.
- **+** in the panel's header starts a task: machine, repo, agent, first message, name. Hold a machine's **+** half a
  second for the folders in its projects folder. Right-click or double-click a rail mark to change name, mark and colour;
  double-click a space or agent to rename it; right-click a space to move it to another project.
- Right-click a session for **Move to machine** and pick one. A dialog says what will move (conversation, folder or repo
  with uncommitted, untracked and ignored files such as `.env`; not `node_modules`, `.venv` or caches) and where to. The
  original runs until the copy is confirmed; a working session moves when its turn ends, and the menu can cancel. The row
  shows the step, or "not moved" with the reason on a click. This needs a command that is not included: see Watch out.
- A project with no spaces shows an empty state in place of the panes.
- When an agent starts waiting, the Dock icon counts it and, while Herdr is not in front, a macOS notification says who. A
  click goes there. It is withdrawn once the agent moves on.
- **CI/CD** follows the focused pane's repo. Click a pull request for its jobs and the end of the failed job's log. **Send
  failure to <agent>** types it into the prompt of the agent on that branch, only when clicked.
- **Changes** switches between uncommitted work (with the commit box) and everything since the branch left main.
  **Files** opens a file as a view or in vim beside the pane.
- **Search** looks for file names or text in this space, the project or all projects, on every machine. Enter opens the
  file beside the pane at that line, cmd-Enter pastes `path:line` at the prompt, a row can be dragged onto a terminal.
- Cmd-click on a web address in a terminal opens it in Brave. A `localhost` address of another machine shows the `ssh -L`
  command instead.

| Key | Does |
| :- | :- |
| ctrl-1 … 9, ctrl-0 | Project N, All |
| cmd-1 … 9, cmd-alt-1 … 9 | Agent N, space N of the project |
| cmd-] / cmd-[, cmd-ctrl-] / cmd-ctrl-[ | Next / previous agent, project |
| cmd-alt-j, cmd-alt-n | The agent that waited longest; a red pull request first |
| cmd-shift-e / g / i, cmd-alt-b | Files / Changes / CI/CD, fold the right panel |
| cmd-shift-o / cmd-shift-f | Search file names / text |
| cmd-shift-m, cmd-shift-u | Machines, Claude accounts |
| cmd-alt-e, cmd-k | Edit the project, all keys |

## Built from

`layouts/projects.json` is a copy of Herdr's `main` (0.1.20):

- row
  - `sidebar` column 300px: `sheet-side` (top) 46px, `projects`, `sheet-side` (foot) 32px
  - `work` column
    - `projects-tabs` 46px
    - row: `sheet` (a stack of the panes with `projects-pane` headers and the `projects` empty state; beside it the
      hidden `panel` column, a stack of `projects-files`, `projects-changes`, `projects-status` ci) and `projects-status`
      dock 40px
    - `projects-status` bar 28px

| Mod | What it is | Runs |
| :- | :- | :- |
| `projects` | The sidebar; `role: "empty"` is the empty state; `menu` opens its dialogs. `model.js`, `desk.js`, `history.js`, `order.js`, `taskplan.js` and `moveplan.js` are plain logic with tests in `test/` | `sh`, `hc`, `terminal-notifier`, `osascript`, `move-session` |
| `projects-status` | Roles `bar`, `dock`, `ci`, `machines`, `accounts`, `usage`, `term` | `git`, `gh`, `glab`, `cswap`, `curl`, `cat`, `open`, `hc` |
| `projects-search` | Search dialog; `role: "view"` is the file viewer | `git`, `rg`, `pbcopy` |
| `projects-files`, `projects-changes` | Herdr's `files` and `changes` (0.1.21) with the additions above | `git`, `sh`, `pbcopy` |
| `projects-pane`, `projects-tabs` | Herdr's `sheet-pane` and `sheet-tabs` with a × that asks | |
| `helper-close` | The question that × asks | `hc` |
| `brave` | Link handler, and a panel of Brave's open tabs | `open`, `osascript` |

From Herdr it uses `sheet-side`, `new-menu`, `menu`, `help`, `peek`, `toast` and the icons of `workspace-chrome`.
Commands it calls include `agent.focus`, `terminal.keep`, `terminal.park`, `terminal.peek`, `terminal.kill`, `space.new`,
`tab.new`, `pane.split`, `layout.show`, `layout.hide` and `layout.select`; from the `herdr` module `agents`, `terminals`,
`panes`, `spaces`, `machines`, `exec`, `hc`, `setBadge`, `shared` / `setShared`, `watchFolder` and `openOverlay`.

Beside the layout and mods:

- `keys.patch.json`: the keys above, in the section `layout:projects`. Merge it into `keys.json`; without it the layout
  works by mouse, and Herdr's own keys stay.
- `space-groups.example.json`: copy it to `space-groups.json` in the Herdr home and name your projects and folders.
  Without it every space sits in Other. The rail's + writes the file too.

## Watch out

- **Move to machine needs a `move-session` command on each machine, and it is not part of this layout.** Without it the
  dialog says so and the rest works. The calls it must answer are in the repo's
  [README, "Move a session"](https://github.com/sadex11/herdr-config#move-a-session), so you can write one. Tested with
  Claude Code sessions only. A session waiting for an answer or with running helpers is refused.
- What needs a program shows a dim placeholder without it and the rest goes on: `gh` / `glab` for CI, `cswap`
  (claude-swap) for Claude accounts, a [Beszel](https://beszel.dev) hub with `~/.config/herdr-beszel/reader.json` for
  machine load, `terminal-notifier` for clickable notifications, Brave for links. Not using Brave? Remove `brave` from
  the layout's `link_handlers`.
- Made and used on macOS, with Linux machines added to hc. This computer is always called `mac` in labels and patterns.
- A helper shows as a helper only when an agent starts it with `hc run`. Subagents inside Claude Code's own process
  cannot.
- Mods cannot import each other's files, so panels that share code live in one mod with roles.
- `fetch` needs a network grant; everything here goes through `exec` and uses the login of the program it runs.
- cmd-w and cmd-shift-w close without the question; only the × asks.
- `herdr-app check` draws a mod's default view only, not its other roles.
- Hiding the only pane of a space closes the space. The session keeps running and opens again from Hidden.
- Polling: agents every 2 s, git 10 s, machines 15 s, CI and Claude usage 60 s; the status bar pauses while the window is
  not visible.

## Done when

- Two folders in `space-groups.json` give two marks on the rail, and a space lands in the project of its folder.
- ctrl-1 and ctrl-2 switch between them, each bringing back the pane last in front.
- `hc run --bg --name helper claude` from inside an agent shows `helper` under that agent; a click opens it at its right,
  a second click puts it back, and `hc ls` still lists it.
- An agent at a permission question gives its project a red count and a row under Waiting for you.
- The × of an agent's pane asks, and Move back leaves the helper running.
- In a GitHub repo with an open pull request, cmd-shift-i lists it with its checks.
- cmd-shift-f finds a word in every repo of the project.
- `herdr-app check` passes for each mod, and `node --test mods/projects/test/*.test.mjs` passes.

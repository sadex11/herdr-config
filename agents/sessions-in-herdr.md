# Sessions in Herdr (rules for agents)

Paste this section into a project's `CLAUDE.local.md` (gitignored) or `CLAUDE.md`, on every machine that runs the
project's sessions. Replace `<project>` and the machine names. Claude Code reads the file from the repo root in every
worktree under it too. The copy in use is the filamentmate one, written on 2026-12-06.

---

## Sessions in Herdr

The user watches every `<project>` session in the Herdr desktop app on the Mac. Its core (`hc`) connects the Mac,
dev-vm and the Pi. A terminal shows there only when Herdr started it in a space, or when an agent shown there started it
with `hc run` (a helper, listed under its starter). tmux, cmux and other session launchers are not used for `<project>`,
and SendMessage-style bridges are not used between its sessions: hc does it.

- **Top-level sessions** run in a Herdr space named `<project>` on their machine. The user starts them, or an agent
  does when asked: `herdr-app do space.new --machine dev-vm --name <project> --folder ~/projects/<project>
  --argv '["claude","--name","<role>"]' --focus false` (no `--machine` for the Mac), then `herdr-app do tab.rename`
  with the role as the tab name.
- **Helpers.** Anything that runs longer than a few minutes is an hc terminal, never a built-in Agent-tool subagent:
  implementers, reviewers, research, the gate, evals, test suites. The Agent tool is only for short read-only lookups.
  - An agent: `hc run --bg --name <role>-<ticket> [--on pi] --cwd <worktree> <template> "<task>"`. Templates
    (`hc templates`, in `~/.config/herdr-core/templates/` on every machine): `implementer`, `reviewer`, `reviewer-opus`
    (hard reviews and joins only), `researcher`. They already tell the helper its rules and to report with `hc send`.
  - A command: `hc run --bg --rm --no-notify --name <name> -- <command>`, then `hc wait <name>`.
  - Name every helper: 1-32 of a-z 0-9 - _, unique among live terminals. A name resolves only on its own machine:
    for a helper started with `--on`, use the address `hc run` returned (`pi/t1m`) in every later hc command.
- **Talk and wait** with `hc send <t> "..."`, `hc wait --children all` or `--children any`, and `hc read <t>`. One wait
  per tool call; never sleep or poll. A helper's report arrives as `<hc from="...">`: read the real result before
  summarising it.
- **Close what you start.** After reading a helper's result: `hc kill <t>; hc rm <t>`. Before your own session ends or
  hands off, `hc ls` and close your remaining helpers. Never close a terminal you did not start, and never use
  `--outlive-parent` unless the user asks.
- **Machines.** Every machine starts work on every other with `hc run --on <machine>`: the Mac reaches `dev-vm` and
  `pi`; dev-vm and the Pi reach each other and `rlyeh` (the Mac). `hc machine ls` lists them. Heavy work on the Mac
  needs the user's yes first.

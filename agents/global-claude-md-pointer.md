# Pointer for a machine's global CLAUDE.md

A machine's `~/.claude/CLAUDE.md` may still describe older ways to run sessions (tmux, cmux, cc-spawn, vmc). Rather than
delete them (other projects may still use them), put this line under each such section, so the project's own rules win
there:

```markdown
**<project> is the exception:** its sessions run in the Herdr app, not in tmux or cmux, and start helpers with `hc run`.
Its `CLAUDE.local.md`, section "Sessions in Herdr", says how; it overrides this section there.
```

Also correct any line that says the phone app (Collie) reads tmux: with `COLLIE_MUX=herdr-core` it shows a Claude Code
session only when it runs in a Herdr app space, or is a helper of one.

Done on 2026-12-06 on dev-vm (under "cmux on this host" and "Starting Claude Code sessions on other machines", and the
Collie line) and on the Pi (the sessions line and "Claude Code sessions on the other machines").

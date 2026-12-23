// Move to machine: the pure part (no Herdr calls), tested in test/move.test.mjs. move.js draws the menu
// and the dialog and follows the moves.

import { LOCAL, classify, tilde } from "./model.js";

/** The version of the move command's JSON this was written for (README, "Move a session"). */
export const CONTRACT = 1;

const TAG = /-mv-[0-9a-f]{8}(-\d+)?$/;
/** A repo's name without the suffix a move adds when the folder was taken on the target. */
export const baseRepo = (repo) => (repo == null ? null : String(repo).replace(TAG, ""));

/** "claude" | "codex" | null: the kinds of session that can move. */
export function kindOf(k) {
  const names = [k?.program?.key, k?.app, k?.report?.app].map((x) => String(x ?? "").toLowerCase());
  if (names.some((n) => n === "claude" || n === "claude-code")) return "claude";
  if (names.includes("codex")) return "codex";
  return null;
}

/**
 * May this session move now? helpers: [{ name, ends }] still running under it.
 * -> { ok, whenIdle (it works: it moves at the end of its turn), why }
 */
export function canMove({ kind, status, helpers = [], moving = false }) {
  if (moving) return { ok: false, whenIdle: false, why: "It is moving already." };
  if (!kind) return { ok: false, whenIdle: false, why: "Only Claude Code and Codex sessions can move." };
  if (status === "blocked") return { ok: false, whenIdle: false, why: "It waits for your answer: answer it first." };
  const ends = helpers.filter((h) => h.ends);
  if (ends.length) return { ok: false, whenIdle: false, why: `Helpers still run under it: ${ends.map((h) => h.name).join(", ")}. Close them first.` };
  return { ok: true, whenIdle: status === "working", why: null };
}

/** The machines to offer: all but the session's own. ms: machines(). */
export function targetsFor(ms, current) {
  const NOTE = { ready: null, loading: "connecting", unavailable: "offline" };
  return ms.map((m) => ({ machine: m.name ?? LOCAL, off: m.layout !== "ready", note: m.layout in NOTE ? NOTE[m.layout] : m.layout }))
    .filter((m) => m.machine !== current);
}

export const machineLabel = (m) => (m === LOCAL ? "this computer" : m);

/** An id as its own machine knows it: labels and hc there leave the "machine/" prefix out. */
export const bareId = (id) => String(id ?? "").split("/").pop();
/** A terminal, space or tab of a machine as this window names it. */
export const windowId = (machine, id) => (machine === LOCAL ? bareId(id) : `${machine}/${bareId(id)}`);

/**
 * Where the moved session shows: the open space of the same project and repo on the target, else a new one.
 * from: { project, repo, wide }; places: the open spaces; id(prefix) makes a new Herdr id.
 * -> { space, tab (ids on the target), isNew, labels }
 */
export function placeOn({ from, machine, places, id }) {
  const open = places.find((x) => x.machine === machine && x.project === from.project
    && (from.wide ? x.wide : !x.wide && x.repo !== "other" && baseRepo(x.repo) === baseRepo(from.repo)));
  const space = open ? bareId(open.id) : id("sp");
  const tab = id("tb");
  return { space, tab, isNew: !open, labels: [`herdr.space=${space}`, `herdr.tab=${tab}`] };
}

/** True when the folder rules would show the new space in another project than the session came from. */
export const needsPin = (config, machine, folder, project) => classify(config, machine, folder).project !== project;

// Runs the move command on the session's machine: $1 the command from space-groups.json, or "" for
// `move-session` on the PATH or in ~/.local/bin. 127: not there.
export const RUN = `c=$1; shift
case "$c" in "~/"*) c="$HOME/\${c#"~/"}" ;; "") c=$(command -v move-session || echo "$HOME/.local/bin/move-session") ;; esac
command -v "$c" >/dev/null 2>&1 || exit 127
exec "$c" "$@"`;

/** The command's answer: { data } or { error }. r: { code, stdout, stderr }. */
export function readAnswer(r, machine) {
  if (r.code === 127) return { error: `The move-session command is not on ${machineLabel(machine)}. See "Move a session" in the README.` };
  let data = null;
  try { data = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))); } catch {}
  if (data?.contract === CONTRACT) return { data };
  if (data?.contract) return { error: `move-session on ${machineLabel(machine)} speaks version ${data.contract}, this sidebar ${CONTRACT}.` };
  if (/unrecognized arguments|invalid choice/.test(r.stderr ?? "")) return { error: `move-session on ${machineLabel(machine)} is too old: update it.` };
  return { error: `move-session on ${machineLabel(machine)} failed: ${(r.stderr || r.stdout || `exit ${r.code}`).trim().slice(-300)}` };
}

/** What the dialog says about a plan. */
export function planLines(plan, { target, whenIdle }) {
  const fails = plan.checks.filter((c) => c.level === "block").map((c) => `${c.check}: ${c.detail || "failed"}`);
  const warnings = plan.checks.filter((c) => c.level === "warn" && c.check !== "target folder free").map((c) => `${c.check}: no${c.detail ? ` (${c.detail})` : ""}`);
  const g = plan.git;
  const changes = g ? `${g.dirty} changed and ${g.untracked} untracked file${g.untracked === 1 ? "" : "s"}` : null;
  const size = plan.size_kb >= 1024 * 1024 ? `${(plan.size_kb / 1024 / 1024).toFixed(1)} GB` : plan.size_kb >= 1024 ? `${Math.round(plan.size_kb / 1024)} MB` : `${plan.size_kb ?? 0} KB`;
  const files = {
    copy: g ? `The whole repo (up to ${size}) with ${changes}.` : `The session's folder (up to ${size}).`,
    worktree: `The repo is there already: a new git worktree of it, with this branch's commits and ${changes}.`,
    clone: `A new clone with this branch's commits and ${changes}.`,
    shared: "Nothing to copy: the folder is on the shared storage.",
    transcript: "Only the conversation: the session's folder is not a project.",
    "transcript-only": "Only the conversation, no files.",
  }[plan.mode] ?? null;
  const notes = [];
  if (plan.renamed) notes.push("The folder exists there. It is left as it is; the session gets its own next to it.");
  if (["copy", "worktree", "clone"].includes(plan.mode)) notes.push("Ignored files such as .env are copied too; node_modules, .venv and caches are not.");
  notes.push("Background commands it started end. The folder here stays.");
  if (target === LOCAL) notes.push("On this computer it pauses when the computer sleeps.");
  if (whenIdle) notes.push("It is working: it moves when its turn ends.");
  return { fails, warnings, files, notes, to: tilde(plan.dst_cwd) };
}

const STEPS = { requested: "starting", queued: "starting", waiting: "waiting", copying: "copying", starting: "opening", confirming: "checking", stopping: "closing" };
/** The text on the session's row while it moves: short, the name needs the room. stepTip says the rest. */
export function stepText(m) {
  if (m.ok === false) return "not moved";
  if (m.lost) return "no contact";
  return m.step === "waiting" && m.whenIdle ? "moves later" : STEPS[m.step] ?? m.step;
}
export function stepTip(m) {
  if (m.ok === false) return `Did not move to ${machineLabel(m.target)}: click for the reason`;
  if (m.lost) return `Moving to ${machineLabel(m.target)}, but ${machineLabel(m.source)} does not answer. Asking again`;
  if (m.step === "waiting" && m.whenIdle) return `Moves to ${machineLabel(m.target)} when its turn ends. Right-click to cancel`;
  return `Moving to ${machineLabel(m.target)}. It runs here until the copy is confirmed`;
}

/** A followed move with what the command reports. jobs: status's list, or null when the machine did not answer. */
export function follow(m, jobs, now) {
  if (m.ok !== null) return m;
  if (!jobs) return { ...m, lost: true };
  // The window was reloaded while the move started: find it by its terminal.
  const j = m.job ? jobs.find((x) => x.job === m.job)
    : jobs.filter((x) => x.terminal === bareId(m.terminal) && x.started * 1000 >= m.at - 5000).pop();
  if (!j) return now - m.at > 60000 ? { ...m, lost: false, ok: false, step: "failed", error: "The move did not start." } : { ...m, lost: false };
  return { ...m, lost: false, job: j.job, step: j.step, ok: j.ok, error: j.error ?? null, warning: j.warning ?? null,
    stopped: Boolean(j.stopped), address: j.address ? windowId(m.target, j.address) : null, dst: j.dst_cwd ?? null, log: j.log ?? null };
}

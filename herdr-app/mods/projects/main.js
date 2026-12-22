// Projects: one panel per project, switched from a rail. A project is a group of folders from
// space-groups.json in the Herdr home (see model.js), e.g. a folder holding several repos; spaces in
// no group sit in Other. The rail on the left holds All, one mark per project and Other, with a red
// count where an agent needs you. The panel beside it shows one project: its spaces (the project's
// root folder first, as "Whole project"), each with its agents under it and their helpers (hc run)
// as a tree, then Hidden and Starter gone sessions, then who waits for you. Narrow (the sidebar
// folded), only the rail shows.
//
// Keys (keys.json, section layout:projects): ctrl-0..9 picks a panel (0: All), cmd-1..9 goes to
// agent N of the panel shown, cmd-alt-1..9 to its space N, cmd-] / cmd-[ the next / previous agent in
// it, cmd-ctrl-] / cmd-ctrl-[ the next / previous project, cmd-alt-j the agent waiting longest.
// Switching a panel shows the space last in front there; the panel follows the focus, so going to
// an agent anywhere (a toast, a notification) shows its project.
//
// It also watches for agents that need you on every machine: the Dock badge counts them, and while
// Herdr is not in front each new one posts a macOS notification (terminal-notifier; osascript
// without the click if that fails), withdrawn once it stops waiting.
//
// Opened as a popup with props { menu: "space", space }, or as a dialog with { menu: "project" } (New
// project) or { menu: "task", project } (New task, task.js), it draws that instead; { menu: "agent" | "move" |
// "moveinfo", terminal } is Move to machine (move.js).

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import {
  agents, terminals, panes, spaces, machines, focused, run, hc, exec, setBadge, theme, setAgentOrder, window,
  checking, props, shared, setShared, openOverlay, closeOverlay, readTextFile, writeTextFile, watchFolder, appHome, nextCommand, notify, pickFolder,
  layout,
} from "herdr";
import { initEmpty, renderEmpty, EMPTY_KEY, STACK, MAIN, EMPTY } from "./empty.js";
import { CONFIG_FILE, OTHER, ALL, LOCAL, machineColour, parseConfig, classify, placeSpaces, panelNames, rootsOf, machineOf, repoOf, tilde, colourFor, addGroup } from "./model.js";
import { DESK_KEY, splitsOf, restorable, withRecord } from "./desk.js";
import { record, newest, afterMove } from "./history.js";
import { initTask, loadRoots, renderTask, releaseTask } from "./task.js";
import { initEdit, renderEdit, releaseEdit } from "./edit.js";
import { initFolders, renderFolders, releaseFolders } from "./folders.js";
import { agentMenu, renderAgentMenu, initMove, loadPlan, renderMove, renderMoveInfo, moveMark, initMoves } from "./move.js";
import { compareSpaces, compareAgents } from "./order.js";

const RANK = { blocked: 5, error: 5, done: 4, working: 3, idle: 2 };
const urgency = (s) => RANK[s] ?? 0;
const top = (list) => list.reduce((a, b) => (urgency(b) > urgency(a) ? b : a), null);
const MOVED_KEY = "projects.moved";
const CRUMB_KEY = "projects.crumb";
const GOTO_KEY = "projects.goto";
const SWATCHES = ["#5b8def", "#3fae6a", "#e3814f", "#8b7cf6", "#d9649a", "#22a99a"];
const RAIL = 52;
const SPINNER = "mods/workspace-chrome/spinner.svg";
const DEFAULT_BRANCHES = new Set(["main", "master", "dev", "develop", "trunk"]);
// Strong colours for space marks, as the stock spaces list draws them.
const STRONG = { ansi6: "#1b8a7e", ansi3: "#c8653a", ansi4: "#3f74d9", ansi5: "#7461e0", ansi2: "#2f8f55", ansi1: "#c24f84" };
const spaceFill = (t, color) => (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : STRONG[color ?? "ansi6"] ?? t[color] ?? STRONG.ansi6);

// Same title clean-up as the shipped lists: drop a leading status glyph or spinner.
const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

const SHELLS = new Set(["bash", "zsh", "sh", "dash", "fish", "ksh", "tcsh", "csh", "nu", "pwsh", "shell"]);
const isShell = (k) => {
  if (k?.program?.agent) return false;
  if (k?.program?.shell) return true;
  return [k?.program?.key, k?.program?.name, k?.agent].some((n) => n && SHELLS.has(String(n).toLowerCase()));
};
const statusOfTerminal = (k) => (typeof k?.status === "string" ? k.status : k?.status?.state) ?? null;
const cwdOf = (k) => k?.foreground?.cwd ?? k?.cwd ?? null;

function age(ms) {
  if (!ms || ms < 0) return "";
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

function appIcon(program, size, t) {
  if (!program?.icon) return null;
  return program.tint ? svg(program.icon).size(size).flex_none().text_color(t.foreground) : image(program.icon).size(size).flex_none();
}

function mark(t, status) {
  const slot = h_flex().w(12).flex_none().items_center().justify_center();
  if (status === "working") return slot.child(svg(SPINNER).size(11).text_color(t.working).spin(900));
  const dot = div().size(7).rounded_full();
  if (status === "idle") return slot.child(dot.border_1().border_color(t.idle ?? t.dim));
  if (status === "blocked" || status === "error") return slot.child(dot.bg(t.blocked));
  if (status === "done") return slot.child(dot.bg(t.done));
  return slot.child(dot.bg(t.dim).opacity(0.5));
}

// A machine's label, in its colour (machineColour).
const badge = (t, text, colour) => div().flex_none().px(4).h(15).rounded(4).text_size(10)
  .text_color(colour ?? t.dim).border_1().border_color(colour ? `${colour}99` : t.border).when(Boolean(colour), (el) => el.bg(`${colour}1f`)).child(text);
const tag = (t, text) => div().flex_none().px(4).h(15).rounded(4).text_size(10).text_color(t.accent).border_1().border_color(t.accent).opacity(0.85).child(text);
const keyHint = (t, text) => div().flex_none().px(3).h(14).rounded(3).text_size(9.5).text_color(t.dim).border_1().border_color(t.border).child(text);
const letter = (name) => ([...String(name ?? "?")].find((c) => /[\p{L}\p{N}]/u.test(c)) ?? "?").toUpperCase();
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default class Projects extends View {
  init(p, cx) {
    this.menu = p?.menu ?? props()?.menu ?? null;
    // role "empty": the empty state in place of the panes (empty.js); no watchers, no keys.
    this.role = p?.role ?? props()?.role ?? null;
    this.emptyPane = null; // the pane in front while the empty state shows, to see the focus move
    this.config = { groups: [], error: null };
    this.folded = new Set();
    try { this.folded = new Set(JSON.parse(localStorage.getItem("projects.folded") ?? "[]")); } catch {}
    this.shown = null;
    try { this.shown = localStorage.getItem("projects.panel"); } catch {}
    this.last = {};
    // Agents that need you and that you looked at (focused) without answering: their rows get a
    // tint once you move on, a reminder to come back. Cleared when they stop waiting.
    this.seen = new Set();
    try { this.seen = new Set(JSON.parse(localStorage.getItem("projects.seen") ?? "[]")); } catch {}
    // The same for agents that finished: seen done (or seen finishing) and given no new work yet.
    // Herdr turns "done" into "idle" once it is looked at, so the last status is kept to see that.
    this.seenDone = new Set();
    try { this.seenDone = new Set(JSON.parse(localStorage.getItem("projects.seenDone") ?? "[]")); } catch {}
    this.prevStatus = new Map();
    try { this.last = JSON.parse(localStorage.getItem("projects.last") ?? "{}") ?? {}; } catch {}
    this.width = 300;
    this.prevSpace = null;
    this.deskJob = null; // { from, to, focus: { space, pane } }: put away from's splits, open to's
    this.history = {}; // project -> panes in front, newest first (history.js)
    try { this.history = JSON.parse(localStorage.getItem("projects.history") ?? "{}") ?? {}; } catch {}
    this.prevFocus = null; // { pane, space, tab, project } at the last look
    this.recovering = null; // { project, until }: going back after a close, ignore the focus elsewhere
    this.deskBusy = false;
    if (this.menu === "project") this.initNewProject();
    if (this.menu === "task") initTask(this, cx);
    if (this.menu === "edit") initEdit(this);
    if (this.menu === "move") initMove(this, cx);
    this.renaming = null; // { kind: "space" | "agent", id, input }: the name being edited in place
    if (this.role === "empty") initEmpty(this, cx);
    cx.spawn(async (cx) => {
      await this.loadConfig(cx);
      if (this.menu === "folders") { initFolders(this, cx); cx.notify(); }
      if (this.menu === "task") { loadRoots(this, cx); cx.notify(); }
      if (this.menu === "move") { loadPlan(this, cx); cx.notify(); }
    });
    if (checking()) return;
    if (!this.menu && !this.role) {
      cx.spawn(async (cx) => {
        for (;;) {
          try {
            const changed = await watchFolder(appHome());
            if (changed.some((f) => f.endsWith(`/${CONFIG_FILE}`) || f === appHome())) await this.loadConfig(cx);
          } catch {
            // No watch to be had (too many watched folders): look again in a while.
            await cx.sleep(5000);
            await this.loadConfig(cx);
          }
        }
      });
      cx.spawn(async (cx) => {
        for (;;) {
          const c = await nextCommand();
          this.command(String(c ?? ""));
          cx.notify();
        }
      });
      // Ages tick while the window is in front; the crumb and the panel follow the focus.
      cx.timer.every(30000, (cx) => { if (window()?.visible) cx.notify(); });
      cx.timer.every(400, () => this.follow());
      cx.timer.every(500, (cx) => this.watchSeen(cx));
      cx.timer.every(200, (cx) => this.runDesk(cx));
      // Needs-you watch: runs while hidden too.
      this.waiting = null;
      this.badge = undefined;
      cx.timer.every(2000, () => this.watchWaiting());
      initMoves(this, cx);
      this.app = null;
      cx.spawn(async () => {
        try { const r = await exec("sh", ["-lc", "command -v herdr-app"]); if (r.code === 0) this.app = r.stdout.trim() || null; } catch {}
      });
    }
  }

  async loadConfig(cx) {
    let text = null;
    try { text = await readTextFile(`${appHome()}/${CONFIG_FILE}`); } catch {}
    const next = parseConfig(text);
    if (next.error && next.error !== this.config.error && !checking() && !this.menu && !this.role) notify({ title: "Projects", body: `${next.error}. Every space is in Other until it is fixed.`, level: "error" });
    this.config = next;
    cx.notify();
  }

  save() {
    if (checking()) return;
    try {
      localStorage.setItem("projects.panel", this.shown ?? "");
      localStorage.setItem("projects.last", JSON.stringify(this.last));
      localStorage.setItem("projects.history", JSON.stringify(this.history));
      localStorage.setItem("projects.folded", JSON.stringify([...this.folded]));
      localStorage.setItem("projects.seen", JSON.stringify([...this.seen]));
      localStorage.setItem("projects.seenDone", JSON.stringify([...this.seenDone]));
    } catch {}
  }

  // ---- where things are ----

  // Every space with its first pane's live folder and its project.
  places() {
    const sp = spaces();
    const ps = panes();
    const spaceOfTab = new Map();
    for (const s of sp) for (const tab of s.tabs ?? []) spaceOfTab.set(tab.id, s.id);
    const first = new Map();
    for (const p of ps) {
      const id = spaceOfTab.get(p.tab);
      if (id && p.cwd && !first.has(id)) first.set(id, p.cwd);
    }
    const list = sp.map((s) => ({ s, id: s.id, machine: s.machine ?? LOCAL, folder: first.get(s.id) ?? s.folder }));
    const moved = shared(MOVED_KEY) ?? {};
    const placed = placeSpaces(this.config, list, moved);
    return { list: list.map((x) => ({ ...x, ...placed.get(x.id) })), spaceOfTab, ps };
  }

  // Full model: spaces per project, sessions per space, helpers, hidden, orphans, waiting.
  model() {
    const { list: places, ps } = this.places();
    const byId = new Map(places.map((x) => [x.id, x]));
    const agentList = agents();
    const all = terminals().filter((k) => k.state === "live");
    const byAddress = new Map(all.map((k) => [k.address, k]));
    const listed = new Map(agentList.map((a) => [a.address, a]));
    const cwdByPane = new Map(ps.map((p) => [p.pane, p.cwd]));
    const kids = new Map();
    for (const k of all) {
      if (!k.parent) continue;
      if (!kids.has(k.parent)) kids.set(k.parent, []);
      kids.get(k.parent).push(k);
    }
    for (const ks of kids.values()) ks.sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0));
    const statusOf = (k) => listed.get(k.address)?.status ?? statusOfTerminal(k);
    const locate = (address, cwd) => classify(this.config, machineOf(address), cwd);
    const tree = (parent, lead = [], seen = new Set()) => (kids.get(parent) ?? []).flatMap((k, i, ks) => {
      if (seen.has(k.address)) return [];
      seen.add(k.address);
      const last = i === ks.length - 1;
      return [{ k, status: statusOf(k), lines: [...lead, last ? "└" : "├"], where: locate(k.address, cwdOf(k)) }, ...tree(k.address, [...lead, last ? "" : "│"], seen)];
    });
    const projects = new Map(panelNames(this.config).filter((n) => n !== ALL).map((name) => [name, {
      name, colour: this.config.groups.find((g) => g.name === name)?.colour ?? null,
      spaces: [], hidden: [], orphans: [], mirrors: [], waiting: [], done: [],
    }]));
    const project = (name) => projects.get(name) ?? projects.get(OTHER);
    const spaceRows = new Map();
    for (const x of places) {
      const row = { ...x, roots: [], mirrors: [] };
      spaceRows.set(x.id, row);
      project(x.project).spaces.push(row);
    }
    const helped = new Set();
    for (const a of agentList) {
      const parent = byAddress.get(a.address)?.parent;
      if (parent && byAddress.has(parent)) continue;
      const helpers = tree(a.address);
      helpers.forEach((h) => helped.add(h.k.address));
      const cwd = cwdByPane.get(a.pane) ?? cwdOf(byAddress.get(a.address));
      const row = spaceRows.get(a.space);
      const where = locate(a.address, cwd);
      const root = { a, helpers, machine: machineOf(a.address), where, state: top([a.status, ...helpers.map((h) => h.status)]) };
      if (row) row.roots.push(root);
      else project(where.project).hidden.push({ k: byAddress.get(a.address) ?? { address: a.address, program: a.program }, helpers, status: a.status, machine: machineOf(a.address), where });
    }
    const hidden = all.filter((k) => !k.parent && !listed.has(k.address) && !k.labels?.["herdr.space"] && k.program?.agent);
    for (const k of hidden) {
      const helpers = tree(k.address);
      helpers.forEach((h) => helped.add(h.k.address));
      const where = locate(k.address, cwdOf(k));
      project(where.project).hidden.push({ k, helpers, status: statusOf(k), machine: machineOf(k.address), where });
    }
    for (const k of all) {
      if (!k.parent || byAddress.has(k.parent) || listed.has(k.address) || helped.has(k.address)) continue;
      const where = locate(k.address, cwdOf(k));
      project(where.project).orphans.push({ k, status: statusOf(k), lines: [], where });
    }
    // Mirrors: a helper working in another repo or project shows, faint, where it works.
    for (const row of spaceRows.values()) for (const r of row.roots) for (const h of r.helpers) {
      const w = h.where;
      if (!w || (w.project === row.project && (w.repo === row.repo || w.wide))) continue;
      if (w.project === OTHER && row.project === OTHER) continue;
      const target = [...spaceRows.values()].find((s) => s.project === w.project && s.repo === w.repo && s.machine === machineOf(h.k.address))
        ?? [...spaceRows.values()].find((s) => s.project === w.project && s.repo === w.repo);
      const mirror = { h, starter: this.name(r.a), root: r };
      if (target && target !== row) target.mirrors.push(mirror);
      else if (!target && w.project !== row.project) project(w.project).mirrors.push(mirror);
    }
    // Order inside a project: Whole project spaces first, then Herdr's order.
    // Order: by name, always (order.js), so a renamed space or a retitled agent moves to its place.
    const bySpace = compareSpaces(LOCAL);
    for (const p of projects.values()) {
      p.spaces.sort((x, y) => bySpace({ wide: x.wide, name: x.s.name, machine: x.machine, index: x.s.index }, { wide: y.wide, name: y.s.name, machine: y.machine, index: y.s.index }));
      for (const row of p.spaces) row.roots.sort((x, y) => compareAgents({ name: this.name(x.a), address: x.a.address }, { name: this.name(y.a), address: y.a.address }));
    }
    // Waiting: who needs you (agents and helpers). Done: agents that finished (not looked at yet, or
    // looked at and given no new work) and helpers that are done (read and close).
    const now = Date.now();
    for (const p of projects.values()) {
      const add = (k, status, space, isPane, kind, list = p.waiting) => list.push({ address: k.address, name: k.name || k.template || clean(k.title) || k.address, status, space, machine: machineOf(k.address), pane: isPane, kind, since: k.status_ms ?? now });
      for (const s of p.spaces) for (const r of s.roots) {
        const item = (status, kind) => ({ address: r.a.address, name: this.name(r.a), status, space: s.s.name, machine: r.machine, pane: true, kind, since: r.a.since ?? now });
        if (r.a.status === "blocked") p.waiting.push(item("blocked", "needs you"));
        else if (r.a.status === "done") p.done.push(item("done", "finished"));
        else if (r.a.status === "idle" && this.seenDone.has(r.a.address)) p.done.push(item("done", "seen, no new work yet"));
        for (const h of r.helpers) {
          const isPane = Boolean(h.k.labels?.["herdr.space"]);
          if (h.status === "blocked") add(h.k, "blocked", s.s.name, isPane, "needs you");
          else if (h.status === "done") add(h.k, "done", s.s.name, isPane, "read and close", p.done);
        }
      }
      p.done.sort((x, y) => y.since - x.since);
      for (const h of p.hidden) if (h.status === "blocked") add(h.k, "blocked", "hidden", false, "needs you");
      for (const o of p.orphans) if (o.status === "blocked") add(o.k, "blocked", "starter gone", false, "needs you");
      p.waiting.sort((x, y) => (x.status === "blocked" ? 0 : 1) - (y.status === "blocked" ? 0 : 1) || x.since - y.since);
      p.needs = p.waiting.filter((w) => w.status === "blocked").length;
      const states = [...p.spaces.flatMap((s) => s.roots.map((r) => r.state)), ...p.hidden.map((h) => h.status), ...p.orphans.map((o) => o.status)];
      p.working = states.includes("working");
      p.agents = p.spaces.reduce((n, s) => n + s.roots.length, 0);
    }
    return { projects, spaceRows, agentList };
  }

  // The panels the rail shows: All, the configured projects, Other.
  panels() { return panelNames(this.config); }

  shownPanel() {
    const names = this.panels();
    return names.includes(this.shown) ? this.shown : names[1] ?? OTHER;
  }

  // Agents of a panel in its order: the numbered ones (sessions with a pane), then their helpers with a pane.
  order(m, name) {
    const ps = name === ALL ? [...m.projects.values()] : [m.projects.get(name)].filter(Boolean);
    const roots = ps.flatMap((p) => p.spaces.flatMap((s) => s.roots));
    const withHelpers = roots.flatMap((r) => [r.a.address, ...r.helpers.filter((h) => h.k.labels?.["herdr.space"]).map((h) => h.k.address)]);
    return { roots, all: withHelpers };
  }

  // ---- acting ----

  switchPanel(name, m = this.model()) {
    if (!this.panels().includes(name)) return;
    // The project in front before the switch: its splits are put away (the desk, below).
    const from = this.projectOf(focused()?.space);
    this.shown = name;
    if (name !== ALL) {
      const rows = m.projects.get(name)?.spaces ?? [];
      // The pane last in front in that project, if it is still there; else its last space.
      const back = this.newestOf(name);
      const target = (back && rows.find((s) => s.id === back.space)) ?? rows.find((s) => s.id === this.last[name]) ?? rows[0];
      if (back && target?.id === back.space) {
        if (!target.s.active) run("space.select", { id: back.space });
        if (back.tab) run("tab.select", { id: back.tab });
        run("pane.focus", { pane: back.pane });
      } else if (target && !target.s.active) run("space.select", { id: target.id });
      if (from && from !== name) this.deskJob = { from, to: name, focus: { space: target?.id ?? null, pane: back && target?.id === back.space ? back.pane : null } };
    }
    this.syncEmpty();
    this.save();
  }

  // A project with no spaces shows its empty state in place of the panes (empty.js): the stack
  // "main-stack" shows "empty-project" instead of "main", and shared("projects.empty") tells the
  // tab bar to drop the tabs underneath. Anything else shows "main". Only acts on a difference.
  syncEmpty() {
    if (this.menu || this.role) return;
    const node = (function find(n) { if (n?.id === STACK) return n; for (const c of n?.children ?? []) { const x = find(c); if (x) return x; } return null; })(layout());
    const shown = this.shownPanel();
    const empty = node && shown !== ALL && !this.places().list.some((x) => x.project === shown) ? shown : null;
    if (node) {
      const want = empty ? EMPTY : MAIN;
      if ((node.active ?? MAIN) !== want) run("layout.select", { stack: STACK, child: want });
    }
    const g = this.config.groups.find((x) => x.name === empty);
    const flag = empty ? { project: empty, colour: g?.colour ?? null } : null;
    const now = shared(EMPTY_KEY) ?? null;
    if (JSON.stringify(flag) !== JSON.stringify(now)) {
      if (empty && !now) this.emptyPane = focused()?.pane ?? null;
      setShared(EMPTY_KEY, flag);
    }
  }

  command(raw) {
    const c = raw.replace(/^projects\./, "");
    const m = this.model();
    const names = this.panels();
    const shown = this.shownPanel();
    let n;
    if (c === "edit") {
      this.editProject(shown);
    } else if ((n = c.match(/^panel[:_-]?(\d)$/))) {
      const i = Number(n[1]);
      if (i < names.length) this.switchPanel(names[i], m);
    } else if (c === "panel_next" || c === "panel_prev" || c === "panel.next" || c === "panel.prev") {
      const ring = names.filter((x) => x !== ALL);
      const at = Math.max(0, ring.indexOf(shown));
      this.switchPanel(ring[(at + (/next/.test(c) ? 1 : ring.length - 1)) % ring.length], m);
    } else if ((n = c.match(/^agent[:_-]?(\d)$/))) {
      const r = this.order(m, shown).roots[Number(n[1]) - 1];
      if (r) run("agent.focus", { terminal: r.a.address });
    } else if ((n = c.match(/^space[:_-]?(\d)$/))) {
      const rows = shown === ALL ? [...m.projects.values()].flatMap((p) => p.spaces) : m.projects.get(shown)?.spaces ?? [];
      const s = rows[Number(n[1]) - 1];
      if (s) run("space.select", { id: s.id });
    } else if (c === "next" || c === "prev") {
      const list = this.order(m, shown).all;
      if (!list.length) return;
      const f = focused();
      const at = list.indexOf(f?.agent ?? f?.terminal);
      const to = list[at < 0 ? 0 : (at + (c === "next" ? 1 : list.length - 1)) % list.length];
      run("agent.focus", { terminal: to });
    } else if (c === "waiting") {
      const w = [...m.projects.values()].flatMap((p) => p.waiting).filter((x) => x.status === "blocked").sort((a, b) => a.since - b.since)[0];
      if (w) this.go(w);
    }
  }

  go(w) {
    run(w.pane ? "agent.focus" : "terminal.peek", { terminal: w.address });
  }

  // ---- the desk: each project's helper splits (desk.js) ----

  projectOf(space) {
    if (!space) return null;
    return this.places().list.find((x) => x.id === space)?.project ?? null;
  }

  deskContext() {
    const { list, spaceOfTab, ps } = this.places();
    return { panes: ps, terminals: terminals(), spaceOfTab, projectOfSpace: new Map(list.map((x) => [x.id, x.project])) };
  }

  runDesk(cx) {
    if (!this.deskJob || this.deskBusy) return;
    const job = this.deskJob;
    this.deskJob = null;
    this.deskBusy = true;
    cx.spawn(async (cx) => {
      try { await this.deskSwap(job, cx); } catch {}
      // The focus the swap ended on is where the person is: no project change for follow().
      this.prevSpace = focused()?.space ?? this.prevSpace;
      if (this.prevSpace && this.projectOf(this.prevSpace) === job.to) this.last[job.to] = this.prevSpace;
      this.deskBusy = false;
      this.save();
      cx.notify();
    });
  }

  // Leave `from`: park its helper splits and remember them. Enter `to`: open its remembered splits
  // beside their starters (one at a time: a split goes right of the focused pane, which must be
  // the starter's), drop what is gone, then give the focus back to job.focus.
  async deskSwap(job, cx) {
    const waitFor = async (ok, ms = 2000) => { for (let i = 0; i < ms / 100 && !ok(); i++) await cx.sleep(100); return ok(); };
    let desk = shared(DESK_KEY) ?? {};
    const away = splitsOf(job.from, this.deskContext());
    desk = withRecord(desk, job.from, away);
    for (const it of away) run("terminal.park", { terminal: it.terminal });
    const again = restorable(desk[job.to], this.deskContext());
    desk = withRecord(desk, job.to, []);
    setShared(DESK_KEY, desk);
    if (away.length) await waitFor(() => away.every((it) => !panes().some((p) => p.terminal === it.terminal)), 1500);
    for (const it of again) {
      if (it.space) run("space.select", { id: it.space });
      run("tab.select", { id: it.tab });
      run("pane.focus", { pane: it.starterPane });
      if (!(await waitFor(() => focused()?.pane === it.starterPane))) continue;
      run("terminal.keep", { terminal: it.terminal, place: "right" });
      await waitFor(() => panes().some((p) => p.terminal === it.terminal), 1500);
    }
    if (!again.length) return;
    const { pane, space } = job.focus ?? {};
    if (pane && panes().some((p) => p.pane === pane)) run("pane.focus", { pane });
    else if (space) run("space.select", { id: space });
    await waitFor(() => (pane ? focused()?.pane === pane : !space || focused()?.space === space), 1500);
  }

  // ---- focus history (history.js): closing something goes back within the project shown ----

  focusContext() {
    const { list, spaceOfTab, ps } = this.places();
    const paneSpace = new Map(ps.filter((p) => spaceOfTab.has(p.tab)).map((p) => [p.pane, { space: spaceOfTab.get(p.tab), tab: p.tab }]));
    return { paneSpace, projectOfSpace: new Map(list.map((x) => [x.id, x.project])) };
  }

  newestOf(project) {
    const { paneSpace, projectOfSpace } = this.focusContext();
    return newest(this.history, project, paneSpace, projectOfSpace);
  }

  // Go back after a close: select the space and tab first (run() does not wait), then the pane.
  recover(d, project) {
    this.recovering = { project, until: Date.now() + 1500 };
    this.prevFocus = null;
    run("space.select", { id: d.space });
    if (d.action === "refocus") {
      if (d.tab) run("tab.select", { id: d.tab });
      run("pane.focus", { pane: d.pane });
    }
  }

  // The panel follows the focus: a space in another project brings that project's panel (not All).
  // Remembers the last space per project and tells the tab bar where the focus is (shared crumb).
  follow() {
    const go = shared(GOTO_KEY);
    if (go && this.config.groups.some((g) => g.name === go)) {
      setShared(GOTO_KEY, null);
      this.switchPanel(go);
    }
    // While the desk moves splits around, the focus jumps: that is not the person moving.
    if (this.deskBusy || this.deskJob) return;
    const f = focused();
    const space = f?.space ?? null;
    if (!space) return;
    const { list } = this.places();
    const here = list.find((x) => x.id === space);
    if (!here) return;
    // Going back after a close: the focus is still where Herdr put it for a moment.
    if (this.recovering) {
      if (Date.now() < this.recovering.until && here.project !== this.recovering.project) return;
      this.recovering = null;
    }
    const shownNow = this.shownPanel();
    // An empty project is shown: the panes underneath belong to another project. The focus moving to
    // another pane there (a notification, cmd-alt-j, a row in All) shows that pane's project; anything
    // else (the hidden pane closing, the person typing) keeps the empty state.
    const emptyNow = shared(EMPTY_KEY)?.project ?? null;
    if (emptyNow && emptyNow === shownNow && here.project !== shownNow) {
      if (f.pane && this.emptyPane && f.pane !== this.emptyPane) {
        this.shown = here.project;
        this.prevSpace = space;
        this.last[here.project] = space;
        this.prevFocus = { pane: f.pane, space, tab: f.tab ?? null, project: here.project };
        this.deskJob = { from: emptyNow, to: here.project, focus: { space, pane: f.pane } };
        this.save();
      } else if (f.pane) this.emptyPane = f.pane;
      this.syncEmpty();
      return;
    }
    // A close moved the focus to another project: go back to the shown one's newest pane instead.
    if (shownNow !== ALL && here.project !== shownNow && this.prevFocus) {
      const { paneSpace, projectOfSpace } = this.focusContext();
      const d = afterMove({ prev: this.prevFocus, now: { project: here.project }, shown: shownNow, paneSpace, projectOfSpace, history: this.history, last: this.last[shownNow] });
      if (d.action !== "follow") { this.recover(d, shownNow); return; }
    }
    if (f.pane && f.pane !== this.prevFocus?.pane) {
      this.history = record(this.history, here.project, { pane: f.pane, space, tab: f.tab ?? null });
      this.save();
    }
    this.prevFocus = { pane: f.pane ?? null, space, tab: f.tab ?? null, project: here.project };
    if (space !== this.prevSpace) {
      const before = list.find((x) => x.id === this.prevSpace)?.project ?? null;
      this.prevSpace = space;
      this.last[here.project] = space;
      const shown = this.shownPanel();
      if (shown !== ALL && shown !== here.project) {
        this.shown = here.project;
        if (before && before !== here.project) this.deskJob = { from: before, to: here.project, focus: { space, pane: f.pane ?? null } };
      }
      this.save();
    }
    const g = this.config.groups.find((x) => x.name === here.project);
    // places: where the project's spaces are (machine, folder), for the status mod's CI tab.
    const places = [...new Map(list.filter((x) => x.project === here.project).map((x) => [`${x.machine}:${x.folder}`, { machine: x.machine, folder: x.folder, space: x.id }])).values()];
    const crumb = { project: here.project === OTHER ? null : here.project, colour: g?.colour ?? null, space: here.wide ? "Whole project" : here.s.name, machine: here.machine, machineColour: this.mcol(here.machine), places };
    if (JSON.stringify(crumb) !== JSON.stringify(shared(CRUMB_KEY))) setShared(CRUMB_KEY, crumb);
    this.syncEmpty();
  }

  toggle(key, cx) {
    this.folded.has(key) ? this.folded.delete(key) : this.folded.add(key);
    this.save();
    cx.notify();
  }

  // The project and repo of a terminal by its folder (a hidden session has no space).
  whereIs(address) {
    const k = terminals().find((x) => x.address === address);
    return k ? classify(this.config, machineOf(address), cwdOf(k)) : null;
  }

  spaceMenu(id) {
    openOverlay({ mod: "projects", kind: "popup", width: 230, height: 70 + 30 * (this.config.groups.length + 3), props: { menu: "space", space: id } });
  }

  // The folders in a machine's projects folder, to open one as a space (long press on a machine's +).
  folders(machine) {
    openOverlay({ mod: "projects", kind: "popup", width: 420, height: 480, props: { menu: "folders", machine } });
  }

  mcol(machine) { return machineColour(this.config, machine); }

  // A click runs onShort; holding the button 450 ms runs onLong instead (and the release is not a click).
  pressable(el, key, onShort, onLong) {
    return el
      .on_mouse_down("left", (_e, cx) => {
        const press = { key, long: false, up: false };
        this.press = press;
        cx.spawn(async (cx) => {
          await cx.sleep(450);
          if (this.press === press && !press.up) { press.long = true; onLong(); }
        });
      })
      .on_mouse_up("left", () => { if (this.press?.key === key) this.press.up = true; })
      .on_click((_e, cx) => {
        cx.stop_propagation();
        const long = this.press?.key === key && this.press.long;
        this.press = null;
        if (!long) onShort();
      });
  }

  newMenu(project, machine = null) {
    if (project === OTHER || project === ALL) { run("space.new", machine ? { machine: machine === LOCAL ? "" : machine } : {}); return; }
    openOverlay({ mod: "projects", kind: "dialog", width: 500, height: 600, props: { menu: "task", project, ...(machine ? { machine } : {}) } });
  }

  // ---- needs-you watch (Dock badge, macOS notifications) ----

  waitingNow() {
    const now = new Map();
    const { list, ps } = this.places();
    const where = new Map(list.map((x) => [x.id, x]));
    const cwdByPane = new Map(ps.map((p) => [p.pane, p.cwd]));
    const subtitle = (project, space, machine) => [project && project !== OTHER ? `${project} › ${space}` : space, machine].filter(Boolean).join(" · ");
    for (const a of agents()) if (a.status === "blocked") {
      const x = where.get(a.space);
      now.set(a.address, { name: this.name(a), subtitle: subtitle(x?.project, x?.wide ? "Whole project" : a.space_name || repoOf(cwdByPane.get(a.pane)), machineOf(a.address)), pane: true });
    }
    for (const k of terminals()) {
      if (k.state !== "live" || statusOfTerminal(k) !== "blocked" || now.has(k.address)) continue;
      const c = classify(this.config, machineOf(k.address), cwdOf(k));
      now.set(k.address, { name: k.name || k.template || k.address, subtitle: subtitle(c.project, c.wide ? "Whole project" : c.repo, machineOf(k.address)), pane: false });
    }
    return now;
  }

  watchWaiting() {
    const now = this.waitingNow();
    const count = now.size ? String(now.size) : null;
    if (count !== this.badge) { setBadge(count); this.badge = count; }
    // The first look only learns who already waits: no burst of notifications on start.
    if (this.waiting && !window()?.active) {
      for (const [address, w] of now) if (!this.waiting.has(address)) this.post(address, w);
    }
    if (this.waiting) for (const address of this.waiting.keys()) if (!now.has(address)) this.withdraw(address);
    this.waiting = now;
  }

  async post(address, w) {
    const group = `herdr-${address.replace(/[^A-Za-z0-9_-]/g, "-")}`;
    const title = "Needs you";
    const message = `${w.name} is waiting for you (a permission or a question).`;
    const args = ["-title", title, "-subtitle", w.subtitle, "-message", message, "-group", group, "-activate", "dev.herdr.app"];
    if (this.app && /^[A-Za-z0-9/_.-]+$/.test(address)) {
      const sq = (x) => `'${String(x).replace(/'/g, "'\\''")}'`;
      args.push("-execute", `${sq(this.app)} do ${w.pane ? "agent.focus" : "terminal.peek"} --terminal ${sq(address)}`);
    }
    try {
      const r = await exec("terminal-notifier", args);
      if (r.code === 0) return;
    } catch {}
    const q = (x) => JSON.stringify(String(x));
    try { await exec("osascript", ["-e", `display notification ${q(message)} with title ${q(title)} subtitle ${q(w.subtitle)}`]); } catch {}
  }

  async withdraw(address) {
    try { await exec("terminal-notifier", ["-remove", `herdr-${address.replace(/[^A-Za-z0-9_-]/g, "-")}`]); } catch {}
  }

  // ---- rows ----

  name(a) {
    const t = clean(a.title);
    if (a.pane_name) return a.pane_name;
    if (a.tab_name && !/^\d+$/.test(a.tab_name) && a.tab_name !== a.program?.name) return a.tab_name;
    if (t && t !== a.address && t !== a.program?.name && !/^[~/]/.test(t)) return t;
    return `${a.space_name || a.program?.name || a.address}`;
  }

  where(t, row, w) {
    if (!w) return null;
    if (w.project !== row.project && w.project !== OTHER) return tag(t, w.wide ? w.project : `${w.project}/${w.repo}`);
    if (!w.wide && w.repo && w.repo !== row.repo && !row.wide && w.repo !== "other") return tag(t, w.repo);
    if (row.wide && !w.wide && w.repo && w.repo !== "other") return tag(t, w.repo);
    return null;
  }

  // The agents in front: focused, or shown in a peek.
  inFront() {
    const f = focused();
    return new Set([f?.agent, f?.shown, f?.terminal].filter(Boolean));
  }

  watchSeen(cx) {
    const status = new Map(agents().map((a) => [a.address, a.status]));
    for (const k of terminals()) if (k.state === "live" && !status.has(k.address)) status.set(k.address, statusOfTerminal(k));
    const front = this.inFront();
    let changed = false;
    for (const address of front) {
      const now = status.get(address), before = this.prevStatus.get(address);
      if (now === "blocked" && !this.seen.has(address)) { this.seen.add(address); changed = true; }
      // Finished and looked at: "done" in front, or turned idle while in front after done or working.
      if ((now === "done" || (now === "idle" && (before === "done" || before === "working"))) && !this.seenDone.has(address)) { this.seenDone.add(address); changed = true; }
    }
    for (const address of [...this.seen]) if (status.get(address) !== "blocked") { this.seen.delete(address); changed = true; }
    for (const address of [...this.seenDone]) {
      const now = status.get(address);
      if (!now || now === "working" || now === "blocked") { this.seenDone.delete(address); changed = true; }
    }
    this.prevStatus = status;
    if (changed) { this.save(); cx.notify(); }
  }

  // Finished, looked at, no new work yet, and not in front now.
  laterDone(address, front) { return this.seenDone.has(address) && !front.has(address); }

  // Looked at, still waiting, and not in front now.
  later(address, front) { return this.seen.has(address) && !front.has(address); }

  rootRow(t, row, r, n, now, shownAgent) {
    const { a, helpers } = r;
    const key = `agent:${a.address}`;
    const folded = this.folded.has(key) && !helpers.some((h) => h.status === "blocked");
    const right = moveMark(t, a.address) ?? (a.status === "blocked" ? div().flex_none().text_size(11).font_semibold().text_color(t.blocked).child("needs you")
      : a.status === "done" ? div().flex_none().text_size(11).text_color(t.done).child("done")
      : div().flex_none().text_size(11).text_color(t.dim).child(age(now - (a.since ?? now))));
    const done = helpers.filter((h) => h.status === "done").length;
    const later = this.later(a.address, this.inFront());
    return h_flex().id(`p-agent-${a.address}`).h(26).px(6).gap(7).rounded(6).flex_none().items_center()
      .when(a.focused || shownAgent === a.address, (el) => el.bg(t.selected))
      .when(later, (el) => el.bg(`${t.blocked}29`))
      .when(!later && a.status !== "blocked" && this.laterDone(a.address, this.inFront()), (el) => el.bg(`${t.done}29`))
      .hover((s) => s.bg(t.hover)).cursor_pointer()
      .tooltip([this.name(a), later && "seen, still waiting for your answer", this.laterDone(a.address, this.inFront()) && "finished, seen, no new work yet", a.tab_name && `tab ${a.tab_name}`, a.address, n <= 9 && `⌘${n}`, "right-click: move to machine"].filter(Boolean).join(" · "))
      .on_click((e, cx) => { cx.stop_propagation(); if (e.click_count === 2) this.startRename("agent", a.pane, a.pane_name ?? this.name(a), cx); else run("agent.focus", { terminal: a.address }); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); agentMenu(a.address); })
      .child(mark(t, a.status))
      .child(this.renaming?.kind === "agent" && this.renaming.id === a.pane ? this.renameField(t, 12.5)
        : div().flex_1().min_w(0).truncate().text_size(12.5).text_color(a.status === "idle" && !a.focused ? t.muted : t.foreground).child(this.name(a)))
      .when(Boolean(this.where(t, row, r.where)), (el) => el.child(this.where(t, row, r.where)))
      .when(r.machine !== row.machine, (el) => el.child(badge(t, r.machine, this.mcol(r.machine))))
      .when(helpers.length > 0, (el) => el.child(h_flex().id(`p-fold-${a.address}`).h(16).px(3).gap(2).rounded(4).flex_none().items_center()
        .text_size(11).text_color(folded ? t[top(helpers.map((h) => h.status))] ?? t.dim : done ? t.done : t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(`${plural(helpers.length, "helper")}${done ? `, ${done} done: read and close` : ""}`)
        .on_click((_e, cx) => { cx.stop_propagation(); this.toggle(key, cx); })
        .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(10))
        .child(String(helpers.length))))
      .child(right)
      .when(n <= 9, (el) => el.child(keyHint(t, `⌘${n}`)));
  }

  // Click an agent helper: open it in a split right of its starter; click again (while it is the
  // focused one) to take the split away. It keeps running either way. A helper on another machine
  // than its starter's tab, or one whose starter is gone, opens as a peek. A shell helper (a gate,
  // a test run) opens as a peek, or its pane if it has one.
  openHelper(k, root, hasPane, cx) {
    const f = focused();
    if (isShell(k)) { run(hasPane ? "pane.focus" : "terminal.peek", { terminal: k.address }); return; }
    if (hasPane) {
      if (f?.terminal === k.address || f?.agent === k.address) run("terminal.park", { terminal: k.address });
      else run("pane.focus", { terminal: k.address });
      return;
    }
    if (!root?.a || machineOf(k.address) !== root.machine) { run("terminal.peek", { terminal: k.address }); return; }
    run("space.select", { id: root.a.space });
    run("tab.select", { id: root.a.tab });
    run("pane.focus", { pane: root.a.pane });
    // run() does not wait: "right" splits the focused pane, and a pane of another machine is
    // refused. Wait until the starter's pane has the focus (up to 2 s), then split.
    cx.spawn(async (cx) => {
      for (let i = 0; i < 20 && focused()?.pane !== root.a.pane; i++) await cx.sleep(100);
      run("terminal.keep", { terminal: k.address, place: "right" });
    });
  }

  helperRow(t, row, root, { k, status, lines, where }, now, shownAgent, opts = {}) {
    const pic = appIcon(k.program, 13, t);
    const machine = machineOf(k.address);
    const label = opts.label ?? (k.name || k.template || k.program?.name || k.address);
    const hasPane = Boolean(k.labels?.["herdr.space"]);
    const w = row ? this.where(t, row, where) : null;
    return h_flex().id(`p-${opts.mirror ? "mirror" : "helper"}-${k.address}`).h(24).pl(opts.flat ? 6 : 14).pr(6).gap(0).rounded(6).flex_none().items_center()
      .when(Boolean(opts.mirror), (el) => el.opacity(0.55).italic())
      .when(k.address === shownAgent, (el) => el.bg(t.selected))
      .when(!opts.mirror && status === "blocked" && this.later(k.address, this.inFront()), (el) => el.bg(`${t.blocked}29`))
      .when(!opts.mirror && status !== "blocked" && this.laterDone(k.address, this.inFront()), (el) => el.bg(`${t.done}29`))
      .hover((s) => s.bg(t.hover)).cursor_pointer()
      .tooltip([k.address, k.template && `template ${k.template}`, cwdOf(k), opts.orphan ? "starter gone: close it if it is not needed"
        : isShell(k) ? "click: show it" : hasPane ? "click again to hide the split (keeps running)" : "click: open in a split on the right"].filter(Boolean).join(" · "))
      .on_click((_e, cx) => { cx.stop_propagation(); this.openHelper(k, opts.orphan ? null : root, hasPane, cx); })
      .children((opts.flat ? [] : lines).map((line) => div().self_start().mt(-4).w(9).h(16).mr(4).flex_none()
        .when(Boolean(line), (el) => el.border_l(1.5).border_color(t.input))
        .when(line === "└" || line === "├", (el) => el.border_b(1.5).rounded_bl(6))))
      .child(div().mr(6).child(mark(t, status)))
      .when(Boolean(pic) && !opts.mirror, (el) => el.child(div().mr(6).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_size(12)
        .text_color(status === "done" ? t.done : status === "blocked" ? t.blocked : k.address === shownAgent ? t.foreground : t.muted)
        .child(label))
      .when(Boolean(w) && !opts.mirror, (el) => el.child(div().ml(6).child(w)))
      .when(opts.orphan || machine !== (root?.machine ?? row?.machine), (el) => el.child(div().ml(6).child(badge(t, machine, this.mcol(machine)))))
      .when(status === "done", (el) => el.child(div().ml(6).flex_none().text_size(11).text_color(t.done).child("done")))
      .when(status !== "done", (el) => el.child(div().ml(6).flex_none().text_size(11).text_color(t.dim).child(age(now - (k.status_ms ?? k.created_ms ?? now)))));
  }

  // Open a hidden session again as a tab: in the space it was hidden from, else a space of its
  // project and repo on its machine, else a new space in its folder.
  reopen(h, cx) {
    const k = h.k;
    const machine = h.machine === LOCAL ? null : h.machine;
    const { list } = this.places();
    const sp = list.filter((x) => (x.s.machine ?? null) === machine);
    const from = k.labels?.["projects.space"];
    const target = sp.find((x) => x.id === from) ?? sp.find((x) => x.project === h.where.project && x.repo === h.where.repo);
    if (target) run("space.select", { id: target.id });
    else run("space.new", { name: h.where.repo && h.where.repo !== "other" ? h.where.repo : undefined, folder: cwdOf(k) ?? undefined, machine: machine ?? "" });
    run("terminal.keep", { terminal: k.address, place: "tab" });
    cx.spawn(async () => { try { await hc(["label", k.address, "projects.space="]); } catch {} });
  }

  hiddenRow(t, h, now) {
    const k = h.k;
    const pic = appIcon(k.program, 14, t);
    const title = clean(k.title);
    const label = k.name || (title && title !== k.address && !/^[~/]/.test(title) ? title : null) || k.program?.name || k.address;
    return h_flex().id(`p-hidden-${k.address}`).h(26).px(8).gap(7).rounded(7).flex_none().items_center().opacity(0.85)
      .hover((s) => s.bg(t.hover)).cursor_pointer()
      .tooltip(`${k.address} · hidden, still running · click to open it again · right-click: move to machine`)
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); agentMenu(k.address); })
      .on_click((_e, cx) => this.reopen(h, cx))
      .child(mark(t, h.status))
      .when(Boolean(pic), (el) => el.child(div().opacity(0.6).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(label))
      .when(Boolean(h.where?.repo) && h.where.repo !== "other", (el) => el.child(tag(t, h.where.repo)))
      .child(badge(t, h.machine, this.mcol(h.machine)))
      .child(moveMark(t, k.address) ?? div().flex_none().text_size(11).text_color(t.dim).child(age(now - (k.status_ms ?? k.created_ms ?? now))));
  }

  spaceBlock(t, p, row, numbers, now, shownAgent, colors) {
    const s = row.s;
    const needs = row.roots.filter((r) => r.a.status === "blocked").length + row.roots.reduce((n, r) => n + r.helpers.filter((h) => h.status === "blocked").length, 0);
    const working = row.roots.filter((r) => r.state === "working").length;
    const doneN = row.roots.filter((r) => r.a.status === "done").length;
    const helpers = row.roots.reduce((n, r) => n + r.helpers.length, 0);
    const tabs = s.tabs?.length ?? 0;
    const parts = row.roots.length
      ? [plural(row.roots.length, "agent"), working && `${working} working`, doneN && `${doneN} done`, helpers && plural(helpers, "helper")]
      : [plural(tabs, "tab"), "no agents"];
    if (s.branch && !DEFAULT_BRANCHES.has(s.branch)) parts.push(`⑂ ${s.branch}`);
    const fill = spaceFill(t, colors[s.id]);
    const mk = row.wide
      ? h_flex().size(22).flex_none().rounded(6).border_1().border_color(p.colour ?? t.accent).items_center().justify_center()
        .text_size(11.5).font_bold().text_color(p.colour ?? t.accent).child(this.markOf(p.name))
      : h_flex().size(22).flex_none().rounded(6).bg(fill).items_center().justify_center().text_size(11.5).font_bold().text_color("#ffffff").child(letter(s.name));
    const name = row.wide ? "Whole project" : s.name;
    const rows = row.roots.flatMap((r) => {
      const n = numbers.get(r.a.address);
      const folded = this.folded.has(`agent:${r.a.address}`) && !r.helpers.some((h) => h.status === "blocked");
      return [this.rootRow(t, row, r, n, now, shownAgent), ...(folded ? [] : r.helpers.map((h) => this.helperRow(t, row, r, h, now, shownAgent)))];
    });
    const mirrors = row.mirrors.map((m) => this.helperRow(t, row, m.root, { ...m.h, lines: [] }, now, shownAgent, { mirror: true, flat: true, label: `${m.h.k.name || m.h.k.template || m.h.k.address} · for ${m.starter}` }));
    return v_flex().id(`p-space-${s.id}`).flex_none().mb(2).px(8).py(6).gap(4).rounded(10)
      .when(s.active, (el) => el.bg(t.selected)).when(!s.active, (el) => el.hover((x) => x.bg(t.hover)))
      .cursor_pointer()
      .tooltip([row.wide ? `${p.name} root` : s.name, tilde(row.folder), row.machine, !row.wide && "double-click: rename", "right-click: project, rename, close"].filter(Boolean).join(" · "))
      .on_click((e, cx) => { if (e.click_count === 2 && !row.wide) this.startRename("space", s.id, s.named ? s.name : "", cx); else run("space.select", { id: s.id }); })
      .on_mouse_down("right", () => this.spaceMenu(s.id))
      .child(h_flex().gap(10).items_start()
        .child(mk)
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(h_flex().gap(6).items_center()
            .child(this.renaming?.kind === "space" && this.renaming.id === s.id ? this.renameField(t, 13)
              : div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).when(s.active, (el) => el.font_semibold()).child(name))
            .child(badge(t, row.machine, this.mcol(row.machine))))
          .child(h_flex().gap(5).text_size(11).text_color(t.dim).min_w(0)
            .when(needs > 0, (el) => el.child(div().flex_none().text_color(t.blocked).font_semibold().child(`${needs} needs you`)).child(div().flex_none().child("·")))
            .child(div().min_w(0).truncate().child(parts.filter(Boolean).join(" · "))))))
      .when(rows.length + mirrors.length > 0, (el) => el.child(v_flex().ml(10).pl(8).border_l(1.5).border_color(t.border).gap(0).children([...rows, ...mirrors])));
  }

  waitingList(t, m, p, now) {
    const items = p ? p.waiting : [...m.projects.values()].flatMap((x) => x.waiting.map((w) => ({ ...w, project: x.name })));
    const needs = items.filter((w) => w.status === "blocked").length;
    const others = p ? [...m.projects.values()].filter((x) => x !== p && x.needs > 0) : [];
    const names = this.panels();
    return v_flex().flex_none().mt(4).pt(4).border_t_1().border_color(t.border).gap(1)
      .child(h_flex().h(24).px(8).items_center().text_size(11.5).font_medium().text_color(t.dim)
        .child(div().flex_1().child("Waiting for you"))
        .child(div().text_color(needs ? t.blocked : t.dim).when(needs > 0, (el) => el.font_semibold()).child(needs ? String(needs) : p ? "0 here" : "0")))
      .children(items.slice(0, 6).map((w, i) => v_flex().id(`p-wait-${w.address}`).px(8).py(3).rounded(7).cursor_pointer()
        .when(w.status === "blocked" && this.later(w.address, this.inFront()), (el) => el.bg(`${t.blocked}29`).tooltip("Seen, still waiting for your answer"))
        .hover((s) => s.bg(t.hover))
        .on_click(() => this.go(w))
        .child(h_flex().gap(8).items_center().text_size(12.5)
          .child(mark(t, w.status))
          .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(w.name))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(w.status === "blocked" ? `#${i + 1}` : age(now - w.since))))
        .child(div().pl(20).truncate().text_size(11).text_color(t.dim)
          .child(`${w.kind} · ${[w.project && w.project !== OTHER ? `${w.project} › ${w.space}` : w.space, w.machine].filter(Boolean).join(" · ")}`))))
      .when(items.length > 6, (el) => el.child(div().px(8).text_size(11).text_color(t.dim).child(`and ${items.length - 6} more`)))
      .when(others.length > 0, (el) => el.child(h_flex().flex_wrap().gap(4).px(8).py(3).text_size(11).text_color(t.dim)
        .child(div().child("Also waiting:"))
        .children(others.map((x) => h_flex().id(`p-also-${x.name}`).gap(3).cursor_pointer().text_color(t.blocked).font_semibold()
          .on_click((_e, cx) => { this.switchPanel(x.name); cx.notify(); })
          .child(`${x.name} ${x.needs}`).child(keyHint(t, `⌃${names.indexOf(x.name)}`))))));
  }

  doneList(t, m, p, now) {
    const items = p ? p.done : [...m.projects.values()].flatMap((x) => x.done.map((w) => ({ ...w, project: x.name }))).sort((x, y) => y.since - x.since);
    if (!items.length) return null;
    const front = this.inFront();
    return v_flex().flex_none().mt(2).pt(4).border_t_1().border_color(t.border).gap(1)
      .child(h_flex().h(24).px(8).items_center().text_size(11.5).font_medium().text_color(t.dim)
        .child(div().flex_1().child("Done"))
        .child(div().text_color(t.done).child(String(items.length))))
      .children(items.slice(0, 5).map((w) => v_flex().id(`p-done-${w.address}`).px(8).py(3).rounded(7).cursor_pointer()
        .when(this.laterDone(w.address, front), (el) => el.bg(`${t.done}29`).tooltip("Finished, seen, no new work yet"))
        .hover((s) => s.bg(t.hover))
        .on_click(() => this.go(w))
        .child(h_flex().gap(8).items_center().text_size(12.5)
          .child(mark(t, "done"))
          .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(w.name))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(age(now - w.since))))
        .child(div().pl(20).truncate().text_size(11).text_color(t.dim)
          .child(`${w.kind} · ${[w.project && w.project !== OTHER ? `${w.project} › ${w.space}` : w.space, w.machine].filter(Boolean).join(" · ")}`))))
      .when(items.length > 5, (el) => el.child(div().px(8).text_size(11).text_color(t.dim).child(`and ${items.length - 5} more`)));
  }

  machineStrip(t) {
    const ms = machines();
    if (!ms.length) return null;
    return h_flex().flex_none().flex_wrap().gap(10).px(8).py(6).mt(4).border_t_1().border_color(t.border).text_size(11.5).text_color(t.dim)
      .children(ms.map((x) => h_flex().id(`p-machine-${x.name ?? "local"}`).gap(5).items_center().cursor_pointer().hover((s) => s.text_color(t.foreground))
        .tooltip(x.layout === "ready" ? `New ${this.shownPanel() === OTHER || this.shownPanel() === ALL ? "space" : "task or space"} on ${x.name ?? "this computer"}. Hold: pick any project folder there` : x.layout === "loading" ? "connecting" : `${x.name} is not reachable (hc machine ls)`)
        .when(x.layout === "ready", (el) => this.pressable(el, `strip-${x.name ?? LOCAL}`, () => this.newMenu(this.shownPanel(), x.name ?? LOCAL), () => this.folders(x.name ?? LOCAL)))
        .child(div().size(6).rounded_full().bg(x.layout === "ready" ? t.ansi2 ?? t.done : x.layout === "loading" ? t.dim : t.blocked))
        .child(div().text_color(this.mcol(x.name ?? LOCAL)).child(x.name ?? "This computer"))));
  }

  // A project's rail mark: its icon from space-groups.json, else its name's first letter.
  markOf(name) {
    return this.config.groups.find((g) => g.name === name)?.icon ?? letter(name);
  }

  editProject(name) {
    if (name === ALL || name === OTHER) return;
    openOverlay({ mod: "projects", kind: "dialog", width: 470, height: 540, props: { menu: "edit", project: name } });
  }

  // Rename a space or an agent in place (double-click its name). Enter saves (space.rename, or
  // pane.rename for an agent), Esc or leaving the field keeps the old name, an empty name gives the
  // space its automatic name again.
  startRename(kind, id, value, cx) {
    this.renaming?.input?.release();
    const input = InputState.new({ value });
    const r = { kind, id, input };
    input.on("submit", (_e, cx) => this.finishRename(r, true, cx));
    input.on("blur", (_e, cx) => this.finishRename(r, false, cx));
    this.renaming = r;
    input.focus();
    cx.notify();
  }

  finishRename(r, save, cx) {
    if (this.renaming !== r) return;
    const name = r.input.value().trim();
    this.renaming = null;
    if (save) {
      if (r.kind === "space") run("space.rename", { id: r.id, name });
      else if (name) run("pane.rename", { pane: r.id, name });
    }
    cx.notify();
  }

  renameField(t, size) {
    return div().id("p-rename").flex_1().min_w(0).h(22).px(6).rounded(5).border_1().border_color(t.accent).bg(t.background)
      .on_click((_e, cx) => cx.stop_propagation())
      .on_key_down((e, cx) => { if (e.key === "escape") { const r = this.renaming; this.renaming = null; r?.input?.blur(); cx.stop_propagation(); cx.notify(); } })
      .child(Input.new(this.renaming.input).h_full().text_size(size).text_color(t.foreground));
  }

  rail(t, m, shown) {
    const names = this.panels();
    const chrome = t.chrome ?? t.surface;
    const item = (name, i) => {
      const p = m.projects.get(name);
      const on = name === shown;
      const n = name === ALL ? 0 : p?.needs ?? 0;
      const colour = name === ALL || name === OTHER ? t.raised : p?.colour ?? t.accent;
      const text = name === ALL ? "All" : name === OTHER ? "…" : this.markOf(name);
      const markEl = h_flex().id(`p-rail-${name}`).relative().size(34).rounded(10).bg(colour).items_center().justify_center()
        .text_size(name === ALL ? 11 : 14).font_bold().text_color(name === ALL || name === OTHER ? t.muted : "#ffffff").cursor_pointer()
        .when(on, (el) => el.border_2().border_color(t.foreground))
        .when(!on && !p?.spaces?.length && name !== ALL, (el) => el.opacity(0.5))
        .tooltip(`${name === OTHER ? "Other (one-repo projects)" : name}${p?.needs ? ` · ${p.needs} need${p.needs === 1 ? "s" : ""} you` : ""} · ⌃${i}${name !== ALL && name !== OTHER ? " · right-click: name, mark, colour" : ""}`)
        // A double-click opens the edit dialog without switching: the single click waits a moment for a second one.
        .on_click((e, cx) => {
          if (e.click_count >= 2) { this.railClick = null; this.editProject(name); return; }
          const click = (this.railClick = {});
          cx.timer.after(260, (cx) => {
            if (this.railClick !== click) return;
            this.railClick = null;
            this.switchPanel(name, this.model());
            cx.notify();
          });
        })
        .on_mouse_down("right", () => this.editProject(name))
        .child(text)
        .when(n > 0, (el) => el.child(h_flex().absolute().right(-6).bottom(-5).min_w(17).h(17).px(4).rounded_full().bg(t.blocked)
          .border_2().border_color(chrome).items_center().justify_center().text_size(10).font_bold().text_color("#ffffff").child(String(n))))
        .when(!n && Boolean(p?.working), (el) => el.child(h_flex().absolute().right(-5).top(-5).size(13).rounded_full().bg(chrome)
          .items_center().justify_center().child(svg(SPINNER).size(9).text_color(t.working).spin(900))));
      return v_flex().flex_none().items_center().gap(2)
        .child(h_flex().relative().w(RAIL).justify_center()
          .when(on, (el) => el.child(div().absolute().left(0).top(7).w(4).h(20).rounded_r(3).bg(t.foreground)))
          .child(markEl))
        .child(div().text_size(9).text_color(t.dim).child(`⌃${i}`));
    };
    return v_flex().id("p-rail").w(RAIL).h_full().flex_none().pt(8).gap(6).items_center().border_r_1().border_color(t.border)
      .children(names.map((name, i) => [item(name, i), ...(i === 0 ? [div().w(22).h(1).bg(t.border).flex_none()] : [])]).flat())
      .child(div().flex_1())
      .child(h_flex().id("p-rail-new").flex_none().mb(10).size(34).rounded(10).items_center().justify_center().cursor_pointer()
        .border_1().border_color(t.border).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("New project").on_click(() => this.newProject())
        .child(svg("mods/workspace-chrome/plus.svg").size(15)));
  }

  panel(t, m, shown, now) {
    const shownAgent = focused()?.shown ?? focused()?.agent ?? null;
    const colors = shared("space.colors") ?? {};
    const names = this.panels();
    if (shown === ALL) {
      const list = [...m.projects.values()];
      return v_flex().flex_1().min_w(0).h_full().px(6).pt(4)
        .child(h_flex().h(32).px(8).items_center().child(div().flex_1().font_semibold().text_size(14).child("All projects")))
        .child(v_flex().id("projects-list").flex_1().min_h(0).overflow_y_scrollbar().gap(2)
          .children(list.map((p) => h_flex().id(`p-over-${p.name}`).flex_none().gap(10).px(8).py(6).rounded(10).items_start().cursor_pointer()
            .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.switchPanel(p.name, m); cx.notify(); })
            .child(h_flex().size(22).flex_none().rounded(6).bg(p.name === OTHER ? t.raised : p.colour ?? t.accent).items_center().justify_center()
              .text_size(11.5).font_bold().text_color(p.name === OTHER ? t.muted : "#ffffff").child(p.name === OTHER ? "…" : this.markOf(p.name)))
            .child(v_flex().flex_1().min_w(0)
              .child(h_flex().gap(6).items_center().child(div().flex_1().truncate().text_size(13).font_semibold().child(p.name)).child(keyHint(t, `⌃${names.indexOf(p.name)}`)))
              .child(h_flex().gap(5).text_size(11).text_color(t.dim)
                .when(p.needs > 0, (el) => el.child(div().text_color(t.blocked).font_semibold().child(`${p.needs} needs you`)).child("·"))
                .child(div().truncate().child([plural(p.spaces.length, "space"), plural(p.agents, "agent"), p.working && "working"].filter(Boolean).join(" · "))))))))
        .child(this.waitingList(t, m, null, now))
        .when(Boolean(this.doneList(t, m, null, now)), (el) => el.child(this.doneList(t, m, null, now)))
        .when(Boolean(this.machineStrip(t)), (el) => el.child(this.machineStrip(t)));
    }
    const p = m.projects.get(shown);
    const numbers = new Map(this.order(m, shown).roots.map((r, i) => [r.a.address, i + 1]));
    const machinesOf = [...new Set(p.spaces.map((s) => s.machine))];
    const rows = p.spaces.map((row) => this.spaceBlock(t, p, row, numbers, now, shownAgent, colors));
    const hidden = p.hidden.length ? [div().flex_none().h(22).px(10).pt(4).text_size(11).text_color(t.dim).child("Hidden"),
      ...p.hidden.flatMap((h) => [this.hiddenRow(t, h, now), ...h.helpers.map((x) => this.helperRow(t, null, { machine: h.machine, a: null }, x, now, shownAgent))])] : [];
    const orphans = p.orphans.length ? [div().flex_none().h(22).px(10).pt(4).text_size(11).text_color(t.blocked).child("Starter gone"),
      ...p.orphans.map((o) => this.helperRow(t, null, null, o, now, shownAgent, { orphan: true, flat: true }))] : [];
    const mirrors = p.mirrors.length ? [div().flex_none().h(22).px(10).pt(4).text_size(11).text_color(t.dim).child("Working here for other projects"),
      ...p.mirrors.map((x) => this.helperRow(t, null, x.root, { ...x.h, lines: [] }, now, shownAgent, { mirror: true, flat: true, label: `${x.h.k.name || x.h.k.address} · for ${x.starter}` }))] : [];
    const empty = !p.spaces.length && !p.hidden.length && !p.orphans.length;
    return v_flex().flex_1().min_w(0).h_full().px(6).pt(4)
      .child(h_flex().h(32).px(8).gap(6).items_center()
        .child(div().flex_1().min_w(0).truncate().font_semibold().text_size(14).child(shown === OTHER ? "Other" : shown))
        .child(h_flex().id("p-new").size(22).rounded(6).items_center().justify_center().cursor_pointer().text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(shown === OTHER ? "New space" : `New space in ${shown}`)
          .on_click(() => this.newMenu(shown)).child(svg("mods/workspace-chrome/plus.svg").size(14))))
      .child(h_flex().flex_none().flex_wrap().gap(5).px(8).pb(4).items_center().text_size(11).text_color(t.dim)
        .children(machines().map((x) => x.name ?? LOCAL).map((x) => {
          const ready = machines().find((y) => (y.name ?? LOCAL) === x)?.layout === "ready";
          const has = machinesOf.includes(x);
          return h_flex().id(`p-on-${x}`).flex_none().h(18).px(5).gap(3).rounded(5).items_center().text_size(10.5)
            .border_1().border_color(`${this.mcol(x)}${has ? "aa" : "55"}`).text_color(this.mcol(x)).when(has, (el) => el.bg(`${this.mcol(x)}1f`))
            .when(!ready, (el) => el.opacity(0.4)).when(ready && !has, (el) => el.opacity(0.75))
            .when(ready, (el) => this.pressable(el.cursor_pointer().hover((s) => s.bg(t.hover)), `on-${x}`,
              () => this.newMenu(shown, x), () => this.folders(x)))
            .tooltip(!ready ? `${x} is not reachable` : `${shown === OTHER ? "New space" : `New task or space in ${shown}`} on ${x === LOCAL ? "this computer" : x}${has || shown === OTHER ? "" : " (no space there yet)"}. Hold: pick any project folder there`)
            .child(svg("mods/workspace-chrome/plus.svg").size(9)).child(x === LOCAL ? "mac" : x);
        }))
        .child(div().child(shown === OTHER ? "one-repo projects and folders in no group" : plural(p.spaces.length, "space"))))
      .when(Boolean(this.config.error), (el) => el.child(div().mx(8).mb(4).text_size(11).text_color(t.blocked).child(this.config.error)))
      .child(v_flex().id("projects-list").flex_1().min_h(0).overflow_y_scrollbar()
        .when(empty, (el) => el.child(div().px(10).py(8).text_size(12).text_color(t.dim)
          .child(shown === OTHER ? "No spaces outside your projects." : "No spaces here yet: + opens one in the project's folder.")))
        .children([...rows, ...hidden, ...orphans, ...mirrors]))
      .child(this.waitingList(t, m, p, now))
      .when(Boolean(this.doneList(t, m, p, now)), (el) => el.child(this.doneList(t, m, p, now)))
      .when(Boolean(this.machineStrip(t)), (el) => el.child(this.machineStrip(t)));
  }

  // ---- menus (this mod opened as a popup) ----

  menuItem(t, id, label, action, opts = {}) {
    return h_flex().id(id).h(28).px(8).gap(8).rounded(6).items_center().cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { action(cx); })
      .child(div().flex_1().min_w(0).truncate().text_color(opts.dim ? t.muted : t.foreground).child(label))
      .when(Boolean(opts.right), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(opts.right)));
  }

  renderSpaceMenu(t) {
    const pr = props() ?? {};
    const close = () => closeOverlay(pr.overlay);
    const moved = { ...(shared(MOVED_KEY) ?? {}) };
    const { list } = this.places();
    const here = list.find((x) => x.id === pr.space);
    const set = (name) => { if (name) moved[pr.space] = name; else delete moved[pr.space]; setShared(MOVED_KEY, moved); close(); };
    const names = this.panels().filter((n) => n !== ALL);
    return v_flex().size_full().p(5).bg(t.popover).text_size(12.8)
      .child(div().px(8).pt(3).pb(4).text_size(11).text_color(t.dim).child("Project"))
      .children(names.map((n) => this.menuItem(t, `pm-${n}`, n, () => set(n), { right: here?.project === n ? (here.moved ? "✓ moved" : "✓") : null })))
      .when(Boolean(here?.moved), (el) => el.child(this.menuItem(t, "pm-rules", "Back to the folder rules", () => set(null), { dim: true })))
      .child(div().mx(7).my(4).h(1).bg(t.border))
      .child(this.menuItem(t, "pm-more", "Rename, colour, close…", () => {
        close();
        openOverlay({ mod: "sheet-side", kind: "popup", width: 216, height: 260, props: { menu: "space", space: pr.space } });
      }));
  }

  // ---- New project (this mod opened as a dialog) ----

  newProject() {
    openOverlay({ mod: "projects", kind: "dialog", width: 440, height: 430, props: { menu: "project" } });
  }

  initNewProject() {
    // Start from the space in front: its folder, its machine, and its repo's name.
    const { list } = this.places();
    const here = list.find((x) => x.id === focused()?.space);
    const folder = here?.project === OTHER && here.folder ? tilde(here.folder) : "";
    this.np = { machine: here && here.machine !== LOCAL ? here.machine : null, colour: null, error: null, saving: false };
    this.nameInput = InputState.new({ value: folder ? folder.split("/").pop() : "", placeholder: "acme" });
    this.folderInput = InputState.new({ value: folder, placeholder: "~/code/acme" });
    for (const input of [this.nameInput, this.folderInput]) {
      input.on("change", (_e, cx) => { this.np.error = null; cx.notify(); });
      input.on("submit", (_e, cx) => this.createProject(cx));
    }
    this.nameInput.focus();
  }

  async close() {
    this.nameInput?.release();
    this.folderInput?.release();
    releaseTask(this);
    releaseFolders(this);
    releaseEdit(this);
    this.renaming?.input?.release();
  }

  draftGroup() {
    const name = this.nameInput.value().trim();
    let folder = this.folderInput.value().trim().replace(/\/\*\*?$/, "").replace(/\/+$/, "");
    if (folder && !folder.startsWith("~") && !folder.startsWith("/")) folder = `~/${folder}`;
    folder = folder.startsWith("/") ? tilde(folder) : folder;
    const pattern = folder ? `${this.np.machine ? `${this.np.machine}:` : ""}${folder}/**` : null;
    return { name, colour: this.np.colour ?? colourFor(name || "?"), folders: pattern ? [pattern] : [] };
  }

  problem(g) {
    if (!g.name) return "Give it a name.";
    if (g.name === ALL || g.name === OTHER) return `"${g.name}" is taken by the rail.`;
    if (this.config.groups.some((x) => x.name === g.name)) return `There is a project "${g.name}" already.`;
    if (!g.folders.length) return "Give the folder its spaces are in.";
    return null;
  }

  async createProject(cx) {
    const g = this.draftGroup();
    const why = this.problem(g);
    if (why || this.np.saving) { this.np.error = why; cx.notify(); return; }
    this.np.saving = true;
    cx.notify();
    const path = `${appHome()}/${CONFIG_FILE}`;
    try {
      const before = await readTextFile(path);
      const text = addGroup(before, g);
      await writeTextFile(path, text, before);
      setShared(GOTO_KEY, g.name);
      closeOverlay(props()?.overlay);
    } catch (e) {
      this.np.error = `Not saved: ${e?.message ?? e}`;
      this.np.saving = false;
      cx.notify();
    }
  }

  renderNewProject(t, cx) {
    const g = this.draftGroup();
    const { list } = this.places();
    const next = { ...this.config, groups: [...this.config.groups, parseConfig(JSON.stringify({ groups: [g] })).groups[0]].filter(Boolean) };
    const placed = g.folders.length ? placeSpaces(next, list, shared(MOVED_KEY) ?? {}) : new Map();
    const moving = list.filter((x) => placed.get(x.id)?.project === g.name);
    const field = (label, input, extra) => v_flex().gap(4)
      .child(div().text_size(11.5).text_color(t.dim).child(label))
      .child(h_flex().gap(6).items_center()
        .child(Input.new(input).flex_1().h(32).px(10).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(13).text_color(t.foreground))
        .when(Boolean(extra), (el) => el.child(extra)));
    const chip = (id, label, on, action) => h_flex().id(id).h(26).px(9).rounded(7).items_center().cursor_pointer().text_size(12)
      .border_1().border_color(on ? t.accent : t.border).text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { action(); cx.notify(); }).child(label);
    const ms = machines().map((m) => m.name ?? LOCAL);
    const choose = h_flex().id("np-pick").h(32).px(10).rounded(8).items_center().cursor_pointer().text_size(12.5).text_color(t.muted)
      .border_1().border_color(t.border).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip("Pick a folder on this computer")
      .on_click((_e, cx) => cx.spawn(async (cx) => {
        const picked = await pickFolder({ prompt: "Use this folder" });
        if (!picked) return;
        this.folderInput.set_value(tilde(picked));
        if (!this.nameInput.value().trim()) this.nameInput.set_value(picked.replace(/\/+$/, "").split("/").pop());
        this.np.machine = null;
        cx.notify();
      }))
      .child("Choose…");
    return v_flex().id("np").size_full().p(18).gap(14).bg(t.popover).text_size(13)
      .child(div().text_size(15).font_semibold().text_color(t.foreground).child("New project"))
      .child(field("Name, on the rail", this.nameInput))
      .child(field("Folder: it and everything under it belong to the project", this.folderInput, choose))
      .child(v_flex().gap(4)
        .child(div().text_size(11.5).text_color(t.dim).child("On"))
        .child(h_flex().flex_wrap().gap(6)
          .child(chip("np-any", "Every machine", !this.np.machine, () => { this.np.machine = null; }))
          .children(ms.map((m) => chip(`np-m-${m}`, m === LOCAL ? "This computer" : m, this.np.machine === m, () => { this.np.machine = m; })))))
      .child(v_flex().gap(4)
        .child(div().text_size(11.5).text_color(t.dim).child("Colour"))
        .child(h_flex().gap(8).children(SWATCHES.map((c) => h_flex().id(`np-c-${c}`).size(24).rounded(6).bg(c).cursor_pointer()
          .items_center().justify_center().text_color("#ffffff").text_size(11).font_bold()
          .when(g.colour === c, (el) => el.border_2().border_color(t.foreground))
          .on_click((_e, cx) => { this.np.colour = c; cx.notify(); })
          .child(g.colour === c ? (g.name ? [...g.name][0].toUpperCase() : "") : "")))))
      .child(div().text_size(12).text_color(t.dim).child(g.folders.length
        ? `${g.folders[0]} · ${moving.length ? `${plural(moving.length, "open space")} move${moving.length === 1 ? "s" : ""} here: ${moving.slice(0, 3).map((x) => x.s.name).join(", ")}${moving.length > 3 ? "…" : ""}` : "no open space matches yet"}`
        : "Saved in space-groups.json, where you can add more folders later."))
      .when(Boolean(this.np.error), (el) => el.child(div().text_size(12).text_color(t.blocked).child(this.np.error)))
      .child(div().flex_1())
      .child(h_flex().gap(8).justify_end()
        .child(h_flex().id("np-cancel").h(32).px(14).rounded(8).items_center().cursor_pointer().text_color(t.muted)
          .hover((s) => s.bg(t.hover)).on_click(() => closeOverlay(props()?.overlay)).child("Cancel"))
        .child(h_flex().id("np-create").h(32).px(14).rounded(8).items_center().cursor_pointer().bg(t.solid ?? t.accent)
          .text_color(t.solid_foreground ?? "#ffffff").font_semibold().opacity(this.np.saving ? 0.6 : 1)
          .on_click((_e, cx) => this.createProject(cx)).child(this.np.saving ? "Saving…" : "Create")));
  }

  render(cx) {
    const t = theme();
    if (this.role === "empty") return renderEmpty(this, t);
    if (this.menu === "space") return this.renderSpaceMenu(t);
    if (this.menu === "agent") return renderAgentMenu(this, t);
    if (this.menu === "move") return renderMove(this, t);
    if (this.menu === "moveinfo") return renderMoveInfo(this, t);
    if (this.menu === "task") return renderTask(this, t, cx);
    if (this.menu === "edit") return renderEdit(this, t, cx, { swatches: SWATCHES, letter });
    if (this.menu === "folders") return this.fp ? renderFolders(this, t, cx) : v_flex().size_full().p(12).bg(t.popover).text_size(12).text_color(t.dim).child("looking…");
    if (this.menu === "project") return this.renderNewProject(t, cx);
    const m = this.model();
    const shown = this.shownPanel();
    const now = Date.now();
    setAgentOrder(this.order(m, shown).all);
    return h_flex().id("projects-root").size_full().min_h(0).text_size(13)
      .on_size_change((size, cx) => { if (Math.abs(size.width - this.width) > 1) { this.width = size.width; cx.notify(); } })
      .child(this.rail(t, m, shown))
      .when(this.width >= 160, (el) => el.child(this.panel(t, m, shown, now)));
  }
}

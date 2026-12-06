// Projects: every agent on every machine, grouped by repository, with the helpers each one
// started (hc run) as a tree under it. A repo's sessions on the Mac, dev-vm and the Pi sit
// together; a machine badge says where each runs. Helpers that are done or failed stand out:
// their starter should read the result and close them. Helpers whose starter is gone are
// listed as orphans. Sessions hidden with the pane's × (Hide, keep running: no pane, no starter)
// are listed under Hidden in their repo; a click opens one again as a tab in the space it
// was hidden from (label projects.space), else in a space of its repo on its machine.
// Finished terminals are not shown.
//
// It also watches for agents that need you (status blocked: a permission or a question),
// helpers included, on every machine: the Dock icon shows how many wait, and while Herdr is not
// the app in front each new one posts a macOS notification (terminal-notifier: a click brings
// Herdr forward and goes to that agent, or peeks at a helper without a pane; osascript if that
// fails, without the click), withdrawn once the agent stops waiting.

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, panes, spaces, focused, run, hc, exec, setBadge, theme, setAgentOrder, window, layout, checking } from "herdr";

const RANK = { blocked: 5, error: 5, done: 4, working: 3, idle: 2 };
const urgency = (s) => RANK[s] ?? 0;
const top = (list) => list.reduce((a, b) => (urgency(b) > urgency(a) ? b : a), null);

// Same title clean-up as the shipped lists: drop a leading status glyph or spinner.
const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

const machineOf = (address) => (address.includes("/") ? address.split("/")[0] : "mac");
const MACHINE_ORDER = { mac: 0, "dev-vm": 1, pi: 2 };
const byMachine = (a, b) => (MACHINE_ORDER[a] ?? 9) - (MACHINE_ORDER[b] ?? 9) || a.localeCompare(b);

// The repository a folder belongs to, by path alone (no git call, so remote folders cost
// nothing): Claude Code and Herdr worktrees fold into their checkout.
export function repoOf(cwd) {
  if (!cwd) return "other";
  let p = cwd.replace(/\/+$/, "");
  const herdr = p.match(/\/\.herdr\/worktrees\/([^/]+)/);
  if (herdr) return herdr[1];
  p = p.replace(/\/\.claude\/worktrees\/.*$/, "").replace(/\/\.worktrees\/.*$/, "");
  const name = p.split("/").pop();
  // A home folder (/Users/x, /home/x, /root) or anything above it is not a repo.
  if (!name || p.split("/").length <= 3) return "other";
  return name;
}

const SHELLS = new Set(["bash", "zsh", "sh", "dash", "fish", "ksh", "tcsh", "csh", "nu", "pwsh", "shell"]);
const isShell = (k) => {
  if (k?.program?.agent) return false;
  if (k?.program?.shell) return true;
  return [k?.program?.key, k?.program?.name, k?.agent].some((n) => n && SHELLS.has(String(n).toLowerCase()));
};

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

function mark(t, status, compact = false) {
  if (status === "blocked" || status === "error") return h_flex().h(18).px(compact ? 4 : 6).flex_none().items_center().justify_center().rounded(5)
    .bg(t.blocked + "26").text_color(t.blocked).text_size(10.5).font_semibold().child(compact ? "!" : status === "error" ? "Error" : "Needs you");
  const slot = h_flex().w(14).flex_none().items_center().justify_center();
  if (status === "working") return slot.child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900));
  const dot = div().size(7).rounded_full();
  if (status === "idle") return slot.child(dot.border(1.5).border_color(t.idle ?? t.dim));
  if (status === "done") return slot.child(dot.bg(t.done));
  return slot.child(dot.bg(t.dim).opacity(0.5));
}

function badge(t, machine) {
  return div().flex_none().px(4).h(15).rounded(4).text_size(10).text_color(t.dim).border_1().border_color(t.border).child(machine);
}

export default class Projects extends View {
  init(_props, cx) {
    this.folded = new Set();
    try { this.folded = new Set(JSON.parse(localStorage.getItem("projects.folded") ?? "[]")); } catch {}
    if (checking()) return;
    // Ages tick while the window is in front.
    cx.timer.every(30000, (cx) => { if (window()?.visible) cx.notify(); });
    // Needs-you watch: runs while hidden too.
    this.waiting = null;
    this.badge = undefined;
    cx.timer.every(2000, () => this.watchWaiting());
    // The herdr-app command a notification's click runs (found once, from the login shell's PATH).
    this.app = null;
    cx.spawn(async () => {
      try { const r = await exec("sh", ["-lc", "command -v herdr-app"]); if (r.code === 0) this.app = r.stdout.trim() || null; } catch {}
    });
  }

  waitingNow() {
    const now = new Map();
    const cwdByPane = new Map(panes().map((p) => [p.pane, p.cwd]));
    for (const a of agents()) if (a.status === "blocked")
      now.set(a.address, { name: this.name(a), repo: repoOf(cwdByPane.get(a.pane)), machine: machineOf(a.address), pane: true });
    for (const k of terminals()) {
      const status = typeof k.status === "string" ? k.status : k.status?.state;
      if (k.state !== "live" || status !== "blocked" || now.has(k.address)) continue;
      now.set(k.address, { name: k.name || k.template || k.address, repo: repoOf(k.foreground?.cwd ?? k.cwd), machine: machineOf(k.address), pane: false });
    }
    return now;
  }

  watchWaiting() {
    const now = this.waitingNow();
    const badge = now.size ? String(now.size) : null;
    if (badge !== this.badge) { setBadge(badge); this.badge = badge; }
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
    const subtitle = [w.repo === "other" ? null : w.repo, w.machine].filter(Boolean).join(" · ");
    const message = `${w.name} is waiting for you (a permission or a question).`;
    const args = ["-title", title, "-subtitle", subtitle, "-message", message, "-group", group, "-activate", "dev.herdr.app"];
    if (this.app && /^[A-Za-z0-9/_.-]+$/.test(address)) {
      const sq = (x) => `'${String(x).replace(/'/g, "'\\''")}'`;
      args.push("-execute", `${sq(this.app)} do ${w.pane ? "agent.focus" : "terminal.peek"} --terminal ${sq(address)}`);
    }
    try {
      const r = await exec("terminal-notifier", args);
      if (r.code === 0) return;
    } catch {}
    const q = (x) => JSON.stringify(String(x));
    try { await exec("osascript", ["-e", `display notification ${q(message)} with title ${q(title)} subtitle ${q(subtitle)}`]); } catch {}
  }

  async withdraw(address) {
    try { await exec("terminal-notifier", ["-remove", `herdr-${address.replace(/[^A-Za-z0-9_-]/g, "-")}`]); } catch {}
  }

  toggle(key, cx) {
    this.folded.has(key) ? this.folded.delete(key) : this.folded.add(key);
    if (!checking()) localStorage.setItem("projects.folded", JSON.stringify([...this.folded]));
    cx.notify();
  }

  model() {
    const list = agents();
    const all = terminals().filter((k) => k.state === "live");
    const byAddress = new Map(all.map((k) => [k.address, k]));
    const cwdByPane = new Map(panes().map((p) => [p.pane, p.cwd]));
    const listed = new Map(list.map((a) => [a.address, a]));
    const kids = new Map();
    for (const k of all) {
      if (!k.parent) continue;
      if (!kids.has(k.parent)) kids.set(k.parent, []);
      kids.get(k.parent).push(k);
    }
    for (const ks of kids.values()) ks.sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0));
    const statusOf = (k) => listed.get(k.address)?.status ?? (typeof k.status === "string" ? k.status : k.status?.state) ?? null;
    const tree = (parent, lead = [], seen = new Set()) => (kids.get(parent) ?? []).flatMap((k, i, ks) => {
      if (seen.has(k.address)) return [];
      seen.add(k.address);
      const last = i === ks.length - 1;
      return [{ k, status: statusOf(k), lines: [...lead, last ? "└" : "├"] }, ...tree(k.address, [...lead, last ? "" : "│"], seen)];
    });
    const helped = new Set();
    const roots = list.filter((a) => {
      const parent = byAddress.get(a.address)?.parent;
      return !parent || !byAddress.has(parent);
    }).map((a) => {
      const helpers = tree(a.address);
      helpers.forEach((h) => helped.add(h.k.address));
      const cwd = cwdByPane.get(a.pane) ?? byAddress.get(a.address)?.foreground?.cwd ?? byAddress.get(a.address)?.cwd;
      return { a, helpers, repo: repoOf(cwd), machine: machineOf(a.address), state: top([a.status, ...helpers.map((h) => h.status)]) };
    });
    // Hidden sessions: live agents with neither a pane nor a starter.
    const hidden = all.filter((k) => !k.parent && !listed.has(k.address) && !k.labels?.["herdr.space"] && k.program?.agent)
      .map((k) => {
        const helpers = tree(k.address);
        helpers.forEach((h) => helped.add(h.k.address));
        return { k, helpers, status: statusOf(k), repo: repoOf(k.foreground?.cwd ?? k.cwd), machine: machineOf(k.address) };
      });
    // Live children whose starter is not live any more, and that no listed agent holds.
    const orphans = all.filter((k) => k.parent && !byAddress.has(k.parent) && !listed.has(k.address) && !helped.has(k.address))
      .map((k) => ({ k, status: statusOf(k), lines: [], repo: repoOf(k.foreground?.cwd ?? k.cwd) }));
    const groups = new Map();
    const group = (repo) => {
      if (!groups.has(repo)) groups.set(repo, { repo, roots: [], hidden: [], orphans: [] });
      return groups.get(repo);
    };
    for (const r of roots) group(r.repo).roots.push(r);
    for (const h of hidden) group(h.repo).hidden.push(h);
    for (const o of orphans) group(o.repo).orphans.push(o);
    const ordered = [...groups.values()].map((g) => {
      g.roots.sort((x, y) => byMachine(x.machine, y.machine) || (x.a.since ?? 0) - (y.a.since ?? 0));
      g.state = top([...g.roots.map((r) => r.state), ...g.hidden.map((h) => h.status), ...g.orphans.map((o) => o.status)]);
      return g;
    }).sort((x, y) => (x.repo === "other") - (y.repo === "other") || x.repo.localeCompare(y.repo));
    return { list, ordered };
  }

  name(a) {
    const t = clean(a.title);
    if (a.pane_name) return a.pane_name;
    if (a.tab_name && !/^\d+$/.test(a.tab_name) && a.tab_name !== a.program?.name) return a.tab_name;
    if (t && t !== a.address && t !== a.program?.name && !/^[~/]/.test(t)) return t;
    return `${a.space_name || a.program?.name || a.address}`;
  }

  rootRow(t, r, now, shownAgent) {
    const { a, helpers } = r;
    const key = `agent:${a.address}`;
    const folded = this.folded.has(key) && !helpers.some((h) => h.status === "blocked" || h.status === "error");
    const pic = appIcon(a.program, 15, t);
    const helperState = top(helpers.map((h) => h.status));
    const done = helpers.filter((h) => h.status === "done").length;
    return h_flex().id(`p-agent-${a.address}`).h(30).px(8).gap(7).rounded(7).flex_none().items_center()
      .when(a.focused || shownAgent === a.address, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover)).cursor_pointer()
      .tooltip([a.space_name, a.tab_name, a.address].filter(Boolean).join(" · "))
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().flex_1().min_w(0).truncate().text_color(a.status === "idle" && !a.focused ? t.muted : t.foreground).child(this.name(a)))
      .child(badge(t, r.machine))
      .when(helpers.length > 0, (el) => el.child(h_flex().id(`p-fold-${a.address}`).h(18).px(3).gap(2).rounded(4).flex_none().items_center()
        .text_size(11.5).text_color(folded ? t[helperState] ?? t.dim : done ? t.done : t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(`${helpers.length} helper${helpers.length === 1 ? "" : "s"}${done ? `, ${done} done: read and close` : ""}`)
        .on_click((_e, cx) => { cx.stop_propagation(); this.toggle(key, cx); })
        .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11))
        .child(String(helpers.length))))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child(age(now - (a.since ?? now))))
      .child(mark(t, a.status));
  }

  // Click an agent helper: open it in a split right of its starter; click again (while it is
  // the focused one) to take the split away. It keeps running either way. A helper on another
  // machine than its starter's tab, or one whose starter is gone, opens as a peek. A shell
  // helper (a gate, a test run) opens as before: a peek, or its pane if it has one.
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
    // run() does not wait: "right" splits the focused pane, and a pane of another machine
    // is refused ("A terminal's pane must stay on its own machine"). Wait until the
    // starter's pane has the focus (up to 2 s), then split.
    cx.spawn(async () => {
      for (let i = 0; i < 20 && focused()?.pane !== root.a.pane; i++) await cx.sleep(100);
      run("terminal.keep", { terminal: k.address, place: "right" });
    });
  }

  helperRow(t, root, { k, status, lines }, now, shownAgent, orphan = false) {
    const parentMachine = root?.machine ?? null;
    const pic = appIcon(k.program, 14, t);
    const machine = machineOf(k.address);
    const label = k.name || k.template || k.program?.name || k.address;
    const hasPane = Boolean(k.labels?.["herdr.space"]);
    return h_flex().id(`p-helper-${k.address}`).h(26).pl(orphan ? 12 : 28).pr(8).gap(0).rounded(7).flex_none().items_center()
      .when(k.address === shownAgent, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).cursor_pointer()
      .tooltip([k.address, k.template && `template ${k.template}`, k.foreground?.cwd ?? k.cwd,
        orphan ? "starter gone: close it if it is not needed" : isShell(k) ? "click: show it" : hasPane ? "click again to hide the split (keeps running)" : "click: open in a split on the right"].filter(Boolean).join(" · "))
      .on_click((_e, cx) => this.openHelper(k, orphan ? null : root, hasPane, cx))
      .children(lines.map((line) => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(line), (el) => el.border_l(1.5).border_color(t.input))
        .when(line === "└" || line === "├", (el) => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), (el) => el.child(div().mr(7).child(pic)))
      .child(div().flex_1().min_w(0).truncate()
        .text_color(status === "done" ? t.done : status === "blocked" || status === "error" ? t.blocked : k.address === shownAgent ? t.foreground : t.muted)
        .child(label))
      .when(orphan || machine !== parentMachine, (el) => el.child(div().ml(6).child(badge(t, machine))))
      .child(div().ml(6).flex_none().text_size(11).text_color(t.dim).child(age(now - (k.status_ms ?? k.created_ms ?? now))))
      .child(div().ml(4).child(mark(t, status, true)));
  }

  // Open a hidden session again, as a tab: in the space it was hidden from, else in a space of
  // its repo on its machine, else in a new space named after the repo in its folder (hiding a
  // space's only pane closes that space).
  reopen(h, cx) {
    const k = h.k;
    const machine = h.machine === "mac" ? null : h.machine;
    const sp = spaces().filter((s) => (s.machine ?? null) === machine);
    const from = k.labels?.["projects.space"];
    const target = sp.find((s) => s.id === from) ?? sp.find((s) => repoOf(s.folder) === h.repo);
    if (target) run("space.select", { id: target.id });
    else run("space.new", { name: h.repo === "other" ? undefined : h.repo, folder: k.foreground?.cwd ?? k.cwd ?? undefined, machine: machine ?? "" });
    run("terminal.keep", { terminal: k.address, place: "tab" });
    cx.spawn(async () => { try { await hc(["label", k.address, "projects.space="]); } catch {} });
  }

  hiddenRow(t, h, now) {
    const k = h.k;
    const pic = appIcon(k.program, 15, t);
    const title = clean(k.title);
    const label = k.name || (title && title !== k.address && !/^[~/]/.test(title) ? title : null) || k.program?.name || k.address;
    return h_flex().id(`p-hidden-${k.address}`).h(28).px(8).gap(7).rounded(7).flex_none().items_center().opacity(0.85)
      .hover((s) => s.bg(t.hover)).cursor_pointer()
      .tooltip(`${k.address} · hidden, still running · click to open it again`)
      .on_click((_e, cx) => this.reopen(h, cx))
      .when(Boolean(pic), (el) => el.child(div().opacity(0.6).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(label))
      .child(badge(t, h.machine))
      .when(h.helpers.length > 0, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(`${h.helpers.length}`)))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child(age(now - (k.status_ms ?? k.created_ms ?? now))))
      .child(mark(t, h.status));
  }

  groupHeader(t, g) {
    const key = `repo:${g.repo}`;
    const open = !this.folded.has(key);
    const count = g.roots.length + g.roots.reduce((n, r) => n + r.helpers.length, 0) + g.hidden.length + g.orphans.length;
    return h_flex().id(`p-repo-${g.repo}`).mt(6).h(26).px(8).gap(7).flex_none().items_center().rounded(7)
      .text_size(11.5).text_color(t.dim).hover((s) => s.bg(t.hover)).cursor_pointer()
      .on_click((_e, cx) => this.toggle(key, cx))
      .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none())
      .child(div().font_medium().text_color(t.muted).truncate().child(g.repo === "other" ? "Other folders" : g.repo))
      .child(div().text_color(t.dim).opacity(0.8).child(String(count)))
      .child(div().flex_1())
      .when(!open && g.state && g.state !== "idle", (el) => el.child(mark(t, g.state, true)));
  }

  rail(t, list) {
    setAgentOrder(list.map((a) => a.address));
    return v_flex().size_full().pt(6).gap(2).children(list.map((a) => h_flex().flex_none().justify_center()
      .child(h_flex().id(`p-rail-${a.address}`).w(36).h(26).gap(3).rounded(6).items_center().justify_center()
        .when(a.focused, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
        .tooltip(`${this.name(a)} · ${machineOf(a.address)}`).on_click(() => run("pane.focus", { pane: a.pane }))
        .child(appIcon(a.program, 15, t) ?? div().child("•")).child(mark(t, a.status, true)))));
  }

  render() {
    const t = theme();
    const { list, ordered } = this.model();
    const width = (function find(n) { if (n?.id === "sidebar") return n; for (const c of n?.children ?? []) { const f = find(c); if (f) return f; } return null; })(layout())?.size?.px ?? 268;
    if (width < 160) return this.rail(t, ordered.flatMap((g) => g.roots.map((r) => r.a)));
    const now = Date.now();
    const shownAgent = focused()?.shown ?? focused()?.agent ?? null;
    const order = [];
    const rows = ordered.flatMap((g) => {
      const head = this.groupHeader(t, g);
      if (this.folded.has(`repo:${g.repo}`)) { g.roots.forEach((r) => order.push(r.a.address)); return [head]; }
      const body = g.roots.flatMap((r) => {
        order.push(r.a.address);
        const folded = this.folded.has(`agent:${r.a.address}`) && !r.helpers.some((h) => h.status === "blocked" || h.status === "error");
        return [this.rootRow(t, r, now, shownAgent), ...(folded ? [] : r.helpers.map((h) => this.helperRow(t, r, h, now, shownAgent)))];
      });
      const hidden = g.hidden.length ? [h_flex().h(22).px(12).flex_none().items_center().text_size(11).text_color(t.dim).child("Hidden"),
        ...g.hidden.flatMap((h) => [this.hiddenRow(t, h, now),
          ...h.helpers.map((x) => this.helperRow(t, { machine: h.machine, a: null }, x, now, shownAgent))])] : [];
      const orphans = g.orphans.length ? [h_flex().h(22).px(12).flex_none().items_center().text_size(11).text_color(t.blocked).child("Starter gone"),
        ...g.orphans.map((o) => this.helperRow(t, null, o, now, shownAgent, true))] : [];
      return [head, ...body, ...hidden, ...orphans];
    });
    setAgentOrder(order);
    const needs = list.filter((a) => a.status === "blocked").length;
    const heading = h_flex().h(30).mt(6).mx(8).px(8).flex_none().gap(6).items_center().text_size(11.5).font_medium().text_color(t.dim)
      .child("Projects").child(div().opacity(0.8).child(String(list.length)))
      .when(needs > 0, (el) => el.child(div().text_color(t.blocked).child(`${needs} need${needs === 1 ? "s" : ""} you`)));
    return v_flex().size_full().min_h(0).text_size(13)
      .child(heading)
      .when(list.length === 0, (el) => el.child(div().px(16).text_size(12).text_color(t.dim).child("Agents show up here once they report their status.")))
      .child(v_flex().id("projects-list").flex_1().min_h(0).px(8).overflow_y_scrollbar().mode("hover").children(rows));
  }
}

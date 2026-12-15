// The status bar (role "bar"): one row under the panes.
//   git of the focused pane · CI of its branch · CPU/memory per machine (Beszel) · Claude usage (cswap) · keys
// Each item is a button: git opens Changes, CI the CI tab, a machine the machines popover, usage the cswap
// window. It also publishes what it polls in shared state (status.machines, status.usage, status.ci) for
// the other roles (dock badges, panels).

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, focused, spaces, checking, run, shared, setShared, openOverlay, closeOverlay, nextCommand, window as win } from "herdr";
import { Beszel, cswapList, gitInfo, parseRemote, branchCI, LOCAL, machineColour, level, label } from "./data.js";
import { tone, stateColour, stateIcon, togglePanel, panelState, openUrl } from "./ui.js";

const EVERY = { git: 10000, ci: 60000, machines: 15000, usage: 60000 };

export function initBar(view, cx) {
  view.st = { git: null, gitKey: null, ci: null, ciKey: null, busy: {}, errors: {} };
  view.beszel = new Beszel();
  if (checking()) return;
  const visible = () => win()?.visible !== false;
  cx.timer.every(EVERY.machines, (cx) => visible() && refreshMachines(view, cx));
  cx.timer.every(EVERY.usage, (cx) => visible() && refreshUsage(view, cx));
  cx.timer.every(EVERY.git, (cx) => visible() && refreshGit(view, cx, true));
  cx.timer.every(EVERY.ci, (cx) => visible() && refreshCI(view, cx, true));
  refreshMachines(view, cx);
  refreshUsage(view, cx);
  cx.spawn(async (cx) => {
    for (;;) {
      const c = await nextCommand();
      command(view, c, cx);
      cx.notify();
    }
  });
}

// Key commands (keys.json "projects-status.<command>"), also sent by the dock.
export function command(view, c, cx) {
  if (c === "usage") openAccounts();
  else if (c === "manage") {
    // The same command again closes the window.
    const open = shared("status.usageOpen") && view.st.usageId;
    if (open) { closeOverlay(view.st.usageId); view.st.usageId = null; } else view.st.usageId = openUsage();
  }
  else if (c === "machines") openMachines();
  else if (c === "files" || c === "changes" || c === "ci") togglePanel(c);
  else if (c === "panel") togglePanel(null);
  else if (c === "search-files" || c === "search-text") openOverlay({ mod: "projects-search", kind: "dialog", width: 880, height: 640, props: { mode: c === "search-files" ? "files" : "text" } });
  else if (c === "attention") {
    // A red PR in this project first, else the agent that has waited longest (Projects' own key).
    if (shared("status.ciProject")?.fail > 0 || shared("status.ci")?.state === "fail") { const p = panelState(); if (!(p.shown && p.active === "ci")) togglePanel("ci"); }
    else run("projects.waiting");
  }
  else if (c === "refresh") { refreshMachines(view, cx); refreshUsage(view, cx); refreshGit(view, cx, true); }
}

export const openUsage = () => openOverlay({ mod: "projects-status", kind: "window", key: "projects-status-usage", width: 640, height: 760, props: { role: "usage" } });
export const openAccounts = () => openOverlay({ mod: "projects-status", kind: "popup", width: 420, height: 120 + 74 * Math.max(1, shared("status.usage")?.accounts?.length ?? 3), props: { role: "accounts" } });
export const openMachines = () => openOverlay({ mod: "projects-status", kind: "popup", width: 460, height: 640, props: { role: "machines" } });

function once(view, what, cx, job) {
  if (view.st.busy[what]) return;
  view.st.busy[what] = true;
  cx.spawn(async (cx) => {
    try { await job(cx); view.st.errors[what] = null; }
    catch (e) { view.st.errors[what] = String(e?.message ?? e); }
    view.st.busy[what] = false;
    cx.notify();
  });
}

function refreshMachines(view, cx) {
  once(view, "machines", cx, async () => {
    const list = await view.beszel.systems();
    setShared("status.machines", { at: Date.now(), list });
  });
}

function refreshUsage(view, cx) {
  once(view, "usage", cx, async () => {
    const u = await cswapList();
    setShared("status.usage", { at: Date.now(), ...u });
  });
}

// Where the focused pane is: its machine and folder.
function here() {
  const f = focused();
  if (!f?.cwd) return null;
  const space = spaces().find((s) => s.id === f.space);
  return { machine: space?.machine ?? LOCAL, dir: f.cwd };
}

function refreshGit(view, cx, force) {
  const h = here();
  const key = h ? `${h.machine}:${h.dir}` : null;
  if (!key) return;
  if (!force && key === view.st.gitKey) return;
  view.st.gitKey = key;
  once(view, "git", cx, async (cx) => {
    const info = await gitInfo(h.machine, h.dir);
    if (view.st.gitKey !== key) return;
    view.st.git = info ? { ...info, machine: h.machine } : null;
    refreshCI(view, cx, false);
  });
}

function refreshCI(view, cx, force) {
  const g = view.st.git;
  const remote = parseRemote(g?.remote);
  const key = remote && g?.branch ? `${remote.slug}#${g.branch}` : null;
  if (!key) { view.st.ci = null; view.st.ciKey = null; return; }
  if (!force && key === view.st.ciKey) return;
  if (key !== view.st.ciKey) view.st.ci = null;
  view.st.ciKey = key;
  once(view, "ci", cx, async () => {
    const ci = await branchCI(remote, g.branch);
    if (view.st.ciKey !== key) return;
    view.st.ci = ci ? { ...ci, remote } : { none: true, remote };
    setShared("status.ci", { at: Date.now(), key, state: ci?.state ?? "none" });
  });
}

export function renderBar(view, cx) {
  const t = theme();
  if (!checking()) refreshGit(view, cx, false);
  const st = view.st;
  const sep = () => div().w(1).h(12).bg(t.border).flex_none();
  const item = (id, tip, action) => h_flex().id(id).h(22).px(6).gap(5).rounded(5).items_center().flex_none().cursor_pointer()
    .hover((s) => s.bg(t.hover)).tooltip(tip).on_click((e, cx) => { action(e, cx); cx.notify(); });

  // git
  const g = st.git;
  const gitItem = !g ? item("st-git", "No git repository in the focused pane's folder", () => togglePanel("changes"))
    .child(div().text_color(t.dim).child("⑂ —"))
    : item("st-git", [`${g.top} on ${g.machine}`, g.upstream && `tracks ${g.upstream} (↑${g.ahead} ↓${g.behind})`,
      g.base && g.branch !== g.base.replace(/^origin\//, "") && `${g.baseAhead} commits ahead of ${g.base}, ${g.baseBehind} behind`,
      `${g.changed} changed files`, "click: Changes"].filter(Boolean).join("\n"), () => togglePanel("changes"))
      .child(div().text_color(t.dim).child("⑂"))
      .child(div().text_color(t.foreground).max_w(220).truncate().child(g.branch ?? "detached"))
      .when(g.ahead > 0 || g.behind > 0, (el) => el.child(div().text_color(t.muted).child(`↑${g.ahead}${g.behind ? ` ↓${g.behind}` : ""}`)))
      .when(Boolean(g.base) && g.baseAhead > 0 && g.branch !== g.base.replace(/^origin\//, ""), (el) => el.child(div().text_color(t.muted).child(`+${g.baseAhead} vs ${g.base.replace(/^origin\//, "")}`)))
      .when(g.changed > 0, (el) => el.child(div().text_color(t.working ?? "#e0b341").child(`● ${g.changed}`)));

  // CI
  const ci = st.ci;
  const ciItem = !g || !parseRemote(g.remote) ? null
    : !ci ? item("st-ci", st.errors.ci ? `CI: ${st.errors.ci}` : "CI: looking…", () => togglePanel("ci")).child(div().text_color(t.dim).child(st.errors.ci ? "CI ?" : "CI …"))
    : ci.none ? item("st-ci", `No PR and no CI runs for ${g.branch} (${ci.remote.kind})`, () => togglePanel("ci")).child(div().text_color(t.dim).child("CI —"))
    : item("st-ci", [ci.pr && `${ci.remote.kind === "gitlab" ? "MR !" : "PR #"}${ci.pr}`, ci.total ? `${ci.passed}/${ci.total} passed` : "no checks", "click: CI tab · cmd-click: open in browser"].filter(Boolean).join(" · "),
      (e) => e?.modifiers?.platform ? openUrl(ci.url) : togglePanel("ci"))
      .child(div().text_color(stateColour(t, ci.state)).child(stateIcon(ci.state)))
      .child(div().text_color(t.foreground).child(ci.pr ? `${ci.remote.kind === "gitlab" ? "!" : "#"}${ci.pr}` : "CI"))
      .when(ci.total > 0, (el) => el.child(div().text_color(t.muted).child(`${ci.passed}/${ci.total}`)));

  // machines
  const ms = shared("status.machines");
  const machineItems = (ms?.list ?? []).map((m) => {
    const down = m.status !== "up";
    return item(`st-m-${m.system}`, down ? `${m.machine} (${m.system}): ${m.status}` : `${m.machine} (${m.system}) · CPU ${Math.round(m.cpu)}% · memory ${Math.round(m.mem)}% · disk ${Math.round(m.disk)}%\nclick: last hour`, () => openMachines())
      .child(div().text_color(machineColour(m.machine)).child(m.machine))
      .child(down ? div().text_color(t.dim).child(m.status)
        : h_flex().gap(4).child(div().text_color(tone(t, level(m.cpu))).child(`${Math.round(m.cpu)}%`))
          .child(div().text_color(t.dim).child("·"))
          .child(div().text_color(tone(t, level(m.mem, 80, 92))).child(`${Math.round(m.mem)}%`)));
  });
  if (!ms && st.errors.machines) machineItems.push(item("st-m-err", st.errors.machines, () => openMachines()).child(div().text_color(t.dim).child("machines ?")));

  // usage
  const u = shared("status.usage");
  const a = u?.accounts?.find((x) => x.active);
  const five = a?.five?.pct, seven = a?.seven?.pct;
  const usageItem = !a ? item("st-usage", st.errors.usage ?? "Claude usage: looking…", () => openAccounts()).child(div().text_color(t.dim).child("Claude …"))
    : item("st-usage", `Account #${a.n} ${label(a)}${a.plan ? ` (${a.plan})` : ""}\n5 h: ${five ?? "?"}%${a.five?.countdown ? `, resets in ${a.five.countdown}` : ""}\n7 d: ${seven ?? "?"}%${a.seven?.countdown ? `, resets in ${a.seven.countdown}` : ""}\nclick: switch account`, () => openAccounts())
      .child(div().text_color(t.muted).child("Claude"))
      .child(div().text_color(t.foreground).child(label(a)))
      .child(div().text_color(tone(t, level(five, 70, 90))).child(`5h ${Math.round(five ?? 0)}%`))
      .child(div().text_color(t.dim).child("·"))
      .child(div().text_color(tone(t, level(seven, 70, 90))).child(`7d ${Math.round(seven ?? 0)}%`));

  return h_flex().id("st-bar").size_full().px(8).gap(6).items_center().text_size(11.5).text_color(t.muted)
    .child(gitItem)
    .when(Boolean(ciItem), (el) => el.child(ciItem))
    .child(sep())
    .children(machineItems)
    .child(div().flex_1())
    .child(usageItem)
    .child(sep())
    .child(item("st-keys", "All keys (cmd-k)", () => run("app.help")).child(div().text_color(t.dim).child("⌘K")));
}

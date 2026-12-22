// Move a session to another machine: right-click it (an agent, or a hidden session), pick the machine, look at
// the plan, Move. The work is done by a `move-session` command on the session's machine (README, "Move a
// session"); this draws the menu ({ menu: "agent" }), the dialog ({ menu: "move" }) and the details of a failed
// move ({ menu: "moveinfo" }), and follows the running moves (main copy only).
//
// The moves are in shared("projects.moves"), by the terminal they started from, so the dialog can close at once
// and a reload of the window finds them again. The pure rules are in moveplan.js.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, machines, spaces, panes, focused, run, exec, props, shared, setShared, openOverlay, closeOverlay, notify, checking } from "herdr";
import { LOCAL, OTHER, machineOf, tilde } from "./model.js";
import { kindOf, canMove, targetsFor, machineLabel, bareId, windowId, placeOn, needsPin, baseRepo, RUN, readAnswer, planLines, stepText, stepTip, follow } from "./moveplan.js";

export const MOVES_KEY = "projects.moves";
const moves = () => shared(MOVES_KEY) ?? {};
const put = (m) => setShared(MOVES_KEY, { ...moves(), [m.terminal]: m });
const drop = (terminal) => { const all = { ...moves() }; delete all[terminal]; setShared(MOVES_KEY, all); };
const on = (machine) => (machine === LOCAL ? undefined : machine);
const newId = (prefix) => prefix + Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");

async function command(view, machine, args, timeout = 90000) {
  let r;
  try { r = await exec("sh", ["-lc", RUN, "sh", view.config.move?.command ?? "", ...args], { on: on(machine), timeout }); }
  catch (e) { return { error: `Could not ask ${machineLabel(machine)}: ${e?.message ?? e}`, unreachable: true }; }
  return readAnswer(r, machine);
}

// What the menu and the dialog need to know about a session.
function session(view, terminal) {
  const all = terminals().filter((k) => k.state === "live");
  const k = all.find((x) => x.address === terminal);
  const a = agents().find((x) => x.address === terminal);
  if (!k && !a) return null;
  const helpers = all.filter((x) => x.parent === terminal).map((x) => ({ name: x.name || x.template || x.address, ends: x.die_with_parent !== false }));
  const machine = machineOf(terminal);
  const place = view.places().list.find((x) => x.id === a?.space);
  const from = place ?? view.whereIs(terminal);
  const status = a?.status ?? (typeof k?.status === "string" ? k.status : k?.status?.state) ?? null;
  const m = moves()[terminal];
  const kind = kindOf({ ...k, program: a?.program ?? k?.program, app: a?.app });
  return { terminal, machine, a, kind, place, from, name: a ? view.name(a) : k.name || k.title || terminal,
    move: m, can: canMove({ kind, status, helpers, moving: m?.ok === null }) };
}

// ---- the menu ----

export function agentMenu(terminal) {
  const n = machines().length;
  openOverlay({ mod: "projects", kind: "popup", width: 250, height: 112 + 30 * n, props: { menu: "agent", terminal } });
}

export function renderAgentMenu(view, t) {
  const p = props() ?? {};
  const close = () => closeOverlay(p.overlay);
  const s = session(view, p.terminal);
  const box = v_flex().size_full().p(5).bg(t.popover).text_size(12.8);
  const small = (text) => div().px(8).pt(3).pb(4).text_size(11).text_color(t.dim).child(text);
  if (!s) return box.child(small("This session has ended."));
  const moving = s.move?.ok === null;
  return box.child(small("Move to machine"))
    .children(targetsFor(machines(), s.machine).map((m) => {
      const off = m.off || !s.can.ok;
      const label = m.machine === LOCAL ? "This computer" : m.machine;
      return h_flex().id(`mv-${m.machine}`).h(28).px(8).gap(8).rounded(6).items_center()
        .when(off, (el) => el.opacity(0.5))
        .when(!off, (el) => el.cursor_pointer().hover((x) => x.bg(t.hover)).on_click(() => {
          close();
          openOverlay({ mod: "projects", kind: "dialog", width: 480, height: 430, props: { menu: "move", terminal: s.terminal, machine: m.machine } });
        }))
        .child(div().size(7).rounded_full().flex_none().bg(m.off ? t.dim : view.mcol(m.machine)))
        .child(div().flex_1().text_color(t.foreground).child(label))
        .when(Boolean(m.note), (el) => el.child(div().text_size(11).text_color(t.dim).child(m.note)));
    }))
    .when(!s.can.ok && !moving, (el) => el.child(small(s.can.why)))
    .when(moving, (el) => el.child(view.menuItem(t, "mv-cancel", `Cancel the move to ${machineLabel(s.move.target)}`, (cx) => { cancel(view, s.move, cx); close(); }, { right: s.move.job ? null : "starting" })))
    .when(Boolean(s.place), (el) => el.child(div().mx(7).my(4).h(1).bg(t.border))
      .child(view.menuItem(t, "mv-space", "Space: project, rename, close…", () => { close(); view.spaceMenu(s.place.id); })));
}

function cancel(view, m, cx) {
  if (m.job) setShared("projects.move-cancel", { terminal: m.terminal, at: Date.now() }); // the main copy asks: this one closes
}

// ---- the dialog: the plan, then Move ----

export function initMove(view, cx) {
  const p = props() ?? {};
  view.mv = { terminal: p.terminal, target: p.machine, plan: null, error: null };
  view.mvFocus = cx.focus_handle();
  view.mvFocus.focus();
}

// Called once the projects file is read: it may name the command.
export function loadPlan(view, cx) {
  const mv = view.mv;
  const s = session(view, mv.terminal);
  if (checking() || !s) return;
  mv.whenIdle = s.can.whenIdle;
  cx.spawn(async (cx) => {
    const r = await command(view, s.machine, ["plan", mv.target, "--terminal", bareId(mv.terminal), "--json", ...(mv.whenIdle ? ["--when-idle"] : [])]);
    mv.plan = r.data ?? null;
    mv.error = r.error ?? null;
    cx.notify();
  });
}

function request(view) {
  const mv = view.mv;
  const s = session(view, mv.terminal);
  if (!s || !mv.plan?.ok || s.move?.ok === null) return;
  const from = { project: s.from?.project ?? OTHER, repo: s.from?.repo ?? null, wide: Boolean(s.from?.wide) };
  const place = placeOn({ from, machine: mv.target, places: view.places().list, id: newId });
  put({
    terminal: mv.terminal, source: s.machine, target: mv.target, whenIdle: s.can.whenIdle, at: Date.now(),
    job: null, step: "requested", ok: null, error: null, address: null, name: s.name, project: from.project, place,
    spaceName: s.place && !s.place.wide ? (s.place.s.named ? s.place.s.name : baseRepo(s.place.s.name)) : baseRepo(from.repo) ?? s.name,
    tabName: s.a?.tab_name && !/^\d+$/.test(s.a.tab_name) ? s.a.tab_name : null, paneName: s.a?.pane_name ?? null,
  });
  closeOverlay(props()?.overlay);
}

const button = (t, id, label, main, action) => h_flex().id(id).h(32).px(14).rounded(8).items_center().when(Boolean(action), (el) => el.cursor_pointer().on_click((_e, cx) => action(cx)))
  .when(main, (el) => el.bg(t.solid ?? t.accent).text_color(t.solid_foreground ?? "#ffffff").font_semibold().opacity(action ? 1 : 0.45))
  .when(!main, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover))).child(label);

export function renderMove(view, t) {
  const mv = view.mv;
  const s = session(view, mv.terminal);
  const close = () => closeOverlay(props()?.overlay);
  const plan = mv.plan;
  const info = plan ? planLines(plan, { target: mv.target, whenIdle: s?.can.whenIdle }) : null;
  const ready = Boolean(s && s.can.ok && plan?.ok);
  const line = (label, text) => h_flex().gap(10).items_start().child(div().w(44).flex_none().text_color(t.dim).child(label)).child(div().flex_1().min_w(0).text_color(t.foreground).child(text));
  const red = (text) => div().text_color(t.blocked).child(text);
  return v_flex().id("mv").track_focus(view.mvFocus).size_full().p(18).gap(10).bg(t.popover).text_size(12.5)
    .on_key_down((e, cx) => { if (e.key === "enter" && ready) { request(view); cx.stop_propagation(); } })
    .child(div().text_size(15).font_semibold().text_color(t.foreground).truncate().child(`Move "${s?.name ?? "session"}" to ${machineLabel(mv.target)}`))
    .child(v_flex().id("mv-body").flex_1().min_h(0).overflow_y_scrollbar().gap(8)
      .when(!s, (el) => el.child(red("This session has ended.")))
      .when(Boolean(s) && !plan && !mv.error, (el) => el.child(div().text_color(t.dim).child("Checking both machines…")))
      .when(Boolean(mv.error), (el) => el.child(red(mv.error)))
      .when(Boolean(s) && !s?.can.ok, (el) => el.child(red(s?.can.why)))
      .when(Boolean(plan), (el) => el
        .children(info.fails.map(red))
        .when(Boolean(plan.cwd), (x) => x.child(line("From", `${machineLabel(s?.machine ?? LOCAL)}: ${tilde(plan.cwd)}`)))
        .when(Boolean(info.to), (x) => x.child(line("To", `${machineLabel(mv.target)}: ${info.to}`)))
        .when(Boolean(info.files), (x) => x.child(line("Files", info.files)))
        .children(info.warnings.map((w) => line("Note", w)))
        .when(plan.ok, (x) => x.children(info.notes.map((n) => div().text_color(t.muted).child(n)))
          .child(div().text_color(t.muted).child("It keeps running here until the copy there is confirmed.")))))
    .child(h_flex().gap(8).justify_end()
      .child(button(t, "mv-no", "Cancel", false, close))
      .child(button(t, "mv-yes", s?.can.whenIdle ? "Move when it finishes" : "Move", true, ready ? () => request(view) : null)));
}

// ---- a failed move ----

export function renderMoveInfo(view, t) {
  const p = props() ?? {};
  const m = moves()[p.terminal];
  const close = () => closeOverlay(p.overlay);
  const text = (x) => div().text_color(t.muted).child(x);
  return v_flex().size_full().p(18).gap(10).bg(t.popover).text_size(12.5)
    .child(div().text_size(15).font_semibold().text_color(t.foreground).truncate().child(m ? `Not moved to ${machineLabel(m.target)}` : "Nothing to show"))
    .child(v_flex().id("mi-body").flex_1().min_h(0).overflow_y_scrollbar().gap(8)
      .when(Boolean(m), (el) => el
        .child(div().text_color(t.foreground).child(m.name))
        .child(div().text_color(t.blocked).child(m.error ?? "Unknown reason"))
        .when(Boolean(m.warning), (x) => x.child(div().text_color(t.blocked).child(m.warning)))
        .when(!m.stopped, (x) => x.child(text("The original was not stopped.")))
        .when(Boolean(m.dst), (x) => x.child(text(`Files may have been copied to ${machineLabel(m.target)}: ${tilde(m.dst)}. Nothing was deleted.`)))
        .when(Boolean(m.log), (x) => x.child(text(`Log on ${machineLabel(m.source)}: ${tilde(m.log)}`)))))
    .child(h_flex().gap(8).justify_end().child(button(t, "mi-ok", "Dismiss", true, () => { if (m) drop(m.terminal); close(); })));
}

// ---- on the rows ----

/** What a session's row shows in place of its age while it moves, or null. */
export function moveMark(t, address) {
  const all = moves();
  const m = all[address];
  if (m) {
    const failed = m.ok === false;
    return div().id(`p-move-${address}`).flex_none().text_size(11).text_color(failed ? t.blocked : t.accent).when(failed, (el) => el.font_semibold().cursor_pointer()
      .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "projects", kind: "dialog", width: 460, height: 280, props: { menu: "moveinfo", terminal: address } }); }))
      .tooltip(stepTip(m)).child(stepText(m));
  }
  if (Object.values(all).some((x) => x.ok === null && x.address === address)) return div().flex_none().text_size(11).text_color(t.accent).child("arriving");
  return null;
}

// ---- following the moves (the main copy) ----

export function initMoves(view, cx) {
  view.mvBusy = false;
  cx.timer.every(2000, (cx) => tick(view, cx));
  cx.timer.every(300, (cx) => { if (Object.values(moves()).some((m) => m.step === "requested" && !m.sent) || shared("projects.move-cancel")) tick(view, cx); });
}

function tick(view, cx) {
  if (view.mvBusy) return;
  const open = Object.values(moves()).filter((m) => m.ok === null);
  // A failed move is forgotten with its session.
  const live = new Set(terminals().filter((k) => k.state === "live").map((k) => k.address));
  for (const m of Object.values(moves())) if (m.ok === false && Date.now() - m.at > 60000 && !live.has(m.terminal) && machines().find((x) => (x.name ?? LOCAL) === m.source)?.layout === "ready") drop(m.terminal);
  const stop = shared("projects.move-cancel");
  if (!open.length) { if (stop) setShared("projects.move-cancel", null); return; }
  view.mvBusy = true;
  cx.spawn(async (cx) => {
    try {
      if (stop) {
        setShared("projects.move-cancel", null);
        const m = moves()[stop.terminal];
        const r = m?.job && await command(view, m.source, ["cancel", m.job, "--json"], 20000);
        if (r && !r.data?.ok) notify({ title: "Move not cancelled", body: r.error ?? r.data.message, level: "warning" });
      }
      for (const m of open.filter((x) => x.step === "requested" && !x.sent)) await start(view, m);
      const front = focused()?.agent ?? focused()?.terminal ?? null;
      const asked = open.map((m) => moves()[m.terminal]).filter((m) => m?.ok === null);
      for (const source of new Set(asked.map((m) => m.source))) {
        const r = await command(view, source, ["status", "--json"], 20000);
        for (const m of asked.filter((x) => x.source === source)) {
          const next = follow(m, r.data?.jobs ?? null, Date.now());
          if (next.ok === null) next.front = front === m.terminal;
          if (JSON.stringify(next) !== JSON.stringify(m)) put(next);
          if (next.ok === true) await arrived(view, next, cx);
          else if (next.ok === false) failed(next);
        }
      }
    } catch (e) { console.log(`projects move: ${e?.message ?? e}`); }
    view.mvBusy = false;
    cx.notify();
  });
}

async function start(view, m) {
  put({ ...m, sent: true });
  const r = await command(view, m.source, ["go", m.target, "--terminal", bareId(m.terminal), "--json", "--note", "wait",
    ...m.place.labels.flatMap((l) => ["--label", l]), ...(m.whenIdle ? ["--when-idle"] : [])]);
  if (r.data?.ok && r.data.job) { put({ ...m, sent: true, job: r.data.job, step: "queued" }); return; }
  if (r.unreachable) return; // it may have started: follow() finds it by its terminal, or gives up
  const why = r.error ?? r.data.error ?? r.data.checks.filter((c) => c.level === "block").map((c) => `${c.check}: ${c.detail}`).join("; ");
  const next = { ...m, sent: true, ok: false, step: "failed", error: why };
  put(next);
  failed(next);
}

function failed(m) {
  if (m.step === "cancelled") { drop(m.terminal); notify({ title: "Move cancelled", body: `${m.name} keeps running on ${machineLabel(m.source)}.`, level: "info" }); return; }
  notify({ title: `${m.name} did not move`, body: `${m.error}${m.stopped ? "" : ". It was not stopped."}`, level: "error", action: { name: "agent.focus", args: { terminal: m.terminal } } });
}

// The new terminal is there and the old one closed: name its space and tab as before, keep it in its project,
// and bring it to the front if the old one was.
async function arrived(view, m, cx) {
  const space = windowId(m.target, m.place.space), tab = windowId(m.target, m.place.tab);
  for (let i = 0; i < 50 && !spaces().some((s) => s.id === space && s.tabs.some((x) => x.id === tab)); i++) await cx.sleep(100);
  if (m.place.isNew) {
    if (needsPin(view.config, m.target, m.dst, m.project)) setShared("projects.moved", { ...(shared("projects.moved") ?? {}), [space]: m.project });
    if (m.spaceName) run("space.rename", { id: space, name: m.spaceName });
  }
  if (m.tabName) run("tab.rename", { id: tab, name: m.tabName });
  const pane = m.paneName && panes().find((x) => x.terminal === m.address)?.pane;
  if (pane) run("pane.rename", { pane, name: m.paneName });
  drop(m.terminal);
  if (m.front) run("agent.focus", { terminal: m.address });
  notify({ title: `${m.name} moved to ${machineLabel(m.target)}`, body: m.warning ?? tilde(m.dst), level: m.warning ? "warning" : "success", action: { name: "agent.focus", args: { terminal: m.address } } });
}

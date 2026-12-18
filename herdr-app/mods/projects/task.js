// New task in a project: the dialog the + in a project's panel opens (this mod as a dialog with
// props { menu: "task", project }). Pick the machine (those that have the project's root folder are
// marked; unreachable ones are off), where (Whole project, or a repo found under the root there),
// the agent (knownAgents on that machine), the task (the agent's first message; empty starts it
// bare) and a name. Create opens a tab in an open space of the project at that place on that
// machine, or a new space there.
//
// The pure helpers are in taskplan.js (tested in test/task.test.mjs).

import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { machines, focused, run, exec, knownAgents, props, closeOverlay, checking } from "herdr";
import { LOCAL, rootsOf } from "./model.js";
import { defaultName, targetFor, pickMachine, cdScript, planCreate } from "./taskplan.js";

// ---- the dialog ----

const machineNames = () => machines().map((m) => m.name ?? LOCAL);
const ready = (m) => machines().find((x) => (x.name ?? LOCAL) === m)?.layout === "ready";

// The "agent" that is no agent: a plain shell.
const SHELL = "__shell";

export function initTask(view, cx) {
  const p = props() ?? {};
  const project = p.project ?? view.props?.project;
  const { list } = view.places();
  const here = list.find((x) => x.id === focused()?.space);
  const inProject = here && here.project === project;
  view.tk = {
    project,
    here: inProject ? here.machine : null,
    hereRepo: inProject && !here.wide ? here.repo : null,
    machine: null, chosen: false, where: undefined,
    roots: {}, agents: {}, agent: null,
    error: null, saving: false,
  };
  view.taskText = TextareaState.new({ placeholder: "What should it do? Empty starts the agent without a message.", rows: 4 });
  view.taskName = InputState.new({ placeholder: "Name (from the task's first words)" });
  view.taskText.on("change", (_e, cx) => { view.tk.error = null; cx.notify(); });
  view.taskText.on("submit", (_e, cx) => createTask(view, cx));
  view.taskName.on("change", (_e, cx) => { view.tk.error = null; cx.notify(); });
  view.taskName.on("submit", (_e, cx) => createTask(view, cx));
  view.taskText.focus();
  // Opened from a machine's button: that machine is chosen.
  if (p.machine) { view.tk.machine = p.machine; view.tk.chosen = true; loadAgents(view, cx, p.machine); }
}

export function releaseTask(view) {
  view.taskText?.release();
  view.taskName?.release();
}

// Look for the project's root on every machine. Called once the projects file is read (main.js):
// before that the project has no roots, and every machine would be cached as "not there".
export function loadRoots(view, cx) {
  for (const m of machineNames()) loadRoot(view, cx, m);
}

function loadRoot(view, cx, machine) {
  const tk = view.tk;
  if (tk.roots[machine] || checking()) return;
  const target = targetFor(rootsOf(view.config, tk.project), machine);
  if (!target) { tk.roots[machine] = { state: "missing" }; return; }
  if (!ready(machine)) { tk.roots[machine] = { state: "down" }; return; }
  tk.roots[machine] = { state: "loading" };
  cx.spawn(async (cx) => {
    try {
      const r = await exec("sh", ["-c", `cd ${cdScript(target.base)} 2>/dev/null && pwd && ls -1dp */ 2>/dev/null`], { on: machine === LOCAL ? undefined : machine, timeout: 8000 });
      const lines = r.stdout.split("\n").map((l) => l.trim()).filter(Boolean);
      tk.roots[machine] = r.code === 0 && lines[0]
        ? { state: "ok", dir: lines[0], repos: lines.slice(1).map((l) => l.replace(/\/+$/, "")).filter((n) => !n.startsWith(".")) }
        : { state: "missing" };
    } catch { tk.roots[machine] = { state: "down" }; }
    cx.notify();
  });
}

function loadAgents(view, cx, machine) {
  const tk = view.tk;
  if (!machine || tk.agents[machine] || checking()) return;
  tk.agents[machine] = { state: "loading", list: [] };
  cx.spawn(async (cx) => {
    try {
      const all = await knownAgents({ on: machine === LOCAL ? null : machine });
      const list = all.filter((a) => a.installed);
      tk.agents[machine] = { state: "ok", list: list.length ? list : all };
    } catch (e) {
      tk.agents[machine] = { state: "error", list: [], error: String(e?.message ?? e) };
    }
    cx.notify();
  });
}

function chooseMachine(view, cx, machine) {
  const tk = view.tk;
  tk.machine = machine;
  tk.chosen = true;
  tk.where = undefined;
  tk.error = null;
  loadAgents(view, cx, machine);
}

function status(tk) {
  return Object.fromEntries(machineNames().map((m) => [m, tk.roots[m]?.state ?? "loading"]));
}

export async function createTask(view, cx) {
  const tk = view.tk;
  if (tk.saving) return;
  const machine = tk.machine;
  const root = tk.roots[machine];
  const agents = tk.agents[machine]?.list ?? [];
  const agent = tk.agent === SHELL ? { run: null } : agents.find((a) => a.key === tk.agent) ?? null;
  const fail = (why) => { tk.error = why; cx.notify(); };
  if (!machine) return fail("Pick a machine.");
  if (root?.state !== "ok") return fail(`The project's folder is not on ${machine === LOCAL ? "this computer" : machine}.`);
  if (!agent) return fail(tk.agents[machine]?.state === "loading" ? "Still looking for agents there." : "Pick an agent.");
  const task = tk.agent === SHELL ? "" : view.taskText.value();
  const repo = tk.where ?? null;
  const name = view.taskName.value().trim() || defaultName(task, repo ?? tk.project);
  const plan = planCreate({ project: tk.project, machine, dir: root.dir, repo, places: view.places().list, name, argv: agent.run, task });
  tk.saving = true;
  try {
    run(plan.command, plan.args);
    closeOverlay(props()?.overlay);
  } catch (e) {
    tk.saving = false;
    fail(`Not started: ${e?.message ?? e}`);
  }
}

export function renderTask(view, t, cx) {
  const tk = view.tk;
  const order = machineNames();
  const st = status(tk);
  if (!tk.chosen) {
    const m = pickMachine(order, st, tk.here);
    if (m !== tk.machine) { tk.machine = m; tk.where = undefined; }
    if (m) loadAgents(view, cx, m);
  }
  const root = tk.machine ? tk.roots[tk.machine] : null;
  if (tk.where === undefined && root?.state === "ok") tk.where = tk.hereRepo && root.repos.includes(tk.hereRepo) && tk.machine === tk.here ? tk.hereRepo : null;
  const ag = tk.machine ? tk.agents[tk.machine] : null;
  if (ag?.state === "ok" && tk.agent !== SHELL && !ag.list.some((a) => a.key === tk.agent)) tk.agent = (ag.list.find((a) => a.key === "claude") ?? ag.list[0])?.key ?? null;

  const label = (text) => div().text_size(11.5).text_color(t.dim).child(text);
  const chip = (id, text, on, action, opts = {}) => h_flex().id(id).h(26).px(9).gap(5).rounded(7).items_center().text_size(12)
    .border_1().border_color(on ? t.accent : t.border).text_color(opts.off ? t.dim : on ? t.foreground : t.muted)
    .when(on, (el) => el.bg(t.selected)).when(Boolean(opts.off), (el) => el.opacity(0.5))
    .when(!opts.off, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { action(cx); cx.notify(); }))
    .when(Boolean(opts.tip), (el) => el.tooltip(opts.tip))
    .child(text)
    .when(Boolean(opts.note), (el) => el.child(div().text_size(10.5).text_color(t.dim).child(opts.note)));
  const NOTE = { ok: "✓", loading: "…", missing: "not there", down: "offline" };
  const where = !root ? div().text_size(12).text_color(t.dim).child("Pick a machine first.")
    : root.state === "loading" ? div().text_size(12).text_color(t.dim).child("looking…")
    : root.state !== "ok" ? div().text_size(12).text_color(t.dim).child(root.state === "down" ? "Machine not reachable." : "Not on this machine.")
    : v_flex().id("tk-where").max_h(96).overflow_y_scrollbar().child(h_flex().flex_wrap().gap(6)
      .child(chip("tk-root", "Whole project", tk.where === null, () => { tk.where = null; }, { tip: root.dir }))
      .children(root.repos.map((r) => chip(`tk-r-${r}`, r, tk.where === r, () => { tk.where = r; }, { tip: `${root.dir}/${r}` }))));
  const agentsRow = !tk.machine ? div().text_size(12).text_color(t.dim).child("Pick a machine first.")
    : !ag || ag.state === "loading" ? div().text_size(12).text_color(t.dim).child("looking…")
    : ag.state === "error" ? div().text_size(12).text_color(t.blocked).child(`Could not ask the machine: ${ag.error}`)
    : h_flex().flex_wrap().gap(6).children(ag.list.map((a) => chip(`tk-a-${a.key}`, a.name, tk.agent === a.key, () => { tk.agent = a.key; },
      { note: a.installed ? null : "not installed", tip: a.run.join(" ") })))
      .child(chip("tk-a-shell", "Shell", tk.agent === SHELL, () => { tk.agent = SHELL; }, { tip: "No agent: a plain new space or tab with a shell" }));
  const name = view.taskName.value().trim() || defaultName(view.taskText.value(), tk.where ?? tk.project);
  return v_flex().id("tk").size_full().p(18).gap(12).bg(t.popover).text_size(13)
    .child(div().text_size(15).font_semibold().text_color(t.foreground).child(`New task in ${tk.project}`))
    .child(v_flex().gap(4).child(label("Machine"))
      .child(h_flex().flex_wrap().gap(6).children(order.map((m) => chip(`tk-m-${m}`, m === LOCAL ? "This computer" : m, tk.machine === m,
        (cx) => chooseMachine(view, cx, m),
        { off: st[m] === "down", note: NOTE[st[m]], tip: st[m] === "missing" ? "The project's folder is not there" : st[m] === "down" ? "Not reachable (hc machine ls)" : tk.roots[m]?.dir })))))
    .child(v_flex().gap(4).child(label("Where")).child(where))
    .child(v_flex().gap(4).child(label("Agent")).child(agentsRow))
    .child(v_flex().gap(4).child(label("Task"))
      .child(Textarea.new(view.taskText).w_full().px(10).py(6).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(13).text_color(t.foreground)))
    .child(v_flex().gap(4).child(label("Name"))
      .child(Input.new(view.taskName).h(30).px(10).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(13).text_color(t.foreground)))
    .child(div().text_size(12).text_color(t.dim).child(root?.state === "ok"
      ? `${name} · ${tk.where ? `${root.dir}/${tk.where}` : root.dir} · ${tk.machine === LOCAL ? "this computer" : tk.machine}`
      : "The task opens as a tab in the project's space there, or in a new space."))
    .when(Boolean(tk.error), (el) => el.child(div().text_size(12).text_color(t.blocked).child(tk.error)))
    .child(div().flex_1())
    .child(h_flex().gap(8).justify_end()
      .child(h_flex().id("tk-cancel").h(32).px(14).rounded(8).items_center().cursor_pointer().text_color(t.muted)
        .hover((s) => s.bg(t.hover)).on_click(() => closeOverlay(props()?.overlay)).child("Cancel"))
      .child(h_flex().id("tk-create").h(32).px(14).rounded(8).items_center().cursor_pointer().bg(t.solid ?? t.accent)
        .text_color(t.solid_foreground ?? "#ffffff").font_semibold().opacity(tk.saving ? 0.6 : 1)
        .on_click((_e, cx) => createTask(view, cx)).child(tk.saving ? "Starting…" : "Start")));
}

// The folders popup: a long press on a machine's + (panel header, machine list) opens it with
// props { menu: "folders", machine }. It lists the folders in that machine's projects folder
// (workspaceRoot: ~/PycharmProjects here, ~/projects elsewhere, or space-groups.json's `workspaces`),
// filtered as you type. A folder opens as a new space with Claude Code (click, Enter) or a plain
// shell; one with an open space there goes to it on click. › steps into a folder (a project that
// holds several repos), ‹ goes back up.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { exec, run, knownAgents, props, closeOverlay, checking } from "herdr";
import { LOCAL, OTHER, classify, tilde, workspaceRoot, folderList } from "./model.js";
import { cdScript } from "./taskplan.js";

export function initFolders(view, cx) {
  const p = props() ?? {};
  const machine = p.machine ?? LOCAL;
  view.fp = { machine, base: workspaceRoot(view.config, machine), path: [], dir: null, list: [], state: "loading", error: null, claude: null };
  view.folderFilter = InputState.new({ placeholder: "Filter, Enter opens the first with Claude Code" });
  view.folderFilter.on("change", (_e, cx) => cx.notify());
  view.folderFilter.on("submit", (_e, cx) => {
    const first = shown(view)[0];
    if (first) open(view, first, "claude");
  });
  view.folderFilter.focus();
  load(view, cx);
  if (checking()) return;
  cx.spawn(async (cx) => {
    try {
      const all = await knownAgents({ on: machine === LOCAL ? null : machine });
      view.fp.claude = all.find((a) => a.key === "claude")?.run ?? null;
    } catch {}
    cx.notify();
  });
}

export function releaseFolders(view) {
  view.folderFilter?.release();
}

// The config may arrive after init: the root follows it until the first listing came back.
function load(view, cx) {
  const fp = view.fp;
  fp.state = "loading";
  if (checking()) return;
  const where = [fp.base, ...fp.path].join("/");
  cx.spawn(async (cx) => {
    try {
      const r = await exec("sh", ["-c", `cd ${cdScript(where)} 2>/dev/null && pwd && ls -1dp */ 2>/dev/null`], { on: fp.machine === LOCAL ? undefined : fp.machine, timeout: 8000 });
      const lines = r.stdout.split("\n");
      if (r.code !== 0 || !lines[0]?.trim()) { fp.state = "missing"; fp.dir = null; fp.list = []; }
      else { fp.state = "ok"; fp.dir = lines[0].trim(); fp.list = folderList(lines.slice(1)); }
    } catch (e) {
      fp.state = "down";
      fp.error = String(e?.message ?? e);
    }
    cx.notify();
  });
}

function shown(view) {
  const q = (view.folderFilter?.value() ?? "").trim().toLowerCase();
  return view.fp.list.filter((n) => !q || n.toLowerCase().includes(q));
}

// An open space of this machine in that folder (or below it), if any.
function openSpace(view, folder) {
  const f = tilde(folder);
  return view.places().list.find((x) => x.machine === view.fp.machine && x.folder && (tilde(x.folder) === f || tilde(x.folder).startsWith(`${f}/`)));
}

function open(view, name, how) {
  const fp = view.fp;
  const folder = `${fp.dir}/${name}`;
  const args = { name, folder, machine: fp.machine === LOCAL ? "" : fp.machine };
  if (how === "claude") args.argv = fp.claude ?? ["claude"];
  run("space.new", args);
  closeOverlay(props()?.overlay);
}

export function renderFolders(view, t, cx) {
  const fp = view.fp;
  const where = [fp.base, ...fp.path].join("/");
  const names = shown(view);
  const btn = (id, label, tip, action) => h_flex().id(id).flex_none().h(22).px(7).rounded(6).items_center().text_size(11)
    .text_color(t.muted).border_1().border_color(t.border).cursor_pointer().hover((s) => s.bg(t.raised).text_color(t.foreground))
    .tooltip(tip).on_click((_e, cx) => { cx.stop_propagation(); action(cx); }).child(label);
  const row = (name, i) => {
    const folder = `${fp.dir}/${name}`;
    const space = openSpace(view, folder);
    const c = classify(view.config, fp.machine, folder);
    return h_flex().id(`fp-${i}`).h(30).px(8).gap(6).rounded(7).items_center().cursor_pointer()
      .when(i === 0 && Boolean(view.folderFilter.value().trim()), (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .tooltip(space ? `Open: go to ${space.s.name}` : `New space with Claude Code in ${tilde(folder)}`)
      .on_click(() => {
        if (space) { run("space.select", { id: space.id }); closeOverlay(props()?.overlay); }
        else open(view, name, "claude");
      })
      .child(div().flex_1().min_w(0).truncate().text_size(12.8).text_color(t.foreground).child(name))
      .when(c.project !== OTHER, (el) => el.child(div().flex_none().px(4).h(15).rounded(4).text_size(10).text_color(t.accent)
        .border_1().border_color(t.accent).child(c.project)))
      .when(Boolean(space), (el) => el.child(div().flex_none().text_size(10.5).text_color(t.done).child("open")))
      .child(btn(`fp-c-${i}`, "Claude", "New space with Claude Code", () => open(view, name, "claude")))
      .child(btn(`fp-s-${i}`, "Shell", "New space with a shell", () => open(view, name, "shell")))
      .child(btn(`fp-in-${i}`, "›", "Folders inside", (cx) => { fp.path = [...fp.path, name]; view.folderFilter.set_value(""); load(view, cx); }));
  };
  return v_flex().id("fp").size_full().p(6).gap(4).bg(t.popover).text_size(12.8)
    .child(h_flex().h(26).px(6).gap(6).items_center()
      .when(fp.path.length > 0, (el) => el.child(btn("fp-up", "‹", "Up one folder", (cx) => { fp.path = fp.path.slice(0, -1); view.folderFilter.set_value(""); load(view, cx); })))
      .child(div().flex_none().text_size(11.5).font_semibold().text_color(view.mcol(fp.machine)).child(fp.machine === LOCAL ? "This computer" : fp.machine))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(where)))
    .child(Input.new(view.folderFilter).h(30).px(9).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(12.8).text_color(t.foreground))
    .child(v_flex().id("fp-list").flex_1().min_h(0).overflow_y_scrollbar().gap(1)
      .when(fp.state === "loading", (el) => el.child(div().px(8).py(6).text_size(12).text_color(t.dim).child("looking…")))
      .when(fp.state === "missing", (el) => el.child(div().px(8).py(6).text_size(12).text_color(t.dim)
        .child(`${where} is not on ${fp.machine === LOCAL ? "this computer" : fp.machine}. Set it in space-groups.json: "workspaces": { "${fp.machine}": "~/…" }.`)))
      .when(fp.state === "down", (el) => el.child(div().px(8).py(6).text_size(12).text_color(t.blocked).child(`Could not ask ${fp.machine}: ${fp.error}`)))
      .when(fp.state === "ok" && !names.length, (el) => el.child(div().px(8).py(6).text_size(12).text_color(t.dim).child("No folder matches.")))
      .children(fp.state === "ok" ? names.map(row) : []));
}

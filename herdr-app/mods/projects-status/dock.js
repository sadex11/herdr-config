// The icon strip on the right edge (role "dock"): the right panel's tabs (Files, Changes, CI/CD; a tab
// that is shown folds the panel again), then search and keys. Machines and Claude accounts are in the
// status bar only. Dot on CI/CD: red = a PR of the focused repo failed (or the focused branch's CI), amber =
// running.

import { div, svg } from "gpui-kit";
import { v_flex } from "gpui-base";
import { theme, shared, run } from "herdr";
import { panelState, togglePanel } from "./ui.js";

const ICON = (name) => `mods/projects-status/${name}.svg`;

export function renderDock() {
  const t = theme(), p = panelState();
  const ciP = shared("status.ciProject"), ciB = shared("status.ci");
  const dots = {
    ci: ciP?.fail > 0 || ciB?.state === "fail" ? t.blocked : ciP?.run > 0 || ciB?.state === "run" ? t.working : null,
  };
  const icon = (id, label, glyph, on, action, dot) => div().id(`dock-${id}`).relative().w(30).h(30).rounded(7).flex().items_center().justify_center().cursor_pointer()
    .when(on, (e) => e.bg(t.selected ?? t.raised)).hover((s) => s.bg(t.hover))
    .tooltip(label).accessibility_label(label)
    .on_click((_e, cx) => { action(); cx.notify(); })
    .child(svg(ICON(glyph)).size(16).text_color(on ? t.foreground : t.muted))
    .when(Boolean(dot), (e) => e.child(div().absolute().top(4).right(4).w(7).h(7).rounded(4).bg(dot)));
  const tab = (id, label, glyph, key) => icon(id, `${label} (${key})`, glyph, p.shown && p.active === id, () => togglePanel(id), dots[id]);
  return v_flex().id("dock").size_full().pt(6).gap(4).items_center()
    .child(tab("files", "Files", "files", "cmd-shift-e"))
    .child(tab("changes", "Changes", "diff", "cmd-shift-g"))
    .child(tab("ci", "CI/CD", "ci", "cmd-shift-i"))
    .child(div().w(18).h(1).my(4).bg(t.border))
    .child(icon("search", "Search the project (cmd-shift-f)", "search", false, () => run("projects-status.search-text")))
    .child(div().flex_1())
    .child(icon("keys", "Keys (cmd-k)", "keys", false, () => run("app.help")))
    .child(div().h(6));
}

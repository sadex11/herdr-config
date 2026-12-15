// The icon strip on the right edge (role "dock"): the right panel's tabs (Files, Changes, CI/CD; a tab
// that is shown folds the panel again), then the machines popover, the cswap window, search and keys.
// Dots: red = a PR of this project failed (or the focused branch's CI), amber = a machine is busy or
// down, or the active Claude account is near its limit.

import { div, svg } from "gpui-kit";
import { v_flex } from "gpui-base";
import { theme, shared, run, openOverlay } from "herdr";
import { panelState, togglePanel } from "./ui.js";

const ICON = (name) => `mods/projects-status/${name}.svg`;

export function renderDock() {
  const t = theme(), p = panelState();
  const ciP = shared("status.ciProject"), ciB = shared("status.ci");
  const ms = shared("status.machines")?.list ?? [];
  const u = shared("status.usage")?.accounts?.find((a) => a.active);
  const dots = {
    ci: ciP?.fail > 0 || ciB?.state === "fail" ? t.blocked : ciP?.run > 0 || ciB?.state === "run" ? t.working : null,
    machines: ms.some((m) => m.status !== "up" || m.cpu >= 90 || m.mem >= 92) ? t.working : null,
    usage: u && Math.max(u.five?.pct ?? 0, u.seven?.pct ?? 0) >= 85 ? t.working : null,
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
    .child(icon("machines", "Machines (cmd-shift-m)", "machines", false, () => run("projects-status.machines"), dots.machines))
    .child(icon("usage", "Switch Claude account (cmd-shift-u)", "gauge", false, () => run("projects-status.usage"), dots.usage))
    .child(icon("search", "Search the project (cmd-shift-f)", "search", false, () => openOverlay({ mod: "projects-search", kind: "dialog", width: 860, height: 620, props: { mode: "text" } })))
    .child(div().flex_1())
    .child(icon("keys", "Keys (cmd-k)", "keys", false, () => run("app.help")))
    .child(div().h(6));
}

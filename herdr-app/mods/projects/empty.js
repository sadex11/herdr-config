// The empty state of a project with no spaces, drawn in place of the panes (layout block
// "empty-project", props { role: "empty" }, the other child of the "main-stack" stack). The sidebar
// copy picks the child and sets shared("projects.empty") = { project, colour } while it shows.
// It takes the keyboard while shown, so typing does not go to the hidden terminal underneath.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { machines, shared, checking } from "herdr";

export const EMPTY_KEY = "projects.empty";
export const STACK = "main-stack";
export const MAIN = "main";
export const EMPTY = "empty-project";

const LOCAL = "mac";
const letter = (name) => ([...String(name ?? "?")].find((c) => /[\p{L}\p{N}]/u.test(c)) ?? "?").toUpperCase();

export function initEmpty(view, cx) {
  view.emptyHandle = cx.focus_handle();
  view.emptyFocusedFor = null;
  if (checking()) return;
  // Take the keyboard once each time a project's empty state appears (focus() cannot run in render).
  cx.timer.every(300, () => {
    const e = shared(EMPTY_KEY);
    if (!e?.project) { view.emptyFocusedFor = null; return; }
    if (view.emptyFocusedFor === e.project) return;
    view.emptyFocusedFor = e.project;
    view.emptyHandle.focus();
  });
}

export function renderEmpty(view, t) {
  const e = shared(EMPTY_KEY);
  if (!e?.project) return div().size_full().bg(t.background);
  const other = e.project === "Other";
  const ms = machines();
  return v_flex().id("projects-empty").size_full().bg(t.background).items_center().justify_center().gap(14).p(24)
    .when(Boolean(view.emptyHandle), (el) => el.track_focus(view.emptyHandle))
    .child(h_flex().size(44).rounded(12).bg(other ? t.raised : e.colour ?? t.accent).items_center().justify_center()
      .text_size(20).font_bold().text_color(other ? t.muted : "#ffffff").child(other ? "…" : letter(e.project)))
    .child(div().text_size(18).font_semibold().text_color(t.foreground).child(other ? "Other" : e.project))
    .child(div().text_size(13).text_color(t.muted).child(other ? "No spaces outside your projects." : `No spaces in ${e.project} yet.`))
    .child(div().text_size(12).text_color(t.dim).child(other ? "Open one on a machine:" : "Start one on a machine:"))
    .child(h_flex().flex_wrap().justify_center().gap(8)
      .children(ms.map((x) => {
        const name = x.name ?? LOCAL;
        const ready = x.layout === "ready";
        return h_flex().id(`pe-${name}`).h(30).px(12).gap(6).rounded(8).items_center().text_size(12.5)
          .border_1().border_color(`${view.mcol(name)}aa`).bg(`${view.mcol(name)}1f`).text_color(view.mcol(name)).when(!ready, (el) => el.opacity(0.45))
          .when(ready, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => view.newMenu(e.project, name)))
          .tooltip(ready ? (other ? `New space on ${x.name ?? "this computer"}` : `New task or space in ${e.project} on ${x.name ?? "this computer"}`) : `${name} is not reachable`)
          .child(svg("mods/workspace-chrome/plus.svg").size(12))
          .child(x.name ?? "This computer");
      })))
    .child(div().text_size(11.5).text_color(t.dim).child("ctrl-0…9 switches projects"));
}

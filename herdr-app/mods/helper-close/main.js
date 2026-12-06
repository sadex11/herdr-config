// Asked when the × of an agent's pane is clicked (projects-pane), because closing a pane ends
// its terminal.
// - A helper (started by another agent with hc run): Move back hides the pane and keeps it
//   running under its starter in Projects (terminal.park).
// - A session (an agent nobody started): Hide keeps it running and lists it under Hidden in
//   Projects, which remembers its space so a click there opens it again (label
//   projects.space, then terminal.park).
// - A tab of several agents (projects-tabs): Hide does the above for each of them; shells in
//   the tab stay open there. Close completely closes the tab with everything in it.
// Close completely ends it (terminal.kill, or tab.close for a tab). Enter: the keep-running
// choice; Esc: cancel.
// Props: { mode: "helper" | "session", terminal, name, parent?, space? }
//     or { mode: "tab", tab, name, space, shells, items: [{ terminal, parent }] }.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, theme, hc } from "herdr";

export default class HelperClose extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  keep(cx) {
    const p = props();
    if (p.mode === "tab") {
      closeOverlay(p.overlay);
      cx.spawn(async () => {
        for (const item of p.items ?? []) {
          if (!item.parent) { try { await hc(["label", item.terminal, `projects.space=${p.space ?? ""}`]); } catch {} }
          run("terminal.park", { terminal: item.terminal });
        }
      });
      return;
    }
    if (p.mode !== "session") { this.act("terminal.park"); return; }
    // The label goes first, so the Projects list knows where to open it again.
    cx.spawn(async () => {
      try { await hc(["label", p.terminal, `projects.space=${p.space ?? ""}`]); } catch {}
      this.act("terminal.park");
    });
  }

  act(command) {
    const p = props();
    closeOverlay(p.overlay);
    if (!command) return;
    if (p.mode === "tab") run("tab.close", { id: p.tab, confirmed: true });
    else run(command, { terminal: p.terminal });
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const session = p.mode === "session";
    const tab = p.mode === "tab";
    const n = p.items?.length ?? 0;
    const keepLabel = session || tab ? "Hide, keep running" : "Move back";
    const detail = tab
      ? `It holds ${n} agent${n === 1 ? "" : "s"}. Hide keeps ${n === 1 ? "it" : "them"} running: sessions are listed under Hidden in Projects, helpers go back under their starters.${p.shells ? ` ${p.shells === 1 ? "The shell" : `Its ${p.shells} shells`} stay${p.shells === 1 ? "s" : ""} open in the tab.` : " The tab closes."} Close completely closes the tab and ends everything in it.`
      : session
      ? "Hide closes this pane and keeps the session running. It is listed under Hidden in Projects; click it there to open it again. If it is its space's only pane, the space closes too and comes back when you open the session. Close completely ends the session."
      : `It is a helper of ${p.parent ?? "another agent"}. Move back hides this pane and keeps it running under its starter in Projects. Close completely ends it.`;
    const button = (id, label, bg, fg, border, onClick) =>
      h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1().border_color(border).bg(bg).text_color(fg)
        .cursor_pointer().hover((s) => s.opacity(0.88)).on_click(onClick).child(label);
    return v_flex()
      .id("helper-close")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "enter") this.keep(cx);
        else if (e.key === "escape") this.act(null);
        else return;
        cx.stop_propagation();
      })
      .size_full().min_h(0).p(18).gap(12).rounded(8).bg(t.popover).text_size(13)
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child(`Close ${tab ? `tab ${p.name ?? ""}`.trim() : p.name ?? (session ? "session" : "helper")}?`))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(div().flex_1().min_h(0).text_color(t.muted).child(detail))
      .child(h_flex().justify_end().gap(8).text_size(12)
        .child(button("cancel", "Cancel", t.raised, t.foreground, t.input, () => this.act(null)))
        .child(button("kill", "Close completely", t.blocked + "26", t.blocked, t.blocked, () => this.act("terminal.kill")))
        .child(button("keep", keepLabel, t.solid, t.solid_foreground, t.solid, (_e, cx) => this.keep(cx))));
  }
}

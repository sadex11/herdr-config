// The Claude accounts popup (role "accounts"): what a click on the status bar's usage opens. One row per
// cswap account with its 5 h and 7 d use; click a row to switch to it (sessions started after the switch
// use it). "Manage…" opens the full cswap window (usage.js).

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, checking, exec, shared, setShared, props, closeOverlay, run } from "herdr";
import { cswapList, label, level } from "./data.js";
import { tone, meter, button } from "./ui.js";

export function initAccounts(view, cx) {
  view.ac = { data: shared("status.usage") ?? null, busy: null, error: null };
  if (checking()) return;
  cx.spawn(async (cx) => {
    try { const d = await cswapList(); view.ac.data = d; setShared("status.usage", { at: Date.now(), ...d }); }
    catch (e) { view.ac.error = String(e?.message ?? e); }
    cx.notify();
  });
}

function switchTo(view, cx, args) {
  if (view.ac.busy) return;
  view.ac.busy = args.join(" ");
  cx.spawn(async (cx) => {
    try {
      const r = await exec("cswap", args, { timeout: 60000 });
      if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n").pop());
      const d = await cswapList();
      setShared("status.usage", { at: Date.now(), ...d });
      closeOverlay(props()?.overlay);
    } catch (e) { view.ac.error = String(e?.message ?? e); view.ac.busy = null; }
    cx.notify();
  });
}

export function renderAccounts(view) {
  const t = theme(), ac = view.ac;
  const pct = (u) => Math.round(u?.pct ?? 0);
  const colour = (p) => { const c = tone(t, level(p, 70, 90)); return c === t.foreground ? "#57c785" : c; };
  return v_flex().id("ac").size_full().p(10).gap(4).bg(t.popover).text_size(12.5).text_color(t.foreground)
    .child(h_flex().px(4).pb(4).justify_between()
      .child(div().font_semibold().child("Switch Claude account"))
      .child(div().text_size(11).text_color(t.dim).child(ac.busy ? "switching…" : "for new sessions")))
    .children((ac.data?.accounts ?? []).map((a) => h_flex().id(`ac-${a.n}`).gap(8).px(8).py(6).rounded(7).items_center()
      .when(a.active, (e) => e.bg(t.selected ?? t.raised))
      .when(!a.active && !ac.busy, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { switchTo(view, cx, ["switch", String(a.n)]); cx.notify(); }))
      .child(div().w(12).flex_none().text_color(t.accent ?? t.foreground).child(a.active ? "●" : ""))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(h_flex().gap(6).child(div().font_medium().child(`#${a.n} ${label(a)}`))
          .when(a.disabled, (e) => e.child(div().text_size(10.5).text_color(t.dim).child("out of rotation"))))
        .child(h_flex().gap(6).items_center().text_size(11).text_color(t.muted)
          .child(div().w(18).child("5h")).child(meter(t, a.five?.pct, colour(pct(a.five)), 70, 5)).child(div().w(30).child(`${pct(a.five)}%`))
          .child(div().w(18).child("7d")).child(meter(t, a.seven?.pct, colour(pct(a.seven)), 70, 5)).child(div().w(30).child(`${pct(a.seven)}%`))))))
    .when(Boolean(ac.error), (e) => e.child(div().px(4).text_size(11.5).text_color(t.blocked).child(ac.error)))
    .child(div().flex_1())
    .child(h_flex().gap(6).pt(4).justify_end()
      .child(button(t, "ac-best", "Best", (cx) => switchTo(view, cx, ["switch", "--strategy", "best"]), { h: 24, off: !!ac.busy, tip: "The account with the most 5 h / 7 d headroom" }))
      .child(button(t, "ac-manage", "Manage…", () => { closeOverlay(props()?.overlay); run("projects-status.manage"); }, { h: 24, tip: "All cswap commands" })));
}

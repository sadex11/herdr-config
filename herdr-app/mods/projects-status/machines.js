// The machines popover (role "machines"): each machine's CPU, memory and disk now and its last hour
// (Beszel, one point a minute), opened from the status bar or cmd-shift-m.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, checking, shared, props, closeOverlay } from "herdr";
import { Beszel, machineColour, level } from "./data.js";
import { tone, spark, button, openUrl } from "./ui.js";

export function initMachines(view, cx) {
  view.mx = { list: shared("status.machines")?.list ?? [], hist: {}, error: null, loading: true };
  view.beszel = new Beszel();
  if (checking()) return;
  const load = (cx) => cx.spawn(async (cx) => {
    try {
      const list = await view.beszel.systems();
      view.mx.list = list;
      const hs = await Promise.all(list.map((m) => view.beszel.history(m.id).catch(() => [])));
      list.forEach((m, i) => { view.mx.hist[m.id] = hs[i]; });
      view.mx.error = null;
    } catch (e) { view.mx.error = String(e?.message ?? e); }
    view.mx.loading = false;
    cx.notify();
  });
  load(cx);
  cx.timer.every(30000, (cx) => load(cx));
}

const gb = (x) => (x == null ? "?" : x >= 10 ? Math.round(x) : x.toFixed(1));

export function renderMachines(view) {
  const t = theme(), mx = view.mx;
  const web = view.beszel.config?.web; // the hub in the browser, if reader.json has "web"
  return v_flex().id("mx").size_full().p(14).gap(12).bg(t.popover).text_size(12.5).text_color(t.foreground)
    .child(h_flex().justify_between().items_center()
      .child(div().text_size(14).font_semibold().child("Machines"))
      .child(div().text_size(11).text_color(t.dim).child(mx.loading ? "loading…" : "Beszel · last hour")))
    .when(Boolean(mx.error), (el) => el.child(div().text_color(t.blocked).child(mx.error)))
    .child(v_flex().id("mx-list").flex_1().gap(10).overflow_y_scrollbar().children(mx.list.map((m) => {
      const h = mx.hist[m.id] ?? [];
      const last = h[h.length - 1];
      const down = m.status !== "up";
      return v_flex().gap(6).p(10).rounded(8).bg(t.raised ?? t.surface)
        .child(h_flex().gap(8).items_center()
          .child(div().font_semibold().text_color(machineColour(m.machine)).child(m.machine))
          .child(div().text_size(11).text_color(t.dim).child(`${m.system}${m.cores ? ` · ${m.cores} cores` : ""}`))
          .child(div().flex_1())
          .child(div().text_size(11).text_color(down ? t.blocked : t.dim).child(down ? m.status : `disk ${Math.round(m.disk ?? 0)}%`)))
        .when(!down, (el) => el
          .child(h_flex().gap(10).items_center()
            .child(div().w(70).text_color(t.muted).child("CPU"))
            .child(div().w(44).text_color(tone(t, level(m.cpu))).child(`${Math.round(m.cpu ?? 0)}%`))
            .child(spark(t, h.map((x) => x.cpu), t.accent ?? "#7aa7ff", 250, 26)))
          .child(h_flex().gap(10).items_center()
            .child(div().w(70).text_color(t.muted).child("Memory"))
            .child(div().w(44).text_color(tone(t, level(m.mem, 80, 92))).child(`${Math.round(m.mem ?? 0)}%`))
            .child(spark(t, h.map((x) => x.mem), t.working ?? "#e0b341", 250, 26)))
          .when(Boolean(last?.memTotal), (el) => el.child(div().text_size(11).text_color(t.dim).child(`${gb(last.memUsed)} of ${gb(last.memTotal)} GB used`))));
    })))
    .child(h_flex().gap(8).justify_end()
      .child(button(t, "mx-open", "Open Beszel", () => { openUrl(web); closeOverlay(props()?.overlay); }, { off: !web, tip: web }))
      .child(button(t, "mx-close", "Close", () => closeOverlay(props()?.overlay))));
}

// The title bar of a terminal window that ui.js terminalWindow() opens (role "term"): its title and a
// close button that ends the terminal. Dragging the bar moves the window.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, props, run, closeOverlay } from "herdr";
import { button } from "./ui.js";

export function renderTerm() {
  const t = theme(), p = props() ?? {};
  return h_flex().id("term-bar").size_full().px(10).gap(8).items_center().bg(t.chrome ?? t.surface).text_size(12.5)
    .child(div().font_semibold().text_color(t.foreground).truncate().child(p.title ?? "cswap"))
    .child(div().text_size(11).text_color(t.dim).child(p.terminal ?? ""))
    .child(div().flex_1())
    .child(button(t, "term-close", "Close", () => { if (p.terminal) run("terminal.kill", { terminal: p.terminal }); closeOverlay(p.overlay); }, { h: 22 }));
}

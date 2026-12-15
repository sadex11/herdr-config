// Small shared pieces: colours by level, buttons, bars, the right panel, terminal windows.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, layout, hc, openOverlay, exec } from "herdr";

export const tone = (t, lv) => ({ ok: t.foreground, warn: t.working ?? "#e0b341", bad: t.blocked ?? "#e5534b", dim: t.dim }[lv] ?? t.muted);
export const stateColour = (t, s) => ({ ok: "#57c785", fail: t.blocked ?? "#e5534b", run: t.working ?? "#e0b341", manual: t.muted, none: t.dim }[s] ?? t.dim);
export const stateIcon = (s) => ({ ok: "✓", fail: "✕", run: "◌", manual: "▸", none: "·" }[s] ?? "·");

export function findNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) { const f = findNode(c, id); if (f) return f; }
  return null;
}

// The right panel's tabs: children of the "panel-body" stack in the "panel" column.
export function panelState() {
  const root = layout(), panel = findNode(root, "panel"), body = findNode(root, "panel-body");
  return { exists: !!panel, shown: !!panel && !panel.hidden, active: body?.active ?? null, children: (body?.children ?? []).map((c) => c.id) };
}

// Show a tab of the right panel; the same tab again folds the panel.
export function togglePanel(child) {
  const p = panelState();
  if (!p.exists) return false;
  if (p.shown && (p.active === child || !child)) { run("layout.hide", { id: "panel" }); return true; }
  if (child && p.children.includes(child)) run("layout.select", { stack: "panel-body", child });
  run("layout.show", { id: "panel" });
  return true;
}

export const button = (t, id, text, action, opts = {}) => h_flex().id(id).h(opts.h ?? 26).px(opts.px ?? 9).gap(5).rounded(6).items_center()
  .text_size(opts.size ?? 12).flex_none()
  .when(!opts.primary, (el) => el.border_1().border_color(opts.danger ? t.blocked : t.border).text_color(opts.off ? t.dim : opts.danger ? t.blocked : t.foreground))
  .when(Boolean(opts.primary), (el) => el.bg(t.solid ?? t.accent).text_color(t.solid_foreground ?? "#fff").font_semibold())
  .when(Boolean(opts.off), (el) => el.opacity(0.5))
  .when(!opts.off, (el) => el.cursor_pointer().hover((s) => s.bg(opts.primary ? (t.accent ?? t.hover) : t.hover)).on_click((e, cx) => { cx.stop_propagation?.(); action(cx, e); cx.notify(); }))
  .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
  .when(Boolean(opts.tip), (el) => el.tooltip(opts.tip))
  .child(text);

// A horizontal meter: pct 0..100.
export const meter = (t, pct, colour, w = 120, h = 6) => div().w(w).h(h).rounded(h / 2).bg(t.raised ?? t.border).flex_none()
  .child(div().h(h).rounded(h / 2).bg(colour).w(Math.max(0, Math.min(100, pct ?? 0)) / 100 * w));

// A tiny bar chart: values 0..100, oldest first.
export const spark = (t, values, colour, w = 180, h = 28) => {
  const n = Math.max(1, values.length), bw = Math.max(1, w / n - 0.5);
  return h_flex().w(w).h(h).items_end().gap(0.5).flex_none().children(values.map((v) =>
    div().w(bw).h(Math.max(1, Math.min(100, v) / 100 * h)).bg(colour).opacity(0.85)));
};

// Runs a command on this computer in a terminal of its own, shown in a floating window with a title bar
// (role "term"). The terminal waits for Enter at the end, so its output can be read; it is removed then.
export async function terminalWindow(title, script, key = "projects-status-term") {
  const name = `st-${Date.now().toString(36).slice(-6)}`;
  const r = await hc(["run", "--json", "--bg", "--no-parent", "--rm", "--name", name, "--", "sh", "-lc",
    `${script}; printf '\\n\\033[2m[finished: press Enter to close]\\033[0m'; read _`]);
  const address = JSON.parse(r.stdout || "{}").address;
  if (!address) throw new Error((r.stderr || "hc run failed").trim());
  openOverlay({
    kind: "window", key, width: 860, height: 480,
    layout: { type: "column", children: [
      { type: "block", size: { px: 32 }, content: { mod: "projects-status", props: { role: "term", title, terminal: address } } },
      { type: "block", content: { terminal: address } },
    ] },
  });
  return address;
}

export const openUrl = (url) => url && exec("open", [url]);

// 'single quotes' for sh.
export const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

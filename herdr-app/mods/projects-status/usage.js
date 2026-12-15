// The cswap window (role "usage"): every managed Claude account with its 5 h / 7 d / per-model use and
// spend, and cswap's commands: switch (one account, best, next available), disable/enable, alias,
// threshold, priority, map the focused folder, run Claude as an account here, Remote Control, Claude
// Desktop, sign in again, add, remove, mappings, config, export/import, upgrade and the cswap dashboard.
// Commands that ask questions (sign-in, remove, upgrade, ...) run in a terminal window of their own.

import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { theme, checking, exec, run, focused, spaces, setShared, shared, props, closeOverlay, home } from "herdr";
import { cswapList, cswapExtras, label, level, LOCAL } from "./data.js";
import { tone, meter, button, terminalWindow, q } from "./ui.js";

export function initUsage(view, cx) {
  const cached = shared("status.usage");
  view.us = { data: cached ?? null, extras: null, message: null, error: null, busy: false, prompt: null, show: null, text: {}, confirm: null };
  view.usInput = InputState.new({ placeholder: "" });
  view.usInput.on("submit", (_e, cx) => submitPrompt(view, cx));
  if (checking()) return;
  setShared("status.usageOpen", true);
  reload(view, cx);
  cx.timer.every(30000, (cx) => reload(view, cx));
}

export function releaseUsage(view) {
  view.usInput?.release();
  if (!checking()) setShared("status.usageOpen", false);
}

function reload(view, cx) {
  cx.spawn(async (cx) => {
    try {
      const [data, extras] = await Promise.all([cswapList(), cswapExtras().catch(() => null)]);
      view.us.data = data;
      if (extras) view.us.extras = extras;
      view.us.error = null;
      setShared("status.usage", { at: Date.now(), ...data });
    } catch (e) { view.us.error = String(e?.message ?? e); }
    cx.notify();
  });
}

const lastLine = (r) => ((r.stdout + "\n" + r.stderr).split("\n").map((l) => l.trim()).filter((l) => l && !/newer version of claude-swap/i.test(l)).pop() ?? "");

function cswap(view, cx, args, done) {
  if (view.us.busy) return;
  view.us.busy = true;
  view.us.message = `cswap ${args.join(" ")}…`;
  cx.spawn(async (cx) => {
    try {
      const r = await exec("cswap", args, { timeout: 60000 });
      view.us.message = (r.code === 0 ? "" : "Failed: ") + (lastLine(r) || (r.code === 0 ? "done" : `exit ${r.code}`));
      if (done) done(r);
    } catch (e) { view.us.message = `Failed: ${e?.message ?? e}`; }
    view.us.busy = false;
    reload(view, cx);
    cx.notify();
  });
}

function inTerminal(view, cx, title, args) {
  cx.spawn(async (cx) => {
    try { await terminalWindow(title, `cswap ${args.map(q).join(" ")}`); view.us.message = `${title}: in its own window`; }
    catch (e) { view.us.message = `Failed: ${e?.message ?? e}`; }
    cx.notify();
  });
}

function ask(view, title, placeholder, value, toArgs) {
  view.us.prompt = { title: placeholder ? `${title} · e.g. ${placeholder}` : title, toArgs };
  view.usInput.set_value(value == null ? "" : String(value));
  view.usInput.focus();
}

function submitPrompt(view, cx) {
  const p = view.us.prompt;
  if (!p) return;
  const v = view.usInput.value().trim();
  const args = p.toArgs(v);
  view.us.prompt = null;
  if (args?.term) inTerminal(view, cx, args.term, args.args);
  else if (args) cswap(view, cx, args);
}

function localFolder() {
  const f = focused();
  const space = spaces().find((s) => s.id === f?.space);
  return f?.cwd && !space?.machine ? f.cwd : null;
}

function showText(view, cx, what, args) {
  view.us.show = view.us.show === what ? null : what;
  if (!view.us.show) return;
  view.us.text[what] = "loading…";
  cx.spawn(async (cx) => {
    const r = await exec("cswap", args, { timeout: 20000 }).catch((e) => ({ stdout: "", stderr: String(e) }));
    view.us.text[what] = (r.stdout + r.stderr).split("\n").filter((l) => !/newer version of claude-swap/i.test(l)).join("\n").trim();
    cx.notify();
  });
}

const until = (iso) => {
  if (!iso) return null;
  const d = (Date.parse(iso) - Date.now()) / 86400000;
  return d < 0 ? "expired" : d < 1 ? `${Math.round(d * 24)} h` : `${Math.round(d)} d`;
};

export function renderUsage(view, cx) {
  const t = theme(), us = view.us, data = us.data, ex = us.extras;
  const folder = localFolder();
  const bar = (name, u, warnAt) => !u ? null : h_flex().gap(8).items_center()
    .child(div().w(56).text_color(t.muted).child(name))
    .child(meter(t, u.pct, tone(t, level(u.pct, warnAt ?? 70, 90)) === t.foreground ? "#57c785" : tone(t, level(u.pct, warnAt ?? 70, 90)), 200, 6))
    .child(div().w(40).text_color(t.foreground).child(`${Math.round(u.pct ?? 0)}%`))
    .child(div().text_size(11).text_color(t.dim).child(u.countdown ? `resets in ${u.countdown}` : ""))
    .when(u.aheadOfPace === true, (el) => el.child(div().text_size(11).text_color(t.working).child("ahead of pace")));
  const account = (a) => {
    const n = String(a.n);
    const pr = ex?.priority?.[a.n];
    const thr = a.threshold ?? ex?.threshold;
    const confirming = us.confirm === `rm-${n}`;
    return v_flex().gap(6).p(10).rounded(8).bg(a.active ? (t.selected ?? t.raised) : (t.raised ?? t.surface))
      .border_1().border_color(a.active ? (t.accent ?? t.border) : t.border)
      .child(h_flex().gap(8).items_center()
        .child(div().font_semibold().child(`#${a.n} ${label(a)}`))
        .child(div().text_size(11).text_color(t.dim).truncate().child([a.email, a.org, a.plan].filter(Boolean).join(" · ")))
        .child(div().flex_1())
        .when(a.active, (el) => el.child(div().text_size(11).px(6).rounded(4).bg(t.accent ?? "#7aa7ff").text_color(t.accent_foreground ?? "#fff").child("active")))
        .when(a.disabled, (el) => el.child(div().text_size(11).px(6).rounded(4).border_1().border_color(t.border).text_color(t.dim).child("out of rotation"))))
      .child(bar("5 h", a.five, thr ? thr - 20 : 70))
      .child(bar("7 d", a.seven, 70))
      .children((a.scoped ?? []).map((s) => bar(s.name, s, 70)))
      .when(Boolean(a.spend), (el) => el.child(h_flex().gap(8).child(div().w(56).text_color(t.muted).child("spend"))
        .child(div().text_color(t.foreground).child(`${a.spend.used?.toFixed?.(2) ?? a.spend.used} / ${a.spend.limit} ${a.spend.currency ?? ""}`))))
      .child(div().text_size(11).text_color(t.dim).child([
        a.loginExpires && `login ${until(a.loginExpires)}`, a.ageSec != null && `usage ${Math.round(a.ageSec)} s old`,
        thr != null && `switch away at ${thr}%${a.threshold != null ? " (own)" : ""}`, pr != null && `priority ${pr}`, a.status !== "ok" && a.status,
      ].filter(Boolean).join(" · ")))
      .child(h_flex().flex_wrap().gap(5)
        .child(button(t, `u-sw-${n}`, "Switch to", (cx) => cswap(view, cx, ["switch", n]), { off: a.active || us.busy, primary: !a.active, tip: "Sessions started after this use the account" }))
        .child(button(t, `u-dis-${n}`, a.disabled ? "Enable" : "Disable", (cx) => cswap(view, cx, [a.disabled ? "enable" : "disable", n]), { off: us.busy, tip: a.disabled ? "Back into auto-rotation" : "Hold out of auto-rotation (still switchable by hand)" }))
        .child(button(t, `u-al-${n}`, "Alias…", () => ask(view, `Alias of #${n} (empty removes it)`, "short name", a.alias, (v) => v ? ["alias", n, v] : ["alias", n, "--unset"])))
        .child(button(t, `u-th-${n}`, "Threshold…", () => ask(view, `Switch-away % for #${n} (empty: global default)`, "e.g. 90", a.threshold, (v) => v ? ["threshold", n, v.replace("%", "")] : ["threshold", n, "--unset"])))
        .child(button(t, `u-pr-${n}`, "Priority…", () => ask(view, `Priority of #${n} (higher first, default 0)`, "0", pr, (v) => ["priority", n, v || "0"])))
        .child(button(t, `u-map-${n}`, "Map folder", (cx) => cswap(view, cx, ["map", n, folder]), { off: !folder || us.busy, tip: folder ? `cswap run in ${folder} uses #${n}` : "Focus a terminal on this computer first" }))
        .child(button(t, `u-run-${n}`, "Run Claude here", () => { run("tab.new", { name: `claude #${n}`, folder, argv: ["cswap", "run", n] }); closeOverlay(props()?.overlay); }, { off: !folder, tip: folder ? `New tab in ${folder}: Claude Code as #${n}, this tab only` : "Focus a terminal on this computer first" }))
        .child(button(t, `u-rc-${n}`, "Remote Control", (cx) => inTerminal(view, cx, `Remote Control as #${n}`, ["rc", n])))
        .child(button(t, `u-dt-${n}`, "Desktop", (cx) => cswap(view, cx, ["desktop", n]), { tip: "Claude Desktop window for this account" }))
        .child(button(t, `u-li-${n}`, "Sign in again", (cx) => inTerminal(view, cx, `Sign in again as #${n}`, ["login", n])))
        .child(button(t, `u-rm-${n}`, confirming ? "Really remove?" : "Remove", (cx) => {
          if (!confirming) { us.confirm = `rm-${n}`; cx.timer.after(4000, (cx) => { if (us.confirm === `rm-${n}`) { us.confirm = null; cx.notify(); } }); return; }
          us.confirm = null; inTerminal(view, cx, `Remove #${n}`, ["remove", n]);
        }, { danger: true })));
  };

  return v_flex().id("us").size_full().p(14).gap(10).bg(t.popover).text_size(12.5).text_color(t.foreground)
    .child(h_flex().gap(8).items_center()
      .child(div().text_size(15).font_semibold().child("Claude accounts"))
      .child(div().text_size(11).text_color(t.dim).child([ex?.menubar === false ? "menu bar app not running" : ex?.menubar && "menu bar app running", ex?.auto && `auto-switch ${ex.auto}`, ex?.threshold != null && `default threshold ${ex.threshold}%`].filter(Boolean).join(" · ")))
      .child(div().flex_1())
      .child(button(t, "u-reload", "Refresh", (cx) => reload(view, cx)))
      .child(button(t, "u-close", "Close", () => closeOverlay(props()?.overlay))))
    .when(Boolean(us.prompt), (el) => el.child(v_flex().gap(6).p(10).rounded(8).border_1().border_color(t.accent ?? t.border)
      .child(div().text_color(t.muted).child(us.prompt.title))
      .child(h_flex().gap(6)
        .child(Input.new(view.usInput).flex_1().h(28).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground))
        .child(button(t, "u-p-ok", "Save", (cx) => submitPrompt(view, cx), { primary: true }))
        .child(button(t, "u-p-no", "Cancel", () => { us.prompt = null; })))))
    .when(Boolean(us.error), (el) => el.child(div().text_color(t.blocked).child(us.error)))
    .child(v_flex().id("us-list").flex_1().gap(8).overflow_y_scrollbar()
      .children((data?.accounts ?? []).map(account))
      .when(!data && !us.error, (el) => el.child(div().text_color(t.dim).child("loading…")))
      .when(Boolean(us.show), (el) => el.child(div().p(10).rounded(8).bg(t.background).text_size(11.5).font_family("JetBrains Mono").text_color(t.muted)
        .child(us.text[us.show] ?? ""))))
    .child(h_flex().flex_wrap().gap(5)
      .child(button(t, "u-best", "Switch to best", (cx) => cswap(view, cx, ["switch", "--strategy", "best"]), { off: us.busy, tip: "Most 5 h / 7 d headroom" }))
      .child(button(t, "u-next", "Next available", (cx) => cswap(view, cx, ["switch", "--strategy", "next-available"]), { off: us.busy }))
      .child(button(t, "u-add", "Add current login", (cx) => inTerminal(view, cx, "Add the account Claude Code is signed in as", ["add"])))
      .child(button(t, "u-login", "Sign in another", (cx) => inTerminal(view, cx, "Sign in to another account", ["login"])))
      .child(button(t, "u-maps", us.show === "maps" ? "Hide mappings" : "Mappings", (cx) => showText(view, cx, "maps", ["map"])))
      .child(button(t, "u-unmap", "Unmap folder", (cx) => cswap(view, cx, ["unmap", folder]), { off: !folder || us.busy, tip: folder ?? "Focus a terminal on this computer first" }))
      .child(button(t, "u-config", us.show === "config" ? "Hide config" : "Config", (cx) => showText(view, cx, "config", ["config"])))
      .child(button(t, "u-set", "Set config…", () => ask(view, "cswap config: KEY VALUE (e.g. autoswitch.threshold 90)", "key value", "", (v) => { const [k, ...rest] = v.split(/\s+/); return k && rest.length ? ["config", "set", k, rest.join(" ")] : null; })))
      .child(button(t, "u-export", "Export…", () => ask(view, "Export accounts to (path on this computer)", "~/cswap-accounts.json", "", (v) => (v ? { term: "Export accounts", args: ["export", v.replace(/^~\//, `${home()}/`)] } : null))))
      .child(button(t, "u-import", "Import…", () => ask(view, "Import accounts from (path on this computer)", "~/cswap-accounts.json", "", (v) => (v ? { term: "Import accounts", args: ["import", v.replace(/^~\//, `${home()}/`)] } : null))))
      .child(button(t, "u-upgrade", "Upgrade cswap", (cx) => inTerminal(view, cx, "Upgrade claude-swap", ["upgrade"])))
      .child(button(t, "u-tui", "cswap dashboard", (cx) => inTerminal(view, cx, "cswap dashboard", ["tui"]), { tip: "Everything else cswap does" })))
    .when(Boolean(us.message), (el) => el.child(div().text_size(11.5).text_color(us.message.startsWith("Failed") ? t.blocked : t.muted).truncate().child(us.message)));
}

// Brave: the browser tabs you have open in Brave (the real one: its logins, cookies, bookmarks
// and extensions, nothing copied), an address field that opens a page in Brave, and a
// side-by-side button that places Brave next to Herdr's window.
//
// Herdr cannot embed a web view, so this drives Brave through its own AppleScript interface;
// nothing is read from or written to Brave's profile. The tab list refreshes every few seconds
// while the window is in front, and only when Brave is running (it is never started to be
// listed). Cmd-click on a URL in a terminal goes through link.js.
// Open as a tab or a split from the command palette ("Brave: ...").

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, theme, window, checking } from "herdr";

const US = "\u001f";
const APP = "Brave Browser";

const LIST = `
if application "${APP}" is not running then return "NOTRUNNING"
tell application "${APP}"
  if (count of windows) is 0 then return ""
  set us to character id 31
  set out to ""
  repeat with w in windows
    set wid to id of w
    set ai to active tab index of w
    set i to 0
    repeat with t in tabs of w
      set i to i + 1
      set act to "0"
      if i is ai then set act to "1"
      set out to out & wid & us & i & us & act & us & (title of t) & us & (URL of t) & linefeed
    end repeat
  end repeat
  return out
end tell`;

const osa = (script) => exec("osascript", ["-e", script], { timeout: 15000 });
const int = (n) => String(Math.trunc(Number(n)));

// What the address field means: a web address as typed, a bare host or address with a scheme
// added, anything else a Brave search. Only http and https are opened.
export function toUrl(text) {
  const s = (text ?? "").trim();
  if (!s) return null;
  if (/^https?:\/\/\S+$/i.test(s)) return s;
  if (/^(localhost|127\.0\.0\.1|\[::1\]|\d{1,3}(\.\d{1,3}){3})(:\d+)?([/?#]\S*)?$/i.test(s)) return `http://${s}`;
  if (/^[^\s/:@]+\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(s)) return `https://${s}`;
  return `https://search.brave.com/search?q=${encodeURIComponent(s)}`;
}

const host = (url) => { try { return new URL(url).host; } catch { return url; } };

export default class BraveView extends View {
  init(_props, cx) {
    this.tabs = [];
    this.state = "loading"; // loading | ready | off | error
    this.note = null;
    this.busy = false;
    this.text = "";
    this.input = InputState.new({ value: "", placeholder: "Address or search, Enter opens it in Brave" });
    this.input.on("change", (_e, cx) => { this.text = this.input.value(); cx.notify(); });
    this.input.on("submit", (_e, cx) => this.open(cx));
    this.focused = false;
    this.input.on("focus", (_e, cx) => { this.focused = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.focused = false; cx.notify(); });
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(4000, (cx) => { if (window()?.visible) this.refresh(cx); });
  }

  refresh(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const r = await osa(LIST);
        if (r.code !== 0) {
          this.state = "error";
          this.note = /not allowed|-1743/.test(r.stderr) ? "Allow Herdr to control Brave: System Settings > Privacy & Security > Automation." : (r.stderr || "Could not read Brave's tabs.").trim().slice(0, 200);
        } else if (r.stdout.trim() === "NOTRUNNING") {
          this.state = "off"; this.tabs = [];
        } else {
          this.state = "ready";
          this.tabs = r.stdout.split("\n").filter(Boolean).map((line) => {
            const [wid, idx, act, title, url] = line.split(US);
            return { wid: Number(wid), idx: Number(idx), active: act === "1", title: title || url, url: url ?? "" };
          });
          if (this.note && !/^Allow|Could not/.test(this.note)) this.note = null;
        }
      } catch (e) {
        this.state = "error"; this.note = String(e.message ?? e).slice(0, 200);
      }
      this.busy = false;
      cx.notify();
    });
  }

  say(text, cx) { this.note = text; cx.notify(); }

  focusTab(tab, cx) {
    cx.spawn(async (cx) => {
      await osa(`tell application "${APP}"
  set w to window id ${int(tab.wid)}
  set active tab index of w to ${int(tab.idx)}
  set index of w to 1
  activate
end tell`);
      this.refresh(cx);
    });
  }

  closeTab(tab, cx) {
    cx.spawn(async (cx) => {
      await osa(`tell application "${APP}" to close tab ${int(tab.idx)} of window id ${int(tab.wid)}`);
      this.refresh(cx);
    });
  }

  open(cx) {
    const url = toUrl(this.text);
    if (!url) return;
    this.input.set_value("");
    this.text = "";
    cx.spawn(async (cx) => {
      const r = await exec("open", ["-a", APP, url]);
      if (r.code !== 0) this.say((r.stderr || "Could not open Brave.").trim().slice(0, 200), cx);
      this.refresh(cx);
    });
  }

  newTab(cx) {
    cx.spawn(async (cx) => {
      await osa(`tell application "${APP}"
  activate
  if (count of windows) is 0 then make new window
  tell front window to make new tab at end of tabs
end tell`);
      this.refresh(cx);
    });
  }

  // Brave on the right 40% of the screen, over the free height of its own window; Herdr's window
  // on the left 60% when the app is allowed to move windows (Accessibility), else left as it is.
  sideBySide(cx) {
    cx.spawn(async (cx) => {
      try {
        const scr = await osa(`tell application "Finder" to get bounds of window of desktop`);
        const win = await osa(`if application "${APP}" is not running then
  tell application "${APP}" to activate
  delay 1
end if
tell application "${APP}"
  if (count of windows) is 0 then make new window
  return bounds of front window
end tell`);
        const [, , W] = scr.stdout.split(",").map((n) => parseInt(n, 10));
        const [, y1, , y2] = win.stdout.split(",").map((n) => parseInt(n, 10));
        if (!W || Number.isNaN(y1) || Number.isNaN(y2)) throw new Error("Could not read the screen size.");
        const x = Math.round(W * 0.6);
        await osa(`tell application "${APP}"
  set bounds of front window to {${x}, ${y1}, ${W}, ${y2}}
  activate
end tell`);
        const m = await osa(`tell application "System Events" to tell (first process whose bundle identifier is "dev.herdr.app")
  set position of window 1 to {0, ${y1}}
  set size of window 1 to {${x}, ${y2 - y1}}
end tell`);
        this.note = m.code === 0 ? null : "Brave is on the right. To fit Herdr's window on the left too, allow Herdr Core in System Settings > Privacy & Security > Accessibility.";
      } catch (e) {
        this.note = String(e.message ?? e).slice(0, 200);
      }
      cx.notify();
    });
  }

  button(t, id, label, onClick) {
    return h_flex().id(id).h(26).px(9).items_center().rounded(7).bg(t.raised).text_size(12).text_color(t.foreground)
      .cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => onClick(cx)).child(label);
  }

  row(t, tab) {
    return h_flex().id(`brave-${tab.wid}-${tab.idx}`).h(34).px(8).gap(8).rounded(7).flex_none().items_center()
      .when(tab.active, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).cursor_pointer()
      .tooltip(`${tab.title}\n${tab.url}`)
      .on_click((_e, cx) => this.focusTab(tab, cx))
      .child(div().size(6).rounded(3).flex_none().bg(tab.active ? t.accent : t.dim).opacity(tab.active ? 1 : 0.4))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(12.5).text_color(tab.active ? t.foreground : t.muted).child(tab.title))
        .child(div().truncate().text_size(10.5).text_color(t.dim).child(host(tab.url))))
      .child(div().id(`brave-x-${tab.wid}-${tab.idx}`).px(5).py(2).rounded(4).flex_none().text_color(t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Close this tab in Brave")
        .on_click((_e, cx) => { cx.stop_propagation(); this.closeTab(tab, cx); }).child("×"));
  }

  render() {
    const t = theme();
    const windows = [...new Set(this.tabs.map((x) => x.wid))];
    const rows = windows.flatMap((wid, i) => [
      ...(windows.length > 1 ? [div().mt(i ? 6 : 0).h(22).px(8).flex_none().text_size(11).text_color(t.dim).child(`Window ${i + 1}`)] : []),
      ...this.tabs.filter((x) => x.wid === wid).map((x) => this.row(t, x)),
    ]);
    const empty = this.state === "off" ? "Brave is not running."
      : this.state === "loading" ? "Reading Brave's tabs…"
      : this.state === "ready" && !this.tabs.length ? "Brave has no window open." : null;
    return v_flex().id("brave").size_full().min_h(0).p(12).gap(10).bg(t.background).text_color(t.foreground).text_size(13)
      .child(h_flex().items_center().gap(8)
        .child(div().flex_1().text_size(14).font_semibold().child("Brave"))
        .child(this.button(t, "brave-new", "New tab", (cx) => this.newTab(cx)))
        .child(this.button(t, "brave-side", "Side by side", (cx) => this.sideBySide(cx)))
        .child(this.button(t, "brave-open", "Open Brave", (cx) => cx.spawn(async () => { await exec("open", ["-a", APP]); }))))
      .child(Input.new(this.input).h(34).px(10).rounded(9).border_1().border_color(this.focused ? t.accent : t.input).bg(t.surface ?? t.background).text_size(12.8).text_color(t.foreground))
      .when(Boolean(this.note), (el) => el.child(div().text_size(11.5).line_height("17px").text_color(t.blocked).child(this.note)))
      .when(Boolean(empty), (el) => el.child(div().px(4).text_size(12).text_color(t.dim).child(empty)))
      .child(v_flex().id("brave-list").flex_1().min_h(0).overflow_y_scrollbar().mode("hover").children(rows));
  }
}

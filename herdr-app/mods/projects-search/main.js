// Search the project (DS-25): find files by name (cmd-shift-o) or lines of text (cmd-shift-f) in the
// folders of this space, of the project shown, or of every project, on every machine they are on.
// Results stream in per folder. Enter opens the file beside the focused pane in a read-only viewer
// (this mod with props { role: "view", file, machine, line }); cmd-Enter pastes path:line at the
// focused terminal's prompt (without Enter), for an agent; rows can also be dragged onto a terminal.
//
// Opened as a dialog with props { mode: "files" | "text" } (projects-status dock, keys, palette).

import { View, div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, EditorState, Editor } from "gpui-base";
import { theme, props, checking, spaces, focused, shared, run, exec, closeOverlay, readTextFile, settings } from "herdr";
import { findIn, on } from "./find.js";

const LOCAL = "mac";
const MACHINE_COLOURS = { [LOCAL]: "#23a0bd", "dev-vm": "#e17619", pi: "#e0b83a" };
const mcol = (m) => MACHINE_COLOURS[m] ?? "#7c96b1";
const tilde = (p) => p.replace(/^\/(Users|home)\/[^/]+/, "~");

export default class Search extends View {
  init(p, cx) {
    const pr = props() ?? p ?? {};
    this.role = pr.role === "view" ? "view" : "search";
    if (this.role === "view") return this.initView(pr, cx);
    this.mode = pr.mode === "files" ? "files" : "text";
    this.scope = shared("projects.crumb")?.places?.length ? "project" : "space";
    this.off = new Set();
    this.results = new Map();
    this.sel = 0;
    this.seq = 0;
    this.target = focused()?.terminal ?? null;
    this.input = InputState.new({ placeholder: this.placeholder() });
    this.input.on("change", (_e, cx) => this.schedule(cx));
    this.input.focus();
  }

  placeholder() { return this.mode === "files" ? "File name (part of its path)" : "Text in the files (case matches when you type a capital)"; }

  // Where to look: { machine, folder }, without folders inside another one on the same machine.
  places() {
    const f = focused();
    let list;
    if (this.scope === "space") {
      const space = spaces().find((s) => s.id === f?.space);
      list = f?.cwd ? [{ machine: space?.machine ?? LOCAL, folder: f.cwd }] : [];
    } else if (this.scope === "project") list = (shared("projects.crumb")?.places ?? []).map((x) => ({ machine: x.machine ?? LOCAL, folder: x.folder }));
    else list = spaces().filter((s) => s.folder).map((s) => ({ machine: s.machine ?? LOCAL, folder: s.folder }));
    const uniq = [...new Map(list.filter((x) => x.folder).map((x) => [`${x.machine}:${x.folder.replace(/\/+$/, "")}`, { ...x, folder: x.folder.replace(/\/+$/, "") }])).values()];
    return uniq.filter((x) => !uniq.some((y) => y !== x && y.machine === x.machine && x.folder.startsWith(`${y.folder}/`)));
  }

  schedule(cx) {
    const seq = ++this.seq;
    cx.timer.after(220, (cx) => { if (seq === this.seq) this.search(cx); });
  }

  search(cx) {
    const q = this.input.value().trim();
    const seq = ++this.seq;
    this.results = new Map();
    this.sel = 0;
    if (q.length < (this.mode === "files" ? 1 : 2) || checking()) { cx.notify(); return; }
    for (const place of this.places()) {
      if (this.off.has(place.machine)) continue;
      const key = `${place.machine}:${place.folder}`;
      this.results.set(key, { place, items: [], loading: true, error: null });
      cx.spawn(async (cx) => {
        let entry;
        try { entry = { place, items: await findIn(place, q, this.mode, 200), loading: false, error: null }; }
        catch (e) { entry = { place, items: [], loading: false, error: String(e?.message ?? e) }; }
        if (seq !== this.seq) return;
        this.results.set(key, entry);
        cx.notify();
      });
    }
    cx.notify();
  }

  flat() { return [...this.results.values()].flatMap((r) => r.items.map((it) => ({ ...it, machine: r.place.machine }))); }

  open(it) {
    closeOverlay(props()?.overlay);
    run("pane.split", { direction: "right", mod: "projects-search", props: { role: "view", file: it.path, machine: it.machine, line: it.line ?? null } });
  }

  paste(it, cx) {
    const text = `${it.path}${it.line ? `:${it.line}` : ""}`;
    cx.spawn(async () => {
      await exec("sh", ["-c", 'printf %s "$1" | pbcopy', "sh", text]);
      closeOverlay(props()?.overlay);
      if (this.target) run("pane.focus", { terminal: this.target });
      run("terminal.paste");
    });
  }

  key(e, cx) {
    const items = this.flat();
    if (e.key === "down" || e.key === "up") {
      this.sel = Math.max(0, Math.min(items.length - 1, this.sel + (e.key === "down" ? 1 : -1)));
      cx.stop_propagation(); cx.notify();
    } else if (e.key === "enter" && items[this.sel]) {
      cx.stop_propagation();
      if (e.modifiers?.platform) this.paste(items[this.sel], cx); else this.open(items[this.sel]);
    } else if (e.key === "tab") {
      this.setMode(this.mode === "files" ? "text" : "files", cx); cx.stop_propagation();
    }
  }

  setMode(mode, cx) { this.mode = mode; this.search(cx); }

  render(cx) {
    const t = theme();
    if (this.role === "view") return this.renderView(t);
    const places = this.places();
    const machinesHere = [...new Set(places.map((p) => p.machine))];
    const items = this.flat();
    const loading = [...this.results.values()].some((r) => r.loading);
    const q = this.input.value().trim();
    const chip = (id, label, on, action, colour) => h_flex().id(id).h(24).px(8).rounded(6).items_center().cursor_pointer().text_size(12)
      .border_1().border_color(on ? (colour ?? t.accent) : t.border).text_color(on ? (colour ?? t.foreground) : t.dim)
      .when(on && !colour, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).on_click((_e, cx) => { action(); this.search(cx); }).child(label);
    const tab = (m, label, keyName) => h_flex().id(`s-tab-${m}`).h(30).px(12).gap(6).items_center().cursor_pointer().text_size(13)
      .border_b_2().border_color(this.mode === m ? t.accent : t.popover).text_color(this.mode === m ? t.foreground : t.muted)
      .on_click((_e, cx) => this.setMode(m, cx)).child(label).child(div().text_size(11).text_color(t.dim).child(keyName));
    let i = -1;
    const mark = (text) => {
      if (!q || this.mode !== "text") return [text];
      const at = (/[A-Z]/.test(q) ? text : text.toLowerCase()).indexOf(/[A-Z]/.test(q) ? q : q.toLowerCase());
      if (at < 0) return [text];
      return [text.slice(0, at), div().bg("#5b4a12").text_color("#ffe08a").child(text.slice(at, at + q.length)), text.slice(at + q.length)];
    };
    const groups = [...this.results.values()].map((r) => v_flex()
      .child(h_flex().px(14).py(5).gap(8).items_center().text_size(11.5)
        .child(div().text_color(mcol(r.place.machine)).child(r.place.machine))
        .child(div().text_color(t.muted).truncate().child(tilde(r.place.folder)))
        .child(div().flex_1())
        .child(div().text_color(t.dim).child(r.loading ? "…" : r.error ? "error" : `${r.items.length}${r.items.length >= 200 ? "+" : ""}`)))
      .children(r.items.map((it) => {
        i++;
        const n = i, picked = n === this.sel, parts = it.rel.split("/"), name = parts.pop();
        return h_flex().id(`s-r-${n}`).px(14).py(3).gap(10).items_center().cursor_pointer().when(picked, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
          .drag_paths([it.path], { on: on(it.machine) ?? null })
          .on_click((e, cx) => { this.sel = n; if (e.modifiers?.platform) this.paste({ ...it, machine: r.place.machine }, cx); else this.open({ ...it, machine: r.place.machine }); })
          .child(div().w(this.mode === "text" ? 220 : 400).flex_none().min_w(0).truncate().text_size(12.5)
            .child(h_flex().min_w(0).child(div().flex_none().text_color(t.foreground).child(name)).child(div().pl(6).min_w(0).truncate().text_color(t.dim).child(parts.join("/")))))
          .when(this.mode === "text", (e) => e
            .child(div().w(44).flex_none().text_right().text_size(11.5).text_color(t.dim).child(String(it.line)))
            .child(h_flex().flex_1().min_w(0).truncate().font_family(settings().font_family ?? "JetBrains Mono").text_size(12).text_color(t.muted)
              .children(mark(it.text.trim().slice(0, 300)))));
      }))
      .when(Boolean(r.error), (e) => e.child(div().px(14).text_size(11.5).text_color(t.blocked).child(r.error))));
    return v_flex().id("search").size_full().bg(t.popover).text_color(t.foreground).on_key_down((e, cx) => this.key(e, cx))
      .child(h_flex().px(12).pt(8).child(tab("files", "Files", "⌘⇧O")).child(tab("text", "Text", "⌘⇧F")))
      .child(h_flex().mx(12).my(10).h(38).px(12).gap(8).items_center().rounded(8).border_1().border_color(t.accent).bg(t.background)
        .child(div().text_color(t.dim).child("⌕"))
        .child(Input.new(this.input).flex_1().h_full().text_size(14).text_color(t.foreground))
        .child(div().text_size(11).text_color(t.dim).child(loading ? "searching…" : q ? `${items.length} found` : "")))
      .child(h_flex().px(12).pb(10).gap(6).flex_wrap().items_center().text_size(12)
        .child(div().text_color(t.dim).child("Look in"))
        .child(chip("s-space", "This space", this.scope === "space", () => { this.scope = "space"; }))
        .child(chip("s-project", `Project${shared("projects.crumb")?.project ? `: ${shared("projects.crumb").project}` : ""}`, this.scope === "project", () => { this.scope = "project"; }))
        .child(chip("s-all", "All projects", this.scope === "all", () => { this.scope = "all"; }))
        .child(div().w(1).h(14).bg(t.border))
        .children(machinesHere.map((m) => chip(`s-m-${m}`, `${m} ${this.off.has(m) ? "off" : "✓"}`, !this.off.has(m), () => { this.off.has(m) ? this.off.delete(m) : this.off.add(m); }, mcol(m))))
        .child(div().text_size(11).text_color(t.dim).child(`${places.length} folder${places.length === 1 ? "" : "s"}`)))
      .child(v_flex().id("s-results").flex_1().min_h(0).overflow_y_scrollbar().border_t(1).border_color(t.border).py(4)
        .children(groups)
        .when(!this.results.size, (e) => e.child(div().p(14).text_size(12.5).text_color(t.dim)
          .child(places.length ? "Type to search. Tab switches between file names and text." : "No folder to search here: focus a terminal, or pick another scope."))))
      .child(h_flex().px(14).py(8).gap(18).border_t(1).border_color(t.border).text_size(11.5).text_color(t.dim)
        .child("↵ open beside the pane").child("⌘↵ paste path at the prompt").child("drag a row onto a terminal").child("↑↓ choose · Esc close"));
  }

  // ---- the viewer (role "view") ----

  initView(pr, cx) {
    this.file = pr.file; this.machine = pr.machine ?? LOCAL; this.line = pr.line ?? null; this.error = null; this.editor = null;
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(this.file, { on: on(this.machine) });
        if (text == null) throw new Error("cannot read it (missing, binary or over 1 MiB)");
        const ext = (this.file.split(".").pop() ?? "").toLowerCase();
        const LANG = { js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript", py: "python", rs: "rust", go: "go", json: "json", md: "markdown", toml: "toml", yml: "yaml", yaml: "yaml", sh: "bash", bash: "bash", html: "html", css: "css" };
        const opts = { value: text, readonly: true, font_family: settings().font_family ?? undefined };
        try { this.editor = EditorState.new({ ...opts, language: LANG[ext] }); } catch { this.editor = EditorState.new(opts); }
        if (this.line > 1) {
          const lines = text.split("\n");
          const at = lines.slice(0, this.line - 1).reduce((n, l) => n + l.length + 1, 0);
          this.editor.set_selected_range({ start: at, end: at + (lines[this.line - 1]?.length ?? 0) });
          this.editor.focus();
        }
      } catch (e) { this.error = String(e?.message ?? e); }
      cx.notify();
    });
  }

  async close() {
    this.input?.release();
    this.editor?.release();
  }

  renderView(t) {
    const pane = props()?.pane;
    return v_flex().id("viewer").size_full().bg(t.background).text_color(t.foreground)
      .child(h_flex().h(32).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border).text_size(12)
        .child(div().text_color(mcol(this.machine)).child(this.machine))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(`${tilde(this.file ?? "")}${this.line ? `:${this.line}` : ""}`))
        .child(h_flex().id("v-copy").h(22).px(8).rounded(5).items_center().cursor_pointer().border_1().border_color(t.border).hover((s) => s.bg(t.hover))
          .on_click(() => exec("sh", ["-c", 'printf %s "$1" | pbcopy', "sh", `${this.file}${this.line ? `:${this.line}` : ""}`])).child("Copy path"))
        .child(h_flex().id("v-close").h(22).px(8).rounded(5).items_center().cursor_pointer().border_1().border_color(t.border).hover((s) => s.bg(t.hover))
          .on_click(() => run("pane.close", pane ? { pane } : {})).child("Close")))
      .child(div().flex_1().min_h(0)
        .child(this.error ? div().p(14).text_color(t.blocked).child(`${this.file}: ${this.error}`)
          : this.editor ? Editor.new(this.editor).size_full() : div().p(14).text_color(t.dim).child("loading…")));
  }
}

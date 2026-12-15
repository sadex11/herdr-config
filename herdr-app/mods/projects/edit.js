// Edit a project: the dialog a right-click (or double-click) on a project's rail mark opens (this mod as a
// dialog with props { menu: "edit", project }). Name, mark (one of the glyphs, the name's first letter,
// or any letter or emoji typed in) and colour, written to space-groups.json (model.js editGroup) with
// the folders and every other key kept. Spaces moved into the project by hand follow a rename.
// Only the names Herdr shows change: folders on disk, branches and tickets keep theirs.

import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, readTextFile, writeTextFile, appHome, shared, setShared } from "herdr";
import { CONFIG_FILE, editGroup } from "./model.js";

export const GLYPHS = ["◆", "●", "▲", "■", "★", "✦", "⌂", "⚙", "☁", "⚑", "♫", "∞", "✎", "⌘", "⚡", "☕", "♥", "☀", "☾", "✿", "◎", "▣", "✚", "⬢"];
const MOVED_KEY = "projects.moved";
const GOTO_KEY = "projects.goto";

export function initEdit(view) {
  view.ed = { project: props()?.project, filled: false, colour: null, icon: null, error: null, saving: false };
  view.edName = InputState.new({ placeholder: "Name, on the rail" });
  view.edIcon = InputState.new({ placeholder: "or type a letter or emoji" });
  view.edName.on("change", (_e, cx) => { view.ed.error = null; cx.notify(); });
  view.edName.on("submit", (_e, cx) => saveEdit(view, cx));
  view.edIcon.on("change", (_e, cx) => { view.ed.icon = view.edIcon.value().trim() || null; cx.notify(); });
  view.edIcon.on("submit", (_e, cx) => saveEdit(view, cx));
  view.edName.focus();
}

export function releaseEdit(view) {
  view.edName?.release();
  view.edIcon?.release();
}

// The config loads after init: fill the fields once it is there.
function fill(view) {
  const ed = view.ed;
  if (ed.filled) return;
  const g = view.config.groups.find((x) => x.name === ed.project);
  if (!g) return;
  ed.filled = true;
  ed.colour = ed.orig = g.colour;
  ed.icon = g.icon;
  view.edName.set_value(g.name);
  view.edIcon.set_value(g.icon ?? "");
}

async function saveEdit(view, cx) {
  const ed = view.ed;
  if (ed.saving) return;
  ed.saving = true;
  cx.notify();
  const path = `${appHome()}/${CONFIG_FILE}`;
  const name = view.edName.value().trim();
  try {
    const before = await readTextFile(path);
    const text = editGroup(before, ed.project, { name, colour: ed.colour, icon: ed.icon });
    await writeTextFile(path, text, before);
    if (name !== ed.project) {
      // Spaces put into the project by hand (right-click > project) follow the new name.
      const moved = { ...(shared(MOVED_KEY) ?? {}) };
      let changed = false;
      for (const [space, project] of Object.entries(moved)) if (project === ed.project) { moved[space] = name; changed = true; }
      if (changed) setShared(MOVED_KEY, moved);
      setShared(GOTO_KEY, name);
    }
    closeOverlay(props()?.overlay);
  } catch (e) {
    ed.error = `Not saved: ${e?.message ?? e}`;
    ed.saving = false;
    cx.notify();
  }
}

export function renderEdit(view, t, cx, { swatches, letter }) {
  fill(view);
  const ed = view.ed;
  const name = view.edName.value().trim() || ed.project || "?";
  const mark = ed.icon || letter(name);
  const glyph = (g, label) => h_flex().id(`ed-g-${label}`).size(30).rounded(7).items_center().justify_center().cursor_pointer()
    .text_size(14).font_bold().border_1().border_color(ed.icon === g || (!ed.icon && g === null) ? t.accent : t.border)
    .text_color(t.foreground).hover((s) => s.bg(t.hover)).tooltip(g === null ? "The name's first letter" : g)
    .on_click((_e, cx) => { ed.icon = g; view.edIcon.set_value(g ?? ""); cx.notify(); })
    .child(g ?? letter(name));
  return v_flex().id("ed").size_full().p(18).gap(14).bg(t.popover).text_size(13)
    .child(h_flex().gap(12).items_center()
      .child(h_flex().size(40).rounded(11).bg(ed.colour ?? t.accent).items_center().justify_center().text_size(17).font_bold().text_color("#ffffff").child(mark))
      .child(v_flex().child(div().text_size(15).font_semibold().text_color(t.foreground).child("Edit project"))
        .child(div().text_size(11.5).text_color(t.dim).child("Saved in space-groups.json; folders on disk keep their names."))))
    .child(v_flex().gap(4).child(div().text_size(11.5).text_color(t.dim).child("Name"))
      .child(Input.new(view.edName).h(32).px(10).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(13).text_color(t.foreground)))
    .child(v_flex().gap(6).child(div().text_size(11.5).text_color(t.dim).child("Mark"))
      .child(h_flex().flex_wrap().gap(6).child(glyph(null, "letter")).children(GLYPHS.map((g, i) => glyph(g, String(i)))))
      .child(Input.new(view.edIcon).h(30).px(10).rounded(8).border_1().border_color(t.input).bg(t.background).text_size(13).text_color(t.foreground)))
    .child(v_flex().gap(6).child(div().text_size(11.5).text_color(t.dim).child("Colour"))
      .child(h_flex().gap(8).children((ed.orig && !swatches.includes(ed.orig) ? [ed.orig, ...swatches] : swatches).map((c) => h_flex().id(`ed-c-${c}`).size(26).rounded(7).bg(c).cursor_pointer()
        .when(ed.colour === c, (el) => el.border_2().border_color(t.foreground))
        .on_click((_e, cx) => { ed.colour = c; cx.notify(); })))))
    .when(Boolean(ed.error), (el) => el.child(div().text_size(12).text_color(t.blocked).child(ed.error)))
    .child(div().flex_1())
    .child(h_flex().gap(8).justify_end()
      .child(h_flex().id("ed-cancel").h(32).px(14).rounded(8).items_center().cursor_pointer().text_color(t.muted)
        .hover((s) => s.bg(t.hover)).on_click(() => closeOverlay(props()?.overlay)).child("Cancel"))
      .child(h_flex().id("ed-save").h(32).px(14).rounded(8).items_center().cursor_pointer().bg(t.solid ?? t.accent)
        .text_color(t.solid_foreground ?? "#ffffff").font_semibold().opacity(ed.saving ? 0.6 : 1)
        .on_click((_e, cx) => saveEdit(view, cx)).child(ed.saving ? "Saving…" : "Save")));
}

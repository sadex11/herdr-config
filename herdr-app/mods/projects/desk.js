// A project's desk: the helper splits open in its spaces. Leaving a project puts them away
// (terminal.park: the helper keeps running, back under its starter) and remembers them; coming
// back opens them again beside their starter, as far as helper and starter still run.
// Pure, no Herdr calls: plain node tests it (test/desk.test.mjs).
//
// Only splits are kept: a helper (a terminal with a live `parent`, started by hc run) whose pane
// shares a tab with its starter's pane, the way the sidebar's helper click opens one. Top-level
// sessions, a helper kept as its own tab, and a helper whose starter is gone are left alone.
// Peeks are overlays a mod cannot list, so they are not kept.

import { machineOf } from "./model.js";

export const DESK_KEY = "projects.desk";

const liveMap = (terminals) => new Map((terminals ?? []).filter((k) => k.state === "live").map((k) => [k.address, k]));
const paneMap = (panes) => new Map((panes ?? []).filter((p) => p.terminal).map((p) => [p.terminal, p]));

/**
 * The helper splits open in a project's spaces.
 * ctx: { panes, terminals, spaceOfTab: Map tab -> space, projectOfSpace: Map space -> project }
 * -> [{ terminal, starter, space, tab }]
 */
export function splitsOf(project, ctx) {
  const live = liveMap(ctx.terminals);
  const paneOf = paneMap(ctx.panes);
  const out = [];
  for (const p of ctx.panes ?? []) {
    if (!p.terminal) continue;
    const k = live.get(p.terminal);
    if (!k?.parent || !live.has(k.parent)) continue;
    const starterPane = paneOf.get(k.parent);
    if (!starterPane || starterPane.tab !== p.tab) continue;
    const space = ctx.spaceOfTab.get(p.tab);
    if (!space || ctx.projectOfSpace.get(space) !== project) continue;
    out.push({ terminal: k.address, starter: k.parent, space, tab: p.tab });
  }
  return out;
}

/**
 * Remembered splits that can open again: helper and starter still run, the helper has no pane,
 * the starter has one, and both are on the same machine (a pane stays on its terminal's machine).
 * -> [{ terminal, starter, starterPane, space, tab }] with where the starter is now.
 */
export function restorable(items, ctx) {
  const live = liveMap(ctx.terminals);
  const paneOf = paneMap(ctx.panes);
  const seen = new Set();
  const out = [];
  for (const it of Array.isArray(items) ? items : []) {
    if (!it?.terminal || seen.has(it.terminal)) continue;
    seen.add(it.terminal);
    const k = live.get(it.terminal);
    if (!k || paneOf.has(it.terminal)) continue;
    const starter = k.parent && live.has(k.parent) ? k.parent : null;
    if (!starter || (it.starter && it.starter !== starter)) continue;
    const sp = paneOf.get(starter);
    if (!sp || machineOf(it.terminal) !== machineOf(starter)) continue;
    out.push({ terminal: it.terminal, starter, starterPane: sp.pane, space: ctx.spaceOfTab.get(sp.tab) ?? null, tab: sp.tab });
  }
  return out;
}

/** The desk record with `project`'s list replaced (an empty list drops the project). */
export function withRecord(desk, project, items) {
  const next = { ...(desk && typeof desk === "object" && !Array.isArray(desk) ? desk : {}) };
  if (items?.length) next[project] = items.map(({ terminal, starter, space, tab }) => ({ terminal, starter, space, tab }));
  else delete next[project];
  return next;
}

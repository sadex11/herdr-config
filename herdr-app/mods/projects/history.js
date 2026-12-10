// Focus history per project: the panes the person had in front, newest first. Closing a pane
// (or its tab or space, or an agent exiting so its pane goes) makes Herdr focus something else,
// often in another project; then the sidebar goes back to the newest pane of the project that
// was shown instead of switching projects. Pure: plain node tests it (test/history.test.mjs).

export const CAP = 20;

/** history: { project: [{ pane, space, tab }] }. Returns a new history with entry first for project. */
export function record(history, project, entry) {
  if (!project || !entry?.pane) return history;
  const list = [entry, ...(history?.[project] ?? []).filter((e) => e.pane !== entry.pane)].slice(0, CAP);
  return { ...(history ?? {}), [project]: list };
}

/** The newest entry of a project whose pane still exists in a space of that project, or null.
 *  paneSpace: Map pane -> { space, tab } now; projectOfSpace: Map space -> project. */
export function newest(history, project, paneSpace, projectOfSpace) {
  for (const e of history?.[project] ?? []) {
    const now = paneSpace.get(e.pane);
    if (now && projectOfSpace.get(now.space) === project) return { pane: e.pane, space: now.space, tab: now.tab };
  }
  return null;
}

/**
 * The focus moved to a space of another project than the one shown. Was it a close?
 * - prev: { pane, project } focused at the last look; now: { project } focused now.
 * - A close: prev's pane is gone, prev was in the shown project, and now is elsewhere.
 *   Then go back to the newest pane of the shown project, else its last space, else any of its
 *   spaces; with none left, follow (the panel switches as for any other move).
 * - Anything else (prev's pane still there: the person went somewhere): follow.
 * -> { action: "refocus", pane, space, tab } | { action: "space", space } | { action: "follow" }
 */
export function afterMove({ prev, now, shown, paneSpace, projectOfSpace, history, last }) {
  if (!prev?.pane || !shown || now?.project === shown || prev.project !== shown) return { action: "follow" };
  if (paneSpace.has(prev.pane)) return { action: "follow" };
  const back = newest(history, shown, paneSpace, projectOfSpace);
  if (back) return { action: "refocus", ...back };
  if (last && projectOfSpace.get(last) === shown) return { action: "space", space: last };
  for (const [space, project] of projectOfSpace) if (project === shown) return { action: "space", space };
  return { action: "follow" };
}

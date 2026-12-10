// New task: the pure part (no Herdr calls), tested in test/task.test.mjs. task.js draws the dialog.

import { LOCAL } from "./model.js";

/** A short name from the task's first words, else the fallback (the repo or the project). */
export function defaultName(task, fallback) {
  const words = String(task ?? "").replace(/[^\p{L}\p{N}\s_-]+/gu, " ").split(/\s+/).filter(Boolean).slice(0, 4);
  let name = words.join(" ");
  if (name.length > 32) name = name.slice(0, 32).replace(/\s+\S*$/, "") || name.slice(0, 32);
  return name || fallback || "task";
}

/** The project's root on a machine: a `/**` rule for that machine, else one for every machine. */
export function targetFor(roots, machine) {
  return roots.find((r) => r.machine === machine) ?? roots.find((r) => r.machine === null) ?? null;
}

/** The machine to start on: the one in front when it is in this project and has the root,
 *  else the first in order whose root is there, else the first that may have it. */
export function pickMachine(order, status, here) {
  if (here && status[here] === "ok") return here;
  return order.find((m) => status[m] === "ok") ?? (here && status[here] !== "missing" && status[here] !== "down" ? here : null)
    ?? order.find((m) => status[m] === "loading") ?? null;
}

/** A shell `cd` target for a root ("~", "~/x", or an absolute path), quoted. */
export function cdScript(base) {
  const q = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
  if (base === "~") return `"$HOME"`;
  if (base.startsWith("~/")) return `"$HOME"/${q(base.slice(2))}`;
  return q(base);
}

/**
 * What Create runs. places: [{ id, project, machine, wide, repo }] (the open spaces).
 * An open space of the project at that place (the root: its Whole project space; a repo: its space)
 * on that machine gets a new tab; else a new space named after the repo (or the project).
 */
export function planCreate({ project, machine, dir, repo, places, name, argv, task }) {
  const folder = repo ? `${dir}/${repo}` : dir;
  const text = String(task ?? "").trim();
  const space = places.find((x) => x.project === project && x.machine === machine && (repo ? !x.wide && x.repo === repo : x.wide));
  const agent = argv ? { argv, ...(text ? { task: text } : {}) } : {};
  if (space) return { command: "tab.new", args: { space: space.id, name, folder, ...agent } };
  return { command: "space.new", args: { name: repo ?? project, tab: name, folder, machine: machine === LOCAL ? "" : machine, ...agent } };
}


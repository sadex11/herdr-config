// Projects as plain data: which project (panel) a folder belongs to, from space-groups.json.
// Pure, no Herdr calls: plain node tests it (test/model.test.mjs).
//
// space-groups.json (in the Herdr home) is herdr-kit's file, plus two things:
//   { "groups": [ { "name": "acme", "colour": "#5b8def",
//                   "folders": ["~/code/acme/**", "dev-vm:~/src/acme/**"] } ] }
// - `~/x/**`: x and everything under it; `~/x/*`: x's direct subfolders; anything else: that folder only.
// - A pattern may start with a machine name and a colon (`dev-vm:`); `mac:` or `local:` is this computer.
//   Without one it matches on every machine.
// - `~` is any home folder (/Users/<u>, /home/<u>, /root), so one pattern serves machines with other users.
// The order of `groups` is the rail order. Folders in no group go to Other.

import { byName } from "./order.js";

export const CONFIG_FILE = "space-groups.json";
export const OTHER = "Other";
export const ALL = "All";
export const LOCAL = "mac";

const PALETTE = ["#5b8def", "#3fae6a", "#e3814f", "#8b7cf6", "#d9649a", "#22a99a"];
export const colourFor = (name) => PALETTE[[...String(name)].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7) % PALETTE.length];

export const machineOf = (address) => (address && address.includes("/") ? address.split("/")[0] : LOCAL);

// "/Users/x/a" -> "~/a"; other absolute paths stay as they are.
export function tilde(path) {
  if (!path) return null;
  const p = path.length > 1 ? path.replace(/\/+$/, "") : path;
  const m = p.match(/^(?:\/Users\/[^/]+|\/home\/[^/]+|\/root)(\/.*)?$/);
  return m ? `~${m[1] ?? ""}` : p;
}

// The repository a folder belongs to, by path alone (no git call): Claude Code and Herdr
// worktrees fold into their checkout. A home folder or anything above it is "other".
export function repoOf(cwd) {
  if (!cwd) return "other";
  let p = cwd.replace(/\/+$/, "");
  const herdr = p.match(/\/\.herdr\/worktrees\/([^/]+)/);
  if (herdr) return herdr[1];
  p = p.replace(/\/\.claude\/worktrees\/.*$/, "").replace(/\/\.worktrees\/.*$/, "");
  const name = p.split("/").pop();
  if (!name || p.split("/").length <= 3) return "other";
  return name;
}

function parseRule(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let s = raw.trim();
  let machine = null;
  const m = s.match(/^([A-Za-z0-9._-]+):(.+)$/);
  if (m) { machine = m[1] === "local" ? LOCAL : m[1]; s = m[2]; }
  let kind = "exact";
  if (s.endsWith("/**")) { kind = "tree"; s = s.slice(0, -3); }
  else if (s.endsWith("/*")) { kind = "children"; s = s.slice(0, -2); }
  const base = s.startsWith("~") ? s.replace(/\/+$/, "") || "~" : tilde(s);
  return { machine, kind, base };
}

/** Text of space-groups.json -> { groups: [{ name, colour, rules }], error }. Never throws. */
export function parseConfig(text) {
  if (text == null || text === "") return { groups: [], workspaces: {}, machines: {}, move: {}, error: null };
  let d;
  try { d = JSON.parse(text); } catch (e) { return { groups: [], workspaces: {}, machines: {}, move: {}, error: `space-groups.json: ${e.message}` }; }
  const seen = new Set();
  const groups = (Array.isArray(d?.groups) ? d.groups : [])
    .filter((g) => g && typeof g.name === "string" && g.name.trim() && g.name.trim() !== OTHER && g.name.trim() !== ALL)
    .map((g) => ({
      name: g.name.trim(),
      colour: typeof (g.colour ?? g.color) === "string" ? (g.colour ?? g.color) : colourFor(g.name.trim()),
      // The rail mark: a letter, an emoji or a symbol (at most 2 characters); null: the name's first letter.
      icon: typeof g.icon === "string" && g.icon.trim() ? [...g.icon.trim()].slice(0, 2).join("") : null,
      rules: (Array.isArray(g.folders) ? g.folders : []).map(parseRule).filter(Boolean),
    }))
    .filter((g) => !seen.has(g.name) && seen.add(g.name));
  const workspaces = {};
  if (d?.workspaces && typeof d.workspaces === "object" && !Array.isArray(d.workspaces))
    for (const [m, dir] of Object.entries(d.workspaces)) if (typeof dir === "string" && dir.trim()) workspaces[m === "local" ? LOCAL : m] = dir.trim().replace(/\/+$/, "");
  const machines = {};
  if (d?.machines && typeof d.machines === "object" && !Array.isArray(d.machines))
    for (const [m, c] of Object.entries(d.machines)) if (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)) machines[m === "local" ? LOCAL : m] = c;
  // The command that moves a session to another machine (move.js); none: `move-session` on that machine's PATH.
  const move = typeof d?.move?.command === "string" && d.move.command.trim() ? { command: d.move.command.trim() } : {};
  return { groups, workspaces, machines, move, error: null };
}

// Each machine's colour on its labels: space-groups.json's `machines` ({ "pi": "#f08a5d" }), else a
// default for the usual names, else one picked from the name (the same every time).
// All of them read at about 5.9:1 on the dark sidebar and 3:1 on white, and stay clear of the status red and blue.
const MACHINE_DEFAULTS = { [LOCAL]: "#23a0bd", "dev-vm": "#e17619", pi: "#e0b83a" };
const MACHINE_PALETTE = ["#e264c3", "#859d14", "#c272e5", "#ac8e6c", "#7c96b1", "#b385a3"];
export function machineColour(config, machine) {
  const m = machine ?? LOCAL;
  return config?.machines?.[m] ?? MACHINE_DEFAULTS[m]
    ?? MACHINE_PALETTE[[...String(m)].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 11) % MACHINE_PALETTE.length];
}

// Where a machine keeps its projects, for the folders list a long press on a machine's + opens:
// space-groups.json's `workspaces` ({ "mac": "~/projects", "dev-vm": "~/projects" }, "*" for
// every other machine), else ~/projects on every machine (DS-15: the Mac moved off ~/PycharmProjects).
export function workspaceRoot(config, machine) {
  const w = config?.workspaces ?? {};
  return w[machine] ?? w["*"] ?? "~/projects";
}

// Folder names from the lines of `ls -1dp` after its first line (pwd): no hidden ones, sorted, case-blind.
export function folderList(lines) {
  return lines.map((l) => l.trim().replace(/\/+$/, "")).filter((n) => n && !n.startsWith("."))
    .sort(byName);
}

function under(rule, f) {
  if (rule.kind === "tree") return f === rule.base || f.startsWith(`${rule.base}/`);
  if (rule.kind === "children") return f.startsWith(`${rule.base}/`) && !f.slice(rule.base.length + 1).includes("/");
  return f === rule.base;
}

const machineMatches = (rule, machine) => rule.machine === null || rule.machine === machine;

/**
 * Where a folder on a machine belongs:
 * { project, wide (the project's root itself), repo (first folder below the root, else repoOf), root (the rule's base) }.
 */
export function classify(config, machine, folder) {
  const f = tilde(folder);
  if (f) for (const g of config.groups) for (const r of g.rules) {
    if (!machineMatches(r, machine) || !under(r, f)) continue;
    const rest = f === r.base ? "" : f.slice(r.base.length + 1);
    const first = rest.split("/")[0];
    const wide = r.kind === "tree" && rest === "";
    return { project: g.name, wide, repo: wide ? null : r.kind === "exact" ? repoOf(folder) : first, root: r.base };
  }
  return { project: OTHER, wide: false, repo: repoOf(folder), root: null };
}

/**
 * Projects for a set of spaces. spaces: [{ id, machine, folder }] in Herdr's order; moved: { spaceId: projectName }.
 * A space moved by hand stays in that project. A folder no rule matches, whose repo name lives in exactly
 * one project (a Herdr worktree under ~/.herdr/worktrees/<repo>), goes to that project.
 * -> Map spaceId -> { project, wide, repo, root, moved }
 */
export function placeSpaces(config, spaces, moved = {}) {
  const names = new Set(config.groups.map((g) => g.name));
  const out = new Map();
  for (const s of spaces) {
    const c = classify(config, s.machine, s.folder);
    out.set(s.id, { ...c, moved: false });
  }
  const repoHome = new Map();
  for (const c of out.values()) if (c.project !== OTHER && c.repo) {
    const was = repoHome.get(c.repo);
    repoHome.set(c.repo, was === undefined || was === c.project ? c.project : null);
  }
  for (const [id, c] of out) if (c.project === OTHER && repoHome.get(c.repo)) out.set(id, { ...c, project: repoHome.get(c.repo) });
  for (const s of spaces) {
    const to = moved?.[s.id];
    if (to && (names.has(to) || to === OTHER)) out.set(s.id, { ...out.get(s.id), project: to, wide: false, moved: true });
  }
  return out;
}

/** Panels in rail order: All, the configured groups, Other. */
export function panelNames(config) {
  return [ALL, ...config.groups.map((g) => g.name), OTHER];
}

/** The roots (one per machine) a project's + offers for a new space: [{ machine, base }] from its `/**` rules. */
export function rootsOf(config, project) {
  const g = config.groups.find((x) => x.name === project);
  if (!g) return [];
  return g.rules.filter((r) => r.kind === "tree").map((r) => ({ machine: r.machine, base: r.base }));
}

const oneLine = (o) => `{ ${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(", ")}]` : JSON.stringify(v)}`).join(", ")} }`;

/**
 * The text of space-groups.json with one more project at the end of `groups`. Keeps the file's
 * other keys; writes one project per line. Throws on a file that does not parse.
 * group: { name, colour?, folders }
 */
export function addGroup(text, group) {
  const d = readObject(text);
  return writeGroups(d, [...(Array.isArray(d.groups) ? d.groups : []), group]);
}

// Changes one project in the file: patch { name?, colour?, icon? } (icon null or "" removes it). Its
// folders and every other key stay as they are. Throws when the project is not there or the new name is
// taken.
export function editGroup(text, name, patch) {
  const d = readObject(text);
  const groups = Array.isArray(d.groups) ? d.groups.map((g) => ({ ...g })) : [];
  const g = groups.find((x) => x && typeof x.name === "string" && x.name.trim() === name);
  if (!g) throw new Error(`no project "${name}" in space-groups.json`);
  if (patch.name !== undefined) {
    const next = String(patch.name).trim();
    if (!next) throw new Error("Give it a name.");
    if (next === ALL || next === OTHER) throw new Error(`"${next}" is taken by the rail.`);
    if (next !== name && groups.some((x) => x !== g && x?.name?.trim() === next)) throw new Error(`There is a project "${next}" already.`);
    g.name = next;
  }
  if (patch.colour !== undefined) { delete g.color; g.colour = patch.colour; }
  if (patch.icon !== undefined) {
    const icon = patch.icon == null ? "" : [...String(patch.icon).trim()].slice(0, 2).join("");
    if (icon) g.icon = icon; else delete g.icon;
  }
  return writeGroups(d, groups);
}

function readObject(text) {
  const d = text == null || !text.trim() ? {} : JSON.parse(text);
  if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error("space-groups.json is not a JSON object");
  return d;
}

function writeGroups(d, groups) {
  const keys = Object.keys(d).includes("groups") ? Object.keys(d) : [...Object.keys(d), "groups"];
  const body = keys.map((k) => k === "groups"
    ? `  "groups": [\n${groups.map((g) => `    ${oneLine(g)}`).join(",\n")}\n  ]`
    : `  ${JSON.stringify(k)}: ${JSON.stringify(d[k], null, 2).replace(/\n/g, "\n  ")}`);
  return `{\n${body.join(",\n")}\n}\n`;
}

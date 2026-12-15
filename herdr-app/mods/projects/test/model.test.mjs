// node --test herdr-app/mods/projects/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseConfig, classify, placeSpaces, panelNames, rootsOf, tilde, repoOf, machineOf, OTHER, editGroup, addGroup } from "../model.js";

const config = parseConfig(JSON.stringify({
  groups: [
    { name: "acme", colour: "#123456", folders: ["~/code/acme/**", "dev-vm:~/src/acme/**"] },
    { name: "solo", folders: ["~/code/tools/*"] },
    { name: "one", folders: ["mac:/opt/one"] },
  ],
}));

test("parseConfig reads groups, colours and rules", () => {
  assert.equal(config.error, null);
  assert.deepEqual(config.groups.map((g) => g.name), ["acme", "solo", "one"]);
  assert.equal(config.groups[0].colour, "#123456");
  assert.match(config.groups[1].colour, /^#[0-9a-f]{6}$/);
  assert.deepEqual(config.groups[0].rules[1], { machine: "dev-vm", kind: "tree", base: "~/src/acme" });
});

test("parseConfig: broken or empty text, reserved names, duplicates", () => {
  assert.match(parseConfig("{ nope").error, /space-groups.json/);
  assert.deepEqual(parseConfig("").groups, []);
  assert.deepEqual(parseConfig(null).groups, []);
  const c = parseConfig(JSON.stringify({ groups: [{ name: "Other" }, { name: "All" }, { name: "x" }, { name: "x" }, { name: " " }] }));
  assert.deepEqual(c.groups.map((g) => g.name), ["x"]);
});

test("tilde, repoOf, machineOf", () => {
  assert.equal(tilde("/Users/jo/code/x/"), "~/code/x");
  assert.equal(tilde("/home/jo"), "~");
  assert.equal(tilde("/opt/x"), "/opt/x");
  assert.equal(repoOf("/Users/jo/code/app/.claude/worktrees/feat"), "app");
  assert.equal(repoOf("/Users/jo/.herdr/worktrees/app/feat"), "app");
  assert.equal(repoOf("/Users/jo"), "other");
  assert.equal(machineOf("dev-vm/t4"), "dev-vm");
  assert.equal(machineOf("t4"), "mac");
});

test("classify: tree rule, root is whole project, any home, machine prefixes", () => {
  assert.deepEqual(classify(config, "mac", "/Users/jo/code/acme"), { project: "acme", wide: true, repo: null, root: "~/code/acme" });
  assert.deepEqual(classify(config, "pi", "/home/pi/code/acme/core/src"), { project: "acme", wide: false, repo: "core", root: "~/code/acme" });
  assert.equal(classify(config, "dev-vm", "/home/u/src/acme/web").project, "acme");
  assert.equal(classify(config, "mac", "/Users/jo/src/acme/web").project, OTHER);
  assert.equal(classify(config, "mac", "/opt/one").project, "one");
  assert.equal(classify(config, "dev-vm", "/opt/one").project, OTHER);
});

test("classify: children rule matches direct subfolders only", () => {
  assert.equal(classify(config, "mac", "/Users/jo/code/tools/fmt").project, "solo");
  assert.equal(classify(config, "mac", "/Users/jo/code/tools").project, OTHER);
  assert.equal(classify(config, "mac", "/Users/jo/code/tools/fmt/src").project, OTHER);
});

test("classify: no folder, unknown folder", () => {
  assert.deepEqual(classify(config, "mac", null), { project: OTHER, wide: false, repo: "other", root: null });
  assert.equal(classify(config, "mac", "/Users/jo/elsewhere/thing").repo, "thing");
});

test("placeSpaces: moved by hand, worktree follows its repo's project", () => {
  const spaces = [
    { id: "a", machine: "mac", folder: "/Users/jo/code/acme/core" },
    { id: "b", machine: "mac", folder: "/Users/jo/.herdr/worktrees/core/feat" },
    { id: "c", machine: "mac", folder: "/Users/jo/other/thing" },
    { id: "d", machine: "mac", folder: "/Users/jo/other/stuff" },
  ];
  const placed = placeSpaces(config, spaces, { c: "acme", d: "gone" });
  assert.equal(placed.get("a").project, "acme");
  assert.equal(placed.get("b").project, "acme");
  assert.equal(placed.get("b").repo, "core");
  assert.equal(placed.get("c").project, "acme");
  assert.equal(placed.get("c").moved, true);
  assert.equal(placed.get("d").project, OTHER);
});

test("panelNames and rootsOf", () => {
  assert.deepEqual(panelNames(config), ["All", "acme", "solo", "one", "Other"]);
  assert.deepEqual(rootsOf(config, "acme"), [{ machine: null, base: "~/code/acme" }, { machine: "dev-vm", base: "~/src/acme" }]);
  assert.deepEqual(rootsOf(config, "solo"), []);
});

test("addGroup appends one project per line and keeps other keys", async () => {
  const { addGroup } = await import("../model.js");
  const before = JSON.stringify({ "// how": ["a", "b"], groups: [{ name: "acme", folders: ["~/code/acme/**"] }] }, null, 2);
  const after = addGroup(before, { name: "tools", colour: "#3fae6a", folders: ["dev-vm:~/src/tools/**"] });
  const d = JSON.parse(after);
  assert.deepEqual(d["// how"], ["a", "b"]);
  assert.deepEqual(d.groups.map((g) => g.name), ["acme", "tools"]);
  assert.match(after, /\n {4}\{ "name": "tools", "colour": "#3fae6a", "folders": \["dev-vm:~\/src\/tools\/\*\*"\] \}\n/);
  assert.equal(parseConfig(after).groups[1].rules[0].machine, "dev-vm");
  assert.deepEqual(JSON.parse(addGroup(null, { name: "x", folders: [] })).groups, [{ name: "x", folders: [] }]);
  assert.throws(() => addGroup("{ nope", { name: "x" }));
});

test("workspaceRoot and folderList", async () => {
  const { workspaceRoot, folderList } = await import("../model.js");
  assert.equal(workspaceRoot(parseConfig(""), "mac"), "~/projects");
  assert.equal(workspaceRoot(parseConfig(""), "dev-vm"), "~/projects");
  const c = parseConfig(JSON.stringify({ groups: [], workspaces: { local: "~/code/", "*": "~/src", pi: "/srv/p" } }));
  assert.equal(workspaceRoot(c, "mac"), "~/code");
  assert.equal(workspaceRoot(c, "pi"), "/srv/p");
  assert.equal(workspaceRoot(c, "dev-vm"), "~/src");
  assert.deepEqual(folderList(["web/", ".git/", "Alpha/", "beta/", ""]), ["Alpha", "beta", "web"]);
});

test("machineColour: config, defaults, stable fallback", async () => {
  const { machineColour } = await import("../model.js");
  const c = parseConfig(JSON.stringify({ groups: [], machines: { pi: "#c51a4a", local: "#000000", bad: "red" } }));
  assert.equal(machineColour(c, "pi"), "#c51a4a");
  assert.equal(machineColour(c, "mac"), "#000000");
  assert.equal(machineColour(c, null), "#000000");
  assert.equal(machineColour(parseConfig(""), "dev-vm"), "#e17619");
  assert.match(machineColour(c, "bad"), /^#[0-9a-f]{6}$/);
  assert.equal(machineColour(c, "rlyeh"), machineColour(c, "rlyeh"));
  assert.notEqual(machineColour(parseConfig(""), "mac"), machineColour(parseConfig(""), "dev-vm"));
});

test("icon: parsed, at most two characters, null when absent", () => {
  const c = parseConfig(JSON.stringify({ groups: [{ name: "a", icon: "★" }, { name: "b", icon: "  " }, { name: "c", icon: "abc" }, { name: "d" }] }));
  assert.deepEqual(c.groups.map((g) => g.icon), ["★", null, "ab", null]);
});

test("editGroup renames, recolours and sets or removes the icon, keeping folders and other keys", () => {
  const text = JSON.stringify({ workspaces: { mac: "~/p" }, groups: [{ name: "acme", color: "#111111", folders: ["~/acme/**"] }, { name: "b", folders: ["~/b"] }] });
  const out = JSON.parse(editGroup(text, "acme", { name: "Acme", colour: "#222222", icon: "◆" }));
  assert.deepEqual(out.workspaces, { mac: "~/p" });
  assert.deepEqual(out.groups[0], { name: "Acme", folders: ["~/acme/**"], colour: "#222222", icon: "◆" });
  assert.deepEqual(out.groups[1], { name: "b", folders: ["~/b"] });
  const cleared = JSON.parse(editGroup(JSON.stringify(out), "Acme", { icon: null }));
  assert.equal("icon" in cleared.groups[0], false);
});

test("editGroup refuses a missing project, a taken name and the rail's names", () => {
  const text = addGroup(addGroup(null, { name: "a", folders: ["~/a"] }), { name: "b", folders: ["~/b"] });
  assert.throws(() => editGroup(text, "x", { name: "y" }), /no project/);
  assert.throws(() => editGroup(text, "a", { name: "b" }), /already/);
  assert.throws(() => editGroup(text, "a", { name: OTHER }), /taken/);
  assert.throws(() => editGroup(text, "a", { name: " " }), /name/);
  assert.equal(JSON.parse(editGroup(text, "a", { name: "a" })).groups[0].name, "a");
});

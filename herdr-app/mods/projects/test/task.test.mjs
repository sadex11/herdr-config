// node --test herdr-app/mods/projects/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultName, targetFor, pickMachine, cdScript, planCreate } from "../taskplan.js";

test("defaultName: first words of the task, else the fallback", () => {
  assert.equal(defaultName("Fix the vault rotation, then add tests", "core"), "Fix the vault rotation");
  assert.equal(defaultName("  ", "core"), "core");
  assert.equal(defaultName("", null), "task");
  assert.equal(defaultName("Supercalifragilisticexpialidocious-and-more-words-that-go-on", "x").length <= 32, true);
  assert.equal(defaultName("Přidej #42: ověření!", "x"), "Přidej 42 ověření");
});

test("targetFor: the machine's own root first, else one for every machine", () => {
  const roots = [{ machine: null, base: "~/code/acme" }, { machine: "dev-vm", base: "~/src/acme" }];
  assert.equal(targetFor(roots, "dev-vm").base, "~/src/acme");
  assert.equal(targetFor(roots, "mac").base, "~/code/acme");
  assert.equal(targetFor([{ machine: "dev-vm", base: "~/src/acme" }], "pi"), null);
});

test("pickMachine: the one in front if it has the root, else the first that has it", () => {
  const order = ["mac", "dev-vm", "pi"];
  assert.equal(pickMachine(order, { mac: "ok", "dev-vm": "ok", pi: "down" }, "dev-vm"), "dev-vm");
  assert.equal(pickMachine(order, { mac: "missing", "dev-vm": "ok", pi: "ok" }, null), "dev-vm");
  assert.equal(pickMachine(order, { mac: "missing", "dev-vm": "ok", pi: "ok" }, "mac"), "dev-vm");
  assert.equal(pickMachine(order, { mac: "loading", "dev-vm": "loading", pi: "down" }, "dev-vm"), "dev-vm");
  assert.equal(pickMachine(order, { mac: "missing", "dev-vm": "down", pi: "missing" }, null), null);
});

test("cdScript quotes the folder and keeps $HOME outside the quotes", () => {
  assert.equal(cdScript("~"), '"$HOME"');
  assert.equal(cdScript("~/code/it's"), `"$HOME"/'code/it'\\''s'`);
  assert.equal(cdScript("/opt/acme"), "'/opt/acme'");
});

test("planCreate: a tab in the project's open space there, else a new space", () => {
  const places = [
    { id: "s1", project: "acme", machine: "dev-vm", wide: false, repo: "core" },
    { id: "s2", project: "acme", machine: "mac", wide: true, repo: null },
    { id: "s3", project: "other", machine: "mac", wide: false, repo: "core" },
  ];
  const argv = ["claude"];
  assert.deepEqual(planCreate({ project: "acme", machine: "dev-vm", dir: "/home/u/src/acme", repo: "core", places, name: "fix", argv, task: " do it " }),
    { command: "tab.new", args: { space: "s1", name: "fix", folder: "/home/u/src/acme/core", argv, task: "do it" } });
  assert.deepEqual(planCreate({ project: "acme", machine: "mac", dir: "/Users/u/code/acme", repo: null, places, name: "plan", argv, task: "" }),
    { command: "tab.new", args: { space: "s2", name: "plan", folder: "/Users/u/code/acme", argv } });
  assert.deepEqual(planCreate({ project: "acme", machine: "mac", dir: "/Users/u/code/acme", repo: "core", places, name: "fix", argv, task: "go" }),
    { command: "space.new", args: { name: "core", tab: "fix", folder: "/Users/u/code/acme/core", machine: "", argv, task: "go" } });
  assert.deepEqual(planCreate({ project: "acme", machine: "pi", dir: "/home/pi/code/acme", repo: null, places, name: "x", argv }),
    { command: "space.new", args: { name: "acme", tab: "x", folder: "/home/pi/code/acme", machine: "pi", argv } });
});

test("planCreate: Shell (no agent) leaves argv and task out", () => {
  const plan = planCreate({ project: "acme", machine: "dev-vm", dir: "/home/u/acme", repo: "core", places: [], name: "core", argv: null, task: "ignored" });
  assert.equal(plan.command, "space.new");
  assert.deepEqual(plan.args, { name: "core", tab: "core", folder: "/home/u/acme/core", machine: "dev-vm" });
});

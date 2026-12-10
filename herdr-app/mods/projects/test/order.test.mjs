// node --test herdr-app/mods/projects/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { byName, compareSpaces, compareAgents } from "../order.js";

test("byName: case-blind, numeric, empty last", () => {
  assert.deepEqual(["ds-10", "Beta", "ds-9", "", "alpha"].sort(byName), ["alpha", "Beta", "ds-9", "ds-10", ""]);
});

test("compareSpaces: root first, then name, machine, index", () => {
  const rows = [
    { name: "web-page", machine: "dev-vm", index: 1 },
    { name: "core", machine: "mac", index: 5 },
    { name: "Whole project", wide: true, machine: "mac", index: 9 },
    { name: "web-page", machine: "mac", index: 2 },
    { name: "ds-42", machine: "mac", index: 0 },
  ];
  assert.deepEqual(rows.sort(compareSpaces("mac")).map((r) => `${r.name}@${r.machine}`),
    ["Whole project@mac", "core@mac", "ds-42@mac", "web-page@mac", "web-page@dev-vm"]);
});

test("compareSpaces: a renamed space moves to its place", () => {
  const rows = [{ name: "alpha", machine: "mac", index: 0 }, { name: "beta", machine: "mac", index: 1 }];
  rows[0].name = "zeta";
  assert.deepEqual(rows.sort(compareSpaces("mac")).map((r) => r.name), ["beta", "zeta"]);
});

test("compareAgents: by name, then address", () => {
  const list = [{ name: "fix", address: "t2" }, { name: "Add", address: "t9" }, { name: "fix", address: "t1" }];
  assert.deepEqual(list.sort(compareAgents).map((a) => a.address), ["t9", "t1", "t2"]);
});

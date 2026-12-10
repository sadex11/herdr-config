// node --test herdr-app/mods/projects/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitsOf, restorable, withRecord } from "../desk.js";

const live = (address, parent) => ({ address, parent: parent ?? null, state: "live" });
const pane = (pane, terminal, tab) => ({ pane, terminal, tab });

const terminals = [
  live("t1"), live("t2", "t1"), live("t3", "t1"), live("t4", "t1"), live("t5", "gone"),
  live("dev-vm/t7"), live("dev-vm/t8", "dev-vm/t7"), live("t9"), live("t10", "t9"),
  { address: "t11", parent: "t1", state: "exited" },
];
const panes = [
  pane("p1", "t1", "tabA"), pane("p2", "t2", "tabA"),           // helper split beside its starter: kept
  pane("p4", "t4", "tabB"),                                       // helper kept as its own tab: left alone
  pane("p5", "t5", "tabA"),                                       // starter gone: left alone
  pane("p7", "dev-vm/t7", "tabV"), pane("p8", "dev-vm/t8", "tabV"), // split on another machine, same project
  pane("p9", "t9", "tabO"), pane("p10", "t10", "tabO"),           // split in another project
  pane("pm", null, "tabA"),                                       // a mod pane
];
const spaceOfTab = new Map([["tabA", "sA"], ["tabB", "sA"], ["tabV", "dev-vm/sV"], ["tabO", "sO"]]);
const projectOfSpace = new Map([["sA", "acme"], ["dev-vm/sV", "acme"], ["sO", "Other"]]);
const ctx = { panes, terminals, spaceOfTab, projectOfSpace };

test("splitsOf: helper splits beside their starter, in the project's spaces only", () => {
  assert.deepEqual(splitsOf("acme", ctx), [
    { terminal: "t2", starter: "t1", space: "sA", tab: "tabA" },
    { terminal: "dev-vm/t8", starter: "dev-vm/t7", space: "dev-vm/sV", tab: "tabV" },
  ]);
  assert.deepEqual(splitsOf("Other", ctx).map((x) => x.terminal), ["t10"]);
  assert.deepEqual(splitsOf("nobody", ctx), []);
});

test("restorable: only parked helpers whose starter still has a pane", () => {
  const parked = panes.filter((p) => p.terminal !== "t2" && p.terminal !== "t3");
  const items = [
    { terminal: "t2", starter: "t1" },        // parked, starter has a pane: open again
    { terminal: "t2", starter: "t1" },        // duplicate: once
    { terminal: "t3", starter: "t9" },        // starter changed: skip
    { terminal: "t11", starter: "t1" },       // exited: skip
    { terminal: "t4", starter: "t1" },        // still has a pane: skip
    { terminal: "t99", starter: "t1" },       // gone: skip
    null,
  ];
  assert.deepEqual(restorable(items, { panes: parked, terminals, spaceOfTab }), [
    { terminal: "t2", starter: "t1", starterPane: "p1", space: "sA", tab: "tabA" },
  ]);
  assert.deepEqual(restorable(undefined, { panes, terminals, spaceOfTab }), []);
});

test("restorable: starter without a pane, or on another machine", () => {
  const ts = [live("t1"), live("t2", "t1"), live("dev-vm/t3", "t1")];
  assert.deepEqual(restorable([{ terminal: "t2" }], { panes: [], terminals: ts, spaceOfTab }), []);
  assert.deepEqual(restorable([{ terminal: "dev-vm/t3" }], { panes: [pane("p1", "t1", "tabA")], terminals: ts, spaceOfTab }), []);
});

test("withRecord replaces one project's list and drops an empty one", () => {
  const a = withRecord(null, "acme", [{ terminal: "t2", starter: "t1", space: "sA", tab: "tabA", extra: 1 }]);
  assert.deepEqual(a, { acme: [{ terminal: "t2", starter: "t1", space: "sA", tab: "tabA" }] });
  const b = withRecord(a, "Other", [{ terminal: "t10", starter: "t9", space: "sO", tab: "tabO" }]);
  assert.deepEqual(Object.keys(b), ["acme", "Other"]);
  assert.deepEqual(withRecord(b, "acme", []), { Other: b.Other });
  assert.deepEqual(a.acme.length, 1);
});

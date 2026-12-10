// node --test herdr-app/mods/projects/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { record, newest, afterMove, CAP } from "../history.js";

const spaces = new Map([["s1", "acme"], ["s2", "acme"], ["s3", "tools"]]);
const panes = (list) => new Map(list.map(([pane, space, tab = `${space}-t`]) => [pane, { space, tab }]));

test("record: newest first, deduped, capped, per project", () => {
  let h = {};
  h = record(h, "acme", { pane: "p1", space: "s1", tab: "t1" });
  h = record(h, "acme", { pane: "p2", space: "s2", tab: "t2" });
  h = record(h, "acme", { pane: "p1", space: "s1", tab: "t1" });
  h = record(h, "tools", { pane: "p9", space: "s3", tab: "t9" });
  assert.deepEqual(h.acme.map((e) => e.pane), ["p1", "p2"]);
  assert.deepEqual(h.tools.map((e) => e.pane), ["p9"]);
  for (let i = 0; i < CAP + 5; i++) h = record(h, "acme", { pane: `x${i}`, space: "s1", tab: "t" });
  assert.equal(h.acme.length, CAP);
  assert.equal(record(h, null, { pane: "p" }), h);
  assert.equal(record(h, "acme", { pane: null }), h);
});

test("newest skips panes that are gone or moved to another project", () => {
  const h = { acme: [{ pane: "gone", space: "s1" }, { pane: "moved", space: "s1" }, { pane: "p2", space: "s2", tab: "old" }] };
  const now = panes([["moved", "s3"], ["p2", "s2", "t2"]]);
  assert.deepEqual(newest(h, "acme", now, spaces), { pane: "p2", space: "s2", tab: "t2" });
  assert.equal(newest(h, "tools", now, spaces), null);
});

test("afterMove: a close goes back to the shown project's newest pane", () => {
  const h = { acme: [{ pane: "closed", space: "s1" }, { pane: "p2", space: "s2" }] };
  const d = afterMove({ prev: { pane: "closed", project: "acme" }, now: { project: "tools" }, shown: "acme",
    paneSpace: panes([["p2", "s2", "t2"], ["p9", "s3"]]), projectOfSpace: spaces, history: h, last: "s1" });
  assert.deepEqual(d, { action: "refocus", pane: "p2", space: "s2", tab: "t2" });
});

test("afterMove: a close with no pane left in history falls back to last, then any space", () => {
  const base = { prev: { pane: "closed", project: "acme" }, now: { project: "tools" }, shown: "acme", paneSpace: panes([["p9", "s3"]]), projectOfSpace: spaces, history: {} };
  assert.deepEqual(afterMove({ ...base, last: "s2" }), { action: "space", space: "s2" });
  assert.deepEqual(afterMove({ ...base, last: "gone" }), { action: "space", space: "s1" });
  assert.deepEqual(afterMove({ ...base, projectOfSpace: new Map([["s3", "tools"]]) }), { action: "follow" });
});

test("afterMove: navigation (previous pane still there) follows", () => {
  const d = afterMove({ prev: { pane: "p1", project: "acme" }, now: { project: "tools" }, shown: "acme",
    paneSpace: panes([["p1", "s1"], ["p9", "s3"]]), projectOfSpace: spaces, history: { acme: [{ pane: "p1", space: "s1" }] }, last: "s1" });
  assert.deepEqual(d, { action: "follow" });
});

test("afterMove: follows when nothing to judge", () => {
  const common = { paneSpace: panes([]), projectOfSpace: spaces, history: {}, last: null };
  assert.equal(afterMove({ ...common, prev: null, now: { project: "tools" }, shown: "acme" }).action, "follow");
  assert.equal(afterMove({ ...common, prev: { pane: "x", project: "acme" }, now: { project: "acme" }, shown: "acme" }).action, "follow");
  assert.equal(afterMove({ ...common, prev: { pane: "x", project: "tools" }, now: { project: "other" }, shown: "acme" }).action, "follow");
});

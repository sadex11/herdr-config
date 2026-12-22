import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { parseConfig } from "../model.js";
import { baseRepo, kindOf, canMove, targetsFor, bareId, windowId, placeOn, needsPin, RUN, readAnswer, planLines, stepText, stepTip, follow } from "../moveplan.js";

const id = (p) => `${p}NEW`;

test("kindOf: Claude Code and Codex, not shells", () => {
  assert.equal(kindOf({ program: { key: "claude" } }), "claude");
  assert.equal(kindOf({ app: "claude-code", program: { key: "agent" } }), "claude");
  assert.equal(kindOf({ program: { key: "codex" } }), "codex");
  assert.equal(kindOf({ program: { key: "shell" } }), null);
  assert.equal(kindOf(null), null);
});

test("canMove: idle and done move, working waits, blocked and helpers do not", () => {
  const c = (o) => canMove({ kind: "claude", status: "idle", ...o });
  assert.deepEqual([c({}).ok, c({ status: "done" }).ok, c({}).whenIdle], [true, true, false]);
  assert.deepEqual(c({ status: "working" }), { ok: true, whenIdle: true, why: null });
  assert.match(c({ status: "blocked" }).why, /answer it first/);
  assert.match(c({ helpers: [{ name: "gate", ends: true }] }).why, /gate/);
  assert.equal(c({ helpers: [{ name: "server", ends: false }] }).ok, true);
  assert.equal(c({ kind: null }).ok, false);
  assert.equal(c({ moving: true }).ok, false);
});

test("targetsFor leaves the session's machine out and marks the others", () => {
  const ms = [{ name: null, layout: "ready" }, { name: "dev-vm", layout: "unavailable" }, { name: "pi", layout: "loading" }];
  assert.deepEqual(targetsFor(ms, "mac"), [{ machine: "dev-vm", off: true, note: "offline" }, { machine: "pi", off: true, note: "connecting" }]);
  assert.deepEqual(targetsFor(ms, "pi").map((m) => [m.machine, m.off, m.note]), [["mac", false, null], ["dev-vm", true, "offline"]]);
});

test("ids: bare on their machine, prefixed in the window, none for this computer", () => {
  assert.equal(bareId("pi/t9"), "t9");
  assert.equal(windowId("pi", "pi/t9"), "pi/t9");
  assert.equal(windowId("mac", "laptop/t9"), "t9"); // what another machine calls this computer does not matter
});

test("placeOn: the open space of the same project and repo there, else a new one", () => {
  const places = [
    { id: "sp1", machine: "mac", project: "acme", repo: "core", wide: false },
    { id: "pi/sp2", machine: "pi", project: "acme", repo: "core", wide: false },
    { id: "pi/sp3", machine: "pi", project: "acme", repo: null, wide: true },
    { id: "pi/sp4", machine: "pi", project: "Other", repo: "other", wide: false },
  ];
  const at = (from) => placeOn({ from, machine: "pi", places, id });
  assert.deepEqual(at({ project: "acme", repo: "core" }), { space: "sp2", tab: "tbNEW", isNew: false, labels: ["herdr.space=sp2", "herdr.tab=tbNEW"] });
  assert.equal(at({ project: "acme", repo: "core-mv-1a2b3c4d-2" }).space, "sp2");
  assert.equal(at({ project: "acme", repo: null, wide: true }).space, "sp3");
  assert.equal(at({ project: "acme", repo: "web" }).isNew, true);
  assert.equal(at({ project: "Other", repo: "core" }).space, "spNEW");
  assert.equal(at({ project: "Other", repo: "other" }).isNew, true); // "other" is no repo: not the same place
});

test("baseRepo drops only a move's suffix", () => {
  assert.equal(baseRepo("app-mv-1a2b3c4d"), "app");
  assert.equal(baseRepo("app-mv-files"), "app-mv-files");
  assert.equal(baseRepo(null), null);
});

test("needsPin: when the rules on the target give another project", () => {
  const config = parseConfig(JSON.stringify({ groups: [{ name: "acme", folders: ["~/code/acme/**"] }] }));
  assert.equal(needsPin(config, "pi", "/home/pi/code/acme/core", "acme"), false);
  assert.equal(needsPin(config, "pi", "/home/pi/projects/core", "acme"), true);
});

test("the config may name the command", () => {
  assert.deepEqual(parseConfig('{"move":{"command":" ~/bin/mv "}}').move, { command: "~/bin/mv" });
  assert.deepEqual(parseConfig('{"move":{"command":7}}').move, {});
  assert.deepEqual(parseConfig("").move, {});
});

test("RUN: 127 without the command, else its arguments as given", () => {
  const sh = (command, home) => { try { return execFileSync("sh", ["-c", RUN, "sh", command, "a b", "c"], { env: { PATH: "/usr/bin:/bin", HOME: home } }).toString(); } catch (e) { return e.status; } };
  assert.equal(sh("", "/nonexistent"), 127);
  assert.equal(sh("~/nope", "/nonexistent"), 127);
  assert.equal(sh("echo", "/x"), "a b c\n");
  assert.equal(sh("~/echo", "/bin"), "a b c\n");
});

test("readAnswer: JSON after login noise; missing, old and other versions say so", () => {
  const r = (stdout, code = 0, stderr = "") => readAnswer({ code, stdout, stderr }, "pi");
  assert.deepEqual(r('hello\n{"contract":1,"ok":false}', 1).data, { contract: 1, ok: false });
  assert.match(r("", 127).error, /not on pi/);
  assert.match(r("", 2, "error: unrecognized arguments: --terminal").error, /too old/);
  assert.match(r('{"contract":2}').error, /version 2/);
  assert.match(r("", 1, "boom").error, /boom/);
});

test("planLines: failures, files and notes", () => {
  const plan = { checks: [{ check: "ssh", level: "block", detail: "timeout" }, { check: "same version", level: "warn", detail: "1, 2" }, { check: "x", level: "ok" }],
    git: { dirty: 2, untracked: 1 }, size_kb: 5000, mode: "copy", dst_cwd: "/home/pi/projects/a", renamed: true };
  const l = planLines(plan, { target: "pi", whenIdle: true });
  assert.deepEqual([l.fails, l.warnings, l.to], [["ssh: timeout"], ["same version: no (1, 2)"], "~/projects/a"]);
  assert.match(l.files, /5 MB.*2 changed and 1 untracked file\./);
  assert.ok(l.notes.some((n) => /exists there/.test(n)) && l.notes.some((n) => /its turn ends/.test(n)));
  assert.ok(planLines({ ...plan, mode: "transcript" }, { target: "mac" }).notes.some((n) => /sleeps/.test(n)));
});

test("follow: steps, a lost machine, a reload before the job was known", () => {
  const m = { terminal: "pi/t1", target: "dev-vm", at: 1000000, job: "j1", step: "queued", ok: null };
  const j = { job: "j1", terminal: "t1", step: "copying", ok: null, started: 1000, address: null };
  assert.equal(follow(m, [j], 1001000).step, "copying");
  assert.equal(follow(m, null, 1001000).lost, true);
  const done = follow({ ...m, lost: true }, [{ ...j, step: "done", ok: true, address: "dev-vm/t9", stopped: true }], 1001000);
  assert.deepEqual([done.ok, done.address, done.lost, done.stopped], [true, "dev-vm/t9", false, true]);
  const asked = { ...m, job: null, step: "requested" };
  assert.equal(follow(asked, [{ ...j, started: 900 }], 1001000).job, null); // an older move of this terminal
  assert.equal(follow(asked, [j], 1001000).job, "j1");
  assert.equal(follow(asked, [], 1070000).ok, false);
});

test("stepText is short, stepTip says the rest", () => {
  const m = { source: "mac", target: "pi", ok: null };
  assert.equal(stepText({ ...m, step: "copying" }), "copying");
  assert.equal(stepText({ ...m, step: "waiting", whenIdle: true }), "moves later");
  assert.equal(stepText({ ...m, step: "failed", ok: false }), "not moved");
  assert.match(stepTip({ ...m, step: "waiting", whenIdle: true }), /to pi when its turn ends/);
  assert.match(stepTip({ ...m, step: "copying", lost: true }), /this computer does not answer/);
});

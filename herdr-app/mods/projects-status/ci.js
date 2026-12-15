// The CI/CD tab of the right panel (role "ci"): the open PRs (GitHub) or MRs (GitLab) of the repo in the
// focused pane, with their checks. It is the repo the status bar's git item shows: the focused pane's folder
// on the machine of its space, its git top level and its origin remote, which also picks the forge. Focus
// another repo and the list reloads; a cd inside the same repo does not. A PR whose branch is checked out
// in one of the agents is "theirs": it comes first, and a failure can be sent to that agent (hc send, only
// on a click). A failed job shows the end of its log; it can be re-run or opened in the browser. When a PR
// of this repo turns red, a notification says so.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, checking, setShared, agents, panes, spaces, focused, hc, notify, settings } from "herdr";
import { parseRemote, listPRs, gitlabJobs, jobLog, rerunJob, gitInfo, ago, LOCAL } from "./data.js";
import { stateColour, stateIcon, button, openUrl, panelState } from "./ui.js";

export function initCI(view, cx) {
  // repo: { machine, top, remote } of the focused pane, null when it has none; hereKey: the folder it was found from.
  view.ci = { hereKey: null, locating: false, repo: null, repoKey: null, prs: [], error: null, open: null, log: null, logFor: null, message: null, loading: false, again: false, at: 0, states: {} };
  if (checking()) return;
  cx.timer.every(15000, (cx) => {
    const p = panelState();
    const showing = p.shown && p.active === "ci";
    const age = Date.now() - view.ci.at;
    if ((showing && age > 60000) || age > 300000) load(view, cx);
  });
  locate(view, cx);
}

// Where the focused pane is: its machine and folder (as the status bar finds it).
function here() {
  const f = focused();
  if (!f?.cwd) return null;
  const space = spaces().find((s) => s.id === f.space);
  return { machine: space?.machine ?? LOCAL, dir: f.cwd };
}

// Git runs only when the focused folder changed; the list reloads only when the repo (machine:top) changed.
// No focused folder keeps the last repo, so focusing the panel itself does not empty it.
function locate(view, cx) {
  const ci = view.ci, h = here();
  const key = h ? `${h.machine}:${h.dir}` : null;
  if (!key || key === ci.hereKey) return;
  ci.hereKey = key;
  ci.locating = true;
  cx.spawn(async (cx) => {
    const info = await gitInfo(h.machine, h.dir).catch(() => null);
    if (ci.hereKey !== key) return;
    ci.locating = false;
    const remote = parseRemote(info?.remote);
    const repo = info?.top && remote ? { machine: h.machine, top: info.top, remote } : null;
    const repoKey = repo ? `${repo.machine}:${repo.top}` : null;
    if (repoKey !== ci.repoKey) {
      Object.assign(ci, { repo, repoKey, prs: [], error: null, open: null, log: null, logFor: null, message: null, at: 0, states: {} });
      load(view, cx);
    }
    cx.notify();
  });
}

function load(view, cx) {
  const ci = view.ci;
  if (!ci.repo) {
    setShared("status.ciProject", { key: null, fail: 0, run: 0, at: Date.now() });
    return;
  }
  // One load at a time; a load asked for meanwhile (another repo, ↻) runs when it ends.
  if (ci.loading) { ci.again = true; return; }
  ci.loading = true;
  ci.again = false;
  const repo = ci.repo, key = ci.repoKey;
  cx.spawn(async (cx) => {
    try {
      let prs = [], error = null;
      try { prs = await listPRs(repo.remote); } catch (e) { error = String(e?.message ?? e); }
      // GitLab pipelines: their jobs, for the chips.
      if (repo.remote.kind === "gitlab") await Promise.all(prs.filter((p) => p.pipeline).map(async (p) => { p.jobs = await gitlabJobs(repo.remote, p.pipeline.id); }));
      if (ci.repoKey === key) {
        ci.prs = prs; ci.error = error;
        announce(view);
        ci.at = Date.now();
        setShared("status.ciProject", { key, fail: prs.filter((p) => p.state === "fail").length, run: prs.filter((p) => p.state === "run").length, at: ci.at });
      }
    } catch (e) { ci.message = `Failed: ${e?.message ?? e}`; }
    ci.loading = false;
    if (ci.again || ci.repoKey !== key) load(view, cx);
    cx.notify();
  });
}

// A notification when a PR turns red. Only a PR seen before in another state counts: the states start
// empty for each repo focused, so the ones already red at its first load stay quiet.
function announce(view) {
  const ci = view.ci, r = ci.repo;
  for (const p of ci.prs) {
    const id = `${r.remote.slug}#${p.number}`;
    if (p.state === "fail" && ci.states[id] && ci.states[id] !== "fail") {
      const owner = ownerOf(r, p);
      notify({ title: `CI failed · ${p.branch}`, body: `${repoName(r)} ${r.remote.kind === "gitlab" ? "!" : "#"}${p.number} ${p.title}${owner ? ` · agent ${owner.name}` : ""}`, level: "error", action: { name: "projects-status.ci" } });
    }
    ci.states[id] = p.state;
  }
}

const repoName = (r) => r.remote.path.split("/").pop();

// The agent whose pane is on this PR's branch in this repo.
function ownerOf(repo, pr) {
  const ps = panes();
  for (const a of agents()) {
    const p = ps.find((x) => x.pane === a.pane);
    if (!p?.branch || p.branch !== pr.branch) continue;
    const space = spaces().find((s) => s.id === a.space);
    const machine = space?.machine ?? LOCAL;
    // The same checkout (or a worktree inside it) on the repo's machine, or a clone named like the repo.
    const cwd = p.cwd ?? "";
    const same = machine === repo.machine && (cwd === repo.top || cwd.startsWith(`${repo.top}/`));
    if (!same && !cwd.split("/").includes(repoName(repo))) continue;
    return { address: a.address, name: a.pane_name || a.tab_name || a.title || a.address, status: a.status };
  }
  return null;
}

function toggle(view, cx, repo, pr) {
  const ci = view.ci, id = `${repo.remote.slug}#${pr.number}`;
  ci.open = ci.open === id ? null : id;
  ci.log = null; ci.logFor = null;
  const failed = pr.jobs.find((j) => j.state === "fail");
  if (ci.open && failed) showLog(view, cx, repo, pr, failed);
}

function showLog(view, cx, repo, pr, job) {
  const ci = view.ci;
  ci.logFor = { id: `${repo.remote.slug}#${pr.number}`, job };
  ci.log = ["loading the log…"];
  cx.spawn(async (cx) => {
    try { ci.log = await jobLog(repo.remote, job, 80); if (!ci.log.length) ci.log = ["(empty log)"]; }
    catch (e) { ci.log = [`Cannot read the log: ${e?.message ?? e}`]; }
    cx.notify();
  });
}

function sendToAgent(view, cx, repo, pr, owner) {
  const ci = view.ci, job = ci.logFor?.job;
  const tail = (ci.log ?? []).slice(-25).join("\n");
  const text = `CI failed on your branch ${pr.branch} (${repo.remote.kind === "gitlab" ? "MR !" : "PR #"}${pr.number}, ${pr.url}).`
    + `${job ? ` Failed job: ${job.name}${job.url ? ` (${job.url})` : ""}.` : ""}`
    + `${tail ? `\nEnd of its log:\n${tail}` : ""}\nPlease look at the failure, fix it and push.`;
  cx.spawn(async (cx) => {
    const r = await hc(["send", owner.address, text]).catch((e) => ({ code: 1, stderr: String(e) }));
    ci.message = r.code === 0 ? `Sent to ${owner.name}` : `Not sent: ${(r.stderr || "").trim()}`;
    cx.notify();
  });
}

function rerun(view, cx, repo, pr, job) {
  const ci = view.ci;
  cx.spawn(async (cx) => {
    const r = await rerunJob(repo.remote, job, pr.pipeline).catch((e) => ({ code: 1, stderr: String(e) }));
    ci.message = r.code === 0 ? `Re-run started: ${job?.name ?? "pipeline"}` : `Re-run failed: ${(r.stderr || r.stdout || "").trim().split("\n")[0]}`;
    ci.at = 0;
    cx.notify();
  });
}

export function renderCI(view, cx) {
  const t = theme(), ci = view.ci;
  if (!checking()) locate(view, cx);
  const size = settings().font_size ?? 13;
  const chip = (j) => div().text_size(10.5).px(5).py(0.5).rounded(4).border_1().border_color(stateColour(t, j.state)).text_color(stateColour(t, j.state)).child(`${j.name} ${stateIcon(j.state)}`);

  const prRow = (repo, pr) => {
    const id = `${repo.remote.slug}#${pr.number}`, open = ci.open === id;
    const owner = ownerOf(repo, pr);
    const failed = pr.jobs.filter((j) => j.state === "fail");
    return v_flex().gap(5).px(12).py(8).border_b(1).border_color(t.border).when(open, (e) => e.bg(t.raised ?? t.surface))
      .child(h_flex().id(`pr-${id}`).gap(7).items_center().cursor_pointer().on_click((_e, cx) => { toggle(view, cx, repo, pr); cx.notify(); })
        .child(div().w(16).flex_none().text_color(stateColour(t, pr.state)).child(stateIcon(pr.state)))
        .child(div().flex_none().text_color(t.dim).child(`${repo.remote.kind === "gitlab" ? "!" : "#"}${pr.number}`))
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(pr.title))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(pr.updated))))
      .child(h_flex().gap(6).pl(23).text_size(11.5).text_color(t.muted)
        .child(div().truncate().child(`⑂ ${pr.branch}`))
        .when(Boolean(owner), (e) => e.child(div().text_color(t.accent ?? t.foreground).child(`agent ${owner.name}`)))
        .when(pr.draft, (e) => e.child(div().text_color(t.dim).child("draft")))
        .when(pr.review === "APPROVED", (e) => e.child(div().text_color("#57c785").child("approved")))
        .when(pr.state === "ok" && pr.review === "APPROVED", (e) => e.child(div().text_color("#57c785").font_semibold().child("ready to merge"))))
      .when(pr.jobs.length > 0, (e) => e.child(h_flex().flex_wrap().gap(4).pl(23).children(pr.jobs.slice(0, open ? 40 : 8).map(chip))))
      .when(open, (e) => e
        .when(failed.length > 0, (e) => e.child(h_flex().flex_wrap().gap(4).pl(23).children(failed.map((j) =>
          button(t, `log-${id}-${j.job ?? j.name}`, `log: ${j.name}`, (cx) => showLog(view, cx, repo, pr, j), { h: 22, size: 11 })))))
        .when(Boolean(ci.log) && ci.logFor?.id === id, (e) => e.child(v_flex().id(`log-${id}`).max_h(260).overflow_y_scrollbar().p(8).rounded(6).bg(t.background)
          .font_family(settings().font_family ?? "JetBrains Mono").text_size(Math.max(10.5, size - 2)).text_color(t.muted)
          .children(ci.log.map((l, i) => div().id(`l-${i}`).truncate().when(/error|fail|✘|✕|expected|received/i.test(l), (e) => e.text_color(t.blocked)).child(l)))))
        .child(h_flex().flex_wrap().gap(6).pl(23)
          .child(button(t, `send-${id}`, owner ? `Send failure to ${owner.name}` : "No agent on this branch", (cx) => sendToAgent(view, cx, repo, pr, owner),
            { primary: !!owner && pr.state === "fail", off: !owner || pr.state !== "fail", tip: owner ? `Types the failure and the end of the log into ${owner.address}` : "No agent here has this branch checked out" }))
          .child(button(t, `rerun-${id}`, "Re-run failed", (cx) => rerun(view, cx, repo, pr, ci.logFor?.job ?? failed[0]), { off: !failed.length && !pr.pipeline }))
          .child(button(t, `web-${id}`, "Open in browser", () => openUrl(pr.url)))));
  };

  const r = ci.repo;
  const prs = r ? ci.prs.slice().sort((a, b) => (ownerOf(r, b) ? 1 : 0) - (ownerOf(r, a) ? 1 : 0) || Date.parse(b.updated) - Date.parse(a.updated)) : [];
  const word = r?.remote.kind === "gitlab" ? "MRs" : "PRs";
  const note = (text, colour) => div().px(12).py(8).text_size(11.5).text_color(colour ?? t.dim).child(text);
  return v_flex().id("ci").size_full().min_h(0).overflow_hidden().text_size(12.5).text_color(t.foreground)
    .child(h_flex().h(32).flex_none().px(14).gap(8).items_center()
      .child(div().font_medium().child("CI/CD"))
      .when(Boolean(r), (e) => e.child(h_flex().id("ci-repo").min_w(0).gap(5).text_size(11).text_color(t.muted)
        .tooltip(`${r.top} on ${r.machine}\n${r.remote.web}`)
        .child(div().font_semibold().text_color(t.foreground).child(repoName(r)))
        .child(div().truncate().child(`· ${r.remote.kind} · ${prs.length} open`))))
      .child(div().flex_1())
      .child(div().text_size(11).text_color(t.dim).child(ci.loading || (ci.locating && !r) ? "loading…" : ci.at ? ago(new Date(ci.at).toISOString()) : ""))
      .when(Boolean(r), (e) => e.child(button(t, "ci-web", "↗", () => openUrl(r.remote.web), { h: 22, px: 7, tip: `Open ${repoName(r)} in the browser` })))
      .child(button(t, "ci-reload", "↻", (cx) => load(view, cx), { h: 22, px: 7, tip: "Refresh" })))
    .child(v_flex().id("ci-list").flex_1().min_h(0).overflow_y_scrollbar()
      .when(!r, (e) => e.child(note(ci.locating ? "Looking for the focused pane's repo…" : "Focus a terminal in a git repo with a remote.")))
      .when(Boolean(r && ci.error), (e) => e.child(note(ci.error, t.blocked)))
      .when(Boolean(r && !ci.error && !prs.length), (e) => e.child(note(ci.loading || !ci.at ? `Loading the open ${word}…` : `No open ${word}.`)))
      .children(prs.map((p) => prRow(r, p))))
    .when(Boolean(ci.message), (e) => e.child(div().flex_none().px(12).py(6).border_t(1).border_color(t.border).text_size(11.5).text_color(ci.message.startsWith("Not") || ci.message.includes("failed") ? t.blocked : t.muted).truncate().child(ci.message)));
}

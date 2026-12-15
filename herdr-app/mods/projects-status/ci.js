// The CI/CD tab of the right panel (role "ci"): the open PRs (GitHub) or MRs (GitLab) of the repos of the
// project shown, with their checks. A PR whose branch is checked out in one of the project's agents is
// "theirs": it comes first, and a failure can be sent to that agent (hc send, only on a click). A failed
// job shows the end of its log; it can be re-run or opened in the browser. When a PR turns red, a
// notification says so. Repos come from the Projects sidebar (shared "projects.crumb".places): each
// place's repo, or the repos directly under it; the forge is picked per repo from its remote URL.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, checking, shared, setShared, agents, panes, spaces, hc, notify, settings } from "herdr";
import { parseRemote, listPRs, gitlabJobs, jobLog, rerunJob, ago, on, LOCAL, machineColour } from "./data.js";
import { stateColour, stateIcon, button, openUrl, panelState } from "./ui.js";
import { exec } from "herdr";

// A place's repo, or the repos one level below it: "top<TAB>remote" lines.
const REPOS = `cd "$1" 2>/dev/null || exit 0
one() { t=$(git -C "$1" rev-parse --show-toplevel 2>/dev/null) && r=$(git -C "$1" remote get-url origin 2>/dev/null) && printf '%s\\t%s\\n' "$t" "$r"; }
if git rev-parse --show-toplevel >/dev/null 2>&1; then one .; else n=0; for d in */; do [ -d "$d/.git" ] || [ -f "$d/.git" ] || continue; one "$d"; n=$((n+1)); [ $n -ge 30 ] && break; done; fi`;

export function initCI(view, cx) {
  view.ci = { project: undefined, repos: [], prs: {}, errors: {}, open: null, jobs: {}, log: null, logFor: null, message: null, loading: false, at: 0, states: {}, first: true };
  if (checking()) return;
  cx.timer.every(15000, (cx) => {
    const p = panelState();
    const showing = p.shown && p.active === "ci";
    const age = Date.now() - view.ci.at;
    if ((showing && age > 60000) || age > 300000) load(view, cx);
  });
  load(view, cx);
}

function crumbKey() {
  const c = shared("projects.crumb");
  return JSON.stringify([c?.project ?? null, (c?.places ?? []).map((p) => `${p.machine}:${p.folder}`).sort()]);
}

function load(view, cx) {
  const ci = view.ci;
  if (ci.loading) return;
  ci.loading = true;
  const c = shared("projects.crumb");
  const key = crumbKey();
  cx.spawn(async (cx) => {
    try {
      const places = c?.places ?? [];
      const found = await Promise.all(places.map((p) => exec("sh", ["-c", REPOS, "sh", p.folder], { on: on(p.machine), timeout: 10000 })
        .then((r) => r.stdout.split("\n").filter(Boolean).map((l) => { const [top, url] = l.split("\t"); return { machine: p.machine, top, remote: parseRemote(url) }; }), () => [])));
      const bySlug = new Map();
      for (const r of found.flat()) if (r.remote && !bySlug.has(r.remote.slug)) bySlug.set(r.remote.slug, r);
      ci.repos = [...bySlug.values()];
      ci.project = key;
      const results = await Promise.all(ci.repos.map((r) => listPRs(r.remote).then((x) => ({ x }), (e) => ({ e: String(e?.message ?? e) }))));
      ci.prs = {}; ci.errors = {};
      ci.repos.forEach((r, i) => { if (results[i].e) ci.errors[r.remote.slug] = results[i].e; else ci.prs[r.remote.slug] = results[i].x; });
      // GitLab pipelines: their jobs, for the chips.
      await Promise.all(ci.repos.filter((r) => r.remote.kind === "gitlab").flatMap((r) => (ci.prs[r.remote.slug] ?? []).filter((p) => p.pipeline).map(async (p) => {
        p.jobs = await gitlabJobs(r.remote, p.pipeline.id);
      })));
      announce(view);
      ci.at = Date.now();
      const all = Object.values(ci.prs).flat();
      setShared("status.ciProject", { key, fail: all.filter((p) => p.state === "fail").length, run: all.filter((p) => p.state === "run").length, at: ci.at });
    } catch (e) { ci.message = `Failed: ${e?.message ?? e}`; }
    ci.loading = false;
    cx.notify();
  });
}

// A notification when a PR turns red (not for the ones already red at the first load).
function announce(view) {
  const ci = view.ci;
  for (const r of ci.repos) for (const p of ci.prs[r.remote.slug] ?? []) {
    const id = `${r.remote.slug}#${p.number}`;
    if (!ci.first && p.state === "fail" && ci.states[id] && ci.states[id] !== "fail") {
      const owner = ownerOf(r, p);
      notify({ title: `CI failed · ${p.branch}`, body: `${repoName(r)} ${r.remote.kind === "gitlab" ? "!" : "#"}${p.number} ${p.title}${owner ? ` · agent ${owner.name}` : ""}`, level: "error", action: { name: "projects-status.ci" } });
    }
    ci.states[id] = p.state;
  }
  ci.first = false;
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
  if (!checking() && ci.project !== undefined && ci.project !== crumbKey() && !ci.loading) load(view, cx);
  const crumb = shared("projects.crumb");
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

  const repos = ci.repos.map((r) => ({ r, prs: (ci.prs[r.remote.slug] ?? []).slice().sort((a, b) => (ownerOf(r, b) ? 1 : 0) - (ownerOf(r, a) ? 1 : 0) || Date.parse(b.updated) - Date.parse(a.updated)) }));
  const total = repos.reduce((n, x) => n + x.prs.length, 0);
  return v_flex().id("ci").size_full().min_h(0).overflow_hidden().text_size(12.5).text_color(t.foreground)
    .child(h_flex().h(32).flex_none().px(14).gap(8).items_center()
      .child(div().font_medium().child("CI/CD"))
      .child(div().text_size(11).text_color(t.muted).truncate().child(`${crumb?.project ?? "Other"} · ${total} open`))
      .child(div().flex_1())
      .child(div().text_size(11).text_color(t.dim).child(ci.loading ? "loading…" : ci.at ? ago(new Date(ci.at).toISOString()) : ""))
      .child(button(t, "ci-reload", "↻", (cx) => load(view, cx), { h: 22, px: 7, tip: "Refresh" })))
    .child(v_flex().id("ci-list").flex_1().min_h(0).overflow_y_scrollbar()
      .children(repos.filter(({ r, prs }) => prs.length || ci.errors[r.remote.slug]).map(({ r, prs }) => v_flex()
        .child(h_flex().px(12).py(5).gap(6).items_center().bg(t.chrome ?? t.surface).text_size(11.5)
          .child(div().text_color(machineColour(r.machine)).child(r.machine))
          .child(div().font_semibold().child(repoName(r)))
          .child(div().text_color(t.dim).truncate().child(`${r.remote.kind} · ${r.remote.host}`))
          .child(div().flex_1())
          .child(div().id(`repo-${r.remote.slug}`).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(() => openUrl(r.remote.web)).child("open ↗")))
        .when(Boolean(ci.errors[r.remote.slug]), (e) => e.child(div().px(12).py(6).text_size(11.5).text_color(t.blocked).child(ci.errors[r.remote.slug])))
        .when(!prs.length && !ci.errors[r.remote.slug], (e) => e.child(div().px(12).py(6).text_size(11.5).text_color(t.dim).child(`no open ${r.remote.kind === "gitlab" ? "MRs" : "PRs"}`)))
        .children(prs.map((p) => prRow(r, p)))))
      .when(repos.some(({ r, prs }) => !prs.length && !ci.errors[r.remote.slug]), (e) => e.child(div().px(12).py(8).text_size(11.5).text_color(t.dim)
        .child(`No open ${repos.some(({ r }) => r.remote.kind === "gitlab") ? "MRs/PRs" : "PRs"}: ${repos.filter(({ r, prs }) => !prs.length && !ci.errors[r.remote.slug]).map(({ r }) => repoName(r)).join(", ")}`)))
      .when(!ci.repos.length, (e) => e.child(div().p(14).text_color(t.dim).child(ci.loading ? "Looking for the project's repos…" : "No repos with a remote in this project's spaces."))))
    .when(Boolean(ci.message), (e) => e.child(div().flex_none().px(12).py(6).border_t(1).border_color(t.border).text_size(11.5).text_color(ci.message.startsWith("Not") || ci.message.includes("failed") ? t.blocked : t.muted).truncate().child(ci.message)));
}

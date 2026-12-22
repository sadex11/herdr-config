// Data sources of the status bar and its panels. Everything goes through exec(): mods may not
// fetch without a network grant, and the tools (git, gh, glab, cswap, curl) carry their own auth.
//
// - Machines: the Beszel hub, as a read-only Beszel user (~/.config/herdr-beszel/reader.json:
//   {"url", "identity", "password", "machines": {"<beszel system>": "<hc machine>", ...}, "web"?}; "" = this
//   computer). curl reads the login from that file, so the password is never on a command line.
// - Claude usage: `cswap list --json` (claude-swap) on this computer.
// - Git: `git` on the machine of the focused pane, in its folder.
// - Forge: GitHub (`gh`) or GitLab (`glab`), always run here with -R/--repo, picked per repo from its
//   remote URL: github.com is GitHub, any other host is GitLab.

import { exec, home } from "herdr";

export const LOCAL = "mac";
const MACHINE_DEFAULTS = { [LOCAL]: "#23a0bd", "dev-vm": "#e17619", pi: "#e0b83a" };
export const machineColour = (m) => MACHINE_DEFAULTS[m ?? LOCAL] ?? "#7c96b1";
export const on = (machine) => (machine && machine !== LOCAL ? machine : undefined);

// ---- Beszel ----

const READER = () => `${home()}/.config/herdr-beszel/reader.json`;

export class Beszel {
  constructor() { this.token = null; this.config = null; this.error = null; }

  async loadConfig() {
    if (this.config) return this.config;
    const r = await exec("cat", [READER()], { timeout: 4000 });
    if (r.code !== 0) throw new Error("no Beszel login (~/.config/herdr-beszel/reader.json)");
    this.config = JSON.parse(r.stdout);
    return this.config;
  }

  async login() {
    const c = await this.loadConfig();
    const r = await exec("curl", ["-s", "-m", "8", "-H", "Content-Type: application/json", "-d", `@${READER()}`, `${c.url}/api/collections/users/auth-with-password`], { timeout: 10000 });
    const j = JSON.parse(r.stdout || "{}");
    if (!j.token) throw new Error(`Beszel login failed: ${j.message ?? (r.stderr || "no answer")}`);
    this.token = j.token;
  }

  async get(path) {
    const c = await this.loadConfig();
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!this.token) await this.login();
      const r = await exec("curl", ["-s", "-m", "8", "-w", "\n%{http_code}", "-H", `Authorization: ${this.token}`, `${c.url}${path}`], { timeout: 10000 });
      const cut = r.stdout.lastIndexOf("\n");
      const status = Number(r.stdout.slice(cut + 1));
      if (status === 401 || status === 403) { this.token = null; continue; }
      if (status !== 200) throw new Error(`Beszel ${status || "unreachable"}`);
      return JSON.parse(r.stdout.slice(0, cut));
    }
    throw new Error("Beszel refused the login");
  }

  machineOf(system) {
    const map = this.config?.machines ?? {};
    const m = Object.prototype.hasOwnProperty.call(map, system) ? map[system] : system;
    return m || LOCAL;
  }

  // [{ machine, system, id, status, cpu, mem, disk }]
  async systems() {
    const j = await this.get("/api/collections/systems/records?perPage=50&sort=name");
    return j.items.map((s) => ({
      id: s.id, system: s.name, machine: this.machineOf(s.name), status: s.status,
      cpu: s.info?.cpu ?? null, mem: s.info?.mp ?? null, disk: s.info?.dp ?? null,
      cores: s.info?.c ?? null, uptime: s.info?.u ?? null,
    })).sort((a, b) => (a.machine === LOCAL ? -1 : b.machine === LOCAL ? 1 : a.machine.localeCompare(b.machine)));
  }

  // The last hour, one point a minute: [{ at, cpu, mem, memUsed, memTotal }]
  async history(systemId, minutes = 60) {
    const since = new Date(Date.now() - minutes * 60000).toISOString().replace("T", " ").slice(0, 19);
    const filter = encodeURIComponent(`(system='${systemId}' && type='1m' && created>='${since}')`);
    const j = await this.get(`/api/collections/system_stats/records?perPage=${minutes + 5}&sort=created&fields=created,stats&filter=${filter}`);
    return j.items.map((x) => ({ at: x.created, cpu: x.stats?.cpu ?? 0, mem: x.stats?.mp ?? 0, memUsed: x.stats?.mu ?? null, memTotal: x.stats?.m ?? null }));
  }
}

// ---- cswap ----

export async function cswapList() {
  const r = await exec("cswap", ["list", "--json"], { timeout: 20000 });
  if (r.code !== 0 && !r.stdout.trim().startsWith("{")) throw new Error((r.stderr || r.stdout).trim().split("\n").pop() || "cswap failed");
  const j = JSON.parse(r.stdout);
  return {
    active: j.activeAccountNumber,
    accounts: (j.accounts ?? []).map((a) => ({
      n: a.number, email: a.email, alias: a.alias ?? null, active: !!a.active, disabled: !!a.disabled,
      threshold: a.threshold ?? null, status: a.usageStatus, plan: a.plan?.label ?? null,
      org: a.organizationName ?? null, loginExpires: a.loginExpiresAt ?? null, ageSec: a.usageAgeSeconds ?? null,
      five: a.usage?.fiveHour ?? null, seven: a.usage?.sevenDay ?? null, spend: a.usage?.spend ?? null,
      scoped: a.usage?.scoped ?? [],
    })),
  };
}

// cswap's text-only views: priorities and the global switch-away threshold.
export async function cswapExtras() {
  const [p, t, c] = await Promise.all([
    exec("cswap", ["priority"], { timeout: 10000 }),
    exec("cswap", ["threshold"], { timeout: 10000 }),
    exec("cswap", ["menubar", "--service-status"], { timeout: 10000 }),
  ]);
  const priority = {};
  for (const line of p.stdout.split("\n")) {
    const m = line.match(/Account-(\d+)\s+\S+\s+(-?\d+)\s*$/);
    if (m) priority[Number(m[1])] = Number(m[2]);
  }
  const global = Number(t.stdout.match(/global default\s+(\d+)%/)?.[1] ?? NaN);
  const auto = /auto-switch:\s*on/.test(c.stdout) ? "on" : /auto-switch:\s*off/.test(c.stdout) ? "off" : null;
  const menubar = /running/.test(c.stdout);
  return { priority, threshold: Number.isFinite(global) ? global : null, auto, menubar };
}

export const label = (a) => a ? (a.alias || (a.email ?? "").split("@")[0] || `#${a.n}`) : "";

// ---- git ----

// Branch, upstream ahead/behind, changed files, the default branch and how far HEAD is ahead of it,
// and the remote URL, in one call on the pane's machine.
const GIT_SCRIPT = `cd "$1" 2>/dev/null || exit 3
top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 4
echo "top $top"
git status --porcelain=v2 --branch 2>/dev/null | awk '/^# branch\\./{print} /^[12u?] /{n++} END{print "changed " n+0}'
def=$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null)
[ -z "$def" ] && for b in origin/main origin/master main master; do git rev-parse -q --verify "$b" >/dev/null && def=$b && break; done
echo "default $def"
[ -n "$def" ] && echo "vsdefault $(git rev-list --left-right --count "$def"...HEAD 2>/dev/null)"
echo "remote $(git remote get-url origin 2>/dev/null)"`;

export async function gitInfo(machine, dir) {
  const r = await exec("sh", ["-c", GIT_SCRIPT, "sh", dir], { on: on(machine), timeout: 8000 });
  if (r.code !== 0) return null;
  const info = { top: null, branch: null, upstream: null, ahead: 0, behind: 0, changed: 0, base: null, baseBehind: 0, baseAhead: 0, remote: null };
  for (const line of r.stdout.split("\n")) {
    const [k, ...rest] = line.split(" ");
    const v = rest.join(" ");
    if (k === "top") info.top = v;
    else if (k === "changed") info.changed = Number(v) || 0;
    else if (k === "default") info.base = v || null;
    else if (k === "remote") info.remote = v || null;
    else if (k === "vsdefault") { const [b, a] = v.split(/\s+/).map(Number); info.baseBehind = b || 0; info.baseAhead = a || 0; }
    else if (k === "#" && rest[0] === "branch.head") info.branch = rest[1] === "(detached)" ? null : rest[1];
    else if (k === "#" && rest[0] === "branch.upstream") info.upstream = rest[1];
    else if (k === "#" && rest[0] === "branch.ab") { info.ahead = Number(rest[1]) || 0; info.behind = Math.abs(Number(rest[2]) || 0); }
  }
  return info;
}

// ---- forge ----

// "git@github.com:o/r.git", "https://user@gitlab.x.cz/g/sub/r.git" -> { kind, host, path, slug }
export function parseRemote(url) {
  if (!url) return null;
  let host, path;
  const ssh = url.match(/^(?:ssh:\/\/)?(?:[^@/]+@)?([^:/]+)[:/](?!\/)(.+?)(?:\.git)?\/?$/);
  const http = url.match(/^https?:\/\/(?:[^@/]+@)?([^/]+)\/(.+?)(?:\.git)?\/?$/);
  if (http) [, host, path] = http; else if (ssh) [, host, path] = ssh; else return null;
  host = host.replace(/:\d+$/, "");
  const kind = host === "github.com" ? "github" : "gitlab";
  return { kind, host, path, slug: kind === "github" ? path : `${host}/${path}`, web: `https://${host}/${path}` };
}

const state = (s) => {
  s = String(s ?? "").toLowerCase();
  if (["success", "passed", "neutral", "skipped", "skipping", "pass"].includes(s)) return "ok";
  if (["failure", "failed", "error", "timed_out", "action_required", "cancelled", "canceled", "startup_failure", "fail"].includes(s)) return "fail";
  if (["manual", "blocked"].includes(s)) return "manual";
  return "run";
};

export function rollup(jobs) {
  if (!jobs.length) return "none";
  if (jobs.some((j) => j.state === "fail")) return "fail";
  if (jobs.some((j) => j.state === "run")) return "run";
  return "ok";
}

// The useful line of a failed command's output (glab prints "ERROR" on a line of its own).
const why = (r, tool) => (r.stderr || r.stdout || "").split("\n").map((l) => l.trim()).filter((l) => l && !/^error:?$/i.test(l)).pop() || `${tool} failed`;

// Open PRs / MRs of a repo with their checks: [{ number, title, branch, url, draft, author, updated, state, jobs, pipeline }]
export async function listPRs(remote) {
  if (remote.kind === "github") {
    const r = await exec("gh", ["pr", "list", "-R", remote.slug, "--state", "open", "--limit", "30", "--json", "number,title,headRefName,url,isDraft,author,updatedAt,statusCheckRollup,reviewDecision,mergeable"], { timeout: 20000 });
    if (r.code !== 0) throw new Error(why(r, "gh"));
    return JSON.parse(r.stdout).map((p) => {
      const jobs = (p.statusCheckRollup ?? []).map((c) => ({
        name: c.name ?? c.context ?? "check", state: state(c.conclusion || c.state || c.status),
        url: c.detailsUrl ?? c.targetUrl ?? null, id: (c.detailsUrl ?? "").match(/\/runs\/(\d+)/)?.[1] ?? null,
        job: (c.detailsUrl ?? "").match(/\/job\/(\d+)/)?.[1] ?? null,
      }));
      return { number: p.number, title: p.title, branch: p.headRefName, url: p.url, draft: p.isDraft, author: p.author?.login ?? "", updated: p.updatedAt, review: p.reviewDecision ?? null, jobs, state: rollup(jobs) };
    });
  }
  const r = await exec("glab", ["mr", "list", "-R", remote.slug, "-F", "json", "-P", "30"], { timeout: 20000 });
  if (r.code !== 0) throw new Error(why(r, "glab"));
  const mrs = JSON.parse(r.stdout || "[]");
  // The MR list carries no pipeline: ask for each MR's latest one.
  const pipes = await Promise.all(mrs.map((m) => gitlabApi(remote, `projects/${encodeURIComponent(remote.path)}/merge_requests/${m.iid}/pipelines?per_page=1`).then((x) => x?.[0] ?? null, () => null)));
  return mrs.map((m, i) => {
    const p = pipes[i];
    return { number: m.iid, title: m.title, branch: m.source_branch, url: m.web_url, draft: !!(m.draft ?? m.work_in_progress), author: m.author?.username ?? "", updated: m.updated_at, review: null, pipeline: p ? { id: p.id, state: state(p.status), url: p.web_url } : null, jobs: [], state: p ? state(p.status) : "none" };
  });
}

async function gitlabApi(remote, path, method) {
  const r = await exec("glab", ["api", "--hostname", remote.host, ...(method ? ["-X", method] : []), path], { timeout: 20000 });
  if (r.code !== 0) throw new Error(why(r, "glab api"));
  return JSON.parse(r.stdout || "null");
}

// GitLab: the jobs of a pipeline (glab api, the REST endpoint).
export async function gitlabJobs(remote, pipelineId) {
  const list = await gitlabApi(remote, `projects/${encodeURIComponent(remote.path)}/pipelines/${pipelineId}/jobs?per_page=50`).catch(() => []);
  return (list ?? []).map((j) => ({ name: j.name, stage: j.stage, state: state(j.status), url: j.web_url, job: String(j.id) }));
}

// The end of a failed job's log (last `lines` lines).
export async function jobLog(remote, job, lines = 60) {
  let r;
  if (remote.kind === "github") r = await exec("gh", ["run", "view", "-R", remote.slug, "--job", job.job, "--log-failed"], { timeout: 30000 });
  else r = await exec("glab", ["api", "--hostname", remote.host, `projects/${encodeURIComponent(remote.path)}/jobs/${job.job}/trace`], { timeout: 30000 });
  const text = (r.stdout || r.stderr || "").replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").replace(/\r/g, "");
  // gh prefixes each line with "<job>\t<step>\t<time> ": keep the message.
  const clean = text.split("\n").map((l) => remote.kind === "github" ? l.replace(/^[^\t]*\t[^\t]*\t\S+\s?/, "") : l);
  return clean.filter((l) => l.trim()).slice(-lines);
}

export async function rerunJob(remote, job, pipeline) {
  if (remote.kind === "github") return exec("gh", ["run", "rerun", job.id, "-R", remote.slug, "--failed"], { timeout: 30000 });
  if (pipeline) return exec("glab", ["api", "--hostname", remote.host, "-X", "POST", `projects/${encodeURIComponent(remote.path)}/pipelines/${pipeline.id}/retry`], { timeout: 30000 });
  return exec("glab", ["api", "--hostname", remote.host, "-X", "POST", `projects/${encodeURIComponent(remote.path)}/jobs/${job.job}/retry`], { timeout: 30000 });
}

// CI of one branch, for the status bar: { pr, prUrl, state, passed, total, url } or null.
// GitHub: the latest workflow runs of the branch's newest commit; GitLab: its latest pipeline's jobs.
export async function branchCI(remote, branch) {
  if (remote.kind === "github") {
    const [runs, prs] = await Promise.all([
      exec("gh", ["run", "list", "-R", remote.slug, "-b", branch, "-L", "20", "--json", "databaseId,status,conclusion,workflowName,url,headSha"], { timeout: 20000 }),
      exec("gh", ["pr", "list", "-R", remote.slug, "--head", branch, "--state", "open", "--json", "number,url"], { timeout: 20000 }),
    ]);
    const pr = prs.code === 0 ? JSON.parse(prs.stdout || "[]")[0] ?? null : null;
    const all = runs.code === 0 ? JSON.parse(runs.stdout || "[]") : [];
    const sha = all[0]?.headSha;
    const latest = new Map();
    for (const x of all.filter((x) => x.headSha === sha)) if (!latest.has(x.workflowName)) latest.set(x.workflowName, x);
    const jobs = [...latest.values()].map((x) => ({ state: state(x.conclusion || x.status), url: x.url }));
    if (!jobs.length && !pr) return null;
    return { pr: pr?.number ?? null, prUrl: pr?.url ?? null, state: rollup(jobs), passed: jobs.filter((j) => j.state === "ok").length, total: jobs.length, url: pr?.url ?? jobs[0]?.url ?? null };
  }
  const project = encodeURIComponent(remote.path);
  const [pipes, mrs] = await Promise.all([
    gitlabApi(remote, `projects/${project}/pipelines?ref=${encodeURIComponent(branch)}&per_page=1`).catch(() => []),
    gitlabApi(remote, `projects/${project}/merge_requests?state=opened&source_branch=${encodeURIComponent(branch)}&per_page=1`).catch(() => []),
  ]);
  const p = pipes?.[0], mr = mrs?.[0];
  if (!p && !mr) return null;
  const jobs = p ? await gitlabJobs(remote, p.id) : [];
  return { pr: mr?.iid ?? null, prUrl: mr?.web_url ?? null, state: p ? state(p.status) : "none", passed: jobs.filter((j) => j.state === "ok").length, total: jobs.length, url: mr?.web_url ?? p?.web_url ?? null };
}

// ---- small helpers ----

export const ago = (iso) => {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return `${Math.round(s)}s`;
  if (s < 5400) return `${Math.round(s / 60)}m`;
  if (s < 129600) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
};

export const level = (pct, warn = 70, bad = 90) => (pct == null ? "dim" : pct >= bad ? "bad" : pct >= warn ? "warn" : "ok");

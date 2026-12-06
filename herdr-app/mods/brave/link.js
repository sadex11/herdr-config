// Cmd-click on a URL in any Herdr terminal, on any machine: open it in Brave on this Mac.
// A localhost address in a terminal of another machine would point at this Mac, not at that
// machine's dev server, so it is not opened: a toast says so.

import { exec, notify } from "herdr";

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]", "::1", "0.0.0.0"]);

export async function handleLink({ link, source }) {
  if (link.kind !== "url") return "pass";
  let u;
  try { u = new URL(link.url); } catch { return "pass"; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return "pass";
  if (source?.machine && LOCAL.has(u.hostname)) {
    notify({
      title: `${u.host} is on ${source.machine}`,
      body: `It would open this Mac's own ${u.hostname}. Forward the port first (ssh -L ${u.port || 80}:localhost:${u.port || 80} ${source.machine}), then click again.`,
      level: "warning",
    });
    return "handled";
  }
  const r = await exec("open", ["-a", "Brave Browser", link.url]);
  if (r.code !== 0) {
    notify({ title: "Could not open Brave", body: (r.stderr || r.stdout || "").trim().slice(0, 200), level: "error" });
  }
  return "handled";
}

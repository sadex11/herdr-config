// Finding files and lines in the project's folders, on each folder's machine.
// Names: `git ls-files` of each repo (the folder's, or the repos directly under it). Text: `rg` where it
// is installed, else `git grep`. Smart case: a query with a capital letter matches case. Fixed strings.

import { exec } from "herdr";

const LOCAL = "mac";
export const on = (m) => (m && m !== LOCAL ? m : undefined);

// $1 folder, $2 query, $3 files|text, $4 limit. Prints paths relative to $1 (files) or path:line:text.
const SCRIPT = `cd "$1" 2>/dev/null || exit 0
q=$2; mode=$3; lim=$4
ci=-i; case "$q" in *[ABCDEFGHIJKLMNOPQRSTUVWXYZ]*) ci= ;; esac
one() {
  d=$1
  if [ "$mode" = files ]; then git -C "$d" ls-files --cached --others --exclude-standard 2>/dev/null | grep $ci -F -- "$q" | sed "s|^|$d/|"
  elif command -v rg >/dev/null 2>&1; then (cd "$d" && rg --no-heading --line-number --color never $ci -F --max-columns 400 --max-count 20 -- "$q" . </dev/null 2>/dev/null) | sed "s|^\\./||; s|^|$d/|"
  else git -C "$d" grep -n -I $ci -F -- "$q" 2>/dev/null | sed "s|^|$d/|"; fi
}
{ if git rev-parse --show-toplevel >/dev/null 2>&1; then one .; else for d in */; do d=\${d%/}; { [ -d "$d/.git" ] || [ -f "$d/.git" ]; } && one "$d"; done; fi; } | sed 's|^\\./||' | head -n "$lim"`;

// [{ path (absolute), rel, line?, text? }], at most limit per place.
export async function findIn(place, query, mode, limit = 200) {
  const r = await exec("sh", ["-c", SCRIPT, "sh", place.folder, query, mode, String(limit)], { on: on(place.machine), timeout: 20000 });
  const base = place.folder.replace(/\/+$/, "");
  return r.stdout.split("\n").filter(Boolean).map((l) => {
    if (mode === "files") return { rel: l, path: `${base}/${l}` };
    const m = l.match(/^(.*?):(\d+):(.*)$/);
    return m ? { rel: m[1], path: `${base}/${m[1]}`, line: Number(m[2]), text: m[3] } : null;
  }).filter(Boolean);
}

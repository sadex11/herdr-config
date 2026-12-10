#!/usr/bin/env bash
# Install this repo's Herdr configuration.
#
#   ./install.sh                 the app files (mods, layout, settings) and the hc templates on this computer
#   ./install.sh app             only the app files
#   ./install.sh templates [m…]  the hc templates here, and on each named hc machine (hc machine ls), e.g. dev-vm pi
#
# The app files go to $HERDR_APP_HOME (default ~/.config/herdr-app); a file that would change is backed up first as
# <file>.bak-<date>. Saving a mod or layout reloads it in a running window. Templates go to
# ~/.config/herdr-core/templates on each machine (hc looks a template up on the machine it runs on).
set -euo pipefail
shopt -s nullglob

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
stamp="$(date +%Y-%m-%d)"

copy() { # copy <from> <to>, backing up a different existing file
  local from="$1" to="$2"
  mkdir -p "$(dirname "$to")"
  if [[ -f "$to" ]] && ! cmp -s "$from" "$to"; then cp "$to" "$to.bak-$stamp"; fi
  cp "$from" "$to"
}

install_app() {
  for f in "$here"/herdr-app/mods/*/*.js "$here"/herdr-app/mods/*/*.svg "$here"/herdr-app/mods/*/mod.json "$here"/herdr-app/layouts/*.json; do
    copy "$f" "$app/${f#"$here"/herdr-app/}"
  done
  # Merge the settings patch into settings.json (only the keys it names).
  python3 - "$app/settings.json" "$here/herdr-app/settings.patch.json" <<'PY'
import json, os, sys
target, patch = sys.argv[1], json.load(open(sys.argv[2]))
data = json.load(open(target)) if os.path.exists(target) else {}
def merge(a, b):
    for k, v in b.items():
        if isinstance(v, dict) and isinstance(a.get(k), dict): merge(a[k], v)
        else: a[k] = v
merge(data, patch)
open(target, "w").write(json.dumps(data, indent=2) + "\n")
PY
  # Merge the key bindings into keys.json: only the keys the patch names, in its sections (layout:projects).
  python3 - "$app/keys.json" "$here/herdr-app/keys.patch.json" "$stamp" <<'PY'
import json, os, shutil, sys
target, patch, stamp = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]
data = json.load(open(target)) if os.path.exists(target) else {}
before = json.dumps(data, sort_keys=True)
for section, keys in patch.items():
    data.setdefault(section, {}).update(keys)
if json.dumps(data, sort_keys=True) != before:
    if os.path.exists(target): shutil.copy(target, f"{target}.bak-{stamp}")
    open(target, "w").write(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
PY
  # Projects (groups of folders) for the rail: an example, only when there is no file yet.
  if [[ ! -f "$app/space-groups.json" ]]; then cp "$here/herdr-app/space-groups.example.json" "$app/space-groups.json"; fi
  if command -v herdr-app >/dev/null; then
    for m in "$here"/herdr-app/mods/*/; do herdr-app check "$app/mods/$(basename "$m")"; done
    echo "Switch to the layout with: herdr-app do layout.switch --name projects"
  fi
}

install_templates() {
  for f in "$here"/herdr-core/templates/*.md; do copy "$f" "$HOME/.config/herdr-core/templates/$(basename "$f")"; done
  for m in "$@"; do
    for f in "$here"/herdr-core/templates/*.md; do
      hc file write --on "$m" ".config/herdr-core/templates/$(basename "$f")" < "$f" >/dev/null
    done
    echo "templates on $m: $(hc exec --on "$m" -- hc templates --json | python3 -c 'import json,sys; print(" ".join(t["name"] for t in json.load(sys.stdin)["templates"]))')"
  done
}

case "${1:-all}" in
  all) install_app; install_templates ;;
  app) install_app ;;
  templates) shift; install_templates "$@" ;;
  *) echo "usage: $0 [all | app | templates [machine...]]" >&2; exit 2 ;;
esac

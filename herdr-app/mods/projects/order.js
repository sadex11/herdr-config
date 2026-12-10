// Order inside a project's panel. Pure: plain node tests it (test/order.test.mjs).
// Always by name, so a space renamed (a space nobody named is called after where its first
// terminal is, so it changes when that folder changes) or an agent retitled moves to its place.

// Herdr's script engine has no Intl, so the natural order is done by hand: runs of digits compare
// by value, the rest case-blind.
const chunks = (s) => s.toLowerCase().match(/\d+|\D+/g) ?? [];

/** Compares two names: case-blind, numbers by value ("ds-9" before "ds-10"); empty names last. */
export function byName(a, b) {
  const x = String(a ?? "").trim(), y = String(b ?? "").trim();
  if (!x || !y) return (!x) - (!y);
  const p = chunks(x), q = chunks(y);
  for (let i = 0; i < Math.min(p.length, q.length); i++) {
    const m = p[i], n = q[i];
    const dm = /^\d/.test(m), dn = /^\d/.test(n);
    if (dm && dn) { const d = Number(m) - Number(n); if (d) return d < 0 ? -1 : 1; if (m.length !== n.length) return m.length - n.length; continue; }
    if (m !== n) return m < n ? -1 : 1;
  }
  return p.length - q.length || (x < y ? -1 : x > y ? 1 : 0);
}

/**
 * Spaces: the project's root (wide) first, then by name, then by machine (this computer first),
 * then Herdr's order. rows: [{ wide, name, machine, index }]
 */
export function compareSpaces(local) {
  return (a, b) => ((b.wide ? 1 : 0) - (a.wide ? 1 : 0)) || byName(a.name, b.name)
    || ((a.machine !== local) - (b.machine !== local)) || byName(a.machine, b.machine) || ((a.index ?? 0) - (b.index ?? 0));
}

/** Agents in a space: by the name shown, then by address so equal names keep a stable order. */
export function compareAgents(a, b) {
  return byName(a.name, b.name) || String(a.address).localeCompare(String(b.address));
}

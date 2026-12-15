// Status bar, right-panel tabs and popovers around the panes (layout "projects").
// One mod, several roles (props.role), so they share data.js; mods cannot import each other.
//   bar       the status bar under the panes (bar.js)
//   machines  CPU / memory popover (machines.js)
//   accounts  the Claude accounts popup: click one to switch (accounts.js)
//   usage     the full cswap window, from the popup's "Manage…" (usage.js)
//   term      title bar of a terminal window (term.js)
//   ci        the CI/CD tab of the right panel (ci.js)
//   dock      the icon strip on the right edge (dock.js)

import { View } from "gpui-kit";
import { props } from "herdr";
import { initBar, renderBar } from "./bar.js";
import { initMachines, renderMachines } from "./machines.js";
import { initUsage, renderUsage, releaseUsage } from "./usage.js";
import { initAccounts, renderAccounts } from "./accounts.js";
import { renderTerm } from "./term.js";
import { initCI, renderCI } from "./ci.js";
import { renderDock } from "./dock.js";

const ROLES = {
  bar: { init: initBar, render: renderBar },
  machines: { init: initMachines, render: renderMachines },
  usage: { init: initUsage, render: renderUsage, close: releaseUsage },
  accounts: { init: initAccounts, render: renderAccounts },
  term: { render: renderTerm },
  ci: { init: initCI, render: renderCI },
  dock: { render: renderDock },
};

export default class Status extends View {
  init(p, cx) {
    this.role = ROLES[(props() ?? p ?? {}).role] ? (props() ?? p).role : "bar";
    ROLES[this.role].init?.(this, cx);
  }

  render(cx) {
    return ROLES[this.role].render(this, cx);
  }

  async close() {
    ROLES[this.role].close?.(this);
  }
}

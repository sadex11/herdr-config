// Status bar, right-panel tabs and popovers around the panes (layout "projects").
// One mod, several roles (props.role), so they share data.js; mods cannot import each other.
//   bar       the status bar under the panes (bar.js)
//   machines  CPU / memory popover (machines.js)
//   usage     the cswap window (usage.js)
//   term      title bar of a terminal window (term.js)

import { View } from "gpui-kit";
import { props } from "herdr";
import { initBar, renderBar } from "./bar.js";
import { initMachines, renderMachines } from "./machines.js";
import { initUsage, renderUsage, releaseUsage } from "./usage.js";
import { renderTerm } from "./term.js";

const ROLES = {
  bar: { init: initBar, render: renderBar },
  machines: { init: initMachines, render: renderMachines },
  usage: { init: initUsage, render: renderUsage, close: releaseUsage },
  term: { render: renderTerm },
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

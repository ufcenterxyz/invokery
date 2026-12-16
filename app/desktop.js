const { setTimeout: sleep } = require("node:timers/promises");
const { screen } = require("electron");
const { inside } = require("./displays");
const { detailPlan } = require("./detail");
const { windowAction } = require("./window-actions");
const workspace = require("./workspace");
const { publicView, namedStatus, appList, presence } = require("./visibility");
const { foreground } = workspace;
const { queries, perform, pixel, pathFor } = require("./actions");
const driver = require("./native");
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
class Desktop {
  constructor({ mode, mark, notify, layout, captureDetail }) {
    Object.assign(this, { mode, mark, notify, layout, captureDetail });
  }
  observe(inventory = true) {
    return publicView(workspace.snapshot(this.layout), { inventory });
  }
  async inspect(step, valid) {
    const { action, app } = step;
    const snapshot = workspace.snapshot(this.layout);
    const result = {
      status: "performed",
      action,
      view: publicView(snapshot, { inventory: action === "inspect_desktop" }),
    };
    if (action === "look_closer") {
      const plan = detailPlan(this.layout, step, snapshot);
      if (!plan)
        return {
          ...result,
          unavailable:
            "No visible target here. Specify a shared display number or a point on one.",
        };
      const image = await this.captureDetail(plan);
      if (!valid()) return { status: "interrupted" };
      if (!image)
        return {
          ...result,
          unavailable:
            "No fresh detail frame. Check the next video frame or request a shared display.",
        };
      return { ...result, display: plan.display, inVideo: plan.inVideo, image };
    }
    if (action === "inspect_desktop") {
      result.geometry = {
        units: "macOS points",
        videoBounds: this.layout.bounds,
        displays: this.layout.displays.map((d) => ({
          ...d,
          primary: d.number === 1,
          shared: this.layout.selected.includes(d),
        })),
        cursor: screen.getCursorScreenPoint(),
      };
    }
    if (action === "list_apps") {
      const apps = appList(snapshot);
      return { ...result, apps: apps ?? workspace.applications() };
    }
    const target = app ? workspace.running(app, snapshot?.apps) : null;
    if (app && !target?.pid)
      return { ...result, requestedApp: namedStatus(snapshot, target) };
    if (action === "list_windows") {
      result.windows = workspace.windows(target?.pid).map((w) => {
        const status = presence(snapshot, w.pid, w.rect, w.windowId);
        if (status.state === "not_on_current_desktop" && w.onCurrentDesktop)
          return { ...w, state: "unknown", visibleOnStream: null };
        return { ...w, ...status };
      });
    }
    if (target && action === "inspect_desktop") {
      result.requestedApp = namedStatus(snapshot, target);
    }
    if (!valid()) return { status: "interrupted" };
    return result;
  }
  async execute(step, valid) {
    const { bounds, selected } = this.layout;
    if (!valid()) return { status: "interrupted" };
    if (queries.includes(step.action)) return this.inspect(step, valid);
    if (this.mode !== "agent" && step.action !== "point")
      return { status: "blocked", reason: "Select Agent to control your Mac." };
    if (step.action === "wait") {
      const start = performance.now();
      const interval = step.interval_ms ?? 800;
      while (valid() && performance.now() - start < interval) {
        await sleep(Math.min(120, interval - (performance.now() - start)));
      }
      return valid()
        ? { status: "performed", action: "wait", view: this.observe(false) }
        : { status: "interrupted" };
    }
    if (step.action !== "point" && !driver.accessibility())
      return {
        status: "blocked",
        reason: "macOS Accessibility permission is missing.",
      };
    if (["open_app", "focus_app", "inspect_window"].includes(step.action)) {
      const result = await windowAction(step, valid, {
        workspace,
        layout: this.layout,
        sleep,
      });
      if (valid() && result.status === "performed")
        this.notify(
          result.app +
            " · " +
            (result.visibleOnStream === null
              ? "visibility unknown"
              : result.visibleOnStream
                ? "in front"
                : "outside shared area"),
        );
      return result;
    }
    const pointer = step.x != null || step.points;
    // Agent can target visible controls and other windows directly, even the Dock.
    // A keyboard event still belongs to the app that was focused when it began.
    const target = step.action === "point" || pointer ? null : foreground();
    const points =
      step.points || step.action === "drag"
        ? pathFor(step, bounds)
        : step.x == null
          ? []
          : [pixel(step, bounds)];
    const ends = points.length > 1 ? [points[0], points.at(-1)] : points;
    if (ends.some((p) => !selected.some((d) => inside(p, d.bounds))))
      return { status: "blocked", reason: "Outside the shared screens." };
    const mouse = screen.getCursorScreenPoint();
    const check = (expected = mouse) => {
      if (!valid() || dist(expected, screen.getCursorScreenPoint()) > 9)
        throw Error("Interrupted");
      if (target && (foreground().pid !== target.pid || driver.physicalInput()))
        throw Error("Control taken");
    };
    check();
    await perform(step, { driver, check, bounds, mark: this.mark, sleep });
    this.notify(step.action.replaceAll("_", " "));
    // Let the changed display reach the video stream before the next decision.
    await sleep(step.action === "key_sequence" ? 190 : 350);
    return { status: "performed", action: step.action };
  }
}
module.exports = { Desktop, foreground };

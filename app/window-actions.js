const { presence } = require("./visibility");
const failure = (reason) => ({ status: "blocked", reason });

// NSWorkspace activates an app. WindowServer tells us whether it has any
// exposed windows. Only the shared image can establish which UI is visible.
async function windowAction(step, valid, { layout, workspace, sleep }) {
  const current = () => {
    try {
      return workspace.foreground();
    } catch {
      return null;
    }
  };
  const observe = (target) => {
    const snapshot = workspace.snapshot(layout);
    if (!snapshot || snapshot.frontPid !== target.pid) return null;
    const view = presence(snapshot, target.pid);
    if (!view.displays?.length) return null;
    return {
      status: "performed",
      action: step.action,
      app: target.name,
      frontmost: true,
      display: view.displays[0],
      displays: view.displays,
      visibleOnStream: view.visibleOnStream,
    };
  };
  if (!valid()) return failure("Interrupted.");
  if (step.action === "inspect_window") {
    const target = current();
    return (
      (target && observe(target)) || failure("No visible foreground window.")
    );
  }
  if (!["open_app", "focus_app"].includes(step.action))
    return failure("Use the visible title bar and drag coordinates.");
  const app = workspace.resolve(step.app);
  if (!app)
    return failure(
      "Installed application not found. Check the application name.",
    );
  if (!valid()) return failure("Interrupted.");
  workspace.launch(app);
  const deadline = Date.now() + 6500;
  let acquired;
  for (let i = 0; i < 38 && valid() && Date.now() < deadline; i++) {
    await sleep(i < 4 ? 95 : 160);
    if (!valid()) return failure("Interrupted.");
    const target = current();
    if (!target) continue;
    if (acquired && target.pid !== acquired)
      return failure("Focus changed after launching the app.");
    if (target.id !== app.id) continue;
    acquired = target.pid;
    if (!observe(target)) continue;
    // A Space transition can temporarily expose the wrong window.
    await sleep(180);
    if (!valid()) return failure("Interrupted.");
    const now = current();
    if (!now) continue;
    if (now.pid !== acquired)
      return failure("Focus changed after launching the app.");
    const result = observe(now);
    if (result) return result;
  }
  return failure(
    acquired
      ? "The app is in front but no exposed window was confirmed. Check the latest image."
      : "The requested app did not reach the foreground.",
  );
}
module.exports = { windowAction };

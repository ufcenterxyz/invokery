const test = require("node:test");
const assert = require("node:assert/strict");
const {
  analyze,
  publicView,
  presence,
  namedStatus,
  appList,
} = require("../app/visibility");
const { validate } = require("../app/actions");
const s1 = { number: 1, bounds: { x: 0, y: 0, width: 500, height: 350 } };
const s2 = { number: 2, bounds: { x: -500, y: 0, width: 500, height: 350 } };
const layout = { displays: [s1, s2], selected: [s1, s2] };
const win = (pid, rect = s1.bounds, alpha = 1) => ({
  pid,
  name: "App " + pid,
  rect,
  alpha,
});
const left = { ...s1.bounds, width: 200 },
  right = { ...left, x: 200, width: 300 };
test("overlapping opaque windows are subtracted as a union per screen", () => {
  const snapshot = analyze(
    layout,
    [win(1, left), win(2, right), win(3), win(4, s2.bounds)],
    1,
  );
  const view = publicView(snapshot);
  assert.equal(view.frontmost, "App 1");
  assert.deepEqual(
    view.displays[0].apps.map((a) => a.app),
    ["App 1", "App 2"],
  );
  assert.deepEqual(view.displays[1].apps, [
    { app: "App 4", fillsDisplay: true },
  ]);
  assert.equal(presence(snapshot, 3).state, "covered");
  assert.equal(presence(snapshot, 2).visibleOnStream, true);
});
test("overlapping duplicates don't hide the rest of a window, and transparent overlays are not opaque", () => {
  const v = publicView(
    analyze(
      layout,
      [win(1, left), win(1, left), win(2, right, 0.4), win(3)],
      1,
    ),
  );
  assert.deepEqual(v.displays[0].apps, [
    { app: "App 1" },
    { app: "App 2" },
    { app: "App 3", partial: true, fillsDisplay: true },
  ]);
});
test("a full-screen app covers other apps on one monitor only", () => {
  const rect = { x: -400, y: 10, width: 740, height: 300 };
  const v = analyze(layout, [win(1), win(3, rect), win(2)], 1);
  assert.deepEqual(presence(v, 3).displays, [2]);
  assert.equal(presence(v, 2).state, "covered");
  assert.equal("fullScreen" in namedStatus(v, { pid: 1 }), false);
  assert.equal(publicView(v).displays[1].apps[0].partial, true);
});
test("a different visible window in the same app cannot prove visibility of the focused window", () => {
  const v = analyze(layout, [win(7, left), win(1, left), win(1, right)], 7);
  assert.equal(presence(v, 1, left).state, "covered");
  assert.equal(presence(v, 1, right).state, "visible");
});
test("unshared video, hidden, off-Space, absent and unknown stay distinct", () => {
  const v = analyze({ ...layout, selected: [s1] }, [win(3, s2.bounds)], 3);
  assert.equal(publicView(v).displays[1].shared, false);
  assert.equal(publicView(v).frontmost, "App 3");
  assert.equal(presence(v, 3).state, "outside_shared_displays");
  assert.equal(presence(v, 3).visibleOnStream, false);
  assert.equal(namedStatus(v, { pid: 9, hidden: true }).state, "hidden");

  assert.equal(namedStatus(v, { pid: 9 }).state, "not_on_current_desktop");
  assert.equal(namedStatus(v, { pid: null }).state, "not_running");
  assert.equal(presence(null, 3).visibleOnStream, null);
});
test("complete inventory includes every service, duplicate instance and background app", () => {
  const v = analyze(layout, [], 31);
  v.apps = Array.from({ length: 720 }, (_, i) => ({
    pid: i + 1,
    name: "Example " + (i % 42),
    kind: i % 2 ? "service" : "accessory",
    hidden: i % 3 === 0,
  }));
  assert.deepEqual(
    publicView(v).runningApps,
    v.apps.map((a) => a.name),
  );
  assert.equal(publicView(v).hiddenApps.length, 240);
  assert.deepEqual(
    appList(v).map((a) => a.pid),
    v.apps.map((a) => a.pid),
  );
  assert.equal(appList(v).find((a) => a.frontmost).pid, 31);
});
test("Guide and Agent reject removed control inspection and fields on inventory queries", () => {
  for (const mode of ["guide", "agent"]) {
    const step = {
      action: "inspect_controls",
      app: "org.example.Test",
      window: 2,
      path: [2, 5, 1, 4],
    };
    assert.throws(() => validate(mode, step));
    assert.throws(() => validate(mode, { ...step, path: [0] }));
    assert.throws(() => validate(mode, { ...step, raise: true }));
    assert.throws(() => validate(mode, { action: "list_apps", press: true }));
  }
});

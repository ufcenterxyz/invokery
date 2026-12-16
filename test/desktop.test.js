// Use in-memory substitutes for every native entry point. No real app,
// accessibility service or keyboard is touched by this test.
const test = require("node:test");
const assert = require("node:assert/strict");
const { validate } = require("../app/actions");
const { layout } = require("../app/displays");
function desktopFixture(t, mode) {
  let granted = true,
    mouse = { x: 0, y: 0 };
  const events = [];
  const app = { name: "Arbitrary Editor", id: "org.example.editor", pid: 12 };
  const primary = { id: 1, bounds: { x: 0, y: 0, width: 1000, height: 800 } };
  const secondary = {
    id: 2,
    bounds: { x: -1000, y: 0, width: 1000, height: 800 },
  };
  const screen = {
    getPrimaryDisplay: () => primary,
    getAllDisplays: () => [primary, secondary],
    getCursorScreenPoint: () => mouse,
  };
  function inject(name, exports) {
    const file = require.resolve(name);
    const old = require.cache[file];
    require.cache[file] = { id: file, filename: file, loaded: true, exports };
    t.after(() => {
      if (old) require.cache[file] = old;
      else delete require.cache[file];
    });
  }
  inject("electron", { screen });
  inject("../app/workspace", {
    foreground: () => app,
    running: () => app,
    snapshot: (screens) => ({
      ...require("../app/visibility").analyze(
        screens,
        [{ pid: app.pid, name: app.name, rect: secondary.bounds }],
        app.pid,
      ),
      apps: [app, { pid: 44, name: "Hidden", hidden: true }],
    }),
    windows: () => [{ pid: app.pid, title: "Example", rect: secondary.bounds }],
    resolve: () => app,
    launch: (a) => events.push(a.name),
  });
  inject("../app/native", {
    accessibility: () => granted,
    physicalInput: () => false,
    move: (p) => (mouse = p),
    press: (key) => events.push(key),
    click: (p, button) => events.push([button, p]),
  });
  const path = require.resolve("../app/desktop");
  t.after(() => {
    delete require.cache[path];
  });
  const { Desktop } = require(path);
  const desktop = new Desktop({
    mode,
    layout: layout(screen, "all"),
    captureDetail: async ({ index }) => Buffer.from("screen-" + index),
    mark() {},
    notify() {},
  });
  return {
    events,
    direct: (step) => desktop.execute(step, () => true),
    revoke: () => (granted = false),
    run: (args, valid = () => true) =>
      desktop.execute(validate(mode, args), valid),
  };
}
test("Agent can launch, right-click on another display and send a shortcut without approval", async (t) => {
  const f = desktopFixture(t, "agent");
  const result = await f.run({ action: "open_app", app: "Arbitrary Editor" });
  assert.equal(result.display, 2);
  assert.equal(result.status, "performed");
  await f.run({ action: "right_click", x: 0, y: 0 });
  await f.run({ action: "press", key: "cmd+shift+n" });
  assert.deepEqual(f.events, [
    "Arbitrary Editor",
    ["right", { x: -1000, y: 0 }],
    "primary+shift+n",
  ]);
});
test("Guide never dispatches a desktop action even if a caller skips validation", async (t) => {
  const f = desktopFixture(t, "guide");
  for (const step of [
    { action: "open_app", app: "Example" },
    { action: "key_sequence", keys: ["left"] },
    { action: "click", x: 200, y: 100 },
  ])
    assert.equal((await f.direct(step)).status, "blocked");
  assert.deepEqual(f.events, []);
});
test("stop or a macOS permission revocation prevents dispatch", async (t) => {
  const f = desktopFixture(t, "agent");
  const step = { action: "press", key: "cmd+space" };
  assert.equal((await f.run(step, () => false)).status, "interrupted");
  f.revoke();
  assert.equal((await f.run(step)).status, "blocked");
  assert.deepEqual(f.events, []);
});
test("Guide can read complete desktop context without sending input or requesting a new permission", async (t) => {
  const f = desktopFixture(t, "guide");
  const all = await f.run({ action: "list_apps" });
  assert.deepEqual(
    all.apps.map((a) => a.name),
    ["Arbitrary Editor", "Hidden"],
  );
  assert.equal(all.apps.at(-1).state, "hidden");
  const view = await f.run({
    action: "inspect_desktop",
    app: "Arbitrary Editor",
  });
  assert.equal(view.requestedApp.visibleOnStream, true);
  const windows = await f.run({
    action: "list_windows",
    app: "Arbitrary Editor",
  });
  assert.equal(windows.windows[0].title, "Example");
  f.revoke();
  assert.equal((await f.run({ action: "list_apps" })).apps.length, 2);
  assert.equal("accessibleWindows" in windows, false);
  assert.deepEqual(f.events, []);
});
test("Agent can wait and resume with fresh state, or cancel without taking input", async (t) => {
  const f = desktopFixture(t, "agent");
  const result = await f.run({ action: "wait", interval_ms: 5 });
  assert.equal(result.view.frontmost, "Arbitrary Editor");
  let valid = true;
  const task = f.run({ action: "wait", interval_ms: 10000 }, () => valid);
  valid = false;
  assert.equal((await task).status, "interrupted");
  assert.deepEqual(f.events, []);
});
test("coordinate click dispatches directly across displays", async (t) => {
  const f = desktopFixture(t, "agent");
  await f.run({ action: "click", x: 280, y: 185 });
  assert.deepEqual(f.events, [["left", { x: -440, y: 148 }]]);
  assert.throws(() => f.run({ action: "click", label: "Search" }));
});
test("Guide requests only the exposed screen and discards interrupted details", async (t) => {
  const f = desktopFixture(t, "guide");
  const result = await f.run({ action: "look_closer" });
  assert.equal(result.display, 2);
  assert.deepEqual(result.inVideo, [0, 0, 500, 1000]);
  assert.equal(result.image.toString(), "screen-1");
  const absent = await f.run({ action: "look_closer", display: 3 });
  assert.ok(absent.unavailable);
  let live = true;
  const delayed = f.run({ action: "look_closer" }, () => live);
  live = false;
  assert.deepEqual(await delayed, { status: "interrupted" });
  assert.deepEqual(f.events, []);
});

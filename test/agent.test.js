const test = require("node:test");
const assert = require("node:assert/strict");
const {
  layout,
  displayInfo,
  framePlan,
  visible,
  windowDisplay,
} = require("../app/displays");
const { windowAction } = require("../app/window-actions");
const { validate, tool, pixel, perform } = require("../app/actions");

const primary = { id: 92, bounds: { x: 0, y: 0, width: 1200, height: 900 } };
const secondary = {
  id: 31,
  bounds: { x: -1200, y: -100, width: 1200, height: 900 },
};
for (const d of [primary, secondary])
  d.workArea = { ...d.bounds, y: d.bounds.y + 30, height: 870 };
const screen = {
  getPrimaryDisplay: () => primary,
  getAllDisplays: () => [secondary, primary],
};
const target = { name: "Example", id: "org.example.any", pid: 184 };
const step = { action: "open_app", app: "Example" };
const rect = { x: -1100, y: 40, width: 600, height: 400 };
const valid = () => true;
function mock() {
  const ops = [];
  return {
    layout: layout(screen),
    ops,
    sleep: async () => {},
    workspace: {
      foreground: () => target,
      snapshot: (screens) =>
        require("../app/visibility").analyze(
          screens,
          [{ pid: target.pid, name: target.name, rect }],
          target.pid,
        ),
      resolve: () => target,
      launch: (a) => ops.push(a.name),
    },
  };
}
test("Agent accepts arbitrary app names, bundle IDs, multiline text and Mac shortcuts", () => {
  const props = tool("agent").parameters.properties;
  for (const action of [
    "open_app",
    "focus_app",
    "drag",
    "inspect_window",
    "right_click",
    "move",
    "press",
    "type",
  ])
    assert.ok(props.action.enum.includes(action));
  for (const app of ["微信", "WeChat", "org.example.any", "My Design Tool 4"])
    assert.equal(validate("agent", { ...step, app }).app, app);
  assert.equal(
    validate("agent", { action: "type", text: "Hello\n你好" }).text,
    "Hello\n你好",
  );
  const keys = ["cmd+tab", "command+space", "cmd+shift+n", "option+F12"];
  assert.deepEqual(validate("agent", { action: "key_sequence", keys }).keys, [
    "primary+tab",
    "primary+space",
    "primary+shift+n",
    "alt+f12",
  ]);
  for (const app of ["file:///tmp/a", "../Example", "x\ny", ""])
    assert.throws(() => validate("agent", { ...step, app }));
  for (const s of [
    { action: "move_window", display: 0 },
    { ...step, window: -1 },
    { action: "move_window", display: 1, position: "unknown" },
  ])
    assert.throws(() => validate("agent", s));
  for (const mode of ["guide", "review", "arrows"])
    assert.throws(() => validate(mode, step));
});
test("screen composition and pointer coordinates agree across negative origins and empty corners", () => {
  const all = layout(screen, "all");
  assert.deepEqual(all.bounds, {
    x: -1200,
    y: -100,
    width: 2400,
    height: 1000,
  });
  assert.deepEqual(framePlan(all), [
    { x: 0.5, y: 0.1, w: 0.5, h: 0.9 },
    { x: 0, y: 0, w: 0.5, h: 0.9 },
  ]);
  assert.deepEqual(pixel({ x: 0, y: 0 }, all.bounds), { x: -1200, y: -100 });
  assert.deepEqual(pixel({ x: 1000, y: 1000 }, all.bounds), {
    x: 1199,
    y: 899,
  });
  assert.equal(
    visible({ x: 0, y: -100, width: 2, height: 5 }, all.selected),
    false,
  );
  assert.match(displayInfo(all), /display 2 \[0,0,500,900\]/);
  assert.match(displayInfo(layout(screen)), /display 2 unshared/);
  assert.deepEqual(layout(screen, "31").bounds, secondary.bounds);
  assert.throws(() => layout(screen, "gone"));
  assert.equal(windowDisplay({ ...rect, x: -590 }, all.displays), 2);
});
test("activate a running background app and verify window visibility on an unshared screen", async () => {
  const d = mock();
  let count = 0;
  d.workspace.foreground = () =>
    ++count === 1 ? { id: "other", pid: 2 } : target;
  const result = await windowAction(step, valid, d);
  assert.deepEqual(d.ops, ["Example"]);
  assert.equal(result.frontmost, true);
  assert.equal(result.display, 2);
  assert.equal(result.visibleOnStream, false);
  d.layout = layout(screen, "all");
  assert.equal(
    (await windowAction({ action: "inspect_window" }, valid, d))
      .visibleOnStream,
    true,
  );
});
test("transient visibility loss is rechecked without replaying activation", async () => {
  const d = mock(),
    observe = d.workspace.snapshot;
  let reads = 0;
  d.workspace.snapshot = (layout) => (++reads === 2 ? null : observe(layout));
  assert.equal((await windowAction(step, valid, d)).status, "performed");
  assert.equal(reads, 4);
  assert.deepEqual(d.ops, ["Example"]);
});
test("a new foreground app during activation cancels further window changes", async () => {
  const d = mock();
  let count = 0;
  d.workspace.foreground = () =>
    ++count === 1 ? target : { pid: 123, id: "other" };
  const result = await windowAction(step, valid, d);
  assert.equal(result.status, "blocked");
  assert.match(result.reason, /Focus changed/);
  assert.equal(d.ops.length, 1);
});
test("require exposed pixels belonging to the requested foreground app", async () => {
  const mine = { pid: target.pid, name: target.name, rect };
  for (const rows of [
    [],
    [{ ...mine, rect: { ...rect, y: 1200 } }],
    [{ ...mine, pid: 27 }, mine],
  ]) {
    const d = mock();
    d.workspace.snapshot = (layout) =>
      require("../app/visibility").analyze(layout, rows, target.pid);
    assert.equal((await windowAction(step, valid, d)).status, "blocked");
    assert.deepEqual(d.ops, ["Example"]);
  }
});
test("no launch after a stop or a missing bundle", async () => {
  for (const missing of [true, false]) {
    const d = mock();
    let active = true;
    d.workspace.resolve = () => {
      if (missing) return null;
      active = false;
      return target;
    };
    assert.equal((await windowAction(step, () => active, d)).status, "blocked");
    assert.deepEqual(d.ops, []);
  }
});
test("only image-based drag and keyboard input are available for window placement", () => {
  assert.throws(() => validate("agent", { action: "move_window", display: 1 }));
  assert.throws(() =>
    validate("agent", { action: "focus_app", app: "Editor", window: 2 }),
  );
  assert.ok(
    validate("agent", { action: "drag", x: 520, y: 18, x2: 196, y2: 78 }),
  );
});
test("long typing yields to the stop shortcut between batches", async () => {
  let active = true,
    typed = "";
  await assert.rejects(
    perform(
      { action: "type", text: "文".repeat(500) },
      {
        check() {
          if (!active) throw Error("Interrupted");
        },
        sleep: async () => {
          active = false;
        },
        driver: {
          type: (s) => {
            typed += s;
          },
        },
      },
    ),
    /Interrupted/,
  );
  assert.equal(typed.length, 96);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { validate, perform, tool, pixel } = require("../app/actions");
const bounds = { x: -25, y: 40, width: 1200, height: 700 };
test("Guide only points and retired modes cannot run actions", () => {
  for (const mode of ["guide", "review", "arrows"]) {
    for (const step of [
      { action: "type", text: "hello" },
      { action: "click", x: 23, y: 234 },
      { action: "press", key: "left" },
    ]) {
      assert.throws(() => validate(mode, step));
    }
  }
  assert.deepEqual(tool("guide").parameters.properties.action.enum, [
    "point",
    "inspect_desktop",
    "list_apps",
    "list_windows",
    "look_closer",
  ]);
  for (const mode of ["review", "arrows"])
    assert.throws(() => tool(mode), /Unknown mode/);
  const keys = ["left", "up", "right", "down", "cmd+tab"];
  assert.deepEqual(validate("agent", { action: "key_sequence", keys }).keys, [
    "left",
    "up",
    "right",
    "down",
    "primary+tab",
  ]);
  assert.ok(validate("guide", { action: "point", x: 300, y: 800 }));
});
for (const mode of ["agent", "guide"]) {
  test(mode + " exposes only image coordinates for pointer actions", () => {
    const props = tool(mode).parameters.properties;
    for (const key of ["label", "role", "path", "window", "position"])
      assert.ok(!(key in props));
    for (const action of ["inspect_controls", "move_window"])
      assert.ok(!props.action.enum.includes(action));
    for (const action of mode === "guide"
      ? ["point"]
      : ["point", "click", "move", "double_click", "right_click"]) {
      assert.throws(() => validate(mode, { action, label: "Search" }));
      assert.throws(() => validate(mode, { action, x: 500 }));
      assert.ok(validate(mode, { action, x: 1000, y: 0 }));
    }
  });
}
test("reject hidden fields, invalid locations and invalid key combinations", () => {
  for (const step of [
    { action: "click", x: 0, y: 1001 },
    { action: "click", x: 56, y: 17, confirmed: true },
    { action: "point", x: 20, y: 3, label: "a" },
    { action: "type", text: "foo\u0000bar" },
    { action: "key_sequence", keys: ["left", "not-a-key"] },
    { action: "press", key: "primary+fake+q" },
    { action: "draw_path", points: [{ x: 30, y: 2 }] },
    { action: "drag", x: 0, y: 0, x2: 30 },
    { action: "key_sequence", keys: ["left"], interval_ms: -1 },
    { action: "__proto__" },
  ])
    assert.throws(() => validate("agent", step));
  assert.deepEqual(pixel({ x: 0, y: 1000 }, bounds), { x: -25, y: 739 });
});
test("cancel an arrow burst before the next key", async () => {
  const keys = [];
  await assert.rejects(
    perform(
      { action: "key_sequence", keys: ["up", "down"] },
      {
        bounds,
        driver: { press: (k) => keys.push(k) },
        check() {
          if (keys.length) throw Error("cancel");
        },
        sleep: async () => {},
      },
    ),
  );
  assert.deepEqual(keys, ["up"]);
});
for (const action of ["drag", "draw_path"])
  test(action + " releases the mouse on cancellation", async () => {
    const events = [];
    await assert.rejects(
      perform(
        {
          action,
          x: 1,
          y: 3,
          x2: 10,
          y2: 41,
          points: [
            { x: 20, y: 10 },
            { x: 100, y: 100 },
          ],
        },
        {
          bounds,
          check() {},
          driver: { pointer: (k, p) => events.push(k), move() {} },
          sleep: async () => {
            throw Error("cancel");
          },
        },
      ),
    );
    assert.deepEqual(events, ["down", "up"]);
  });

test("Sequences are lazy and cancellable for every key", async () => {
  const cycle = {
    action: "key_sequence",
    keys: ["left", "down"],
    repeat: 3,
    interval_ms: 65,
  };
  const step = validate("agent", cycle);
  assert.deepEqual(step.keys, ["left", "down"]);
  for (const repeat of [null, 0, -1, 1.5, "3", Infinity])
    assert.throws(() => validate("agent", { ...cycle, repeat }));
  assert.ok(validate("agent", { ...cycle, keys: ["cmd+tab"], repeat: 1000 }));
  assert.throws(() => validate("guide", cycle));
  const keys = [];
  await assert.rejects(
    perform(step, {
      check: () => {
        if (keys.length === 3) throw Error("stop");
      },
      driver: { press: (k) => keys.push(k) },
      sleep: async (ms) => assert.equal(ms, 65),
    }),
    /stop/,
  );
  assert.deepEqual(keys, ["left", "down", "left"]);
});
test("Agent accepts large actions without the old per-action policy limits", () => {
  const long = "LongLabel@" + "中文".repeat(4096);
  for (const x of [
    { action: "type", text: long },
    { action: "type", text: " " },
    { action: "key_sequence", keys: Array(150).fill("space"), interval_ms: 0 },
    { action: "key_sequence", keys: ["tab"], interval_ms: 2000, repeat: 120 },
    {
      action: "draw_path",
      points: Array.from({ length: 100 }, (_, i) => ({ x: i, y: i })),
    },
    { action: "scroll", x: 123, y: 123, dy: -1200 },
    { action: "wait", interval_ms: 1000 },
  ])
    assert.ok(validate("agent", x));
  assert.throws(() => validate("guide", { action: "wait" }));
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { layout } = require("../app/displays");
const { detailPlan } = require("../app/detail");
const { validate } = require("../app/actions");
const a = { id: 1, bounds: { x: 0, y: 0, width: 1728, height: 1117 } };
const b = { id: 5, bounds: { x: -100, y: -1080, width: 1920, height: 1080 } };
const screen = { getPrimaryDisplay: () => a, getAllDisplays: () => [b, a] };
const both = layout(screen, "all");
test("A detail samples a selected source, even above the primary screen", () => {
  const frame = detailPlan(both, { display: 2 });
  assert.equal(frame.index, 1);
  assert.deepEqual(frame.inVideo, [0, 0, 1000, 492]);
  assert.deepEqual(frame.rect, { x: 0, y: 0, w: 1, h: 1 });
  assert.equal(detailPlan(layout(screen), { display: 2 }), undefined);
  assert.equal(detailPlan(both, { x: 1, y: 900 }), undefined);
  const close = detailPlan(both, { x: 1000, y: 0 });
  assert.equal(close.index, 1);
  assert.equal(close.rect.x + close.rect.w, 1);
  assert.equal(close.rect.y, 0);
});
test("Only an exposed front window intersecting the selected screen can supply the default detail", () => {
  const row = {
    pid: 9,
    exposed: 1200,
    rect: { x: -160, y: -100, width: 350, height: 200 },
  };
  const state = { frontPid: 9, screens: [{ number: 2, rows: [row] }] };
  const plan = detailPlan(both, {}, state);
  assert.equal(plan.display, 2);
  assert.deepEqual(plan.rect, {
    x: 0,
    y: 980 / 1080,
    w: 290 / 1920,
    h: 100 / 1080,
  });
  assert.equal(detailPlan(layout(screen), {}, state), undefined);
  row.exposed = 0;
  assert.equal(detailPlan(both, {}, state), undefined);
});
test("Guide and Agent can request visual detail without driving input", () => {
  for (const mode of ["guide", "agent"]) {
    const action = "look_closer";
    for (const q of [{}, { display: 2 }, { x: 0, y: 660 }])
      assert.ok(validate(mode, { action, ...q }));
    for (const q of [
      { display: 0 },
      { display: 1, x: 20, y: 20 },
      { x: 20 },
      { y: 10 },
      { x: 10, y: 1001 },
      { app: "Other" },
    ])
      assert.throws(() => validate(mode, { action, ...q }));
    assert.throws(() => validate(mode, { action, role: "AXTextArea" }));
  }
});

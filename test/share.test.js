const test = require("node:test");
const assert = require("node:assert/strict");
const { Share } = require("../app/share");
const { layout } = require("../app/displays");
const { pixel } = require("../app/actions");
function fixture(selection = "all") {
  const primary = { id: 10, bounds: { x: 0, y: 0, width: 1728, height: 1117 } };
  const extra = {
    id: 20,
    bounds: { x: -100, y: -1080, width: 1920, height: 1080 },
  };
  const list = [primary, extra],
    events = [];
  const screen = {
    getPrimaryDisplay: () => list[0],
    getAllDisplays: () => list,
  };
  const live = {
    started: true,
    changeDisplay(v) {
      this.info = v;
    },
    updateView(view) {
      this.view = view;
    },
    pauseScreen() {
      this.switching = true;
    },
  };
  const desk = {
    layout: layout(screen, selection),
    observe() {
      return this.layout.displays.map((x) => x.id);
    },
  };
  const share = new Share({
    selection,
    live,
    desk,
    screen,
    cancelDetail() {},
    emit: (kind, data) => events.push({ kind, data }),
  });
  share.start({ fps: 12 });
  share.frame(share.generation, true);
  return { list, share, desk, live, events, extra, primary };
}
test("all displays follow hot-plug and stale source tickets and frames are dropped", () => {
  const { list, share, desk, live, events } = fixture();
  const old = share.generation;
  assert.ok(share.request(old, 1));
  list.pop();
  share.tick();
  assert.equal(share.take(), null);
  assert.equal(share.frame(old, true), false);
  assert.equal(share.request(old, 0), false);
  assert.equal(events.at(-1).kind, "screens");
  assert.equal(events.at(-1).data.plan.length, 1);
  assert.deepEqual(live.view, ["10"]);
  assert.equal(desk.layout, share.layout);
  assert.deepEqual(pixel({ x: 0, y: 0 }, desk.layout.bounds), { x: 0, y: 0 });
  assert.ok(share.request(share.generation, 0));
  assert.equal(share.take().id, "10");
  assert.equal(share.take(), null);
  assert.equal(share.frame(share.generation, false), false);
  assert.ok(share.frame(share.generation, true));
});
test("a disconnected pinned display never falls back to an unselected screen", () => {
  const { list, share, events, extra } = fixture("20");
  list.pop();
  share.refresh();
  assert.deepEqual(events.at(-1).data.plan, []);
  assert.equal(share.frame(share.generation, true), false);
  assert.equal(share.request(share.generation, 0), false);
  list.push(extra);
  share.tick();
  assert.ok(share.request(share.generation, 0));
  assert.equal(share.take().id, "20");
  assert.equal(events.at(-1).data.plan.length, 1);
});
test("primary follows the system, unshared display and Dock changes need no new stream", () => {
  const { list, share, live, events } = fixture("primary");
  list[1] = { ...list[1], bounds: { ...list[1].bounds, x: -850 } };
  list[0] = { ...list[0], workArea: { ...list[0].bounds, height: 1000 } };
  share.tick();
  assert.equal(events.filter((e) => e.kind !== "displaysChanged").length, 1);
  assert.match(live.info, /display 2 unshared/);
  list.reverse();
  share.refresh();
  assert.equal(events.filter((e) => e.kind !== "displaysChanged").length, 2);
  assert.equal(share.layout.selected[0].id, "20");
  share.refresh("all");
  assert.equal(events.at(-1).data.plan.length, 2);
  assert.match(live.info, /display 2 \[/);
});
test("rotation, scale and resolution affect capture even without a display ID change", () => {
  const { list, share, events } = fixture();
  for (const delta of [
    { rotation: 90 },
    { scaleFactor: 2 },
    { bounds: { x: 10, y: 0, width: 1920, height: 1080 } },
  ]) {
    const old = share.generation;
    list[0] = { ...list[0], ...delta };
    share.tick();
    assert.notEqual(share.generation, old);
  }
  share.tick();
  assert.equal(events.filter((e) => e.kind !== "displaysChanged").length, 4);
});
test("a stalled screen schedules one recovery, stop cancels pending work", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { share, events } = fixture();
  share.lastFrame = 0;
  share.tick();
  share.tick();
  const gen = share.generation;
  assert.equal(share.frame(gen, true), false);
  t.mock.timers.tick(450);
  assert.notEqual(share.generation, gen);
  assert.equal(events.filter((e) => e.kind === "screens").length, 1);
  share.recover(share.generation);
  share.close();
  t.mock.timers.tick(5000);
  assert.equal(events.filter((e) => e.kind === "screens").length, 1);
  assert.ok(!share.frame(share.generation, true));
});

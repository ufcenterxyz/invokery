const test = require("node:test");
const assert = require("node:assert/strict");
const { inspect, request } = require("../app/permissions");
function fixture() {
  const calls = [];
  const state = {
    microphone: "not-determined",
    screen: "denied",
    access: false,
  };
  const os = {
    getMediaAccessStatus: (id) => state[id],
    isTrustedAccessibilityClient: (ask) => {
      if (ask) calls.push("prompt");
      return state.access;
    },
    askForMediaAccess: async (id) => calls.push(id),
  };
  return {
    state,
    calls,
    os,
    ask: (id) =>
      request(
        os,
        id,
        (url) => calls.push(url.split("_").at(-1)),
        () => {
          calls.push("register");
          return false;
        },
      ),
  };
}
test("Guide requires mic and screen. Only Agent requires Accessibility.", () => {
  const { os, calls, state } = fixture();
  assert.deepEqual(inspect(os, "guide").missing, ["mic", "screen"]);
  state.microphone = state.screen = "granted";
  assert.ok(inspect(os, "guide").ready);
  assert.deepEqual(inspect(os, "agent").missing, ["access"]);
  state.access = true;
  assert.ok(inspect(os, "agent").ready);
  state.screen = "unknown";
  assert.ok(!inspect(os, "guide").ready);
  assert.deepEqual(calls, []);
});
test("A prompt never marks access as granted, and denied requests deep-link to Settings", async () => {
  const { os, calls, state, ask } = fixture();
  await ask("mic");
  assert.deepEqual(calls, ["microphone"]);
  assert.equal(inspect(os, "guide").statuses.mic, "not-determined");
  state.microphone = "denied";
  for (const id of ["mic", "screen", "access"]) await ask(id);
  assert.deepEqual(calls, [
    "microphone",
    "Microphone",
    "register",
    "ScreenCapture",
    "prompt",
    "Accessibility",
  ]);
  assert.ok(!inspect(os, "agent").ready);
});
test("No prompt for restricted, granted or unrecognized permissions", async () => {
  const { calls, state, ask } = fixture();
  state.microphone = "restricted";
  state.screen = "granted";
  state.access = true;
  for (const id of ["mic", "screen", "access", "unknown", "__proto__"])
    await ask(id);
  assert.deepEqual(calls, []);
});
test("Electron requests microphone and display separately. Never grant webcam or shared audio.", () => {
  const { allowMedia } = require("../app/permissions");
  assert.equal(allowMedia("media", ["audio"]), true);
  assert.equal(allowMedia("display-capture", ["video"]), true);
  for (const types of [["audio", "video"], [], undefined]) {
    assert.equal(allowMedia("media", types), false);
    assert.equal(allowMedia("display-capture", types), false);
  }
  assert.equal(allowMedia("media", ["video"]), false);
  assert.equal(allowMedia("display-capture", ["audio"]), false);
  assert.equal(allowMedia("geolocation", ["audio"]), false);
});

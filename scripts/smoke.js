const { app, BrowserWindow } = require("electron");
const assert = require("node:assert/strict");
const { writeFileSync, mkdirSync } = require("node:fs");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
module.exports = async function smoke(win, friend, simulated) {
  // Check the native flags too. capturePage() alone ignores exclusion from OS screenshots.
  const windows = BrowserWindow.getAllWindows();
  assert.ok(
    windows.includes(win) &&
      windows.includes(friend.pet) &&
      windows.length >= 3,
  );
  for (const panel of windows) {
    assert.equal(panel.isContentProtected(), false, panel.webContents.getURL());
  }
  const out = path.join(app.getAppPath(), "dist", "preview");
  mkdirSync(out, { recursive: true });
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const snapshot = async (n) => {
    await wait(270);
    const frame = await win.webContents.capturePage();
    assert.ok(!frame.isEmpty());
    writeFileSync(
      path.join(out, n + ".png"),
      frame.resize({ width: 456 }).toPNG(),
    );
  };
  await win.webContents.capturePage();
  await wait(400);
  const click = (selector) =>
    js("document.querySelector(" + JSON.stringify(selector) + ").click()");
  const visible = (selector) =>
    js(
      "!!document.querySelector(" +
        JSON.stringify(selector) +
        ").getClientRects().length",
    );
  assert.ok(await visible("#permissions"));
  await snapshot("permissions");
  assert.equal(
    await js("document.querySelector('#progress').textContent"),
    "0 of 2 allowed",
  );
  await click("[data-view=home]");
  await snapshot("home");
  await click("#start");
  assert.ok(await visible("#permissions"));
  Object.assign(simulated, { mic: "granted", screen: "granted" });
  await click("#recheck");
  await snapshot("granted");
  await click("#testDevices");
  assert.ok(await visible("#runTest"));
  await snapshot("test-dialog");
  await click("#dismissTest");
  await click("#helpAccess");
  await snapshot("access-help");
  await click("#finishHelp");
  assert.equal(
    await js("document.querySelector('#progress').textContent"),
    "✓ Ready for Guide",
  );
  await click("#next");
  await snapshot("settings");
  await click("#toSession");
  assert.deepEqual(
    await js(
      "Array.from(document.querySelectorAll('[data-mode]'),el=>el.dataset.mode)",
    ),
    ["guide", "agent"],
  );
  assert.equal(
    await js(
      "!!(document.querySelector('#launchPanel,#launcher,#review')||window.desk.openApp)",
    ),
    false,
  );
  await click("[data-mode=agent]");
  await wait(60);
  await click("#start");
  await wait(70);
  assert.equal(
    await js("document.querySelector('#progress').textContent"),
    "2 of 3 allowed",
  );
  simulated.access = "granted";
  win.webContents.send("event", "refresh");
  await wait(90);
  assert.equal(
    await js("document.querySelector('#progress').textContent"),
    "✓ Ready for Agent",
  );
  simulated.screen = "denied";
  win.webContents.send("event", "refresh");
  await wait(90);
  assert.equal(await visible("#next"), false);
  simulated.screen = "granted";
  await click("#recheck");
  await wait(90);
  await click("[data-view=home]");
  await click("[data-mode=guide]");
  await wait(90);
  await snapshot("ready");
  await click("[data-mode=agent]");
  await snapshot("agent");
  await click("#screenChoice");
  await snapshot("displays");
  win.webContents.send("event", "displaysChanged");
  await wait(120);
  assert.ok(await js("document.querySelector('#screens').open"));
  await click("#cancelScreens");
  await click("#screenChoice");
  await click("#displayOptions button:last-child");
  if (
    (await js("document.querySelectorAll('#displayOptions button').length")) > 1
  ) {
    assert.match(
      await js("document.querySelector('#privacy').textContent"),
      /all \d+ displays/,
    );
    await click("#screenChoice");
    await click("#displayOptions button:first-child");
  }
  assert.equal(
    await js(
      "document.querySelector('[data-mode=agent] .full-access').textContent",
    ),
    "Full access",
  );
  await click("#preview");
  assert.match(
    await js("document.querySelector('#caption').textContent"),
    /Notes/,
  );
  await click("#stop");
  await wait(80);
  await click("[data-mode=guide]");
  await wait(80);
  await friend.pet.webContents.capturePage();
  await wait(380);
  const petShot = await friend.pet.webContents.capturePage();
  writeFileSync(path.join(out, "pip.png"), petShot.toPNG());
  assert.equal(
    await friend.pet.webContents.executeJavaScript("typeof bot"),
    "object",
  );
  const petJS = (code) => friend.pet.webContents.executeJavaScript(code, true);
  const triangle = require("./fixture")();
  assert.ok(require("../app/glb").validateGLB(triangle));
  await petJS(
    "bot.load(Uint8Array.from(" + JSON.stringify([...triangle]) + ").buffer)",
  );
  await petJS("bot.mode('acting');bot.load(null)");
  await friend.command("prefs", {
    name: "Pilot",
    size: 240,
    motion: false,
    color: "#25ab4f",
  });
  await wait(90);
  assert.equal(
    await petJS("document.querySelector('span').textContent"),
    "Set up · Pilot",
  );
  assert.equal(friend.pet.getBounds().width, 240);
  await friend.command("reset");
  await petJS("petAPI.send('toggle')");
  await wait(125);
  assert.ok(await visible("#config"));
  await click("[data-view=personal]");
  assert.ok(
    await js(
      "document.querySelector('#modelInfo').getBoundingClientRect().bottom <= innerHeight - 20",
    ),
  );
  assert.ok(await visible("#voiceSetting"));
  assert.equal(friend.voiceId(), "smoke-test-voice");
  assert.equal(
    await js("document.querySelector('#voiceName').textContent"),
    "Dax",
  );
  assert.ok(!JSON.stringify(friend.info()).includes("smoke-test-voice"));
  await click('#voices input[value="default"]');
  await wait(100);
  assert.equal(friend.voiceId(), undefined);
  await click('#voices input[value="custom"]');
  await wait(100);
  assert.equal(friend.voiceId(), "smoke-test-voice");
  assert.equal(
    await js("document.querySelectorAll('select,input[type=color]').length"),
    0,
  );
  await win.webContents.capturePage();
  await snapshot("companion");
  assert.ok(await visible("#voiceSetting"));
  await click('#sizes input[value="240"]');
  await wait(100);
  assert.equal(friend.info().size, 240);
  await click("#customTint");
  await snapshot("picker");
  await js(
    'document.querySelector("#hex").value="xx";document.querySelector("#hex").dispatchEvent(new Event("input"))',
  );
  assert.equal(await js('document.querySelector("#applyTint").disabled'), true);
  await js(
    'document.querySelector("#hex").value="#22ccbb";document.querySelector("#hex").dispatchEvent(new Event("input"))',
  );
  await click("#applyTint");
  await wait(100);
  assert.equal(friend.info().color, "#22ccbb");
  await click("#motion");
  await wait(100);
  assert.equal(friend.info().motion, false);
  await friend.command("reset");
  await click("[data-view=home]");
  assert.equal(
    await js(
      'document.querySelector("#description").textContent.includes("spoken")',
    ),
    true,
  );
  await click("#preview");
  await snapshot("preview");
  await click("#appSummary");
  await snapshot("app-list");
  assert.match(
    await js("document.querySelector('#appDetails').textContent"),
    /Display 2Calendar/,
  );
  assert.ok(await visible("#stop"));
  await click("#appSummary");
  assert.equal(
    await js('document.querySelector("#state").textContent'),
    "Offline preview",
  );
  await petJS("petAPI.send('toggle')");
  await wait(150);
  assert.ok(await visible("#home"));
  await petJS("document.getElementById('gear').click()");
  await wait(80);
  assert.ok(await visible("nav"));
  for (const old of ["review", "arrows", "agent", "guide"]) {
    await js(
      "localStorage.setItem('session-mode'," + JSON.stringify(old) + ")",
    );
    const loaded = new Promise((resolve) =>
      win.webContents.once("did-finish-load", resolve),
    );
    win.webContents.reload();
    await loaded;
    const expected = old === "agent" ? "agent" : "guide";
    assert.equal(await js("localStorage.getItem('session-mode')"), expected);
    assert.equal(
      await js(
        "document.querySelector('[data-mode][aria-pressed=true]').dataset.mode",
      ),
      expected,
    );
  }
  // Generate test audio and video inside an isolated, hidden test page.
  // Never request access to a real display, key, or microphone.
  const stats = await js(
    "(" +
      synthetic.toString() +
      ")().catch(e=>{console.error(e.stack||e.message);return {error:e.message}})",
  );
  assert.ok(
    stats.audio > 2 &&
      stats.frames > 0 &&
      stats.key &&
      stats.done &&
      stats.sources === 5 &&
      stats.reconfigured &&
      stats.micContinued &&
      stats.composite &&
      stats.detail &&
      stats.stopped,
    JSON.stringify(stats),
  );
  console.log("Synthetic media and UI passed", stats);
};
async function synthetic() {
  const stats = { audio: 0, frames: 0, key: false, done: false };
  const test = new AudioContext({ sampleRate: 16000 });
  await test.resume();
  const out = test.createMediaStreamDestination();
  const osc = test.createOscillator();
  osc.connect(out);
  osc.start();
  const tiles = ["red", "blue"].map((color) => {
    const tile = document.createElement("canvas");
    tile.width = 640;
    tile.height = 360;
    const ctx = tile.getContext("2d");
    return {
      tile,
      draw() {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, tile.width, tile.height);
      },
    };
  });
  stats.sources = 0;
  const draw = setInterval(() => tiles.forEach((t) => t.draw()), 50);
  navigator.mediaDevices.getUserMedia = async () => out.stream;
  navigator.mediaDevices.getDisplayMedia = async () =>
    tiles[stats.sources++ % 2].tile.captureStream(10);
  // Decode the actual outgoing keyframe. The first requested screen is on the right.
  const decoder = new VideoDecoder({
    output(frame) {
      const canvas = new OffscreenCanvas(640, 180);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(frame, 0, 0);
      stats.composite =
        ctx.getImageData(100, 80, 1, 1).data[2] > 200 &&
        ctx.getImageData(540, 80, 1, 1).data[0] > 200;
      frame.close();
    },
    error() {
      stats.composite = false;
    },
  });
  decoder.configure({ codec: "vp8" });
  const cap = new window.Capture(
    {
      audio: (data) => {
        if (data.byteLength === 640) stats.audio++;
      },
      video: (bytes, key, generation) => {
        if (key && generation) stats.lastKey = generation;
        if (bytes.byteLength > 0) stats.frames++;
        if (key && !stats.key) {
          stats.key = true;
          decoder.decode(
            new EncodedVideoChunk({ type: "key", timestamp: 0, data: bytes }),
          );
        }
      },
      ack: (a) => {
        if (a === "playback.completed") stats.done = true;
      },
    },
    () => {},
    (e) => {
      throw Error(e);
    },
  );
  await cap.start({
    plan: [
      { x: 0.5, y: 0, w: 0.5, h: 1 },
      { x: 0, y: 0, w: 0.5, h: 1 },
    ],
    bounds: { width: 640, height: 180 },
    fps: 10,
    bitrate_kbps: 450,
    max_long_side: 640,
    keyframe_interval_ms: 2000,
  });
  const ids = { turn_id: "test", run_id: "a" };
  cap.player.push({ ...ids, chunk_id: "1", bytes: new Uint8Array(1920) });
  cap.player.end(ids);
  await new Promise((r) => setTimeout(r, 800));
  const bytes = await cap.detail({
    index: 1,
    rect: { x: 0, y: 0, w: 1, h: 1 },
  });
  const image = await createImageBitmap(
    new Blob([bytes], { type: "image/jpeg" }),
  );
  const ctx = new OffscreenCanvas(1, 1).getContext("2d");
  ctx.drawImage(image, 0, 0, 1, 1);
  stats.detail =
    image.width === 640 &&
    image.height === 360 &&
    ctx.getImageData(0, 0, 1, 1).data[2] > 200;
  image.close();
  const cfg = cap.config;
  const tracks = () => cap.videoStreams.flatMap((s) => s.getTracks());
  const initial = tracks(),
    mic = cap.mic,
    speaker = cap.player,
    samples = stats.audio;
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  await cap.screens({
    ...cfg,
    generation: 2,
    plan: [{ x: 0, y: 0, w: 1, h: 1 }],
    bounds: { width: 300, height: 510 },
  });
  await delay(420);
  const single = tracks();
  if (stats.lastKey !== 2 || single.length !== 1)
    throw Error("Missing portrait frame");
  await cap.screens({ ...cfg, generation: 3, plan: [], bounds: null });
  await delay(160);
  if (tracks().length || cap.encoder.state !== "closed" || cap.tiles.length)
    throw Error("Stale screen");
  await cap.screens({ ...cfg, generation: 4 });
  await delay(440);
  stats.micContinued =
    mic === cap.mic &&
    mic.active &&
    cap.player === speaker &&
    stats.audio > samples;
  stats.reconfigured =
    stats.lastKey === 4 &&
    tracks().length === 2 &&
    [...initial, ...single].every((t) => t.readyState === "ended");
  const final = [...mic.getTracks(), ...tracks()];
  cap.close();
  stats.stopped =
    final.length === 3 && final.every((t) => t.readyState === "ended");
  await decoder.flush();
  decoder.close();
  osc.stop();
  await test.close();
  clearInterval(draw);
  return stats;
}

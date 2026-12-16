// Exercise Chromium's real permission names with a generated audio input and
// a hidden test page. The test never enumerates the system's displays.
const { app, BrowserWindow, session } = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");
const { allowMedia } = require("../app/permissions");
app.commandLine.appendSwitch("use-fake-device-for-media-stream");
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(app.getPath("temp"), "invokery-devices-")),
);
const timeout = setTimeout(() => app.exit(1), 12000);
app
  .whenReady()
  .then(async () => {
    assert.ok(app.commandLine.hasSwitch("use-fake-device-for-media-stream"));
    const window = () =>
      new BrowserWindow({
        show: false,
        webPreferences: { sandbox: true, backgroundThrottling: false },
      });
    const client = window(),
      sources = [window(), window()],
      ses = session.defaultSession,
      seen = [];
    const file = path.join(__dirname, "../app/spot.html");
    await Promise.all([
      client.loadFile(file),
      ...sources.map((source) => source.loadFile(file)),
    ]);
    ses.setPermissionRequestHandler((wc, permission, cb, details) => {
      const allow =
        wc === client.webContents && allowMedia(permission, details.mediaTypes);
      if (allow) seen.push(permission);
      cb(allow);
    });
    ses.setPermissionCheckHandler(
      (wc, p) =>
        wc === client.webContents && ["media", "display-capture"].includes(p),
    );
    ses.setDisplayMediaRequestHandler((req, cb) => {
      if (
        req.frame !== client.webContents.mainFrame ||
        req.audioRequested ||
        !req.videoRequested
      )
        return cb({});
      cb({ video: sources.shift().webContents.mainFrame });
    });
    const kinds = await client.webContents.executeJavaScript(
      "(" + check.toString() + ")()",
    );
    assert.deepEqual(seen, ["media", "display-capture", "display-capture"]);
    assert.deepEqual(kinds, ["audio", "video", "video"]);
    console.log(
      "Chromium granted microphone and two concurrent display requests.",
    );
    clearTimeout(timeout);
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
async function check() {
  const kinds = [],
    tracks = [];
  for (const method of ["getUserMedia", "getDisplayMedia", "getDisplayMedia"]) {
    const audio = method === "getUserMedia";
    const stream = await navigator.mediaDevices[method]({
      audio,
      video: !audio,
    });
    tracks.push(...stream.getTracks());
  }
  for (const track of tracks) {
    if (track.readyState === "live") kinds.push(track.kind);
    track.stop();
  }
  return kinds;
}

const {
  app,
  BrowserWindow,
  ipcMain,
  desktopCapturer,
  session,
  screen,
  shell,
  systemPreferences,
  globalShortcut,
  Menu,
  safeStorage,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { validMode } = require("./actions");
const WebSocket = require("ws");
const { Live, endpoint } = require("./live");
const permissions = require("./permissions");
const { layout, displayInfo } = require("./displays");
const { Share } = require("./share");
const {
  checkKey,
  connectionError,
  retryDelay,
  handshakeFailure,
} = require("./connection");
let checking = false,
  diagnostic = null,
  detailId = 0;
const captureOwner = () => active || diagnostic;
const smoke = process.argv.includes("--smoke") && !app.isPackaged;
app.setName("Invokery");
if (smoke) {
  app.setPath(
    "userData",
    fs.mkdtempSync(path.join(app.getPath("temp"), "invokery-smoke-")),
  );
  fs.writeFileSync(
    path.join(app.getPath("userData"), "voice.json"),
    JSON.stringify({ name: "Dax", id: "smoke-test-voice" }),
  );
}
let friend,
  win,
  settingsPosition,
  spot,
  active,
  shortcut = false,
  Desktop;
const page = path.join(__dirname, "index.html");
const keyPath = () => path.join(app.getPath("userData"), "connection.bin");
function key() {
  if (smoke) return "";
  if (process.env.MOSS_API_KEY?.trim()) return process.env.MOSS_API_KEY.trim();
  try {
    return safeStorage.decryptString(fs.readFileSync(keyPath())).trim();
  } catch {
    return "";
  }
}
function emit(name, data) {
  if (
    [
      "ended",
      "live",
      "user",
      "caption",
      "stopAudio",
      "endAudio",
      "did",
    ].includes(name)
  ) {
    friend?.phase(
      {
        ended: "idle",
        user: "thinking",
        caption: "speaking",
        did: "acting",
      }[name] || "listening",
    );
  }
  if (win && !win.isDestroyed()) win.webContents.send("event", name, data);
}
function trusted(e) {
  return (
    e.sender === win?.webContents &&
    e.senderFrame === win.webContents.mainFrame &&
    e.senderFrame.url === pathToFileURL(page).href
  );
}
const simulated = { mic: "not-determined", screen: "denied", access: "off" };
const osPermissions = {
  getMediaAccessStatus: (type) => systemPreferences.getMediaAccessStatus(type),
  isTrustedAccessibilityClient: (prompt) =>
    prompt
      ? systemPreferences.isTrustedAccessibilityClient(true)
      : require("./native").accessibility(),
  askForMediaAccess: (type) => systemPreferences.askForMediaAccess(type),
};
const inspect = (mode) =>
  smoke
    ? permissions.report(mode, simulated)
    : permissions.inspect(osPermissions, mode);
function status(mode) {
  return {
    pet: friend?.info(),
    selection: active?.share?.selection,
    displays: layout(screen).displays.map(({ id, number, label }) => ({
      id,
      number,
      label,
    })),
    hasKey: !!key(),
    fromEnv: !smoke && !!process.env.MOSS_API_KEY?.trim(),
    identity: app.isPackaged ? "Invokery" : "Electron",
    permissions: inspect(mode),
  };
}
function mark(p) {
  if (!spot || spot.isDestroyed()) return;
  spot.setPosition(p.x - 40, p.y - 40, false);
  spot.showInactive();
  clearTimeout(spot.timer);
  spot.timer = setTimeout(() => spot?.hide(), 1900);
}
function end(message = "") {
  const old = active;
  active = null;
  spot?.hide();
  if (shortcut) {
    globalShortcut.unregister("CommandOrControl+Shift+.");
    shortcut = false;
  }
  if (old) {
    clearTimeout(old.timer);
    clearInterval(old.watch);
    old.share?.close();
    old.detail?.finish();
    old.live.close();
    const ws = old.ws;
    if (ws.readyState === WebSocket.CONNECTING) ws.terminate();
    else if (ws.readyState === WebSocket.OPEN)
      setTimeout(() => ws.terminate(), 1800).unref();
  }
  if (win && !win.isDestroyed()) win.setFocusable(true);
  emit("ended", message);
}
async function connect(mode, selection, previous) {
  if (active || !validMode(mode)) return;
  const screens = layout(screen, selection, true);
  if (smoke || !key()) return end("Connect a MOSS key first.");
  if (!shortcut)
    shortcut = globalShortcut.register("CommandOrControl+Shift+.", () =>
      end("Stopped by shortcut."),
    );
  if (!shortcut) return end("Free the ⌘⇧. shortcut before starting.");
  const pending = { mode, attempt: previous?.attempt || 0 };
  const ws = new WebSocket(endpoint, {
    headers: { Authorization: "Bearer " + key() },
    maxPayload: 8 * 1024 * 1024,
    perMessageDeflate: false,
    handshakeTimeout: 12000,
  });
  const fail = (message) => {
    if (active === pending) end(message);
  };
  const desk = new Desktop({
    mode,
    layout: screens,
    captureDetail: ({ index, rect }) =>
      new Promise((resolve) => {
        if (pending !== active || pending.detail) return resolve(null);
        const id = ++detailId;
        const finish = (bytes = null) => {
          clearTimeout(timer);
          pending.detail = null;
          resolve(bytes);
        };
        const timer = setTimeout(finish, 2500);
        pending.detail = { id, finish };
        emit("detail", { id, index, rect });
      }),
    mark,
    notify: (action) => {
      if (active === pending) emit("did", action);
    },
  });
  const live = new Live({
    mode,
    displayInfo: displayInfo(screens),
    voiceId: friend?.voiceId(),
    execute: async (s, v) => {
      pending.share.refresh();
      if (!v() || pending.share.waiting) return { status: "interrupted" };
      const result = await desk.execute(s, v);
      if (!v() || result.view) return result;
      return { ...result, view: desk.observe(false) };
    },
    fail,
    write: (packet) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount > 1500000 && active === pending)
        return recover(
          { network: true },
          "Connection too slow. Sharing stopped.",
        );
      ws.send(packet);
    },
    emit: (kind, data) => {
      if (pending !== active) return;
      if (kind === "interrupt") pending.detail?.finish();
      if (kind === "ready") {
        clearTimeout(pending.timer);
        pending.share.start(data);
        pending.watch = setInterval(() => pending.share.tick(), 1000);
        return;
      }
      emit(kind, data);
    },
  });
  pending.share = new Share({
    screen,
    selection,
    desk,
    live,
    emit,
    cancelDetail: () => {
      pending.detail?.finish();
      spot?.hide();
    },
  });
  active = Object.assign(pending, {
    ws,
    live,
    desk,
    timer: setTimeout(
      () => recover({ network: true }, "MOSS connection timed out."),
      20000,
    ),
  });
  if (previous?.calls) live.calls = previous.calls;
  function recover(error, message) {
    if (active !== pending || pending.recovering) return;
    const ms = retryDelay(pending.attempt, error);
    if (ms == null || live.mayResume === false) return fail(message);
    pending.recovering = true;
    clearTimeout(pending.timer);
    clearInterval(pending.watch);
    pending.share.close();
    pending.detail?.finish();
    spot?.hide();
    live.close(true);
    if (ws.readyState !== WebSocket.CLOSED) ws.terminate();
    emit(
      "reconnecting",
      error.status === 429
        ? "MOSS is busy. Retrying…"
        : "Reconnecting to MOSS…",
    );
    pending.timer = setTimeout(async () => {
      if (active !== pending) return;
      if (!inspect(mode).ready)
        return fail("Check your Mac permissions before starting.");
      const next = {
        attempt: pending.attempt + 1,
        sessionId: live.sessionId || previous?.sessionId,
        calls: live.calls,
      };
      active = null;
      try {
        await connect(mode, pending.share.selection, next);
      } catch {
        end("Could not restore the MOSS session.");
      }
    }, ms);
  }
  ws.on("unexpected-response", (_, response) =>
    handshakeFailure(response, (error) => {
      const message =
        error.code === "concurrency_limit_exceeded"
          ? "MOSS live session limit reached (429)."
          : connectionError({ message: String(error.status) });
      recover(error, message);
    }),
  );
  ws.on("open", () => live.open(previous?.sessionId));
  ws.on("message", (buf, binary) => {
    if (pending !== active) {
      if (!binary && buf.toString().includes("session.closed")) ws.close();
      return;
    }
    try {
      Promise.resolve(
        live.receive(binary ? buf : JSON.parse(buf.toString()), binary),
      ).catch(() => fail("Could not process a MOSS event."));
    } catch {
      fail("Unexpected session data.");
    }
  });
  ws.on("error", (e) =>
    recover(
      {
        network:
          /^(EAI_AGAIN|ENOTFOUND|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENETDOWN|ENETUNREACH|EHOSTUNREACH|EPIPE)$/.test(
            e.code,
          ) || /timed out/i.test(e.message),
      },
      connectionError(e),
    ),
  );
  ws.on("close", (closeCode) =>
    recover({ closeCode }, "Connection closed. Sharing stopped."),
  );
}
function initIPC() {
  ipcMain.handle("status", (e, mode) =>
    trusted(e) && validMode(mode) ? status(mode) : null,
  );
  ipcMain.handle("diagnostic", (e, begin) => {
    if (!trusted(e) || active || smoke) return false;
    if (begin === false) {
      clearTimeout(diagnostic?.timer);
      diagnostic = null;
      return true;
    }
    if (begin !== true || diagnostic || checking || !inspect("guide").ready)
      return false;
    // No Live instance, WebSocket, desktop actions or media IPC during local checks.
    diagnostic = {
      layout: layout(screen),
      cursor: 0,
      timer: setTimeout(() => {
        diagnostic = null;
        emit("endCheck");
      }, 3000),
    };
    return true;
  });
  ipcMain.handle("permissions", (e, mode) =>
    trusted(e) && validMode(mode) ? inspect(mode) : null,
  );
  ipcMain.handle("request-permission", async (e, id) => {
    if (!trusted(e) || active || smoke || typeof id !== "string") return;
    await permissions.request(
      osPermissions,
      id,
      (uri) => shell.openExternal(uri),
      () => {
        const cg = require("koffi").load(
          "/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics",
        );
        return cg.func("bool CGRequestScreenCaptureAccess(void)")();
      },
    );
  });
  ipcMain.handle("check-key", async (e) => {
    if (!trusted(e) || captureOwner() || smoke || checking || !key())
      return { error: "Key unavailable." };
    checking = true;
    try {
      return await checkKey(key());
    } finally {
      checking = false;
    }
  });
  ipcMain.handle("save", (e, value) => {
    if (
      !trusted(e) ||
      active ||
      checking ||
      smoke ||
      typeof value !== "string" ||
      process.env.MOSS_API_KEY?.trim()
    )
      return false;
    if (!value) {
      fs.rmSync(keyPath(), { force: true });
      return true;
    }
    if (!safeStorage.isEncryptionAvailable() || !/^[!-~]{8,512}$/.test(value))
      return false;
    fs.writeFileSync(keyPath(), safeStorage.encryptString(value), {
      mode: 0o600,
    });
    return true;
  });
  ipcMain.handle("start", async (e, mode, selection) => {
    if (!trusted(e) || captureOwner() || smoke || !validMode(mode)) return;
    if (checking) return end("Wait for the MOSS check to finish.");
    if (!key()) return end("Connect a MOSS key first.");
    if (!inspect(mode).ready)
      return end("Check your Mac permissions before starting.");
    try {
      await connect(mode, selection);
    } catch {
      end("Could not start this session.");
    }
  });
  ipcMain.on("audio", (e, bytes) => {
    if (trusted(e) && bytes instanceof ArrayBuffer && active) {
      active.live.audio(bytes);
      if (bytes.byteLength === 640 && active.live.samples % 1600 === 0) {
        let power = 0;
        for (const s of new Int16Array(bytes)) power += s * s;
        friend.level(Math.min(1, Math.sqrt(power / 320) / 4300));
      }
    }
  });
  ipcMain.handle(
    "capture-source",
    (e, gen, index) => trusted(e) && !!active?.share.request(gen, index),
  );
  ipcMain.on("video", (e, bytes, keyframe, gen) => {
    if (!trusted(e) || !(bytes instanceof ArrayBuffer) || !active) return;
    const a = active;
    if (
      gen !== a.share.generation ||
      !bytes.byteLength ||
      bytes.byteLength > 2e6
    )
      return;
    if (a.ws.bufferedAmount > 320000) {
      a.dropped = true;
      return;
    }
    if (a.dropped && !keyframe) {
      emit("keyframe");
      return;
    }
    a.dropped = false;
    const first = a.share.waiting;
    if (!a.share.frame(gen, keyframe === true)) return;
    a.live.video(bytes, keyframe === true);
    if (!a.live.started || a !== active) return;
    if (first) {
      if (!a.streaming) {
        a.streaming = true;
        a.attempt = 0;
        win.blur();
        win.setFocusable(false);
        emit("live");
      } else emit("screenReady");
      a.live.updateView(a.desk.observe());
      a.live.screenReady();
    }
  });
  ipcMain.on("ack", (e, kind, ids) => {
    if (trusted(e)) active?.live.ack(kind, ids);
  });
  ipcMain.on("action", (e, kind, data) => {
    if (!trusted(e)) return;
    if (kind === "switchDisplay" && active && typeof data === "string") {
      if (
        ["primary", "all"].includes(data) ||
        layout(screen).displays.some((d) => d.id === data)
      ) {
        active.share.refresh(data);
        emit("displaysChanged");
      }
      return;
    }
    if (kind === "recoverScreen") {
      if (
        active &&
        data === active.share.generation &&
        inspect(active.mode).statuses.screen !== "granted"
      )
        return end("Screen Recording permission was revoked.");
      return active?.share.recover(data);
    }
    if (kind === "micWaiting" && active) emit("mic", false);
    if (kind === "micReady" && active) emit("mic", true);
    if (kind === "detail") {
      const job = active?.detail;
      if (!job || job.id !== data?.id) return;
      const bytes = data.bytes;
      return job.finish(
        bytes instanceof ArrayBuffer &&
          bytes.byteLength > 0 &&
          bytes.byteLength <= 900000
          ? Buffer.from(bytes)
          : null,
      );
    }
    if (["prefs", "import", "reset"].includes(kind))
      friend
        .command(kind, data)
        .catch(() => emit("notice", "Could not update your companion."));
    if (
      !active &&
      kind === "previewPhase" &&
      ["idle", "speaking", "thinking", "listening", "acting"].includes(data)
    )
      friend.phase(data);
    if (kind === "stop") end();
    if (kind === "fail") end(String(data).slice(0, 160));
    if (kind === "reveal" && !active && !smoke)
      shell.showItemInFolder(path.resolve(process.execPath, "../../.."));
    if (kind === "close" && !active) win.close();
    if (kind === "hide" && !active) win.hide();
    if (kind === "relaunch" && !active && !smoke) {
      app.relaunch();
      app.quit();
    }
    if (kind === "show" && !smoke) {
      win.show();
      win.focus();
    }
    if (kind === "hint") friend.hint(data);
    if (kind === "viewDetails" && settingsPosition) {
      const b = win.getBounds(),
        height = data ? 354 : 240;
      win.setBounds({ ...b, height, y: b.y + b.height - height });
      friend.anchor();
    }
    if (kind === "compact") {
      if (data) {
        const b = (settingsPosition = win.getBounds());
        win.setBounds({ ...b, height: 240, y: b.y + b.height - 240 });
        friend.phase("connecting");
        friend.anchor();
        if (!smoke) win.showInactive();
      } else {
        if (!smoke && friend.info().visible) win.hide();
        if (settingsPosition) win.setBounds(settingsPosition);
        settingsPosition = null;
      }
    }
    if (kind === "typing" && active && data) active.live.interrupt();
    if (kind === "typing" && active) {
      win.setFocusable(!!data);
      if (data) win.focus();
      else win.blur();
    }
    if (kind === "ask" && active && typeof data === "string") {
      win.blur();
      win.setFocusable(false);
      active.live.ask(data);
    }
    if (kind === "getKey" && !active)
      shell.openExternal("https://platform.moss.cn/app/api-keys/");
  });
}
app
  .whenReady()
  .then(async () => {
    if (process.platform !== "darwin")
      throw Error("Invokery currently requires macOS.");
    Desktop = require("./desktop").Desktop;
    session.defaultSession.setPermissionRequestHandler(
      (wc, permission, cb, details) =>
        cb(
          !!captureOwner() &&
            wc === win.webContents &&
            permissions.allowMedia(permission, details.mediaTypes),
        ),
    );
    session.defaultSession.setPermissionCheckHandler(
      (wc, p) =>
        !!captureOwner() &&
        wc === win.webContents &&
        ["media", "display-capture"].includes(p),
    );
    session.defaultSession.setDisplayMediaRequestHandler(async (req, cb) => {
      const current = captureOwner();
      if (
        !current ||
        req.frame !== win.webContents.mainFrame ||
        req.audioRequested ||
        !req.videoRequested
      )
        return cb({});
      const ticket = current.share
        ? current.share.take()
        : current.layout.selected[current.cursor++];
      if (!ticket) return cb({});
      const { id } = ticket;
      try {
        const sources = await desktopCapturer.getSources({
          types: ["screen"],
          thumbnailSize: { width: 0, height: 0 },
        });
        const source = sources.find((x) => x.display_id === id);
        if (!source && current.share && current === active)
          current.share.recover(ticket.generation);
        if (
          captureOwner() !== current ||
          !source ||
          (current.share && ticket.generation !== current.share.generation)
        )
          return cb({});
        cb({ video: source });
      } catch {
        if (current.share && current === active)
          current.share.recover(ticket.generation);
        cb({});
      }
    });
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }]),
    );
    const common = {
      frame: false,
      transparent: true,
      show: false,
      alwaysOnTop: true,
      hasShadow: false,
      resizable: false,
      fullscreenable: false,
    };
    const prefs = {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    };
    win = new BrowserWindow({
      ...common,
      width: 456,
      height: 526,
      title: "Invokery",
      type: "panel",
      webPreferences: { ...prefs, preload: path.join(__dirname, "preload.js") },
    });
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.on("render-process-gone", () => {
      end();
      app.quit();
    });
    win.on("close", () => {
      end();
    });
    win.on("closed", () => app.quit());
    win.on("focus", () => emit("refresh"));
    spot = new BrowserWindow({
      ...common,
      width: 80,
      height: 80,
      focusable: false,
      skipTaskbar: true,
      webPreferences: prefs,
    });
    spot.setIgnoreMouseEvents(true);
    spot.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    spot.setAlwaysOnTop(true, "screen-saver");
    for (const event of [
      "display-added",
      "display-removed",
      "display-metrics-changed",
    ])
      screen.on(event, () => {
        active?.share.refresh();
        if (diagnostic) emit("endCheck");
        emit("displaysChanged");
        friend?.reposition();
      });
    friend = require("./companion-window")({
      win,
      emit,
      smoke,
      active: () => !!active,
    });
    app.on("activate", () => {
      if (!win.isDestroyed()) {
        if (active) win.showInactive();
        else {
          win.show();
          win.focus();
        }
      }
    });
    initIPC();
    if (smoke)
      win.webContents.on("console-message", (e) => console.log(e.message));
    await spot.loadFile(path.join(__dirname, "spot.html"));
    await win.loadFile(page);
    if (smoke) {
      await friend.ready;
      await require("../scripts/smoke")(win, friend, simulated);
      app.exit(0);
    } else if (!friend.info().visible || !inspect("guide").ready || !key())
      win.show();
  })
  .catch((err) => {
    console.error(err);
    app.exit(1);
  });
app.on("will-quit", () => globalShortcut.unregisterAll());

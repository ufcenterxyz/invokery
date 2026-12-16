const { app, BrowserWindow, dialog, screen, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { validateGLB, limit } = require("./glb");
module.exports = function create({ win, emit, smoke, active }) {
  const dir = app.getPath("userData");
  const cfg = path.join(dir, "companion.json"),
    file = path.join(dir, "companion.glb");
  // The optional voice belongs to this installation's MOSS account. Its
  // ID stays in the main process and is never bundled with the app.
  let voice, alternate;
  try {
    const candidate = JSON.parse(
      fs.readFileSync(path.join(dir, "voice.json"), "utf8"),
    );
    if (
      typeof candidate?.id === "string" &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(candidate.id) &&
      typeof candidate.name === "string" &&
      candidate.name.trim()
    )
      voice = { id: candidate.id, name: candidate.name.trim().slice(0, 24) };
    const other = candidate.alternate;
    if (
      voice &&
      typeof other?.id === "string" &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(other.id) &&
      typeof other.name === "string" &&
      other.name.trim()
    )
      alternate = { id: other.id, name: other.name.trim().slice(0, 24) };
  } catch {}
  const defaults = {
    useVoice: true,
    name: "Pip",
    color: "#fc5725",
    motion: true,
    visible: true,
    size: 182,
  };
  let prefs = { ...defaults };
  try {
    prefs = { ...prefs, ...JSON.parse(fs.readFileSync(cfg, "utf8")) };
  } catch {}
  let start,
    pending,
    loading = false,
    phase = "idle";
  const pet = new BrowserWindow({
    width: prefs.size,
    height: prefs.size,
    show: false,
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    type: "panel",
    webPreferences: {
      preload: path.join(__dirname, "pet-preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  pet.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  pet.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  pet.webContents.on("will-navigate", (e) => e.preventDefault());
  const send = (k, v) => {
    if (!pet.isDestroyed()) pet.webContents.send("pet", k, v);
  };
  const info = () => ({
    ...prefs,
    voiceName: voice?.name,
    alternateName: alternate?.name,
    model: fs.existsSync(file),
  });
  const update = () => {
    send("prefs", prefs);
    emit("prefs", info());
  };
  const save = () => {
    fs.writeFileSync(cfg, JSON.stringify(prefs), { mode: 0o600 });
    update();
  };
  function place(x, y) {
    const a = (
      Number.isFinite(x) && Number.isFinite(y)
        ? screen.getDisplayNearestPoint({
            x: Math.round(x + prefs.size / 2),
            y: Math.round(y + prefs.size / 2),
          })
        : screen.getPrimaryDisplay()
    ).workArea;
    const clip = (n, lo, hi) => Math.round(Math.max(lo, Math.min(hi, n)));
    pet.setBounds({
      width: prefs.size,
      height: prefs.size,
      x: clip(
        x ?? a.x + a.width - prefs.size - 26,
        a.x,
        a.x + a.width - prefs.size,
      ),
      y: clip(
        y ?? a.y + a.height - prefs.size - 34,
        a.y,
        a.y + a.height - prefs.size,
      ),
    });
  }
  function anchor() {
    if (win.isDestroyed() || !prefs.visible) return;
    const b = pet.getBounds(),
      w = win.getBounds(),
      a = screen.getDisplayMatching(b).workArea;
    const clamp = (value, lo, hi) =>
      Math.round(Math.max(lo, Math.min(value, hi)));
    const x = clamp(
      b.x + b.width / 2 - w.width / 2,
      a.x,
      a.x + a.width - w.width,
    );
    const y =
      b.y - w.height + 8 >= a.y ? b.y - w.height + 8 : b.y + b.height - 8;
    win.setPosition(x, clamp(y, a.y, a.y + a.height - w.height), false);
  }
  function show() {
    if (prefs.visible && !smoke) pet.showInactive();
    else pet.hide();
  }
  ipcMain.on("pet", (e, k, v) => {
    if (
      e.sender !== pet.webContents ||
      e.senderFrame !== pet.webContents.mainFrame
    )
      return;
    if (k === "ready") {
      place(prefs.x, prefs.y);
      update();
      show();
      if (fs.existsSync(file)) {
        try {
          const bytes = fs.readFileSync(file);
          validateGLB(bytes);
          send("load", Uint8Array.from(bytes));
        } catch {
          emit("notice", "Could not load the saved companion.");
        }
      }
    }
    if (k === "begin") start = pet.getBounds();
    if (k === "drag" && start && Number.isFinite(v.x) && Number.isFinite(v.y)) {
      place(start.x + v.x, start.y + v.y);
      if (phase !== "idle") anchor();
    }
    if (k === "drop") {
      const { x, y } = pet.getBounds();
      Object.assign(prefs, { x, y });
      save();
    }
    if (k === "toggle") emit("petToggle");
    if (k === "settings" && !active()) emit("petSettings");
    if (k === "loaded") {
      if (v && pending) fs.writeFileSync(file, pending, { mode: 0o600 });
      if (!v)
        emit(
          "notice",
          "Could not display this GLB. Try an uncompressed model with embedded textures.",
        );
      pending = null;
      loading = false;
      update();
    }
  });
  async function command(k, v) {
    if (active()) return;
    if (k === "prefs") {
      if (typeof v.name === "string")
        prefs.name = v.name.trim().slice(0, 24) || "Pip";
      if (/^#[a-f0-9]{6}$/i.test(v.color)) prefs.color = v.color;
      if ([135, 182, 240, 300].includes(v.size)) prefs.size = v.size;
      for (const opt of ["motion", "visible", "useVoice", "useAlternate"])
        if (typeof v[opt] === "boolean") prefs[opt] = v[opt];
      place(prefs.x, prefs.y);
      save();
      show();
    }
    if (k === "reset" && !loading) {
      fs.rmSync(file, { force: true });
      prefs = { ...defaults };
      send("load", null);
      place();
      save();
      show();
    }
    if (k === "import" && !loading && !smoke) {
      loading = true;
      try {
        const { filePaths, canceled } = await dialog.showOpenDialog(win, {
          title: "Choose a self-contained companion",
          filters: [{ name: "Binary glTF", extensions: ["glb"] }],
          properties: ["openFile"],
        });
        if (canceled || active()) {
          loading = false;
          return;
        }
        const f = filePaths[0],
          stat = fs.statSync(f);
        if (!stat.isFile() || stat.size > limit) throw Error("Invalid size");
        const bytes = fs.readFileSync(f);
        validateGLB(bytes);
        pending = bytes;
        send("load", Uint8Array.from(bytes));
      } catch {
        loading = false;
        emit("notice", "Choose a self-contained GLB 2.0 model under 16 MB.");
      }
    }
  }
  if (smoke)
    pet.webContents.on("console-message", (e) =>
      console.log("Pet:", e.message),
    );
  const ready = pet.loadFile(path.join(__dirname, "pet.html"));
  return {
    info,
    voiceId: () =>
      prefs.useVoice
        ? prefs.useAlternate && alternate
          ? alternate.id
          : voice?.id
        : undefined,
    reposition: () => place(prefs.x, prefs.y),
    anchor,
    hint: (text) => {
      if (typeof text === "string") send("hint", text.slice(0, 30));
    },
    command,
    ready,
    pet,
    phase: (s) => {
      if (phase !== s) {
        phase = s;
        send("phase", s);
        if (s !== "idle") anchor();
      }
    },
    level: (l) => send("level", l),
  };
};

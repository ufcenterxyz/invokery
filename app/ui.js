const $ = (s) => document.querySelector(s);
const api = window.desk;
const copy = {
  guide:
    "Get spoken guidance and on-screen pointers. You control the mouse and keyboard.",
  agent:
    "Pip can open apps, move windows, click and type across your Mac without asking before each step.",
};
let mode = "guide",
  screenChoice = "primary",
  statusInfo,
  active = false,
  capture,
  timer,
  level = 0,
  preview = false;
function meter(v) {
  level = v;
  Array.from($("#pulse").children).forEach(
    (el, i) =>
      (el.style.height = 4 + (4 - Math.abs(3 - i)) * (1 + v * 4.2) + "px"),
  );
}
for (let i = 0; i < 7; i++) $("#pulse").append(document.createElement("span"));
meter(0);
function notice(s) {
  clearTimeout(timer);
  $("#notice").textContent = s;
  $("#notice").hidden = !s;
  if (s) timer = setTimeout(() => notice(""), 7000);
}
$("#notice").onclick = () => notice("");
let view = "home",
  grants,
  initialized = false,
  checking = false,
  pending = null,
  verified = false,
  refreshId = 0;
const names = {
  guide: "Guide",
  agent: "Agent",
};
function screenLabel() {
  const list = statusInfo?.displays || [];
  const selected = list.find((d) => d.id === screenChoice);
  return screenChoice === "all"
    ? "All " + list.length + (list.length === 1 ? " display" : " displays")
    : selected
      ? "Display " + selected.number
      : screenChoice === "primary"
        ? "Primary display"
        : "Screen offline";
}
// Restore a screen choice only for this exact set of connected displays.
function displayKey(displays) {
  return "share-displays:" + JSON.stringify(displays.map((d) => d.id));
}
let micOnline = true,
  statusRequest = 0;
function showSource() {
  $("#source").disabled = !!preview;
  $("#source").textContent = preview
    ? "No sharing or input"
    : (micOnline ? "Mic" : "Mic offline") +
      " + " +
      screenLabel() +
      " · " +
      names[mode] +
      "  ›";
}
function renderScreens() {
  const list = statusInfo.displays;
  const buttons = list.map(({ id, number, label }) => ({
    id: number === 1 ? "primary" : id,
    label:
      "Display " + number + " · " + label + (number === 1 ? " (primary)" : ""),
  }));
  if (list.length > 1 || screenChoice === "all")
    buttons.push({ id: "all", label: "All displays · including new screens" });
  $("#displayOptions").replaceChildren(
    ...buttons.map((item) => {
      const b = document.createElement("button");
      b.textContent = item.label;
      b.setAttribute("aria-pressed", String(screenChoice === item.id));
      b.onclick = () => {
        screenChoice = item.id;
        localStorage.setItem(displayKey(list), screenChoice);
        if (active && !preview) {
          api.action("switchDisplay", screenChoice);
          showSource();
        }
        render();
        $("#screens").close();
      };
      return b;
    }),
  );
}
async function chooseDisplays() {
  await refresh();
  if (!statusInfo || preview || $("#screens").open) return;
  renderScreens();
  if (active) api.action("viewDetails", true);
  $("#screens").showModal();
}
$("#screens").onclose = () => {
  if (active) api.action("viewDetails", !$("#appDetails").hidden);
};
$("#screenChoice").onclick = chooseDisplays;
$("#source").onclick = chooseDisplays;
$("#cancelScreens").onclick = () => $("#screens").close();
const tabs = [...document.querySelectorAll("[data-view]")];
function showView(id) {
  if (active) return;
  view = id;
  notice("");
  if (id !== "config") $("#token").value = "";
  for (const tab of tabs) {
    const selected = tab.dataset.view === id;
    $("#" + tab.dataset.view).hidden = !selected;
    tab.setAttribute("aria-pressed", String(selected));
  }
  updateKey();
  if (id === "permissions") recheck();
}
tabs.forEach((b) => (b.onclick = () => showView(b.dataset.view)));
function select(id) {
  mode = id;
  localStorage.setItem("session-mode", mode);
  document
    .querySelectorAll("[data-mode]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(id === b.dataset.mode)),
    );
  $("#description").textContent = copy[id];
  grants = null;
  $("#start").disabled = true;
  recheck();
}
document
  .querySelectorAll("[data-mode]")
  .forEach((b) => (b.onclick = () => select(b.dataset.mode)));
const savedMode = localStorage.getItem("session-mode");
// Never silently turn a retired, limited mode into full desktop access.
select(Object.hasOwn(names, savedMode) ? savedMode : "guide");
function render() {
  if (!grants || !statusInfo) return;
  const { ready, statuses, required, missing } = grants;
  const count = required.length - missing.length + " of " + required.length;
  const modeName = names[mode];
  const key = statusInfo.hasKey;
  $("#privacy").textContent =
    "MOSS · Mic, " + screenLabel().toLowerCase() + ", apps & window info";
  $("#screenChoice strong").textContent = screenLabel() + "  ›";
  api.action("hint", ready && key ? "Start " + modeName : "Set up");
  $("#permissionLink strong").textContent = ready
    ? "✓ Allowed"
    : count + " allowed  ›";
  $("#permissionLink strong").classList.toggle("ok", ready);
  $("#mossLink strong").textContent = verified
    ? "✓ Verified"
    : key
      ? "Key configured  ›"
      : "Add key  ›";
  $("#mossLink strong").classList.toggle("ok", verified);
  $("#start span").textContent = !ready
    ? "Set up permissions"
    : !key
      ? "Connect to MOSS"
      : "Start " + modeName + " session";
  $("#start").disabled = !!pending || checking;
  $('[data-view="permissions"] i').hidden = ready;
  $("#progress").textContent = ready
    ? "✓ Ready for " + modeName
    : count + " allowed";
  $("#progress").classList.toggle("ok", ready);
  $("#why").textContent =
    modeName +
    " shares your mic and " +
    screenLabel().toLowerCase() +
    " with MOSS." +
    (mode === "guide"
      ? " Accessibility is optional."
      : " Accessibility enables input.");
  const labels = {
    granted: "✓ Allowed",
    denied: "Denied",
    restricted: "Restricted",
    off: "No access",
    unknown: "Unknown",
    "not-determined": "Not set",
  };
  for (const row of document.querySelectorAll("[data-grant]")) {
    const id = row.dataset.grant,
      s = statuses[id],
      granted = s === "granted",
      button = row.querySelector("button"),
      label = row.querySelector("span");
    const optional = !required.includes(id);
    label.textContent =
      pending === id && !granted ? "Waiting…" : labels[s] || "Unknown";
    label.classList.toggle("ok", granted);
    row.querySelector("b").classList.toggle("optional", optional);
    button.hidden = granted || s === "restricted";
    button.disabled = !!pending;
    button.textContent = s === "not-determined" ? "Allow" : "Settings ↗";
    button.setAttribute(
      "aria-label",
      button.textContent + " for " + row.querySelector("b").textContent,
    );
  }
  const needsAccess = statuses.access !== "granted";
  $("#helpAccess").hidden = !needsAccess;
  if (!needsAccess && $("#accessHelp").open) $("#accessHelp").close();
  $("#how").textContent = missing.some((id) => statuses[id] === "restricted")
    ? "Your Mac restricts a required permission. Contact its administrator."
    : ready
      ? needsAccess
        ? "Guide is ready. Agent needs Accessibility."
        : "Permissions confirmed. Start a live session to share."
      : "In Privacy & Security, enable " +
        statusInfo.identity +
        " for each required item.";
  $("#testDevices").hidden =
    statuses.mic !== "granted" || statuses.screen !== "granted";
  $("#testDevices").disabled = checking || !!pending;
  $("#next").hidden = !ready;
  $("#next").textContent = key ? "Session settings" : "Add MOSS key";
  $("#reopen").hidden = ready;
  $("#reopen").disabled = !!pending || checking;
}
function updateKey() {
  if (!statusInfo) return;
  const { hasKey, fromEnv } = statusInfo;
  $("#token").disabled = fromEnv || checking;
  $("#save").disabled = fromEnv || checking || !$("#token").value.trim();
  $("#token").placeholder = hasKey ? "Key configured" : "Paste your key";
  $("#remove").hidden = fromEnv || !hasKey;
  $("#remove").disabled = checking;
  $("#testKey").disabled = checking || !hasKey || !!$("#token").value.trim();
  $("#keyinfo").textContent = fromEnv
    ? "Using MOSS_API_KEY from the launch environment."
    : hasKey
      ? "Encrypted on this Mac. Save a new key to replace it."
      : "Stored encrypted on this Mac. Only sent to the MOSS API.";
  render();
}
async function refresh() {
  const selected = mode,
    id = ++statusRequest;
  const info = await api.status(mode);
  if (!info || selected !== mode || id !== statusRequest) return;
  if (active && !preview && info.selection) screenChoice = info.selection;
  else if (
    !active &&
    (!statusInfo ||
      displayKey(statusInfo.displays) !== displayKey(info.displays))
  ) {
    screenChoice = localStorage.getItem(displayKey(info.displays)) || "primary";
  }
  statusInfo = info;
  if (
    !active &&
    screenChoice !== "primary" &&
    screenChoice !== "all" &&
    !info.displays.some((d) => d.id === screenChoice)
  )
    screenChoice = "primary";
  if ($("#screens").open) renderScreens();
  if (active) showSource();
  grants = info.permissions;
  if ($("#personal").hidden || !initialized) syncPet(info.pet);
  updateKey();
  if (!initialized) {
    initialized = true;
    if (!grants.ready) showView("permissions");
  }
}
async function recheck() {
  const n = ++refreshId;
  const permissions = await api.permissions(mode);
  if (permissions && n === refreshId) {
    grants = permissions;
    render();
  }
}
for (const row of document.querySelectorAll("[data-grant]")) {
  row.querySelector("button").onclick = async () => {
    if (pending || active) return;
    pending = row.dataset.grant;
    render();
    try {
      await api.requestPermission(pending);
    } catch {
      notice(
        "Open System Settings → Privacy & Security and allow " +
          statusInfo.identity +
          ".",
      );
    } finally {
      pending = null;
      await recheck();
    }
  };
}
setInterval(() => {
  if (
    !active &&
    !document.hidden &&
    (view === "permissions" || view === "home")
  )
    recheck();
}, 1600);
$("#recheck").onclick = async () => {
  await recheck();
  $("#recheck").textContent = "Checked";
  setTimeout(() => ($("#recheck").textContent = "Check again"), 1200);
};
$("#helpAccess").onclick = () => {
  $(".identity").textContent = statusInfo.identity;
  $("#accessHelp").showModal();
};
$("#findApp").onclick = () => api.action("reveal");
$("#finishHelp").onclick = () => {
  $("#accessHelp").close();
  $("#recheck").click();
};
let localTest;
$("#testDevices").onclick = () => {
  $("#result").textContent = "";
  $("#devices").showModal();
};
$("#dismissTest").onclick = () => $("#devices").close();
$("#devices").onclose = () => localTest?.cancel();
$("#runTest").onclick = async () => {
  if (localTest || active || checking) return;
  $("#runTest").disabled = true;
  $("#dismissTest").textContent = "Stop";
  const result = $("#result");
  result.classList.remove("ok");
  result.textContent = "Checking microphone and screen…";
  let audio = 0,
    video = 0,
    current,
    timer;
  function finish(message) {
    if (localTest !== test) return;
    localTest = null;
    clearTimeout(timer);
    current?.close();
    api.diagnostic(false);
    $("#runTest").disabled = false;
    $("#dismissTest").textContent = "Close";
    result.textContent = message;
  }
  const test = (localTest = { cancel: () => finish("Test stopped.") });
  try {
    if (!(await api.diagnostic(true)))
      return finish("Check Mac permissions and try again.");
    if (localTest !== test) return;
    current = new Capture(
      {
        audio: () => audio++,
        video: () => video++,
        ack: () => {},
      },
      () => {},
      finish,
    );
    timer = setTimeout(() => {
      const pass = audio > 0 && video > 0;
      result.classList.toggle("ok", pass);
      finish(
        pass
          ? "✓ Microphone and screen are working."
          : !audio && !video
            ? "No frames received while opening " + current.stage + "."
            : !audio
              ? "No microphone frames. Check the input device."
              : "No screen frames. Check Screen Recording.",
      );
    }, 2000);
    await current.start({
      fps: 12,
      bitrate_kbps: 1100,
      keyframe_interval_ms: 2000,
      max_long_side: 960,
    });
  } catch (err) {
    finish(current?.describeError(err) || "Could not start the local test.");
  }
};
$("#reopen").onclick = () => api.action("relaunch");
$("#next").onclick = () => showView(statusInfo.hasKey ? "home" : "config");
$("#permissionLink").onclick = () => showView("permissions");
$("#mossLink").onclick = () => showView("config");
$("#toSession").onclick = () => showView("home");
$("#hide").onclick = () => {
  showView("home");
  api.action("hide");
};
$("#quit").onclick = () => api.action("close");
$("#getKey").onclick = () => api.action("getKey");
$("#token").oninput = updateKey;
async function saveKey(value) {
  if (checking) return;
  try {
    if (!(await api.save(value)))
      return notice("Check your key and unlock the login keychain.");
    verified = false;
    $("#token").value = "";
    $("#verified").textContent = value
      ? "Key saved. Test the connection to verify access."
      : "Key removed.";
    $("#verified").classList.remove("ok");
    await refresh();
  } catch {
    notice("Could not save your key on this Mac.");
  }
}
$("#remove").onclick = () => saveKey("");
$("#connection").onsubmit = (e) => {
  e.preventDefault();
  const key = $("#token").value.trim();
  if (key) saveKey(key);
};
$("#testKey").onclick = async () => {
  if (checking || !statusInfo.hasKey) return;
  checking = true;
  updateKey();
  $("#verified").classList.remove("ok");
  $("#verified").textContent = "Opening a MOSS session without media…";
  try {
    const result = await api.checkKey();
    verified = result.ok === true;
    $("#verified").textContent = verified
      ? "✓ Verified with MOSS-Live 1.1. No media was shared."
      : result.error;
    $("#verified").classList.toggle("ok", verified);
  } catch {
    verified = false;
    $("#verified").textContent = "Connection failed. Try again.";
  } finally {
    checking = false;
    updateKey();
  }
};
function renderView(view) {
  const screens = view?.displays || [];
  const apps = view?.runningApps || [];
  const focus = view?.frontmost;
  const headline = focus
    ? "Active · " + focus
    : screens.length
      ? "No active app detected"
      : view?.unavailable
        ? "App list unavailable"
        : "Checking apps…";
  $("#appFocus").textContent = headline;
  $("#appCount").textContent = apps.length ? apps.length + " running" : "";
  $("#appSummary").title = "Apps on each display and in the background";
  const lines = [];
  function row(key, value) {
    const item = document.createElement("div"),
      tag = document.createElement("b"),
      desc = document.createElement("span");
    tag.textContent = key;
    desc.textContent = value;
    item.append(tag, desc);
    lines.push(item);
  }
  for (const s of screens) {
    row(
      "Display " + s.display + (s.shared ? "" : " · no video"),
      s.apps
        .map(
          (a) =>
            a.app +
            (a.partial
              ? " (partial)"
              : a.fillsDisplay
                ? " (fills display)"
                : ""),
        )
        .join(", ") || "No exposed app windows",
    );
  }
  if (apps.length) row("All running", apps.join(", "));
  $("#appDetails").replaceChildren(...lines);
}
$("#appSummary").onclick = () => {
  const open = $("#appDetails").hidden;
  $("#appSummary").setAttribute("aria-expanded", String(open));
  $("#appDetails").hidden = !open;
  document.body.classList.toggle("expanded", open);
  api.action("viewDetails", open);
};
function compact(on) {
  active = on;
  $("#appDetails").hidden = true;
  $("#appSummary").setAttribute("aria-expanded", "false");
  document.body.classList.remove("expanded");
  renderView(
    on && preview
      ? {
          frontmost: "Notes",
          displays: [
            {
              display: 1,
              shared: true,
              apps: [{ app: "Notes" }, { app: "Safari", partial: true }],
            },
            {
              display: 2,
              shared: true,
              apps: [{ app: "Calendar", fillsDisplay: true }],
            },
          ],
          runningApps: ["Notes", "Calendar", "Safari", "Finder", "Music"],
        }
      : null,
  );
  $("nav").hidden = $("#quit").hidden = $("#hide").hidden = on;
  if (on) tabs.forEach((t) => ($("#" + t.dataset.view).hidden = true));
  else showView("home");
  document.body.classList.toggle("compact", on);
  $("#ongoing").hidden = !on;
  $("#state").textContent = on
    ? preview
      ? "Offline preview"
      : "Connecting…"
    : "Settings";
  $("#caption").hidden = false;
  $("#message").hidden = true;
  $("#caption").textContent = preview
    ? mode === "agent"
      ? "“Bring Notes to the front.”"
      : "“Point to the search field.”"
    : "Opening a secure session…";
  $("#type").hidden = true;
  $("#listening").textContent = preview ? "Voice preview" : "Connecting";
  micOnline = true;
  showSource();
  $("#shortcut").textContent = preview ? "Preview only" : "⌘ ⇧ . to stop";
  api.action("compact", on);
}
let previewTimer;
function stop(reason) {
  $("#screens").close();
  clearInterval(previewTimer);
  if (preview) api.action("previewPhase", "idle");
  preview = false;
  capture?.close();
  capture = null;
  if (active) compact(false);
  if (reason) {
    api.action("show");
    if (/permission|access was blocked|screen recording/i.test(reason))
      showView("permissions");
  }
  notice(reason);
  refresh();
}
$("#preview").onclick = () => {
  preview = true;
  compact(true);
  let i = 0;
  const lines =
    mode === "agent"
      ? [
          "Notes is in front.",
          "“Move it to the left half.”",
          "Notes is on the left.",
          "“Bring Notes to the front.”",
        ]
      : [
          "I’ll highlight the search field at the top.",
          "“Now show me the filter menu.”",
          "Look just to the right of the search field.",
          "“Point to the search field.”",
        ];
  api.action("previewPhase", "listening");
  previewTimer = setInterval(() => {
    meter(0.55 + 0.43 * Math.sin(i * 0.49));
    if (++i % 25 === 0) {
      const step = (i / 25 - 1) % 4;
      $("#caption").textContent = lines[step];
      api.action(
        "previewPhase",
        ["speaking", "thinking", "acting", "listening"][step],
      );
    }
  }, 90);
};
$("#start").onclick = async () => {
  if (active || checking || pending) return;
  if (!grants?.ready || !statusInfo?.hasKey) {
    showView(grants?.ready ? "config" : "permissions");
    api.action("show");
    return;
  }
  notice("");
  compact(true);
  try {
    await api.start(mode, screenChoice);
  } catch {
    stop("Could not start a session.");
  }
};
$("#stop").onclick = () => {
  if (preview) stop("");
  else api.action("stop");
};
function typing(on) {
  $("#message").hidden = !on;
  $("#caption").hidden = on;
  api.action("typing", on);
  if (on) setTimeout(() => $("#message input").focus(), 80);
}
$("#type").onclick = () => typing($("#message").hidden);
$("#message").onsubmit = (e) => {
  e.preventDefault();
  const input = $("#message input"),
    text = input.value.trim();
  if (text) {
    api.action("ask", text);
    $("#caption").textContent = text;
  }
  input.value = "";
  typing(false);
};
document.onkeydown = (e) => {
  if (e.key !== "Escape" || $("dialog[open]")) return;
  if (active) $("#stop").click();
  else $("#hide").click();
};
api.on(async (kind, data) => {
  if (kind === "endCheck") return localTest?.cancel();
  if (kind === "displaysChanged") return refresh();
  if (kind === "blocked" && active) {
    $("#caption").textContent = data;
    $("#listening").textContent =
      mode === "agent" ? "Checking next step" : "Action not completed";
    return;
  }
  if (kind === "petToggle") {
    if ($("dialog[open]") && !active) {
      api.action("show");
      return;
    }
    if (active) $("#stop").click();
    else if (!checking && !pending) {
      await refresh();
      if (!active) $("#start").click();
    } else api.action("show");
    return;
  }
  if (kind === "petSettings" && !active) {
    api.action("show");
    await refresh();
    return;
  }
  if (kind === "notice") return notice(data);
  if (kind === "prefs") return syncPet(data);
  if (kind === "refresh" && !active && $("#personal").hidden) return refresh();
  if (kind === "ended") return stop(data);
  if (!active || preview) return;
  if (kind === "reconnecting") {
    capture?.close();
    capture = null;
    $("#state").textContent = "Reconnecting";
    $("#listening").textContent = "Reconnecting";
    $("#caption").textContent = data;
    $("#type").hidden = true;
    $("#message").hidden = true;
    $("#caption").hidden = false;
    $("#source").textContent = "Sharing paused";
    $("#source").disabled = true;
    return;
  }
  if (kind === "mic") {
    micOnline = data;
    showSource();
    return;
  }
  if (kind === "recovering") {
    $("#listening").textContent = data;
    return;
  }
  if (kind === "screens") {
    screenChoice = data.selection;
    showSource();
    $("#listening").textContent = data.plan.length
      ? "Updating screen…"
      : "Screen offline";
    capture?.screens(data);
    return;
  }
  if (kind === "screenReady") {
    $("#listening").textContent = "Listening";
    return;
  }
  if (kind === "detail") {
    const current = capture;
    const bytes = await current?.detail(data).catch(() => null);
    if (active && current === capture)
      api.action("detail", { id: data.id, bytes });
    return;
  }
  if (kind === "view") return renderView(data);
  if (kind === "ready") {
    verified = true;
    screenChoice = data.selection;
    micOnline = true;
    showSource();
    $("#caption").textContent = data.plan.length
      ? "Starting microphone and screen capture…"
      : "Waiting for your display. Choose another screen below or reconnect it.";
    const current = (capture = new Capture(api, meter, (msg) => {
      if (capture === current) api.action("fail", msg);
    }));
    try {
      await current.start(data);
    } catch (err) {
      if (capture === current) api.action("fail", current.describeError(err));
    }
  }
  if (kind === "live") {
    $("#state").textContent = "Live · MOSS 1.1";
    $("#listening").textContent = "Listening";
    $("#caption").textContent =
      mode === "agent"
        ? "What would you like me to do?"
        : "What can I help you find?";
    $("#type").hidden = false;
  }
  if (kind === "user" || kind === "caption") {
    if (data) $("#caption").textContent = data;
    $("#listening").textContent = kind === "user" ? "Listening" : "Replying";
  }
  if (kind === "did") $("#listening").textContent = "Sent · " + data;
  if (kind === "keyframe" && capture) capture.forceKey = true;
  if (kind === "pcm") capture?.player.push(data);
  if (kind === "stopAudio") capture?.player.stop(data);
  if (kind === "endAudio") {
    capture?.player.end(data);
    $("#listening").textContent = "Listening";
  }
});
refresh();

function syncPet(p) {
  if (!p) return;
  $("#companionName").textContent = p.name;
  for (const k of ["visible", "motion"]) $("#" + k).checked = p[k];
  window.syncAppearance(p);
  $("#petName").value = p.name;
  $("#modelInfo").textContent = p.model
    ? "Custom model saved locally. Accent color only applies to Pip."
    : "Self-contained GLB 2.0, up to 16 MB. Stored locally.";
}
for (const k of ["motion", "visible", "petName"]) {
  const el = $("#" + k);
  el.onchange = () =>
    api.action("prefs", {
      [k === "petName" ? "name" : k]:
        el.type === "checkbox" ? el.checked : el.value,
    });
}
for (const id of ["import", "reset"])
  $("#" + id).onclick = () => api.action(id);

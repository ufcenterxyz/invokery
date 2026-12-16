const panes = {
  mic: "Microphone",
  screen: "ScreenCapture",
  access: "Accessibility",
};
function report(mode, statuses) {
  const required =
    mode === "guide" ? ["mic", "screen"] : ["mic", "screen", "access"];
  const missing = required.filter((id) => statuses[id] !== "granted");
  return { statuses, required, missing, ready: missing.length === 0 };
}
function inspect(os, mode) {
  return report(mode, {
    mic: os.getMediaAccessStatus("microphone"),
    screen: os.getMediaAccessStatus("screen"),
    access: os.isTrustedAccessibilityClient(false) ? "granted" : "off",
  });
}
async function request(os, id, open, askScreen) {
  if (!Object.hasOwn(panes, id)) return;
  const status = inspect(os, "agent").statuses[id];
  if (status === "granted" || status === "restricted") return;
  if (id === "mic" && status === "not-determined") {
    await os.askForMediaAccess("microphone");
    return;
  }
  if (id === "screen") {
    // Register the app in Privacy & Security without capturing a frame.
    if (askScreen()) return;
  }
  if (id === "access") os.isTrustedAccessibilityClient(true);
  if (inspect(os, "agent").statuses[id] !== "granted") {
    await open(
      "x-apple.systempreferences:com.apple.preference.security?Privacy_" +
        panes[id],
    );
  }
}
// Chromium distinguishes device capture from display capture. Never allow a
// webcam, system audio or a combined source via either permission.
function allowMedia(permission, types) {
  if (!Array.isArray(types) || types.length !== 1) return false;
  return (
    (permission === "media" && types[0] === "audio") ||
    (permission === "display-capture" && types[0] === "video")
  );
}
module.exports = { report, inspect, request, allowMedia };

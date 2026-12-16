// Resolve installed macOS application bundles through Launch Services.
// Never pass model text to a shell, a URL handler or a file opener.
const ffi = require("koffi");
const path = require("node:path");
const fs = require("node:fs");
const objc = ffi.load("/usr/lib/libobjc.A.dylib");
const cls = objc.func("void *objc_getClass(const char *)");
const selector = objc.func("void *sel_registerName(const char *)");
const msg = (type, ...args) =>
  objc.func("objc_msgSend", type, ["void *", "void *", ...args]);
const get = msg("void *"),
  one = msg("void *", "void *"),
  makeString = msg("void *", "str");
const number = msg("int"),
  str = msg("str"),
  open = msg("void", "void *", "void *", "void *");
const send = (obj, sel) => (obj ? get(obj, selector(sel)) : null);
const string = (ref) => (ref ? str(ref, selector("UTF8String")) : "");
const ns = (value) =>
  makeString(cls("NSString"), selector("stringWithUTF8String:"), value);
const workspace = () => send(cls("NSWorkspace"), "sharedWorkspace");
function foreground() {
  const running = send(workspace(), "frontmostApplication");
  if (!running) throw Error("No active app");
  const pid = number(running, selector("processIdentifier"));
  const id = string(send(running, "bundleIdentifier"));
  const name = string(send(running, "localizedName"));
  if (pid === process.pid || !pid) throw Error("Select a target app");
  return { id, name, pid };
}
const aliases = new Map([
  ["微信", "com.tencent.xinWeChat"],
  ["wechat", "com.tencent.xinWeChat"],
  ["weixin", "com.tencent.xinWeChat"],
  ["访达", "com.apple.finder"],
  ["finder", "com.apple.finder"],
  ["备忘录", "com.apple.Notes"],
  ["浏览器", "com.apple.Safari"],
  ["谷歌浏览器", "com.google.Chrome"],
  ["chrome", "com.google.Chrome"],
  ["计算器", "com.apple.calculator"],
  ["文本编辑", "com.apple.TextEdit"],
  ["系统设置", "com.apple.systempreferences"],
  ["飞书", "com.electron.lark"],
  ["feishu", "com.electron.lark"],
  ["钉钉", "com.laiwang.DingTalk"],
]);
function resolve(name) {
  if (
    typeof name !== "string" ||
    !name.trim() ||
    /[\\/:\p{Cc}\p{Cf}]/u.test(name)
  )
    return null;
  const label = name.trim().replace(/\.app$/i, "");
  const normalized = label.toLowerCase();
  // macOS can display a localized name that differs from the .app filename.
  let hint = aliases.get(normalized);
  if (!hint) {
    try {
      const ids = new Set(
        applications()
          .filter((a) => a.id && a.name.toLowerCase() === normalized)
          .map((a) => a.id),
      );
      if (ids.size === 1) hint = [...ids][0];
    } catch {
      // LaunchServices can still resolve apps when the inventory is unavailable.
    }
  }
  hint ||= label;
  const space = workspace();
  const url = one(
    space,
    selector("URLForApplicationWithBundleIdentifier:"),
    ns(hint),
  );
  let file = string(send(url, "path"));
  if (!file)
    file = string(one(space, selector("fullPathForApplication:"), ns(label)));
  if (
    !file ||
    !path.isAbsolute(file) ||
    path.extname(file) !== ".app" ||
    !fs.existsSync(file)
  )
    return null;
  const bundle = one(cls("NSBundle"), selector("bundleWithPath:"), ns(file));
  const id = string(send(bundle, "bundleIdentifier"));
  if (!id || ["com.invokery.desktop", "com.invokery.desktop.dev"].includes(id))
    return null;
  return { id, file, name: path.basename(file, ".app") };
}
function launch(target) {
  const url = one(cls("NSURL"), selector("fileURLWithPath:"), ns(target.file));
  const config = send(cls("NSWorkspaceOpenConfiguration"), "configuration");
  if (!config || !url) throw Error("No application URL");
  open(
    workspace(),
    selector("openApplicationAtURL:configuration:completionHandler:"),
    url,
    config,
    null,
  );
}
const boolean = msg("bool");
const nth = msg("void *", "unsigned long");
const size = msg("unsigned long"),
  integer = msg("long");
function applications() {
  const collection = send(workspace(), "runningApplications");
  if (!collection) throw Error("Application list unavailable");
  const total = size(collection, selector("count")),
    apps = [];
  for (let i = 0; i < total; i++) {
    const instance = nth(collection, selector("objectAtIndex:"), i);
    const pid = number(instance, selector("processIdentifier"));
    const id = string(send(instance, "bundleIdentifier"));
    apps.push({
      pid,
      id,
      name: string(send(instance, "localizedName")) || id || "Unnamed app",
      kind:
        ["app", "accessory", "service"][
          Number(integer(instance, selector("activationPolicy")))
        ] || "other",
      hidden: boolean(instance, selector("isHidden")),
    });
  }
  return apps;
}
function snapshot(layout) {
  try {
    const { onscreen } = require("./onscreen");
    const { analyze } = require("./visibility");
    const front = send(workspace(), "frontmostApplication");
    const pid = front ? number(front, selector("processIdentifier")) : null;
    const windows = onscreen().filter((w) => w.pid !== process.pid);
    const result = analyze(layout, windows, pid);
    try {
      result.apps = applications();
    } catch {}
    return result;
  } catch {
    return null;
  }
}

function running(name, apps) {
  const match = apps?.find(
    (a) =>
      a.name.toLowerCase() === name.toLowerCase() ||
      a.id.toLowerCase() === name.toLowerCase() ||
      String(a.pid) === name,
  );
  if (match) return match;
  const app = resolve(name);
  if (!app) return null;
  const found = one(
    cls("NSRunningApplication"),
    selector("runningApplicationsWithBundleIdentifier:"),
    ns(app.id),
  );
  const instance = send(found, "firstObject");
  if (!instance) return { pid: null };
  return {
    pid: number(instance, selector("processIdentifier")),
    hidden: boolean(instance, selector("isHidden")),
  };
}
function windows(pid) {
  return require("./onscreen")
    .onscreen({ details: true })
    .filter((w) => pid == null || w.pid === pid);
}
module.exports = {
  foreground,
  resolve,
  launch,
  snapshot,
  running,
  applications,
  windows,
};

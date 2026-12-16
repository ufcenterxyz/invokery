// WindowServer supplies normal windows front to back for the current Spaces.
// Live updates read geometry and owners. Titles are requested only for list_windows.
const ffi = require("koffi");
const lib = ffi.load(
  "/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics",
);
const bind = (signature) => lib.func(signature);
const list = bind("void *CGWindowListCopyWindowInfo(uint32_t,uint32_t)");
const get = bind("void *CFDictionaryGetValue(void *,void *)");
const count = bind("long CFArrayGetCount(void *)");
const at = bind("void *CFArrayGetValueAtIndex(void *,long)");
const asNumber = bind("bool CFNumberGetValue(void *,long,void *)");
const asString = bind("bool CFStringGetCString(void *,void *,long,uint32_t)");
const asRect = bind(
  "bool CGRectMakeWithDictionaryRepresentation(void *,void *)",
);
const release = bind("void CFRelease(void *)");
const k = (name) =>
  ffi.decode(lib.symbol("kCGWindow" + name, "void *"), "void *");
const lengthOf = bind("long CFStringGetLength(void *)");
const flag = bind("bool CFBooleanGetValue(void *)");
const keys = {
  number: k("Number"),
  title: k("Name"),
  on: k("IsOnscreen"),
  pid: k("OwnerPID"),
  name: k("OwnerName"),
  layer: k("Layer"),
  bounds: k("Bounds"),
  alpha: k("Alpha"),
};
function onscreen({ details = false } = {}) {
  const windows = list(details ? 0 : 1 | 16, 0); // OnScreenOnly | ExcludeDesktopElements
  if (!windows) throw Error("Window information unavailable");
  const scalar = new Float64Array(1),
    rect = new Float64Array(4),
    name = Buffer.alloc(512);
  function number(item, key) {
    const ref = get(item, key);
    return ref && asNumber(ref, 6, scalar) ? scalar[0] : null;
  }
  try {
    const result = [],
      length = count(windows);
    for (let i = 0; i < length; i++) {
      const item = at(windows, i);
      const layer = number(item, keys.layer);
      // Normal screens and floating app windows. Ignore desktop, menu bar and OS overlays.
      if (!details && (layer == null || layer < 0 || layer > 8)) continue;
      const pid = number(item, keys.pid),
        alpha = number(item, keys.alpha) ?? 1;
      if (!details && (!pid || alpha <= 0.01)) continue;
      const bounds = get(item, keys.bounds);
      if (!bounds || !asRect(bounds, rect)) continue;
      const [x, y, width, height] = rect;
      if (
        !rect.every(Number.isFinite) ||
        (!details && (width < 2 || height < 2))
      )
        continue;
      const owner = get(item, keys.name);
      const label =
        owner && asString(owner, name, name.length, 0x08000100)
          ? name.toString("utf8", 0, name.indexOf(0))
          : "";
      const row = {
        pid,
        windowId: number(item, keys.number),
        name: label,
        rect: { x, y, width, height },
        alpha,
      };
      if (details) {
        row.layer = layer;
        const on = get(item, keys.on);
        row.onCurrentDesktop = Boolean(on && flag(on));
        const title = get(item, keys.title);
        if (title) {
          const buf = Buffer.alloc(4 * Number(lengthOf(title)) + 1);
          if (asString(title, buf, buf.length, 0x08000100))
            row.title = buf.toString("utf8", 0, buf.indexOf(0));
        }
      }
      result.push(row);
    }
    return result;
  } finally {
    release(windows);
  }
}
module.exports = { onscreen };

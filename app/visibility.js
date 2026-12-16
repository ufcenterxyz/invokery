// Geometry stays local during regular updates. Detailed inventory is available
// via list_apps and list_windows, including windows on other desktops.
function intersect(a, b) {
  const x = Math.max(a.x, b.x),
    y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}
const area = (r) => (r ? r.width * r.height : 0);
function subtract(rect, hit, remaining) {
  const put = (x, y, width, height) => {
    if (width > 0 && height > 0) remaining.push({ x, y, width, height });
  };
  const bottom = hit.y + hit.height,
    right = hit.x + hit.width;
  put(rect.x, rect.y, rect.width, hit.y - rect.y);
  put(rect.x, bottom, rect.width, rect.y + rect.height - bottom);
  put(rect.x, hit.y, hit.x - rect.x, hit.height);
  put(right, hit.y, rect.x + rect.width - right, hit.height);
}
function label(s) {
  return (
    String(s || "")
      .replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, " ")
      .trim() || "Unnamed app"
  );
}
function analyze(layout, windows, frontPid) {
  const screens = layout.displays.map((display) => {
    let free = [display.bounds];
    const rows = [];
    for (const w of windows) {
      const clipped = intersect(display.bounds, w.rect);
      if (!clipped || w.alpha <= 0.01) continue;
      let exposed = 0;
      const next = [];
      for (const piece of free) {
        const hit = intersect(piece, clipped);
        if (!hit) {
          next.push(piece);
          continue;
        }
        exposed += area(hit);
        if (w.alpha < 0.99) next.push(piece);
        else subtract(piece, hit, next);
      }
      if (next.length > 2048) throw Error("Window layout too complex");
      free = next;
      rows.push({
        pid: w.pid,
        windowId: w.windowId,
        rect: w.rect,
        app: label(w.name),
        exposed,
        partial: exposed < area(w.rect),
        fills: area(clipped) >= area(display.bounds) * 0.997,
      });
    }
    return {
      number: display.number,
      shared: layout.selected.some((d) => d.number === display.number),
      rows,
    };
  });
  return { frontPid, screens };
}
function publicView(snapshot, { inventory = true } = {}) {
  if (!snapshot) return { unavailable: true };
  let frontmost =
    snapshot.apps?.find((a) => a.pid === snapshot.frontPid)?.name ?? null;
  const displays = snapshot.screens.map((s) => {
    const apps = [],
      seen = new Set();
    for (const row of s.rows) {
      if (!row.exposed) continue;
      if (row.pid === snapshot.frontPid) frontmost = row.app;
      if (seen.has(row.pid)) continue;
      seen.add(row.pid);
      apps.push({
        app: row.app,
        ...(row.partial ? { partial: true } : {}),
        ...(row.fills ? { fillsDisplay: true } : {}),
      });
    }
    return { display: s.number, shared: s.shared, apps };
  });
  const view = { frontmost, displays };
  if (inventory) {
    view.runningApps = snapshot.apps?.map((a) => a.name) ?? null;
    view.hiddenApps =
      snapshot.apps?.filter((a) => a.hidden).map((a) => a.name) ?? null;
  }
  return view;
}
function appList(snapshot) {
  return (
    snapshot?.apps?.map((app) => ({ ...app, ...namedStatus(snapshot, app) })) ??
    null
  );
}
function presence(snapshot, pid, rect, windowId) {
  if (!snapshot) return { state: "unknown", visibleOnStream: null };
  const shared = [],
    outside = [];
  let covered = false;
  for (const s of snapshot.screens) {
    const rows = s.rows.filter(
      (r) =>
        r.pid === pid &&
        (windowId != null
          ? r.windowId === windowId
          : !rect ||
            (r.rect.x === rect.x &&
              r.rect.y === rect.y &&
              r.rect.width === rect.width &&
              r.rect.height === rect.height)),
    );
    if (rows.length) covered = true;
    if (!rows.some((r) => r.exposed > 0)) continue;
    (s.shared ? shared : outside).push(s.number);
  }
  if (shared.length)
    return { state: "visible", visibleOnStream: true, displays: shared };
  if (outside.length)
    return {
      state: "outside_shared_displays",
      visibleOnStream: false,
      displays: outside,
    };
  return {
    state: covered ? "covered" : "not_on_current_desktop",
    visibleOnStream: false,
  };
}
function namedStatus(snapshot, app) {
  if (!app) return { state: "unknown" };
  if (!app.pid)
    return { state: "not_running", running: false, visibleOnStream: false };
  const state = presence(snapshot, app.pid);
  if (app.hidden)
    Object.assign(state, { state: "hidden", visibleOnStream: false });
  return {
    running: true,
    frontmost: snapshot ? app.pid === snapshot.frontPid : null,
    ...state,
  };
}
module.exports = { analyze, publicView, presence, namedStatus, appList };

// All coordinates use macOS logical points, including negative origins.
const inside = (p, b) =>
  p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
function layout(screen, selection = "primary", allowMissing = false) {
  const primary = screen.getPrimaryDisplay();
  const entries = screen.getAllDisplays().filter((d) => d.id !== primary.id);
  const displays = [primary, ...entries].map((d, i) => ({
    id: String(d.id),
    number: i + 1,
    label: d.label || "Display " + (i + 1),
    bounds: d.bounds,
    rotation: d.rotation || 0,
    scale: d.scaleFactor || 1,
    workArea: d.workArea,
  }));
  const selected =
    selection === "all"
      ? displays
      : displays.filter((d) =>
          selection === "primary" ? d.number === 1 : selection === d.id,
        );
  if (!selected.length) {
    if (allowMissing) return { displays, selected, bounds: null };
    throw Error("Display disconnected");
  }
  const rects = selected.map((d) => d.bounds);
  const x = Math.min(...rects.map((b) => b.x)),
    y = Math.min(...rects.map((b) => b.y));
  const width = Math.max(...rects.map((b) => b.x + b.width)) - x,
    height = Math.max(...rects.map((b) => b.y + b.height)) - y;
  return { displays, selected, bounds: { x, y, width, height } };
}
// Keep the user's sharing scope when screens change. A missing pinned screen
// can come back without sharing a different desktop in the meantime.
function screenKey(plan) {
  return JSON.stringify(
    plan.selected.map(({ id, bounds, scale, rotation }) => [
      id,
      bounds,
      scale,
      rotation,
    ]),
  );
}
function framePlan({ selected, bounds }) {
  return selected.map(({ bounds: b }) => ({
    x: (b.x - bounds.x) / bounds.width,
    y: (b.y - bounds.y) / bounds.height,
    w: b.width / bounds.width,
    h: b.height / bounds.height,
  }));
}
function overlap(rect, { bounds: b }) {
  const w =
    Math.min(rect.x + rect.width, b.x + b.width) - Math.max(rect.x, b.x);
  const h =
    Math.min(rect.y + rect.height, b.y + b.height) - Math.max(rect.y, b.y);
  return Math.max(0, w) * Math.max(0, h);
}
function visible(rect, displays) {
  return displays.some((d) => overlap(rect, d) > 0);
}
function windowDisplay(rect, displays) {
  let best = 0,
    number;
  for (const display of displays) {
    const area = overlap(rect, display);
    if (area > best) {
      best = area;
      number = display.number;
    }
  }
  return number;
}
function displayInfo(layout) {
  const { bounds, selected, displays } = layout;
  const text = displays.map((d) => {
    if (!selected.includes(d)) return "display " + d.number + " unshared";
    const b = d.bounds;
    const norm = (n, base, span) => Math.round((1000 * (n - base)) / span);
    return (
      "display " +
      d.number +
      " [" +
      [
        norm(b.x, bounds.x, bounds.width),
        norm(b.y, bounds.y, bounds.height),
        norm(b.x + b.width, bounds.x, bounds.width),
        norm(b.y + b.height, bounds.y, bounds.height),
      ].join(",") +
      "]"
    );
  });
  return (
    "One composite image, normalized rectangles [left,top,right,bottom]. Display 1 is primary. " +
    text.join(". ") +
    "."
  );
}
module.exports = {
  layout,
  screenKey,
  framePlan,
  inside,
  visible,
  displayInfo,
  windowDisplay,
};

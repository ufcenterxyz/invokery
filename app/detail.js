const { inside } = require("./displays");
const { pixel } = require("./actions");

// Only sample existing shared streams. A crop never replaces the live video
// or changes the coordinate space used for clicks, gestures and pointers.
function detailPlan({ selected, bounds }, step, snapshot) {
  const point = step.x == null ? null : pixel(step, bounds);
  let best,
    score = 0;
  for (const [index, display] of selected.entries()) {
    const b = display.bounds;
    let crop;
    if (point) {
      if (!inside(point, b)) continue;
      const width = Math.min(720, b.width),
        height = Math.min(480, b.height);
      crop = {
        x: Math.max(b.x, Math.min(b.x + b.width - width, point.x - width / 2)),
        y: Math.max(
          b.y,
          Math.min(b.y + b.height - height, point.y - height / 2),
        ),
        width,
        height,
      };
    } else if (step.display != null) {
      if (display.number !== step.display) continue;
      crop = b;
    } else {
      const screen = snapshot?.screens.find((s) => s.number === display.number);
      const row = screen?.rows.find(
        (w) => w.pid === snapshot.frontPid && w.exposed > 0,
      );
      if (!row || row.exposed <= score) continue;
      const r = row.rect,
        x = Math.max(b.x, r.x),
        y = Math.max(b.y, r.y);
      crop = {
        x,
        y,
        width: Math.min(b.x + b.width, r.x + r.width) - x,
        height: Math.min(b.y + b.height, r.y + r.height) - y,
      };
      score = row.exposed;
    }
    if (!(crop.width > 0 && crop.height > 0)) continue;
    const { x, y, width, height } = crop;
    const nx = (v) => Math.round((1000 * (v - bounds.x)) / bounds.width);
    const ny = (v) => Math.round((1000 * (v - bounds.y)) / bounds.height);
    best = {
      index,
      display: display.number,
      rect: {
        x: (x - b.x) / b.width,
        y: (y - b.y) / b.height,
        w: width / b.width,
        h: height / b.height,
      },
      inVideo: [nx(x), ny(y), nx(x + width), ny(y + height)],
    };
  }
  return best;
}
module.exports = { detailPlan };

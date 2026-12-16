const { layout, framePlan, displayInfo, screenKey } = require("./displays");
let generation = 0;

// A capture plan and all of its frames carry one generation. During a refresh
// no sender can feed old frames into the new coordinate system.
class Share {
  constructor({ screen, selection, live, desk, emit, cancelDetail }) {
    Object.assign(this, { screen, selection, live, desk, emit, cancelDetail });
    this.layout = desk.layout;
    this.retries = 0;
    this.generation = ++generation;
  }
  start(config) {
    this.refresh();
    this.config = config;
    this.publish("ready");
  }
  publish(event = "screens") {
    this.waiting = true;
    this.ticket = null;
    this.lastFrame = Date.now();
    this.emit(event, {
      ...this.config,
      generation: this.generation,
      plan: framePlan(this.layout),
      bounds: this.layout.bounds,
      selection: this.selection,
    });
  }
  refresh(selection = this.selection, force = false) {
    if (this.closed) return;
    const next = layout(this.screen, selection, true);
    const changed = screenKey(next) !== screenKey(this.layout);
    const updated =
      JSON.stringify(next.displays) !== JSON.stringify(this.layout.displays) ||
      this.selection !== selection;
    if (!force && !changed && !updated) return;
    this.selection = selection;
    this.layout = this.desk.layout = next;
    this.live.changeDisplay(displayInfo(next));
    if (updated) this.emit("displaysChanged");
    if (!this.config) return;
    if (!changed && !force) {
      this.live.updateView(this.desk.observe());
      return;
    }
    clearTimeout(this.retry);
    this.retry = null;
    if (changed) this.retries = 0;
    this.generation = ++generation;
    this.cancelDetail();
    if (!this.live.switching) this.live.pauseScreen();
    this.publish();
    this.live.updateView(this.desk.observe());
  }
  request(gen, index) {
    if (
      this.closed ||
      !this.config ||
      gen !== this.generation ||
      !Number.isInteger(index)
    )
      return false;
    const display = this.layout.selected[index];
    if (!display) return false;
    this.ticket = { generation: gen, id: display.id };
    return true;
  }
  take() {
    const ticket = this.ticket;
    this.ticket = null;
    return ticket?.generation === this.generation ? ticket : null;
  }
  frame(gen, key) {
    if (
      this.closed ||
      !this.config ||
      !this.layout.selected.length ||
      this.generation !== gen ||
      this.retry ||
      (this.waiting && !key)
    )
      return false;
    this.retries = 0;
    this.lastFrame = Date.now();
    this.waiting = false;
    clearTimeout(this.retry);
    this.retry = null;
    return true;
  }
  recover(gen) {
    if (
      this.closed ||
      this.generation !== gen ||
      !this.config ||
      this.retry ||
      !this.layout.selected.length
    )
      return;
    this.waiting = true;
    this.cancelDetail();
    if (!this.live.switching) this.live.pauseScreen();
    this.emit("recovering", "Reconnecting display…");
    const delay = Math.min(8000, 400 * 2 ** this.retries++);
    this.retry = setTimeout(() => this.refresh(this.selection, true), delay);
    this.retry.unref?.();
  }
  tick() {
    if (this.closed || !this.config) return;
    this.refresh();
    if (Date.now() - this.lastFrame > (this.waiting ? 12000 : 4500))
      this.recover(this.generation);
    if (this.live.started) this.live.updateView(this.desk.observe());
  }
  close() {
    this.closed = true;
    this.ticket = null;
    clearTimeout(this.retry);
  }
}
module.exports = { Share };

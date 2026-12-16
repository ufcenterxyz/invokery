const canvas = document.querySelector("canvas");
const bot = window.companion(canvas);
const bubble = document.querySelector("span");
const gear = document.getElementById("gear");
const petAPI = window.pet;
let origin,
  dragged,
  state = "idle",
  name = "Pip",
  hint = "Set up",
  model = false;
function show(s) {
  state = s;
  gear.hidden = s !== "idle";
  bot.mode(s);
  bubble.textContent =
    s === "idle"
      ? hint + " · " + name
      : {
          connecting: "Connecting",
          listening: "Listening",
          thinking: "Thinking",
          speaking: "Speaking",
          acting: "Acting",
        }[s] + " · Stop";
  bubble.classList.toggle("busy", s !== "idle");
}
petAPI.on(async (k, v) => {
  if (k === "hint") {
    hint = v;
    if (state === "idle") show(state);
  }
  if (k === "phase") show(v);
  if (k === "level") bot.level(v);
  if (k === "prefs") {
    name = v.name;
    bot.tint(v.color);
    bot.motion(v.motion);
    show(state);
  }
  if (k === "load") {
    try {
      await bot.load(v?.buffer ?? null);
      model = !!v;
      petAPI.send("loaded", true);
    } catch {
      petAPI.send("loaded", false);
    }
  }
});
canvas.onpointerdown = (e) => {
  if (e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  origin = { x: e.screenX, y: e.screenY };
  dragged = false;
  petAPI.send("begin");
};
canvas.onpointermove = (e) => {
  if (origin) {
    const x = e.screenX - origin.x,
      y = e.screenY - origin.y;
    if (Math.hypot(x, y) > 4) dragged = true;
    if (dragged) petAPI.send("drag", { x, y });
  } else
    bot.rotate(
      (e.offsetX / innerWidth - 0.5) * 1.24,
      (e.offsetY / innerHeight - 0.5) * 0.38,
    );
};
canvas.onpointerleave = () => bot.rotate(model ? 0 : -0.31);
canvas.onpointerup = (e) => {
  if (origin && !dragged) petAPI.send("toggle");
  else if (origin) petAPI.send("drop");
  origin = null;
};
canvas.onpointercancel = () => (origin = null);
canvas.oncontextmenu = (e) => {
  e.preventDefault();
  if (!gear.hidden) petAPI.send("settings");
};
gear.onclick = () => petAPI.send("settings");
petAPI.send("ready");

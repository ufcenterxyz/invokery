const $ = (s) => document.querySelector(s);
const all = (s) => Array.from(document.querySelectorAll(s));
function mark(group, current) {
  for (const b of all(group))
    b.setAttribute("aria-pressed", String(b === current));
}
function menu(open) {
  $("#toggle").setAttribute("aria-expanded", String(open));
  $("#menu").classList.toggle("open", open);
}
$("#toggle").onclick = () => menu(!$("#menu").classList.contains("open"));
$("#menu").onclick = () => menu(false);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") menu(false);
});
const ribbon = $("#ribbon");
for (let i = 0; i < 64; i++) {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const k = i / 63;
  path.setAttribute(
    "d",
    "M-30 " +
      (422 + k * 98) +
      " C 175 " +
      (490 - k * 178) +
      " 230 " +
      (360 - k * 265) +
      " 440 " +
      (332 + k * 65) +
      " S 727 " +
      (610 - k * 163) +
      " 1060 " +
      (-57 + k * 292),
  );
  ribbon.appendChild(path);
}
const canvas = $("canvas");
try {
  const pip = window.companion(canvas);
  let turn = -0.36,
    start,
    last,
    index = 0;
  const faces = [
    ["idle", "Hey, I’m Pip!"],
    ["listening", "I’m listening"],
    ["thinking", "Let me see…"],
    ["acting", "On it!"],
    ["speaking", "Here you go!"],
  ];
  const greet = () => {
    index = (index + 1) % faces.length;
    pip.mode(faces[index][0]);
    $("#hello").textContent = faces[index][1];
  };
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    start = last = e.clientX;
  };
  canvas.onpointermove = (e) => {
    if (last == null) return;
    turn += (e.clientX - last) * 0.012;
    last = e.clientX;
    pip.rotate(turn);
  };
  canvas.onpointerup = (e) => {
    if (start != null && Math.abs(e.clientX - start) < 5) greet();
    start = last = null;
  };
  canvas.onlostpointercapture = () => {
    start = last = null;
  };
  canvas.onkeydown = (e) => {
    if (["Enter", " "].includes(e.key)) {
      e.preventDefault();
      greet();
    }
  };
  $("#rotate").onclick = () => pip.rotate((turn += Math.PI / 2));
  for (const button of all("[data-color]"))
    button.onclick = () => {
      pip.tint(button.dataset.color);
      mark("[data-color]", button);
    };
  new IntersectionObserver(([entry]) =>
    pip.motion(
      entry.isIntersecting &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
  ).observe(canvas);
} catch {
  $(".palette").hidden = true;
  canvas.replaceWith(
    Object.assign(new Image(), {
      src: "pip.png",
      alt: "Pip, the desktop companion",
      className: "fallback",
    }),
  );
}
const scenes = {
  agent: [
    "Notes",
    "Pip opens apps, moves windows and uses your mouse and keyboard without asking before each step.",
    "Bringing Notes forward…",
  ],
  guide: [
    "Projects",
    "Pip explains what’s on screen and points to the right spot. You handle the mouse and keyboard.",
    "Look in the top right.",
  ],
};
let timers = [];
const run = $("#run");
function demo(button) {
  for (const timer of timers) clearTimeout(timer);
  timers = [];
  const mode = button.dataset.mode;
  mark("[data-mode]", button);
  $(".desktop").dataset.scene = mode;
  for (const scene of all(".scene")) scene.hidden = scene.id !== mode;
  const [title, detail, answer] = scenes[mode];
  $("#windowName").textContent = title;
  $("#detail").textContent = detail;
  $("#detail").dataset.prompt = button.querySelector("span").textContent;
  $("#actor").textContent =
    "Pip · " + button.querySelector("strong").textContent;
  $("#answer").textContent = answer;
  if (mode === "agent") {
    const panel = $(".desktop .window");
    panel.classList.add("behind");
    timers.push(
      setTimeout(() => {
        panel.classList.remove("behind");
      }, 320),
      setTimeout(() => {
        $("#answer").textContent = "Notes is in front.";
      }, 850),
    );
  } else $(".desktop .window").classList.remove("behind");
  if (mode === "guide") {
    const ping = $("#ping");
    ping.hidden = true;
    timers.push(
      setTimeout(() => {
        ping.hidden = false;
      }, 380),
    );
  }
}
for (const button of all("[data-mode]")) button.onclick = () => demo(button);
run.onclick = () => demo($("[data-mode][aria-pressed=true]"));
demo($("[data-mode]"));
const shots = {
  companion: "Companion appearance and GLB import",
  session: "Session mode and connection settings",
  permissions: "Permission status for Guide mode",
  "app-list": "Foreground, visible and background apps across two displays",
};
for (const button of all("[data-shot]"))
  button.onclick = () => {
    mark("[data-shot]", button);
    $("#shot").height = button.dataset.shot === "app-list" ? 354 : 526;
    $("#shot").src = button.dataset.shot + ".png";
    $("#shot").alt = shots[button.dataset.shot];
  };

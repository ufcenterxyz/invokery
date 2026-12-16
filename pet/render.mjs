import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
function companion(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 50);
  camera.position.set(0, 0.95, 8);
  camera.lookAt(0, 0, 0);
  const pmrem = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.035).texture;
  room.dispose();
  pmrem.dispose();
  scene.environmentIntensity = 0.81;
  const light = (x, y, z, c, p) => {
    const a = new T.DirectionalLight(c, p);
    a.position.set(x, y, z);
    scene.add(a);
  };
  light(-4, 7, 5, 0xfff4e5, 2.6);
  light(4, 3, -3, 0xffdbc2, 3.1);
  light(2, -3, 2, 0xbad5ff, 0.38);
  function group(parent, x = 0, y = 0, z = 0) {
    const o = new T.Group();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }
  const root = group(scene),
    stock = group(root),
    body = group(stock, 0, -0.46),
    head = group(stock, 0, 0.46);
  const material = (color, roughness = 0.4, metalness = 0.02) =>
    new T.MeshStandardMaterial({ color, roughness, metalness });
  const orange = material("#fc5725", 0.29, 0.14),
    ivory = material("#fff2d7", 0.31),
    ink = material("#292835", 0.45, 0.46),
    gold = material("#ffac50", 0.2, 0.63);
  // Reduce head-on glare from the room lights while keeping the curved rim glossy.
  const visor = new T.MeshPhysicalMaterial({
    color: "#0e1421",
    roughness: 0.32,
    ior: 1.08,
  });
  const led = new T.MeshBasicMaterial({ color: "#ffe6b2", toneMapped: false });
  const trim = material("#b5aa9c", 0.29, 0.65);
  function mesh(parent, geo, mat, x, y, z) {
    const o = new T.Mesh(geo, mat);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }
  const box = (parent, m, x, y, z, w, h, d, r) =>
    mesh(parent, new RoundedBoxGeometry(w, h, d, 6, r), m, x, y, z);
  const ball = (p, m, x, y, z, a, b = a, c = a) => {
    const o = mesh(p, new T.SphereGeometry(1, 36, 22), m, x, y, z);
    o.scale.set(a, b, c);
    return o;
  };
  const disc = (p, m, x, y, z, r, h, axis = "y") => {
    const o = mesh(p, new T.CylinderGeometry(r, r, h, 48), m, x, y, z);
    if (axis === "x") o.rotation.z = Math.PI / 2;
    if (axis === "z") o.rotation.x = Math.PI / 2;
    return o;
  };
  // A radio with ceramic shells, knurled ear dials, and a spring aerial.
  box(head, ivory, 0, 0, 0, 2.13, 1.43, 1.39, 0.51);
  box(head, orange, 0, -0.01, -0.31, 2.15, 1.425, 0.82, 0.395);
  box(head, ink, 0, 0, 0.494, 1.95, 1.18, 0.59, 0.29);
  box(head, visor, 0, 0, 0.57, 1.85, 1.09, 0.48, 0.233);
  const eyes = [],
    arms = [];
  for (const side of [-1, 1]) {
    const eye = box(
      head,
      led,
      0.41 * side,
      0.064,
      0.822,
      0.14,
      0.325,
      0.045,
      0.022,
    );
    eyes.push(eye);
    for (let i = 0; i < 3; i++) {
      const tick = box(
        head,
        orange,
        side * (0.5 + 0.073 * i),
        -0.205,
        0.816,
        0.032,
        0.085,
        0.03,
        0.014,
      );
      tick.rotation.z = -0.37;
    }
    disc(head, ink, side * 1.046, 0.012, -0.024, 0.369, 0.11, "x");
    disc(head, orange, side * 1.12, 0.012, -0.024, 0.335, 0.14, "x");
    disc(head, ivory, side * 1.2, 0.012, -0.024, 0.21, 0.05, "x");
    for (let n = -1; n <= 1; n++)
      box(
        head,
        ink,
        side * 1.23,
        0.012,
        -0.024 + n * 0.068,
        0.025,
        0.14 - 0.038 * Math.abs(n),
        0.026,
        0.01,
      );
    const arm = group(body, 0.64 * side, 0.11, 0);
    ball(arm, ink, 0, 0, 0, 0.165);
    box(arm, ivory, 0, -0.22, 0, 0.32, 0.57, 0.43, 0.15);
    disc(arm, orange, 0, -0.34, 0, 0.185, 0.11);
    ball(arm, ink, 0, -0.53, 0, 0.16, 0.15, 0.17);
    arms.push(arm);
    ball(body, ink, 0.32 * side, -0.58, 0, 0.18, 0.23, 0.185);
    box(body, orange, 0.32 * side, -0.72, 0.08, 0.44, 0.3, 0.59, 0.135);
    box(body, ink, 0.32 * side, -0.836, 0.08, 0.41, 0.11, 0.57, 0.05);
  }
  const mouth = mesh(
    head,
    new T.TorusGeometry(0.105, 0.025, 10, 28, Math.PI * 0.83),
    led,
    0,
    -0.06,
    0.827,
  );
  mouth.rotation.z = Math.PI * 1.085;
  box(body, ivory, 0, -0.05, 0, 1.18, 0.93, 0.91, 0.32);
  box(body, orange, 0, -0.09, 0.29, 0.92, 0.59, 0.43, 0.18);
  box(body, ink, 0, -0.08, 0.49, 0.58, 0.29, 0.1, 0.05);
  const bars = [];
  for (let i = -2; i <= 2; i++)
    bars.push(
      box(
        body,
        led,
        i * 0.08,
        -0.08,
        0.55,
        0.037,
        0.19 - Math.abs(i) * 0.055,
        0.025,
        0.01,
      ),
    );
  const aerial = group(head, -0.57, 0.59, -0.11);
  disc(aerial, ink, 0, 0.1, 0, 0.14, 0.13);
  disc(aerial, gold, 0, 0.24, 0, 0.043, 0.28);
  ball(aerial, orange, 0, 0.415, 0, 0.135);
  ball(aerial, led, 0, 0.43, 0.1, 0.058);
  const texture = document.createElement("canvas");
  texture.width = texture.height = 128;
  const g = texture.getContext("2d"),
    fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "rgba(33,17,10,.36)");
  fade.addColorStop(1, "rgba(33,17,10,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  const shadow = mesh(
    scene,
    new T.PlaneGeometry(2.45, 0.46),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(texture),
      transparent: true,
      depthWrite: false,
    }),
    0,
    -1.65,
    0,
  );
  let phase = "idle",
    yaw = -0.31,
    turn = -0.31,
    pitch = 0,
    custom,
    mixer,
    last = 0,
    clip,
    level = 0;
  let motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const size = 1.97 * Math.max(1, h / w);
    camera.left = (-size * w) / h;
    camera.right = -camera.left;
    camera.top = size;
    camera.bottom = -size;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  function animate(time) {
    requestAnimationFrame(animate);
    const dt = time - last;
    if (dt < (motion ? (phase === "idle" ? 40 : 29) : 200) || document.hidden)
      return;
    last = time;
    const t = motion ? time * 0.001 : 0;
    const speak = phase === "speaking",
      listen = phase === "listening",
      acting = phase === "acting",
      think = phase === "thinking";
    const s = Math.sin;
    root.position.y = 0.06 * s(2.24 * t) + (listen ? 0.07 : 0);
    yaw += (turn - yaw) * 0.13;
    root.rotation.y = yaw + 0.065 * s(t * 0.92);
    head.rotation.z = listen
      ? -0.17
      : acting
        ? 0.18
        : think
          ? 0.09 * s(7 * t)
          : 0.045 * s(1.9 * t);
    head.rotation.x =
      pitch + (think ? -0.18 : speak ? 0.08 * s(8 * t) : 0.03 * s(2 * t));
    head.rotation.y = think ? 0.31 * s(3 * t) : 0.065 * s(1.75 * t);
    aerial.rotation.z = 0.28 + 0.055 * s(t * 3);
    eyes.forEach(
      (o, i) =>
        (o.scale.y =
          0.98 -
          0.9 * Math.pow(Math.max(0, Math.sin(1.61 * t)), 130) +
          (acting && i ? -0.4 : 0)),
    );
    arms.forEach(
      (o, i) =>
        (o.rotation.z =
          (i ? 1 : -1) *
          (0.26 +
            0.11 * s(t * 2 + i) +
            (listen ? 0.21 : 0) +
            (acting && i ? 1.58 + 0.19 * s(t * 7) : 0))),
    );
    mouth.scale.y = speak ? 0.88 + 0.6 * s(18 * t) : 1;
    bars.forEach(
      (o, i) =>
        (o.scale.y =
          speak || listen ? 0.6 + 0.28 * s(12 * t + i) + 0.6 * level : 1),
    );
    shadow.scale.x = 1 - root.position.y;
    if (motion) mixer?.update(Math.min(0.12, dt * 0.001));
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
  return {
    mode(s) {
      phase = s;
      led.color.set(
        { listening: "#93ffe1", acting: "#ffbb4a", thinking: "#adcaff" }[s] ||
          "#ffe6b2",
      );
      if (mixer) {
        const next =
          custom.clips.find((c) => c.name.toLowerCase().includes(s)) ||
          custom.clips[0];
        if (next && next !== clip) {
          mixer.stopAllAction();
          mixer.clipAction(next).play();
          clip = next;
        }
      }
    },
    rotate(n, p = 0) {
      turn = n;
      pitch = p;
    },
    level(n) {
      level = n;
    },
    tint(value) {
      orange.color.set(value);
    },
    motion(on) {
      motion = on;
    },
    async load(bytes) {
      if (!bytes) {
        stock.visible = true;
        if (custom) root.remove(custom);
        custom = null;
        mixer = null;
        return;
      }
      const manager = new T.LoadingManager();
      manager.setURLModifier((url) => {
        if (!url.startsWith("blob:")) throw Error("Embedded textures only");
        return url;
      });
      const gltf = await new GLTFLoader(manager).parseAsync(bytes, "");
      const bounds = new T.Box3().setFromObject(gltf.scene);
      const longest = Math.max(...bounds.getSize(new T.Vector3()).toArray());
      if (!Number.isFinite(longest) || longest <= 0) throw Error("Empty model");
      const next = new T.Group();
      next.add(gltf.scene);
      gltf.scene.position.sub(bounds.getCenter(new T.Vector3()));
      next.scale.setScalar(3.06 / longest);
      next.clips = gltf.animations;
      if (custom) root.remove(custom);
      root.add(next);
      stock.visible = false;
      custom = next;
      mixer = new T.AnimationMixer(gltf.scene);
      clip = null;
      this.mode(phase);
    },
  };
}
window.companion = companion;

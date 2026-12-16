// Keep native keyboard semantics for switches, radio groups and hue sliders.
(() => {
  const $ = (s) => document.querySelector(s);
  const swatches = [...document.querySelectorAll("[data-tint]")];
  const radio = [...document.querySelectorAll('[name="size"]')];
  const send = (prefs) => window.desk.action("prefs", prefs);
  const dialog = $("#picker"),
    custom = $("#customTint"),
    hex = $("#hex"),
    pad = $("#shade");
  const channels = [$("#hue"), $("#saturation"), $("#brightness")];
  let selected = "#fc5725";
  const voices = [...document.querySelectorAll('[name="pipVoice"]')];
  for (const el of voices)
    el.onchange = () =>
      send({
        useVoice: el.value !== "default",
        useAlternate: el.value === "alternate",
      });
  window.syncAppearance = (p) => {
    $("#voiceSetting").hidden = !p.voiceName;
    $("#voiceName").textContent = p.voiceName || "";
    $("#alternateName").textContent = p.alternateName || "";
    $("#alternateName").parentElement.hidden = !p.alternateName;
    for (const el of voices)
      el.checked =
        el.value ===
        (!p.useVoice
          ? "default"
          : p.useAlternate && p.alternateName
            ? "alternate"
            : "custom");
    selected = p.color.toLowerCase();
    const match = swatches.find((b) => b.dataset.tint === selected);
    for (const b of [...swatches, custom]) {
      b.setAttribute("aria-pressed", String(b === (match || custom)));
      b.disabled = p.model;
      b.style.setProperty("--tint", b.dataset.tint || selected);
    }
    for (const el of radio) el.checked = Number(el.value) === p.size;
  };
  for (const b of swatches) b.onclick = () => send({ color: b.dataset.tint });
  for (const el of radio) el.onchange = () => send({ size: Number(el.value) });
  function setHex(value) {
    const [r, g, b] = value
      .match(/[a-f0-9]{2}/gi)
      .map((pair) => parseInt(pair, 16) / 255);
    const v = Math.max(r, g, b),
      delta = v - Math.min(r, g, b);
    const h = !delta
      ? 0
      : v === r
        ? (g - b) / delta
        : v === g
          ? (b - r) / delta + 2
          : (r - g) / delta + 4;
    [(h * 60 + 360) % 360, v ? (100 * delta) / v : 0, v * 100].forEach(
      (v, i) => (channels[i].value = Math.round(v)),
    );
    draw(value);
  }
  function normalize() {
    const value = hex.value.trim().replace(/^#/, "");
    return /^[a-f0-9]{6}$/i.test(value) ? "#" + value.toLowerCase() : null;
  }
  function draw(exact) {
    const [h, s, v] = channels.map((el) => Number(el.value));
    const rgb = [5, 3, 1].map((n) => {
      const k = (n + h / 60) % 6;
      const channel =
        (v / 100) * (1 - (s / 100) * Math.max(0, Math.min(1, k, 4 - k)));
      return Math.round(255 * channel)
        .toString(16)
        .padStart(2, "0");
    });
    const color = exact || "#" + rgb.join("");
    if (!exact) hex.value = color.toUpperCase();
    pad.style.backgroundColor = "hsl(" + h + " 100% 50%)";
    pad.querySelector("i").style.left = s + "%";
    pad.querySelector("i").style.top = 100 - v + "%";
    $("#hexLine i").style.background = color;
    $("#applyTint").disabled = false;
    hex.setAttribute("aria-invalid", "false");
  }
  function pick(event) {
    const b = pad.getBoundingClientRect();
    channels[1].value = (100 * (event.clientX - b.left)) / b.width;
    channels[2].value = 100 * (1 - (event.clientY - b.top) / b.height);
    draw();
  }
  pad.onpointerdown = (e) => {
    pad.setPointerCapture(e.pointerId);
    pick(e);
  };
  pad.onpointermove = (e) => {
    if (pad.hasPointerCapture(e.pointerId)) pick(e);
  };
  for (const el of channels) el.oninput = () => draw();
  hex.oninput = () => {
    const value = normalize();
    if (value) setHex(value);
    else {
      $("#applyTint").disabled = true;
      hex.setAttribute("aria-invalid", "true");
    }
  };
  hex.onkeydown = (e) => {
    if (e.key === "Enter") $("#applyTint").click();
  };
  custom.onclick = () => {
    hex.value = selected.toUpperCase();
    setHex(selected);
    dialog.showModal();
  };
  $("#cancelTint").onclick = () => dialog.close();
  $("#applyTint").onclick = () => {
    const color = normalize();
    if (!color) return;
    send({ color });
    dialog.close();
  };
})();

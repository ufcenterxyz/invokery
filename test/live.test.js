const test = require("node:test");
const assert = require("node:assert/strict");
const { Live } = require("../app/live");
function start(execute, mode = "agent", voiceId) {
  const out = [],
    events = [],
    errors = [];
  const l = new Live({
    mode,
    voiceId,
    execute,
    emit: (k, v) => events.push([k, v]),
    write: (s) => out.push(typeof s === "string" ? JSON.parse(s) : s),
    fail: (s) => errors.push(s),
  });
  const send = (action, data = {}) => l.receive({ action, data });
  const init = () => {
    l.open();
    send("session_attached");
    send("session.updated", { error: "", tools: ["desktop"] });
    send("media.configured", {
      video: { stream: { codec: "vp8" } },
      playback: "client",
    });
    l.video(Buffer.from([3, 8]), true);
    send("input.speech.started");
    send("input.transcript.done", { text: "Go left." });
  };
  const call = (id = "a", s = { action: "press", key: "left" }) =>
    send("response.function_call_arguments.done", {
      call_id: id,
      name: "desktop",
      arguments: JSON.stringify(s),
    });
  return { out, events, errors, l, send, init, call };
}
test("wait for handshake, use English, tagged PCM and VP8 on a sample clock", () => {
  const { l, out, init } = start();
  l.audio(Buffer.alloc(640));
  l.video(Buffer.from([4]), true);
  assert.deepEqual(out, []);
  init();
  assert.deepEqual(
    out.slice(0, 6).map((m) => m.action),
    [
      "attach_session",
      "session.update",
      "media.mode",
      "mic_state",
      "media.configure",
      "video.state",
    ],
  );
  assert.equal(out[1].session.reply_language, "en");
  assert.equal(out[5].source, "screen");
  assert.equal(out[6][9], 1);
  l.audio(Buffer.alloc(640));
  assert.equal(out.at(-1).length, 641);
  assert.equal(out.at(-1)[0], 0);
  l.video(Buffer.from([17, 25]), false);
  assert.equal(out.at(-1).readBigUInt64LE(1), 320n);
  assert.equal(out.at(-1)[0], 6);
  assert.equal(out.at(-1)[9], 0);
});
test("only continue after a matching receipt and never replay a call ID", async () => {
  let n = 0;
  const { init, out, call, send } = start(async () => {
    n++;
    return { status: "performed" };
  });
  init();
  await call();
  await call();
  assert.equal(n, 1);
  assert.equal(out.at(-1).item.type, "function_call_output");
  const receipt = (id) =>
    send("conversation.item.created", {
      item: { type: "function_call_output", call_id: id },
    });
  receipt("other");
  assert.equal(out.at(-1).action, "conversation.item.create");
  receipt("a");
  receipt("a");
  assert.deepEqual(out.at(-1).response.call_ids, ["a"]);
  assert.equal(out.filter((x) => x.action === "response.create").length, 1);
});
test("new voice turn cancels in-flight input and does not continue an old receipt", async () => {
  let next, stillValid;
  const { init, out, call, send } = start(
    (_, valid) =>
      new Promise((done) => {
        next = done;
        stillValid = valid;
      }),
  );
  init();
  const pending = call();
  send("input.speech.started");
  assert.equal(stillValid(), false);
  next({ status: "performed" });
  await pending;
  send("conversation.item.created", {
    item: { type: "function_call_output", call_id: "a" },
  });
  assert.equal(JSON.parse(out.at(-1).item.output).status, "interrupted");
});
test("no activity from messages before user input, after closure or outside the allowed mode", async () => {
  let n = 0;
  const { init, l, call, send } = start(async () => {
    n++;
  }, "guide");
  init();
  await call();
  send("input.speech.started");
  await call("b", { action: "point", x: 1, y: 1 });
  l.close();
  await call("c");
  assert.equal(n, 0);
});
test("audio binary data is paired with metadata exactly once", () => {
  const { init, l, send, events } = start();
  init();
  send("response.audio.context", { run_id: "r", turn_id: "1", chunk_id: "2" });
  l.receive(Buffer.alloc(10), true);
  l.receive(Buffer.alloc(10), true);
  assert.equal(events.filter(([kind]) => kind === "pcm").length, 1);
});
test("fail closed when video negotiation is missing", () => {
  const { send, errors } = start();
  send("session_attached");
  send("session.updated");
  send("media.configured", {});
  assert.equal(errors.length, 1);
});

test("Agent can recover after a failed focus check without asking again", async () => {
  let count = 0;
  const { init, call, send, out, events } = start(async () => {
    count++;
    return { status: "blocked", reason: "No visible focused window verified." };
  }, "agent");
  init();
  await call("open", { action: "open_app", app: "WeChat" });
  assert.equal(JSON.parse(out.at(-1).item.output).status, "blocked");
  assert.equal(events.at(-1)[0], "blocked");
  send("conversation.item.created", {
    item: { type: "function_call_output", call_id: "open" },
  });
  assert.deepEqual(out.at(-1).response.call_ids, ["open"]);
  await call("retry", { action: "click", x: 100, y: 200 });
  assert.equal(count, 2);
  send("input.speech.started");
  send("input.transcript.done", { text: "Please try again." });
  await call("new", { action: "focus_app", app: "微信" });
  assert.equal(count, 3);
});
test("closing a live Agent session cancels pending work and stops the stream", async () => {
  let finish, stillValid;
  const { init, call, l, out } = start(
    (step, valid) =>
      new Promise((r) => {
        finish = r;
        stillValid = valid;
      }),
    "agent",
  );
  init();
  const pending = call("open", { action: "focus_app", app: "WeChat" });
  l.close();
  assert.equal(stillValid(), false);
  finish({ status: "performed" });
  await pending;
  l.video(Buffer.from([2]), true);
  l.audio(Buffer.alloc(640));
  assert.equal(out.at(-1).action, "session.close");
});
test("live app updates are deduplicated and never replace tools or outlive sharing", () => {
  const { init, l, out, send, events } = start(undefined, "agent");
  const view = { frontmost: "A", runningApps: ["A", "B", "Helper"] };
  l.updateView(view);
  assert.equal(out.length, 0);
  init();
  l.updateView(view);
  assert.deepEqual(Object.keys(out.at(-1).session), ["instructions"]);
  assert.match(out.at(-1).session.instructions, /Helper/);
  const before = out.length;
  l.updateView(view);
  send("session.updated");
  l.updateView(view);
  assert.equal(out.length, before);
  l.updateView({ ...view, frontmost: "B" });
  assert.equal(out.length, before + 1);
  assert.equal(events.filter(([k]) => k === "view").length, 2);
  l.close();
  l.updateView(view);
  assert.equal(out.at(-1).action, "session.close");
});
test("oversized app lists stay available in full via tool results", async () => {
  const apps = Array.from({ length: 1300 }, (_, i) => ({
    name: "Long application name " + i,
  }));
  const { init, l, out, call, send } = start(
    async () => ({ status: "performed", apps }),
    "guide",
  );
  init();
  l.updateView({ runningApps: apps.map((a) => a.name), displays: [] });
  const prompt = out.at(-1).session.instructions;
  assert.ok(prompt.length <= 16000 && prompt.includes("list_apps"));
  send("session.updated", { error: "Update refused" });
  await call("list", { action: "list_apps" });
  assert.deepEqual(JSON.parse(out.at(-1).item.output).apps, apps);
});

test("A configured voice is selected before tools and media in either mode", () => {
  for (const mode of ["agent", "guide"]) {
    const { l, send, out } = start(undefined, mode, "current-voice");
    l.open();
    send("session_attached");
    assert.deepEqual(out[1], {
      action: "change_voice",
      voice_name: "current-voice",
    });
    send("session.updated");
    send("session_attached");
    assert.equal(out.length, 2);
    send("voice_changed", { name: "current-voice" });
    send("voice_changed", { name: "current-voice" });
    assert.equal(out.length, 3);
    assert.equal(out[2].action, "session.update");
    assert.ok(!JSON.stringify(out[2]).includes("current-voice"));
    send("session.updated");
    assert.equal(out.at(-1).action, "media.configure");
  }
});
test("Custom voices require a match before media, on resume and during a call", () => {
  for (const connected of [false, true]) {
    const { l, send, out, errors } = start(undefined, "agent", "chosen");
    l.open("resumed");
    send("session_attached");
    assert.equal(out.at(-1).voice_name, "chosen");
    if (connected) {
      send("voice_changed", { name: "chosen" });
      send("session.updated");
      send("media.configured", { video: { stream: { codec: "vp8" } } });
      send("voice_changed", { name: "chosen" });
    }
    assert.deepEqual(errors, []);
    const before = out.length;
    send("voice_changed", { name: "another" });
    assert.match(errors[0], /selected voice/);
    assert.equal(out.length, before);
  }
});
test("An unavailable selected voice gives an actionable error instead of changing speaker", () => {
  const { l, send, out, errors } = start(undefined, "guide", "unknown");
  l.open();
  send("session_attached");
  send("error", { error: { code: "tts_voice_reference_format_unsupported" } });
  assert.match(errors[0], /Companion/);
  assert.equal(out.at(-1).action, "change_voice");
});
test("Only Agent uses quiet continuous control instructions, also after screen updates", () => {
  for (const mode of ["agent", "guide"]) {
    const { init, out, l } = start(undefined, mode);
    init();
    assert.match(out[1].session.persona.prompt, /same speaker/);
    l.updateView({ frontmost: "Game" });
    for (const msg of [out[1], out.at(-1)]) {
      assert.equal(
        msg.session.instructions.includes("key_sequence bursts"),
        mode === "agent",
      );
      assert.doesNotMatch(msg.session.instructions, /call look_closer first/);
    }
    assert.match(l.continuation(), /without commentary/);
  }
});
test("Transcripts never send local game input. Only a model tool request can move", async () => {
  let moves = 0;
  const { init, send, call } = start(async () => {
    moves++;
    return { status: "performed" };
  });
  init();
  send("input.speech.started");
  send("input.speech.stopped");
  await send("input.transcript.done", {
    text: "Press the left arrow.",
    turn: 1,
  });
  assert.equal(moves, 0);
  await call();
  assert.equal(moves, 1);
});
test("Detail uses an image message and releases only the matching request once", async () => {
  const { init, call, send, out } = start(
    async () => ({
      status: "performed",
      action: "look_closer",
      image: Buffer.from("fixture"),
      display: 2,
      inVideo: [0, 0, 1000, 492],
    }),
    "guide",
  );
  init();
  send("response.created", { run_id: "read" });
  await call("a", { action: "look_closer" });
  const detail = out.at(-2).item;
  assert.equal(detail.content[1].type, "input_image");
  assert.equal(
    detail.content[1].image_url,
    "data:image/jpeg;base64,Zml4dHVyZQ==",
  );
  assert.equal(JSON.parse(out.at(-1).item.output).image, undefined);
  const receipt = { item: { type: "function_call_output", call_id: "a" } };
  send("conversation.item.created", receipt);
  send("conversation.item.created", receipt);
  assert.deepEqual(out.at(-1), { action: "response.cancel", run_id: "read" });
  assert.equal(out.filter((o) => o.action === "response.cancel").length, 1);
});
test("An interrupted detail never sends image bytes or cancels a newer run", async () => {
  let finish;
  const { init, call, send, out } = start(
    async () =>
      new Promise((r) => {
        finish = r;
      }),
  );
  init();
  const task = call("a", { action: "look_closer" });
  send("input.speech.started");
  send("response.created", { run_id: "new" });
  finish({
    status: "performed",
    action: "look_closer",
    image: Buffer.from("fixture"),
  });
  await task;
  send("conversation.item.created", {
    item: { type: "function_call_output", call_id: "a" },
  });
  assert.ok(
    !out.some(
      (o) => o.item?.type === "message" || o.action === "response.cancel",
    ),
  );
  assert.deepEqual(JSON.parse(out.at(-1).item.output), {
    status: "interrupted",
  });
});
test("A silent tool turn requests one more MOSS decision, never replays input", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let n = 0;
  const { init, out, call, send, l } = start(async () => {
    n++;
    return { status: "performed" };
  });
  init();
  assert.equal(out[1].session.idle_timeout_s, 0);
  assert.equal(out[1].session.scenario.preset, "normal");
  send("response.created", { run_id: "r" });
  await call("a", { action: "wait", interval_ms: 0 });
  send("conversation.item.created", {
    item: { type: "function_call_output", call_id: "a" },
  });
  send("response.ended", { run_id: "r", status: "completed" });
  t.mock.timers.tick(800);
  assert.match(out.at(-1).response.instructions, /Continue the existing/);
  assert.match(out.at(-1).response.instructions, /Go left/);
  assert.match(out.at(-1).response.instructions, /"action":"wait"/);
  const length = out.length;
  t.mock.timers.tick(5000);
  assert.equal(out.length, length);
  assert.equal(n, 1);
  await call("b");
  send("conversation.item.created", {
    item: { type: "function_call_output", call_id: "b" },
  });
  send("response.ended", { run_id: "r", status: "completed" });
  send("input.speech.started");
  t.mock.timers.tick(1000);
  assert.deepEqual(out.at(-1).response.call_ids, ["b"]);
  l.close();
});
test("Guide and Agent keep ordinary tool receipts separate from active playback", async () => {
  for (const mode of ["agent", "guide"]) {
    const { init, out, call, send, l } = start(
      async () => ({ status: "performed" }),
      mode,
    );
    init();
    send("response.created", { run_id: "r" });
    await call("x", { action: "inspect_desktop" });
    send("conversation.item.created", {
      item: { type: "function_call_output", call_id: "x" },
    });
    send("output.transcript.done", { text: "Complete", run_id: "r" });
    send("response.ended", { run_id: "r", status: "completed" });
    assert.ok(!l.followup);
    assert.deepEqual(out.at(-1).response.call_ids, ["x"]);
    l.close();
  }
});
test("an announcement begun before a click cannot cancel its follow-up when the caption arrives late", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { init, send, out, call, l } = start(async () => ({
    status: "performed",
  }));
  init();
  send("response.created", { run_id: "r" });
  send("response.audio.started", { run_id: "r", turn_id: "voice" });
  await call("click", { action: "click", x: 180, y: 122 });
  send("conversation.item.created", {
    item: { type: "function_call_output", call_id: "click" },
  });
  send("output.transcript.done", {
    run_id: "r",
    turn_id: "voice",
    text: "Opening that chat now.",
  });
  send("response.ended", { run_id: "r", status: "completed" });
  t.mock.timers.tick(800);
  assert.match(out.at(-1).response.instructions, /"action":"click","x":180/);
  const n = out.length;
  t.mock.timers.tick(10000);
  assert.equal(n, out.length);
  l.close();
});
test("user fragments and revisions stay together in the next detail without reviving old tasks", async () => {
  const { init, send, out, call, l } = start(async (step) => ({
    status: "performed",
    action: step.action,
    image: Buffer.from([3]),
  }));
  init();
  l.interrupt();
  for (const [turn, text] of [
    ["1", "Find the chat."],
    ["2", "Add one message."],
  ]) {
    send("input.speech.started");
    send("input.transcript.updated", { turn, text: text.slice(0, 4) });
    send("input.transcript.done", { turn, text });
  }
  send("input.transcript.revised", { turn: "1", text: "Open the chat." });
  send("response.created", { run_id: "r" });
  await call("detail", { action: "look_closer" });
  const msg = out.find((o) => o.item?.type === "message").item.content[0].text;
  assert.match(msg, /Open the chat. Add one message./);
  assert.doesNotMatch(msg, /Go left/);
  l.ask("New request.");
  send("input.transcript.revised", { turn: "1", text: "old" });
  assert.equal(l.requestText, "New request.");
  l.close();
});
test("changed screen blocks stale coordinates and prompts one fresh decision without replay", async () => {
  let input = 0;
  const { init, send, out, call, l } = start(async () => {
    input++;
    return { status: "performed" };
  });
  init();
  send("response.created", { run_id: "r" });
  await call("a", { action: "click", x: 100, y: 150 });
  l.pauseScreen();
  l.changeDisplay("new layout");
  await call("stale", { action: "click", x: 100, y: 150 });
  assert.equal(input, 1);
  assert.equal(JSON.parse(out.at(-1).item.output).status, "interrupted");
  l.screenReady();
  const n = out.length;
  l.screenReady();
  assert.equal(out.length, n);
  assert.match(out.at(-1).response.instructions, /new frame/);
  send("response.created", { run_id: "s" });
  await call("b", { action: "press", key: "enter" });
  const receipt = JSON.parse(out.at(-1).item.output);
  assert.deepEqual(receipt.recentActions.at(-1), {
    action: "press",
    key: "enter",
    status: "performed",
  });
  assert.equal(input, 2);
  l.close();
});
test("stopping during a display update or reconnect cancels continued decisions", () => {
  const { init, l, out, send } = start();
  init();
  send("response.created", { run_id: "r" });
  l.pauseScreen();
  l.close(true);
  const n = out.length;
  l.screenReady();
  assert.equal(out.length, n);
  assert.ok(!out.some((x) => x.action === "session.close"));
  const next = start();
  next.l.open("original-session");
  assert.equal(next.out[0].session_id, "original-session");
  next.send("session_attached", { session_id: "resume" });
  assert.equal(next.l.sessionId, "resume");
  assert.equal(next.l.armed, false);
});

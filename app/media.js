// Browser-side capture. The API key and the WebSocket live in the main process.
class Playback {
  constructor(api) {
    this.api = api;
    this.ctx = new AudioContext({
      sampleRate: 48000,
      latencyHint: "interactive",
    });
    this.next = 0;
    this.runs = new Map();
  }
  run(ids) {
    if (!this.runs.has(ids.run_id))
      this.runs.set(ids.run_id, {
        queue: [],
        ids: { run_id: ids.run_id, turn_id: ids.turn_id },
      });
    return this.runs.get(ids.run_id);
  }
  finish(run) {
    if (run.done && !run.queue.length && this.runs.delete(run.ids.run_id))
      this.api.ack("playback.completed", run.ids);
  }
  push({ bytes, ...ids }) {
    const run = this.run(ids);
    const pcm = new Int16Array(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength / 2,
    );
    if (!pcm.length) {
      this.api.ack("playback.chunk.completed", ids);
      return;
    }
    const buf = this.ctx.createBuffer(1, pcm.length, 48000);
    const channel = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;
    const node = this.ctx.createBufferSource();
    node.buffer = buf;
    node.connect(this.ctx.destination);
    const start = Math.max(this.next, this.ctx.currentTime + 0.012);
    this.next = start + buf.duration;
    run.queue.push({ node, start, ids });
    node.onended = () => {
      run.queue = run.queue.filter((x) => x.node !== node);
      node.disconnect();
      if (!this.runs.has(ids.run_id)) return;
      this.api.ack("playback.chunk.completed", ids);
      this.finish(run);
    };
    node.start(start);
  }
  end(ids) {
    const run = this.run(ids);
    run.done = true;
    this.finish(run);
  }
  stop(ids) {
    const run = this.run(ids);
    let played = 0;
    for (const { node, start, ids: chunk } of run.queue) {
      node.onended = null;
      node.stop();
      node.disconnect();
      const dt = this.ctx.currentTime - start;
      if (dt >= node.buffer.duration)
        this.api.ack("playback.chunk.completed", chunk);
      else if (dt > 0) played = Math.floor(dt * 1000);
    }
    this.runs.delete(ids.run_id);
    if (!this.runs.size) this.next = 0;
    this.api.ack("playback.stopped", { ...run.ids, played_audio_ms: played });
  }
  close() {
    this.runs.clear();
    this.ctx.close();
  }
}
class Capture {
  constructor(api, level, fail) {
    Object.assign(this, { api, level, fail });
    this.player = new Playback(api);
    this.videoStreams = [];
    this.micRetries = 0;
    this.sequence = Promise.resolve();
  }
  stopTracks(stream) {
    for (const track of stream?.getTracks() || []) {
      track.onended = null;
      track.stop();
    }
  }
  stopVideo() {
    clearInterval(this.timer);
    for (const stream of this.videoStreams) this.stopTracks(stream);
    this.videoStreams = [];
    for (const { video } of this.tiles || []) video.srcObject = null;
    this.tiles = [];
    if (this.encoder && this.encoder.state !== "closed") this.encoder.close();
    this.forceKey = true;
  }
  async openMic() {
    if (this.closed || this.openingMic) return;
    this.openingMic = true;
    clearTimeout(this.micRetry);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
        video: false,
      });
      if (this.closed) {
        this.stopTracks(stream);
        return;
      }
      const source = this.ctx.createMediaStreamSource(stream);
      this.stopTracks(this.mic);
      this.micSource?.disconnect();
      this.mic = stream;
      this.micSource = source;
      source.connect(this.pcm);
      const track = stream.getAudioTracks()[0];
      track.onended = () => {
        if (!this.closed && this.mic === stream) this.openMic();
      };
      if (this.micRetries) this.api.action?.("micReady");
      this.micRetries = 0;
    } catch (err) {
      if (this.closed) return;
      this.stage = "Microphone";
      if (
        !this.api.action ||
        !["NotFoundError", "NotReadableError", "AbortError"].includes(err.name)
      )
        return this.fail(this.describeError(err));
      this.api.action("micWaiting");
      this.micRetry = setTimeout(
        () => this.openMic(),
        Math.min(8000, 500 * 2 ** this.micRetries++),
      );
    } finally {
      this.openingMic = false;
    }
  }
  videoEnded(config) {
    // Allow the display change notification to arrive before treating a
    // system stop of an unchanged sharing source as an intentional stop.
    setTimeout(() => {
      if (!this.closed && this.config === config)
        this.fail("Screen sharing ended.");
    }, 1100);
  }
  videoError(config, err) {
    if (this.closed || this.config !== config) return;
    this.stopVideo();
    if (!this.api.action || err.name === "SecurityError")
      return this.fail(this.describeError(err));
    this.api.action("recoverScreen", config.generation);
  }
  describeError(err) {
    const stage = this.stage || "Media";
    const name = err?.name || "Error";
    if (stage === "Microphone" && name === "NotFoundError")
      return "No microphone found. Choose an input device in System Settings → Sound.";
    if (stage === "Microphone" && name === "NotReadableError")
      return "Could not open the microphone. Check your input device in System Settings → Sound.";
    if (stage === "Screen Recording" && name === "NotAllowedError")
      return "Screen Recording was blocked. Check Invokery in Privacy & Security and reopen the app.";
    if (stage === "Microphone" && name === "NotAllowedError")
      return "Microphone access was blocked. Check Invokery in Privacy & Security.";
    return stage + " failed (" + name + "). Check your devices and try again.";
  }
  async start(config) {
    this.config = config;
    this.stage = "Audio output";
    await this.player.ctx.resume();
    if (this.closed) return;
    this.stage = "Microphone processing";
    const audio = (this.ctx = new AudioContext({ sampleRate: 16000 }));
    await audio.audioWorklet.addModule("audio.js");
    if (this.closed) return;
    const node = (this.pcm = new AudioWorkletNode(audio, "pcm"));
    node.port.onmessage = ({ data }) => {
      if (this.closed) return;
      const pcm = new Int16Array(data);
      let power = 0;
      for (const sample of pcm) power += sample * sample;
      this.level(Math.min(1, Math.sqrt(power / pcm.length) / 4300));
      this.api.audio(data);
    };
    await this.openMic();
    if (this.closed) return;
    const silent = audio.createGain();
    silent.gain.value = 0;
    node.connect(silent).connect(audio.destination);
    await audio.resume();

    if (this.closed) return;
    this.deviceChange = () => {
      if (
        this.micRetries ||
        this.mic?.getAudioTracks()[0]?.readyState === "ended"
      )
        this.openMic();
    };
    navigator.mediaDevices.addEventListener("devicechange", this.deviceChange);
    this.started = true;
    return this.screens(this.config);
  }
  screens(config) {
    if (this.closed) return;
    this.config = config;
    if (!this.started) return;
    this.stopVideo();
    // Serialize Chromium's display picker requests. Stale streams close as
    // soon as they resolve and cannot advance a newer plan.
    this.sequence = this.sequence
      .then(() => this.openVideo(config))
      .catch((err) => this.videoError(config, err));
    return this.sequence;
  }
  async openVideo(config) {
    const current = () => !this.closed && this.config === config;
    if (!current()) return;
    const tiles = (this.tiles = []);
    for (const rect of config.plan || [{ x: 0, y: 0, w: 1, h: 1 }]) {
      if (!current()) return;
      if (
        this.api.source &&
        !(await this.api.source(config.generation, tiles.length))
      )
        return;
      if (!current()) return;
      this.stage = "Screen Recording";
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: config.fps, max: config.fps } },
        audio: false,
      });
      if (!current()) {
        this.stopTracks(stream);
        return;
      }
      this.videoStreams.push(stream);
      for (const track of stream.getVideoTracks())
        track.onended = () => {
          if (current()) this.videoEnded(config);
        };
      this.stage = "Screen video";
      const video = document.createElement("video");
      video.muted = true;
      video.srcObject = stream;
      tiles.push({ video, rect });
      await video.play();
    }
    if (!current() || !tiles.length) return;
    const base = config.bounds || {
      width: tiles[0].video.videoWidth,
      height: tiles[0].video.videoHeight,
    };
    const scale = Math.min(
      1,
      (config.max_long_side || 960) / Math.max(base.width, base.height),
    );
    const width = Math.max(2, 2 * Math.floor((base.width * scale) / 2)),
      height = Math.max(2, 2 * Math.floor((base.height * scale) / 2));
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.imageSmoothingQuality = "high";
    this.stage = "Video encoder";
    const encoder = (this.encoder = new VideoEncoder({
      output: (chunk) => {
        if (!current()) return;
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        this.api.video(bytes.buffer, chunk.type === "key", config.generation);
      },
      error: () => {
        if (current())
          this.videoError(config, new Error("Video encoding stopped."));
      },
    }));
    encoder.configure({
      codec: "vp8",
      width,
      height,
      bitrate: config.bitrate_kbps * 1000,
      framerate: config.fps,
      latencyMode: "realtime",
    });
    const frame = () => {
      if (
        !current() ||
        encoder.state !== "configured" ||
        encoder.encodeQueueSize > 1
      )
        return;
      if (tiles.some(({ video }) => !video.videoWidth || video.readyState < 2))
        return;
      ctx.fillRect(0, 0, width, height);
      for (const { rect: r, video } of tiles) {
        const x = Math.round(r.x * width),
          y = Math.round(r.y * height);
        ctx.drawImage(
          video,
          x,
          y,
          Math.round((r.x + r.w) * width) - x,
          Math.round((r.y + r.h) * height) - y,
        );
      }
      const now = performance.now(),
        key =
          this.forceKey || now - this.lastKey >= config.keyframe_interval_ms;
      const img = new VideoFrame(canvas, { timestamp: Math.round(now * 1000) });
      try {
        encoder.encode(img, { keyFrame: key });
        if (key) {
          this.lastKey = now;
          this.forceKey = false;
        }
      } finally {
        img.close();
      }
    };
    frame();
    this.timer = setInterval(frame, Math.ceil(1000 / config.fps));
  }
  // Read the original per-display video, before compositing or VP8 encoding.
  async detail({ index, rect }) {
    const config = this.config;
    const video = this.tiles?.[index]?.video;
    if (this.closed || !video || video.readyState < 2) return null;
    const { videoWidth: w, videoHeight: h } = video;
    const sw = rect.w * w,
      sh = rect.h * h;
    if (!(sw >= 1 && sh >= 1)) return null;
    const scale = Math.min(1, 1920 / Math.max(sw, sh));
    const canvas = new OffscreenCanvas(
      Math.round(sw * scale),
      Math.round(sh * scale),
    );
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      video,
      rect.x * w,
      rect.y * h,
      sw,
      sh,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    // Leave headroom for audio and VP8 packets on the same WebSocket.
    for (const quality of [0.94, 0.82, 0.64]) {
      const blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
      if (this.closed || config !== this.config) return null;
      if (blob.size <= 900000) return blob.arrayBuffer();
    }
    return null;
  }
  close() {
    this.closed = true;
    clearTimeout(this.micRetry);
    if (this.deviceChange)
      navigator.mediaDevices.removeEventListener(
        "devicechange",
        this.deviceChange,
      );
    this.stopVideo();
    this.stopTracks(this.mic);
    this.micSource?.disconnect();
    if (this.pcm) this.pcm.port.onmessage = null;
    this.ctx?.close();
    this.player.close();
  }
}
window.Capture = Capture;

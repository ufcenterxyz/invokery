const WebSocket = require("ws");
const { endpoint } = require("./live");
function connectionError(e) {
  if (/401|403/.test(e.message))
    return "MOSS rejected this key. Check your API access.";
  if (/429/.test(e.message))
    return "MOSS is busy or rate limited. Try again shortly.";
  return "Could not reach MOSS. Check your network and API access.";
}
// Retry temporary network and capacity failures only. A closed Live instance
// never executes a tool after the transport is replaced.
function retryDelay(
  attempt,
  { status, code, retryAfter, closeCode, network } = {},
) {
  if (attempt >= 5) return null;
  const temporary =
    status === 429
      ? !code ||
        [
          "concurrency_limit_exceeded",
          "rate_limit_exceeded",
          "server_busy",
        ].includes(code)
      : [408, 500, 502, 503, 504].includes(status) ||
        [1006, 1011, 1012, 1013].includes(closeCode) ||
        !!network;
  if (!temporary) return null;
  const seconds = Number(retryAfter);
  const until = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(retryAfter) - Date.now();
  const wait = Math.max(1000 * 2 ** attempt, until || 0);
  return wait <= 60000 ? wait : null;
}
function handshakeFailure(res, done) {
  let body = "",
    finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    let code;
    try {
      code = JSON.parse(body).error?.code;
    } catch {}
    done({
      status: res.statusCode,
      code,
      retryAfter: res.headers["retry-after"],
    });
  };
  res.on("data", (chunk) => {
    if (body.length < 4096)
      body += chunk.toString().slice(0, 4096 - body.length);
  });
  res.on("end", finish).on("error", finish).on("aborted", finish);
}
// Use an empty session to verify access. No audio or video is opened.
function checkKey(key) {
  return new Promise((resolve) => {
    const socket = new WebSocket(endpoint, {
      headers: { Authorization: "Bearer " + key },
      handshakeTimeout: 10000,
      perMessageDeflate: false,
    });
    let finished = false;
    const timer = setTimeout(
      () => end("MOSS timed out. Please try again."),
      12000,
    );
    function end(error) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(error ? { error } : { ok: true });
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ action: "session.close" }));
        socket.close();
        setTimeout(() => socket.terminate(), 1500).unref();
      } else if (socket.readyState === WebSocket.CONNECTING) socket.terminate();
    }
    socket.on("open", () =>
      socket.send(
        JSON.stringify({
          action: "attach_session",
          memory_scope: "session",
          delegation: { type: "none" },
        }),
      ),
    );
    socket.on("message", (data, binary) => {
      if (binary || finished) return;
      try {
        const event = JSON.parse(data.toString());
        if (
          event.action === "error" ||
          event.data?.error ||
          event.action === "session.closed"
        )
          end("Could not open a MOSS session. Check your key and quota.");
        else if (event.action === "session_attached") end();
      } catch {
        end("Unexpected reply from MOSS.");
      }
    });
    socket.on("close", () => end("MOSS closed the connection."));
    socket.on("error", (e) => end(connectionError(e)));
  });
}
module.exports = { checkKey, connectionError, retryDelay, handshakeFailure };

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { retryDelay, handshakeFailure } = require("../app/connection");
test("retry temporary capacity and broken transport, respect Retry-After and terminal failures", () => {
  const capacity = { status: 429, code: "concurrency_limit_exceeded" };
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map((n) => retryDelay(n, capacity)),
    [1000, 2000, 4000, 8000, 16000, null],
  );
  assert.equal(retryDelay(1, { ...capacity, retryAfter: "5" }), 5000);
  assert.equal(retryDelay(1, { closeCode: 1006 }), 2000);
  for (const opts of [
    { status: 401 },
    { status: 429, code: "insufficient_quota" },
    { closeCode: 1000 },
    {},
  ])
    assert.equal(retryDelay(0, opts), null);
});
test("the handshake handler exposes only status, code and retry interval", () => {
  const r = Object.assign(new EventEmitter(), {
    statusCode: 429,
    headers: { "retry-after": "3" },
  });
  const events = [];
  handshakeFailure(r, (e) => events.push(e));
  r.emit(
    "data",
    Buffer.from(
      JSON.stringify({
        error: { code: "concurrency_limit_exceeded", message: "ignored" },
      }),
    ),
  );
  r.emit("end");
  r.emit("aborted");
  assert.deepEqual(events, [
    { status: 429, retryAfter: "3", code: "concurrency_limit_exceeded" },
  ]);
});

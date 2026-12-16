const { test } = require("node:test");
const assert = require("node:assert/strict");
const triangle = require("../scripts/fixture");
const { validateGLB } = require("../app/glb");
test("accept embedded GLB content and reject invalid sizes or external references", () => {
  const valid = triangle();
  assert.equal(validateGLB(valid), true);
  for (const data of [
    Buffer.alloc(8),
    valid.subarray(0, -1),
    triangle({ buffers: [{ uri: "file:///example", byteLength: 16 }] }),
    triangle({ images: [{ uri: "https://example.com/test.png" }] }),
    triangle({ nodes: Array(2100).fill({}) }),
  ])
    assert.throws(() => validateGLB(data));
});

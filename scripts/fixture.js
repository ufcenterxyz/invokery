// Minimal embedded geometry used in the offline renderer test.
module.exports = function triangle(extra = {}) {
  const bin = Buffer.from(
    new Float32Array([-1, -1, 0, 1, -1, 0, 0, 1, 0]).buffer,
  );
  const spec = JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: "VEC3",
        min: [-1, -1, 0],
        max: [1, 1, 0],
      },
    ],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteLength: bin.length }],
    ...extra,
  });
  const json = Buffer.from(spec.padEnd(Math.ceil(spec.length / 4) * 4));
  const head = Buffer.alloc(20);
  [
    0x46546c67,
    2,
    json.length + bin.length + 28,
    json.length,
    0x4e4f534a,
  ].forEach((n, i) => head.writeUInt32LE(n, 4 * i));
  const b = Buffer.alloc(8);
  b.writeUInt32LE(bin.length);
  b.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, json, b, bin]);
};

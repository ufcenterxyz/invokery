const limit = 16 * 1024 * 1024;
function validateGLB(data) {
  if (
    !Buffer.isBuffer(data) ||
    data.length < 28 ||
    data.length > limit ||
    data.readUInt32LE() !== 0x46546c67 ||
    data.readUInt32LE(4) !== 2 ||
    data.readUInt32LE(8) !== data.length ||
    data.readUInt32LE(16) !== 0x4e4f534a
  )
    throw Error("Choose a GLB 2.0 file under 16 MB.");
  const end = 20 + data.readUInt32LE(12);
  if (
    end + 8 > data.length ||
    data.readUInt32LE(end + 4) !== 0x004e4942 ||
    data.readUInt32LE(end) + end + 8 !== data.length
  )
    throw Error("Use a self-contained binary GLB.");
  const doc = JSON.parse(data.toString("utf8", 20, end));
  if (
    doc.asset?.version !== "2.0" ||
    !doc.meshes?.length ||
    doc.buffers?.length !== 1 ||
    doc.buffers[0].byteLength > data.length - end - 8 ||
    doc.images?.some(
      (image) =>
        !["image/png", "image/jpeg", "image/webp"].includes(image.mimeType) ||
        image.bufferView == null,
    )
  )
    throw Error("Only embedded GLB 2.0 meshes and textures are supported.");
  const stack = [doc];
  while (stack.length) {
    const obj = stack.pop();
    for (const [k, v] of Object.entries(obj)) {
      if (["uri", "__proto__", "prototype", "constructor"].includes(k))
        throw Error("External resources and unsafe fields are not allowed.");
      if (v && typeof v === "object") stack.push(v);
    }
  }
  if (
    doc.nodes?.length > 2048 ||
    doc.images?.length > 24 ||
    doc.meshes.length > 512 ||
    doc.accessors?.reduce((s, a) => s + a.count, 0) > 4000000
  )
    throw Error("Choose a smaller desktop model.");
  return true;
}
module.exports = { limit, validateGLB };

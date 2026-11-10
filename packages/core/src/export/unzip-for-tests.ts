/** Reads a stored (uncompressed) ZIP back — names and text from the central directory. Tests only. */
export function unzipForTests(zip: Uint8Array): { path: string; content: string }[] {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - 22;
  if (v.getUint32(end, true) !== 0x06054b50) throw new Error('Not a ZIP (no end record)');
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  if (at + v.getUint32(end + 12, true) !== end) throw new Error('Central directory size is wrong');
  const dec = new TextDecoder();
  const out: { path: string; content: string }[] = [];
  for (let i = 0; i < count; i++) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error('Broken central directory');
    const size = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true);
    const local = v.getUint32(at + 42, true);
    if (v.getUint32(local, true) !== 0x04034b50) throw new Error('Broken local header');
    const path = dec.decode(zip.subarray(at + 46, at + 46 + nameLen));
    const start = local + 30 + v.getUint16(local + 26, true);
    out.push({ path, content: dec.decode(zip.subarray(start, start + size)) });
    at += 46 + nameLen;
  }
  return out;
}

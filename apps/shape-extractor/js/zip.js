// Created by Claude (claude-opus-5-5)
// Date: 2026-12-11

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

/** Uncompressed ZIP of text files, given [{ name, text }] with ASCII names. @created Claude (claude-opus-5-5) 2026-12-11 */
export function makeZip(files) {
  const encoder = new TextEncoder();
  const le = (value, size) => Array.from({ length: size }, (_, i) => (value >>> (8 * i)) & 255);
  const DATE_1980 = 0x21;
  const local = [];
  const central = [];
  let offset = 0;
  let centralSize = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const body = encoder.encode(file.text);
    const shared = [
      ...le(20, 2), ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(DATE_1980, 2),
      ...le(crc32(body), 4), ...le(body.length, 4), ...le(body.length, 4), ...le(name.length, 2), ...le(0, 2),
    ];
    const head = new Uint8Array([...le(0x04034b50, 4), ...shared, ...name]);
    const entry = new Uint8Array([
      ...le(0x02014b50, 4), ...le(20, 2), ...shared, ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(offset, 4), ...name,
    ]);
    local.push(head, body);
    central.push(entry);
    offset += head.length + body.length;
    centralSize += entry.length;
  }
  const end = new Uint8Array([
    ...le(0x06054b50, 4), ...le(0, 4), ...le(files.length, 2), ...le(files.length, 2), ...le(centralSize, 4), ...le(offset, 4), ...le(0, 2),
  ]);
  return new Blob([...local, ...central, end], { type: 'application/zip' });
}

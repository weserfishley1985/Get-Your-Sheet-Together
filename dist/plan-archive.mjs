// All entries stay in memory. The caller identifies drawings by their actual bytes.
const limit = 64 * 1024 * 1024;
const tooLarge = 'Split the plans into smaller sets. Each import can contain up to 32 files and 64 MB after decompression.';
const invalidZip = 'The ZIP directory or file data is damaged. Make a new ZIP from the original plans.';
const unsupportedZip = 'Repack the drawings as a standard single-volume ZIP using Store or Deflate.';
const crcTable = Uint32Array.from({length: 256}, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n;
});

function checksum(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function inflate(bytes, format, budget, signal) {
  let decoder;
  try {
    decoder = new DecompressionStream(format);
  } catch {
    throw Error('This browser cannot unpack that compression type. Extract the drawings and open them directly.');
  }
  // Bound both the compressed data fed per pull and the actual decompressed output.
  let offset = 0;
  const input = new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      const chunk = bytes.subarray(offset, offset + 8192);
      offset += chunk.length;
      controller.enqueue(chunk);
    }
  });
  const reader = input.pipeThrough(decoder, {signal}).getReader();
  const parts = [];
  let total = 0;
  try {
    while (true) {
      signal?.throwIfAborted();
      const {done, value} = await reader.read();
      if (done) break;
      total += value.length;
      if (total > budget) throw Error(tooLarge);
      parts.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    signal?.throwIfAborted();
    if (error.message === tooLarge) throw error;
    throw Error('Could not decompress the plans. Check the archive for damage or open the extracted drawings.');
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(total);
  let pos = 0;
  for (const part of parts) {
    result.set(part, pos);
    pos += part.length;
  }
  return result;
}

function zipName(bytes, utf8) {
  let raw;
  try {
    raw = new TextDecoder(utf8 ? 'utf-8' : 'windows-1252', {fatal: true}).decode(bytes).replaceAll('\\', '/');
  } catch {
    throw Error(invalidZip);
  }
  if (/^\/|[:\x00-\x1f\x7f]|(?:^|\/)\.\.[ .]*(?:\/|$)/.test(raw))
    throw Error('The ZIP has an unsafe file path. Create a ZIP using only the drawing files.');
  const path = raw.split('/').filter(part => part && part !== '.').join('/');
  const directory = raw.endsWith('/');
  if (!directory && !path) throw Error(invalidZip);
  return {path, directory};
}

function zipEntries(bytes, budget, fileLimit) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u16 = at => view.getUint16(at, true);
  const u32 = at => view.getUint32(at, true);
  // Find an end record whose declared comment consumes the remaining bytes.
  let end = bytes.length - 22;
  const earliest = Math.max(0, end - 65535);
  while (end >= earliest && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  if (end < earliest) throw Error(invalidZip);
  const count = u16(end + 10), directory = u32(end + 16);
  if (u32(end + 4) || u16(end + 8) !== count || count === 0xffff || directory === 0xffffffff)
    throw Error(unsupportedZip);
  if (count > 256) throw Error(tooLarge);
  if (directory + u32(end + 12) !== end) throw Error(invalidZip);

  const names = new Set(), entries = [];
  let pos = directory, total = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) throw Error(invalidZip);
    const flags = u16(pos + 8), method = u16(pos + 10), crc = u32(pos + 16);
    const compressed = u32(pos + 20), size = u32(pos + 24), length = u16(pos + 28);
    const local = u32(pos + 42);
    if (flags & 0x2041 || method === 99) throw Error('Extract the password-protected ZIP first, then choose the drawings.');
    if (flags & ~0x80e || (method !== 0 && method !== 8) || u16(pos + 34) || (u16(pos + 40) & 0xf000) === 0xa000)
      throw Error(unsupportedZip);
    if (!length || length > 4096 || pos + 46 + length > end) throw Error(invalidZip);
    const name = bytes.subarray(pos + 46, pos + 46 + length);
    const entry = zipName(name, flags & 0x800);
    pos += 46 + length + u16(pos + 30) + u16(pos + 32);
    if (pos > end || (entry.directory && size)) throw Error(invalidZip);
    if (!entry.directory) {
      if (names.has(entry.path)) throw Error('The ZIP repeats a file name. Give each drawing a unique path and try again.');
      names.add(entry.path);
      total += size;
      if (names.size > fileLimit || total > budget) throw Error(tooLarge);
    }

    if (local + 30 > directory || u32(local) !== 0x04034b50 || u16(local + 6) !== flags ||
        u16(local + 8) !== method || u16(local + 26) !== length) throw Error(invalidZip);
    const start = local + 30 + length + u16(local + 28);
    let finish = start + compressed;
    if (finish > directory || (method === 0 && compressed !== size) ||
        !name.every((byte, j) => bytes[local + 30 + j] === byte)) throw Error(invalidZip);
    if (flags & 8) {
      // A streaming ZIP writer places sizes and CRC in a trailing data descriptor.
      if (finish + 12 > directory) throw Error(invalidZip);
      if (u32(finish) === 0x08074b50 && u32(finish + 4) === crc) finish += 4;
      if (finish + 12 > directory || u32(finish) !== crc || u32(finish + 4) !== compressed ||
          u32(finish + 8) !== size) throw Error(invalidZip);
      finish += 12;
    } else if (u32(local + 14) !== crc || u32(local + 18) !== compressed || u32(local + 22) !== size) {
      throw Error(invalidZip);
    }
    if (entries.some(e => local < e.finish && finish > e.local)) throw Error(invalidZip);
    entries.push({...entry, local, finish, start, compressed, method, crc, size});
  }
  if (pos !== end) throw Error(invalidZip);
  if (!names.size) throw Error('This ZIP is empty. Choose an archive containing drawings.');
  return entries;
}

export async function unpackPlans(file, kind, {signal, maxBytes = limit, maxFiles = 32} = {}) {
  signal?.throwIfAborted();
  if (!file.size || file.size > limit || !Number.isSafeInteger(maxBytes) || maxBytes < 1 ||
      !Number.isSafeInteger(maxFiles) || maxFiles < 1) throw Error(tooLarge);
  const budget = Math.min(maxBytes, limit);
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal?.throwIfAborted();
  if (kind === 'gzip' || kind === 'zlib') {
    const data = await inflate(bytes, kind === 'gzip' ? 'gzip' : 'deflate', budget, signal);
    if (!data.length) throw Error('The compressed drawing is empty. Choose a different file.');
    const name = file.name.replace(/^.*[\\/]/, '').replace(/\.(?:gz|gzip|zlib|zz)$/i, '') || 'drawing';
    return [new File([data], name)];
  }
  if (kind !== 'zip') throw Error('Extract this archive first, then open its drawing files.');
  const files = [];
  for (const entry of zipEntries(bytes, budget, Math.min(maxFiles, 32))) {
    signal?.throwIfAborted();
    const packed = bytes.subarray(entry.start, entry.start + entry.compressed);
    const data = entry.method === 8 ? await inflate(packed, 'deflate-raw', entry.size, signal) : packed;
    if (data.length !== entry.size || checksum(data) !== entry.crc) throw Error(invalidZip);
    if (!entry.directory) files.push(new File([data], entry.path));
  }
  return files;
}

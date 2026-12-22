import assert from 'node:assert/strict';
import {crc32, deflateRawSync, deflateSync, gzipSync} from 'node:zlib';
import {unpackPlans} from './dist/plan-archive.mjs';

function zip(entries, comment = '') {
  const local = [], directory = [];
  let offset = 0;
  for (const {name, text = '', method = 8, flags = 0x800, size, wrongCRC, signed = true} of entries) {
    const path = Buffer.from(name), data = Buffer.from(text);
    const payload = method === 8 ? deflateRawSync(data) : data;
    const record = Buffer.alloc(12);
    record.writeUInt32LE(wrongCRC ? 0 : crc32(data), 0);
    record.writeUInt32LE(payload.length, 4);
    record.writeUInt32LE(size ?? data.length, 8);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(flags, 6);
    header.writeUInt16LE(method, 8);
    if (!(flags & 8)) record.copy(header, 14);
    header.writeUInt16LE(path.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    header.copy(central, 6, 4);
    record.copy(central, 16);
    central.writeUInt32LE(offset, 42);
    const part = Buffer.concat([header, path, payload, ...(flags & 8 ?
      [...(signed ? [Buffer.from([80, 75, 7, 8])] : []), record] : [])]);
    local.push(part);
    directory.push(central, path);
    offset += part.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(Buffer.byteLength(comment), 20);
  return Buffer.concat([...local, ...directory, end, Buffer.from(comment)]);
}
const pdf = '%PDF-1.6\n' + 'test '.repeat(1024);
const unpackZip = (entries, options) => unpackPlans(new File([zip(entries, 'archive PK\x05\x06')], 'plans.zip'), 'zip', options);
const files = await unpackZip([
  {name: './plans/'},
  {name: './plans\\A-1.pdf', method: 0, text: pdf, flags: 0},
  {name: 'plans/A-2–é.pdf', text: pdf},
  {name: 'side.dxf', text: 'DXF bytes', flags: 8},
  {name: 'front.dxf', text: 'streaming', flags: 8, signed: false}
]);
assert.deepEqual(files.map(f => f.name), ['plans/A-1.pdf', 'plans/A-2–é.pdf', 'side.dxf', 'front.dxf']);
assert.deepEqual(await Promise.all(files.map(f => f.text())), [pdf, pdf, 'DXF bytes', 'streaming']);
for (const [kind, encode, ext] of [['gzip', gzipSync, 'gz'], ['zlib', deflateSync, 'zlib']]) {
  const file = new File([encode(pdf)], 'A.pdf.' + ext);
  const [drawing] = await unpackPlans(file, kind);
  assert.equal(drawing.name, 'A.pdf');
  assert.equal(await drawing.text(), pdf);
  await assert.rejects(unpackPlans(file, kind, {maxBytes: 500}), /64 MB/);
  await assert.rejects(unpackPlans(new File([encode('')], 'empty'), kind), /empty/);
  const damaged = encode(pdf);
  damaged[damaged.length - 5] ^= 1;
  await assert.rejects(unpackPlans(new File([damaged], 'bad'), kind), /decompress/);
}
for (const name of ['../bad', 'safe\\..\\bad.pdf', '/absolute', 'D:\\drive', 'name\x00.pdf']) {
  await assert.rejects(unpackZip([{name}]), /unsafe/);
}
const valid = {name: 'test.pdf', text: pdf};
await assert.rejects(unpackZip([]), /empty/);
await assert.rejects(unpackZip([valid, valid]), /repeats/);
await assert.rejects(unpackZip([{...valid, flags: 1}]), /password/);
await assert.rejects(unpackZip([{...valid, method: 12}]), /Store or Deflate/);
await assert.rejects(unpackZip([{...valid, wrongCRC: true}]), /damaged/);
await assert.rejects(unpackZip([{...valid, size: 64 * 1024 * 1024 + 1}]), /64 MB/);
await assert.rejects(unpackZip([{...valid, size: 3}]), /64 MB|damaged/);
await assert.rejects(unpackZip([valid, {...valid, name: 'b'}], {maxBytes: pdf.length}), /64 MB/);
await assert.rejects(unpackZip(Array.from({length: 33}, (_, i) => ({name: String(i)}))), /32 files/);
await assert.rejects(unpackZip([valid], {signal: AbortSignal.abort()}), {name: 'AbortError'});
await assert.rejects(unpackPlans(new File([zip([valid]).subarray(0, -1)], 'bad'), 'zip'), /damaged/);
const corrupt = zip([valid]);
corrupt[30] = 0;
await assert.rejects(unpackPlans(new File([corrupt], 'bad'), 'zip'), /damaged/);
console.log('PASS local ZIP Store/Deflate, streamed ZIP, gzip, zlib, cancellation, bounds and validation');

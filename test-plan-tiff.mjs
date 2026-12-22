import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {openTiff} from './dist/plan-tiff.mjs';

// Write a minimal classic TIFF directory for each self-contained fixture.
function file(pages, little = true) {
  const directories = pages.map(({tags, strip}) => ({
    fields:Object.entries({256:4,257:1,258:8,259:1,262:1,273:0,279:strip.length,...tags}),
    strip:Buffer.from(strip)
  }));
  const size = d => 6 + d.fields.length * 12 + d.strip.length + (d.strip.length % 2);
  const out = Buffer.alloc(directories.reduce((n,d) => n + size(d),8));
  const view = new DataView(out.buffer, out.byteOffset, out.length);
  const short = (p,v) => view.setUint16(p,v,little);
  const long = (p,v) => view.setUint32(p,v,little);
  short(0,little ? 0x4949 : 0x4d4d);
  short(2,42);
  long(4,8);
  let offset = 8;
  for (const d of directories) {
    short(offset,d.fields.length);
    const start = offset + d.fields.length * 12 + 6;
    let p = offset+2;
    for (const [tag,value] of d.fields) {
      const wide = [256,257,273,279,292].includes(+tag);
      short(p,+tag);
      short(p+2,wide ? 4 : 3);
      long(p+4,1);
      (wide ? long : short)(p+8,+tag === 273 ? start : value);
      p += 12;
    }
    d.strip.copy(out,start);
    offset += size(d);
    long(p,offset < out.length ? offset : 0);
  }
  return out;
}
const bytes = bits => {
  const result = Buffer.alloc(Math.ceil(bits.length / 8));
  for (let i = 0; i < bits.length; i++) result[i>>3] |= Number(bits[i]) << (7-(i&7));
  return result;
};
const decode = async (strip,tags) => openTiff(file([{strip,tags}]))[0].decode();
function gray(page) {
  assert.equal(page.data.length,page.width * page.height * 4);
  const pixels = [];
  for (let i = 0; i < page.data.length; i += 4) {
    assert.equal(page.data[i],page.data[i+1]);
    assert.equal(page.data[i],page.data[i+2]);
    assert.equal(page.data[i+3],255);
    pixels.push(page.data[i]);
  }
  return pixels;
}
const plain = [127,0,255,255];
const compressed = deflateSync(Buffer.from([127,129,255,0]));
for (const little of [true,false]) {
  const pages = openTiff(file([
    {strip:plain},
    {strip:[1,127,0,255,255], tags:{259:32773}},
    {strip:compressed, tags:{259:8,317:2}},
    {strip:compressed, tags:{259:32946,317:2}},
    {strip:[0x60], tags:{258:1,262:0}},
    {strip:[0x06], tags:{258:1,262:0,266:2}},
    {strip:[1,2,3,4,5,6], tags:{256:3,257:2,274:6}}
  ],little));
  assert.equal(pages.length,7);
  assert.deepEqual([pages[6].width,pages[6].height],[2,3]);
  assert.deepEqual(gray(await pages[6].decode()),[4,1,5,2,6,3]);
  for (const page of pages.slice(0,4)) assert.deepEqual(gray(await page.decode()),plain);
  for (const page of pages.slice(4,6)) assert.deepEqual(gray(await page.decode()),[255,0,0,255]);
  assert.deepEqual(gray(await pages[2].decode()),plain);
}
const eol = '000000000001', line = '1011011'; // four white, four black
for (const [kind,bits,options] of [
  [2,line + '0' + line,0],
  [3,eol + line + eol + line,0],
  [3,eol + '1' + line + eol + '011',1],
  [4,'001' + line + '11',0]
]) {
  const result = await decode(bytes(bits),{256:8,257:2,258:1,259:kind,262:0,292:options});
  assert.deepEqual(gray(result),[255,255,255,255,0,0,0,0,255,255,255,255,0,0,0,0]);
}
// Independently encoded with libtiff. A small plan with a wall and two openings.
for (const [kind,encoded] of [
  [4,'JqB4av/8j2E/lw2FwLP//////////////////////+P//////////5DY//////////////////8TWF/4j//ABABA'],
  [5,'gD/gUDgkCfEFhD/g8JgkLhkGh8Dh0PicMfD+AEZjUbAcXjcfAEdfx/f78hLzi8kk0IlEjksnlMvlkxlcFlsqmEumsEm8ym00nM4mc6oM+nlAodCn9EpNGgc9ndPpFLkkMntWmNYl1aqtFrkPq9esVNr9RgVQotmf9optqtlUp1nqdHplwt1zqV1ulKvdxtcejQBf7AjUijeCwkZjsRiGMisJx8IyMFycNxkKgIA=']
]) {
  const image = await decode(Buffer.from(encoded,'base64'),{256:101,257:61,258:1,259:kind});
  const pixels = gray(image);
  for (let y = 0; y < 61; y++) for (let x = 0; x < 101; x++) {
    const perimeter = x >= 7 && x <= 93 && y >= 7 && y <= 53 && (x <= 8 || x >= 92 || y <= 8 || y >= 52);
    const partition = x >= 30 && x <= 31 && y >= 8 && y <= 52 && (y <= 26 || y >= 38);
    const door = x >= 47 && x <= 57 && y >= 52;
    assert.equal(pixels[y * 101 + x],(perimeter || partition) && !door ? 0 : 255);
  }
}
assert.throws(() => openTiff(file([{strip:plain,tags:{259:7}}])),/Unsupported TIFF/);
assert.throws(() => openTiff(file([{strip:plain,tags:{256:10000,257:10000}}])),/40 megapixels/);
assert.throws(() => openTiff(file(Array.from({length:33},() => ({strip:plain})))),/32 sheets/);
const loop = file([{strip:plain}]);
loop.writeUInt32LE(8,loop.length-8);
assert.throws(() => openTiff(loop),/Damaged/);
assert.throws(() => openTiff(file([{strip:plain}]).subarray(0,-1)),/Damaged/);
await assert.rejects(decode([129,0],{259:32773}),/Damaged/);
await assert.rejects(decode([0,0],{259:4,258:1}),/Damaged/);
await assert.rejects(decode([254,254],{259:5}),/Damaged/);
await assert.rejects(decode(deflateSync(Buffer.alloc(65536)),{259:8}),/Damaged/);
await assert.rejects(decode(compressed.subarray(0,-2),{259:8}),/Damaged/);
console.log('PASS TIFF byte order, pages, orientation, PackBits, LZW, Deflate, CCITT RLE/G3/G4, bounds and corrupt inputs');

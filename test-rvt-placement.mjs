import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {readRvtPlacements} from './share/native/rvt-placement.mjs';

// Small, generated project partitions without customer models. Marker values
// track the 64-bit link header and InstanceInfo layouts in the RE1 fixtures.
const links=[{kind:'rvt',elementId:'681'}];
const I=[1,0,0,0,1,0,0,0,1];
const u64=(b,p,v)=>b.writeBigInt64LE(BigInt(v),p);
const end=n=>{const b=Buffer.alloc(n);u64(b,0,-1);if(n===20)b[8]=1;return b;};
function header(instance){
  const h=Buffer.alloc(207);
  u64(h,0,instance);h.writeUInt32LE(191,8);h.writeUInt16LE(1479,12);
  u64(h,18,-2001352);h.writeUInt16LE(3735,74);h.writeUInt16LE(1491,84);
  h.writeUInt32LE(2,86);u64(h,90,681);u64(h,98,instance);h.writeUInt32LE(191,203);
  return h;
}
function payload(instance,{m=I,t=[0,0,0],parent=-1,symbol=681,corrupt=false}){
  const b=Buffer.alloc(313);
  u64(b,0,instance);b.writeUInt32LE(293,12);b.writeUInt16LE(3735,16);u64(b,56,instance);
  u64(b,133,parent);b.writeUInt32LE(1,162);b.writeUInt16LE(49,166);
  [...m,...t].forEach((value,i)=>b.writeDoubleLE(value,197+8*i));
  u64(b,293,symbol);b.writeUInt32LE(corrupt?300:293,309);
  return b;
}
function member(group,data){
  const gz=gzipSync(data),pre=Buffer.alloc(26),post=Buffer.alloc(6);
  pre.writeUInt16LE(3801);pre.writeUInt32LE(gz.length+8,10);pre.writeUInt32LE(group,18);
  post.writeUInt16LE(3794);post.writeUInt32LE(gz.length+8,2);
  return Buffer.concat([pre,gz,post]);
}
function container(rows){
  const lead=Buffer.alloc(18);
  lead.writeUInt32LE(9);lead.writeUInt32LE(rows.length,14);
  // A record split over two members is still one placement.
  const bodies=Buffer.concat([...rows.map((r,i)=>payload(851+i,r)),end(20)]);
  const partition=Buffer.concat([lead,
    member(101,Buffer.concat([...rows.map((r,i)=>header(851+i)),end(16)])),
    member(102,bodies.subarray(0,221)),member(102,bodies.subarray(221)),Buffer.alloc(4096)]);
  const sectors=Math.ceil(partition.length/512);
  const f=Buffer.alloc(512*(sectors+3)),write=(i,v)=>f.writeUInt32LE(v,i);
  Buffer.from('d0cf11e0a1b11ae1','hex').copy(f);
  f.writeUInt16LE(3,26);f.writeUInt16LE(0xfffe,28);f[30]=9;f[32]=6;
  write(44,1);write(48,1);write(56,4096);write(60,0xfffffffe);write(68,0xfffffffe);
  f.fill(255,76,1024);write(76,0);write(512,0xfffffffd);write(516,0xfffffffe);
  for(let i=0;i<sectors;i++)write(520+4*i,i===sectors-1?0xfffffffe:3+i);
  function entry(i,name,type,child=0xffffffff){
    const p=1024+128*i;
    f.write(name,p,'utf16le');f[p+64]=2*(name.length+1);f[p+66]=type;
    write(p+68,0xffffffff);write(p+72,0xffffffff);write(p+76,child);
  }
  entry(0,'Root Entry',5,1);entry(1,'Partitions',1,2);entry(2,'80',2);
  write(1280+116,2);write(1280+120,partition.length);partition.copy(f,1536);
  return f;
}
const rows=[{m:[0,-1,0,1,0,0,0,0,1],t:[12.5,-7.25,3]},
  {m:[0,1,0,1,0,0,0,0,1],t:[2,5,8]},{}];
const bytes=container(rows),snapshot=Buffer.from(bytes);
assert.deepEqual(await readRvtPlacements(bytes,links),[
  {elementId:'681',instanceId:'851',x:12.5,y:-7.25,z:3,angle:90},
  {elementId:'681',instanceId:'852',x:2,y:5,z:8,angle:-90,mirrorX:true},
  {elementId:'681',instanceId:'853',x:0,y:0,z:0,angle:0}
]);
assert.deepEqual(bytes,snapshot);
for(const r of [{parent:21},{symbol:99},{m:[1,.1,0,0,1,0,0,0,1]},
  {m:[1,0,0,0,0,-1,0,1,0]}, {t:[NaN,0,1]}]){
  assert.deepEqual(await readRvtPlacements(container([r]),links),[
    {elementId:'681',instanceId:'851',unsupported:true}]);
}
assert.deepEqual(await readRvtPlacements(container([{}, {corrupt:true}]),links),[]);
assert.deepEqual(await readRvtPlacements(bytes,[{kind:'dwg',elementId:'681'}]),[]);
assert.deepEqual(await readRvtPlacements(bytes,[{kind:'rvt',elementId:'682'}]),[]);
assert.deepEqual(await readRvtPlacements(bytes.subarray(0,4096),links),[]);
bytes[1536+44+12]^=0x40;
assert.deepEqual(await readRvtPlacements(bytes,links),[]);
console.log('Revit placement checks passed for repeats, rotation, translation, reflection and unsupported data.');

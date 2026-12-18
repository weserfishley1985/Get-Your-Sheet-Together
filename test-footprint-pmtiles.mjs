import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {parsePMHeader,readBuildingTile} from './dist/footprint-pmtiles.mjs';

// Synthetic archive, no network. Include noncontiguous sections, explicitly
// encoded positions, consecutive offsets, and the specification's Hilbert IDs.
function encode(...values){
 const bytes=[];
 for(let n of values){
  while(n>=128){bytes.push(128+n%128);n=Math.floor(n/128);}
  bytes.push(n);
 }
 return Uint8Array.from(bytes);
}
const blob=Uint8Array.of(26,3,10,1,97);
function archive({z=1,tile=blob,root,leaf=new Uint8Array(),zip=false}={}){
 const pack=bytes=>zip?gzipSync(bytes):bytes;
 const data=pack(tile);
 if(!root)root=encode(1,1,4,data.length,1);
 const directory=pack(root),child=leaf.length?pack(leaf):leaf;
 const bytes=new Uint8Array(20480+data.length),view=new DataView(bytes.buffer);
 bytes.set(new TextEncoder().encode('PMTiles'));bytes[7]=3;
 for(const [i,n] of [[8,167],[16,directory.length],[40,16384],[48,child.length],[56,20480],[64,data.length]]){
  view.setBigUint64(i,BigInt(n),true);
 }
 bytes.set([zip?2:1,zip?2:1,1,0,z],97);
 bytes.set(directory,167);bytes.set(child,16384);bytes.set(data,20480);
 return bytes;
}
function center(z,x,y){
 return {lat:180/Math.PI*Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/2**z))),lng:(x+.5)*360/2**z-180};
}
const place=center(1,0,0),url='https://example.invalid/buildings.pmtiles';
const signal=new AbortController().signal;
const calls=[],original=globalThis.fetch;
let current,alter,visible=true;
globalThis.fetch=async(target,options)=>{
 assert.equal(target,url);
 assert.equal(options.credentials,'omit');
 assert.equal(options.referrerPolicy,'no-referrer');
 assert.equal(options.redirect,'error');
 assert.equal(options.signal,signal);
 const [,start,end]=/^bytes=(\d+)-(\d+)$/.exec(options.headers.Range).map(Number);
 calls.push([start,end]);
 const data=current.slice(start,end+1);
 if(alter)return alter(data);
 const headers=visible?{'Content-Range':'bytes '+start+'-'+end+'/'+current.length,'Content-Length':String(data.length)}:{};
 return new Response(data,{status:206,headers});
};
const load=(bytes,point=place)=>{
 current=bytes;
 calls.length=0;
 return readBuildingTile(url,point,signal);
};
try{
 const sample=archive();
 const offset=new Uint8Array(180);offset.set(sample.subarray(0,127),24);
 const header=parsePMHeader(offset.subarray(24));
 assert.equal(header.maxZoom,1);
 assert.equal(header.rootOffset,167);
 assert.equal(header.rootLength,5);
 assert.equal(header.tileOffset,20480);
 for(const [z,x,y,id] of [[0,0,0,0],[1,0,0,1],[1,0,1,2],[1,1,1,3],[1,1,0,4],[2,0,0,5],[12,3423,1763,19078479]]){
  const one=archive({z,root:encode(1,id,1,blob.length,1)});
  assert.deepEqual(await load(one,center(z,x,y)),{bytes:blob,x,y,z});
  assert.deepEqual(calls,[[0,16383],[20480,20484]]);
 }
 visible=false; // 206 with no CORS-exposed Content-Range
 for(const zip of [true,false]){
  const tile=zip?gzipSync(blob):blob;
  const leaf=encode(1,1,4,tile.length,1);
  const root=encode(1,1,0,zip?gzipSync(leaf).length:leaf.length,1);
  const result=await load(archive({root,leaf,zip}),center(1,1,0));
  assert.deepEqual(result,{bytes:blob,z:1,x:1,y:0});
  assert.equal(calls.length,3);
  assert.equal(calls[1][0],16384);
 }
 const joined=archive({root:encode(2,1,2,1,2,3,5,1,0),tile:Uint8Array.of(44,55,66,...blob)});
 assert.deepEqual((await load(joined,center(1,1,0))).bytes,blob);
 assert.deepEqual(calls.at(-1),[20483,20487]);
 assert.equal(await load(joined,center(1,0,1)),null);
 assert.deepEqual(calls,[[0,16383]]);
 assert.equal(await load(archive({root:encode(1,4,1,5,1)})),null);
 assert.equal(await load(archive({root:encode(1,1,0,5,1),leaf:encode(1,2,1,5,1)})),null);

 for(const [index,value] of [[0,1],[7,2],[8,0],[15,255],[17,128],[97,3],[98,4],[99,2],[101,25]]){
  const invalid=sample.slice();invalid[index]=value;
  await assert.rejects(load(invalid));
 }
 assert.throws(()=>parsePMHeader(sample.subarray(0,126)));
 for(const root of [encode(0),encode(1,1,1),encode(1,1,1,0,1),encode(1,1,1,5,0),
  encode(1,1,1,6,1),encode(1,1,0,5,1),encode(2,1,0,1,1,5,5,1,0),new Uint8Array(10).fill(255)]){
  await assert.rejects(load(archive({root})));
 }
 const cycle=encode(1,1,0,5,1);
 await assert.rejects(load(archive({root:cycle,leaf:cycle})));
 assert.ok(calls.length<=4);
 await assert.rejects(load(archive({zip:true,tile:new Uint8Array(8000001)})));
 for(const response of [
  data=>new Response(data,{status:200}),
  data=>new Response(data.slice(1),{status:206}),
  data=>new Response(new Uint8Array(data.length+1),{status:206}),
  data=>new Response(data,{status:206,headers:{'Content-Range':'bytes 10-16393/30000'}}),
  data=>new Response(data,{status:206,headers:{'Content-Length':'100'}})
 ]){
  alter=response;
  await assert.rejects(load(sample));
  assert.equal(calls.length,1);
 }
 calls.length=0;
 await assert.rejects(readBuildingTile(url,place,AbortSignal.abort()),{name:'AbortError'});
 await assert.rejects(readBuildingTile(url,{lat:NaN,lng:0},signal));
 assert.equal(calls.length,0);
}finally{
 globalThis.fetch=original;
}
console.log('PMTiles v3 header, Hilbert IDs, root and leaf ranges, gzip, missing tiles and error checks passed.');

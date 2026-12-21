import assert from 'node:assert/strict';
import {loadRoofEvidence} from './dist/roof-evidence.mjs';

const m=6378137*Math.PI/180;
function rectangle(lng,lat,width=24.25,height=12){
 const dx=width/(2*m*Math.cos(lat*Math.PI/180)),dy=height/(2*m);
 return [{lat:lat-dy,lng:lng-dx},{lat:lat-dy,lng:lng+dx},
  {lat:lat+dy,lng:lng+dx},{lat:lat+dy,lng:lng-dx}];
}
const or=rectangle(-123,45),tx=rectangle(-97,32,15);

// Synthetic single-strip, little-endian, 32-bit floating-point TIFF.
function heightResponse(n,value=18.25){
 const start=8+2+6*12+4,size=n*n*4;
 const body=new Uint8Array(start+size),view=new DataView(body.buffer);
 body.set([73,73,42,0,8,0,0,0,6,0]);
 const tags=[[256,n],[257,n],[258,32],[273,start],[279,size],[339,3]];
 tags.forEach(([tag,v],i)=>{
  const off=10+i*12;
  view.setUint16(off,tag,true);view.setUint16(off+2,4,true);
  view.setUint32(off+4,1,true);view.setUint32(off+8,v,true);
 });
 for(let i=start;i<body.length;i+=4)view.setFloat32(i,value,true);
 return new Response(body,{headers:{'Content-Type':'image/tiff'}});
}

// Fake browser decoder uses just the indicated edge length and a color byte.
function photoResponse(n,value=200){
 return new Response(Uint8Array.of(n>>8,n&255,value),{headers:{'Content-Type':'image/jpeg'}});
}
let closed=0;
async function decode(blob){
 const [hi,lo,value]=new Uint8Array(await blob.arrayBuffer());
 const n=hi*256+lo;
 return {width:n,height:n,value,close(){closed++;}};
}
const canvasDocument={createElement(){
 return {getContext(){
  return {drawImage(image){this.image=image;},getImageData(x,y,w,h){
   const data=new Uint8ClampedArray(w*h*4);
   data[4]=this.image.value;
   return {data};
  }};
 }};
}};
let requests=[];
function success({lidar,n}){return lidar?heightResponse(n):photoResponse(n);}
let serve=success;
async function fetchRaster(href,options){
 const url=new URL(href),params=url.searchParams;
 const request={url,params,options,n:Number(params.get('size').split(',')[0]),lidar:params.get('format')==='tiff'};
 requests.push(request);
 return serve(request);
}

const overrides={fetch:fetchRaster,document:canvasDocument,createImageBitmap:decode};
const saved=Object.getOwnPropertyDescriptors(globalThis);
try{
Object.assign(globalThis,overrides);
const pending=loadRoofEvidence(or);
assert.equal(requests.length,2,'Oregon requests start in parallel');
const first=await pending;
assert.deepEqual(first.origin,{lat:45,lng:-123});
assert.equal(first.span,45);
assert.equal(first.imagery,'osip');
assert.ok(first.heightGrid.data instanceof Float32Array);
assert.equal(first.heightGrid.data[0],18.25,'Source heights stay in feet');
assert.equal(first.heightGrid.width,90);
assert.equal(first.heightGrid.height,90);
assert.ok(first.photo.data instanceof Uint8ClampedArray);
assert.equal(first.photo.data[4],200);
assert.equal(first.photo.width,180);
assert.equal(first.photo.height,180);
assert.equal(closed,1);
const tiff=requests.find(r=>r.lidar),jpeg=requests.find(r=>!r.lidar);
assert.equal(tiff.url.host,'gis.dogami.oregon.gov');
assert.equal(tiff.params.get('compression'),'None');
assert.equal(tiff.params.get('pixelType'),'F32');
assert.equal(jpeg.url.host,'imagery.oregonexplorer.info');
assert.equal(jpeg.params.get('format'),'jpg');
assert.equal(jpeg.params.get('bandIds'),null);
for(const {url,params,options,n} of requests){
 assert.equal(url.protocol,'https:');
 assert.equal(options.credentials,'omit');
 assert.equal(options.referrerPolicy,'no-referrer');
 assert.equal(options.redirect,'error');
 assert.equal(params.get('f'),'image');
 assert.equal(params.get('bboxSR'),'3857');
 assert.equal(params.get('imageSR'),'3857');
 assert.equal(params.get('size'),n+','+n);
 assert.equal(params.get('bbox'),tiff.params.get('bbox'));
}
const bbox=tiff.params.get('bbox'),[west,south,east,north]=bbox.split(',').map(Number);
assert.match(bbox,/^(-?\d+\.\d{3},){3}-?\d+\.\d{3}$/);
const near=(a,b)=>assert.ok(Math.abs(a-b)<.0011,a+' vs '+b);
near((west+east)/2,-13692297.36757);
near((south+north)/2,5621521.48619);
near((east-west)*Math.SQRT1_2,45);
near((north-south)*Math.SQRT1_2,45);
await loadRoofEvidence(or.toReversed());
assert.equal(requests.at(-1).params.get('bbox'),bbox);

requests=[];
const national=await loadRoofEvidence(tx);
assert.equal(requests.length,1);
assert.equal(requests[0].url.host,'imagery.nationalmap.gov');
assert.equal(requests[0].params.get('bandIds'),'0,1,2');
assert.equal(national.span,40);
assert.equal(national.heightGrid,null);
assert.equal(national.imagery,'naip');
assert.equal((await loadRoofEvidence(rectangle(-97,32,10,100))).span,120);
assert.equal((await loadRoofEvidence(rectangle(-122.67,45.7))).imagery,'naip','Washington');
requests=[];
for(const poly of [null,[],rectangle(-97,32,100.1),rectangle(-97,32,10,100.1),rectangle(0,0),
 rectangle(-79.4,43.65),rectangle(-123.1,49.26),rectangle(-99,19),rectangle(-158,21),rectangle(-123,NaN)]){
 assert.equal(await loadRoofEvidence(poly),null);
}
assert.equal(requests.length,0);

// A failed state image can use national coverage under the same timeout.
serve=r=>r.url.host==='imagery.oregonexplorer.info'?new Response('offline',{status:503}):success(r);
const retry=await loadRoofEvidence(or);
assert.equal(retry.imagery,'naip');
assert.ok(retry.heightGrid);
assert.equal(requests.at(-1).url.host,'imagery.nationalmap.gov');
serve=r=>r.lidar?new Response('offline',{status:503}):success(r);
assert.equal((await loadRoofEvidence(or)).heightGrid,null);
serve=r=>r.lidar?heightResponse(r.n,NaN):success(r);
assert.equal((await loadRoofEvidence(or)).heightGrid,null);
serve=r=>r.lidar?new Response('corrupt TIFF'):success(r);
assert.equal((await loadRoofEvidence(or)).imagery,'osip');
serve=r=>r.lidar?success(r):photoResponse(r.n,0);
const heights=await loadRoofEvidence(or);
assert.equal(heights.imagery,null);
assert.equal(heights.photo,null);
assert.ok(heights.heightGrid);
serve=success;
globalThis.createImageBitmap=async ()=>{throw Error('Invalid JPEG');};
assert.ok((await loadRoofEvidence(or)).heightGrid);
globalThis.createImageBitmap=decode;
serve=r=>r.lidar?heightResponse(1):photoResponse(2);
assert.equal(await loadRoofEvidence(or),null,'Unexpected raster dimensions');

let canceled=0;
serve=r=>new Response(new ReadableStream({
 start(stream){stream.enqueue(r.lidar?new Uint8Array(1):new Uint8Array(2**20+1));},
 cancel(){canceled++;}
}),{headers:r.lidar?{'Content-Length':'99999999'}:{}});
assert.equal(await loadRoofEvidence(or),null);
assert.equal(canceled,2,'Limit both declared and streaming sizes');

requests=[];
serve=()=>new Promise(()=>{});
const controller=new AbortController();
const interrupted=loadRoofEvidence(or,controller.signal);
controller.abort();
await assert.rejects(interrupted,{name:'AbortError'});
await assert.rejects(loadRoofEvidence(or,controller.signal),{name:'AbortError'});
assert.equal(requests.length,2);
assert.ok(requests.every(r=>r.options.signal.aborted));

// Exercise the timeout without waiting for real time or making network calls.
const realTimer=globalThis.setTimeout;
let delay;
globalThis.setTimeout=(fn,ms)=>{delay=ms;return realTimer(fn,0);};
try{
 serve=r=>r.lidar?success(r):new Promise(()=>{});
 const result=await loadRoofEvidence(or);
 assert.ok(delay>0&&delay<=3500);
 assert.ok(result.heightGrid);
 assert.equal(result.photo,null);
 assert.ok(requests.at(-1).options.signal.aborted);
 let release;
 serve=success;
 globalThis.createImageBitmap=()=>new Promise(resolve=>{release=resolve;});
 const delayed=await loadRoofEvidence(tx);
 assert.equal(delayed,null);
 const before=closed;
 release({close(){closed++;}});
 await Promise.resolve();
 assert.equal(closed,before+1,'Close late bitmap without using a stale result');
}finally{globalThis.setTimeout=realTimer;}
}finally{
 for(const key of Object.keys(overrides)){
  if(saved[key])Object.defineProperty(globalThis,key,saved[key]);
  else delete globalThis[key];
 }
}
console.log('PASS roof evidence projection, regional routing, partial coverage, byte caps, cancellation and timeout');

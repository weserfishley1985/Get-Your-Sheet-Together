import assert from 'node:assert/strict';
import {buildingsFromTile} from './dist/footprint-vector.mjs';
import {pickFootprint} from './dist/footprint-geometry.mjs';

// Build small protobuf fixtures without downloading real properties or relying
// on a live tile catalog. Multiple rings share a delta cursor in MVT.
function uint(n){
 const out=[];
 while(n>=128){out.push(n%128+128);n=Math.floor(n/128);}
 return [...out,n];
}
const number=(field,n)=>[...uint(field*8),...uint(n)];
const bytes=(field,b)=>[...uint(field*8+2),...uint(b.length),...b];
const string=(field,s)=>bytes(field,new TextEncoder().encode(s));
const value=v=>bytes(4,typeof v==='string'?string(1,v):number(7,Number(v)));
const delta=n=>n>=0?n*2:-2*n-1;
function shape(...rings){
 let x=0,y=0;
 const seq=[];
 for(const ring of rings){
  for(const [i,[u,v]] of ring.entries()){
   if(!i)seq.push(9);
   if(i===1)seq.push(8*(ring.length-1)+2);
   seq.push(delta(u-x),delta(v-y));x=u;y=v;
  }
  seq.push(15);
 }
 return seq;
}
function feature(commands,tags=[],kind=3){
 return bytes(2,[...number(1,2**48),...bytes(2,tags.flatMap(uint)),...number(3,kind),...bytes(4,commands.flatMap(uint))]);
}
function layer(items,{name='building',extent=4096,version=2}={}){
 return bytes(3,[...number(15,version),...string(1,name),...items.flat(),
  ...string(3,'hide_3d'),...string(3,'building:part'),...string(3,'class'),
  ...value(true),...value('yes'),...value('building_part'),...value(false),...number(5,extent)]);
}
const xyz={x:2440,y:5890,z:14};
const decode=(items,options)=>buildingsFromTile(Uint8Array.from(layer(items,options)),xyz);
const square=(x,y,w)=>[[x,y],[x+w,y],[x+w,y+w],[x,y+w]];
const floor=square(212,518,88),annex=square(402,440,30),part=square(235,536,20);
const full=feature(shape(floor)),other=feature(shape(annex));
const tile=new Uint8Array([...layer([other],{name:'water'}),...layer([full]),...layer([other],{name:'transportation'})]);
const result=buildingsFromTile(tile,xyz);
assert.equal(result.type,'FeatureCollection');
assert.equal(result.features.length,1);
const ring=result.features[0].geometry.coordinates[0];
assert.equal(ring.length,5);
assert.deepEqual(ring[0],ring.at(-1));
function pixel([lng,lat]){
 const v=Math.log(Math.tan(Math.PI/4+lat*Math.PI/360));
 return [Math.round(((lng+180)/360*2**xyz.z-xyz.x)*4096),Math.round(((1-v/Math.PI)*2**(xyz.z-1)-xyz.y)*4096)];
}
assert.deepEqual(ring.slice(0,-1).map(pixel),floor.toReversed());
const click={lat:(ring[0][1]+ring[2][1])/2,lng:(ring[0][0]+ring[2][0])/2};
assert.equal(pickFootprint(result,click).inside,true);
assert.deepEqual(decode([feature(shape(floor,annex))]).features,[...result.features,...decode([other]).features]);
assert.deepEqual(decode([feature(shape(floor,part.toReversed(),annex))]),decode([other]));
assert.deepEqual(decode([feature(shape(floor),[0,0]),feature(shape(part)),other]),decode([full,other]));
assert.ok(pickFootprint(decode([feature(shape(floor),[0,0]),feature(shape(floor),[0,0])]),click).inside);
assert.deepEqual(decode([feature(shape(floor),[0,3])]),result);
assert.deepEqual(decode([feature(shape(floor),[1,3])]),result);
assert.deepEqual(decode([feature(shape(floor.map(([x,y])=>[x*2,y*2])))],{extent:8192}),result);
assert.equal(decode([full],{name:'building_name'}).features.length,0);
assert.equal(decode([full],{version:3}).features.length,0);
assert.equal(buildingsFromTile(new Uint8Array(0),xyz).features.length,0);
// A buffer outside the nominal tile can hide clipping. Never use that ring.
for(const bad of [square(0,13,9),square(-10,80,45),square(4086,60,10),square(7,4088,32),
 floor.toReversed(),[[10,10],[40,10],[40,40],[30,10],[20,40]],[[5,5],[9,9],[30,30]],
 [[1,1],[10,1],[10,20],[10,20],[4,9]]]){
 assert.deepEqual(decode([feature(shape(bad)),full]),result);
}
for(const malformed of [
 feature(shape(floor),[1,1]),feature(shape(floor),[2,2]),feature(shape(floor),[6,0]),feature(shape(floor),[0,7]),
 feature(shape(floor),[1]),feature(shape(floor),[],2),feature(shape(floor,part.toReversed())),
 feature(shape(floor).slice(0,-1)),feature([9,10,10,0xffffffff,1,1,15]),feature([9,1]),feature([1,2,3]),
 bytes(2,[...number(3,3),...bytes(4,[128])])
])assert.deepEqual(decode([malformed,full]),result);
for(const broken of [[26,12,1],[26,1,255],[26,1,0],[9,1],[27],Array(11).fill(255)])assert.throws(()=>buildingsFromTile(Uint8Array.from(broken),xyz));
assert.throws(()=>buildingsFromTile(tile,{...xyz,x:2**xyz.z}));
assert.throws(()=>buildingsFromTile(tile,{...xyz,z:-1}));
assert.throws(()=>buildingsFromTile(new Uint8Array(8*1024*1024+1),xyz));
assert.throws(()=>decode([full],{extent:0}));
console.log('Vector building projection, layer selection, parts, holes, clipping and malformed PBF checks passed.');

import assert from 'node:assert/strict';
import {guessWall,photoRatio,projectOpenings,scanWall} from './dist/photo-openings.mjs';
import {createProjectState} from './dist/project.mjs';
import {FT,unproject} from './dist/geometry.mjs';
import {getWalls} from './dist/walls.mjs';

// Synthetic photograph of a 30 × 10 ft wall, with 24 image pixels per foot
// and contrasting sky, ground and side margins outside the wall.
function syntheticPhoto(){
 const width=840,height=400,data=new Uint8ClampedArray(width*height*4);
 function paint(x,y,w,h,rgb){
  for(let row=y;row<y+h;row++)for(let col=x;col<x+w;col++){
   const i=(row*width+col)*4;
   data[i]=rgb[0];data[i+1]=rgb[1];data[i+2]=rgb[2];data[i+3]=255;
  }
 }
 paint(0,0,width,height,[70,115,130]);
 paint(0,320,width,80,[91,103,84]);
 paint(60,80,720,240,[206,192,178]);
 const dark=[43,53,70];
 paint(108,140,216,180,dark);
 for(let y=185;y<320;y+=45)paint(108,y,216,2,[121,128,139]);
 paint(396,152,72,168,[45,75,60]);
 paint(552,152,120,96,dark);
 paint(611,152,2,96,[205,201,195]);
 return {width,height,data};
}
const photo=syntheticPhoto(),copy=photo.data.slice();
const corners=guessWall(photo);
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<=eps,a+' vs '+b);
assert.equal(corners.length,4);
const exact=[{x:60,y:80},{x:780,y:80},{x:780,y:320},{x:60,y:320}];
for(let i=0;i<4;i++){
 near(corners[i].x,exact[i].x,4);
 near(corners[i].y,exact[i].y,4);
}
near(photoRatio(corners),3,.04);
near(photoRatio(exact),3);
assert.equal(photoRatio(exact.slice(1)),null);
assert.equal(photoRatio([...exact.slice(0,3),{x:600,y:320}]),null);
assert.equal(photoRatio([exact[0],exact[0],...exact.slice(2)]),null);
const {view,rows}=scanWall(photo,corners,30,10);
assert.deepEqual([view.width,view.height],[900,300]);
assert.ok(view.data instanceof Uint8ClampedArray);
assert.deepEqual(photo.data,copy);
const actual=[['Garage door',2,9,7.5,0],['Door',14,3,7,0],['Window',20.5,5,4,3]];
assert.equal(rows.length,actual.length);
for(const [i,[kind,offset,width,height,sill]] of actual.entries()){
 const item=rows[i];
 assert.equal(item.kind,kind);
 assert.equal(item.include,true);
 // At most four pixels at the original synthetic resolution.
 for(const [field,v] of Object.entries({offset,width,height,sill})){
  near(item[field],v,4/24);
  near(item[field]*100,Math.round(item[field]*100));
 }
}
assert.throws(()=>scanWall(photo,[exact[0],exact[2],exact[1],exact[3]],30,10),/corner|eave|floor/);
const blank={...photo,data:new Uint8ClampedArray(copy.length).fill(180)};
assert.equal(guessWall(blank),null);
assert.deepEqual(scanWall(blank,exact,30,10).rows,[]);
assert.equal(guessWall({...photo,data:copy.slice(4)}),null);
assert.equal(guessWall({width:10,height:10,data:new Uint8ClampedArray(400)}),null);

function project(reverse=false,width=30){
 const state=createProjectState();
 const geo=([x,y])=>unproject({x:x*FT,y:y*FT},state.origin);
 const ring=[[0,0],[width,0],[width,20],[0,20]].map(geo);
 const footprint=reverse?[ring[0],ring[3],ring[2],ring[1]]:ring;
 state.building={footprint,wallHeight:10};
 const walls=getWalls(state);
 return {state,front:walls[reverse?3:0].id,back:walls[reverse?1:2].id};
}
let count=0;
const id=()=>'test-'+(++count);
const door={kind:'Door',offset:2,width:3,height:7,sill:0,include:true};
const windowRow={kind:'Window',offset:3,width:3,height:2,sill:3,include:true};
for(const reverse of [false,true]){
 const {state,front,back}=project(reverse);
 const saved=structuredClone(state);
 const batch=[{wallId:front,rows},{wallId:back,rows:[door]}];
 const original=structuredClone(batch);
 const result=projectOpenings(state,batch,id);
 const expected=[...rows,door];
 assert.equal(result.length,4);
 assert.equal(new Set(result.map(o=>o.id)).size,4);
 for(const [i,row] of expected.entries()){
  const o=result[i];
  assert.equal(o.wallId,i<3?front:back);
  assert.equal(o.kind,row.kind);
  near(o.offset,reverse?30-row.width-row.offset:row.offset);
  near(o.width,row.width);near(o.height,row.height);near(o.sill,row.sill);
  assert.ok(!('include' in o));
 }
 assert.deepEqual(state,saved);
 assert.deepEqual(batch,original);
 const add=rows=>projectOpenings(state,[{wallId:front,rows}],id);
 // Two rows on one wall, or two photos of one wall, cannot double count.
 assert.throws(()=>add([door,windowRow]),/overlaps/);
 assert.throws(()=>projectOpenings(state,[{wallId:front,rows:[door]},{wallId:front,rows:[windowRow]}],id),/overlaps/);
 assert.equal(add([door,{...windowRow,sill:7}]).length,2,'transom can meet door head');
 assert.equal(add([door,{...windowRow,offset:5}]).length,2,'jamb contact is allowed');
 assert.throws(()=>add([{...door,height:10.1}]),/fit/);
 assert.throws(()=>add([{...windowRow,sill:-1}]),/fit/);
 assert.throws(()=>add([{...door,offset:28}]),/fit/);
 assert.throws(()=>add([{...door,offset:-1}]),/distance from the left/);
 for(const invalid of [{width:NaN},{height:Infinity},{width:0},{kind:'Unknown'}]){
  assert.throws(()=>add([{...door,...invalid}]),/dimensions/);
 }
 assert.deepEqual(add([{...door,include:false,width:-1}]),[]);
 assert.equal(add([door,{...windowRow,include:false}]).length,1);
 assert.throws(()=>projectOpenings(state,[{wallId:'removed',rows}],id),/changed/);
 assert.deepEqual(state,saved,'failed batches must leave the project untouched');

 state.wallOpenings=add([door]);
 const existing=structuredClone(state);
 assert.throws(()=>projectOpenings(state,[{wallId:back,rows:[door]},{wallId:front,rows:[windowRow]}],id),/overlaps/);
 assert.deepEqual(state,existing);
 const excluded=projectOpenings(state,[{wallId:back,rows:[door]},{wallId:front,rows:[{...windowRow,include:false}]}],id);
 assert.equal(excluded.length,1);
 assert.equal(excluded[0].wallId,back);
 assert.deepEqual(state,existing);
}

// With this origin a nominal 22 ft wall round-trips through geographic
// coordinates a few billionths of a foot short. The door is flush with
// the right photo edge, which maps to offset zero on the reversed wall.
const edge=project(true,22);
const flush=offset=>projectOpenings(edge.state,[{wallId:edge.front,rows:[{...door,offset}]}],id);
const [aligned]=flush(19);
assert.ok(aligned.offset>=0);
near(aligned.offset,0);
assert.throws(()=>flush(19.01),/fit|dimensions/);

const {state,front,back}=project();
state.wallOpenings=Array.from({length:199},(_,i)=>({
 id:'existing-'+i,wallId:back,kind:'Window',offset:i*.1,width:.05,height:2,sill:4
}));
const batch=rows=>projectOpenings(state,[{wallId:front,rows}],id);
assert.equal(batch([door,{...windowRow,include:false}]).length,1);
assert.throws(()=>batch([door,{...windowRow,offset:10}]),/200/);
assert.equal(state.wallOpenings.length,199);
console.log('PASS automatic wall crop, scan, calibrated offsets in both windings, batching, overlaps, exclusions and limits.');

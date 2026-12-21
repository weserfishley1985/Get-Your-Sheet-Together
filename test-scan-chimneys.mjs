import assert from 'node:assert/strict';
import {scanChimneys,fitChimneys} from './dist/scan-chimneys.mjs';

const blank=()=>({width:520,height:580,data:new Uint8Array(520*580).fill(255)});
function stroke(page,x,y,a,b,tone=0){
 const steps=Math.max(Math.abs(x-a),Math.abs(y-b));
 for(let i=0;i<=steps;i++){
  const k=Math.round(x+(a-x)*i/steps)+Math.round(y+(b-y)*i/steps)*page.width;
  page.data[k]=page.data[k+1]=page.data[k+page.width]=page.data[k+page.width+1]=tone;
 }
}
const rect=(l,b,r,t)=>[{x:l,y:b},{x:r,y:b},{x:r,y:t},{x:l,y:t}];
const roof=blank(),outline=rect(50,50,450,350);
assert.deepEqual(scanChimneys(roof,outline,.05),[]);
assert.deepEqual(scanChimneys(roof,outline,NaN),[]);
for(const corners of [rect(219,169,279,229),rect(64,177,105,211)]){
 for(const [i,a] of corners.entries()){
  const b=corners[(i+1)%4];
  stroke(roof,a.x,a.y,b.x,b.y);
 }
}
const squares=scanChimneys(roof,outline,.05);
assert.equal(squares.length,2);
const xy=p=>({x:(p.x-50)/20,y:(350-p.y)/20});
const graph={faces:[
 {index:0,points:rect(0,0,10,15),g:{x:.5,y:0},offset:9},
 {index:1,points:rect(10,0,20,15),g:{x:-.5,y:0},offset:19}
]};
const image=blank(),view={side:'front',image,feetPerPixel:.05,x0:50,x1:450,y:500,number:3};
const fit=(floor)=>fitChimneys(squares,xy,graph,[view],20,15,{floor,ff:.05,floorBox:{x:50,y:350}});
assert.deepEqual(fit(),[]);
for(const y of [140,148])stroke(image,219,y,279,y);
for(const x of [219,279])stroke(image,x,148,x,239);
for(let y=152;y<238;y+=4)stroke(image,220,y,278,y,208);
assert.deepEqual(fit(),[]);
for(const x of [219,279])stroke(image,x,140,249,100);
const floor=blank();
for(const [a,b,c,d] of [[80,160,290,160],[290,160,290,300],[164,170,192,170],[192,170,280,258],[280,258,280,279]])stroke(floor,a,b,c,d);
const detected=fit(floor);
assert.equal(detected.length,1);
const chimney=detected[0];
assert.equal(chimney.material,'masonry');
assert.equal(chimney.ridgeAxis,'y');
assert.equal(chimney.capFlat,0);
assert(Math.abs(chimney.height-18)<.1);
assert(Math.abs(chimney.capHeight-2)<.1);
assert(Math.abs(chimney.x-10)<.1&&Math.abs(chimney.y-7.5)<.1);
assert.deepEqual(chimney.faceIndices,[0,1]);
assert.equal(chimney.contacts.length,4);
assert(chimney.contacts.every(p=>Math.abs(p.z-13.25)<.05));
assert.equal(chimney.fireplace.length,7);
assert(!fit(blank())[0].fireplace);
for(let y=152;y<238;y++)image.data.fill(255,y*520+222,y*520+278);
for(let y=155;y<238;y+=12)stroke(image,222,y,277,y,180);
assert.equal(fit()[0].material,'siding');
console.log('Roof penetrations, cap, course spacing and angled fireplace checks passed.');


import assert from 'node:assert/strict';
import {project,unproject,area,validPolygon} from './dist/geometry.mjs';
import {alignRoofOutline,edgeEstimates} from './dist/roof-alignment.mjs';
import {inferAerialRoof} from './dist/aerial-roof.mjs';
import {detectRoofSections} from './dist/roof-sections.mjs';

const origin={lat:45,lng:-121},span=40;
const square=[[-8,-6],[8,-6],[8,6],[-8,6]];
const roof=[135,145,155,255],grass=[46,109,54,255];
function fixture({angle=0,reversed=false,map=square,footprint=(x,y)=>Math.abs(x)<=8&&Math.abs(y)<=6,
 height=(x,y)=>footprint(x,y)?12+Math.max(0,6-Math.abs(y)):0,
 color=(x,y)=>footprint(x,y)?roof:grass}={}){
 const s=Math.sin(angle),c=Math.cos(angle);
 const geo=([x,y])=>unproject({x:x*c-y*s,y:x*s+y*c},origin);
 function grid(photo){
  const n=span*(photo?4:2);
  const data=photo?new Uint8ClampedArray(n*n*4):new Float32Array(n*n);
  for(let i=0;i<n*n;i++){
   const u=((i%n+.5)/n-.5)*span,v=(.5-(Math.floor(i/n)+.5)/n)*span;
   const x=u*c+v*s,y=v*c-u*s;
   if(photo)data.set(color(x,y),i*4);else data[i]=height(x,y);
  }
  return {data,width:n,height:n};
 }
 const points=map.map(geo),expected=square.map(geo);
 if(reversed){points.reverse();expected.reverse();}
 return {points,expected,evidence:{origin,span,heightGrid:grid(false),photo:grid(true)}};
}
const shifted=square.map(([x,y])=>[x-.85,y+.65]);
const undersized=square.map(([x,y])=>[x*.9,y*.92]);
const east=[[-8,-6],[7,-6],[7,6],[-8,6]];
const ext=(x,y)=>Math.abs(x)<=8&&Math.abs(y)<=6||Math.abs(x)<=2.5&&y>=-8&&y< -6;

const local=ps=>ps.map(p=>project(p,origin));
function check(label,options,{lidar=true,photo=true,edges=4}={}){
 const {points,expected,evidence}=fixture(options);
 if(!lidar)evidence.heightGrid=null;
 if(!photo)evidence.photo=null;
 const before=structuredClone({points,evidence});
 const result=alignRoofOutline(points,evidence);
 assert.deepEqual({points,evidence},before,'must not mutate evidence');
 assert.ok(result,label);
 assert.equal(result.adjustedEdges,edges,label);
 assert.equal(result.usedHeight,lidar);
 assert.equal(result.usedPhoto,photo);
 assert.equal(result.points.length,points.length);
 const actual=local(result.points),wanted=local(expected);
 assert.ok(validPolygon(actual));
 for(const [i,p] of actual.entries()){
  assert.ok(Math.hypot(p.x-wanted[i].x,p.y-wanted[i].y)<.24,label+' corner '+i);
 }
 assert.ok(result.maxShift>0&&result.maxShift<=1.85);
 assert.ok(Math.abs(area(actual)-area(local(points))-result.areaChange)<.0001);
 assert.ok(inferAerialRoof(result.points,evidence),label+' no model');
 assert.equal(alignRoofOutline(result.points,evidence),null,label+' repeated adjustment');
 return result;
}
check('shifted',{map:shifted});
check('rotated and clockwise',{map:shifted,angle:.55,reversed:true});
check('lidar only',{map:shifted,angle:.35},{photo:false});
check('distinct photo only',{map:shifted},{lidar:false});
check('one erroneous edge',{map:east},{edges:1});
assert.ok(check('undersized',{map:undersized}).areaChange>0);
assert.ok(check('oversized',{map:square.map(([x,y])=>[1.09*x,1.1*y])}).areaChange<0);
check('minor foliage obscuring one station',{map:shifted,
 height:(x,y)=>Math.hypot(x-8,y)<.55?30:Math.abs(x)<=8&&Math.abs(y)<=6?13:0});

// A detected roof section keeps its returns and footprint order. Only
// the erroneous east edge of the main roof should move in this fixture.
{
 const {points,evidence}=fixture({map:east,footprint:ext});
 const detail=detectRoofSections(points,evidence);
 assert.equal(detail.sections.length,1);
 const result=alignRoofOutline(detail.points,evidence);
 assert.equal(result.adjustedEdges,1);
 assert.equal(result.points.length,8);
 assert.deepEqual(result.points.slice(1,5),detail.points.slice(1,5));
 assert.ok(inferAerialRoof(result.points,evidence));
}
function unchanged(label,options,mutate=()=>{}){
 const {points,evidence}=fixture(options);
 mutate(evidence);
 assert.equal(alignRoofOutline(points,evidence),null,label);
}
unchanged('already registered',{});
unchanged('sub-pixel jitter',{map:square.map(([x,y])=>[x+.1,y-.1]),angle:.43});
unchanged('neighbor across gap',{footprint:(x,y)=>Math.abs(y)<=6&&(Math.abs(x)<=8||x>8.5)});
unchanged('trees abutting east edge',{height:(x,y)=>Math.abs(y)<=6&&x>=-8&&x<9?(x<=8?12:35):0});
unchanged('photo conflicts with height',{map:east,color:(x,y)=>Math.abs(y)<=6&&x<=7&&x>=-8?roof:grass});
unchanged('one ambiguous photographic edge',{map:east},g=>{g.heightGrid=null;});
unchanged('interrupted east wing',{footprint:(x,y)=>Math.abs(y)<=6&&(Math.abs(x)<=8||x>8&&x<9.1&&y<0)});
unchanged('oversize coordinate shift',{map:square.map(([x,y])=>[x+4,y])});
unchanged('unreasonable area change',{map:square.map(([x,y])=>[x*.825,y*.78])});
unchanged('flat ground with roof-colored paving',{map:shifted,height:()=>0});
unchanged('missing height samples',{map:shifted,height:()=>NaN});
unchanged('uniform photo',{map:shifted,color:()=>roof},g=>{g.heightGrid=null;});
const {points,evidence}=fixture();
for(const ring of [null,[],[points[0],points[2],points[1],points[3]],points.concat(points),[{lat:NaN},...points]]){
 assert.equal(alignRoofOutline(ring,evidence),null);
}
for(const bad of [null,{}, {origin,span,heightGrid:{width:80,height:80,data:new Float32Array(20)}},
 {...evidence,origin:{lat:94,lng:0}}, {...evidence,span:NaN}]){
 assert.equal(alignRoofOutline(points,bad),null);
}
{
 const bad=fixture({map:[[-8,-6],[7.25,-6],[7.25,6],[-8,6]]});
 const hints=edgeEstimates(bad.points,1,bad.evidence);
 assert.equal(hints.length,2);
 assert.ok(hints.every(o=>Math.abs(o.feet-2.46)<.5));
 assert.deepEqual(edgeEstimates(bad.points,0,bad.evidence),[]);
 assert.deepEqual(edgeEstimates(bad.points,0,null),[]);
}
{
 // A contrasting edge with varying interior bands can suggest an optical
 // line, but must never bypass the stricter automatic alignment rules.
 const banded=fixture({map:east,color:(x,y)=>Math.abs(y)>6||Math.abs(x)>7.75?[75,65,70,255]:
  (x>5&&x<6?[173,181,192,255]:[130,137,143,255])});
 banded.evidence.heightGrid=null;
 const [candidate]=edgeEstimates(banded.points,1,banded.evidence);
 assert.ok(candidate?.visual&&candidate.feet>1.5&&candidate.feet<3.5);
 assert.equal(alignRoofOutline(banded.points,banded.evidence),null);
}
console.log('PASS roof alignment, size, rotation, projection retention, 3D compatibility, and rejection of unsupported corrections.');

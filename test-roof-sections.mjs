import assert from 'node:assert/strict';
import {project,unproject,area,validPolygon} from './dist/geometry.mjs';
import {findRoofOutline} from './dist/footprint-service.mjs';
import {detectRoofSections} from './dist/roof-sections.mjs';

// Synthetic 16 × 12 m building. South-facing projections are specified by
// their start and end distances along the wall from its southwest corner.
const origin={lat:45,lng:0},span=40;
const roof=[165,170,180,255],grass=[58,112,44,255],foliage=[30,100,50,255];
const middle=[[5.5,10.5]],end=[[0,5]],pair=[[1,6],[10,15]];
function scene(runs=[],{degrees=0,reversed=false,gap=0,halo=0,depth=2,kind='roof',mode='both',
 mainHeight=14,extraHeight=11,extraColor=roof}={}){
 const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const points=[[-8,-6],[8,-6],[8,6],[-8,6]].map(([x,y])=>unproject({x:c*x-s*y,y:s*x+c*y},origin));
 if(reversed)points.reverse();
 function grid(photo){
  // North up. Match the planner's separate 0.5 m and 0.25 m sample grids.
  const n=span*(photo?4:2),data=photo?new Uint8ClampedArray(n*n*4):new Float32Array(n*n);
  for(let i=0;i<n*n;i++){
   const u=((i%n+.5)/n-.5)*span,v=(.5-(Math.floor(i/n)+.5)/n)*span;
   const x=u*c+v*s,y=v*c-u*s;
   const main=Math.abs(x)<=8+halo&&Math.abs(y)<=6+halo;
   const extra=y< -6-gap&&runs.some(([left,right,d=depth])=>x+8>=left&&x+8<right&&y>=-6-gap-d);
   const height=main?mainHeight:!extra?0:kind==='tree'?35:kind==='paving'?0:extraHeight;
   const color=main?roof:!extra?grass:kind==='tree'?foliage:extraColor;
   if(photo)data.set(color,4*i);
   else data[i]=height;
  }
  return {width:n,height:n,data};
 }
 return {points,evidence:{origin,span,heightGrid:mode==='photo'?null:grid(false),photo:mode==='height'?null:grid(true)}};
}

const local=points=>points.map(p=>project(p,origin));
function detected(label,runs,options={}){
 const {points,evidence}=scene(runs,options),before=structuredClone(points);
 const result=detectRoofSections(points,evidence);
 assert.deepEqual(points,before,label+' mutated input');
 assert.ok(result,label+' missing');
 assert.equal(result.sections.length,runs.length,label+' section count');
 const shape=local(result.points);
 assert.ok(validPolygon(shape),label+' invalid merged outline');
 assert.ok(Math.abs(area(shape)-192-result.addedArea)<.1,label+' reported area');
 assert.ok(Math.abs(result.addedArea-10*runs.length)<3*runs.length,label+' area tolerance');
 const expected=options.reversed?runs.map(([l,r])=>[16-r,16-l]).reverse():runs;
 const ordered=[...result.sections].sort((a,b)=>a.start-b.start);
 for(const [i,section] of ordered.entries()){
  const [l,r]=expected[i];
  assert.equal(section.edge,options.reversed?2:0,label+' edge');
  assert.ok(Math.abs(section.start-l)<.65&&Math.abs(section.end-r)<.65,label+' attachment');
  assert.ok(Math.abs(section.depth-2)<.5,label+' depth');
  assert.ok(validPolygon(local(section.points)),label+' invalid projection');
 }
}
detected('middle',middle);
detected('endpoint',end);
detected('rotated endpoint',end,{degrees:32,reversed:true});
detected('two projections',pair);
for(const reversed of [false,true]){
 const fixture=scene([[3,8],[8,13,3.5]],{reversed});
 const steps=detectRoofSections(fixture.points,fixture.evidence);
 assert.equal(steps?.sections.length,2,'two adjacent steps');
 assert.ok(validPolygon(local(steps.points)));
 assert.ok(Math.abs(steps.addedArea-27.5)<3);
}
detected('height only',middle,{mode:'height'});
detected('strong contrast only',middle,{mode:'photo'});
const metal=[68,86,104,255];
detected('different roof material',middle,{extraColor:metal});
detected('low canopy on taller wall',middle,{mainHeight:24,extraHeight:8,extraColor:metal});

// Compact 2 x 1 m projections need two matching sensors. A single grid
// alone cannot safely distinguish these from eaves, foliage or paving.
const small=[[7,9,1]];
for(const degrees of [0,11,25,33,47,58,71,86,90])for(const reversed of [false,true]){
 const f=scene(small,{degrees,reversed});
 const result=detectRoofSections(f.points,f.evidence);
 assert.equal(result?.sections.length,1,'compact projection at '+degrees+'°');
 const [s]=result.sections;
 assert.equal(s.edge,reversed?2:0);
 assert.ok(Math.abs(s.start-7)<.55&&Math.abs(s.end-9)<.55);
 assert.ok(Math.abs(s.depth-1)<.3&&Math.abs(result.addedArea-2)<.55);
 assert.ok(validPolygon(local(result.points)));
 for(const options of [{mode:'height'},{mode:'photo'},{kind:'paving'},{kind:'tree'},
  {extraColor:foliage},{gap:.5},{extraHeight:4.5}]){
  const negative=scene(small,{degrees,reversed,...options});
  assert.equal(detectRoofSections(negative.points,negative.evidence),null,
   'compact false positive '+degrees+'° '+JSON.stringify(options));
 }
}
for(const [runs,photoRuns] of [[small,[[7,9,2.5]]],[middle,[[5.5,10.5,4.5]]],[small,[[0,16,1]]]]){
 const f=scene(runs);
 f.evidence.photo=scene(photoRuns).evidence.photo;
 assert.equal(detectRoofSections(f.points,f.evidence),null,'mismatched sensor boundaries');
}
{
 const f=scene(middle);
 f.evidence.heightGrid.data.fill(NaN);
 assert.equal(detectRoofSections(f.points,f.evidence)?.sections.length,1,'missing lidar tile');
 f.evidence.heightGrid.data.fill(0);
 assert.equal(detectRoofSections(f.points,f.evidence),null,'lidar contradicts photo');
}

for(const [label,runs,options] of [
 ['no projection',[]],['neighbor across a gap',middle,{gap:1}],
 ['uniform eave offset',[],{halo:1.5}],['trees',middle,{kind:'tree'}],
 ['roof-colored paving',middle,{kind:'paving'}],['small eave',middle,{depth:.5}]
]){
 const {points,evidence}=scene(runs,options);
 assert.equal(detectRoofSections(points,evidence),null,label);
}
const {points,evidence}=scene(middle);
assert.equal(detectRoofSections([],evidence),null);
assert.equal(detectRoofSections(points,null),null);
assert.equal(detectRoofSections(points,{origin,span}),null);
evidence.heightGrid.data.fill(NaN);
evidence.photo.data.fill(0);
assert.equal(detectRoofSections(points,evidence),null);

// A failed detail service must not hide a sound footprint. Cancellation
// must never allow the old building to replace a subsequent selection.
const good=scene(middle),pick=()=>({inside:true,points:good.points}),request=async()=>({});
const found=await findRoofOutline(origin,pick,{request,evidence:async()=>({...good.evidence,imagery:'osip'})});
assert.equal(found.hit.sections.length,1);
assert.equal(found.hit.detailSource,'DOGAMI lidar + OSIP');
assert.deepEqual(found.hit.originalPoints,good.points);
assert.deepEqual(found.hit.points,detectRoofSections(good.points,good.evidence).points);
const offline=await findRoofOutline(origin,pick,{request,evidence:async()=>{throw Error('Offline')}});
assert.deepEqual(offline.hit,pick());
const cancel=new AbortController();
await assert.rejects(findRoofOutline(origin,pick,{request,signal:cancel.signal,evidence:async()=>{
 cancel.abort();return good.evidence;
}}),{name:'AbortError'});

// A canopy in the southwest recess touches two walls. It must shorten
// both returns and count only once even when both scans see the square.
const recess=[[-2,-6],[8,-6],[8,6],[-8,6],[-8,0],[-2,0]].map(([x,y])=>unproject({x,y},origin));
for(const width of [2,3.5]){
 const {evidence:frame}=scene();
 for(const grid of [frame.heightGrid,frame.photo]){
  const {width:n,data}=grid;
  for(let i=0;i<n*n;i++){
   const x=((i%n+.5)/n-.5)*span,y=(.5-(Math.floor(i/n)+.5)/n)*span;
   if(x< -8||x>=-2||y< -6||y>=0)continue;
   const canopy=x>=-2-width&&y>=-3.5;
   if(grid===frame.photo)data.set(canopy?roof:grass,i*4);
   else data[i]=canopy?11:0;
  }
 }
 const result=detectRoofSections(recess,frame);
 assert.ok(result,'missing concave projection '+width);
 assert.equal(result.sections.length,1,'duplicated corner canopy');
 const outline=local(result.points),added=area(outline)-area(local(recess));
 assert.ok(validPolygon(outline));
 assert.ok(Math.abs(added-width*3.5)<1.5,'incorrect corner area');
 assert.ok(Math.abs(result.addedArea-added)<.1);
 assert.ok(Math.abs(area(local(result.sections[0].points))-added)<.1);
}
console.log('Roof section geometry, winding, raster evidence, gaps and false positive checks passed.');

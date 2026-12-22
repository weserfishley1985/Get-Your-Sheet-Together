import assert from 'node:assert/strict';
import {revitRoofs} from './share/native/rvt-roofs.mjs';

const near=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,a+' vs '+b);
const area=faces=>faces.reduce((sum,{points})=>sum+points.reduce((n,a,i)=>{
  const b=points[(i+1)%points.length];
  return n+(a.x*b.y-b.x*a.y)/2;
},0),0);
const roof=(solid_shape,extra={})=>({ifc_type:'IFCROOF',location_feet:[30,50,10],solid_shape,...extra});
const read=(shape,extra={})=>revitRoofs({entities:[roof(shape,extra)]});
const rectangle={Rectangle:{width_feet:10,depth_feet:5}};
const placed=(profile,options={})=>({PlacedExtrusion:{origin_feet:[0,0,0],axis:[0,0,1],
  ref_direction:[1,0,0],depth_feet:.5,profile,...options}});
const cap=placed(rectangle,{origin_feet:[2,3,4],axis:[0,-.6,.8]});
const sloped=read(cap,{rotation_radians:Math.PI/2});
assert.equal(sloped.partial,false,sloped.notes.join(' '));
near(area(sloped.faces),40);
for(const point of sloped.faces[0].points){
  near(Math.abs(point.x-27.3),2);
  near(Math.abs(point.y-52),5);
  near(point.z,14.4-.75*(point.x-27.3));
}
const inverted=read(placed(rectangle,{axis:[0,0,-1]}));
near(area(inverted.faces),50);
assert.ok(inverted.faces[0].points.every(p=>p.z===10));

// A vertical cross section swept 30 feet creates two 6/12 sides. Its
// bottom, fascia and vertical caps must not appear in the takeoff.
const gable=placed({ArbitraryClosed:{points:[[0,0],[16,0],[16,.5],[8,4.5],[0,.5]]}},
  {axis:[0,-1,0],depth_feet:30});
const swept=read(gable);
assert.equal(swept.faces.length,2,swept.notes.join(' '));
near(area(swept.faces),480);
for(const {points} of swept.faces){
  assert.equal(points.length,4);
  assert.equal(points.filter(p=>p.z===14.5&&p.x===38).length,2);
  assert.equal(points.filter(p=>p.z===10.5).length,2);
}

const indexed=points=>({points,segments:points.map((_,i)=>({Line:[i,(i+1)%points.length]}))});
const profile={IndexedPolyCurveWithVoids:{
  outer:indexed([[0,0],[16,0],[16,10],[0,10]]),voids:[indexed([[2,3],[4,3],[4,7],[2,7]])]}};
const punched=read(placed(profile,{axis:[0,-.6,.8]}));
assert.equal(punched.partial,true);
assert.equal(punched.faces.length,4,punched.notes.join(' '));
near(area(punched.faces),152*.8);
assert.equal(punched.faces.flatMap(f=>f.edgeKinds).filter(k=>k==='void').length,4);
const slab={ExtrudedArea:{width_feet:16,depth_feet:10,height_feet:.4,
  profile_override:{IndexedPolyCurve:profile.IndexedPolyCurveWithVoids.outer}}};
near(area(read(slab).faces),160);

// Two disjoint local solids and a repeated map reference with independent
// element placement. Overlapping assemblies and ambiguous origins are refused.
const adjacent=placed(rectangle,{origin_feet:[10,0,0]}),plain=placed(rectangle);
for(const pair of [{Compound:[plain,adjacent]},{BooleanResult:{op:'Union',operand_a:plain,operand_b:adjacent}}]){
  const multi=read(pair);
  assert.equal(multi.faces.length,2,multi.notes.join(' '));
  near(area(multi.faces),100);
}
const mapped=origin_feet=>revitRoofs({entities:[
  roof(undefined,{representation_map_index:0}),
  roof(undefined,{representation_map_index:0,location_feet:[50,40,10]})],
  representation_maps:[{shape:plain,origin_feet}]});
const instances=mapped([0,0,0]);
near(area(instances.faces),100);
assert.deepEqual(instances.faces.map(f=>Math.min(...f.points.map(p=>p.x))),[25,45]);
assert.equal(mapped([1,0,0]).faces.length,0);

// Both a complete circle and a three-point semicircle have curved trim.
const circle=read(placed({Circle:{radius_feet:5}}));
assert.equal(circle.partial,true);
assert.match(circle.notes.join(' '),/1\/32 inch/);
near(area(circle.faces),25*Math.PI,.06);
for(const p of circle.faces[0].points)near(Math.hypot(p.x-30,p.y-50),5);
for(const y of [-5,5]){
  const half=read(placed({IndexedPolyCurve:{points:[[-5,0],[0,y],[5,0]],segments:[{Arc:[0,1,2]},{Line:[2,0]}]}}));
  assert.equal(half.partial,true);
  near(area(half.faces),25*Math.PI/2,.03);
  assert.ok(half.faces[0].points.some(p=>p.y===50+y));
}
const invalid=[
  {Compound:[plain,plain]},
  {Compound:[plain,placed(rectangle,{origin_feet:[0,0,1]})]},
  {Compound:[plain,placed(rectangle,{origin_feet:[5,1,1]})]},
  {BooleanResult:{op:'Difference',operand_a:plain,operand_b:adjacent}},
  {ExtrudedArea:{width_feet:10,depth_feet:5,height_feet:8}},
  placed(rectangle,{axis:[0,0,0]}),placed(rectangle,{axis:[1,0,1]}),
  placed(rectangle,{axis:[0,.95,.1]}),placed(rectangle,{depth_feet:0}),
  placed({IndexedPolyCurve:{points:[[0,0],[1,1],[2,2]],segments:[{Arc:[0,1,2]},{Line:[2,0]}]}}),
  placed({IndexedPolyCurve:{points:[[0,0],[1,1],[1,0]],segments:[{Line:[0,1]},{Line:[2,0]}]}}),
  placed({IndexedPolyCurve:{points:[[0,0],[1,1],[1,0]],segments:[{Line:[0,1]},{Line:[1,2]}]}})
];
for(const solid of invalid){
  const result=read(solid);
  assert.equal(result.partial,true,JSON.stringify(solid));
  assert.equal(result.faces.length,0);
}
assert.equal(revitRoofs({entities:[roof(plain,{ifc_type:'IFCCOVERING',predefined_type:'CEILING'}),
  roof(plain,{ifc_type:'IFCSLAB',predefined_type:'FLOOR'})]}).faces.length,0);
console.log('Revit inclined caps, swept gables, indexed profiles, curves, unions and mapped roofs passed.');

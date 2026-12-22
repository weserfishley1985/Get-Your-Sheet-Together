import assert from 'node:assert/strict';
import {revitRoofs,dwgRoofPlanes} from './share/native/rvt-roofs.mjs';

const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<=tol,a+' vs '+b);
const area=faces=>faces.reduce((sum,{points})=>{
  const n=points.reduce((total,p,i)=>{
    const q=points[(i+1)%points.length];
    return total+(p.x*q.y-p.y*q.x)/2;
  },0);
  assert.ok(n>0);
  return sum+n;
},0);
const roof=(solid_shape,rotation_radians=0)=>revitRoofs({entities:[
  {ifc_type:'IFCROOF',type_guid:'90',location_feet:[24,30,12],solid_shape,rotation_radians}
]});
const shape=(profile,x=0,y=0,z=0,h=.5,axis=[0,0,1])=>({PlacedExtrusion:{
  origin_feet:[x,y,z],axis,ref_direction:[1,0,0],profile,depth_feet:h}});
const rect=(width_feet,depth_feet,...rest)=>shape({Rectangle:{width_feet,depth_feet}},...rest);
const bool=(op,operand_a,operand_b)=>({BooleanResult:{op,operand_a,operand_b}});
const cut=(a,b)=>bool('Difference',a,b);
const join=(a,b)=>bool('Union',a,b);
const clip=(a,b)=>bool('Intersection',a,b);
const size=(model,n,rotation=0)=>{
  const result=roof(model,rotation);
  assert.ok(result.faces.length,result.notes.join(' '));
  near(area(result.faces),n);
  return result;
};
const reject=model=>{
  const result=roof(model);
  assert.equal(result.faces.length,0,result.notes.join(' '));
  assert.equal(result.partial,true);
};
const kinds=(faces,kind)=>faces.flatMap(f=>f.edgeKinds).filter(k=>k===kind).length;
const slab=rect(10,5),offset=rect(10,5,5,1);
for(const rotation of [0,.731]){
  const compound=size({Compound:[slab,offset]},80,rotation);
  assert.equal(compound.faces.length,1);
  assert.equal(compound.partial,true);
  assert.equal(compound.faces[0].points.length,8);
  size(join(slab,offset),80,rotation);
  size(cut(slab,offset),30,rotation);
  size(clip(slab,offset),20,rotation);
  size(join(slab,rect(10,5,4)),70,rotation);
  size(clip(slab,rect(10,5,4)),30,rotation);
  size(join(slab,slab),50,rotation);
  size(clip(slab,slab),50,rotation);
  const split=size(cut(slab,rect(2,8)),40,rotation);
  assert.equal(split.faces.length,2);
}
const punched=size(cut(slab,rect(2,2,1,0,-1,4)),46);
for(const result of [clip(slab,rect(2,2,1,0,-.5,.75)),clip(rect(2,2,1,0,-.5,.75),slab)]){
  const overlap=size(result,4);
  assert.ok(overlap.faces[0].points.every(p=>p.z===12.25));
}
assert.equal(punched.faces.length,4);
assert.equal(kinds(punched.faces,'void'),4);
assert.equal(kinds(punched.faces,'join'),8);
const two=size(cut(cut(slab,rect(2,2,-2)),rect(2,2,2)),42);
assert.equal(kinds(two.faces,'void'),8);
size(cut(slab,join(rect(2,2,-2),rect(2,2,2))),42);
size(cut(join(slab,offset),rect(2,2,5,0)),76);
size(cut(slab,{ExtrudedArea:{width_feet:2,depth_feet:2,height_feet:1}}),46);

// Shaft through a pitched slab. A cutter normal to the slope must move
// to the roof plane before projection, preserving the true opening width.
const n=[0,-.6,.8],pitched=rect(10,10,0,0,0,.5,n);
const shaft=size(cut(pitched,rect(2,2,0,0,-6,12)),76);
size(clip(rect(2,2,0,0,-6,12),pitched),4);
assert.equal(kinds(shaft.faces,'void'),4);
for(const face of shaft.faces)for(const p of face.points)near(p.z,12+.75*(p.y-30)+.625);
const parallel=size(cut(pitched,rect(2,2,0,.6,-.8,4,n)),80-3.2);
for(const face of parallel.faces)face.edgeKinds.forEach((kind,i)=>{
  if(kind==='void')near(Math.abs(face.points[i].y-29.7),.8);
});
const bored=roof(cut(slab,shape({Circle:{radius_feet:1}},0,0,-1,3)));
near(area(bored.faces),50-Math.PI,.015);
assert.equal(bored.partial,true);
assert.ok(kinds(bored.faces,'void')>16);
const ring=size(shape({RectangleHollow:{overall_width_feet:8,overall_depth_feet:6,wall_thickness_feet:1}}),24);
assert.equal(kinds(ring.faces,'void'),4);
const annulus=roof(shape({CircleHollow:{radius_feet:3,wall_thickness_feet:1}}));
near(area(annulus.faces),5*Math.PI,.04);
assert.equal(annulus.partial,true);
reject(shape({CircleHollow:{radius_feet:3,wall_thickness_feet:4}}));

reject(cut(slab,slab));
reject(cut(slab,rect(2,2,0,0,.1,1)));
reject(cut(pitched,rect(2,2,0,0,-1,1)));
reject(join(slab,rect(6,3,1,0,1)));
reject(clip(slab,rect(2,2,12)));
reject({Compound:[slab,slab]});
reject({Compound:[slab,rect(10,5,5,1,1)]});

// A DWG with a skylight must not merge the divided surfaces into one solid.
const loop=coords=>coords.map(([x,y])=>({x,y,z:8+.5*y}));
const points=loop([[0,0],[10,0],[10,5],[0,5]]);
const hole=loop([[2,1],[2,3],[4,3],[4,1]]);
const face={points,holes:[hole],source:'DWG test',layer:'A-ROOF'};
const faces=dwgRoofPlanes([face]);
near(area(faces),46);
assert.equal(kinds(faces,'void'),4);
assert.equal(kinds(faces,'join'),8);
assert.equal(kinds(dwgRoofPlanes(faces),'void'),4);
assert.ok(faces.every(f=>f.source===face.source&&f.layer===face.layer&&!f.holes));
assert.throws(()=>dwgRoofPlanes([{...face,holes:[hole.map(p=>({...p,z:p.z+1}))]}]));
assert.throws(()=>dwgRoofPlanes([{...face,holes:[loop([[9,1],[9,4],[12,3]])]}]));
console.log('Native Revit solid operations, through-cuts, roof contours and DWG opening seams passed.');

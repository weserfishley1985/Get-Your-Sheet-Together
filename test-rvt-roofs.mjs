import assert from 'node:assert/strict';
import {revitRoofs} from './share/native/rvt-roofs.mjs';

const mesh=(vertices_feet,triangles)=>({vertices_feet,triangles});
const element=(shape,extra={})=>({
  type_guid:'325',ifc_type:'IFCROOF',location_feet:[34,68,14],solid_shape:shape,...extra
});
const read=(...entities)=>revitRoofs({entities});
const area=points=>points.reduce((area,a,i)=>{
  const b=points[(i+1)%points.length];
  return area+(a.x*b.y-b.x*a.y)/2;
},0);
const near=(n,value)=>assert.ok(Math.abs(n-value)<1e-7,n+' / '+value);

// Separate vertices for each triangle, an extra point on one ridge edge,
// vertical fascia and downward-facing underside of a gable.
const a=[0,0,0],b=[20,0,0],c=[20,8,4],d=[0,8,4],e=[20,16,0],f=[0,16,0],m=[10,8,4];
const triangles=[[a,b,c],[a,c,m],[a,m,d],[d,c,e],[d,e,f],
  [[0,0,-1],[20,0,-1],b],[a,b,[0,0,-1]].reverse(),[[0,0,-1],[0,16,-1],[20,0,-1]]];
const gable=element({FacetedBrep:mesh(triangles.flat(),triangles.map((_,i)=>[3*i,3*i+1,3*i+2]))});
const output=read(gable);
assert.equal(output.partial,false);
assert.equal(output.faces.length,2);
for(const {points,source} of output.faces) {
  assert.equal(points.length,4);
  near(area(points),160);
  assert.equal(source,'Revit roof 325');
  assert.deepEqual(points.filter(p=>p.z===18).map(p=>p.x).sort(),[34,54]);
  assert.ok(points.filter(p=>p.z===18).every(p=>p.y===76));
}

// Rotated concave perimeter in local feet. No fill across the missing corner.
const flat=mesh([[0,0,1],[8,0,1],[8,3,1],[4,3,1],[4,6,1],[0,6,1]],[[0,1,2],[0,2,3],[0,3,4],[0,4,5]]);
const slab=element({TriangulatedFaceSet:flat},{ifc_type:'IFCSLAB',predefined_type:'ROOF',rotation_radians:Math.PI/2});
const shape=read(slab).faces[0].points;
assert.equal(shape.length,6);
near(area(shape),36);
near(Math.min(...shape.map(p=>p.x)),28);
near(Math.max(...shape.map(p=>p.y)),76);
assert.ok(shape.every(p=>p.z===15));
assert.equal(read({...slab,predefined_type:'FLOOR'}).faces.length,0);
assert.match(read().notes[0],/No roof/);

const props=(name,value)=>({properties:[{name,value:{value}}]});
const box=element(undefined,{extrusion:{height_feet:.5,profile_override:{ArbitraryClosed:{points:[[0,0],[0,7],[8,7],[8,0],[0,0]]}}},
  property_set:props('ProfileResolved',true),material_layer_set_index:0});
assert.equal(read(box).faces.length,0);
const layered=h=>revitRoofs({entities:[box],material_layer_sets:[{layers:[{thickness_feet:h}]}]});
assert.equal(layered(2).faces.length,0);
const top=layered(.5).faces[0].points;
near(area(top),56);
assert.ok(top.every(p=>p.z===14.5));

const ring=mesh([[0,0,0],[8,0,0],[8,8,0],[0,8,0],[2,2,0],[6,2,0],[6,6,0],[2,6,0]],
  [[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]]);
const invalid=[
  mesh([a,b,c],[[0,1,5]]),
  mesh([a,b,[8,2,20]],[[0,1,2]]),
  mesh([a,b,c],[[0,1,2],[0,1,2]]),
  mesh([a,b,c],[[2,1,0]]),
  mesh([a,b,[1,2,NaN]],[[0,1,2]]),
  mesh([a,b,c,[0,0,1],[20,0,1],[20,8,5]],[[0,1,2],[3,4,5]]),
  ring
];
for(const item of invalid) {
  const result=read(gable,element({TriangulatedFaceSet:item}));
  assert.equal(result.faces.length,2);
  assert.equal(result.partial,true);
  assert.match(result.notes[0],/omitted/);
}
assert.equal(read({...gable,property_set:props('ProfileVoidCount',1)}).partial,true);
assert.equal(read({...gable,location_feet:null}).partial,true);
console.log('Revit roof surfaces, placements, coplanar merging, unsupported shapes and review checks passed.');

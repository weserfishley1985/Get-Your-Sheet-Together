import assert from 'node:assert/strict';
import {revitRoofs,splitRoofEdges} from './share/native/rvt-roofs.mjs';
import {analyzeRevit} from './dist/revit-project.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b);
const projectedArea=faces=>faces.reduce((sum,{points})=>{
  const area=points.reduce((n,p,i)=>{
    const q=points[(i+1)%points.length];
    return n+(p.x*q.y-p.y*q.x)/2;
  },0);
  assert.ok(area>0);
  return sum+area;
},0);
const length=(faces,kind)=>faces.reduce((sum,{points,edgeKinds})=>sum+points.reduce((n,p,i)=>{
  const q=points[(i+1)%points.length];
  return n+(edgeKinds[i]===kind?Math.hypot(p.x-q.x,p.y-q.y):0);
},0),0);
const prop=(name,value)=>({properties:[{name,value:{value}}]});
function classify(faces){
  const ring=[{x:30,y:60},{x:38,y:60},{x:38,y:68},{x:30,y:68}];
  const analysis=analyzeRevit({ring,faces,openings:[],height:10,notes:[],reviewOnly:true},'skylight.rvt');
  assert.ok(analysis.ready,analysis.notes.join(' '));
  return analysis.ready.revit.faces.flatMap(f=>f.edges);
}
function roof(vertices_feet,triangles,n=0){
  return {ifc_type:'IFCROOF',type_guid:'77',location_feet:[30,60,10],
    solid_shape:{TriangulatedFaceSet:{vertices_feet,triangles}},
    property_set:prop('ProfileVoidCount',n)};
}

// A 4 by 4 skylight cut in an 8 by 8 roof. An undeclared missing patch
// remains an invalid mesh. A confirmed hole has a flashing perimeter
// and the artificial partition lines have equal opposite boundaries.
const ring=[[0,0],[8,0],[8,8],[0,8],[2,2],[6,2],[6,6],[2,6]];
const triangles=[[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
for(const slope of [0,.5]){
  const top=roof(ring.map(([x,y])=>[x,y,slope*y]),triangles,1);
  for(const rotation_radians of [0,.448]){
    const {faces,partial,notes}=revitRoofs({entities:[{...top,rotation_radians}]});
    assert.equal(faces.length,4,notes.join(' '));
    assert.equal(partial,true);
    near(projectedArea(faces),48);
    near(length(faces,'void'),16);
    near(length(faces,'join'),16);
    near(length(faces,''),32);
    if(!rotation_radians&&slope){
      const kinds=classify(faces);
      assert.equal(kinds.filter(k=>k==='Unlabeled').length,8);
      assert.equal(kinds.filter(k=>k==='Flashing').length,7); // 4 opening sides and 3 high edges
      assert.ok(kinds.every(k=>!['Hip','Valley','Ridge'].includes(k)));
    }
    for(const f of faces)for(const p of f.points)
      near(p.z,10+slope*((p.y-60)*Math.cos(rotation_radians)-(p.x-30)*Math.sin(rotation_radians)));
  }
  for(const count of [0,2])assert.equal(revitRoofs({entities:[{...top,
    property_set:prop('ProfileVoidCount',count)}]}).faces.length,0);
}

// A void across a ridge appears only in the combined outer contour.
const xs=[0,2,6,8],ys=[0,2,4,6,8],mesh=[],indices=[];
for(const y of ys)for(const x of xs)mesh.push([x,y,4-Math.abs(4-y)]);
for(let i=0;i<4;i++)for(let j=0;j<3;j++){
  if(j===1&&(i===1||i===2))continue;
  const k=i*4+j;
  indices.push([k,k+1,k+5],[k,k+5,k+4]);
}
const ridge=revitRoofs({entities:[roof(mesh,indices,1)]});
assert.equal(revitRoofs({entities:[roof(mesh,indices,0)]}).faces.length,0);
assert.equal(ridge.faces.length,2,ridge.notes.join(' '));
near(projectedArea(ridge.faces),48);
near(length(ridge.faces,'void'),16);
near(length(ridge.faces,'join'),0);
const classified=classify(ridge.faces);
assert.equal(classified.filter(k=>k==='Ridge').length,4);
assert.equal(classified.filter(k=>k==='Flashing').length,6);

// Material layer confirmation is required for an extruded flat profile.
const flat=voids=>revitRoofs({entities:[{ifc_type:'IFCROOF',location_feet:[20,30,24],
  rotation_radians:.39,material_layer_set_index:0,property_set:prop('ProfileResolved',true),
  extrusion:{height_feet:.75,profile_override:{ArbitraryWithVoids:{
    points:[[0,0],[0,10],[20,10],[20,0],[0,0]],voids}}}}],
  material_layer_sets:[{layers:[{thickness_feet:.5},{thickness_feet:.25}]}]});
const opening=[[2,3],[6,3],[6,7],[2,7]];
const profile=flat([opening,[[9,5],[11,7],[13,5],[11,3]]]);
assert.ok(profile.partial);
near(projectedArea(profile.faces),200-16-8);
near(length(profile.faces,'void'),16+8*Math.SQRT2);
assert.ok(profile.faces.every(f=>f.points.every(p=>p.z===24.75)));
for(const bad of [[[3,4],[4,4],[4,5]],[[18,3],[21,3],[18,6]],[[6,6],[8,6],[8,8]]])
  assert.equal(flat([opening,bad]).faces.length,0);

// An elevated canopy does not split a sloping edge underneath it.
const long={points:[{x:0,y:0,z:0},{x:10,y:0,z:5},{x:4,y:8,z:2}],edgeKinds:['void','','']};
const short={points:[{x:6,y:0,z:3},{x:7,y:0,z:8},{x:10,y:-1,z:5}]};
const aligned=splitRoofEdges([long,short]);
assert.deepEqual(aligned[0].points.map(p=>p.x),[0,6,10,4]);
assert.deepEqual(aligned[0].edgeKinds,['void','void','','']);
assert.equal(long.points.length,3);
const dwg=splitRoofEdges([long,short].map(({points})=>({points:points.map(({x,y})=>({x,y}))})));
assert.deepEqual(dwg[0].points.map(p=>p.x),[0,6,7,10,4]);
assert.throws(()=>splitRoofEdges([{points:Array(301).fill({x:0,y:0})}]));

// A curved canopy's ten measured facets stay separate and need review.
const barrel=[],strips=[];
for(let i=0;i<=10;i++){
  const z=10-(i-5)**2/10;
  barrel.push([i,0,z],[i,8,z]);
  const k=i*2;
  if(i<10)strips.push([k,k+2,k+3],[k,k+3,k+1]);
}
const curved=revitRoofs({entities:[roof(barrel,strips)]});
assert.equal(curved.faces.length,10);
assert.equal(curved.partial,true);
near(projectedArea(curved.faces),80);
assert.match(curved.notes.join(' '),/facets/);

// A slab referenced twice through two distinct relationships is counted
// only once, and an explicit floor never becomes a roof.
const slab={...roof([[0,0,1],[5,0,1],[5,5,1],[0,5,1]],[[0,1,2],[0,2,3]]),
  ifc_type:'IFCSLAB',predefined_type:'NOTDEFINED'};
const grouped=revitRoofs({entities:[{ifc_type:'IFCROOF'},slab,{...slab,location_feet:[35,60,10]},
  {...slab,predefined_type:'FLOOR'},{kind:'Aggregate',whole:0,parts:[1,3]}],body_pieces:new Map([[0,[1,2]]])});
assert.equal(grouped.faces.length,2);
near(projectedArea(grouped.faces),50);
console.log('Revit openings, grouped bodies, measured curves and shared 2D/3D edge splits passed.');

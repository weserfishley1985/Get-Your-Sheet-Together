import assert from 'node:assert/strict';
import {measuredWall} from './share/native/rvt-context.mjs?v=4';
import {readRevit} from './share/native/rvt-reader.mjs?v=4';
import {combineRevit,exteriorSource} from './share/native/rvt-set.mjs';
import {analyzeRevit,buildRevitProject} from './dist/revit-project.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
const near=(v,n)=>assert.ok(Math.abs(v-n)<1e-6,v+' differs from '+n);
const wall=(solid_shape,extra={})=>({ifc_type:'IFCWALL',name:'Exterior',location_feet:[0,0,0],solid_shape,...extra});
const swept=(profile,extra={})=>({PlacedExtrusion:{origin_feet:[0,.25,0],axis:[0,-1,0],
  ref_direction:[1,0,0],depth_feet:.5,profile,...extra}});
const points=[[0,0],[20,0],[20,10],[0,10]];
const profile={ArbitraryWithVoids:{points,voids:[[[5,3],[8,3],[8,7],[5,7]]]}};
const side=wall(swept(profile));
const w=measuredWall(side);
near(w.extrusion.width_feet,20);
near(w.location_feet[1],0);near(w.wallCuts[0].station,-3.5);
const plain=(x,y,w,d)=>wall(undefined,{location_feet:[x,y,0],extrusion:{width_feet:w,depth_feet:d,height_feet:10}});
const model={entities:[side,plain(20,6,.5,12),plain(10,12,20,.5),plain(0,6,.5,12),
  {ifc_type:'IFCWINDOW',location_feet:[6.5,0,0],host_element_index:0},
  {ifc_type:'IFCWINDOW',location_feet:[20,5,0],host_element_index:1}],
  opening_cuts:new Map([[5,{x_dim_feet:.5,y_dim_feet:2,centre_feet:[0,0],z_range_feet:[2,4]}]])};
const packet=readRevit(model,{input:{revit_version:2025}},{faces:[],notes:[]});
assert.equal(packet.ring.length,4);
assert.deepEqual(packet.openings.map(e=>[e.width,e.sill,e.height]),[[3,3,4],[2,2,4]]);
assert.match(packet.openings[0].source,/wall cut/);
const gable=wall(swept({ArbitraryClosed:{points:[[0,0],[20,0],[20,10],[10,15],[0,10]]}}));
assert.equal(measuredWall(gable).wallVariable,true);
near(measuredWall(gable).extrusion.height_feet,15);
const positions=[[0,-.25],[20,-.25],[20,.2],[19.9,.2],[19.9,.25],[0,.25]];
const shape={ExtrudedArea:{profile_override:{IndexedPolyCurve:{points:positions,
  segments:positions.map((_,i)=>({Line:[i,(i+1)%positions.length]}))}},height_feet:9}};
const mapped=wall(undefined,{representation_map_index:0,location_feet:[5,7,3],rotation_radians:Math.PI/2});
const mw=measuredWall(mapped,{representation_maps:[{shape,origin_feet:[0,0,0]}]});
near(mw.location_feet[0],5);near(mw.location_feet[1],17);near(mw.rotation_radians,Math.PI/2);
assert.equal(measuredWall(mapped,{representation_maps:[{shape,origin_feet:[2,0,0]}]}).wallUnsupported,true);
const vertices_feet=[-.25,.25].flatMap(y=>points.map(([x,z])=>[x,y,z]));
const triangles=[[0,1,2],[0,2,3],[4,6,5],[4,7,6],[0,5,1],[0,4,5],[1,6,2],[1,5,6],
  [2,7,3],[2,6,7],[3,4,0],[3,7,4]];
for(const type of ['TriangulatedFaceSet','FacetedBrep']){
  const result=measuredWall(wall({[type]:{vertices_feet,triangles}},{rotation_radians:Math.PI/6}));
  near(result.extrusion.width_feet,20);near(result.location_feet[0],Math.sqrt(75));
  near(result.extrusion.depth_feet,.5);near(result.extrusion.height_feet,10);
  assert.equal(measuredWall(wall({[type]:{vertices_feet,triangles:triangles.slice(1)}})).wallUnsupported,true);
}
assert.equal(measuredWall(wall(swept({ArbitraryClosed:{points}},{axis:[.5,0,0]}))).wallUnsupported,true);
const arcProfile={IndexedPolyCurve:{points:[[10.25,0],[0,10.25],[-10.25,0],[-9.75,0],[0,9.75],[9.75,0]],
  segments:[{Arc:[0,1,2]},{Line:[2,3]},{Arc:[3,4,5]},{Line:[5,0]}]}};
const arc=wall(swept(arcProfile,{origin_feet:[10,12,0],axis:[0,0,1],depth_feet:10}));
const curve=measuredWall(arc);
near(curve.extrusion.depth_feet,.5);
assert.ok(curve.wallCurve.length>12);
const arch=readRevit({entities:[plain(10,0,20,.5),plain(20,6,.5,12),arc,plain(0,6,.5,12)]},
  {input:{revit_version:2025}},{faces:[],notes:[]});
assert.ok(arch.ring?.length>15&&arch.reviewOnly);
assert.ok(arch.notes.some(s=>s.includes('Curved walls')));
const deformed=structuredClone(arc);
deformed.solid_shape.PlacedExtrusion.profile.IndexedPolyCurve.points[4][1]+=1;
assert.equal(measuredWall(deformed).wallUnsupported,true);
// Exercise compacting, placement, draft creation and project persistence as
// well as independent wall extraction. Deliberately use a distinct host.
const slab=(w,d,h)=>({PlacedExtrusion:{origin_feet:[0,0,0],axis:[0,0,1],ref_direction:[1,0,0],
  profile:{Rectangle:{width_feet:w,depth_feet:d}},depth_feet:h}});
const roof={ifc_type:'IFCROOF',location_feet:[10,11,10],
  solid_shape:{BooleanResult:{op:'Difference',operand_a:slab(22,24,.5),operand_b:slab(2,3,2)}}};
const diag={input:{revit_version:2025}};
const wing=exteriorSource({model:{entities:[plain(10,0,20,.5),plain(20,6,.5,12),arc,plain(0,6,.5,12),roof]},
  diagnostics:diag},{name:'Wing.rvt',links:[]});
const host=exteriorSource({model:{entities:[]},diagnostics:diag},
  {name:'Host.rvt',links:[{name:'Wing.rvt',elementId:'1',state:'loaded'}],
    instances:[{elementId:'1',instanceId:'2',x:65,y:37,z:4,angle:90,mirrorX:true}]});
const result=combineRevit([host,wing])[0].packet;
assert.ok(result.aligned);
assert.equal(result.ring.length,arch.ring.length);
near(Math.max(...result.ring.map(p=>p.y)),37);
near(Math.min(...result.ring.map(p=>p.y)),17);
const analysis=analyzeRevit(result,'Host.rvt');
assert.ok(analysis.ready,analysis.reason);
assert.ok(analysis.ready.revit.reviewOnly);
const built=buildRevitProject(createProjectState(),analysis.ready,{lat:45,lng:-122},()=>crypto.randomUUID());
const reopened=parseProject(JSON.parse(JSON.stringify(built)));
assert.equal(reopened.building.parts[0].footprint.length,arch.ring.length);
assert.equal(reopened.faces.flatMap(f=>f.edges).filter(v=>v==='Flashing').length,4);
console.log('Revit wall solids, mapped profiles, measured voids and opening cuts passed.');

import assert from 'node:assert/strict';
import {combineRevit,resolveSet} from './share/native/rvt-set.mjs';
import {alignReferences,transformed,inferPlacement} from './share/native/rvt-align.mjs';
import {measuredWall,readContext} from './share/native/rvt-context.mjs';
import {analyzeRevit,buildRevitProject} from './dist/revit-project.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
const close=(v,n)=>assert.ok(Math.abs(v-n)<1e-6,v+' != '+n);
const rectangle=[[0,0],[48,0],[48,32],[0,32]].map(([x,y])=>({x,y,z:12}));
const roof={faces:[{points:rectangle,source:'RVT roof'}],notes:[],partial:false};
const wall=(x,y,w,d)=>({ifc_type:'IFCWALL',external:true,location_feet:[x,y,0],
  extrusion:{width_feet:w,depth_feet:d,height_feet:12}});
const exterior=[wall(24,0,48,.5),wall(48,16,.5,32),wall(24,32,48,.5),wall(0,16,.5,32),
  {ifc_type:'IFCWINDOW',host_element_index:0,location_feet:[14,0,3],
   size:{width_feet:4,height_feet:5,cut_loop:true},cut:{z_range_feet:[0,5]}}];

const link=(name,elementId='42')=>({name,state:'loaded',elementId});
const pose={elementId:'42',instanceId:'55',x:48,y:0,z:3,angle:90};
const base={name:'Host.rvt',year:2025,links:[link('roof.rvt')],instances:[pose],rows:exterior,roof:{...roof,faces:[]}};
const child={name:'Roof.rvt',year:2025,links:[],rows:[],roof:{...roof,faces:[{source:'Linked',
  points:[[0,0],[32,0],[32,48],[0,48]].map(([x,y])=>({x,y,z:9}))}]}};
const read=(sources,placements)=>combineRevit(sources,placements)[0].packet;
const p=read([child,base]);
assert.ok(p.aligned&&!p.reviewOnly);
const analysis=analyzeRevit(p,'Host.rvt');
assert.ok(analysis.ready,analysis.reason);
assert.ok(!analysis.ready.revit.reviewOnly);
assert.equal(p.openings.length,1);
for(const {x,y,z} of p.faces[0].points){
  close(z,12);
  assert.ok(rectangle.some(v=>Math.hypot(x-v.x,y-v.y)<1e-6));
}
assert.ok(p.paths.find(x=>x.layer==='Roof').linked);
assert.equal(p.paths.find(x=>x.layer==='Wall').linked,false);
const repeat={...base,instances:[pose,{...pose,x:148,instanceId:'56'}]};
const r=read([repeat,child]);
assert.equal(r.faces.length,2);
assert.equal(r.placements.filter(x=>x.repeated).length,2);
const one=read([repeat,child],[{...r.placements[2],enabled:false,manual:false}]);
assert.equal(one.faces.length,1);
assert.equal(one.reviewOnly,true);
assert.equal(read([{...base,instances:[pose,{...pose,instanceId:'57'}]},child]).faces.length,1);
// A reflected building keeps openings on the correct wall and edges on the correct side.
const host={...base,roof,instances:[{...pose,x:120,z:0,angle:0,mirrorX:true}]};
const wing={...child,rows:exterior,roof:{...roof,faces:[{...roof.faces[0],edgeKinds:['a','b','c','d']}]}};
const m=read([host,wing]);
assert.equal(m.parts.length,2);
assert.deepEqual(m.parts[1].faces[0].edgeKinds,['c','b','a','d']);
const mirrored=analyzeRevit(m,'Host.rvt');
assert.ok(mirrored.ready,mirrored.reason);
const saved=buildRevitProject(createProjectState(),mirrored.ready,{lat:45,lng:-122},()=>crypto.randomUUID());
assert.equal(parseProject(JSON.parse(JSON.stringify(saved))).wallOpenings.length,2);
assert.equal(m.parts[1].openings[0].offset,32);
const childPose={...pose,x:3,y:8,z:2,angle:35,instanceId:'77'};
const sources=[host,{...wing,links:[link('room.rvt')],instances:[childPose]},{...child,name:'room.rvt'}];
const poses=alignReferences(sources,resolveSet(sources));
const v={x:5,y:2,z:1},expected=transformed(transformed(v,childPose),host.instances[0]);
const actual=transformed(v,poses[2]);
for(const k of ['x','y','z'])close(actual[k],expected[k]);
const moved=alignReferences(sources,resolveSet(sources),[{...poses[1],manual:true,x:140},{...poses[2],manual:false}]);
close(moved[2].x,poses[2].x+20);
assert.equal(moved[2].verified,false);
const ctx={landmarks:[{x:0,y:0,z:0,tag:'1'},{x:10,y:0,z:0,tag:'2'},{x:0,y:13,z:0,tag:'3'}],paths:[],counts:{}};
const dest={...ctx,landmarks:ctx.landmarks.map(v=>transformed(v,pose))};
const fit=inferPlacement(dest,ctx);
for(const k of ['x','y','z','angle'])close(fit[k],pose[k]);
const bad=structuredClone(dest);bad.landmarks[1].x+=1;
assert.equal(inferPlacement(bad,ctx),undefined);
const slab=points=>({paths:[{layer:'Floor',points:points.concat(points[0])}]});
assert.equal(inferPlacement(slab(rectangle),slab(rectangle)),undefined);
const irregular=rectangle.concat({x:-5,y:26,z:12});
close(inferPlacement(slab(irregular.map(v=>transformed(v,pose))),slab(irregular)).angle,90);
const geom=read([{...base,instances:[],context:dest},{...child,context:ctx}]);
assert.ok(geom.reviewOnly&&!geom.aligned);
assert.equal(geom.placements[1].method,'geometry');
const unsupported=read([{...base,instances:[{elementId:'42',unsupported:true}],context:dest},{...child,context:ctx}]);
assert.ok(unsupported.reviewOnly&&!unsupported.placements[1].enabled);
assert.equal(unsupported.faces.length,0);
const rotated=measuredWall({ifc_type:'IFCWALL',location_feet:[10,20,3],rotation_radians:Math.PI/4,
  solid_shape:{PlacedExtrusion:{origin_feet:[0,0,1],axis:[0,0,1],ref_direction:[1,0,0],
    depth_feet:11,profile:{Rectangle:{width_feet:30,depth_feet:.5}}}}});
close(rotated.rotation_radians,Math.PI/4);
close(rotated.extrusion.width_feet,30);close(rotated.location_feet[2],4);
const air=readContext({entities:[{ifc_type:'IFCDUCTSEGMENT',location_feet:[1,2,3],
  solid_shape:{PlacedExtrusion:{origin_feet:[0,0,0],axis:[1,0,0],depth_feet:10}}},
  {ifc_type:'IFCPLATE',predefined_type:'CURTAIN_PANEL',location_feet:[0,0,0],
   solid_shape:{TriangulatedFaceSet:{vertices_feet:[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],triangles:[[0,1,2],[0,2,3]]}}}]});
assert.equal(air.paths.length,5);
const overlay=read([base,{...child,context:air,roof:{...roof,faces:[]}}]);
assert.equal(overlay.faces.length,0);
const line=overlay.paths.find(p=>p.layer==='Duct');
assert.ok(line.linked);
close(line.points[1].x,46);close(line.points[1].y,11);close(line.points[1].z,6);
const riser=(profile)=>({ifc_type:'IFCPIPESEGMENT',location_feet:[0,0,0],
  solid_shape:{PlacedExtrusion:{profile,origin_feet:[2,2,0],axis:[0,0,-1],ref_direction:[1,0,0],depth_feet:10}}});
const risers=readContext({entities:[riser({Circle:{radius_feet:.25}}),riser({Rectangle:{width_feet:2,depth_feet:1}})]});
assert.equal(risers.counts.Pipe,2);
assert.equal(risers.paths[0].points.length,33);
close(risers.paths[0].points[0].x,2.25);
close(risers.paths[1].points[0].y,1.5);
console.log('Stored, nested, mirrored and inferred alignments, review and reference geometry passed.');

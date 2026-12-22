import assert from 'node:assert/strict';
import {readRevit} from './share/native/rvt-reader.mjs';
import {analyzeRevit,buildRevitProject} from './dist/revit-project.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
import {plannerFileKind,planSelection} from './dist/file-import.mjs';
import {collectPlanFiles} from './dist/plan-set.mjs';
import {gzipSync} from 'node:zlib';

const header=Uint8Array.of(208,207,17,224,161,177,26,225);
const dwg=new TextEncoder().encode('AC1032');
assert.equal(plannerFileKind(header,150*1024*1024,'Building.RVT',''),'rvt');
assert.throws(()=>plannerFileKind(header,193*1024*1024,'Building.RVT',''),/192/);
assert.throws(()=>plannerFileKind(header,1000,'wrong.doc',''));
assert.throws(()=>plannerFileKind(new Uint8Array(600),600,'incorrect.rvt',''),/header/);
assert.equal(plannerFileKind(dwg,1024,'plan.dwg',''),'dwg');
assert.throws(()=>plannerFileKind(dwg,33*1024*1024,'plan.dwg',''),/32/);
const file=new File([header,new Uint8Array(1024)],'Building.RVT');
const drawing=new File([dwg,new Uint8Array(512)],'Details.dwg');
assert.deepEqual((await collectPlanFiles(planSelection([file,drawing]))).map(x=>x.kind),['rvt','dwg']);
await assert.rejects(()=>collectPlanFiles(planSelection([file,new File(['%PDF-1.7'],'sheet.pdf')])),/links only/);
for(const [source,kind] of [[file,'rvt'],[drawing,'dwg']]){
  const gz=new File([gzipSync(new Uint8Array(await source.arrayBuffer()))],source.name+'.gz');
  assert.equal((await collectPlanFiles(gz))[0].kind,kind);
}

// A real wall perimeter offset from the project origin on a raised level.
// Geometry coordinates in the native reader are in feet, irrespective of display units.
const wall=(x,y,w,d,name='Exterior')=>({ifc_type:'IFCWALL',name,location_feet:[100+x,200+y,5],
  extrusion:{width_feet:w,depth_feet:d,height_feet:10}});
const walls=[wall(10,0,20,.5),wall(20,8,.5,16),wall(10,16,20,.5),wall(0,8,.5,16),wall(10,8,.5,16,'Interior')];
const door=(x,y,i)=>({ifc_type:'IFCDOOR',host_element_index:i,location_feet:[100+x,200+y,5]});
const size={width_feet:3,height_feet:7,cut_loop:true};
const model={entities:[...walls,door(4,0,0),door(10,8,4)],
  filler_sizes:new Map([[5,size],[6,size]]),opening_cuts:new Map([[5,{centre_feet:[0,0],z_range_feet:[0,7]}]])};
const read=(year=2025)=>readRevit(model,{input:{revit_version:year}});
assert.equal(analyzeRevit(read(),'house.rvt').ready,null);
model.entities.push({ifc_type:'IFCROOF',location_feet:[100,200,15],
  solid_shape:{FacetedBrep:{vertices_feet:[[0,0,0],[20,0,0],[20,8,4],[0,8,4],[20,16,0],[0,16,0]],
  triangles:[[0,1,2],[0,2,3],[3,2,4],[3,4,5]]}}});
const packet=read();
assert.equal(packet.ring.length,4);
assert.equal(packet.openings.length,1);
assert.equal(packet.openings[0].offset,2.5);
assert.equal(packet.openings[0].sill,0);
assert.equal(read(2026).reviewOnly,true);
const review=analyzeRevit(packet,'house.rvt');
assert.ok(review.ready,review.reason);
assert.equal(review.ready.revit.reviewOnly,false);
const blank=createProjectState();
const build=state=>buildRevitProject(state,review.ready,{lat:45,lng:-122},()=>crypto.randomUUID());
const built=build(blank);
assert.equal(blank.faces.length,0);
assert.equal(built.faces.length,2);
assert.deepEqual(built.faces.map(f=>f.bearing).sort((a,b)=>a-b),[0,180]);
for(const face of built.faces){
  assert.equal(face.pitch,6);
  assert.equal(face.eave,10);
  assert.equal(face.edges.filter(e=>e==='Ridge').length,1);
  assert.equal(face.edges.filter(e=>e==='Eave').length,1);
}
assert.equal(built.wallOpenings.length,1);
assert.deepEqual(parseProject(JSON.parse(JSON.stringify(built))).wallOpenings,built.wallOpenings);
assert.throws(()=>build(built),/new project/);
packet.openings.push({...packet.openings[0]});
assert.equal(analyzeRevit(packet,'repeat.rvt').ready.revit.reviewOnly,true);
model.entities[1]=wall(20,8,.5,3);
assert.equal(read().ring,null);
console.log('Native file selection, archive, wall, opening, roof, review and editable project checks passed.');

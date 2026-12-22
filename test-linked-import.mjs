import assert from 'node:assert/strict';
import {combineRevit,resolveSet} from './share/native/rvt-set.mjs';
import {analyzeRevit,buildRevitProject} from './dist/revit-project.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
import {dwgRoofPlanes} from './share/native/rvt-roofs.mjs';
import {analyzeDwg} from './dist/dwg-geometry.mjs';
const points=(coords,z=12)=>coords.map(([x,y])=>({x,y,z}));
const poly=(...coords)=>points([...coords,coords[0]]);
const rectangle=points([[0,0],[48,0],[48,32],[0,32]]);
const merged=dwgRoofPlanes([{points:rectangle.slice(0,3)},{points:[rectangle[0],rectangle[2],rectangle[3]]}]);
assert.equal(merged.length,1);
assert.equal(merged[0].points.length,4);
const roof={faces:[{points:rectangle,source:'RVT roof'}],notes:[],partial:false};
const wall=(x,y,w,d)=>({ifc_type:'IFCWALL',external:true,location_feet:[x,y,0],
  extrusion:{width_feet:w,depth_feet:d,height_feet:12}});
const exterior=[wall(24,0,48,.5),wall(48,16,.5,32),wall(24,32,48,.5),wall(0,16,.5,32),
  {ifc_type:'IFCWINDOW',host_element_index:0,location_feet:[14,0,3],
   size:{width_feet:4,height_feet:5,cut_loop:true},cut:{z_range_feet:[0,5]}}];
const link=name=>({name,state:'loaded'});
const master={name:'main.rvt',year:2025,links:[link('Roof.rvt')],rows:exterior,roof:{...roof,faces:[]}};
const child={name:'ROOF.RVT',year:2024,links:[],rows:[],roof};
const read=(sources,placements)=>combineRevit(sources,placements)[0].packet;
const packet=read([child,master]);
assert.equal(packet.references[0].status,'loaded');
assert.equal(packet.placements[1].root,true);
assert.equal(packet.ring.length,4);
assert.equal(packet.faces.length,1);
assert.equal(packet.openings.length,1);
assert.equal(packet.openings[0].sill,3);
assert.equal(packet.reviewOnly,true);
const missing=read([master]);
assert.equal(missing.references[0].status,'missing');
assert.equal(analyzeRevit(missing,'main.rvt').ready,null);
assert.equal(resolveSet([master,child,child]).records[0].status,'ambiguous');
assert.ok(resolveSet([master,{...child,links:[link('main.rvt')]}]).records.some(r=>r.status==='cycle'));
assert.equal(read([{...master,links:[{name:'ROOF.rvt',state:'unloaded'}]},child]).faces.length,0);
assert.equal(read([master,{...child,alias:'Roof.rvt',name:'renamed.rvt'}]).faces.length,1);
const both=[{...master,roof},{...child,rows:exterior}];
assert.match(analyzeRevit(read(both),'host.rvt').reason,/Overlapping/);
const offset=[{name:'ROOF.RVT',index:1,enabled:true,x:120,y:0,z:0,angle:90}];
const aligned=analyzeRevit(read(both,offset),'host.rvt');
assert.ok(aligned.ready,aligned.reason);
assert.equal(aligned.ready.revit.sections.length,2);
const model=buildRevitProject(createProjectState(),aligned.ready,{lat:45,lng:-122},()=>crypto.randomUUID());
const reopened=parseProject(JSON.parse(JSON.stringify(model)));
assert.equal(reopened.faces.length,2);
assert.equal(reopened.wallOpenings.length,2);
assert.equal(new Set(reopened.wallOpenings.map(o=>o.wallId)).size,2);
assert.throws(()=>read(both,[{...offset[0],angle:NaN}]),/rotation/);
const empty={roles:{wall:[],roof:[],hip:[],ridge:[],valley:[]},faces:[],unsupported:[]};
const polygon=poly([0,0],[48,0],[48,15],[24,15],[24,32],[0,32]);
function analyze(roles,pitch){
  return analyzeDwg({dwg:{...empty,roles:{...empty.roles,...roles}}},
    {values:{wallHeight:12,pitch},openings:[],notes:[]},'new.dwg');
}
const flat=analyze({wall:[polygon],roof:[polygon]},0);
assert.ok(flat.ready,flat.reason);
assert.equal(flat.ready.revit.ring.length,6);
assert.equal(flat.ready.revit.faces[0].points.length,6);
const r=poly([0,0],[48,0],[48,32],[0,32]);
const s=Math.SQRT1_2,rotate=path=>path.map(({x,y})=>({x:(x-y)*s,y:(x+y)*s}));
const gable=analyze({wall:[rotate(r)],roof:[rotate(r)],ridge:[rotate(points([[0,16],[48,16]]))]},6);
assert.ok(gable.ready,gable.reason);
assert.equal(gable.ready.revit.faces.length,2);
for(const f of gable.ready.revit.faces){
  assert.ok(Math.abs(f.pitch-6)<.001);
  assert.ok(f.edges.includes('Ridge'));
}
const hip=analyze({wall:[r],roof:[r],ridge:[points([[16,16],[32,16]])],
  hip:r.slice(0,4).map(p=>[p,{x:p.x?32:16,y:16}])},6);
assert.ok(hip.ready,hip.reason);
assert.equal(hip.ready.revit.faces.length,4);
assert.equal(hip.ready.revit.faces.flatMap(p=>p.edges).filter(x=>x==='Hip').length,8);
assert.equal(analyze({wall:[r],roof:[r],ridge:[points([[0,15],[48,15]])]},6).ready,null);
const bent=poly([0,0],[48,0],[48,16],[16,16],[16,32],[0,32]);
const network=analyze({wall:[bent],roof:[bent],ridge:[points([[40,8],[8,8],[8,24]])],
  hip:[[[0,0],[8,8]],[[48,0],[40,8]],[[48,16],[40,8]],[[16,32],[8,24]],[[0,32],[8,24]]].map(row=>points(row)),
  valley:[points([[16,16],[8,8]])]},6);
assert.ok(network.ready,network.reason);
const edges=network.ready.revit.faces.flatMap(p=>p.edges);
assert.equal(edges.filter(x=>x==='Hip').length,10);
assert.equal(edges.filter(x=>x==='Ridge').length,4);
assert.equal(edges.filter(x=>x==='Valley').length,2);
assert.equal(edges.filter(x=>x==='Eave').length,6);
console.log('Linked local project sets, hosted openings, missing and circular links, overlap rejection and DWG networks passed.');

import assert from 'node:assert/strict';
import {buildAerialModel} from './dist/aerial-model.mjs';
import {createProjectState,parseProject,snapshotProject} from './dist/project.mjs';
import {FT,junctionReport,project,summarize,unproject} from './dist/geometry.mjs';
import {getWalls,wallBlankHeight} from './dist/walls.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';
import {createViewer} from './dist/roof3d-fallback.mjs';

const origin={lat:45,lng:-120};
const geo=([x,y])=>unproject({x:x*FT,y:y*FT},origin);
const ring=list=>list.map(geo);
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-5,actual+' vs '+expected);
const footprint=ring([[0,0],[40,0],[40,24],[0,24]]);
const [sw,se,ne,nw]=footprint,west=geo([0,12]),east=geo([40,12]);
const roof=(points,bearing,edges)=>({points,bearing,edges,eave:10,pitch:6});
const gable={origin,footprint,wallHeight:10,note:'Synthetic heights. Confirm pitch.',faces:[
 roof([sw,se,east,west],180,['Eave','Rake','Ridge','Rake']),
 roof([west,east,ne,nw],0,['Ridge','Rake','Eave','Rake'])
]};
const base=createProjectState();
base.address='Example workshop';
base.settings.width=18;
base.wallPanels={show:true,width:16,color:'#b9c1ce'};
base.quote.notes='Existing project note.';
base.outlines=[{id:'original',name:'Guide · Example source',points:ring([[-1,-1],[41,-1],[41,25],[-1,25]])}];
const before=JSON.stringify({base,gable});
let serial=0;
const build=(draft,initial=base)=>buildAerialModel(initial,draft,()=>'test-'+(++serial));
const model=build(gable);
assert.deepEqual(model.outlines,base.outlines);
assert.deepEqual(model.origin,origin);
assert.equal(model.address,base.address);
assert.equal(model.settings.width,18);
assert.equal(model.wallPanels.width,16);
assert.match(model.quote.notes,/Existing project note.*Example source.*Synthetic heights.*before ordering/);
assert.equal(model.ui.view,'three');
assert.equal(model.ui.selectedFaceId,model.faces[0].id);
assert.equal(model.building.parts[0].planSource,undefined);
assert.equal(model.walls.length,0);
assert.deepEqual(model.building.parts[0].roofFaceIds,model.faces.map(f=>f.id));
assert.deepEqual(model.faces.map(f=>f.edges),gable.faces.map(f=>f.edges));
assert.ok(model.faces.every(f=>f.type==='Main roof'));
assert.equal(new Set([model.outlines[0].id,model.building.parts[0].id,...model.faces.map(f=>f.id)]).size,4);
assert.deepEqual(parseProject(JSON.stringify(snapshotProject(model))),model);

// Run the compatibility renderer against a minimal SVG sink without a browser.
function render(model,summary){
 const nodes=[],prior=globalThis.document;
 globalThis.document={createElementNS(_,tag){
  const node={tag,append(){},addEventListener(){},setAttribute(k,v){this[k]=String(v);}};
  nodes.push(node);
  return node;
 }};
 try{
  const host={style:{},addEventListener(){},replaceChildren(svg){assert.equal(svg.tag,'svg');}};
  createViewer(host).update(model,summary,true,true);
  const ids=key=>new Set(nodes.map(node=>node[key]).filter(Boolean));
  assert.deepEqual(ids('data-roof-id'),new Set(model.faces.map(f=>f.id)));
  assert.deepEqual(ids('data-wall-id'),new Set(getWalls(model).map(w=>w.id)));
  for(const node of nodes)if(node.points)assert.doesNotMatch(node.points,/NaN|Infinity/);
 }finally{if(prior===undefined)delete globalThis.document;else globalThis.document=prior;}
}
function check(model,area,wallCount){
 const walls=getWalls(model),layout=wallPanelLayout(model);
 assert.equal(walls.length,wallCount);
 assert.ok(walls.every(w=>w.profile.segments.length&&!w.profile.needsReview));
 assert.ok(layout.rows.every(w=>w.panels.length&&!w.cutReview));
 const summary=summarize(model.faces,model.origin,model.settings);
 near(summary.flat,area);
 assert.ok(summary.rows.every(r=>r.panels.length));
 assert.ok(junctionReport(model.faces,model.origin).every(r=>r.status==='aligned'));
 render(model,summary);
 return walls.map(w=>wallBlankHeight(w,0,w.widthFeet));
}
for(const m of [model,readPortableModel(JSON.stringify(portableModel(model)))]){
 const peaks=check(m,960,4);
 [10,16,10,16].forEach((height,i)=>near(peaks[i],height));
 near(wallPanelLayout(m).area,1424);
}
const edited=structuredClone(model);
edited.faces.forEach(f=>f.pitch=8);
edited.wallOpenings.push({id:'window',wallId:getWalls(edited)[1].id,kind:'Window',offset:10,width:4,sill:12,height:4});
const updated=parseProject(edited);
near(wallBlankHeight(getWalls(updated)[1],0,24),18);
assert.equal(getWalls(updated)[1].openings.length,1);
edited.wallOpenings[0].height=10;
assert.throws(()=>parseProject(edited),/must fit/);

const left=geo([12,12]),right=geo([28,12]);
const hip={...gable,faces:[
 roof([sw,se,right,left],180,['Eave','Hip','Ridge','Hip']),
 roof([se,ne,right],90,['Eave','Hip','Hip']),
 roof([ne,nw,left,right],0,['Eave','Hip','Ridge','Hip']),
 roof([nw,sw,left],270,['Eave','Hip','Hip'])
]};
const hipModel=build(hip,createProjectState());
assert.deepEqual(hipModel.outlines[0].points,footprint);
check(hipModel,960,4).forEach(height=>near(height,10));
assert.equal(junctionReport(hipModel.faces,origin).length,5);

const outline=ring([[0,0],[40,0],[40,16],[24,16],[24,24],[0,24]]);
const concave=build({...gable,footprint:outline,faces:[gable.faces[0],
 roof([west,east,...outline.slice(2)],0,['Ridge','Rake','Eave','Rake','Eave','Rake'])
]});
const peaks=check(concave,832,6);
near(peaks[2],14);
near(peaks[5],16);

// Rotate 30° counterclockwise and retain the original pitch and height.
function rotate(p){
 const {x,y}=project(p,origin),c=Math.cos(Math.PI/6);
 return unproject({x:x*c-y*.5,y:x*.5+y*c},origin);
}
const rotated=build({...gable,footprint:footprint.map(rotate),
 faces:gable.faces.map(f=>({...f,points:f.points.map(rotate),bearing:(f.bearing+330)%360}))});
near(check(rotated,960,4)[1],16);

// An asymmetric gable rises 4 ft on both sides of a ridge 8 ft from the
// south eave. A shared average pitch would produce the wrong wall peak.
const ridgeWest=geo([0,8]),ridgeEast=geo([40,8]);
const mixed=build({...gable,faces:[
 {...gable.faces[0],points:[sw,se,ridgeEast,ridgeWest]},
 {...gable.faces[1],points:[ridgeWest,ridgeEast,ne,nw],pitch:3,bearing:359.9}
]});
assert.equal(mixed.faces[1].bearing,0);
near(check(mixed,960,4)[1],14);
near(summarize(mixed.faces,origin,mixed.settings).surface,320*Math.hypot(1,.5)+640*Math.hypot(1,.25));

// Derived exterior walls are not subject to the standalone 500 ft limit.
const wide=ring([[0,0],[560,0],[560,50],[0,50]]);
const shed=build({...gable,footprint:wide,faces:[roof(wide,180,['Eave','Rake','Flashing','Rake'])]});
near(getWalls(shed)[0].widthFeet,560);
assert.ok(summarize(shed.faces,origin,shed.settings).oversize>0);
assert.throws(()=>build({...gable,footprint:wide,faces:shed.faces},{...base,settings:{...base.settings,width:1}}),/panel limit/);
const divided={...gable,footprint:ring([[0,0],[128,0],[128,20],[0,20]]),
 faces:Array.from({length:64},(_,i)=>roof(ring([[2*i,0],[2*i+2,0],[2*i+2,20],[2*i,20]]),
  180,['Eave','Unlabeled','Flashing','Unlabeled']))};
assert.equal(build(divided).building.parts[0].roofFaceIds.length,64);
assert.throws(()=>build({...divided,faces:[...divided.faces,divided.faces[0]]}),/64/);

for(const occupied of [model,{...base,faces:model.faces},{...base,building:model.building},{...base,walls:[{}]}]){
 assert.throws(()=>build(gable,occupied),/existing roofs/);
}
assert.throws(()=>buildAerialModel(base,gable,()=>'original'),/unique/);
assert.throws(()=>build({...gable,footprint:[sw,ne,nw,se]}),/crosses/);
assert.throws(()=>build({...gable,faces:[]}),/roof planes/);
assert.throws(()=>build({...gable,wallHeight:-1}),/wall height/);
for(const patch of [{pitch:25},{bearing:NaN},{eave:null},{edges:['Unknown']},{points:[sw,se]}]){
 assert.throws(()=>build({...gable,faces:[{...gable.faces[0],...patch}]}));
}
assert.equal(JSON.stringify({base,gable}),before);
console.log('PASS aerial models, linked walls, roof and wall panels, SVG 3D, save/open, editable pitch, limits and unchanged inputs');

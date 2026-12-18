import assert from 'node:assert/strict';
import {FT, project, unproject, summarize} from './dist/geometry.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {createProjectState, parseProject} from './dist/project.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {portableModel, readPortableModel} from './dist/portable-model.mjs';

const base = createProjectState();
let sequence = 0;
const id = ()=>'private-id-'+(++sequence);
const input = buildPlanProject(base,{
  name:'Warehouse', width:32, depth:24, wallHeight:11, pitch:2, roof:'shed', downslope:'North',
  fileName:'C:/private-site/source.pdf', notes:['private-site'],
  shedLayout:{overhang:1,canopies:[{
    name:'Side porch',side:'West',start:0,end:24,projection:6,eave:9,pitch:1,
    posts:[{u:.1,v:.12,size:6},{u:.1,v:.88,size:6}]
  }]},
  openings:[{side:'East',kind:'Window',width:4,height:3,endHeight:2,sill:5,offset:3,source:'private-source'}]
},{lat:62.23145,lng:21.30418},id);
const point = (x,y)=>unproject({x:x*FT,y:y*FT},input.origin);
input.outlines = [{id:id(),name:'private-guide',points:input.faces[0].points}];
input.walls = [{id:id(),name:'Screen',height:10,a:point(30,4),b:point(40,4)}];
input.wallOpenings.push({id:id(),wallId:input.walls[0].id,kind:'Door',offset:2,width:3,height:7,sill:0});
Object.assign(input.settings,{profileId:'versa-span-produced-in-salem',panStyle:'striated',maxLength:50});
Object.assign(input.wallPanels,{profileId:'board-batten',width:16,panStyle:'light-striated',show:true,colorName:'ArmorTech / Polar White'});
Object.assign(input.trim,{casing:true,eave:true});
input.materials.panelType='Standing seam';
input.address='private-site';
input.customer.name='private-customer';
input.panelOverrides=[{note:'private-override'}];
Object.assign(input.quote,{projectName:'Warehouse',number:'private-number',notes:'private-note',materialPricePerSqFt:21.5,
  date:'private-date',accessories:[{description:'private-item',quantity:1,unitPrice:85}]});
Object.assign(input.ui,{selectedEdge:'private-edge',map:{center:input.origin,zoom:15},
  camera:{target:{x:1,y:2,z:3},theta:1,phi:1,radius:40}});

const old = structuredClone(input);
const model = portableModel(input), json = JSON.stringify(model);
assert.deepEqual(input,old);
assert.doesNotMatch(json,/private-|62\.23145|21\.30418|planSource/);
assert.deepEqual(readPortableModel(new TextEncoder().encode(json)),model);
assert.deepEqual(readPortableModel(json),model);
assert.deepEqual(parseProject(json),model);
assert.deepEqual(model.origin,{lat:0,lng:0});
assert.deepEqual(model.faces[0].points[0],model.origin);
assert.equal(model.quote.projectName,'Warehouse');
assert.equal(model.quote.materialPricePerSqFt,0);
assert.equal(model.ui.view,'three');
assert.equal(model.ui.step,5);
assert.equal(model.ui.camera,null);
assert.equal(model.ui.map,null);
assert.equal(model.ui.selectedFaceId,model.faces[0].id);
for (const key of ['settings','wallPanels','materials','trim']) assert.deepEqual(model[key],input[key]);
assert.deepEqual(model.building.parts[0].roofFaceIds,[model.faces[0].id]);
assert.equal(model.wallOpenings[0].wallId,model.building.parts[0].id+':1');
assert.equal(model.wallOpenings[0].endHeight,2);
assert.equal(model.wallOpenings[1].wallId,model.walls[0].id);
assert.equal(model.faces[1].independent,true);
assert.deepEqual(model.faces[1].posts,input.faces[1].posts);

function quantities(p) {
  const roof=summarize(p.faces,p.origin,p.settings),wall=wallPanelLayout(p);
  const lengths=surface=>surface.rows.map(r=>r.panels.map(panel=>panel.length));
  return {roof:lengths(roof),wall:lengths(wall),cuts:wall.rows.flatMap(r=>r.panels.map(panel=>panel.cutouts.length))};
}
assert.deepEqual(quantities(model),quantities(input));
const origin=project(input.faces[0].points[0],input.origin);
for(const [i,face] of input.faces.entries()) for(const [j,vertex] of face.points.entries()){
  const a=project(vertex,input.origin),b=project(model.faces[i].points[j],model.origin);
  assert.ok(Math.hypot(a.x-b.x-origin.x,a.y-b.y-origin.y)<1e-8);
}

// Legacy single footprints have implicit wall keys. Standalone walls also
// remain useful in models with no roof planes.
const legacy=structuredClone(input);
legacy.building={kind:'gable',wallHeight:11,footprint:input.building.parts[0].footprint};
legacy.wallOpenings[0].wallId='building-0:1';
assert.equal(readPortableModel(legacy).wallOpenings[0].wallId,'building-0:1');
const wallOnly={...input,faces:[],building:null,wallOpenings:[input.wallOpenings[1]]};
assert.equal(readPortableModel(wallOnly).walls.length,1);
const tampered=structuredClone(input);
tampered.faces[0].name='/private-directory/sites/notes.txt';
assert.doesNotMatch(JSON.stringify(readPortableModel(tampered)),/private-/);
assert.throws(()=>readPortableModel({...model,version:99}),/version/);
assert.throws(()=>readPortableModel(new Uint8Array(5000001)),/5 MB/);
assert.throws(()=>readPortableModel('é'.repeat(2500001)),/5 MB/);
assert.throws(()=>readPortableModel('not a model'));
assert.throws(()=>readPortableModel({...model,faces:Array(101).fill(model.faces[0])}),/too many roof/);
assert.throws(()=>readPortableModel({...model,wallOpenings:[{...model.wallOpenings[0],wallId:'missing'}]}),/missing wall/);
assert.throws(()=>readPortableModel({...model,faces:[{...model.faces[0],pitch:Infinity}]}),/pitch/);
assert.throws(()=>readPortableModel(createProjectState()),/no roof or walls/);
console.log('PASS portable PDF models preserve cuts, reference links and model settings, strip private records and reject invalid attachments');

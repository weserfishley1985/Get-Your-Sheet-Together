import assert from 'node:assert/strict';
import {createProjectState,parseProject,snapshotProject} from './dist/project.mjs';
import {readWallFinishes} from './dist/auto-finishes.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {analyzeBlueprint} from './dist/auto-building.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';
import {FT,unproject,summarize} from './dist/geometry.mjs';
import {panelSchedule,cutListCsv} from './dist/panel-cut-list.mjs';

const origin={lat:40,lng:-120};
const shell=createProjectState();
shell.origin=origin;
const footprint=[[0,4],[10,4],[10,0],[24,0],[24,4],[38,4],[38,26],[0,26]]
  .map(([x,y])=>unproject({x:x*FT,y:y*FT},origin));
shell.building={parts:[{id:'outer',name:'House',footprint,wallHeight:12}]};
shell.wallOpenings=[{id:'door',wallId:'outer:2',offset:3,width:3,sill:0,height:7,kind:'Door'}];
for(const scale of [9,13.5,24]){
  const view={number:4,x:125,y:470,scale,side:'South'};
  const p=(x,z)=>({x:view.x+x*scale,y:view.y-z*scale});
  const paths=[];
  // Short, varied stones, a break at the base of the siding, an open
  // door, a chimney above the roof and a neighboring vertically clad bay.
  function stone(from,to,bottom,top){
    for(let i=from;i<to;i++)for(let j=bottom;j<top;j++)for(let k=0;k<20;k++){
      if(i>=13&&i<16&&j<7)continue;
      const x=i+.1+k%4/5,y=j+.1+Math.floor(k/4)*.19;
      paths.push([p(x,y),p(x+.1,y+(k%2?1:-1)*(.02+k%5*.025))]);
    }
  }
  stone(0,10,0,4);
  stone(10,24,0,12);
  stone(30,33,12,15);
  for(let i=24;i<38;i++)paths.push([p(i,0),p(i,12)]);
  const read=()=>readWallFinishes({pages:[{number:4,lines:[]}],paths:async()=>paths},shell,[view]);
  assert.deepEqual((await read()).finishes,[{wallIndex:2,height:null}]); // no cap
  paths.push([p(0,4),p(10,4)]);
  const result=await read();
  assert.deepEqual(result.finishes,[{wallIndex:0,height:4},{wallIndex:2,height:null}]);
  assert.match(result.notes.join(' '),/stone hatching/);
  stone(0,10,4,11);paths.push([p(0,11),p(10,11)]);
  assert.equal((await read()).finishes[0].height,11); // one foot of siding above
  paths.push([p(0,12),p(10,12)]);stone(0,10,11,12);
  assert.equal((await read()).finishes[0].height,null);
  assert.deepEqual((await readWallFinishes({pages:[],paths:async()=>paths},shell,[{...view,y:view.y+300}])).finishes,[]);
}

// Simple gable on a new set of sheets, no slope arrows or stored model.
const label=(text,x,y)=>({text,x,right:x+70,y,height:10,axis:'x'});
for(const ridge of ['EW','NS']){
 const specs=["Building size: 36' x 28'","Eave height: 10'",'Roof type: Gable',
   'Roof pitch: 6/12','Ridge direction: '+ridge.split('').join('-'),'South wall: Stone veneer'];
 const doc={pages:[
  {number:1,lines:specs.map((s,i)=>label(s,140,65+i*40))},
  {number:2,width:1500,height:1100,lines:[label('Roof plan',500,800),label('Scale: 1/8" = 1\'',500,825)]}
 ]};
 const pt=([x,y])=>({x:160+9*x,y:635-9*y});
 const contour=(...points)=>[...points,points[0]].map(pt);
 const lines=[contour([0,0],[40,0],[40,32],[0,32]),
   (ridge==='EW'?[[0,16],[40,16]]:[[20,0],[20,32]]).map(pt)];
 const ring=contour([0,0],[0,6],[1,6],[1,1]);
 if(ridge==='NS')for(const v of new Set(ring)){
   [v.x,v.y]=[160+635-v.y,635+160-v.x];
 }
 doc.paths=async()=>lines;
 const before=await analyzeBlueprint(doc,'Job.pdf');
 assert.equal(before.ready?.returns,undefined);
 lines.push(ring);
 const {ready}=await analyzeBlueprint(doc,'Job.pdf');
 assert.equal(ready?.returns?.length,1);
 const state=buildPlanProject(createProjectState(),ready,origin);
 for(const model of [state,parseProject(snapshotProject(state)),readPortableModel(portableModel(state))]){
   assert.equal(model.faces.length,3);
   assert.equal(model.faces[2].bearing,ridge==='EW'?270:180);
   assert.equal(model.faces[2].eave,9);
   assert.ok(model.faces[2].independent);
   assert.equal(model.building.parts[0].roofFaceIds.length,2);
   const data=summarize(model.faces,model.origin,model.settings);
   assert.ok(Math.abs(data.flat-(40*32+5.5))<1e-4);
   assert.equal(wallPanelLayout(model).rows[0].count,0);
   assert.match(cutListCsv(panelSchedule(model,data)),/Return 1/);
 }
 lines.push(ring);
 assert.equal((await analyzeBlueprint(doc,'Job.pdf')).ready?.returns,undefined);
}
console.log('PASS scaled stone fields, stepped registration, excluded openings, gable returns and portable reports.');

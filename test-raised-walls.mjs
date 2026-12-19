import assert from 'node:assert/strict';
import {FT,unproject} from './dist/geometry.mjs';
import {createProjectState,parseProject,snapshotProject,PROJECT_VERSION} from './dist/project.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {panelSchedule,cutListCsv} from './dist/panel-cut-list.mjs';
import {wallCutsCsv} from './dist/wall-cut-sheet.mjs';

const state=createProjectState();
state.wallPanels={width:24};
const point=(x,y)=>unproject({x:x*FT,y:y*FT},state.origin);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);
state.walls=[
 {id:'front',name:'Raised gable',a:point(0,0),b:point(8,0),height:16,baseHeight:12,peakHeight:20},
 {id:'east',name:'Right cheek',a:point(8,0),b:point(8,4),height:16,endHeight:17,baseHeight:12,endBaseHeight:17},
 {id:'west',name:'Left cheek',a:point(0,4),b:point(0,0),height:17,endHeight:16,baseHeight:17,endBaseHeight:12}
];
state.wallOpenings=[{id:'w',kind:'Window',wallId:'front',offset:2,width:4,sill:13,height:4}];
const model=parseProject(JSON.stringify(snapshotProject(state)));
assert.deepEqual(model.walls,state.walls);
for(const p of [state,model,readPortableModel(JSON.stringify(portableModel(model)))]){
 const layout=wallPanelLayout(p);
 const [front,east,west]=layout.rows;
 near(front.area,32); // 8×4 + 8×4/2 - 4×4
 near(layout.area,48);
 assert.equal(layout.count,8);
 assert.deepEqual(front.panels.map(q=>q.rawLengthInches),[72,96,96,72]);
 const cuts=front.panels.flatMap(q=>q.cutouts);
 assert.equal(cuts.length,2);
 for(const c of cuts){near(c.yInches,12);near(c.headLeftInches,60);}
 assert.match(wallCutsCsv(p,layout,front),/wall base 12 ft/);
 assert.match(cutListCsv(panelSchedule(p,{rows:[]})),/Raised wall.*12 ft/);
 for(const side of [east,west]){
  near(side.area,8);
  assert.deepEqual(side.panels.map(q=>q.rawLengthInches),[54,30]);
  for(const q of side.panels){
   near(q.cutouts[0].headRightInches,30);
   assert.equal(q.cutouts[0].cutType,'slope cut');
  }
 }
}
const band=structuredClone(model);
band.wallFinishes=[{wallId:'east',height:13.25,material:'masonry'}];
const layout=wallPanelLayout(parseProject(band));
near(layout.area+layout.masonryArea,48);
near(layout.masonryArea,.625);
const corner=layout.rows[1].panels[0].cutouts[0];
near(corner.xInches,12);near(corner.heightInches,15);
for(const bad of [{baseHeight:-1},{endBaseHeight:17},{peakHeight:15},{baseHeight:NaN},{peakHeight:201},{endHeight:11},{baseHeight:16,peakHeight:16}]){
 const p=structuredClone(model);
 Object.assign(p.walls[0],bad);
 assert.throws(()=>parseProject(p),/wall/);
}
for(const bad of [{sill:11},{sill:15},{wallId:'west'}]){
 const p=structuredClone(model);
 Object.assign(p.wallOpenings[0],bad);
 assert.throws(()=>parseProject(p),/wall/);
}
const prior={...model,version:13,wallOpenings:[]};
for(const p of [parseProject(prior),readPortableModel(prior)]){
 assert.equal(p.version,PROJECT_VERSION);
 assert.equal(p.walls[0].baseHeight,undefined);
 near(wallPanelLayout(p).area,8*16+4*16+4*17);
}
console.log('PASS raised gable, window offsets, opposite slope cuts, masonry, project and portable model round trips');

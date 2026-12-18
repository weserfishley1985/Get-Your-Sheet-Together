import assert from 'node:assert/strict';
import {FT,area,unproject,gableHouseTemplate} from './dist/geometry.mjs';
import {createProjectState,parseProject,snapshotProject,PROJECT_VERSION} from './dist/project.mjs';
import {getWalls,wallCells,wallFinishCells,wallPanelSeams} from './dist/walls.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,x+' vs '+y);
const finish=(wallId,height)=>({wallId,material:'masonry',height});
const net=cells=>cells.reduce((sum,c)=>sum+(c.right-c.left)*(c.top-c.bottom),0);
function checkPanels(row){
 near(row.area+row.masonryArea,net(wallCells(row)));
 near(row.area,net(row.panels.flatMap(p=>p.cells)));
 for(const panel of row.panels){
  const gross=area([{x:0,y:0},{x:panel.installedWidthInches,y:0},...panel.profilePoints.slice().reverse()]);
  const removed=panel.cutouts.reduce((s,cut)=>s+area(cut.points),0);
  near((gross-removed)/144,net(panel.cells));
  assert.ok(panel.profilePoints.every(p=>p.y>=0));
  assert.ok(panel.cutouts.every(c=>c.points.every(p=>p.y>=0)));
 }
}

// Rotated 15 ft wall with five openings. A sloped window head crosses
// the 3 ft masonry line, and the last bay is entirely open.
const state=createProjectState(),geo=p=>unproject(p,state.origin);
state.walls=[{id:'screen',name:'Screen',a:state.origin,b:geo({x:9*FT,y:12*FT}),height:11}];
state.wallPanels={width:36,maxLength:8,allowance:.25};
state.wallOpenings=[
 ['low','Window',.25,2,.5,1],['entry','Door',3,3,0,7],['upper','Window',6.5,2,5,3],
 ['angle','Window',9.5,2,0,1,5],['bay','Garage door',12,3,0,11]
].map(([id,kind,offset,width,sill,height,endHeight])=>({wallId:'screen',id,kind,offset,width,sill,height,endHeight}));
const old=wallPanelLayout(state);
near(old.area,97);
near(old.masonryArea,0);
state.wallFinishes=[finish('screen',3)];
const restored=parseProject(JSON.stringify(snapshotProject(state)));
assert.deepEqual(restored.wallFinishes,state.wallFinishes);
const screen=readPortableModel(JSON.stringify(portableModel(restored)));
assert.deepEqual(screen.wallFinishes,[finish(screen.walls[0].id,3)]);
near(wallPanelLayout(screen).area,77);
const wall=getWalls(restored)[0];
assert.deepEqual(wall.finish,state.wallFinishes[0]);
near(net(wallCells(wall)),97);
near(net(wallFinishCells(wall,9,12).masonry),4);
const mixed=wallPanelLayout(restored),row=mixed.rows[0];
near(mixed.masonryArea,20);
near(mixed.area,77);
near(mixed.orderArea,97);
assert.equal(mixed.oversize,4);
assert.deepEqual(row.panels.map(p=>p.stripNumber),[1,2,3,4]);
assert.ok(row.panels.every(p=>p.baseHeightFeet===3&&p.rawLengthInches===96.25));
assert.ok(wallPanelSeams(row).every(s=>s.bottom>=3));
assert.equal(row.panels[0].cutouts.length,0);
const [door,high,slope]=row.panels.flatMap(p=>p.cutouts);
near(door.yInches,0);near(door.heightInches,48);near(high.yInches,24);
near(slope.xInches,18);near(slope.widthInches,12);near(slope.heightInches,24);
assert.deepEqual(slope.edges,['bottom']);
checkPanels(row);
state.wallOpenings[3].height=5;
state.wallOpenings[3].endHeight=1;
const reversed=wallPanelLayout(state).rows[0];
near(reversed.panels[3].cutouts[0].xInches,6);
checkPanels(reversed);
state.wallFinishes=[finish('screen',null)];
const full=wallPanelLayout(state);
near(full.masonryArea,97);
assert.equal(full.area+full.count+full.oversize+full.orderArea,0);
assert.deepEqual(full.rows[0].cells,[]);
assert.deepEqual(full.rows[0].masonryCells,wallCells(getWalls(state)[0]));

// A horizontal band above the eaves leaves a triangular patch of
// siding. The other end wall has masonry right up to the ridge.
const g=gableHouseTemplate({widthFeet:40,depthFeet:30,pitch:6,eaveHeight:10});
const project=createProjectState();
project.faces=g.faces.map((f,i)=>({...f,id:'slope-'+i,points:f.points.map(geo)}));
const part={id:'shop',wallHeight:10,footprint:g.footprint.map(geo),roofFaceIds:project.faces.map(f=>f.id)};
project.building={parts:[part]};
project.wallFinishes=[finish('shop:1',12),finish('shop:3',null)];
const layout=wallPanelLayout(parseProject(project)),end=layout.rows[1];
near(end.area,60.5);near(end.masonryArea,352);
near(layout.rows[3].masonryArea,412.5);
near(layout.area,860.5);
near(layout.masonryArea,764.5);
assert.equal(end.count,8);
assert.equal(end.panels[0].stripNumber,2);
near(end.panels[0].profilePoints[1].x,12);
near(end.panels[0].profilePoints[1].y,0);
near(end.panels[0].profilePoints.at(-1).y,12);
for(const r of layout.rows)checkPanels(r);
const model=readPortableModel(JSON.stringify(portableModel(project)));
const section=model.building.parts[0].id;
assert.deepEqual(model.wallFinishes,[finish(section+':1',12),finish(section+':3',null)]);
near(wallPanelLayout(model).masonryArea,764.5);

const legacy={...project,version:12};
delete legacy.wallFinishes;
const prior=parseProject(legacy);
assert.equal(prior.version,PROJECT_VERSION);
assert.deepEqual(prior.wallFinishes,[]);
near(wallPanelLayout(prior).area,1625);
near(wallPanelLayout(readPortableModel(legacy)).area,1625);
for(const invalid of [undefined,0,-1,'3',NaN,Infinity,201]){
 assert.throws(()=>parseProject({...project,wallFinishes:[finish('shop:0',invalid)]}),/masonry height/);
}
for(const bad of [null,{},[null],Array(1),[finish('missing',3)],[finish('shop:0',1),finish('shop:0',null)],
 [{...finish('shop:3',null),material:'other'}],Array(5).fill(finish('shop:3',3))]){
 assert.throws(()=>parseProject({...project,wallFinishes:bad}),/wall finish/i);
}
assert.throws(()=>parseProject({...project,building:{parts:[part,part]}}),/ambiguous/);
assert.throws(()=>parseProject({...state,walls:[...state.walls,...state.walls]}),/ambiguous/);
console.log('PASS masonry areas, siding blanks, gable intersections, opening cuts, material round trip and validation');

import assert from 'node:assert/strict';
import {buildPlanProject} from './dist/plan-building.mjs';
import {parseProject,snapshotProject,createProjectState,PROJECT_VERSION} from './dist/project.mjs';
import {getWalls,gableInfills} from './dist/walls.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {panelSchedule} from './dist/panel-cut-list.mjs';
import {porchPostSides} from './dist/porch-posts.mjs';
import {summarize} from './dist/geometry.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';

// The shorter roof rises 3 feet along the last 6 feet of its rake and
// meets the upper plane. The exposed triangle has area 6 × 6 / 2.
const pts=rows=>rows.map(([x,y])=>({x,y}));
const footprint=pts([[0,0],[8,0],[8,-3],[14,-3],[14,0],[18,0],[18,20],[0,20]]);
const edges=['Rake','Ridge','Rake','Eave'];
const planes=[
 {points:pts([[0,-1],[18,-1],[18,21],[0,21]]),edges:['Rake','Eave','Rake','Ridge'],side:'East',eave:12,pitch:6},
 {points:pts([[6,-4],[14,-4],[14,0],[6,0]]),edges,side:'West',eave:10,pitch:6},
 {points:pts([[0,20],[6,20],[6,23],[18,23],[18,29],[0,29]]),side:'North',pitch:2,eave:9,independent:true,
  posts:[{u:.1,v:.8,size:10},{u:.9,v:.8,size:10}],edges:['Flashing','Rake','Flashing','Rake','Eave','Rake']}
];
const review={network:{footprint,planes},newProject:true,width:18,depth:23,wallHeight:13,notes:['Draft'],name:'Test',
 fileName:'Sketch.pdf',openings:[{wallIndex:2,kind:'Window',width:2,height:3,offset:2,sill:3,source:'Frame'}]};
const at={lat:45,lng:-121};
const build=r=>buildPlanProject(createProjectState(),r,at);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,x+' ≠ '+y);
function check(p){
 const walls=getWalls(p);
 assert.equal(walls.length,8);
 assert.equal(walls[2].openings.length,1);
 near(walls[1].profile.segments[0].topLeft,11);
 const summary=summarize(p.faces,p.origin,p.settings);
 const sides=porchPostSides(p.faces[2],summary.rows[2]);
 assert.equal(sides.length,8);
 const infills=gableInfills(p);
 assert.equal(infills.length,1);
 near(infills[0].widthFeet,6);
 const sheet=wallPanelLayout(p).rows.at(-1);
 assert.ok(sheet.infill&&sheet.cutReview);near(sheet.area,18);
 assert.equal(sheet.panels.length,2);
 near(sheet.panels[0].rawLengthInches,72);
 near(sheet.panels[1].rawLengthInches,36);
 near(sheet.panels[0].cutouts[0].headRightInches,18);
 near(sheet.panels[0].profilePoints.at(-1).y,54);
 assert.equal(panelSchedule(p,summary).wall.surfaces.at(-1).groups[0].withOpenings,0);
}
const state=build(review);
check(state);
check(parseProject(JSON.stringify(snapshotProject(state))));
check(readPortableModel(JSON.stringify(portableModel(state))));
const invalid=structuredClone(state);
invalid.faces[2].postBasis='unknown';
assert.throws(()=>parseProject(invalid),/reference frame/);
const old=structuredClone(state);old.version=11;
assert.equal(parseProject(old).faces[2].postBasis,undefined);
assert.equal(parseProject(old).building.parts[0].stepped,undefined);
assert.equal(readPortableModel(old).version,PROJECT_VERSION);
assert.throws(()=>build({...review,newProject:false}),/new project/);
assert.throws(()=>build({...review,openings:[{...review.openings[0],wallIndex:10}]}),/opening/);
const removed=structuredClone(state);
removed.faces.splice(1,1);
assert.equal(gableInfills(removed).length,0);
console.log('Stepped walls, gable cuts, polygon supports and versioned round trips passed.');

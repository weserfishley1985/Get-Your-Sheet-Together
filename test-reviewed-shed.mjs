import assert from 'node:assert/strict';
import {buildPlanProject} from './dist/plan-building.mjs';
import {createProjectState,parseProject,PROJECT_VERSION} from './dist/project.mjs';
import {FT,planeData,summarize,unproject,junctionReport,vertexJunctionReport,solvePlaneJunctions,roofEdgeKey} from './dist/geometry.mjs';
import {getWalls} from './dist/walls.mjs';
import {addRoofOverhang,roofTrimLayout} from './dist/roof-trim.mjs';
import {recognizePlan} from './dist/plan-recognition.mjs';

// Synthetic shed with stepped awnings meeting at the same plan edge.
const base=createProjectState();
const review={
  name:'Test shed',width:30,depth:18,roof:'shed',downslope:'North',pitch:2,wallHeight:10,
  openings:[{side:'West',kind:'Window',offset:4,width:4,sill:8,height:1,endHeight:1.5}],
  shedLayout:{overhang:2,canopies:[
    {name:'Low',side:'South',start:0,end:10,projection:5,eave:7,pitch:1},
    {name:'High',side:'South',start:10,end:24,projection:5,eave:9,pitch:2},
    {name:'West porch',side:'West',start:-1,end:19,projection:6,eave:8,pitch:2,
      posts:[{u:.2,v:.1,size:6},{u:.2,v:.9,size:6}]}
  ]}
};
const model=buildPlanProject(base,review,base.origin);
const [main,low,high,west]=model.faces;
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,x+' vs '+y);
const walls=getWalls(model);
assert.equal(walls.length,4);
assert.deepEqual(model.building.parts[0].roofFaceIds,[main.id]);
assert.ok(walls.every(w=>!w.profile.needsReview));
near(walls[0].profile.segments[0].topLeft,13);
near(walls[2].profile.segments[0].topLeft,10);
near(planeData(main,model.origin).height(planeData(main,model.origin).points[2])/FT,10-2/6);
near(summarize(model.faces,model.origin,model.settings).flat,34*22 + 24*5 + 6*20);
assert.deepEqual(model.faces.map(f=>f.bearing),[0,180,180,270]);
assert.equal(west.posts.length,2);
assert.deepEqual(junctionReport(model.faces,model.origin),[]);
assert.deepEqual(vertexJunctionReport(model.faces,model.origin),[]);
assert.notEqual(roofEdgeKey(low.points[1],low.points[2],low),roofEdgeKey(high.points[3],high.points[0],high));
assert.equal(solvePlaneJunctions(model.faces,model.origin).changed,false);
const adjusted=addRoofOverhang(model.faces,model.origin,low.id,1,6);
assert.deepEqual(adjusted[2],high);
model.trim.rake=true;
model.trim.casing=true;
const trim=roofTrimLayout(model);
assert.equal(trim.segments.filter(s=>s.kind==='Rake trim').length,8);
assert.ok(trim.warnings.some(w=>w.includes('sloping head')));
assert.deepEqual(parseProject(JSON.stringify(model)),model);
assert.equal(parseProject({...base,version:10}).version,PROJECT_VERSION);
assert.throws(()=>parseProject({...model,faces:[{...west,posts:[{u:3,v:.1,size:5}]}]}),/post location/);
assert.throws(()=>parseProject({...model,wallOpenings:[{...model.wallOpenings[0],endHeight:-1}]}),/end height/);
assert.throws(()=>buildPlanProject(base,{...review,shedLayout:{overhang:2,canopies:new Array(33)}},base.origin),/layout/);
const nextCenter=unproject({x:33*FT,y:0},model.origin);
assert.throws(()=>buildPlanProject(model,review,nextCenter),/overlaps/);
assert.equal(base.faces.length,0);

const arrows=(...rows)=>recognizePlan([{number:1,lines:rows.map(text=>({text}))}]).values.pitch;
assert.equal(arrows('Roof plan','2.5:12','2.5:12'),2.5);
assert.equal(arrows('Roof framing plan','2:12','4:12'),undefined);
assert.equal(arrows('Floor plan','4:12','4:12'),undefined);
console.log('PASS reviewed overhangs, independent canopy edges, wall heights, trim, migration and roof slope arrows');

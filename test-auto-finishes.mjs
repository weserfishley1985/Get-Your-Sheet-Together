import assert from 'node:assert/strict';
import {analyzeBlueprint} from './dist/auto-building.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {createProjectState} from './dist/project.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';

// A new 38 × 26 ft gable. Draw a south elevation in PDF points. Bed
// joints span the floor line as well as the cap, so using a nearby joint
// as the elevation datum or dropping the last course understates the band.
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);
const label=(text,c,y)=>({text,x:c-48,right:c+48,height:11,axis:'x',y});
async function draft({bond='running',scale=18,course=.25,split=false,notes=[]}={}){
  const paths=[];
  const pt=(x,z)=>({x:240+scale*x,y:530-scale*z});
  const stroke=(x,z,u,v)=>paths.push([pt(x,z),pt(u,v)]);
  paths.push([pt(0,0),pt(38,0),pt(38,12),pt(0,12),pt(0,0)]);
  for(let i=1;i<38;i++)stroke(i,3,i,12);
  const block=course===.5?1:2/3;
  if(bond!=='none')for(let row=0;row<3/course;row++){
    const z=row*course;
    if(split){
      stroke(0,z,15,z);
      stroke(15,z,38,z);
    }else stroke(0,z,38,z);
    const first=bond==='running'&&row%2 ? block/2 : block;
    for(let x=first;x<37.99;x+=block)stroke(x,z,x,z+course);
  }
  stroke(0,3,38,3);
  const specs=["Building size: 38' x 26'","Eave height: 12'",'Roof type: Gable',
    'Roof pitch: 6/12','Ridge direction: E-W','Foundation: masonry','Stone chimney',
    'North wall finish: board and batten siding',...notes];
  const mid=pt(19,0).x;
  const doc={
    pages:[
      {number:1,lines:specs.map((s,i)=>label(s,280,75+i*30))},
      {number:2,lines:[label('South elevation',mid,562),label('1/'+(72/scale)+'″ = 1′-0″',mid,580)]}
    ],
    paths:async number=>number===2?paths:[]
  };
  const result=await analyzeBlueprint(doc,'New plans.pdf');
  assert.ok(result.ready,result.reason);
  const model=buildPlanProject(createProjectState(),result.ready,{lat:44,lng:-120});
  return {finishes:result.ready.finishes,notes:result.notes,layout:wallPanelLayout(model)};
}

const east='East wall finish: Full height stone veneer';
for(const options of [{},{course:.5,scale:9},{split:true}]){
  const {finishes,notes,layout}=await draft({...options,notes:[east]});
  assert.deepEqual(finishes,[{wallIndex:0,height:3},{wallIndex:1,height:null}]);
  assert.ok(notes.some(n=>/brick hatching/.test(n)));
  const [south,end,north,west]=layout.rows;
  near(south.masonryArea,114);
  near(south.area,342);
  assert.ok(south.panels.length && south.panels.every(p=>p.baseHeightFeet===3 && p.rawLengthInches===108));
  near(end.masonryArea,396.5);
  assert.equal(end.count,0);
  near(north.masonryArea+west.masonryArea,0);
  near(layout.masonryArea,510.5);
}
const scoped=await draft({bond:'none',notes:['South wall finish: 36″ brick wainscot, metal siding above']});
assert.deepEqual(scoped.finishes,[{wallIndex:0,height:3}]);
near(scoped.layout.masonryArea,114);
for(const bond of ['grid','none']){
  const fallback=await draft({bond});
  assert.deepEqual(fallback.finishes,[]);
  near(fallback.layout.masonryArea,0);
}
for(const note of ['South wall finish: Metal siding','South wall finish: 48″ brick wainscot']){
  const conflict=await draft({notes:[east,note]});
  assert.deepEqual(conflict.finishes,[{wallIndex:1,height:null}]);
  near(conflict.layout.rows[0].masonryArea,0);
  assert.ok(conflict.notes.some(n=>/South wall.*conflicting/.test(n)));
}
console.log('PASS automatic gable finishes, running bond, masonry caps, label scope and conflict fallback');

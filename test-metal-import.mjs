import assert from 'node:assert/strict';
import {analyzeBlueprint} from './dist/auto-building.mjs';
import {readMetalEnvelope} from './dist/metal-envelope.mjs';
import {readMetalDraft} from './dist/metal-building.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {recognizePlan} from './dist/plan-recognition.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
import {getWalls} from './dist/walls.mjs';
import {summarize} from './dist/geometry.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {panelSchedule,cutListCsv} from './dist/panel-cut-list.mjs';
import {portableModel} from './dist/portable-model.mjs';

// Draw a different warehouse with a shorter office. No drawing file, network,
// stored project, review record or project title is available to the parser.
function sheets({shop=100,pitch=3,drain=4,overhead=12,noRoof=false,missingMark=false}={}){
 const W=shop+50,offset=100,scale=9;
 const line=(text,x=0,y=0,axis='x')=>({text,x,y,axis,right:x+3,height:8});
 const dim=(n,x,y,a)=>line(n+"'"+'-0"',x,y,a);
 const labels=[line('1/8"=1\'-0"')];
 for(const side of [30,1100]){
  for(const n of [W,shop,50])labels.push(dim(n,200,side,'x'));
  for(const n of [80,60,20])labels.push(dim(n,side,200,'y'));
 }
 const east=offset+(shop+10)*scale;
 const floor={number:41,lines:[...labels,line('FIRST FLOOR PLAN'),line('OFFICE',east,200),line('WAREHOUSE',500,200)]};
 if(!missingMark)floor.lines.push(line('81A',offset+20*scale-1.5,102));
 const roof={number:83,lines:[...labels,line('OVERALL ROOF PLAN'),line('METAL ROOFING',2000,10),line('7',1980,10),line('MEMBRANE ROOFING',2000,90),line('8',1980,90),line('7',500,150),line('8',east,150)]};
 for(const x of [500,east])roof.lines.push(line('RIDGE',x,385),line(pitch+':12',x,200),line(pitch+':12',x,550));
 const elev={number:77,lines:[line('NORTH ELEVATION'),line('SOUTH ELEVATION')]};
 for(const [name,n] of [['EAVE',15],['EAVE',19],['T.O. PARAPET',30],['T.O. RIDGE',27]]){
  const x=n*100;elev.lines.push(line(name,x,200),dim(n,x,190,'x'));
 }
 const schedule={number:4,lines:[line('DOOR SCHEDULE'),line('NOMINAL SIZE',20,30),line('81A',10,60),
    line('10\'-0"x'+overhead+'\'-0"',40,60),line('EXTERIOR OVERHEAD',150,60),line(drain+':12 PITCH TO DRAIN',200,210)]};
 const outline=[[0,0,0,80],[0,0,shop,0],[shop,0,W,0],[W,0,W,60],[shop,60,W,60],[0,32,shop,32],[shop,32,W,32],[0,80,shop,80]];
 const symbols=[[15,0,25,0],[15,.2,25,.2]];
 const paths=async n=>(n===83&&!noRoof?outline:n===41?symbols:[]).map(([a,b,c,d])=>[{x:offset+a*scale,y:offset+b*scale},{x:offset+c*scale,y:offset+d*scale}]);
 return {pages:[schedule,elev,roof,floor].map(p=>({...p,width:2400,height:1400,annotations:[]})),paths,
   modelAttachment:()=>assert.fail('unexpected model access')};
}
const testDoc=sheets();
const a=await analyzeBlueprint(testDoc,'unseen.pdf');
assert.ok(a.ready?.metal);
assert.equal(a.ready.metal.pitch,3);
assert.equal(a.ready.metal.ridgeY,32);
assert.equal(a.ready.metal.width,150);
assert.equal(a.ready.metal.shop,100);
assert.equal(a.ready.openings.length,1);
assert.equal(a.ready.openings[0].height,12);
assert.equal(a.ready.openings[0].offset,75);
let serial=0;
const project=buildPlanProject(createProjectState(),a.ready,{lat:0,lng:0},()=>String(++serial));
for(const p of [project,parseProject(JSON.parse(JSON.stringify(project))),portableModel(project)]){
 const summary=summarize(p.faces,p.origin,p.settings);
 assert.equal(summary.count,134);
 assert.equal(summary.rows.filter(r=>r.face.covering==='membrane'&&!r.panels.length).length,2);
 assert.ok(Math.abs(summary.metalSurface-8000*Math.hypot(1,3/12))<.001);
 const layout=wallPanelLayout(p);
 const office=layout.rows.filter(row=>row.settings.profileId==='smoothwall-1-5');
 assert.equal(office.reduce((s,r)=>s+r.count,0),160);
 assert.equal(getWalls(p).filter(w=>w.name.startsWith('Office /')).length,3);
 assert.equal(p.wallOpenings[0].height,12);
}
const cuts=panelSchedule(project,summarize(project.faces,project.origin,project.settings));
cuts.wall.surfaces.find(s=>s.qty).base=26/12;
assert.ok(cutListCsv(cuts).includes('Siding begins 26 inches above floor at masonry.'));
const changed=await readMetalDraft(sheets({shop:120,drain:8,overhead:14}),'unseen.pdf');
assert.equal(changed.ready.width,170);
assert.equal(changed.ready.openings[0].height,14);
assert.equal((await readMetalDraft(sheets({missingMark:true}),'other.pdf')).ready.openings.length,0);
assert.equal(await readMetalEnvelope(sheets({pitch:6})),null);
assert.equal(await readMetalEnvelope(sheets({noRoof:true})),null);
assert.equal(recognizePlan(testDoc.pages).values.pitch,3);
assert.equal(recognizePlan(testDoc.pages.slice(0,1)).values.pitch,undefined);
const c=new AbortController();c.abort();
await assert.rejects(analyzeBlueprint(testDoc,'cancelled.pdf',{signal:c.signal}));
console.log('Warehouse and office import passed');

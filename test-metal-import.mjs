import assert from 'node:assert/strict';
import {analyzeBlueprint} from './dist/auto-building.mjs';
import {readMetalEnvelope} from './dist/metal-envelope.mjs';
import {resolveCanopies} from './dist/metal-dimensions.mjs';
import {readMetalDraft,setSouthDepth} from './dist/metal-building.mjs';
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

// A different building with a stepped south roof. Both the delegation text and
// a real dimension have to be associated with the adjacent witness, not some
// other matching dimension on the sheet.
function extension(text){
 const doc=sheets(), page=doc.pages.find(p=>p.number===83), paths=doc.paths;
 const pt=(x,y)=>({x:100+x*9,y:100+y*9});
 const v=(t,x,y)=>({text:t,x,y:y+1.5,axis:'y',right:x+3,height:8});
 for(const [start,n] of [[0,10],[10,47],[57,43]]){
  const x=100+(start+n/2)*9-1.5;
  page.lines.push({text:n+"'"+'-0"',x,right:x+3,height:8,axis:'x',y:980});
 }
 page.lines.push(v(text,50,869.5),v('11\'-0"',32,1135));
 doc.paths=async n=>{
  const all=await paths(n);
  if(n!==83)return all;
  all.pop();
  for(const [x,y,X,Y] of [[0,80,10,80],[10,80,10,91],[10,91,57,91],[57,91,57,80],[57,80,100,80]])all.push([pt(x,y),pt(X,Y)]);
  all.push([{x:52,y:814},{x:52,y:925}]);
  return all;
 };
 return doc;
}
assert.equal((await readMetalEnvelope(extension('11\'-0"'))).projection.status,'printed');
assert.equal((await readMetalEnvelope(extension('13\'-0"'))).projection.status,'conflict');
assert.equal((await readMetalEnvelope(extension('11\'-0" ±'))).projection.status,'estimated');
const delegated=await readMetalDraft(extension('PER PEMB'),'unrelated.pdf');
assert.equal(delegated.ready.metal.projection.status,'manufacturer');
const model=buildPlanProject(createProjectState(),delegated.ready,{lat:0,lng:0});
const part=model.building.parts[0],old=model.faces[1],next=setSouthDepth(model,part.id,12.5);
assert.equal(old.eave-next.faces[1].eave,1.5*old.pitch/12);
assert.equal(next.building.parts[0].planSource.southProjection.confirmed,true);
assert.ok(next.quote.notes.includes('12\'-6" from user-entered supplier'));
assert.equal(model.building.parts[0].planSource.southProjection.depth,11);
assert.equal(JSON.stringify(old.points.slice(4)),JSON.stringify(next.faces[1].points.slice(4)));
assert.throws(()=>setSouthDepth(model,part.id,0));
assert.throws(()=>setSouthDepth(model,part.id,99));
const modified=parseProject(model);modified.faces[1].bearing=190;
assert.throws(()=>setSouthDepth(modified,part.id,10));

// Register a smaller corner from two reflected ceiling plans with additional
// detail scales. The upper and lower runs differ from the architectural set.
function ceiling(high){
 const lines=[],k=9,D=high?6:3;
 function mark(text,x,y,axis='x',n){
  lines.push({text,x,y,right:x+10,height:10,axis,n});
 }
 function dim(axis,n,at,row){
  mark(n+"'"+'-0"',axis==='x'?at-5:row,axis==='y'?at+5:row,axis,n);
 }
 mark((high?'SECOND':'FIRST')+' FLOOR REFLECTED CEILING PLAN',30,1000);
 mark('1/8"=1\'-0"',32,1015);
 mark('1/2"=1\'-0"',980,1015);
 mark('STEEL CANOPY',980,570);
 dim('x',40,600-20*k,40);dim('x',D,600+D/2*k,40);
 dim('y',D,200-D/2*k,800);dim('y',60,200+30*k,800);
 dim('y',42,200+21*k,760);
 let prev=0;
 for(const n of high?[31,9]:[7,22,11]){dim('x',n,600-(prev+n/2)*k,90);prev+=n;}
 prev=0;
 for(const n of high?[35,7]:[15,16,11]){dim('y',n,200+(prev+n/2)*k,720);prev+=n;}
 return {number:high?59:57,width:1200,height:1100,lines};
}
const lower=ceiling(false),upper=ceiling(true),roofSheet=testDoc.pages[2];
const verify=()=>resolveCanopies([lower,upper],p=>p.lines.filter(l=>l.n),roofSheet,{north:31,east:35,depth:6},
  [{side:'North',length:22,depth:3,start:121},{side:'East',length:16,depth:3,start:15}],150,100,60);
assert.equal(verify().upperSheet,59);
assert.ok(verify().decks.every(d=>d.dimensioned&&d.sheet===57));
lower.lines=lower.lines.filter(l=>l.n!==11||l.axis!=='x');
assert.equal(verify().decks[0].dimensioned,false);
assert.equal(verify().decks[1].dimensioned,true);
console.log('Warehouse and office import passed');

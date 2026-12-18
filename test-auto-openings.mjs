import assert from 'node:assert/strict';
import {detectOpenings} from './dist/auto-openings.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {createProjectState} from './dist/project.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';

// Entirely synthetic. Each view has its own plotted scale and PDF origin.
const values={width:42,depth:28,wallHeight:11,pitch:6,roofType:'gable',ridge:'EW',frontSide:'North'};
const label=(text,x,y,w=36)=>({text,x,y,height:8,right:x+w,axis:'x'});
function view(number,title,width,den,x,y,draw){
  const scale=72/den,mid=x+width*scale/2;
  const lines=[label(title,mid-40,y+24,80),label('1/'+den+'″ = 1′-0″',mid-28,y+36,56)];
  const paths=[],pt=(a,b)=>({x:x+a*scale,y:y-b*scale});
  const line=(a,b,c,d)=>paths.push([pt(a,b),pt(c,d)]);
  const box=(x,b,w,h,end=h,style)=>{
    const path=[pt(x,b),pt(x,b+h),pt(x+w,b+end),pt(x+w,b),pt(x,b)];
    if(style==='separate')for(let i=1;i<path.length;i++)paths.push([path[i-1],path[i]]);
    else paths.push(style==='open'?path.slice(0,4):path);
  };
  const frame=(x,b,w,h,end=h,style)=>{
    box(x,b,w,h,end,style);
    box(x+.25,b+.25,w-.5,h-.5,end-.5,style);
  };
  line(0,0,width,0);
  line(0,0,0,11);
  line(width,11,width,0);
  draw({frame,box,line});
  return {number,lines,paths};
}
function schedule(n){
  const lines=[];
  function add(y,kind,width,height,count,description){
    lines.push(label(kind+' SCHEDULE',60,y),label('WIDTH',40,y+18),label('HEIGHT',88,y+18),
      label(width+'′',40,y+36),label(height+'′',88,y+36),label(String(count),142,y+36),label(description,170,y+36));
  }
  add(70,'DOOR',6,7,1,'2-PANEL SLIDING DOOR');
  add(220,'WINDOW',3,3,n,'FIXED');
  return {number:1,lines};
}
const drawing=pages=>({pages,paths:async n=>pages.find(p=>p.number===n).paths});
const south=view(5,'Rear exterior elevation',42,8,100,400,({frame,box})=>{
  frame(6,0,3,7);
  frame(9,0,3,7);
  frame(16,2,3,3);
  frame(16,5,3,3);
  frame(25,0,11,9,9,'open');
  for(let i=0;i<4;i++)box(25.5,.5+2*i,10,1.5);
});
const north=x=>view(2,'FR0NT ELEVATION',42,4,52,505,({box})=>box(x,3,3,3));
const east=view(9,'ELEVATION - EAST',28,16,32,244,({frame})=>frame(9,11,4,1,3));
const west=view(3,'Right side elevation',28,8,250,200,({frame})=>frame(2,0,3,7,7,'separate'));
const doc=drawing([schedule(3),north(10.25),south,east,west]);
const result=await detectOpenings(doc,values);
assert.equal(result.complete,true);
assert.deepEqual(result.openings.map(({source,...row})=>row),[
  {side:'South',kind:'Door',offset:6,width:6,height:7,sill:0},
  {side:'South',kind:'Garage door',offset:25,width:11,height:9,sill:0},
  {side:'South',kind:'Window',offset:16,width:3,height:3,sill:2},
  {side:'South',kind:'Window',offset:16,width:3,height:3,sill:5},
  {side:'East',kind:'Window',offset:9,width:4,height:1,endHeight:3,sill:11},
  {side:'North',kind:'Window',offset:10.25,width:3,height:3,sill:3},
  {side:'West',kind:'Door',offset:2,width:3,height:7,sill:0}
]);
const model=buildPlanProject(createProjectState(),{...values,...result,roof:values.roofType,fileName:'Fixture.pdf'},
  {lat:45,lng:-123});
const gross=2*(42+28)*11+28*7;
assert.ok(Math.abs(wallPanelLayout(model).area-(gross-42-99-3*9-8-21))<1e-5);
assert.match(result.openings[0].source,/Sheet 5.*schedule/);

// Moving a frame moves only its own wall station. Schedules cannot place it.
const moved=await detectOpenings(drawing([schedule(3),north(16.75)]),values);
assert.equal(moved.openings.length,1);
assert.equal(moved.openings[0].offset,16.75);
assert.equal(moved.complete,false);
assert.equal((await detectOpenings(drawing([schedule(3)]),values)).openings.length,0);
const mismatch=await detectOpenings(drawing([schedule(4),north(3),south,east,west]),values);
assert.equal(mismatch.complete,false);
assert.match(mismatch.notes.join(' '),/counts differ/);

// Relabeling the roof makes the high window invalid on flat and hipped
// walls. Check that both ends of a tapered window fit a sloping rake.
for(const roofType of ['flat','hip']){
  const output=await detectOpenings(drawing([east]),{...values,roofType});
  assert.equal(output.openings.length,0);
  assert.equal(output.complete,false);
}
const shed={...values,roofType:'shed',downslope:'South'};
assert.equal((await detectOpenings(drawing([east]),shed)).openings.length,1);
const westHigh=view(4,'WEST ELEVATION',28,8,20,260,({frame})=>frame(23,10,4,3,2));
assert.equal((await detectOpenings(drawing([westHigh]),shed)).openings.length,0);
const overlap=view(6,'SOUTH ELEVATION',42,8,20,220,({frame})=>{
  frame(2,1,4,5);frame(4,3,3,4);
});
const conflict=await detectOpenings(drawing([overlap]),values);
assert.equal(conflict.openings.length,1);
assert.match(conflict.notes.join(' '),/overlap/);
const unscaled={...west,lines:west.lines.slice(0,1)};
const wrongScale={...west,lines:[...west.lines,{...west.lines[1],text:'1/2" = 1′'}]};
for(const pages of [[unscaled],[wrongScale],[west,{...west,number:10}],[{...west,paths:[]}]]){
  const output=await detectOpenings(drawing(pages),values);
  assert.equal(output.openings.length,0);
  assert.equal(output.complete,false);
}
console.log('Scaled CAD elevations, frame extraction, opening placement and review checks passed.');

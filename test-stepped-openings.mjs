import assert from 'node:assert/strict';
import {readSteppedOpenings} from './dist/stepped-openings.mjs';

// Fictional two-storey footprint with a recessed entry, plotted at different
// scales and origins. All coordinates passed to the reader are sheet points.
const shape={
  footprint:[[0,0],[12,0],[12,5],[27,5],[27,19],[0,19]].map(([x,y])=>({x,y})),
  width:27,depth:19,bounds:{left:45,bottom:340,scale:9,number:7,stud:5.5}
};
const print=(text,x,y)=>({text,x:x-7,right:x+7,y,height:10,axis:'x'});
const page=(number,lines,paths=[])=>({number,lines,paths});
function specification(){
  const rows=[
    ['W1','4040FX 1 1 4040 48"X48"'],
    ['W2','4030FX 1 2 4030 48"X36"'],
    ['D1','4070 1 1 4070 EX 50"X86"'],
    ['D2','4070 1 1 4070 IN 50"X86"'],
    ['D3','10080 1 1 10080 OVERHEAD EX 120"X96"'],
    ['W3','3050 1 1 3050 36"X60"'],
    ['W4','3030 1 1 3030 36"X36"']
  ];
  return page(3,[print('NUMBER LABEL QTY FLOOR SIZE',32,40),...rows.flatMap(([code,row],i)=>
    [print(code,32,56+15*i),print(row,72,56+15*i)])]);
}
function plan(upper){
  const {left,bottom,scale}=upper?{left:105,bottom:480,scale:18}:shape.bounds;
  const pt=(x,y)=>({x:left+scale*x,y:bottom-scale*y});
  const paths=[],lines=[print(upper?'SECOND FLOOR PLAN':'MAIN FLOOR PLAN',200,550),
    print(upper?'1/4" = 1′':'1/8" = 1′',220,570)];
  const box=(x,y,r,t)=>paths.push([pt(x,y),pt(r,y),pt(r,t),pt(x,t),pt(x,y)]);
  const tag=(text,x,y)=>{
    const p=pt(x,y);lines.push(print(text,p.x,p.y+4));
  };
  const s=shape.bounds.stud/12;
  box(12,5,16,5+s);box(20,5,27,5+s);
  tag(upper?'W2':'W1',18,4.4);
  if(upper){
    box(0,0,12,s);box(0,19-s,27,19);
  }else{
    box(0,0,3,s);box(7,0,12,s);
    tag('D1',5,-.6);
    box(0,19-s,4,19);box(7,19-s,15,19);box(25,19-s,27,19);
    tag('D3',20,19.5);tag('W3',5.5,19.5);
    box(0,s,s,6);box(0,9,s,19-s);tag('W4',-.5,7.5);
    tag('D2',7,8);
  }
  return page(upper?8:7,lines,paths);
}
function elevation(number,side,units,marks,datum=false){
  const scale=72/units,x=200,base=400;
  const lines=[print(side+' elevation',330,442),print('1/'+units+'" = 1′',315,460)];
  for(const [name,station,height] of marks){
    const l=print(name,x+station*scale,base-height*scale+4);
    lines.push(l,{...l}); // repeated CAD strokes must not multiply quantities
  }
  if(datum)lines.push(print('TOP OF SLAB',640,base-4.5));
  return page(number,lines,[[{x,y:base},{x:700,y:base}]]);
}
const front=elevation(1,'FRONT',4,[['D1',5,3.5],['W1',18,5],['W2',18,14.5]]);
front.lines.push(print('1/8" = 1′',756,603)); // title-block scale differs from view
const rear=elevation(2,'NORTH',8,[['D3',7,4],['W3',21.5,5.5]]);
const west=elevation(6,'Left',8,[['W4',11.5,6.5]],true);
const first=plan(false),second=plan(true),table=specification();
const read=(...pages)=>readSteppedOpenings({
  pages,paths:async n=>pages.find(p=>p.number===n).paths
},shape);
const normal=await read(first,front,second,rear,west,table,{...table,number:10},{...front,number:11});
const locations=normal.openings.map(o=>[o.wallIndex,o.kind,o.offset,o.width,o.height,o.sill]);
assert.deepEqual(locations.sort(),[
  [0,'Door',3,4,7,0],[2,'Window',4,4,4,3],[2,'Window',4,4,3,13],
  [4,'Garage door',2,10,8,0],[4,'Window',20,3,5,3],[5,'Window',10,3,3,5]
].sort());
assert.equal(normal.notes.length,1);
assert.ok(normal.openings.every(o=>o.source.includes('Schedule sheet 3')));

// Move the elevation tag one foot and leave all floor geometry unchanged.
const moved=elevation(1,'SOUTH',4,[['D1',5,3.5],['W1',18,6],['W2',18,14.5]]);
const changed=await read(first,second,moved,table);
assert.equal(changed.openings.find(o=>o.source.startsWith('W1 ')).sill,4);
// If two views disagree about this height, omit just the disputed assembly.
const conflict=await read(first,second,moved,{...front,number:11},table);
assert.equal(conflict.openings.length,2);
assert.ok(!conflict.openings.some(o=>o.source.startsWith('W1 ')));
assert.match(conflict.notes.join(' '),/W1/);
const missing=await read(first,front,table);
assert.equal(missing.openings.length,2);
const unconfirmed=structuredClone(west);
unconfirmed.lines.pop();
assert.equal((await read(first,unconfirmed,table)).openings.length,0);
assert.equal((await read(first,second,table)).openings.length,0);
assert.equal((await read(front,table)).openings.length,0);
assert.equal((await read(first,front)).openings.length,0);
const mismatch=structuredClone(first);
mismatch.lines=mismatch.lines.map(l=>l.text==='W1'?{...l,x:l.x+40,right:l.right+40}:l);
const movedOffGap=await read(mismatch,second,front,table);
assert.ok(!movedOffGap.openings.some(o=>o.source.startsWith('W1 ')));
console.log('Stepped wall schedules, exterior gaps, scale registration and opening heights passed.');

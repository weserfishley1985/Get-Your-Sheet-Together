import assert from 'node:assert/strict';
import {readSteppedWalls,wallFrames} from './dist/stepped-walls.mjs';

// Generated L-shaped house with a stepped corner, interrupted framing,
// interior partitions, a covered porch, and duplicate CAD strokes.
function floor({width=38,depth=29,x=12,y=8,stud=5.5,scale=18,posts=true,offset=0}={}) {
  const left=101+offset, bottom=1200-offset, t=stud/12;
  const box=(x1,y1,x2,y2)=>[[x1,y1],[x2,y1],[x2,y2],[x1,y2],[x1,y1]]
    .map(([x,y])=>({x:left+scale*x,y:bottom-scale*y}));
  const paths=[
    box(x,0,width,t),
    box(width-t,t,width,depth/3),
    box(width-t,depth/3+5,width,depth-t),
    box(0,depth-t,width/2-3,depth),
    box(width/2+3,depth-t,width,depth),
    box(0,y+t,t,depth-t),
    box(0,y,x+t,y+t),
    box(x,t,x+t,y),
    box(x+5,0,x+5+3.5/12,depth), // partition
    box(-6,0,-5.25,.75),box(-6,10,-5.25,10.75), // aligned exterior posts
    box(16,10,16.75,10.75), // same size, inside the house
    box(33,-8,34,-7) // isolated square
  ];
  paths.push(paths[0].slice().reverse(),paths[9].slice().reverse());
  const line=text=>({text,x:60,y:30,height:10,axis:'x'});
  const title=line('FIRST FLOOR PLAN'), plot=line(scale===18?'1/4"=1′-0″':'3/16"=1′-0″');
  const index={number:1,lines:[title,plot,line('SECOND FLOOR PLAN'),line('ROOF PLAN')]};
  const page={number:7,lines:[title,plot,...(posts?[line('PORCH - COVERED')]:[])]};
  const doc={pages:[index,page],paths:async n=>{assert.equal(n,7);return paths;}};
  return {doc,paths,expected:[[x,0],[width,0],[width,depth],[0,depth],[0,y],[x,y]],
    origin:{left,bottom,scale,number:7,stud}};
}

for (const options of [{},{width:42,depth:35,x:15,y:11,stud:7.25,scale:13.5,offset:150}]) {
  const {doc,paths,expected,origin}=floor(options);
  assert.equal(wallFrames(paths,origin.scale,options.stud).length,8);
  for (let i=0;i<2;i++) {
    paths.reverse();
    const found=await readSteppedWalls(doc);
    assert.deepEqual(found.bounds,origin);
    assert.deepEqual(found.footprint.map(p=>[p.x,p.y]),expected);
    assert.equal(found.width,expected[1][0]);
    assert.equal(found.depth,expected[2][1]);
    assert.equal(found.posts.length,2);
    assert.ok(found.posts.every(p=>p.size===9 && p.x<0));
    assert.ok(found.notes.some(n=>n.includes('Sheet 7')));
  }
}
assert.deepEqual((await readSteppedWalls(floor({posts:false}).doc)).posts,[]);
const open=floor();
open.paths.splice(5,1);
assert.equal(await readSteppedWalls(open.doc),null);
const noScale=floor();
noScale.doc.pages[1].lines.splice(1,1);
assert.equal(await readSteppedWalls(noScale.doc),null);
const multiple=floor();
multiple.doc.pages.push({...multiple.doc.pages[1],number:9});
assert.equal(await readSteppedWalls(multiple.doc),null);
const detached=floor();
detached.paths.push(...floor({offset:800}).paths);
assert.equal(await readSteppedWalls(detached.doc),null);
console.log('Stepped exterior wall tracing passed.');

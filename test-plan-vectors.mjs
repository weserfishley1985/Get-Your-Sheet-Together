import assert from 'node:assert/strict';
import {drawingPaths} from './dist/plan-vectors.mjs';
const op={save:1,restore:2,transform:3,constructPath:4,closeStroke:5,stroke:6,beginAnnotation:7,
  endAnnotation:8,endPath:9,paintFormXObjectBegin:10,paintFormXObjectEnd:11};
const page={width:260,height:360,transform:[0,1,1,0,0,0]};
const line=[0,10,15,1,35,15];
const path=(points,paint=op.stroke)=>[op.constructPath,[paint,[Float32Array.from(points)]]];
const parse=(items,budget)=>drawingPaths({fnArray:items.map(i=>i[0]),argsArray:items.map(i=>i[1])},page,op,budget);
const items=[
  [op.save],[op.transform,[1,0,0,1,20,30]],path(line),
  [op.paintFormXObjectBegin,[[2,0,0,2,0,0]]],path(line),[op.paintFormXObjectEnd],
  [op.restore],path(line),[op.beginAnnotation],path(line),[op.endAnnotation],
  path(line,op.endPath),path([0,10,10,1,1000,10]),path([0,0,0,2,2,2,5,5,10,10,1,12,12])
];
assert.deepEqual(parse(items),[
  [{x:45,y:30},{x:45,y:55}],
  [{x:60,y:40},{x:60,y:90}],
  [{x:15,y:10},{x:15,y:35}],
  [{x:10,y:10},{x:12,y:12}]
]);
const loop=parse([path([...line,1,35,25],op.closeStroke)])[0];
assert.equal(loop.length,4);
assert.deepEqual(loop[0],loop.at(-1));
assert.throws(()=>parse(items,2),/limit/);
assert.throws(()=>parse(Array(152).fill([op.save])),/nesting/);
console.log('Drawing path transforms, bounds, curved segments, clips and annotations passed.');

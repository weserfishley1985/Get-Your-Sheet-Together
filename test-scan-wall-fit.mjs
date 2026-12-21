import assert from 'node:assert/strict';
import {FT,unproject} from './dist/geometry.mjs';
import {fitPorchReturns,fittedReturn} from './dist/scan-wall-fit.mjs';
import {createProjectState,parseProject,snapshotProject} from './dist/project.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);
const origin={lat:42,lng:-122};
const geo=(x,y)=>unproject({x:x*FT,y:y*FT},origin);
const point=(x,y)=>({x,y});
const box=(x,y,w,h)=>[point(x,y),point(x+w,y),point(x+w,y+h),point(x,y+h)];
const face=(id,points,eave,type='Main roof',edges=[])=>({id,type,points:points.map(p=>geo(p.x,p.y)),eave,pitch:0,bearing:180,edges});
function house(faces,w=20){
 const model=createProjectState();
 model.origin=origin;model.faces=faces;
 model.building={parts:[{id:'house',stepped:true,fitSteppedWalls:true,wallHeight:9,
  footprint:box(0,0,w,14).map(p=>geo(p.x,p.y)),roofFaceIds:faces.map(f=>f.id)}]};
 return model;
}
const row=s=>wallPanelLayout(s).rows[0];

// A lower roof rises to meet a stepped rake at the corner. The visible
// line ends 1.5 feet short of the actual wall. Preserve the adjacent ridge.
function example(span){
 const edge={a:point(8,-1),b:point(8,8),m:point(8,3.5),len:9,tag:'Flashing'};
 const low={points:box(0,-1,8,9),edges:[{tag:'Eave'},edge,{tag:'Ridge'},{tag:'Rake'}],
  axis:'y',pitch:6,dir:1,g:{x:0,y:.5},offset:10,adj:[]};
 const high={...low,points:box(8,-1,5,12),offset:14};
 edge.owners=[low,high];
 const graph={faces:[low,high],edges:[edge]};
 fitPorchReturns(graph,box(0,0,span,12));
 return {edge,low,high,graph};
}
const {edge,low,high,graph}=example(9.5);
assert.equal(low.points.length,low.edges.length);
assert.equal(low.points[1].x,9.5);
assert.deepEqual(low.points[3],point(8,8));
assert.equal(graph.edges.filter(e=>e.concealed).length,1);
const wall=fittedReturn(graph,edge,{name:'Return'});
assert.deepEqual(wall.a,point(9.5,0));
assert.deepEqual(wall.b,point(9.5,8));
near(wall.height,14);near(wall.baseHeight,10);
assert.equal(example(12).edge.support,undefined); // too far to be an eave
const fitted=house([face('low',low.points,10,'Main roof',low.edges.map(e=>e.tag)),face('high',high.points,14)],9.5);
assert.equal(row(fitted).profile.resolution,'Stepped eave');
near(row(fitted).area,95);
fitted.faces[0].edges[1]='Rake';
assert(row(fitted).cutReview); // a user removed the supporting flashing

// Same lower porch extends under a projecting main roof and ends at the
// recorded wall. No evidence for a second full-height wall behind it.
const porch=house([face('main',box(-1,-1,22,17),15),face('porch',box(-1,-6,22,6),10,'Porch',['Eave','Rake','Flashing','Rake'])]);
near(row(porch).area,200);
assert.equal(row(porch).profile.resolution,'Porch roof');
assert.equal(row(porch).cutReview,false);
assert.equal(row(parseProject({...porch,version:14})).cutReview,true);
assert.throws(()=>parseProject({...porch,building:{parts:[{...porch.building.parts[0],fitSteppedWalls:1}]}}));
porch.faces[1].points=box(4,-6,12,7).map(p=>geo(p.x,p.y));
assert(row(porch).cutReview); // an unsupported interior overlap stays flagged

// A paired shed dormer has two side returns aligned with the lower
// opening. Its projecting roof is wider than the raised wall beneath.
const host=[[-1,-1],[6,-1],[6,5],[14,5],[14,-1],[21,-1],[21,15],[-1,15]].map(([x,y])=>point(x,y));
const shed=house([face('main',host,10),face('shed',box(5,-1,10,6),16,'Dormer')]);
shed.walls=[6,14].map(x=>({id:'return'+x,a:geo(x,0),b:geo(x,5),height:16,baseHeight:10}));
shed.wallOpenings=[{id:'window',wallId:'house:0',kind:'Window',width:4,offset:8,sill:11,height:4}];
for(const model of [shed,parseProject(snapshotProject(shed)),readPortableModel(portableModel(shed))]){
 const front=row(model);
 assert.equal(front.cutReview,false);
 assert.equal(front.profile.resolution,'Shed dormer');
 near(front.area,20*10+8*6-4*4);
 near(front.profile.segments[1].left,6);
 near(front.profile.segments[1].right,14);
 assert(front.panels.every(p=>!p.cutReview));
}
shed.walls.pop();
assert(row(shed).cutReview);

// A fractionally displaced drawn seam can be corrected from its two
// slopes. An unrelated step or gap must stay visible for review.
const corner=house([{...face('rake',box(0,-1,6,16),8),pitch:6,bearing:270},face('eave',box(6,-1,14,16),11.125)]);
near(row(corner).profile.segments[0].right,6.25);
assert.equal(row(corner).profile.resolution,'Rake intersection');
corner.faces[1].eave=13;
assert(row(corner).cutReview);
corner.faces.splice(1);
assert(row(corner).cutReview);
console.log('PASS scanned wall supports, stepped eaves, recessed porch, paired dormer, profile edits and round trips');


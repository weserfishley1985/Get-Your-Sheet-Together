import assert from 'node:assert/strict';
import {adjustOutline,outlineEdges} from './dist/outline-adjust.mjs';
import {inferAerialRoof} from './dist/aerial-roof.mjs';
import {buildAerialModel} from './dist/aerial-model.mjs';
import {createProjectState,parseProject,snapshotProject} from './dist/project.mjs';
import {FT,area,distance,project,unproject,validPolygon,summarize,roofEdgeKey,junctionReport} from './dist/geometry.mjs';
const origin={lat:45,lng:-120};
const geo=([x,y])=>unproject({x:x*FT,y:y*FT},origin);
const local=p=>{const {x,y}=project(p,origin);return {x:x/FT,y:y/FT};};
const rectangle=[[0,0],[40,0],[40,24],[0,24]].map(geo);
const reversed=[rectangle[0],rectangle[3],rectangle[2],rectangle[1]];
const near=(a,b,tol=.0001)=>assert.ok(Math.abs(a-b)<=tol,a+' vs '+b);

function at(p,x,y){const q=local(p);near(q.x,x);near(q.y,y);}
const sqFt=points=>area(points.map(local));
function adjusted(points,op){
 const before=structuredClone(points),out=adjustOutline(points,op);
 assert.deepEqual(points,before,'input changed during '+op.type);
 assert.ok(validPolygon(out.map(local)),'degenerate output from '+op.type);
 return out;
}
function rejected(points,op,pattern){
 const before=structuredClone(points);
 assert.throws(()=>adjustOutline(points,op),pattern);
 assert.deepEqual(points,before,'rejected operation changed the outline');
}

// Follow the edited guide through the actual model, ridge ownership, panel
// summary and JSON save/open. Allow 0.1 sq ft for millimetre quantization.
function modelCheck(points,{planes,ridges,valleys,ridgeFeet}){
 const draft=inferAerialRoof(points,null);
 assert.ok(draft,'adjusted guide could not produce a draft');
 assert.equal(draft.faces.length,planes);
 assert.equal(draft.counts.ridge,ridges);
 assert.equal(draft.counts.valley,valleys);
 const state=createProjectState();
 state.outlines=[{id:'guide',name:'Edited guide',points}];
 let serial=0;
 const model=buildAerialModel(state,draft,()=>String(++serial));
 const reopened=parseProject(JSON.stringify(snapshotProject(model)));
 assert.deepEqual(reopened.outlines,state.outlines);
 assert.deepEqual(reopened.faces,model.faces);
 assert.deepEqual(reopened.building,model.building);
 assert.equal(reopened.ui.view,'three');
 const {faces,origin:base,settings}=reopened;
 const seams=new Map();
 for(const face of faces){
  for(const [i,label] of face.edges.entries()){
   if(label!=='Ridge')continue;
   const a=face.points[i],b=face.points[(i+1)%face.points.length],key=roofEdgeKey(a,b,face);
   const owners=seams.get(key)||[];
   owners.push(distance(project(a,base),project(b,base))/FT);
   seams.set(key,owners);
  }
 }
 assert.equal(seams.size,ridges);
 for(const lengths of seams.values()){
  assert.equal(lengths.length,2);
  near(lengths[0],lengths[1]);
  if(ridgeFeet!==undefined)near(lengths[0],ridgeFeet,.015);
 }
 assert.ok(junctionReport(faces,base,.002).every(j=>j.status==='aligned'));
 const summary=summarize(faces,base,settings);
 near(summary.flat,sqFt(points),.1);
 assert.ok(summary.rows.every(row=>row.panels.length>0));
 assert.equal(summary.count,summarize(model.faces,model.origin,model.settings).count);
}

for(const points of [rectangle,reversed]){
 const reverse=points===reversed,edge=reverse?3:0;
 const south=outlineEdges(points)[edge];
 near(south.length/FT,40);near(south.n.x,0);near(south.n.y,-1);
 near(south.t.x,reverse?-1:1);at(south.mid,20,0);
 for(const feet of [-1,1]){
  const grown=adjusted(points,{type:'expand',feet});
  at(grown[0],-feet,-feet);at(grown[2],40+feet,24+feet);
  near(sqFt(grown),(40+2*feet)*(24+2*feet));
  const moved=adjusted(points,{type:'edge',edge,feet});
  at(moved[0],0,-feet);at(moved[2],40,24);
  near(sqFt(moved),40*(24+feet));
 }
 const drag=adjusted(points,{type:'edge',edge,to:geo([7,-3])});
 at(drag[0],0,-3);at(drag[2],40,24);
 near(sqFt(drag),1080);
 modelCheck(drag,{planes:4,ridges:1,valleys:0,ridgeFeet:13});
 const moved=adjusted(points,{type:'move',east:-3.5,north:1.25});
 for(const [i,p] of points.entries()){
  const q=local(p);
  at(moved[i],q.x-3.5,q.y+1.25);
 }
 near(sqFt(moved),960);
 const calibrated=adjusted(points,{type:'scale',edge,feet:50});
 near(outlineEdges(calibrated)[edge].length/FT,50);
 at(calibrated[0],-5,-3);at(calibrated[2],45,27);
 near(sqFt(calibrated),1500);
 modelCheck(calibrated,{planes:4,ridges:1,valleys:0,ridgeFeet:20});
 const rotated=adjusted(points,{type:'rotate',degrees:90});
 at(rotated[0],8,32);at(rotated[2],32,-8);near(sqFt(rotated),960);
 const oblique=adjusted(points,{type:'rotate',degrees:-33});
 const enlarged=adjusted(oblique,{type:'expand',feet:1});
 near(sqFt(enlarged),42*26,.01);
 modelCheck(enlarged,{planes:4,ridges:1,valleys:0,ridgeFeet:16});
 const corner=adjusted(points,{type:'corner',edge:2,to:geo([42,26])});
 at(corner[0],0,0);at(corner[2],42,26);near(sqFt(corner),42*26);
 const free=adjusted(points,{type:'corner',edge:2,to:geo([42,26]),free:true});
 at(free[2],42,26);
 for(const k of [0,1,3])near(distance(local(free[k]),local(points[k])),0);
 near(sqFt(free),1024);
 const split=adjusted(points,{type:'split',edge});
 assert.equal(split.length,5);at(split[edge+1],20,0);near(sqFt(split),960);
 rejected(split,{type:'edge',edge,feet:1},/in line/);
 const restored=adjusted(split,{type:'remove',edge:edge+1});
 for(const [i,p] of points.entries())near(distance(local(p),local(restored[i])),0);

 for(const depth of [4,-4]){
  for(const start of [0,9,30]){
   const section=adjusted(points,{type:'section',edge,start,width:10,depth});
   const flush=start!==9;
   assert.equal(section.length,flush?6:8);
   near(sqFt(section),960+depth*10);
   const x=reverse?30-start:start;
   for(const end of [x,x+10])assert.ok(section.map(local).some(p=>Math.abs(p.x-end)<1e-5&&Math.abs(p.y+depth)<1e-5));
   modelCheck(section,flush?{planes:6,ridges:2,valleys:1}:
    depth>0?{planes:7,ridges:2,valleys:2}:{planes:8,ridges:3,valleys:2});
  }
  const full=adjusted(points,{type:'section',edge,start:0,width:40,depth});
  assert.deepEqual(full,adjusted(points,{type:'edge',edge,feet:depth}));
 }
 rejected(points,{type:'expand',feet:-12},/collapse/);
 rejected(points,{type:'edge',edge,feet:-25},/collapse/);
 for(const feet of [0,9.9,161,Infinity])rejected(points,{type:'scale',edge,feet},/length/);
 for(const args of [{width:.2},{width:42},{start:-.5},{depth:.1}]){
  rejected(points,{type:'section',edge,start:2,width:7,depth:3,...args},/section/);
 }
 for(const depth of [-24,-30])rejected(points,{type:'section',edge,start:9,width:10,depth},/cross|touch/);
}
rejected(rectangle,{type:'corner',edge:1,to:geo([15,32]),free:true},/cross|touch/);
rejected(rectangle.slice(0,3),{type:'remove',edge:1},/three/);
rejected(rectangle,{type:'edge',edge:4,feet:1},/edge/);
rejected(rectangle,{type:'rotate',degrees:NaN},/simple|degrees/);
rejected(rectangle,{type:'unknown'},/adjustment/);
rejected([],{type:'move',east:1,north:1},/corners/);

// The extrema should be inclusive despite geographic round-off. Dragging
// onto the neighboring corner must not leave a zero-length edge.
for(const feet of [10,160]){
 const scaled=adjusted(rectangle,{type:'scale',edge:0,feet});
 near(sqFt(scaled),960*(feet/40)**2,.001);
}
rejected(rectangle,{type:'corner',edge:1,to:rectangle[0],free:true},/simple|cross|touch|edge|corner/);
console.log('PASS outline offsets, translation, scale, drags, rotation, projections, recesses, rejection, model generation and project round trip.');

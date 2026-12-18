import assert from 'node:assert/strict';
import {inferAerialRoof} from './dist/aerial-roof.mjs';
import {buildAerialModel} from './dist/aerial-model.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
import {FT,area,distance,junctionReport,planeData,project,roofEdgeKey,summarize,
 unproject,validPolygon,vertexJunctionReport} from './dist/geometry.mjs';
import {roofTrimLayout} from './dist/roof-trim.mjs';

const origin={lat:45,lng:0},span=40;
const rect=[[-10,-6],[10,-6],[10,6],[-10,6]];
const ell=[[-10,-8],[10,-8],[10,-2],[-4,-2],[-4,8],[-10,8]];
const courtyard=[[-10,-8],[10,-8],[10,8],[4,8],[4,-2],[-4,-2],[-4,8],[-10,8]];
const close=(value,target,tol,label)=>assert.ok(Math.abs(value-target)<=tol,label+' got '+value+', expected '+target+' ± '+tol);

// Synthetic north-up half-metre samples, heights in feet. A hip and a
// gable here have the same eaves, pitch, maximum height and footprint.
function fixture(shape,mode,angle,reverse){
 const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const points=shape.map(([x,y])=>unproject({x:c*x-s*y,y:s*x+c*y},origin));
 if(reverse)points.reverse();
 if(!mode)return {points,evidence:null};
 const n=span*2,data=new Float32Array(n*n);
 for(let i=0;i<n*n;i++){
  const u=(i%n+.5)/2-span/2,v=span/2-(Math.floor(i/n)+.5)/2;
  const dx=10-Math.abs(c*u+s*v),dy=6-Math.abs(c*v-s*u);
  if(dx<0||dy<0)continue;
  const run=mode==='flat'?0:mode==='hip'?Math.min(dx,dy):dy;
  data[i]=12+run*4/12/FT;
 }
 return {points,evidence:{origin,span,heightGrid:{width:n,height:n,data},photo:null}};
}

// Exercise the actual project conversion and reporting keys. Area alone
// cannot detect mismatched seam splits or two differently labelled owners.
function check(name,shape,mode,angle,reverse){
 const {points,evidence}=fixture(shape,mode,angle,reverse),original=structuredClone(points);
 const draft=inferAerialRoof(points,evidence);
 assert.deepEqual(points,original,name+' input mutated');
 assert.ok(draft,name+' missing draft');
 assert.ok(draft.note?.trim(),name+' missing assumptions');
 assert.equal(draft.basis,mode?'lidar':'assumed',name+' evidence attribution');
 let id=0;
 const model=buildAerialModel(createProjectState(),draft,()=>String(++id));
 const {faces,origin:base,settings}=model;
 assert.deepEqual(parseProject(JSON.stringify(model)).faces,faces);
 const footprint=points.map(p=>project(p,base)),planArea=area(footprint);
 const summary=summarize(faces,base,settings);
 close(summary.flat*FT**2,planArea,.05,name+' plan area m²');
 assert.ok(summary.rows.every(row=>row.panels.length>0),name+' missing cuts');
 const seams=new Map(),labels={Ridge:0,Hip:0,Valley:0,Rake:0,Eave:0};
 const peaks=[],areas=[];
 for(const face of faces){
  const data=planeData(face,base);
  assert.ok(validPolygon(data.points),name+' invalid face');
  peaks.push(...data.points.map(p=>data.height(p)/FT));
  areas.push(data.flat);
  if(mode)close(face.pitch,mode==='flat'?0:4,.3,name+' pitch');
  for(const [i,p] of face.points.entries()){
   const j=(i+1)%face.points.length,key=roofEdgeKey(p,face.points[j],face);
   const a=data.points[i],b=data.points[j],label=face.edges[i];
   if(!seams.has(key))seams.set(key,[]);
   seams.get(key).push({label,a,b});
   if(label==='Eave')for(const v of [a,b])close(data.height(v)/FT,draft.wallHeight,.02,name+' eave ft');
   if(label==='Ridge')close(data.height(a),data.height(b),.001,name+' level ridge');
  }
 }
 let perimeter=0;
 for(const owners of seams.values()){
  const {label,a,b}=owners[0];
  assert.ok(Object.hasOwn(labels,label),name+' unexpected '+label);
  labels[label]++;
  const outer=label==='Eave'||label==='Rake';
  assert.equal(owners.length,outer?1:2,name+' '+label+' owner count');
  if(outer)perimeter+=distance(a,b);
  else{
   assert.equal(owners[1].label,label,name+' mismatched labels');
   close(distance(a,owners[1].b)+distance(b,owners[1].a),0,.001,name+' reversed seam');
  }
 }
 const boundary=footprint.reduce((sum,p,i)=>sum+distance(p,footprint[(i+1)%footprint.length]),0);
 close(perimeter,boundary,.05,name+' exterior length m');
 for(const type of ['Ridge','Hip','Valley'])assert.equal(draft.counts[type.toLowerCase()],labels[type],name+' count '+type);
 const joints=[...junctionReport(faces,base,.001),...vertexJunctionReport(faces,base,.001)];
 assert.ok(joints.every(j=>j.status==='aligned'),name+' seam height mismatch');
 assert.deepEqual(roofTrimLayout({...model,trim:{ridgeCap:true}}).warnings,[],name+' ridge trim');
 if(mode){
  close(draft.wallHeight,12,.75,name+' wall height ft');
  close(Math.max(...peaks),12+(mode==='flat'?0:2/FT),.8,name+' peak ft');
 }
 if(mode==='flat'){
  assert.equal(faces.length,1);
  assert.equal(labels.Ridge+labels.Hip+labels.Valley,0);
 }else if(mode==='gable'){
  assert.equal(faces.length,2);
  assert.deepEqual(labels,{Eave:2,Rake:4,Hip:0,Ridge:1,Valley:0});
  for(const a of areas)close(a,120,.05,name+' symmetric gable');
 }else if(shape===rect){
  assert.equal(faces.length,4);
  assert.deepEqual(labels,{Eave:4,Rake:0,Hip:4,Ridge:1,Valley:0});
  areas.sort((a,b)=>a-b).forEach((a,i)=>close(a,i<2?36:84,.05,name+' symmetric hip'));
 }else{
  assert.equal(labels.Valley,shape===ell?1:2,name+' reentrant corners');
  assert.equal(labels.Hip,shape===ell?5:6,name+' projecting corners');
  assert.ok(labels.Ridge>0&&labels.Eave>=shape.length);
 }
}
for(const mode of ['gable','hip','flat']){
 check(mode,rect,mode,0,false);
 check(mode+' rotated clockwise winding',rect,mode,27.45,true);
}
for(const shape of [rect,ell,courtyard]){
 check('default '+shape.length,shape,null,0,false);
 check('rotated default '+shape.length,shape,null,31.65,true);
 check('near north '+shape.length,shape,null,.35,false);
}
// Only a consistent cross-ridge change reaching both ends supports
// the photo-only gable. An obscured end must leave the fallback visible.
const photoRoof=fixture(rect,null,0,false);
for(const ends of [true,false]){
 const width=160,data=new Uint8ClampedArray(4*width*width);
 for(let i=0;i<width*width;i++){
  const x=i%width,y=Math.floor(i/width),level=(ends||x>54)&&y<80?90:155;
  data.set([level,level,level,255],i*4);
 }
 const result=inferAerialRoof(photoRoof.points,{origin,span,photo:{width,height:width,data}});
 assert.equal(result.basis,ends?'imagery':'assumed');
 assert.equal(result.faces.length,ends?2:4);
 assert.equal(result.pitch,4);
}
const lean=fixture(rect,'hip',0,false);
for(let i=0;i<80*80;i++){
 const x=(i%80+.5)/2-20,y=(Math.floor(i/80)+.5)/2-20;
 lean.evidence.heightGrid.data[i]=Math.abs(x)<10&&Math.abs(y)<6?9+(6-y)*3/12/FT:0;
}
const shed=inferAerialRoof(lean.points,lean.evidence);
assert.equal(shed.faces.length,1);
assert.equal(shed.pitch,3);
assert.equal(shed.wallHeight,9);
assert.equal(shed.faces[0].edges.filter(e=>e==='Rake').length,2);

// An asymmetric industrial footprint with two wings and an attached bay.
const stepped=[[-14,-10],[-6,-10],[-6,1],[2,1],[2,-6],[15,-6],[15,12],[-14,12],[-14,0],[-16,0],[-16,-6],[-14,-6]];
for(const angle of [0,17,47]){
 const test=fixture(stepped,null,angle,true);
 const roof=inferAerialRoof(test.points,null);
 assert.ok(roof&&roof.counts.hip&&roof.counts.ridge&&roof.counts.valley>=4);
 const floor=area(test.points.map(p=>project(p,roof.origin)));
 close(roof.faces.reduce((s,f)=>s+planeData(f,roof.origin).flat,0),floor,.01,'stepped bay');
 assert.ok(junctionReport(roof.faces,roof.origin,.001).every(j=>j.status==='aligned'));
}
const missing=fixture(rect,'gable',0,false);
missing.evidence.heightGrid.data.fill(NaN);
assert.equal(inferAerialRoof(missing.points,missing.evidence).basis,'assumed');
const {points:[a,b,c,d]}=fixture(rect,null,0,false);
for(const bad of [null,[],[a,b],[a,b,a],[a,c,b,d],[a,b,{lat:NaN,lng:0},d],[a,b,{lat:91,lng:0},d]]){
 assert.equal(inferAerialRoof(bad,null),null);
}
console.log('Synthetic aerial gables, hips, flat and concave roofs, seam heights, project round trip and trim passed.');

import assert from 'node:assert/strict';
import {inferAerialRoof} from './dist/aerial-roof.mjs';
import {buildAerialModel} from './dist/aerial-model.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
import {FT,area,distance,junctionReport,planeData,project,roofEdgeKey,summarize,
 unproject,validPolygon,vertexJunctionReport} from './dist/geometry.mjs';
import {roofTrimLayout} from './dist/roof-trim.mjs';
import {getWalls} from './dist/walls.mjs';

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

// Overrides use the measured footprint, including after rotation and a
// reversed winding. A contrary height grid cannot override explicit values.
for(const shape of ['gable-long','gable-short','hip','flat']){
 for(const ring of [rect,ell,courtyard]){
  const {points,evidence}=fixture(ring,ring===rect?'gable':null,23.78,true);
  const options={shape,pitch:shape==='flat'?0:7.125,eave:14.375};
  const draft=inferAerialRoof(points,evidence,options);
  assert.equal(draft?.shape,shape);
  assert.equal(draft.pitch,options.pitch);
  assert.equal(draft.wallHeight,options.eave);
  assert.equal(draft.basis,'manual');
  const state=buildAerialModel(createProjectState(),draft);
  const {faces,origin:base}=parseProject(JSON.stringify(state));
  assert.ok(faces.every(f=>f.pitch===options.pitch&&new Set(f.points.map(p=>p.lat+','+p.lng)).size===f.points.length));
  assert.ok([...junctionReport(faces,base,.001),...vertexJunctionReport(faces,base,.001)].every(j=>j.status==='aligned'));
  assert.deepEqual(roofTrimLayout({...state,trim:{ridgeCap:true}}).warnings,[]);
  close(summarize(faces,base,state.settings).flat*FT**2,area(points.map(p=>project(p,base))),.05,'override coverage');
  if(shape.startsWith('gable')){
   assert.ok(draft.counts.ridge>0&&draft.counts.hip===0);
   if(ring===rect){
    assert.equal(faces.length,2);
    const first=planeData(faces[0],base),i=faces[0].edges.indexOf('Ridge');
    close(distance(first.points[i],first.points[(i+1)%first.points.length]),shape==='gable-long'?20:12,.01,'ridge axis');
   }else assert.ok(draft.counts.valley>0);
  }else if(shape==='flat')assert.equal(faces.length,1);
  else assert.ok(draft.counts.hip>0);
 }
}
const {points,evidence}=fixture(rect,'gable',0,false);
assert.equal(inferAerialRoof(points,evidence,{pitch:0}).shape,'flat');
assert.equal(inferAerialRoof(points,evidence,{pitch:8}).shape,'gable-long');
assert.equal(inferAerialRoof(points,evidence,{eave:12.85}).wallHeight,12.85);
assert.equal(inferAerialRoof(points,evidence,{shape:'flat'}).pitch,0);
assert.equal(inferAerialRoof(points,evidence,{shape:'hip'}).counts.hip,4);
for(const bad of [null,{shape:'unknown'},{shape:'flat',pitch:4},{shape:'hip',pitch:0},
 {shape:'gable-long',pitch:0},{pitch:-1},{pitch:25},{pitch:NaN},{pitch:'4'},
 {eave:null},{eave:0},{eave:-1},{eave:201},{eave:Infinity}]){
 assert.equal(inferAerialRoof(points,evidence,bad),null);
}
assert.equal(inferAerialRoof([a,b,d],null,{shape:'gable-short'}),null);

// Shallow dual slopes need both end regions to be evaluated together.
for(const shape of ['gable-long','gable-short','shed']){
 const {points,evidence}=fixture(rect,'hip',0,false);
 const grid=evidence.heightGrid;
 for(let i=0;i<grid.data.length;i++){
  if(!grid.data[i])continue;
  const x=(i%80+.5)/2-20,y=(Math.floor(i/80)+.5)/2-20;
  const run=shape==='shed'?x+10:shape==='gable-short'?10-Math.abs(x):6-Math.abs(y);
  grid.data[i]=12+run*(shape==='shed'?.5:.75)/12/FT;
 }
 const roof=inferAerialRoof(points,evidence);
 assert.equal(roof.shape,shape);
 assert.equal(roof.basis,'lidar');
 if(shape==='shed')assert.equal(roof.counts.ridge,0);
}
// Photo-only support also checks the short ridge. A gradual tonal gradient
// and an out-of-frame sample are insufficient evidence for a ridge.
for(const sharp of [false,true]){
 const width=160,data=new Uint8ClampedArray(4*width*width);
 for(let i=0;i<width*width;i++){
  const x=i%width,value=sharp?(x<80?95:145):120+(x-80);
  data.set([value,value,value,255],4*i);
 }
 const photo={width,height:width,data};
 const result=inferAerialRoof(points,{origin,span,photo});
 assert.equal(result.basis,sharp?'imagery':'assumed');
 if(sharp)assert.equal(result.shape,'gable-short');
}
assert.equal(inferAerialRoof(points,{...evidence,span:5}).basis,'assumed');

// A shallow offset bay on a long building would leave a height jump if
// each wing were gabled separately. A common ridge must retain the bay.
const offsetBay=[[0,0],[3,0],[3,-1],[7,-1],[7,0],[17,0],[17,25],[0,25]];
for(const shape of ['gable-long','gable-short'])for(const angle of [0,19.25]){
 const {points}=fixture(offsetBay,null,angle,angle>0);
 const draft=inferAerialRoof(points,null,{shape,pitch:5.25,eave:12});
 assert.equal(draft?.shape,shape);
 assert.equal(draft.singleRidge,true);
 assert.match(draft.note,/assumed a single ridge/i);
 assert.deepEqual(draft.counts,{ridge:1,hip:0,valley:0});
 const state=buildAerialModel(createProjectState(),draft);
 const {faces,origin:base}=parseProject(JSON.stringify(state));
 assert.equal(faces.length,2);
 assert.ok(faces.every(f=>f.pitch===5.25&&f.eave===12));
 const seams=junctionReport(faces,base,.001);
 assert.equal(seams.length,1);
 assert.equal(seams[0].status,'aligned');
 close(distance(seams[0].a,seams[0].b),shape==='gable-long'?25:17,.002,'clipped ridge length');
 close(summarize(faces,base,state.settings).flat*FT**2,17*25+4,.005,'full bay preserved');
 assert.equal(getWalls(state).length,8);
 assert.ok(getWalls(state).every(w=>!w.profile.needsReview));
 assert.deepEqual(roofTrimLayout({...state,trim:{ridgeCap:true}}).warnings,[]);
}
console.log('Synthetic aerial gables, hips, flat and concave roofs, seam heights, project round trip and trim passed.');

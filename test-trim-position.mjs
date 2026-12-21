import assert from 'node:assert/strict';
import {trimStock,trimCrossings,trimShift} from './dist/trim-joints.mjs';
import {trimAxis,shiftedTrim} from './dist/trim-position.mjs';
import {roofTrimLayout,readTrimSettings,trimTypes} from './dist/roof-trim.mjs';
import {previewWorkshop} from './dist/preview-workshop.mjs';
import {snapshotProject,parseProject} from './dist/project.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';
import {createViewer} from './dist/roof3d-fallback.mjs';
import {summarize,FT} from './dist/geometry.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);
assert.equal(trimStock(120,120,2,4).pieces,1);
assert.equal(trimStock(121,120,2).pieces,2);
assert.equal(trimShift(120,120),0);
assert.equal(trimStock(384,120,0,-4).firstSeam,116);
assert.deepEqual(trimStock(384,120,0,12),{pieces:5,first:12,full:3,last:12,step:120,firstSeam:12});
assert.deepEqual(trimStock(384,120,2,12),{pieces:5,first:14,full:3,last:18,step:118,firstSeam:12});
for(const stock of [12,120,150.5,480])for(const lap of [0,1.5,6])for(const offset of [-300,-2,0,.125,1,7,87,480]){
 for(const length of [1,44.1,stock,stock+.1,2*stock,3*stock-2*lap,720.25]){
  const s=trimStock(length,stock,lap,offset);
  near(s.first+s.full*stock+s.last-lap*(s.pieces-1),length);
  assert.ok(s.first>0&&s.first<=stock+1e-5&&s.last<=stock+1e-5);
  if(s.pieces>1)assert.ok(s.first>lap&&s.last>lap);
  assert.deepEqual(trimStock(length,stock,lap,offset+(stock-lap)*2),s);
 }
}
const axis=trimAxis({x:10,y:10,w:1},{x:310,y:10,w:2},120);
near(axis(210,0).station,60);
near(axis(310,40).station,120);
assert.equal(trimAxis({x:0,y:0,w:1},{x:1,y:0,w:1},120),null);
const state=previewWorkshop(),original=snapshotProject(state);
const base=roofTrimLayout(state);
assert.equal(base.segments.length,23);
assert.equal(base.totals.reduce((n,r)=>n+r.pieces,0),47);
const shifted=shiftedTrim(state.trim,'ridgeCap',12,false);
assert.deepEqual(shifted.offsets,{ridgeCap:12});
const caps=roofTrimLayout({...state,trim:shifted});
assert.equal(caps.totals.find(t=>t.kind==='Ridge cap').pieces,5);
assert.deepEqual(caps.segments.filter(m=>m.key!=='ridgeCap'),base.segments.filter(m=>m.key!=='ridgeCap'));
const all=shiftedTrim({...state.trim,lapInches:2},'eave',12,true);
for(const [key] of trimTypes)assert.equal(all.offsets[key],12);
assert.equal(shiftedTrim(all,'eave',0,true,true).offsets,undefined);
assert.throws(()=>readTrimSettings({offsets:{eave:'bad'}}),/shift/);
assert.throws(()=>readTrimSettings({lapInches:99}),/overlap/);
const draft={...state,trim:all},layout=roofTrimLayout(draft);
assert.equal(layout.segments.filter(m=>m.pieces===1).length,9);
for(const m of layout.segments){
 assert.equal(m.seams.length,m.pieces-1);
 const [a,b]=m.axis;
 near(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/FT,m.length);
 const pairs=m.surfaces.flatMap(s=>trimCrossings(m,s));
 for(const station of m.seams){
  const t=station/(12*m.length);
  const u={x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y),z:a.z+t*(b.z-a.z)};
  const close=p=>Math.hypot(p.x-u.x,p.y-u.y,p.z-u.z)<1e-5;
  if(m.key==='ridgeCap')assert.ok(pairs.filter(pair=>pair.some(close)).length>=2);
  else assert.ok(pairs.some(([p,q])=>close({x:(p.x+q.x)/2,y:(p.y+q.y)/2,z:(p.z+q.z)/2})||
   Math.hypot(p.x-u.x,p.y-u.y,q.x-u.x,q.y-u.y)<1e-5&&Math.min(p.z,q.z)<=u.z&&Math.max(p.z,q.z)>=u.z));
 }
}
const small=roofTrimLayout({...draft,trim:{...all,stockLength:2}});
for(const jamb of small.segments.filter(m=>m.detail.endsWith('jamb'))){
 const cuts=trimCrossings(jamb,jamb.surfaces[0]);
 assert.equal(cuts.length,jamb.seams.length);
 for(const [a,b] of cuts)near(a.z,b.z);
}
const summary=s=>summarize(s.faces,s.origin,s.settings);
// Each plane constructs a new height function. Compare its values at every
// vertex along with the complete panel, area and quantity data.
function measured(s){
 const data=summary(s);
 return {...data,rows:data.rows.map(({height,...row})=>({...row,heights:row.points.map(p=>height(p))}))};
}
assert.deepEqual(measured(state),measured(draft));
assert.deepEqual(wallPanelLayout(state),wallPanelLayout(draft));
assert.deepEqual(snapshotProject(state),original);
for(const saved of [parseProject(snapshotProject(draft)),readPortableModel(portableModel(draft))]){
 assert.deepEqual(saved.trim,draft.trim);
 assert.deepEqual(roofTrimLayout(saved).segments.map(m=>m.seams),layout.segments.map(m=>m.seams));
}
const prior=globalThis.document,nodes=[];
globalThis.document={createElementNS(_,tag){
 const node={tag,append(){},addEventListener(){},setAttribute(k,v){this[k]=String(v);}};
 nodes.push(node);return node;
}};
try{
 const host={style:{},addEventListener(){},replaceChildren(){}};
 const viewer=createViewer(host);
 viewer.update(state,summary(state),true,true);
 const drawn=()=>nodes.filter(n=>n['data-trim-seams']!==undefined&&n.d).map(p=>p.d).join('|');
 const first=drawn();
 assert.ok(first.length>0);
 viewer.setTrimSeams(layout);
 assert.notEqual(first,drawn());
 assert.doesNotMatch(drawn(),/NaN|Infinity/);
}finally{globalThis.document=prior;}
console.log('Trim position, overlap, both cap wings, sloping edges, casing, SVG redraw, saved and portable projects passed.');

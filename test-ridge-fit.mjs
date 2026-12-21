import assert from 'node:assert/strict';
import {previewWorkshop} from './dist/preview-workshop.mjs';
import {roofTrimLayout} from './dist/roof-trim.mjs';
import {trimCrossings} from './dist/trim-joints.mjs';

const sample=()=>{
 const s=previewWorkshop();
 s.trim={...s.trim,ridgeCap:true,eave:false,rake:false,fascia:false,casing:false,lapInches:2};
 const [a,b]=s.faces;
 a.independent=true;
 b.edges[b.edges.indexOf('Ridge')]='Unlabeled';
 return s;
};
for(const mode of ['one','both','mate','reversed']){
 const s=sample();
 if(mode==='both'||mode==='mate')s.faces[1].independent=true;
 if(mode==='mate')delete s.faces[0].independent;
 if(mode==='reversed')s.faces.reverse();
 const original=structuredClone(s.faces);
 const {segments,warnings}=roofTrimLayout(s);
 assert.deepEqual(warnings,[]);
 assert.equal(segments.length,1);
 const [cap]=segments;
 assert.equal(cap.kind,'Ridge cap');
 assert.ok(Math.abs(cap.length-32)<1e-5);
 assert.equal(cap.pieces,4);
 assert.equal(new Set(cap.faceIds).size,2);
 for(const id of cap.faceIds){
  const cuts=cap.surfaces.filter(t=>t.faceId===id).flatMap(t=>trimCrossings(cap,t));
  assert.ok(cuts.length>=cap.seams.length);
 }
 assert.deepEqual(s.faces,original);
}
for(const edit of [
 ([,b])=>{b.eave+=0.1;},
 ([,b])=>{b.points[0].lat+=1e-10;},
 ([,b])=>{b.edges[b.edges.indexOf('Unlabeled')]='Flashing';},
 ([a,b])=>{b.bearing=a.bearing;},
 faces=>faces.pop(),
 faces=>faces.push({...structuredClone(faces[1]),independent:true,id:'other'})
]){
 const s=sample();
 edit(s.faces);
 const result=roofTrimLayout(s);
 assert.equal(result.segments.length,0);
 assert.ok(result.warnings.length>0);
}
// An unrelated roof above a valid connected pair must not replace its partner.
const ordinary=previewWorkshop();
ordinary.faces.push({...structuredClone(ordinary.faces[0]),independent:true,id:'high',eave:23,edges:ordinary.faces[0].edges.map(()=>'Unlabeled')});
assert.equal(roofTrimLayout(ordinary).segments.filter(t=>t.kind==='Ridge cap').length,1);

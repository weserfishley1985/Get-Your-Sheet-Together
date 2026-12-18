import assert from 'node:assert/strict';
import {openingFills} from './dist/opening-fills.mjs';
import {FT,area,summarize,unproject} from './dist/geometry.mjs';
import {getWalls,openingHeadAt} from './dist/walls.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {createViewer} from './dist/roof3d-fallback.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';

// A linked wall with stacked windows, a sloped head, and two door types.
const origin={lat:42,lng:-117};
const footprint=[[0,0],[40,0],[40,24],[0,24]].map(([x,y])=>unproject({x:x*FT,y:y*FT},origin));
const spec=[
 ['Window',2,5,2,4,5],['Window',2,5,8,3,2],['Door',9,3,0,7],['Garage door',14,16,0,8,9],
 ['Window',31,6,2,5]
];
const state=parseProject({...createProjectState(),origin,
 building:{parts:[{id:'part',footprint,wallHeight:12,roofFaceIds:['roof']}]},
 faces:[{id:'roof',pitch:3,bearing:180,eave:12,points:footprint}],
 wallOpenings:spec.map(([kind,offset,width,sill,height,endHeight],i)=>({
  id:'test-'+i,kind,wallId:'part:0',offset,width,sill,height,...(endHeight?{endHeight}:{})
 }))
});
const before=structuredClone(state),layout=wallPanelLayout(state),summary=summarize(state.faces,state.origin,state.settings);
const source=getWalls(state)[0];
assert.equal(source.profile.needsReview,false);

// Verify the material covers the aperture in wall coordinates independent
// of wall orientation and winding. Every vertex stays inside the reveal.
for(const outward of [1,-1])for(const angle of [0,.87,3.14]){
 const c=Math.cos(angle),s=Math.sin(angle);
 const wall={...source,b:{x:source.widthFeet*FT*c,y:source.widthFeet*FT*s}};
 for(const opening of wall.openings){
  const facets=openingFills(wall,opening,outward);
  assert.ok(facets.length>10);
  let coverage=0,minDepth=0,maxDepth=0;
  for(const facet of facets){
   assert.match(facet.color,/^#[0-9a-f]{6}$/);
   const local=facet.points.map(p=>{
    const x=(p.x*c-p.z*s)/FT,y=p.y/FT;
    const d=outward*(p.x*s+p.z*c)/FT;
    minDepth=Math.min(minDepth,d);maxDepth=Math.max(maxDepth,d);
    assert.ok(x>=opening.offset-1e-6&&x<=opening.offset+opening.width+1e-6);
    assert.ok(y>=opening.sill-1e-6&&y<=openingHeadAt(opening,x)+1e-6);
    return {x,y};
   });
   coverage+=area(local);
  }
  const expected=opening.width*(opening.height+(opening.endHeight??opening.height))/2;
  assert.ok(minDepth<-.05&&minDepth>-.25);
  if(opening.kind==='Door'){
   assert.ok(maxDepth>.02&&coverage>expected&&coverage<expected+.1);
   assert.ok(facets.some(f=>f.color==='#ffe6a8'));
  }else{
   assert.ok(maxDepth<1e-6);
   assert.ok(Math.abs(coverage-expected)<1e-6);
  }
 }
}
assert.deepEqual(openingFills({...source,profile:null,height:5},source.openings[0]),[]);

// Exercise the live compatibility renderer with a minimal SVG document.
const previous=globalThis.document;
const nodes=[];
globalThis.document={createElementNS(_,tag){
 const node={tag,children:[],setAttribute(k,v){this[k]=String(v);},
  append(child){this.children.push(child);},addEventListener(){}};
 nodes.push(node);
 return node;
}};
try{
 const viewer=createViewer({style:{},addEventListener(){},replaceChildren(){}});
 let wallIds;
 for(const option of [undefined,'true',true,false]){
  nodes.length=0;
  const model={...state,showOpeningFills:option};
  viewer.update(model,summary,true,true);
  const ids=nodes.filter(n=>n['data-wall-id']).map(n=>n['data-wall-id']);
  wallIds??=ids;
  assert.deepEqual(ids,wallIds);
  const groups=nodes.filter(n=>n['data-opening-fill']);
  assert.equal(groups.length,option===true?spec.length:0);
  assert.equal(nodes.filter(n=>n['data-opening']).length,option===true?0:spec.length);
  const clips=nodes.filter(n=>n.tag==='clipPath');
  assert.equal(new Set(clips.map(n=>n.id)).size,groups.length);
  for(const group of groups){
   assert.equal(group['pointer-events'],'none');
   assert.ok(clips.some(n=>group['clip-path']==='url(#'+n.id+')'));
   assert.ok(group.children.length>10);
   for(const child of group.children)assert.doesNotMatch(child.points,/Infinity|NaN/);
  }
  assert.deepEqual(wallPanelLayout(model),layout);
 }
}finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
assert.deepEqual(state,before);
console.log('PASS display-only opening fills, sloped heads, depth, winding, clipping, SVG toggles, picking and unchanged wall quantities');

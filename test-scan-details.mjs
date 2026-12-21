import assert from 'node:assert/strict';
import {FT,unproject} from './dist/geometry.mjs';
import {createProjectState,parseProject,snapshotProject} from './dist/project.mjs';
import {portableModel,readPortableModel} from './dist/portable-model.mjs';
import {measureOverhangs,roofRegistration} from './dist/scan-overhangs.mjs';
import {penetrationCuts,chimneyGroups} from './dist/chimney-geometry.mjs';
import {readSlopeMarks} from './dist/scan-symbols.mjs';

const box=(l,b,r,t)=>[{x:l,y:b},{x:r,y:b},{x:r,y:t},{x:l,y:t}];
const building=box(0,0,36,24);
const face={index:0,points:box(-1.5,-1.5,37.5,25.5),pitch:6,
 edges:['Eave','Rake','Eave','Rake'].map(tag=>({tag}))};
const graph={faces:[face]};
assert.deepEqual(roofRegistration(graph,building),{x:0,y:0});
const overhangs=measureOverhangs(graph,building);
assert.equal(overhangs.typical,18);
assert.equal(overhangs.rows.length,4);
assert.equal(measureOverhangs({faces:[]},building).typical,null);
const covered={faces:[{...face,canopy:true,points:box(-1.5,-10,37.5,25.5)}]};
const posts=measureOverhangs(covered,building,[{x:3,y:-8},{x:31,y:-8}]);
assert.equal(posts.rows[0].basis,'post');
assert.equal(posts.rows[0].offset,2);
assert.equal(posts.typical,18);
assert.equal(measureOverhangs(covered,building).rows[0].basis,'projection');

const state=createProjectState(),geo=p=>unproject({x:p.x*FT,y:p.y*FT},state.origin);
const loop=box(8,8,11,11).map(geo);
state.walls=loop.map((a,i)=>({a,b:loop[(i+1)%4],id:'shaft-'+i,name:'Chase',height:18,baseHeight:12,
 chimney:{group:1,axis:'x',rise:2,flat:.5}}));
const old=snapshotProject(state);
old.version=14;
for(const side of old.walls)delete side.chimney;
assert.equal(chimneyGroups(readPortableModel(old)).length,0);
for(const p of [parseProject(snapshotProject(state)),readPortableModel(portableModel(state))]){
 const caps=chimneyGroups(p);
 assert.equal(caps.length,1);
 assert.equal(caps[0].surfaces.length,9);
 const {x0,y0}=caps[0];
 const points=box(x0-2,y0-2,x0+3,y0+3);
 const panels=[box(x0,y0,x0+2*FT,y0+4*FT),box(x0+3.5*FT,y0,x0+5*FT,y0+4*FT)].map(polygon=>({polygon}));
 const cuts=height=>penetrationCuts(p,{rows:[{points,panels,height:()=>height*FT}]});
 assert.equal(cuts(10).size,0);
 assert.equal(cuts(20).size,0);
 assert.equal(cuts(14).size,1);
 assert.deepEqual(cuts(14).get(panels[0]),[1]);
 p.walls.pop();
 assert.equal(chimneyGroups(p).length,0);
 assert.equal(cuts(14).size,0);
}
const bad=snapshotProject(state);
bad.walls[0].chimney.rise=-2;
assert.throws(()=>parseProject(bad),/chimney/);

// Light gray hatching merges into the run on just one symbol. The
// darker checks must agree. An entirely absent symbol stays absent.
const image={width:3000,height:250,data:new Uint8Array(3000*250).fill(255)};
const dot=(x,y,v=0)=>{for(let j=y;j<y+2;j++)image.data.fill(v,j*3000+x,j*3000+x+2);};
const rings=[6,10,8,0].map((rise,i)=>{
 const x=200+i*560;
 if(rise){
  for(let k=0;k<=36;k++){dot(x+k,80);dot(x+k,80+Math.round((36-k)*rise/12));}
  for(let k=0;k<rise*3;k++)dot(x,80+k);
  if(i===2)for(let k=38;k<70;k++)dot(x+k,80,142);
 }
 return box(x-100,20,x+100,190);
});
assert.deepEqual(readSlopeMarks(image,rings).map(q=>q?.pitch||null),[6,10,8,null]);
console.log('PASS wall offsets, post offsets, cap geometry, penetration limits and scan contrast');

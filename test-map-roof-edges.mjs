import assert from 'node:assert/strict';
import {inferAerialRoof} from './dist/aerial-roof.mjs';
import {FT,unproject,project,area,vertexJunctionReport,junctionReport} from './dist/geometry.mjs';
import {findRoofOutline} from './dist/footprint-service.mjs';
import {pickFootprint} from './dist/footprint-geometry.mjs';
const origin={lat:45,lng:-120},span=40;
function fixture(ring,fn,angle=0){
 const c=Math.cos(angle),s=Math.sin(angle);
 const points=ring.map(([x,y])=>unproject({x:c*x-s*y,y:c*y+s*x},origin));
 function grid(picture){
  const n=span*(picture?4:2),data=picture?new Uint8ClampedArray(n*n*4):new Float32Array(n*n);
  for(let i=0;i<n*n;i++){
   const u=span*((i%n+.5)/n-.5),v=span*(.5-(Math.floor(i/n)+.5)/n);
   const [height,color]=fn(c*u+s*v,c*v-s*u);
   if(!picture)data[i]=height;
   else data.set(color?[color,color,color,255]:[30,100,35,255],4*i);
  }
  return {width:n,height:n,data};
 }
 return {points,evidence:{origin,span,heightGrid:grid(false),photo:grid(true),imagery:'osip'}};
}
const rect=[[-10,-6],[10,-6],[10,6],[-10,6]];
const ell=[[-10,-8],[10,-8],[10,-2],[-4,-2],[-4,8],[-10,8]];
const tee=[[-11,-4],[-4,-4],[-4,-12],[4,-12],[4,-4],[11,-4],[11,4],[-11,4]];
const bay=[[-10,-6],[10,-6],[10,6],[-10,6],[-10,1.8],[-12,1.8],[-12,-1.8],[-10,-1.8]];
const scenes={
 rectangle:[rect,(x,y)=>[10+x,10-x,6+y,6-y]],
 ell:[ell,(x,y)=>[y<=-2&&y>=-8&&Math.abs(x)<=10?3-Math.abs(y+5):-1,x<=-4&&x>=-10&&Math.abs(y)<=8?3-Math.abs(x+7):-1]],
 tee:[tee,(x,y)=>[Math.abs(y)<=4&&Math.abs(x)<=11?4-Math.abs(y):-1,Math.abs(x)<=4&&y>=-12&&y<=4?4-Math.abs(x):-1]],
 partial:[tee,(x,y)=>[Math.abs(y)<=4&&Math.abs(x)<=11?Math.min(11-Math.abs(x),4-Math.abs(y)):-1,Math.abs(x)<=4&&y>=-12&&y<=4?4-Math.abs(x):-1]]
};
function wing(name,angle){
 const [ring,runs]=scenes[name];
 return fixture(ring,(x,y)=>{
  const d=runs(x,y),rise=name==='rectangle'?Math.min(...d):Math.max(...d);
  if(rise<0)return [0,0];
  const tone=name==='rectangle'?[80,115,155,200][d.indexOf(rise)]:
   d[0]>d[1]?(name==='partial'&&11-Math.abs(x)<4-Math.abs(y)?(x<0?110:185):y<(name==='ell'?-5:0)?75:160):(x<(name==='ell'?-7:0)?110:185);
  return [12+rise/3/FT,tone];
 },angle);
}

for(const angle of [0,.31])for(const name of Object.keys(scenes)){
 const {points,evidence}=wing(name,angle);
 for(const heights of [true,false]){
  const source=heights?evidence:{...evidence,heightGrid:null};
  const r=inferAerialRoof(points,source);
  assert.equal(r.basis,heights?'lidar':'imagery',name);
  assert.equal(r.pitch,4);
  assert.equal(r.counts.ridge,name==='rectangle'?1:4);
  assert.equal(r.counts.hip,['rectangle','partial'].includes(name)?4:0);
  assert.equal(r.counts.valley,name==='rectangle'?0:4);
  assert.equal(r.eaves,{rectangle:4,ell:4,tee:6,partial:8}[name]);
  assert.equal(r.rakes,{rectangle:0,ell:8,tee:8,partial:4}[name]);
  assert.ok([...junctionReport(r.faces,r.origin,.001),...vertexJunctionReport(r.faces,r.origin,.001)].every(j=>j.status==='aligned'));
 }
}
{
 // Unusable height readings must not hide independently visible gables.
 const {points,evidence}=fixture(rect,(x,y)=>[12+Math.floor((x+20)*17+(y+20)*47)%37,y<0?160:80]);
 const r=inferAerialRoof(points,evidence);
 assert.equal(r.shape,'gable-long');assert.equal(r.basis,'imagery');
 assert.equal(r.eaves,2);assert.equal(r.rakes,4);
 const manual=inferAerialRoof(points,evidence,{shape:'hip',pitch:6,eave:11});
 assert.equal(manual.shape,'hip');assert.equal(manual.pitch,6);assert.equal(manual.wallHeight,11);
}
{
 const {points,evidence}=fixture(ell,(x,y)=>[0,x<1?90:160]);
 assert.equal(inferAerialRoof(points,evidence).basis,'assumed','parallel shadow');
 const noisy=points.slice();
 noisy.splice(1,0,unproject({x:-3,y:-7.99},origin));
 const draft=inferAerialRoof(noisy);
 assert.deepEqual(draft.counts,{ridge:2,hip:5,valley:1});
 assert.equal(draft.eaves,6);
}
function polygon(points){
 return {type:'Polygon',coordinates:[[...points,points[0]].map(p=>[p.lng,p.lat])]};
}
const toMap=ring=>ring.map(([x,y])=>unproject({x,y},origin));
{
 const {points,evidence}=fixture(rect,(x,y)=>Math.abs(x)<=10&&Math.abs(y)<=6?[12+(6-Math.abs(y)),150]:[0,0]);
 const coarse=toMap(rect.map(([x,y])=>[x+.85,y-.9]));
 const request=async source=>polygon(source.id==='or'?points:coarse);
 const best=await findRoofOutline(origin,pickFootprint,{evidence:async()=>evidence,request});
 assert.equal(best.source.id,'or');
 assert.deepEqual(best.hit.points,points);
 const missing=await findRoofOutline(origin,pickFootprint,{evidence:async()=>null,request});
 assert.equal(missing.source.id,'tiles');
 const control=new AbortController();
 await assert.rejects(findRoofOutline(origin,pickFootprint,{signal:control.signal,evidence:async()=>evidence,request:async source=>{
  if(source.id==='or')control.abort();
  return request(source);
 }}),{name:'AbortError'});
 // An edge near the selected corner can move past the click. Never leave
 // the new outline marked as inside or snap that user to another house.
 const click=unproject({x:10.42,y:0},origin);
 const edge=await findRoofOutline(click,pickFootprint,{evidence:async()=>evidence,request:async()=>polygon(coarse)});
 assert.ok(pickFootprint(polygon(edge.hit.points),click).inside);
 const near=await findRoofOutline(unproject({x:-9.65,y:0},origin),pickFootprint,{evidence:async()=>evidence,request:async()=>polygon(coarse)});
 assert.equal(near.hit.inside,true);
 assert.equal(near.hit.originalPick.inside,false);
}
{
 const request=async s=>polygon(toMap(rect.map(([x,y])=>[x+(s.id==='tiles'?11:-11),y])));
 const gap=await findRoofOutline(origin,pickFootprint,{request,evidence:async()=>null});
 assert.equal(gap.reason,'ambiguous');
 assert.equal(gap.hit,null);
}
{
 // A 2 m deep projection on the left, with a detached garage beyond a gap.
 const {evidence}=fixture(bay,(x,y)=>{
  const house=Math.abs(x)<=10&&Math.abs(y)<=6||x>=-12&&x<=-10&&Math.abs(y)<=1.8;
  const garage=x>=-18&&x<=-14&&Math.abs(y)<4;
  return house||garage?[12,145]:[0,0];
 });
 const request=async()=>polygon(toMap(rect));
 const picked=await findRoofOutline(origin,pickFootprint,{request,evidence:async()=>evidence});
 assert.equal(picked.hit.sections?.length,1);
 assert.ok(Math.abs(area(picked.hit.points.map(p=>project(p,origin)))-247.2)<1.5);
 assert.ok(picked.hit.points.every(p=>project(p,origin).x>=-12.4));
 const model=inferAerialRoof(picked.hit.points,evidence,{shape:'hip'});
 assert.ok(model.counts.valley>=2);
}
console.log('PASS aerial evidence, mixed wings, click retention, regional comparison and detached neighbors');

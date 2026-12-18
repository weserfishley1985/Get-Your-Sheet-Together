import {FT,project,unproject,area,distance,validPolygon} from './geometry.mjs';
import {pickFootprint} from './footprint-geometry.mjs';

// Coordinates and offsets are ground metres. DOGAMI canopy heights are feet.
// Both independent surveys are north up and centred on evidence.origin.
function median(values){
 const a=values.slice().sort((a,b)=>a-b),i=a.length>>1;
 return a.length%2?a[i]:(a[i-1]+a[i])/2;
}
function usable(g,span,channels){
 return Number.isInteger(g?.width)&&g.width===g.height&&g.width<=1024&&
  span/g.width<=.65&&g.data?.length===g.width*g.height*channels;
}
function pixel(g,span,p){
 const x=Math.floor((.5+p.x/span)*g.width),y=Math.floor((.5-p.y/span)*g.height);
 return x<0||y<0||x>=g.width||y>=g.height?-1:y*g.width+x;
}

// Walk from the interior to the FIRST drop. Never jump a gap to pick up a
// neighboring building. Require sustained ground outside and reject spikes.
function heightBreak(at,grid,span){
 const read=d=>grid.data[pixel(grid,span,at(d))];
 const inner=[-2.25,-2,-1.75].map(read);
 const ref=median(inner);
 if(!inner.every(h=>h>=6&&h<90)||Math.max(...inner)-Math.min(...inner)>4)return null;
 const cut=Math.max(4.5,ref*.5);
 for(let i=-13;i<=13;i++){
  const d=i/8,h=read(d);
  if(!Number.isFinite(h)||h>ref+6)return null;
  if(h>=cut)continue;
  const before=[d-.5,d-.8,d-1].map(read),after=[d+.25,d+.5,d+.8].map(read);
  if(!before.every(v=>v>=5.5)||Math.max(...before)-Math.min(...before)>4||
     !after.every(v=>Number.isFinite(v)&&v>=-2&&v<Math.min(4,cut))||
     median(before)-median(after)<5.5)return null;
  return d-1/16;
 }
 return null;
}
const diff=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]),Math.abs(a[2]-b[2]));
const green=c=>c[1]>c[0]+9&&c[1]>c[2]+6;
function photoBreak(at,g,span){
 function read(d){
  const i=4*pixel(g,span,at(d)),p=g.data;
  return i<0||p[i+3]<200||p[i]+p[i+1]+p[i+2]<25?null:[p[i],p[i+1],p[i+2]];
 }
 const inner=[-2.25,-2,-1.75].map(read);
 if(!inner.every(Boolean))return null;
 const ref=[0,1,2].map(i=>median(inner.map(c=>c[i])));
 if(green(ref)||inner.some(c=>diff(c,ref)>27))return null;
 for(let i=-13;i<=13;i++){
  const d=i/8,c=read(d);
  if(!c)return null;
  if(diff(c,ref)<33&&!green(c))continue;
  const outer=[d+.125,d+.375,d+.625].map(read);
  if(outer.some(v=>!v||diff(v,ref)<34))return null;
  return d-1/16;
 }
 return null;
}

function measure(edge,{span,heightGrid,photo}){
 const {a,ux,uy,nx,ny,length}=edge;
 if(length<3.2)return null;
 const inset=Math.min(1.45,length*.22);
 const count=Math.max(6,Math.ceil((length-2*inset)/.45));
 const hits=[];
 for(let i=0;i<count;i++){
  const s=inset+(i+.5)*(length-2*inset)/count;
  const at=d=>({x:a.x+s*ux+d*nx,y:a.y+s*uy+d*ny});
  const h=heightGrid?heightBreak(at,heightGrid,span):null;
  if(heightGrid&&h===null)continue;
  const c=photo?photoBreak(at,photo,span):null;
  if(c===null&&h===null)continue;
  if(h!==null&&c!==null&&Math.abs(h-c)>.45)continue;
  hits.push({i,d:h===null?c:c===null?h:(2*h+c)/3,photo:c!==null});
 }
 if(!hits.length)return null;
 const center=median(hits.map(r=>r.d));
 const supported=hits.filter(r=>Math.abs(r.d-center)<=.31);
 if(supported.length<count*(heightGrid?.69:.86))return null;
 // A local step or a skewed row is not a whole-wall displacement.
 const ends=[supported.filter(r=>r.i<count/3),supported.filter(r=>r.i>=count*2/3)];
 if(ends.some(group=>group.length<count*.14)||
    Math.abs(median(ends[0].map(r=>r.d))-median(ends[1].map(r=>r.d)))>.38)return null;
 const d=median(supported.map(r=>r.d));
 if(Math.abs(d)>(heightGrid?1.5:1.05))return null;
 const optical=supported.filter(r=>r.photo).length>=supported.length*.55;
 // Do not chase the half-pixel ambiguity of a rasterized eave.
 return {offset:Math.abs(d)<(heightGrid&&optical?.27:.38)?0:d,optical};
}

// Keep each edge parallel to its original line. Its intersections with the
// two adjacent offset lines preserve vertex order and right-angle corners.
export function alignRoofOutline(points,evidence){
 if(!evidence||!Array.isArray(points)||points.length<3||points.length>100)return null;
 const {span,origin}=evidence;
 const valid=p=>Number.isFinite(p?.lat)&&Math.abs(p.lat)<=85&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
 if(!valid(origin)||!points.every(valid)||!Number.isFinite(span)||span<=0||span>120)return null;
 const heightGrid=usable(evidence.heightGrid,span,1)?evidence.heightGrid:null;
 const photo=usable(evidence.photo,span,4)?evidence.photo:null;
 if(!heightGrid&&!photo)return null;
 const xy=points.map(p=>project(p,origin)),n=xy.length;
 if(!validPolygon(xy)||area(xy)<15||xy.some(p=>Math.max(Math.abs(p.x),Math.abs(p.y))>span/2-2))return null;
 const sign=Math.sign(xy.reduce((sum,p,i)=>{
  const q=xy[(i+1)%n];return sum+p.x*q.y-p.y*q.x;
 },0));
 const edges=xy.map((a,i)=>{
  const b=xy[(i+1)%n],length=distance(a,b),ux=(b.x-a.x)/length,uy=(b.y-a.y)/length;
  return {a,length,ux,uy,nx:sign*uy,ny:-sign*ux};
 });
 const perimeter=edges.reduce((sum,e)=>sum+e.length,0);
 if(perimeter>500)return null;
 const checks=edges.map(edge=>measure(edge,{span,heightGrid,photo}));
 const covered=checks.reduce((sum,r,i)=>sum+(r?edges[i].length:0),0);
 const moved=checks.filter(r=>r?.offset);
 if(!moved.length||checks.filter(Boolean).length<3||covered<perimeter*(heightGrid?.56:.82))return null;
 if(!heightGrid&&moved.length<2)return null;
 const result=[];
 for(let i=0;i<n;i++){
  const j=(i+n-1)%n,a=edges[j],b=edges[i],p=xy[i];
  const u=checks[j]?.offset||0,v=checks[i]?.offset||0;
  const det=a.nx*b.ny-a.ny*b.nx;
  if(!u&&!v){result.push(p);continue;}
  if(Math.abs(det)<.45)return null;
  result.push({x:p.x+(u*b.ny-v*a.ny)/det,y:p.y+(v*a.nx-u*b.nx)/det});
 }
 const maxShift=Math.max(...result.map((p,i)=>distance(p,xy[i])));
 const areaChange=area(result)-area(xy);
 if(maxShift>1.85||Math.abs(areaChange)>area(xy)*.24||!validPolygon(result))return null;
 for(const [i,e] of edges.entries()){
  const p=result[i],q=result[(i+1)%n];
  const length=(q.x-p.x)*e.ux+(q.y-p.y)*e.uy;
  if(length<e.length*.55||length>e.length*1.65)return null;
 }
 const aligned=result.map((p,i)=>p===xy[i]?{...points[i]}:unproject(p,origin));
 const ring=aligned.map(p=>[p.lng,p.lat]);
 ring.push(ring[0]);
 if(!pickFootprint({type:'Polygon',coordinates:[ring]},aligned[0]))return null;
 return {points:aligned,adjustedEdges:moved.length,maxShift,areaChange,
  usedHeight:!!heightGrid,usedPhoto:moved.some(r=>r.optical)};
}

// Suggest a long, coherent contrast line when texture interrupts individual
// color profiles. This is an opt-in visual hint: a shadow can look similar.
function contrastLine({a,length,ux,uy,nx,ny},photo,span){
 const step=span/photo.width;
 if(length<3.2||step>.4)return null;
 const count=Math.max(10,Math.ceil((length-1.5)/.35)),matches=[];
 for(let i=0;i<count;i++){
  const s=.75+(i+.5)*(length-1.5)/count;
  function read(d){
   const k=4*pixel(photo,span,{x:a.x+s*ux+d*nx,y:a.y+s*uy+d*ny});
   const p=photo.data;
   return k<0||p[k+3]<200?null:[p[k],p[k+1],p[k+2]];
  }
  let best=0,distance=0,polarity=0;
  for(let j=-9;j<=9;j++){
   const d=j*.125,l=read(d-step),r=read(d+step);
   if(!l||!r||green(l)||green(r))continue;
   const gradient=(l[0]-r[0]+l[1]-r[1]+l[2]-r[2])/3;
   const score=Math.abs(gradient)-3*Math.abs(d);
   if(score>best){best=score;distance=d;polarity=Math.sign(gradient);}
  }
  if(best>=24)matches.push({i,distance,polarity});
 }
 if(matches.length<count*.65)return null;
 const center=median(matches.map(m=>m.distance)),dir=median(matches.map(m=>m.polarity));
 const support=matches.filter(m=>m.polarity===dir&&Math.abs(m.distance-center)<=.25);
 if(support.length<count*.62||support[0].i>count*.25||support.at(-1).i<count*.75)return null;
 const offset=median(support.map(m=>m.distance));
 return Math.abs(offset)>=Math.max(.31,step)&&Math.abs(offset)<=1?offset:null;
}

// One independently supported edge can be useful for review even when
// there is too little agreement to adjust the perimeter automatically.
// Only a button click in the editor can apply one of these estimates.
export function edgeEstimates(points,index,evidence){
 const {origin,heightGrid,photo,imagery,span}=evidence||{};
 if(!origin||!(span>0&&span<=120)||!Array.isArray(points)||points.length<3||!points[index])return [];
 const xy=points.map(p=>project(p,origin)),a=xy[index],b=xy[(index+1)%xy.length];
 const sign=Math.sign(xy.reduce((sum,p,i)=>{
  const q=xy[(i+1)%xy.length];return sum+p.x*q.y-p.y*q.x;
 },0));
 const length=distance(a,b);
 if(!(length>0&&length<120))return [];
 const ux=(b.x-a.x)/length,uy=(b.y-a.y)/length;
 const edge={a,length,ux,uy,nx:sign*uy,ny:-sign*ux};
 const out=[];
 if(usable(heightGrid,span,1)){
  const m=measure(edge,{span,heightGrid});
  if(m?.offset)out.push({source:'Lidar',feet:m.offset/FT});
 }
 if(usable(photo,span,4)){
  const m=measure(edge,{span,photo});
  const source=imagery==='osip'?'OSIP':'NAIP';
  if(m?.offset)out.push({source,feet:m.offset/FT});
  else if(!m){
   const offset=contrastLine(edge,photo,span);
   if(offset)out.push({source,feet:offset/FT,visual:true});
  }
 }
 return out;
}

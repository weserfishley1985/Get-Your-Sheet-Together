import {FT,project,area,clipX,validPolygon} from './geometry.mjs';
import {coversStation} from './porch-posts.mjs';

const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
const z=(f,p)=>f.offset+p.x*f.g.x+p.y*f.g.y;
const cross=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);

// The approach on either side of a roof step can have a different
// flashing height. Split at the actual intersection, not at midspan.
function chaseRuns(a,b,graph){
 const length=distance(a,b),cuts=[0,1];
 for(const f of graph.faces)for(const [i,p] of f.points.entries()){
  const q=f.points[(i+1)%f.points.length],u=cross(a,b,p),v=cross(a,b,q);
  if(u*v>0||Math.abs(u-v)<1e-8)continue;
  const hit=mix(p,q,u/(u-v));
  const t=((hit.x-a.x)*(b.x-a.x)+(hit.y-a.y)*(b.y-a.y))/length**2;
  if(t*length>=.25&&(1-t)*length>=.25)cuts.push(t);
 }
 cuts.sort((l,r)=>l-r);
 const xs=[0],result=[];
 for(const t of cuts)if((t-xs.at(-1))*length>=.2499)xs.push(t);
 for(let i=1;i<xs.length;i++){
  const m=mix(a,b,(xs[i]+xs[i-1])/2);
  const f=graph.faces.filter(r=>coversStation(r.points,m.x,m.y)).sort((l,r)=>z(r,m)-z(l,m))[0];
  if(!f)return [];
  const p=mix(a,b,xs[i-1]),q=mix(a,b,xs[i]);
  result.push({a:p,b:q,baseHeight:z(f,p),endBaseHeight:z(f,q)});
 }
 return result;
}

export function addChase(chase,group,graph,project,addWall){
 const {contacts:corners,height,ridgeAxis:axis,capHeight:rise,capFlat:flat,material}=chase;
 if(!corners||corners.length!==4||!(height>1&&height<=200&&rise>0&&rise<=15&&flat>=0&&flat<=1))return false;
 const sides=corners.map((a,i)=>chaseRuns(a,corners[(i+1)%4],graph));
 const strips=sides.flat();
 if(sides.some(side=>!side.length)||project.walls.length+strips.length>100||
    strips.some(s=>Math.min(s.baseHeight,s.endBaseHeight)<0||Math.max(s.baseHeight,s.endBaseHeight)>=height))return false;
 for(const [i,side] of sides.entries())for(const [j,run] of side.entries()){
  const name='Chimney '+group+' · '+['south','east','north','west'][i]+(side.length>1?' '+(j+1):'');
  const wallId=addWall({...run,name,height,chimney:{group,axis,rise,flat}});
  if(material==='masonry')project.wallFinishes.push({wallId,material,height:null});
 }
 return true;
}

// Merge an exterior corner fireplace with the supporting wall. A separate
// closed box would order siding behind its back. Keep existing openings
// on their original runs and do not cut through a bank of windows.
export function joinFireplace(project,part,outline,polygon,toGeo){
 if(!Array.isArray(polygon)||polygon.length<4||polygon.length>14||part.porchWalls)return false;
 const n=outline.length;
 if(n+polygon.length>300)return false;
 for(const [i,a] of outline.entries()){
  const b=outline[(i+1)%n],d=distance(a,b);
  if(d<2||project.wallOpenings.some(o=>o.wallId===part.id+':'+i))continue;
  const j=polygon.findIndex(p=>distance(a,p)<.2);
  if(j<0)continue;
  const path=polygon.slice(j).concat(polygon.slice(0,j)),q=path.at(-1);
  const t=((q.x-a.x)*(b.x-a.x)+(q.y-a.y)*(b.y-a.y))/d**2;
  if(t*d<1||(1-t)*d<1||Math.abs(cross(a,b,q))/d>.18)continue;
  if(path.slice(1,-1).some(p=>cross(a,b,p)>.2*d))continue;
  path[0]=a;path[path.length-1]=mix(a,b,t);
  const extra=path.length-1;
  const start=i===0?n:i;
  const loop=i===0?[path.at(-1),...outline.slice(1),...path.slice(0,-1)]:
   [...outline.slice(0,i),...path,...outline.slice(i+1)];
  if(!validPolygon(loop.map(p=>({x:p.x*FT,y:p.y*FT}))))continue;
  const prefix=part.id+':';
  if(i!==0)for(const o of project.wallOpenings){
   if(!o.wallId.startsWith(prefix))continue;
   const index=Number(o.wallId.slice(prefix.length));
   if(index>=i)o.wallId=prefix+(index+extra);
  }
  part.footprint=loop.map(toGeo);
  part.porchWalls=Array.from({length:extra},(_,k)=>start+k);
  for(const k of part.porchWalls)project.wallFinishes.push({wallId:prefix+k,material:'masonry',height:null});
  return true;
 }
 return false;
}

// Caps follow the editable wall perimeter. Do not draw a cap over a
// demolished side or an unclosed outline.
export function chimneyGroups(state){
 const groups=new Map(),result=[];
 for(const wall of state.walls||[])if(wall.chimney){
  const id=wall.chimney.group;
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(wall);
 }
 for(const [id,walls] of groups){
  if(walls.length<4)continue;
  const pts=walls.map(w=>project(w.a,state.origin)),height=walls[0].height;
  if(walls.some((w,i)=>distance(project(w.b,state.origin),pts[(i+1)%pts.length])>.001||
     Math.abs(w.height-height)>.01||Math.abs((w.endHeight??height)-height)>.01))continue;
  const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const box=(x1-x0)*(y1-y0);
  if(box<.04||box>24||Math.abs(box-area(pts))>.0001)continue;
  const {axis,rise,flat}=walls[0].chimney;
  const bottom=height*FT,top=bottom+rise*FT;
  const rect=(insetX,insetY,z)=>[
   {x:x0+insetX,y:y0+insetY,z},{x:x1-insetX,y:y0+insetY,z},
   {x:x1-insetX,y:y1-insetY,z},{x:x0+insetX,y:y1-insetY,z}];
  const footprint=rect(0,0,bottom),lip=.045;
  const rim=rect(-lip,-lip,bottom),eave=rect(-lip,-lip,bottom+Math.min(lip,rise*FT/4));
  const ridge=rect(axis==='y'?(x1-x0)*(1-flat)/2:0,axis==='x'?(y1-y0)*(1-flat)/2:0,top);
  const surfaces=[];
  for(let i=0;i<4;i++){
   const j=(i+1)%4;
   surfaces.push([rim[i],rim[j],eave[j],eave[i]]);
   surfaces.push(distance(ridge[i],ridge[j])<1e-5?[eave[i],eave[j],ridge[i]]:[eave[i],eave[j],ridge[j],ridge[i]]);
  }
  if(flat>0)surfaces.push(ridge);
  result.push({id,walls,x0,y0,x1,y1,footprint,surfaces,bottom});
 }
 return result;
}

export function penetrationCuts(state,summary){
 const cuts=new Map(),swap=p=>({x:p.y,y:p.x});
 for(const group of chimneyGroups(state)){
  const {id,x0,x1,y0,y1,bottom}=group;
  const base=Math.min(...group.walls.flatMap(w=>[w.baseHeight??0,w.endBaseHeight??w.baseHeight??0]))*FT;
  const clip=pts=>clipX(clipX(clipX(clipX(pts,x0,true),x1,false).map(swap),y0,true),y1,false).map(swap);
  for(const row of summary.rows){
   const misses=pts=>area(pts)<.0001||pts.every(p=>row.height(p)>bottom)||pts.every(p=>row.height(p)<base-.01);
   if(misses(clip(row.points)))continue;
   for(const p of row.panels){
    const hit=clip(p.polygon);
    if(misses(hit))continue;
    if(!cuts.has(p))cuts.set(p,[]);
    cuts.get(p).push(id);
   }
  }
 }
 return cuts;
}

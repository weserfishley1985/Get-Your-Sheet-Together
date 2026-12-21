import {area,project,unproject,validPolygon} from './geometry.mjs';
import {pickFootprint} from './footprint-geometry.mjs';

// All lengths in metres except raw DOGAMI heights, which are in feet.
// Work outward from the mapped wall, never from a screen or a basemap.
const step=.25;
function median(values){
 const a=values.filter(Number.isFinite).sort((a,b)=>a-b);
 return a.length?a[Math.floor(a.length/2)]:NaN;
}

function pixel(grid,span,p){
 if(!grid)return -1;
 const x=Math.floor((.5+p.x/span)*grid.width),y=Math.floor((.5-p.y/span)*grid.height);
 return x<0||y<0||x>=grid.width||y>=grid.height?-1:y*grid.width+x;
}
function color(grid,span,p){
 const i=pixel(grid,span,p)*4;
 if(i<0||grid.data[i+3]<200)return null;
 const r=grid.data[i],g=grid.data[i+1],b=grid.data[i+2];
 return r+g+b<45?null:[r,g,b];
}
function green([r,g,b]){return g>r+7&&g>b+5;}
function difference(a,b){
 const dr=a[0]-b[0],dg=a[1]-b[1],db=a[2]-b[2];
 return Math.max(Math.abs(dr-dg),Math.abs(dg-db),Math.abs(dr-db),Math.abs(dr+dg+db)*.16);
}
function edgeFrame(xy,i,sign){
 const a=xy[i],b=xy[(i+1)%xy.length];
 const length=Math.hypot(b.x-a.x,b.y-a.y),ux=(b.x-a.x)/length,uy=(b.y-a.y)/length;
 const at=(s,d)=>({x:a.x+s*ux+d*uy*sign,y:a.y+s*uy-d*ux*sign});
 return {length,at};
}

// An attached canopy can have different metal or lighting from the main
// roof. Find its outside edge from the photo alone, before comparing with
// lidar. Require a continuous non-vegetated strip starting at the wall.
function attachedEdge(c){
 const samples=[.125,.375,.625].map(c);
 if(samples.some(v=>!v||green(v)))return NaN;
 const tone=[0,1,2].map(i=>median(samples.map(p=>p[i])));
 if(samples.some(v=>difference(v,tone)>19))return NaN;
 for(let d=.875;d<7;d+=step){
  const v=c(d);
  if(!v)return NaN;
  if(green(v)||difference(v,tone)>24){
   const after=[0,.25,.5,.75].map(delta=>c(d+delta));
   if(after.filter(p=>p&&difference(p,tone)>=28).length<3)return NaN;
   return d-step/2;
  }
 }
 return NaN;
}

// Each perpendicular scan must be connected across the wall. The first gap
// stops the scan even if a similarly colored or tall object lies beyond it.
function scan(edge,s,{heightGrid,photo,span}){
 const point=d=>edge.at(s,d);
 const h=d=>heightGrid?.data[pixel(heightGrid,span,point(d))];
 const c=d=>color(photo,span,point(d));
 const inner=[-.5,-.85,-1.2,-1.55];
 const ref=median(inner.map(h));
 const colors=inner.map(c).filter(Boolean);
 const tone=[0,1,2].map(i=>median(colors.map(p=>p[i])));
 let optical=NaN,beyond=0,raised=NaN,level=NaN,obscured=false;
 if(colors.length>=3&&!green(tone)&&colors.filter(p=>difference(p,tone)<18).length>=3){
  for(let d=-step;d<8;d+=step){
   const v=c(d);
   if(!v||green(v)||difference(v,tone)>24){
    optical=Math.max(0,d-step/2);
    const after=[0,.25,.5,.75].map(delta=>c(d+delta));
    beyond=median(after.map(p=>p?difference(p,tone):NaN));
    break;
   }
  }
 }
 const attached=photo&&heightGrid?attachedEdge(c):NaN;
 if(ref>=6&&ref<160){
  // Permit a low awning beneath a taller story only if an independent
  // photo boundary exists. Matching distances are checked below.
  const threshold=Math.max(5.5,Math.min(ref*.53,attached>=.75?7.5:Infinity)),top=ref+Math.max(3.5,.16*ref);
  const roof=[];
  for(let d=-step;d<8;d+=step){
   const value=h(d);
   if(!Number.isFinite(value))break;
   if(value>top){obscured=true;break;}
   if(value<threshold){
    raised=Math.max(0,d-step/2);
    if(d>=1){
     const ground=[0,.25,.5].map(v=>h(d+v));
     level=median(roof);
     if(ground.some(v=>!Number.isFinite(v))||median(ground)>level-3.5||
        Math.max(...roof)-Math.min(...roof)>Math.max(5.5,.42*ref))raised=NaN;
    }
    break;
   }
   if(d>=.25)roof.push(value);
  }
 }
 return {s,optical,beyond,raised,level,ref,obscured,attached};
}

function scanEdge(edge,grid){
 const n=Math.ceil(edge.length/.36),stride=edge.length/n;
 return Array.from({length:n},(_,i)=>scan(edge,(i+.5)*stride,grid));
}

// Look for a step along a wall, not just an offset between surveys.
// Aerial-only picks require a more distinct and longer outside boundary.
function projections(rows,edge,{heightGrid,photo},compact=false){
 // A whole wall can fall in a no-data tile. Zero heights, by contrast,
 // are evidence of ground and must still veto roof-colored paving.
 const useHeight=!!heightGrid&&rows.some(r=>Number.isFinite(r.ref)),stride=edge.length/rows.length;
 if(compact&&(!useHeight||!photo))return [];
 const depthOf=r=>useHeight?r.raised:r.optical;
 const paired=r=>r.raised>=.8&&r.attached>=.75&&Math.abs(r.raised-r.attached)<=.5&&r.level>=6;
 const supports=r=>compact?paired(r):useHeight?r.raised>=1.1:r.optical>=1.3&&r.beyond>=25;
 const runs=[];
 for(let i=0;i<rows.length;i++){
  if(!supports(rows[i]))continue;
  const first=i;
  const values=[depthOf(rows[i])];
  for(let j=i+1;j<rows.length;j++){
   const row=rows[j];
   if(!supports(row)){
    if(j===i+1&&!Number.isFinite(depthOf(row))&&!row.obscured)continue;
    break;
   }
   if(Math.abs(depthOf(row)-median(values))>.8)break;
   values.push(depthOf(row));
   i=j;
  }
  const portion=rows.slice(first,i+1),width=portion.length*stride,depth=median(values);
  if(width<(compact?1.4:useHeight?2.25:3)||depth>6||width*depth<(compact?1.2:3.5)||width<depth*.8||
     values.length<.8*portion.length||values.filter(d=>Math.abs(d-depth)<=.5).length<.75*values.length)continue;
  const flush=group=>group.filter(r=>depthOf(r)<=Math.min(.85,depth-.75)&&
   (!compact||!Number.isFinite(r.attached)||Math.abs(r.attached-depth)>.5)).length>=2;
  const before=flush(rows.slice(Math.max(0,first-5),first));
  const after=flush(rows.slice(i+1,i+6));
  if(!before&&!after)continue;
  if(useHeight&&photo&&depth<1.25&&median(portion.map(r=>r.attached))<1)continue;
  if(compact){
   // Small features have fewer independent samples. Require both returns,
   // a consistent height and a second boundary in the photo. Keep the
   // original, stricter size rules for every single-source detection.
   if((first>1&&!before)||(i<rows.length-2&&!after)||values.length<4)continue;
   const level=median(portion.map(r=>r.level));
   if(portion.filter(r=>paired(r)&&Math.abs(r.level-level)<=1.75&&Math.abs(r.attached-depth)<=.5).length<.8*portion.length)continue;
  }else if(useHeight){
   const level=median(portion.map(r=>r.level));
   if(!Number.isFinite(level)||portion.filter(r=>Math.abs(r.level-level)<=2.5).length<.76*values.length)continue;
   // Check the second survey where available. A hedge or a tree often
   // continues past the roof at a similar height but changes color abruptly.
   if(photo&&portion.filter(r=>paired(r)||(r.optical>=.8&&Math.abs(r.optical-depth)<=.9&&r.level>=r.ref*.53)).length<.55*portion.length)continue;
  }else{
   if((first>1&&!before)||(i<rows.length-2&&!after))continue;
   if(median(portion.map(r=>r.beyond))<30)continue;
  }
  let start=first<=1?0:first*stride;
  let end=i>=rows.length-2?edge.length:(i+1)*stride;
  let extent=depth;
  // Height cells are coarser than the photograph. When both boundaries
  // agree, use the finer optical return to trim partial cells at either
  // end. Keep flush corners and adjacent steps in their original stations.
  if(!compact&&useHeight&&photo&&depth>=1.25){
   const matched=portion.filter(r=>paired(r)&&Math.abs(r.attached-depth)<=.4);
   if(matched.length>=portion.length*.75){
    const front=median(matched.map(r=>r.attached));
    if(Math.abs(front-depth)<=.26)extent=front;
    if(start&&before&&matched[0]===portion[1])start+=stride;
    if(end<edge.length&&after&&matched.at(-1)===portion.at(-2))end-=stride;
    if(end-start<2.25||(end-start)*extent<3.5){
     start=first<=1?0:first*stride;end=i>=rows.length-2?edge.length:(i+1)*stride;extent=depth;
    }
   }
  }
  runs.push({start,end,depth:extent});
 }
 return runs;
}

// Replace only the supported part of each segment. At a right-angle corner
// the extended adjoining edge can go straight to the new outside corner.
function merge(xy,sections,origin){
 const ring=[];
 for(let i=0;i<xy.length;i++){
  ring.push(xy[i]);
  const steps=sections.filter(s=>s.edge===i);
  for(const [j,s] of steps.entries()){
   const [a,b,c,d]=s.corners;
   // Adjacent sections of unequal depth share a return, not a slot.
   if(s.start>0&&steps[j-1]?.end!==s.start)ring.push(a);
   ring.push(b,c);
   if(s.end<s.length&&steps[j+1]?.start!==s.end)ring.push(d);
  }
 }
 if(ring.length>300)return null;
 const clean=ring.filter((b,i)=>{
  const a=ring[(i+ring.length-1)%ring.length],c=ring[(i+1)%ring.length];
  const dot=(b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y);
  const cross=(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x);
  if(Math.abs(cross)>.015*Math.abs(dot))return true;
  if(dot>0)return false;
  // A projection inside an L can shorten the wall leading into the
  // corner. Discard the old turn only if part of that wall remains.
  const index=xy.indexOf(b);
  const starts=sections.find(s=>s.edge===index&&s.start===0);
  const ends=sections.find(s=>(s.edge+1)%xy.length===index&&s.end===s.length);
  if(starts&&!ends&&starts.depth+.1<Math.hypot(a.x-b.x,a.y-b.y))return false;
  if(ends&&!starts&&ends.depth+.1<Math.hypot(c.x-b.x,c.y-b.y))return false;
  return true;
 });
 const points=clean.map(p=>unproject(p,origin));
 const coords=points.map(p=>[p.lng,p.lat]);
 coords.push(coords[0]);
 if(!pickFootprint({type:'Polygon',coordinates:[coords]},points[0]))return null;
 const addedArea=area(clean)-area(xy);
 const expected=sections.reduce((v,s)=>v+(s.end-s.start)*s.depth,0);
 if(addedArea<=0||addedArea>area(xy)*.35||Math.abs(addedArea-expected)>.05*expected)return null;
 return {points,addedArea,sections:sections.map(({edge,start,end,depth,corners})=>({
  edge,start,end,depth,points:corners.map(p=>unproject(p,origin))
 }))};
}


export function detectRoofSections(points,evidence){
 if(!evidence||!Array.isArray(points)||points.length<3||points.length>180)return null;
 const {origin,span,photo,heightGrid}=evidence;
 if(!origin||!Number.isFinite(span)||span<=0||span>120||(!photo&&!heightGrid))return null;
 const xy=points.map(p=>project(p,origin));
 if(xy.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y))||!validPolygon(xy))return null;
 const sign=Math.sign(xy.reduce((v,p,i)=>{const b=xy[(i+1)%xy.length];return v+p.x*b.y-p.y*b.x;},0));
 const proposed=[];
 for(let i=0;i<xy.length;i++){
  const edge=edgeFrame(xy,i,sign);
  if(edge.length<3.5||edge.length>120)continue;
  const rows=scanEdge(edge,evidence);
  const runs=projections(rows,edge,evidence);
  for(const candidate of projections(rows,edge,evidence,true)){
   if(!runs.some(r=>candidate.start<r.end&&candidate.end>r.start))runs.push(candidate);
  }
  runs.sort((a,b)=>a.start-b.start);
  for(const s of runs){
   const {start,end,depth}=s;
   const corners=[edge.at(start,0),edge.at(start,depth),edge.at(end,depth),edge.at(end,0)];
   proposed.push({...s,edge:i,length:edge.length,corners});
  }
 }
 // Ignore a collision without losing other supported projections.
 if(proposed.length>12)return null;
 let result=null,accepted=[];
 for(const s of proposed){
  const next=merge(xy,[...accepted,s],origin);
  if(next){accepted.push(s);result=next;}
 }
 return result;
}


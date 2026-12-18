import {project,unproject,FT,area,distance} from './geometry.mjs';
import {pickFootprint} from './footprint-geometry.mjs';

const dot=(a,b)=>a.x*b.x+a.y*b.y;
const cross=(a,b)=>a.x*b.y-a.y*b.x;
const diff=(p,a)=>({x:p.x-a.x,y:p.y-a.y});
const along=(a,t,d)=>({x:a.x+t.x*d,y:a.y+t.y*d});
const winding=ps=>Math.sign(ps.reduce((v,p,i)=>v+cross(p,ps[(i+1)%ps.length]),0));

export function outlineEdges(points){
 const origin=points[0],ps=points.map(p=>project(p,origin)),sign=winding(ps);
 return ps.map((a,i)=>{
  const b=ps[(i+1)%ps.length],length=distance(a,b);
  const t={x:(b.x-a.x)/length,y:(b.y-a.y)/length};
  return {a,b,t,n:{x:t.y*sign,y:-t.x*sign},length,mid:unproject(along(a,t,length/2),origin)};
 });
}

// Offset adjacent supporting lines and intersect them, even on rotated wings.
// Reject collapsed edges and reversals rather than changing the roof topology.
function offsetRing(edges,amounts){
 const ps=edges.map(({a,t,n},i)=>{
  const j=(i+edges.length-1)%edges.length,prev=edges[j];
  const q=along(a,n,amounts[i]),p=along(a,prev.n,amounts[j]);
  const k=cross(t,prev.t);
  if(Math.abs(k)<.075){
   if(Math.abs(amounts[i]-amounts[j])<1e-8)return q;
   throw Error('Two edges are almost in line. Remove the extra corner first.');
  }
  return along(q,t,cross(diff(p,q),prev.t)/k);
 });
 if(edges.some(({t},i)=>dot(t,diff(ps[(i+1)%ps.length],ps[i]))<.04)){
  throw Error('That adjustment would collapse an edge. Move a smaller distance.');
 }
 return ps;
}

// Distances in user controls are in feet. Map points are geographic.
export function adjustOutline(points,op){
 if(!Array.isArray(points)||points.length<3||points.length>300)throw Error('Check the roof corners.');
 const edges=outlineEdges(points),ps=edges.map(e=>e.a),origin=points[0],count=ps.length;
 const i=op.edge??0,side=edges[i],prev=(i+count-1)%count;
 if(!side)throw Error('Select an edge.');
 const offsets=ps.map(()=>0);
 const center={x:ps.reduce((s,p)=>s+p.x,0)/count,y:ps.reduce((s,p)=>s+p.y,0)/count};
 let next;
 switch(op.type){
  case 'move':next=ps.map(p=>({x:p.x+op.east*FT,y:p.y+op.north*FT}));break;
  case 'rotate':{
   const rad=-op.degrees*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
   next=ps.map(p=>{const {x,y}=diff(p,center);return {x:center.x+x*c-y*s,y:center.y+x*s+y*c};});
   break;
  }
  case 'scale':{
   const factor=op.feet*FT/side.length;
   if(!(factor>=.25-1e-8&&factor<=4+1e-8))throw Error('Check the measured length. Use an edge within ¼ to 4 times the current length.');
   next=ps.map(p=>along(center,diff(p,center),factor));break;
  }
  case 'expand':next=offsetRing(edges,offsets.fill(op.feet*FT));break;
  case 'edge':
   offsets[i]=op.to?dot(diff(project(op.to,origin),side.a),side.n):op.feet*FT;
   next=offsetRing(edges,offsets);break;
  case 'corner':{
   const q=project(op.to,origin);
   if(op.free){next=ps.slice();next[i]=q;break;}
   const delta=diff(q,side.a);
   offsets[prev]=dot(delta,edges[prev].n);offsets[i]=dot(delta,side.n);
   next=offsetRing(edges,offsets);break;
  }
  case 'remove':next=ps.filter((_,k)=>i!==k);break;
  case 'split':next=ps.slice();next.splice(i+1,0,along(side.a,side.t,side.length/2));break;
  case 'section':{
   const {a,t,n,length}=side,depth=op.depth*FT;
   const start=op.start*FT,end=start+op.width*FT;
   if(!(start>=0&&end<=length+.002&&end-start>=4*FT/12-1e-8&&Math.abs(depth)>=4*FT/12-1e-8))throw Error('Keep the section on this edge. Width and depth must be at least 4 inches.');
   const part=[];
   const l=along(a,t,start),r=along(a,t,Math.min(end,length));
   const flushL=start<.01,flushR=length-end<.01;
   if(flushL&&flushR)return adjustOutline(points,{type:'edge',edge:i,feet:op.depth});
   if(flushL||flushR){
    offsets[i]=depth;
    const full=offsetRing(edges,offsets);
    if(flushL)ps[i]=full[i];
    if(flushR)ps[(i+1)%count]=full[(i+1)%count];
   }
   if(!flushL)part.push(l,along(l,n,depth));
   if(!flushR)part.push(along(r,n,depth),r);
   next=ps.slice();next.splice(i+1,0,...part);break;
  }
  default:throw Error('Choose an outline adjustment.');
 }
 if(!next||next.length<3||next.length>300||next.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y))||
    winding(next)!==winding(edges.map(e=>e.a))||area(next)<1)throw Error('Keep a simple roof with at least three corners.');
 const out=next.map(p=>unproject(p,origin));
 const coordinates=[...out,out[0]].map(p=>[p.lng,p.lat]);
 if(pickFootprint({type:'Polygon',coordinates:[coordinates]},out[0])?.points.length!==out.length)throw Error('Edges cannot cross or touch. Try a smaller adjustment.');
 return out;
}


import {FT,validPolygon} from './geometry.mjs';

const z=(f,p)=>p.x*f.g.x+p.y*f.g.y+f.offset;
const cross=u=>u==='x'?'y':'x';
const range=(a,b,x,pad=0)=>x>=Math.min(a,b)-pad&&x<=Math.max(a,b)+pad;
const overlap=(a,b,c,d)=>Math.min(Math.max(a,b),Math.max(c,d))-Math.max(Math.min(a,b),Math.min(c,d));
const runs=points=>points.map((a,i)=>({a,b:points[(i+1)%points.length]}));
const parallel=(a,b,u)=>Math.abs(a[u]-b[u])<.12;
const valid=points=>points.length<=300&&validPolygon(points.map(p=>({x:p.x*FT,y:p.y*FT})));
const blank=()=>({tag:'Unlabeled',owners:[]});

// The roof drawing shows a clipped lower roof at the projecting eave
// above it. Its flashing runs back to the wall. Keep the adjacent valley
// or ridge at the original station and place a short concealed edge there.
function extend(low,e,u,x){
 const i=low.edges.indexOf(e),n=low.points.length;
 if(i<0)return false;
 const points=[],edges=[];
 for(let j=0;j<n;j++){
  const a=low.points[j];
  if(j===i&&low.edges[(j+n-1)%n].tag!=='Eave'){
   points.push(a);edges.push(blank());
  }
  if(j===i||j===(i+1)%n)points.push({...a,[u]:x});
  else points.push(a);
  if(j===(i+1)%n&&low.edges[j].tag!=='Eave'){
   edges.push(blank());points.push(a);
  }
  edges.push(low.edges[j]);
 }
 if(!valid(points))return false;
 low.points=points;low.edges=edges;
 return true;
}

// Match a lower rake to a wall corner projecting under the higher roof.
// Only extend through a step if the lower face spans the corner's return,
// and the higher roof remains above it through the entire concealed strip.
function steppedRake(e,high,low,outline){
 const u=cross(low.axis),v=low.axis,i=low.edges.indexOf(e),n=low.points.length;
 if(i<0||!parallel(e.a,e.b,u))return;
 const before=low.edges[(i+n-1)%n].tag==='Eave',after=low.edges[(i+1)%n].tag==='Eave';
 if(before===after)return;
 const end=low.points[before?i:(i+1)%n],far=low.points[before?(i+1)%n:i];
 const inside=low.points[before?(i+n-1)%n:(i+2)%n];
 const dir=Math.sign(end[u]-inside[u]);
 const candidates=[];
 for(const {a,b} of outline){
  if(!parallel(a,b,v)||!range(a[u],b[u],end[u])||!range(end[v],far[v],a[v]))continue;
  const [p,q]=dir*(a[u]-b[u])>0?[a,b]:[b,a];
  if(Math.abs(p[v]-end[v])>3.5||dir*(end[u]-q[u])<.5)continue;
  const projection=dir*(p[u]-end[u]);
  if(projection<.15||projection>3.5)continue;
  if(!outline.some(r=>parallel(r.a,r.b,u)&&(r.a===p||r.b===p)))continue;
  if([p,{...far,[u]:p[u]}].some(t=>z(high,t)<z(low,t)-.1))continue;
  candidates.push(p);
 }
 if(candidates.length!==1)return;
 const p=candidates[0],q={...far,[u]:p[u]};
 if(!extend(low,e,u,p[u]))return;
 e.support=before?[p,q]:[q,p];
 // The original adjoining step still terminates at the visible corner.
 // Bridge it to the moved wall with a short cheek, without adding trim.
 const len=Math.hypot(q.x-far.x,q.y-far.y);
 if(len>=1)e.cheek={a:far,b:q,len,m:{x:(far.x+q.x)/2,y:(far.y+q.y)/2},
  concealed:true,tag:'Unlabeled',owners:[high,low]};
}

// A shed dormer interrupts a larger plane on three sides. Its two
// projecting rakes must meet the same exterior wall. Use the measured
// companion dormer setback, or the measured eave setback, on both cheeks.
function shedSides(f,outline,inset){
 const u=f.axis,v=cross(u);
 const sides=f.adj.filter(({e})=>parallel(e.a,e.b,v));
 if(sides.length!==2||sides[0].other!==sides[1].other)return;
 const host=sides[0].other;
 const outer=sides.map(({e})=>z(f,e.a)<z(f,e.b)?e.a:e.b);
 const width=Math.abs(outer[1][v]-outer[0][v]);
 const supports=outline.filter(({a,b})=>parallel(a,b,u)&&outer.every(p=>range(a[v],b[v],p[v])&&
  (a[u]-p[u])*f.dir>.15&&(a[u]-p[u])*f.dir<3.5));
 if(supports.length!==1)return;
 const wall=supports[0].a[u],shift=inset||Math.abs(wall-outer[0][u]);
 if(width<2*shift+3)return;
 let pts=host.points.slice();
 const updates=[];
 for(const [i,{e}] of sides.entries()){
  const delta=shift*Math.sign(outer[1-i][v]-outer[i][v]);
  const moved=p=>({...p,[v]:p[v]+delta});
  pts=pts.map(p=>p===e.a||p===e.b?moved(p):p);
  const ends=[e.a,e.b].map(p=>p===outer[i]?{...moved(p),[u]:wall}:moved(p));
  if(ends.some(p=>z(f,p)<z(host,p)-.1))return;
  updates.push([e,ends]);
 }
 if(!valid(pts))return;
 host.points=pts;
 for(const [e,ends] of updates)e.support=ends;
}

export function fitPorchReturns(graph,points){
 const outline=runs(points),insets=[];
 for(const e of graph.edges){
  const [a,b]=e.owners;
  if(!b||e.weight||a.canopy||b.canopy||e.len<1||e.concealed||e.support)continue;
  const [high,low]=z(a,e.m)>z(b,e.m)?[a,b]:[b,a];
  if(high.dormer||low.dormer||low.pitch<=3)continue;
  steppedRake(e,high,low,outline);
 }
 for(const f of graph.faces){
  if(f.canopy||f.dormer||f.pitch>6)continue;
  const u=f.axis,v=cross(u);
  const at=(p,x)=>({...p,[u]:x});
  for(const {e,other} of f.adj){
   if(e.weight||other.axis!==u||other.dir!==f.dir||other.pitch<=f.pitch||
      other.dormer||!parallel(e.a,e.b,u)||z(other,e.m)-z(f,e.m)<.5)continue;
   const supports=outline.filter(({a,b})=>parallel(a,b,u)&&
    (a[u]-e.a[u])*f.dir>.05&&(a[u]-e.a[u])*f.dir<=3.5&&
    overlap(e.a[v],e.b[v],a[v],b[v])>e.len*.65);
   if(supports.length!==1)continue;
   const support=supports[0],x=support.a[u],i=f.edges.indexOf(e),j=(i+1)%f.points.length;
   const p=f.points[i],q=f.points[j];
   if(!p||!q||!parallel(p,q,u)||!range(support.a[v],support.b[v],p[v],.15)||
     !range(support.a[v],support.b[v],q[v],.15))continue;
   const updated=f.points.map((t,k)=>k===i||k===j?at(t,x):t);
   if(!valid(updated))continue;
   f.points=updated;e.support=[updated[i],updated[j]];
   for(const [s,t] of [[p,q],[q,p]]){
    const side=f.adj.find(r=>r.other.dormer&&!r.other.shed&&parallel(r.e.a,r.e.b,v)&&
     r.e.owners.includes(f)&&Math.abs(r.e.m[v]-s[v])<2&&Math.abs(r.e.m[v]-s[v])<Math.abs(r.e.m[v]-t[v]));
    if(!side){
     const neighbor=f.adj.find(r=>r.other===other&&parallel(r.e.a,r.e.b,v)&&
      [r.e.a,r.e.b].includes(s));
     if(neighbor)neighbor.e.support=[neighbor.e.a,neighbor.e.b].map(t=>t===s?at(t,x):t);
     continue;
    }
    const edge=side.e,k=f.edges.indexOf(edge),next=f.points[(k+1)%f.points.length];
    if(![f.points[k],next].every(r=>Math.abs(r[v]-s[v])<.15))continue;
    const inset=Math.abs(s[v]-edge.m[v]);
    if(inset>.25&&inset<2.5)insets.push(inset);
    edge.support=[f.points[k],next];
    // The main roof resumes behind the recessed entry wall.
    const back=side.other.adj.find(r=>r.other===other&&parallel(r.e.a,r.e.b,v));
    if(back)back.e.support=[back.e.a,back.e.b].map(r=>
     Math.abs(r[u]-s[u])<.15?at(s,x):r);
   }
  }
 }
 for(const e of graph.edges.slice())if(e.cheek&&!graph.edges.includes(e.cheek))graph.edges.push(e.cheek);
 const inset=insets.length>=2&&Math.max(...insets)-Math.min(...insets)<.3?
  insets.reduce((s,n)=>s+n,0)/insets.length:null;
 for(const f of graph.faces)if(f.shed)shedSides(f,outline,inset);
}

export function fittedReturn(graph,e,row){
 if(!e.support)return row;
 const [a,b]=e.support,[x,y]=e.owners;
 const [high,low]=z(x,e.m)>z(y,e.m)?[x,y]:[y,x];
 const height=z(high,a),endHeight=z(high,b);
 const baseHeight=Math.min(height,z(low,a)),endBaseHeight=Math.min(endHeight,z(low,b));
 if(height-baseHeight+endHeight-endBaseHeight<.1)return null;
 return {...row,a,b,height,endHeight,baseHeight,endBaseHeight};
}

// Rebuild the wall from its roof intersections on every edit. The clipped
// roof strips above give us two independent checks: a support/flash line
// on the wall, and a lower plane continuing behind the visible projection.
// A missing surface, unsupported step or crossing keeps the review flag.
export function fitSteppedProfile(wall,spans,xs,pt,returns){
 if(xs.length>80)return null;
 const width=wall.widthFeet,eps=1e-5,sections=[],labels=new Set();
 const height=(face,x)=>face.height(pt(x))/FT;
 const dx=(wall.b.x-wall.a.x)/(width*FT),dy=(wall.b.y-wall.a.y)/(width*FT);
 const station=p=>((p.x-wall.a.x)*dx+(p.y-wall.a.y)*dy)/FT;
 const side=p=>((p.y-wall.a.y)*dx-(p.x-wall.a.x)*dy)/FT;
 function support(face,left,right){
  for(const [i,p] of face.points.entries()){
   if(face.edges?.[i]!=='Flashing')continue;
   const q=face.points[(i+1)%face.points.length];
   const a=station(p),b=station(q),u=side(p),v=side(q);
   if(Math.abs(u)<eps&&Math.abs(v)<eps&&range(a,b,(left+right)/2,eps)){
    const winding=runs(face.points).reduce((s,r)=>s+r.a.x*r.b.y-r.b.x*r.a.y,0);
    return (b-a)*winding<0?'outer':'inner';
   }
   if(Math.abs(a-b)<eps&&range(u,v,0,eps)&&
      ((left<eps&&Math.abs(a)<eps)||(right>width-eps&&Math.abs(a-width)<eps)))return 'end';
  }
  return null;
 }
 for(let i=1;i<xs.length;i++){
  const l=xs[i-1],r=xs[i],mid=(l+r)/2;
  const hits=[...new Set(spans.filter(s=>s.lo<mid&&mid<s.hi).map(s=>s.face))];
  if(!hits.length||hits.length>2)return null;
  hits.sort((a,b)=>height(a,mid)-height(b,mid));
  const [low,high]=hits;
  let face=low;
  if(high){
   const gaps=[l,r].map(x=>height(high,x)-height(low,x));
   if(Math.min(...gaps)<-eps)return null;
   if(Math.max(...gaps)>1/12){
    const atEnd=l<eps||r>width-eps;
    if(high.type==='Dormer'&&r-l<=3.5&&!atEnd){
     // The roof continues under each side overhang of a projecting dormer.
     labels.add('Shed dormer');
    }else if(!support(low,l,r))return null;
    else if(low.type==='Porch'){
     labels.add('Porch roof');
    }else if(atEnd&&r-l<=3.5){
     // The adjacent return only grazes the end of this wall. Siding on
     // this side continues up to the full roof behind the projected eave.
     if(support(low,l,r)==='outer'){
      face=high;
      labels.add('Adjacent return');
     }else labels.add('Stepped eave');
    }else return null;
   }
  }
  const last=sections.at(-1);
  if(last?.face===face)last.right=r;
  else sections.push({face,left:l,right:r});
 }
 for(const [i,s] of sections.entries()){
  if(!i)continue;
  const prev=sections[i-1],x=s.left;
  const gap=t=>height(prev.face,t)-height(s.face,t);
  const delta=gap(x);
  if(Math.abs(delta)<=1/12)continue;
  const index=s.face.type==='Dormer'?i:prev.face.type==='Dormer'?i-1:-1;
  if(index!==-1){
   const a=sections[index-1],b=sections[index+1],d=sections[index];
   const span=spans.find(t=>t.face===d.face&&t.lo<d.left&&t.hi>d.right);
   if(!a||!b||a.face!==b.face||!span||!labels.has('Shed dormer')||
     Math.max(d.left-span.lo,span.hi-d.right)>3.5||
     [d.left,d.right].some(t=>height(d.face,t)<height(a.face,t)+.5))return null;
   for(const t of [d.left,d.right]){
    const matches=(p,base,top)=>Math.abs(side(p))<.06&&Math.abs(station(p)-t)<.06&&
      Math.abs(base-height(a.face,t))<.12&&Math.abs(top-height(d.face,t))<.12;
    if(!returns.some(r=>matches(r.a,r.baseHeight,r.height)||
     matches(r.b,r.endBaseHeight??r.baseHeight,r.endHeight??r.height)))return null;
   }
   continue;
  }
  const cap=delta>0?s:prev;
  if(cap.face.type==='Porch'&&cap.right-cap.left<=3.5&&
     (cap.left<eps||cap.right>width-eps)&&support(cap.face,cap.left,cap.right)&&labels.has('Porch roof')){
   const top=height(delta>0?prev.face:s.face,x);
   if(!returns.some(r=>r.peakHeight&&Math.abs(side(r.a))<.1&&Math.abs(side(r.b))<.1&&
     Math.abs(r.baseHeight-height(cap.face,x))<.12&&
     ((Math.abs(station(r.a)-x)<.1&&Math.abs(r.height-top)<.15)||
      (Math.abs(station(r.b)-x)<.1&&Math.abs((r.endHeight??r.height)-top)<.15))))return null;
   labels.add('Canopy return');
   continue;
  }
  // A clipped rake can end slightly short of the descending slope. Use
  // their analytical intersection only within six inches of the seam.
  const slope=gap(x+1)-delta,join=x-delta/slope;
  if(!Number.isFinite(join)||Math.abs(delta)>.5||Math.abs(join-x)>.5||
    join<=prev.left+eps||join>=s.right-eps)return null;
  prev.right=s.left=join;
  labels.add('Rake intersection');
 }
 if(!labels.size){
  if(sections.length!==1||sections[0].face.type!=='Porch'||
     !support(sections[0].face,0,width))return null;
  labels.add('Porch return');
 }
 const segments=sections.map(({face,left,right})=>({left,right,topLeft:height(face,left),topRight:height(face,right)}));
 if(labels.size===1&&labels.has('Adjacent return'))return {segments,needsReview:false,adjoining:true};
 return {segments,needsReview:false,resolution:[...labels].join(' · ')};
}


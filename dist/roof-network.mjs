// CAD roof plans can contain overlapping surfaces. Recover the exported
// closed loops, never the cells from flattening all intersections in plan.
import {drawingScale, linesOn} from './cad-measurements.mjs';
import {FT, validPolygon} from './geometry.mjs';

const direction={East:[1,0],West:[-1,0],North:[0,1],South:[0,-1]};
const same=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y)<.01; // displayed points
const key=p=>Math.round(p.x*100)+','+Math.round(p.y*100);
const midpoint=(p,q)=>({x:(p.x+q.x)/2,y:(p.y+q.y)/2});
function signedArea(ring) {
  return ring.reduce((sum,p,i)=>{
    const q=ring[(i+1)%ring.length];
    return sum+p.x*q.y-p.y*q.x;
  },0)/2;
}

function inside(ring,p) {
  let odd=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[j],b=ring[i];
    if((a.y>p.y)!==(b.y>p.y) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)odd=!odd;
  }
  return odd;
}

// The stroke value only separates drawing layers. No particular ink,
// paper origin, sheet number or building size is expected.
function indexPaths(paths) {
  const layers=new Map(),ends=new Map(),segments=[];
  for(const path of paths){
    if(segments.length+path.length>120000)return null;
    const layer=path.color??'';
    if(!layers.has(layer))layers.set(layer,[]);
    for(let i=1;i<path.length;i++){
      const p=path[i-1],q=path[i];
      if(![p.x,p.y,q.x,q.y].every(Number.isFinite))return null;
      if(same(p,q))continue;
      const length=Math.hypot(q.x-p.x,q.y-p.y);
      const edge={p,q,length,layer};
      segments.push(edge);
      layers.get(layer).push(edge);
      for(const point of [p,q]){
        const k=key(point);
        if(!ends.has(k))ends.set(k,[]);
        ends.get(k).push(edge);
      }
    }
  }
  return {layers,ends,segments};
}

// Both wings must point back along the shaft, on opposite sides. This
// distinguishes a pitch arrow from nearby dimension or hatch lines.
function arrowHead({p,q,length,layer},tip,ends) {
  const tail=p===tip?q:p;
  const ux=(tail.x-tip.x)/length,uy=(tail.y-tip.y)/length;
  const adjacent=ends.get(key(tip));
  if(adjacent.length>40)return false;
  const wings=[];
  for(const edge of adjacent){
    if(edge.layer!==layer || edge.length<length*.025 || edge.length>length*.4)continue;
    const end=same(edge.p,tip)?edge.q:edge.p;
    const dx=end.x-tip.x,dy=end.y-tip.y;
    const back=dx*ux+dy*uy,across=dx*uy-dy*ux;
    if(back<=0 || Math.abs(across)<.15*back || Math.abs(across)>1.5*back)continue;
    if(wings.some(w=>w.across*across<0 && Math.abs(w.across+across)<.3*back && Math.abs(w.back-back)<.3*back))return true;
    wings.push({back,across});
  }
  return false;
}

function readArrow({segments,ends},label) {
  const {axis,x,y,height,right,pitch}=label;
  const size=right-x;
  if(!(size>0))return null;
  const horizontal=axis==='x';
  const cx=horizontal?x+size/2:x;
  const found=[];
  for(const edge of segments) {
    const {p,q,length}=edge;
    if(length<size || length>size*6 || Math.abs(horizontal?p.y-q.y:p.x-q.x)>.1)continue;
    const center=midpoint(p,q);
    const yOffset=horizontal?center.y-y:Math.abs(center.y-y)-size/2;
    if(Math.hypot(cx-center.x,yOffset)>height*1.6)continue;
    const first=arrowHead(edge,p,ends),last=arrowHead(edge,q,ends);
    if(first===last)continue;
    const tip=first?p:q;
    const side=horizontal?(tip.x>center.x?'East':'West'):(tip.y>center.y?'South':'North');
    found.push({center,side,pitch,shaft:[midpoint(p,center),midpoint(q,center)]});
  }
  return found.length===1?found[0]:null;
}

// Some exporters emit each contour as consecutive individual strokes,
// reversing individual segments. Follow only consecutive touching ends.
// This keeps coincident valleys from joining unrelated roof levels.
function trace(edges,i,reverse) {
  const first=edges[i];
  const ring=reverse?[first.q,first.p]:[first.p,first.q];
  for(let j=i+1;j<edges.length && ring.length<=128;j++){
    const {p,q}=edges[j],last=ring.at(-1);
    const next=same(p,last)?q:same(q,last)?p:null;
    if(!next)return null;
    if(same(next,ring[0]))return ring.length>=3?{ring,next:j+1}:null;
    ring.push(next);
  }
  return null;
}

function layerContours(edges,markers,scale) {
  const matched=[],unmarked=[];
  const used=new Set();
  for(let i=0;i<edges.length;){
    const walk=trace(edges,i,false)||trace(edges,i,true);
    if(!walk){i++;continue;}
    const {ring,next}=walk;
    i=next;
    if(Math.abs(signedArea(ring))<scale*scale)continue; // one square foot
    const tags=markers.filter(m=>inside(ring,m.center) && m.shaft.every(p=>inside(ring,p)));
    if(!tags.length){unmarked.push(ring);continue;}
    const [{side,pitch}]=tags;
    if(tags.some(m=>used.has(m)||m.side!==side||m.pitch!==pitch))return null;
    for(const m of tags)used.add(m);
    matched.push({side,pitch,ring});
  }
  if(used.size!==markers.length || matched.length<2 || matched.length>96)return null;
  return {matched,unmarked};
}

// Collapse only sub-half-inch drafting differences between ordinates.
// Keeping the most frequent ordinate makes shared ridges coincide. Any
// resulting invalid ring rejects the candidate instead of dropping a face.
function ordinates(all,key,scale) {
  const counts=new Map();
  for(const p of all)counts.set(p[key],(counts.get(p[key])||0)+1);
  const sorted=[...counts.keys()].sort((a,b)=>a-b),coords=new Map();
  for(let i=0;i<sorted.length;){
    let end=i+1,best=sorted[i];
    while(end<sorted.length && sorted[end]-sorted[i]<=scale/24){
      if(counts.get(sorted[end])>counts.get(best))best=sorted[end];
      end++;
    }
    while(i<end)coords.set(sorted[i++],best);
  }
  return coords;
}

function simplify(points) {
  let changed=true;
  while(changed && points.length>=3){
    changed=false;
    for(let i=0;i<points.length;i++){
      const a=points[(i+points.length-1)%points.length],b=points[i],c=points[(i+1)%points.length];
      const dx=b.x-a.x,dy=b.y-a.y;
      const det=dx*(c.y-b.y)-dy*(c.x-b.x);
      if(Math.abs(det)<1e-7 && dx*(c.x-b.x)+dy*(c.y-b.y)>=0){
        points.splice(i,1);changed=true;break;
      }
    }
  }
  if(signedArea(points)<0)points.reverse();
  return points;
}

// A ridge may run all the way down one plane and only partway down
// the other. Split truly collinear overlaps at the common ends so trim
// processing sees an identical shared edge, not two different lengths.
function splitShared(planes){
  const segments=planes.flatMap(plane=>plane.points.map((p,i)=>({p,q:plane.points[(i+1)%plane.points.length],plane})));
  for(const plane of planes){
    const out=[];
    for(const {p:a,q:b,plane:owner} of segments){
      if(owner!==plane)continue;
      out.push(a);
      const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
      if(len<.2)continue;
      const cuts=new Map();
      for(const {p,q,plane:other} of segments){
        if(other===plane || dx*(q.x-p.x)+dy*(q.y-p.y)>=0)continue;
        if(Math.abs(dx*(q.y-p.y)-dy*(q.x-p.x))>1e-6 || Math.abs(dx*(p.y-a.y)-dy*(p.x-a.x))>1e-6)continue;
        for(const point of [p,q]){
          const d=(dx*(point.x-a.x)+dy*(point.y-a.y))/len;
          if(d>.1 && d<len-.1)cuts.set(d,point);
        }
      }
      for(const d of [...cuts.keys()].sort((a,b)=>a-b))out.push({...cuts.get(d)});
      if(out.length>128)return false;
    }
    plane.points=out;
  }
  return true;
}

function edgeType(plane,i,planes) {
  const {points,side}=plane;
  const a=points[i],b=points[(i+1)%points.length];
  const [x,y]=direction[side],dx=b.x-a.x,dy=b.y-a.y;
  // CCW loop, so (dy,-dx) points outside. A diagonal that collects
  // runoff is a valley and one that sheds it is a hip.
  const flow=dy*x-dx*y;
  if(Math.abs(flow)<1e-6)return 'Rake';
  if(Math.abs(dx*x+dy*y)>1e-6)return flow>0?'Valley':'Hip';
  if(flow>0)return 'Eave';
  const ridge=planes.some(other=>{
    const [u,v]=direction[other.side];
    if(u!==-x || v!==-y)return false;
    return other.points.some((p,j)=>{
      const q=other.points[(j+1)%other.points.length];
      if(x!==0 && (p.x!==a.x || q.x!==a.x))return false;
      if(y!==0 && (p.y!==a.y || q.y!==a.y))return false;
      const axis=x?'y':'x';
      return Math.min(Math.max(a[axis],b[axis]),Math.max(p[axis],q[axis]))>
        Math.max(Math.min(a[axis],b[axis]),Math.min(p[axis],q[axis]));
    });
  });
  return ridge?'Ridge':'Flashing';
}

// An eave return wraps a gable corner, underneath its rake. Its outer
// edge and the rake can coincide in plan at very different heights.
// Use the eave endpoint and its miter, never the apparent shared rake,
// as evidence for the new pitch and low elevation. All distances in ft.
function rakeCorners(planes){
  const corners=[];
  planes.forEach(({points,edges,side,pitch},host)=>{
    if(!edges.includes('Ridge'))return;
    const [dx,dy]=direction[side];
    const station=p=>dx*p.x+dy*p.y;
    const low=Math.max(...points.map(station));
    for(const [i,corner] of points.entries()){
      const j=(i+points.length-1)%points.length,k=(i+1)%points.length;
      if(Math.abs(station(corner)-low)>1e-6)continue;
      const forward=edges[i]==='Eave' && edges[j]==='Rake';
      if(!forward && !(edges[i]==='Rake' && edges[j]==='Eave'))continue;
      const eave=points[forward?k:j],rake=points[forward?j:k];
      const ex=dx?0:Math.sign(eave.x-corner.x),ey=dy?0:Math.sign(eave.y-corner.y);
      const run=low-station(rake),span=Math.hypot(eave.x-corner.x,eave.y-corner.y);
      // u goes up the tagged rake, v goes along its eave. A return
      // drains away from the eave segment, perpendicular to its host.
      const u=p=>low-station(p),v=p=>ex*(p.x-corner.x)+ey*(p.y-corner.y);
      const at=(s,t)=>({x:corner.x-dx*s+ex*t,y:corner.y-dy*s+ey*t});
      const out=ex?(ex>0?'West':'East'):(ey>0?'South':'North');
      corners.push({corner,host,pitch,run,span,u,v,at,out});
    }
  });
  return corners;
}

function matchReturn(points,{corner,host,pitch,run,span,u,v,at,out}){
  const tol=1/24; // same half-inch drafting tolerance as tagged corners
  const i=points.findIndex(p=>Math.hypot(p.x-corner.x,p.y-corner.y)<=tol);
  if(i<0)return null;
  const start=points[i],end=points[(i+2)%4];
  let tip=points[(i+1)%4],miter=points[(i+3)%4];
  if(Math.abs(v(tip)-v(start))>tol)[tip,miter]=[miter,tip];
  const width=u(tip)-u(start),depth=v(miter)-v(start);
  if(depth<.25 || depth>4 || depth>span+tol || width<2*depth || width>2*run+tol ||
    Math.abs(v(tip)-v(start))>tol || Math.abs(v(end)-v(miter))>tol)return null;
  // A 45° diagonal implies equal pitch. A plain rectangle could just as
  // easily be a gutter, skylight or detail box. Do not infer its slope.
  const tolerance=Math.min(tol,depth*.06),delta=u(end)-u(tip);
  if(Math.abs(u(miter)-u(start)-depth)>tolerance ||
    (Math.abs(delta)>tol && Math.abs(Math.abs(delta)-depth)>tolerance))return null;
  const back=width+(Math.abs(delta)<=tol?0:Math.sign(delta)*depth);
  if(back-depth<depth)return null;
  const ring=simplify([at(0,0),at(width,0),at(back,depth),at(depth,depth)]);
  return {points:ring,side:out,pitch,returnHost:host,depth};
}

function addReturns(planes,extras,scale,left,bottom){
  const corners=rakeCorners(planes),found=[];
  // Never let an extra detail layer overwhelm the original tagged draft.
  if(!corners.length || extras.length>128)return [];
  for(const ring of extras){
    const points=simplify(ring.map(p=>({x:(p.x-left)/scale,y:(bottom-p.y)/scale})));
    if(points.length!==4 || !validPolygon(points.map(p=>({x:p.x*FT,y:p.y*FT}))))continue;
    const choices=corners.map(c=>matchReturn(points,c)).filter(Boolean);
    if(choices.length===1)found.push(choices[0]);
  }
  // Ignore competing outlines at a corner, including a copy of a
  // marked plane. Never duplicate an estimate for an overprinted contour.
  const all=planes.concat(found);
  const accepted=found.filter(f=>!all.some(other=>other!==f && other.side===f.side &&
    f.points.some(p=>other.points.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<1/24))));
  if(planes.length+accepted.length>64 ||
     planes.reduce((n,p)=>n+p.points.length,0)+4*accepted.length>900)return [];
  for(const f of accepted){
    // Its upper edge dies into the wall, not into an apparent ridge.
    f.edges=f.points.map((_,i)=>edgeType(f,i,[]));
    planes.push(f);
  }
  return accepted;
}

// A single rectangular gable can be drawn as one boundary plus a
// centerline. Use that confirmed ridge as the two hosts, even when the
// exporter did not close each half separately. Coordinates are roof-local.
export function gableReturns(paths,box,scale,ridge){
  const {l,r,t,b}=box,index=indexPaths(paths);
  if(!index||!['NS','EW'].includes(ridge))return [];
  const w=(r-l)/scale,d=(b-t)/scale;
  const sides=ridge==='NS'?['West','East']:['South','North'];
  const planes=sides.map((side,i)=>{
    const x=ridge==='NS'?i*w/2:0,y=ridge==='EW'?i*d/2:0;
    const a=x+(ridge==='NS'?w/2:w),z=y+(ridge==='EW'?d/2:d);
    return {side,points:[{x,y},{x:a,y},{x:a,y:z},{x,y:z}]};
  });
  for(const p of planes)p.edges=p.points.map((_,i)=>edgeType(p,i,planes));
  const corners=[{x:l,y:t},{x:r,y:t},{x:r,y:b},{x:l,y:b}];
  const near=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y)<scale/24;
  const borders=[...index.layers.values()].filter(edges=>corners.every((a,i)=>{
    const z=corners[(i+1)%4];
    return edges.some(({p,q})=>near(a,p)&&near(z,q)||near(z,p)&&near(a,q));
  }));
  if(borders.length!==1)return [];
  const [edges]=borders,extras=[];
  for(let i=0;i<edges.length;i++){
    if(!corners.some(c=>near(c,edges[i].p)||near(c,edges[i].q)))continue;
    // The first edge of a closed loop need not touch a gable corner.
    for(let j=Math.max(i-3,0);j<=i;j++){
      const walk=trace(edges,j,false)||trace(edges,j,true);
      if(!walk||walk.ring.length!==4||walk.next<=i)continue;
      extras.push(walk.ring);
      if(extras.length>128)return [];
      i=walk.next-1;break;
    }
  }
  return addReturns(planes,extras,scale,l,b).map(({side,points,depth,edges})=>({
    side,depth,edges,points:points.map(p=>({x:p.x-w/2,y:p.y-d/2}))
  }));
}

function assemble({matched,unmarked},scale,number){
  const all=matched.flatMap(m=>m.ring);
  if(all.length>2500)return null;
  const left=Math.min(...all.map(p=>p.x)),bottom=Math.max(...all.map(p=>p.y));
  const right=Math.max(...all.map(p=>p.x)),top=Math.min(...all.map(p=>p.y));
  const xs=ordinates(all,'x',scale),ys=ordinates(all,'y',scale);
  const planes=[];
  for(const {side,pitch,ring} of matched){
    const points=simplify(ring.map(p=>({x:(xs.get(p.x)-left)/scale,y:(bottom-ys.get(p.y))/scale})));
    if(points.length<3 || new Set(points.map(key)).size!==points.length)return null;
    planes.push({points,side,pitch});
  }
  if(!splitShared(planes) || planes.some(face=>!validPolygon(face.points.map(p=>({x:p.x*FT,y:p.y*FT})))))return null;
  for(const p of planes)p.edges=p.points.map((_,i)=>edgeType(p,i,planes));
  const tol=scale/24;
  const extras=unmarked.filter(ring=>ring.every(p=>p.x>=left-tol && p.x<=right+tol && p.y>=top-tol && p.y<=bottom+tol));
  const notes=['Roof plan page '+number+' shows '+planes.length+' marked slopes. Check the scaled outlines, edge types, height changes and overlaps.'];
  const returns=addReturns(planes,extras,scale,left,bottom);
  for(const [i,f] of returns.slice(0,8).entries()){
    const depth=Number((f.depth*12).toFixed(1));
    notes.push('Return '+(matched.length+i+1)+' · '+f.side+' · '+depth+' in run. Estimated '+f.pitch+
      '/12 and low edge from roof '+(f.returnHost+1)+' at a mitered corner. '+
      (depth<=6?'Check whether this narrow strip needs flashing instead of panels.':'Verify the slope and exposed width.'));
  }
  if(returns.length>8)notes.push('Check all '+returns.length+' inferred eave returns for slope and exposure.');
  const omitted=extras.length-returns.length;
  if(omitted)notes.push('Excluded '+omitted+' additional closed outline'+(omitted===1?'':'s')+' without confirmed slope arrows. Check small returns and flashing.');
  return {planes,notes,bounds:{left,bottom,scale,number}};
}

export async function readRoofNetwork(doc) {
  if(typeof doc.paths!=='function')return null;
  const sheets=[];
  for(const page of doc.pages){
    const lines=linesOn(page);
    if(!lines.some(l=>/^ROOF PLAN$/.test(l.text)))continue;
    const scale=drawingScale(lines);
    if(!scale)continue;
    const labels=[];
    for(const l of lines){
      const m=/^(\d+(?:\.\d+)?)\s*[:/]\s*12$/.exec(l.text);
      if(m && +m[1]>0 && +m[1]<=24)labels.push({...l,pitch:+m[1]});
    }
    if(labels.length>=2 && labels.length<=128)sheets.push({labels,scale,number:page.number});
  }
  if(sheets.length!==1)return null;
  const [{labels,scale,number}]=sheets;
  const index=indexPaths(await doc.paths(number));
  if(!index)return null;
  const markers=labels.map(l=>readArrow(index,l));
  if(markers.some(m=>!m))return null;
  const candidates=[];
  for(const edges of index.layers.values()){
    if(edges.length<6)continue;
    const contours=layerContours(edges,markers,scale);
    if(contours)candidates.push(contours);
  }
  return candidates.length===1?assemble(candidates[0],scale,number):null;
}


import {area,project,unproject,validPolygon} from './geometry.mjs';

// One saved guide is one simple polygon, in geographic coordinates. Never
// bridge a gap in the provider's lines or silently fill in a courtyard.
const MAX_VERTICES=300, NEAR_METERS=3, SAME_METERS=.15, EPS=1e-6;
const pointOK=p=>Number.isFinite(p?.lat)&&Math.abs(p.lat)<=85&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
const same=(a,b)=>a.lat===b.lat&&a.lng===b.lng;
const endpoint=p=>p.lat+','+p.lng;

function readLine(raw,geojson=false){
 if(!Array.isArray(raw)||raw.length<2||raw.length>MAX_VERTICES+1)return null;
 const points=[];
 for(const p of raw){
  const q=geojson?{lat:p?.[1],lng:p?.[0]}:{lat:p?.lat,lng:p?.lon};
  if(!pointOK(q))return null;
  if(!points.length||!same(q,points.at(-1)))points.push(q);
 }
 return points.length>=2?points:null;
}

// An Overpass multipolygon can supply an outer boundary as separate ways,
// in arbitrary order and direction. Each open endpoint must have one mate.
function relationRings(members){
 const closed=[],pending=new Set(),ends=new Map();
 for(const member of members){
  if(member?.role==='inner')return [];
  if(member?.role!=='outer')continue;
  const line=readLine(member.geometry);
  if(!line)return [];
  if(same(line[0],line.at(-1))){closed.push(line);continue;}
  pending.add(line);
  for(const p of [line[0],line.at(-1)]){
   const key=endpoint(p);
   if(!ends.has(key))ends.set(key,[]);
   ends.get(key).push(line);
  }
 }
 for(const pair of ends.values())if(pair.length!==2)return [];
 for(const first of pending){
  pending.delete(first);
  const ring=first.slice();
  while(!same(ring[0],ring.at(-1))){
   const tail=ring.at(-1);
   const next=ends.get(endpoint(tail)).find(segment=>pending.has(segment));
   if(!next||ring.length+next.length-2>MAX_VERTICES)return [];
   pending.delete(next);
   ring.push(...(same(next[0],tail)?next.slice(1):next.slice(0,-1).reverse()));
  }
  closed.push(ring);
 }
 return closed;
}

function sourceRings(data){
 const rings=[];
 // Bound the work even if a provider ignores the requested search radius.
 let budget=32768;
 if(Array.isArray(data?.elements)){
  if(data.elements.length>4096)return [];
  const memberIds=new Set();
  for(const item of data.elements){
   if(item?.type!=='relation'||!Array.isArray(item.members))continue;
   if((budget-=item.members.length)<0)return [];
   for(const m of item.members){
    if(m?.role!=='inner'&&m?.role!=='outer')continue;
    if(m.ref!=null)memberIds.add(String(m.ref));
    if(Array.isArray(m.geometry)&&(budget-=m.geometry.length)<0)return [];
   }
   if(item.tags?.building!=='no')rings.push(...relationRings(item.members));
  }
  for(const item of data.elements){
   if(item?.type!=='way'||item.tags?.building==='no'||memberIds.has(String(item.id)))continue;
   if(Array.isArray(item.geometry)&&(budget-=item.geometry.length)<0)return [];
   rings.push(readLine(item.geometry));
  }
 }else{
  const features=Array.isArray(data?.features)?data.features:[data];
  if(features.length>4096)return [];
  for(const feature of features){
   const g=feature?.geometry||feature;
   const polygons=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:[];
   if(!Array.isArray(polygons))continue;
   if((budget-=polygons.length)<0)return [];
   for(const polygon of polygons){
    if(!Array.isArray(polygon)||polygon.length!==1||!Array.isArray(polygon[0]))continue;
    if((budget-=polygon[0].length)<0)return [];
    rings.push(readLine(polygon[0],true));
   }
  }
 }
 return rings;
}

function edgeDistance(p,a,b){
 const dx=b.x-a.x,dy=b.y-a.y;
 const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
 return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
}

function boundaryDistance(p,ring){
 let d=Infinity;
 for(let i=0;i<ring.length;i++)d=Math.min(d,edgeDistance(p,ring[i],ring[(i+1)%ring.length]));
 return d;
}

// Compare both boundaries, including midpoints, so redundant collinear
// vertices, a reversed ring or a different starting corner do not duplicate it.
export function hasSameFootprint(a,b){
 if(![a,b].every(r=>Array.isArray(r)&&r.length>=3&&r.length<=MAX_VERTICES+1&&r.every(pointOK)))return false;
 const first=a.map(p=>project(p,a[0])),second=b.map(p=>project(p,a[0]));
 const follows=(one,other)=>one.every((p,i)=>{
  const q=one[(i+1)%one.length];
  return boundaryDistance(p,other)<=SAME_METERS&&boundaryDistance({x:(p.x+q.x)/2,y:(p.y+q.y)/2},other)<=SAME_METERS;
 });
 return follows(first,second)&&follows(second,first);
}

function candidate(ring,click){
 if(!ring||ring.length<4||!same(ring[0],ring.at(-1)))return null;
 const points=ring.slice(0,-1);
 // The click is (0,0) in this tangent plane. Reject distant candidates
 // before the quadratic validity checks, especially in dense neighborhoods.
 const xy=points.map(p=>project(p,click));
 const xs=xy.map(p=>p.x),ys=xy.map(p=>p.y),limit=NEAR_METERS+EPS;
 if(Math.min(...xs)>limit||Math.max(...xs)<-limit||Math.min(...ys)>limit||Math.max(...ys)<-limit)return null;
 if(!validPolygon(xy))return null;
 let inside=false;
 for(let i=0,j=xy.length-1;i<xy.length;j=i++){
  const a=xy[i],b=xy[j];
  if(Math.abs(points[i].lng-points[j].lng)>180)return null;
  // validPolygon handles crossings. Exclude self-touching rings and retraced edges too.
  if(xy.some((p,k)=>k!==i&&k!==j&&edgeDistance(p,a,b)<EPS))return null;
  if((a.y>0)!==(b.y>0)&&a.x-a.y*(b.x-a.x)/(b.y-a.y)>0)inside=!inside;
 }
 const d=boundaryDistance({x:0,y:0},xy);
 if(!inside&&d>limit)return null;
 return {points,inside:inside||d<EPS,distance:inside||d<EPS?0:Math.min(d,NEAR_METERS),size:area(xy),boundary:d<EPS};
}

export function pickFootprint(data,click){
 if(!pointOK(click))return null;
 const choices=sourceRings(data).map(r=>candidate(r,click)).filter(Boolean);
 choices.sort((a,b)=>Number(b.inside)-Number(a.inside)||(a.inside?a.size-b.size:a.distance-b.distance));
 const best=choices[0];
 if(!best)return null;
 for(const other of choices.slice(1)){
  if(best.inside&&!other.inside)break;
  // Prefer a smaller containing building. Shared walls, equal-sized overlaps
  // and multiple near misses need another click, not an arbitrary guess.
  if(best.inside&&!(best.boundary&&other.boundary)&&other.size-best.size>EPS)continue;
  if(!hasSameFootprint(best.points,other.points))return null;
 }
 const {points,inside,distance}=best;
 return {points,inside,distance};
}

// A user-measured guide for unmapped sheds. The first edge fixes the angle,
// and the perpendicular distance to the last click sets the depth.
export function rectangularGuide(a,b,opposite){
 if(![a,b,opposite].every(pointOK))return null;
 const edge=project(b,a),p=project(opposite,a);
 const length=Math.hypot(edge.x,edge.y);
 if(length<.5||length>1500)return null;
 const nx=-edge.y/length,ny=edge.x/length,depth=nx*p.x+ny*p.y;
 if(Math.abs(depth)<.5||Math.abs(depth)>1500)return null;
 const dx=nx*depth,dy=ny*depth;
 const points=[a,b,unproject({x:edge.x+dx,y:edge.y+dy},a),unproject({x:dx,y:dy},a)];
 return points.every(pointOK)&&validPolygon(points.map(q=>project(q,a)))?points:null;
}

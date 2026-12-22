// Native Revit coordinates and all tolerances here are in feet. rvt-rs emits
// each solid relative to its insertion point, including saved display meshes.
const epsilon=1e-5;
const finite=n=>Number.isFinite(n)&&Math.abs(n)<1e8;
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const signedArea=p=>p.reduce((sum,a,i)=>sum+cross(p[0],a,p[(i+1)%p.length]),0)/2;
const requireShape=(ok,why='inconsistent geometry')=>{if(!ok)throw Error(why);};

function transform(entity) {
  const [x,y,z]=entity.location_feet||[],angle=entity.rotation_radians??0;
  requireShape([x,y,z,angle].every(finite),'missing element placement');
  const c=Math.cos(angle),s=Math.sin(angle);
  return p=>{
    requireShape(Array.isArray(p)&&p.length===3&&p.every(finite));
    return {x:x+c*p[0]-s*p[1],y:y+s*p[0]+c*p[1],z:z+p[2]};
  };
}

function onEdge(a,b,p) {
  return Math.abs(cross(a,b,p))<=epsilon*dist(a,b)&&
    (p.x-a.x)*(p.x-b.x)+(p.y-a.y)*(p.y-b.y)<=epsilon*epsilon;
}

// Segment a long ridge or valley where a shorter roof lands on it.
// Require agreement in height as well as plan, so an unrelated lower
// canopy cannot change a high roof's edge labels or measured length.
export function splitRoofEdges(faces) {
  requireShape(Array.isArray(faces)&&faces.length<=100,'too many roof planes');
  const vertices=[];
  for(const face of faces){
    requireShape(face.points?.length>=3&&face.points.length<=300,'unsupported roof perimeter');
    for(const p of face.points){
      requireShape(finite(p.x)&&finite(p.y)&&finite(p.z??0),'invalid roof corner');
      vertices.push(p);
    }
  }
  requireShape(vertices.length<=4800,'roof junction complexity');
  let total=0;
  return faces.map(face=>{
    const points=[],edgeKinds=[],ring=face.points;
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length],length=dist(a,b);
      const kind=face.edgeKinds?.[i]||'';
      requireShape(length>epsilon,'zero length roof edge');
      const xmin=Math.min(a.x,b.x)-epsilon,xmax=Math.max(a.x,b.x)+epsilon;
      const ymin=Math.min(a.y,b.y)-epsilon,ymax=Math.max(a.y,b.y)+epsilon;
      const splits=[];
      for(const p of vertices){
        if(p===a||p===b||p.x<xmin||p.x>xmax||p.y<ymin||p.y>ymax)continue;
        if(Math.abs(cross(a,b,p))>epsilon*length)continue;
        const d=((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/length;
        if(d<=epsilon||length-d<=epsilon)continue;
        const h=(a.z??0)+d/length*((b.z??0)-(a.z??0));
        if(Math.abs(h-(p.z??0))<=epsilon)splits.push({p,d});
      }
      points.push(a);edgeKinds.push(kind);
      let last=0;
      for(const {p,d} of splits.sort((a,b)=>a.d-b.d)){
        if(d-last<=epsilon)continue;
        points.push(p);edgeKinds.push(kind);last=d;
      }
      requireShape(points.length<=300,'too many roof edge junctions');
    }
    total+=points.length;
    requireShape(total<=4800,'roof junction complexity');
    return {...face,points,edgeKinds};
  });
}
function intersects(a,b,c,d) {
  return (cross(a,b,c)>0)!==(cross(a,b,d)>0)&&(cross(c,d,a)>0)!==(cross(c,d,b)>0);
}

function outline(points) {
  requireShape(points.length>=3&&points.length<=1200,'outline complexity');
  // Drop redundant vertices only along a straight run. Keep the actual
  // indentation of an L-shaped or stepped roof.
  const p=points.filter((b,i)=>!onEdge(points[(i+points.length-1)%points.length],points[(i+1)%points.length],b));
  requireShape(p.length>=3&&p.length<=300&&signedArea(p)>epsilon,'unusable top outline');
  for(let i=0;i<p.length;i++) {
    const a=p[i],b=p[(i+1)%p.length],c=p[(i+2)%p.length];
    requireShape(dist(a,b)>epsilon&&!onEdge(a,b,c)&&!onEdge(b,c,a));
    for(let j=i+2;j<p.length;j++) {
      if(i===0&&j===p.length-1)continue;
      const d=p[j],e=p[(j+1)%p.length];
      requireShape(!(onEdge(a,b,d)||onEdge(a,b,e)||onEdge(d,e,a)||onEdge(d,e,b)||intersects(a,b,d,e)),
        'crossing roof perimeter');
    }
  }
  return p;
}

// Independent shell pieces on the same roof can contain both finish and
// substrate skins. Don't count overlapping top surfaces twice. Shared
// ridges and valleys are boundaries, so point-on-edge is deliberately out.
function inside(point,ring) {
  let odd=false;
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length];
    if(onEdge(a,b,point))return false;
    if((a.y>point.y)!==(b.y>point.y)&&point.x<a.x+(b.x-a.x)*(point.y-a.y)/(b.y-a.y))odd=!odd;
  }
  return odd;
}
function overlap(a,b) {
  for(let i=0;i<a.length;i++){
    const u=a[i],v=a[(i+1)%a.length];
    if(inside(u,b)||inside({x:(u.x+v.x)/2,y:(u.y+v.y)/2},b))return true;
    for(let j=0;j<b.length;j++){
      const w=b[j],q=b[(j+1)%b.length];
      if(intersects(u,v,w,q)&&!onEdge(u,v,w)&&!onEdge(u,v,q)&&!onEdge(w,q,u)&&!onEdge(w,q,v))return true;
    }
  }
  return false;
}

// Separate the oriented boundary loops without bridging across a skylight.
function boundaryLoops(next,points){
  const loops=[];
  while(next.size){
    const start=next.keys().next().value,loop=[];
    let u=start;
    do{
      requireShape(next.has(u),'open roof edges');
      loop.push(points[u]);const last=u;u=next.get(u);next.delete(last);
    }while(u!==start);
    requireShape(loops.length<=32,'too many roof openings');
    loops.push(loop);
  }
  return loops;
}

// The project schema stores simple polygons. Slice across the roof at each
// change of profile, using cut lines parallel to the fall so that remaining
// panel runs stay continuous. Coalesce adjacent strips with matching ends.
function partition(outer,holes,dx,dy){
  const loops=[outer,...holes];
  requireShape(holes.length<=32&&loops.reduce((n,r)=>n+r.length,0)<=1200,'roof opening complexity');
  for(let i=1;i<loops.length;i++){
    for(let j=0;j<i;j++){
      const a=loops[i],b=loops[j];
      requireShape(inside(a[0],b)===(j===0)&&!inside(b[0],a),'nested or exterior roof openings');
      for(let k=0;k<a.length;k++)for(let l=0;l<b.length;l++){
        const v=a[k],w=a[(k+1)%a.length],p=b[l],q=b[(l+1)%b.length];
        requireShape(!(onEdge(v,w,p)||onEdge(p,q,v)||intersects(v,w,p,q)),'touching roof openings');
      }
    }
  }
  const rise=Math.hypot(dx,dy),origin=outer[0];
  let ux=1,uy=0;
  if(rise>epsilon){ux=dy/rise;uy=-dx/rise;}
  else{
    let longest=0;
    for(let i=0;i<outer.length;i++){
      const a=outer[i],b=outer[(i+1)%outer.length],d=dist(a,b);
      if(d>longest){longest=d;ux=(b.x-a.x)/d;uy=(b.y-a.y)/d;}
    }
  }
  const u=p=>ux*(p.x-origin.x)+uy*(p.y-origin.y);
  const v=p=>ux*(p.y-origin.y)-uy*(p.x-origin.x);
  const breaks=[],edges=[];
  for(const ring of loops)for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],start=u(a),end=u(b);
    breaks.push(start);
    if(Math.abs(start-end)<epsilon)continue;
    const at=x=>{
      if(Math.abs(x-start)<epsilon)return a;
      if(Math.abs(x-end)<epsilon)return b;
      const t=(x-start)/(end-start);
      return {x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y),z:a.z+t*(b.z-a.z)};
    };
    edges.push({left:Math.min(start,end),right:Math.max(start,end),at});
  }
  const cuts=breaks.sort((a,b)=>a-b).filter((t,i,all)=>!i||t-all[i-1]>epsilon);
  const bands=[];
  let previous=[],visits=0;
  for(let i=1;i<cuts.length;i++){
    const left=cuts[i-1],right=cuts[i],mid=(left+right)/2;
    const active=edges.filter(e=>e.left<mid&&e.right>mid).map(e=>({at:e.at,y:v(e.at(mid))})).sort((a,b)=>a.y-b.y);
    requireShape(active.length%2===0&&(visits+=active.length)<=12000,'ambiguous roof opening contours');
    const current=[];
    for(let j=0;j<active.length;j+=2){
      const a=active[j].at(left),b=active[j].at(right),c=active[j+1].at(right),d=active[j+1].at(left);
      const prior=dist(a,d)>epsilon&&previous.find(prev=>dist(prev.low.at(-1),a)<epsilon&&dist(prev.high.at(-1),d)<epsilon);
      const band=prior||{low:[a],high:[d],witness:{
        x:(a.x+b.x+c.x+d.x)/4,y:(a.y+b.y+c.y+d.y)/4}};
      if(!prior)bands.push(band);
      requireShape(bands.length<=100,'too many sections around openings');
      band.low.push(b);band.high.push(c);current.push(band);
    }
    previous=current;
  }
  const pieces=bands.map(({low,high,witness})=>{
    const p=low.concat(high.reverse());
    const ring=outline(p.filter((a,i)=>dist(a,p[(i+1)%p.length])>epsilon));
    requireShape(signedArea(ring)>.001,'small fragments beside a roof opening');
    return {ring,witness,outer};
  });
  const full=signedArea(outer)-holes.reduce((sum,h)=>sum+signedArea(h),0);
  const actual=pieces.reduce((sum,b)=>sum+signedArea(b.ring),0);
  requireShape(full>0&&Math.abs(full-actual)<Math.max(.0001,full*1e-6),'roof opening area mismatch');
  return pieces;
}

function meshPlanes(mesh,place,voidCount) {
  const vertices=mesh.vertices_feet,triangles=mesh.triangles;
  requireShape(Array.isArray(vertices)&&Array.isArray(triangles)&&vertices.length<=120000&&triangles.length<=80000,
    'unsupported mesh size');
  // Some BReps repeat the coordinates at every triangle instead of sharing indices.
  const ids=new Map(),p=[];
  const canonical=vertices.map(v=>{
    const a=place(v),key=[a.x,a.y,a.z].map(n=>Math.round(n/epsilon)).join('/');
    if(!ids.has(key)){ids.set(key,p.length);p.push(a);}
    return ids.get(key);
  });
  const edges=new Map(),tops=[];
  let high=-Infinity,allHigh=-Infinity;
  for(const triangle of triangles) {
    requireShape(Array.isArray(triangle)&&triangle.length===3&&triangle.every(i=>Number.isInteger(i)&&i>=0&&i<canonical.length));
    const ids=triangle.map(i=>canonical[i]);
    const [a,b,c]=ids.map(i=>p[i]),area=cross(a,b,c);
    allHigh=Math.max(allHigh,a.z,b.z,c.z);
    if(area<=epsilon*epsilon)continue; // Undersides and vertical fascias.
    const dx=((b.z-a.z)*(c.y-a.y)-(c.z-a.z)*(b.y-a.y))/area;
    const dy=((c.z-a.z)*(b.x-a.x)-(b.z-a.z)*(c.x-a.x))/area;
    requireShape(Math.hypot(dx,dy)<=2.00001,'slope above the planner limit');
    high=Math.max(high,a.z,b.z,c.z);
    const top={a,area:area/2,dx,dy,edges:[],visited:false};
    tops.push(top);
    for(let i=0;i<3;i++) {
      const u=ids[i],v=ids[(i+1)%3],key=Math.min(u,v)*p.length+Math.max(u,v);
      const edge={u,v,top},other=edges.get(key);
      top.edges.push(edge);
      if(other) {
        requireShape(other.u===v&&!other.twin,'overlapping or non-manifold triangles');
        edge.twin=other;other.twin=edge;
      }else edges.set(key,edge);
    }
  }
  requireShape(tops.length&&Math.abs(high-allHigh)<epsilon,'ambiguous top surfaces');
  const result=[],holes=[];
  let corners=0;
  for(const seed of tops) {
    if(seed.visited)continue;
    // Flood each edge-connected, coplanar region. Its interior diagonals
    // disappear, leaving the directed perimeter including any concave turns.
    const pending=[seed],next=new Map();
    seed.visited=true;
    let area=0;
    while(pending.length) {
      const face=pending.pop();
      area+=face.area;
      for(const {u,v,twin} of face.edges) {
        const a=p[u],q=twin?.top;
        requireShape(Math.abs(a.z-seed.a.z-seed.dx*(a.x-seed.a.x)-seed.dy*(a.y-seed.a.y))<epsilon*10,'warped surface');
        if(q&&Math.abs(seed.dx-q.dx)<epsilon&&Math.abs(seed.dy-q.dy)<epsilon) {
          if(!q.visited){q.visited=true;pending.push(q);}
        }else{
          requireShape(!next.has(u),'branching edges');
          next.set(u,v);
        }
      }
    }
    const loops=boundaryLoops(next,p);
    const outer=loops.filter(loop=>signedArea(loop)>0);
    requireShape(outer.length===1,'ambiguous outer roof boundary');
    const ring=outline(outer[0]);
    const inner=loops.filter(loop=>loop!==outer[0]).map(loop=>outline(loop.reverse()));
    holes.push(...inner);
    requireShape(holes.length<=voidCount,'unconfirmed roof openings');
    const [a,b,c]=seed.edges.map(edge=>p[edge.u]);
    const witness={x:(a.x+b.x+c.x)/3,y:(a.y+b.y+c.y)/3};
    const pieces=inner.length?partition(ring,inner,seed.dx,seed.dy):[{ring,witness}];
    const projected=pieces.reduce((sum,piece)=>sum+signedArea(piece.ring),0);
    requireShape(Math.abs(projected-area)<Math.max(.001,area*1e-5),'inconsistent projected area');
    for(const piece of pieces){
      corners+=piece.ring.length;
      requireShape(corners<=1200&&result.length<100,'roof complexity limit');
      for(const other of result)requireShape(!(inside(piece.witness,other.ring)||inside(other.witness,piece.ring)||
        overlap(piece.ring,other.ring)||overlap(other.ring,piece.ring)),'overlapping roof surfaces');
      result.push(piece);
    }
  }
  // A penetration straddling a ridge leaves a notch in each plane rather
  // than a separate inner loop on either plane. Check its perimeter on the
  // complete top mesh, demanding the number of voids declared by Revit.
  if(holes.length<voidCount||result.length>1){
    const perimeter=new Map();
    let manifold=true;
    for(const edge of edges.values())if(!edge.twin){
      // Distinct bodies can meet only at an isolated vertex, or leave a
      // T junction. That is not enough evidence for a new through-hole.
      if(perimeter.has(edge.u)){manifold=false;break;}
      perimeter.set(edge.u,edge.v);
    }
    requireShape(manifold||holes.length===voidCount,'ambiguous roof opening perimeter');
    if(manifold){
      const cutouts=boundaryLoops(perimeter,p).filter(loop=>signedArea(loop)<0);
      requireShape(cutouts.length===voidCount,'missing or unmatched roof openings');
      if(holes.length<voidCount){
        requireShape(cutouts.reduce((sum,loop)=>sum+loop.length,0)<=1200,'roof opening complexity');
        holes.splice(0,holes.length,...cutouts.map(loop=>loop.reverse()));
      }
    }
  }
  return {pieces:result,holes};
}

// A triangular drawing mesh often contains thousands of edges that are
// internal to the same plane. Remove those diagonals before measuring seams.
// Only split convex polygons whose fan is fully inside the face.
export function dwgRoofPlanes(faces){
  if(faces.some(face=>face.holes?.length)){
    requireShape(faces.length<=100,'too many roof surfaces');
    const output=[];
    let total=0;
    for(const face of faces){
      const {points,holes=[]}=face;
      requireShape(Array.isArray(holes)&&holes.length<=32,'unsupported DWG opening count');
      if(!holes.length){output.push(face);continue;}
      const [outer,...voids]=[points,...holes].map(loop=>{
        requireShape(Array.isArray(loop)&&(total+=loop.length)<=4800&&
          loop.every(p=>finite(p.x)&&finite(p.y)&&finite(p.z)),'invalid DWG roof contour');
        return outline(signedArea(loop)<0?[...loop].reverse():loop);
      });
      const a=outer[0],b=outer[1],c=outer[2],k=cross(a,b,c);
      const dx=((b.z-a.z)*(c.y-a.y)-(c.z-a.z)*(b.y-a.y))/k;
      const dy=((c.z-a.z)*(b.x-a.x)-(b.z-a.z)*(c.x-a.x))/k;
      requireShape(Math.hypot(dx,dy)<=2.000001&&[outer,...voids].every(loop=>loop.every(
        p=>Math.abs(p.z-a.z-dx*(p.x-a.x)-dy*(p.y-a.y))<.0001)),'nonplanar DWG opening');
      const pieces=partition(outer,voids,dx,dy);
      const {holes:ignored,...base}=face;
      output.push(...markOpenings(pieces,voids,base));
      requireShape(output.length<=100,'too many DWG roof sections');
    }
    return splitRoofEdges(output);
  }
  if(faces.some(f=>f.edgeKinds?.some(Boolean)))return splitRoofEdges(faces);
  if(faces.length<2||faces.some(({points})=>points.length>4||
      points.some((p,i)=>cross(p,points[(i+1)%points.length],points[(i+2)%points.length])<=epsilon)))
    return splitRoofEdges(faces);
  const vertices_feet=[],triangles=[];
  for(const {points} of faces){
    const start=vertices_feet.length;
    vertices_feet.push(...points);
    triangles.push([start,start+1,start+2]);
    if(points.length===4){
      const [a,b,c,d]=points;
      const h=cross(a,b,c);
      const gx=((b.z-a.z)*(c.y-a.y)-(c.z-a.z)*(b.y-a.y))/h;
      const gy=((c.z-a.z)*(b.x-a.x)-(b.z-a.z)*(c.x-a.x))/h;
      requireShape(Math.abs(d.z-a.z-gx*(d.x-a.x)-gy*(d.y-a.y))<.001,'warped DWG surface');
      triangles.push([start,start+2,start+3]);
    }
  }
  const {pieces}=meshPlanes({vertices_feet,triangles},p=>p,0);
  return splitRoofEdges(pieces.map(({ring})=>({source:'DWG roof mesh',points:ring})));
}

// Read the native zero-based IFC curve indices, including the through-point
// of each circular arc. Retain measured ends and bound chord sag to 1/32 in.
function profileLoops(profile,budget) {
  const coord=([x,y])=>{
    requireShape(finite(x)&&finite(y),'invalid profile point');
    return {x,y};
  };
  function arc(points,o,r,start,sweep){
    requireShape(finite(r)&&r>epsilon&&Math.abs(sweep)>1e-9,'invalid profile arc');
    const step=Math.min(Math.PI/8,2*Math.acos(1-Math.min(1,1/(384*r))));
    const n=Math.ceil(Math.abs(sweep)/step);
    requireShape(n>=1&&points.length+n<=300,'roof curve complexity');
    budget.curved=true;
    for(let i=1;i<n;i++){
      const t=start+sweep*i/n;
      points.push({x:o.x+r*Math.cos(t),y:o.y+r*Math.sin(t)});
    }
  }
  function indexed({points,segments}){
    requireShape(Array.isArray(points)&&points.length<=1200&&Array.isArray(segments)&&segments.length>0&&
      segments.length<=1200,'unsupported indexed profile');
    const result=[],source=points.map(coord);
    let first,last;
    for(const segment of segments){
      const ids=segment.Line||segment.Arc;
      requireShape(Array.isArray(ids)&&ids.length===(segment.Line?2:3)&&
        ids.every(i=>Number.isInteger(i)&&i>=0&&i<source.length)&&
        (last==null||ids[0]===last),'disconnected roof profile');
      first??=ids[0];last=ids.at(-1);
      const [a,b,c]=ids.map(i=>source[i]);
      result.push(a);
      if(!c)continue;
      const x=b.x-a.x,y=b.y-a.y,u=c.x-a.x,v=c.y-a.y,k=2*(x*v-y*u);
      requireShape(Math.abs(k)>epsilon*epsilon,'degenerate roof arc');
      const ab=x*x+y*y,ac=u*u+v*v;
      const o={x:a.x+(v*ab-y*ac)/k,y:a.y+(x*ac-u*ab)/k},r=dist(o,a);
      const angle=p=>Math.atan2(p.y-o.y,p.x-o.x);
      const span=(a,b)=>Math.sign(k)*((Math.sign(k)*(angle(b)-angle(a))+Math.PI*2)%(Math.PI*2));
      arc(result,o,r,angle(a),span(a,b));result.push(b);
      arc(result,o,r,angle(b),span(b,c));
    }
    requireShape(last===first||dist(source[last],source[first])<epsilon,'open roof profile');
    return result;
  }
  const raw=profile?.ArbitraryWithVoids||profile?.ArbitraryClosed;
  const poly=profile?.IndexedPolyCurveWithVoids;
  const hollow=profile?.RectangleHollow||profile?.CircleHollow;
  const rect=profile?.Rectangle||profile?.RectangleHollow;
  const r=(profile?.Circle||profile?.CircleHollow)?.radius_feet;
  const voids=raw?.voids||poly?.voids||[];
  requireShape(Array.isArray(voids)&&voids.length<=32,'too many roof openings');
  let loops;
  if(raw)loops=[raw.points,...voids].map(ring=>{
    requireShape(Array.isArray(ring)&&ring.length<=1200,'unsupported roof profile');
    return ring.map(coord);
  });
  else if(poly||profile?.IndexedPolyCurve)loops=[poly?.outer||profile.IndexedPolyCurve,...voids].map(indexed);
  else if(rect||r!=null){
    const t=hollow?.wall_thickness_feet;
    requireShape(!hollow||(finite(t)&&t>epsilon&&!hollow.inner_fillet_radius_feet&&
      !hollow.outer_fillet_radius_feet&&!hollow.fillet_radius_feet),'unsupported hollow roof profile');
    loops=(hollow?[0,t]:[0]).map(inset=>{
      if(rect){
        const w=(hollow?rect.overall_width_feet:rect.width_feet)-2*inset;
        const d=(hollow?rect.overall_depth_feet:rect.depth_feet)-2*inset;
        requireShape(finite(w)&&finite(d)&&w>0&&d>0,'invalid roof rectangle');
        return [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(coord);
      }
      const radius=r-inset,ring=[{x:radius,y:0}];
      arc(ring,{x:0,y:0},radius,0,Math.PI*2);
      return ring;
    });
  }else throw Error('unsupported roof profile');
  budget.remaining-=loops.reduce((sum,loop)=>sum+loop.length,0);
  requireShape(budget.remaining>=0,'roof complexity limit');
  return loops.map(points=>{
    if(points.length>1&&dist(points[0],points.at(-1))<epsilon)points.pop();
    if(signedArea(points)<0)points.reverse();
    return outline(points);
  });
}

// Axis is the extrusion direction and ref_direction is local profile X.
// Keep the actual high cap of an inclined slab, or the upper side surfaces
// for a vertical gable section swept along a horizontal ridge.
function extrusionPlanes(solid,place,budget){
  const {profile,origin_feet:o,axis,ref_direction:ref,depth_feet:h}=solid;
  requireShape(finite(h)&&h>epsilon&&[o,axis,ref].every(a=>Array.isArray(a)&&a.length===3&&a.every(finite)),
    'missing roof solid placement');
  const unit=a=>{
    const l=Math.hypot(...a);requireShape(l>epsilon,'invalid roof axis');return a.map(n=>n/l);
  };
  const n=unit(axis),u=unit(ref);
  requireShape(Math.abs(n[0]*u[0]+n[1]*u[1]+n[2]*u[2])<1e-7,'skewed roof axes');
  const v=n.map((_,i)=>n[(i+1)%3]*u[(i+2)%3]-n[(i+2)%3]*u[(i+1)%3]);
  const at=({x,y},z)=>place(o.map((c,i)=>c+u[i]*x+v[i]*y+n[i]*z));
  const loops=profileLoops(profile,budget);
  if(Math.abs(n[2])<1e-9){
    requireShape(loops.length===1,'openings in a swept vertical profile');
    const path=loops[0],vertices_feet=path.flatMap(p=>[at(p,0),at(p,h)]),triangles=[];
    for(let i=0;i<path.length;i++){
      const a=2*i,b=2*((i+1)%path.length);
      triangles.push([a,b,b+1],[a,b+1,a+1]);
    }
    return meshPlanes({vertices_feet,triangles},p=>p,0);
  }
  requireShape(Math.hypot(n[0],n[1])<=2*Math.abs(n[2])+1e-8,'slope above the planner limit');
  const [ring,...holes]=loops.map(loop=>{
    const points=loop.map(p=>at(p,n[2]>0?h:0));
    if(n[2]<0)points.reverse();
    return outline(points);
  });
  const a=ring[0],b=ring[1],c=ring[2],k=cross(a,b,c);
  const dx=((b.z-a.z)*(c.y-a.y)-(c.z-a.z)*(b.y-a.y))/k;
  const dy=((c.z-a.z)*(b.x-a.x)-(b.z-a.z)*(c.x-a.x))/k;
  return {pieces:holes.length?partition(ring,holes,dx,dy):[{ring}],holes,
    cap:{a,dx,dy,h,regions:[{ring,holes}]}};
}

// Planar Boolean boundaries. Split at every intersection (including partial
// collinear overlaps). For each directed segment, retain it only when the
// solid on the left differs from the solid on the right. No raster tolerance
// or sampling of the interior is used. Refuse touching/branched contours.
function combineContours(left,right,op,height){
  const occupied=(regions,p)=>regions.some(({ring,holes})=>inside(p,ring)&&!holes.some(h=>inside(p,h)));
  const combine=(a,b)=>op==='Union'?a||b:op==='Intersection'?a&&b:a&&!b;
  function edges(regions){
    const output=[];
    for(const {ring,holes} of regions)for(const loop of [ring,...holes.map(h=>[...h].reverse())]){
      for(let i=0;i<loop.length;i++){
        const a=loop[i],b=loop[(i+1)%loop.length];
        output.push({a,b,x:b.x-a.x,y:b.y-a.y,len:dist(a,b),cuts:[0,1]});
      }
    }
    return output;
  }
  const first=edges(left),second=edges(right);
  requireShape(first.length+second.length<=1200,'roof Boolean complexity');
  let cuts=0;
  function cut(edge,t){
    if(t*edge.len>epsilon&&(1-t)*edge.len>epsilon){
      requireShape(++cuts<=4800,'too many roof intersections');
      edge.cuts.push(t);
    }
  }
  const param=(e,p)=>((p.x-e.a.x)*e.x+(p.y-e.a.y)*e.y)/(e.len*e.len);
  for(const a of first)for(const b of second){
    const d=a.x*b.y-a.y*b.x;
    if(Math.abs(d)<=1e-10*a.len*b.len){
      for(const p of [a.a,a.b])if(onEdge(b.a,b.b,p))cut(b,param(b,p));
      for(const p of [b.a,b.b])if(onEdge(a.a,a.b,p))cut(a,param(a,p));
      continue;
    }
    const x=b.a.x-a.a.x,y=b.a.y-a.a.y;
    const t=(x*b.y-y*b.x)/d,u=(x*a.y-y*a.x)/d;
    if(t>=-epsilon/a.len&&t<=1+epsilon/a.len&&u>=-epsilon/b.len&&u<=1+epsilon/b.len){
      cut(a,t);cut(b,u);
    }
  }
  const points=[],ids=new Map(),next=new Map();
  function id(p){
    const key=Math.round(p.x/epsilon)+'/'+Math.round(p.y/epsilon);
    if(!ids.has(key)){ids.set(key,points.length);points.push({...p,z:height(p)});}
    return ids.get(key);
  }
  function trace(edges,other,regions,reversed){
    for(const e of edges){
      const at=t=>({x:e.a.x+t*e.x,y:e.a.y+t*e.y});
      e.cuts.sort((a,b)=>a-b);
      for(let i=1;i<e.cuts.length;i++){
        const a=e.cuts[i-1],b=e.cuts[i];
        if((b-a)*e.len<=epsilon)continue;
        const mid=at((a+b)/2);
        const shared=other.find(f=>onEdge(f.a,f.b,mid));
        const left=shared?(shared.x*e.x+shared.y*e.y)>0:occupied(regions,mid);
        const right=shared?!left:left;
        const keepLeft=reversed?combine(left,true):combine(true,left);
        const keepRight=reversed?combine(right,false):combine(false,right);
        if(keepLeft===keepRight)continue;
        const start=id(at(keepLeft?a:b)),end=id(at(keepLeft?b:a));
        requireShape(start!==end&&(!next.has(start)||next.get(start)===end),'ambiguous Boolean boundary');
        next.set(start,end);
      }
    }
  }
  trace(first,second,right,false);trace(second,first,left,true);
  const loops=boundaryLoops(next,points),regions=[],holes=[];
  for(const loop of loops){
    if(signedArea(loop)>0)regions.push({ring:outline(loop),holes:[]});
    else holes.push(outline(loop.reverse()));
  }
  for(const hole of holes){
    const owner=regions.filter(r=>inside(hole[0],r.ring))
      .sort((a,b)=>signedArea(a.ring)-signedArea(b.ring))[0];
    requireShape(owner,'uncontained roof void');
    owner.holes.push(hole);
  }
  requireShape(regions.length,'empty roof solid');
  return regions;
}

const regionArea=regions=>regions.reduce((n,r)=>n+signedArea(r.ring)-
  r.holes.reduce((s,h)=>s+signedArea(h),0),0);

// Project parallel through-cutters along the actual slab normal. A vertical
// shaft can also cut through a pitched roof when both shaft ends clear the
// full slab. Blind cuts, crossed skins and steps need a true 3D intersection.
function combineSolids(left,right,op,budget,compound=false){
  const u=left.cap,v=right.cap;
  requireShape(u&&v,'solid cuts require measured extrusion profiles');
  requireShape(++budget.operations<=64,'too many roof solid operations');
  const {a,dx,dy,h}=u,z=p=>a.z+dx*(p.x-a.x)+dy*(p.y-a.y);
  const nz=1/Math.hypot(dx,dy,1),delta=(v.a.z-z(v.a))*nz;
  const parallel=Math.hypot(dx-v.dx,dy-v.dy)<1e-8;
  const aligned=parallel&&Math.abs(delta)<epsilon&&Math.abs(h-v.h)<epsilon;
  let offset=0,top=0,depth=h;
  if(op==='Union'){
    requireShape(aligned&&!u.verticalCuts&&!v.verticalCuts,'overlap at different roof elevations');
  }else if(op==='Intersection'&&parallel){
    requireShape(!u.verticalCuts&&!v.verticalCuts,'mixed cutter directions');
    // Intersect the two depth intervals along their common unit normal.
    // Compute the contour on the first cap, then lower it to the lesser top.
    top=Math.min(0,delta);
    depth=top-Math.max(-h,delta-v.h);
    requireShape(depth>epsilon,'no overlap in roof elevation');
    offset=delta*nz;
  }else if(parallel&&delta>=-epsilon&&v.h-delta>=h-epsilon){
    requireShape(!u.verticalCuts&&!v.verticalCuts,'mixed cutter directions');
    offset=delta*nz;
  }else if(Math.hypot(v.dx,v.dy)<1e-8){
    const zs=u.regions.flatMap(r=>r.ring.map(z));
    requireShape(v.a.z>=Math.max(...zs)-epsilon&&v.a.z-v.h<=Math.min(...zs)-h*nz+epsilon,
      'partial-depth roof cut');
  }else if(op==='Intersection'&&Math.hypot(dx,dy)<1e-8){
    return combineSolids(right,left,op,budget);
  }else throw Error('unsupported intersecting roof axes');
  const project=ring=>ring.map(p=>({x:p.x+offset*dx,y:p.y+offset*dy}));
  const clip=v.regions.map(r=>({ring:project(r.ring),holes:r.holes.map(project)}));
  const regions=combineContours(u.regions,clip,op,z);
  const A=regionArea(u.regions),B=regionArea(clip),C=regionArea(regions);
  const tol=Math.max(epsilon,(A+B)*1e-8);
  requireShape(C>tol,'empty roof result');
  if(op==='Difference')requireShape(C<A-tol&&C>=A-B-tol,'missing through-cut');
  if(op==='Intersection')requireShape(C<=Math.min(A,B)+tol,'inconsistent roof intersection');
  if(op==='Union')requireShape(C>=Math.max(A,B)-tol&&C<=A+B+tol&&
    !(compound&&Math.abs(C-A)<tol&&Math.abs(C-B)<tol),'duplicate or inconsistent roof solids');
  if(top!==0)for(const region of regions)for(const ring of [region.ring,...region.holes]){
    for(const p of ring){p.x-=dx*top*nz;p.y-=dy*top*nz;p.z+=top*nz;}
  }
  const pieces=regions.flatMap(({ring,holes})=>holes.length?partition(ring,holes,dx,dy):[{ring}]);
  budget.boolean=true;
  return {pieces,holes:regions.flatMap(r=>r.holes),
    cap:{...u,a:regions[0].ring[0],h:depth,regions,verticalCuts:u.verticalCuts||!parallel}};
}

function unionSolids(solids,budget,compound){
  const output=[];
  const coincides=(a,b)=>a.every(p=>b.some((q,i)=>onEdge(q,b[(i+1)%b.length],p)));
  const overlaps=(a,b)=>overlap(a,b)||overlap(b,a)||(coincides(a,b)&&coincides(b,a));
  for(let solid of solids){
    for(let i=output.length-1;i>=0;i--){
      if(output[i].pieces.some(a=>solid.pieces.some(b=>overlaps(a.ring,b.ring)))){
        solid=combineSolids(output[i],solid,'Union',budget,compound);
        output.splice(i,1);
      }
    }
    output.push(solid);
  }
  return output;
}

function roofPlanes(entity,model,budget) {
  const place=transform(entity);
  const prop=name=>entity.property_set?.properties?.find(p=>p.name===name)?.value?.value;
  const extrusion=entity.extrusion,override=extrusion?.profile_override;
  const nvoids=override?.ArbitraryWithVoids?.voids?.length??override?.IndexedPolyCurveWithVoids?.voids?.length;
  const count=prop('ProfileVoidCount')??nvoids;
  requireShape(count==null||(Number.isInteger(count)&&count>=0&&count<=32&&(nvoids==null||nvoids===count)),
    'unconfirmed roof openings');
  const index=entity.representation_map_index;
  let body=entity.solid_shape;
  if(index!=null){
    const map=model.representation_maps?.[index];
    requireShape(!body&&map?.shape&&(!map.origin_feet||map.origin_feet.every(x=>x===0)),'ambiguous mapped roof origin');
    body=map.shape;
  }
  if(!body){
    // An unresolved record box can have exactly the same plan dimensions
    // as a pitched roof. Accept a flat record only when the full height
    // equals the material build-up and its actual profile was resolved.
    const layers=model.material_layer_sets?.[entity.material_layer_set_index]?.layers,h=extrusion?.height_feet;
    requireShape(override&&prop('ProfileResolved')===true&&Array.isArray(layers)&&layers.length>0&&
      layers.every(l=>finite(l.thickness_feet)&&l.thickness_feet>=0)&&finite(h)&&h>0&&
      Math.abs(h-layers.reduce((sum,l)=>sum+l.thickness_feet,0))<epsilon,'missing measured roof surfaces');
    body={ExtrudedArea:extrusion};
  }
  let nodes=0,corners=0;
  function visit(shape,level){
    requireShape(level<=8&&++nodes<=160,'roof solid complexity');
    if(shape?.Compound){
      requireShape(Array.isArray(shape.Compound)&&shape.Compound.length>0,'empty compound roof');
      return unionSolids(shape.Compound.flatMap(child=>visit(child,level+1)),budget,true);
    }
    const op=shape?.BooleanResult;
    if(op){
      requireShape(['Union','Difference','Intersection'].includes(op.op),'unknown solid operation');
      const a=visit(op.operand_a,level+1),b=visit(op.operand_b,level+1);
      if(op.op==='Union')return unionSolids([...a,...b],budget,false);
      const merge=parts=>parts.reduce((x,y)=>combineSolids(x,y,'Union',budget));
      return [combineSolids(merge(a),merge(b),op.op,budget)];
    }
    const mesh=shape?.FacetedBrep||shape?.TriangulatedFaceSet,ext=shape?.ExtrudedArea;
    let result;
    if(mesh){
      budget.remaining-=(mesh.triangles?.length||0)+(mesh.vertices_feet?.length||0);
      requireShape(budget.remaining>=0,'roof complexity limit');
      result=meshPlanes(mesh,place,level?0:(count??0));
    }else{
      const profile=ext?.profile_override||(level&&ext&&{Rectangle:ext});
      const solid=shape?.PlacedExtrusion||(profile&&{profile,
        origin_feet:[0,0,0],axis:[0,0,1],ref_direction:[1,0,0],depth_feet:ext.height_feet});
      requireShape(solid,'missing measured roof surfaces');
      result=extrusionPlanes(solid,place,budget);
    }
    corners+=result.pieces.reduce((sum,p)=>sum+p.ring.length,0);
    requireShape(corners<=4800,'roof complexity limit');
    return [result];
  }
  const results=visit(body,0),pieces=results.flatMap(r=>r.pieces),holes=results.flatMap(r=>r.holes);
  requireShape(pieces.length<=100&&holes.length<=32,'roof complexity limit');
  requireShape(count==null||holes.length===count,'missing or unmatched roof openings');
  return {pieces,holes};
}

const onBoundary=(ring,p)=>ring.some((a,i)=>{
  const b=ring[(i+1)%ring.length];
  if(!onEdge(a,b,p))return false;
  const ratio=dist(a,p)/dist(a,b);
  return Math.abs(a.z+ratio*(b.z-a.z)-p.z)<epsilon;
});

function roofFaces(entity,model,source,budget){
  const {pieces,holes}=roofPlanes(entity,model,budget);
  return markOpenings(pieces,holes,{source});
}
function markOpenings(pieces,holes,base){
  const faces=pieces.map(piece=>({...base,points:piece.ring}));
  if(!holes.length)return faces;
  const split=splitRoofEdges(faces),joins=[];
  let flashing=0;
  for(const [n,face] of split.entries()){
    const outer=pieces[n].outer;
    face.edgeKinds=face.points.map((a,i)=>{
      const b=face.points[(i+1)%face.points.length];
      const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2};
      if(holes.some(h=>onBoundary(h,mid))){flashing+=dist(a,b);return 'void';}
      if(!outer||onBoundary(outer,mid))return '';
      // Both halves of a partition seam must exist. Never treat a
      // projected cut across a void as a real exposed roof edge.
      const match=joins.findIndex(pair=>dist(a,pair.b)<epsilon&&dist(b,pair.a)<epsilon&&
        Math.abs(a.z-pair.b.z)<epsilon&&Math.abs(b.z-pair.a.z)<epsilon);
      if(match===-1)joins.push({a,b});else joins.splice(match,1);
      return 'join';
    });
  }
  requireShape(joins.length===0,'unmatched partition cuts');
  const perimeter=holes.reduce((sum,h)=>sum+h.reduce((n,a,i)=>n+dist(a,h[(i+1)%h.length]),0),0);
  requireShape(Math.abs(perimeter-flashing)<Math.max(.0001,perimeter*1e-6),'incomplete opening perimeter');
  return split;
}

// Grouped roofs can own slab children through either an aggregate record or
// a body-pieces map. Each piece keeps its own project placement, never the
// parent's record box. Never import a slab identified as a floor.
function roofElements(model){
  const items=model.entities||[],owners=new Set(),children=new Set();
  const include=(owner,indices)=>{
    if(items[owner]?.ifc_type!=='IFCROOF'||!Array.isArray(indices))return;
    for(const i of indices){
      if(i===owner||!Number.isInteger(i))continue;
      const e=items[i];
      if(e?.ifc_type==='IFCROOF'||(e?.ifc_type==='IFCSLAB'&&['ROOF','NOTDEFINED',undefined].includes(e.predefined_type))){
        owners.add(owner);children.add(i);
      }
    }
  };
  for(const item of items)if(item?.kind==='Aggregate')include(item.whole,item.parts);
  if(model.body_pieces instanceof Map)for(const [owner,parts] of model.body_pieces)include(owner,parts);
  return items.filter((item,i)=>item&&!(owners.has(i)&&!item.solid_shape&&item.representation_map_index==null&&!item.extrusion?.profile_override)&&
    (children.has(i)||item.ifc_type==='IFCROOF'||(item.ifc_type==='IFCSLAB'&&item.predefined_type==='ROOF')));
}

export function revitRoofs(model) {
  const faces=[],notes=[];
  const budget={remaining:160000,curved:false,operations:0,boolean:false};
  let skipped=0,seen=0,openings=false,facets=false,curved=false,boolean=false;
  for(const e of roofElements(model)) {
    const source='Revit roof '+(/^\d{1,20}$/.test(e.type_guid)?e.type_guid:'#'+(seen+1));
    seen++;
    try{
      requireShape(seen<=100&&budget.remaining>=0,'roof complexity limit');
      budget.curved=false;budget.boolean=false;
      const recovered=roofFaces(e,model,source,budget);
      requireShape(faces.length+recovered.length<=100,'too many roof planes');
      curved||=budget.curved;
      boolean||=budget.boolean;
      const penetrated=recovered.some(face=>face.edgeKinds?.includes('void'));
      openings||=penetrated;
      facets||=(!penetrated&&recovered.length>8)||recovered.some(f=>f.points.length>40);
      faces.push(...recovered);
    }catch(error){
      skipped++;
      if(skipped<=4)notes.push(source+' needs review ('+error.message+'). Its planes were omitted.');
    }
  }
  if(skipped>4)notes.push((skipped-4)+' additional roofs were omitted. Check all roof sections.');
  if(!seen)notes.push('No roof elements were identified in this Revit model.');
  if(openings)notes.push('Roof openings excluded using measured contours. Check flashing, panel runs and joints between split sections.');
  if(facets)notes.push('Complex roof surfaces use the measured planar facets. Verify curved sections and seams before ordering.');
  if(curved)notes.push('Curved roof outlines use straight segments within 1/32 inch of the arc. Verify curved trim and panel cuts.');
  if(boolean)notes.push('Roof solids combined from measured profiles. Verify the cut boundaries and flashing before ordering.');
  try{return {faces:splitRoofEdges(faces),notes,partial:skipped>0||openings||facets||curved||boolean};}
  catch{
    notes.push('Too many roof junctions to align safely. Check unsplit boundaries before building.');
    return {faces,notes,partial:true};
  }
}

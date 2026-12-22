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

function meshPlanes(mesh,place) {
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
  const result=[];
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
    const start=next.keys().next().value,loop=[];
    let u=start;
    do{
      requireShape(next.has(u),'open roof edges');
      loop.push(p[u]);const last=u;u=next.get(u);next.delete(last);
    }while(u!==start);
    requireShape(!next.size,'roof voids or multiple loops');
    const ring=outline(loop);
    requireShape(Math.abs(signedArea(ring)-area)<Math.max(.001,area*1e-5),'inconsistent projected area');
    corners+=ring.length;
    requireShape(corners<=1200,'too many roof corners');
    const [a,b,c]=seed.edges.map(edge=>p[edge.u]);
    const witness={x:(a.x+b.x+c.x)/3,y:(a.y+b.y+c.y)/3};
    for(const other of result)requireShape(!(inside(witness,other.ring)||inside(other.witness,ring)||
      overlap(ring,other.ring)||overlap(other.ring,ring)),'overlapping roof surfaces');
    result.push({ring,witness});
    requireShape(result.length<=100,'too many roof planes');
  }
  return result.map(item=>item.ring);
}

function roofPlanes(entity,model) {
  const place=transform(entity);
  const prop=name=>entity.property_set?.properties?.find(p=>p.name===name)?.value?.value;
  requireShape(!(prop('ProfileVoidCount')>0),'roof openings or shaft voids');
  const body=entity.solid_shape;
  const mesh=body?.FacetedBrep||body?.TriangulatedFaceSet;
  if(mesh)return meshPlanes(mesh,place);
  // An unresolved record box can have exactly the same plan dimensions
  // as a pitched roof. Accept a flat extrusion only with independent
  // confirmation that the full height is the material build-up.
  const extrusion=entity.extrusion,profile=extrusion?.profile_override?.ArbitraryClosed?.points;
  const layers=model.material_layer_sets?.[entity.material_layer_set_index]?.layers;
  const h=extrusion?.height_feet;
  requireShape(!body&&Array.isArray(profile)&&profile.length<=1200&&prop('ProfileResolved')===true&&
    Array.isArray(layers)&&layers.length>0&&layers.every(l=>finite(l.thickness_feet)&&l.thickness_feet>=0)&&
    finite(h)&&h>0&&Math.abs(h-layers.reduce((sum,l)=>sum+l.thickness_feet,0))<epsilon,'missing measured roof surfaces');
  const points=profile.map(([x,y])=>place([x,y,h]));
  if(points.length>1&&dist(points[0],points.at(-1))<epsilon)points.pop();
  if(signedArea(points)<0)points.reverse();
  return [outline(points)];
}

export function revitRoofs(model) {
  const faces=[],notes=[];
  let skipped=0,seen=0,remaining=160000;
  for(const e of model.entities||[]) {
    if(e?.ifc_type!=='IFCROOF'&&!(e?.ifc_type==='IFCSLAB'&&e.predefined_type==='ROOF'))continue;
    const source='Revit roof '+(/^\d{1,20}$/.test(e.type_guid)?e.type_guid:'#'+(seen+1));
    seen++;
    try{
      const mesh=e.solid_shape?.FacetedBrep||e.solid_shape?.TriangulatedFaceSet;
      remaining-=(mesh?.triangles?.length||0)+(mesh?.vertices_feet?.length||0);
      requireShape(seen<=100&&remaining>=0,'roof complexity limit');
      const rings=roofPlanes(e,model);
      requireShape(faces.length+rings.length<=100,'too many roof planes');
      for(const points of rings)faces.push({points,source});
    }catch(error){
      skipped++;
      if(skipped<=4)notes.push(source+' needs review ('+error.message+'). Its planes were omitted.');
    }
  }
  if(skipped>4)notes.push((skipped-4)+' additional roofs were omitted. Check all roof sections.');
  if(!seen)notes.push('No roof elements were identified in this Revit model.');
  return {faces,notes,partial:skipped>0};
}

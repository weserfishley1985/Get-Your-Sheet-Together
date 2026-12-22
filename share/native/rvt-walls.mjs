// One straight centerline is only meaningful for a single proven wall band.
// Work in local feet and apply the entity placement once, after measurement.
const eps=1e-5;
const good=v=>Number.isFinite(v)&&Math.abs(v)<1e7;
const vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(good);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const minus=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const normal=u=>[-u[1],u[0]];
const length=u=>Math.hypot(...u);
const unit=u=>u.map(x=>x/length(u));
const edges=p=>p.map((a,i)=>[a,p[(i+1)%p.length]]);
const prop=(e,k)=>e.property_set?.properties?.find(p=>p.name===k)?.value?.value;
const area=p=>Math.abs(edges(p).reduce((s,[a,b])=>s+cross(a,b),0))*.5;
const span=a=>[Math.min(...a),Math.max(...a)];
function polygon(pts){
  if(!Array.isArray(pts)||pts.length<3||pts.length>512||!pts.every(p=>vec(p,2)))return;
  if(length(minus(pts[0],pts.at(-1)))<eps)pts=pts.slice(0,-1);
  if(pts.length<3||area(pts)<eps)return;
  const sides=edges(pts);
  for(const [i,[a,b]] of sides.entries()){
    const u=minus(b,a);
    if(length(u)<eps)return;
    for(let j=i+2;j<sides.length;j++){
      if(!i&&j===sides.length-1)continue;
      const [c,d]=sides[j],v=minus(d,c);
      if(cross(u,minus(c,a))*cross(u,minus(d,a))<=0&&
         cross(v,minus(a,c))*cross(v,minus(b,c))<=0&&
         [0,1].every(k=>Math.max(a[k],b[k])>=Math.min(c[k],d[k])&&Math.max(c[k],d[k])>=Math.min(a[k],b[k])))return;
    }
  }
  return pts;
}
function indexed(ring){
  const {points,segments}=ring||{};
  if(!Array.isArray(points)||!Array.isArray(segments)||segments.length>512)return;
  const loop=[];
  for(const [i,s] of segments.entries()){
    const a=s?.Line;
    if(!Array.isArray(a)||a.length!==2||!a.every(Number.isInteger)||a[1]!==segments[(i+1)%segments.length]?.Line?.[0])return;
    loop.push(points[a[0]]);
  }
  return polygon(loop);
}
function loops(profile){
  const r=profile?.Rectangle;
  if(r){
    const x=r.width_feet/2,y=r.depth_feet/2;
    if(!good(x)||!good(y)||x<=0||y<=0)return;
    return [[[-x,-y],[x,-y],[x,y],[-x,y]]];
  }
  const path=profile?.ArbitraryClosed||profile?.ArbitraryWithVoids;
  const poly=profile?.IndexedPolyCurveWithVoids;
  const holes=path?.voids||poly?.voids||[];
  if(!Array.isArray(holes)||holes.length>64)return;
  const rings=path?[path.points,...holes].map(polygon):[poly?.outer||profile?.IndexedPolyCurve,...holes].map(indexed);
  if(rings.every(Boolean)&&rings.reduce((s,p)=>s+p.length,0)<=2048)return rings;
}

// A layered Revit join can have many little returns at the two ends. Confirm
// two opposing, continuous, parallel faces over the actual run. A concave
// footprint with a return in the middle is not a single wall.
function plan(points,base,height,layered=false){
  const sides=edges(points);
  const longest=sides.reduce((a,b)=>length(minus(...b))>length(minus(...a))?b:a);
  const u=unit(minus(longest[1],longest[0])),v=normal(u);
  const [l,h]=span(points.map(p=>dot(p,u))),[a,b]=span(points.map(p=>dot(p,v)));
  const thickness=b-a;
  // Interior studs can project into the much thicker exterior layer stack.
  // Keep this longer tolerance specific to native compound-layer joins.
  const endZone=Math.min((h-l)*.4,(layered?2:1)*thickness)+eps;
  for(const side of [a,b]){
    const intervals=sides.filter(edge=>edge.every(p=>Math.abs(dot(p,v)-side)<eps))
      .map(edge=>span(edge.map(p=>dot(p,u)))).sort((a,b)=>a[0]-b[0]);
    if(!intervals.length)return;
    let extent=intervals[0][0];
    if(extent-l>endZone)return;
    for(const [x,y] of intervals){
      if(x>extent+eps)return;
      extent=y;
    }
    if(h-extent>endZone)return;
  }
  if(points.some(p=>dot(p,u)>l+endZone&&dot(p,u)<h-endZone&&
      Math.min(dot(p,v)-a,b-dot(p,v))>eps))return;
  return {u,l,h,offset:(a+b)/2,thickness,base,height};
}

function elevation(rings,u,offset,thickness){
  // The vertical side has been measured in (station, elevation). Require a
  // continuous base and full-height ends. Pitched tops are marked for review.
  const [outer,...holes]=rings;
  const [l,h]=span(outer.map(p=>p[0])),[base,top]=span(outer.map(p=>p[1]));
  if(![l,h].every(x=>outer.some(p=>Math.abs(x-p[0])<eps&&Math.abs(p[1]-base)<eps)))return;
  const cuts=[];
  let variable=Math.abs(area(outer)-(h-l)*(top-base))>eps;
  for(const hole of holes){
    const [a,b]=span(hole.map(p=>p[0])),[lo,hi]=span(hole.map(p=>p[1]));
    if(a<=l||b>=h||lo<=base||hi>=top||Math.abs(area(hole)-(b-a)*(hi-lo))>eps){variable=true;continue;}
    cuts.push({station:(a+b-l-h)/2,sill:lo-base,width:b-a,height:hi-lo});
  }
  return {u,l,h,offset,thickness,base,height:top-base,cuts,variable};
}

function extruded({origin_feet:o,axis:a,ref_direction:r,depth_feet:d,profile}){
  if(!vec(o,3)||!vec(a,3)||!vec(r,3)||!good(d)||d<=0||Math.abs(length(a)-1)>eps||
      Math.abs(length(r)-1)>eps||Math.abs(dot(a,r)+a[2]*r[2])>eps)return;
  const paths=loops(profile);
  if(!paths)return;
  const s=[a[1]*r[2]-a[2]*r[1],a[2]*r[0]-a[0]*r[2],cross(a,r)];
  const points=paths.map(loop=>loop.map(([x,y])=>o.map((n,k)=>n+x*r[k]+y*s[k])));
  if(Math.hypot(a[0],a[1])<eps&&paths.length===1)return plan(points[0],o[2]+Math.min(0,a[2]*d),d);
  if(Math.abs(a[2])>eps)return;
  const u=unit([-a[1],a[0]]);
  return elevation(points.map(loop=>loop.map(p=>[dot(p,u),p[2]])),u,dot(o,normal(u))-d/2,d);
}

// Recover an elevation only when the saved mesh has two matching opposite
// skins. Check every edge for closure and every side loop on both skins.
// A display outline, one open face or a point cloud is insufficient.
function meshWall(mesh){
  const {vertices_feet:vertices,triangles}=mesh;
  if(!Array.isArray(vertices)||!Array.isArray(triangles)||vertices.length>24000||
     triangles.length>16000||triangles.length<8||!vertices.every(v=>vec(v,3)))return;
  const unique=[],ids=new Map(),refs=vertices.map(p=>{
    const k=p.map(x=>Math.round(x*1e6)).join('/');
    if(!ids.has(k)){ids.set(k,unique.length);unique.push(p);}
    return ids.get(k);
  });
  const facets=[],counts=new Map();
  let u,max=0;
  for(const tri of triangles){
    if(!Array.isArray(tri)||tri.length!==3||!tri.every(i=>Number.isInteger(i)&&i>=0&&i<vertices.length))return;
    const indices=tri.map(i=>refs[i]);
    if(new Set(indices).size!==3)return;
    const [a,b,c]=indices.map(i=>unique[i]);
    const e=minus(b,a),f=minus(c,a),dz=b[2]-a[2],fz=c[2]-a[2];
    const run=[e[0]*fz-f[0]*dz,e[1]*fz-f[1]*dz];
    if(length(run)>max&&Math.abs(cross(e,f))<=eps*length(run)){max=length(run);u=unit(run);}
    for(const [i,j] of edges(indices)){
      const k=Math.min(i,j)*24000+Math.max(i,j);
      counts.set(k,(counts.get(k)||0)+1);
    }
    facets.push(indices);
  }
  if(!u||Array.from(counts.values()).some(n=>n!==2))return;
  const v=normal(u),dist=unique.map(p=>dot(p,v)),[a,b]=span(dist);
  if(b-a<.01||b-a>6||dist.some(d=>Math.min(d-a,b-d)>eps))return;
  const pts=unique.map(p=>[dot(p,u),p[2]]);
  const outline=new Map();
  for(const plane of [a,b]){
    const exposed=new Map();
    for(const tri of facets){
      if(tri.some(i=>Math.abs(dist[i]-plane)>eps))continue;
      for(const [i,j] of edges(tri)){
        const key=Math.min(i,j)*24000+Math.max(i,j);
        if(!exposed.delete(key))exposed.set(key,[i,j]);
      }
    }
    if(exposed.size<3||exposed.size>1024)return;
    for(const [i,j] of exposed.values()){
      const key=[i,j].map(k=>pts[k].map(v=>Math.round(v*1e5)).join('/')).sort().join('|');
      if(plane===a)outline.set(key,[i,j]);
      else if(!outline.has(key))return;
    }
    if(outline.size!==exposed.size)return;
  }
  const neighbors=new Map();
  for(const [i,j] of outline.values()){
    for(const [from,to] of [[i,j],[j,i]]){
      if(!neighbors.has(from))neighbors.set(from,[]);
      neighbors.get(from).push(to);
    }
  }
  const rings=[];
  while(neighbors.size){
    const first=neighbors.keys().next().value;
    let i=first,prev=-1;
    const loop=[];
    do{
      const n=neighbors.get(i);
      if(!n||n.length!==2)return;
      loop.push(pts[i]);neighbors.delete(i);
      [prev,i]=[i,n[0]===prev?n[1]:n[0]];
    }while(i!==first);
    const poly=polygon(loop);
    if(!poly||rings.length>=64)return;
    rings.push(poly);
  }
  rings.sort((a,b)=>area(b)-area(a));
  return elevation(rings,u,(a+b)/2,b-a);
}

// A circular wall band has concentric, counter-running sides and radial
// end caps. Work from the measured center radius. Chords are for review.
// Do not turn an arbitrary curved wall outline into a single flat wall.
function circleThrough([a,b,c]){
  if(![a,b,c].every(p=>vec(p,2)))return;
  const u=minus(b,a),v=minus(c,a),d=2*cross(u,v);
  if(Math.abs(d)<eps)return;
  const center=[a[0]+(dot(u,u)*v[1]-dot(v,v)*u[1])/d,a[1]+(u[0]*dot(v,v)-v[0]*dot(u,u))/d];
  const radius=length(minus(a,center)),angle=p=>Math.atan2(p[1]-center[1],p[0]-center[0]);
  const start=angle(a),turn=Math.sign(d),sweep=turn*((turn*(angle(c)-start)+2*Math.PI)%(2*Math.PI));
  if(![...center,radius,sweep].every(good)||radius<eps||Math.abs(sweep)<eps)return;
  return {center,radius,start,sweep};
}
function band(profile){
  if(profile?.CircleHollow){
    const {radius_feet:r,wall_thickness_feet:t}=profile.CircleHollow;
    if(good(r)&&good(t)&&r>t)return {center:[0,0],radius:r-t/2,start:0,sweep:2*Math.PI,thickness:t};
    return;
  }
  const {points,segments}=profile?.IndexedPolyCurve||{};
  if(!Array.isArray(points)||points.length>512||!Array.isArray(segments)||segments.length!==4)return;
  const i=segments.findIndex(s=>s?.Arc);
  if(i<0)return;
  const order=segments.slice(i).concat(segments.slice(0,i));
  const ids=order.map((s,k)=>k%2?s?.Line:s?.Arc);
  if(!ids.every((v,k)=>Array.isArray(v)&&v.length===(k%2?2:3)&&v.every(n=>Number.isInteger(n)&&vec(points[n],2))&&
    v.at(-1)===ids[(k+1)%4]?.[0]))return;
  const [a,b]=[ids[0],ids[2]].map(path=>circleThrough(path.map(n=>points[n])));
  if(!a||!b||length(minus(a.center,b.center))>eps||Math.abs(a.sweep+b.sweep)>1e-6)return;
  const t=Math.abs(a.radius-b.radius);
  if(ids.some((p,k)=>k%2&&Math.abs(length(minus(points[p[0]],points[p[1]]))-t)>eps))return;
  return {...a,radius:(a.radius+b.radius)/2,thickness:t};
}
function arcWall(solid,placement){
  const {origin_feet:o,axis:a,ref_direction:d,depth_feet:h,profile}=solid;
  const arc=band(profile);
  if(!arc||!vec(o,3)||!vec(a,3)||!vec(d,3)||!good(h)||h<1||
    Math.hypot(a[0],a[1],d[2])>eps||Math.abs(Math.abs(a[2])-1)>eps||Math.abs(length(d)-1)>eps)return;
  const [x,y,z,r]=placement,{center,radius,start,sweep,thickness}=arc;
  if(thickness<.01||thickness>6||radius<=thickness/2)return;
  const n=Math.ceil(Math.abs(sweep)/Math.min(Math.PI/12,2*Math.acos(1-Math.min(1,1/(96*radius)))));
  if(!good(n)||n<1||n>240||radius*Math.abs(sweep)/n<.25)return;
  const wallCurve=[];
  for(let i=0;i<=n;i++){
    const t=start+sweep*i/n,u=center[0]+radius*Math.cos(t),v=(center[1]+radius*Math.sin(t))*a[2];
    const px=o[0]+u*d[0]-v*d[1],py=o[1]+u*d[1]+v*d[0];
    wallCurve.push({x:x+px*Math.cos(r)-py*Math.sin(r),y:y+px*Math.sin(r)+py*Math.cos(r),
      z:z+o[2]+Math.min(0,a[2]*h)});
  }
  return {wallCurve,measured:true,extrusion:{height_feet:h,depth_feet:thickness}};
}

function measure(e,model){
  const [x,y,z]=e.location_feet||[],r=e.rotation_radians??0;
  if(![x,y,z,r].every(good))return;
  let shape=e.solid_shape,wall;
  if(e.representation_map_index!=null){
    const map=model?.representation_maps?.[e.representation_map_index];
    if(shape||!map?.shape||map.origin_feet&&(!vec(map.origin_feet,3)||map.origin_feet.some(x=>x!==0)))return;
    shape=map.shape;
  }
  const mesh=shape?.TriangulatedFaceSet||shape?.FacetedBrep;
  if(mesh)wall=meshWall(mesh);
  else if(shape?.PlacedExtrusion){
    const curve=arcWall(shape.PlacedExtrusion,[x,y,z,r]);
    if(curve)return curve;
    wall=extruded(shape.PlacedExtrusion);
  }
  else{
    const ext=shape?.ExtrudedArea||(!shape&&e.extrusion);
    if(!ext?.profile_override||(!shape&&prop(e,'ProfileResolved')!==true))return;
    const curve=arcWall({origin_feet:[0,0,0],axis:[0,0,1],ref_direction:[1,0,0],
      depth_feet:ext.height_feet,profile:ext.profile_override},[x,y,z,r]);
    if(curve)return curve;
    const paths=loops(ext.profile_override);
    if(paths?.length===1)wall=plan(paths[0],0,ext.height_feet,
      prop(e,'BodySource')==='partition_wall_centreline_layer_joins');
  }
  if(!wall)return;
  const {u,l,h,base,height,offset,thickness,cuts,variable}=wall;
  if(![...u,l,h,base,height,offset,thickness].every(good)||height<1||thickness<.01||
     thickness>6||h-l<.25||h-l<2*thickness)return;
  const v=normal(u),px=u[0]*(l+h)/2+v[0]*offset,py=u[1]*(l+h)/2+v[1]*offset;
  return {location_feet:[x+px*Math.cos(r)-py*Math.sin(r),y+px*Math.sin(r)+py*Math.cos(r),z+base],
    rotation_radians:r+Math.atan2(u[1],u[0]),measured:true,
    ...(variable?{wallVariable:true}:{}),...(cuts?.length?{wallCuts:cuts}:{}),
    extrusion:{width_feet:h-l,depth_feet:thickness,height_feet:height}};
}

export function measuredWall(e,model){
  if(!['IFCWALL','IFCWALLSTANDARDCASE','IFCCURTAINWALL'].includes(e?.ifc_type))return;
  if(!e.solid_shape&&e.representation_map_index==null&&!e.extrusion?.profile_override)return;
  return measure(e,model)||{wallUnsupported:true};
}

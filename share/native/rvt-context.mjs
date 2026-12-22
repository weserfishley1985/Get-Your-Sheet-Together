// Plan-view reference geometry is kept separate from metal takeoff inputs.
// Coordinates are native feet. Nothing here is promoted to roofing.
const finite=a=>a.every(x=>Number.isFinite(x)&&Math.abs(x)<1e7);
const prop=(e,k)=>e.property_set?.properties?.find(p=>p.name===k)?.value?.value;
const diff=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const placed=(x,y,z,a)=>p=>({x:x+p[0]*Math.cos(a)-p[1]*Math.sin(a),
  y:y+p[0]*Math.sin(a)+p[1]*Math.cos(a),z:z+(p[2]||0)});
const closed=points=>points.concat(points[0]);
const key=p=>Math.round(p.x*1e5)+','+Math.round(p.y*1e5);

// Project only actual display triangles. Cancel shared top edges, keeping
// both outside and interior boundaries without bridging gaps in the mesh.
function meshEdges(mesh,point,add){
  const vertices=mesh.vertices_feet,triangles=mesh.triangles;
  if(!Array.isArray(vertices)||!Array.isArray(triangles)||vertices.length>50000||triangles.length>40000)return;
  const mapped=vertices.map(v=>Array.isArray(v)&&v.length>=3&&finite(v)?point(v):null);
  const edges=new Map();
  for(const tri of triangles){
    if(!Array.isArray(tri)||tri.length!==3)continue;
    const pts=tri.map(i=>mapped[i]);
    if(pts.some(p=>!p)||diff(...pts)<1e-7)continue;
    for(let i=0;i<3;i++){
      const a=pts[i],b=pts[(i+1)%3],u=key(a),v=key(b);
      if(u===v)continue;
      if(!edges.delete(v+'|'+u))edges.set(u+'|'+v,[a,b]);
    }
  }
  for(const e of edges.values())add(e);
}

function profileOf(e){
  const override=e.extrusion?.profile_override;
  return override?.ArbitraryWithVoids||override?.ArbitraryClosed;
}

// Vertical runs project to a point on plan. Show the section at the
// extrusion origin when its native dimensions and orientation are known.
function section(solid,point,add){
  const {origin_feet:o,ref_direction:r,profile}=solid;
  if(!r||!finite(r)||Math.abs(r[2])>.00001||Math.abs(Math.hypot(...r)-1)>.00001)return;
  const rect=profile?.Rectangle,radius=profile?.Circle?.radius_feet;
  let loop;
  if(rect&&finite([rect.width_feet,rect.depth_feet])&&rect.width_feet>0&&rect.depth_feet>0){
    const x=rect.width_feet/2,y=rect.depth_feet/2;
    loop=[[-x,-y],[x,-y],[x,y],[-x,y]];
  }else if(finite([radius])&&radius>0){
    loop=Array.from({length:32},(_,i)=>[radius*Math.cos(i*Math.PI/16),radius*Math.sin(i*Math.PI/16)]);
  }else return;
  add(closed(loop.map(([x,y])=>point([o[0]+x*r[0]-y*r[1],o[1]+x*r[1]+y*r[0],o[2]]))));
}
const extras=new Map([['IFCDUCTFITTING','Duct fitting'],['IFCPIPEFITTING','Pipe fitting'],
  ['IFCFLOWTERMINAL','Fixture'],['IFCFURNITURE','Furniture'],['IFCSPACE','Room'],
  ['IFCBUILDINGELEMENTPROXY','Other mesh'],['IFCRAILING','Railing'],['IFCBEAM','Beam'],
  ['IFCCOLUMN','Column'],['IFCSTAIR','Stair'],['IFCSTAIRFLIGHT','Stair flight'],
  ['IFCMEMBER','Frame'],['IFCCURTAINWALL','Curtain wall']]);

export function readContext(model){
  const paths=[],landmarks=[],counts={},limits={points:60000,triangles:280000};
  const ceilings=[],terminals=[];
  let truncated=false;
  const mark=(tag,p)=>{
    if(landmarks.length<128&&finite([p.x,p.y,p.z]))landmarks.push({...p,tag});
  };
  const floors=(model.building_storeys||[]).filter(e=>Number.isFinite(e.elevation_feet)&&e.name)
    .slice(0,120).map(e=>({name:String(e.name).trim().toLowerCase(),z:e.elevation_feet}));
  for(const e of model.entities){
    const t=e?.ifc_type;
    if(!t||!Array.isArray(e.location_feet))continue;
    const [x,y,z]=e.location_feet,a=e.rotation_radians??0;
    if(!finite([x,y,z,a]))continue;
    const point=placed(x,y,z,a);
    if(t==='IFCSPACE'||t==='IFCCOLUMN'||t==='IFCGRID'){
      const id=t==='IFCSPACE'?prop(e,'RoomNumber'):prop(e,'Mark');
      if(id!=null&&String(id).trim()&&String(id).length<80)mark(t+'-'+String(id).trim().toLowerCase(),{x,y,z});
    }
    const kind=t==='IFCCOVERING'&&e.predefined_type==='CEILING'?'Ceiling':
      t==='IFCSLAB'&&e.predefined_type==='FLOOR'?'Floor':
      t==='IFCPLATE'&&e.predefined_type==='CURTAIN_PANEL'?'Glazing':
      t==='IFCPIPESEGMENT'?'Pipe':t==='IFCDUCTSEGMENT'?'Duct':
      t==='IFCAIRTERMINAL'?'Air terminal':
      ['IFCDOOR','IFCWINDOW'].includes(t)?'Opening':extras.get(t);
    if(!kind)continue;
    const start=paths.length;
    const add=points=>{
      if(points.length<2||points.length>limits.points||paths.length>=24000){truncated=true;return;}
      if(!points.every(p=>finite([p.x,p.y,p.z])))return;
      limits.points-=points.length;
      paths.push({layer:kind,points});
    };
    const profile=profileOf(e);
    if(profile&&prop(e,'ProfileResolved')===true){
      const loops=[profile.points,...(profile.voids||[]).slice(0,40)];
      for(const loop of loops){
        if(!Array.isArray(loop)||loop.length<3||loop.length>1200||!loop.every(p=>Array.isArray(p)&&p.length>=2&&finite(p)))continue;
        const points=loop.map(point);
        add(closed(points));
        if(loop===profile.points&&kind==='Ceiling'&&loops.length===1&&ceilings.length<150)ceilings.push(points);
      }
    }else if(kind==='Duct'||kind==='Pipe'){
      const solid=e.solid_shape?.PlacedExtrusion;
      if(solid){
        const {origin_feet:o,axis:v,depth_feet:d}=solid;
        if(o?.length===3&&v?.length===3&&finite([...o,...v,d])&&d>0&&Math.abs(Math.hypot(...v)-1)<.001){
          const p=point(o),q=point(o.map((n,i)=>n+v[i]*d));
          if(Math.hypot(p.x-q.x,p.y-q.y)>.001)add([p,q]);
          else section(solid,point,add);
        }
      }
    }
    if(kind==='Air terminal'&&terminals.length<500)terminals.push({x,y,z});
    if(paths.length===start){
      const map=model.representation_maps?.[e.representation_map_index];
      const shape=e.solid_shape||(!map?.origin_feet?.some(x=>x!==0)&&map?.shape);
      const mesh=shape?.TriangulatedFaceSet||shape?.FacetedBrep;
      if(mesh){
        const count=mesh.triangles?.length||0;
        if(count>limits.triangles)truncated=true;
        else{limits.triangles-=count;meshEdges(mesh,point,add);}
      }
    }
    if(paths.length>start)counts[kind]=(counts[kind]||0)+1;
    if(limits.points<=0||paths.length>=24000){truncated=true;break;}
  }
  return {paths,landmarks,counts,truncated,floors,ceilings,terminals};
}

// A wall's extrusion extents can be axis-aligned even when the actual wall
// is rotated. Use a proven constant-width profile or a local placed solid.
export function measuredWall(e){
  if(!['IFCWALL','IFCWALLSTANDARDCASE','IFCCURTAINWALL'].includes(e.ifc_type))return;
  const [x,y,z]=e.location_feet||[],r=e.rotation_radians??0;
  if(!finite([x,y,z,r]))return;
  const place=placed(x,y,z,r);
  const body=e.solid_shape?.PlacedExtrusion;
  let pts,height,base;
  if(body){
    const {origin_feet:o,axis,ref_direction:d,depth_feet:h}=body;
    const rect=body.profile?.Rectangle;
    if(!rect||o?.length!==3||axis?.length!==3||d?.length!==3||
       !finite([...o,...axis,...d,h,rect.width_feet,rect.depth_feet])||
       Math.hypot(axis[0],axis[1],d[2])>1e-6||Math.abs(Math.abs(axis[2])-1)>1e-6||
       Math.abs(Math.hypot(...d)-1)>1e-6)return;
    const u=rect.width_feet/2,v=rect.depth_feet/2;
    pts=[[-u,-v],[u,-v],[u,v],[-u,v]].map(([a,b])=>place([o[0]+a*d[0]-b*d[1],o[1]+a*d[1]+b*d[0],o[2]]));
    base=z+o[2]+Math.min(0,axis[2]*h);height=h;
  }else{
    const profile=profileOf(e);
    if(prop(e,'ProfileResolved')!==true||profile?.voids?.length||!Array.isArray(profile?.points))return;
    if(profile.points.length<4||profile.points.length>5||!profile.points.every(p=>p.length===2&&finite(p)))return;
    pts=profile.points.map(place);
    if(pts.length===5&&key(pts[4])===key(pts[0]))pts.pop();
    base=z;height=e.extrusion?.height_feet;
  }
  if(pts.length!==4||!finite([base,height])||height<1)return;
  const dx=pts.map((p,i)=>pts[(i+1)%4].x-p.x),dy=pts.map((p,i)=>pts[(i+1)%4].y-p.y);
  const lengths=dx.map((a,i)=>Math.hypot(a,dy[i]));
  if(Math.abs(dx[0]*dx[1]+dy[0]*dy[1])>.00001*lengths[0]*lengths[1]||
     Math.hypot(dx[0]+dx[2],dy[0]+dy[2],dx[1]+dx[3],dy[1]+dy[3])>.001)return;
  const i=lengths[0]>lengths[1]?0:1;
  if(lengths[i]<.25||lengths[1-i]<.01||lengths[1-i]>6||lengths[i]<2*lengths[1-i])return;
  return {location_feet:[(pts[0].x+pts[2].x)/2,(pts[0].y+pts[2].y)/2,base],
    rotation_radians:Math.atan2(dy[i],dx[i]),measured:true,
    extrusion:{width_feet:lengths[i],depth_feet:lengths[1-i],height_feet:height}};
}

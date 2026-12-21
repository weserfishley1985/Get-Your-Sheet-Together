import {roofEdgeKey, FT, area, clipX, distance, planeData} from './geometry.mjs';
import {getWalls, validateOpening} from './walls.mjs';
import {getPanelProfile} from './panel-catalog.mjs';
import {panelSection, triangulatePanelFace} from './panel-surfaces.mjs';

const inch=FT/12;
const swap=p=>({x:p.y,y:p.x});
const range=(poly,lo,hi)=>clipX(clipX(poly,lo,true),hi,false);
function panelLift(settings,surface){
 const profile=getPanelProfile(settings?.profileId,surface);
 const section=profile?panelSection(profile,settings.width,settings.panStyle):[];
 return .004+inch*section.reduce((highest,p)=>Math.max(highest,p[1]),0);
}
function winding(points){
 const a=points[0];
 return Math.sign(points.reduce((sum,p,i)=>{
  const q=points[(i+1)%points.length];
  return sum+(p.x-a.x)*(q.y-a.y)-(q.x-a.x)*(p.y-a.y);
 },0));
}
// Clip a band to its roof face. Width is measured perpendicular to the 3D run, on the slope.
export function roofEdgeBand(data,triangles,a,b,nx,ny,width,lift,faceId){
 const len=distance(a,b),tx=(b.x-a.x)/len,ty=(b.y-a.y)/len;
 const rise=(dx,dy)=>data.height({x:a.x+dx,y:a.y+dy})-data.height(a);
 const gt=rise(tx,ty),gn=rise(nx,ny);
 const skew=gt*gn/(1+gt*gt),span=width*Math.sqrt((1+gt*gt)/(1+gt*gt+gn*gn));
 const local=data.points.map(v=>{
  const x=v.x-a.x,y=v.y-a.y,t=x*nx+y*ny;
  return {x:x*tx+y*ty+skew*t,y:t};
 });
 const surfaces=[];
 for(const tri of triangles){
  const strip=range(range(tri.map(i=>local[i]),0,len).map(swap),0,span);
  if(strip.length<3||area(strip)<1e-10)continue;
  const points=strip.map(({x:t,y:s})=>{
   const u=s-skew*t,x=a.x+tx*u+nx*t,y=a.y+ty*u+ny*t;
   return {x,y,z:data.height({x,y})+lift};
  });
  surfaces.push({faceId,points,stations:strip.map(p=>p.y/len)});
 }
 return surfaces;
}
function ridgeWing(owner,a,b,wing,lift){
 const {data,index,face}=owner,p=data.points[index],q=data.points[(index+1)%data.points.length];
 const edge=distance(p,q),sign=winding(data.points);
 const nx=-sign*(q.y-p.y)/edge,ny=sign*(q.x-p.x)/edge;
 if(data.height({x:a.x+nx,y:a.y+ny})-data.height(a)>=-1e-8)return null;
 const surfaces=roofEdgeBand(data,triangulatePanelFace(data.points),a,b,nx,ny,wing,lift,face.id);
 return {nx,ny,surfaces};
}
function addCaps(state,settings,parts,warnings){
 // A scanned dormer or height step can have independent edit handles even
 // when its ridge is shared. The importer labels that ridge on one side
 // only. Keep edit groups intact and look up its physical mate for trim.
 const seams=new Map(),physical=new Map();
 for(const face of state.faces){
  const data=planeData(face,state.origin);
  face.points.forEach((p,index)=>{
   const q=face.points[(index+1)%face.points.length];
   const key=roofEdgeKey(p,q,face),line=roofEdgeKey(p,q);
   const side={face,index,data,type:face.edges[index],line,p,q};
   if(!seams.has(key))seams.set(key,[]);
   if(!physical.has(line))physical.set(line,[]);
   seams.get(key).push(side);
   physical.get(line).push(side);
  });
 }
 const clearance=panelLift(state.settings,'roof');
 const same=(a,b)=>a.lat===b.lat&&a.lng===b.lng;
 for(const group of seams.values()){
  if(!group.some(o=>o.type==='Ridge'))continue;
  let owners=group;
  if(group.length===1){
   const side=group[0],pair=physical.get(side.line);
   // Unlike the rounded edit key, require exactly coincident vertices.
   // Never connect a nearby edge, a third owner or a different trim type.
   if(pair.length===2){
    const mate=pair[0]===side?pair[1]:pair[0];
    if(mate.face.id!==side.face.id&&mate.type==='Unlabeled'&&
       (mate.face.independent||side.face.independent)&&
       ((same(side.p,mate.q)&&same(side.q,mate.p))||(same(side.p,mate.p)&&same(side.q,mate.q)))){
     owners=[side,mate];
    }
   }
  }
  const detail=owners.map(o=>o.face.name+' edge '+(o.index+1)).join(' / ');
  if(owners.length!==2||owners[0].face.id===owners[1].face.id||owners.some(o=>o.type!=='Ridge'&&o.type!=='Unlabeled')){
   warnings.push(detail+' needs two adjoining ridge sides.');continue;
  }
  const [u,v]=owners,a=u.data.points[u.index],b=u.data.points[(u.index+1)%u.data.points.length];
  if([a,b].some(p=>Math.abs(u.data.height(p)-v.data.height(p))>.001)){
   warnings.push(detail+' has different roof heights. Solve the ridge before adding its cap.');continue;
  }
  const lift=clearance*Math.max(...owners.map(o=>Math.hypot(1,o.face.pitch/12)));
  const wings=owners.map(owner=>ridgeWing(owner,a,b,settings.ridgeWing*inch,lift));
  if(wings.some(w=>!w?.surfaces.length)||wings[0].nx*wings[1].nx+wings[0].ny*wings[1].ny>-.999){
   warnings.push(detail+' needs two opposing roof planes sloping away from the ridge.');continue;
  }
  parts.push({kind:'Ridge cap',detail,a,b,axis:[a,b].map(p=>({...p,z:u.data.height(p)+lift})),faceIds:owners.map(o=>o.face.id),
   length:Math.hypot(distance(a,b),u.data.height(a)-u.data.height(b))/FT,surfaces:wings.flatMap(w=>w.surfaces)});
 }
}
// Group adjacent rectangular windows in wall feet. Keep the original openings
// unchanged. The 1e-6 ft tolerance matches validateOpening at touching edges.
function casingFrames(wall,casing){
 const eps=1e-6,banks=[],order=new Map(wall.openings.map((o,i)=>[o,i]));
 const level=o=>o.kind==='Window'&&(o.endHeight===undefined||o.height===o.endHeight);
 for(const o of wall.openings.filter(o=>o.kind!=='Infill').sort((a,b)=>a.offset-b.offset)){
  const bank=level(o)&&banks.find(b=>{
   const first=b.members[0],gap=o.offset-b.right;
   return level(first)&&gap>=-eps&&gap<2*casing-eps&&
    Math.abs(first.sill-o.sill)<=eps&&Math.abs(first.height-o.height)<=eps;
  });
  if(bank){
   bank.members.push(o);
   bank.order=Math.min(bank.order,order.get(o));
   bank.right=o.offset+o.width;
  }else banks.push({members:[o],order:order.get(o),left:o.offset,right:o.offset+o.width});
 }
 for(const b of banks){b.x0=b.left-casing;b.x1=b.right+casing;}
 // A small step in sill or head needs two distinct frames. Keep both
 // elevations and meet midway only where the facing jambs can be trimmed.
 for(const a of banks)for(const b of banks){
  const u=a.members[0],v=b.members[0],gap=b.left-a.right;
  if(!level(u)||!level(v)||gap<casing-eps||gap>=2*casing-eps||
   Math.abs(u.sill-v.sill)>casing+eps||Math.abs(u.sill+u.height-v.sill-v.height)>casing+eps||
   Math.min(u.sill+u.height,v.sill+v.height)<=Math.max(u.sill,v.sill))continue;
  a.x1=b.x0=a.right+gap/2;
 }
 // Preserve the input order of existing runs, including doors.
 return banks.sort((a,b)=>a.order-b.order).map(b=>{
  const o=b.members[0],sill=o.kind==='Window'?casing:0;
  const frame={wallId:wall.id,offset:b.x0,width:b.x1-b.x0,
   sill:o.sill-sill,height:Math.max(o.height,o.endHeight??o.height)+casing+sill};
  return {...b,frame};
 });
}
function addCasing(state,settings,parts,warnings){
 const casing=settings.casingWidth/12,orientation=new Map();
 const buildings=state.building?.parts||(state.building?.footprint?[state.building]:[]);
 buildings.forEach((part,i)=>{
  const sign=winding(part.footprint.map(p=>({x:p.lng,y:p.lat})));
  part.footprint.forEach((_,j)=>orientation.set((part.id||'building-'+i)+':'+j,sign));
 });
 for(const wall of getWalls(state)){
  const clearance=panelLift(wall.panelSettings||state.wallPanels,'wall');
  const len=wall.widthFeet*FT,ux=(wall.b.x-wall.a.x)/len,uy=(wall.b.y-wall.a.y)/len,sign=orientation.get(wall.id)||1;
  const point=(station,height)=>({x:wall.a.x+ux*station*FT+sign*uy*clearance,y:wall.a.y+uy*station*FT-sign*ux*clearance,z:height*FT});
  const banks=casingFrames(wall,casing),frames=banks.map(b=>b.frame);
  banks.forEach(({members,left,right,x0,x1,frame},i)=>{
   const o=members[0],bottom=o.sill,top=bottom+o.height;
   const name=wall.name+' / '+(members.length>1?members.length+' windows':o.kind)+' at '+Math.round(left*100)/100+' ft';
   if(o.endHeight!==undefined&&o.endHeight!==o.height){
    warnings.push(name+' has a sloping head. Measure casing separately for this opening.');
    return;
   }
   try{
    for(const m of members)validateOpening(wall,m);
    validateOpening(wall,frame,frames.filter((_,j)=>i!==j));
   }catch{warnings.push(name+' needs more casing clearance to the wall boundary or an adjoining opening.');return;}
   function add(label,a,b,z0,z1){
    const points=[point(a,z0),point(b,z0),point(b,z1),point(a,z1)];
    const jamb=label.endsWith('jamb'),mid=(z0+z1)/2;
    const axis=jamb?[point((a+b)/2,z0),point((a+b)/2,z1)]:[point(a,mid),point(b,mid)];
    const fitted=jamb&&Math.abs(b-a-casing)>1e-6?Number(((b-a)*12).toFixed(3))+'″ face · ':'';
    parts.push({kind:'Opening casing',detail:fitted+name+' · '+label,wallId:wall.id,openingId:o.id,
     ...(members.length>1?{openingIds:members.map(w=>w.id)}:{}),length:jamb?o.height:b-a,axis,
     surfaces:[{wallId:wall.id,points,stations:jamb?[0,0,1,1]:[0,1,1,0]}]});
   }
   add('Left jamb',x0,left,bottom,top);
   add('Right jamb',right,x1,bottom,top);
   add('Head',x0,x1,top,top+casing);
   if(o.kind==='Window')add('Sill',x0,x1,bottom-casing,bottom);
   for(let j=1;j<members.length;j++){
    const a=members[j-1].offset+members[j-1].width,b=members[j].offset;
    // No center strip for touching units. No strip exceeds the selected face width.
    if(b-a<=1e-6)continue;
    if(b-a<=casing+1e-6)add('Center '+j+' jamb',a,b,bottom,top);
    else{
     add('Center '+j+' left jamb',a,(a+b)/2,bottom,top);
     add('Center '+j+' right jamb',(a+b)/2,b,bottom,top);
    }
   }
  });
 }
}
export function buildingTrimParts(state,settings){
 const parts=[],warnings=[];
 if(settings.ridgeCap)addCaps(state,settings,parts,warnings);
 if(settings.casing)addCasing(state,settings,parts,warnings);
 return {parts,warnings};
}

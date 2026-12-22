import {FT,unproject} from './geometry.mjs';
import {createProjectState,parseProject} from './project.mjs';
import {getWalls,validateOpening} from './walls.mjs';

const round=n=>Number(n.toFixed(3));
const pointKey=p=>[p.x,p.y,p.z].map(v=>Math.round(v*1000)).join(',');
const edgeKey=(a,b)=>[pointKey(a),pointKey(b)].sort().join('|');

// Recover z = gx*x + gy*y + c from a planar top skin. The planner stores
// the low-edge elevation and the compass direction of decreasing height.
function slopes(faces){
  const byEdge=new Map();
  const planes=faces.map(({points,source},index)=>{
    let nx=0,ny=0,nz=0;
    const o=points[0];
    for(let i=1;i<points.length-1;i++){
      const a=points[i],b=points[i+1];
      nx+=(a.y-o.y)*(b.z-o.z)-(a.z-o.z)*(b.y-o.y);
      ny+=(a.z-o.z)*(b.x-o.x)-(a.x-o.x)*(b.z-o.z);
      nz+=(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
    }
    if(!(nz>.001))throw Error('Check roof surface orientation and area.');
    const gx=-nx/nz,gy=-ny/nz,k=Math.hypot(gx,gy);
    if(!Number.isFinite(k)||k>2.000001||points.some(p=>Math.abs(p.z-o.z-gx*(p.x-o.x)-gy*(p.y-o.y))>.01))
      throw Error('A roof surface exceeds the slope limit or is not planar.');
    const pitch=k<1e-6?0:Math.min(24,k*12),eave=Math.min(...points.map(p=>p.z));
    const bearing=pitch?(Math.atan2(-gx,-gy)*180/Math.PI+360)%360:0;
    const edges=points.map((p,i)=>{
      const q=points[(i+1)%points.length],key=edgeKey(p,q);
      if(!byEdge.has(key))byEdge.set(key,[]);
      const inward=(p.y-q.y)*gx+(q.x-p.x)*gy;
      byEdge.get(key).push({index,i,inward,level:Math.abs(p.z-q.z)<.01});
      return !pitch?'Unlabeled':Math.abs(p.z-q.z)>.01?'Rake':inward>0?'Eave':'Flashing';
    });
    return {points,source,pitch,eave,bearing:bearing>=359.999999?0:bearing,edges};
  });
  for(const sides of byEdge.values()){
    if(sides.length<2)continue;
    const key=sides.every(s=>s.inward<-.0001)?(sides.every(s=>s.level)?'Ridge':'Hip'):
      sides.every(s=>s.inward>.0001)?'Valley':'Unlabeled';
    for(const {index,i} of sides)planes[index].edges[i]=key;
  }
  return planes;
}

function envelope(ring){
  const x=ring.map(p=>p.x),y=ring.map(p=>p.y);
  const w=Math.min(...x),s=Math.min(...y),e=Math.max(...x),n=Math.max(...y);
  return {width:e-w,depth:n-s,cx:(w+e)/2,cy:(s+n)/2};
}

export function buildRevitProject(current,review,center,newId){
  if(!review.newProject||current.faces.length||current.building||current.walls?.length)throw Error('Open the Revit model in a new project.');
  const {ring,faces,height}=review.revit;
  const {cx,cy}=envelope(ring);
  const geo=p=>unproject({x:(p.x-cx)*FT,y:(p.y-cy)*FT},center);
  const candidate=structuredClone(current);
  candidate.origin={lat:center.lat,lng:center.lng};
  candidate.faces=faces.map((f,i)=>({
    id:newId(),name:'Roof '+(i+1)+' · '+f.source,type:'Main roof',pitch:f.pitch,eave:f.eave,
    bearing:f.bearing,points:f.points.map(geo),edges:f.edges
  }));
  const part={id:newId(),name:review.name,wallHeight:height,footprint:ring.map(geo),
    roofFaceIds:candidate.faces.map(f=>f.id),stepped:true,
    planSource:{file:review.fileName,notes:review.notes.slice(0,60),openings:[]}};
  candidate.building={kind:'multi-gable',parts:[part]};
  candidate.wallOpenings=review.openings.map(({wallIndex,kind,width,height,sill,offset,source})=>{
    const id=newId();
    part.planSource.openings.push({id,detail:source});
    return {id,kind,width,height,sill,offset,wallId:part.id+':'+wallIndex};
  });
  return parseProject(candidate);
}

export function analyzeRevit(packet,filename){
  const {ring,height,faces,year}=packet;
  const notes=packet.notes.slice();
  const name=filename.replace(/\.rvt$/i,'').replace(/[\x00-\x1f]/g,' ').trim().slice(0,46)||'Revit project';
  const values={name},openings=[];
  const review=reason=>({reason,newProject:true,ready:null,values,openings,notes:[reason,...notes]});
  if(!ring)return review('The Revit walls do not form one confirmed exterior. Review the model-space preview and supply the missing measurements.'+
    (faces.length?'':' No roof surfaces were found.'));
  const {width,depth}=envelope(ring);
  if(ring.length===4&&ring.every((p,i)=>{
    const q=ring[(i+1)%4];
    return Math.abs(i%2?p.x-q.x:p.y-q.y)<.001;
  })){
    Object.assign(values,{width,depth,wallHeight:height});
    for(const o of packet.openings.slice(0,200))openings.push({...o,side:['South','East','North','West'][o.wallIndex]});
  }
  if(!faces.length)return review('No measured roof surfaces were available. Check the Revit exterior, roof shape, pitch and direction before building.');
  try{
    const roofs=slopes(faces);
    const draft={newProject:true,automatic:true,name,fileName:filename,openings:[],notes:[],
      revit:{ring,height,faces:roofs,reviewOnly:packet.reviewOnly}};
    const initial=createProjectState(),center={lat:0,lng:0};
    const preview=buildRevitProject(initial,draft,center,()=>crypto.randomUUID());
    const walls=getWalls(preview),placed=[];
    let omitted=0;
    for(const row of packet.openings){
      const wall=walls[row.wallIndex];
      if(!wall||placed.length>=200){omitted++;continue;}
      const instance={...row,wallId:wall.id};
      try{validateOpening(wall,instance,placed);placed.push(instance);draft.openings.push(row);}
      catch{omitted++;}
    }
    const incomplete=walls.filter(w=>w.profile?.needsReview).length;
    if(omitted)notes.unshift(omitted+' openings overlap or do not fit and were omitted.');
    if(incomplete)notes.unshift(incomplete+' wall tops could not be fitted to the roof. Check wall quantities.');
    if(omitted||incomplete)draft.revit.reviewOnly=true;
    const count=(kind,label)=>{
      const n=placed.filter(o=>o.kind===kind).length;
      return n+' '+label+(n===1?'':'s');
    };
    const pitch=[...new Set(roofs.map(f=>round(f.pitch)+'/12'))].join(', ');
    draft.notes=['Automatic draft · '+roofs.length+' roof plane'+(roofs.length===1?'':'s')+' · '+ring.length+' walls · '+
      count('Window','window')+' · '+count('Door','door')+' · '+count('Garage door','garage door'),
      draft.revit.reviewOnly?'Partial or experimental import. Review all omissions and dimensions before building.':
        'Check wall centerlines, rough openings, roof build-up and materials before ordering.',
      'Revit '+(year||'')+' · '+round(width)+' × '+round(depth)+' ft wall bounds · pitch '+pitch,
      ...notes,'Panel profiles and finishes use planner defaults. Check the native material specifications and exclude nonmetal surfaces.',
      ...roofs.map((f,i)=>f.source+' · Plane '+(i+1)+' · '+round(f.pitch)+'/12 · low edge '+round(f.eave)+' ft')].slice(0,60);
    buildRevitProject(initial,draft,center,()=>crypto.randomUUID());
    return {ready:draft,newProject:true,values,openings,notes:draft.notes};
  }catch(error){return review('Review the native geometry. '+error.message);}
}

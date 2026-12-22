import {analyzeRevit} from './revit-project.mjs';

// All coordinates are in drawing feet. Build cycles from actual vertices,
// including end points landing on a longer segment, never from a bounding box.
const key=p=>[p.x,p.y].map(x=>Math.round(x*10000)).join('/');
const cross=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
const dist=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
const area=r=>r.reduce((s,p,i)=>s+cross(r[0],p,r[(i+1)%r.length]),0)/2;
function requireFit(ok){if(!ok)throw Error('Check the DWG wall and roof layers, pitch, eaves and line joins.');}
function graph(groups){
  const nodes=new Map(),edges=[];
  function node(p){
    const k=key(p);
    if(!nodes.has(k))nodes.set(k,{x:p.x,y:p.y,links:new Map()});
    return nodes.get(k);
  }
  for(const [type,paths] of Object.entries(groups))for(const path of paths)for(let i=1;i<path.length;i++){
    const a=node(path[i-1]),b=node(path[i]);
    if(a!==b)edges.push({a,b,type});
    requireFit(edges.length<=900);
  }
  for(const {a,b,type} of edges){
    const length=dist(a,b),at=p=>((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/length;
    const points=[...nodes.values()].filter(p=>Math.abs(cross(a,b,p))<=length*.0001&&at(p)>=-.0001&&at(p)<=length+.0001)
      .sort((p,q)=>at(p)-at(q));
    for(let i=1;i<points.length;i++){
      const u=points[i-1],v=points[i];
      requireFit(!u.links.has(v)||u.links.get(v)===type);
      u.links.set(v,type);v.links.set(u,type);
    }
  }
  for(const p of nodes.values()){
    requireFit(p.links.size>=2&&p.links.size<=16);
    p.order=[...p.links.keys()].sort((a,b)=>Math.atan2(a.y-p.y,a.x-p.x)-Math.atan2(b.y-p.y,b.x-p.x));
    p.seen=new Set();
  }
  const faces=[],outer=[];
  for(const p of nodes.values())for(const next of p.order){
    if(p.seen.has(next))continue;
    let a=p,b=next;
    const ring=[];
    do{
      requireFit(!a.seen.has(b)&&ring.length<300);
      a.seen.add(b);ring.push(a);
      [a,b]=[b,b.order[(b.order.indexOf(a)+b.order.length-1)%b.order.length]];
    }while(a!==p||b!==next);
    requireFit(new Set(ring).size===ring.length&&Math.abs(area(ring))>.01);
    (area(ring)>0?faces:outer).push(ring);
  }
  requireFit(outer.length===1&&faces.length>0&&faces.length<=64);
  const boundary=outer[0];
  requireFit(boundary.every((p,i)=>p.links.get(boundary[(i+1)%boundary.length])==='edge'));
  return faces;
}

function perimeter(paths){
  const rings=graph({edge:paths});
  requireFit(rings.length===1);
  const ring=rings[0].filter((p,i,r)=>Math.abs(cross(r[(i+r.length-1)%r.length],p,r[(i+1)%r.length]))>.00001);
  requireFit(ring.length>=3);
  const first=ring.reduce((a,p)=>p.y<a.y-.0001||Math.abs(a.y-p.y)<.0001&&p.x<a.x?p:a);
  const i=ring.indexOf(first);
  return ring.slice(i).concat(ring.slice(0,i)).map(({x,y})=>({x,y}));
}

function fromEdges(roles,height,pitch){
  const {roof,ridge,hip,valley}=roles;
  requireFit(roof.length&&Number.isFinite(height)&&Number.isFinite(pitch));
  const cells=graph({edge:roof,ridge,hip,valley});
  if(!pitch&&cells.length===1)return [{source:'DWG flat outline',points:perimeter(roof).map(p=>({...p,z:height}))}];
  requireFit(pitch>0&&cells.length>1);
  const heights=new Map();
  return cells.map(ring=>{
    const segments=ring.map((p,i)=>{
      const q=ring[(i+1)%ring.length];
      return {p,q,type:p.links.get(q)};
    });
    // One common pitch and eave. A ridge must be level and high, a hip
    // or valley runs uphill, and adjoining faces must meet at the same Z.
    const options=[];
    for(const {p:a,q:b,type} of segments){
      if(type!=='edge')continue;
      const run=p=>cross(a,b,p)/dist(a,b);
      const u=(b.x-a.x)/dist(a,b),v=(b.y-a.y)/dist(a,b);
      if(ring.some(p=>run(p)<-.001))continue;
      const valid=segments.every(({p,q,type})=>{
        const diff=Math.abs(run(p)-run(q)),dot=u*(q.x-p.x)+v*(q.y-p.y);
        if(type==='ridge')return diff<.001&&run(p)>.01&&dot<0;
        if(type==='hip'||type==='valley')return diff>.001&&(type==='hip'?dot<0:dot>0);
        return Math.max(run(p),run(q))<.001||Math.abs(dot)<.001;
      });
      if(valid)options.push(ring.map(p=>height+Math.max(0,run(p))*pitch/12));
    }
    requireFit(options.length&&options.every(values=>values.every((z,i)=>Math.abs(z-options[0][i])<.001)));
    return {source:'DWG roof edges',points:ring.map((p,i)=>{
      const z=options[0][i];
      requireFit(!heights.has(p)||Math.abs(z-heights.get(p))<.001);
      heights.set(p,z);
      return {x:p.x,y:p.y,z};
    })};
  });
}

export function analyzeDwg(page,scan,filename){
  const {roles,faces,unsupported,reviewOnly}=page.dwg;
  const {values:v}=scan;
  const fallback=reason=>({...scan,newProject:true,ready:null,notes:[reason,...scan.notes],reason});
  if(page.dwg.meshFailed)return fallback('Review the projected mesh. The roof faces could not be validated.');
  if(scan.conflict)return fallback('Check conflicting dimensions in the DWG.');
  if(v.roofType==='flat'&&v.pitch==null)v.pitch=0;
  if(!faces.length&&(!roles.wall.length||v.width&&v.depth&&v.roofType&&!roles.valley.length&&roles.ridge.length<=1))return null;
  if(!faces.length&&!(roles.roof.length&&(roles.ridge.length||roles.hip.length||v.pitch===0)))return null;
  try{
    requireFit(!unsupported.includes('wall')&&(faces.length||!unsupported.length));
    const ring=perimeter(roles.wall);
    const measured=faces.length?faces.map(f=>({...f,points:area(f.points)>0?f.points:f.points.slice().reverse()})):
      fromEdges(roles,v.wallHeight,v.pitch);
    const notes=scan.notes.slice(),openings=[];
    for(const o of scan.openings){
      const matches=[];
      for(const [i,a] of ring.entries()){
        const b=ring[(i+1)%ring.length];
        const side=Math.abs(a.y-b.y)<.001?(a.x<b.x?'South':'North'):Math.abs(a.x-b.x)<.001?(a.y<b.y?'East':'West'):'';
        if(side&&o.side===side)matches.push(i);
      }
      if(matches.length===1&&[o.width,o.height,o.offset,o.sill].every(Number.isFinite))
        openings.push({...o,wallIndex:matches[0]});
    }
    const ambiguous=scan.openings.length>openings.length;
    if(ambiguous)notes.unshift('Some opening labels have multiple possible walls and were omitted.');
    const height=v.wallHeight??Math.min(...measured.flatMap(f=>f.points.map(p=>p.z)));
    requireFit(height>0&&height<=200);
    notes.unshift(faces.length?'Using native XYZ roof surfaces, with drawing Z = 0 as the wall base. Verify elevations.':
      'Roof planes follow the drawing network. Confirm the common pitch and eave height.');
    return analyzeRevit({cad:true,notes,faces:measured,ring,height,openings,
      reviewOnly:reviewOnly||ambiguous||unsupported.length>0||v.wallHeight==null},filename);
  }catch(e){return fallback(e.message);}
}

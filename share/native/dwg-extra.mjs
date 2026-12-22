// Additional model-space entities. Keep all loop validation in the native
// object plane, then let the common face path apply OCS, INSERTs and units.
const roof=/(^|[^A-Z])(?:ROOFS?|ROOFING|RF)(?:[^A-Z]|$)/i;
const wall=/(^|[^A-Z])(?:WALLS?|FOOTPRINT)(?:[^A-Z]|$)/i;
const check=b=>{if(!b)throw Error('Incomplete entity boundary.');};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const turn=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const pi=Math.PI;
const near=(a,b)=>dist(a,b)<1e-7;
const finite=p=>p&&[p.x,p.y,p.z??0].every(n=>Number.isFinite(n)&&Math.abs(n)<1e13);
function inside(p,ring){
  let value=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[j],b=ring[i];
    if((a.y>p.y)!==(b.y>p.y)&&p.x<a.x+(p.y-a.y)*(b.x-a.x)/(b.y-a.y))value=!value;
  }
  return value;
}
function validate(loops){
  const segments=[];
  for(const ring of loops){
    check(ring.length>=3&&ring.length<=300&&ring.every(finite));
    let area=0;
    for(const [i,p] of ring.entries()){
      const q=ring[(i+1)%ring.length];
      check(!near(p,q));area+=turn(ring[0],p,q);
      for(const [a,b] of segments){
        if(a===q||b===p)continue;
        if(Math.min(a.x,b.x)>Math.max(p.x,q.x)||Math.min(p.x,q.x)>Math.max(a.x,b.x)||
          Math.min(a.y,b.y)>Math.max(p.y,q.y)||Math.min(p.y,q.y)>Math.max(a.y,b.y))continue;
        check(turn(a,b,p)*turn(a,b,q)>0||turn(p,q,a)*turn(p,q,b)>0);
      }
      segments.push([p,q]);
    }
    check(Math.abs(area)>.0000001);
  }
}
function outlines(e,{type,feet,splinePoints}){
  const z=e.elevation?.z??e.elevation??0;
  let curved=false,budget=1600;
  const point=(x,y)=>({x,y,z});
  const drawArc=(c,u,r,a,sweep)=>{
    const radius=Math.hypot(u.x,u.y)*Math.max(1,r);
    check(Number.isFinite(radius)&&radius>0&&r>0&&Math.abs(sweep)<=2*pi+1e-6);
    curved=true;
    const step=Math.min(pi/12,2*Math.acos(1-Math.min(1,1/(384*radius*(feet||1)))));
    const n=Math.max(2,Math.ceil(Math.abs(sweep)/step));
    check(n<=300&&n<=budget);
    return Array.from({length:n+1},(_,i)=>{
      const t=a+sweep*i/n,b=Math.cos(t),d=r*Math.sin(t);
      return point(c.x+u.x*b-u.y*d,c.y+u.y*b+u.x*d);
    });
  };
  function poly(vertices){
    check(vertices?.length>=3&&vertices.length<=300);
    const points=[];
    for(let i=0;i<vertices.length;i++){
      const p=vertices[i],q=vertices[(i+1)%vertices.length];
      const k=p.bulge||0;
      check(finite(p)&&finite(q)&&Number.isFinite(k));
      if(Math.abs(k)<1e-10){points.push(point(p.x,p.y));continue;}
      const d=(1-k*k)/(4*k);
      const c=point((q.x+p.x)/2-d*(q.y-p.y),(q.y+p.y)/2+d*(q.x-p.x));
      const arc=drawArc(c,{x:p.x-c.x,y:p.y-c.y},1,0,4*Math.atan(k));
      points.push(...arc.slice(0,-1));check(points.length<=300);
    }
    return points;
  }
  const closed=ring=>{
    if(ring.length>1&&near(ring[0],ring.at(-1)))ring.pop();
    check((budget-=ring.length)>=0);
    return ring;
  };
  let loops;
  if(type==='LWPOLYLINE'){
    loops=[closed(poly(e.vertices.map(v=>({x:v.location.x,y:v.location.y,bulge:v.bulge}))))];
  }else{
    check(e.paths?.length&&e.paths.length<=40);
    loops=e.paths.map(path=>{
      check(!(path.flags&(8|32|64|128|256))&&path.edges?.length&&path.edges.length<=300);
      if(path.edges.length===1&&path.edges[0].type===0){
        const edge=path.edges[0];
        check(edge.isClosed&&edge.vertices.length<=300);
        return closed(poly(edge.vertices.map(v=>({x:v.x,y:v.y,bulge:v.z}))));
      }
      const result=[];
      for(const edge of path.edges){
        let parts;
        if(edge.type===1)parts=[edge.start,edge.end].map(p=>point(p.x,p.y));
        else if(edge.type===2||edge.type===3){
          const circle=edge.type===2;
          let sweep=edge.endAngle-edge.startAngle;
          if(edge.counterClockWise&&sweep<=0)sweep+=2*pi;
          if(!edge.counterClockWise&&sweep>=0)sweep-=2*pi;
          if(Math.abs(sweep)<1e-9)sweep=edge.counterClockWise?2*pi:-2*pi;
          parts=drawArc(edge.center,circle?{x:edge.radius,y:0}:edge.majorAxisEndPoint,
            circle?1:edge.minorToMajorRatio,edge.startAngle,sweep);
        }else{
          check(edge.type===4&&edge.controlPoints?.length>1&&edge.controlPoints.length<=200&&edge.knots?.length<=256);
          curved=true;parts=splinePoints(edge.toEntity(),point);
        }
        check(parts?.length>1);
        if(result.length){
          if(!near(result.at(-1),parts[0]))parts.reverse();
          check(near(result.at(-1),parts[0]));parts.shift();
        }
        result.push(...parts);check(result.length<=301);
      }
      check(near(result.at(-1),result[0]));
      return closed(result);
    });
  }
  validate(loops);
  return {loops,curved};
}

// Uncreased Catmull-Clark mesh. Each refinement uses the previous level
// exclusively. Preserve open boundaries with the cubic boundary mask.
function subdivide(mesh){
  const {subdivisionLevel:level}=mesh;
  check(Number.isInteger(level)&&level>0&&level<=4&&mesh.faces?.length&&mesh.vertices?.length<=12000&&
    mesh.faces.length<=4096&&!mesh.blendCrease&&mesh.edges.length<=25000&&mesh.edges.every(e=>!e.crease));
  let v=mesh.vertices,f=mesh.faces;
  const blend=(pairs)=>{
    const p={x:0,y:0,z:0};
    for(const [q,k] of pairs){p.x+=q.x*k;p.y+=q.y*k;p.z+=q.z*k;}
    return p;
  };
  const avg=list=>blend(list.map(p=>[p,1/list.length]));
  for(let step=0;step<level;step++){
    const edges=new Map(),incident=v.map(()=>[]),ends=v.map(()=>[]),centers=[];
    let count=0;
    const edgeKey=(a,b)=>a>b?b+'/'+a:a+'/'+b;
    for(const [j,face] of f.entries()){
      check(face.length>=3&&face.length<=64&&(count+=face.length)<=8192&&new Set(face).size===face.length);
      for(let i=0;i<face.length;i++){
        const a=face[i],b=face[(i+1)%face.length],k=edgeKey(a,b);
        check(Number.isInteger(a)&&finite(v[a]));
        if(!edges.has(k))edges.set(k,{a,b,faces:[]});
        const edge=edges.get(k);
        check(!edge.faces.length||edge.a===b&&edge.faces.length===1);
        edge.faces.push(j);incident[a].push(j);
      }
      centers.push(avg(face.map(i=>v[i])));
    }
    for(const e of edges.values()){
      e.mid=avg([v[e.a],v[e.b]]);
      ends[e.a].push(e);ends[e.b].push(e);
    }
    const next=v.map((p,i)=>{
      const boundary=ends[i].filter(e=>e.faces.length===1);
      if(!ends[i].length)return p;
      if(boundary.length){
        check(boundary.length===2);
        return blend([[p,.5],[boundary[0].mid,.25],[boundary[1].mid,.25]]);
      }
      const n=ends[i].length;
      check(n>=3&&incident[i].length===n);
      return blend([[p,(n-3)/n],[avg(incident[i].map(j=>centers[j])),1/n],[avg(ends[i].map(e=>e.mid)),2/n]]);
    });
    for(const e of edges.values()){
      e.index=next.length;
      next.push(e.faces.length===1?e.mid:avg([v[e.a],v[e.b],...e.faces.map(j=>centers[j])]));
    }
    const base=next.length;
    next.push(...centers);
    f=f.flatMap((ring,j)=>ring.map((a,i)=>[a,edges.get(edgeKey(a,ring[(i+1)%ring.length])).index,
      base+j,edges.get(edgeKey(a,ring[(i+ring.length-1)%ring.length])).index]));
    v=next;
  }
  return f.map(row=>row.map(i=>v[i]));
}
export function readExtraEntity(e,ctx){
  const {type,layer,dimension,transform,face,review,skip,addPath,notes,limit}=ctx;
  if(dimension)return false;
  const note=message=>{if(!notes.includes(message))notes.push(message);};
  const relevant=roof.test(layer)||wall.test(layer);
  if(type==='MLINE'){
    if(!e.vertices?.length||e.vertices.length>10000)throw limit();
    const points=e.vertices.map(({position:p})=>transform(p.x,p.y,p.z??0));
    if(e.flags&2)points.push(points[0]);
    addPath(layer,points);
    if(relevant){review();note('Multilines use the stored reference axis. Verify offsets to the exterior face.');}
    return true;
  }
  if(type==='MESH'&&e.subdivisionLevel){
    let quads;
    try{quads=subdivide(e);}catch{skip();review();return true;}
    review();
    note('Smooth mesh surfaces use sampled facets. Verify seams and cuts against the model.');
    for(const [a,b,c,d] of quads){face([a,b,c]);face([a,c,d]);}
    return true;
  }
  if(type==='LWPOLYLINE'){
    if(!relevant||!e.isClosed||e.thickness||e.vertices.length>300)return false;
    const lifted=e.elevation||e.normal?.x||e.normal?.y||transform(0,0,0).z;
    if(!lifted&&!e.vertices.some(v=>v.bulge))return false;
  }else if(type!=='HATCH')return false;
  let geometry;
  try{geometry=outlines(e,ctx);}catch{
    skip();if(relevant)review();return true;
  }
  const {loops,curved}=geometry;
  const path=ring=>{
    const points=ring.map(p=>transform(p.x,p.y,p.z));
    addPath(layer,[...points,points[0]]);
  };
  if(curved&&relevant){
    review();note('Curved boundary segments use sampled chords. Verify arc lengths, panel cuts and trim.');
  }
  if(type==='HATCH'&&relevant){
    note('Using closed hatch boundaries. Check the material and any islands against the drawing.');
    review();
  }
  if(!roof.test(layer)||!loops.some(r=>r.some(p=>Math.abs(transform(p.x,p.y,p.z).z)>1e-7))){
    for(const r of loops)path(r);
    if(loops.length>1&&relevant){skip();review();}
    return true;
  }
  if(loops.length>1&&e.style!==0){skip();review();return true;}
  // Odd containment is a void. Nested islands become separate faces.
  const depth=loops.map(r=>loops.filter(other=>r!==other&&inside(r[0],other)).length);
  for(const [i,r] of loops.entries())if(!(depth[i]%2)){
    face(r,true,loops.filter((q,j)=>depth[j]===depth[i]+1&&inside(q[0],r)));
  }
  return true;
}

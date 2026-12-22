// Read bounded ACIS planar topology already supplied by the DWG library.
// No modeler execution, tessellation, external lookups, or inferred extents.
const decoder=new TextDecoder('ascii');
const check=ok=>{if(!ok)throw Error('Unsupported solid topology');};
function sab(data){
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  let i=15,count=0;
  const byte=()=>view.getUint8(i++);
  const int=()=>view.getInt32((i+=4)-4,true);
  const real=()=>view.getFloat64((i+=8)-8,true);
  function str(len){
    check(len>=0&&len<=65536&&i+len<=data.length);
    i+=len;return decoder.decode(data.subarray(i-len,i));
  }
  const version=int();
  check(version>=700);
  i+=12;
  for(let j=0;j<3;j++){check(byte()===7);str(byte());}
  for(let j=0;j<3;j++){check(byte()===6);real();}
  const table=[];
  while(i<data.length){
    let type='',values=[];
    check(table.length<60000);
    for(;;){
      check(++count<=600000&&values.length<2048);
      const tag=byte();
      if(tag===17)break;
      if(tag===13||tag===14){
        type+=str(byte())+(tag===14?'-':'');
        if(type==='End-of-ASM-data'||type==='End-of-ACIS-data'||type==='End-of-ACIS-History-Section')return table;
        check(type.length<=256);
      }else if(tag===12)values.push('$'+int());
      else if(tag===4||tag===21)values.push(int());
      else if(tag===6||tag===23)values.push(real());
      else if(tag===7||tag===18)values.push(str(tag===7?byte():int()));
      else if(tag===19||tag===20)values.push(real(),real(),real());
      else if(tag===10||tag===11)values.push(tag===10?'reversed':'forward');
      else if(tag===15||tag===16)values.push(tag===15?'{':'}');
      else check(false);
    }
    table.push({type,values});
  }
  return table;
}

// SAT v700+ has the same topology, with record numbers optional. Only consume
// plain records. An unknown extension should never produce guessed vertices.
function sat(data){
  const text=decoder.decode(data);
  const header=/^\s{0,16}(\d{3,6})\b[^\r\n]*\r?\n[^\r\n]*\r?\n[^\r\n]*\r?\n/.exec(text.slice(0,4096));
  check(header&&+header[1]>=700);
  const table=[];
  let i=header[0].length,count=0;
  while(i<text.length){
    const end=text.indexOf('#',i);
    if(end<0)break;
    check(end-i<65536&&table.length<60000);
    const words=text.slice(i,end).trim().split(/\s+/);
    if(/^-\d+$/.test(words[0]))check(-Number(words.shift())===table.length);
    const type=words.shift();
    if(/^End-of-(ACIS|ASM)-data/.test(type))break;
    check(words.length<2048&&(count+=words.length)<600000);
    const values=words.map(s=>Number.isFinite(+s)?+s:s);
    table.push({type,values});
    i=end+1;
  }
  return table;
}
function placement(t){
  if(!t)return p=>p;
  let m=t.slice(2);
  if(typeof m[0]==='string')m=m[0].trim().split(/\s+/).map(Number);
  check(m.length>=12&&m.slice(0,12).every(Number.isFinite));
  return ({x,y,z})=>({
    x:m[0]*x+m[3]*y+m[6]*z+m[9],
    y:m[1]*x+m[4]*y+m[7]*z+m[10],
    z:m[2]*x+m[5]*y+m[8]*z+m[11]
  });
}
const sub=(p,q)=>({x:p.x-q.x,y:p.y-q.y,z:p.z-q.z});
const dot=(p,q)=>p.x*q.x+p.y*q.y+p.z*q.z;
const cross=(p,q)=>({x:p.y*q.z-p.z*q.y,y:p.z*q.x-p.x*q.z,z:p.x*q.y-p.y*q.x});
const vector=(a,i)=>({x:a[i],y:a[i+1],z:a[i+2]});
// Under nonuniform scales and reflections transform normals by the inverse
// transpose. This selects upper faces, not an entire solid's bottom and sides.
function upward(placement,world){
  const at=(x,y,z)=>{const p=placement({x,y,z});return world(p.x,p.y,p.z);};
  const o=at(0,0,0),u=sub(at(1,0,0),o),v=sub(at(0,1,0),o),w=sub(at(0,0,1),o);
  const d=dot(u,cross(v,w));
  check(Number.isFinite(d)&&d!==0);
  const axis={x:cross(v,w).z/d,y:cross(w,u).z/d,z:cross(u,v).z/d};
  return (n,sense)=>dot(n,axis)*(sense==='reversed'?-1:1)>1e-8*Math.hypot(axis.x,axis.y,axis.z);
}


const length=v=>Math.hypot(v.x,v.y,v.z);
const scale=(p,f)=>({x:p.x*f,y:p.y*f,z:p.z*f});
const add=(p,q)=>({x:p.x+q.x,y:p.y+q.y,z:p.z+q.z});
const turn=Math.PI*2;
function ellipse(record){
  const o=vector(record,3),axis=vector(record,6),u=vector(record,9),ratio=record[12];
  const radius=length(u);
  check(Number.isFinite(radius)&&radius>1e-9&&ratio>0&&ratio<=1.000001&&
    Math.abs(length(axis)-1)<1e-6&&Math.abs(dot(axis,u))<radius*1e-6);
  const v=scale(cross(axis,u),ratio);
  const point=t=>add(o,add(scale(u,Math.cos(t)),scale(v,Math.sin(t))));
  const angle=p=>{
    const q=sub(p,o);
    const t=Math.atan2(dot(q,v)/dot(v,v),dot(q,u)/dot(u,u));
    check(length(sub(point(t),p))<Math.max(1e-6,radius*1e-6));
    return t;
  };
  return {o,u,v,axis,point,angle};
}
// Use the stored endpoint vertices and edge sense, not the shorter of two
// possible arcs. Require agreement with the native ACIS parameter interval.
function arc(c,edge,forward,p,q,map){
  const start=c.angle(p),end=c.angle(q);
  check(edge[9]==='forward'||edge[9]==='reversed');
  const sign=(edge[9]==='forward')===forward?1:-1;
  const span=Math.abs(edge[6]-edge[4]);
  check(span>1e-9&&span<=turn+1e-6);
  const delta=(sign*(end-start)+turn)%turn;
  check(Math.abs(span-delta)<1e-5||(Math.abs(span-turn)<1e-6&&delta<1e-6));
  const origin=map(c.o);
  // Upper bound on radius after both the ACIS and INSERT transforms, in feet.
  const radius=length(sub(map(add(c.o,c.u)),origin))+length(sub(map(add(c.o,c.v)),origin));
  check(radius>0&&Number.isFinite(radius));
  const step=Math.min(turn/24,2*Math.acos(Math.max(-1,1-(1/48)/radius)));
  let n=Math.max(2,Math.ceil(span/step));
  if(Math.abs(span-turn)<1e-6)n=Math.ceil(n/4)*4;
  check(n<=256);
  const samples=[p];
  for(let j=1;j<n;j++)samples.push(c.point(start+sign*span*j/n));
  return samples;
}
function boundaries(loops,origin,n,budget){
  check(loops.length>0&&loops.length<=33);
  const u=cross(n,Math.abs(n.x)<.8?{x:1,y:0,z:0}:{x:0,y:1,z:0});
  const v=cross(n,u);
  const xy=loops.map(r=>r.map(p=>({x:dot(sub(p,origin),u),y:dot(sub(p,origin),v)})));
  const area=r=>Math.abs(r.reduce((a,p,i)=>a+p.x*r[(i+1)%r.length].y-p.y*r[(i+1)%r.length].x,0));
  const sizes=xy.map(area),outer=sizes.indexOf(Math.max(...sizes));
  check(sizes.every(a=>Number.isFinite(a)&&a>1e-12));
  const side=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
  const inside=(r,p)=>{
    let inRing=false;
    for(let i=0,j=r.length-1;i<r.length;j=i++){
      const a=r[i],b=r[j];
      if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inRing=!inRing;
    }
    return inRing;
  };
  // Validate on the actual support plane, even if it is not horizontal.
  for(let i=0;i<xy.length;i++){
    const r=xy[i];
    for(let j=i;j<xy.length;j++){
      const t=xy[j];
      budget.pairs+=r.length*t.length;
      check(budget.pairs<=5e6);
      if(i!==j)check(inside(r,t[0])===(i===outer)&&inside(t,r[0])===(j===outer));
      for(let k=0;k<r.length;k++){
        const a=r[k],b=r[(k+1)%r.length];
        check(Math.hypot(a.x-b.x,a.y-b.y)>1e-9);
        for(let h=i===j?k+2:0;h<t.length;h++){
          if(i===j&&k===0&&h===t.length-1)continue;
          const c=t[h],d=t[(h+1)%t.length];
          if(Math.max(a.x,b.x)<Math.min(c.x,d.x)||Math.max(c.x,d.x)<Math.min(a.x,b.x)||
             Math.max(a.y,b.y)<Math.min(c.y,d.y)||Math.max(c.y,d.y)<Math.min(a.y,b.y))continue;
          check(side(a,b,c)*side(a,b,d)>0||side(c,d,a)*side(c,d,b)>0);
        }
      }
    }
  }
  return {points:loops[outer],holes:loops.filter((_,i)=>i!==outer)};
}

export function planarBody(data,world,solid,feet){
  if(!(data instanceof Uint8Array)||!data.length||data.length>8*1024*1024)return null;
  try{
    const signature=decoder.decode(data.subarray(0,15));
    const table=['ASM BinaryFile4','ACIS BinaryFile'].includes(signature)?sab(data):sat(data);
    let work=0;
    function read(ptr,type){
      check(++work<160000&&typeof ptr==='string'&&/^\$\d{1,6}$/.test(ptr));
      const record=table[+ptr.slice(1)];
      check(Array.isArray(type)?type.includes(record?.type):record?.type===type);
      return record.values;
    }
    const vertex=ptr=>{
      const row=read(ptr,'vertex');
      const xyz=vector(read(row.at(-1),'point'),3);
      check([xyz.x,xyz.y,xyz.z].every(Number.isFinite));
      return xyz;
    };
    // Traverse the active shells. Reject broken chains and unaccounted
    // history faces rather than returning a partial roof.
    const seen=new Set(),rings=[],surfaces=[],edgeUses=new Map();
    function* chain(ptr,type){
      while(ptr!=='$-1'){
        const row=read(ptr,type);
        check(!seen.has(row));seen.add(row);
        yield row;
        ptr=row[3];
      }
    }
    for(const {type,values:body} of table){
      if(type!=='body')continue;
      const place=placement(body[5]==='$-1'?null:read(body[5],'transform'));
      for(const lump of chain(body[3],'lump')){
        check(read(lump[5],'body')===body);
        for(const shell of chain(lump[4],'shell')){
          check(shell[4]==='$-1'&&read(shell[7],'lump')===lump);
          for(const face of chain(shell[5],'face')){
            check(surfaces.length<4096&&read(face[5],'shell')===shell);
            surfaces.push({face,place});
          }
        }
      }
    }
    check(surfaces.length===table.filter(t=>t.type==='face').length);
    const budget={pairs:0};
    let samples=0;
    for(const {face,place} of surfaces){
      check(face[8]==='reversed'||face[8]==='forward');
      const map=p=>{
        const q=place(p);
        return scale(world(q.x,q.y,q.z),feet||1);
      };
      const spec=read(face[7],['plane-surface','cone-surface']);
      const curvedSide=table[+face[7].slice(1)].type==='cone-surface';
      const origin=vector(spec,3),normal=vector(spec,6);
      check(Math.abs(dot(normal,normal)-1)<1e-5);
      let cylinder;
      if(curvedSide){
        // ACIS represents cylindrical sidewalls as cones of zero taper.
        // Accept only verified vertical sides, never a sloping cone or barrel roof.
        cylinder=ellipse(spec);
        const axis=sub(map(add(origin,normal)),map(origin));
        check(solid&&Math.abs(spec[15])<1e-8&&Math.abs(Math.abs(spec[16])-1)<1e-8&&
          Math.hypot(axis.x,axis.y)<1e-7*Math.abs(axis.z));
      }
      const loops=[];
      let curved=false;
      for(const loop of chain(face[4],'loop')){
        check(loops.length<33&&read(loop[5],'face')===face);
        const points=[];
        let ref=loop[4],first,last;
        do{
          const co=read(ref,'coedge'),edge=read(co[6],'edge');
          check(!seen.has(co)&&read(co[8],'loop')===loop&&(co[7]==='forward'||co[7]==='reversed'));
          seen.add(co);
          edgeUses.set(edge,1+(edgeUses.get(edge)||0));
          const dir=co[7]==='forward';
          const [a,b]=dir?[edge[3],edge[5]]:[edge[5],edge[3]];
          if(!first)first=a;
          else check(last===a);
          const curve=read(edge[8],['straight-curve','ellipse-curve']);
          const round=table[+edge[8].slice(1)].type==='ellipse-curve';
          const edgePoints=round?arc(ellipse(curve),edge,dir,vertex(a),vertex(b),map):[vertex(a)];
          curved||=round;
          samples+=edgePoints.length;
          check(samples<=160000&&points.length+edgePoints.length<=1024);
          for(const p of edgePoints){
            const dz=dot(normal,sub(p,origin));
            if(cylinder)cylinder.angle(sub(p,scale(normal,dz)));
            else check(Math.abs(dz)<=1e-5);
            points.push(p);
          }
          last=b;
          ref=co[3];
        }while(ref!==loop[4]);
        check(first===last&&points.length>=3);
        loops.push(points);
      }
      if(cylinder){check(loops.length>0&&curved);continue;}
      const {points,holes}=boundaries(loops,origin,normal,budget);
      if(!solid||upward(place,world)(normal,face[8])){
        rings.push({points:points.map(place),holes:holes.map(h=>h.map(place)),curved});
      }
    }
    if(solid)for(const uses of edgeUses.values())check(uses===2);
    return rings.length?rings:null;
  }catch{return null;}
}

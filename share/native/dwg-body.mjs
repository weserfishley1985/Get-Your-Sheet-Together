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

export function planarBody(data,world,solid){
  if(!(data instanceof Uint8Array)||!data.length||data.length>8*1024*1024)return null;
  try{
    const signature=decoder.decode(data.subarray(0,15));
    const table=['ASM BinaryFile4','ACIS BinaryFile'].includes(signature)?sab(data):sat(data);
    let work=0;
    function read(ptr,type){
      check(++work<160000&&typeof ptr==='string'&&/^\$\d{1,6}$/.test(ptr));
      const record=table[+ptr.slice(1)];
      check(record?.type===type);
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
    for(const {face,place} of surfaces){
      check(face[8]==='reversed'||face[8]==='forward');
      const plane=read(face[7],'plane-surface'),origin=vector(plane,3),normal=vector(plane,6);
      check(Math.abs(dot(normal,normal)-1)<1e-5);
      const loop=read(face[4],'loop');
      // Reject holes and trimmed/curved faces rather than filling a void or
      // joining only the ends of a curve. Walk actual oriented coedges.
      check(loop[3]==='$-1');
      const points=[];
      let ref=loop[4],first,last;
      do{
        check(points.length<1024);
        const co=read(ref,'coedge'),edge=read(co[6],'edge');
        check(co[8]===face[4]&&(co[7]==='forward'||co[7]==='reversed'));
        read(edge[8],'straight-curve');
        edgeUses.set(edge,1+(edgeUses.get(edge)||0));
        const [a,b]=co[7]==='forward'?[edge[3],edge[5]]:[edge[5],edge[3]];
        if(!first)first=a;
        else check(last===a);
        const p=vertex(a);
        check(Math.abs(dot(normal,sub(p,origin)))<=1e-5);
        points.push(place(p));
        last=b;
        ref=co[3];
      }while(ref!==loop[4]);
      check(first===last&&points.length>=3);
      if(!solid||upward(place,world)(normal,face[8]))rings.push(points);
    }
    if(solid)for(const uses of edgeUses.values())check(uses===2);
    return rings.length?rings:null;
  }catch{return null;}
}

import {rvtPartitions} from './rvt-links.mjs?v=3';

// Direct Revit project links, in feet. Project partition record framing and
// the row-major InstanceInfo transform follow the findings in rvt-rs:
// https://github.com/DrunkOnJava/rvt-rs/blob/main/src/stream_layout.rs
// https://github.com/DrunkOnJava/rvt-rs/blob/main/src/research/partition_element_records.rs
// https://github.com/DrunkOnJava/rvt-rs/blob/main/src/research/symbol_graphics.rs
// Do not search arbitrary bytes for matrices. The record ID, class, category,
// parent references and terminal symbol ID must agree with TransmissionData.
const MiB=1024*1024;
const dataView=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const u16=(v,i)=>v.getUint16(i,true);
const u32=(v,i)=>v.getUint32(i,true);
const id=(v,i)=>String(v.getBigUint64(i,true));
const absent=(v,i)=>v.getBigInt64(i,true)===-1n;
function check(condition){if(!condition)throw Error('Unknown Revit placement record.');}

function pages(part,budget){
  // rvtPartitions supplies a private copy. Strip the 353 inter-page bytes
  // before following member lengths. Never alter the user's RVT.
  let size=0;
  for(let i=0;i<part.length;i+=65249){
    const n=Math.min(part.length-i,64896);
    part.copyWithin(size,i,i+n);size+=n;
  }
  const v=dataView(part.subarray(0,size));
  check(size>=44&&u32(v,0)===9);
  const count=u32(v,14),tag=u16(v,18);
  check(count<=250000);
  const headers=[],bodies=[];
  let p=18;
  while(p+26<=size&&u16(v,p)===tag){
    const group=u32(v,p+18);
    if(group!==101&&group!==102)break;
    const length=u32(v,p+10),start=p+26,end=start+length-8;
    check(length>=26&&length<=256*1024&&end+6<=size&&u16(v,end)===tag-7&&u32(v,end+2)===length);
    check(part[start]===31&&part[start+1]===139&&part[start+2]===8);
    const bytes=u32(v,end-4);
    // A full 128 KiB page can include 16 additional framing bytes.
    check(bytes>0&&bytes<=131088&&--budget.pages>=0);
    (group===101?headers:bodies).push({bytes,member:part.subarray(start,end)});
    p=end+6;
  }
  check(!count||(headers.length&&bodies.length));
  return {count,headers,bodies};
}

async function inflate(members,budget){
  const length=members.reduce((n,m)=>n+m.bytes,0);
  check(length<=96*MiB&&(budget.bytes-=length)>=0);
  const out=new Uint8Array(length);
  let pos=0;
  for(const {member,bytes} of members){
    const end=pos+bytes;
    const reader=new Blob([member]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    try{
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        check(pos+value.length<=end);
        out.set(value,pos);pos+=value.length;
      }
      check(pos===end);
    }finally{await reader.cancel().catch(()=>{});}
  }
  return dataView(out);
}

// Header and payload are separate sequences with different framing. Require
// the exact number of project records and both length fields on every record.
function walk(v,count,body,visit){
  let p=0;
  for(let i=0;i<count;i++){
    const n=u32(v,p+(body?12:8)),end=p+n+(body?20:16);
    check(n>=(body?2:16)&&end<=v.byteLength&&u32(v,end-4)===n);
    visit(p,n);
    p=end;
  }
  check(p+(body?20:16)===v.byteLength&&absent(v,p));
}

function linkHeaders(v,count,targets){
  const rows=new Map();
  walk(v,count,false,(p,n)=>{
    // 64-bit ID layout, OST_RvtLinks. The class ordinal varies by release.
    if(n<106||v.getBigInt64(p+18,true)!==-2001352n)return;
    const instanceId=id(v,p),tag=u16(v,p+74);
    if(targets.has(instanceId))return; // The external file type itself.
    check(tag>0&&u16(v,p+84)===u16(v,p+12)+12);
    const references=u32(v,p+86),parents=[];
    check(references<=4096&&90+8*references<=n);
    for(let k=0;k<references;k++){
      const ref=id(v,p+90+k*8);
      if(targets.has(ref))parents.push(ref);
    }
    if(!parents.length)return;
    check(parents.length===1&&!rows.has(instanceId)&&rows.size<2048);
    rows.set(instanceId,{tag,elementId:parents[0]});
  });
  return rows;
}

function placement(v,p,n){
  // RvtLinkInstance has parent instance, source location, original ID,
  // room flag, child IDs and a counted UTF-16 name. A nested link is not
  // a second direct placement. Other record layouts require manual review.
  if(n<291||!absent(v,p+133))return null;
  const children=u32(v,p+158);
  const name=p+162+children*8;
  if(children>2048||name+4>p+n||291+8*children+2*u32(v,name)!==n)return null;
  const m=Array.from({length:12},(_,i)=>v.getFloat64(p+n-96+8*i,true));
  if(!m.every(Number.isFinite))return null;
  const [a,b,d,e,c,f,g,h,k,x,y,z]=m;
  const mirrorX=a*c-b*e<0,sign=mirrorX?-1:1;
  // R(theta) * diag(sign,1,1). Reject scale, shear, tilt and inverted Z.
  if([c*c+b*b-1,a-sign*c,e+sign*b,d,f,g,h,k-1].some(v=>Math.abs(v)>1e-8)||
     Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>1e7)return null;
  const angle=Math.atan2(-b,c)*180/Math.PI||0;
  return {x,y,z,angle,...(mirrorX?{mirrorX:true}:{})};
}

// Returns one entry per instance, preserving repeats. A recognized instance
// with an unsupported placement is explicit, never converted to identity.
export async function readRvtPlacements(bytes,links){
  const targets=new Set((links||[]).filter(l=>l.kind==='rvt'&&/^[1-9]\d{0,18}$/.test(l.elementId))
    .map(l=>String(l.elementId)));
  if(!targets.size||typeof DecompressionStream==='undefined')return [];
  const result=[],seen=new Set(),budget={pages:8192,bytes:256*MiB};
  try{
    for(const part of rvtPartitions(bytes)){
      const {count,headers,bodies}=pages(part,budget);
      if(!count)continue;
      const rows=linkHeaders(await inflate(headers,budget),count,targets);
      if(!rows.size)continue;
      const v=await inflate(bodies,budget);
      walk(v,count,true,(p,n)=>{
        const instanceId=id(v,p),row=rows.get(instanceId);
        if(!row)return;
        const {elementId,tag}=row;
        const valid=n>=112&&u16(v,p+16)===tag&&id(v,p+56)===instanceId&&id(v,p+n)===elementId;
        const t=valid&&placement(v,p,n);
        check(!seen.has(instanceId)&&result.length<2048);
        result.push({elementId,instanceId,...(t||{unsupported:true})});
        seen.add(instanceId);rows.delete(instanceId);
      });
      check(!rows.size);
    }
    return result;
  }catch{
    // Unknown release, missing/partial data or corrupt storage. Do not retain
    // a partial list that might make a repeated instance look unique.
    return [];
  }
}

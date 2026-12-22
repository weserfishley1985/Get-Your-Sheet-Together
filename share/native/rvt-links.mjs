// Revit saves ExternalFileReference records in the root TransmissionData stream.
// Never open a stored path or expose a user's folders.
// This table lists file references, not the number or transforms of placed instances.
const END=0xfffffffe, FREE=0xffffffff;
function requireValid(ok){if(!ok)throw Error('Unreadable Revit reference table.');}
const decoder=new TextDecoder('utf-16le',{fatal:true});
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const u32=(b,i)=>view(b).getUint32(i,true);
const u16=(b,i)=>view(b).getUint16(i,true);

function compound(data){
  const b=data instanceof ArrayBuffer?new Uint8Array(data):data;
  requireValid(b instanceof Uint8Array&&b.length>=512&&b.length<=1024**3&&
    u32(b,0)===0xe011cfd0&&u32(b,4)===0xe11ab1a1&&u16(b,28)===0xfffe);
  const version=u16(b,26),shift=u16(b,30);
  requireValid((version===3&&shift===9||version===4&&shift===12)&&u16(b,32)===6&&u32(b,56)===4096);
  const size=2**shift,count=b.length/size-1,per=size/4;
  requireValid(Number.isInteger(count)&&count>=2);
  function sector(i){
    requireValid(Number.isInteger(i)&&i>=0&&i<count);
    return b.subarray(size*(i+1),size*(i+2));
  }

  // DIFAT lists FAT sector numbers. Keep views into the input and follow
  // only the allocation chains required by the requested streams.
  const fat=[],num=u32(b,44);
  requireValid(num>0&&num<=Math.min(count,32768));
  for(let i=0;i<109&&fat.length<num;i++)fat.push(sector(u32(b,76+4*i)));
  let di=u32(b,68);
  const visited=new Set();
  while(fat.length<num){
    requireValid(!visited.has(di)&&visited.size<u32(b,72));
    visited.add(di);
    const ext=sector(di);
    for(let i=0;i<per-1&&fat.length<num;i++)fat.push(sector(u32(ext,4*i)));
    di=u32(ext,size-4);
  }
  const next=i=>u32(fat[Math.floor(i/per)],4*(i%per));
  function chain(first,bytes,blockSize=size,get=sector,advance=next,limit=8*1024*1024){
    requireValid(bytes>0&&bytes<=limit&&bytes<=b.length);
    const out=new Uint8Array(bytes);
    let id=first;
    for(let pos=0;pos<bytes;pos+=blockSize){
      const block=get(id);
      requireValid(block.length===blockSize);
      out.set(block.subarray(0,Math.min(blockSize,bytes-pos)),pos);
      id=advance(id);
    }
    requireValid(id===END);
    return out;
  }

  const dirs=[],visitedDirs=new Set();
  let dirID=u32(b,48);
  function entry(i){
    requireValid(i<32768);
    const offset=i*128,index=Math.floor(offset/size);
    while(dirs.length<=index){
      requireValid(!visitedDirs.has(dirID));
      visitedDirs.add(dirID);
      dirs.push(sector(dirID));
      dirID=next(dirID);
    }
    return dirs[index].subarray(offset%size,offset%size+128);
  }
  const root=entry(0);
  requireValid(root[66]===5);
  function children(parent){
    const queue=[u32(parent,76)],seen=new Set(),found=new Map();
    while(queue.length){
      const id=queue.pop();
      if(id===FREE)continue;
      requireValid(!seen.has(id));seen.add(id);
      const d=entry(id),length=u16(d,64);
      requireValid((d[66]===1||d[66]===2)&&length>=2&&length<=64&&length%2===0);
      queue.push(u32(d,68),u32(d,72));
      const name=decoder.decode(d.subarray(0,length-2));
      requireValid(!found.has(name));
      found.set(name,d);
    }
    return found;
  }
  let mf,small;
  function read(found,limit){
    const start=u32(found,116),len=u32(found,120);
    requireValid(found[66]===2&&len<=limit&&(!u32(found,124)||version===3));
    if(len>=4096)return chain(start,len,size,sector,next,limit);
    mf??=chain(u32(b,60),u32(b,64)*size);
    small??=chain(u32(root,116),u32(root,120));
    return chain(start,len,64,i=>small.subarray(64*i,64*i+64),i=>u32(mf,4*i));
  }
  return {children,read,entries:children(root)};
}

function transmission(data){
  const {entries,read}=compound(data);
  const record=entries.get('TransmissionData');
  return record?read(record,4*1024*1024):null;
}

// Only the numbered streams directly under Partitions can hold project
// instance records. Yield one at a time to limit peak worker memory.
export function* rvtPartitions(data){
  const {entries,children,read}=compound(data);
  const folder=entries.get('Partitions');
  if(!folder||folder[66]!==1)return;
  let budget=192*1024*1024,remaining=512;
  for(const [name,record] of children(folder)){
    if(record[66]!==2||!/^\d{1,16}$/.test(name))continue;
    requireValid(--remaining>=0);
    if(!u32(record,120))continue;
    const bytes=read(record,budget);
    budget-=bytes.length;
    yield bytes;
  }
}

export function rvtBasename(value){
  if(typeof value!=='string'||value.length>4096)return '';
  const name=value.trim().split(/[\\/]/).at(-1).normalize('NFC');
  if(name.length>255||!/^.+\.(rvt|dwg)$/i.test(name)||/[\u0000-\u001f\u007f<>:"|?*\u202a-\u202e\u2066-\u2069]/.test(name))return '';
  return name;
}

function readTable(bytes){
  // A four-byte count of UTF-16 code units precedes Revit's XML. Workers
  // have no DOMParser. Only recognize the explicit flat records below.
  const len=u32(bytes,0);
  requireValid(4+len*2===bytes.length);
  const xml=decoder.decode(bytes.subarray(4)).trim();
  requireValid(!xml.includes('<!')&&/^(?:<\?xml[^>]*\?>\s*)?<TransmissionData\b[^>]*>/.test(xml)&&
    /<\/TransmissionData>$/.test(xml));
  const result=[],refs=xml.split('<ExternalFileReference>');
  requireValid(refs.length<=4097);
  const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
  const transmitted=/<TransmissionData\b[^>]*\bisTransmitted="true"/i.test(xml);
  for(const record of refs.slice(1)){
    const stop=record.indexOf('</ExternalFileReference>');
    requireValid(stop>=0&&stop<65536);
    const raw=record.slice(0,stop);
    function field(key){
      const value=new RegExp('<'+key+'>([^<]*)</'+key+'>').exec(raw)?.[1]||'';
      return value.replace(/&(amp|lt|gt|quot|apos|#(?:x[\da-fA-F]+|\d+));/g,(_,name)=>
        name[0]==='#'?String.fromCodePoint(Number(name.slice(1).replace(/^x/,'0x'))):entities[name]).trim();
    }
    const type=field('ExternalFileReferenceType');
    const kind=/^Revit\s*Link$/i.test(type)?'rvt':/^(?:CAD|DWG)\s*Link$/i.test(type)?'dwg':null;
    if(!kind)continue;
    const desired=transmitted&&field('DesiredPath');
    const name=rvtBasename(desired||field('LastSavedPath')||field('LastSavedAbsolutePath'));
    if(!name||!name.toLowerCase().endsWith('.'+kind))continue;
    const stateText=(transmitted&&field('DesiredLoadState'))||field('LastSavedLoadState');
    const state=/^loaded$/i.test(stateText)?'loaded':/^unloaded$/i.test(stateText)?'unloaded':
      /^(?:not\s*found|missing)$/i.test(stateText)?'missing':'unknown';
    const id=field('ElementId');
    requireValid(result.length<512);
    result.push({name,kind,elementId:/^\d{1,19}$/.test(id)?id:'',state});
  }
  return result;
}

export function readRvtLinks(bytes){
  try{
    const data=transmission(bytes);
    return data?{status:'read',links:readTable(data)}:{status:'unavailable',links:[]};
  }catch{
    // Missing or malformed metadata must never prevent a host-only import.
    return {status:'unsupported',links:[]};
  }
}

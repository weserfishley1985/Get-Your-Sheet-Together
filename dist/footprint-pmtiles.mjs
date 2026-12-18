// PMTiles v3, MVT only. https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
// The complete root directory fits in the first 16 KiB. Never request the
// archive as a whole, even when a server does not support byte ranges.
const PREFIX=16384,MAX_RANGE=4000000;
function check(ok){
 if(!ok)throw Error('Invalid or unsupported building archive.');
}

export function parsePMHeader(bytes){
 check(bytes instanceof Uint8Array&&bytes.length>=127&&String.fromCharCode(...bytes.subarray(0,7))==='PMTiles'&&bytes[7]===3);
 const view=new DataView(bytes.buffer,bytes.byteOffset,127);
 const u64=i=>view.getUint32(i,true)+view.getUint32(i+4,true)*4294967296;
 const header={rootOffset:u64(8),rootLength:u64(16),leafOffset:u64(40),leafLength:u64(48),
  tileOffset:u64(56),tileLength:u64(64),internalCompression:bytes[97],tileCompression:bytes[98],
  tileType:bytes[99],minZoom:bytes[100],maxZoom:bytes[101]};
 for(const key of ['root','leaf','tile']){
  const offset=header[key+'Offset'],length=header[key+'Length'];
  check(Number.isSafeInteger(offset+length)&&(!length||offset>=127));
 }
 check(header.rootLength>0&&header.rootOffset+header.rootLength<=PREFIX);
 return header;
}

// PMTiles IDs count every preceding zoom, then the Hilbert distance at z.
function tileID(x,y,z){
 let id=(4**z-1)/3;
 for(let s=2**z/2;s>=1;s/=2){
  const east=(x&s)?1:0,south=(y&s)?1:0;
  id+=s*s*((3*east)^south);
  if(!south){
   if(east){x=s-1-x;y=s-1-y;}
   [x,y]=[y,x];
  }
 }
 return id;
}

// Directory fields are columnar varints. Keep only the selected record
// and lengths needed to resolve consecutive (encoded zero) offsets.
function locate(bytes,wanted){
 let pos=0;
 function next(){
  let n=0;
  for(let scale=1;scale<=2**49;scale*=128){
   const b=bytes[pos++];
   check(b!==undefined);
   n+=(b&127)*scale;
   if(b<128){check(Number.isSafeInteger(n));return n;}
  }
  check(false);
 }
 const count=next();
 check(count>0&&count<=262144&&pos+4*count<=bytes.length);
 let index=-1,id=0,first,run,offset=0,found;
 for(let i=0;i<count;i++){
  const delta=next();
  id+=delta;
  check((!i||delta>0)&&Number.isSafeInteger(id));
  if(id<=wanted){index=i;first=id;}
 }
 for(let i=0;i<count;i++){
  const value=next();
  if(i===index)run=value;
 }
 const lengths=new Uint32Array(count);
 for(let i=0;i<count;i++){
  const length=next();
  check(length>0&&length<=0xffffffff);
  lengths[i]=length;
 }
 for(let i=0;i<count;i++){
  const encoded=next();
  check(encoded||i>0);
  offset=encoded?encoded-1:offset+lengths[i-1];
  check(Number.isSafeInteger(offset+lengths[i]));
  if(i===index)found={offset,length:lengths[i],leaf:run===0};
 }
 check(pos===bytes.length);
 return index<0||(run&&wanted-first>=run)?null:found;
}

async function limited(stream,limit,signal){
 const reader=stream.getReader(),chunks=[];
 let size=0;
 try{
  while(true){
   signal?.throwIfAborted();
   const {value,done}=await reader.read();
   if(done)break;
   size+=value.length;
   check(size<=limit);
   chunks.push(value);
  }
 }catch(error){
  reader.cancel().catch(()=>{});
  throw error;
 }
 signal?.throwIfAborted();
 const bytes=new Uint8Array(size);
 let i=0;
 for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.length;}
 return bytes;
}

async function range(url,start,length,signal){
 signal?.throwIfAborted();
 check(length>0&&length<=MAX_RANGE);
 const end=start+length-1;
 const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
  headers:{Range:'bytes='+start+'-'+end}});
 // Cross-origin servers may not expose Content-Range. Verify it when
 // available, and always verify status and the actual streamed byte count.
 const span=response.headers.get('content-range'),size=response.headers.get('content-length');
 if(response.status!==206||!response.body||(span&&!span.startsWith('bytes '+start+'-'+end+'/'))||(size&&Number(size)!==length)){
  response.body?.cancel().catch(()=>{});
  throw Error('Building archive range unavailable.');
 }
 const bytes=await limited(response.body,length,signal);
 check(bytes.length===length);
 return bytes;
}

async function unpack(bytes,compression,limit,signal){
 if(compression===1){check(bytes.length<=limit);return bytes;}
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
 return limited(stream,limit,signal);
}

export async function readBuildingTile(url,click,signal){
 const {lat,lng}=click;
 check(Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=85.05112878&&Math.abs(lng)<=180);
 const prefix=await range(url,0,PREFIX,signal),h=parsePMHeader(prefix);
 const z=h.maxZoom,n=2**z;
 check(h.tileType===1&&h.minZoom<=z&&z<=24&&[1,2].includes(h.internalCompression)&&[1,2].includes(h.tileCompression));
 const clamp=v=>Math.min(n-1,Math.max(0,Math.floor(v*n)));
 const x=clamp((lng+180)/360),y=clamp((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2);
 const wanted=tileID(x,y,z);
 let directory=prefix.subarray(h.rootOffset,h.rootOffset+h.rootLength);
 for(let depth=0;depth<4;depth++){
  const entry=locate(await unpack(directory,h.internalCompression,4000000,signal),wanted);
  if(!entry)return null;
  const {offset,length,leaf}=entry;
  check(offset+length<=(leaf?h.leafLength:h.tileLength));
  if(!leaf){
   const raw=await range(url,h.tileOffset+offset,length,signal);
   const bytes=await unpack(raw,h.tileCompression,8000000,signal);
   signal?.throwIfAborted();
   return {bytes,z,x,y};
  }
  check(depth<3);
  directory=await range(url,h.leafOffset+offset,length,signal);
 }
}

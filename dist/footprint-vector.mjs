// Read only the building layer of an uncompressed MVT 2.x tile. No map
// style, labels, IDs or untrusted feature text are copied into a project.
// https://github.com/mapbox/vector-tile-spec/blob/master/2.1/vector_tile.proto
const decoder=new TextDecoder('utf-8',{fatal:true});
const check=ok=>{if(!ok)throw Error('Invalid or oversized building tile.');};
const text=b=>b.length<=128?decoder.decode(b):'';
const zigzag=v=>(v>>>1)^-(v&1);

// Protobuf varints may contain a 64-bit feature ID. Only the smaller field
// numbers, lengths, dictionary indices and geometry parameters are used.
function integer(r){
 let n=0,scale=1;
 for(let i=0;i<10;i++){
  const b=r.bytes[r.pos++];
  check(b!==undefined&&(i<9||b<=1));
  n+=(b&127)*scale;
  if(b<128)return n;
  scale*=128;
 }
}
function fields(bytes,limit,visit){
 const r={bytes,pos:0};
 while(r.pos<bytes.length){
  const tag=integer(r),wire=tag&7;
  check(--limit>=0&&tag>=8&&tag<=0xffffffff);
  let value;
  if(wire===0)value=integer(r);
  else{
   const size=wire===2?integer(r):wire===1?8:wire===5?4:-1;
   check(size>=0&&size<=bytes.length-r.pos);
   value=bytes.subarray(r.pos,r.pos+size);
   r.pos+=size;
  }
  if(visit(tag>>>3,wire,value)===true)break;
 }
}
function packed(bytes,limit){
 const r={bytes,pos:0},values=[];
 while(r.pos<bytes.length){
  const n=integer(r);
  check(n<=0xffffffff&&values.length<limit);
  values.push(n);
 }
 return values;
}
function attribute(bytes){
 let result;
 fields(bytes,8,(id,wire,value)=>{
  if(id===1&&wire===2)result=text(value);
  if(wire===0&&id>=4&&id<=7)result=id===6?zigzag(value):value;
  if(id===2&&wire===5)result=new DataView(value.buffer,value.byteOffset,4).getFloat32(0,true);
  if(id===3&&wire===1)result=new DataView(value.buffer,value.byteOffset,8).getFloat64(0,true);
 });
 return result;
}

// In tile coordinates the Y axis points down. Exterior rings have positive
// signed area. A negative ring removes its preceding exterior from the
// result because the planner's snap guides cannot represent courtyards.
function exteriors(commands){
 const rings=[];
 let x=0,y=0,i=0,outer=null;
 function move(){
  check(i+2<=commands.length);
  x+=zigzag(commands[i++]);y+=zigzag(commands[i++]);
  check(Math.abs(x)<=262144&&Math.abs(y)<=262144);
  return [x,y];
 }
 while(i<commands.length){
  check(commands[i++]===9); // MoveTo(1)
  const ring=[move()],line=commands[i++],count=line>>>3;
  check((line&7)===2&&count>=2&&i+2*count<commands.length);
  for(let k=0;k<count;k++)ring.push(move());
  check(commands[i++]===15); // ClosePath(1) leaves the cursor at the last point.
  const signed=ring.reduce((n,p,j)=>{
   const q=ring[(j+1)%ring.length];
   return n+p[0]*q[1]-p[1]*q[0];
  },0);
  check(signed!==0);
  if(signed>0){
   if(outer)rings.push(outer);
   outer=ring;
  }else outer=null;
 }
 if(outer)rings.push(outer);
 return rings;
}

const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function simple(ring){
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];
  if(a[0]===b[0]&&a[1]===b[1])return false;
  for(let j=i+2;j<ring.length;j++){
   if(!i&&j===ring.length-1)continue;
   const c=ring[j],d=ring[(j+1)%ring.length];
   if(Math.max(a[0],b[0])<Math.min(c[0],d[0])||Math.max(c[0],d[0])<Math.min(a[0],b[0])||
      Math.max(a[1],b[1])<Math.min(c[1],d[1])||Math.max(c[1],d[1])<Math.min(a[1],b[1]))continue;
   if(cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0)return false;
  }
 }
 return true;
}

function building(bytes,keys,values){
 let type,tags=[],geometry;
 fields(bytes,32,(id,wire,v)=>{
  if(id===3&&wire===0)type=v;
  if(id===2){check(wire===2&&!tags.length);tags=packed(v,256);}
  if(id===4){check(wire===2&&!geometry);geometry=v;}
 });
 if(type!==3||!geometry||tags.length%2)return null;
 let outline=false;
 for(let j=0;j<tags.length;j+=2){
  const key=keys[tags[j]],raw=values[tags[j+1]];
  if(key===undefined||!raw)return null;
  if(!['building','building:part','building_part','class','subclass','hide_3d'].includes(key))continue;
  const value=String(attribute(raw)).toLowerCase(),no=['0','no','false',''].includes(value);
  if(key==='building'&&no)return null;
  if((key==='building:part'||key==='building_part')&&!no)return null;
  if((key==='class'||key==='subclass')&&['part','building:part','building_part'].includes(value))return null;
  if(key==='hide_3d')outline=['1','true','yes'].includes(value);
 }
 return {outline,rings:exteriors(packed(geometry,65536))};
}

function covers(ring,p){
 let inside=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];
  if(!cross(a,b,p)&&(p[0]-a[0])*(p[0]-b[0])<=0&&(p[1]-a[1])*(p[1]-b[1])<=0)return true;
  if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<a[0]+(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1]))inside=!inside;
 }
 return inside;
}

export function buildingsFromTile(bytes,{x,y,z}={}){
 check(bytes instanceof Uint8Array&&bytes.length<=8*1024*1024);
 check(Number.isInteger(z)&&z>=0&&z<=24);
 const scale=2**z;
 check([x,y].every(n=>Number.isInteger(n)&&n>=0&&n<scale));
 const output={type:'FeatureCollection',features:[]};
 let layer;
 fields(bytes,256,(id,wire,v)=>{
  if(id!==3||wire!==2)return;
  fields(v,65536,(field,kind,value)=>{
   if(field!==1||kind!==2)return;
   if(text(value)==='building'){check(!layer);layer=v;}
   return true;
  });
 });
 if(!layer)return output;
 const keys=[],values=[],features=[];
 let extent=4096,version;
 fields(layer,65536,(id,wire,v)=>{
  if(id===15&&wire===0)version=v;
  if(id===5&&wire===0)extent=v;
  if(id===2&&wire===2){check(features.length<16384);features.push(v);}
  if(id===3&&wire===2){check(keys.length<4096);keys.push(text(v));}
  if(id===4&&wire===2){check(values.length<16384);values.push(v);}
 });
 if(version!==2)return output;
 check(extent>0&&extent<=65536);
 const outlines=[],others=[];
 let budget=65536;
 for(const f of features){
  let item;
  try{item=building(f,keys,values);}catch{continue;}
  if(!item)continue;
  for(const ring of item.rings){
   if(ring.length>300||ring.some(([u,v])=>u<=0||v<=0||u>=extent||v>=extent))continue;
   check((budget-=ring.length)>=0);
   if(simple(ring))(item.outline?outlines:others).push(ring);
  }
 }
 // OpenMapTiles uses hide_3d for parent outlines of 3D building parts.
 // https://openmaptiles.org/docs/schema/#building
 let comparisons=8000000;
 for(const [i,ring] of [...outlines,...others].entries()){
  if(i>=outlines.length&&outlines.some(parent=>{
   return ring.every(p=>{check((comparisons-=parent.length)>=0);return covers(parent,p);});
  }))continue;
  const coords=ring.map(([u,v])=>[
   (x+u/extent)/scale*360-180,
   Math.atan(Math.sinh(Math.PI*(1-2*(y+v/extent)/scale)))*180/Math.PI
  ]);
  if(coords.some(p=>Math.abs(p[1])>85))continue;
  coords.reverse(); // Exterior in GeoJSON is counterclockwise.
  coords.push(coords[0].slice());
  output.features.push({type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[coords]}});
 }
 return output;
}

// DOGAMI ImageServer exportImage, TIFF / F32 / compression=None. Only the
// top-left, uncompressed single-band layout is supported. Values stay in
// source units. Unknown heights are NaN, since zero is valid ground.
function check(ok){
 if(!ok)throw Error('Invalid or unsupported height TIFF.');
}

export function readHeightTiff(bytes){
 check(bytes instanceof Uint8Array&&bytes.length>=8&&bytes.length<=20*1024*1024);
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
 check(u16(0)===0x4949&&u16(2)===42);
 const dir=u32(4);
 check(dir>=8&&dir+2<=bytes.length);
 const entries=u16(dir),end=dir+2+entries*12+4;
 check(entries<=256&&end<=bytes.length);

 // In classic TIFF up to four bytes of values live in the entry itself.
 const tags=new Map(),ranges=[[0,8],[dir,end]];
 const typeBytes=[0,1,1,2,4,8,1,1,2,4,8,4,8,4];
 for(let i=0;i<entries;i++){
  const pos=dir+2+i*12,tag=u16(pos),type=u16(pos+2),count=u32(pos+4);
  const size=typeBytes[type]*count;
  const start=size<=4?pos+8:u32(pos+8);
  check(!tags.has(tag)&&size>0&&start+size<=bytes.length);
  if(size>4)ranges.push([start,start+size]);
  tags.set(tag,{type,count,start});
 }
 function numbers(tag,length){
  const field=tags.get(tag);
  check(field&&field.count===length&&(field.type===3||field.type===4));
  const {type,start}=field;
  return type===3?i=>u16(start+i*2):i=>u32(start+i*4);
 }
 const scalar=(tag,fallback)=>tags.has(tag)?numbers(tag,1)(0):fallback;
 const width=scalar(256),height=scalar(257);
 check(width>0&&height>0&&width<=2048&&height<=2048);
 check(scalar(258)===32&&scalar(339)===3&&scalar(277,1)===1);
 check(scalar(262,1)===1&&[1,2].includes(scalar(284,1))&&!tags.has(338));
 check(scalar(259,1)===1&&scalar(266,1)===1&&scalar(274,1)===1&&scalar(317,1)===1);

 let noData=NaN;
 const marker=tags.get(42113); // GDAL_NODATA is an ASCII floating-point value.
 if(marker){
  check(marker.type===2&&marker.count<=64);
  const value=String.fromCharCode(...bytes.subarray(marker.start,marker.start+marker.count)).replace(/\0+$/,'').trim();
  noData=Math.fround(Number(value));
  check(value&&(Number.isFinite(noData)||/^[-+]?nan$/i.test(value)));
 }

 const tiled=[322,323,324,325].some(tag=>tags.has(tag));
 check(!tiled||(!tags.has(273)&&!tags.has(279)));
 const blockWidth=tiled?scalar(322):width,blockHeight=tiled?scalar(323):scalar(278,height);
 check(blockWidth>0&&blockWidth<=2048&&blockHeight>0&&(!tiled||blockHeight<=2048));
 const across=Math.ceil(width/blockWidth),blocks=across*Math.ceil(height/blockHeight);
 check(blocks<=16384);
 const offset=numbers(tiled?324:273,blocks),size=numbers(tiled?325:279,blocks);
 for(let i=0;i<blocks;i++){
  const start=offset(i),length=size(i);
  const rows=tiled?blockHeight:Math.min(blockHeight,height-i*blockHeight);
  // Edge tiles retain their full stride. The last strip can end at the
  // image boundary or be padded to its regular strip height.
  check(length===4*blockWidth*rows||length===4*blockWidth*blockHeight);
  check(start+length<=bytes.length);
  ranges.push([start,start+length]);
 }
 // Do not allow a block to reinterpret metadata or repeat earlier data.
 ranges.sort((a,b)=>a[0]-b[0]);
 for(let i=1;i<ranges.length;i++)check(ranges[i-1][1]<=ranges[i][0]);

 const data=new Float32Array(width*height);
 for(let i=0;i<blocks;i++){
  const x=i%across*blockWidth,y=Math.floor(i/across)*blockHeight;
  const cols=Math.min(blockWidth,width-x),rows=Math.min(blockHeight,height-y);
  const start=offset(i);
  for(let r=0;r<rows;r++){
   let input=start+4*r*blockWidth,out=(y+r)*width+x;
   for(let c=0;c<cols;c++,input+=4){
    const v=view.getFloat32(input,true);
    // ArcGIS can use the extreme float value even without a GDAL tag.
    data[out++]=Math.abs(v)<3.4e38&&v!==noData?v:NaN;
   }
  }
 }
 return {width,height,data};
}

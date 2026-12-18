import assert from 'node:assert/strict';
import {readHeightTiff} from './dist/height-tiff.mjs';

function fixture(length,fields){
 // Exercise a subarray with an unaligned start, as well as inline SHORTs.
 const bytes=new Uint8Array(length+3).subarray(3),v=new DataView(bytes.buffer,3);
 const short=(i,n)=>v.setUint16(i,n,true),long=(i,n)=>v.setUint32(i,n,true);
 const sample=(i,n)=>v.setFloat32(i,n,true);
 const tags=new Map();
 short(0,0x4949);short(2,42);long(4,8);short(8,fields.length);
 fields.forEach(([tag,type,count,val],i)=>{
  const pos=10+i*12;
  short(pos,tag);short(pos+2,type);long(pos+4,count);long(pos+8,val);
  tags.set(tag,pos);
 });
 return {bytes,short,long,sample,tags};
}

// Match DOGAMI's export layout. GeoTIFF metadata precedes a full 128² tile.
const base=[[256,3,1,80],[257,3,1,80],[258,3,1,32],[259,3,1,1],[262,3,1,1],[277,3,1,1],[284,3,1,1]];
const liveLayout=[...base,[322,3,1,128],[323,3,1,128],[324,4,1,1146],[325,4,1,65536],
 [339,3,1,3],[33550,12,3,352],[33922,12,6,376],[34735,3,68,424],[34736,12,4,560],
 [34737,2,554,592],[42112,2,122,230]];
function single(){
 return fixture(66682,liveLayout);
}
{
 const {bytes,sample}=single();
 for(let y=0;y<128;y++)for(let x=0;x<128;x++)sample(1146+4*(128*y+x),x<80&&y<80?80*y+x+.25:-1234);
 const {width,height,data}=readHeightTiff(bytes);
 assert.equal(width,80);assert.equal(height,80);
 assert.deepEqual(data,Float32Array.from({length:6400},(_,i)=>i+.25));
}

// Four padded tiles, physically stored in reverse order. Clip the right
// and bottom edges without exposing padding or shifting subsequent rows.
{
 const {bytes,short,long,sample}=fixture(4352,[
  [256,4,1,19],[257,4,1,18],...base.slice(2),[322,3,1,16],[323,3,1,16],
  [324,4,4,192],[325,3,4,208],[339,3,1,3]
 ]);
 for(let i=0;i<4;i++){
  const start=256+(3-i)*1024;
  long(192+4*i,start);short(208+2*i,1024);
  for(let y=0;y<16;y++)for(let x=0;x<16;x++)sample(start+4*(16*y+x),19*(16*(i>>1)+y)+16*(i%2)+x);
 }
 assert.deepEqual(readHeightTiff(bytes).data,Float32Array.from({length:342},(_,i)=>i));
 long(196,3328);
 assert.throws(()=>readHeightTiff(bytes),/height TIFF/);
}

// Two inline SHORT values. Check partial and padded final strips plus
// explicit GDAL_NODATA, non-finite and extreme ArcGIS sentinel values.
for(const padded of [false,true]){
 const {bytes,sample}=fixture(padded?256:240,[
  [256,3,1,4],[257,3,1,3],...base.slice(2),[273,3,2,192+224*65536],[278,4,1,2],
  [279,3,2,32+(padded?32:16)*65536],[339,3,1,3],[42113,2,6,168]
 ]);
 bytes.set(new TextEncoder().encode('-9999\0'),168);
 [0,1,2,NaN,Infinity,-Infinity,-3.402823466e38,3.402823466e38,-9999,-1.5,.25,37].forEach((n,i)=>sample(192+4*i,n));
 assert.deepEqual([...readHeightTiff(bytes).data],[0,1,2,NaN,NaN,NaN,NaN,NaN,NaN,-1.5,.25,37]);
}

const invalid=bytes=>assert.throws(()=>readHeightTiff(bytes),/Invalid or unsupported height TIFF/);
for(const input of [null,{},new Uint8Array(21*1024*1024),single().bytes.subarray(0,66681)])invalid(input);
for(const [tag,value] of [[256,0],[257,4096],[258,16],[259,5],[262,2],[277,3],[284,0],[322,0],[323,0],
 [324,0xffffffff],[324,8],[325,65532],[339,1],[33550,66681]]){
 const {bytes,long,tags}=single();
 long(tags.get(tag)+8,value);
 invalid(bytes);
}
for(const mutate of [
 ({short})=>short(0,0x4d4d),({short})=>short(2,43),({long})=>long(4,0xfffffff0),
 ({short})=>short(8,60000),({long,tags})=>long(tags.get(324)+4,0xffffffff),
 ({short,tags})=>short(tags.get(324)+2,5),({short,tags})=>short(tags.get(339),277),
 ({short,tags})=>short(tags.get(339),338)
]){
 const f=single();mutate(f);invalid(f.bytes);
}
console.log('Height TIFF tests passed.');

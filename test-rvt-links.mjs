import assert from 'node:assert/strict';
import {readRvtLinks,rvtBasename} from './share/native/rvt-links.mjs';

// Small CFB files with a real root directory, FAT and either mini or ordinary stream.
const END=0xfffffffe,FREE=0xffffffff;
function compound(xml,version=3){
  const data=Buffer.concat([Buffer.alloc(4),Buffer.from(xml,'utf16le')]);
  data.writeUInt32LE(xml.length);
  const mini=data.length<4096,sector=version===3?512:4096;
  const start=mini?3:2;
  const sectors=Math.ceil(data.length/sector);
  const b=Buffer.alloc((1+start+sectors)*sector);
  const write=(p,n)=>b.writeUInt32LE(n,p);
  Buffer.from('d0cf11e0a1b11ae1','hex').copy(b);
  b.writeUInt16LE(version,26);
  b.writeUInt16LE(0xfffe,28);
  b[30]=Math.log2(sector);b[32]=6;
  write(40,version===3?0:1);write(44,1);write(48,1);write(56,4096);
  write(60,mini?2:END);write(64,mini?1:0);write(68,END);
  b.fill(255,76,512);write(76,0);
  b.fill(255,sector,2*sector);write(sector,0xfffffffd);write(sector+4,END);
  if(mini)write(sector+8,END);
  for(let i=0;i<sectors;i++)write(sector+4*(start+i),i+1<sectors?start+i+1:END);
  const miniCount=Math.ceil(data.length/64);
  if(mini){
    b.fill(255,sector*3,sector*4);
    for(let i=0;i<miniCount;i++)write(sector*3+i*4,i+1<miniCount?i+1:END);
  }
  function entry(id,name,type,child,first,size){
    const q=2*sector+128*id;
    b.write(name,q,'utf16le');b[q+64]=name.length*2+2;b[q+66]=type;
    write(q+68,FREE);write(q+72,FREE);write(q+76,child);write(q+116,first);write(q+120,size);
  }
  entry(0,'Root Entry',5,1,mini?start:END,mini?miniCount*64:0);
  entry(1,'TransmissionData',2,FREE,mini?0:start,data.length);
  data.copy(b,(1+start)*sector);
  return b;
}
const record=(id,type,name,state,desired='')=>'<ExternalFileReference>'+
  '<ElementId>'+id+'</ElementId><ExternalFileReferenceType>'+type+'</ExternalFileReferenceType>'+
  '<LastSavedPath>'+name+'</LastSavedPath><LastSavedAbsolutePath>C:\\Private\\Test.rvt</LastSavedAbsolutePath>'+
  '<LastSavedLoadState>'+state+'</LastSavedLoadState><DesiredPath>'+desired+'</DesiredPath>'+
  '<DesiredLoadState>Unloaded</DesiredLoadState></ExternalFileReference>';
const doc=(body,transmitted=false)=>'<?xml version="1.0"?>\r\n<TransmissionData isTransmitted="'+transmitted+'" userData="" version="5">'+body+'</TransmissionData>';
const one=record(5,'Revit Link','..\\private\\A&amp;B.rvt','Loaded','different.rvt');
const three=one+record(7,'CAD Link','R:/drawings/foo.DWG','Not Found')+
  record(22,'Revit Link','folder/House&#x20;1.RVT','Unloaded')+
  record(9,'Keynote Table','misleading.rvt','Loaded')+record(19,'CAD Link','misleading.rvt','Loaded');
const expected={status:'read',links:[
  {name:'A&B.rvt',kind:'rvt',elementId:'5',state:'loaded'},
  {name:'foo.DWG',kind:'dwg',elementId:'7',state:'missing'},
  {name:'House 1.RVT',kind:'rvt',elementId:'22',state:'unloaded'}
]};
for(const version of [3,4]){
  for(const extra of ['', ' '.repeat(3300)]){
    const bytes=compound(doc(three+extra),version);
    assert.deepEqual(readRvtLinks(bytes),expected);
    assert.deepEqual(readRvtLinks(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)),expected);
    assert.equal(readRvtLinks(bytes.subarray(0,bytes.length-1)).status,'unsupported');
  }
}
assert.deepEqual(readRvtLinks(compound(doc(one,true))).links,[{name:'different.rvt',kind:'rvt',elementId:'5',state:'unloaded'}]);
assert.deepEqual(readRvtLinks(compound(doc(''))),{status:'read',links:[]});
assert.equal(readRvtLinks(compound(doc('<!DOCTYPE malicious>'))).status,'unsupported');
assert.equal(readRvtLinks(compound(doc(one.repeat(513)))).status,'unsupported');
const circular=compound(doc(one));circular.writeUInt32LE(1,1024+128+68);
assert.equal(readRvtLinks(circular).status,'unsupported');
const missing=compound(doc(one));missing.writeUInt32LE(FREE,1024+76);
assert.equal(readRvtLinks(missing).status,'unavailable');
assert.equal(rvtBasename('A:/private/a.rvt'),'a.rvt');
assert.equal(rvtBasename('\\\\server\\share\\B.DWG'),'B.DWG');
for(const invalid of [null,'','c:/secret/path','Cloud.rvt?secret','/a.rvt/','a.dwg.exe','<x>.rvt','A\u202e.rvt','..'])assert.equal(rvtBasename(invalid),'');
console.log('Revit transmission metadata, normal/mini streams, file names and malformed inputs passed.');

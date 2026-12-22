import assert from 'node:assert/strict';
import * as acad from './share/native/acad.mjs';
import {readDwg} from './share/native/dwg-reader.mjs';

const {CadDocument,ACadVersion,DwgWriter,Layer,XYZ,TextEntity,Region,Solid3D,Solid}=acad;
const v=(x,y,z=0)=>new XYZ(x,y,z);
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' vs '+y);
const minus=(a,b)=>a.map((x,i)=>x-b[i]);
const norm=a=>a.map(x=>x/Math.hypot(...a));
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];

// Build a fresh, paired edge topology, including the underside of the roof.
// Body placement is distinct from both DWG vertex and INSERT coordinates.
function body(vertices,polygons,binary,damage){
  const records=[];
  const put=(type,...params)=>{
    const row={type,params,ref:'$'+records.length};
    records.push(row);return row;
  };
  const none='$-1';
  if(binary)put('asmheader','230.7.0.65535');
  const main=put('body',none);
  const lump=put('lump',none,none);
  const place=put('transform',1,0,0,0,1,0,0,0,1,10,20,0,1,'no_rotate','no_reflect','no_shear');
  const shell=put('shell',none,none,none);
  main.params.push(lump.ref,none,place.ref);
  lump.params.push(shell.ref,main.ref);
  const points=vertices.map(p=>put('point',none,p));
  const nodes=points.map(p=>put('vertex',none,none,...(binary?[0]:[]),p.ref));
  const edges=new Map(),faces=polygons.map(()=>put('face',none));
  shell.params.push(faces[0].ref,none,lump.ref);
  polygons.forEach((indices,i)=>{
    const face=faces[i],loop=put('loop',none,damage==='hole'?'$1':none);
    const [p,q,r]=indices.map(j=>vertices[j]);
    const u=norm(minus(q,p)),n=norm(cross(u,minus(r,p)));
    const plane=put('plane-surface',none,p,n,u,'forward_v','I','I','I','I');
    face.params.push(faces[i+1]?.ref??none,loop.ref,shell.ref,none,plane.ref,'forward',
      ...(polygons.length===1?['double','out']:['single']));
    const co=indices.map(()=>put('coedge',none));
    loop.params.push(co[0].ref,face.ref);
    indices.forEach((a,k)=>{
      const b=indices[(k+1)%indices.length],tag=[Math.min(a,b),Math.max(a,b)].join('/');
      let item=edges.get(tag),other=item?.co;
      const e=co[k];
      if(!item){
        const delta=minus(vertices[b],vertices[a]);
        const curve=put(damage==='curve'?'ellipse-curve':'straight-curve',none,vertices[a],norm(delta),'I','I');
        const edge=put('edge',none,nodes[a].ref,0,nodes[b].ref,Math.hypot(...delta),e.ref,curve.ref,'forward','unknown');
        item={edge,co:e};
        edges.set(tag,item);
        for(const j of [a,b])if(nodes[j].params[1]===none)nodes[j].params[1]=edge.ref;
      }else other.params[3]=e.ref;
      e.params.push(damage==='cycle'?e.ref:co[(k+1)%co.length].ref,co[(k+co.length-1)%co.length].ref,other?.ref??none,
        item.edge.ref,other?'reversed':'forward',loop.ref,...(binary?[0]:[]),none);
    });
  });
  if(!binary){
    const head='700 0 1 0\n4 Test 7 ACIS 7.0 24 Wed Sep 24 12:29:03 2025\n304.8 1e-6 1e-10\n';
    const rows=records.map(r=>[r.type,none,-1,...r.params.flat(),'#'].join(' '));
    return new TextEncoder().encode(head+rows.join('\n')+'\nEnd-of-ACIS-data\n');
  }
  const bytes=[];
  const int=i=>{const b=Buffer.alloc(4);b.writeInt32LE(i);bytes.push(...b);};
  const real=x=>{const b=Buffer.alloc(8);b.writeDoubleLE(x);bytes.push(...b);};
  const str=(tag,s)=>bytes.push(tag,s.length,...Buffer.from(s));
  bytes.push(...Buffer.from('ASM BinaryFile4'));
  [22300,0,2,4].forEach(int);
  str(7,'Fixture');str(7,'ASM 230.7.0.65535 NT');str(7,'Wed Sep 24 12:29:03 2025');
  for(const x of [304.8,1e-6,1e-10]){bytes.push(6);real(x);}
  for(const {type,params} of records){
    const parts=type.split('-');
    parts.forEach((p,i)=>str(i===parts.length-1?13:14,p));
    bytes.push(12);int(-1);bytes.push(4);int(-1);
    params.forEach((x,i)=>{
      if(Array.isArray(x)){bytes.push(i===1?19:20);x.forEach(real);}
      else if(typeof x==='number'){
        if(type==='coedge'||type==='vertex'){bytes.push(4);int(x);}
        else{bytes.push(6);real(x);}
      }else if(x.startsWith('$')){bytes.push(12);int(+x.slice(1));}
      else if(type==='asmheader'||x==='unknown')str(7,x);
      else bytes.push(['double','reversed'].includes(x)?10:11);
    });
    bytes.push(17);
  }
  str(14,'End');str(14,'of');str(14,'ASM');str(13,'data');
  return Uint8Array.from(bytes);
}
const floor=[[0,0,0],[48,0,0],[48,32,0],[0,32,0]];
const roof=[
  [-1.5,-1.5,11.25],[49.5,-1.5,11.25],[49.5,16,20],[-1.5,16,20],
  [49.5,33.5,11.25],[-1.5,33.5,11.25],[-1.5,-1.5,10],[49.5,-1.5,10],[49.5,33.5,10],[-1.5,33.5,10]
];
const sides=[[0,1,2,3],[3,2,4,5],[0,6,7,1],[1,7,8,4,2],[5,4,8,9],[0,3,5,9,6],[9,8,7,6]];
function drawing(mode='binary',damage){
  const doc=new CadDocument(),binary=mode!=='sat';
  doc.header.version=binary?ACadVersion.AC1032:ACadVersion.AC1024;
  doc.header.insUnits=2;
  const layers=new Map();
  function add(e,layer){
    if(layer){
      if(!layers.has(layer)){
        const l=new Layer(layer);
        doc.layers.add(l);
        layers.set(layer,l);
      }
      e.layer=layers.get(layer);
    }
    doc.modelSpace.entities.add(e);
  }
  const region=new Region();
  region.modelerFormatVersion=binary?2:1;
  region.binaryData=body(floor,[[0,1,2,3]],binary);
  add(region,'A-WALL-EXTR');
  if(mode==='oblique'){
    // Local OCS strip corners on two tilted planes.
    for(const sign of [-1,1]){
      const s=Math.sqrt(5),y0=sign<0?18.5:53.5;
      const local=(x,y,z)=>v(-sign*x,(-2*sign*y+z)/s,(sign*y+2*z)/s);
      const face=new Solid(local(8.5,y0,11.25),local(59.5,y0,11.25),local(8.5,36,20),local(59.5,36,20));
      face.normal=v(0,sign/s,2/s);add(face,'A-ROOF');
    }
  }else{
    const solid=new Solid3D();
    solid.modelerFormatVersion=binary?2:1;
    solid.binaryData=body(roof,sides,binary,damage);
    if(damage==='truncated')solid.binaryData=solid.binaryData.slice(0,150);
    add(solid,'A-ROOF');
  }
  for(const [i,value] of ['Eave height 12 ft','South Elevation','Window 4 ft x 3 ft offset 10 ft sill 3 ft','Door 3 ft x 7 ft offset 25 ft threshold 0 ft'].entries()){
    const text=new TextEntity(value);
    text.insertPoint=v(13,42-2*i);text.height=.6;add(text);
  }
  return DwgWriter.writeToBuffer(doc);
}
for(const mode of ['binary','sat','oblique']){
  const bytes=drawing(mode);
  const sample=structuredClone(readDwg(bytes,acad));
  assert.equal(sample.reviewOnly,false);
  assert.deepEqual(sample.omitted,[]);
  assert.equal(sample.paths.length,3);
  assert.equal(sample.paths[0].layer,'A-WALL-EXTR');
  assert.deepEqual(sample.paths[0].points,[{x:10,y:20},{x:58,y:20},{x:58,y:52},{x:10,y:52},{x:10,y:20}]);
  assert.equal(sample.faces.length,2); // underside and vertical ends must not count
  assert.equal(sample.texts.length,4);
  for(const [i,face] of sample.faces.entries()){
    assert.equal(face.points.length,4);
    assert.equal(face.layer,'A-ROOF');
    assert.match(face.source,mode==='oblique'?/DWG SOLID/:/DWG 3DSOLID/);
    const expected=sides[i].map(k=>roof[k]);
    for(const {x,y,z} of face.points){
      const j=expected.findIndex(([u,w])=>Math.hypot(x-u-10,y-w-20)<1e-7);
      assert.ok(j>=0);
      close(z,expected.splice(j,1)[0][2]);
    }
  }
}

// Check composed native body placement, XREF scaling and mirrored orientation.
const host=new CadDocument();
host.header.version=ACadVersion.AC1032;
host.header.insUnits=2;
const block=new acad.BlockRecord('Raised','pitched.dwg',false);
host.blockRecords.add(block);
const insert=new acad.Insert(block);
insert.xScale=-1;insert.yScale=2;insert.zScale=1.5;
insert.rotation=Math.PI/2;insert.insertPoint=v(100,200,8);
host.modelSpace.entities.add(insert);
const elevated=readDwg(DwgWriter.writeToBuffer(host),acad,{files:[{name:'pitched.dwg',bytes:drawing()}]});
assert.equal(elevated.faces.length,2);
assert.equal(elevated.references[0].status,'loaded');
assert.ok(elevated.faces[0].points.some(({x,y,z})=>Math.hypot(x-63,y-191.5,z-24.875)<1e-7));
assert.ok(elevated.faces[1].points.some(({x,y,z})=>Math.hypot(x-28,y-140.5,z-38)<1e-7));

for(const damage of ['curve','cycle','hole','truncated']){
  const packet=readDwg(drawing('binary',damage),acad);
  assert.ok(packet.reviewOnly);
  assert.deepEqual(packet.omitted,['3DSOLID']);
  assert.equal(packet.faces.length,0);
  assert.equal(packet.paths.length,1);
  assert.deepEqual(packet.unusableLayers,['A-ROOF']);
}
console.log('DWG SAT, SAB, planar solid and region, arbitrary axes, and unsupported topology checks passed.');

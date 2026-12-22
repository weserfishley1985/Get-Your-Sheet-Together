import assert from 'node:assert/strict';
import * as acad from './share/native/acad.mjs';
import {dwgRoofPlanes} from './share/native/rvt-roofs.mjs';
import {readDwg} from './share/native/dwg-reader.mjs';

const {CadDocument,ACadVersion,DwgWriter,Layer,XYZ,TextEntity,Region,Solid3D}=acad;
const v=(x,y,z=0)=>new XYZ(x,y,z);
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' vs '+y);
const minus=(a,b)=>a.map((x,i)=>x-b[i]);
const norm=a=>a.map(x=>x/Math.hypot(...a));
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];

// Build a fresh, paired edge topology, including the underside of the roof.
// Body placement is distinct from both DWG vertex and INSERT coordinates.
function body(vertices,polygons,binary,arcs={},cylinders={}){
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
  polygons.forEach((section,i)=>{
    const boundaries=Array.isArray(section[0])?section:[section];
    const loops=boundaries.map(()=>put('loop',none,none));
    const face=faces[i],loop=loops[0];
    let plane;
    if(cylinders[i])plane=put('cone-surface',none,...cylinders[i],'I','I',0,1,'forward','I','I','I','I');
    else{
      const [p,q,r]=boundaries[0].map(j=>vertices[j]);
      const u=norm(minus(q,p)),n=norm(cross(u,minus(r,p)));
      plane=put('plane-surface',none,p,n,u,'forward_v','I','I','I','I');
    }
    face.params.push(faces[i+1]?.ref??none,loop.ref,shell.ref,none,plane.ref,'forward',
      ...(polygons.length===1?['double','out']:['single']));
    boundaries.forEach((indices,j)=>{
      const loop=loops[j];
      loop.params[1]=loops[j+1]?.ref??none;
      const co=indices.map(()=>put('coedge',none));
      loop.params.push(co[0].ref,face.ref);
      indices.forEach((a,k)=>{
        const b=indices[(k+1)%indices.length],tag=[Math.min(a,b),Math.max(a,b)].join('/');
        let item=edges.get(tag),other=item?.co;
        const e=co[k];
        if(!item){
          const delta=minus(vertices[b],vertices[a]);
          const arc=arcs[tag];
          const curve=arc?put('ellipse-curve',none,...arc.data,'I','I'):put('straight-curve',none,vertices[a],norm(delta),'I','I');
          const edge=put('edge',none,nodes[a].ref,0,nodes[b].ref,arc?arc.span:Math.hypot(...delta),e.ref,curve.ref,'forward','unknown');
          item={edge,co:e};
          edges.set(tag,item);
          for(const j of [a,b])if(nodes[j].params[1]===none)nodes[j].params[1]=edge.ref;
        }else other.params[3]=e.ref;
        e.params.push(co[(k+1)%co.length].ref,co[(k+co.length-1)%co.length].ref,other?.ref??none,
          item.edge.ref,other?'reversed':'forward',loop.ref,...(binary?[0]:[]),none);
      });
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
function drawing(mode='through',binary=true){
  const doc=new CadDocument();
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
  const regionOnly=['ovals','crossing','arc','badArc','disjoint'].includes(mode);
  const part=regionOnly?new Region():new Solid3D();
  part.modelerFormatVersion=binary?2:1;
  const top=[[-1.5,-1.5,12],[49.5,-1.5,12],[49.5,33.5,12],[-1.5,33.5,12]];
  if(mode==='arc'||mode==='badArc'){
    // One half ellipse projects past the north wall. The chord is not the edge.
    part.binaryData=body([...top,[30,33.5,12],[20,33.5,12]],[[0,1,2,4,5,3]],binary,{
      '4/5':{data:[[25,33.5,12],[0,0,1],[5,0,0],.6],span:mode==='arc'?Math.PI:Math.PI/2}
    });
  }else if(regionOnly){
    const center=mode==='crossing'?15:mode==='disjoint'?60:32;
    part.binaryData=body([...top,[16,8,12],[center+3,8,12]],[[[0,1,2,3],[4],[5]]],binary,{
      '4/4':{data:[[14,8,12],[0,0,-1],[2,0,0],1],span:2*Math.PI},
      '5/5':{data:[[center,8,12],[0,0,-1],[3,0,0],.5],span:2*Math.PI}
    });
  }else if(mode==='bore'){
    const upper=[[0,1,2,3],[4]],lower=[[8,7,6,5],[9]];
    const rings=[upper,lower,[0,5,6,1],[1,6,7,2],[2,7,8,3],[3,8,5,0],[[4],[9]]];
    const cyl=[[14,8,10],[0,0,1],[2,0,0],1];
    part.binaryData=body([...top,[16,8,12],...top.map(([x,y])=>[x,y,10]),[16,8,10]],rings,binary,{
      '4/4':{data:[[14,8,12],[0,0,-1],[2,0,0],1],span:2*Math.PI},
      '9/9':{data:cyl,span:2*Math.PI}
    },{6:cyl});
  }else{
    const vertices=[...roof,[6,4,14],[10,4,14],[10,8,16],[6,8,16],[6,4,10],[10,4,10],[10,8,10],[6,8,10]];
    const rings=sides.slice();
    rings[0]=[sides[0],[10,13,12,11]];
    rings[6]=[sides[6],[14,15,16,17]];
    rings.push([10,11,15,14],[11,12,16,15],[12,13,17,16],[13,10,14,17]);
    if(mode==='broken')rings.pop();
    part.binaryData=body(vertices,rings,binary);
  }
  add(part,'A-ROOF');
  for(const [i,value] of ['Eave height 12 ft','South Elevation','Window 4 ft x 3 ft offset 10 ft sill 3 ft','Door 3 ft x 7 ft offset 25 ft threshold 0 ft'].entries()){
    const text=new TextEntity(value);
    text.insertPoint=v(13,42-2*i);text.height=.6;add(text);
  }
  return DwgWriter.writeToBuffer(doc);
}

const area=r=>r.reduce((sum,a,i)=>sum+(a.x*r[(i+1)%r.length].y-a.y*r[(i+1)%r.length].x)/2,0);
const areaOf=faces=>faces.reduce((sum,f)=>sum+area(f.points),0);
const voidEdges=faces=>faces.flatMap(f=>f.edgeKinds||[]).filter(k=>k==='void').length;
for(const binary of [true,false]){
  const p=structuredClone(readDwg(drawing('through',binary),acad));
  assert.deepEqual(p.omitted,[]);
  assert.equal(p.reviewOnly,false);
  assert.equal(p.faces.length,2);
  assert.equal(p.faces[0].holes.length,1);
  const hole=p.faces[0].holes[0];
  close(area(hole),-16);
  for(const q of hole){
    assert.ok([16,20].includes(q.x));
    assert.ok([24,28].includes(q.y));
    close(q.z,14+(q.y-24)/2);
  }
  const pieces=dwgRoofPlanes(p.faces);
  close(areaOf(pieces),1769);
  assert.equal(voidEdges(pieces),4);
  assert.ok(pieces.every(f=>!f.holes));
  // No cutout may be covered by a roof strip, even after partition.
  for(const f of pieces){
    const x=f.points.map(q=>q.x),y=f.points.map(q=>q.y);
    assert.ok(Math.max(...x)<=16||Math.min(...x)>=20||Math.max(...y)<=24||Math.min(...y)>=28);
  }
  for(const mode of ['ovals','bore','arc']){
    const p=readDwg(drawing(mode,binary),acad);
    assert.deepEqual(p.omitted,[]);
    assert.ok(p.reviewOnly);
    assert.match(p.notes.join(' '),/elliptical/);
    const pieces=dwgRoofPlanes(p.faces);
    const holes=mode==='arc'?0:mode==='bore'?1:2;
    assert.equal(p.faces[0].holes?.length??0,holes);
    assert.ok(voidEdges(pieces)>=24*holes);
    const expected=1785+Math.PI*(mode==='arc'?7.5:mode==='bore'?-4:-8.5);
    assert.ok(Math.abs(areaOf(pieces)-expected)<.25);
  }
  for(const mode of ['broken','badArc','crossing','disjoint']){
    const p=readDwg(drawing(mode,binary),acad);
    assert.ok(p.reviewOnly);
    assert.equal(p.faces.length,0);
    assert.equal(p.paths.length,1);
    assert.deepEqual(p.unusableLayers,['A-ROOF']);
  }
}
console.log('Solid and region voids, cylindrical openings, ACIS arcs and roof partition checks passed.');

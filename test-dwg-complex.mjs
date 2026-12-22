import assert from 'node:assert/strict';
import * as acad from './share/native/acad.mjs';
import {readDwg,readDwgSet} from './share/native/dwg-reader.mjs';

// Real binary AC1032 fixtures, generated in memory from fresh documents.
const {CadDocument,ACadVersion,DwgWriter,Line,Layer,XYZ,TextEntity,LwPolyline,XY,Insert,BlockRecord,Face3D,Mesh,Ellipse,Spline}=acad;
const v=(x,y,z=0)=>new XYZ(x,y,z);
function drawing(unit=2){
  const d=new CadDocument();
  d.header.version=ACadVersion.AC1032;
  d.header.insUnits=unit;
  const layer=name=>{const l=new Layer(name);d.layers.add(l);return l;};
  const add=(item,l)=>{if(l)item.layer=l;d.modelSpace.entities.add(item);return item;};
  const attach=(file,name='Xref',overlay=false)=>{
    const record=new BlockRecord(name,file,overlay);
    d.blockRecords.add(record);
    return add(new Insert(record));
  };
  const label=(value,x,y)=>{const t=add(new TextEntity(value)); t.insertPoint=v(x,y);t.height=.6;return t;};
  const outline=(pts,l)=>{
    const poly=add(new LwPolyline(pts.map(([x,y])=>new XY(x,y))),l);
    poly.isClosed=true;
    return poly;
  };
  return {d,layer,add,attach,label,outline,bytes:()=>DwgWriter.writeToBuffer(d)};
}
function gableHost(file='.\\Links\\ROOF.dwg',three=false){
  const {outline,layer,attach,label,bytes}=drawing();
  outline([[10,20],[58,20],[58,52],[10,52]],layer('A-WALL-EXTR'));
  label('Eave height 12 ft',13,48);
  if(!three)label('Roof pitch 6/12',13,46);
  label('South Elevation',13,29);
  label('Window 4 ft x 3 ft offset 10 ft sill 3 ft',13,27);
  label('Door 3 ft x 7 ft offset 25 ft threshold 0 ft',13,25);
  attach(file,'Assembly').insertPoint=v(10,20);
  return bytes();
}
function roofDrawing(three=false){
  const {outline,layer,add,bytes}=drawing(),l=layer('A-ROOF');
  if(three){
    const a=v(-1.5,16,20),b=v(49.5,16,20);
    for(const [p,q,r,s] of [
      [v(-1.5,-1.5,11.25),v(49.5,-1.5,11.25),b,a],
      [a,b,v(49.5,33.5,11.25),v(-1.5,33.5,11.25)]
    ])add(Object.assign(new Face3D(),{firstCorner:p,secondCorner:q,thirdCorner:r,fourthCorner:s}),l);
  }else{
    outline([[-1.5,-1.5],[49.5,-1.5],[49.5,33.5],[-1.5,33.5]],l);
    add(new Line(v(-1.5,16),v(49.5,16)),layer('A-ROOF-RIDGE'));
  }
  return bytes();
}

function custom(){
  const {outline,layer,add,bytes}=drawing();
  const poly=outline([[0,0],[10,0],[10,4],[0,4]],layer('Bulges'));
  poly.vertices[0].bulge=1;
  poly.vertices[2].bulge=-.25;
  const el=add(new Ellipse(),layer('Ellipse'));
  el.center=v(0,0); el.majorAxisEndPoint=v(7,0); el.radiusRatio=.5;
  const spline=add(new Spline(),layer('Spline'));
  spline.degree=2;spline.controlPoints.push(v(0,0),v(5,10),v(10,0));spline.knots.push(0,0,0,1,1,1);
  const mesh=add(new Mesh(),layer('A-ROOF'));
  mesh.vertices.push(v(0,0,0),v(10,0,0),v(10,10,5),v(0,10,5));mesh.faces.push([0,1,2,3]);
  return bytes();
}

const file=(name,bytes)=>({name,bytes});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' versus '+b);
const roof=file('roof.dwg',roofDrawing());
const host=file('linked-host.dwg',gableHost());
const expected=structuredClone(readDwgSet([roof,host],acad));
assert.equal(expected.length,1);
assert.equal(expected[0].name,host.name);
const p=expected[0].packet;
assert.equal(p.reviewOnly,false);
assert.deepEqual(p.references,[{name:'ROOF.dwg',status:'loaded'}]);
assert.equal(p.paths.length,3);
assert.deepEqual(p.paths[1].points[0],{x:8.5,y:18.5});
assert.deepEqual(p.paths[2].points,[{x:8.5,y:36},{x:59.5,y:36}]);
assert.deepEqual(readDwg(host.bytes,acad,{name:host.name,files:[roof,host]}),p);
assert.equal(readDwgSet([host,roof,file('other.dwg',custom())],acad).length,2);
const pitched=file('linked-3d.dwg',gableHost('planes.dwg',true));
const planes=file('planes.dwg',roofDrawing(true));
const three=readDwgSet([planes,pitched],acad)[0].packet;
assert.equal(three.faces.length,2);
assert.deepEqual(three.faces[0].points,[{x:8.5,y:18.5,z:11.25},{x:59.5,y:18.5,z:11.25},{x:59.5,y:36,z:20},{x:8.5,y:36,z:20}]);

const missing=readDwg(host.bytes,acad);
assert.equal(missing.reviewOnly,true);
assert.deepEqual(missing.references,[{name:'ROOF.dwg',status:'missing'}]);
const failed=readDwgSet([host,file('roof.dwg',new Uint8Array(512))],acad);
assert.equal(failed[0].packet.references[0].status,'failed');
assert.equal(failed[0].packet.reviewOnly,true);
const duplicate=[file('folder1/ROOF.dwg',roof.bytes),file('folder2/roof.dwg',roof.bytes)];
const ambiguous=readDwgSet([host,...duplicate],acad);
assert.equal(ambiguous.length,1);
assert.equal(ambiguous[0].packet.reviewOnly,true);
assert.equal(ambiguous[0].packet.references[0].status,'ambiguous');
assert.equal(ambiguous[0].packet.paths.length,1);
const match=readDwgSet([file('folder1/host.dwg',gableHost('.\\roof.dwg')),...duplicate],acad);
assert.equal(match.length,2);
assert.deepEqual(match[0].packet.references,[{name:'roof.dwg',status:'loaded'}]);
for(const path of ['C:\\DO NOT DISCLOSE\\roof.dwg','\\\\private\\folder\\roof.dwg','https://example.invalid/drop/roof.dwg']){
  const q=readDwg(gableHost(path),acad);
  assert.deepEqual(q.references,[{name:'roof.dwg',status:'missing'}]);
}
const cycle=readDwgSet([file('a.dwg',gableHost('b.dwg')),file('b.dwg',gableHost('A.dwg'))],acad);
assert.equal(cycle.length,1);
assert.equal(cycle[0].packet.reviewOnly,true);
assert.equal(cycle[0].packet.references[1].status,'cycle');
assert.equal(cycle[0].packet.paths.length,2);
const loop=drawing();
loop.attach('a.dwg','Peer');
loop.attach('roof.dwg','Roof');
const withLeaf=readDwgSet([roof,file('b.dwg',loop.bytes()),file('a.dwg',gableHost('b.dwg'))],acad);
assert.equal(withLeaf.length,1);
assert.equal(withLeaf[0].packet.reviewOnly,true);
assert.equal(withLeaf[0].packet.paths.length,3);
const bare=drawing();
bare.attach('roof.dwg');
const incomplete=readDwg(bare.bytes(),acad);
assert.equal(incomplete.reviewOnly,true);
assert.equal(incomplete.paths.length,0);
assert.deepEqual(incomplete.references,[{name:'roof.dwg',status:'missing'}]);

const inner=drawing();
inner.d.header.modelSpaceInsertionBase=v(2,3,1);
const nested=inner.attach('..\\building\\planes.dwg','Slopes');
nested.insertPoint=v(2,3,1);
nested.rotation=Math.PI/2;
nested.xScale=2;nested.yScale=3;nested.zScale=4;
const outer=drawing();
const wrap=outer.attach('levels/FLOOR.dwg','Container');
wrap.insertPoint=v(30,50,7);
const cascade=readDwgSet([file('levels/floor.dwg',inner.bytes()),file('host.dwg',outer.bytes()),file('building/planes.dwg',planes.bytes)],acad);
assert.equal(cascade.length,1);
const together=cascade[0].packet;
assert.equal(together.reviewOnly,false);
assert.equal(together.references.length,2);
const corner=together.faces[0].points[0];
close(corner.x,34.5);close(corner.y,47);close(corner.z,52);
const overlay=drawing();
overlay.label('Host',0,0);
overlay.attach('planes.dwg','Slopes',true);
const noOverlay=readDwgSet([file('levels/floor.dwg',overlay.bytes()),file('host.dwg',outer.bytes()),planes],acad);
assert.equal(noOverlay.length,1);
assert.equal(noOverlay[0].packet.faces.length,0);
assert.equal(noOverlay[0].packet.references[1].status,'overlay');
assert.equal(readDwgSet([file('floor.dwg',overlay.bytes()),planes],acad)[0].packet.faces.length,2);

const hidden=drawing();
hidden.layer('Assembly|A-ROOF').isOn=false;
hidden.attach('roof.dwg','Assembly');
const visible=readDwgSet([file('host.dwg',hidden.bytes()),roof],acad)[0].packet.paths;
assert.deepEqual(visible.map(p=>p.layer),['A-ROOF-RIDGE']);

const curves=readDwg(custom(),acad);
assert.deepEqual(curves.omitted,[]);
assert.deepEqual(curves.unusableLayers,['Bulges','Ellipse','Spline']);
assert.equal(curves.faces.length,1);
assert.deepEqual(curves.faces[0].points[2],{x:10,y:10,z:5});
const [bulge,ellipse,spline,mesh]=curves.paths.map(p=>p.points);
assert.deepEqual(bulge.at(-1),bulge[0]);
close(bulge[12].x,5);close(bulge[12].y,-5);
close(ellipse[12].x,0);close(ellipse[12].y,3.5);
close(spline[12].x,5);close(spline[12].y,5);
assert.deepEqual(mesh.at(-1),mesh[0]);
const shape=drawing();
shape.outline([[0,0],[20,0],[20,8],[12,8],[12,15],[0,15]],shape.layer('A-WALL-EXTR'));
const concave=readDwg(shape.bytes(),acad).paths[0];
assert.equal(concave.points.length,7);
assert.deepEqual(concave.points[3],{x:12,y:8});
assert.equal(concave.layer,'A-WALL-EXTR');

for(const [kind,Vertex] of [['PolyfaceMesh',acad.VertexFaceMesh],['PolygonMesh',acad.PolygonMeshVertex],['Polyline3D',acad.Vertex3D],['Insert']]){
  const {add,bytes,layer,label,attach}=drawing(kind==='Insert'?2:1);
  label('X',0,0);
  if(kind==='Insert'){
    const e=attach('roof.dwg');
    e.rowCount=2;e.rowSpacing=60;e.columnCount=3;e.columnSpacing=70;
  }else{
    const e=new acad[kind]();
    const points=[v(0,0,60),v(120,0,60),v(120,120,120),v(0,120,120)];
    if(kind==='PolygonMesh'){e.mVertexCount=2;e.nVertexCount=2;[points[2],points[3]]=[points[3],points[2]];}
    for(const p of points)e.vertices.push(Object.assign(new Vertex(),{location:p}));
    if(kind==='PolyfaceMesh')e.faces.push(Object.assign(new acad.VertexFaceRecord(),{index1:1,index2:2,index3:-3,index4:4}));
    if(kind==='Polyline3D')e.isClosed=true;
    add(e,layer('A-ROOF'));
    // Classic POLYLINE vertex children need their own DWG object handles.
    let i=1500;
    for(const vv of [...e.vertices,...(e.faces||[])]){vv.owner=e;vv.handle=i++;}
  }
  const b=bytes();
  const data=readDwg(b,acad,{files:[roof]});
  assert.deepEqual(data.omitted,[]);
  if(kind==='Insert'){
    assert.equal(data.paths.length,12);
    assert.deepEqual(data.paths.at(-1).points[0],{x:138.5,y:76});
  }else{
    assert.equal(data.faces.length,1);
    assert.deepEqual(data.faces[0].points.map(p=>p.z).sort((a,b)=>a-b),[5,5,10,10]);
    assert.ok(data.faces[0].points.some(p=>p.x===10&&p.y===10&&p.z===10));
  }
}
const reverse=drawing();
reverse.attach('roof.dwg').normal=v(0,0,-1);
const reflected=readDwg(reverse.bytes(),acad,{files:[roof]});
assert.deepEqual(reflected.paths[0].points[0],{x:1.5,y:-1.5});
assert.deepEqual(reflected.paths[1].points[1],{x:-49.5,y:16});
assert.throws(()=>readDwgSet(Array(9).fill(host),acad),/limits/);
console.log('Native DWG attachments, transforms, visibility, ambiguity, cycles, 3D faces, meshes and curves passed.');

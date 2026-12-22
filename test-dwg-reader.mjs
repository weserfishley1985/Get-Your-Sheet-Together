import assert from 'node:assert/strict';
import {readDwg} from './share/native/dwg-reader.mjs';
import * as acad from './share/native/acad.mjs';
const {CadDocument,ACadVersion,DwgWriter,Line,Layer,XYZ,TextEntity,MText,LwPolyline,XY,Insert,BlockRecord}=acad;

// Independent, in-memory binary fixtures. No saved project or intermediate exchange file.
function example(version='AC1032',shift=0) {
  const doc=new CadDocument();
  doc.header.version=ACadVersion[version];
  doc.header.insUnits=2;
  const layer=name=>{const l=new Layer(name);doc.layers.add(l);return l;};
  const walls=layer('A-WALL-EXTR'),roof=layer('A-ROOF'),ridge=layer('A-ROOF-RIDGE'),notes=layer('Notes');
  const add=(entity,l)=>{entity.layer=l;doc.modelSpace.entities.add(entity);return entity;};
  const width=48+shift;
  const pt=(x,y)=>new XYZ(x,y,0);
  const wall=new LwPolyline([new XY(0,0),new XY(width,0),new XY(width,32),new XY(0,32)]);
  wall.isClosed=true;add(wall,walls);
  const polygon=[pt(-1.5,-1.5),pt(width+1.5,-1.5),pt(width+1.5,33.5),pt(-1.5,33.5)];
  polygon.forEach((p,i)=>add(new Line(p,polygon[(i+1)%4]),roof));
  add(new Line(pt(-1.5,16),pt(width+1.5,16)),ridge);
  const title=add(new MText('Eave height 12 ft\\PRoof pitch 6/12'),notes);
  title.insertPoint=pt(3,28);title.height=.68;
  ['South Elevation','Window 4 ft x 3 ft offset 10 ft sill 3 ft','Door 3 ft x 7 ft offset 25 ft threshold 0 ft'].forEach((value,i)=>{
    const label=add(new TextEntity(value),notes);
    label.insertPoint=pt(3,12-2*i);label.height=.68;
  });
  return DwgWriter.writeToBuffer(doc);
}

for(const version of ['AC1015','AC1018','AC1021','AC1024','AC1027','AC1032']){
  const bytes=example(version);
  assert.equal(String.fromCharCode(...bytes.slice(0,6)),version);
  const offset=new Uint8Array(bytes.length+30);offset.set(bytes,12);
  const packet=structuredClone(readDwg(offset.subarray(12,12+bytes.length),acad));
  assert.equal(packet.unit,2);
  assert.deepEqual(packet.paths.map(p=>p.layer),['A-WALL-EXTR','A-ROOF','A-ROOF','A-ROOF','A-ROOF','A-ROOF-RIDGE']);
  assert.deepEqual(packet.paths[0].points,[{x:0,y:0},{x:48,y:0},{x:48,y:32},{x:0,y:32},{x:0,y:0}]);
  assert.deepEqual(packet.paths.at(-1).points,[{x:-1.5,y:16},{x:49.5,y:16}]);
  assert.deepEqual(packet.texts.map(t=>t.text),['Eave height 12 ft','Roof pitch 6/12','South Elevation',
    'Window 4 ft x 3 ft offset 10 ft sill 3 ft','Door 3 ft x 7 ft offset 25 ft threshold 0 ft']);
  assert.deepEqual(packet.omitted,[]);
}
assert.equal(readDwg(example('AC1032',10),acad).paths[0].points[1].x,58);
assert.equal(readDwg(example('AC1014'),acad).unit,0); // R14 fixture does not store INSUNITS.

function nested() {
  const doc=new CadDocument();
  doc.header.version=ACadVersion.AC1032;
  doc.header.insUnits=4;
  const wall=new Layer('A-WALL');
  const hidden=new Layer('Hidden');
  const frozen=new Layer('Frozen');
  doc.layers.add(wall);doc.layers.add(hidden);doc.layers.add(frozen);
  hidden.isOn=false;frozen.layerFlags=1;
  const unit=new BlockRecord('Nested');
  doc.blockRecords.add(unit);
  unit.blockEntity.basePoint=new XYZ(2,3,0);
  unit.entities.add(new Line(new XYZ(2,3,0),new XYZ(12,3,0)));
  const note=new TextEntity('Height');
  note.insertPoint=new XYZ(2,3,0);
  unit.entities.add(note);
  const outer=new BlockRecord('Assembly');
  doc.blockRecords.add(outer);
  const child=new Insert(unit);
  child.insertPoint=new XYZ(10,4,0);
  child.xScale=2;child.yScale=3;
  outer.entities.add(child);
  const assembly=new Insert(outer);
  assembly.layer=wall;
  assembly.insertPoint=new XYZ(30,50,0);
  assembly.rotation=Math.PI/2;
  doc.modelSpace.entities.add(assembly);
  for(const layer of [hidden,frozen,wall]){
    const line=new Line(new XYZ(0,0,0),new XYZ(100,100,0));
    line.layer=layer;
    if(layer===wall)line.isInvisible=true;
    doc.modelSpace.entities.add(line);
  }
  return DwgWriter.writeToBuffer(doc);
}
const n=readDwg(nested(),acad);
assert.equal(n.unit,4);
assert.equal(n.paths.length,1);
assert.equal(n.paths[0].layer,'A-WALL');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' versus '+b);
close(n.paths[0].points[0].x,26);
close(n.paths[0].points[0].y,60);
close(n.paths[0].points[1].x,26);
close(n.paths[0].points[1].y,80);
assert.equal(n.texts[0].text,'Height');
close(n.texts[0].x,26);close(n.texts[0].y,60);
close(n.texts[0].height,3);close(n.texts[0].rotation,Math.PI/2);

const bad=new Uint8Array(512);
assert.throws(()=>readDwg(bad,acad),/version/);
assert.throws(()=>readDwg(new Uint8Array(20),acad),/could not be read/);
assert.throws(()=>readDwg(new Uint8Array(32*1024*1024+1),acad),/limits/);
bad.set(new TextEncoder().encode('AC1032'));
assert.throws(()=>readDwg(bad,acad),/could not be read|No supported/);
console.log('DWG native entity, coordinate, layer, unit and boundary checks passed.');

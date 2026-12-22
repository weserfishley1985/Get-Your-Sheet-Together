import assert from 'node:assert/strict';
import * as acad from './share/native/acad.mjs';
import {readDwg} from './share/native/dwg-reader.mjs';

// Real binary AC1032 fixtures, generated in memory from fresh documents.
const {CadDocument,ACadVersion,DwgWriter,Line,Layer,XYZ,TextEntity,LwPolyline,XY,Mesh}=acad;
const v=(x,y,z=0)=>new XYZ(x,y,z);
function drawing(unit=2){
  const d=new CadDocument();
  d.header.version=ACadVersion.AC1032;
  d.header.insUnits=unit;
  const layer=name=>{const l=new Layer(name);d.layers.add(l);return l;};
  const add=(item,l)=>{if(l)item.layer=l;d.modelSpace.entities.add(item);return item;};
  const label=(value,x,y)=>{const t=add(new TextEntity(value)); t.insertPoint=v(x,y);t.height=.6;return t;};
  const outline=(pts,l)=>{
    const poly=add(new LwPolyline(pts.map(([x,y])=>new XY(x,y))),l);
    poly.isClosed=true;
    return poly;
  };
  return {d,layer,add,label,outline,bytes:()=>DwgWriter.writeToBuffer(d)};
}

import {dwgRoofPlanes} from './share/native/rvt-roofs.mjs';
import {nativeDrawing} from './dist/plan-dxf.mjs';
import {analyzeDwg} from './dist/dwg-geometry.mjs';
const rect=[[0,0],[48,0],[48,32],[0,32]];
function sample(test){
  const {add,outline,layer,label,bytes}=drawing();
  const roof=layer('A-ROOF'),wall=layer('A-WALL-EXTR');
  outline(rect,wall);
  label('Eave height 12 ft',4,12);
  if(test==='xyz'||test==='wrong'||test==='off'){
    const front=[[0,0,12],[48,0,12],[48,12,18],[48,32,12],[0,32,12],[0,12,18]];
    for(const [i,p] of front.entries())add(new Line(v(...p),v(...front[(i+1)%6])),roof);
    add(new Line(v(0,12,18),v(48,12,test==='off'?17:18)),layer(test==='wrong'?'A-ROOF-VALLEY':'A-ROOF-RIDGE'));
  }else if(test==='ocspoly'){
    const s=Math.sqrt(1.25);
    const poly=outline([[0,6/s],[48,6/s],[48,46/s],[0,46/s]],roof);
    poly.normal=v(0,-.5/s,1/s);poly.elevation=12/s;
  }else if(test==='smooth'){
    const mesh=add(new Mesh(),roof);mesh.subdivisionLevel=1;
    mesh.vertices.push(...rect.map(([x,y])=>v(x,y,12+y/2)));mesh.faces.push([0,1,2,3]);
  }else{
    const h=add(new acad.Hatch(),roof);h.elevation=12;h.isSolid=true;
    const loop=(points,flags=3)=>{
      const path=new acad.HatchBoundaryPath(),p=new acad.HatchBoundaryPathPolyline();
      p.vertices.push(...points.map(a=>v(...a)));p.isClosed=true;
      path.edges.push(p);path.flags=flags;h.paths.push(path);
    };
    loop(rect);
    if(test==='hatch')loop([[12,14],[16,14],[16,18],[12,18]],2);
    if(test==='arc'){
      const path=new acad.HatchBoundaryPath(),arc=new acad.HatchBoundaryPathArc();
      arc.center=new XY(14,16);arc.radius=2;arc.startAngle=0;arc.endAngle=Math.PI*2;arc.counterClockWise=true;
      path.edges.push(arc);h.paths.push(path);
    }
    if(test==='invalid')loop([[12,12],[16,16],[12,16],[16,12]],2);
  }
  return bytes();
}
const make=test=>readDwg(sample(test),acad);
const analyze=packet=>{
  packet.faces=dwgRoofPlanes(packet.faces);
  const page=nativeDrawing(packet,'dwg').pages[0];
  return analyzeDwg(page,{values:{wallHeight:12},notes:[],openings:[]},'measured.dwg');
};
const wire=analyze(make('xyz'));
assert.ok(wire.ready,wire.reason);
assert.equal(wire.ready.revit.faces.length,2);
const pitches=wire.ready.revit.faces.map(f=>Math.round(f.pitch*10)).sort();
assert.deepEqual(pitches,[36,60]);
assert.equal(analyze(make('wrong')).ready,null);
assert.equal(analyze(make('off')).ready,null);
const through=analyze(make('hatch'));
assert.ok(through.ready,through.reason);
assert.equal(through.ready.revit.faces.flatMap(f=>f.edges).filter(e=>e==='Flashing').length,4);
const area=faces=>faces.reduce((n,{points})=>n+points.reduce((sum,p,i)=>{
  const q=points[(i+1)%points.length];return sum+(p.x*q.y-p.y*q.x)/2;
},0),0);
assert.equal(area(through.ready.revit.faces),1520);
assert.equal(through.ready.revit.reviewOnly,true);
const arc=analyze(make('arc'));
assert.ok(arc.ready,arc.reason);
assert.ok(Math.abs(area(arc.ready.revit.faces)-(1536-4*Math.PI))<.05);
assert.equal(make('invalid').faces.length,0);
const inclined=analyze(make('ocspoly'));
assert.ok(inclined.ready,inclined.reason);
assert.ok(Math.abs(inclined.ready.revit.faces[0].pitch-6)<.001);
assert.ok(Math.abs(area(inclined.ready.revit.faces)-1536)<.001);
const smooth=make('smooth');
assert.equal(smooth.faces.length,8);assert.ok(smooth.reviewOnly);
assert.ok(analyze(smooth).ready);
console.log('3D line elevations, tilted planes, smooth mesh facets and DWG hatch voids passed.');

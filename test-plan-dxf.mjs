import assert from 'node:assert/strict';
import {readPlanDxf} from './dist/plan-dxf.mjs';
import {recognizePlan} from './dist/plan-recognition.mjs';

const encode=s=>new TextEncoder().encode(s);
const data=(objects,unit=2,before=[])=>encode([
  999,'CAD drawing',0,'SECTION',2,'HEADER',9,'$INSUNITS',70,unit,0,'ENDSEC',
  ...before,0,'SECTION',2,'ENTITIES',...objects,0,'ENDSEC',0,'EOF',''
].join('\r\n'));
const line=(layer,x,y,x1,y1)=>[0,'LINE',8,layer,10,x,20,y,11,x1,21,y1];
const rect=(layer,l,b,r,t)=>[0,'LWPOLYLINE',8,layer,90,4,70,1,10,l,20,b,10,r,20,b,10,r,20,t,10,l,20,t];
const label=(text,x=4,y=8)=>[0,'TEXT',8,'Notes',10,x,20,y,40,1,1,text];
const footprint=rect('A-WALL-EXTR',0,0,40,20);
const roof=rect('A-ROOF',-2,-2,42,22);
const ridge=line('A-ROOF-RIDGE',-2,10,42,10);
const text=[0,'MTEXT',8,'Notes',10,3,20,10,40,1,3,'{\\fArial;Eave height 12\'',1,'\\PRoof pitch 6/12}'];
const hidden=[0,'SECTION',2,'TABLES',0,'TABLE',2,'LAYER',0,'LAYER',2,'OFF',62,-7,0,'LAYER',2,'Frozen',70,1,0,'ENDTAB',0,'ENDSEC'];
const doc=readPlanDxf(data([
  ...footprint,...roof,...ridge,...text,...label('Roof pitch 9/12'),67,1,
  ...label('Roof pitch 9/12'),60,1,...label('Roof pitch 9/12').map(x=>x==='Notes'?'off':x),
  ...label('Roof pitch 9/12').map(x=>x==='Notes'?'Frozen':x)
],2,hidden));
assert.equal(doc.pages.length,1);
const sheet=doc.pages[0];
assert.deepEqual(sheet.lines.map(l=>l.text),["Eave height 12'",'Roof pitch 6/12']);
assert.deepEqual(sheet.dxf.values,{width:40,depth:20,overhang:2,ridge:'EW',roofType:'gable'});
const recognized=recognizePlan(doc.pages);
assert.equal(recognized.values.wallHeight,12);
assert.equal(recognized.values.pitch,6);
assert.equal(recognized.conflict,false);
const paths=await doc.paths(1);
assert.equal(paths[0].layer,'A-WALL-EXTR');
assert.equal(paths[0].length,5);
assert.equal(sheet.dxf.pointCount,12);
assert.ok(Math.abs((paths[0][1].x-paths[0][0].x)/sheet.dxf.scale-40)<1e-8);
assert.deepEqual(paths[0][0],paths[0][4]);
assert.ok(paths[0][0].y>paths[0][2].y);
assert.equal(await doc.modelAttachment(),null);
let strokes=0,labels=0;
const canvas={getContext:()=>new Proxy({}, {get:(_,key)=>()=>{
  if(key==='stroke')strokes++;
  if(key==='fillText')labels++;
}})};
const dims=await doc.renderPage(1,canvas,{maxSide:750});
assert.equal(dims.width,750);
assert.equal(strokes,3);assert.equal(labels,2);
await assert.rejects(doc.paths(2));
doc.destroy();
await assert.rejects(doc.paths(1));
await assert.rejects(doc.renderPage(1,canvas));

const result=(...args)=>readPlanDxf(data(...args)).pages[0].dxf;
const dimsOf=(...args)=>result(...args).values;
for(const [unit,scale] of [[1,12],[2,1],[4,304.8],[5,30.48],[6,.3048],[10,1/3]]){
  const p=rect('footprint',-20*scale,-10*scale,20*scale,10*scale);
  assert.deepEqual(dimsOf(p,unit),{width:40,depth:20});
}
const hip=[...footprint,...line('RIDGE',10,10,30,10),...line('HIP',10,10,0,0),...line('HIP',0,20,10,10),
  ...line('HIP',40,0,30,10),...line('HIP',40,20,30,10)];
assert.deepEqual(dimsOf(hip),{width:40,depth:20,roofType:'hip',ridge:'EW'});
assert.equal(dimsOf(hip.slice(0,-12)).roofType,undefined);
assert.equal(dimsOf([...hip,...line('VALLEY',1,1,2,2)]).roofType,undefined);
const old=[0,'POLYLINE',8,'BLDG-OUTLINE',70,1,...[[0,0],[20,0],[20,40],[0,40]].flatMap(([x,y])=>[0,'VERTEX',10,x,20,y]),0,'SEQEND'];
assert.deepEqual(dimsOf([...old,...line('RIDGE',10,40,10,0)]),{width:20,depth:40,ridge:'NS',roofType:'gable'});
const block=(name,rows)=>[0,'SECTION',2,'BLOCKS',0,'BLOCK',2,name,10,10,20,20,...rows,0,'ENDBLK',0,'ENDSEC'];
const insert=[0,'INSERT',2,'SHELL',8,'FOOTPRINT',10,9,20,8,41,2,42,1,50,90];
assert.deepEqual(dimsOf(insert,2,block('Shell',rect('0',0,0,20,12))),{width:12,depth:40});
assert.throws(()=>dimsOf(insert,2,block('SHELL',insert)),/complex/);
assert.deepEqual(dimsOf([...insert.slice(0,-1),45],2,block('SHELL',rect('0',0,0,20,12))),{});
const segments=[...line('FOOTPRINT',0,0,0,20),...line('FOOTPRINT',40,0,40,20),
  ...line('FOOTPRINT',40,0,0,0),...line('FOOTPRINT',40,20,11,20)];
assert.deepEqual(dimsOf([...segments,...line('FOOTPRINT',0,20,11,20)]),{width:40,depth:20});
assert.deepEqual(dimsOf([...segments,...line('FOOTPRINT',0,20,10,20)]),{});
assert.deepEqual(dimsOf([...footprint,...line('A-WALL-EXTR',4,5,8,9)]),{});
assert.deepEqual(dimsOf(footprint,0),{});
assert.equal(result(footprint,0).scale,null);
const printLabel=readPlanDxf(data([...footprint,...label('1/4" = 1\'')])).pages[0];
assert.equal(printLabel.lines[0].axis,'');
assert.equal(printLabel.lines[0].text,'1/4" = 1\'');
assert.deepEqual(dimsOf([...footprint,...rect('A-ROOF',-1,-2,42,22)]),{width:40,depth:20});
assert.deepEqual(dimsOf(rect('TITLEBLOCK',0,0,40,20)),{});
assert.deepEqual(dimsOf([...footprint,42,1,...label('Floor plan')]),{});
assert.deepEqual(dimsOf([...footprint,...line('RIDGE',0,8,40,8)]),{width:40,depth:20});
assert.throws(()=>readPlanDxf(encode('AutoCAD Binary DXF\0')),/ASCII/);
assert.throws(()=>readPlanDxf(encode('0\nSECTION\n2\nENTITIES\n0\nENDSEC\n')),/invalid/);
assert.throws(()=>dimsOf(line('0','NaN',0,1,2)),/invalid/);
assert.throws(()=>dimsOf([0,'CIRCLE',10,1,20,1,40,4]),/No visible/);
assert.throws(()=>dimsOf(label('a'.repeat(8193))),/complex/);
assert.throws(()=>readPlanDxf(new Uint8Array(32*1024*1024+1)),/complex/);
console.log('ASCII DXF model-space parsing, units, measurements, preview and bounds passed.');


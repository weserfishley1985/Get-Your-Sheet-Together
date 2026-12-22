import assert from 'node:assert/strict';
import {gzipSync, deflateSync} from 'node:zlib';
import {plannerFileKind,planSelection} from './dist/file-import.mjs';
import {collectPlanFiles,readPlanSet} from './dist/plan-set.mjs';
import {recognizePlan,dimensionFeet} from './dist/plan-recognition.mjs';
import {analyzeBlueprint} from './dist/auto-building.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';

const kind=(s,name='')=>plannerFileKind(Uint8Array.from(s,c=>c.charCodeAt(0)),s.length,name,'');
for(const [signature,format] of [['GIF89a','gif'],['II*\0','tiff'],['MM\0*','tiff'],['BM','bmp'],['0000ftypavif','avif'],['PK\x03\x04','zip'],['\x1f\x8b\x08','gzip'],['\x78\x9c','zlib'],['  0\r\nSECTION\r\n','dxf']])
  assert.equal(kind(signature,'x.pdf'),format);
assert.throws(()=>kind('AC1032'),/DXF/);
assert.throws(()=>kind('AutoCAD Binary DXF'),/ASCII/);
assert.throws(()=>kind('7z\xbc\xaf\x27\x1c'),/Extract/);
assert.throws(()=>kind('Rar!\x1a\x07'),/Extract/);
assert.throws(()=>kind('0000ftypheic'),/JPEG/);

const page=(number,labels)=>({number,width:1440,height:960,annotations:[],lines:labels.map((text,i)=>({text,x:40,y:30+i*25,height:12,right:200,axis:'x'}))});
const draw=async labels=>analyzeBlueprint({pages:[page(1,labels)],paths:async()=>[],
  modelAttachment:()=>assert.fail('No model lookups')},'unseen.pdf');
const metric=['ALL DIMENSIONS IN MM','BUILDING FOOTPRINT 15000 x 9000','EAVES HEIGHT 3800',
  'MONOPITCH ROOF','ROOF SLOPE 25%','LOW SIDE SOUTH','OVERHANG: 600','NORTH ELEVATION',
  'WINDOW 1500 x 1200 OFFSET 1600 SILL 1000'];
const m=await draw(metric);
assert.equal(m.ready.roof,'shed');
assert.equal(m.ready.downslope,'South');
assert.equal(m.ready.pitch,3);
assert.equal(m.ready.openings.length,1);
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,[x,y].join(' vs '));
close(m.ready.width,15/.3048);
close(m.ready.depth,9/.3048);
close(m.ready.wallHeight,3.8/.3048);
close(m.ready.roofLayout.overhang,.6/.3048);
close(m.ready.openings[0].width,1.5/.3048);
close(m.ready.openings[0].sill,1/.3048);
assert.equal((await draw(metric.slice(1))).ready,null);
assert.equal((await draw([...metric,'Building width 18000 mm'])).conflict,true);
assert.equal(dimensionFeet('15 metres'),dimensionFeet('1500 cm'));
assert.equal(dimensionFeet('1.5m'),dimensionFeet('1500 millimeters'));
assert.equal(dimensionFeet('15'),null);

const gable=['BLDG. SIZE 48 by 32 ft','SIDEWALL HT. 12 ft','Gable roof','Ridge line East to West','Roof angle 45 degrees'];
const g=await draw(gable);
assert.equal(g.ready.pitch,12);
assert.equal(g.ready.ridge,'EW');
assert.equal(g.ready.width,48);
assert.equal(g.ready.depth,32);
assert.equal((await draw(gable.slice(1))).ready,null);
assert.equal((await draw([...gable,'Roof slope 25%'])).ready,null);
assert.equal((await draw([...gable.slice(0,4),'Roof fall 1 in 4'])).ready.pitch,3);
assert.equal(recognizePlan([page(1,['Garage 60 x 30 ft','Room size 40 by 30 ft'])]).values.width,undefined);

// Closed drawn perimeter, vertical and horizontal printed dimensions and a separate
// roof sheet with a ridge. No written building size, ridge direction or roof form.
const scale=864/100,pt=(x,y)=>({x,y}),box=(l,t,w,d)=>[pt(l,t),pt(l+w,t),pt(l+w,t+d),pt(l,t+d),pt(l,t)];
const w=15/.3048*scale,d=9/.3048*scale,e=.6/.3048*scale;
const floor=page(1,['Ground floor plan','Scale 1:100','All dimensions in mm','Eave height 3.8 m']);
floor.lines.push({text:'15000',height:10,axis:'x',x:100+w/2-15,right:100+w/2+15,y:180},
  {text:'9000',height:10,axis:'y',x:80,right:110,y:200+d/2+15});
const roof=page(2,['Roof plan','Scale 1:100','Roof pitch 50%']);
const measured=await analyzeBlueprint({pages:[floor,roof],paths:async n=>n===1?[box(100,200,w,d)]:
  [box(100-e,200-e,w+2*e,d+2*e),[pt(100-e,200+d/2),pt(100+w+e,200+d/2)]]},'unseen.pdf');
assert.ok(measured.ready,measured.reason);
close(measured.ready.width,15/.3048);
close(measured.ready.depth,9/.3048);
close(measured.ready.roofLayout.overhang,.6/.3048);
assert.equal(measured.ready.ridge,'EW');
assert.equal(measured.ready.pitch,6);

function cad(text){
 const entities=text.flatMap((line,i)=>[0,'TEXT',8,'Dimensions',10,5,20,i*8,40,1,1,line]);
 return [0,'SECTION',2,'ENTITIES',...entities,0,'ENDSEC',0,'EOF',''].join('\n');
}
const one=new File([gzipSync(cad(['Building size 50 ft x 36 ft','Eave height 10 ft']))],'plan2.gz');
const two=new File([deflateSync(cad(['Hip roof','Roof pitch 4/12']))],'plan10.zz');
const doc=await readPlanSet(planSelection([two,one]));
assert.deepEqual(doc.pages.map(p=>p.sourceFile),['plan2','plan10']);
assert.deepEqual(doc.pages.map(p=>p.number),[1,2]);
const recovered=await analyzeBlueprint(doc,'test set');
assert.ok(recovered.ready,recovered.reason);
const model=buildPlanProject(createProjectState(),recovered.ready,{lat:44.9,lng:-123});
assert.equal(parseProject(JSON.parse(JSON.stringify(model))).faces.length,4);
await doc.destroy();
await assert.rejects(collectPlanFiles(new File([gzipSync(gzipSync('abc'))],'nested.gz')),/nested/);
await assert.rejects(collectPlanFiles(planSelection([one,new File(['{}'],'saved.json')])),/separately/);
await assert.rejects(collectPlanFiles(planSelection(Array(33).fill(one))),/32/);
console.log('Multi-format builds, physical scales, unit conversions, conflict and refusal checks passed.');

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scannedOutline} from './dist/scanned-outline.mjs';
import {scanContext,scanDimensions,scanRoofSheets} from './dist/scan-building.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
import {readReportModel} from './dist/report-import.mjs';
import {portableModel} from './dist/portable-model.mjs';
import {distance,project,FT} from './dist/geometry.mjs';

assert(WebAssembly.validate(readFileSync(new URL('share/openjpeg.wasm',import.meta.url))));
// A downsampled PDF image can be enlarged on the final drawing canvas.
// Simulate the two smoothing modes selected by the reader at different DPIs.
for(const smoothing of [true,false]){
 const ctx=scanContext({getContext:()=>({
  imageSmoothingEnabled:smoothing,
  getTransform(){return {a:1,b:0,c:0,d:1};},
  drawImage(){return this.imageSmoothingEnabled;}
 })});
 const image={width:800,height:400};
 assert.equal(ctx.drawImage(image,0,0,800,400,0,0,1500,750),false);
 assert.equal(ctx.drawImage(image,0,0,1400,700),false);
 assert.equal(ctx.drawImage(image,0,0,400,200),smoothing);
 assert.equal(ctx.drawImage(image,0,0),smoothing);
 ctx.getTransform=()=>({a:0,b:2,c:-2,d:0});
 assert.equal(ctx.drawImage(image,0,0),false);
 assert.equal(ctx.imageSmoothingEnabled,smoothing);
}
const width=600,height=450,data=new Uint8ClampedArray(4*width*height).fill(255);
const image={width,height,data};
const ink=(left,top,w,h)=>{
 for(let x=left;x<left+w;x++)for(let y=top;y<top+h;y++){
  const i=(y*width+x)*4;
  data[i]=data[i+1]=data[i+2]=40;
 }
};
function frame(x,y,w,h){
 ink(x,y,w,1);ink(x,y,1,h);ink(x+w-1,y,1,h);ink(x,y+h-1,w,1);
}
assert.equal(scannedOutline(image),null);
assert.equal(scannedOutline({...image,width:width*2}),null);
frame(5,5,590,440);
assert.equal(scannedOutline(image),null);
frame(125,100,320,170);
frame(306,269,90,80);
for(let x=135;x<440;x+=10)ink(x,100,1,170);
const {points}=scannedOutline(image);
assert.equal(points.length,8);
const dims=scanDimensions(points);
assert.deepEqual(dims,{left:125,top:100,width:320,depth:249});
const base=createProjectState();
base.wallPanels={width:16};
const scan={points,width:48,shape:'hip',pitch:6,eave:10,sheet:2};
const build=overrides=>buildPlanProject(base,{name:'Test',scan:{...scan,...overrides}},base.origin);
const m=parseProject(JSON.stringify(build({})));
assert(m.faces.length>4&&m.faces.every(f=>f.pitch===6));
assert.equal(m.building.parts[0].footprint.length,8);
assert.equal(m.quote.projectName,'Test');
const outline=m.outlines[0].points.map(p=>project(p,m.origin));
assert(Math.abs(Math.max(...outline.map((a,i)=>distance(a,outline[(i+1)%outline.length])))/FT-48)<.01);
assert.throws(()=>build({points:[]}));
assert.throws(()=>build({width:0}));
assert.throws(()=>build({eave:0}));
assert.throws(()=>build({pitch:0}));
assert.throws(()=>build({points:[{x:0,y:0},...points,{x:NaN,y:30}]}));
assert.equal(build({shape:'flat',pitch:0}).faces.length,1);
assert.equal(base.faces.length,0);
await assert.rejects(scanRoofSheets({pages:[{}]},AbortSignal.abort(),()=>{}));
const doc={pages:[{lines:[]}],modelAttachment:async()=>new TextEncoder().encode(JSON.stringify(portableModel(m)))};
const attached=await readReportModel(doc);
assert.equal(attached.project.faces.length,m.faces.length);
assert.equal(attached.project.quote.notes,'');
assert.equal(await readReportModel({...doc,modelAttachment:async()=>new Uint8Array([23])}),null);
assert.equal(await readReportModel({...doc,pages:[{lines:[{text:'WALL SECTION'}]}]}),null);
console.log('Scanned plan tracing, editable geometry and optional attached models passed.');


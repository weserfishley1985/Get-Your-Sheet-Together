import assert from 'node:assert/strict';
import {readSlopeMarks,scanScale} from './dist/scan-symbols.mjs';
import {highWindows} from './dist/scan-elevations.mjs';
import {buildScannedExterior,roofGraph,fitRoofHeights} from './dist/scan-exterior.mjs';
import {readScanSet,inspectScan} from './dist/scan-set.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
import {portableModel} from './dist/portable-model.mjs';
import {junctionReport} from './dist/geometry.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';

const blank=(width,height)=>({width,height,data:new Uint8Array(width*height).fill(255)});
const scan=blank(3200,300);
const rect=(image,x,y,w,h)=>{
 for(let j=y;j<y+h;j++)image.data.fill(0,j*image.width+x,j*image.width+x+w);
};
const ring=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const rise=[4,6,7,8,9,10,12,14];
const polygons=rise.map((r,i)=>{
 const x=i*350+100,y=60;
 const s=i%2?-1:1;
 for(let k=0;k<=36;k++){
  rect(scan,x+s*k,y,2,2);
  rect(scan,x+s*k,y+Math.round((36-k)*r/12),2,2);
 }
 rect(scan,x,y,2,r*3+2);
 return ring(x-80,10,160,150);
});
assert.deepEqual(readSlopeMarks(scan,polygons).map(r=>r?.pitch),rise);
assert.equal(scanScale(scan),null);
assert.equal(readSlopeMarks(blank(640,300),[polygons[0]])[0],null);
const one=inspectScan(blank(800,600),1,500);
assert.equal(await readScanSet([one],{number:1},()=>assert.fail('no floor sheet')),null);

const elevation=blank(600,600);
for(const x of [120,210]){
 rect(elevation,x,180,2,100);rect(elevation,x+60,180,2,100);
 rect(elevation,x,180,62,2);rect(elevation,x,278,62,2);
}
const view={image:elevation,x0:30,x1:540,y:550,feetPerPixel:1/20};
assert.equal(highWindows(view).length,2);
const rectangles=[ring(0,0,36,12),ring(0,12,36,12)];
rectangles.forEach(r=>r.hatch='y');
const marks=[{pitch:6,side:1},{pitch:6,side:1}];
const xy=p=>({x:p.x,y:24-p.y});
assert.equal(roofGraph(rectangles,[null,marks[1]],xy),null);
const graph=roofGraph(rectangles,marks,xy);
assert.equal(graph.joins.length,1);
assert.equal(graph.joins[0].tag,'Ridge');
const fit=fitRoofHeights(graph,[],36);
assert.equal(fit.measured,false);
assert.deepEqual(graph.faces.map(f=>f.bearing),[0,180]);
assert(graph.faces.every(f=>f.eave===10&&f.peak===16));
const base=createProjectState();base.wallPanels={width:16,show:true};
const exterior={graph,points:ring(1,1,34,22),width:34,depth:22,posts:[],views:[],anchor:fit.anchor,
 openings:[{wallIndex:0,offset:3,kind:'Door',width:3,height:7,sill:0}],source:{floor:3,roof:1}};
const draft=buildScannedExterior(base,{name:'Practice',fileName:'Practice.pdf',exterior},()=>crypto.randomUUID());
for(const p of [draft,parseProject(JSON.stringify(draft)),portableModel(draft)]){
 assert.equal(p.faces.length,2);
 assert.equal(p.wallOpenings.length,1);
 assert.equal(junctionReport(p.faces,p.origin)[0].status,'aligned');
 assert(wallPanelLayout(p).count>0);
}
assert.equal(base.faces.length,0);
console.log('Scan pitch symbols, elevation windows, roof heights, incomplete sets and editing passed.');


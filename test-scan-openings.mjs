import assert from 'node:assert/strict';
import {scanOpenings} from './dist/scan-openings.mjs';
import {readElevation} from './dist/scan-elevations.mjs';

// Draw independent plan and elevation sheets. Coordinates below are in
// feet, with the plan wall running from left to right along its lower edge.
function sheet(scale){
 const width=44*scale,height=16*scale,data=new Uint8Array(width*height).fill(255);
 const box=(x0,y0,x1,y1,ink=0)=>{
  for(let y=Math.round(y0*scale);y<=Math.round(y1*scale);y++){
   data.fill(ink,y*width+Math.round(x0*scale),y*width+Math.round(x1*scale)+1);
  }
 };
 return {width,height,data,box};
}
const near=(a,b,tolerance=.08)=>assert.ok(Math.abs(a-b)<tolerance,a+' vs '+b);
for(const scale of [24,36]){
 const plan=sheet(scale),elevation=sheet(scale);
 const points=[[2,14],[42,14],[42,2],[2,2]].map(([x,y])=>({x:x*scale,y:y*scale}));
 for(const y of [13.5,14])plan.box(2,y-.04,42,y+.04);
 // Empty door and garage gaps, a single glazed window, and a pair of
 // windows with a shared light mullion rather than a solid framing pier.
 for(const [x,w,glass] of [[4,3,true],[10,4,false],[17,9,false],[29,5,true]]){
  plan.box(x+.04,13.4,x+w-.04,14.1,255);
  if(glass)plan.box(x,13.75,x+w,13.75,170);
 }
 plan.box(31.5,13.5,31.5,14,165);
 // A partition erases one wall stroke. A thin annotation crosses a door.
 plan.box(36,13.4,39,13.6,255);
 plan.box(12,12,12,15,80);
 const openings=scanOpenings(plan,points,1/scale);
 assert(openings.every(o=>o.source==='Default height'&&o.confidence==='low'));
 assert.deepEqual(openings.map(o=>o.kind),['Window','Door','Garage door','Window','Window']);
 const starts=[2,8,15,27,29.5],widths=[3,4,9,2.5,2.5];
 const reversed=scanOpenings(plan,[...points].reverse(),1/scale);
 assert.equal(reversed.length,openings.length);
 for(const [i,o] of openings.entries()){
  assert.equal(o.wallIndex,0);
  near(o.offset,starts[i]);near(o.width,widths[i]);
  const other=reversed.at(-1-i);
  assert.equal(other.wallIndex,2);
  assert.equal(other.kind,o.kind);
  near(other.offset,40-starts[i]-widths[i]);
 }
 // Full-height jambs with an additional separately framed transom.
 for(const x of [4,7]){
  elevation.box(x,7,x,13);
  elevation.box(x,5.5,x,6.6);
 }
 elevation.box(4,5.5,7,5.5);
 for(const x of [10,14])elevation.box(x,6,x,14);
 const front={image:elevation,x0:2*scale,x1:42*scale,y:14*scale,side:'front',feetPerPixel:1/scale};
 const fitted=scanOpenings(plan,points,1/scale,[front]);
 near(fitted[0].sill,1);near(fitted[0].height,7.5);
 assert.match(fitted[0].source,/transom/);
 near(fitted[1].sill,0);near(fitted[1].height,8);
 assert.deepEqual(scanOpenings(plan,points,1/scale,[{...front,side:'rear'}]),openings);
 assert.deepEqual(scanOpenings(sheet(scale),points,1/scale),[]);
 assert.deepEqual(scanOpenings(plan,points,0),[]);
 assert.deepEqual(scanOpenings(plan,points.slice(0,2),1/scale),[]);
}

const scale=24;
function example(){
 const plan=sheet(scale),elevation=sheet(scale);
 const points=[[2,14],[42,14],[42,2],[2,2]].map(([x,y])=>({x:x*scale,y:y*scale}));
 for(const y of [13.5,14])plan.box(2,y-.04,42,y+.04);
 const front={image:elevation,x0:2*scale,x1:42*scale,y:14*scale,side:'front',number:8,feetPerPixel:1/scale};
 function opening(x,w,glass,sill,height){
  plan.box(x+.04,13.4,x+w-.04,14.1,255);
  if(glass)plan.box(x,13.75,x+w,13.75,170);
  if(height){
   const lo=14-sill,hi=lo-height;
   for(const edge of [x,x+w])elevation.box(edge,hi,edge,lo);
   for(const edge of [hi,lo])elevation.box(x,edge,x+w,edge);
  }
 }
 return {plan,elevation,opening,read:()=>scanOpenings(plan,points,1/scale,[front])};
}
{
 const {plan,opening,read}=example();
 for(const x of [4,10,16,22]){
  opening(x,3,true,x===16?3:2,x===22?0:x===16?4.5:6);
  const c=x+1.5;
  for(const i of [-.375,.375]){
   plan.box(c+i,12.625,c+i,13.375);
   plan.box(c-.375,13+i,c+.375,13+i);
  }
  if(x!==16){
   plan.box(c-.17,12.83,c-.17,13.17);plan.box(c+.17,12.83,c+.17,13.17);
   plan.box(c-.17,13,c+.17,13);
  }else plan.box(c-.15,13,c+.15,13);
 }
 const rows=read();
 assert.equal(rows.length,4);
 assert.equal(rows[0].sheet,8);
 assert.equal(rows[0].confidence,'high');
 near(rows[2].height,4.5);
 near(rows[3].height,6);near(rows[3].sill,2);
 assert.equal(rows[3].source,'Matching window marks');
 assert.equal(rows[3].confidence,'low');
 plan.box(23,12,24,13.4,255);
 assert.equal(read()[3].source,'Default height');
}
{
 const {opening,elevation,read}=example();
 for(const x of [3,8]){
  opening(x,3,false,0,9.5);
  for(const y of [6.5,6.25])elevation.box(x,y,x+3,y);
 }
 opening(13,4,false);
 for(const x of [20,31])opening(x,8,false,-1,7.5);
 const rows=read();
 near(rows[0].height,9.5);near(rows[2].height,7.5);
 assert.equal(rows[2].source,'Repeated door rails');
 assert.equal(rows[2].confidence,'low');
 for(const row of rows.slice(3)){
  near(row.height,7.5);near(row.sill,0);
  assert.equal(row.kind,'Garage door');
  assert.match(row.source,/lower slab/);
 }
}
{
 // The front of a porch is a stronger, lower stroke than its floor.
 const width=44*scale,height=30*scale,data=new Uint8Array(width*height).fill(255);
 const line=(x0,x1,y,g=0)=>data.fill(g,y*width+x0,y*width+x1+1);
 const baseline=27*scale,floor=baseline-8;
 for(let dy=-1;dy<=1;dy++)line(2*scale,42*scale,baseline+dy);
 line(2*scale,42*scale,floor,48);
 for(const x of [9*scale,13*scale]){
  const top=floor-17*scale,bottom=floor-12*scale;
  for(let y=top;y<=bottom;y++)for(const edge of [x,x+3*scale])line(edge,edge+1,y);
  for(const y of [top,bottom])line(x,x+3*scale,y);
 }
 const result=readElevation({width,height,data},{number:3,x0:2*scale,y:baseline,px:scale},1,40);
 near(result.openingDatum,8/scale);
 assert.equal(result.upper.length,2);
 for(const o of result.upper){
  near(o.height,5);near(o.sill,12);
  assert.equal(o.sheet,3);assert.match(o.source,/Elevation/);
 }
}
console.log('PASS scanned glazing, mullions, doors, garage, wall direction, calibration and transom');

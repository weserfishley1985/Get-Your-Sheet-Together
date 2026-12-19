import assert from 'node:assert/strict';
import {scanOpenings} from './dist/scan-openings.mjs';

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
 near(fitted[1].sill,0);near(fitted[1].height,8);
 assert.deepEqual(scanOpenings(plan,points,1/scale,[{...front,side:'rear'}]),openings);
 assert.deepEqual(scanOpenings(sheet(scale),points,1/scale),[]);
 assert.deepEqual(scanOpenings(plan,points,0),[]);
 assert.deepEqual(scanOpenings(plan,points.slice(0,2),1/scale),[]);
}
console.log('PASS scanned glazing, mullions, doors, garage, wall direction, calibration and transom');

import assert from 'node:assert/strict';
import {scanWallScore,scanWalls} from './dist/scan-walls.mjs';

// A synthetic shop with a clipped corner, a recessed wing and a missing
// pair of strokes across a wide door. Include double-line partitions.
function shop({thickness=7,rgba=false,omit=false,scale=1,dx=0,dy=0}={}){
 const width=1080*scale,height=780*scale,stride=rgba?4:1;
 const data=new Uint8ClampedArray(width*height*stride).fill(255);
 function stroke(x0,y0,x1,y1){
  const n=scale*Math.max(Math.abs(x1-x0),Math.abs(y1-y0));
  for(let i=0;i<=n;i++){
   const x=Math.round(scale*(x0+dx+(x1-x0)*i/n));
   const y=Math.round(scale*(y0+dy+(y1-y0)*i/n));
   const k=(x+y*width)*stride;
   data[k]=12;
   if(rgba)data[k+1]=data[k+2]=12;
  }
 }
 for(const t of [0,thickness]){
  const inset=Math.round(t*.4142);
  stroke(100+t,100+t,270,100+t);
  stroke(420,100+t,740-inset,100+t);
  stroke(740-inset,100+t,820-t,180+inset);
  if(!omit)stroke(820-t,180+inset,820-t,640-t);
  stroke(820-t,640-t,510+t,640-t);
  stroke(510+t,640-t,510+t,420-t);
  stroke(510+t,420-t,100+t,420-t);
  stroke(100+t,420-t,100+t,100+t);
  if(!omit)stroke(360+t,100+t,360+t,420-t);
 }
 // Border, notes and dimension strokes do not form walls.
 stroke(10,10,1060,10);
 stroke(20,690,840,690);
 for(let x=70;x<900;x+=50)stroke(x,684,x,695);
 return {width,height,data};
}

for(const options of [
 {thickness:5},{thickness:8,rgba:true,dx:32,dy:12},{thickness:12},{scale:4,rgba:true}
]){
 const image=shop(options),{points,score}=scanWalls(image);
 assert.ok(scanWallScore(image)>.3&&score>.5&&score<=1);
 assert.equal(points.length,7);
 const expected=[[100,100],[100,420],[510,420],[510,640],[820,640],[820,180],[740,100]];
 const v=points.map(({x,y})=>[x/(options.scale||1)-(options.dx||0),y/(options.scale||1)-(options.dy||0)]);
 const start=v.findIndex(([x,y])=>Math.hypot(x-100,y-100)<3);
 assert.ok(start>=0);
 expected.forEach(([x,y],i)=>{
  const [u,w]=v[(i+start)%v.length];
  assert.ok(Math.hypot(x-u,y-w)<4,JSON.stringify({options,i,x,y,u,w}));
 });
}
assert.equal(scanWalls(shop({omit:true})),null);
for(const blank of [null,{width:100,height:100,data:new Uint8Array(5)},
 {width:1000,height:800,data:new Uint8Array(800000).fill(255)}]){
 assert.equal(scanWallScore(blank),0);
 assert.equal(scanWalls(blank),null);
}
console.log('Scanned exterior walls passed');

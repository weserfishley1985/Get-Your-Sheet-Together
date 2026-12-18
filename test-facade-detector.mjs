import assert from 'node:assert/strict';
import {detectOpenings} from './dist/facade-detector.mjs';

// A wall is drawn in feet, including the sill above grade. Every fixture
// is generated locally, without photographs or network requests.
function wall(w=40,h=10,color=[179,170,160],resolution=30){
 const width=Math.round(w*resolution),height=Math.round(h*resolution),data=new Uint8ClampedArray(width*height*4);
 const image={width,height,data};
 function rect(x,bottom,span,rise,c){
  const l=Math.max(0,Math.round(x*width/w)),right=Math.min(width,Math.round((x+span)*width/w));
  const top=Math.max(0,Math.round((h-bottom-rise)*height/h)),end=Math.min(height,Math.round((h-bottom)*height/h));
  for(let row=top;row<end;row++)for(let col=l;col<right;col++){
   const i=4*(row*width+col);
   data[i]=c[0];data[i+1]=c[1];data[i+2]=c[2];data[i+3]=255;
  }
 }
 function siding(vertical,c){
  if(vertical)for(let i=0;i<w;i+=4/3)rect(i,0,.10,h,c);
  else for(let i=.6;i<h;i+=.55)rect(0,i,w,.065,c);
 }
 const trim=[242,240,233],blue=[33,61,86];
 function window(x,sill,width,rise,bars=true){
  rect(x,sill,width,rise,trim);
  rect(x+.15,sill+.15,width-.30,rise-.30,blue);
  if(bars){
   rect(x+width/2-.043,sill,.086,rise,trim);
   rect(x,sill+rise/2-.045,width,.09,trim);
  }
 }
 function garage(x,span=15,rise=7.5){
  rect(x,0,span,rise,[41,48,59]);
  rect(x+.13,0,span-.26,rise-.17,[235,229,220]);
  for(let j=1;j<5;j++)rect(x+.13,j*rise/5,span-.26,.08,[128,129,130]);
 }
 function weather(amplitude){
  let seed=433;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const shade=20*x/width+11*y/height-14;
   for(let c=0;c<3;c++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data[4*(y*width+x)+c]+=shade+amplitude*(seed/2**32-.5);
   }
  }
 }
 rect(0,0,w,h,color);
 return {image,rect,siding,window,garage,weather,detect:()=>detectOpenings(image,w,h)};
}
const dark=[37,43,52],light=[233,233,226];
// At most one casing thickness per side can be ambiguous at this scale.
// Thresholds refer only to these rendered fixtures, in feet.
function check(f,expected,label){
 const result=f.detect();
 assert.equal(result.length,expected.length,label+' '+JSON.stringify(result));
 for(const [i,[kind,left,width,height,sill]] of expected.entries()){
  const r=result[i];
  assert.equal(r.kind,kind,label);
  for(const [field,value,tolerance] of [['offset',left,.21],['width',width,.34],['height',height,.34],['sill',sill,.21]]){
   assert.ok(Math.abs(r[field]-value)<tolerance,label+' '+field+' '+r[field]+' vs '+value);
  }
  assert.ok(r.score>0&&r.score<=1);
  if(kind!=='Window')assert.equal(r.sill,0);
 }
}
for(const vertical of [null,false,true]){
 const f=wall();
 if(vertical!==null)f.siding(vertical,[87,81,70]);
 f.window(2,3,3,4);
 f.rect(8,0,3,7,dark);
 f.garage(14);
 f.window(32,2.5,6,4.5);
 const expected=[['Window',2,3,4,3],['Door',8,3,7,0],['Garage door',14,15,7.5,0],['Window',32,6,4.5,2.5]];
 check(f,expected,'light wall '+vertical);
 f.weather(28);
 const copy=f.image.data.slice();
 check(f,expected,'light wall, shadows and grain '+vertical);
 assert.deepEqual(f.image.data,copy);
}
for(const vertical of [true,false]){
 const f=wall(32,10,dark);
 f.siding(vertical,[95,100,110]);
 f.window(3,4,2,3,false);
 f.rect(8,0,3.5,6.67,light);
 f.garage(14);
 f.weather(22);
 check(f,[['Window',3,2,3,4],['Door',8,3.5,6.67,0],['Garage door',14,15,7.5,0]],'dark wall '+vertical);
}
for(const resolution of [9,22,38]){
 const f=wall(30,11.5,[160,172,190],resolution);
 f.siding(true,[100,120,115]);
 f.rect(2.1,0,3.12,7.6,dark);
 f.window(9.3,3,3.5,3.5);
 f.garage(17.2,8.5,8.25);
 f.weather(12);
 check(f,[['Door',2.1,3.12,7.6,0],['Window',9.3,3.5,3.5,3],['Garage door',17.2,8.5,8.25,0]],'sampling '+resolution);
}
// A thin fascia and two corner posts do not make a wall-wide garage door.
const fascia=wall(24,9);
fascia.rect(0,8.5,24,.5,dark);
fascia.rect(0,0,.14,9,dark);
fascia.rect(23.86,0,.14,9,dark);
fascia.rect(8,0,3,7,dark);
fascia.window(15,3,4,4);
check(fascia,[['Door',8,3,7,0],['Window',15,4,4,3]],'fascia and corner posts');
const stacked=wall(40,20);
for(const x of [5,10])for(const sill of [3,13])stacked.window(x,sill,4,4);
stacked.rect(20,0,3,7,dark);
stacked.rect(21,2,1.1,3,light);
stacked.garage(24);
check(stacked,[['Window',5,4,4,13],['Window',5,4,4,3],['Window',10,4,4,13],['Window',10,4,4,3],
 ['Door',20,3,7,0],['Garage door',24,15,7.5,0]],'adjacent and stacked');
const pair=wall(27,12);
pair.garage(2,9,7);pair.garage(13,10,7);
check(pair,[['Garage door',2,9,7,0],['Garage door',13,10,7,0]],'two separate panel doors');
const plain=wall();
plain.rect(3,1.5,3.5,4.1,dark);
plain.rect(9,0,3,6.8,dark);
plain.rect(17,.23,9,7.1,light);
check(plain,[['Window',3,3.5,4.1,1.5],['Door',9,3,6.8,0],['Garage door',17,9,7.33,0]],'door threshold near crop');
const frame=wall(34,10);
frame.rect(3,3,4,4,dark);
frame.rect(3.2,3.2,3.6,3.6,[179,170,160]);
check(frame,[['Window',3,4,4,3]],'high contrast rim');

for(const vertical of [null,true,false]){
 const blank=wall();
 if(vertical!==null)blank.siding(vertical,dark);
 check(blank,[],'plain or siding only');
 blank.weather(28);
 check(blank,[],'noisy blank wall');
}
const grid=wall();
grid.siding(true,dark);grid.siding(false,dark);
check(grid,[],'crisscross seams');
const clutter=wall(36,10);
clutter.siding(true,[110,105,104]);
clutter.rect(0,8.6,36,.3,dark);
clutter.rect(0,1,36,.1,dark);
clutter.rect(4,0,.4,10,light);
clutter.rect(13,0,3,2.3,dark);
clutter.rect(22,5,.75,.75,light);
clutter.rect(25,6,6,.3,dark);
clutter.weather(30);
check(clutter,[],'fascia, post, planter, light and trim');
const noise=wall(50,12);
noise.weather(180);
check(noise,[],'high-frequency color variation');
const transparent=wall();
transparent.image.data.fill(0);
check(transparent,[],'empty image');
for(const bad of [null,{}, {width:30,height:30,data:new Uint8ClampedArray(10)},
 {width:5000,height:5000,data:new Uint8ClampedArray(0)}])assert.deepEqual(detectOpenings(bad,20,10),[]);
for(const width of [-1,0,Infinity,NaN,900])assert.deepEqual(detectOpenings(plain.image,width,10),[]);
console.log('PASS calibrated wall detection, grade thresholds, contrast, muntins, panel doors, siding, clutter and empty images.');

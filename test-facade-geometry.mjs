import assert from 'node:assert/strict';
import {rectifyWall,wallChoices,streetViewURL,cameraForViewer} from './dist/facade-geometry.mjs';
import {FT,project,rad,unproject} from './dist/geometry.mjs';
import {getWalls} from './dist/walls.mjs';

const near=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b);
function ramp(width,height){
 const data=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  data.set([x,y,255-x,255-y],4*(x+width*y));
 }
 return {width,height,data};
}
const image=ramp(180,150),original=image.data.slice();
const frame=[[0,0],[180,0],[180,150],[0,150]];
const same=rectifyWall(image,frame,6,5);
assert.deepEqual(same,image);
assert.notEqual(same.data,image.data);
assert.ok(same.data instanceof Uint8ClampedArray);

// A two-channel coordinate ramp lets us check the full projective mapping
// against independently specified transforms, including the interior.
for(const transform of [
 (u,v)=>({x:90+75*u-30*v,y:20+40*u+60*v}),
 (u,v)=>({x:(112*u+14*v+18)/(1+.27*u-.11*v),y:(-4*u+96*v+30)/(1+.27*u-.11*v)})
]){
 const corners=[transform(0,0),transform(1,0),transform(1,1),transform(0,1)];
 const {width,height,data}=rectifyWall(image,corners,24,10);
 assert.equal(width,720);assert.equal(height,300);
 for(const i of [0,76,359,595,719])for(const j of [0,34,149,218,299]){
  const {x,y}=transform((i+.5)/width,(j+.5)/height);
  const offset=4*(j*width+i);
  near(data[offset],x-.5,.501);near(data[offset+1],y-.5,.501);
  near(data[offset+2],255.5-x,.501);near(data[offset+3],255.5-y,.501);
 }
}
for(const [w,h,x,y] of [[80,40,1200,600],[20,100,160,800],[60,40,1200,800]]){
 const output=rectifyWall(image,frame,w,h);
 assert.equal(output.width,x);assert.equal(output.height,y);
 assert.equal(output.data.length,4*x*y);
}
assert.deepEqual(image.data,original);
for(const bad of [null,[],frame.slice(1),[null,...frame.slice(1)],[[NaN,2],...frame.slice(1)],
 [[-1,0],...frame.slice(1)],[[0,0],[181,0],[180,150],[0,150]],
 [...frame].reverse(),[frame[0],frame[2],frame[1],frame[3]],
 [frame[0],frame[1],frame[1],frame[3]],[[0,0],[180,0],[20,20],[0,150]],
 [[0,0],[4,0],[9,0],[0,18]],[[0,0],[90,0],[90,1],[0,1]]]){
 assert.throws(()=>rectifyWall(image,bad,20,8),/corner|eave/);
}
assert.throws(()=>rectifyWall(image,[[80,15],[100,15],[180,140],[0,140]],20,8),/steep/);
for(const [w,h] of [[0,12],[-1,3],[NaN,12],[12,Infinity],[1e10,2]]){
 assert.throws(()=>rectifyWall(image,frame,w,h),/wall/);
}
for(const bad of [null,{...image,height:149},{...image,data:[]},{...image,width:1e8},{...image,width:180.1}]){
 assert.throws(()=>rectifyWall(bad,frame,20,8),/photo/);
}

const origin={lat:44,lng:-120};
const geo=([x,y])=>unproject({x:x*FT,y:y*FT},origin);
const rectangle=[[0,0],[26.1,0],[26.1,10],[0,10]];
const ccw=rectangle.map(geo),cw=[ccw[0],ccw[3],ccw[2],ccw[1]];
const legacy={origin,building:{footprint:ccw,wallHeight:10}};
const walls=wallChoices(legacy);
assert.deepEqual(walls.map(c=>c.wall),getWalls(legacy));
assert.equal(walls[0].label,'South · Wall 1 · 26.1 ft');
assert.equal(walls[2].label,'North · Wall 3 · 26.1 ft');
assert.ok(walls.every(c=>!c.reverse));
const reversed=wallChoices({...legacy,building:{...legacy.building,footprint:cw}});
walls.forEach((choice,i)=>{
 near(choice.bearing,[180,90,0,270][i]);
 const other=reversed[3-i];
 assert.equal(other.reverse,true);
 near(other.bearing,choice.bearing);
 assert.deepEqual(other.mid,choice.mid);
 assert.deepEqual(other.wall.a,choice.wall.b);
 assert.deepEqual(other.wall.b,choice.wall.a);
});

const turn=rad(30),c=Math.cos(turn),s=Math.sin(turn);
const rotated=rectangle.map(([x,y])=>geo([100+x*c-y*s,10+x*s+y*c]));
const state={origin,building:{parts:[
 {id:'left',footprint:cw,wallHeight:10},
 {id:'right',footprint:rotated,wallHeight:12}
]},walls:[{id:'standalone',a:ccw[0],b:ccw[1],height:12}]};
const choices=wallChoices(state);
assert.equal(choices.length,9);
assert.ok(choices.slice(0,4).every(choice=>choice.reverse));
assert.ok(choices.slice(4).every(choice=>!choice.reverse));
assert.equal(choices[4].label,'Southeast · Wall 5 · 26.1 ft');
[150,60,330,240,180].forEach((angle,i)=>near(choices[i+4].bearing,angle));
assert.deepEqual(wallChoices({origin}),[]);

// No external requests. The link should expose only a rounded viewpoint,
// camera direction and fixed viewer parameters, regardless of project data.
for(const choice of choices){
 const url=new URL(streetViewURL({...choice,address:'private',key:'private',photo:'private',wall:{id:'private'}}));
 assert.equal(url.origin+url.pathname,'https://www.google.com/maps/@');
 assert.equal(url.hash,'');
 assert.doesNotMatch(url.href,/private/);
 const params=url.searchParams;
 assert.deepEqual([...params.keys()].sort(),['api','fov','heading','map_action','pitch','viewpoint']);
 assert.equal(params.get('api'),'1');assert.equal(params.get('map_action'),'pano');
 assert.equal(params.get('pitch'),'0');assert.equal(params.get('fov'),'90');
 const [lat,lng]=params.get('viewpoint').split(',').map(Number);
 const {x,y}=project({lat,lng},choice.mid);
 near(x,14*Math.sin(rad(choice.bearing)),.06);
 near(y,14*Math.cos(rad(choice.bearing)),.06);
 near(Number(params.get('heading')),(choice.bearing+180)%360,.051);
}
const meridian=new URL(streetViewURL({mid:{lat:0,lng:179.999999},bearing:90}));
assert.ok(Number(meridian.searchParams.get('viewpoint').split(',')[1])<0);
for(const bad of [null,{mid:origin,bearing:NaN},{mid:{lat:91,lng:0},bearing:0},{mid:origin,bearing:'0&key=bad'}]){
 assert.throws(()=>streetViewURL(bad),/location/);
}
const photoOrbit={theta:.15,phi:1.24},gl={theta:1,phi:.9,radius:85},svg={theta:3,zoom:2,tilt:.56};
const front=cameraForViewer(photoOrbit,svg);
near(front.theta,Math.PI+.15);
near(front.tilt,Math.cos(1.24));
assert.equal(front.zoom,1);
assert.deepEqual(cameraForViewer(front,svg),front);
const sameSide=cameraForViewer(front,gl);
near(sameSide.theta,photoOrbit.theta);
near(sameSide.phi,photoOrbit.phi);
assert.equal(sameSide.radius,85);
assert.deepEqual(cameraForViewer(gl,gl),gl);
console.log('PASS photo rectification, perspective limits, wall orientation, reversed offsets and private link fields');

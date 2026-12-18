import {project,rad,unproject} from './geometry.mjs';
import {getWalls} from './walls.mjs';

// A photo uses canvas coordinates, from (0,0) to (width,height). Marks are
// the two eave corners followed by the two floor corners, clockwise on screen.
// Solve the unit square -> photo transform so every output pixel has a source.
export function wallTransform(corners,width,height){
 if(!Array.isArray(corners)||corners.length!==4)throw Error('Mark all four wall corners.');
 const points=Array.from(corners,p=>{
  const x=Array.isArray(p)?p[0]:p?.x,y=Array.isArray(p)?p[1]:p?.y;
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>width||y<0||y>height){
   throw Error('Keep all four wall corners inside the photo.');
  }
  return {x,y};
 });
 const [tl,tr,br,bl]=points;
 const edges=points.map(({x,y},i)=>{
  const q=points[(i+1)%4],dx=q.x-x,dy=q.y-y;
  return {x:dx,y:dy,length:Math.hypot(dx,dy)};
 });
 const cross=(p,q)=>p.x*q.y-p.y*q.x;
 // Positive turns reject folds, crossings and reversed order. Avoid corners
 // within about 6° of collinear and edges smaller than two source pixels.
 if(tl.x+bl.x>=tr.x+br.x||tl.y+tr.y>=bl.y+br.y||edges.some((p,i)=>{
  const q=edges[(i+1)%4];
  return p.length<2||cross(p,q)<.1*p.length*q.length;
 }))throw Error('Mark the eave from left to right, then the floor from right to left. Use a clearer front view if needed.');

 const r={x:tr.x-br.x,y:tr.y-br.y},s={x:bl.x-br.x,y:bl.y-br.y};
 const delta={x:tl.x-tr.x+br.x-bl.x,y:tl.y-tr.y+br.y-bl.y};
 const det=cross(r,s),g=cross(delta,s)/det,h=cross(r,delta)/det;
 // The projective denominator is linear. Its extrema occur at the corners.
 // A near horizon makes small marking errors dominate the far end.
 const weights=[1,1+g,1+g+h,1+h];
 if(Math.min(...weights)*6<Math.max(...weights)){
  throw Error('The viewing angle is too steep. Choose a photo closer to straight on.');
 }
 return {ax:tr.x*(1+g)-tl.x,bx:bl.x*(1+h)-tl.x,cx:tl.x,
  ay:tr.y*(1+g)-tl.y,by:bl.y*(1+h)-tl.y,cy:tl.y,g,h};
}

export function rectifyWall(image,corners,widthFeet,heightFeet){
 const {width:w,height:h,data:src}=image||{};
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||w>16384||h>16384||w*h>32*1024*1024||
    !(src instanceof Uint8ClampedArray)||src.length!==4*w*h)throw Error('Choose a valid wall photo up to 32 megapixels.');
 if(![widthFeet,heightFeet].every(v=>Number.isFinite(v)&&v>0))throw Error('Check the wall width and height in feet.');
 const scale=Math.min(30,1200/widthFeet,800/heightFeet);
 const width=Math.round(scale*widthFeet),height=Math.round(scale*heightFeet);
 if(width<2||height<2)throw Error('The wall is too narrow or short to read at this scale.');
 const t=wallTransform(corners,w,h);
 const data=new Uint8ClampedArray(4*width*height);
 const dx=t.ax/width,dy=t.ay/width,dz=t.g/width;
 // Sample pixel centers with bilinear interpolation. Step the homogeneous
 // coordinates horizontally to avoid allocating work buffers per pixel.
 let out=0;
 for(let j=0;j<height;j++){
  const v=(j+.5)/height;
  let x=t.cx+t.bx*v+.5*dx,y=t.cy+t.by*v+.5*dy,z=1+t.h*v+.5*dz;
  for(let i=0;i<width;i++,x+=dx,y+=dy,z+=dz){
   const px=Math.max(0,Math.min(w-1,x/z-.5)),py=Math.max(0,Math.min(h-1,y/z-.5));
   const ix=Math.floor(px),iy=Math.floor(py),fx=px-ix,fy=py-iy;
   const a=4*(iy*w+ix),b=ix<w-1?a+4:a,c=iy<h-1?a+4*w:a,d=c+(b-a);
   for(let k=0;k<4;k++){
    const top=src[a+k]+fx*(src[b+k]-src[a+k]);
    const bottom=src[c+k]+fx*(src[d+k]-src[c+k]);
    data[out++]=top+fy*(bottom-top);
   }
  }
 }
 return {width,height,data};
}

const compass=['North','Northeast','East','Southeast','South','Southwest','West','Northwest'];
export function wallChoices(state){
 const {building,origin}=state;
 const parts=building?.parts||(building?.footprint?[building]:[]);
 const reversed=[];
 // Match getWalls' part and edge order. A counterclockwise footprint has
 // its exterior to the right of a→b. A standalone wall uses that convention.
 for(const part of parts){
  const pts=part.footprint.map(p=>project(p,origin));
  const signed=pts.reduce((sum,p,i)=>{
   const q=pts[(i+1)%pts.length];
   return sum+p.x*q.y-p.y*q.x;
  },0);
  for(const _ of pts)reversed.push(signed<0);
 }
 return getWalls(state).map((wall,i)=>{
  const {a,b}=wall,reverse=reversed[i]??false;
  const bearing=(Math.atan2(b.y-a.y,a.x-b.x)*180/Math.PI+(reverse?540:360))%360;
  const label=compass[Math.round(bearing/45)%8]+' · Wall '+(i+1)+' · '+wall.widthFeet.toFixed(1)+' ft';
  const mid=unproject({x:(a.x+b.x)/2,y:(a.y+b.y)/2},origin);
  return {wall,label,bearing,reverse,mid};
 });
}

// SVG projects into the screen, WebGL looks outward from the orbit center.
// Both store their native angle. Convert at the boundary on cross-viewer
// restores so the photographed side stays visible on either device.
export function cameraForViewer(saved,current){
 const svg=c=>Number.isFinite(c.zoom)&&Number.isFinite(c.tilt);
 if(svg(current)===svg(saved))return {...current,...saved};
 const theta=saved.theta+(svg(current)?Math.PI:-Math.PI);
 return svg(current)
  ?{...current,theta,zoom:1,tilt:Math.cos(saved.phi)}
  :{...current,theta,phi:Math.acos(saved.tilt)};
}

// Build a view-only link. The planner never requests a panorama here.
export function streetViewURL(choice){
 const {mid,bearing}=choice||{};
 if(!Number.isFinite(mid?.lat)||Math.abs(mid.lat)>85||!Number.isFinite(mid.lng)||Math.abs(mid.lng)>180||
    !Number.isFinite(bearing)||bearing<0||bearing>=360)throw Error('Choose a wall with a valid map location.');
 const angle=rad(bearing);
 const p=unproject({x:14*Math.sin(angle),y:14*Math.cos(angle)},mid);
 const lng=(p.lng+540)%360-180;
 const query=new URLSearchParams({api:'1',map_action:'pano',viewpoint:p.lat.toFixed(6)+','+lng.toFixed(6),
  heading:String(Math.round((bearing+180)*10)%3600/10),pitch:'0',fov:'90'});
 return 'https://www.google.com/maps/@?'+query;
}

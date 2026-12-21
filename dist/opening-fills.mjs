import {validateOpening,wallPoint} from './walls.mjs';

// Display geometry only. A box is [left,right,bottom,left head,right head]
// in feet from the sill. Follow the sloping head as each frame is inset.
const corners=([l,r,b,h,k])=>[[l,b],[r,b],[r,k],[l,h]];
function inset([l,r,b,h,k],width){
 const slope=(k-h)*width/(r-l);
 return [l+width,r-width,b+width,h+slope-width,k-slope-width];
}
function grid([l,r,b,h,k],cols,rows,draw){
 const dx=(r-l)/cols,dy=(Math.min(h,k)-b)/rows;
 for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
  const top=x=>i===rows-1?h+(k-h)*x/cols:b+(i+1)*dy;
  draw([l+j*dx,l+(j+1)*dx,b+i*dy,top(j),top(j+1)]);
 }
}

export function openingFills(wall,opening,outward=1){
 // An edited roof may now cut through an opening. Leave its review outline
 // visible instead of adding a fictitious surface above the roof.
 try{validateOpening(wall,opening);}catch{return [];}
 const {width:w,height:h,endHeight:k=h,offset,sill,kind}=opening;
 const low=Math.min(h,k),facets=[];
 const nx=outward*(wall.b.y-wall.a.y)/wall.widthFeet;
 const nz=outward*(wall.b.x-wall.a.x)/wall.widthFeet;
 // Depth is in feet along the exterior normal. The perimeter meets the
 // wall exactly. Returns step back into the opening, keeping the glass inset.
 function point([x,y],depth){
  const p=wallPoint(wall,offset+x,sill+y);
  return {x:p.x+nx*depth,y:p.y,z:p.z+nz*depth};
 }
 function face(color,points){facets.push({color,points});}
 function plate(q,depth,color){face(color,corners(q).map(p=>point(p,depth)));}
 function border(q,size,front,back,light,dark=light){
  const inner=inset(q,size);
  const a=corners(q).map(p=>point(p,front)),b=corners(inner).map(p=>point(p,back));
  for(let i=0;i<4;i++){
   const j=(i+1)%4;
   face(i===0||i===3?light:dark,[a[i],a[j],b[j],b[i]]);
  }
  return inner;
 }
 // Cedar tongue-and-groove spandrels fill the aperture itself. Carry the
 // same straight or sloped head across each board, without window trim.
 if(kind==='Infill'){
  const boards=Math.min(128,Math.max(1,Math.round(w*12/5.5)));
  const tones=['#bd7644','#c5814c','#b97040','#ca8852','#c17c47'];
  const joint=Math.min(.012,w/boards*.06);
  const head=x=>h+(k-h)*x/w;
  for(let i=0;i<boards;i++){
   const start=w*i/boards,end=w*(i+1)/boards;
   const right=i===boards-1?end:end-joint;
   plate([start,right,0,head(start),head(right)],0,tones[i%tones.length]);
   if(right<end)plate([right,end,0,head(right),head(end)],0,'#75462d');
  }
  return facets;
 }
 const trim=Math.min(.18,w*.06,low*.06),recess=-trim*.65;
 const rim=border([0,w,0,h,k],trim*.76,0,0,'#dae6df');
 const inner=border(rim,trim*.24,0,recess,'#88a2a8','#385765');
 if(kind==='Window'){
  const cols=Math.min(4,Math.max(1,Math.round(w/2.4))),rows=low>=3?2:1;
  const bar=Math.min(.055,trim*.34);
  grid(inner,cols,rows,cell=>{
   const sash=border(cell,bar,recess,recess,'#cde1e4');
   const pane=border(sash,bar*.5,recess,recess-bar,'#789ba4','#365563');
   const [l,r,b,hl,hr]=pane;
   const left=t=>[l,b+(hl-b)*t],right=t=>[r,b+(hr-b)*t];
   // Opaque sky reflections keep the opposite wall from showing through.
   function band(a,c,color){
    face(color,[left(a),right(a===0?0:a+.16),right(c===1?1:c+.16),left(c)]
     .map(p=>point(p,recess-bar)));
   }
   band(0,.35,'#39637b');band(.35,.43,'#9bc7d8');band(.43,1,'#699ab6');
  });
 }else if(kind==='Garage door'){
  const rows=Math.min(8,Math.max(2,Math.round(low/1.8)));
  const cols=Math.min(6,Math.max(2,Math.round(w/3.2)));
  const lip=Math.min(.045,trim*.3);
  grid(inner,1,rows,section=>{
   const rail=border(section,lip,recess,recess+lip,'#334e58','#c6d4d6');
   grid(rail,cols,1,panel=>{
    const edge=border(panel,lip*2,recess+lip,recess+lip,'#97adb2');
    const center=border(edge,lip,recess+lip,recess,'#d3dfe0','#536e78');
    plate(center,recess,'#819aa1');
   });
  });
 }else{
  const stile=Math.min(.34,w*.13,low*.08);
  const panels=border(inner,stile,recess,recess,'#164855');
  grid(panels,1,2,q=>{
   const edge=border(q,stile*.25,recess,recess,'#164855');
   const center=border(edge,stile*.22,recess,recess-trim*.28,'#42717a','#092e3a');
   plate(center,recess-trim*.28,'#113d49');
  });
  // Round, faceted brass knob on the stile, clear of the inset panels.
  const x=inner[1]-stile/2,y=inner[2]+Math.min(3,(low-2*trim)*.47);
  const radius=stile*.32;
  const circle=(i,r,d)=>point([x+r*Math.cos(i*Math.PI/6),y+r*Math.sin(i*Math.PI/6)],d);
  const pole=point([x,y],recess+radius*1.65);
  for(let i=0;i<12;i++){
   const a=circle(i,radius,recess+radius),b=circle(i+1,radius,recess+radius);
   face('#916a3b',[circle(i,radius,recess),circle(i+1,radius,recess),b,a]);
   face(i<6?'#ffe6a8':'#d4a55e',[a,b,pole]);
  }
 }
 return facets;
}

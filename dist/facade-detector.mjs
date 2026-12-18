// A rectified, straight-on wall only. The full image spans left to right
// and eave to grade. The caller supplies the two real dimensions in feet.
// No map coordinates, network requests or edits to the project are needed.
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));

// Average small blocks so that siding texture and compression artifacts do
// not dominate long edges. Retain color differences even at equal luminance.
function sampleWall(image,widthFeet,heightFeet){
 const {width,height,data}=image;
 const w=Math.min(width,Math.round(14*widthFeet),3000);
 const h=Math.min(height,Math.round(14*heightFeet),1100);
 const sx=w/widthFeet,sy=h/heightFeet;
 if(sx<5||sy<5||w<12||h<12||w*h>1800000)return null;
 const rgb=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++){
  const top=Math.floor(y*height/h),end=Math.floor((y+1)*height/h);
  for(let x=0;x<w;x++){
   const left=Math.floor(x*width/w),right=Math.floor((x+1)*width/w);
   let r=0,g=0,b=0,n=0;
   for(let row=top;row<end;row++){
    let i=(row*width+left)*4;
    for(let col=left;col<right;col++,i+=4)if(data[i+3]>=192){
     r+=data[i];g+=data[i+1];b+=data[i+2];n++;
    }
   }
   if(n*2<(end-top)*(right-left))continue;
   const i=(y*w+x)*4;
   rgb[i]=r/n;rgb[i+1]=g/n;rgb[i+2]=b/n;rgb[i+3]=255;
  }
 }
 return {w,h,sx,sy,rgb};
}

// Store a prefix sum along every potential jamb (or lintel). Comparing
// evidence inside AND beyond the corners rejects uninterrupted siding lines.
function field({w,h,rgb},vertical){
 const lines=vertical?w:h,length=vertical?h:w;
 const across=vertical?4:w*4,along=vertical?w*4:4;
 const edge=new Uint8ClampedArray(lines*length),histogram=new Uint32Array(256);
 for(let l=1;l<lines;l++){
  let i=l*across+along;
  for(let j=1;j<length-1;j++,i+=along){
   if(!rgb[i+3]||!rgb[i-across+3])continue;
   let sum=0,largest=0;
   for(let c=0;c<3;c++){
    const k=i+c,p=k-across;
    const d=Math.abs(2*(rgb[k]-rgb[p])+rgb[k-along]-rgb[p-along]+rgb[k+along]-rgb[p+along])/4;
    sum+=d;largest=Math.max(largest,d);
   }
   const value=Math.round((sum+largest)/4);
   edge[l*length+j]=value;
   histogram[value]++;
  }
 }
 let median=0,count=histogram[0];
 while(median<32&&count<edge.length/2)count+=histogram[++median];
 const threshold=clamp(3*median+3,9,43);
 const stride=length+1,integral=new Float32Array(lines*stride);
 for(let l=1;l<lines;l++){
  let score=0;
  for(let j=0;j<length;j++){
   const k=l*length+j;
   // A small allowance for blur or a one-pixel registration error.
   const main=edge[k],near=Math.max(edge[k-length],edge[k+length]||0);
   if(main>=threshold)score+=.63+.37*Math.min(main/62,1);
   else if(near>=threshold)score+=.51+.30*Math.min(near/62,1);
   integral[l*stride+j+1]=score;
  }
 }
 function support(l,a,b){
  if(l<1||l>=lines)return 0;
  a=Math.max(0,a);b=Math.min(length,b);
  if(b<=a)return 0;
  return (integral[l*stride+b]-integral[l*stride+a])/(b-a);
 }
 return {support,integral,stride};
}

function jambs({w,h,sx,sy},{support,integral,stride}){
 const candidates=[],gap=Math.round(.24*sy),minHeight=1.3*sy;
 for(let x=1;x<w;x++){
  const start=x*stride;
  let first=-1,last=-1;
  for(let y=0;y<=h;y++){
   if(y<h&&integral[start+y+1]>integral[start+y]){
    if(first<0)first=y;
    last=y;
   }else if(first>=0&&(y-last>gap||y===h)){
    const end=last+1;
    if(end-first>=minHeight){
     const strength=support(x,first,end);
     if(strength>=.58&&strength>=support(x-1,first,end)-.002&&strength>=support(x+1,first,end)-.002)
      candidates.push({x,first,end,strength});
    }
    first=-1;
   }
  }
 }
 candidates.sort((a,b)=>b.strength-a.strength||(b.end-b.first)-(a.end-a.first));
 const keep=[];
 for(const a of candidates){
  if(keep.some(b=>Math.abs(a.x-b.x)<=Math.max(1,.13*sx)&&
     Math.min(a.end,b.end)-Math.max(a.first,b.first)>.65*Math.min(a.end-a.first,b.end-b.first)))continue;
  keep.push(a);
  if(keep.length>=280)break;
 }
 return keep.sort((a,b)=>a.x-b.x);
}

function beyond(support,l,a,b,scale){
 const gap=Math.round(.16*scale),reach=Math.round(.95*scale);
 return (support(l,a-reach,a-gap)+support(l,b+gap,b+reach))/2;
}
function crossbar(support,left,right,near,{sx,sy,h}){
 const limit=Math.round(.48*sy);
 let best=null;
 for(let y=Math.max(1,near-limit);y<=Math.min(near+limit,h-1);y++){
  const strength=support(y,left,right);
  if(strength<.56)continue;
  // Never bridge a significant blank strip between two separate headers.
  // A high average alone can otherwise join adjacent doors or windows.
  const step=Math.max(1,Math.round(.23*sx));
  let gap=false;
  for(let x=left+step;x+3*step<=right-step;x+=step){
   const end=x+3*step;
   if(support(y,x,end)<.16&&support(y-2,x,end)<.2&&support(y+2,x,end)<.2){gap=true;break;}
  }
  if(gap)continue;
  const outside=beyond(support,y,left,right,sx);
  const rank=strength-.46*outside-.1*Math.abs(y-near)/sy;
  if(!best||rank>best.rank)best={y,strength,outside,rank};
 }
 return best;
}

// Sample colors at several distances on either side of the frame. This
// distinguishes a change of material from a lattice of intersecting seams.
function contrast({rgb,w,h,sx,sy},left,right,top,bottom,grade){
 const inside=[0,0,0],outside=[0,0,0];
 let n=0;
 function pair(x,y,u,v){
  x=Math.round(x);y=Math.round(y);u=Math.round(u);v=Math.round(v);
  if(u<0||u>=w||v<0||v>=h)return;
  const a=(y*w+x)*4,b=(v*w+u)*4;
  if(!rgb[a+3]||!rgb[b+3])return;
  for(let i=0;i<3;i++){inside[i]+=rgb[a+i];outside[i]+=rgb[b+i];}
  n++;
 }
 for(let i=1;i<=13;i++){
  const x=left+(right-left-1)*i/14,y=top+(bottom-top-1)*i/14;
  for(let j=0;j<4;j++){
   const d=.27+.155*j,dx=Math.min(sx*d,(right-left)/3),dy=Math.min(sy*d,(bottom-top)/3);
   pair(left+dx,y,left-sx*d,y);
   pair(right-1-dx,y,right+sx*d,y);
   pair(x,top+dy,x,top-sy*d);
   if(!grade)pair(x,bottom-1-dy,x,bottom+sy*d);
  }
 }
 return n?Math.max(...inside.map((value,i)=>Math.abs(value-outside[i])/n)):0;
}

function inspect(wall,vertical,horizontal,a,b){
 const {sx,sy,h}=wall,left=a.x,right=b.x,width=(right-left)/sx;
 const first=Math.max(a.first,b.first),last=Math.min(a.end,b.end);
 if(last-first<1.25*sy)return null;
 let head=crossbar(horizontal,left,right,first,wall);
 // One jamb may disappear in a reflection or shadow close to the head.
 if(!head&&Math.abs(a.first-b.first)<=1.3*sy)
  head=crossbar(horizontal,left,right,Math.min(a.first,b.first),wall);
 if(!head||head.y<.1*sy)return null;
 // A long fascia across the top can connect unrelated battens to the
 // building corner. A header there should end at the opening's jambs.
 if(head.y<=.82*sy&&(head.outside>=.44||right-left>.95*wall.w))return null;
 const grade=h-last<=.66*sy;
 const foot=grade?null:crossbar(horizontal,left,right,last,wall);
 if(!grade&&!foot)return null;
 const top=head.y,bottom=grade?h:foot.y,height=(bottom-top)/sy;
 const ratio=width/height;
 let kind='Window';
 if(grade){
  if(width<2||height<5.45||height>16||ratio<.22||ratio>3.75)return null;
  kind=width>=6.75?'Garage door':'Door';
  if(kind==='Door'&&height>10.5)return null;
 }else if(width>15||height<1.3||height>9||ratio<.23||ratio>5)return null;
 const lo=vertical(left,top,bottom),hi=vertical(right,top,bottom);
 if(Math.min(lo,hi)<.55)return null;
 const jamb=(lo+hi)/2,bar=grade?head.strength:(head.strength+foot.strength)/2;
 const outside=grade?head.outside:(head.outside+foot.outside)/2;
 const overrun=(beyond(vertical,left,top,bottom,sy)+beyond(vertical,right,top,bottom,sy))/(grade?1:2);
 const stops=((jamb-overrun)+(bar-outside))/2;
 if(stops<.23||head.strength-head.outside<-.12)return null;
 if(head.outside>.72&&overrun>.45)return null; // e.g. fascia crossing vertical battens
 const tone=contrast(wall,left,right,top,bottom,grade);
 const frame=(jamb+bar)/2;
 if(tone<12&&(stops<.58||frame<.81))return null;
 const score=.45*frame+.32*Math.max(0,stops)+.23*Math.min(1,tone/55);
 if(score<.64)return null;
 return {left,top,right,bottom,kind,score,area:(right-left)*(bottom-top)};
}

// Keep the full casing instead of each pane, inset door panel or reflection.
function select(candidates,{sx,sy,h}){
 const keep=[];
 const rank=r=>r.score+.07*Math.log(r.area);
 candidates.sort((a,b)=>rank(b)-rank(a));
 for(const a of candidates){
  // A jamb may otherwise get reused as the start of a spurious opening
  // across the siding between two adjacent windows.
  if(keep.some(b=>Math.min(a.right,b.right)+.12*sx>Math.max(a.left,b.left)&&
     Math.min(a.bottom,b.bottom)+.12*sy>Math.max(a.top,b.top)))continue;
  keep.push(a);
  if(keep.length===64)break;
 }
 return keep.sort((a,b)=>a.left-b.left||a.top-b.top).map(a=>({
  kind:a.kind,offset:a.left/sx,width:(a.right-a.left)/sx,height:(a.bottom-a.top)/sy,
  sill:(h-a.bottom)/sy,score:clamp(a.score,0,1)
 }));
}

export function detectOpenings(image,widthFeet,heightFeet){
 const {width,height,data}=image||{};
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<12||height<12||
    width*height>16000000||!(data instanceof Uint8ClampedArray)||data.length!==4*width*height||
    !Number.isFinite(widthFeet)||!Number.isFinite(heightFeet)||widthFeet<1.5||heightFeet<1.5)return [];
 const wall=sampleWall(image,widthFeet,heightFeet);
 if(!wall)return [];
 const vertical=field(wall,true),sides=jambs(wall,vertical);
 if(sides.length<2)return [];
 const horizontal=field(wall,false),candidates=[];
 for(let i=0;i<sides.length;i++)for(let j=i+1;j<sides.length;j++){
  const a=sides[i],b=sides[j],width=(b.x-a.x)/wall.sx;
  if(width>24)break;
  if(width<1.2)continue;
  const item=inspect(wall,vertical.support,horizontal.support,a,b);
  if(item)candidates.push(item);
 }
 return select(candidates,wall);
}

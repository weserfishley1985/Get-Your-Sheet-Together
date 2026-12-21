// A roof rectangle alone may be a skylight or an annotation. Treat it as
// a chase only after verifying a shaft and cap on a projected elevation.
function withinPlan(p,ring){
 let inside=false;
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];
  if((a.y>p.y)!==(b.y>p.y)&&a.x+(p.y-a.y)*(b.x-a.x)/(b.y-a.y)>p.x)inside=!inside;
 }
 return inside;
}

// Pixel-space clear openings bounded on all four sides by heavy ink.
export function scanChimneys({width:w,height:h,data:g},outline,feetPerPixel){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<50||h<50||w*h>36e6||g?.length!==w*h||
    !Array.isArray(outline)||outline.length<3||outline.length>300||
    !outline.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y))||
    !Number.isFinite(feetPerPixel)||feetPerPixel<=0)return [];
 const px=1/feetPerPixel,min=Math.max(9,px*1.05),max=Math.min(360,px*8);
 if(max<=min)return [];
 const xs=outline.map(p=>p.x),ys=outline.map(p=>p.y);
 const l=Math.max(2,Math.floor(Math.min(...xs))),r=Math.min(w-2,Math.ceil(Math.max(...xs)));
 const t=Math.max(2,Math.floor(Math.min(...ys))),b=Math.min(h-2,Math.ceil(Math.max(...ys)));
 if(l>=r||t>=b)return [];
 const u=r-l+2,rows=b-t+2,mask=new Uint8Array(u*rows),back=[0,0,1,-1,u,-u];
 for(let y=t;y<b;y++)for(let x=l;x<r;x++)if(g[y*w+x]>95)mask[(y-t+1)*u+x-l+1]=1;
 const out=[];
 for(let start=u;start<mask.length-u;start++){
  if(mask[start]!==1)continue;
  let k=start,count=1,x0=k%u,x1=x0,y0=Math.floor(k/u),y1=y0;
  mask[k]=0;
  for(;;){
   if(mask[k-1]===1)mask[--k]=2;
   else if(mask[k+1]===1)mask[++k]=3;
   else if(mask[k-u]===1)mask[k-=u]=4;
   else if(mask[k+u]===1)mask[k+=u]=5;
   else if(k===start)break;
   else {k+=back[mask[k]];continue;}
   x0=Math.min(x0,k%u);x1=Math.max(x1,k%u);y1=Math.max(y1,Math.floor(k/u));count++;
  }
  const a=x1-x0+1,d=y1-y0+1;
  if(Math.min(a,d)<min||Math.max(a,d)>max||Math.max(a,d)>2.2*Math.min(a,d)||count<.84*a*d)continue;
  const x=l-1+(x0+x1)/2,y=t-1+(y0+y1)/2;
  if(!withinPlan({x,y},outline))continue;
  const corner=(y0+t-1)*w+x0+l-1;
  const coverage=(i,step,n)=>{
   let dark=0;
   for(let j=0;j<n;j++)if(g[i+j*step]<120)dark++;
   return dark/n;
  };
  if(Math.min(coverage(corner-w,1,a),coverage(corner+d*w,1,a),
     coverage(corner-1,w,d),coverage(corner+a,w,d))<.72)continue;
  const stroke=Math.max(1,Math.round(px*.12));
  out.push({x,y,width:a+stroke,depth:d+stroke});
  if(out.length>32)return [];
 }
 return out;
}

function contactAt(graph,x,y){
 let hit=null;
 for(const f of graph.faces){
  if(!withinPlan({x,y},f.points))continue;
  const z=f.g.x*x+f.g.y*y+f.offset;
  if(!hit||z>hit.z)hit={x,y,z,faceIndex:f.index};
 }
 return hit;
}

// Estimate cladding by repeated horizontal courses below the cap. Closely
// spaced narrow courses are evidence for brick, wider ones for lap siding.
function courseMaterial(g,w,cx,start,span,px){
 const peaks=[],half=Math.floor(span*.28);
 for(let y=start;y<start+px*2.8;y++){
  let sum=0;
  for(let x=cx-half;x<=cx+half;x++)sum+=255-g[y*w+x];
  const avg=sum/(2*half+1);
  if(avg<23)continue;
  const near=peaks.at(-1);
  if(near&&y-near.y<px*.13){if(near.avg<avg){near.avg=avg;near.y=y;}}
  else peaks.push({avg,y});
 }
 const gaps=peaks.slice(1).map((p,i)=>(p.y-peaks[i].y)/px);
 const fine=gaps.filter(v=>v>=.14&&v<.34).length;
 const wide=gaps.filter(v=>v>.38&&v<=1.05).length;
 if(fine>=5&&fine>wide*2)return 'masonry';
 if(wide>=2&&wide>fine)return 'siding';
 return 'unknown';
}

function readCap(view,chase,width,depth,roofHeight){
 const {image,x0,x1,y,y1=y,side,feetPerPixel:f}=view;
 if(!image||!Number.isFinite(f)||f<=0)return null;
 const {width:w,height:h,data:g}=image,px=1/f;
 const lateral=side==='left'||side==='right',span=(lateral?chase.depth:chase.width)*px;
 const station=side==='left'?depth-chase.y:side==='right'?chase.y:side==='rear'?width-chase.x:chase.x;
 const center=x0+station*px,floor=y+(center-x0)*(y1-y)/(x1-x0);
 if(!Number.isFinite(center+floor)||span<10||span>w*.3||center-span<0||center+span>=w)return null;
 const rules=[],left=Math.floor(center-span),right=Math.ceil(center+span);
 const top=Math.max(1,Math.floor(floor-(roofHeight+16)*px)),bottom=Math.min(h-1,Math.floor(floor-(roofHeight+.3)*px));
 for(let row=top;row<bottom;row++){
  let first=0,last=0,n=0;
  for(let i=left;i<=right;i++){
   if(g[row*w+i]<145){if(!n)first=i;last=i;n++;}
   if(n&&(i-last>=3||i===right)){
    const dx=(first+last)*.5-center,size=last-first+1;
    if(Math.abs(dx)<.8*px&&size>span*.78&&size<span*1.32&&n/size>.8){
     rules.push({row,first,last,size,dx});
     if(rules.length>120)return null;
    }
    n=0;
   }
  }
 }
 let best=null;
 for(const mark of rules){
  const near=rules.filter(r=>r.row>=mark.row&&r.row<=mark.row+.7*px&&Math.abs(mark.dx-r.dx)<.24*px);
  const foot=near.at(-1),height=foot.row-mark.row;
  if(height<px*.15)continue;
  const mid=Math.round((mark.first+mark.last)/2),half=mark.size/2;
  const edgeCoverage=x=>{
   let best=0;
   for(let i=Math.round(x-.22*px);i<=x+.22*px;i++){
    let score=0,n=0;
    for(let j=foot.row+1;j<=foot.row+px*1.4;j++){
     const k=j*w+i;
     if(Math.min(g[k-1],g[k],g[k+1])<155)score++;
     n++;
    }
    best=Math.max(best,score/n);
   }
   return best;
  };
  const support=Math.min(edgeCoverage(mid-half),edgeCoverage(mid+half));
  if(support<.63)continue;
  // Follow the silhouette up from the flashing band to its last connected
  // row. A pitched top tapers in the end view, a side view stays broad.
  const bands=[];
  let gap=0;
  for(let row=mark.row-1;row>Math.max(0,mark.row-1.8*span);row--){
   let a=Infinity,b=-Infinity;
   for(let i=mark.first-2;i<=mark.last+2;i++)if(g[row*w+i]<150){a=Math.min(a,i);b=Math.max(b,i);}
   if(a>b||Math.abs((a+b)/2-mid)>span*.25){if(++gap>px*.12)break;continue;}
   gap=0;
   bands.push({width:b-a+1,row});
  }
  if(bands.length<span*.25||bands.length>span*1.5)continue;
  const top=bands.at(-1);
  const fraction=bands.slice(-Math.max(2,Math.floor(bands.length*.08))).reduce((v,p)=>Math.min(v,p.width/mark.size),1);
  const score=support+height/px-Math.abs(mark.dx)/px*.2;
  if(!best||score>best.score)best={
   score,height:(floor-mark.row)*f,capHeight:(mark.row-top.row)*f,capFlat:fraction<.12?0:fraction,
   material:courseMaterial(g,w,mid,foot.row+Math.ceil(px*.08),mark.size,px),
   axis:lateral?'x':'y',sheet:view.number
  };
 }
 return best;
}

// Look for an angled fireplace under an already confirmed flue. Require
// two perpendicular backing walls, a diagonal front and two returns. Keep
// the hearth and any proposed firebox dimensions out of the wall outline.
function fireplaceFootprint(chase,{floor,ff,floorBox}={}){
 if(!floor||!floorBox||!(ff>=.006&&ff<.15)||floor.data?.length!==floor.width*floor.height)return null;
 const {width:w,height:h,data:g}=floor,u=1/ff;
 const x=Math.round(floorBox.x+chase.x*u),y=Math.round(floorBox.y-chase.y*u);
 if(!(x>0&&x<w&&y>0&&y<h))return null;
 const dark=(a,b)=>a>=0&&b>=0&&a<w&&b<h&&g[b*w+a]<125;
 let hit=null;
 for(const sx of [-1,1])for(const sy of [-1,1]){
  // Local coordinates point from an outside wall corner into the porch.
  const column=vertical=>{
   let best=.74,wall=null;
   for(let offset=Math.round(u*.7);offset<u*4;offset++){
    let n=0,total=0;
    for(let r=-Math.round(u);r<4*u;r++){
     if(dark(x+sx*(vertical?offset:-r),y+sy*(vertical?-r:offset)))n++;
     total++;
    }
    const score=n/total;
    // Prefer the nearer face of a double-line wall when the far side
    // continues through a gap at the firebox recess.
    if(score>best+(wall&&offset-wall<u*.65?.09:0)){best=score;wall=offset;}
   }
   return wall;
  };
  const ox=column(true),oy=column(false);
  if(!ox||!oy)continue;
  const ax=x+sx*ox,ay=y+sy*oy;
  const ink=(a,b)=>dark(ax-sx*a,ay-sy*b);
  let best=null;
  for(let d=ox+oy+Math.round(.5*u);d<Math.min(ox+oy+4*u,9*u);d++){
   let n=0;
   for(let a=0;a<=d;a++)if(ink(a,d-a))n++;
   if(n/d>.6&&(!best||n>best.n))best={d,n};
  }
  if(!best)continue;
  const flank=horizontal=>{
   let bestLength=.4*u,arm=null;
   for(let off=Math.max(2,Math.floor(.19*u));off<u*1.25;off++){
    const start=best.d-off;
    let end=start,last=start;
    for(let i=start;i<start+3*u&&i-last<4;i++){
     if(horizontal?ink(i,off):ink(off,i))end=last=i;
    }
    if(end-start>bestLength&&end-start<2.9*u){bestLength=end-start;arm={off,start,end};}
   }
   return arm;
  };
  const l=flank(true),r=flank(false);
  if(!l||!r||l.start-r.off<2*u||best.n<(hit?.score??0))continue;
  const corners=[[0,0],[l.end,0],[l.end,l.off],[l.start,l.off],[r.off,r.start],[r.off,r.end],[0,r.end]];
  if(sx===sy)corners.reverse();
  const points=corners.map(([a,b])=>({x:(ax-sx*a-floorBox.x)*ff,y:(floorBox.y-ay+sy*b)*ff}));
  if(withinPlan(chase,points))hit={points,score:best.n};
 }
 return hit?.points;
}

export function fitChimneys(squares,xy,graph,views,width,depth,floorPlan){
 if(!Array.isArray(squares)||squares.length>32||!graph?.faces?.length||!Array.isArray(views)||views.length>12)return [];
 const out=[];
 for(const s of squares){
  const p=xy(s),a=xy({x:s.x-s.width/2,y:s.y+s.depth/2}),b=xy({x:s.x+s.width/2,y:s.y-s.depth/2});
  const chase={x:p.x,y:p.y,width:b.x-a.x,depth:b.y-a.y};
  if(!(chase.width>1&&chase.depth>1&&chase.width<=9&&chase.depth<=9))continue;
  const contacts=[contactAt(graph,a.x,a.y),contactAt(graph,b.x,a.y),contactAt(graph,b.x,b.y),contactAt(graph,a.x,b.y)];
  if(contacts.some(c=>!c))continue;
  const roofHeight=Math.max(...contacts.map(c=>c.z));
  const marks=views.map(v=>readCap(v,chase,width,depth,roofHeight)).filter(Boolean);
  const ridge=marks.filter(m=>m.capFlat<.8).sort((a,b)=>b.score-a.score)[0];
  if(!ridge)continue;
  const matches=marks.filter(m=>Math.abs(ridge.height-m.height)<.85);
  const height=matches.reduce((s,m)=>s+m.height,0)/matches.length;
  const baseHeight=Math.min(...contacts.map(c=>c.z));
  const materials=new Set(matches.map(m=>m.material).filter(m=>m!=='unknown'));
  const fireplace=fireplaceFootprint(chase,floorPlan);
  out.push({...chase,height,baseHeight,capHeight:ridge.capHeight,capFlat:ridge.capFlat,ridgeAxis:ridge.axis,
   ...(fireplace?{fireplace}:{}),
   contacts,faceIndices:[...new Set(contacts.map(c=>c.faceIndex))],
   material:materials.size===1?[...materials][0]:'unknown',estimated:true,elevationSheets:[...new Set(matches.map(m=>m.sheet))]});
 }
 return out;
}


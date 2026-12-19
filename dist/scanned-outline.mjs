// Isolated ink contours on scanned roof sheets, in preview pixels. No file
// names, reference models, network requests or assumptions about sheet order.
function contour(mask,w,start,limit){
 const line=[],dx=[1,0,-1,0],dy=[0,1,0,-1];
 let x=start%w,y=Math.floor(start/w),dir=0;
 const x0=x,y0=y;
 do{
  // Walk the outside pixel edges with ink on the right. At a diagonal
  // contact stay on the current component instead of crossing over.
  const at=y*w+x,adj=[at,at-1,at-w-1,at-w];
  let d=(dir+1)%4;
  for(let j=0;j<3&&(!mask[adj[d]]||mask[adj[(d+3)%4]]);j++)d=(d+3)%4;
  if(!line.length||dir!==d)line.push({x,y});
  x+=dx[d];y+=dy[d];dir=d;
  if(--limit<=0)return [];
 }while(x!==x0||y!==y0);
 return line;
}

function squareRing(line,tolerance){
 if(line.length<4)return null;
 // Split the closed walk at its most distant point and simplify each arc.
 const pts=[...line,line[0]],keep=new Set([0]),stack=[[0,line.length]];
 while(stack.length){
  const [i,j]=stack.pop(),a=pts[i],b=pts[j],dx=b.x-a.x,dy=b.y-a.y;
  let best=tolerance,mid=-1;
  for(let k=i+1;k<j;k++){
   const x=pts[k].x-a.x,y=pts[k].y-a.y;
   const t=Math.max(0,Math.min(1,(dx*x+dy*y)/(dx*dx+dy*dy||1)));
   const err=Math.hypot(x-t*dx,y-t*dy);
   if(err>best){mid=k;best=err;}
  }
  if(mid>=0){
   keep.add(mid);if(keep.size>42)return null;
   stack.push([i,mid],[mid,j]);
  }
 }
 let ring=line.filter((_,i)=>keep.has(i));
 // The first ink pixel may be partway along a slightly skewed edge.
 const axis=(a,b)=>Math.abs(a.x-b.x)>Math.abs(a.y-b.y)?'y':'x';
 for(let i=ring.length-1;i>=0;i--){
  const a=ring[(i+ring.length-1)%ring.length],p=ring[i],b=ring[(i+1)%ring.length];
  if(axis(a,p)===axis(p,b)&&Math.abs(p[axis(a,b)]-a[axis(a,b)])<tolerance*2)ring.splice(i,1);
 }
 if(ring.length<4||ring.length>36||ring.length%2)return null;
 const snapped=ring.map(()=>({}));
 for(let i=0;i<ring.length;i++){
  const j=(i+1)%ring.length,a=ring[i],b=ring[j],key=axis(a,b);
  if(snapped[i][key]!=null||snapped[j][key]!=null||Math.abs(a[key]-b[key])>tolerance*1.6)return null;
  snapped[i][key]=snapped[j][key]=(a[key]+b[key])/2;
 }
 return snapped;
}

export function scannedOutline({width:w,height:h,data}){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<64||h<64||w*h>11e6||data?.length!==4*w*h)return null;
 const mask=new Uint8Array(w*h),queue=new Int32Array(w*h);
 let best=null;
 for(let k=w+1;k<w*h-w;k++){
  const i=k*4;
  if(k%w&&k%w!==w-1&&data[i+3]>160&&data[i]+data[i+1]+data[i+2]<3*174)mask[k]=1;
 }
 for(let start=w;start<mask.length-w;start++){
  if(mask[start]!==1)continue;
  let size=1,l=w,r=0,t=Math.floor(start/w),b=0;
  queue[0]=start;mask[start]=2;
  for(let head=0;head<size;head++){
   const k=queue[head],x=k%w;
   l=Math.min(l,x);r=Math.max(r,x);b=Math.max(b,Math.floor(k/w));
   for(const n of [k-1,k+1,k-w,k+w])if(mask[n]===1){mask[n]=2;queue[size++]=n;}
  }
  const bw=r-l+1,bh=b-t+1,share=bw*bh/(w*h);
  // Ignore borders, title blocks, isolated text and dense solid fills.
  if(share<.022||share>.73||bw/w>.92||bh/h>.92||bw>bh*5||bh>bw*5||size>.65*bw*bh)continue;
  const edge=contour(mask,w,start,12*(w+h));
  const points=squareRing(edge,Math.max(2,Math.max(bw,bh)*.004));
  if(!points)continue;
  let area=0;
  for(let i=0;i<points.length;i++){
   const a=points[i],c=points[(i+1)%points.length];
   area+=a.x*c.y-c.x*a.y;
  }
  area/=2;
  if(area<.4*bw*bh||area>1.05*bw*bh)continue;
  const score=area/(w*h)*(points.length===4?.35:1);
  if(!best||best.score<score)best={score,points};
 }
 return best;
}


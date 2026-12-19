import {scannedOutline} from './scanned-outline.mjs';

// Recover connected roof regions from a raster plan. Work on the selected
// drawing only. Labels grow back to ink centre lines before vectorization so
// the same physical junction belongs to every incident roof plane.
function scanRegion(image,outline){
 const {width,height,data}=image,rgba=data?.length===4*width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<24||height<24||
    (!rgba&&data?.length!==width*height)||width*height>60e6)return null;
 if(!outline){
  const scale=Math.min(1,1600/Math.max(width,height)),w=Math.round(width*scale),h=Math.round(height*scale);
  const pixels=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=(y*w+x)*4,r=Math.floor((x+1)*width/w),b=Math.floor((y+1)*height/h);
   let sum=0,count=0;
   for(let row=Math.floor(y*height/h);row<b;row++)for(let col=Math.floor(x*width/w);col<r;col++){
    const k=row*width+col;
    sum+=rgba?255-(255-data[4*k])*data[4*k+3]/255:data[k];
    count++;
   }
   pixels[i]=pixels[i+1]=pixels[i+2]=sum/count;
   pixels[i+3]=255;
  }
  outline=scannedOutline({width:w,height:h,data:pixels})?.points.map(({x,y})=>({x:x/scale,y:y/scale}));
 }
 if(!Array.isArray(outline)||outline.length<3||outline.length>256||
    !outline.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)))return null;
 const xs=outline.map(p=>p.x),ys=outline.map(p=>p.y);
 const margin=Math.ceil(Math.max(width,height)*.003);
 const l=Math.max(0,Math.floor(Math.min(...xs))-margin),r=Math.min(width,Math.ceil(Math.max(...xs))+margin);
 const t=Math.max(0,Math.floor(Math.min(...ys))-margin),b=Math.min(height,Math.ceil(Math.max(...ys))+margin);
 if(r<=l||b<=t)return null;
 const step=Math.ceil(Math.max(r-l,b-t)/2400),w=Math.ceil((r-l)/step)+24,h=Math.ceil((b-t)/step)+24;
 if(!(w>45&&h>45))return null;
 const gray=new Uint8Array(w*h).fill(255);
 for(let y=t;y<b;y++)for(let x=l;x<r;x++){
  const k=y*width+x,i=(12+Math.floor((y-t)/step))*w+12+Math.floor((x-l)/step);
  const v=rgba?255-(255-(data[k*4]+data[k*4+1]+data[k*4+2])/3)*data[k*4+3]/255:data[k];
  if(step===1)gray[i]=v;
  else gray[i]=Math.max(0,gray[i]-Math.round((255-v)/(step*step)));
 }
 return {w,h,gray,left:l-12*step,top:t-12*step,step};
}

function scanLabels({gray,w,h},rad,threshold){
 const n=w*h,s=2*rad+1,labels=new Int16Array(n),queue=new Int32Array(n);
 // Sliding average of local ink coverage rejects fine seams, dimensions
 // and text, retaining the heavier lines that separate planes.
 const col=new Int32Array(w);
 for(let y=0;y<h;y++){
  let sum=0;
  for(let x=0;x<w;x++){
   const i=y*w+x;
   col[x]+=255-gray[i];
   if(y>=s)col[x]-=255-gray[i-s*w];
   sum+=col[x]-(x>=s?col[x-s]:0);
   if(x>=s&&y>=s&&sum<threshold*s*s)labels[i-rad*(w+1)]=-1;
  }
 }
 const regions=[],minArea=Math.max(24,.00125*n);
 let next=1;
 for(let start=w;start<n-w;start++){
  if(labels[start]!==-1)continue;
  let size=1,dx=0,dy=0;
  queue[0]=start;labels[start]=0;
  for(let j=0;j<size;j++){
  const k=queue[j];
   if(labels[k-1]===-1){labels[k-1]=0;queue[size++]=k-1;}
   if(labels[k+1]===-1){labels[k+1]=0;queue[size++]=k+1;}
   if(labels[k-w]===-1){labels[k-w]=0;queue[size++]=k-w;}
   if(labels[k+w]===-1){labels[k+w]=0;queue[size++]=k+w;}
  }
  if(size<minArea&&regions.length)continue;
  if(next>102)return null;
  for(let j=0;j<size;j++)labels[queue[j]]=next;
  if(next>1)for(let j=0;j<size;j++){
   const k=queue[j];
   if(labels[k-rad]!==next||labels[k+rad]!==next||labels[k-rad*w]!==next||labels[k+rad*w]!==next)continue;
   dx+=Math.abs(gray[k-rad]-gray[k+rad]);
   dy+=Math.abs(gray[k-rad*w]-gray[k+rad*w]);
  }
  const confidence=Math.abs(dx-dy)/(dx+dy||1);
  regions.push({size,start,hatch:confidence<.07?null:dx>dy?'y':'x',hatchConfidence:confidence});
  next++;
 }
 if(regions.length<2)return null;
 // Move all fronts simultaneously. Tiny isolated ink enclosures (letters,
 // callouts, flues) have no seed and are absorbed by their surroundings.
 let size=0;
 for(let k=w;k<n-w;k++)if(labels[k]&&(!labels[k-1]||!labels[k+1]||!labels[k-w]||!labels[k+w]))queue[size++]=k;
 for(let j=0;j<size;j++){
  const k=queue[j],id=labels[k];
  if(!labels[k-1]&&k%w>1){labels[k-1]=id;queue[size++]=k-1;}
  if(!labels[k+1]&&k%w<w-2){labels[k+1]=id;queue[size++]=k+1;}
  if(!labels[k-w]&&k>=2*w){labels[k-w]=id;queue[size++]=k-w;}
  if(!labels[k+w]&&k<n-2*w){labels[k+w]=id;queue[size++]=k+w;}
 }
 return {labels,regions};
}

// Clockwise boundary of a labelled component. Preserve every change of
// neighbour, even when the adjoining edges form a straight line.
function scanBoundary({labels,regions},id,w,h,tolerance){
 let start=regions[id-1].start;
 while(labels[start-w]===id)start-=w;
 while(labels[start-1]===id)start--;
 const line=[],breaks=[],directions=[1,w,-1,-w];
 let k=start,dir=0;
 do{
  const cells=[k,k-1,k-w-1,k-w];
  let d=(dir+1)%4;
  for(let j=0;j<3&&(labels[cells[d]]!==id||labels[cells[(d+3)%4]]===id);j++)d=(d+3)%4;
  line.push({x:k%w,y:Math.floor(k/w),neighbor:labels[cells[(d+3)%4]]});
  k+=directions[d];dir=d;
  if(line.length>18*(w+h))return [];
 }while(k!==start);
 const n=line.length;
 for(let i=0;i<n;i++)if(line[i].neighbor!==line[(i+n-1)%n].neighbor)breaks.push(i);
 if(breaks.length>100)return [];
 const split=breaks.length>0;
 if(!split)breaks.push(0);
 const keep=new Set(breaks),stack=breaks.map((a,i)=>[a,breaks[i+1]??breaks[0]+n]);
 while(stack.length){
  const [i,j]=stack.pop(),a=line[i%n],b=line[j%n],dx=b.x-a.x,dy=b.y-a.y;
  // Ignore a local detour around an annotation on a long straight edge.
  // This is deliberately conservative for shorter spans and stepped edges.
  const horizontal=Math.abs(dy)<Math.abs(dx);
  const straight=Math.min(Math.abs(dx),Math.abs(dy))<=tolerance*1.6;
  let best=tolerance*tolerance,mid=-1,near=0;
  for(let q=i+1;q<j;q++){
   const p=line[q%n],x=p.x-a.x,y=p.y-a.y;
   const u=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy||1)));
   const d=(x-u*dx)**2+(y-u*dy)**2;
   if(d>best||(d===best&&mid>=0&&p.y*w+p.x<line[mid%n].y*w+line[mid%n].x)){mid=q;best=d;}
   if(Math.abs(horizontal?y-u*dy:x-u*dx)<=tolerance)near++;
  }
  if(straight&&near>.75*(j-i)&&best<10*tolerance*tolerance)continue;
  if(mid>=0){
   keep.add(mid%n);
   if(keep.size>100)return [];
   stack.push([i,mid],[mid,j]);
  }
 }
 const indices=[...keep].sort((a,b)=>a-b);
 const ring=indices.map((i,j)=>{
  const end=indices[j+1]??indices[0]+n;
  const pixels=[];
  for(let k=i;k<=end;k++)pixels.push(line[k%n]);
  return {...line[i],fixed:split&&breaks.includes(i),pixels};
 });
 return ring;
}

function fitScanLines(rings,rad,w){
 const nodes=new Map(),edges=new Set();
 const getNode=p=>{
  const key=p.y*w+p.x;
  if(!nodes.has(key))nodes.set(key,{x:p.x,y:p.y,key,xGroup:null,yGroup:null});
  return nodes.get(key);
 };
 const axis=(v,key)=>v[key]??(v[key]={members:[v],sum:0,weight:0});
 function join(a,b,key,value,weight){
  let s=axis(a,key),t=axis(b,key);
  if(s!==t){
   if(s.members.length<t.members.length)[s,t]=[t,s];
   s.weight+=t.weight;s.sum+=t.sum;
   for(const v of t.members){s.members.push(v);v[key]=s;}
  }
  s.weight+=weight;s.sum+=value*weight;
 }
 const lines=[];
 for(const ring of rings)for(let i=0;i<ring.length;i++){
  const p=ring[i],q=ring[(i+1)%ring.length],a=getNode(p),b=getNode(q);
  const key=a.key<b.key?a.key+':'+b.key:b.key+':'+a.key;
  if(edges.has(key))continue;
  edges.add(key);
  const {pixels}=p,n=pixels.length,dx=b.x-a.x,dy=b.y-a.y;
  const keyXY=Math.abs(dx)>Math.abs(dy)?'y':'x';
  const skip=Math.min(Math.floor(n*.28),rad*5),mid=pixels.slice(skip,n-skip);
  const values=mid.map(v=>v[keyXY]).sort((u,v)=>u-v),median=values[Math.floor(values.length/2)];
  const near=values.filter(x=>Math.abs(x-median)<=Math.max(1,rad*.65)).length;
  const straight=near>.74*values.length||Math.min(Math.abs(dx),Math.abs(dy))<Math.max(1.5,.075*Math.max(Math.abs(dx),Math.abs(dy)));
  if(straight){
   join(a,b,keyXY+'Group',median,n);
  }else lines.push({a,b,mid});
 }
 for(const a of nodes.values())for(const coord of ['x','y']){
  const s=a[coord+'Group'];
  if(s)a[coord]=Math.round(s.sum/s.weight*10)/10;
 }
 // Intersect a fitted diagonal with a known ridge, eave or step line.
 // Re-estimate free coordinates only, never split a shared junction.
 const sums=new Map();
 for(const {a,b,mid} of lines){
  if(mid.length<rad*4)continue;
  const k=Math.ceil(mid.length/3);
  const center=ps=>({x:ps.reduce((t,p)=>t+p.x,0)/k,y:ps.reduce((t,p)=>t+p.y,0)/k});
  const p=center(mid.slice(0,k)),q=center(mid.slice(-k));
  for(const v of [a,b]){
   if(!!v.xGroup===!!v.yGroup)continue;
   const u=v.xGroup?'x':'y',z=v.xGroup?'y':'x';
   if(Math.abs(q[u]-p[u])<1)continue;
   const value=p[z]+(q[z]-p[z])*(v[u]-p[u])/(q[u]-p[u]);
   if(Math.abs(v[z]-value)>rad*5)continue;
   const acc=sums.get(v)||{sum:0,n:0};
   acc.sum+=value;acc.n++;sums.set(v,acc);
  }
 }
 for(const [v,s] of sums)v[v.xGroup?'y':'x']=Math.round(s.sum/s.n*10)/10;
 return rings.map(r=>r.map(p=>getNode(p)).filter((b,i,list)=>{
  if(r[i].fixed)return true;
  const a=list[(i+list.length-1)%list.length],c=list[(i+1)%list.length];
  const ac=Math.hypot(a.x-c.x,a.y-c.y),deviation=Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))/(ac||1);
  return deviation>rad*1.6&&Math.min(Math.hypot(a.x-b.x,a.y-b.y),Math.hypot(c.x-b.x,c.y-b.y))>rad*2.5;
 }));
}

export function scanFaces(image,outline){
 const crop=scanRegion(image,outline);
 if(!crop)return [];
 const {w,h,left,top,step}=crop;
 const rad=Math.max(1,Math.round(Math.max(w,h)/660)),partition=scanLabels(crop,rad,80);
 if(!partition)return [];
 const result=[],paths=[];
 for(let i=1;i<partition.regions.length;i++){
  const line=scanBoundary(partition,i+1,w,h,rad*2.7);
  if(line.length<3)return [];
  paths.push(line);
 }
 const rings=fitScanLines(paths,rad,w);
 for(const [i,line] of rings.entries()){
  const row=partition.regions[i+1];
  if(line.length<3||line.some((a,j)=>{
   const b=line[(j+1)%line.length];
   return Math.hypot(b.x-a.x,b.y-a.y)<rad;
  }))return [];
  const ring=line.map(p=>({x:left+step*p.x,y:top+step*p.y}));
  ring.hatch=row.hatch;ring.hatchConfidence=row.hatchConfidence;
  result.push(ring);
 }
 return result;
}

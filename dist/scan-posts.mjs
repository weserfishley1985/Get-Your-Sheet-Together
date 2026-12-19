// Square, hollow column symbols on a floor plan. The wall outline, positions
// and returned sizes all use page pixels. Only aligned supports of similar
// size outside the enclosed rooms are candidates for porch posts.
export function scanPosts({width:w,height:h,data},outline,feetPerPixel){
 const rgba=data?.length===4*w*h;
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<50||h<50||w*h>36e6||(!rgba&&data?.length!==w*h)||
    !Number.isFinite(feetPerPixel)||feetPerPixel<=0||!Array.isArray(outline)||outline.length<3||outline.length>300||
    !outline.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)))return [];
 const px=1/feetPerPixel,min=Math.max(5,.36*px),max=Math.min(150,1.4*px);
 if(min>=max)return [];
 const xs=outline.map(p=>p.x),ys=outline.map(p=>p.y),padding=Math.ceil(px*24);
 const left=Math.max(1,Math.floor(Math.min(...xs))-padding),right=Math.min(w-1,Math.ceil(Math.max(...xs))+padding);
 const top=Math.max(1,Math.floor(Math.min(...ys))-padding),end=Math.min(h-1,Math.ceil(Math.max(...ys))+padding);
 const open=new Uint8Array(w*h),items=[];
 const dark=i=>rgba?data[4*i+3]>180&&(data[4*i]+data[4*i+1]+data[4*i+2])<336:data[i]<112;
 for(let y=top;y<end;y++)for(let i=y*w+left;i<y*w+right;i++)if(!dark(i))open[i]=1;
 // Backtrack through visited cells to bound scratch storage at one byte
 // per pixel even for a sheet with a single large white background.
 const back=[0,0,1,-1,w,-w];
 for(let start=top*w;start<end*w;start++){
  if(open[start]!==1)continue;
  let k=start,count=1,x0=start%w,x1=x0,y0=Math.floor(start/w),y1=y0;
  open[k]=0;
  for(;;){
   if(open[k-1]===1)open[--k]=2;
   else if(open[k+1]===1)open[++k]=3;
   else if(open[k-w]===1)open[k-=w]=4;
   else if(open[k+w]===1)open[k+=w]=5;
   else if(k===start)break;
   else {k+=back[open[k]];continue;}
   const x=k%w;
   x0=Math.min(x0,x);x1=Math.max(x1,x);y1=Math.max(y1,Math.floor(k/w));count++;
  }
  const a=x1-x0+1,b=y1-y0+1;
  if(Math.min(a,b)<min||Math.max(a,b)>max||Math.abs(a-b)>.17*Math.max(a,b)||count<.85*a*b)continue;
  const x=(x0+x1)/2,y=(y0+y1)/2;
  // Dimension tags often appear as square frames around a letter. Test the
  // middle separately so corner leaders may cross a genuine post symbol.
  let marks=0,samples=0;
  for(let v=Math.ceil(y-b*.26);v<=y+b*.26;v++)for(let u=Math.ceil(x-a*.26);u<=x+a*.26;u++){
   if(dark(v*w+u))marks++;
   samples++;
  }
  if(marks>.08*samples)continue;
  let edge=Infinity,inside=false;
  for(let j=0;j<outline.length;j++){
   const p=outline[j],q=outline[(j+1)%outline.length],dx=q.x-p.x,dy=q.y-p.y;
   if((p.y>y)!==(q.y>y)&&p.x+(y-p.y)*dx/dy>x)inside=!inside;
   const s=Math.max(0,Math.min(1,((x-p.x)*dx+(y-p.y)*dy)/(dx*dx+dy*dy||1)));
   edge=Math.min(edge,(x-p.x-s*dx)**2+(y-p.y-s*dy)**2);
  }
  if(inside||edge>(px*24)**2||edge<(.4*px)**2)continue;
  // Nominal post width includes the drafting stroke around the opening.
  const width=(a+b)/2+Math.max(1,px*.075);
  items.push({x,y,width});
  if(items.length>300)return [];
 }
 const aligned=items.filter(p=>items.some(q=>{
  const dx=Math.abs(p.x-q.x),dy=Math.abs(p.y-q.y);
  return Math.min(dx,dy)<px*.18&&Math.max(dx,dy)>px*3&&Math.max(dx,dy)<px*30&&Math.abs(p.width-q.width)<px*.16;
 }));
 return aligned.length<=64?aligned:[];
}

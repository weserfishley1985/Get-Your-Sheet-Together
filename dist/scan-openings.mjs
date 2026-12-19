// Read interruptions of paired exterior wall strokes on a raster floor plan.
// Pixel coordinates follow the sheet (y down), offsets start at each wall's
// first corner and all returned dimensions are in feet.
function wallStrokes(sample,n,scale){
 const rows=[];
 for(let y=-Math.round(.6*scale);y<1.3*scale;y++){
  let count=0;
  for(let x=0;x<n;x++)if(sample(x,y)<103)count++;
  rows.push({y,ink:count/n});
 }
 // Prefer paired dark framing over thinner dimension and veneer lines.
 let best=null,score=.06;
 for(const a of rows)for(const b of rows){
  const thickness=(b.y-a.y)/scale;
  if(thickness<.25||thickness>.71)continue;
  const quality=.55*Math.min(a.ink,b.ink)+.25*b.ink+.2*a.ink-.17*Math.abs(a.y/scale)-.08*Math.abs(thickness-.45);
  if(quality>score){score=quality;best={outer:a.y,inner:b.y};}
 }
 return best;
}

function openingsAlong(sample,n,scale,{outer,inner}){
 const thickness=inner-outer;
 const pad=Math.max(1,Math.round(.055*scale));
 const dark=(x,row)=>{
  for(let y=row-pad;y<=row+pad;y++)if(sample(x,y)<103)return true;
  return false;
 };
 const wall=new Uint8Array(n);
 for(let i=0;i<n;i++)wall[i]=dark(i,outer)&&dark(i,inner);
 const solid=i=>wall[i-2]+wall[i-1]+wall[i]+wall[i+1]+wall[i+2]>=3;
 const gaps=[];
 for(let i=2;i<n-2;){
  if(solid(i)){i++;continue;}
  const start=i;
  while(i<n-2&&!solid(i))i++;
  const span=i-start;
  if(span<1.15*scale||span>26*scale||start<=2||i>=n-2)continue;
  // A room partition may erase one wall stroke. A true opening
  // interrupts both. Glazing leaves a fine line between the strokes.
  let intact=0,glazing=0;
  const bars=[];
  for(let x=start;x<i;x++){
   if(dark(x,outer))intact++;
   let middle=false,total=0;
   for(let y=1;y<thickness;y++)if(sample(x,outer+y)<216){
    if(y>=.23*thickness&&y<=.77*thickness)middle=true;
    total++;
   }
   if(middle)glazing++;
   if(total>=.76*(thickness-1))bars.push(x);
  }
  if(intact>.56*span)continue;
  if(glazing>.57*span){
   // Split a bank of adjacent windows at lines spanning the full
   // wall depth. Adjacent jamb strokes belong to one separator.
   let left=start;
   for(let j=0;j<bars.length;j++){
    const l=bars[j];
    while(j+1<bars.length&&bars[j+1]-bars[j]<.32*scale)j++;
    const r=bars[j];
    if(l-left<1.15*scale||i-r<1.15*scale)continue;
    gaps.push({start:left,end:l,kind:'Window'});
    left=r+1;
   }
   gaps.push({start:left,end:i,kind:'Window'});
  }else gaps.push({start,end:i,kind:span>6.75*scale?'Garage door':'Door'});
 }
 return gaps;
}

export function scanOpenings(image,points,feetPerPixel,elevations=[]){
 const {data,width,height}=image||{},scale=1/feetPerPixel;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0||
    !data||data.length!==width*height||!(scale>=9&&scale<=160)||
    !Array.isArray(points)||points.length<3||points.length>300||
    !points.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)&&p.x>=0&&p.y>=0&&p.x<width&&p.y<height))return [];
 const next=i=>points[(i+1)%points.length];
 const winding=Math.sign(points.reduce((s,p,i)=>s+p.x*next(i).y-p.y*next(i).x,0));
 if(!winding)return [];
 const rows=[];
 let budget=32000000;
 for(const [wallIndex,a] of points.entries()){
  const b=next(wallIndex),dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
  if(length<scale*1.75)continue;
  const ux=dx/length,uy=dy/length,n=Math.round(length);
  budget-=n*scale*2;
  if(budget<0)return [];
  const sample=(u,v)=>{
   const x=Math.round(a.x+ux*u-winding*uy*v),y=Math.round(a.y+uy*u+winding*ux*v);
   return x<0||x>=width||y<0||y>=height?255:data[x+y*width];
  };
  const lines=wallStrokes(sample,n,scale);
  if(!lines)continue;
  const span=length/scale;
  let prior=0;
  for(const {start,end,kind} of openingsAlong(sample,n,scale,lines)){
   // Restore the jamb stroke and round the clear width to a nominal size.
   const measured=(end-start+Math.max(1,scale*.08))/scale;
   const width=Math.round(measured*6)/6;
   const center=(start+end)/(2*scale);
   const offset=Math.max(prior,Math.min(span-width,Math.round((center-width/2)*24)/24));
   if(offset+width>span+1e-6||Math.abs(offset+width/2-center)>.14)continue;
   // The floor sheet alone does not establish sill and header elevations.
   const height=kind==='Window'?5:kind==='Garage door'?8:7;
   rows.push({wallIndex,kind,offset,width,height,sill:kind==='Window'?3:0});
   prior=offset+width;
  }
 }
 return measuredOpenings(rows,points,feetPerPixel,winding,elevations);
}

// Match the visible jambs in each projected elevation. A vertical pair
// must agree on its header, sill, width and position before it can change
// the floor-plan estimate. The floor line is the common zero datum.
function elevationHeight(e,center,width,kind){
 const {data,width:w,height:h}=e.image,scale=1/e.feetPerPixel;
 const floor=Math.round(e.y+((e.y1??e.y)-e.y)*(center-e.x0)/(e.x1-e.x0)),door=kind!=='Window';
 const threshold=153,tolerance=Math.max(1,Math.floor(.045*scale));
 const runs=at=>{
  const out=[];
  for(let x=Math.round(at-.58*scale);x<=at+.58*scale;x++){
   if(x<tolerance||x+tolerance>=w)continue;
   let start=null,end=0,count=0;
   for(let z=door?-Math.round(1.8*scale):0;z<=12.5*scale;z++){
    const y=floor-z,k=x+y*w;
    let ink=false;
    if(y>=0&&y<h)for(let d=-tolerance;d<=tolerance;d++)if(data[k+d]<threshold){ink=true;break;}
    if(ink){
     if(start===null)start=z;
     count++;end=z;
    }else if(start!==null&&z-end>.20*scale){
     const sill=start/scale,head=end/scale;
     if(head-sill>=2.35&&head>=5.4&&head<=11.5&&sill<=(door ? .65 : 5)&&count/(end-start)>.78)out.push({x,sill,head});
     start=null;count=0;
    }
   }
  }
  return out;
 };
 const left=runs(center-width/2),right=runs(center+width/2);
 let best,score=Infinity;
 for(const a of left)for(const b of right){
  const sill=(a.sill+b.sill)/2,head=(a.head+b.head)/2;
  if(door&&head<6.2||!door&&sill<.25)continue;
  const d=Math.abs(a.sill-b.sill)+Math.abs(a.head-b.head);
  const dx=Math.abs((a.x+b.x)/2-center)/scale,dw=Math.abs(b.x-a.x-width)/scale;
  if(d>.48||dw>.43)continue;
  const cost=d+.75*dx+dw-.08*(head-sill);
  if(cost<score){score=cost;best={sill,head,a:a.x,b:b.x};}
 }
 if(!best)return null;
 // Look for a separate transom over a matched frame. A horizontal
 // trim or eave alone cannot provide the two continuing jambs.
 const {a,b,sill}=best;
 let {head}=best;
 if(!door){
  let count=0,paired=0,top=0;
  for(let z=Math.round((head+.35)*scale);z<=Math.min((head+3.2)*scale,floor);z++){
   const k=(floor-z)*w,margin=Math.round(.13*scale);
   let l=false,r=false;
   for(let d=-margin;d<=margin;d++){
    if(data[k+a+d]<165)l=true;
    if(data[k+b+d]<165)r=true;
   }
   count++;if(l&&r)paired++;
   if(count<scale*.7||paired/count<.78||!l||!r)continue;
   let dark=0;
   for(let x=a;x<=b;x++)if(data[k+x]<165)dark++;
   if(dark>.67*(b-a)){top=z/scale;break;}
  }
  if(top>head&&top<=11.5)head=top;
 }
 return {sill,head};
}

function measuredOpenings(rows,points,feetPerPixel,winding,elevations){
 if(!Array.isArray(elevations)||!elevations.length)return rows;
 const usable=elevations.slice(0,12).filter(f=>f?.image?.data&&f.image.data.length===f.image.width*f.image.height&&
   [f.x0,f.x1,f.y,f.y1??f.y,f.feetPerPixel].every(Number.isFinite)&&f.x0>=0&&f.x0<f.x1&&f.x1<=f.image.width&&
   f.feetPerPixel>=1/120&&f.feetPerPixel<=1/8);
 const matches=new Map();
 let budget=18000000;
 const xx=points.map(p=>p.x),yy=points.map(p=>p.y);
 const x0=Math.min(...xx),y0=Math.min(...yy),w=Math.max(...xx)-x0,h=Math.max(...yy)-y0;
 for(const row of rows){
  const a=points[row.wallIndex],b=points[(row.wallIndex+1)%points.length];
  const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
  const vertical=Math.abs(dx)<Math.abs(dy)*.8;
  const side=vertical?(dy*winding>0?'right':'left'):(dx*winding>0?'rear':'front');
  const e=usable.find(f=>f.side===side);
  if(!e)continue;
  budget-=40/(e.feetPerPixel**2);
  if(budget<0)break;
  const t=(row.offset+row.width/2)/(feetPerPixel*length);
  const u=vertical?(a.y+dy*t-y0)/h:(a.x+dx*t-x0)/w;
  const center=e.x0+(e.x1-e.x0)*(side==='rear'||side==='right'?1-u:u);
  const width=row.width*Math.abs(vertical?dy:dx)/length/e.feetPerPixel;
  const estimate=elevationHeight(e,center,width,row.kind);
  if(estimate)matches.set(row,{...estimate,side});
 }
 const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)]||0;
 const nominal=v=>Math.round(v*6)/6;
 const observed=[];
 for(const [row,hit] of matches){
  const window=row.kind==='Window';
  // Door thresholds help distinguish a porch line from finished floor.
  // A sunken garage does not shift adjacent window sills.
  const thresholds=[];
  for(const [door,pair] of matches)if(door.kind==='Door'&&pair.side===hit.side&&Math.abs(pair.sill)<.55)thresholds.push(pair.sill);
  row.sill=window?nominal(Math.max(0,hit.sill-median(thresholds))):0;
  row.height=nominal(hit.head-hit.sill);
  observed.push(row);
 }
 // A side return may be hidden by a projecting wing. Infer only from
 // repeated, matching window sizes that agree on both vertical dimensions.
 for(const row of rows)if(!matches.has(row)){
  const peers=observed.filter(p=>p.kind===row.kind&&p.width===row.width);
  if(row.kind==='Window'&&peers.length>=2){
   const sill=median(peers.map(p=>p.sill)),height=median(peers.map(p=>p.height));
   if(peers.every(p=>Math.abs(p.height-height)<.5&&Math.abs(p.sill-sill)<.5)){
    row.sill=sill;row.height=height;
   }
  }
 }
 return rows;
}

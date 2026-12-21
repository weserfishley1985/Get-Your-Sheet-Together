// Each elevation uses the installed wall cells. The order table uses the same
// length groups as the interactive cut list, including gaps in strip numbers.
function drawWallPages(ctx,schedule) {
 const {page,txt,rect,line,polygon,feet,num,C,wallSpec,wood}=ctx;
 const {wall,layout}=schedule;
 const right={align:'right'},center={align:'center'};
 const label=(s,x,y,opt={})=>txt(s,x,y,8.2,{bold:true,color:C.muted,...opt});

 function elevation(row) {
  const segments=row.profile?.segments?.length?row.profile.segments:
   [{left:0,right:row.widthFeet,topLeft:row.height,topRight:row.height}];
  const peak=segments.reduce((v,s)=>Math.max(v,s.topLeft,s.topRight),0);
  const scale=Math.min(440/row.widthFeet,166/Math.max(.01,peak));
  const left=306-row.widthFeet*scale/2,base=302;
  const X=x=>left+x*scale,Y=z=>base-z*scale;
  const edge=X(row.widthFeet);
  rect(40,123,532,225,C.faint);

  for(const c of row.masonryCells||[]){
   const a=X(c.left),b=X(c.right),al=Y(c.bottomLeft),bl=Y(c.bottomRight);
   const ah=Y(c.topLeft),bh=Y(c.topRight);
   polygon([[a,al],[b,bl],[b,bh],[a,ah]],'#D7C3A8','#D7C3A8',.2);
   line(a,ah,b,bh,'#816D5A',.65);
   line(a,al,b,bl,'#816D5A',.65);
  }
  // A seam stops at the window or door. A cropped or invalid opening cannot
  // extend the vector diagram beyond the installed siding.
  for(const p of row.panels){
   for(const c of p.cells){
    const a=X(c.left),b=X(c.right),al=Y(c.bottomLeft??c.bottom),bl=Y(c.bottomRight??c.bottom);
    const ah=Y(c.topLeft),bh=Y(c.topRight);
    polygon([[a,al],[b,bl],[b,bh],[a,ah]],'#CBDFE4','#CBDFE4',.2);
   }
  }
  for(const p of row.panels){
   for(const c of p.cells){
    const a=X(c.left),b=X(c.right),al=Y(c.bottomLeft??c.bottom),bl=Y(c.bottomRight??c.bottom);
    const ah=Y(c.topLeft),bh=Y(c.topRight);
    if(Math.abs(c.left-p.startFeet)<1e-6)line(a,al,a,ah,'#68919E',.48);
    if(Math.abs(c.right-p.endFeet)<1e-6)line(b,bl,b,bh,'#68919E',.48);
    line(a,ah,b,bh,C.navy,.75);
    line(a,al,b,bl,C.navy,.75);
   }
  }
  for(const o of row.openings){
   const a=X(o.offset),b=X(o.offset+o.width),sill=Y(o.sill);
   const h1=Y(o.sill+o.height),h2=Y(o.sill+(o.endHeight??o.height));
   if(a<left-.001||b>edge+.001||sill>base+.001||Math.min(h1,h2)<Y(peak)-.001)continue;
   if(wood(o)){
    polygon([[a,sill],[b,sill],[b,h2],[a,h1]],'#E7BC82','#865523',.65);
    if(b-a>32&&sill-Math.max(h1,h2)>10)label('WOOD',(a+b)/2,(sill+Math.max(h1,h2))/2-4,{...center,color:'#603A18'});
    continue;
   }
   line(a,h1,a,sill,C.teal,.75);
   line(b,h2,b,sill,C.teal,.75);
   if(!row.cutReview){
    line(a,h1,b,h2,C.teal,.75);
    if(o.sill>1e-6)line(a,sill,b,sill,C.teal,.75);
   }
  }
  const hL=segments[0].topLeft,hR=segments.at(-1).topRight;
  for(const [x,h,dir] of [[left,hL,-1],[edge,hR,1]]){
   const y=Y(h),dx=x+dir*6;
   line(dx,y,dx,base,C.muted,.5);
   line(dx-2,y,dx+2,y,C.muted,.65);
   line(dx-2,base,dx+2,base,C.muted,.65);
   txt(feet(h),x+dir*10,(base+y)/2-5,8.5,{align:dir<0?'right':'left',bold:true,color:C.navy,maxWidth:33});
  }
  const strips=row.panels;
  if(strips.length){
   label('STRIP',left-39,309,{maxWidth:33});
   const last=strips.at(-1);
   const finish=X((last.startFeet+last.endFeet)/2);
   let prior=-Infinity;
   for(const p of strips){
    const x=X((p.startFeet+p.endFeet)/2);
    if(p!==last && ((p!==strips[0]&&p.stripNumber%5)||x-prior<26||finish-x<26))continue;
    line(x,base+1,x,base+4,C.muted,.5);
    label(String(p.stripNumber),x,309,{...center,color:C.teal});
    prior=x;
   }
  }
  if(edge-left>54){
   line(left,331,277,331,C.muted,.6);
   line(335,331,edge,331,C.muted,.6);
   for(const x of [left,edge])line(x,328,x,334,C.muted,.6);
  }
  txt(feet(row.widthFeet),306,325,10,{...center,bold:true,maxWidth:52});
 }

 function quantities(row){
  const lf=row.panels.reduce((n,p)=>n+p.length,0);
  const facts=[['PANELS',String(row.panels.length)],['OPENINGS',String(row.openings.filter(o=>!wood(o)).length)],
   ['NET SIDING',num(row.area,1)+' sq ft'],['ORDER LENGTH',num(lf,1)+' lin ft']];
  facts.forEach(([k,v],i)=>{
   const x=40+i*137;
   label(k,x,361);
   txt(v,x,375,14,{bold:true,maxWidth:119,color:C.navy});
  });
  line(40,402,572,402,C.rule,.8);
 }

 function heading(y,s){
  txt('Order lengths',40,y,13,{bold:true,color:C.navy});
  txt(s.maxLength+' ft limit   /   '+s.allowance+'" end allowance',572,y+2,9,{...right,color:C.muted,maxWidth:350});
 }

 // Split only very long lists of non-consecutive strip numbers. The group
 // quantity and affected-panel count appear once, on the first printed line.
 function entries(groups){
  const lines=[];
  for(const g of groups){
   let s='',first=true;
   const push=()=>{lines.push({g,strips:s,first});first=false;};
   for(const part of g.numbers.replace(/[\u2013\u2014]/g,'-').split(', ')){
    if(s && s.length+2+part.length>11){push();s='';}
    s+=(s?', ':'')+part;
   }
   if(s)push();
  }
  return lines;
 }

 function orderTable(rows,x,top,w){
  const compact=w<400;
  const h=compact?14.4:18;
  const pos=compact?[7,113,155,191,251]:[9,208,303,386,522];
  rect(x,top,w,18,C.navy);
  ['Strip','Length','Inches','Qty','With cuts'].forEach((s,i)=>
   label(s,x+pos[i],top+4,{color:C.white,align:i?'right':'left'}));
  let y=top+18;
  rows.forEach(({g,strips,first},i)=>{
   if(i%2===0)rect(x,y,w,h,C.faint);
   const vals=[strips,feet(g.inches/12),String(g.inches),String(g.qty),String(g.withOpenings)];
   vals.forEach((s,j)=>{
    if(!first&&j!==0)return;
    const width=compact?[53,48,38,30,54][j]:[100,94,90,76,125][j];
    txt(s,x+pos[j],y+(compact?2.2:3.5),compact?9:10,{
     align:j?'right':'left',bold:j===3,color:g.oversize?C.alert:C.ink,maxWidth:width
    });
   });
   y+=h;
  });
  line(x,y,x+w,y,C.rule,.6);
  return y;
 }

 // Level elevations often have only one order length. Use the remaining
 // space for a dimension summary of their modelled openings.
 function openingSummary(row,y){
  const bySize=new Map();
  for(const o of row.openings){
   const end=o.endHeight??o.height;
   const k=JSON.stringify([o.kind,o.width,o.height,end,o.sill]);
   if(!bySize.has(k))bySize.set(k,{...o,end,count:0});
   bySize.get(k).count++;
  }
  if(!bySize.size||y+44+bySize.size*17>677)return;
  const hasWood=row.openings.some(wood);
  txt(hasWood?'Opening and wood infill sizes':'Opening sizes',40,y,12,{bold:true,color:C.navy});
  const cols=[47,236,402,492,563];
  y+=20;
  rect(40,y,532,18,C.navy);
  [hasWood?'Cutout':'Opening','Width (in)','Left / right height (in)','Sill (in)','Qty'].forEach((s,j)=>
   label(s,cols[j],y+4,{color:C.white,align:j?'right':'left'}));
  y+=18;
  const inches=n=>String(Number((n*12).toFixed(3)));
  let index=0;
  for(const o of bySize.values()){
   if(index++%2===0)rect(40,y,532,17,C.faint);
   [wood(o)?'Wood infill':o.kind,inches(o.width),inches(o.height)+' / '+inches(o.end),inches(o.sill),String(o.count)].forEach((s,j)=>
    txt(s,cols[j],y+3,9.5,{align:j?'right':'left',bold:j===4,maxWidth:[110,66,150,78,50][j]}));
   y+=17;
  }
  line(40,y,572,y,C.rule,.6);
 }

 for(const [index,row] of layout.rows.entries()){
  if(row.settings?.reference)continue;
  const surface=wall.surfaces[index],rows=entries(surface.groups);
  const spec=wallSpec(row),s=spec.settings;
  const hasWood=row.openings.some(wood);
  const material=[spec.name,s.width+'" coverage',spec.gauge,s.offsetInches?'Shift '+s.offsetInches+'"':'',spec.finish,spec.pan].filter(Boolean).join('   /   ');
  const over=row.panels.filter(p=>p.oversize).length;
  const warnings=[over?over+' over length limit':'',surface.review?'Review wall profile and openings':''].filter(Boolean);
  let offset=0,part=0;
  do{
   const tag='W'+String(index+1).padStart(2,'0');
   page('Wall panels   /   '+tag+(part?'   /   Continued '+(part+1):''),row.name);
   const finish=row.finish?(row.finish.height?'Masonry base to '+feet(row.finish.height)+'   /   Siding above   /   '+material:'Full-height masonry   /   No siding panels') : material;
   txt(finish,40,103,10,{color:C.teal,bold:true,maxWidth:532});
   if(!part){elevation(row);quantities(row);}
   const y=part?127:415;
   if(row.panels.length)heading(y,s);
   const capacity=part?35:15;
   const chunk=rows.slice(offset,offset+capacity*2);
   if(!chunk.length){
    txt(row.masonryArea?'Masonry covers the wall. No siding is included in the order.':hasWood?'No metal siding remains after wood infill and opening cuts.':'No siding remains on this wall after deducting openings.',40,y+4,10);
    if(!part)openingSummary(row,y+38);
   }
   else if(chunk.length<=10){
    const end=orderTable(chunk,40,y+23,532);
    if(!part)openingSummary(row,end+17);
   }else{
    const split=Math.ceil(chunk.length/2);
    orderTable(chunk.slice(0,split),40,y+23,258);
    orderTable(chunk.slice(split),314,y+23,258);
   }
   offset+=chunk.length;
   part++;
   if(warnings.length)txt(warnings.join('   /   '),40,681,9.5,{bold:true,color:C.alert,maxWidth:532});
   line(40,698,572,698,C.rule,.7);
   txt(row.masonryArea?'Tan areas show masonry. '+num(row.masonryArea,1)+' sq ft after openings is excluded from the siding estimate.':row.infill?'Read strips from left to right. This infill fits above the lower roof. Check both sloped edges.':'Read strips from left to right. The order includes full-height blanks before opening cuts.',40,705,9.3,{color:C.muted,maxWidth:532});
   txt(hasWood?'Gold areas show wood infill. These tongue-and-groove sections are excluded from metal siding.':row.masonryArea?'Verify the finish against elevations. Measure siding from the top of masonry where applicable.':row.infill?'The elevation heights start at floor level. Strip dimensions start at each blank’s low corner.':'"With cuts" counts panels crossing a door or window. Verify top slopes and opening sizes on site.',40,718,9.3,{color:C.muted,maxWidth:532});
  }while(offset<rows.length);
 }
}

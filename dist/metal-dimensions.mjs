// Dimension chains for stepped metal roofs and two levels of entry cover.
// Page coordinates are PDF points. Distances passed to the modeller are feet.
const near=(a,b,t=.01)=>Math.abs(a-b)<=t;
const one=values=>values.length===1?values[0]:null;
const centre=l=>l.axis==='y'?l.y-(l.right-l.x)/2:(l.x+l.right)/2;
const row=l=>l.axis==='y'?l.x:l.y;
const exact=d=>d.n>0&&!/±|\+\/-/.test(d.text);
function label(n){
 const ticks=Math.round(n*12*16),ft=Math.floor(ticks/192),rest=ticks%192;
 return ft+"'"+(rest?'-'+(rest/16)+'"':'');
}
function sheet(p){
 const number=p.lines.find(l=>l.x>p.width*.88&&l.y>p.height*.85&&/^[A-Z]\d+(?:\.\d+)+$/i.test(l.text));
 return number?number.text+' (sheet '+p.number+')':'Sheet '+p.number;
}
// Read a chain from a named datum in either direction. A segment is accepted
// only if its printed midpoint agrees with the sum of the preceding segments.
// Adjacent dimensions must be on the same baseline and close the full span.
function spans(dims,axis,origin,direction,scale,total,accept){
 const bands=[];
 for(const d of dims){
  if(!exact(d)||d.axis!==axis||!accept(d)||d.n>=total)continue;
  const start=direction*(centre(d)-origin)/scale-d.n/2;
  if(start*scale<-.65||(start+d.n-total)*scale>.65)continue;
  let band=bands.find(b=>near(b.at,row(d),.5));
  if(!band){band={at:row(d),list:[]};bands.push(band);}
  band.list.push({start,n:d.n});
 }
 const out=[];
 for(const {list} of bands){
  let at=0;
  const run=[];
  for(const d of list.sort((a,b)=>a.start-b.start)){
   if(!near(at,d.start,.65/scale)){run.length=0;break;}
   run.push({start:at,length:d.n});at+=d.n;
  }
  if(run.length>1&&near(at,total,.001))out.push(run);
 }
 return out;
}
function checkedLine(shape,d,axis,start,finish,band=.65){
 const {x,y,scale}=shape.frame,base=axis==='x'?x:y,offset=axis==='x'?y:x;
 const at=row(d),lines=axis==='x'?shape.rows:shape.cols;
 // The text baseline sits just inside the dimension line. Permit the short
 // line overruns beyond the ticks but not a longer grid or an overall string.
 return lines.some(l=>{
  const lo=base+l.lo*scale,hi=base+l.hi*scale;
  return near(offset+l.at*scale,at,d.height*band)&&lo<=start+.5&&hi>=finish-.5&&
   start-lo<d.height*1.5&&hi-finish<d.height*1.5;
 });
}
export function southDimensions(roof,dims,shape,shop,depth,edge){
 const {x,y,scale}=shape.frame,wall=y+depth*scale,end=y+edge.at*scale;
 const stations=spans(dims,'x',x,1,scale,shop,d=>d.y>end).filter(run=>run.length===3&&
  near(run[1].start,edge.lo,.08)&&near(run[1].start+run[1].length,edge.hi,.08));
 const chain=one(stations);
 if(!chain)return null;
 const [left,middle,right]=chain;
 const drawn=edge.at-depth;
 const aligned=(d,band=.65)=>d.axis==='y'&&(d.x<x||d.x>x+shop*scale)&&
   near(centre(d),(wall+end)/2,.65)&&checkedLine(shape,d,'y',wall,end,band);
 const delegated=roof.lines.some(l=>/^(?:PER |BY |SEE )?(?:PEMB|MANUFACTURER|MFR|SUPPLIER)\b/i.test(l.text)&&aligned(l,1.45));
 const labels=dims.filter(d=>exact(d)&&aligned(d));
 const value=one([...new Set(labels.map(l=>l.n))]);
 const conflict=labels.length&&(!value||!near(value,drawn,.08)||delegated);
 const printed=!delegated&&!conflict&&value;
 const status=conflict?'conflict':delegated?'manufacturer':printed?'printed':'estimated';
 const projection={x:left.length,length:middle.length,depth:printed||Math.round(drawn*12)/12,status};
 const note=sheet(roof)+' · South projection '+label(middle.length)+' wide, '+label(left.length)+
   ' from the west end and '+label(right.length)+' from the east end.';
 const reason=conflict?'Conflicting dimensions. Verify depth before ordering.':
   delegated?'The roof plan defers depth to the metal building manufacturer.':'No matching depth dimension. Verify before ordering.';
 return {projection,notes:[note,printed?'South projection depth '+label(printed)+' dimensioned on '+sheet(roof)+'.':
  'South projection depth about '+label(projection.depth)+' from the outline only. '+reason]};
}

// On a reflected ceiling sheet the plan may share a page with unrelated
// details. Use the scale by the plan title, not a scale from a detail.
function planView(page){
 const title=page.lines.find(l=>/^(?:FIRST|SECOND|1ST|2ND|GROUND|UPPER|LOWER)(?: FLOOR| LEVEL)? REFLECTED CEILING PLAN$/i.test(l.text));
 if(!title||!page.lines.some(l=>/\bCANOPY\b/i.test(l.text)))return null;
 const scale=one(page.lines.filter(l=>l.x>=title.x-title.height&&l.x<=title.right+title.height&&l.y>title.y&&
  l.y<=title.y+title.height*2.5).map(l=>l.text.replace(/[\s\\]/g,'').match(/^(\d+)\/(\d+)"=1'(?:-0")?$/)).filter(Boolean));
 if(!scale)return null;
 const k=72*Number(scale[1])/Number(scale[2]);
 if(!Number.isFinite(k)||k<1||k>72)return null;
 return {scale:k,upper:/^(SECOND|2ND|UPPER)/i.test(title.text)};
}
// Register the northeast corner from two orthogonal outside strings.
// Each projection depth must occur on both axes. Intervening detail text,
// interior partitions and the rest of the building cannot set the depth.
function ceilingFrame(dims,k,officeDepth,width){
 const H=dims.filter(d=>d.axis==='x'&&exact(d));
 const V=dims.filter(d=>d.axis==='y'&&exact(d));
 const frames=[];
 for(const full of V.filter(v=>near(v.n,officeDepth)).slice(0,8)){
  const y=centre(full)-officeDepth*k/2;
  const outside=one(V.filter(v=>near(v.x,full.x,.5)&&near(centre(v)+v.n*k/2,y,.65)));
  if(!outside)continue;
  for(const ex of H.filter(h=>near(h.n,outside.n)&&h.y<y-h.n*k&&centre(h)<full.x)){
   const x=centre(ex)-ex.n*k/2;
   const span=one(H.filter(h=>near(h.y,ex.y,.5)&&near(centre(h)+h.n*k/2,x,.65)&&h.n<width));
   if(!span||x>=full.x||x<=0)continue;
   const north=spans(dims,'x',x,-1,k,span.n,l=>l.y>ex.y&&l.y<y);
   const east=[];
   for(const partial of V.filter(v=>v.x>x&&v.x<full.x&&v.n<officeDepth&&near(centre(v)-v.n*k/2,y,.65)).slice(0,16)){
    const parts=spans(dims,'y',y,1,k,partial.n,l=>l.x>x&&l.x<partial.x);
    east.push(...parts);
   }
   if(north.length||east.length)frames.push({north,east,depth:ex.n});
  }
 }
 return one(frames);
}
export function resolveCanopies(pages,dimensions,roof,upper,traces,width,shop,officeDepth){
 const views=[];
 for(const page of pages){
  if(page.lines.length>6000)continue;
  const view=planView(page);
  if(!view)continue;
  const dims=dimensions(page);
  if(dims.length>500)continue;
  const frame=ceilingFrame(dims,view.scale,officeDepth,width-shop);
  if(frame)views.push({...frame,upper:view.upper,page});
 }
 const high=one(views.filter(v=>v.upper));
 const agrees=high&&near(high.depth,upper.depth)&&
  high.north.some(run=>near(run[0].length,upper.north))&&high.east.some(run=>near(run[0].length,upper.east));
 const origin=sheet(roof)+(agrees?' and '+sheet(high.page):'');
 const notes=[origin+' · Upper L canopy projects '+label(upper.depth)+' on both sides. Outside runs '+
  label(upper.north+upper.depth)+' north and '+label(upper.east+upper.depth)+' east, including the corner.'];
 if(high&&!agrees)notes.push('Upper canopy dimensions disagree between sheets. Check the roof plan.');
 const low=one(views.filter(v=>!v.upper));
 const decks=traces.map(trace=>{
  const north=trace.side==='North';
  const found=[];
  if(low&&near(low.depth,trace.depth,.08)){
   for(const chain of north?low.north:low.east)for(const {length,start} of chain){
    const station=north?width-start-length:start;
    if(near(length,trace.length,.08)&&near(station,trace.start,.08))found.push({station,length,start});
   }
  }
  const dim=one(found);
  if(!dim){
   notes.push(trace.side+' lower canopy approximately '+label(trace.length)+' by '+label(trace.depth)+
    '. No matching ceiling dimension chain. Verify the outline.');
   return {...trace,dimensioned:false};
  }
  notes.push(sheet(low.page)+' · '+trace.side+' lower canopy '+label(dim.length)+' by '+label(low.depth)+
    ', starting '+label(dim.start)+(north?' west':' south')+' of the northeast corner.');
  return {...trace,start:dim.station,length:dim.length,depth:low.depth,dimensioned:true,sheet:low.page.number};
 });
 return {decks,notes,upperSheet:agrees?high.page.number:null};
}

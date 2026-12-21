import {southDimensions,resolveCanopies} from './metal-dimensions.mjs';
// Orthogonal two-bay buildings with a common ridge and a stepped return.
// Work in drawing points until the scale, dimension chains and CAD outline agree.
const near=(a,b,t=.08)=>Math.abs(a-b)<=t;
const unique=a=>[...new Set(a)];
const inch=x=>Math.round(x*12)/12;
const word=s=>s.toUpperCase().replace(/[\s.]+/g,' ').trim();
const has=(p,re)=>p.lines.some(l=>re.test(word(l.text)));
function distance(s){
 const m=s.trim().replace(/[′’]/g,"'").replace(/[″”]/g,'"')
   .match(/^(\d{1,4})\s*'\s*(?:-?\s*(\d{1,2})(?:\s+(\d+)\/(\d+))?\s*")?\s*(?:±|\+\/-)?$/);
 if(!m||m[2]>=12||m[3]&&!(+m[4]>+m[3]))return null;
 return +m[1]+(Number(m[2]||0)+(m[3]?+m[3]/+m[4]:0))/12;
}
function dimensions(page){
 return page.lines.map(l=>({...l,n:distance(l.text)})).filter(l=>l.n!=null);
}
function planScale(page){
 const samples=page.lines.map(l=>l.text.replace(/[\\\s]/g,'').match(/^(\d+)\/(\d+)"=1'(?:-0")?$/))
  .filter(Boolean).map(m=>72*+m[1]/+m[2]).filter(n=>n>0&&Number.isFinite(n));
 return unique(samples).length===1?samples[0]:null;
}
// Find the overall dimension and two subdimensions repeated opposite each other
// on both sheets. An isolated similar number in notes does not fix a wall.
function chain(axis,roof,floor){
 const key=axis==='x'?'y':'x';
 const repeated=a=>{
  const group=new Map();
  for(const d of a)if(d.axis===axis&&d.n>0){
   const obj=group.get(d.n)||[Infinity,-Infinity];
   obj[0]=Math.min(obj[0],d[key]);obj[1]=Math.max(obj[1],d[key]);group.set(d.n,obj);
  }
  return [...group].filter(([,p])=>p[1]-p[0]>20).map(([n])=>n);
 };
 const printed=new Set(repeated(floor));
 const common=repeated(roof).filter(n=>printed.has(n)).sort((a,b)=>b-a);
 if(common.length!==3||!near(common[0],common[1]+common[2],.01))return null;
 return common;
}
function levels(p,pattern){
 const dims=dimensions(p).filter(d=>d.axis==='x');
 if(dims.length>1500)return [];
 const found=[];
 for(const l of p.lines)if(pattern.test(word(l.text))){
  const candidates=dims.filter(d=>d.y<l.y-l.height*.5&&d.y>l.y-l.height*2.1&&
   Math.min(Math.abs(d.x-l.x),Math.abs(d.right-l.right))<l.height*1.8);
  if(candidates.length===1)found.push(candidates[0]);
 }
 return found;
}
function orthogonal(paths){
 const h=[],v=[];
 for(const path of paths)for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i];
  if(near(a.y,b.y,.025)&&Math.abs(a.x-b.x)>.1)h.push({lo:Math.min(a.x,b.x),hi:Math.max(a.x,b.x),at:a.y});
  else if(near(a.x,b.x,.025)&&Math.abs(a.y-b.y)>.1)v.push({lo:Math.min(a.y,b.y),hi:Math.max(a.y,b.y),at:a.x});
 }
 return {h,v};
}
const edge=(lines,at,lo,hi)=>lines.some(l=>near(l.at,at)&&near(l.lo,lo)&&near(l.hi,hi));
function footprint(paths,scale,width,depth,shop,officeDepth){
 const {h,v}=orthogonal(paths);
 const west=v.filter(l=>near((l.hi-l.lo)/scale,depth));
 if(west.length>50)return null;
 for(const side of west){
  const x=side.at,y=side.lo;
  const transform=(lines,origin,other)=>lines.map(l=>({lo:(l.lo-origin)/scale,hi:(l.hi-origin)/scale,at:(l.at-other)/scale}));
  const rows=transform(h,x,y), cols=transform(v,y,x);
  if(!edge(rows,0,0,shop)||!edge(rows,0,shop,width)||!edge(cols,width,0,officeDepth)||
     !edge(rows,officeDepth,shop,width))continue;
  return {rows,cols,frame:{x,y,scale}};
 }
 return null;
}

function southExtension(shape,shop,depth,dims,roof){
 const {rows,cols}=shape;
 if(edge(rows,depth,0,shop))return null;
 const possible=rows.filter(l=>l.at>depth+.5&&l.lo>.1&&l.hi<shop-.1&&l.hi-l.lo>1);
 for(const l of possible.slice(0,60)){
  if(!edge(rows,depth,0,l.lo)||!edge(rows,depth,l.hi,shop)||
     !edge(cols,l.lo,depth,l.at)||!edge(cols,l.hi,depth,l.at))continue;
  const measured=southDimensions(roof,dims,shape,shop,depth,l);
  if(measured)return measured;
 }
 return false;
}
function cornerCanopy(shape,width,shop,officeDepth,dims){
 const {rows,cols,frame}=shape;
 // A depth label has to span the wall and the fascia, not just match
 // a number occurring elsewhere on the roof plan.
 function printed(axis,start,end){
  const horizontal=axis==='x';
  const anchor=horizontal?frame.x:frame.y;
  const matches=dims.filter(d=>d.axis===axis&&!/±|\+\/-/.test(d.text)&&
   (horizontal?d.y<frame.y:d.x>frame.x+width*frame.scale)&&
   near(d.n,end-start,.055)&&near(horizontal?(d.x+d.right)/2:d.y-(d.right-d.x)/2,
     anchor+(start+end)/2*frame.scale,.65));
  const values=unique(matches.map(m=>m.n));
  return values.length===1?values[0]:null;
 }
 // A complete outside L has two square returns to the wall. Ignore the
 // shorter inner flashing path and verify both projections in the dimensions.
 for(const l of rows.filter(l=>l.at<-.1&&l.lo>shop&&l.lo<width&&l.hi>width).slice(0,50)){
  const depth=printed('y',l.at,0),north=printed('x',l.lo,width);
  if(!depth||!north||!near(depth,l.hi-width)||!near(printed('x',width,l.hi)??-1,depth)||
      !edge(cols,l.lo,l.at,0))continue;
  const run=cols.find(v=>near(v.at,l.hi)&&near(v.lo,l.at)&&v.hi>0&&v.hi<officeDepth);
  if(!run||!edge(rows,run.hi,width,l.hi))continue;
  const east=printed('y',0,run.hi);
  if(east)return {north,east,depth};
 }
 return null;
}
// The decks below the corner roof are represented by dashed open rectangles.
// Accumulate only collinear dashes bounded by the two ends of a fascia.
function deckTraces(shape,upper,width){
 const {rows,cols}=shape;
 const traces=[];
 for(const north of [true,false]){
  const base=north?0:width, start=north?width-upper.north:0,end=north?width:upper.east;
  const groups=new Map();
  for(const l of north?rows:cols){
   const depth=(l.at-base)*(north?-1:1);
   if(depth<.5||depth>upper.depth||l.lo<start-.02||l.hi>end+.02)continue;
   const key=inch(depth);if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(l);
  }
  for(const [depth,segments] of groups){
   if(segments.length<3)continue;
   segments.sort((a,b)=>a.lo-b.lo);
   let connected=true;
   for(let i=1;i<segments.length;i++){
    const gap=segments[i].lo-segments[i-1].hi;
    if(gap<=0||gap>segments[i].hi-segments[i].lo)connected=false;
   }
   if(!connected)continue;
   const lo=segments[0].lo,hi=segments.at(-1).hi;
   const ends=north?cols:rows;
   if(![lo,hi].every(d=>ends.some(l=>near(l.at,d)&&(north?near(l.lo,-depth):near(l.hi,width+depth)))))continue;
   traces.push({side:north?'North':'East',start:inch(lo),length:inch(hi-lo),depth});
  }
 }
 return traces;
}
// Stacked fractions may appear as a raised numerator and a separate "4:12".
// Only a paired value in a deck drain detail is used for these canopy planes.
function deckDrain(pages){
 const values=[];
 for(const p of pages)if(has(p,/METAL DECK/)&&has(p,/CANOPY/)){
  const nums=p.lines.filter(l=>/^\d+$/.test(l.text));
  for(const l of p.lines){
   const m=l.text.match(/^(\d+)(?:\/(\d+))?\s*[:/]\s*12\s+PITCH TO DRAIN/i);
   if(!m)continue;
   const num=nums.find(a=>near(a.right,l.x,l.height*.25)&&l.y>a.y+l.height*.2&&l.y<a.y+l.height);
   const pitch=m[2]?+m[1]/+m[2]:num?Number(num.text)/+m[1]:Number(m[1]);
   if(pitch>0&&pitch<=1)values.push(pitch);
  }
 }
 return unique(values).length===1?values[0]:null;
}
// Match two soffit levels at the SAME X in the enlarged elevation. Their
// separation establishes the local scale (the general elevations differ).
function canopySection(h,marks,upper,lower){
 const bottoms=unique(marks.map(l=>l.n)).sort((a,b)=>a-b);
 if(bottoms.length!==2||marks.length>100)return null;
 const [low,high]=bottoms;
 for(const a of marks.filter(l=>l.n===low)){
  const b=marks.find(l=>l.n===high&&near(a.x,l.x,a.height));
  if(!b)continue;
  const scale=(a.y-b.y)/(high-low);
  if(scale<=0)continue;
  function thickness(label,length){
   const lines=h.filter(l=>near((l.hi-l.lo)/scale,length)&&
    l.at>=label.y-3*scale&&l.at<=label.y+label.height);
   if(lines.length>100)return null;
   for(const l of lines)if(near(l.at,label.y+label.height*.36,label.height*.34)){
    const top=lines.filter(m=>near(l.lo,m.lo,.2)&&near(l.hi,m.hi,.2)&&m.at<l.at-.1);
    if(top.length)return inch((l.at-Math.min(...top.map(m=>m.at)))/scale);
   }
   return null;
  }
  const t=thickness(b,upper.north+upper.depth);
  const edges=lower.map(d=>thickness(a,d.length));
  if(t&&edges.every(Boolean))return {low,high,t,edges};
 }
 return null;
}
function keyMark(page,re){
 const legend=page.lines.find(l=>re.test(word(l.text)));
 if(!legend)return null;
 return page.lines.find(l=>/^\d+$/.test(l.text)&&near(l.y,legend.y,legend.height*.8)&&
    l.x<legend.x&&l.x>legend.x-legend.height*4)?.text;
}
function inside(l,frame,x1,x2,y1,y2){
 const x=(l.x-frame.x)/frame.scale,y=(l.y-frame.y)/frame.scale;
 return x>x1&&x<x2&&y>y1&&y<y2;
}
export async function readMetalEnvelope(doc){
 if(typeof doc.paths!=='function'||!doc.pages?.length)return null;
 const pages=doc.pages;
 const roof=pages.find(p=>has(p,/^(OVERALL )?ROOF PLAN$/)&&has(p,/METAL ROOF/)&&has(p,/MEMBRANE ROOF/)&&has(p,/^RIDGE$/));
 if(!roof)return null;
 const scale=planScale(roof);
 const floor=pages.find(p=>has(p,/^(OVERALL )?(FIRST |GROUND |1ST )?FLOOR PLAN$/)&&has(p,/^WAREHOUSE$/)&&has(p,/^OFFICE$/)&&planScale(p)===scale);
 const elevation=pages.find(p=>has(p,/^NORTH ELEVATION$/)&&has(p,/^SOUTH ELEVATION$/)&&has(p,/^T O RIDGE$/));
 if(!scale||!floor||!elevation||roof.lines.length>6000||elevation.lines.length>6000)return null;
 const dims=dimensions(roof),floorDims=dimensions(floor);
 const xs=chain('x',dims,floorDims),ys=chain('y',dims,floorDims);
 if(!xs||!ys)return null;
 const [width,shop]=xs,[depth,officeDepth]=ys;
 const shape=footprint(await doc.paths(roof.number),scale,width,depth,shop,officeDepth);
 if(!shape)return null;
 const {frame,rows}=shape;
 const main=l=>inside(l,frame,0,shop,0,depth),wing=l=>inside(l,frame,shop,width,0,officeDepth);
 if(!floor.lines.some(l=>word(l.text)==='WAREHOUSE'&&main(l))||
   !floor.lines.some(l=>word(l.text)==='OFFICE'&&wing(l)))return null;
 const metal=keyMark(roof,/METAL ROOF/),membrane=keyMark(roof,/MEMBRANE ROOF/);
 if(!metal||!membrane||metal===membrane||!roof.lines.some(l=>l.text===metal&&main(l))||
      !roof.lines.some(l=>l.text===membrane&&wing(l)))return null;
 const slopes=roof.lines.filter(l=>/^\d+(?:\.\d+)?\s*[:/]\s*12$/.test(l.text)&&(main(l)||wing(l)));
 const pitches=unique(slopes.map(l=>parseFloat(l.text)));
 if(pitches.length!==1||!pitches[0]||slopes.length<4)return null;
 const pitch=pitches[0];
 const heights=pattern=>unique(levels(elevation,pattern).map(l=>l.n));
 const peaks=heights(/^T O RIDGE$/),parapets=heights(/^T O PARAPET$/),eaves=heights(/^EAVE$/);
 if(peaks.length!==1||parapets.length!==1||eaves.length!==2)return null;
 const peak=peaks[0],parapet=parapets[0];
 if(parapet<peak||Math.max(...eaves)>=peak)return null;
 // The roof has one through ridge. Constrain it by both eaves, an independent
 // line on each bay, the ridge labels and slope marks on both sides.
 const solutions=eaves.map(northEave=>({northEave,southEave:eaves.find(n=>n!==northEave),
    ridgeY:inch((peak-northEave)*12/pitch)})).filter(({ridgeY,southEave})=>
   ridgeY>0&&ridgeY<officeDepth&&near(peak-(depth-ridgeY)*pitch/12,southEave,.05)&&
   edge(rows,ridgeY,0,shop)&&rows.some(l=>near(l.at,ridgeY)&&near(l.lo,shop)&&near(l.hi,width,1))&&
   [main,wing].every(zone=>roof.lines.some(l=>zone(l)&&word(l.text)==='RIDGE'&&near(l.y,frame.y+ridgeY*scale,l.height))&&
    [1,-1].every(sign=>slopes.some(l=>zone(l)&&sign*(l.y-frame.y-ridgeY*scale)>0))));
 if(solutions.length!==1)return null;
 const notes=[];
 const cmu=unique(pages.filter(p=>has(p,/^T O CMU$/)).flatMap(p=>levels(p,/^T O CMU$/).map(l=>l.n)));
 const base=has(elevation,/CMU BASE/)&&cmu.length===1?cmu[0]:0;
 if(!base)notes.push('CMU base height could not be verified. Check siding at grade.');
 const south=southExtension(shape,shop,depth,dims,roof);
 if(south===false)return null;
 const projection=south?.projection||null;
 if(south)notes.push(...south.notes);
 let upper=cornerCanopy(shape,width,shop,officeDepth,dims),lower=[];
 if(upper){
  const resolved=resolveCanopies(pages,dimensions,roof,upper,deckTraces(shape,upper,width),width,shop,officeDepth);
  const traces=resolved.decks;
  notes.push(...resolved.notes);
  const section=canopySection(orthogonal(await doc.paths(elevation.number)).h,levels(elevation,/^B O CANOPY$/),upper,traces);
  if(section){
   upper={...upper,height:section.high+section.t,thickness:section.t,ceilingSheet:resolved.upperSheet};
   const pitch=deckDrain(pages);
   if(pitch)lower=traces.map((d,i)=>{
    const thickness=inch(section.edges[i]-d.depth*pitch/12);
    return {...d,height:section.low+thickness,thickness,pitch};
   }).filter(d=>d.thickness>0);
   const levelNote='Sheet '+elevation.number+' · Canopy undersides '+section.high+' ft upper and '+section.low+' ft lower.';
   notes.push(levelNote+(pitch?' Lower deck pitch '+(pitch===.25?'1/4':pitch)+':12.':''));
   notes.push('Fascia heights are estimated from elevations. Upper membrane shown level. Check framing and tapered insulation before ordering.');
  }else upper=null;
 }
 if(has(elevation,/CANOPY/)&&(!upper||lower.length!==2))notes.push('Some canopy details could not be confirmed. Check all entry roofs.');
 return {width,depth,shop,officeDepth,...solutions[0],peak,parapet,pitch,base,projection,upper,lower,frame,notes,
  sheets:{floor:floor.number,roof:roof.number,elevation:elevation.number}};
}

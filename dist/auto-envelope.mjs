import {MM_PER_FOOT} from './plan-units.mjs';
import {gableReturns} from './roof-network.mjs';
import {linesOn,drawingScale} from './cad-measurements.mjs';
import {dimensionFeet} from './plan-recognition.mjs';

const near=(a,b,t)=>Math.abs(a-b)<=t;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const wholeInch=n=>Math.round(n*12)/12;
const floorName=/^(?:(?:MAIN|FIRST|GROUND|1ST) )?FLOOR PLAN$/;
const roofName=/^(?:MAIN )?ROOF (?:FRAMING )?PLAN$/;

// Look for four joined straight sides rather than using the sheet border or
// the largest number printed on the drawing. All coordinates are PDF points.
export function rectangles(segments,scale,page){
 const tol=Math.max(.35,scale/16);
 const long=segments.filter(([a,b])=>distance(a,b)>=4*scale);
 const hs=long.filter(([a,b])=>near(a.y,b.y,tol)).map(([a,b])=>a.x<b.x?[a,b]:[b,a]);
 const vs=long.filter(([a,b])=>near(a.x,b.x,tol)).map(([a,b])=>a.y<b.y?[a,b]:[b,a]);
 const boxes=[];
 if(hs.length>600||vs.length>600)return boxes;
 let trials=0;
 for(const [a,b] of hs)for(const [d,c] of hs){
  if(d.y-a.y<4*scale||!near(d.x,a.x,tol)||!near(c.x,b.x,tol))continue;
  if(++trials>900)return [];
  if(![a,b].every(pt=>vs.some(([s,e])=>near(s.x,pt.x,tol)&&near(s.y,a.y,tol)&&near(e.y,d.y,tol))))continue;
  if(b.x-a.x>.93*page.width||d.y-a.y>.93*page.height)continue;
  const width=wholeInch((b.x-a.x)/scale),depth=wholeInch((d.y-a.y)/scale);
  if(width>540||depth>540)continue;
  if(!boxes.some(q=>near(q.l,a.x,tol)&&near(q.r,b.x,tol)&&near(q.t,a.y,tol)&&near(q.b,d.y,tol)))
    boxes.push({width,depth,l:a.x,r:b.x,t:a.y,b:d.y});
 }
 return boxes;
}
function segmentsOf(paths,scale){
 const result=[];
 for(const path of paths)for(let i=1;i<path.length;i++){
  if(distance(path[i-1],path[i])>=scale*.75)result.push([path[i-1],path[i]]);
 }
 return result;
}
function identifyRoof(box,segments,scale){
 const {l,r,t,b}=box,midX=(l+r)/2,midY=(t+b)/2;
 const tol=Math.max(.55,scale/12),half=Math.min(r-l,b-t)/2;
 const corners=[[l,t],[r,t],[r,b],[l,b]];
 const targets=corners.map(([x,y])=>[x+(x===l?half:-half),y+(y===t?half:-half)]);
 const same=(a,p)=>near(a.x,p[0],tol)&&near(a.y,p[1],tol);
 const line=(p,q)=>segments.some(([a,b])=>same(a,p)&&same(b,q)||same(b,p)&&same(a,q));
 if(corners.every((p,i)=>line(p,targets[i]))&&
   (near(r-l,b-t,tol)||line(targets[0],targets[2])))return {roofType:'hip'};
 // A ridge is centered and continuous. Reject divided or crossed roof fields.
 const ns=line([midX,t],[midX,b]),ew=line([l,midY],[r,midY]);
 if(ns===ew)return null;
 if(segments.some(([a,z])=>[a,z].every(p=>p.x>=l-tol&&p.x<=r+tol&&p.y>=t-tol&&p.y<=b+tol)&&
  Math.abs(a.x-z.x)>2*scale&&Math.abs(a.y-z.y)>2*scale))return null;
 return {roofType:'gable',ridge:ns?'NS':'EW'};
}

function elevationRoof(lines,segments,width,depth,scale,front){
 const observations=[];
 const headings=lines.filter(l=>/^(?:NORTH|SOUTH|EAST|WEST|FRONT|REAR|LEFT|RIGHT) (?:EXTERIOR )?ELEVATION$/.test(l.text));
 if(!headings.length||headings.length>12)return observations;
 for(const h of headings){
  const ns=/^(NORTH|SOUTH|FRONT|REAR)/.test(h.text);
  const span=ns?width:depth;
  if(!span)continue;
  const walls=segments.filter(([a,b])=>Math.abs(a.x-b.x)<.5&&Math.abs(a.y-b.y)>=6*scale)
    .map(([a,b])=>a.y<b.y?[a,b]:[b,a]).filter(([a,b])=>b.y<h.y+scale && h.y-b.y<12*scale);
  if(walls.length>200)continue;
  const diagonals=segments.filter(([a,b])=>Math.abs(a.x-b.x)>=.38*scale*span&&Math.abs(a.y-b.y)>=scale*.35);
  for(const [tl,bl] of walls)for(const [tr,br] of walls){
   if(!near(tr.x-tl.x,span*scale,scale/12)||!near(bl.y,br.y,scale/12))continue;
   if(h.x<tl.x-scale||h.x>tr.x+scale)continue;
   const eave=wholeInch((bl.y-Math.max(tl.y,tr.y))/scale);
   const joint=(a,b)=>distance(a,b)<scale/9;
   const ends=pt=>diagonals.flatMap(([a,b])=>joint(a,pt)?[b]:joint(b,pt)?[a]:[]);
   const left=ends(tl),right=ends(tr);
   if(left.length>12||right.length>12)continue;
   const rise=left.find(pt=>right.some(q=>joint(q,pt))&&near(pt.x,(tl.x+tr.x)/2,scale/9)&&pt.y<tl.y);
   if(near(tl.y,tr.y,scale/12)&&rise){
    observations.push({wallHeight:eave,roofType:'gable',ridge:ns?'NS':'EW',pitch:Math.round((tl.y-rise.y)*24/(span*scale)*100)/100});
   }else if(left.some(pt=>joint(pt,tr))){
    const back=front==='North'?'South':'North',side=h.text.split(' ')[0];
    const direction=({FRONT:front,REAR:back,LEFT:front==='North'?'East':'West',RIGHT:front==='North'?'West':'East'})[side]||side[0]+side.slice(1).toLowerCase();
    const start={North:'East',South:'West',East:'South',West:'North'}[direction];
    const opposite={North:'South',South:'North',East:'West',West:'East'};
    observations.push({wallHeight:eave,roofType:'shed',downslope:tl.y>tr.y?start:opposite[start],pitch:Math.round(Math.abs(tl.y-tr.y)*12/(span*scale)*100)/100});
   }
  }
 }
 return observations;
}

// A scaled vector measurement is an estimate. Require independent labels on
// both axes for a wall footprint and consistent span and height observations.
export async function readEnvelope(doc,known,front='South'){
 const offers=new Map(),notes=[],sources={},values={};
 const offer=(k,v,page,how)=>{
  if(v==null)return;
  const list=offers.get(k)||[];
  list.push({v,source:'Sheet '+page.number+' · '+how});offers.set(k,list);
 };
 const views=[],gables=[];
 for(const page of doc.pages){
  const lines=linesOn(page);
  const floor=lines.some(t=>floorName.test(t.text)),roof=lines.some(t=>roofName.test(t.text));
  const elev=lines.some(t=>/ ELEVATION$/.test(t.text));
  if(!floor&&!roof&&!elev)continue;
  const scale=page.dxf?page.dxf.scale:drawingScale(lines);
  if(!scale||lines.length>3500||views.length>=16)continue;
  views.push({page,scale,lines,floor,roof,elev});
 }
 for(const v of views.filter(t=>t.floor)){
  const {page,scale,lines}=v;
  const mm=lines.some(l=>/^(?:ALL )?DIMENSIONS (?:ARE )?IN (?:MM|MILLIMET(?:ER|RE)S)\b/.test(l.text));
  const dims=lines.filter(l=>/^\d{1,3}(?:\.\d+)?\s*'/.test(l.text)||/^\d+(?:\.\d+)?\s*(?:MM|CM|M)$/.test(l.text)||mm&&/^\d{3,6}$/.test(l.text))
    .map(l=>({...l,ft:dimensionFeet(mm&&/^\d+$/.test(l.text)?l.text+' mm':l.text),metric:!l.text.includes("'")}));
  if(dims.length>650)continue;
  const seg=segmentsOf(await doc.paths(page.number),scale);
  const outlines=rectangles(seg,scale,page);
  const fits=outlines.filter(box=>{
   // A dimensioned room, deck or furniture block can also have four
   // corners. Only exterior candidates may compete with overall dimensions.
   if(outlines.some(b=>b!==box&&b.l<=box.l&&b.r>=box.r&&b.t<=box.t&&b.b>=box.b))return false;
   if(known.width&&known.depth&&box.width<=known.width&&box.depth<=known.depth&&
      box.width*box.depth<.6*known.width*known.depth)return false;
   const mid=(box.l+box.r)/2,vert=(box.t+box.b)/2;
   const matches=(d,value)=>d.ft!=null&&(d.metric?near(d.ft,value,.51/12):d.ft===value);
   const horizontal=dims.filter(d=>d.axis==='x'&&matches(d,box.width)&&near((d.x+d.right)/2,mid,2*d.height)&&
     (d.y<box.t||d.y>box.b)&&Math.min(Math.abs(d.y-box.t),Math.abs(d.y-box.b))<12*scale);
   const vertical=dims.filter(d=>d.axis==='y'&&matches(d,box.depth)&&near(d.y-(d.right-d.x)/2,vert,2*d.height)&&
     (d.x<box.l||d.x>box.r)&&Math.min(Math.abs(d.x-box.l),Math.abs(d.x-box.r))<12*scale);
   if(!horizontal.length||!vertical.length)return false;
   if([horizontal,vertical].some(set=>set.some(d=>d.ft!==set[0].ft))){
     notes.push('Sheet '+page.number+' has conflicting overall dimensions.');return false;
   }
   box.width=horizontal[0].ft;box.depth=vertical[0].ft;
   return true;
  });
  if(fits.length>1)notes.push('Sheet '+page.number+' has separate dimensioned outlines. Check which building to use.');
  if(fits.length===1&&!outlines.some(b=>b.width*b.depth>3*fits[0].width*fits[0].depth))
    for(const k of ['width','depth'])offer(k,fits[0][k],page,'Closed floor outline and matching dimension labels.');
 }
 const span=k=>{
  const items=offers.get(k)||[];
  return known[k]??(items.every(t=>t.v===items[0].v)?items[0]?.v:null);
 };
 const w=span('width'),d=span('depth');
 if(w&&d)for(const {page,scale,lines,roof,elev} of views){
  const metric=lines.some(l=>/^SCALE\s*:?\s*1\s*:/.test(l.text));
  if(!roof&&!elev)continue;
  const seg=segmentsOf(await doc.paths(page.number),scale);
  if(roof){
   const fits=rectangles(seg,scale,page).filter(b=>b.width>=w-(metric ? .043 : 0)&&b.depth>=d-(metric ? .043 : 0)&&near(b.width-w,b.depth-d,.12)&&b.width-w<=40);
   if(fits.length<=18){
    for(const b of fits){
     const shape=identifyRoof(b,seg,scale);
     if(!shape)continue;
     if(shape.roofType==='gable')gables.push({box:b,scale,number:page.number,ridge:shape.ridge});
     const how='Roof outline and '+(shape.roofType==='hip'?'four hip lines.':'centered ridge.');
     for(const [k,value] of Object.entries(shape))offer(k,value,page,how);
     const gap=metric?Math.max(0,((b.r-b.l+b.b-b.t)/scale-w-d)/4):(b.width-w)/2;
     const projection=metric?(known.overhang!=null&&near(known.overhang,gap,.01)?known.overhang:Math.round(gap*MM_PER_FOOT)/MM_PER_FOOT):wholeInch(gap);
     offer('overhang',projection,page,'Scaled difference between eave outline and wall dimensions.');
    }
   }
  }
  if(elev){
   for(const row of elevationRoof(lines,seg,w,d,scale,front))
    for(const [k,value] of Object.entries(row))offer(k,value,page,'Elevation wall corners and roof lines at the plotted scale.');
  }
 }
 for(const [key,items] of offers){
  if(!items.every(t=>t.v===items[0].v)){
   notes.push('Multiple drawn values for '+key+'. Check the dimensions on the original sheets.');continue;
  }
  if(known[key]!=null&&known[key]!==items[0].v){
   notes.push('The drawn '+key+' differs from the printed value. Verify the labeled measurement.');continue;
  }
  if(known[key]==null){values[key]=items[0].v;sources[key]=items[0].source;}
 }
 const result={values,sources,notes,conflict:notes.length>0};
 if(gables.length===1&&!result.conflict){
  const {box,scale,number,ridge}=gables[0];
  const faces=gableReturns(await doc.paths(number),box,scale,ridge);
  if(faces.length)result.returns={faces,ridge,number};
 }
 return result;
}
